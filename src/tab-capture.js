import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The title the demo page wears for an instant, so Chromium hands its tab to the recorder. */
const CAPTURE_TITLE = '__cuetake_capture__';
/** Chromium flags Capture needs: pick the tab with that title without asking. */
export const captureArgs = [`--auto-select-tab-capture-source-by-title=${CAPTURE_TITLE}`];
/** The recorder's page, answered by its own route so it is a secure context that loads nothing else. */
const RECORDER_ORIGIN = 'https://recorder.cuetake.invalid', RECORDER_URL = `${RECORDER_ORIGIN}/`;
/** What the recorder page loads: its module (capture-page.js), the encoder choice and Mediabunny's bundle. */
const recorderFiles = {
  '/': { body: '<!doctype html><title>CueTake recorder</title><script type="module">import * as capture from "/capture-page.js"; window.cuetakeCapture = capture;</script>', type: 'text/html' },
  '/capture-page.js': { path: fileURLToPath(new URL('./capture-page.js', import.meta.url)), type: 'text/javascript' },
  '/encoders.js': { path: fileURLToPath(new URL('./encoders.js', import.meta.url)), type: 'text/javascript' },
  '/mediabunny.js': { path: join(dirname(createRequire(import.meta.url).resolve('mediabunny')), 'mediabunny.min.mjs'), type: 'text/javascript' },
};

const captures = new WeakMap(), instrumented = new WeakSet();
/** The open file of each Source being recorded, by its key, which the recorder page writes into. */
const sinks = new Map();
let nextKey = 0;

/**
 * Answers the recorder page: its files, and each positioned chunk of a Source it posts to
 * `/source/<key>?at=<byte offset>`, written straight into that Source's file.
 */
async function answerRecorder(route) {
  const request = route.request(), url = new URL(request.url());
  const writing = /^\/source\/(\d+)$/.exec(url.pathname);
  if (writing && request.method() === 'POST') {
    const sink = sinks.get(writing[1]);
    if (!sink) return route.fulfill({ status: 410 });
    const data = request.postDataBuffer() ?? Buffer.alloc(0);
    await sink.write(data, 0, data.length, Number(url.searchParams.get('at')));
    return route.fulfill({ status: 204 });
  }
  const file = recorderFiles[url.pathname];
  if (!file) return route.fulfill({ status: 404 });
  return route.fulfill({ body: file.body ?? await fs.readFile(file.path), contentType: file.type });
}

async function closeSink(key) {
  const sink = sinks.get(key);
  sinks.delete(key);
  await sink?.close();
}

/**
 * Counts the page's animation frames in its top document, sending their times to Node a few times a
 * second and as the document goes away. A still page sends few Source frames, but its animation frames
 * keep the display rate while the browser keeps up, so a shortfall means the machine fell behind.
 */
function countAnimationFrames() {
  if (window !== window.top || window.__cuetakeAnimationFrames) return;
  window.__cuetakeAnimationFrames = true;
  let times = [];
  const flush = () => { if (!times.length) return; const sent = times; times = []; try { window.__cuetakePaint?.(sent)?.catch?.(() => {}); } catch {} };
  const animate = now => { times.push(performance.timeOrigin + now); requestAnimationFrame(animate); };
  requestAnimationFrame(animate);
  setInterval(flush, 250);
  addEventListener('pagehide', flush);
}

/**
 * Reports each same-document navigation of the top document that changes what the page shows, with its
 * time and new address: a pushState, as a router changing pages makes, a fragment jump, or a move back or
 * forward within the document; not a replaceState, which only rewrites the address, as a search box
 * syncing it while typing does.
 */
function reportSameDocumentNavigations() {
  if (window !== window.top || window.__cuetakeSameDocument || !window.navigation) return;
  window.__cuetakeSameDocument = true;
  navigation.addEventListener('currententrychange', event => {
    if (event.navigationType === 'replace') return;
    try { window.__cuetakeNavigated?.(performance.timeOrigin + performance.now(), location.href)?.catch?.(() => {}); } catch {}
  });
}

/**
 * Opens the page that records every Tab of a Take, in a window of its own beside `page`, the first Tab.
 * Chromium on macOS starts a capture only from the page in front, and a recorder that were a tab of the
 * Tabs' window would hide the tab it starts on, which then paints no first frame for a second or more; it
 * would also give that window a tab strip, which leaves each tab less room than the viewport, and tab
 * capture records only that room.
 */
export async function openRecorder(page) {
  const context = page.context(), own = await context.newCDPSession(page), browser = await context.browser().newBrowserCDPSession();
  try {
    const { targetInfo } = await own.send('Target.getTargetInfo');
    const [recorder] = await Promise.all([context.waitForEvent('page'), browser.send('Target.createTarget', { url: 'about:blank', newWindow: true, browserContextId: targetInfo.browserContextId })]);
    try {
      await recorder.route(`${RECORDER_ORIGIN}/**`, answerRecorder);
      await recorder.goto(RECORDER_URL);
      await recorder.waitForFunction(() => window.cuetakeCapture);
      return recorder;
    } catch (error) { await recorder.close().catch(() => {}); throw error; }
  } finally { await Promise.all([own.detach(), browser.detach()].map(detached => detached.catch(() => {}))); }
}

