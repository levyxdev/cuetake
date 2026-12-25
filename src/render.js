import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import { basename, dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { contentType, forRender } from './styles.js';

/**
 * Render runs in a headless Chromium page (ADR 0001). Files reach the page through intercepted
 * requests on a private origin, so no port is opened: the Source is served with byte ranges and
 * the Final arrives as positioned chunks written straight to disk. The page has no network: it runs
 * agent-written code (ADR 0005), and anything that code tries to fetch from elsewhere is refused.
 */
const ORIGIN = 'https://render.cuetake.invalid';
// The bundled builds are single files the page can import; the packages' own entries are many modules, or CommonJS.
const require = createRequire(import.meta.url);
const mediabunnyBundle = join(dirname(require.resolve('mediabunny')), 'mediabunny.min.mjs');
const gifencBundle = join(dirname(require.resolve('gifenc')), 'gifenc.esm.js');
const pageFiles = {
  // gif.js imports gifenc by its package name, which the page maps to the package's ES module bundle.
  '/render.html': { body: '<!doctype html><meta charset="utf-8"><script type="importmap">{ "imports": { "gifenc": "/gifenc.js" } }</script><script type="module" src="/render-page.js"></script>', type: 'text/html' },
  '/render-page.js': { path: fileURLToPath(new URL('./render-page.js', import.meta.url)), type: 'text/javascript' },
  '/camera.js': { path: fileURLToPath(new URL('./camera.js', import.meta.url)), type: 'text/javascript' },
  '/final-camera.js': { path: fileURLToPath(new URL('./final-camera.js', import.meta.url)), type: 'text/javascript' },
  '/camera-report.js': { path: fileURLToPath(new URL('./camera-report.js', import.meta.url)), type: 'text/javascript' },
  '/cursor.js': { path: fileURLToPath(new URL('./cursor.js', import.meta.url)), type: 'text/javascript' },
  '/stage.js': { path: fileURLToPath(new URL('./stage.js', import.meta.url)), type: 'text/javascript' },
  '/narration.js': { path: fileURLToPath(new URL('./narration.js', import.meta.url)), type: 'text/javascript' },
  '/shortcuts.js': { path: fileURLToPath(new URL('./shortcuts.js', import.meta.url)), type: 'text/javascript' },
  '/time-map.js': { path: fileURLToPath(new URL('./time-map.js', import.meta.url)), type: 'text/javascript' },
  '/tabs.js': { path: fileURLToPath(new URL('./tabs.js', import.meta.url)), type: 'text/javascript' },
  '/shutter.js': { path: fileURLToPath(new URL('./shutter.js', import.meta.url)), type: 'text/javascript' },
  '/masks.js': { path: fileURLToPath(new URL('./masks.js', import.meta.url)), type: 'text/javascript' },
  '/follow.js': { path: fileURLToPath(new URL('./follow.js', import.meta.url)), type: 'text/javascript' },
  '/desktop.js': { path: fileURLToPath(new URL('./desktop.js', import.meta.url)), type: 'text/javascript' },
  '/sound.js': { path: fileURLToPath(new URL('./sound.js', import.meta.url)), type: 'text/javascript' },
  '/click-sound.js': { path: fileURLToPath(new URL('./click-sound.js', import.meta.url)), type: 'text/javascript' },
  '/cards.js': { path: fileURLToPath(new URL('./cards.js', import.meta.url)), type: 'text/javascript' },
  '/encoders.js': { path: fileURLToPath(new URL('./encoders.js', import.meta.url)), type: 'text/javascript' },
  '/loop.js': { path: fileURLToPath(new URL('./loop.js', import.meta.url)), type: 'text/javascript' },
  '/gif.js': { path: fileURLToPath(new URL('./gif.js', import.meta.url)), type: 'text/javascript' },
  '/mediabunny.js': { path: mediabunnyBundle, type: 'text/javascript' },
  '/gifenc.js': { path: gifencBundle, type: 'text/javascript' },
};

// A range reader such as Mediabunny's UrlSource asks for `bytes=N-`; answering with the rest of a long
// Source or Final at once sends hundreds of MB through one Playwright message and takes the browser down.
const RANGE_CHUNK = 8 * 1024 * 1024;

/** Answers `route` from the file at `path`: a range with at most RANGE_CHUNK bytes, a plain request with the whole file. */
export async function serveRange(route, path) {
  const { size } = await fs.stat(path);
  const match = /bytes=(\d+)-(\d*)/.exec(route.request().headers().range ?? '');
  const start = match ? Number(match[1]) : 0;
  const end = match ? Math.min(match[2] ? Number(match[2]) : size - 1, start + RANGE_CHUNK - 1, size - 1) : size - 1;
  const handle = await fs.open(path);
  try {
    const body = Buffer.alloc(end - start + 1);
    await handle.read(body, 0, body.length, start);
    await route.fulfill({ status: match ? 206 : 200, body, headers: { 'content-type': contentType(path), 'accept-ranges': 'bytes', 'content-range': `bytes ${start}-${end}/${size}` } });
  } finally { await handle.close(); }
}

let launched = null;

/**
 * The Render browser, launched once per process and again should it have closed. On macOS each launch
 * shows a Dock icon for a moment, so every Render task shares it, each in a context of its own.
 */
function renderBrowser() {
  // Each call waits on the one before, so two calls never both launch.
  launched = Promise.resolve(launched).catch(() => null).then(browser => browser?.isConnected() ? browser
    // An unreachable proxy stops what request interception does not see, such as WebSockets.
    : chromium.launch({ headless: true, channel: 'chromium', proxy: { server: 'http://127.0.0.1:9' }, args: ['--force-webrtc-ip-handling-policy=disable_non_proxied_udp'] }));
  return launched;
}

/** Closes the Render browser, which otherwise keeps the process running; the next Render task launches another. */
export async function closeRenderBrowser() {
  const browser = await launched?.catch(() => null);
  launched = null;
  await browser?.close();
}

/**
 * Opens the render page with `files` ({ name: path }) readable and `writable` ({ name: handle }) writable;
 * `what` names the task, such as `inspecting final.mp4`, for the error should the browser close during it.
 * A file that cannot be read or written ends the task with an error: the page would wait for it for ever.
 */
async function withRenderPage({ files = {}, writable = {}, what }, task) {
  const browser = await renderBrowser(), context = await browser.newContext();
  const blocked = [];
  let lastRead = null, fail;
  const failed = new Promise((_, reject) => { fail = reject; });
  // A request can fail while no task waits on it, such as one the page makes as it closes.
  failed.catch(() => {});
  /** Serves the page files, `files` and `own` ({ path: { body, type } }) on ORIGIN, and refuses every other request. */
  const serve = (own = {}) => route => answer(route, own).catch(error => {
    fail(error.code === 'ENOENT' ? new Error(`${error.path} is missing`) : error);
    return route.abort().catch(() => {});
  });
  const answer = async (route, own) => {
    const url = new URL(route.request().url());
    if (url.origin !== ORIGIN) { blocked.push(url.href); return route.abort('blockedbyclient'); }
    const { pathname, searchParams } = url;
    const name = pathname.slice('/files/'.length);
    if (route.request().method() === 'POST' && writable[name]) {
      const body = route.request().postDataBuffer();
      await writable[name].write(body, 0, body.length, Number(searchParams.get('position')));
      return route.fulfill({ status: 204 });
    }
    if (files[name]) {
      lastRead = `${basename(files[name])} (${route.request().headers().range ?? 'whole'})`;
      return serveRange(route, files[name]);
    }
    const file = own[pathname] ?? pageFiles[pathname];
    if (!file) return route.fulfill({ status: 404 });
    return route.fulfill({ body: file.body ?? await fs.readFile(file.path), contentType: file.type });
  };
  try {
    const page = await context.newPage();
    const errors = [];
    let crashed = false;
    page.on('pageerror', error => errors.push(error.message));
    page.on('crash', () => { crashed = true; });
    await page.route('**/*', serve());
    await page.exposeFunction('cuetakeStylesheet', async (item, size, what) => {
      const layers = await rasterizeSheet(browser, serve, item, size, what);
      if (blocked.length) throw offline(null, blocked);
      return layers;
    });
    await page.goto(`${ORIGIN}/render.html`);
    await page.waitForFunction(() => window.cuetakeRender, null, { timeout: 15_000 }).catch(() => { throw new Error(`Render page failed to load: ${errors.join('; ')}`); });
    const result = await Promise.race([task(page), failed]).catch(error => {
      if (!browser.isConnected() || page.isClosed() || crashed) throw closed(what, { crashed, lastRead });
      throw offline(fromPage(error), blocked);
    });
    if (blocked.length) throw offline(null, blocked);
    return result;
  } finally { await context.close().catch(() => {}); }
}

const FONT = /\.(woff2?|ttf|otf)$/i;
// Each stylesheet's keys CueTake reads itself, and what it lays out: the Title's words in `.title`; a card's
// logo in `img.logo` over its words in `.words`, inside `.start-card` or `.end-card`. Every other key is a custom property
// for its stylesheet. The render page's OWN_KEYS (render-page.js) lists the keys every item shares; neither
// module can import the other.
const ITEM_KEYS = ['css', 'shader', 'html', 'files', 'ref', 'kind', 'url', 'shaderUrl'];
const CARD_KEYS = new Set([...ITEM_KEYS, 'logo', 'seconds']);
const cardMarkup = (name, item) => `<div class="${name}">${item.logo ? `<img class="logo" src="${item.logo}">` : ''}${item.html !== undefined ? `<div class="words">${item.html}</div>` : ''}</div>`;
const SHEETS = {
  title: { keys: new Set(ITEM_KEYS), markup: item => `<div class="title">${item.html}</div>` },
  startCard: { keys: CARD_KEYS, markup: item => cardMarkup('start-card', item) },
  endCard: { keys: CARD_KEYS, markup: item => cardMarkup('end-card', item) },
};
// An element its stylesheet gives `--layer`, or its words mark `data-layer`, is a layer of its own; its children do not inherit it.
const LAYER_PROPERTY = '@property --layer { syntax: "*"; inherits: false; } [data-layer] { --layer: 1; }';
const HIDE_LAYERS = '[data-cuetake-layer], [data-cuetake-layer] * { visibility: hidden !important; }';
const ONLY_LAYER = i => `html, body { background: transparent !important; } html, body, body * { visibility: hidden !important; } [data-cuetake-layer="${i}"], [data-cuetake-layer="${i}"] * { visibility: visible !important; }`;

/**
 * The Title, Start card or End card (`what`; a `{ css, html, logo?, files, ... }` item as forRender serves it) laid out at
 * `size` { width, height, scale }: its box in 1080p pixels, the band above the window or the whole Final, and
 * output pixels per one. A page of its own in the render page's browser lays it out (SHEETS) in the box's body,
 * styled by the stylesheet, with each font in `files` a font family named by its key, each other file a custom
 * property holding its url(), and each parameter a custom property, all served like the render page.
 *
 * Returns its layers, each a transparent PNG of the whole box with its `box` in 1080p pixels: first the base,
 * what no layer holds, with no box, then each element its stylesheet gives `--layer` or its words mark
 * `data-layer`, in document order. A
 * layer inside another is part of it.
 */
async function rasterizeSheet(browser, serve, item, { width, height, scale }, what) {
  const page = await browser.newPage({ viewport: { width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) }, deviceScaleFactor: scale });
  try {
    const files = Object.entries(item.files ?? {});
    const fonts = files.filter(([, url]) => FONT.test(url)).map(([name, url]) => `@font-face { font-family: ${JSON.stringify(name)}; src: url(${url}); }`);
    const properties = [
      ...files.filter(([, url]) => !FONT.test(url)).map(([name, url]) => `--${name}: url(${url});`),
      ...Object.entries(item).filter(([key]) => !SHEETS[what].keys.has(key)).map(([key, value]) => `--${key}: ${value};`),
    ];
    const body = `<!doctype html><meta charset="utf-8"><style>${LAYER_PROPERTY}\n${fonts.join('\n')}\n:root { ${properties.join(' ')} }</style><link rel="stylesheet" href="${item.url}"><style id="cuetake-only"></style><body>${SHEETS[what].markup(item)}</body>`;
    await page.route('**/*', serve({ '/sheet.html': { body, type: 'text/html' } }));
    await page.goto(`${ORIGIN}/sheet.html`);
    await page.evaluate(() => Promise.all([document.fonts.ready, ...[...document.images].map(image => image.decode().catch(() => { throw new Error(`${image.src.split('/').pop()} is not an image the browser can open; use an SVG, PNG, JPEG or WebP file`); }))]));
    const boxes = await page.evaluate(() => {
      const marked = [...document.querySelectorAll('body *')].filter(element => getComputedStyle(element).getPropertyValue('--layer').trim() !== '');
      const layers = marked.filter(element => !marked.some(other => other !== element && other.contains(element)));
      return layers.map((element, i) => {
        element.dataset.cuetakeLayer = i;
        const { x, y, width, height } = element.getBoundingClientRect();
        return { x, y, width, height };
      });
    });
    const shot = async css => {
      await page.evaluate(css => { document.getElementById('cuetake-only').textContent = css; }, css);
      return (await page.screenshot({ omitBackground: true, type: 'png' })).toString('base64');
    };
    const layers = [{ png: await shot(HIDE_LAYERS), box: null }];
    for (const [i, box] of boxes.entries()) layers.push({ png: await shot(ONLY_LAYER(i)), box });
    return layers;
  } finally { await page.context().close(); }
}