/**
 * Notes each main-frame navigation of the page, from its request until the new document has loaded,
 * with when the page took its new address (`commit`), for startTabCapture. A Tab is watched from the
 * moment it opens, so a popup's first navigations are noted before its capture starts. Same-document
 * navigations are noted apart (`sameDocument`), from the moment its capture starts.
 */
export function watchNavigations(page) {
  const state = { paints: [], navigations: [], sameDocument: [] };
  // A redirect, or a navigation started before the last one committed, continues it.
  const onRequest = request => {
    if (!request.isNavigationRequest() || request.frame() !== page.mainFrame()) return;
    const last = state.navigations.at(-1);
    if (last?.end === null && !last.commit) { last.url = request.url(); return; }
    // One that starts after the last committed, such as a script's redirect while loading, is its own.
    if (last?.end === null) last.end = Date.now();
    state.navigations.push({ ms: Date.now(), url: request.url(), end: null });
  };
  // A navigation that fails or turns into a download ends there, unless the error page commits (onCommit).
  const onEnd = () => { const last = state.navigations.at(-1); if (last?.end === null) last.end = Date.now(); };
  // The page takes its new address when the new document commits, after any redirect. A same-document
  // navigation (pushState, a fragment) also reports here, but finds no navigation waiting for one; the
  // page reports it instead (reportSameDocumentNavigations). A failed navigation that shows Chromium's
  // error page commits it after the failure ended the navigation: the error page replaces the page under
  // the address that failed, so the navigation goes on until it has loaded, like any page load.
  const onCommit = frame => {
    const last = state.navigations.at(-1);
    if (frame !== page.mainFrame() || !last || last.commit) return;
    const errorPage = frame.url().startsWith('chrome-error:');
    if (last.end !== null && !errorPage) return;
    last.commit = Date.now();
    if (errorPage) last.end = null;
    else last.url = frame.url();
  };
  const onFailed = request => { if (request.isNavigationRequest() && request.frame() === page.mainFrame()) onEnd(); };
  page.on('request', onRequest);
  page.on('load', onEnd);
  page.on('requestfailed', onFailed);
  page.on('download', onEnd);
  page.on('framenavigated', onCommit);
  state.detach = () => { page.off('request', onRequest); page.off('load', onEnd); page.off('requestfailed', onFailed); page.off('download', onEnd); page.off('framenavigated', onCommit); };
  captures.set(page, state);
  return state;
}

/**
 * Captures the page's tab at its device-pixel resolution from `recorder` (openRecorder) into the Source
 * at `path`, an MP4 the recorder page holds until stopTabCapture (capture-page.js), so it keeps recording
 * across full navigations and reloads of the page, whether the tab is in front or not, until it closes.
 * One recorder records several tabs, one stream each. Its navigations are noted (watchNavigations).
 * Returns once its first frame is encoded, with `startedAt`, when that frame was captured as far as the frames so far tell
 * (stopTabCapture settles it), the page's address then as `url`, and the Source's `path`.
 */