/** An error thrown in the render page, without Playwright's prefix and the page's stack. */
function fromPage(error) {
  const message = error.message.replace(/^page\.evaluate: (Error: )?/, '').split(/\n\s+at /)[0];
  return message === error.message ? error : new Error(message);
}

/**
 * The browser or its page closed during `what`, which Playwright reports only as a closed target: names the
 * task, whether the page crashed, which most often means it ran out of memory, and the file it read last.
 */
function closed(what, { crashed, lastRead }) {
  return new Error([`The render browser closed while ${what}`, crashed && 'the page crashed, most likely out of memory', lastRead && `the last file it read was ${lastRead}`].filter(Boolean).join('; '));
}

/** Names what styling code tried to fetch, which the render page cannot. */
function offline(error, blocked) {
  if (!blocked.length) return error;
  const note = `The render page has no network and refused ${[...new Set(blocked)].join(', ')}; download it next to the Look or Take and name it by its relative path in \`files\``;
  return new Error(error ? `${error.message}\n${note}` : note);
}

/**
 * Lines as the render page reads them, `{ id, audio, url, ... }`, with their audio served from `files`.
 * Each Line is `{ id, path, ... }`, `path` being its audio file.
 */
function servedLines(lines, files) {
  return lines.map(({ path, ...line }, i) => {
    const name = `line-${i}${extname(path)}`;
    files[name] = path;
    return { ...line, audio: basename(path), url: `${ORIGIN}/files/${name}` };
  });
}

/**
 * The Timeline as the render page reads it, with each Tab's Source (`sources`, paths by Tab id) served
 * from `files`. A Timeline without Tabs has one, the first, the viewport's size. A Take of Apps has
 * `windows`, which show over its Desktop (desktop.js).
 */
function forPage(timeline, sources, files) {
  const tabs = timeline.tabs ?? [{ id: 0, opener: null, opened: 0, closed: null, viewport: timeline.viewport, start: 0 }];
  for (const tab of tabs) files[`source-${tab.id}`] = sources[tab.id];
  return {
    duration: timeline.duration, viewport: timeline.viewport, tabs,
    pointer: timeline.pointer ?? [], shapes: timeline.shapes ?? [], events: timeline.events ?? [], elements: timeline.elements ?? [], windows: timeline.windows ?? null, favicons: timeline.favicons ?? [],
    sources: tabs.map(tab => ({ tab: tab.id, url: `${ORIGIN}/files/source-${tab.id}` })),
  };
}

/**
 * Composes the Final from each Tab's Source (`sources`, paths by Tab id), the Timeline and the Edit;
 * `files` serves the Edit's styling files (styles.js forRender). `narration` ({ volume, lines })
 * adds its Lines' audio and Subtitles, each Line with the `rows` it is shown in (narration.js withRows).
 */