export async function startTabCapture(page, recorder, { width, height, fps, path }) {
  const state = captures.get(page) ?? watchNavigations(page);
  // A page that captured before keeps its bindings and init scripts; only the collection starts over.
  if (!instrumented.has(page)) {
    instrumented.add(page);
    await page.exposeBinding('__cuetakePaint', (_, times) => { if (Array.isArray(times)) captures.get(page)?.paints.push(...times); });
    await page.exposeBinding('__cuetakeNavigated', (_, ms, url) => { if (typeof ms === 'number' && typeof url === 'string') captures.get(page)?.sameDocument.push({ ms, url }); });
    await page.addInitScript(countAnimationFrames);
    await page.addInitScript(reportSameDocumentNavigations);
  }
  const key = String(nextKey++);
  Object.assign(state, { recorder, key });
  sinks.set(key, await fs.open(path, 'w'));
  let timeout;
  try {
    await page.evaluate(countAnimationFrames);
    await page.evaluate(reportSameDocumentNavigations);
    // Headless Chromium paints only on change, so a settled page sends no frame and the first never
    // comes. A near-invisible pixel flickers until recording starts to force paints.
    const named = await page.evaluate(title => {
      const nudge = Object.assign(document.createElement('div'), { style: 'position:fixed;left:0;top:0;width:1px;height:1px;pointer-events:none;z-index:2147483647' });
      document.documentElement.append(nudge);
      let flip = false;
      const nudging = setInterval(() => { flip = !flip; nudge.style.background = flip ? 'rgba(0,0,0,0.004)' : 'rgba(0,0,0,0.002)'; }, 50);
      window.__cuetakeStopNudging = () => { clearInterval(nudging); nudge.remove(); delete window.__cuetakeStopNudging; };
      const had = Boolean(document.querySelector('title')), old = document.title;
      document.title = title;
      return { had, old };
    }, CAPTURE_TITLE);
    const restore = () => page.evaluate(({ had, old }) => {
      window.__cuetakeStopNudging?.();
      if (had) document.title = old; else document.querySelector('title')?.remove();
    }, named).catch(() => {});
    try {
      // Chromium on macOS starts a capture only from the page in front; the tab comes back after.
      await recorder.bringToFront();
      const started = await Promise.race([
        recorder.evaluate(options => window.cuetakeCapture.start(options), { key, width, height, fps }),
        new Promise((_, reject) => {
          timeout = setTimeout(async () => {
            const stage = await recorder.evaluate(() => window.__cuetakeCaptureStage).catch(() => 'unknown');
            reject(new Error(`Tab capture did not start within 15 seconds (waiting on: ${stage})`));
          }, 15_000);
        }),
      ]);
      state.startedAtMs = Math.round(started.startedAtMs);
      return { startedAt: new Date(state.startedAtMs).toISOString(), settings: started.settings, audio: started.audio, url: page.url(), path };
    } finally { clearTimeout(timeout); await page.bringToFront().catch(() => {}); await restore(); }
  } catch (error) {
    await closeSink(key);
    await fs.rm(path, { force: true });
    stopListening(page);
    throw error;
  }
}

function stopListening(page) {
  const state = captures.get(page);
  if (!state) return null;
  captures.delete(page);
  state.detach();
  return state;
}

/**
 * Seconds since the tab's Source started of each animation frame's second, and of each navigation, from its
 * request until its document loaded (or Capture stopped), with when it committed, if it did. A navigation
 * noted before the capture started, such as a popup's first, has negative times. A same-document one is
 * marked `sameDocument`, and commits and ends where it starts.
 */
export function captureSeconds({ paints, navigations, sameDocument, startedAtMs }, stoppedAtMs) {
  const pageFrames = [];
  for (const ms of paints) {
    if (ms < startedAtMs || ms >= stoppedAtMs) continue;
    const second = Math.floor((ms - startedAtMs) / 1000);
    pageFrames[second] = (pageFrames[second] ?? 0) + 1;
  }
  const t = ms => Math.round(Math.min(ms, stoppedAtMs) - startedAtMs) / 1000;
  return {
    pageFrames: Array.from(pageFrames, n => n ?? 0),
    navigations: [
      ...navigations.filter(n => n.ms < stoppedAtMs).map(n => ({ t: t(n.ms), end: t(n.end ?? stoppedAtMs), url: n.url, ...(n.commit && n.commit < stoppedAtMs && { commit: t(n.commit) }) })),
      ...sameDocument.filter(n => n.ms < stoppedAtMs).map(n => ({ t: t(n.ms), end: t(n.ms), commit: t(n.ms), url: n.url, sameDocument: true })),
    ].sort((a, b) => a.t - b.t),
  };
}

/**
 * The navigations of a Tab's page noted so far, as captureSeconds gives them but in seconds since
 * `startedAtMs`, one still loading ending at Infinity; none for a page that is not watched (watchNavigations).
 */
export function navigationsSince(page, startedAtMs) {
  const state = captures.get(page);
  return state ? captureSeconds({ ...state, paints: [], startedAtMs }, Infinity).navigations : [];
}

/**
 * Stops capturing the page's tab, or reads what it recorded until it closed, finishes its Source and
 * returns its stats. They count from the Source's first frame, at `startedAt`, when it was captured
 * (capture-page.js). `frames` are the Source's frames and `droppedFrames` the frames the encoder could not
 * take in time, in milliseconds.
 */
export async function stopTabCapture(page) {
  const state = captures.get(page);
  if (!state) throw new Error('This page is not being captured');
  try {
    // Animation frames the page counted before the stop arrive before its answer to an evaluate.
    await page.evaluate(() => 0).catch(() => {});
    const result = await state.recorder.evaluate(key => window.cuetakeCapture.stop(key), state.key).finally(() => closeSink(state.key));
    state.startedAtMs = Math.round(result.startedAtMs);
    return {
      startedAt: new Date(state.startedAtMs).toISOString(), settings: result.settings, audio: result.audio, encoder: result.encoder,
      duration: (result.stoppedAtMs - state.startedAtMs) / 1000, frames: result.frames.map(timeMs => ({ timeMs })), droppedFrames: result.droppedFrames, behindFrames: result.behindFrames,
      ...captureSeconds(state, result.stoppedAtMs),
    };
  } finally { stopListening(page); }
}