export async function renderFinal({ sources, finalPath, timeline, edit, files = {}, narration = null }) {
  const handle = await fs.open(finalPath, 'w');
  const served = { ...files };
  const spoken = narration && { ...narration, lines: servedLines(narration.lines, served) };
  const take = forPage(timeline, sources, served);
  try {
    return await withRenderPage({ files: served, writable: { final: handle }, what: `composing ${basename(finalPath)}` }, page => page.evaluate(options => window.cuetakeRender(options), {
      ...take, finalUrl: `${ORIGIN}/files/final`, edit, narration: spoken,
    }));
  } finally { await handle.close(); }
}

/**
 * A Preview PNG of `tiles` ([{ name, edit, narration? }]) at `at` seconds, or at the end with the camera
 * wide, each tile with its own Narration as renderFinal takes one. No Final is touched.
 */
export async function composePreview({ sources, timeline, tiles, at, files = {} }) {
  const served = { ...files };
  const spoken = tiles.map(tile => ({ ...tile, narration: tile.narration && { ...tile.narration, lines: servedLines(tile.narration.lines, served) } }));
  const take = forPage(timeline, sources, served);
  const png = await withRenderPage({ files: served, what: 'composing a Preview' }, page => page.evaluate(options => window.cuetakePreview(options), { ...take, tiles: spoken, at: at ?? null }));
  return Buffer.from(png, 'base64');
}

/**
 * Writes the Take's Loop, `plan` (loop.js loopPlan's, without problems): each of its outputs to the path
 * `paths` gives its format, composed from each Tab's Source (`sources`, paths by Tab id), the Timeline and
 * the Edit as renderFinal does, one after the other in one browser. Returns what the render page reports of
 * each file, with its size in bytes and its `path`.
 */
export async function renderLoop({ sources, timeline, edit, files = {}, plan, paths }) {
  const handles = Object.fromEntries(await Promise.all(plan.outputs.map(async ({ format }) => [`loop-${format}`, await fs.open(paths[format], 'w')])));
  const served = { ...files }, take = forPage(timeline, sources, served);
  try {
    return await withRenderPage({ files: served, writable: handles, what: `composing the Loop` }, async page => {
      const written = [];
      for (const { format } of plan.outputs) {
        const report = await page.evaluate(options => window.cuetakeLoop(options), { ...take, url: `${ORIGIN}/files/loop-${format}`, edit, plan, format });
        written.push({ ...report, bytes: (await handles[`loop-${format}`].stat()).size, path: paths[format] });
      }
      return written;
    });
  } finally { await Promise.all(Object.values(handles).map(handle => handle.close())); }
}

/**
 * What a Loop file holds as a viewer's browser decodes it whole: an MP4's container metadata and decode
 * (cuetakeInspect), or a GIF's size, frames, how long they last together and how often it repeats.
 */
export function inspectLoop(path) {
  const gif = extname(path) === '.gif';
  return withRenderPage({ files: { loop: path }, what: `inspecting ${basename(path)}` }, page => page.evaluate(([url, gif]) => (gif ? window.cuetakeInspectGif(url) : window.cuetakeInspect(url)), [`${ORIGIN}/files/loop`, gif]));
}

/** Container metadata of a Final plus a full decode of its video and audio, and of each Line's audio (`lines`: [{ id, path }]). */
export function inspectFinal(path, lines = []) {
  const files = { final: path };
  const served = servedLines(lines, files);
  return withRenderPage({ files, what: `inspecting ${basename(path)}` }, page => page.evaluate(([url, lines]) => window.cuetakeInspect(url, lines), [`${ORIGIN}/files/final`, served]));
}

/** Each Line's audio duration in seconds (`lines`: [{ id, path }]); the error names a Line whose audio cannot be decoded. */
export function measureLines(lines) {
  const files = {};
  const served = servedLines(lines, files);
  return withRenderPage({ files, what: 'measuring the Lines' }, page => page.evaluate(lines => window.cuetakeMeasure(lines), served));
}

/**
 * The height in CSS px of the chrome the Edit's `frame` draws across a window `width` CSS px wide, 0 for
 * none: measured by the render page's own code, so Capture lays out the Final as Render will, and the
 * agent's drawing code runs only there. Refs resolve against `dir`.
 */
export async function chromeHeight(edit, dir, width) {
  if (!edit.frame?.chrome) return 0;
  const { edit: served, files } = forRender({ frame: { chrome: edit.frame.chrome } }, dir);
  return withRenderPage({ files, what: 'measuring the chrome' }, page => page.evaluate(([item, width]) => window.cuetakeChromeHeight(item, width), [served.frame.chrome, width]));
}

/** A PNG of the Final, or of a Source, at `seconds`, for agents to look at without FFmpeg. */
export async function extractFrame(path, seconds) {
  const png = await withRenderPage({ files: { final: path }, what: `reading a frame of ${basename(path)} at ${seconds} s` }, page => page.evaluate(([url, at]) => window.cuetakeFrame(url, at), [`${ORIGIN}/files/final`, seconds]));
  return Buffer.from(png, 'base64');
}
