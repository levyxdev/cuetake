import { test, expect, afterAll } from 'bun:test';
import { chromium } from 'playwright';
import fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import { saveAuthState, resolveAuthProfile } from '../src/auth.js';
import { installProbe, collectTimeline } from '../src/probe.js';
import { maskWarnings } from '../src/masks.js';
import { createDirector } from '../src/director.js';
import { followTabs } from '../src/follow-tabs.js';
import { timelineOf, recordScenario, renderTake, verifyTake } from '../src/pipeline.js';
import { renderFinal, renderLoop, inspectFinal, inspectLoop, extractFrame, composePreview, closeRenderBrowser, chromeHeight } from '../src/render.js';
import { loopPlan, loopFileProblems } from '../src/loop.js';
import { merge, withDefaults } from '../src/edit.js';
import { timeMap } from '../src/time-map.js';
import { easeOutSeconds } from '../src/camera.js';
import { finalCamera } from '../src/final-camera.js';
import { layout, previewSheet, outputSize } from '../src/stage.js';
import { forRender } from '../src/styles.js';
import { withRows } from '../src/narration.js';
import { startRecording, getRecordingPage, beginCapture, stopRecording, cleanup } from '../src/recorder.js';
import { openRecorder, startTabCapture, stopTabCapture, captureArgs } from '../src/tab-capture.js';
import { Input, BufferSource, ALL_FORMATS } from 'mediabunny';
import { SOUND_LAG } from '../src/sound.js';

// On macOS every browser launch shows a Dock icon for a moment, so the tests that need no flags of their own share one.
const shared = await chromium.launch({ headless: true, channel: 'chromium' });
afterAll(async () => { await shared.close(); await closeRenderBrowser(); });
/** The shared browser as one test uses it: close() closes only the contexts this test opened. */
function testBrowser() {
  const contexts = [];
  return {
    async newContext(options) { const context = await shared.newContext(options); contexts.push(context); return context; },
    async newPage(options) { return (await this.newContext(options)).newPage(); },
    close: () => Promise.all(contexts.map(context => context.close())),
  };
}

/** Preview tiles as composePreview takes them: Edits with their files served from `dir`. */
const previewOf = (dir, tiles) => { const files = {}; return { files, tiles: tiles.map(([name, edit]) => ({ name, edit: forRender(edit, dir, files).edit })) }; };
/** An Edit for a 320×240 viewport, with the page filling the output unless `over` adds a frame. */
// Without styling, and without the Cursor's fade as the camera heads back wide at the end, unless a test asks for it.
const bare = (over = {}) => withDefaults(merge({ output: { width: 320, height: 240, fps: 30 }, frame: { padding: 0, radius: 0, chrome: false, background: [], effects: [] }, camera: { endWide: 0 } }, over));

test('record fails and exits, saying why, when a body route.fulfill answers with drops the browser connection', async () => {
  const server = createServer((request, response) => response.end('<h1>Start</h1>'));
  await new Promise(done => server.listen(0, done));
  const dir = await fs.mkdtemp(join(tmpdir(), 'cuetake-dropped-'));
  try {
    const url = `http://127.0.0.1:${server.address().port}/`;
    const config = { name: 'dropped', url, viewport: { width: 640, height: 400 }, capture: { fps: 30, resolutionScale: 1 }, output: { width: 640, height: 400 } };
    // Over 74 MiB, the body passes Chromium's 100 MiB message limit once base64 makes it a third larger.
    await fs.writeFile(join(dir, 'dropped.mjs'), `export const config = ${JSON.stringify(config)};
export async function prepare(page) {
  await page.route('**/big.mp4', route => route.fulfill({ body: Buffer.alloc(80 * 1024 * 1024), contentType: 'video/mp4' }));
}
export async function run(d) {
  await d.fastForward(() => d.page.goto(${JSON.stringify(`${url}big.mp4`)}));
}
`);
    const cli = spawn('node', [join(import.meta.dir, '../src/cli.js'), 'record', join(dir, 'dropped.mjs'), '--out', join(dir, 'take')]);
    let stderr = '';
    cli.stderr.on('data', chunk => { stderr += chunk; });
    const code = await new Promise(done => cli.on('exit', done));
    expect(code).toBe(1);
    expect(stderr).toContain('The browser dropped its connection to CueTake, as Chromium does when one message to it passes 100 MiB');
  } finally {
    server.close();
    await fs.rm(dir, { recursive: true, force: true });
  }
}, 90_000);

test('local auth state restores cookie and localStorage without adding it to take artifacts', async () => {
  const directory = await fs.mkdtemp(join(tmpdir(), 'cuetake-auth-'));
  const old = process.env.CUETAKE_AUTH_DIR;
  process.env.CUETAKE_AUTH_DIR = directory;
  const browser = testBrowser();
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.route('https://cuetake.test/**', route => route.fulfill({ body: '<h1>Private demo fixture</h1>', contentType: 'text/html' }));
    await page.goto('https://cuetake.test/');
    await context.addCookies([{ name: 'demo_session', value: 'fixture-only', domain: 'cuetake.test', path: '/', httpOnly: true, secure: true }]);
    await page.evaluate(() => localStorage.setItem('demo-user', 'fixture'));
    await saveAuthState(context, 'fixture');
    const path = await resolveAuthProfile('fixture');
    expect((await fs.stat(path)).mode & 0o777).toBe(0o600);
    const restored = await browser.newContext({ storageState: path });
    expect((await restored.cookies()).some(c => c.name === 'demo_session' && c.value === 'fixture-only')).toBe(true);
    const state = await restored.storageState();
    expect(state.origins[0].localStorage).toContainEqual({ name: 'demo-user', value: 'fixture' });
    expect((await saveAuthState(context, 'fixture')).note).not.toContain('fixture-only');
    await expect(resolveAuthProfile('../escape')).rejects.toThrow();
    await restored.close();
  } finally { await browser.close(); if (old === undefined) delete process.env.CUETAKE_AUTH_DIR; else process.env.CUETAKE_AUTH_DIR = old; await fs.rm(directory, { recursive: true, force: true }); }
}, 30_000);

test('probe notes on each drag the box of what it grabs, as laid out at the press', async () => {
  const browser = testBrowser();
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 480 } });
    await page.setContent(`<style>body { margin: 0 } div { position: absolute; box-sizing: border-box }</style>
      <div id="board" style="left:40px;top:60px;width:500px;height:300px">
        <div style="left:0;top:0;width:240px;height:300px"><div id="card" style="left:10px;top:10px;width:220px;height:60px">Card</div></div>
        <div id="done" style="left:260px;top:0;width:240px;height:300px"></div>
      </div>
      <div id="slider" style="left:40px;top:400px;width:500px;height:20px"></div>
      <script>
        // The card follows the pointer, catching hits as it goes, and the page moves it into the other column at the drop.
        let grab = null;
        card.addEventListener('pointerdown', e => grab = { x: e.clientX, y: e.clientY });
        addEventListener('pointermove', e => { if (grab) card.style.transform = \`translate(\${e.clientX - grab.x}px, \${e.clientY - grab.y}px)\`; });
        addEventListener('pointerup', () => { if (grab) { grab = null; card.style.transform = ''; done.append(card); } });
      </script>`);
    const startedAtMs = Date.now();
    await installProbe(page);
    const drag = async (from, to) => { await page.mouse.move(from.x, from.y); await page.mouse.down(); await page.mouse.move(to.x, to.y, { steps: 5 }); await page.mouse.up(); };
    // A card from one column to the other: the card where it was, though the page moves it at the drop.
    await drag({ x: 150, y: 100 }, { x: 420, y: 250 });
    // Along one element, as a slider's thumb moves: that element.
    await drag({ x: 60, y: 410 }, { x: 400, y: 410 });
    const timeline = await collectTimeline(page, startedAtMs);
    expect(timeline.events.filter(e => e.type === 'drag').map(e => e.box)).toEqual([
      { x: 50, y: 70, width: 220, height: 60 },
      { x: 40, y: 400, width: 500, height: 20 },
    ]);
    // The Director asks the same before it drags.
    expect(await page.evaluate(() => window.__cuetakeProbe.grabbed({ x: 60, y: 410 }))).toEqual({ x: 40, y: 400, width: 500, height: 20 });
  } finally { await browser.close(); }
}, 30_000);

test('probe records the pointer path, clicks with their target box and release, drags and typing bursts', async () => {
  const browser = testBrowser();
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 480 } });
    await page.setContent('<button style="position:fixed;left:100px;top:100px;width:80px;height:40px">Go</button><input style="position:fixed;left:300px;top:100px;width:200px;height:30px">');
    const startedAtMs = Date.now();
    await installProbe(page);
    await page.mouse.move(140, 120);
    await page.mouse.click(140, 120, { delay: 100 });
    await page.mouse.move(10, 300);
    await page.mouse.down();
    await page.mouse.move(200, 400, { steps: 5 });
    await page.mouse.up();
    await page.mouse.click(400, 115);
    await page.keyboard.type('abc', { delay: 50 });
    const timeline = await collectTimeline(page, startedAtMs);
    expect(timeline.pointer.length).toBeGreaterThan(5);
    expect(timeline.pointer.every(([t]) => t >= 0)).toBe(true);
    expect(timeline.events.map(e => e.type)).toEqual(['click', 'drag', 'click', 'type']);
    const [click, drag, , typing] = timeline.events;
    expect(click).toMatchObject({ x: 140, y: 120, box: { x: 100, y: 100, width: 80, height: 40 } });
    expect(click.end - click.t).toBeGreaterThanOrEqual(0.09);
    expect(drag).toMatchObject({ from: { x: 10, y: 300 }, to: { x: 200, y: 400 } });
    expect(drag.end).toBeGreaterThanOrEqual(drag.t);
    expect(typing.box).toMatchObject({ x: 300, width: 200 });
    expect(typing.end).toBeGreaterThan(typing.t);
  } finally { await browser.close(); }
}, 30_000);

test('probe records each Dialog from when it shows until it closes, boxed once it has settled, and each menu a press opens, but no dialog that is not modal', async () => {
  const browser = testBrowser();
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 480 } });
    await page.setContent(`<style>
      dialog { width: 300px; height: 200px; padding: 0; border: 0; box-sizing: border-box }
      dialog[open] { animation: rise .3s ease-out }
      @keyframes rise { from { transform: translateY(40px) scale(.9); opacity: 0 } }
      .panel { display: none; position: fixed; left: 400px; top: 50px; width: 150px; height: 100px }
    </style>
    <button id="open" style="position:fixed;left:20px;top:20px;width:80px;height:30px">Open</button>
    <dialog id="d"><button id="pick" style="width:100px;height:30px">Pick</button><button id="close" style="width:100px;height:30px">Close</button>
      <ul role="listbox" id="list" style="display:none;position:fixed;left:200px;top:300px;width:120px;height:90px;margin:0;padding:0"><li role="option">One</li></ul></dialog>
    <div role="dialog" aria-modal="true" class="panel" id="modal"></div>
    <div role="dialog" class="panel" id="plain" style="top:300px"></div>
    <div id="card" style="position:fixed;left:20px;top:360px;width:80px;height:30px"></div>
    <div role="menu" id="ctx" style="display:none;position:fixed;left:110px;top:380px;width:100px;height:60px"></div>
    <script>
      const $ = id => document.getElementById(id);
      $('card').oncontextmenu = event => { event.preventDefault(); $('ctx').style.display = 'block'; };
      $('open').onclick = () => $('d').showModal();
      $('pick').onclick = () => $('list').style.display = 'block';
      $('close').onclick = () => $('d').close();
    </script>`);
    const startedAtMs = Date.now();
    await installProbe(page);
    await page.mouse.click(60, 35);
    await page.waitForTimeout(700);
    await page.mouse.click(220, 155);
    await page.waitForTimeout(400);
    await page.mouse.click(320, 155);
    await page.waitForTimeout(300);
    // A modal shown without a press is a Dialog all the same; one that is not modal never is.
    await page.evaluate(() => document.querySelector('#modal').style.display = 'block');
    await page.waitForTimeout(400);
    await page.evaluate(() => { document.querySelector('#modal').style.display = 'none'; document.querySelector('#plain').style.display = 'block'; });
    await page.waitForTimeout(400);
    // A context menu opens as the right button goes down, before it comes up.
    await page.mouse.move(60, 375);
    await page.mouse.down({ button: 'right' });
    await page.waitForTimeout(150);
    await page.mouse.up({ button: 'right' });
    await page.waitForTimeout(400);
    const timeline = await collectTimeline(page, startedAtMs);
    const clicks = timeline.events.filter(e => e.type === 'click'), dialogs = timeline.events.filter(e => e.type === 'dialog');
    expect(dialogs.map(d => d.box)).toEqual([{ x: 170, y: 140, width: 300, height: 200 }, { x: 400, y: 50, width: 150, height: 100 }]);
    // The dialog shows with the click on Open, its box the one its animation settles on, and closes with
    // the click on Close.
    expect(dialogs[0].t).toBeGreaterThanOrEqual(clicks[0].t);
    expect(dialogs[0].t).toBeLessThan(clicks[0].t + 0.2);
    expect(dialogs[0].end).toBeGreaterThanOrEqual(clicks[2].t);
    expect(dialogs[0].end).toBeLessThan(clicks[2].t + 0.2);
    expect(dialogs[1].end - dialogs[1].t).toBeGreaterThan(0.2);
    // The list Pick opened is a menu beside it, not a Dialog, and so is the context menu.
    expect(timeline.events.filter(e => e.type === 'menu')).toEqual([
      { type: 'menu', t: expect.any(Number), box: { x: 200, y: 300, width: 120, height: 90 } },
      { type: 'menu', t: expect.any(Number), box: { x: 110, y: 380, width: 100, height: 60 } },
    ]);
  } finally { await browser.close(); }
}, 30_000);

test('probe records what a click changed as `change` events boxed once settled, announced where the page announced it, but not the Dialog or menu it opened, a Mask, what follows the pointer, nor changes too small or too large to frame', async () => {
  const browser = testBrowser();
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 480 } });
    await page.setContent(`<style>
      body { margin: 0 }
      li { height: 30px }
      .new { animation: slide .3s ease-out }
      @keyframes slide { from { transform: translateX(-40px); opacity: 0 } }
      dialog { width: 200px; height: 100px; padding: 0; border: 0; box-sizing: border-box }
      .fixed { position: fixed }
      @keyframes fade { from { opacity: 0 } }
      #toast { display: none; left: 440px; top: 400px; width: 180px; height: 50px; animation: fade .6s ease-out }
    </style>
    <div id="cover" class="fixed" style="left:0;top:0;width:640px;height:480px;z-index:-1"></div>
    <button id="add" class="fixed" style="left:20px;top:20px;width:80px;height:30px">Add</button>
    <ul id="rows" class="fixed" style="left:20px;top:80px;width:300px;margin:0;padding:0;list-style:none"><li>First</li></ul>
    <div id="secret" class="fixed" style="left:340px;top:80px;width:120px;height:30px">ada@example.com</div>
    <div role="menu" id="menu" class="fixed" style="display:none;left:120px;top:20px;width:100px;height:60px"></div>
    <div id="dot" class="fixed" style="display:none;left:600px;top:20px;width:4px;height:4px"></div>
    <div id="follower" class="fixed" style="left:0;top:0;width:40px;height:40px;pointer-events:none"></div>
    <div id="toast" class="fixed">Row added</div>
    <p id="status" aria-live="polite" class="fixed" style="left:440px;top:300px;width:180px;height:30px;margin:0"></p>
    <dialog id="d">Saved</dialog>
    <script>
      const $ = id => document.getElementById(id);
      document.addEventListener('pointermove', e => { $('follower').style.left = e.clientX + 'px'; $('follower').style.top = e.clientY + 'px'; });
      $('add').onclick = () => {
        $('add').textContent = 'Added';
        $('rows').insertAdjacentHTML('beforeend', '<li class="new">Second</li>');
        $('toast').style.display = 'block';
        $('status').textContent = '2 rows';
        $('secret').textContent = 'grace@example.com';
        $('menu').style.display = 'block';
        $('dot').style.display = 'block';
        $('cover').style.background = '#eef';
        $('d').showModal();
      };
    </script>`);
    const startedAtMs = Date.now();
    await installProbe(page);
    await page.evaluate(() => window.__cuetakeProbe.watch(0, [document.getElementById('secret')]));
    await page.mouse.move(300, 300);
    await page.mouse.move(60, 35, { steps: 8 });
    await page.mouse.click(60, 35);
    await page.waitForTimeout(1000);
    // The page moves what follows the pointer as the pointer moves, before the click as after it: no change of the click's.
    await page.mouse.move(200, 300, { steps: 8 });
    await page.waitForTimeout(400);
    const timeline = await collectTimeline(page, startedAtMs);
    const [click] = timeline.events.filter(e => e.type === 'click');
    const changes = timeline.events.filter(e => e.type === 'change');
    // The row is only added; the status line in a live region and the toast floating over the page are announced.
    expect(changes.map(({ box, announced }) => [box, announced])).toEqual([
      [{ x: 20, y: 110, width: 300, height: 30 }, undefined],
      [{ x: 440, y: 300, width: 180, height: 30 }, true],
      [{ x: 440, y: 400, width: 180, height: 50 }, true],
    ]);
    for (const change of changes) {
      expect(change.after).toBe(click.t);
      // Recorded once the row has slid in and the toast has faded in.
      expect(change.t).toBeGreaterThanOrEqual(click.t + 0.55);
      expect(change.t).toBeLessThan(click.t + 1);
    }
  } finally { await browser.close(); }
}, 30_000);

test('probe records what typing, a Shortcut and a drop changed, each after its action: one change for a whole typing burst, and a drop once it has settled', async () => {
  const browser = testBrowser();
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 480 } });
    await page.setContent(`<style>
      body { margin: 0 } .fixed { position: fixed }
      .slid { animation: slide .3s ease-out } @keyframes slide { from { transform: translateX(-40px) } }
    </style>
    <input id="q" class="fixed" style="left:20px;top:20px;width:200px;height:30px">
    <div id="results" class="fixed" style="left:20px;top:60px;width:200px"></div>
    <div id="palette" class="fixed" style="display:none;left:300px;top:20px;width:200px;height:100px"></div>
    <div id="card" class="fixed" style="left:300px;top:300px;width:100px;height:40px">Card</div>
    <script>
      const $ = id => document.getElementById(id);
      // Search as you type: the results are drawn again for each key.
      $('q').oninput = () => $('results').innerHTML = $('q').value.split('').map(c => '<div style="height:20px">' + c + '</div>').join('');
      document.addEventListener('keydown', e => { if (e.ctrlKey && e.key === 'k') $('palette').style.display = 'block'; });
      // A tooltip on hover, added to the body as the pointer comes to the card; a ghost follows the pointer while the card is dragged.
      $('card').onmouseenter = () => document.body.insertAdjacentHTML('beforeend', '<div id="tip" class="fixed" style="left:300px;top:260px;width:100px;height:30px">Drag me</div>');
      let ghost = null;
      $('card').onmousedown = () => { $('tip')?.remove(); ghost = document.createElement('div'); ghost.className = 'fixed'; ghost.style.cssText = 'width:100px;height:40px;pointer-events:none'; document.body.append(ghost); };
      document.addEventListener('mousemove', e => { if (ghost) { ghost.style.left = e.clientX + 'px'; ghost.style.top = e.clientY + 'px'; } });
      document.addEventListener('mouseup', () => {
        if (!ghost) return;
        ghost.remove(); ghost = null;
        Object.assign($('card').style, { left: '480px', top: '300px' }); $('card').className = 'fixed slid';
        document.body.insertAdjacentHTML('beforeend', '<div class="fixed" style="left:20px;top:400px;width:180px;height:40px">Moved</div>');
      });
    </script>`);
    const startedAtMs = Date.now();
    await installProbe(page);
    await page.mouse.click(120, 35);
    // A Shortcut in the middle of typing, which the typing's span then holds.
    await page.keyboard.type('abc', { delay: 120 });
    await page.keyboard.press('Control+k');
    await page.waitForTimeout(150);
    await page.keyboard.type('d');
    await page.waitForTimeout(400);
    await page.mouse.move(350, 320, { steps: 4 });
    await page.waitForTimeout(150);
    // A drag held long past the time a change may take to settle.
    await page.mouse.down();
    await page.mouse.move(530, 320, { steps: 10 });
    await page.waitForTimeout(2300);
    await page.mouse.up();
    await page.waitForTimeout(800);
    const timeline = await collectTimeline(page, startedAtMs);
    const [typing] = timeline.events.filter(e => e.type === 'type'), [shortcut] = timeline.events.filter(e => e.type === 'shortcut');
    const [drag] = timeline.events.filter(e => e.type === 'drag'), changes = timeline.events.filter(e => e.type === 'change');
    expect(typing.end).toBeGreaterThan(shortcut.t);
    expect(changes.map(({ box, after }) => ({ box, after }))).toEqual([
      { box: { x: 300, y: 20, width: 200, height: 100 }, after: shortcut.t },
      { box: { x: 20, y: 60, width: 200, height: 80 }, after: typing.t },
      { box: { x: 480, y: 300, width: 100, height: 40 }, after: drag.t },
      { box: { x: 20, y: 400, width: 180, height: 40 }, after: drag.t },
    ]);
    // The card has slid into place before its change is recorded.
    expect(changes[2].t).toBeGreaterThanOrEqual(drag.end + 0.25);
  } finally { await browser.close(); }
}, 30_000);

test('probe records what a drag the page handles itself changed only once it is dropped, never while it is under way', async () => {
  const browser = testBrowser();
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 480 } });
    await page.setContent(`<body style="margin:0">
      <div id="card" draggable="true" style="position:fixed;left:20px;top:20px;width:100px;height:40px">Card</div>
      <div id="zone" style="position:fixed;left:300px;top:200px;width:200px;height:150px"></div>
      <script>
        zone.ondragover = e => { e.preventDefault(); zone.dataset.over = ''; };
        zone.ondrop = e => { e.preventDefault(); delete zone.dataset.over; document.body.insertAdjacentHTML('beforeend', '<div style="position:fixed;left:20px;top:400px;width:180px;height:40px">Dropped</div>'); };
      </script></body>`);
    const startedAtMs = Date.now();
    await installProbe(page);
    await page.mouse.move(70, 40);
    await page.mouse.down();
    await page.mouse.move(400, 275, { steps: 10 });
    // Held past the time a change may take to settle.
    await page.waitForTimeout(2300);
    const droppedAt = (Date.now() - startedAtMs) / 1000;
    await page.mouse.up();
    await page.waitForTimeout(400);
    const changes = (await collectTimeline(page, startedAtMs)).events.filter(e => e.type === 'change');
    // The drop zone the drag lit up and the line the drop added, both seen once dropped.
    expect(changes.map(e => e.box)).toEqual([{ x: 300, y: 200, width: 200, height: 150 }, { x: 20, y: 400, width: 180, height: 40 }]);
    for (const change of changes) expect(change.t).toBeGreaterThanOrEqual(droppedAt);
  } finally { await browser.close(); }
}, 30_000);

test('probe leaves out what changes on the page after the Scenario finished, as the poster\'s screenshot hiding the caret', async () => {
  const browser = testBrowser();
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 480 } });
    await page.setContent(`<body style="margin:0">
      <input id="name" style="position:fixed;left:20px;top:200px;width:300px;height:40px">
      <button id="add" style="position:fixed;left:20px;top:20px;width:80px;height:30px">Add</button>
      <ul id="rows" style="position:fixed;left:20px;top:80px;width:300px;margin:0;padding:0;list-style:none"></ul>
      <script>add.onclick = () => rows.insertAdjacentHTML('beforeend', '<li style="height:30px">Row</li>');</script></body>`);
    const startedAtMs = Date.now();
    await installProbe(page);
    await page.mouse.click(60, 35);
    await page.waitForTimeout(300);
    const finishedAtMs = Date.now();
    await page.screenshot();
    await page.waitForTimeout(300);
    const timeline = await collectTimeline(page, startedAtMs, finishedAtMs);
    expect(timeline.events.filter(e => e.type === 'change').map(e => e.box)).toEqual([{ x: 20, y: 80, width: 300, height: 30 }]);
  } finally { await browser.close(); }
}, 30_000);

test('probe records no `change` for what a click changes by routing to another page in the document, which is the navigation\'s', async () => {
  const browser = testBrowser();
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 480 } });
    await page.route('https://cuetake.test/**', route => route.fulfill({ contentType: 'text/html', body: `<body style="margin:0">
      <button id="go" style="position:fixed;left:20px;top:20px;width:80px;height:30px">Board</button>
      <h1 id="title" style="position:fixed;left:20px;top:80px;width:200px;height:40px;margin:0">Overview</h1>
      <section id="board" hidden style="position:fixed;left:100px;top:160px;width:200px;height:100px">Tasks</section>
      <script>
        go.onclick = () => { history.pushState({}, '', '/board'); title.textContent = 'Board'; board.hidden = false; };
      </script></body>` }));
    await page.goto('https://cuetake.test/');
    const startedAtMs = Date.now();
    await installProbe(page);
    await page.mouse.click(60, 35);
    await page.waitForTimeout(500);
    const timeline = await collectTimeline(page, startedAtMs);
    expect(timeline.events.filter(e => e.type === 'click')).toHaveLength(1);
    expect(timeline.events.filter(e => e.type === 'change')).toEqual([]);
  } finally { await browser.close(); }
}, 30_000);

test('probe records right clicks, and Shortcuts but not typing', async () => {
  const browser = testBrowser();
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 480 } });
    await page.setContent('<div id="board" tabindex="0" style="position:fixed;left:20px;top:20px;width:200px;height:200px"></div><input style="position:fixed;left:300px;top:100px;width:200px;height:30px"><textarea style="position:fixed;left:300px;top:200px;width:200px;height:90px"></textarea>');
    const startedAtMs = Date.now();
    await installProbe(page);
    await page.mouse.click(100, 100, { button: 'right', delay: 50 });
    await page.keyboard.press('Meta+K');
    await page.keyboard.press('r');
    await page.mouse.click(400, 115);
    await page.keyboard.type('Hi there', { delay: 20 });
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Tab');
    await page.mouse.click(400, 115);
    await page.keyboard.press('Enter');
    // In a field of many lines Enter is typing; Escape acts in any field.
    await page.mouse.click(400, 245);
    await page.keyboard.type('One\nTwo', { delay: 20 });
    await page.keyboard.press('Escape');
    const timeline = await collectTimeline(page, startedAtMs);
    const [rightClick] = timeline.events;
    expect(rightClick).toMatchObject({ type: 'click', button: 'right', x: 100, y: 100 });
    expect(rightClick.end - rightClick.t).toBeGreaterThanOrEqual(0.04);
    expect(timeline.events.filter(e => e.type === 'click').map(e => e.button)).toEqual(['right', undefined]);
    const shortcuts = timeline.events.filter(e => e.type === 'shortcut');
    expect(shortcuts.map(e => e.keys)).toEqual([['Meta', 'K'], ['R'], ['Control', 'A'], ['Enter'], ['Escape']]);
    expect(shortcuts.every((e, i) => e.t >= 0 && (i === 0 || e.t >= shortcuts[i - 1].t))).toBe(true);
    // Only keys typed into a field form typing bursts, which the camera follows: no Shortcut, and no key outside a field.
    const typing = timeline.events.filter(e => e.type === 'type');
    expect(typing.map(e => e.box.y)).toEqual([100, 200]);
    // Tab moving on from the field is typing too; Control+A and Enter in it are not.
    expect(typing[0].t).toBeGreaterThan(shortcuts[1].t);
    expect(typing[0].end).toBeGreaterThan(shortcuts[2].t);
    expect(typing[0].end).toBeLessThan(shortcuts[3].t);
    expect(typing[1].end).toBeLessThan(shortcuts[4].t);
    // Typed text never reaches the Timeline.
    expect(JSON.stringify(timeline)).not.toContain('there');
  } finally { await browser.close(); }
}, 30_000);

test('probe records the cursor shape the page asks for, as the browser resolves it', async () => {
  const browser = testBrowser();
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 480 } });
    await page.setContent(`<style>body { margin: 0; font: 16px sans-serif } div { position: fixed }</style>
      <div style="left: 20px; top: 20px"><a href="#">A link</a></div>
      <div style="left: 20px; top: 80px">Plain paragraph text</div>
      <input style="position: fixed; left: 20px; top: 140px; width: 200px">
      <button style="position: fixed; left: 20px; top: 200px">Button text</button>
      <div id="pen" style="left: 300px; top: 20px; width: 100px; height: 100px; cursor: url(data:image/png;base64,AAAA) 4 4, crosshair"></div>
      <div id="board" style="left: 300px; top: 200px; width: 100px; height: 100px"></div>`);
    // A page that sets its cursor from its own pointer handler, as canvas apps do.
    await page.evaluate(() => document.getElementById('board').addEventListener('pointermove', e => { e.currentTarget.style.cursor = 'grab'; }));
    const startedAtMs = Date.now();
    await installProbe(page);
    const visit = async (x, y) => { await page.mouse.move(x, y); await page.waitForTimeout(50); };
    await visit(30, 28); // the link
    await visit(30, 88); // paragraph text
    await visit(500, 400); // empty page
    await visit(60, 150); // the input
    await visit(40, 210); // button text
    await visit(350, 70); // an image cursor with its fallback
    await visit(350, 250); // set by the page's handler
    const { shapes } = await collectTimeline(page, startedAtMs);
    expect(shapes.map(([, shape]) => shape)).toEqual(['pointer', 'text', 'default', 'text', 'default', 'crosshair', 'grab']);
    expect(shapes.every(([t], i) => t >= 0 && (i === 0 || t > shapes[i - 1][0]))).toBe(true);
    // A shape shown before Capture starts is where the Timeline begins.
    const later = await collectTimeline(page, Date.now());
    expect(later.shapes).toEqual([[0, 'grab']]);
  } finally { await browser.close(); }
}, 30_000);

/**
 * Serves `pages` (path → HTML, with PORT replaced) on every loopback name, so 127.0.0.1, localhost and
 * checkout.localhost are three sites and Chromium puts each one's iframes in its own process. Chromium
 * resolves every *.localhost name to loopback itself; 127.0.0.2 would not do, as macOS routes only 127.0.0.1.
 */
/** A local server answering each path with its page's HTML, or with `{ type, body }` for anything else. */
async function sites(pages) {
  const server = createServer((request, response) => {
    const page = pages[request.url] ?? '';
    if (typeof page === 'object') { response.setHeader('content-type', page.type); response.end(page.body); return; }
    response.setHeader('content-type', 'text/html');
    response.end(page.replaceAll('PORT', server.address().port));
  });
  await new Promise(done => server.listen(0, done));
  return { port: server.address().port, close: () => server.close() };
}

test('probe follows input inside cross-origin, nested, late and removed iframes, in top-level CSS pixels', async () => {
  const checkout = '<body style="margin:0"><button id="pay" style="margin:20px;width:100px;height:30px;cursor:pointer">Pay</button><input id="card" style="margin:10px;width:150px"></body>';
  const server = await sites({
    '/': `<body style="margin:0;height:2000px"><div style="height:150px"></div>
      <iframe id="outer" src="http://localhost:PORT/outer" style="border:5px solid;padding:3px;width:400px;height:300px;margin-left:60px"></iframe>
      <div style="position:fixed;left:50%;top:70%;transform:translate(-50%,-50%)"><iframe id="modal" src="http://checkout.localhost:PORT/checkout" style="border:0;width:200px;height:120px"></iframe></div></body>`,
    '/outer': '<body style="margin:0;height:1000px"><div style="height:40px"></div><iframe id="inner" src="http://checkout.localhost:PORT/checkout" style="border:0;width:300px;height:150px;margin-left:30px"></iframe></body>',
    '/checkout': checkout,
  });
  const browser = testBrowser();
  try {
    const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
    await page.goto(`http://127.0.0.1:${server.port}/`);
    const inner = page.frameLocator('#outer').frameLocator('#inner'), modal = page.frameLocator('#modal');
    await inner.locator('#pay').waitFor();
    await modal.locator('#pay').waitFor();
    const startedAtMs = Date.now();
    await installProbe(page);
    // Both the page and the outer frame are scrolled, so the inner frame sits away from where it loaded.
    await page.evaluate(() => scrollTo(0, 40));
    await page.frame({ url: /\/outer$/ }).evaluate(() => scrollTo(0, 15));
    const center = async locator => { const b = await locator.boundingBox(); return { box: b, x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
    await page.mouse.move(20, 20);
    await page.waitForTimeout(50);
    const pay = await center(inner.locator('#pay'));
    await page.mouse.move(pay.x, pay.y, { steps: 4 });
    await page.waitForTimeout(50);
    await page.mouse.click(pay.x, pay.y, { delay: 50 });
    const card = await center(inner.locator('#card'));
    await page.mouse.click(card.x, card.y);
    await page.keyboard.type('4242', { delay: 30 });
    const centered = await center(modal.locator('#pay'));
    await page.mouse.click(centered.x, centered.y);
    // A frame that loads after Capture starts and is removed right after it takes a click.
    await page.evaluate(port => document.body.append(Object.assign(document.createElement('iframe'), { id: 'late', src: `http://localhost:${port}/checkout`, style: 'position:fixed;left:500px;top:20px;border:0;width:200px;height:100px' })), server.port);
    const late = page.frameLocator('#late');
    await late.locator('#pay').waitFor();
    const latePay = await center(late.locator('#pay'));
    await page.mouse.click(latePay.x, latePay.y);
    await page.evaluate(() => document.getElementById('late').remove());
    await page.mouse.move(20, 20, { steps: 3 });
    await page.waitForTimeout(50);
    const timeline = await collectTimeline(page, startedAtMs);
    const clicks = timeline.events.filter(e => e.type === 'click');
    expect(clicks).toHaveLength(4);
    for (const [click, target] of [[clicks[0], pay], [clicks[1], card], [clicks[2], centered], [clicks[3], latePay]]) {
      expect(click.x).toBeCloseTo(target.x, 0);
      expect(click.y).toBeCloseTo(target.y, 0);
    }
    // Boxes measured from layout, frame by frame. Playwright's boundingBox leaves out the outer
    // iframe's border and padding, so it is not the reference here.
    const content = (frame, selector) => frame.evaluate(selector => {
      const e = document.querySelector(selector), r = e.getBoundingClientRect(), style = getComputedStyle(e);
      return { x: r.x + e.clientLeft + parseFloat(style.paddingLeft), y: r.y + e.clientTop + parseFloat(style.paddingTop), width: r.width, height: r.height };
    }, selector);
    const outer = await content(page.mainFrame(), '#outer'), nested = await content(page.frame({ url: /\/outer$/ }), '#inner');
    const inside = page.frames().find(frame => frame.parentFrame()?.url().endsWith('/outer'));
    const shown = async selector => {
      const r = await inside.evaluate(selector => document.querySelector(selector).getBoundingClientRect().toJSON(), selector);
      return { x: outer.x + nested.x + r.x, y: outer.y + nested.y + r.y, width: r.width, height: r.height };
    };
    const [payBox, cardBox] = [await shown('#pay'), await shown('#card')];
    for (const key of ['x', 'y', 'width', 'height']) expect(clicks[0].box[key]).toBeCloseTo(payBox[key], 0);
    const [typing] = timeline.events.filter(e => e.type === 'type');
    for (const key of ['x', 'y', 'width']) expect(typing.box[key]).toBeCloseTo(cardBox[key], 0);
    // The pointer path runs on into the frames rather than stopping at their edge.
    expect(timeline.pointer.some(([, x, y]) => Math.abs(x - pay.x) < 1 && Math.abs(y - pay.y) < 1)).toBe(true);
    // The page, the nested Pay button, the card field, then the modal's and the late frame's Pay buttons
    // (one jump apart, so one change), and the page again.
    expect(timeline.shapes.map(([, shape]) => shape)).toEqual(['default', 'pointer', 'text', 'pointer', 'default']);
    expect(timeline.turned).toEqual([]);
    expect(timeline.unplaced).toEqual([]);
  } finally { await browser.close(); server.close(); }
}, 30_000);

test('probe starts beside a lazy iframe that has not loaded, and follows input in it once it does', async () => {
  // Far below the fold, a lazy iframe holds no document until the page scrolls near it, so an evaluate
  // in it would wait until then.
  const server = await sites({
    '/': '<body style="margin:0"><div style="height:20000px"></div><iframe id="lazy" loading="lazy" src="http://localhost:PORT/form" style="border:0;width:300px;height:100px"></iframe><div style="height:600px"></div></body>',
    '/form': '<body style="margin:0"><button id="go" style="margin:20px;width:100px;height:30px">Go</button></body>',
  });
  const browser = testBrowser();
  try {
    const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
    await page.goto(`http://127.0.0.1:${server.port}/`);
    expect(page.frames().map(frame => frame.url())).toContain('');
    const startedAtMs = Date.now();
    const timedOut = () => new Promise((_, reject) => setTimeout(() => reject(new Error('waited on a frame with no document')), 5_000));
    await Promise.race([installProbe(page), timedOut()]);
    // The Timeline collects while the iframe has still not loaded.
    expect((await Promise.race([collectTimeline(page, startedAtMs), timedOut()])).events).toEqual([]);
    await page.locator('#lazy').scrollIntoViewIfNeeded();
    const go = page.frameLocator('#lazy').locator('#go');
    await go.waitFor();
    const box = await go.boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    const clicks = (await collectTimeline(page, startedAtMs)).events.filter(e => e.type === 'click');
    expect(clicks).toHaveLength(1);
    expect(clicks[0].x).toBeCloseTo(box.x + box.width / 2, 0);
    expect(clicks[0].y).toBeCloseTo(box.y + box.height / 2, 0);
  } finally { await browser.close(); server.close(); }
}, 30_000);

test('probe scales input inside a scaled iframe, and notes one that is rotated', async () => {
  const form = '<body style="margin:0"><button id="go" style="margin:40px;width:100px;height:40px">Go</button></body>';
  const server = await sites({
    '/': `<body style="margin:0">
      <iframe id="small" src="http://localhost:PORT/form" style="border:4px solid;width:400px;height:200px;transform:scale(0.5);transform-origin:0 0;margin:100px"></iframe>
      <iframe id="tilted" src="http://localhost:PORT/form" style="position:fixed;left:350px;top:250px;border:0;width:200px;height:150px;rotate:4deg"></iframe></body>`,
    '/form': form,
  });
  const browser = testBrowser();
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 480 } });
    await page.goto(`http://127.0.0.1:${server.port}/`);
    await page.frameLocator('#small').locator('#go').waitFor();
    await page.frameLocator('#tilted').locator('#go').waitFor();
    const startedAtMs = Date.now();
    await installProbe(page);
    await page.mouse.move(10, 10);
    // Where the button shows: 40 px into the frame's content, which starts inside the 4 px border, at half size.
    const frame = await page.locator('#small').boundingBox(), half = { x: frame.x + 2 + 20, y: frame.y + 2 + 20, width: 50, height: 20 };
    const small = { ...half };
    await page.mouse.click(small.x + 5, small.y + 5);
    const tilted = await page.frameLocator('#tilted').locator('#go').boundingBox();
    await page.mouse.click(tilted.x + tilted.width / 2, tilted.y + tilted.height / 2);
    await page.keyboard.press('Meta+K');
    const timeline = await collectTimeline(page, startedAtMs);
    const [scaled, rotated] = timeline.events.filter(e => e.type === 'click');
    expect(scaled.x).toBeCloseTo(small.x + 5, 0);
    expect(scaled.y).toBeCloseTo(small.y + 5, 0);
    for (const key of ['x', 'y', 'width', 'height']) expect(scaled.box[key]).toBeCloseTo(small[key], 0);
    // Placed as if only scaled, so near but not exactly where it landed, and noted with both keys of Meta+K
    // (Meta, then K, the Shortcut). The two often share a millisecond, which is noted once.
    expect(Math.hypot(rotated.x - (tilted.x + tilted.width / 2), rotated.y - (tilted.y + tilted.height / 2))).toBeLessThan(15);
    const [shortcut] = timeline.events.filter(e => e.type === 'shortcut');
    expect(timeline.events.filter(e => e.type === 'type')).toEqual([]);
    expect(timeline.turned[0]).toBe(rotated.t);
    expect(timeline.turned.at(-1)).toBe(shortcut.t);
    expect(timeline.turned.length).toBeLessThanOrEqual(3);
    expect(timeline.unplaced).toEqual([]);
  } finally { await browser.close(); server.close(); }
}, 30_000);

test('the Director lands inside bordered, nested and scaled cross-origin iframes, and presses where it landed', async () => {
  // The button notes where inside its border box each click arrived.
  const form = `<body style="margin:0"><button id="go" style="margin:30px;width:120px;height:40px;border:3px solid">Go</button>
    <script>window.hits = []; go.onclick = e => hits.push({ x: e.offsetX + go.clientLeft, y: e.offsetY + go.clientTop });</script></body>`;
  const server = await sites({
    '/': `<body style="margin:0">
      <iframe id="bordered" src="http://localhost:PORT/form" style="border:5px solid;padding:3px;width:240px;height:120px;margin:20px"></iframe>
      <iframe id="outer" src="http://localhost:PORT/outer" style="border:6px solid;padding:4px;width:300px;height:200px;margin:20px"></iframe>
      <iframe id="small" src="http://localhost:PORT/form" style="border:4px solid;width:400px;height:200px;transform:scale(0.5);transform-origin:0 0;position:absolute;left:20px;top:300px"></iframe>
      <iframe id="zoomed" src="http://localhost:PORT/form" style="border:4px solid;width:400px;height:200px;scale:0.5;transform-origin:0 0;position:absolute;left:300px;top:300px"></iframe></body>`,
    '/outer': '<body style="margin:0"><iframe id="inner" src="http://checkout.localhost:PORT/form" style="border:2px solid;padding:5px;width:220px;height:120px;margin:10px"></iframe></body>',
    '/form': form,
  });
  const browser = testBrowser();
  try {
    const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
    await page.goto(`http://127.0.0.1:${server.port}/`);
    // Playwright places each of these off, missing the iframes' borders, padding and scale, so it would check their presses at the wrong spot.
    const owners = [page.locator('#bordered'), page.frameLocator('#outer').locator('#inner'), page.locator('#small'), page.locator('#zoomed')];
    const frames = [];
    for (const owner of owners) frames.push(await (await owner.elementHandle()).contentFrame());
    for (const frame of frames) await frame.locator('#go').waitFor();
    // Where each glide ends: the Director moves with page.mouse, and Playwright presses without it.
    const moves = [], move = page.mouse.move.bind(page.mouse);
    page.mouse.move = (x, y, options) => { moves.push({ x, y, ms: Date.now() }); return move(x, y, options); };
    const startedAtMs = Date.now();
    await installProbe(page);
    const d = createDirector(followTabs(page), { startedAt: startedAtMs, fps: 60, speed: 4 }, { focus: [], wide: [], said: [], forwarded: [], pointer: [] });
    for (const frame of frames) await d.click(frame.locator('#go'));
    const timeline = await collectTimeline(page, startedAtMs);
    const clicks = timeline.events.filter(e => e.type === 'click');
    expect(clicks).toHaveLength(4);
    for (const [i, scale] of [1, 1, 0.5, 0.5].entries()) {
      const click = clicks[i], landed = moves.filter(m => m.ms <= startedAtMs + click.t * 1000).at(-1);
      // Pressed where the glide ended, so the Cursor does not jump at the press.
      expect(Math.hypot(click.x - landed.x, click.y - landed.y)).toBeLessThan(1);
      // The button took the click there: where it arrived, mapped back up, is where it was pressed.
      const hits = await frames[i].evaluate(() => hits);
      expect(hits).toHaveLength(1);
      expect(Math.abs(click.box.x + hits[0].x * scale - click.x)).toBeLessThan(1.5);
      expect(Math.abs(click.box.y + hits[0].y * scale - click.y)).toBeLessThan(1.5);
      expect(click.x - click.box.x).toBeGreaterThan(click.box.width * 0.2);
      expect(click.x - click.box.x).toBeLessThan(click.box.width * 0.8);
    }
  } finally { await browser.close(); server.close(); }
}, 30_000);

test('a double-click selects a word and reaches the page as one, with both presses on the Timeline', async () => {
  const browser = testBrowser();
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 480 } });
    await page.setContent('<p style="position:absolute;left:200px;top:200px">Doubleclick</p><script>heard = []; for (const type of ["click", "dblclick"]) addEventListener(type, () => heard.push(type));</script>');
    const startedAtMs = Date.now();
    await installProbe(page);
    const d = createDirector(followTabs(page), { startedAt: startedAtMs, fps: 60, speed: 4 }, { focus: [], wide: [], said: [], forwarded: [], pointer: [] });
    await d.click(page.getByText('Doubleclick'), { double: true });
    expect(await page.evaluate(() => [heard, String(getSelection()).trim()])).toEqual([['click', 'click', 'dblclick'], 'Doubleclick']);
    const [first, second] = (await collectTimeline(page, startedAtMs)).events.filter(event => event.type === 'click');
    expect([second.x, second.y]).toEqual([first.x, first.y]);
    expect(second.t).toBeGreaterThan(first.end);
  } finally { await browser.close(); }
}, 30_000);

/** A VP9 WebM of a black 640×480 stage with a red square, recorded like a real Source; the square turns green `greenAt` seconds in. */
async function syntheticSource(browser, seconds, greenAt = Infinity) {
  const page = await browser.newPage();
  const base64 = await page.evaluate(async ([ms, greenMs]) => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 640, height: 480 });
    const ctx = canvas.getContext('2d'), started = performance.now();
    const paint = () => { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 640, 480); ctx.fillStyle = performance.now() - started >= greenMs ? '#0f0' : '#f00'; ctx.fillRect(480, 200, 40, 40); };
    paint();
    const recorder = new MediaRecorder(canvas.captureStream(30), { mimeType: 'video/webm;codecs=vp9' });
    const chunks = [];
    recorder.ondataavailable = e => chunks.push(e.data);
    const timer = setInterval(paint, 33);
    recorder.start();
    await new Promise(r => setTimeout(r, ms));
    recorder.stop();
    await new Promise(r => { recorder.onstop = r; });
    clearInterval(timer);
    const bytes = new Uint8Array(await new Blob(chunks).arrayBuffer());
    let binary = '';
    for (const b of bytes) binary += String.fromCharCode(b);
    return btoa(binary);
  }, [seconds * 1000, greenAt * 1000]);
  await page.close();
  return Buffer.from(base64, 'base64');
}

/**
 * A VP9 WebM of a 640×480 stage recorded like a real Source, of a light page beside a dark one: its
 * left half white with black bars as text, at CSS 20, 50 and 20, 180, 120 wide and 10 high; its right
 * half near black, #101010, with a white bar at CSS 180, 50.
 */
async function textSource(browser, seconds) {
  const page = await browser.newPage();
  const base64 = await page.evaluate(async ms => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 640, height: 480 });
    const ctx = canvas.getContext('2d');
    const paint = () => {
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 320, 480); ctx.fillStyle = '#101010'; ctx.fillRect(320, 0, 320, 480);
      ctx.fillStyle = '#000'; ctx.fillRect(40, 100, 240, 20); ctx.fillRect(40, 360, 240, 20);
      ctx.fillStyle = '#fff'; ctx.fillRect(360, 100, 240, 20);
    };
    paint();
    const recorder = new MediaRecorder(canvas.captureStream(30), { mimeType: 'video/webm;codecs=vp9' });
    const chunks = [];
    recorder.ondataavailable = e => chunks.push(e.data);
    const timer = setInterval(paint, 33);
    recorder.start();
    await new Promise(r => setTimeout(r, ms));
    recorder.stop();
    await new Promise(r => { recorder.onstop = r; });
    clearInterval(timer);
    const bytes = new Uint8Array(await new Blob(chunks).arrayBuffer());
    let binary = '';
    for (const b of bytes) binary += String.fromCharCode(b);
    return btoa(binary);
  }, seconds * 1000);
  await page.close();
  return Buffer.from(base64, 'base64');
}

/** RGB values of a PNG at the given output pixels. */
async function pixelsAt(browser, png, points) {
  const page = await browser.newPage();
  try {
    return await page.evaluate(async ([data, points]) => {
      const image = new Image();
      image.src = `data:image/png;base64,${data}`;
      await image.decode();
      const ctx = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height }).getContext('2d');
      ctx.drawImage(image, 0, 0);
      return points.map(([x, y]) => [...ctx.getImageData(x, y, 1, 1).data.slice(0, 3)]);
    }, [png.toString('base64'), points]);
  } finally { await page.close(); }
}

test('Capture keeps one Source and one Timeline through a full navigation and a reload', async () => {
  const page = color => `<title>${color}</title><body style="margin:0;background:${color}"><a href="/next" style="display:block;width:320px;height:240px">Next</a></body>`;
  const server = await sites({ '/': page('rgb(220,30,30)'), '/next': page('rgb(30,180,60)') });
  const dir = await fs.mkdtemp(join(tmpdir(), 'cuetake-navigate-'));
  const browser = testBrowser();
  try {
    const { sessionId } = await startRecording(`http://127.0.0.1:${server.port}/`, { width: 640, height: 400, resolutionScale: 1, fps: 30, outputDir: dir, deferCapture: true });
    const recorded = getRecordingPage(sessionId);
    const started = await beginCapture(sessionId), startedAtMs = Date.parse(started.startedAt), beginCaptureUrl = started.url;
    await recorded.waitForTimeout(500);
    await Promise.all([recorded.waitForURL('**/next'), recorded.mouse.click(100, 100)]);
    await recorded.waitForTimeout(500);
    await recorded.reload();
    await recorded.waitForTimeout(300);
    await recorded.mouse.move(200, 50, { steps: 4 });
    await recorded.waitForTimeout(500);
    const timeline = await collectTimeline(recorded, startedAtMs);
    const { durationSeconds, tabs: [{ path, navigations, start, stats: capture }] } = await stopRecording(sessionId);
    // Both loads are noted, in order, each from its request until its document loaded.
    expect(navigations.map(n => new URL(n.url).pathname)).toEqual(['/next', '/next']);
    expect(navigations[0].t).toBeGreaterThan(0.4);
    for (const n of navigations) expect(n.end).toBeGreaterThanOrEqual(n.t);
    expect(navigations[1].t).toBeGreaterThan(navigations[0].end);
    // The stats count from the Tab's Source, which its `start` places on the Timeline.
    const at = s => Math.round((s + start) * 1000) / 1000;
    expect(capture.navigations.map(({ t, end, commit, url }) => ({ t: at(t), end: at(end), commit: at(commit), url }))).toEqual(navigations);
    // Each took its address between its request and its load; the reload stays on /next.
    for (const n of navigations) expect(n.commit).toBeGreaterThanOrEqual(n.t);
    for (const n of navigations) expect(n.commit).toBeLessThanOrEqual(n.end);
    expect((await beginCaptureUrl)).toBe(`http://127.0.0.1:${server.port}/`);
    // The probe saw input on both documents, on the one clock from the start of Capture.
    expect(timeline.events.filter(e => e.type === 'click')).toHaveLength(1);
    expect(timeline.pointer.at(-1)).toEqual([expect.any(Number), 200, 50]);
    expect(timeline.pointer.at(-1)[0]).toBeGreaterThan(navigations[1].end);
    // The Source kept recording after each load, and shows the first page, then the second.
    // The reloaded document's first paint is captured as it commits, which Node may hear of a little later.
    expect(capture.frames.some(f => f.timeMs / 1000 > navigations[1].t)).toBe(true);
    expect(capture.settings.width).toBe(640);
    expect(durationSeconds).toBeGreaterThan(navigations[1].end);
    const [before] = await pixelsAt(browser, await extractFrame(path, 0.2), [[300, 220]]);
    const [after] = await pixelsAt(browser, await extractFrame(path, durationSeconds - 0.2), [[300, 220]]);
    expect(before[0]).toBeGreaterThan(180);
    expect(after[1]).toBeGreaterThan(150);
    expect(after[0]).toBeLessThan(80);
    expect(capture.pageFrames.length).toBeGreaterThan(0);
  } finally { await cleanup(); await browser.close(); server.close(); await fs.rm(dir, { recursive: true, force: true }); }
}, 60_000);

test('after a page change the Director holds the next action the camera follows until the camera can be on it in the Final', async () => {
  const page = (color, next) => `<body style="margin:0;background:${color}"><a href="${next}" style="display:block;width:200px;height:100px">Next</a><button style="margin:200px">Go</button></body>`;
  const server = await sites({ '/': page('rgb(220,30,30)', '/next'), '/next': page('rgb(30,180,60)', '/last'), '/last': page('rgb(30,60,200)', '/') });
  const dir = await fs.mkdtemp(join(tmpdir(), 'cuetake-navigation-pace-'));
  try {
    const { sessionId } = await startRecording(`http://127.0.0.1:${server.port}/`, { width: 640, height: 400, resolutionScale: 1, fps: 30, outputDir: dir, deferCapture: true });
    const recorded = getRecordingPage(sessionId);
    const capture = await beginCapture(sessionId), startedAtMs = Date.parse(capture.startedAt);
    const notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [] }, edit = withDefaults({});
    const d = createDirector(capture.tabs, { startedAt: startedAtMs, fps: 30, speed: 4, edit }, notes);
    // A click on a link, then a click on the new page; then a load fast-forwarded, then a focus.
    await d.click(d.page.getByRole('link'));
    await d.page.waitForURL('**/next');
    await d.click(d.page.getByRole('button'));
    await d.fastForward(() => d.page.goto(`http://127.0.0.1:${server.port}/last`));
    await d.focus(await d.page.getByRole('button').boundingBox());
    const timeline = await collectTimeline(recorded, startedAtMs);
    const { tabs: [{ navigations }] } = await stopRecording(sessionId);
    const [first, second] = navigations.filter(n => n.t > 0), { lead, rest } = edit.camera, easeOut = easeOutSeconds(edit.camera);
    const clicks = timeline.events.filter(e => e.type === 'click');
    expect(clicks).toHaveLength(2);
    // No sooner than the camera has eased out, the page has loaded, the camera has rested and headed in.
    expect(clicks[1].t).toBeGreaterThanOrEqual(Math.max(first.t + easeOut, first.end) + rest + lead - 0.01);
    // The second load plays faster in the Final, so the focus waits only for what the Final shows of it.
    const map = timeMap(notes.forwarded.map(({ t, end, rate }) => ({ start: t, end, rate })), 60);
    const due = Math.max(map.outputAt(second.t) + easeOut, map.outputAt(second.end)) + rest + lead;
    expect(map.outputAt(notes.focus[0].t)).toBeGreaterThanOrEqual(due - 0.01);
    expect(map.outputAt(notes.focus[0].t)).toBeLessThan(due + 0.2);
  } finally { await cleanup(); server.close(); await fs.rm(dir, { recursive: true, force: true }); }
}, 60_000);

test('a human check stops Capture, waits for the user in a headed window, and the Take is recorded again past it', async () => {
  // A check as Cloudflare answers one, `cf-mitigated: challenge`, that passes on its own as its non-interactive check does:
  // its page sets a cookie and reloads. Only the start page and /next are held back.
  const asked = [];
  const server = createServer((request, response) => {
    response.setHeader('content-type', 'text/html');
    const cleared = /cleared=1/.test(request.headers.cookie ?? '');
    if (request.url !== '/favicon.ico') asked.push(`${request.url} ${cleared ? 'cleared' : 'held'}`);
    if (!cleared && request.url !== '/favicon.ico') {
      response.writeHead(403, { 'cf-mitigated': 'challenge' });
      return response.end('<title>Just a moment...</title><script>setTimeout(() => { document.cookie = "cleared=1; path=/"; location.reload(); }, 300)</script>');
    }
    response.end(request.url === '/next' ? '<body style="margin:0;background:rgb(30,180,60)"><h1>Next</h1></body>' : '<body style="margin:0"><h1>Start</h1><a href="/next">Next</a></body>');
  });
  await new Promise(done => server.listen(0, done));
  const dir = await fs.mkdtemp(join(tmpdir(), 'cuetake-check-'));
  try {
    const config = {
      name: 'check', url: `http://127.0.0.1:${server.address().port}/`, viewport: { width: 640, height: 400 }, capture: { fps: 30, resolutionScale: 1 },
      output: { width: 640, height: 400 }, frame: { padding: 0, radius: 0, chrome: false, background: [], effects: [] }, camera: { endWide: 0 },
    };
    await fs.writeFile(join(dir, 'check.mjs'), `export const config = ${JSON.stringify(config)};
export async function run(d) {
  await d.wait(300);
  await d.click(d.page.getByRole('link'), { focus: false });
  await d.page.getByRole('heading', { name: 'Next' }).waitFor();
  await d.wait(300);
}
`);
    const take = join(dir, 'take');
    const result = await recordScenario(join(dir, 'check.mjs'), take);
    expect(result.checked.hosts).toEqual([`127.0.0.1:${server.address().port}`]);
    // Held back headless at the start page, passed in the headed window, then recorded past it with the cookie.
    expect(asked.slice(0, 3)).toEqual(['/ held', '/ held', '/ cleared']);
    expect(asked.slice(3)).toEqual(['/ cleared', '/next cleared']);
    const timeline = JSON.parse(await fs.readFile(join(take, 'timeline.json'), 'utf8'));
    expect(timeline.events.filter(event => event.type === 'navigate').map(event => new URL(event.url).pathname)).toEqual(['/next']);
    expect((await fs.readdir(take)).filter(name => name.startsWith('recording-'))).toEqual([]);
    expect(result.verification.passed).toBe(true);
  } finally {
    server.close();
    await fs.rm(dir, { recursive: true, force: true });
  }
}, 120_000);

test('on a canvas, a point is clicked and a drag stops on its way; a Mark made there names its frame and box in the Final of a plate', async () => {
  // A square the pointer drags, red until a click on it turns it green.
  const server = createServer((request, response) => {
    response.setHeader('content-type', 'text/html');
    response.end(`<body style="margin:0"><canvas width="540" height="960" style="display:block"></canvas><script>
      const c = document.querySelector('canvas').getContext('2d'); let at = { x: 100, y: 200 }, color = 'rgb(220,30,30)', held = false, moved = false;
      const paint = () => { c.fillStyle = 'white'; c.fillRect(0, 0, 540, 960); c.fillStyle = color; c.fillRect(at.x - 50, at.y - 50, 100, 100); };
      onpointerdown = e => { held = true; moved = false; }; onpointermove = e => { if (held) { at = { x: e.clientX, y: e.clientY }; moved = true; paint(); } };
      onpointerup = e => { if (!moved) color = 'rgb(30,180,60)'; held = false; paint(); }; paint();
    </script></body>`);
  });
  await new Promise(done => server.listen(0, done));
  const dir = await fs.mkdtemp(join(tmpdir(), 'cuetake-plate-')), browser = testBrowser();
  try {
    const config = { name: 'plate', url: `http://127.0.0.1:${server.address().port}/`, look: 'plate-vertical', capture: { fps: 30 }, cursor: false };
    await fs.writeFile(join(dir, 'plate.mjs'), `export const config = ${JSON.stringify(config)};
export async function run(d) {
  await d.click({ x: 100, y: 200 });
  await d.wait(200);
  await d.mark('green', { x: 50, y: 150, width: 100, height: 100 });
  await d.drag({ x: 100, y: 200 }, { x: 140, y: 800 }, { duration: 300, via: [{ x: 400, y: 500, hold: async () => {
    await d.wait(300);
    await d.mark('stopped', { x: 350, y: 450, width: 100, height: 100 });
    await d.mark('canvas', d.page.locator('canvas'));
    await d.wait(300);
  } }] });
}
`);
    const take = join(dir, 'take'), { verification } = await recordScenario(join(dir, 'plate.mjs'), take);
    expect(verification.media).toMatchObject({ width: 1080, height: 1920 });
    expect(verification.marks.map(({ name, box }) => [name, box])).toEqual([
      ['green', { x: 100, y: 300, width: 200, height: 200 }], ['stopped', { x: 700, y: 900, width: 200, height: 200 }], ['canvas', { x: 0, y: 0, width: 1080, height: 1920 }],
    ]);
    const green = ([r, g, b]) => g > 150 && r < 80 && b < 100, white = ([r, g, b]) => Math.min(r, g, b) > 235;
    for (const { t, frame, box } of verification.marks.slice(0, 2)) {
      expect(frame).toBe(Math.round(t * 30));
      const middle = [box.x + box.width / 2, box.y + box.height / 2], points = [middle, [box.x + 12, box.y + 12], [box.x + box.width - 12, box.y + box.height - 12], [box.x - 12, middle[1]], [box.x + box.width + 12, middle[1]]];
      const pixels = await pixelsAt(browser, await extractFrame(join(take, 'final.mp4'), t), points);
      expect(pixels.map(pixel => green(pixel) ? 'green' : white(pixel) ? 'white' : pixel)).toEqual(['green', 'green', 'green', 'white', 'white']);
    }
  } finally {
    await browser.close();
    server.close();
    await fs.rm(dir, { recursive: true, force: true });
  }
}, 60_000);

test('a page as narrow as a phone, which no browser window is, fills its Source and sees no opener', async () => {
  const server = createServer((request, response) => {
    response.setHeader('content-type', 'text/html');
    response.end('<body style="margin:0;height:100vh;box-sizing:border-box;border:10px solid rgb(220,30,30)"></body>');
  });
  await new Promise(done => server.listen(0, done));
  const dir = await fs.mkdtemp(join(tmpdir(), 'cuetake-phone-')), browser = testBrowser();
  try {
    const config = { name: 'phone', url: `http://127.0.0.1:${server.address().port}/`, look: 'plate-vertical', viewport: { width: 390, height: 844 }, output: { width: 780, height: 1688 }, capture: { fps: 30 }, cursor: false };
    await fs.writeFile(join(dir, 'phone.mjs'), `export const config = ${JSON.stringify(config)};
export async function run(d) {
  await d.wait(500);
  if (await d.page.evaluate(() => innerWidth !== 390 || innerHeight !== 844 || window.opener)) throw new Error('not a phone page of its own');
}
`);
    const take = join(dir, 'take'), { verification } = await recordScenario(join(dir, 'phone.mjs'), take);
    expect(verification.warnings).toEqual([]);
    const pixels = await pixelsAt(browser, await extractFrame(join(take, 'final.mp4'), 0.4), [[8, 844], [771, 844], [390, 8], [390, 1679], [390, 844]]);
    expect(pixels.map(([r, g]) => r > 180 && g < 80 ? 'edge' : 'page')).toEqual(['edge', 'edge', 'edge', 'edge', 'page']);
  } finally {
    await browser.close();
    server.close();
    await fs.rm(dir, { recursive: true, force: true });
  }
}, 60_000);

test('a click returns before the page it loads commits, so a fast-forward after it covers a slow load and shortens the Final', async () => {
  // The server takes 2 s to answer for /slow.
  const server = createServer((request, response) => {
    response.setHeader('content-type', 'text/html');
    const body = request.url === '/slow' ? '<body style="margin:0;background:rgb(30,180,60)"><h1>Slow</h1></body>' : '<body style="margin:0"><a href="/slow" style="display:block;width:200px;height:100px">Slow</a></body>';
    setTimeout(() => response.end(body), request.url === '/slow' ? 2000 : 0);
  });
  await new Promise(done => server.listen(0, done));
  const dir = await fs.mkdtemp(join(tmpdir(), 'cuetake-slow-load-'));
  try {
    const config = {
      name: 'slow', url: `http://127.0.0.1:${server.address().port}/`, viewport: { width: 640, height: 400 }, capture: { fps: 30, resolutionScale: 1 },
      output: { width: 640, height: 400 }, frame: { padding: 0, radius: 0, chrome: false, background: [], effects: [] }, camera: { endWide: 0 },
    };
    await fs.writeFile(join(dir, 'slow.mjs'), `export const config = ${JSON.stringify(config)};
export async function run(d) {
  await d.wait(300);
  await d.click(d.page.getByRole('link'), { focus: false });
  await d.fastForward(() => d.page.getByRole('heading').waitFor(), { rate: 4 });
  await d.wait(300);
}
`);
    const take = join(dir, 'take');
    const { verification } = await recordScenario(join(dir, 'slow.mjs'), take);
    const read = name => fs.readFile(join(take, name), 'utf8').then(JSON.parse);
    const [timeline, edit] = await Promise.all(['timeline.json', 'edit.json'].map(read));
    const load = timeline.events.find(event => event.type === 'navigate' && event.url.endsWith('/slow'));
    const [click] = timeline.events.filter(event => event.type === 'click');
    const [span] = edit.fastForward;
    // The span starts after the click, not once the page commits, and lasts until the heading shows.
    expect(load.commit - load.t).toBeGreaterThan(1.9);
    expect(span.start).toBeGreaterThanOrEqual(click.end);
    expect(span.start).toBeLessThan(load.t + 0.5);
    expect(span.end).toBeGreaterThanOrEqual(load.commit);
    // The Final plays the load faster, easing to 4 times and back (time-map.js), so it is shorter than the Timeline.
    expect(span.end - span.start).toBeGreaterThan(1.5);
    expect(verification.media.duration).toBeCloseTo(timeMap(edit.fastForward, timeline.duration).duration, 1);
    expect(verification.media.duration).toBeLessThan(timeline.duration - 1);
    // Each d.wait is a Hold the Timeline keeps, the first before the click and the last after the load.
    const holds = timeline.events.filter(event => event.type === 'hold');
    expect(holds).toHaveLength(2);
    expect(holds[0].end).toBeLessThanOrEqual(click.t);
    expect(holds[1].t).toBeGreaterThanOrEqual(span.end);
    for (const { t, end } of holds) expect(end - t).toBeCloseTo(0.3, 1);
  } finally { await cleanup(); server.close(); await fs.rm(dir, { recursive: true, force: true }); }
}, 120_000);

test('Capture notes the same-document navigations that change the page, but not a replaceState', async () => {
  const page = '<body style="margin:0;height:3000px"><a id="pricing" href="#pricing" style="display:block;width:320px;height:240px">Pricing</a></body>';
  const server = await sites({ '/': page });
  const dir = await fs.mkdtemp(join(tmpdir(), 'cuetake-same-document-'));
  try {
    const { sessionId } = await startRecording(`http://127.0.0.1:${server.port}/`, { width: 640, height: 400, resolutionScale: 1, fps: 30, outputDir: dir, deferCapture: true });
    const recorded = getRecordingPage(sessionId);
    await beginCapture(sessionId);
    await recorded.waitForTimeout(300);
    await recorded.evaluate(() => history.pushState({}, '', '/courses'));        // a router changing pages
    await recorded.waitForTimeout(200);
    await recorded.evaluate(() => history.replaceState({}, '', '/courses?q=a'));  // a search box syncing the address
    await recorded.waitForTimeout(200);
    await recorded.mouse.click(100, 100);                                          // a fragment jump
    await recorded.waitForTimeout(200);
    await recorded.goBack();                                                       // back within the document
    await recorded.waitForTimeout(300);
    const { tabs: [{ navigations }] } = await stopRecording(sessionId);
    const moved = navigations.filter(n => n.sameDocument);
    expect(moved.map(n => { const url = new URL(n.url); return url.pathname + url.search + url.hash; })).toEqual(['/courses', '/courses?q=a#pricing', '/courses?q=a']);
    for (const n of moved) expect([n.end, n.commit]).toEqual([n.t, n.t]);
    expect(moved[0].t).toBeGreaterThan(0.2);
    expect(moved.every((n, i) => i === 0 || n.t > moved[i - 1].t + 0.15)).toBe(true);
    // None loads a document.
    expect(navigations.filter(n => !n.sameDocument)).toEqual([]);
  } finally { await cleanup(); server.close(); await fs.rm(dir, { recursive: true, force: true }); }
}, 60_000);

test('Capture notes a failed navigation that shows an error page as a page load, and a download as none', async () => {
  const server = createServer((request, response) => {
    if (request.url === '/report.pdf') { response.setHeader('content-disposition', 'attachment; filename="report.pdf"'); response.end('%PDF'); return; }
    if (request.url === '/down') { request.socket.destroy(); return; }
    response.setHeader('content-type', 'text/html');
    response.end('<body style="margin:0">Home</body>');
  });
  await new Promise(done => server.listen(0, done));
  const dir = await fs.mkdtemp(join(tmpdir(), 'cuetake-failed-navigation-'));
  try {
    const { sessionId } = await startRecording(`http://127.0.0.1:${server.address().port}/`, { width: 640, height: 400, resolutionScale: 1, fps: 30, outputDir: dir, deferCapture: true });
    const recorded = getRecordingPage(sessionId);
    await beginCapture(sessionId);
    await recorded.waitForTimeout(300);
    await recorded.evaluate(() => { location.href = '/report.pdf'; });
    await recorded.waitForTimeout(300);
    await recorded.evaluate(() => { location.href = '/down'; });
    await recorded.waitForTimeout(500);
    const { tabs: [{ navigations }] } = await stopRecording(sessionId);
    const [download, failed] = navigations.map(n => ({ ...n, path: new URL(n.url).pathname }));
    // The download leaves the page as it was: it never takes an address.
    expect(download).toMatchObject({ path: '/report.pdf' });
    expect(download).not.toHaveProperty('commit');
    // The failed load replaces the page with Chromium's error page, under the address it failed on.
    expect(failed.path).toBe('/down');
    expect(failed.commit).toBeGreaterThanOrEqual(failed.t);
    expect(failed.end).toBeGreaterThanOrEqual(failed.commit);
  } finally { await cleanup(); server.close(); await fs.rm(dir, { recursive: true, force: true }); }
}, 60_000);

test('the Tab\'s Source sits on the Timeline where its first frame was captured, so the page changes in it when the Timeline says', async () => {
  // The page turns white, then black, noting each moment on the clock the Timeline counts from.
  const server = await sites({ '/': '<body style="margin:0;background:#000"><script>window.flips = []; window.flip = color => requestAnimationFrame(now => { document.body.style.background = color; flips.push(performance.timeOrigin + now); });</script></body>' });
  const dir = await fs.mkdtemp(join(tmpdir(), 'cuetake-start-'));
  const browser = testBrowser();
  try {
    // The recorder's start event comes only once the first frame is encoded, longer after it at the larger scale.
    const { sessionId } = await startRecording(`http://127.0.0.1:${server.port}/`, { width: 640, height: 400, resolutionScale: 2, fps: 60, outputDir: dir, deferCapture: true });
    const recorded = getRecordingPage(sessionId), startedAtMs = Date.parse((await beginCapture(sessionId)).startedAt);
    for (const color of ['#fff', '#000']) { await recorded.waitForTimeout(500); await recorded.evaluate(color => window.flip(color), color); }
    await recorded.waitForTimeout(400);
    const flips = await recorded.evaluate(() => window.flips);
    const { tabs: [{ path, start, stats }] } = await stopRecording(sessionId);
    expect(start).toBe(Math.round(Date.parse(stats.startedAt) - startedAtMs) / 1000);
    // Each change is in the Source within the 25 ms that painting and capturing it take, and not before.
    for (const [i, ms] of flips.entries()) {
      const at = (ms - startedAtMs) / 1000 - start, white = i === 0;
      const [[before]] = await pixelsAt(browser, await extractFrame(path, at - 0.02), [[320, 200]]);
      const [[after]] = await pixelsAt(browser, await extractFrame(path, at + 0.025), [[320, 200]]);
      expect([before > 128, after > 128]).toEqual([!white, white]);
    }
  } finally { await cleanup(); await browser.close(); server.close(); await fs.rm(dir, { recursive: true, force: true }); }
}, 60_000);

/** A page that plays a 440 Hz tone at half of full scale from a click anywhere on it until `stop()`. */
const tonePage = (color = 'rgb(30,30,30)') => `<body style="margin:0;background:${color}"><button id="play" style="position:fixed;inset:0;opacity:0">Play</button><script>
  document.querySelector('#play').onclick = () => {
    const context = new AudioContext(), tone = new OscillatorNode(context, { frequency: 440 });
    tone.connect(new GainNode(context, { gain: 0.5 })).connect(context.destination);
    tone.start();
    window.played = performance.timeOrigin + performance.now();
    window.stop = () => tone.stop();
  };
</script></body>`;

test('Capture records the Tab\'s Sound unprocessed into its Source, on the Source\'s clock, asking Chromium not to play it aloud', async () => {
  const server = await sites({ '/': tonePage() });
  const dir = await fs.mkdtemp(join(tmpdir(), 'cuetake-sound-'));
  const browser = testBrowser();
  try {
    const { sessionId } = await startRecording(`http://127.0.0.1:${server.port}/`, { width: 640, height: 400, resolutionScale: 1, fps: 30, outputDir: dir, deferCapture: true });
    const recorded = getRecordingPage(sessionId);
    await beginCapture(sessionId);
    await recorded.waitForTimeout(600);
    await recorded.mouse.click(320, 200);
    await recorded.waitForTimeout(800);
    const played = await recorded.evaluate(() => window.played);
    const { tabs: [{ path, stats }] } = await stopRecording(sessionId);
    expect(stats.audio).toMatchObject({ echoCancellation: false, noiseSuppression: false, autoGainControl: false, suppressLocalAudioPlayback: true });
    // The tone starts in the Source after the page started it, by at least the lag Render takes back (SOUND_LAG):
    // a Chromium that records Sound sooner would make the Final's Sound early.
    const at = (played - Date.parse(stats.startedAt)) / 1000;
    const [before, after] = await audioLevels(browser, path, [[at - 0.4, at - 0.1], [at + 0.15, at + 0.6]], sourceAudio);
    expect(before).toBeLessThan(0.01);
    expect(after).toBeGreaterThan(0.2);
    const [onset] = await audioOnsets(browser, path, [at - 0.3], sourceAudio);
    expect(onset - at).toBeGreaterThanOrEqual(SOUND_LAG);
    expect(onset - at).toBeLessThanOrEqual(0.06);
  } finally { await cleanup(); await browser.close(); server.close(); await fs.rm(dir, { recursive: true, force: true }); }
}, 60_000);

test('Capture records the picture alone when tab capture gives no audio track, noting that the Source has no Sound', async () => {
  const server = await sites({ '/': tonePage() });
  const dir = await fs.mkdtemp(join(tmpdir(), 'cuetake-unsounded-'));
  const browser = await chromium.launch({ headless: true, channel: 'chromium', ignoreDefaultArgs: ['--mute-audio'], args: captureArgs });
  try {
    const page = await (await browser.newContext({ viewport: { width: 640, height: 400 } })).newPage();
    await page.goto(`http://127.0.0.1:${server.port}/`);
    const recorder = await openRecorder(page);
    // As a browser that cannot capture a tab's audio does.
    await recorder.evaluate(() => {
      const capture = navigator.mediaDevices.getDisplayMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getDisplayMedia = async constraints => {
        const stream = await capture(constraints);
        for (const track of stream.getAudioTracks()) { track.stop(); stream.removeTrack(track); }
        return stream;
      };
    });
    expect((await startTabCapture(page, recorder, { width: 640, height: 400, fps: 30, path: join(dir, 'source.mp4') })).audio).toBeNull();
    await page.waitForTimeout(600);
    const stats = await stopTabCapture(page);
    expect(stats.audio).toBeNull();
    expect(stats.frames.length).toBeGreaterThan(0);
    const source = new Input({ formats: ALL_FORMATS, source: new BufferSource(await fs.readFile(join(dir, 'source.mp4'))) });
    expect(await source.getPrimaryVideoTrack()).not.toBeNull();
    expect(await source.getPrimaryAudioTrack()).toBeNull();
  } finally { await browser.close(); server.close(); await fs.rm(dir, { recursive: true, force: true }); }
}, 60_000);

/** The codec string's prefix for each of Mediabunny's codec names. */
const CODEC_PREFIX = { avc: 'avc1', hevc: 'hvc1', vp9: 'vp09' };

test('Capture encodes a Source in hardware H.264 where it fits, and in HEVC or VP9 past the 4096×2304 H.264 takes', async () => {
  const server = await sites({ '/': '<body style="margin:0;background:linear-gradient(90deg,#123,#c84)"></body>' });
  const dir = await fs.mkdtemp(join(tmpdir(), 'cuetake-encoders-'));
  const browser = await chromium.launch({ headless: true, channel: 'chromium', ignoreDefaultArgs: ['--mute-audio'], args: [...captureArgs, '--force-device-scale-factor=2'] });
  try {
    const encoded = {};
    for (const [name, viewport] of [['small', { width: 640, height: 400 }], ['large', { width: 2200, height: 1200 }]]) {
      const page = await (await browser.newContext({ viewport, deviceScaleFactor: 2 })).newPage();
      await page.goto(`http://127.0.0.1:${server.port}/`);
      const recorder = await openRecorder(page), path = join(dir, `${name}.mp4`);
      await startTabCapture(page, recorder, { width: viewport.width * 2, height: viewport.height * 2, fps: 30, path });
      await page.waitForTimeout(400);
      const stats = await stopTabCapture(page);
      const track = await new Input({ formats: ALL_FORMATS, source: new BufferSource(await fs.readFile(path)) }).getPrimaryVideoTrack();
      // capture.json names the encoder the Source was written with.
      expect(stats.encoder.codec.startsWith(CODEC_PREFIX[track.codec])).toBe(true);
      expect([track.displayWidth, track.displayHeight]).toEqual([viewport.width * 2, viewport.height * 2]);
      encoded[name] = track.codec;
      await page.context().close();
    }
    // This Mac encodes H.264 in hardware; 4400×2400 is past what H.264 takes in Chromium.
    if (process.platform === 'darwin') expect(encoded.small).toBe('avc');
    expect(encoded.large).not.toBe('avc');
  } finally { await browser.close(); server.close(); await fs.rm(dir, { recursive: true, force: true }); }
}, 60_000);

test('Capture records each Tab the demo opens; the Director acts only in the one in front and carries its cursor into a popup', async () => {
  const button = (id, onclick) => `<button id="${id}" onclick="${onclick}" style="position:fixed;left:40px;top:40px;width:120px;height:40px">${id}</button>`;
  const server = await sites({
    '/': `<body style="margin:0;background:rgb(220,30,30)"><a href="/tab" target="_blank" style="position:fixed;left:40px;top:40px;width:120px;height:40px">tab</a>${button('pop', "window.open('/pop', 'pop', 'popup,width=200,height=160')").replace('top:40px', 'top:120px')}</body>`,
    '/tab': `<body style="margin:0;background:rgb(30,180,60)">${button('done', '')}</body>`,
    '/pop': `<body style="margin:0;background:rgb(30,60,200)">${button('ok', 'setTimeout(() => window.close(), 100)')}</body>`,
  });
  const dir = await fs.mkdtemp(join(tmpdir(), 'cuetake-tabs-'));
  try {
    const { sessionId } = await startRecording(`http://127.0.0.1:${server.port}/`, { width: 640, height: 400, resolutionScale: 1, fps: 30, outputDir: dir, deferCapture: true });
    const { tabs, startedAt } = await beginCapture(sessionId);
    const notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [] };
    const d = createDirector(tabs, { startedAt: Date.parse(startedAt), fps: 30, speed: 4 }, notes);
    const first = d.page;
    const opened = first.waitForEvent('popup');
    await d.click(first.getByRole('link', { name: 'tab' }));
    const tab = await opened;
    expect(d.page).toBe(tab);
    // A person can't click a tab they can't see.
    await expect(d.click(first.locator('#pop'))).rejects.toThrow(/Tab 0, behind Tab 1 in front; .*d\.switchTo/);
    await d.click(tab.locator('#done'));
    await d.switchTo(first);
    // The popup opens away from the cursor: the glide into it starts where its page cannot see the pointer.
    await d.move(600, 380);
    const popped = first.waitForEvent('popup');
    await first.locator('#pop').click();
    const popup = await popped;
    await d.click(popup.locator('#ok'));
    await first.waitForTimeout(500);
    expect(d.page).toBe(first);
    const stopped = await stopRecording(sessionId);
    expect(stopped.tabs.map(({ id, opener, viewport, closed }) => [id, opener, viewport, closed === null])).toEqual([
      [0, null, { width: 640, height: 400 }, true], [1, 0, { width: 640, height: 400 }, true], [2, 0, { width: 200, height: 160 }, false],
    ]);
    expect(stopped.tabs.map(t => [t.stats.settings.width, t.stats.settings.height])).toEqual([[640, 400], [640, 400], [200, 160]]);
    expect(stopped.fronts.map(front => front.tab)).toEqual([1, 0, 2, 0]);
    for (const t of stopped.tabs.slice(1)) expect(t.start).toBeGreaterThanOrEqual(t.opened);
    // The popup sits centered over its opener, at 220, 120; the cursor at 600, 380 is outside it.
    const unseen = notes.pointer.filter(([, , , id]) => id === 2);
    expect(unseen[0].slice(1, 3)).toEqual([380, 260]);
    for (const [, x, y] of unseen) expect(x < 0 || y < 0 || x >= 200 || y >= 160).toBe(true);
  } finally { await cleanup(); server.close(); await fs.rm(dir, { recursive: true, force: true }); }
}, 60_000);

test('Capture keeps every feature Playwright turns off, and a page paused while its popup is held shows its last frame, not the paused overlay', async () => {
  const server = await sites({ '/': '<body style="margin:0;background:rgb(220,30,30)"></body>', '/pop': '<body style="background:rgb(30,60,200)"><script>setInterval(() => {}, 20)</script></body>' });
  const browser = await chromium.launch({ headless: true, channel: 'chromium', args: captureArgs });
  try {
    // Chromium reads only the last --disable-features, so Capture's must hold every one Playwright passes before it.
    const version = await browser.newPage();
    await version.goto('chrome://version');
    const commandLine = (await version.locator('#command_line').textContent()).split(/\s+/);
    await version.close();
    const lists = commandLine.filter(arg => arg.startsWith('--disable-features=')).map(arg => arg.slice('--disable-features='.length).split(','));
    expect(lists.length).toBeGreaterThan(1);
    for (const list of lists) expect(lists.at(-1)).toEqual(expect.arrayContaining(list));
    expect(lists.at(-1)).toContain('ShowHudDisplayForPausedPages');
    const page = await (await browser.newContext({ viewport: { width: 320, height: 240 } })).newPage();
    await page.goto(`http://127.0.0.1:${server.port}/`);
    const own = await page.context().newCDPSession(page);
    const shot = async () => (await own.send('Page.captureScreenshot')).data;
    const before = await shot();
    const [popup] = await Promise.all([page.waitForEvent('popup'), page.evaluate(() => { window.open('/pop', 'pop', 'popup,width=200,height=160'); })]);
    await popup.waitForLoadState();
    // Playwright holds a new popup only for a moment; pausing the popup in the debugger pauses its opener
    // the same way, sharing its renderer, for as long as it takes to look.
    const debug = await page.context().newCDPSession(popup);
    await debug.send('Debugger.enable');
    const paused = new Promise(resolve => debug.once('Debugger.paused', resolve));
    await debug.send('Debugger.pause');
    await paused;
    await new Promise(done => setTimeout(done, 300));
    const during = await shot();
    await debug.send('Debugger.resume');
    expect(during).toBe(before);
  } finally { await browser.close(); server.close(); }
}, 60_000);

test('a Take that opens a new tab draws its tabs in the bar from its first frame, and d.switchTo glides to the tab and presses it before the window changes, the tab it shows again recorded whole as it changes', async () => {
  const icon = encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><rect width="16" height="16" fill="#00c000"/></svg>');
  const server = await sites({
    '/': `<title>Settings</title><link rel="icon" href="data:image/svg+xml,${icon}"><body style="margin:0;background:rgb(220,30,30)"><a href="/docs" target="_blank" style="position:fixed;left:40px;top:40px;width:120px;height:40px">docs</a><button id="pop" onclick="window.open('/docs', 'pop', 'popup,width=300,height=200')" style="position:fixed;left:40px;top:120px;width:120px;height:40px">pop</button><div style="position:fixed;left:0;right:0;bottom:0;height:12px;background:rgb(240,220,0)"></div>`
      // A mark the page turns green, and a spinner it keeps painting, once shown again (turn()).
      + `<div id="mark" style="position:fixed;left:400px;top:150px;width:80px;height:80px;background:rgb(220,30,30)"></div><div id="spin" style="position:fixed;left:540px;top:300px;width:20px;height:20px;background:#fff"></div>`
      + `<style>@keyframes spin{to{transform:rotate(360deg)}}</style><script>function turn() { mark.style.background = 'rgb(0,200,0)'; spin.style.animation = 'spin .4s linear infinite'; }</script></body>`,
    '/docs': '<title>Docs</title><body style="margin:0;background:rgb(30,60,200)"></body>',
    // A page naming no favicon shows its origin's, here a blue pixel served untyped, as /favicon.ico often is.
    '/favicon.ico': { type: 'application/octet-stream', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgYPgPAAEDAQAIicLsAAAAAElFTkSuQmCC', 'base64') },
  });
  const dir = await fs.mkdtemp(join(tmpdir(), 'cuetake-strip-'));
  const browser = testBrowser();
  try {
    // The window fills the Final, its 44 CSS px chrome above the page, with tabs or without.
    const config = {
      name: 'strip', url: `http://127.0.0.1:${server.port}/`, viewport: { width: 640, height: 400 }, capture: { fps: 30, resolutionScale: 1 },
      output: { width: 640, height: 444 }, frame: { padding: 0, radius: 0, chrome: { draw: 'browser' }, background: [], effects: [] }, camera: { endWide: 0 },
      cursor: { draw: 'dot', color: '#ff00ff', size: 24 },
    };
    await fs.writeFile(join(dir, 'tabs.mjs'), `export const config = ${JSON.stringify(config)};
export async function run(d) {
  const first = d.page;
  await d.wait(600);
  const opened = first.waitForEvent('popup');
  await d.click(first.getByRole('link', { name: 'docs' }));
  await (await opened).waitForLoadState();
  await d.wait(800);
  await d.switchTo(first);
  await first.evaluate(() => turn());
  await d.wait(800);
}
`);
    const take = join(dir, 'take');
    await recordScenario(join(dir, 'tabs.mjs'), take);
    const timeline = JSON.parse(await fs.readFile(join(take, 'timeline.json'), 'utf8')), final = join(take, 'final.mp4');
    // The Timeline holds each tab's title and favicon, and the switch with its glide, before the window changes.
    expect(timeline.favicons).toEqual([expect.stringMatching(/^data:image\/svg\+xml/), expect.stringMatching(/^data:image\/x-icon;base64,iVBORw0KGgo/)]);
    const titled = timeline.events.filter(event => event.type === 'tabTitle');
    expect(titled.findLast(event => event.tab === 0)).toMatchObject({ title: 'Settings', favicon: 0 });
    expect(titled.findLast(event => event.tab === 1)).toMatchObject({ title: 'Docs', favicon: 1 });
    const [glide] = timeline.events.filter(event => event.type === 'switch'), back = timeline.events.findLast(event => event.type === 'front');
    expect(glide).toMatchObject({ tab: 1, to: 0 });
    expect(glide.press - glide.t).toBeGreaterThan(0.2);
    expect(glide.end).toBeGreaterThan(glide.press);
    expect(back).toMatchObject({ tab: 0 });
    expect(back.t).toBeGreaterThanOrEqual(glide.end);
    const opened = timeline.tabs[1].opened;
    // Alone, the first tab is a white pill where the address field was, from 80 to 560; with the second, the two
    // share the row, 80 to 351 and 357 to 628, the one in front white and the other grey. Each tab shows its
    // favicon right beside its title, the two centered in the tab: the favicon just left of the tab's middle.
    const fill = ([r]) => r > 238 ? 'front' : 'behind';
    const green = ([r, g, b]) => g > 150 && r < 80 && b < 80, blue = ([r, g, b]) => b > 150 && r < 80 && g < 80;
    // Points in the Final: the first tab's fill, the second's fill, the page, then the bar's middle row.
    const row = Array.from({ length: 560 }, (_, i) => 70 + i);
    const points = [[240, 11], [600, 11], [320, 300], ...row.map(x => [x, 22])];
    const iconIn = (pixels, is, from, to) => {
      const hits = row.filter((x, i) => x >= from && x <= to && is(pixels[3 + i]));
      return hits.length ? (hits[0] + hits.at(-1)) / 2 : null;
    };
    const beside = (pixels, is, from, to) => {
      const middle = iconIn(pixels, is, from, to);
      expect(middle).not.toBeNull();
      expect(middle).toBeGreaterThan((from + to) / 2 - 60); expect(middle).toBeLessThan((from + to) / 2 - 10);
    };
    // From the first frame the bar holds the first tab alone, in front.
    const alone = await pixelsAt(browser, await extractFrame(final, 0.05), points), [first, , page] = alone;
    expect(fill(first)).toBe('front'); beside(alone, green, 80, 560); expect(iconIn(alone, blue, 80, 628)).toBeNull();
    expect(page[0]).toBeGreaterThan(180);
    // The new tab appears once the click that opened it is seen whole, the Cursor sprung back, in front.
    const clicked = timeline.events.find(event => event.type === 'click'), seen = Math.max(opened, clicked.end + 0.3);
    const both = await pixelsAt(browser, await extractFrame(final, seen + 0.3), points), [behind, second, docs] = both;
    expect(fill(behind)).toBe('behind'); beside(both, green, 80, 351); beside(both, blue, 357, 628);
    expect(fill(second)).toBe('front'); expect(docs[2]).toBeGreaterThan(180);
    // The Cursor presses the first tab, centered on 215, 22, while the window still shows the second, which
    // then gives way to the first.
    const [onTab, still] = await pixelsAt(browser, await extractFrame(final, (glide.press + glide.end) / 2), [[215, 22], [320, 300]]);
    expect(onTab[0]).toBeGreaterThan(200); expect(onTab[1]).toBeLessThan(80); expect(onTab[2]).toBeGreaterThan(200);
    expect(still[2]).toBeGreaterThan(180);
    const switched = await pixelsAt(browser, await extractFrame(final, back.t + 0.15), points), [front, moved, shown] = switched;
    expect(fill(front)).toBe('front'); beside(switched, blue, 357, 628); expect(fill(moved)).toBe('behind');
    expect(shown[0]).toBeGreaterThan(180); expect(shown[2]).toBeLessThan(80);
    // Every frame of the first tab's Source shows its whole page, down to the yellow band at its foot, as the tab
    // is covered and as it shows again and keeps painting: the browser sent no frame of only part of it, and the
    // Source follows the page once shown, its mark green.
    const { tabs: recorded } = JSON.parse(await fs.readFile(join(take, 'capture.json'), 'utf8')), [captured] = recorded;
    expect(recorded.map(stats => stats.wrongSizeFrames)).toEqual([[], []]);
    expect(captured.frames.filter(({ timeMs }) => timeMs / 1000 + timeline.tabs[0].start > back.t).length).toBeGreaterThan(10);
    for (const { timeMs } of captured.frames) {
      const [foot] = await pixelsAt(browser, await extractFrame(join(take, 'source-0.mp4'), timeMs / 1000 + 0.001), [[320, 396]]);
      expect([timeMs, foot[0] > 200 && foot[1] > 180 && foot[2] < 80]).toEqual([timeMs, true]);
    }
    const [mark] = await pixelsAt(browser, await extractFrame(join(take, 'source-0.mp4'), captured.frames.at(-1).timeMs / 1000 + 0.001), [[440, 190]]);
    expect(green(mark)).toBe(true);
    const { warnings } = JSON.parse(await fs.readFile(join(take, 'verification.json'), 'utf8'));
    expect(warnings.filter(warning => warning.includes('browser sent'))).toEqual([]);

    // A Take that opens only a popup window draws no tabs: its bar holds the address field alone, and switching
    // back to the page beneath the popup presses no tab.
    await fs.writeFile(join(dir, 'popup.mjs'), `export const config = ${JSON.stringify({ ...config, name: 'popup' })};
export async function run(d) {
  const first = d.page, opened = d.page.waitForEvent('popup');
  await d.click(d.page.locator('#pop'));
  await (await opened).waitForLoadState();
  await d.wait(600);
  await d.switchTo(first);
  await d.wait(400);
}
`);
    const popupTake = join(dir, 'popup-take');
    await recordScenario(join(dir, 'popup.mjs'), popupTake);
    const popupTimeline = JSON.parse(await fs.readFile(join(popupTake, 'timeline.json'), 'utf8'));
    expect(popupTimeline.events.filter(event => event.type === 'switch')).toEqual([]);
    expect(popupTimeline.events.findLast(event => event.type === 'front')).toMatchObject({ tab: 0 });
    // Tabs would show from the first frame, while the camera is still wide (later it zooms on the click): the
    // first tab's favicon in the bar, where the address field alone shows a grey padlock and host.
    const popupBar = await pixelsAt(browser, await extractFrame(join(popupTake, 'final.mp4'), 0.05), [[240, 11], [600, 60], [320, 300], ...row.map(x => [x, 22])]);
    expect(iconIn(popupBar, green, 80, 560)).toBeNull(); expect(fill(popupBar[0])).toBe('front');
    expect(popupBar[1][0]).toBeGreaterThan(180); expect(popupBar[1][2]).toBeLessThan(80);
  } finally { await browser.close(); server.close(); await fs.rm(dir, { recursive: true, force: true }); }
}, 120_000);

test('d.focus on a locator of a Tab behind fails naming the fix, and a shot on a popup ends as the popup closes', async () => {
  const button = (id, onclick, top = 40) => `<button id="${id}" onclick="${onclick}" style="position:fixed;left:40px;top:${top}px;width:120px;height:40px">${id}</button>`;
  const server = await sites({
    '/': `<body style="margin:0;background:rgb(220,30,30)">${button('pop', "window.open('/pop', 'pop', 'popup,width=300,height=200')")}${button('settings', '', 300)}</body>`,
    '/pop': `<body style="margin:0;background:rgb(30,60,200)">${button('authorize', 'setTimeout(() => window.close(), 100)')}</body>`,
  });
  const dir = await fs.mkdtemp(join(tmpdir(), 'cuetake-focus-tabs-'));
  try {
    const { sessionId } = await startRecording(`http://127.0.0.1:${server.port}/`, { width: 640, height: 400, resolutionScale: 1, fps: 30, outputDir: dir, deferCapture: true });
    const { tabs, startedAt } = await beginCapture(sessionId);
    const notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [] }, edit = withDefaults({});
    const d = createDirector(tabs, { startedAt: Date.parse(startedAt), fps: 30, speed: 4, edit }, notes);
    const first = d.page, opened = first.waitForEvent('popup');
    await d.click(first.locator('#pop'));
    const popup = await opened;
    await d.focus(popup.locator('#authorize'));
    // The popup is in front, so a locator of the first page is behind it.
    await expect(d.focus(first.locator('#settings'))).rejects.toThrow("d.focus's locator is in Tab 0, behind Tab 1 in front; bring it in front first with d.switchTo(page), or, when Tab 1 closes itself, as a popup may after a click, wait until it has closed with await popup.waitForEvent('close')");
    const closed = popup.waitForEvent('close');
    await d.click(popup.locator('#authorize'));
    await closed;
    await d.wait(1500);
    await d.focus(first.locator('#settings'), { for: 1 });
    await d.wait(2500);
    const stopped = await stopRecording(sessionId);
    expect(notes.focus.map(target => target.tab)).toEqual([1, 0]);
    const timeline = { viewport: { width: 640, height: 400 }, tabs: stopped.tabs, pointer: [], events: stopped.fronts.filter(front => front.t > 0).map(front => ({ type: 'front', ...front })) };
    const shots = finalCamera(timeline, withDefaults({ camera: { targets: notes.focus.map(target => ({ ...target, still: true })) } }), timeMap([], stopped.durationSeconds), { textScale: 1 })
      .plan.rests.filter(rest => rest.targets.some(target => target.kind === 'shot'));
    // The shot on the popup ends as the popup closes, and the camera is wide until the next shot heads in.
    expect(shots).toHaveLength(2);
    expect(shots[0].end).toBeCloseTo(stopped.tabs[1].closed, 2);
    expect(shots[1].from).toBeGreaterThan(shots[0].end + 0.5);
  } finally { await cleanup(); server.close(); await fs.rm(dir, { recursive: true, force: true }); }
}, 60_000);

test('a file the render page cannot read ends its task with an error that names it, rather than leaving the page to wait', async () => {
  const dir = await fs.mkdtemp(join(tmpdir(), 'cuetake-unread-')), browser = testBrowser();
  try {
    const source = join(dir, 'source.webm'), timeline = { viewport: { width: 320, height: 240 }, duration: 0.5 };
    await fs.writeFile(source, await syntheticSource(browser, 0.5));
    const preview = (path, edit) => composePreview({ sources: [path], timeline, at: 0.2, tiles: [{ name: 'current', ...edit }], files: edit.files });
    // Bun's `rejects` holds up Playwright for seconds here, so the error is caught instead.
    const messageOf = task => task.then(() => null, error => error.message);
    expect(await messageOf(extractFrame(join(dir, 'gone.mp4'), 0))).toBe(`${join(dir, 'gone.mp4')} is missing`);
    expect(await messageOf(inspectFinal(source, [{ id: 'a', path: join(dir, 'gone.wav') }]))).toBe(`${join(dir, 'gone.wav')} is missing`);
    expect(await messageOf(preview(join(dir, 'gone.webm'), forRender(bare(), dir)))).toBe(`${join(dir, 'gone.webm')} is missing`);
    expect(await messageOf(preview(source, forRender(bare({ frame: { background: [{ shader: 'gone.glsl' }] } }), dir)))).toBe(`${join(dir, 'gone.glsl')} is missing`);
  } finally { await browser.close(); await fs.rm(dir, { recursive: true, force: true }); }
}, 30_000);

test('Render maps CSS camera targets onto the 2× Source and holds the last frame to the Take duration', async () => {
  const dir = await fs.mkdtemp(join(tmpdir(), 'cuetake-render-'));
  const browser = testBrowser();
  try {
    const sourcePath = join(dir, 'source.webm'), outputPath = join(dir, 'final.mp4');
    await fs.writeFile(sourcePath, await syntheticSource(browser, 0.6));
    const edit = bare({ camera: { maxZoom: 2, padding: 0, lead: 0.1, response: 0.1, endWide: 0, targets: [{ t: 0.2, box: { x: 240, y: 100, width: 20, height: 20 } }] } });
    await renderFinal({ sources: [sourcePath], finalPath: outputPath, timeline: { viewport: { width: 320, height: 240 }, duration: 1.5 }, ...forRender(edit, dir) });
    expect(await inspectFinal(outputPath)).toMatchObject({ width: 320, height: 240, fps: 30, packets: 45, decodedFrames: 45 });
    const pixel = await pixelsAt(browser, await extractFrame(outputPath, 0.5), [[180, 120], [250, 110]]);
    expect(pixel[0][0]).toBeGreaterThan(180);
    expect(pixel[0][1]).toBeLessThan(60);
    expect(pixel[1][0]).toBeLessThan(40);
  } finally { await browser.close(); await fs.rm(dir, { recursive: true, force: true }); }
}, 60_000);

test('Render with camera.inWindow zooms inside the window\'s box and leaves the Background around it', async () => {
  const dir = await fs.mkdtemp(join(tmpdir(), 'cuetake-in-window-'));
  const browser = testBrowser();
  try {
    const sourcePath = join(dir, 'source.webm'), outputPath = join(dir, 'final.mp4');
    await fs.writeFile(sourcePath, await syntheticSource(browser, 0.6));
    await fs.writeFile(join(dir, 'solid.glsl'), 'void main() { color = vec4(0.1, 0.3, 0.9, 1.0); }');
    // A portrait Final with the 320×240 window across its width, 120 px from the top; a blue Background.
    const zooming = { maxZoom: 2, padding: 0, lead: 0.1, response: 0.1, endWide: 0, targets: [{ t: 0.2, box: { x: 240, y: 100, width: 20, height: 20 } }] };
    const edit = bare({ output: { width: 320, height: 480 }, frame: { padding: [0.375, 0, 0.375, 0], align: 'top', background: [{ shader: 'solid.glsl' }] }, camera: { ...zooming, inWindow: true } });
    await renderFinal({ sources: [sourcePath], finalPath: outputPath, timeline: { viewport: { width: 320, height: 240 }, duration: 1.5 }, ...forRender(edit, dir) });
    // Zoomed 2× on the red square, kept inside the box: it shows at 160–200 across, 220–260 down.
    const [square, above, below] = await pixelsAt(browser, await extractFrame(outputPath, 0.5), [[180, 240], [160, 60], [160, 400]]);
    expect(square[0]).toBeGreaterThan(180); expect(square[1]).toBeLessThan(60);
    for (const background of [above, below]) { expect(background[2]).toBeGreaterThan(180); expect(background[0]).toBeLessThan(80); }

    // The window's shadow stays around the box as at zoom 1, and a spotlight whose lit box reaches past the
    // zoomed view dims the Background outside the box evenly, as at zoom 1.
    const shadowed = { ...edit, frame: { ...edit.frame, effects: [{ shader: 'shadow', blur: 30, offset: 0, opacity: 0.8 }] },
      masks: [{ effect: 'spotlight', box: { x: 200, y: 0, width: 40, height: 240 }, start: 0.6, ease: 0, feather: 0, dim: 0.5 }] };
    await renderFinal({ sources: [sourcePath], finalPath: outputPath, timeline: { viewport: { width: 320, height: 240 }, duration: 1.5 }, ...forRender(shadowed, dir) });
    const [[wide], [zoomed]] = await Promise.all([0, 0.4].map(async t => pixelsAt(browser, await extractFrame(outputPath, t), [[160, 366]])));
    expect(Math.abs(wide[2] - zoomed[2])).toBeLessThan(12);
    const [overLit, away] = await pixelsAt(browser, await extractFrame(outputPath, 1), [[120, 60], [20, 60]]);
    expect(away[2]).toBeLessThan(150);
    expect(Math.abs(overLit[2] - away[2])).toBeLessThan(12);
  } finally { await browser.close(); await fs.rm(dir, { recursive: true, force: true }); }
}, 60_000);

test('Render plays a fast-forward faster, with the Cursor in step with the page, and the rest as recorded', async () => {
  const dir = await fs.mkdtemp(join(tmpdir(), 'cuetake-fast-'));
  const browser = testBrowser();
  try {
    const sourcePath = join(dir, 'source.webm'), outputPath = join(dir, 'final.mp4');
    await fs.writeFile(sourcePath, await syntheticSource(browser, 3.1, 1.5));
    // The pointer sweeps right at 80 CSS px a second of Source time.
    const timeline = { viewport: { width: 320, height: 240 }, duration: 3, pointer: [[0, 40, 200], [3, 280, 200]], events: [] };
    // An all-white badge, so it shows against the black page, centered at the page's top: about x 147 to 173, y 5 to 17.
    // The span lasts 0.8 s of the Final, too short for a badge unless it asks for one.
    const edit = bare({ fastForward: [{ start: 0.3, end: 2.7, rate: 4, badge: true }], fastForwardBadge: { draw: 'fast-forward', background: '#ffffff' } });
    const render = await renderFinal({ sources: [sourcePath], finalPath: outputPath, timeline, ...forRender(edit, dir) });
    expect(render.fastForwards).toEqual([{ start: 0.3, end: expect.closeTo(1.125, 6), rate: 4, badge: true, frames: [9, 33] }]);
    // 0.3 s as recorded, 0.6 s easing over 1.5 s of Source, 0.9 s at 4×, 0.3 s as recorded: 1.425 s.
    expect(await inspectFinal(outputPath)).toMatchObject({ fps: 30, packets: 43, decodedFrames: 43 });
    // At 0.95 s of the Final the Source is at about 2.4 s: the square has turned green and the Cursor is near x = 232.
    const [square, cursor, behind, badge] = await pixelsAt(browser, await extractFrame(outputPath, 0.95), [[250, 110], [239, 207], [123, 207], [160, 11]]);
    expect(Math.min(...badge)).toBeGreaterThan(200);
    expect(square[1]).toBeGreaterThan(180);
    expect(square[0]).toBeLessThan(60);
    expect(Math.min(...cursor)).toBeGreaterThan(180);
    expect(Math.max(...behind)).toBeLessThan(40);
    // Before the span the Final plays as recorded: still red, the Cursor near x = 56.
    const [early, start, noBadge] = await pixelsAt(browser, await extractFrame(outputPath, 0.2), [[250, 110], [63, 207], [160, 11]]);
    expect(Math.max(...noBadge)).toBeLessThan(40);
    expect(early[0]).toBeGreaterThan(180);
    expect(Math.min(...start)).toBeGreaterThan(180);
  } finally { await browser.close(); await fs.rm(dir, { recursive: true, force: true }); }
}, 60_000);

test('the Director marks a fast-forwarded wait, and refuses Lines and fast-forwards inside one', async () => {
  const browser = testBrowser();
  try {
    const page = await browser.newPage();
    const said = [], forwarded = [];
    const d = createDirector(followTabs(page), { startedAt: Date.now(), fps: 60 }, { focus: [], wide: [], said, forwarded, pointer: [] });
    await d.wait(100);
    expect(await d.fastForward(async () => { await d.wait(300); return 'ready'; }, { rate: 3 })).toBe('ready');
    expect(forwarded).toEqual([{ t: expect.any(Number), end: expect.any(Number), rate: 3 }]);
    expect(forwarded[0].t).toBeGreaterThanOrEqual(0.1);
    expect(forwarded[0].end - forwarded[0].t).toBeGreaterThanOrEqual(0.29);
    await expect(d.fastForward(() => d.say('wait', 'Waiting.'))).rejects.toThrow("Line 'wait' is said inside d.fastForward");
    await expect(d.fastForward(() => d.fastForward(() => d.wait(10)))).rejects.toThrow('d.fastForward was called inside the one from');
    await expect(d.fastForward(() => d.wait(10), { rate: 0.5 })).rejects.toThrow('d.fastForward needs a rate of at least 1, not 0.5');
    await expect(d.fastForward(Promise.resolve())).rejects.toThrow('d.fastForward needs a function that waits');
    expect(said).toEqual([]);
    expect(forwarded.map(span => span.rate)).toEqual([3, 4, 4]);
  } finally { await browser.close(); }
}, 30_000);

test('the Director marks where the page is heard, one span at a time, open to the end when never muted', async () => {
  const browser = testBrowser();
  try {
    const page = await browser.newPage();
    const notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [] };
    const d = createDirector(followTabs(page), { startedAt: Date.now(), fps: 60 }, notes);
    expect(() => d.mute()).toThrow('d.mute was called while the page is not heard; unmute it first with d.unmute()');
    await d.wait(100);
    d.unmute();
    expect(() => d.unmute()).toThrow(/^d\.unmute was called while the page is already heard, since 0\.1\d s; remove this call, or d\.mute\(\) before it$/);
    await d.wait(200);
    d.mute();
    d.unmute();
    expect(notes.heard).toEqual([{ t: expect.any(Number), end: expect.any(Number) }, { t: expect.any(Number) }]);
    expect(notes.heard[0].t).toBeGreaterThanOrEqual(0.1);
    expect(notes.heard[0].end - notes.heard[0].t).toBeGreaterThanOrEqual(0.19);
    expect(notes.heard[1].t).toBeGreaterThanOrEqual(notes.heard[0].end);
  } finally { await browser.close(); }
}, 30_000);

test('the Director refuses a Line while the page is heard, and Sound heard in a fast-forward', async () => {
  const browser = testBrowser();
  try {
    const page = await browser.newPage();
    const notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [] };
    const d = createDirector(followTabs(page), { startedAt: Date.now(), fps: 60 }, notes);
    await d.wait(100);
    d.unmute();
    await expect(d.say('hello', 'Hello.')).rejects.toThrow(/^Line 'hello' is said while the page is heard, since 0\.1\d s; call d\.mute\(\) before it$/);
    await expect(d.fastForward(() => d.wait(10))).rejects.toThrow(/^d\.fastForward was called while the page is heard, since 0\.1\d s; call d\.mute\(\) before it$/);
    d.mute();
    await expect(d.fastForward(async () => d.unmute())).rejects.toThrow(/^d\.unmute was called inside the d\.fastForward from 0\.1\d s, which the Final plays faster than Sound can play; unmute after the wait$/);
    expect(notes.said).toEqual([]);
    expect(notes.forwarded).toHaveLength(1);
    expect(notes.heard).toHaveLength(1);
  } finally { await browser.close(); }
}, 30_000);

/** Notes each wheel event the page takes: when, by how much, and what it scrolled, as [ms, dx, dy, target id]. */
const noteWheels = () => { window.wheels = []; addEventListener('wheel', e => wheels.push([performance.now(), e.deltaX, e.deltaY, e.target.closest('[id]')?.id ?? '']), { capture: true, passive: true }); };

test('the Director scrolls like a person, a little each frame, fast first and settling long, and lands the element where asked', async () => {
  const browser = testBrowser();
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 480 } });
    await page.setContent(`<body style="margin:0"><div style="height:5000px;position:relative">
      <h2 id="far" style="position:absolute;top:2500px;margin:0;height:40px">Far</h2>
      <h2 id="mid" style="position:absolute;top:3200px;margin:0;height:40px">Mid</h2>
      <h2 id="last" style="position:absolute;top:4900px;margin:0;height:40px">Last</h2></div></body>`);
    await page.evaluate(noteWheels);
    const d = createDirector(followTabs(page), { startedAt: Date.now(), fps: 60, speed: 2 }, { focus: [], wide: [], said: [], forwarded: [], pointer: [] });
    await expect(d.scroll('#far', { block: 'top' })).rejects.toThrow("d.scroll needs block 'start', 'center', 'end', 'nearest', not 'top'");
    await expect(d.scroll('#far', { within: d.page.locator('body') })).rejects.toThrow('d.scroll takes within only in a Take of Apps, to name the container to search for an element the App has not exposed yet; on a page, remove it');
    const box = await d.scroll('#far');
    // 'start' leaves a tenth of the view above the element.
    expect(box.y).toBeCloseTo(48, 0);
    expect(await page.evaluate(() => scrollY)).toBe(2452);
    const wheels = await page.evaluate(() => wheels);
    expect(wheels.length).toBeGreaterThan(10);
    expect(wheels.every(([, dx]) => dx === 0)).toBe(true);
    const span = wheels.at(-1)[0] - wheels[0][0];
    expect(span).toBeGreaterThan(300);
    // Most of the distance goes in the first half of the time; the rest settles slowly.
    const early = wheels.filter(([ms]) => ms - wheels[0][0] < span / 2).reduce((sum, [, , dy]) => sum + dy, 0);
    expect(early).toBeGreaterThan(2452 * 0.6);
    // Already where it was asked to be, a scroll does nothing.
    await d.scroll('#far');
    expect(await page.evaluate(() => wheels.length)).toBe(wheels.length);
    expect((await d.scroll('#mid', { block: 'center', duration: 800 })).y).toBeCloseTo(220, 0);
    const timed = (await page.evaluate(() => wheels)).slice(wheels.length);
    expect(timed.at(-1)[0] - timed[0][0]).toBeGreaterThan(650);
    // A target the page cannot bring to the start goes as far as the page scrolls, and no farther.
    const last = await d.scroll('#last');
    expect(await page.evaluate(() => scrollY)).toBe(5000 - 480);
    expect(last.y).toBeCloseTo(4900 - 4520, 0);
  } finally { await browser.close(); }
}, 30_000);

/** Notes where the Director moves `page`'s mouse, as { x, y } in CSS px. */
function recordMoves(page) {
  const moves = [], move = page.mouse.move.bind(page.mouse);
  page.mouse.move = (x, y, options) => { moves.push({ x, y }); return move(x, y, options); };
  return moves;
}
/** Whether a spot lies where the cursor rests before the first action: on the right of a 640×480 viewport, around its middle. */
const restsRight = ({ x, y }) => x >= 640 * 0.6 && x <= 640 * 0.85 && y >= 480 * 0.35 && y <= 480 * 0.65;

test('the Director rests the cursor on the right of the page from the start, and a page scroll leaves it there', async () => {
  const browser = testBrowser();
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 480 } });
    await page.setContent(`<body style="margin:0"><div style="height:5000px;position:relative">
      <h2 id="far" style="position:absolute;top:2500px;margin:0;height:40px">Far</h2></div></body>`);
    const startedAtMs = Date.now(), notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [] };
    await installProbe(page);
    const moves = recordMoves(page);
    const d = createDirector(followTabs(page), { startedAt: startedAtMs, fps: 60, speed: 4 }, notes);
    await d.wait(300);
    // The Final draws the Cursor from its first pointer sample: a person's hand rests somewhere on the right of the page.
    const [first] = (await collectTimeline(page, startedAtMs)).pointer;
    expect(first[0]).toBeLessThan(0.3);
    const [, x, y] = first;
    expect(restsRight({ x, y })).toBe(true);
    // The page hears of the hand a moment in, so the Director notes it from Capture's start, where the Final draws it from its first frame.
    expect(notes.pointer).toEqual([[startedAtMs, x, y, 0]]);
    // The same seed rests it at the same spot; another seed elsewhere.
    const again = await browser.newPage({ viewport: { width: 640, height: 480 } }), spots = [];
    for (const seed of [1, 2]) {
      const at = recordMoves(again);
      await createDirector(followTabs(again), { startedAt: Date.now(), fps: 60, seed }, { focus: [], wide: [], said: [], forwarded: [], pointer: [] }).wait(100);
      spots.push(at[0]);
    }
    expect(spots[0]).toEqual({ x, y });
    expect(spots[1]).not.toEqual({ x, y });
    // Already over the page, the cursor stays where it rests while the page scrolls.
    await d.scroll('#far');
    expect(await page.evaluate(() => scrollY)).toBe(2452);
    expect(moves).toEqual([{ x, y }]);
  } finally { await browser.close(); }
}, 30_000);

test('the Director starts the first click from where the cursor rests, never sweeping in from the corner over the menu bar', async () => {
  const browser = testBrowser();
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 480 } });
    await page.setContent(`<nav id="menu" style="position:fixed;left:0;top:0;width:640px;height:60px"></nav>
      <button id="go" style="position:fixed;left:40px;top:200px;width:80px;height:30px">Go</button>
      <script>window.hovered = 0; menu.addEventListener('pointerenter', () => hovered++)</script>`);
    const moves = recordMoves(page);
    const d = createDirector(followTabs(page), { startedAt: Date.now(), fps: 60, speed: 4 }, { focus: [], wide: [], said: [], forwarded: [], pointer: [] });
    await d.click('#go');
    expect(restsRight(moves[0])).toBe(true);
    expect(moves.every(({ y }) => y > 60)).toBe(true);
    expect(await page.evaluate(() => hovered)).toBe(0);
  } finally { await browser.close(); }
}, 30_000);

test('the Director leaves a Cursor hidden from the start off the page until an action shows it, and the Final fades it in where it rests', async () => {
  const browser = testBrowser();
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 480 } });
    await page.setContent(`<body style="margin:0"><div style="height:5000px;position:relative">
      <h2 id="far" style="position:absolute;top:2500px;margin:0;height:40px">Far</h2></div></body>`);
    const moves = recordMoves(page), notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [] };
    const startedAt = Date.now(), d = createDirector(followTabs(page), { startedAt, fps: 60, speed: 4 }, notes);
    d.hideCursor();
    await d.wait(200);
    expect(moves).toEqual([]);
    expect(notes.pointer).toEqual([]);
    // Shown again, the Final draws the cursor where it rested all along, so it fades in there; the page's mouse stays put until an action.
    d.showCursor();
    expect(notes.pointer).toEqual([[startedAt, expect.any(Number), expect.any(Number), expect.any(Number)]]);
    expect(restsRight({ x: notes.pointer[0][1], y: notes.pointer[0][2] })).toBe(true);
    expect(moves).toEqual([]);
    // The cursor rests on the page before the wheel turns, so the wheel turns where the Final draws it.
    await d.scroll('#far');
    expect(moves).toHaveLength(1);
    expect(restsRight(moves[0])).toBe(true);
    expect(await page.evaluate(() => scrollY)).toBe(2452);
  } finally { await browser.close(); }
}, 30_000);

test('the Director scrolls the page to a container, moves onto it and scrolls it, both ways at once where it scrolls both', async () => {
  const browser = testBrowser();
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 480 } });
    const items = Array.from({ length: 50 }, (_, i) => `<div id="item${i}" style="height:40px">Item ${i}</div>`).join('');
    await page.setContent(`<body style="margin:0"><div style="height:1500px"></div>
      <div id="list" style="margin-left:300px;width:300px;height:200px;overflow:auto">${items}</div>
      <div style="height:300px"></div>
      <div id="wide" style="width:400px;height:120px;overflow-x:auto;overflow-y:hidden"><div style="width:3000px;height:100px;position:relative"><span id="cell" style="position:absolute;left:2000px;top:10px;width:80px">Cell</span></div></div>
      <div style="height:300px"></div>
      <div id="both" style="width:300px;height:200px;overflow:auto"><div style="width:2000px;height:2000px;position:relative"><span id="corner" style="position:absolute;left:1500px;top:1500px;width:60px;height:20px">Corner</span></div></div>
      <div style="height:1000px"></div></body>`);
    await page.evaluate(noteWheels);
    const notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [] };
    const moves = recordMoves(page);
    const d = createDirector(followTabs(page), { startedAt: Date.now(), fps: 60, speed: 4 }, notes);
    const item = await d.scroll('#item40');
    const list = await page.locator('#list').boundingBox();
    // The page brought the list into view first, then the list scrolled the item to the start of its view.
    expect(list.y).toBeGreaterThanOrEqual(0);
    expect(list.y + list.height).toBeLessThanOrEqual(480);
    expect(item.y - list.y).toBeCloseTo(20, 0);
    const wheels = await page.evaluate(() => wheels), turned = wheels.findIndex(([, , , id]) => id.startsWith('item'));
    expect(turned).toBeGreaterThan(0);
    expect(wheels.slice(0, turned).every(([, , , id]) => !id.startsWith('item'))).toBe(true);
    // The cursor moved onto the list before scrolling it, and stayed on it.
    const onList = ({ x, y }) => x >= list.x && x <= list.x + list.width && y >= list.y && y <= list.y + list.height;
    expect(onList(moves.at(-1))).toBe(true);
    // Sideways: the cell comes into view inside its container; 'nearest' scrolls the page only as far as the cell needs.
    const cell = await d.scroll('#cell', { block: 'nearest' }), wide = await page.locator('#wide').boundingBox();
    expect(cell.x).toBeGreaterThanOrEqual(wide.x);
    expect(cell.x + cell.width).toBeLessThanOrEqual(wide.x + wide.width);
    // A container passing under the resting cursor may take a few of the page's wheel events, as for a person; a scroll is corrected only past 4 px.
    expect(Math.abs(cell.y + cell.height - (480 - 48))).toBeLessThanOrEqual(4);
    // A container that scrolls both ways scrolls diagonally, in one stream of wheel events.
    const before = (await page.evaluate(() => wheels)).length;
    const corner = await d.scroll('#corner', { inline: 'center' }), both = await page.locator('#both').boundingBox();
    expect(corner.x + corner.width / 2).toBeCloseTo(both.x + both.width / 2, 0);
    const diagonal = (await page.evaluate(() => wheels)).slice(before).filter(([, , , id]) => id === 'corner' || id === 'both');
    expect(diagonal.some(([, dx, dy]) => dx > 0 && dy > 0)).toBe(true);
  } finally { await browser.close(); }
}, 30_000);

test('the Director types over what a field holds, never emptying it, and its Select All shows no keycaps', async () => {
  const browser = testBrowser();
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 480 } });
    await page.setContent(`<input id="q" value="seatbelt" style="position:fixed;left:100px;top:100px;width:200px;height:30px">
      <div id="plain" style="position:fixed;left:100px;top:200px;width:200px;height:30px">Plain</div>
      <script>window.seen = []; q.addEventListener('input', () => seen.push(q.value))</script>`);
    const startedAtMs = Date.now(), notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [] };
    await installProbe(page);
    const d = createDirector(followTabs(page), { startedAt: startedAtMs, fps: 60, speed: 4 }, notes);
    await d.type('#q', 'café', { replace: true, focus: false });
    expect(await page.inputValue('#q')).toBe('café');
    // The first character replaces the selection, so the field never shows empty, as a search box would show everything.
    expect(await page.evaluate(() => window.seen)).not.toContain('');
    expect(notes.wide.length).toBeGreaterThan(0);
    // Without replace, d.type still types after what the field holds.
    await d.type('#q', '!');
    expect(await page.inputValue('#q')).toBe('café!');
    // A Select All the Scenario presses itself is a Shortcut.
    await d.press('ControlOrMeta+A');
    await d.type('#q', '', { replace: true });
    expect(await page.inputValue('#q')).toBe('');
    const plain = await d.type('#plain', 'x', { replace: true }).catch(e => e);
    expect(plain.message).toBe("d.type(locator('#plain'), { replace: true }) needs a text field, but after the click <body> has focus");
    const stopped = { durationSeconds: 10, fronts: [], tabs: [{ id: 0, opener: null, opened: 0, closed: null, viewport: { width: 640, height: 480 }, url: 'about:blank', start: 0, navigations: [] }] };
    const timeline = timelineOf({ url: 'about:blank', viewport: { width: 640, height: 480 }, scale: 1 }, stopped, new Map([[0, await collectTimeline(page, startedAtMs)]]), notes, startedAtMs);
    const meta = process.platform === 'darwin' ? 'Meta' : 'Control';
    expect(timeline.events.filter(e => e.type === 'shortcut').map(e => e.keys)).toEqual([[meta, 'A']]);
    // The typing starts at its Select All, so the Cursor hides before it covers the selected text.
    expect(Math.abs(timeline.events.find(e => e.type === 'type').t - notes.replaced[0].t)).toBeLessThan(0.05);
  } finally { await browser.close(); }
}, 30_000);

test('d.press notes the name it is given with its Shortcut, and typing a new line submits a field of one line', async () => {
  const browser = testBrowser();
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 480 } });
    await page.setContent(`<input id="q" style="position:fixed;left:100px;top:100px;width:200px;height:30px">
      <textarea id="notes" style="position:fixed;left:100px;top:200px;width:200px;height:90px"></textarea>`);
    const startedAtMs = Date.now(), notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [] };
    await installProbe(page);
    const d = createDirector(followTabs(page), { startedAt: startedAtMs, fps: 60, speed: 4 }, notes);
    await d.press('Meta+K', { name: 'Search' });
    await d.type('#q', 'board\n');
    await d.press('Escape');
    await d.type('#notes', 'One\nTwo');
    const stopped = { durationSeconds: 10, fronts: [], tabs: [{ id: 0, opener: null, opened: 0, closed: null, viewport: { width: 640, height: 480 }, url: 'about:blank', start: 0, navigations: [] }] };
    const timeline = timelineOf({ url: 'about:blank', viewport: { width: 640, height: 480 }, scale: 1 }, stopped, new Map([[0, await collectTimeline(page, startedAtMs)]]), notes, startedAtMs);
    expect(timeline.events.filter(e => e.type === 'shortcut').map(({ keys, name }) => ({ keys, name }))).toEqual([
      { keys: ['Meta', 'K'], name: 'Search' }, { keys: ['Enter'], name: undefined }, { keys: ['Escape'], name: undefined },
    ]);
  } finally { await browser.close(); }
}, 30_000);

test('the Director types into the field that has focus without clicking it, as after a Shortcut opens a search', async () => {
  const browser = testBrowser();
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 480 } });
    await page.setContent(`<input id="q" style="position:fixed;left:100px;top:100px;width:200px;height:30px">
      <input id="other" style="position:fixed;left:100px;top:200px;width:200px;height:30px">
      <script>window.downs = 0; addEventListener('mousedown', () => downs++);
        addEventListener('keydown', e => { if (e.key.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); q.focus(); } })</script>`);
    const d = createDirector(followTabs(page), { startedAt: Date.now(), fps: 60, speed: 4 }, { focus: [], wide: [], said: [], forwarded: [], pointer: [] });
    await d.press('ControlOrMeta+K');
    // The Cursor may stay hidden: typing where the caret already is moves no pointer.
    d.hideCursor();
    await d.type('#q', 'board');
    await d.type('#q', 'Board', { replace: true });
    expect(await page.inputValue('#q')).toBe('Board');
    expect(await page.evaluate(() => window.downs)).toBe(0);
    d.showCursor();
    await d.type('#other', 'x');
    expect(await page.inputValue('#other')).toBe('x');
    expect(await page.evaluate(() => window.downs)).toBe(1);
  } finally { await browser.close(); }
}, 30_000);

test('the Director fails a scroll that moves nothing, and one that cannot bring its element into view', async () => {
  const browser = testBrowser();
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 480 } });
    await page.setContent(`<body style="margin:0"><div style="height:3000px"><h2 id="far" style="margin-top:2000px">Far</h2></div>
      <script>addEventListener('wheel', e => e.preventDefault(), { passive: false })</script></body>`);
    const d = createDirector(followTabs(page), { startedAt: Date.now(), fps: 60, speed: 4 }, { focus: [], wide: [], said: [], forwarded: [], pointer: [] });
    const stuck = await d.scroll('#far').catch(e => e);
    expect(stuck.message).toMatch(/^d\.scroll\(locator\('#far'\)\) at \d+\.\d s moved nothing: a wheel at \(\d+, \d+\) did not scroll the page/);
    // Closed, so Chromium does not throttle the next page as one behind it.
    await page.close();
    const framed = await browser.newPage({ viewport: { width: 640, height: 480 } });
    await framed.setContent(`<body style="margin:0"><div style="height:2000px"></div><iframe srcdoc="<p id=deep>Deep</p>" style="height:100px;border:0"></iframe></body>`);
    const e = createDirector(followTabs(framed), { startedAt: Date.now(), fps: 60, speed: 4 }, { focus: [], wide: [], said: [], forwarded: [], pointer: [] });
    const hidden = await e.scroll(e.page.frameLocator('iframe').locator('#deep')).catch(e => e);
    expect(hidden.message).toMatch(/^d\.scroll\(locator\('iframe'\)\.contentFrame\(\)\.locator\('#deep'\)\) at \d+\.\d s could not bring the element into view: /);
    expect(hidden.message).toContain('640×480 viewport');
    expect(hidden.message).toContain('nothing scrolled. The element is inside an iframe');
    expect(hidden.message).toContain("scroll the iframe into view first with d.scroll(d.page.locator('iframe'))");
    await e.scroll(e.page.locator('iframe'));
    expect((await e.scroll(e.page.frameLocator('iframe').locator('#deep'))).y).toBeLessThan(480);
  } finally { await browser.close(); }
}, 30_000);

test('the Director says why a scroll could not bring its element into view: the layout moved it, the page moved its own scroll position, or neither', async () => {
  const browser = testBrowser();
  const director = page => createDirector(followTabs(page), { startedAt: Date.now(), fps: 60, speed: 4 }, { focus: [], wide: [], said: [], forwarded: [], pointer: [] });
  try {
    // A list above the element grows while the page scrolls, as a filter still settling does.
    let page = await browser.newPage({ viewport: { width: 640, height: 480 } });
    await page.setContent(`<body style="margin:0;overflow-anchor:none"><div id="list" style="height:1500px"></div><h2 id="far" style="margin:0;height:40px">Far</h2><div style="height:20000px"></div>
      <script>addEventListener('wheel', () => { list.style.height = list.offsetHeight + 100 + 'px'; }, { passive: true })</script></body>`);
    let error = await director(page).scroll('#far').catch(e => e);
    expect(error.message).toMatch(/^d\.scroll\(locator\('#far'\)\) at \d+\.\d s could not bring the element into view: /);
    expect(error.message).toMatch(/the page scrolled from \(0, 0\) to \(0, \d+\)/);
    // 100 px for each wheel event, and how many there are follows the frames the page draws.
    const moved = Number(/layout moved the element (\d+) px/.exec(error.message)?.[1]);
    expect(moved).toBeGreaterThan(1000);
    expect(error.message).not.toContain('iframe');
    await page.close();
    // The page moves its own scroll position against the wheel, as scroll anchoring does when content is added above the view.
    page = await browser.newPage({ viewport: { width: 640, height: 480 } });
    await page.setContent(`<body style="margin:0"><h1 id="top" style="margin:0;height:40px">Top</h1><div style="height:40000px"></div>
      <script>scrollTo(0, 3000); addEventListener('wheel', e => { if (e.deltaY < 0) setTimeout(() => scrollBy(0, -2 * e.deltaY)); }, { passive: true })</script></body>`);
    error = await director(page).scroll('#top').catch(e => e);
    const jumped = Number(/page moved its own scroll position (-?\d+) px past where the wheel took it/.exec(error.message)?.[1]);
    expect(jumped).toBeGreaterThan(1000);
    expect(error.message).not.toContain("layout moved the element");
    await page.close();
    // An element clipped where nothing scrolls to it gets the facts and no guess.
    page = await browser.newPage({ viewport: { width: 640, height: 480 } });
    await page.setContent(`<body style="margin:0"><div style="width:300px;height:100px;overflow:hidden;position:relative"><span id="clipped" style="position:absolute;left:900px;width:40px">Clipped</span></div></body>`);
    error = await director(page).scroll('#clipped').catch(e => e);
    expect(error.message).toMatch(/^d\.scroll\(locator\('#clipped'\)\) at \d+\.\d s could not bring the element into view: its box on the page was \(900, 0\) 40×\d+ at the start and \(900, 0\) 40×\d+ at the end, in the 640×480 viewport, and nothing scrolled\.?$/);
  } finally { await browser.close(); }
}, 30_000);

test('the Director frames a locator by its box as it shows, and refuses what it could not frame', async () => {
  const browser = testBrowser();
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 480 } });
    await page.setContent('<body style="margin:0"><button style="margin:40px;width:100px;height:30px">Save</button><p id="gone" hidden>Gone</p><p style="margin-top:2000px">Below</p></body>');
    const notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [] };
    const d = createDirector(followTabs(page), { startedAt: Date.now(), fps: 60, speed: 4 }, notes);
    await d.focus(d.page.getByRole('button', { name: 'Save' }), { for: 1 });
    await d.focus('button');
    expect(notes.focus).toMatchObject([{ box: { x: 40, y: 40, width: 100, height: 30 }, until: expect.any(Number), tab: 0 }, { box: { x: 40, y: 40, width: 100, height: 30 }, tab: 0 }]);
    // A hidden element has no box, and one below the page's view needs a scroll first.
    await expect(d.focus(d.page.locator('#gone'))).rejects.toThrow("d.focus(locator('#gone')) found no visible box for its element; wait until it shows, such as with await locator.waitFor()");
    await expect(d.focus(d.page.getByText('Below'))).rejects.toThrow("d.focus(getByText('Below')) found its element outside the page's view; scroll to it first with d.scroll(locator), which returns its box");
    expect(() => d.focus(null)).toThrow('d.focus needs a locator or a box { x, y, width, height } of finite numbers, but got null, as boundingBox() gives for an element that is hidden or gone');
    expect(notes.focus).toHaveLength(2);
  } finally { await browser.close(); }
}, 30_000);

test('the Director refuses mask options Render could not draw at the call, as a locator given for a padding', async () => {
  const browser = testBrowser();
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 480 } });
    await page.setContent('<button>Save</button><p id="email">ada@example.com</p>');
    const notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [] };
    const d = createDirector(followTabs(page), { startedAt: Date.now(), fps: 60, speed: 4 }, notes);
    await expect(d.mask('#email', { effect: 'spotlight', padding: d.page.getByRole('button') })).rejects.toThrow("d.mask with effect 'spotlight' has padding getByRole('button'); use a number");
    await expect(d.mask('#email', { effect: 'cover', color: 'red' })).rejects.toThrow("d.mask with effect 'cover' has color 'red'; use '#rrggbb'");
    await expect(d.mask('#email', { effect: 'highlight', opacity: 0.4 })).rejects.toThrow("d.mask with effect 'highlight' takes color, blend, sweep, ease, padding or radius, not opacity");
    await expect(d.mask('#email', { effect: 'highlight', blend: 'overlay' })).rejects.toThrow("d.mask with effect 'highlight' has blend 'overlay'; use 'multiply' or 'screen'");
    expect(notes.masks ?? []).toEqual([]);
  } finally { await browser.close(); }
}, 30_000);

test('on Node, a Director failure keeps the line of the Scenario that called it on its stack', async () => {
  // Bun keeps no async frames across these awaits; users run CueTake on Node, which does.
  const dir = await fs.mkdtemp(join(tmpdir(), 'cuetake-stack-'));
  try {
    const src = new URL('../src/', import.meta.url).href, playwright = import.meta.resolve('playwright');
    await fs.writeFile(join(dir, 'scenario.mjs'), `import { chromium } from '${playwright}';
import { createDirector } from '${src}director.js';
import { followTabs } from '${src}follow-tabs.js';
import { atScenario } from '${src}pipeline.js';
async function run(d) {
  await d.scroll('#far');
}
const browser = await chromium.launch({ headless: true, channel: 'chromium' });
const page = await browser.newPage({ viewport: { width: 640, height: 480 } });
await page.setContent('<body style="margin:0"><div style="height:3000px"><h2 id="far" style="margin-top:2000px">Far</h2></div><script>addEventListener("wheel", e => e.preventDefault(), { passive: false })</script></body>');
const error = await run(createDirector(followTabs(page), { startedAt: Date.now(), fps: 60, speed: 4 }, { focus: [], wide: [], said: [], forwarded: [], pointer: [] })).catch(e => e);
await browser.close();
console.log(error.stack);
console.log(atScenario(error, ${JSON.stringify(join(dir, 'scenario.mjs'))}).message);
`);
    const node = spawnSync('node', [join(dir, 'scenario.mjs')], { encoding: 'utf8' });
    expect(node.stderr).toBe('');
    expect(node.stdout).toContain('moved nothing');
    expect(node.stdout).toContain(`at async run (file://${join(await fs.realpath(dir), 'scenario.mjs')}:6:`);
    // The Take's error names that line by the path the Scenario was given as, though Node shows its real path.
    expect(node.stdout).toContain(`did not scroll the page; the page may take the wheel itself, or something lies over it (at ${join(dir, 'scenario.mjs')}:6)`);
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
}, 30_000);

test('the Director masks every element a locator matches, following it as the page scrolls, inside iframes and when it is replaced', async () => {
  const browser = testBrowser();
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 480 } });
    await page.setContent(`<div style="height:2000px"><input data-testid="email" style="position:absolute;left:100px;top:300px;width:200px;height:30px;margin:0;border:0;padding:0">
      <iframe srcdoc="<p id=card style='margin:0;position:absolute;left:10px;top:20px;width:50px;height:10px'>4242</p>" style="position:absolute;left:300px;top:100px;width:200px;height:100px;border:0"></iframe></div>`);
    const startedAtMs = Date.now();
    await installProbe(page);
    const notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [] }, ran = new AbortController();
    const d = createDirector(followTabs(page), { startedAt: startedAtMs, fps: 60, signal: ran.signal }, notes);
    await expect(d.mask(d.page.getByTestId('email'), { effect: 'pixelate' })).rejects.toThrow("d.mask needs effect blur, cover, spotlight or highlight, not 'pixelate'");
    const email = await d.mask(d.page.getByTestId('email'));
    await d.mask(d.page.frameLocator('iframe').locator('#card'), { effect: 'cover', color: '#ff0000' });
    await d.wait(200);
    await page.evaluate(() => scrollTo(0, 100));
    await d.wait(300);
    email.end();
    // The page replaces the field with a new one, lower down; the mask follows the new one.
    await page.evaluate(() => { const old = document.querySelector('[data-testid=email]'), next = old.cloneNode(); next.style.top = '500px'; old.replaceWith(next); });
    await d.wait(600);
    ran.abort();
    const spotlight = await d.mask(d.page.getByTestId('email'), { effect: 'spotlight' });
    expect(spotlight.end).toBeFunction();
    expect(notes.elements.slice(0, 2)).toEqual([{ id: 0, tab: 0, name: "getByTestId('email')" }, { id: 1, tab: 0, name: "locator('iframe').contentFrame().locator('#card')" }]);
    // Made before the Director first waited, a blur or cover masks from the start of Capture; a spotlight from when it was made.
    expect(notes.masks.slice(0, 2)).toEqual([{ t: 0, end: expect.any(Number), element: 0, effect: 'blur' }, { t: 0, end: null, element: 1, effect: 'cover', color: '#ff0000' }]);
    expect(notes.masks[0].end).toBeGreaterThan(0.45);
    expect(notes.masks[2].t).toBeGreaterThan(1);
    const { watched } = await collectTimeline(page, startedAtMs);
    const ys = id => watched.find(w => w.id === id).boxes.map(([, ...boxes]) => boxes.map(box => box.join(' ')).join());
    expect(ys(0)[0]).toBe('100 300 200 30');
    expect(ys(0)).toContain('100 200 200 30');
    expect(ys(0).at(-1)).toBe('100 400 200 30');
    // The card is placed through its iframe, which clips it, and moves up with it as the page scrolls.
    expect(ys(1)[0]).toBe('310 120 50 10 300 100 200 100');
    expect(ys(1).at(-1)).toBe('310 20 50 10 300 0 200 100');
  } finally { await browser.close(); }
}, 30_000);

test('a masked element or passage inside a scroll container is recorded with the region that clips it', async () => {
  const browser = testBrowser();
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 480 } });
    await page.setContent(`<style>body { margin: 0; font: 16px/20px monospace } p { margin: 0; height: 20px }</style>
      <div id="list" style="position:absolute;left:100px;top:100px;width:200px;height:60px;overflow:auto">
        <div style="height:40px"></div><p id="row" style="width:120px">ada@example.com</p><div style="height:400px"></div>
        <p id="split"><span style="display:inline-block;width:30px;overflow:hidden">bob</span>@example.com</p>
        <b id="pinned" style="position:fixed;left:400px;top:10px;width:50px;height:20px">1</b>
        <b id="loose" style="position:absolute;left:400px;top:10px;width:50px;height:20px">2</b>
      </div>
      <div style="position:absolute;left:0;top:300px"><div style="width:80px;height:20px;overflow:hidden"><i id="escapes" style="position:absolute;left:200px;top:0;width:50px;height:20px">3</i></div></div>`);
    const startedAtMs = Date.now();
    await installProbe(page);
    const notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [] }, d = createDirector(followTabs(page), { startedAt: startedAtMs, fps: 60 }, notes);
    for (const id of ['row', 'pinned', 'loose', 'escapes']) await d.mask(`#${id}`);
    await d.mask('#list', { text: 'ada@example.com' });
    await d.mask('#split', { text: 'bob@example.com' });
    for (const top of [50, 200]) { await d.wait(200); await page.evaluate(top => { document.querySelector('#list').scrollTop = top; }, top); }
    await d.wait(200);
    const { watched } = await collectTimeline(page, startedAtMs), boxesOf = id => watched.find(w => w.id === id).boxes.map(([, box]) => box);
    const clip = [100, 100, 200, 60];
    expect(boxesOf(0)).toEqual([[100, 140, 120, 20, ...clip], [100, 90, 120, 20, ...clip], [100, -60, 120, 20, ...clip]]);
    // What no scroll container clips has no such region: fixed, or placed by an ancestor outside the container.
    expect(boxesOf(1)).toEqual([[400, 10, 50, 20]]);
    expect(boxesOf(3)).toEqual([[200, 300, 50, 20]]);
    // The list places this one, and clips all of it.
    expect(boxesOf(2)[0]).toEqual([500, 110, 50, 20, ...clip]);
    // A passage's line is clipped by the container the locator names itself, and by no more than each part of it is.
    for (const id of [4, 5]) expect(boxesOf(id).map(([line]) => line.slice(4))).toEqual([clip, clip, clip]);
  } finally { await browser.close(); }
}, 30_000);

test('the Director masks a passage inside each element a locator matches: one box per line it covers, across inline elements, every match, followed and found again, none until it shows', async () => {
  const browser = testBrowser();
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 480 } });
    // A monospace font 20 characters wide: "Up to 144 FPS on" fills the first line, so the passage wraps after "on".
    await page.setContent(`<style>body { margin: 0; font: 16px/20px monospace } p, li { margin: 0 }</style>
      <div style="height:2000px">
        <p id="fps" style="position:absolute;left:10px;top:10px;width:20ch">Up to <b>144</b>
          FPS on every    display we tested</p>
        <ul style="position:absolute;left:300px;top:10px;width:40ch;margin:0;padding:0;list-style:none">
          <li>ada@example.com and bob@example.com</li><li>Signed in as cy@example.com</li><li>No email</li>
        </ul>
        <p id="late" style="position:absolute;left:10px;top:200px;width:40ch"></p>
      </div>`);
    // One character's advance, from a run of 100: a box 1ch wide is rounded to Chromium's 1/64 px.
    const ch = await page.evaluate(() => { const probe = document.createElement('span'); probe.style.font = '16px monospace'; probe.textContent = '0'.repeat(100); document.body.append(probe); const width = probe.getBoundingClientRect().width / 100; probe.remove(); return width; });
    const startedAtMs = Date.now();
    await installProbe(page);
    const notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [] }, ran = new AbortController();
    const d = createDirector(followTabs(page), { startedAt: startedAtMs, fps: 60, signal: ran.signal }, notes);
    await expect(d.mask('#fps', { text: 5 })).rejects.toThrow("d.mask needs text as a string or a RegExp, such as '144 FPS' or /\\S+@\\S+/, not 5");
    await expect(d.mask('#fps', { text: '' })).rejects.toThrow("d.mask needs text as a string or a RegExp, such as '144 FPS' or /\\S+@\\S+/, not ''");
    await d.mask('#fps', { effect: 'highlight', text: '144 FPS on every display' });
    await d.mask(d.page.locator('li'), { text: /\S+@\S+/ });
    // A string matches in the same case only; a passage not on the page yet masks nothing until it shows.
    await d.mask('#fps', { effect: 'cover', text: 'fps' });
    await d.mask('#late', { effect: 'cover', text: 'Total: 42' });
    await d.wait(200);
    await page.evaluate(() => scrollTo(0, 100));
    await d.wait(200);
    await page.evaluate(() => { document.querySelector('#late').textContent = 'Total:\n 42 items'; });
    await d.wait(200);
    // The page replaces the paragraph with a new one, lower down; the mask finds the passage in the new one.
    await page.evaluate(() => { const old = document.querySelector('#fps'), next = old.cloneNode(true); next.style.top = '400px'; old.replaceWith(next); });
    await d.wait(500);
    ran.abort();
    expect(notes.elements).toEqual([
      { id: 0, tab: 0, name: "locator('#fps')", text: '144 FPS on every display' },
      { id: 1, tab: 0, name: "locator('li')", text: { regexp: '\\S+@\\S+', flags: '' } },
      { id: 2, tab: 0, name: "locator('#fps')", text: 'fps' },
      { id: 3, tab: 0, name: "locator('#late')", text: 'Total: 42' },
    ]);
    // The text option is the element's, not the mask's, so the Edit never carries it.
    expect(notes.masks.map(mask => Object.keys(mask))).not.toContainEqual(expect.arrayContaining(['text']));
    const { watched } = await collectTimeline(page, startedAtMs);
    const samples = id => watched.find(w => w.id === id)?.boxes ?? [];
    const near = (a, b) => Math.abs(a - b) < 1;
    // A box as [x, which 20 px line it sits in from an element's `top`, width], its text's height inside that line.
    const onLine = ([x, y, width, height], top) => {
      const line = Math.floor((y - top) / 20);
      expect(height).toBeGreaterThan(14);
      expect(y - top - line * 20 + height).toBeLessThanOrEqual(20.5);
      return [x, line, width];
    };
    // A length to within half a pixel: Chromium places text in 1/64 px, so n characters can end a hair off n × ch.
    const px = length => expect.closeTo(length, 0);
    // The wrapped passage: "144 FPS on" on the first line after "Up to ", "every display" from the start of the second.
    const [first] = samples(0), [[line1, line2]] = first.slice(1);
    expect(first.slice(1)).toHaveLength(1);
    expect(first[1]).toHaveLength(2);
    const [x1, top1, width1] = onLine(line1, 10);
    expect([x1, top1]).toEqual([px(10 + 6 * ch), 0]);
    // The space where the line wraps may count.
    expect(width1).toBeGreaterThanOrEqual(Math.floor(10 * ch));
    expect(width1).toBeLessThanOrEqual(Math.ceil(11 * ch));
    expect(onLine(line2, 10)).toEqual([10, 1, px(13 * ch)]);
    // Scrolled 100 px up, then found again in the new paragraph at 400 px: 300 px down from where it was.
    expect(samples(0).some(([, [[, y]]]) => near(y, line1[1] - 100))).toBe(true);
    const [, [last1, last2]] = samples(0).at(-1);
    expect([onLine(last1, 300), onLine(last2, 300)].map(([x, line]) => [x, line])).toEqual([[px(10 + 6 * ch), 0], [10, 1]]);
    // Every match in every element, in order: two in the first item, one in the second, none in the third.
    const emails = samples(1)[0].slice(1);
    expect(emails.map(match => match.length)).toEqual([1, 1, 1]);
    expect(emails.map(([box]) => onLine(box, 10))).toEqual([
      [300, 0, px(15 * ch)], [px(300 + 20 * ch), 0, px(15 * ch)], [px(300 + 13 * ch), 1, px(14 * ch)],
    ]);
    // Never in another case.
    expect(samples(2).every(sample => sample.length === 1)).toBe(true);
    // None until the page wrote it, across a line break, then one line.
    const late = samples(3);
    expect(late[0]).toHaveLength(1);
    expect(late.at(-1).slice(1)).toHaveLength(1);
    expect(onLine(late.at(-1)[1][0], 100)).toEqual([10, 0, px(9 * ch)]);
    expect(maskWarnings(notes.masks.map(({ t, end, element, effect }) => ({ effect, element, start: t, ...(end != null && { end }) })), watched.map(w => ({ ...notes.elements[w.id], boxes: w.boxes })))).toEqual([
      "Mask 2 (cover from 0.00 s) found no 'fps' in locator('#fps') on the page during its span, so it drew nothing; check the passage and the locator, or when the passage shows",
    ]);
  } finally { await browser.close(); }
}, 30_000);

test('the Director masks a passage from the moment it shows, whether a details opens or a class shows it', async () => {
  const browser = testBrowser();
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 480 } });
    await page.setContent(`<style>body { margin: 0; font: 16px/20px monospace } p { margin: 0 } .later { display: none } .shown .later { display: block }</style>
      <details id="more"><summary>More</summary><p>Write to ada@example.com</p></details>
      <div id="panel"><p>Contact:</p><p class="later">bob@example.com</p></div>`);
    const startedAtMs = Date.now();
    await installProbe(page);
    const notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [] }, ran = new AbortController();
    const d = createDirector(followTabs(page), { startedAt: startedAtMs, fps: 60, signal: ran.signal }, notes);
    await d.mask('#more', { text: /\S+@\S+/ });
    await d.mask('#panel', { text: /\S+@\S+/ });
    await d.wait(300);
    await page.evaluate(() => { document.querySelector('#more').open = true; document.querySelector('#panel').classList.add('shown'); });
    await d.wait(300);
    ran.abort();
    const { watched } = await collectTimeline(page, startedAtMs);
    const samples = id => watched.find(w => w.id === id)?.boxes ?? [];
    for (const id of [0, 1]) {
      // Nothing while the passage is hidden, then one match on one line once it shows.
      expect(samples(id)[0]).toHaveLength(1);
      const [, ...matches] = samples(id).at(-1);
      expect(matches).toHaveLength(1);
      expect(matches[0]).toHaveLength(1);
    }
  } finally { await browser.close(); }
}, 30_000);

test('Render covers a masked element where it moves, blurs a fixed box past reading, spotlights a box, and Previews show them', async () => {
  const dir = await fs.mkdtemp(join(tmpdir(), 'cuetake-masks-'));
  const browser = testBrowser();
  try {
    const sourcePath = join(dir, 'source.webm'), outputPath = join(dir, 'final.mp4');
    // A black page with a red square at 240, 100, 20 CSS px wide.
    await fs.writeFile(sourcePath, await syntheticSource(browser, 1.6));
    const elements = [{ id: 0, tab: 0, name: "getByTestId('email')", boxes: [[0, [20, 150, 40, 40]], [0.7, [100, 150, 40, 40]]] }];
    const timeline = { viewport: { width: 320, height: 240 }, duration: 1.5, elements };
    const edit = bare({ masks: [
      { effect: 'cover', element: 0, color: '#0000ff', padding: 0 },
      { effect: 'blur', box: { x: 236, y: 96, width: 28, height: 28 }, end: 0.6 },
      { effect: 'spotlight', box: { x: 230, y: 90, width: 40, height: 40 }, start: 1.2, ease: 0, feather: 0, dim: 0.5 },
    ] });
    const render = await renderFinal({ sources: [sourcePath], finalPath: outputPath, timeline, ...forRender(edit, dir) });
    expect(render.masks).toEqual([
      { effect: 'cover', element: 0, start: 0, end: 1.5, frames: [0, 44] },
      { effect: 'blur', box: { x: 236, y: 96, width: 28, height: 28 }, start: 0, end: 0.6, frames: [0, 17] },
      { effect: 'spotlight', box: { x: 230, y: 90, width: 40, height: 40 }, start: 1.2, end: 1.5, frames: [36, 44] },
    ]);
    // The cover sits on the element, and the red square's center is blurred into the black around it.
    const [covered, left, square] = await pixelsAt(browser, await extractFrame(outputPath, 0.3), [[40, 170], [120, 170], [250, 110]]);
    expect(covered[2]).toBeGreaterThan(200);
    expect(Math.max(...left)).toBeLessThan(40);
    expect(square[0]).toBeGreaterThan(15);
    expect(square[0]).toBeLessThan(150);
    // After the element moves the cover follows it, and the blur has ended.
    const [moved, gone, sharp] = await pixelsAt(browser, await extractFrame(outputPath, 1), [[120, 170], [40, 170], [250, 110]]);
    expect(moved[2]).toBeGreaterThan(200);
    expect(Math.max(...gone)).toBeLessThan(40);
    expect(sharp[0]).toBeGreaterThan(180);
    // The spotlight dims the cover outside its box, and leaves the square inside it.
    const [lit, dimmed] = await pixelsAt(browser, await extractFrame(outputPath, 1.35), [[250, 110], [120, 170]]);
    expect(lit[0]).toBeGreaterThan(180);
    expect(dimmed[2]).toBeGreaterThan(90);
    expect(dimmed[2]).toBeLessThan(170);
    // A Preview shows the masks as the Final does.
    const { files, tiles } = previewOf(dir, [['current', edit]]);
    const preview = await composePreview({ sources: [sourcePath], timeline, tiles, files, at: 0.3 });
    const [previewed] = await pixelsAt(browser, preview, [[40, 170]]);
    expect(previewed[2]).toBeGreaterThan(200);
    // A mask Render cannot draw stops it, naming the mask.
    await expect(renderFinal({ sources: [sourcePath], finalPath: outputPath, timeline, ...forRender(bare({ masks: [{ effect: 'blur', element: 4 }] }), dir) }))
      .rejects.toThrow('The masks cannot be drawn: Mask 0 (blur) follows element 4, which the Timeline does not record');
  } finally { await browser.close(); await fs.rm(dir, { recursive: true, force: true }); }
}, 60_000);

test('Render highlights text as a selection sweeping in, tinting a light page and lifting a dark one, once where bands overlap, over a blur, under the Cursor, and Previews show it', async () => {
  const dir = await fs.mkdtemp(join(tmpdir(), 'cuetake-highlight-'));
  const browser = testBrowser();
  try {
    const sourcePath = join(dir, 'source.webm'), outputPath = join(dir, 'final.mp4');
    await fs.writeFile(sourcePath, await textSource(browser, 1.6));
    const timeline = { viewport: { width: 320, height: 240 }, duration: 1.5, pointer: [[0, 230, 40], [1.5, 230, 40]], events: [] };
    const band = (x, y, more = {}) => ({ effect: 'highlight', box: { x, y, width: 140, height: 30 }, padding: 0, ...more });
    const edit = bare({ masks: [
      // Over the black bar on the light page, and the white one on the dark page.
      band(10, 40),
      band(170, 40, { blend: 'screen' }),
      // Two bands on the light page, overlapping from 120 to 130.
      band(10, 100), band(10, 120),
      // A highlight over a blurred bar.
      { effect: 'blur', box: { x: 10, y: 170, width: 140, height: 30 }, padding: 0 },
      band(10, 170),
    ] });
    const render = await renderFinal({ sources: [sourcePath], finalPath: outputPath, timeline, ...forRender(edit, dir) });
    expect(render.masks[0]).toEqual({ effect: 'highlight', box: { x: 10, y: 40, width: 140, height: 30 }, start: 0, end: 1.5, frames: [1, 44] });
    // 0.1 s in, the sweep has crossed a quarter of each band, from the left.
    const [swept, ahead] = await pixelsAt(browser, await extractFrame(outputPath, 0.1), [[20, 45], [120, 45]]);
    expect(swept[2] - swept[0]).toBeGreaterThan(40);
    expect(Math.min(...ahead)).toBeGreaterThan(235);
    // Swept, the band tints the light page and keeps its text black; on the dark page it lifts the
    // background and keeps the text white. The default colors are a light and a dark selection blue.
    const at = [[120, 45], [80, 55], [290, 45], [290, 55], [80, 110], [80, 125], [80, 185], [237, 47]];
    const [light, text, dark, lightText, once, overlap, blurred, cursor] = await pixelsAt(browser, await extractFrame(outputPath, 0.8), at);
    expect(light[0]).toBeGreaterThan(160); expect(light[0]).toBeLessThan(200); expect(light[2]).toBeGreaterThan(235);
    expect(Math.max(...text)).toBeLessThan(40);
    expect(dark[2]).toBeGreaterThan(90); expect(dark[2] - dark[0]).toBeGreaterThan(50);
    expect(Math.min(...lightText)).toBeGreaterThan(225);
    // Overlapping bands tint once, no darker where they overlap.
    overlap.forEach((value, i) => expect(Math.abs(value - once[i])).toBeLessThan(8));
    // A highlight over a blur tints it and keeps it blurred: the black bar under it shows only as a smudge.
    expect(blurred[0]).toBeGreaterThan(60);
    expect(blurred[2] - blurred[0]).toBeGreaterThan(15);
    // The Cursor is drawn over the dark band as usual.
    expect(Math.min(...cursor)).toBeGreaterThan(180);
    // A Preview shows the highlight as the Final does.
    const { files, tiles } = previewOf(dir, [['current', edit]]);
    const [previewed] = await pixelsAt(browser, await composePreview({ sources: [sourcePath], timeline, tiles, files, at: 0.8 }), [[120, 45]]);
    expect(previewed[0]).toBeLessThan(200); expect(previewed[2]).toBeGreaterThan(235);
    // A highlight Render cannot draw stops it, naming the highlight.
    await expect(renderFinal({ sources: [sourcePath], finalPath: outputPath, timeline, ...forRender(bare({ masks: [band(10, 40, { opacity: 0.5 })] }), dir) }))
      .rejects.toThrow('The masks cannot be drawn: Mask 0 (highlight) takes color, blend, sweep, ease, padding or radius, not opacity');
  } finally { await browser.close(); await fs.rm(dir, { recursive: true, force: true }); }
}, 60_000);

test('Render dims every window around the spotlights showing together, popups too, and lights each one\'s region, melting boxes that sit close', async () => {
  const dir = await fs.mkdtemp(join(tmpdir(), 'cuetake-spotlights-'));
  const browser = testBrowser();
  try {
    const sources = [join(dir, 'source-0.webm'), join(dir, 'source-1.webm')], outputPath = join(dir, 'final.mp4');
    // Each Source is black with a red square: at 240, 100 on the page, 20 CSS px wide, and at 120, 50 in
    // the popup, 10 wide. The popup sits centered over the page, at 80, 60, so its square is at 200, 110.
    for (const path of sources) await fs.writeFile(path, await syntheticSource(browser, 1));
    const timeline = { viewport: { width: 320, height: 240 }, duration: 0.9, events: [{ type: 'front', t: 0, tab: 1 }],
      tabs: [{ id: 0, opener: null, viewport: { width: 320, height: 240 } }, { id: 1, opener: 0, viewport: { width: 160, height: 120 } }] };
    const light = { effect: 'spotlight', start: 0.4, ease: 0, feather: 0, dim: 0.5 };
    const edit = bare({ masks: [
      { effect: 'cover', box: { x: 20, y: 20, width: 40, height: 40 }, color: '#0000ff', padding: 0 },
      { effect: 'cover', box: { x: 20, y: 180, width: 40, height: 40 }, color: '#0000ff', padding: 0 },
      { ...light, box: { x: 20, y: 20, width: 40, height: 40 } },
      { ...light, box: { x: 236, y: 96, width: 28, height: 28 } },
      // Under the popup, a blue band with three boxes lit on it: two 10 px apart, and one 50 px from them.
      { effect: 'cover', box: { x: 100, y: 190, width: 120, height: 40 }, color: '#0000ff', padding: 0 },
      ...[100, 130, 200].map(x => ({ ...light, box: { x, y: 190, width: 20, height: 20 }, padding: 0 })),
    ] });
    await renderFinal({ sources, finalPath: outputPath, timeline, ...forRender(edit, dir) });
    const at = [[40, 40], [250, 110], [40, 200], [205, 115]];
    const [cover, square, other, popup] = await pixelsAt(browser, await extractFrame(outputPath, 0.3), at);
    expect(cover[2]).toBeGreaterThan(200);
    expect(square[0]).toBeGreaterThan(180);
    expect(other[2]).toBeGreaterThan(200);
    expect(popup[0]).toBeGreaterThan(180);
    // Both spotlights light their own region; neither dims the other's. The rest dims, the popup with it.
    const [litCover, litSquare, dimCover, dimPopup] = await pixelsAt(browser, await extractFrame(outputPath, 0.7), at);
    expect(litCover[2]).toBeGreaterThan(200);
    expect(litSquare[0]).toBeGreaterThan(180);
    // The boxes 10 px apart melt into one region, lighting the gap; the one 50 px away lights alone.
    const [melted, apart] = await pixelsAt(browser, await extractFrame(outputPath, 0.7), [[125, 200], [175, 200]]);
    expect(melted[2]).toBeGreaterThan(200);
    for (const [value] of [[dimCover[2]], [dimPopup[0]], [apart[2]]]) {
      expect(value).toBeGreaterThan(90);
      expect(value).toBeLessThan(170);
    }
  } finally { await browser.close(); await fs.rm(dir, { recursive: true, force: true }); }
}, 60_000);

test('Render draws a Desktop only inside the App windows showing, each clipped to its frame, with the Background between them', async () => {
  const dir = await fs.mkdtemp(join(tmpdir(), 'cuetake-desktop-'));
  const browser = testBrowser();
  try {
    // The Source is a 320×240-point Desktop at scale 2: black, with a red square at 240, 100, 20 points wide.
    const source = join(dir, 'source-0.webm'), outputPath = join(dir, 'final.mp4');
    await fs.writeFile(source, await syntheticSource(browser, 1));
    await fs.writeFile(join(dir, 'blue.glsl'), 'void main() { color = vec4(0.0, 0.0, 1.0, 1.0); }');
    const viewport = { width: 320, height: 240 }, window = { id: 1, layer: 0, x: 0, y: 0, width: 200, height: 150, radius: 0 };
    const menu = { id: 2, layer: 101, x: 220, y: 90, width: 60, height: 40, radius: 0 };
    const timeline = { viewport, duration: 0.9, tabs: [{ id: 0, opener: null, viewport }], windows: [{ t: 0, shown: [window] }, { t: 0.5, shown: [window, menu] }] };
    await renderFinal({ sources: [source], finalPath: outputPath, timeline, ...forRender(bare({ frame: { background: [{ shader: 'blue.glsl' }] } }), dir) });
    const at = [[100, 75], [250, 110], [300, 200], [210, 120]];
    const [inWindow, square, outside, between] = await pixelsAt(browser, await extractFrame(outputPath, 0.2), at);
    expect(inWindow[2]).toBeLessThan(60);
    // Before the menu opens, the square it will show is not drawn: only the Background is there.
    for (const pixel of [square, outside, between]) expect(pixel[2]).toBeGreaterThan(200);
    const [, shownSquare, stillOutside] = await pixelsAt(browser, await extractFrame(outputPath, 0.7), at);
    expect(shownSquare[0]).toBeGreaterThan(180);
    expect(shownSquare[2]).toBeLessThan(80);
    expect(stillOutside[2]).toBeGreaterThan(200);
  } finally { await browser.close(); await fs.rm(dir, { recursive: true, force: true }); }
}, 60_000);

/**
 * An MP4 Desktop Source as the helper writes it: a black 640×480 picture in H.264 from 0 s, `seconds` long, and with
 * `tones` a stereo 48 kHz audio track, silent but for a 440 Hz tone of amplitude 0.5 over each [from, to] seconds; without
 * them, no audio track. The audio is PCM, not the helper's AAC, since Mediabunny writes AAC without its encoder delay
 * and the tones would land 44 ms late.
 */
async function desktopSource(browser, seconds, tones) {
  const page = await browser.newPage();
  try {
    await page.route('**/*', async route => route.request().url().endsWith('/mediabunny.js')
      ? route.fulfill({ body: await fs.readFile(join(import.meta.dir, '../node_modules/mediabunny/dist/bundles/mediabunny.min.mjs')), contentType: 'text/javascript' })
      : route.fulfill({ body: '<!doctype html>', contentType: 'text/html' }));
    await page.goto('https://source.invalid/');
    const base64 = await page.evaluate(async ([seconds, tones]) => {
      const MB = await import('/mediabunny.js');
      const output = new MB.Output({ format: new MB.Mp4OutputFormat(), target: new MB.BufferTarget() });
      const canvas = Object.assign(document.createElement('canvas'), { width: 640, height: 480 }), ctx = canvas.getContext('2d');
      const video = new MB.CanvasSource(canvas, { codec: 'avc', bitrate: 1e6 });
      output.addVideoTrack(video, { frameRate: 30 });
      const audio = tones && new MB.AudioBufferSource({ codec: 'pcm-s16' });
      if (audio) output.addAudioTrack(audio);
      await output.start();
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 640, 480);
      for (let i = 0; i < seconds * 30; i++) await video.add(i / 30, 1 / 30);
      if (audio) {
        const rate = 48000, buffer = new AudioBuffer({ length: seconds * rate, sampleRate: rate, numberOfChannels: 2 });
        for (const [from, to] of tones) for (let channel = 0; channel < 2; channel++) {
          const samples = buffer.getChannelData(channel);
          for (let i = Math.round(from * rate); i < Math.round(to * rate); i++) samples[i] = 0.5 * Math.sin(2 * Math.PI * 440 * i / rate);
        }
        await audio.add(buffer);
      }
      await output.finalize();
      let binary = '';
      for (const b of new Uint8Array(output.target.buffer)) binary += String.fromCharCode(b);
      return btoa(binary);
    }, [seconds, tones ?? null]);
    return Buffer.from(base64, 'base64');
  } finally { await page.close(); }
}

test('Render plays a Desktop\'s Sound where the Edit hears it, at its Source time, and refuses a span when the Desktop has none', async () => {
  const dir = await fs.mkdtemp(join(tmpdir(), 'cuetake-desktop-sound-'));
  const browser = testBrowser();
  try {
    const source = join(dir, 'source-0.mp4'), finalPath = join(dir, 'final.mp4');
    const viewport = { width: 320, height: 240 }, window = { id: 1, layer: 0, x: 0, y: 0, width: 320, height: 240, radius: 0 };
    const timeline = { viewport, duration: 1.5, tabs: [{ id: 0, opener: null, viewport }], windows: [{ t: 0, shown: [window] }] };
    const render = () => renderFinal({ sources: [source], finalPath, timeline, ...forRender(bare({ sound: { volume: 1, heard: [{ start: 0.3, end: 1.1 }] } }), dir) });
    // The App played a tone from 0.6 to 0.9 s, heard, and another from 1.25 s, after the span.
    await fs.writeFile(source, await desktopSource(browser, 1.5, [[0.6, 0.9], [1.25, 1.45]]));
    await render();
    // The tone starts where it is in the Source: an App's Sound is in step with its picture, so nothing is taken off.
    const [onset] = await audioOnsets(browser, finalPath, [0.4]);
    expect(Math.abs(onset - 0.6)).toBeLessThan(0.015);
    const [before, heard, after] = await audioLevels(browser, finalPath, [[0.35, 0.55], [0.65, 0.85], [1.28, 1.42]]);
    expect(before).toBeLessThan(0.001);
    expect(heard).toBeGreaterThan(0.25);
    expect(after).toBeLessThan(0.001);
    // A Desktop recorded with no Sound, as on a Mac older than macOS 14.2, refuses the span.
    await fs.writeFile(source, await desktopSource(browser, 1.5));
    await expect(render()).rejects.toThrow("The span of Sound from 0.30 s cannot be heard: this Take's Desktop has no Sound, since it was recorded before CueTake recorded the Sound of Apps, or on a Mac older than macOS 14.2 (capture.json then notes \"audio\": null); record the Take again");
  } finally { await browser.close(); await fs.rm(dir, { recursive: true, force: true }); }
}, 60_000);

test('Render fades the Cursor out where the Edit hides it, back in after, and out as the camera heads back wide', async () => {
  const dir = await fs.mkdtemp(join(tmpdir(), 'cuetake-hidden-'));
  const browser = testBrowser();
  try {
    const sourcePath = join(dir, 'source.webm'), outputPath = join(dir, 'final.mp4');
    await fs.writeFile(sourcePath, await syntheticSource(browser, 2.5));
    const timeline = { viewport: { width: 320, height: 240 }, duration: 2.5, pointer: [[0, 60, 60], [2.5, 60, 60]], events: [] };
    await renderFinal({ sources: [sourcePath], finalPath: outputPath, timeline, ...forRender(bare({ cursorHidden: [{ start: 0.5, end: 1.3 }], camera: { endWide: 0.6 } }), dir) });
    const arrowAt = async t => Math.min(...(await pixelsAt(browser, await extractFrame(outputPath, t), [[67, 67]]))[0]);
    expect(await arrowAt(0.3)).toBeGreaterThan(180);
    expect(await arrowAt(0.9)).toBeLessThan(60);
    expect(await arrowAt(1.6)).toBeGreaterThan(180);
    expect(await arrowAt(2.4)).toBeLessThan(60);
  } finally { await browser.close(); await fs.rm(dir, { recursive: true, force: true }); }
}, 60_000);

test('Render draws the built-in cursor at the pointer and a spark around each click', async () => {
  const dir = await fs.mkdtemp(join(tmpdir(), 'cuetake-cursor-'));
  const browser = testBrowser();
  try {
    const sourcePath = join(dir, 'source.webm'), outputPath = join(dir, 'final.mp4');
    await fs.writeFile(sourcePath, await syntheticSource(browser, 0.6));
    const timeline = { viewport: { width: 320, height: 240 }, duration: 1, pointer: [[0, 60, 60], [1, 60, 60]], events: [{ type: 'click', t: 0.2, x: 200, y: 60 }] };
    await renderFinal({ sources: [sourcePath], finalPath: outputPath, timeline, ...forRender(bare({ clickEffect: { draw: 'spark' } }), dir) });
    // A spark ray sits ~26 px from the click along 22.5° at t=0.3; the arrow's body lies along the diagonal below-right of its tip.
    const ray = [Math.round(200 + 26 * Math.cos(Math.PI / 8)), Math.round(60 + 26 * Math.sin(Math.PI / 8))];
    const [arrow, spark, clear] = await pixelsAt(browser, await extractFrame(outputPath, 0.3), [[67, 67], ray, [120, 200]]);
    expect(Math.min(...arrow)).toBeGreaterThan(180);
    expect(Math.min(...spark)).toBeGreaterThan(110);
    expect(Math.max(...clear)).toBeLessThan(40);
    const [gone] = await pixelsAt(browser, await extractFrame(outputPath, 0.9), [ray]);
    expect(Math.max(...gone)).toBeLessThan(40);
  } finally { await browser.close(); await fs.rm(dir, { recursive: true, force: true }); }
}, 60_000);

test('Render draws the Cursor in the shape the page asked for, pressed while held, and shown while still', async () => {
  const dir = await fs.mkdtemp(join(tmpdir(), 'cuetake-cursor-'));
  const browser = testBrowser();
  try {
    const sourcePath = join(dir, 'source.webm'), outputPath = join(dir, 'final.mp4');
    await fs.writeFile(sourcePath, await syntheticSource(browser, 0.6));
    const timeline = {
      viewport: { width: 320, height: 240 }, duration: 2.6, pointer: [[0, 60, 60]], shapes: [[0, 'default'], [0.4, 'pointer']],
      events: [{ type: 'click', t: 0.8, end: 0.9, x: 60, y: 60 }],
    };
    await renderFinal({ sources: [sourcePath], finalPath: outputPath, timeline, ...forRender(bare(), dir) });
    const frame = async (t, points) => (await pixelsAt(browser, await extractFrame(outputPath, t), points)).map(rgb => Math.min(...rgb));
    // The arrow's body is right of its tip; the hand's thumb is left of the fingertip, and its palm reaches lower.
    const arrow = [67, 67], thumb = [54, 74], palm = [64, 82];
    const [arrowBody, noThumb] = await frame(0.1, [arrow, thumb]);
    expect(arrowBody).toBeGreaterThan(180);
    expect(noThumb).toBeLessThan(60);
    const [hand, palmUp] = await frame(0.5, [thumb, palm]);
    expect(hand).toBeGreaterThan(180);
    expect(palmUp).toBeGreaterThan(180);
    // Held, the hand shrinks toward its fingertip; released, it springs back.
    expect((await frame(0.9, [palm]))[0]).toBeLessThan(60);
    expect((await frame(1.3, [palm]))[0]).toBeGreaterThan(180);
    // Still to the end, it stays shown.
    const still = await frame(2.4, [thumb, palm]);
    expect(Math.min(...still)).toBeGreaterThan(180);
  } finally { await browser.close(); await fs.rm(dir, { recursive: true, force: true }); }
}, 60_000);

/**
 * How wide part-lit red runs in a PNG's rows, as a sharp red edge blurred sideways over black does, and
 * how many pixels are part-lit gray, as the white Cursor blurred is. Part-lit red is a quarter to three
 * quarters as bright as the row's brightest red, since the encoder leaves pure red anywhere from about
 * 190 to 210.
 */
async function partLit(browser, png) {
  const page = await browser.newPage();
  try {
    return await page.evaluate(async data => {
      const image = new Image();
      image.src = `data:image/png;base64,${data}`;
      await image.decode();
      const ctx = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height }).getContext('2d');
      ctx.drawImage(image, 0, 0);
      const pixels = ctx.getImageData(0, 0, image.width, image.height).data, counts = { red: 0, gray: 0 };
      for (let y = 0; y < image.height; y++) {
        const reds = [];
        for (let x = 0; x < image.width; x++) {
          const i = (y * image.width + x) * 4, [r, g, b] = pixels.slice(i, i + 3);
          if (g < 30 && b < 30) reds.push(r);
          if (r > 50 && r < 200 && Math.abs(r - g) < 20 && Math.abs(r - b) < 20) counts.gray++;
        }
        // Only rows through the square count, not those along its top and bottom edges.
        const peak = Math.max(0, ...reds);
        if (peak >= 180) counts.red = Math.max(counts.red, reds.filter(r => r > peak / 4 && r < peak * 3 / 4).length);
      }
      return counts;
    }, png.toString('base64'));
  } finally { await page.close(); }
}

test('Render blurs the window while the camera moves and the Cursor while it moves, and leaves still frames sharp', async () => {
  const dir = await fs.mkdtemp(join(tmpdir(), 'cuetake-blur-'));
  const browser = testBrowser();
  try {
    const sourcePath = join(dir, 'source.webm');
    await fs.writeFile(sourcePath, await syntheticSource(browser, 0.6));
    // The Cursor sweeps across the page in a tenth of a second, then the camera zooms quickly onto the red square, as far in as it goes.
    const timeline = { viewport: { width: 320, height: 240 }, duration: 3, pointer: [[0, 20, 200], [0.3, 20, 200], [0.4, 300, 200]], events: [] };
    const camera = { response: 0.15, padding: 0, endWide: 1, targets: [{ t: 1, box: { x: 230, y: 90, width: 40, height: 40 } }] };
    const finals = {};
    for (const shutter of [0.5, 0]) {
      const finalPath = join(dir, `final-${shutter}.mp4`);
      finals[shutter] = { path: finalPath, render: await renderFinal({ sources: [sourcePath], finalPath, timeline, ...forRender(bare({ camera, output: { shutter } }), dir) }) };
    }
    expect(finals[0.5].render.motionBlur.shutter).toBe(0.5);
    expect(finals[0.5].render.motionBlur.frames.camera).toBeGreaterThan(3);
    expect(finals[0.5].render.motionBlur.frames.cursor).toBeGreaterThan(1);
    expect(finals[0].render.motionBlur.frames).toEqual({ camera: 0, cursor: 0 });
    const lit = async (shutter, t) => partLit(browser, await extractFrame(finals[shutter].path, t));

    // Mid-sweep, the blurred Cursor leaves a gray streak where the sharp one has only its edges.
    const [sweeping, sweepingSharp] = [await lit(0.5, 0.35), await lit(0, 0.35)];
    expect(sweeping.gray).toBeGreaterThan(sweepingSharp.gray * 3 + 20);

    // Mid-zoom, the square's sharp sides spread sideways into part-lit red.
    let zooming = 0, zoomingSharp = 0;
    for (let t = 0.43; t < 0.65; t += 1 / 30) {
      zooming = Math.max(zooming, (await lit(0.5, t)).red);
      zoomingSharp = Math.max(zoomingSharp, (await lit(0, t)).red);
    }
    expect(zooming).toBeGreaterThan(zoomingSharp * 2 + 4);

    // Settled on the square with the Cursor still, the frame is as sharp as without a shutter.
    const [still, stillSharp] = [await lit(0.5, 1.2), await lit(0, 1.2)];
    expect(Math.abs(still.red - stillSharp.red)).toBeLessThan(2);
    expect(Math.abs(still.gray - stillSharp.gray)).toBeLessThan(6);
  } finally { await browser.close(); await fs.rm(dir, { recursive: true, force: true }); }
}, 90_000);

test('Render shows keycaps for each Shortcut outside the camera, fading in and out', async () => {
  const dir = await fs.mkdtemp(join(tmpdir(), 'cuetake-keycaps-'));
  const browser = testBrowser();
  try {
    const sourcePath = join(dir, 'source.webm'), outputPath = join(dir, 'final.mp4');
    await fs.writeFile(sourcePath, await syntheticSource(browser, 0.6));
    // An opaque red cap shows where the built-in draws; zoomed in, it must stay put.
    const edit = bare({
      keycaps: { cap: '#ff0000' }, shortcuts: [{ t: 0.5, keys: ['Meta', 'K'] }],
      camera: { maxZoom: 2, padding: 0, lead: 0.1, response: 0.1, endWide: 0, targets: [{ t: 0.2, box: { x: 240, y: 100, width: 20, height: 20 } }] },
    });
    const render = await renderFinal({ sources: [sourcePath], finalPath: outputPath, timeline: { viewport: { width: 320, height: 240 }, duration: 2.4 }, ...forRender(edit, dir) });
    // The Source is black but for a small square, so the Final behind the keycaps is dark.
    expect(render.keycaps).toEqual([{ t: 0.5, keys: ['Meta', 'K'], presses: 1, frames: [15, 59], backdrop: expect.any(Number) }]);
    expect(render.keycaps[0].backdrop).toBeLessThan(0.05);
    // On a 320×240 Final a 1080p pixel is 2/9 of an output pixel, so the Final is 1440 wide in them: the row ends
    // 56 from its right edge and starts 56 down, so the K cap spans about 293 to 308 px across and 12 to 26 px
    // down; this point is inside its face, left of the letter.
    const cap = [295, 18];
    const red = rgb => rgb[0] > 180 && rgb[1] < 80;
    expect(red((await pixelsAt(browser, await extractFrame(outputPath, 0.4), [cap]))[0])).toBe(false);
    expect(red((await pixelsAt(browser, await extractFrame(outputPath, 1), [cap]))[0])).toBe(true);
    expect(red((await pixelsAt(browser, await extractFrame(outputPath, 2.2), [cap]))[0])).toBe(false);
  } finally { await browser.close(); await fs.rm(dir, { recursive: true, force: true }); }
}, 60_000);

test('Render turns the busy ball once a second', async () => {
  const dir = await fs.mkdtemp(join(tmpdir(), 'cuetake-cursor-'));
  const browser = testBrowser();
  try {
    const sourcePath = join(dir, 'source.webm'), outputPath = join(dir, 'final.mp4');
    await fs.writeFile(sourcePath, await syntheticSource(browser, 0.6));
    const timeline = { viewport: { width: 320, height: 240 }, duration: 1.2, pointer: [[0, 160, 120]], shapes: [[0, 'wait']], events: [] };
    await renderFinal({ sources: [sourcePath], finalPath: outputPath, timeline, ...forRender(bare(), dir) });
    // A point on the ball changes color as it turns, and comes back a second later.
    const colorAt = async t => (await pixelsAt(browser, await extractFrame(outputPath, t), [[166, 120]]))[0];
    const [first, turned, again] = [await colorAt(0.15), await colorAt(0.4), await colorAt(1.15)];
    const apart = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
    expect(apart(first, turned)).toBeGreaterThan(60);
    expect(apart(first, again)).toBeLessThan(30);
  } finally { await browser.close(); await fs.rm(dir, { recursive: true, force: true }); }
}, 60_000);

test('Render frames the page in the built-in chrome over an agent shader Background, with its parameters', async () => {
  const dir = await fs.mkdtemp(join(tmpdir(), 'cuetake-frame-'));
  const browser = testBrowser();
  try {
    const sourcePath = join(dir, 'source.webm'), outputPath = join(dir, 'final.mp4');
    await fs.writeFile(sourcePath, await syntheticSource(browser, 0.6));
    await fs.writeFile(join(dir, 'solid.glsl'), 'void main() { color = vec4(tint, 1.0); }');
    const viewport = { width: 320, height: 240 };
    const edit = bare({ output: { width: 854, height: 480 }, frame: { padding: 0.08, radius: 12, url: 'example.com', chrome: { draw: 'browser' }, background: [{ shader: 'solid.glsl', tint: '#2050e0' }] } });
    await renderFinal({ sources: [sourcePath], finalPath: outputPath, timeline: { viewport, duration: 1 }, ...forRender(edit, dir) });
    const stage = layout(edit, viewport, 44);
    expect(await inspectFinal(outputPath)).toMatchObject({ width: 854, height: 480, decodedFrames: 30 });
    const pageCenter = [Math.round(stage.page.x + stage.page.w * 0.3), Math.round(stage.page.y + stage.page.h / 2)];
    const chrome = [Math.round(stage.window.x + stage.window.w * 0.8), Math.round(stage.window.y + stage.chrome / 2)];
    const [background, page, bar] = await pixelsAt(browser, await extractFrame(outputPath, 0.5), [[4, 4], pageCenter, chrome]);
    expect(background[0]).toBeLessThan(60); expect(background[2]).toBeGreaterThan(190);
    expect(Math.max(...page)).toBeLessThan(40);              // the black Source
    expect(Math.min(...bar)).toBeGreaterThan(220);           // light chrome bar
    // The address bar changes text from the Source time a navigation committed on another host.
    const moved = { ...edit, frame: { ...edit.frame, urls: [{ t: 0.5, url: 'checkout.stripe.test/pay' }] } };
    await renderFinal({ sources: [sourcePath], finalPath: outputPath, timeline: { viewport, duration: 1 }, ...forRender(moved, dir) });
    const field = Array.from({ length: 120 }, (_, i) => [Math.round(stage.window.x + stage.window.w * (0.3 + 0.4 * i / 120)), Math.round(stage.window.y + stage.chrome / 2)]);
    const ink = rgb => Math.min(...rgb) < 200;
    const early = (await pixelsAt(browser, await extractFrame(outputPath, 0.2), field)).map(ink);
    const late = (await pixelsAt(browser, await extractFrame(outputPath, 0.8), field)).map(ink);
    const again = (await pixelsAt(browser, await extractFrame(outputPath, 0.3), field)).map(ink);
    expect(early.filter(Boolean).length).toBeGreaterThan(3);
    expect(late.filter(Boolean).length).toBeGreaterThan(early.filter(Boolean).length);  // a longer address
    expect(again).toEqual(early);
  } finally { await browser.close(); await fs.rm(dir, { recursive: true, force: true }); }
}, 60_000);

test('Render draws the chrome even when its sharpest size is past what the GPU holds in one texture', async () => {
  const dir = await fs.mkdtemp(join(tmpdir(), 'cuetake-wide-chrome-'));
  const browser = testBrowser();
  try {
    const sourcePath = join(dir, 'source.webm'), outputPath = join(dir, 'final.mp4');
    await fs.writeFile(sourcePath, await syntheticSource(browser, 0.4));
    // A wide viewport and a deep zoom ask for a chrome sprite over 11,000 px wide; GPUs without a
    // discrete card often hold 8192 at most.
    const viewport = { width: 1440, height: 900 };
    const edit = bare({ output: { width: 854, height: 480 }, camera: { maxZoom: 8 }, frame: { padding: 0.08, radius: 12, url: 'example.com', chrome: { draw: 'browser' }, background: [{ shader: 'fluted' }] } });
    const stage = layout(edit, viewport, 44);
    expect(viewport.width * stage.scale * 8 * 2).toBeGreaterThan(8192);
    await renderFinal({ sources: [sourcePath], finalPath: outputPath, timeline: { viewport, duration: 0.5 }, ...forRender(edit, dir) });
    const bar = [Math.round(stage.window.x + stage.window.w * 0.8), Math.round(stage.window.y + stage.chrome / 2)];
    const [pixel] = await pixelsAt(browser, await extractFrame(outputPath, 0.25), [bar]);
    expect(Math.min(...pixel)).toBeGreaterThan(220);           // the light chrome bar, not black
  } finally { await browser.close(); await fs.rm(dir, { recursive: true, force: true }); }
}, 60_000);

test('a Preview composes each Look over the Source exactly where Render would place it', async () => {
  const dir = await fs.mkdtemp(join(tmpdir(), 'cuetake-preview-'));
  const browser = testBrowser();
  try {
    const sourcePath = join(dir, 'source.webm');
    await fs.writeFile(sourcePath, await syntheticSource(browser, 0.6));
    const viewport = { width: 320, height: 240 }, timeline = { viewport, duration: 1, pointer: [], events: [] };
    const filled = bare({ output: { width: 1440, height: 1080 } });
    const [red] = await pixelsAt(browser, await composePreview({ sources: [sourcePath], timeline, ...previewOf(dir, [['current', filled]]) }), [[250 * 4.5, 110 * 4.5]]);
    expect(red[0]).toBeGreaterThan(180);
    expect(red[1]).toBeLessThan(60);

    // An SVG image layer, and the default fluted glass with its soft shadow.
    await fs.writeFile(join(dir, 'paper.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="9"><rect width="16" height="9" fill="#f4f4f5"/></svg>');
    const framed = background => withDefaults({ output: { width: 1920, height: 1080 }, frame: { url: 'example.com', ...(background && { background }) } });
    const edits = [framed([{ image: 'paper.svg' }]), framed()];
    const png = await composePreview({ sources: [sourcePath], timeline, at: 0.5, ...previewOf(dir, edits.map((edit, i) => [`tile ${i}`, edit])) });
    const sheet = previewSheet(edits.map(outputSize));
    const stage = layout(edits[0], viewport, 44);
    const corner = tile => [Math.round(tile.x + 6), Math.round(tile.y + 6)];
    const glow = tile => [Math.round(tile.x + 20), Math.round(tile.y + tile.h - 20)];   // where the brand light sits
    const page = tile => [Math.round(tile.x + (stage.page.x + stage.page.w * 0.3) / 2), Math.round(tile.y + (stage.page.y + stage.page.h / 2) / 2)];
    const [paper, fluted, paperPage, flutedPage] = await pixelsAt(browser, png, [corner(sheet.tiles[0]), glow(sheet.tiles[1]), page(sheet.tiles[0]), page(sheet.tiles[1])]);
    expect(Math.min(...paper)).toBeGreaterThan(200);
    expect(fluted[0]).toBeGreaterThan(fluted[1] + 30);   // lit by the red square's brand color
    expect(Math.max(...paperPage, ...flutedPage)).toBeLessThan(40);   // the black Source in both windows
  } finally { await browser.close(); await fs.rm(dir, { recursive: true, force: true }); }
}, 60_000);

/** An Edit for a 320×240 viewport in a 540×960 Final under the vertical Look's frame, with a band 240 px tall above the window. */
const titled = title => bare({ output: { width: 540, height: 960 }, frame: { padding: [4 / 9, 0.03, 4 / 9, 0.03], align: 'top' }, title });

test('Capture measures the chrome as Render draws it: each built-in, an image at the window\'s width, and none', async () => {
  const dir = await fs.mkdtemp(join(tmpdir(), 'cuetake-chrome-'));
  try {
    const framed = chrome => ({ frame: { chrome } });
    expect(await chromeHeight(framed({ draw: 'browser' }), dir, 1440)).toBe(44);
    expect(await chromeHeight(framed({ draw: 'macos-dark' }), dir, 1440)).toBe(28);
    expect(await chromeHeight(framed(false), dir, 1440)).toBe(0);
    // Agent-written drawing code runs only in the render page; its height may be a function of its params.
    await fs.writeFile(join(dir, 'bar.js'), 'export const height = params => params.tall ? 60 : 30; export function draw() {}');
    expect(await chromeHeight(framed({ draw: 'bar.js', tall: true }), dir, 1440)).toBe(60);
    // An image 400×20 drawn across a window 1200 wide is 60 tall, unless the item gives its height.
    await fs.writeFile(join(dir, 'bar.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="20"><rect width="400" height="20" fill="#ddd"/></svg>');
    expect(await chromeHeight(framed({ image: 'bar.svg' }), dir, 1200)).toBe(60);
    expect(await chromeHeight(framed({ image: 'bar.svg', height: 36 }), dir, 1200)).toBe(36);
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
}, 60_000);

test('a Preview draws the Title in the band above the window, styled by its stylesheet, and none under the default styling', async () => {
  const dir = await fs.mkdtemp(join(tmpdir(), 'cuetake-title-preview-'));
  const browser = testBrowser();
  try {
    const sourcePath = join(dir, 'source.webm');
    await fs.writeFile(sourcePath, await syntheticSource(browser, 0.6));
    const timeline = { viewport: { width: 320, height: 240 }, duration: 1, pointer: [], events: [] };
    await fs.writeFile(join(dir, 'band.css'), 'body { background: #ff0000; }');
    const preview = edit => composePreview({ sources: [sourcePath], timeline, ...previewOf(dir, [['current', edit]]) });
    // The band is 240 px tall, and the window starts below it.
    const [band, page] = await pixelsAt(browser, await preview(titled({ css: 'band.css', html: 'Words' })), [[270, 120], [270, 350]]);
    expect(band[0]).toBeGreaterThan(200); expect(band[1]).toBeLessThan(60);
    expect(page[0]).toBeLessThan(200);
    const [none] = await pixelsAt(browser, await preview(titled({ html: 'Words' })), [[270, 120]]);
    expect(none[0]).toBeLessThan(60);
  } finally { await browser.close(); await fs.rm(dir, { recursive: true, force: true }); }
}, 60_000);

test('Render draws the Title from the Edit\'s words outside the camera, rising into place and then still, and refuses what its stylesheet fetches', async () => {
  const dir = await fs.mkdtemp(join(tmpdir(), 'cuetake-title-render-'));
  const browser = testBrowser();
  try {
    const sourcePath = join(dir, 'source.webm'), outputPath = join(dir, 'final.mp4');
    await fs.writeFile(sourcePath, await syntheticSource(browser, 0.6));
    const timeline = { viewport: { width: 320, height: 240 }, duration: 1.4 };
    const zooming = { maxZoom: 2, padding: 0, lead: 0.1, response: 0.1, endWide: 0, targets: [{ t: 0.6, box: { x: 240, y: 100, width: 20, height: 20 } }] };
    // The built-in centers the words between 240 1080p pixels down and the window, 480 down: 180 output px. Sample the row through them.
    const row = Array.from({ length: 220 }, (_, i) => [160 + i, 180]);
    const inkAt = async t => (await pixelsAt(browser, await extractFrame(outputPath, t), row)).map(rgb => Math.min(...rgb) > 200);
    await renderFinal({ sources: [sourcePath], finalPath: outputPath, timeline, ...forRender(merge(titled({ css: 'title', html: 'Record <b>demos</b>', sweep: 0 }), { camera: zooming }), dir) });
    // The built-in rise brings the words in from 0.15 s, over 0.6 s; once landed they hold still while the camera zooms.
    const [before, rising, wide, zoomed] = [await inkAt(0.05), await inkAt(0.3), await inkAt(0.9), await inkAt(1.2)];
    expect(before.filter(Boolean)).toEqual([]);
    expect(wide.filter(Boolean).length).toBeGreaterThan(10);
    expect(rising).not.toEqual(wide);
    expect(zoomed).toEqual(wide);
    // The camera did zoom: the red square it framed, too near the page's right edge to be centered, moved to
    // just right of the Final's middle, 286 to 350 across, with the window's right edge on the Final's.
    const [middleWide] = await pixelsAt(browser, await extractFrame(outputPath, 0.05), [[318, 480]]);
    const [middleZoomed] = await pixelsAt(browser, await extractFrame(outputPath, 1.2), [[318, 480]]);
    expect(middleWide[0]).toBeLessThan(60); expect(middleZoomed[0]).toBeGreaterThan(120);
    // Other words in the Edit render other pixels.
    await renderFinal({ sources: [sourcePath], finalPath: outputPath, timeline, ...forRender(titled({ css: 'title', html: 'Ship', sweep: 0 }), dir) });
    expect(await inkAt(0.9)).not.toEqual(wide);
    await fs.writeFile(join(dir, 'remote.css'), '@import url(https://example.com/title.css);');
    await expect(renderFinal({ sources: [sourcePath], finalPath: outputPath, timeline, ...forRender(titled({ css: 'remote.css', html: 'Words' }), dir) })).rejects.toThrow('no network and refused https://example.com/title.css');
  } finally { await browser.close(); await fs.rm(dir, { recursive: true, force: true }); }
}, 90_000);

test('styling code errors name their file and line, and the render page refuses the network', async () => {
  const dir = await fs.mkdtemp(join(tmpdir(), 'cuetake-errors-'));
  const browser = testBrowser();
  try {
    const sourcePath = join(dir, 'source.webm');
    await fs.writeFile(sourcePath, await syntheticSource(browser, 0.6));
    const timeline = { viewport: { width: 320, height: 240 }, duration: 1, pointer: [], events: [] };
    const preview = edit => composePreview({ sources: [sourcePath], timeline, ...previewOf(dir, [['current', edit]]) });
    await fs.writeFile(join(dir, 'bad.glsl'), 'void main() {\n  color = vec4(missing);\n}');
    await expect(preview(bare({ frame: { background: [{ shader: 'bad.glsl' }] } }))).rejects.toThrow(/bad\.glsl: .*0:2/);
    await fs.writeFile(join(dir, 'remote.js'), "export const height = 30;\nawait fetch('https://example.com/font.woff2');\nexport function draw() {}");
    await expect(preview(bare({ frame: { chrome: { draw: 'remote.js' } } }))).rejects.toThrow('no network and refused https://example.com/font.woff2');
  } finally { await browser.close(); await fs.rm(dir, { recursive: true, force: true }); }
}, 60_000);

/** A mono 16-bit WAV of a 440 Hz tone, `seconds` long. */
function toneWav(seconds, rate = 24000) {
  const n = Math.round(seconds * rate), data = Buffer.alloc(44 + n * 2);
  data.write('RIFF', 0); data.writeUInt32LE(36 + n * 2, 4); data.write('WAVEfmt ', 8); data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20); data.writeUInt16LE(1, 22); data.writeUInt32LE(rate, 24); data.writeUInt32LE(rate * 2, 28);
  data.writeUInt16LE(2, 32); data.writeUInt16LE(16, 34); data.write('data', 36); data.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) data.writeInt16LE(Math.round(Math.sin(2 * Math.PI * 440 * i / rate) * 16000), 44 + i * 2);
  return data;
}

/**
 * Runs `measure(samples, sampleRate, arg)` in a page over a Final's audio as the browser decodes it.
 * `measure` is sent as source, so it can use nothing from outside itself.
 */
async function finalAudio(browser, path, measure, arg) {
  const page = await browser.newPage();
  try {
    await page.route('**/*', route => route.request().url().endsWith('/final.mp4')
      ? fs.readFile(path).then(body => route.fulfill({ body, contentType: 'video/mp4' }))
      : route.fulfill({ body: '<!doctype html>', contentType: 'text/html' }));
    await page.goto('https://levels.invalid/');
    return await page.evaluate(async ([source, arg]) => {
      const buffer = await new OfflineAudioContext(1, 1, 48000).decodeAudioData(await (await fetch('/final.mp4')).arrayBuffer());
      return (0, eval)(source)(buffer.getChannelData(0), buffer.sampleRate, arg);
    }, [measure.toString(), arg]);
  } finally { await page.close(); }
}

/**
 * Runs `measure(samples, sampleRate, arg)` in a page over a Source's audio as Render decodes it: through
 * Mediabunny, each buffer placed at its timestamp, the first channel. Chromium cannot decode Opus in MP4 whole.
 */
async function sourceAudio(browser, path, measure, arg) {
  const page = await browser.newPage();
  try {
    await page.route('**/*', async route => {
      const url = route.request().url();
      if (url.endsWith('/mediabunny.js')) return route.fulfill({ body: await fs.readFile(join(import.meta.dir, '../node_modules/mediabunny/dist/bundles/mediabunny.min.mjs')), contentType: 'text/javascript' });
      if (url.endsWith('/source')) return route.fulfill({ body: await fs.readFile(path), contentType: 'video/mp4' });
      return route.fulfill({ body: '<!doctype html>', contentType: 'text/html' });
    });
    await page.goto('https://levels.invalid/');
    return await page.evaluate(async ([source, arg]) => {
      const MB = await import('/mediabunny.js');
      const track = await new MB.Input({ formats: MB.ALL_FORMATS, source: new MB.UrlSource('/source') }).getPrimaryAudioTrack();
      const chunks = [];
      for await (const { buffer, timestamp } of new MB.AudioBufferSink(track).buffers()) chunks.push({ buffer, timestamp });
      const rate = chunks[0].buffer.sampleRate, end = Math.max(...chunks.map(({ buffer, timestamp }) => timestamp + buffer.duration));
      const samples = new Float32Array(Math.ceil(end * rate));
      for (const { buffer, timestamp } of chunks) samples.set(buffer.getChannelData(0).subarray(Math.max(0, -Math.round(timestamp * rate))), Math.max(0, Math.round(timestamp * rate)));
      return (0, eval)(source)(samples, rate, arg);
    }, [measure.toString(), arg]);
  } finally { await page.close(); }
}

/** The RMS level of a Final's audio, or with `read` sourceAudio a Source's, in each [from, to] window of seconds. */
function audioLevels(browser, path, windows, read = finalAudio) {
  return read(browser, path, (samples, rate, windows) => windows.map(([from, to]) => {
    const part = samples.subarray(Math.round(from * rate), Math.round(to * rate));
    return Math.sqrt(part.reduce((sum, v) => sum + v * v, 0) / part.length);
  }), windows);
}

/** The first moment at or after each of `froms` (seconds) that a Final's audio, or with `read` sourceAudio a Source's, is audible. */
function audioOnsets(browser, path, froms, read = finalAudio) {
  return read(browser, path, (samples, rate, froms) => froms.map(from => {
    for (let i = Math.round(from * rate); i < samples.length; i++) if (Math.abs(samples[i]) > 0.05) return i / rate;
    return null;
  }), froms);
}

test('Render mixes each Line in at its start, as long as the video, and burns in its Subtitles outside the camera', async () => {
  const dir = await fs.mkdtemp(join(tmpdir(), 'cuetake-narration-'));
  const browser = testBrowser();
  try {
    const sourcePath = join(dir, 'source.webm'), outputPath = join(dir, 'final.mp4');
    await fs.writeFile(sourcePath, await syntheticSource(browser, 0.6));
    await fs.writeFile(join(dir, 'a.wav'), toneWav(0.5));
    await fs.writeFile(join(dir, 'b.wav'), toneWav(0.4));
    const narration = { volume: 1, lines: withRows([
      { id: 'a', start: 0.3, text: 'Open the editor.', path: join(dir, 'a.wav') },
      { id: 'b', start: 1.4, text: 'Done.', volume: 0.5, path: join(dir, 'b.wav') },
    ], 'en') };
    // An opaque red band shows where the built-in draws; zoomed in, it must stay put.
    const edit = bare({ subtitles: { band: '#ff0000', padding: 60 }, camera: { maxZoom: 2, padding: 0, lead: 0.1, response: 0.1, endWide: 0, targets: [{ t: 0.2, box: { x: 240, y: 100, width: 20, height: 20 } }] } });
    const render = await renderFinal({ sources: [sourcePath], finalPath: outputPath, timeline: { viewport: { width: 320, height: 240 }, duration: 2 }, ...forRender(edit, dir), narration });
    expect(render.lines).toEqual([{ id: 'a', start: 0.3, duration: 0.5 }, { id: 'b', start: 1.4, duration: 0.4 }]);
    expect(render.subtitles.map(({ id, start, end, rows, frames, top }) => ({ id, start, end, rows, frames, top }))).toEqual([
      { id: 'a', start: 0.3, end: expect.closeTo(1.3, 6), rows: ['Open the editor.'], frames: [9, 38], top: false },
      { id: 'b', start: 1.4, end: 2, rows: ['Done.'], frames: [42, 59], top: false },
    ]);
    const media = await inspectFinal(outputPath, [{ id: 'a', path: join(dir, 'a.wav') }]);
    expect(media.audio).toMatchObject({ channels: 1, sampleRate: 48000 });
    // The encoder's priming is declared, not played, and the audio ends within one AAC frame of the video.
    expect(media.audio.duration).toBeGreaterThanOrEqual(2);
    expect(media.audio.duration).toBeLessThan(2 + 1024 / 48000);
    expect(media.audio.decoded).toBeGreaterThan(0);
    const [aStarts, bStarts] = await audioOnsets(browser, outputPath, [0, 1.35]);
    expect(Math.abs(aStarts - 0.3)).toBeLessThan(0.005);
    expect(Math.abs(bStarts - 1.4)).toBeLessThan(0.005);
    expect(media.lines).toEqual([{ id: 'a', duration: 0.5 }]);
    const [silent, first, gap, second] = await audioLevels(browser, outputPath, [[0, 0.25], [0.4, 0.7], [0.9, 1.3], [1.5, 1.7]]);
    expect(silent).toBeLessThan(0.01);
    expect(first).toBeGreaterThan(0.25);
    expect(gap).toBeLessThan(0.01);
    expect(second).toBeGreaterThan(0.1); expect(second).toBeLessThan(first * 0.7);
    // A 1080p pixel is 2/9 of an output pixel: the band, 56 × 1.3 + 2 × 60 = 193 tall and 40 from the bottom,
    // spans about 188 to 231 px down over the page; this point is in its top padding, above the text.
    const band = [160, 192];
    const [during] = await pixelsAt(browser, await extractFrame(outputPath, 0.6), [band]);
    const [before] = await pixelsAt(browser, await extractFrame(outputPath, 0.1), [band]);
    expect(during[0]).toBeGreaterThan(200); expect(during[1]).toBeLessThan(60);
    expect(Math.max(...before)).toBeLessThan(40);
  } finally { await browser.close(); await fs.rm(dir, { recursive: true, force: true }); }
}, 60_000);

/**
 * A Take a second long whose Edit closes on an End card over a white Background: a green logo laid out by `card.css` in the middle of the Final,
 * a layer of its own, from 53 to 187 output pixels down, above the band it leaves to the Subtitles of the End card's Lines.
 */
async function endCardTake(dir, browser) {
  const sourcePath = join(dir, 'source.webm');
  await fs.writeFile(sourcePath, await syntheticSource(browser, 0.6));
  await fs.writeFile(join(dir, 'paper.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="9"><rect width="16" height="9" fill="#ffffff"/></svg>');
  await fs.writeFile(join(dir, 'logo.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="#00ff00"/></svg>');
  await fs.writeFile(join(dir, 'card.css'), 'html, body { margin: 0; height: 100%; } body { box-sizing: border-box; display: flex; align-items: center; justify-content: center; padding-bottom: calc(var(--subtitleBand) * 1px); } .logo { --layer: 1; height: calc(var(--size) * 1px); } .words { display: none; }');
  const timeline = { viewport: { width: 320, height: 240 }, duration: 1 };
  const closing = card => bare({ frame: { background: [{ image: 'paper.svg' }] }, endCard: { css: 'card.css', size: 600, html: 'Try it free', logo: 'logo.svg', seconds: 1, ...card } });
  return { sourcePath, timeline, closing };
}

test('Render closes the Final on the End card after the Take, its shader composing the Background, the Take\'s held last frame and the layers over time', async () => {
  const dir = await fs.mkdtemp(join(tmpdir(), 'cuetake-end-card-'));
  const browser = testBrowser();
  try {
    const { sourcePath, timeline, closing } = await endCardTake(dir, browser), outputPath = join(dir, 'final.mp4');
    // Crossfades from the Take over the Background to the logo, its only layer, over half a second.
    await fs.writeFile(join(dir, 'crossfade.glsl'), `void main() {
  vec2 px = pixel();
  if (LAYERS != 1) { color = vec4(1.0, 0.0, 1.0, 1.0); return; }
  float k = clamp(uTime / 0.5, 0.0, 1.0);
  vec4 take = takeAt(px, 0.0) * (1.0 - k), logo = layerAt(0, px, 0.0) * k;
  vec3 c = take.rgb + backgroundAt(px, 0.0).rgb * (1.0 - take.a);
  color = vec4(logo.rgb + c * (1.0 - logo.a), 1.0);
}`);
    const render = card => renderFinal({ sources: [sourcePath], finalPath: outputPath, timeline, ...forRender(closing(card), dir) });
    // The middle of the Final, where the logo sits; a corner, where the page sits during the Take and the Background shows after; the red square.
    const at = async t => pixelsAt(browser, await extractFrame(outputPath, t), [[160, 120], [6, 6], [250, 110]]);
    const faded = await render({ shader: 'crossfade.glsl' });
    expect(faded).toMatchObject({ frames: 60, endCard: { start: 1, end: 2, frames: [30, 59] } });
    expect((await inspectFinal(outputPath)).decodedFrames).toBe(60);
    const [take, first, half, full] = [await at(0.5), await at(1), await at(1.25), await at(1.8)];
    expect(Math.max(...take[0], ...take[1])).toBeLessThan(40); expect(take[2][0]).toBeGreaterThan(200);
    // As the End card appears it shows the Take held; halfway, the logo is half over a page half gone to the white Background.
    expect(Math.max(...first[0], ...first[1])).toBeLessThan(40); expect(first[2][0]).toBeGreaterThan(200);
    expect(half[0][0]).toBeGreaterThan(40); expect(half[0][0]).toBeLessThan(100);
    expect(half[0][1]).toBeGreaterThan(160); expect(half[0][1]).toBeLessThan(220);
    expect(half[1][0]).toBeGreaterThan(80); expect(half[1][0]).toBeLessThan(180);
    expect(full[0][1]).toBeGreaterThan(220); expect(full[0][0]).toBeLessThan(40);
    expect(Math.min(...full[1], ...full[2])).toBeGreaterThan(220);
    // The built-in finale: the Take leaves at once with no exit, and without the Background the End card is black around the logo, which rises in.
    await render({ background: false, exit: 0 });
    const [cut, landed] = [await at(1), await at(1.9)];
    expect(Math.max(...cut[1], ...cut[2])).toBeLessThan(40);
    expect(landed[0][1]).toBeGreaterThan(200); expect(landed[0][0]).toBeLessThan(80);
    expect(Math.max(...landed[1])).toBeLessThan(40);
    const [lowEdge] = await pixelsAt(browser, await extractFrame(outputPath, 1.9), [[160, 182]]);
    expect(lowEdge[1]).toBeGreaterThan(150);
    // With the Background it stays behind, dimmed.
    await render({});
    const [dimmed] = [await at(1.9)];
    expect(Math.min(...dimmed[1])).toBeGreaterThan(110); expect(Math.max(...dimmed[1])).toBeLessThan(200);
    expect(dimmed[0][1]).toBeGreaterThan(200);
    await fs.writeFile(join(dir, 'broken.glsl'), 'void main() { color = nothing; }');
    await expect(render({ shader: 'broken.glsl' })).rejects.toThrow('broken.glsl');
  } finally { await browser.close(); await fs.rm(dir, { recursive: true, force: true }); }
}, 180_000);

test('an End card holds until its own Lines end, spoken and subtitled over it, while a Line of the Take must end with the Take', async () => {
  const dir = await fs.mkdtemp(join(tmpdir(), 'cuetake-end-card-lines-'));
  const browser = testBrowser();
  try {
    const { sourcePath, timeline, closing } = await endCardTake(dir, browser), outputPath = join(dir, 'final.mp4');
    await fs.writeFile(join(dir, 'a.wav'), toneWav(0.5));
    await fs.writeFile(join(dir, 'outro.wav'), toneWav(0.4));
    const lines = take => withRows([
      { id: 'a', start: take, text: 'Open the editor.', path: join(dir, 'a.wav') },
      { id: 'outro', endCard: 0.3, text: 'Try it free.', path: join(dir, 'outro.wav') },
    ], 'en');
    const render = await renderFinal({ sources: [sourcePath], finalPath: outputPath, timeline, ...forRender(closing({ background: false }), dir), narration: { volume: 1, lines: lines(0.2) } });
    // 0.3 s into the End card, 0.4 s long, and a second's beat: 1.7 s after the Take's 30 frames.
    expect(render.frames).toBe(81);
    expect(render.endCard).toEqual({ start: 1, end: 2.7, frames: [30, 80] });
    expect(render.lines).toEqual([{ id: 'a', start: 0.2, duration: 0.5 }, { id: 'outro', endCard: 0.3, start: 1.3, duration: 0.4 }]);
    const outro = render.subtitles.find(cue => cue.id === 'outro');
    expect(outro).toMatchObject({ start: 1.3, rows: ['Try it free.'] });
    expect(outro.frames[0]).toBe(39);
    // The logo moves up out of the band its stylesheet leaves to the Subtitles.
    const [lowEdge] = await pixelsAt(browser, await extractFrame(outputPath, 2.5), [[160, 182]]);
    expect(Math.max(...lowEdge)).toBeLessThan(40);
    const [onset] = await audioOnsets(browser, outputPath, [1]);
    expect(Math.abs(onset - 1.3)).toBeLessThan(0.005);
    expect((await inspectFinal(outputPath)).audio.duration).toBeGreaterThanOrEqual(2.7);
    await expect(renderFinal({ sources: [sourcePath], finalPath: outputPath, timeline, ...forRender(closing({}), dir), narration: { volume: 1, lines: lines(0.8) } }))
      .rejects.toThrow("The Narration does not fit: Line 'a' runs 0.30 s past the end of the Take");
  } finally { await browser.close(); await fs.rm(dir, { recursive: true, force: true }); }
}, 120_000);

test('Render writes a muted Loop beside the Final as an MP4 and a GIF, whose Cursor heads back to where it started as it ends', async () => {
  const dir = await fs.mkdtemp(join(tmpdir(), 'cuetake-loop-'));
  const browser = testBrowser();
  try {
    const sourcePath = join(dir, 'source.webm');
    await fs.writeFile(sourcePath, await syntheticSource(browser, 3.1));
    // The pointer sweeps right at 80 CSS px a second, clicking on the way, which the Final would play a click sound for.
    const timeline = { viewport: { width: 320, height: 240 }, duration: 3, pointer: [[0, 40, 200], [3, 280, 200]], events: [{ type: 'click', t: 1, end: 1.1, x: 120, y: 200 }] };
    const edit = bare({ loop: { back: 1, mp4: { width: 320, fps: 30 }, gif: { width: 320, fps: 25 } } });
    const paths = { mp4: join(dir, 'loop.mp4'), gif: join(dir, 'loop.gif') };
    const plan = loopPlan({ loop: edit.loop, map: timeMap([], 3), output: outputSize(edit) });
    const written = await renderLoop({ sources: [sourcePath], timeline, ...forRender(edit, dir), plan, paths });
    expect(written.map(({ format, width, height, fps, frames }) => ({ format, width, height, fps, frames }))).toEqual([
      { format: 'mp4', width: 320, height: 240, fps: 30, frames: 90 },
      { format: 'gif', width: 320, height: 240, fps: 25, frames: 75 },
    ]);
    for (const [i, output] of plan.outputs.entries()) {
      expect(written[i].bytes).toBe((await fs.stat(paths[output.format])).size);
      expect(loopFileProblems(output, await inspectLoop(paths[output.format]))).toEqual([]);
    }
    // Halfway the Cursor is where the pointer is; on the last frame it is back near where it started, not at the right.
    const [middle] = await pixelsAt(browser, await extractFrame(paths.mp4, 1.5), [[167, 207]]);
    expect(Math.min(...middle)).toBeGreaterThan(180);
    const [home, away] = await pixelsAt(browser, await extractFrame(paths.mp4, 89 / 30), [[47, 207], [284, 207]]);
    expect(Math.min(...home)).toBeGreaterThan(180);
    expect(Math.max(...away)).toBeLessThan(40);
  } finally { await browser.close(); await fs.rm(dir, { recursive: true, force: true }); }
}, 120_000);

test('a Preview shows the End card at a moment of the Final after the Take, and refuses one past its end', async () => {
  const dir = await fs.mkdtemp(join(tmpdir(), 'cuetake-end-card-preview-'));
  const browser = testBrowser();
  try {
    const { sourcePath, timeline, closing } = await endCardTake(dir, browser);
    const preview = (at, card = {}) => composePreview({ sources: [sourcePath], timeline, at, ...previewOf(dir, [['current', closing(card)]]) });
    const [card] = await pixelsAt(browser, await preview(1.8), [[160, 120]]);
    expect(card[1]).toBeGreaterThan(220);
    // Without --at the Preview shows the Take's last moment, never the End card.
    const [last] = await pixelsAt(browser, await preview(null, { exit: 0 }), [[160, 120]]);
    expect(Math.max(...last)).toBeLessThan(40);
    await expect(preview(2.5)).rejects.toThrow('--at must be between 0 and 2 seconds of the Final');
  } finally { await browser.close(); await fs.rm(dir, { recursive: true, force: true }); }
}, 60_000);

/**
 * A Take a second long whose square is red for its first half and green after, and whose Edit opens on a Start card over a white
 * Background: the green logo endCardTake lays out, a layer of its own, in the middle of the Final.
 */
async function startCardTake(dir, browser) {
  const { timeline, closing } = await endCardTake(dir, browser), sourcePath = join(dir, 'turning.webm');
  await fs.writeFile(sourcePath, await syntheticSource(browser, 1, 0.5));
  const opening = card => { const { endCard, ...edit } = closing(); return { ...edit, startCard: { ...endCard, ...card } }; };
  return { sourcePath, timeline, opening };
}

test('Render opens the Final on the Start card, its shader handing over from the layers to the Take\'s held first frame, and plays the Take after it', async () => {
  const dir = await fs.mkdtemp(join(tmpdir(), 'cuetake-start-card-'));
  const browser = testBrowser();
  try {
    const { sourcePath, timeline, opening } = await startCardTake(dir, browser), outputPath = join(dir, 'final.mp4');
    // The logo over the Background for half a second, then a crossfade to the Take over the Background.
    await fs.writeFile(join(dir, 'handover.glsl'), `void main() {
  vec2 px = pixel();
  float k = clamp((uTime - 0.5) / (uDuration - 0.5), 0.0, 1.0);
  vec4 bg = backgroundAt(px, 0.0), logo = layerAt(0, px, 0.0), take = takeAt(px, 0.0);
  color = vec4(mix(logo.rgb + bg.rgb * (1.0 - logo.a), take.rgb + bg.rgb * (1.0 - take.a), k), 1.0);
}`);
    const render = card => renderFinal({ sources: [sourcePath], finalPath: outputPath, timeline, ...forRender(opening(card), dir) });
    // The middle of the Final, where the logo sits; a corner, where the Background shows on the card and the page in the Take; the square.
    const at = async t => pixelsAt(browser, await extractFrame(outputPath, t), [[160, 120], [6, 6], [250, 110]]);
    const handed = await render({ shader: 'handover.glsl' });
    expect(handed).toMatchObject({ frames: 60, startCard: { start: 0, end: 1, frames: [0, 29] } });
    expect(handed.endCard).toBeUndefined();
    expect((await inspectFinal(outputPath)).decodedFrames).toBe(60);
    const [card, handing, started, later] = [await at(0.25), await at(0.97), await at(1.05), await at(1.8)];
    expect(card[0][1]).toBeGreaterThan(220); expect(card[0][0]).toBeLessThan(40);
    expect(Math.min(...card[1], ...card[2])).toBeGreaterThan(220);
    // As it hands over, the card shows the Take's first frame, its square still red, which the Take then plays on from.
    expect(Math.max(...handing[0], ...handing[1])).toBeLessThan(60); expect(handing[2][0]).toBeGreaterThan(180);
    expect(Math.max(...started[0], ...started[1])).toBeLessThan(40); expect(started[2][0]).toBeGreaterThan(200);
    expect(later[2][1]).toBeGreaterThan(200); expect(later[2][0]).toBeLessThan(80);
    // The built-in overture: black without the Background, the logo in place from the first frame, and no Take until the card ends when it cuts.
    await render({ seconds: 2, background: false, enter: 0 });
    const [first, held, last, cut] = [await at(0), await at(1.5), await at(1.95), await at(2.05)];
    for (const shown of [first, held]) { expect(shown[0][1]).toBeGreaterThan(200); expect(Math.max(...shown[1], ...shown[2])).toBeLessThan(40); }
    expect(Math.max(...last[1], ...last[2])).toBeLessThan(40);
    expect(cut[2][0]).toBeGreaterThan(200); expect(Math.max(...cut[0])).toBeLessThan(40);
    // Handing over, its last frame is all but the Take's first.
    await render({ seconds: 2 });
    const [arrived] = [await at(1.95)];
    expect(Math.max(...arrived[0], ...arrived[1])).toBeLessThan(60); expect(arrived[2][0]).toBeGreaterThan(160);
  } finally { await browser.close(); await fs.rm(dir, { recursive: true, force: true }); }
}, 180_000);

test('a Start card holds until its own Lines end, spoken and subtitled over it, and the Take\'s Lines come after it', async () => {
  const dir = await fs.mkdtemp(join(tmpdir(), 'cuetake-start-card-lines-'));
  const browser = testBrowser();
  try {
    const { sourcePath, timeline, opening } = await startCardTake(dir, browser), outputPath = join(dir, 'final.mp4');
    await fs.writeFile(join(dir, 'hello.wav'), toneWav(0.4));
    await fs.writeFile(join(dir, 'a.wav'), toneWav(0.5));
    const lines = withRows([
      { id: 'hello', startCard: 0.2, text: 'Meet CueTake.', path: join(dir, 'hello.wav') },
      { id: 'a', start: 0.2, text: 'Open the editor.', path: join(dir, 'a.wav') },
    ], 'en');
    const render = await renderFinal({ sources: [sourcePath], finalPath: outputPath, timeline, ...forRender(opening({ background: false }), dir), narration: { volume: 1, lines } });
    // 0.2 s into the Start card, 0.4 s long, and a second's beat: 1.6 s, 48 frames, before the Take's 30.
    expect(render.frames).toBe(78);
    expect(render.startCard).toEqual({ start: 0, end: 1.6, frames: [0, 47] });
    expect(render.lines).toEqual([{ id: 'hello', startCard: 0.2, start: 0.2, duration: 0.4 }, { id: 'a', start: 1.8, duration: 0.5 }]);
    expect(render.subtitles.find(cue => cue.id === 'hello')).toMatchObject({ start: 0.2, rows: ['Meet CueTake.'], frames: [6, expect.any(Number)] });
    expect(render.subtitles.find(cue => cue.id === 'a').frames[0]).toBe(54);
    const onsets = await audioOnsets(browser, outputPath, [0, 1]);
    expect(Math.abs(onsets[0] - 0.2)).toBeLessThan(0.005); expect(Math.abs(onsets[1] - 1.8)).toBeLessThan(0.005);
  } finally { await browser.close(); await fs.rm(dir, { recursive: true, force: true }); }
}, 120_000);

test('a Preview shows the Start card at a moment before the Take, and the Take at the moments after it', async () => {
  const dir = await fs.mkdtemp(join(tmpdir(), 'cuetake-start-card-preview-'));
  const browser = testBrowser();
  try {
    const { sourcePath, timeline, opening } = await startCardTake(dir, browser);
    const preview = (at, card = {}) => composePreview({ sources: [sourcePath], timeline, at, ...previewOf(dir, [['current', opening(card)]]) });
    // The built-in overture shows the whole card from its first moment.
    const [card] = await pixelsAt(browser, await preview(0, { seconds: 2 }), [[160, 120]]);
    expect(card[1]).toBeGreaterThan(220);
    // 0.1 s into the Take its square is red; without --at the Preview shows its last moment, the square green.
    const [, early] = await pixelsAt(browser, await preview(2.1, { seconds: 2 }), [[160, 120], [250, 110]]);
    expect(early[0]).toBeGreaterThan(200);
    const [, end] = await pixelsAt(browser, await preview(null, { seconds: 2 }), [[160, 120], [250, 110]]);
    expect(end[1]).toBeGreaterThan(200); expect(end[0]).toBeLessThan(80);
    await expect(preview(3.5, { seconds: 2 })).rejects.toThrow('--at must be between 0 and 3 seconds of the Final');
  } finally { await browser.close(); await fs.rm(dir, { recursive: true, force: true }); }
}, 60_000);

test('an End card\'s layers are the elements its stylesheet gives --layer or its words mark data-layer, a layer inside another part of it, in document order, and its shader receives them with its accent', async () => {
  const dir = await fs.mkdtemp(join(tmpdir(), 'cuetake-end-card-layers-'));
  const browser = testBrowser();
  try {
    const { sourcePath, timeline, closing } = await endCardTake(dir, browser);
    await fs.writeFile(join(dir, 'layers.css'), 'html, body { margin: 0; height: 100%; } body { display: flex; align-items: center; justify-content: center; font: 30px sans-serif; color: white; } .end-card { display: flex; flex-direction: column; align-items: center; } .logo { --layer: 1; height: 40px; } .words p { margin: 4px; width: fit-content; } .words p:first-child, .inner { --layer: 1; }');
    // A font of the stylesheet's is no texture of the shader's.
    await fs.writeFile(join(dir, 'brand.woff2'), 'not read unless used');
    // Green, the item's accent, when the shader receives the logo and the two paragraphs, top to bottom, the second wider than the first with its bold word; magenta otherwise.
    await fs.writeFile(join(dir, 'check.glsl'), `void main() {
  bool ok = LAYERS == 3 && uLayerBox[0].y < uLayerBox[1].y && uLayerBox[1].y < uLayerBox[2].y && uLayerBox[2].z > uLayerBox[1].z;
  color = ok ? vec4(uAccent, 1.0) : vec4(1.0, 0.0, 1.0, 1.0);
}`);
    const card = { css: 'layers.css', shader: 'check.glsl', accent: '#00ff00', files: { brand: 'brand.woff2' }, html: '<p>One</p><p data-layer>Two <b class="inner">x</b></p>' };
    const png = await composePreview({ sources: [sourcePath], timeline, at: 1.5, ...previewOf(dir, [['current', closing(card)]]) });
    const [middle] = await pixelsAt(browser, png, [[160, 120]]);
    expect(middle[1]).toBeGreaterThan(220); expect(middle[0]).toBeLessThan(40); expect(middle[2]).toBeLessThan(40);
  } finally { await browser.close(); await fs.rm(dir, { recursive: true, force: true }); }
}, 60_000);

test('verify reads a Final larger than one Playwright message, as a long 4K Final is, without taking the render browser down', async () => {
  // A plain request for a Final over about 75 MB used to be answered in one message, and the browser closed.
  const dir = await fs.mkdtemp(join(tmpdir(), 'cuetake-large-final-'));
  const browser = testBrowser();
  try {
    const sourcePath = join(dir, 'source.webm'), outputPath = join(dir, 'final.mp4');
    await fs.writeFile(sourcePath, await syntheticSource(browser, 0.6));
    await fs.writeFile(join(dir, 'a.wav'), toneWav(0.5));
    const narration = { volume: 1, lines: withRows([{ id: 'a', start: 0.3, text: 'Open the editor.', path: join(dir, 'a.wav') }], 'en') };
    await renderFinal({ sources: [sourcePath], finalPath: outputPath, timeline: { viewport: { width: 320, height: 240 }, duration: 1 }, ...forRender(bare(), dir), narration });
    const small = await inspectFinal(outputPath);
    // A `free` box, which players and decoders skip, makes the Final as large as a long 4K one.
    const padding = 80 * 1024 * 1024, box = Buffer.alloc(8);
    box.writeUInt32BE(8 + padding, 0); box.write('free', 4, 'latin1');
    await fs.appendFile(outputPath, Buffer.concat([box, Buffer.alloc(padding)]));
    const large = await inspectFinal(outputPath);
    expect(large.decodedFrames).toBe(small.decodedFrames);
    expect(large.audio.decoded).toBe(small.audio.decoded);
    expect(large.powers).toEqual(small.powers);
    expect(large.powers.length).toBeGreaterThan(0);
  } finally { await browser.close(); await fs.rm(dir, { recursive: true, force: true }); }
}, 120_000);

test('Render burns in Subtitles below the window where the Look places them, at the same place while the camera zooms, and drawing code receives the window', async () => {
  const dir = await fs.mkdtemp(join(tmpdir(), 'cuetake-below-'));
  const browser = testBrowser();
  try {
    const sourcePath = join(dir, 'source.webm'), outputPath = join(dir, 'final.mp4');
    await fs.writeFile(sourcePath, await syntheticSource(browser, 0.6));
    await fs.writeFile(join(dir, 'a.wav'), toneWav(0.5));
    // Agent drawing code paints a green strip 20 1080p pixels tall just above the window's box.
    await fs.writeFile(join(dir, 'above.js'), "export function draw(ctx, { window }) { ctx.fillStyle = '#00ff00'; ctx.fillRect(window.x, window.y - 20, window.width, 20); }\n");
    const narration = { volume: 1, lines: withRows([{ id: 'a', start: 0.3, text: 'Type here.', path: join(dir, 'a.wav') }], 'en') };
    // A 240×320 Final with the 320×240 window at its top, 60 px down, and 80 px of padding below it; an
    // opaque blue band shows where the Subtitles draw. The camera zooms on a field at the bottom of the page.
    const edit = bare({
      output: { width: 240, height: 320 }, frame: { padding: [0.25, 0, 1 / 3, 0], align: 'top' },
      subtitles: { band: '#0000ff', below: 40 }, keycaps: { draw: 'above.js' }, shortcuts: [{ t: 0.5, keys: ['Meta', 'K'] }],
      camera: { maxZoom: 2, padding: 0, lead: 0.1, response: 0.1, endWide: 0, targets: [{ t: 0.2, box: { x: 200, y: 210, width: 40, height: 20 } }] },
    });
    const render = await renderFinal({ sources: [sourcePath], finalPath: outputPath, timeline: { viewport: { width: 320, height: 240 }, duration: 2 }, ...forRender(edit, dir), narration });
    // A cue below the window covers no target, so it stays below even with the field zoomed in under it.
    expect(render.subtitles.map(({ id, top }) => ({ id, top }))).toEqual([{ id: 'a', top: false }]);
    // A 1080p pixel is 2/9 of an output pixel: the band, 56 × 1.3 + 2 × 14 = 100.8 tall, starts 40 below the
    // window's bottom at 240 px, so it spans about 249 to 271 px down; the strip spans about 56 to 60 px down.
    const band = [120, 251], strip = [120, 58];
    const blue = rgb => rgb[2] > 200 && rgb[0] < 60 && rgb[1] < 60, green = rgb => rgb[1] > 200 && rgb[0] < 60 && rgb[2] < 60;
    const [bandBefore, stripBefore] = await pixelsAt(browser, await extractFrame(outputPath, 0.15), [band, strip]);
    expect(blue(bandBefore)).toBe(false); expect(green(stripBefore)).toBe(false);
    const [bandZoomed, stripZoomed] = await pixelsAt(browser, await extractFrame(outputPath, 1), [band, strip]);
    expect(blue(bandZoomed)).toBe(true); expect(green(stripZoomed)).toBe(true);
  } finally { await browser.close(); await fs.rm(dir, { recursive: true, force: true }); }
}, 60_000);

test('Render moves a cue to the top of the Final while it would cover a target the camera frames', async () => {
  const dir = await fs.mkdtemp(join(tmpdir(), 'cuetake-raised-'));
  const browser = testBrowser();
  try {
    const sourcePath = join(dir, 'source.webm'), outputPath = join(dir, 'final.mp4');
    await fs.writeFile(sourcePath, await syntheticSource(browser, 0.6));
    await fs.writeFile(join(dir, 'a.wav'), toneWav(0.5));
    await fs.writeFile(join(dir, 'b.wav'), toneWav(0.4));
    const narration = { volume: 1, lines: withRows([
      { id: 'a', start: 0.2, text: 'Type here.', path: join(dir, 'a.wav') },
      { id: 'b', start: 1.6, text: 'Done.', path: join(dir, 'b.wav') },
    ], 'en') };
    // A field at the bottom of the page, typed into while the first cue shows, and read a second after; the camera stays wide.
    const edit = bare({ subtitles: { band: '#ff0000', padding: 60 }, camera: { maxZoom: 1, lead: 0.2, endWide: 0, targets: [{ t: 0.4, box: { x: 100, y: 215, width: 120, height: 20 }, until: 0.5 }] } });
    const render = await renderFinal({ sources: [sourcePath], finalPath: outputPath, timeline: { viewport: { width: 320, height: 240 }, duration: 2.2 }, ...forRender(edit, dir), narration });
    expect(render.subtitles.map(({ id, top }) => ({ id, top }))).toEqual([{ id: 'a', top: true }, { id: 'b', top: false }]);
    // The band spans about 188 to 231 px down at the bottom, and as far from the top, 9 to 52 px down, when raised.
    const top = [160, 14], bottom = [160, 192];
    const red = rgb => rgb[0] > 200 && rgb[1] < 60;
    const [raisedTop, raisedBottom] = await pixelsAt(browser, await extractFrame(outputPath, 0.6), [top, bottom]);
    expect(red(raisedTop)).toBe(true); expect(red(raisedBottom)).toBe(false);
    const [laterTop, laterBottom] = await pixelsAt(browser, await extractFrame(outputPath, 1.8), [top, bottom]);
    expect(red(laterTop)).toBe(false); expect(red(laterBottom)).toBe(true);
  } finally { await browser.close(); await fs.rm(dir, { recursive: true, force: true }); }
}, 60_000);

test('Render refuses Lines that overlap or run past the end, naming them, and audio it cannot decode', async () => {
  const dir = await fs.mkdtemp(join(tmpdir(), 'cuetake-overlap-'));
  const browser = testBrowser();
  try {
    const sourcePath = join(dir, 'source.webm');
    await fs.writeFile(sourcePath, await syntheticSource(browser, 0.6));
    await fs.writeFile(join(dir, 'a.wav'), toneWav(0.8));
    await fs.writeFile(join(dir, 'bad.wav'), 'not audio');
    const render = lines => renderFinal({ sources: [sourcePath], finalPath: join(dir, 'final.mp4'), timeline: { viewport: { width: 320, height: 240 }, duration: 1 }, ...forRender(bare(), dir), narration: { lines } });
    const line = (id, start, file = 'a.wav') => ({ id, start, text: 'Hello.', path: join(dir, file) });
    await expect(render([line('a', 0), line('b', 0.5)])).rejects.toThrow("Line 'a' overlaps 'b' by 0.30 s; Line 'b' runs 0.30 s past the end of the Final");
    await expect(render([line('a', 0, 'bad.wav')])).rejects.toThrow("Line 'a': its audio bad.wav is not a format the browser decodes");
  } finally { await browser.close(); await fs.rm(dir, { recursive: true, force: true }); }
}, 60_000);

test('a Take hears the page only where the Scenario unmuted it, and where its Edit adds a span after, through a full navigation', async () => {
  const server = await sites({ '/': tonePage(), '/next': tonePage('rgb(30,60,30)') });
  const dir = await fs.mkdtemp(join(tmpdir(), 'cuetake-heard-'));
  const browser = testBrowser();
  try {
    const config = {
      name: 'tone', url: `http://127.0.0.1:${server.port}/`, viewport: { width: 640, height: 400 }, capture: { fps: 30, resolutionScale: 1 },
      output: { width: 640, height: 400 }, frame: { padding: 0, radius: 0, chrome: false, background: [], effects: [] }, camera: { endWide: 0 },
      // The clicks play no click sound, so the Final's audio is the page's Sound alone.
      clickSound: false,
    };
    // The page plays from the first click on, heard only from the unmute to the mute; the next page plays unheard.
    await fs.writeFile(join(dir, 'tone.mjs'), `export const config = ${JSON.stringify(config)};
export async function run(d) {
  await d.wait(500);
  await d.click('#play');
  await d.wait(700);
  d.unmute();
  await d.wait(1000);
  d.mute();
  await d.wait(300);
  await d.page.goto(new URL('/next', d.page.url()).href);
  await d.click('#play');
  await d.wait(1200);
}
`);
    const take = join(dir, 'take');
    const { verification } = await recordScenario(join(dir, 'tone.mjs'), take);
    const read = name => fs.readFile(join(take, name), 'utf8').then(JSON.parse);
    const [timeline, edit, render] = await Promise.all(['timeline.json', 'edit.json', 'render.json'].map(read));
    // Each click presses at `t`; the page starts its tone at the release, `end`.
    const clicks = timeline.events.filter(event => event.type === 'click'), [first, second] = clicks.map(event => event.t);
    expect(timeline.events.filter(event => event.type === 'soundHeard')).toEqual([{ type: 'soundHeard', t: expect.any(Number), end: expect.any(Number) }]);
    expect(edit.sound).toEqual({ volume: 1, heard: [{ start: expect.any(Number), end: expect.any(Number) }] });
    const [{ start, end }] = edit.sound.heard, final = join(take, 'final.mp4');
    expect(end - start).toBeGreaterThan(0.95);
    // Nothing fast-forwards, so the span sits at the same place in the Final.
    expect(render.sound).toEqual({ volume: 1, heard: [{ start, end }] });
    // A Final without Lines still has audio as long as its video, which verify checked.
    expect(verification.media.audio).toMatchObject({ channels: 1, sampleRate: 48000 });
    expect(Math.abs(verification.media.audio.duration - verification.media.duration)).toBeLessThan(0.05);
    // verify finds the span loud, and has no Lines to compare it with.
    expect(verification.warnings.filter(warning => warning.includes('Sound'))).toEqual([]);
    const length = verification.media.duration;
    const [unheard, heard, after] = await audioLevels(browser, final, [[first + 0.3, start - 0.1], [start + 0.1, end - 0.1], [end + 0.1, length - 0.05]]);
    expect(unheard).toBeLessThan(0.001);
    expect(heard).toBeGreaterThan(0.25);
    expect(after).toBeLessThan(0.001);
    const [fadesIn] = await audioOnsets(browser, final, [start - 0.3]);
    expect(Math.abs(fadesIn - start)).toBeLessThan(0.05);

    // The page's Sound was recorded where no span hears it: spans added to the Edit hear it without recording again,
    // from the first click on and on the next page, after the navigation.
    await fs.writeFile(join(take, 'edit.json'), JSON.stringify({ ...edit, sound: { volume: 0.5, heard: [{ start: first - 0.2, end: start - 0.3 }, { start, end }, { start: second - 0.2 }] } }));
    await renderTake(take);
    expect((await read('render.json')).sound.heard).toEqual([{ start: first - 0.2, end: start - 0.3 }, { start, end }, { start: second - 0.2, end: expect.closeTo(timeline.duration, 2) }]);
    // The tone starts in the Final with each release, in step with the picture: Render takes back the lag that
    // recording the Tab's Sound adds (SOUND_LAG), about 0.015 s for this page in the Source.
    const onsets = await audioOnsets(browser, final, [first - 0.15, second - 0.15]);
    for (const [i, onset] of onsets.entries()) expect(Math.abs(onset - clicks[i].end)).toBeLessThanOrEqual(0.04);
    const [early, half, next] = await audioLevels(browser, final, [[first + 0.25, start - 0.4], [start + 0.1, end - 0.1], [second + 0.3, length - 0.1]]);
    expect(half).toBeGreaterThan(0.12); expect(half).toBeLessThan(heard * 0.6);
    expect(early).toBeGreaterThan(0.12);
    expect(next).toBeGreaterThan(0.12);

    // A span where the page played nothing yet, before the first click, is named as nearly silent; the loud one is not.
    await fs.writeFile(join(take, 'edit.json'), JSON.stringify({ ...edit, sound: { volume: 1, heard: [{ start: 0.1, end: first - 0.2 }, { start, end }] } }));
    await renderTake(take);
    expect((await verifyTake(take)).warnings.filter(warning => warning.includes('Sound'))).toEqual([
      `The span of Sound from 0.10 s (0.10 to ${(first - 0.2).toFixed(2)} s of the Final) is nearly silent: its Sound may have been blocked or never started. Start it with a click in the Scenario before d.unmute(), or move or remove the span in sound.heard.`,
    ]);

    // verify refuses a Final whose Edit was changed after Render to fast-forward where Sound is heard.
    const forwarded = { start: start + 0.2, end: start + 0.5, rate: 2 };
    await fs.writeFile(join(take, 'edit.json'), JSON.stringify({ ...edit, fastForward: [forwarded] }));
    await expect(verifyTake(take)).rejects.toThrow(`The span of Sound from ${start.toFixed(2)} s overlaps the fast-forward from ${forwarded.start.toFixed(2)} s by 0.30 s of the Source`);

    // Without a span the Final has no audio, as before Sound; verify then refuses an Edit that hears Sound.
    await fs.writeFile(join(take, 'edit.json'), JSON.stringify({ ...edit, sound: { volume: 1, heard: [] } }));
    await renderTake(take);
    expect((await inspectFinal(final)).audio).toBeNull();
    await fs.writeFile(join(take, 'edit.json'), JSON.stringify(edit));
    await expect(verifyTake(take)).rejects.toThrow('no audio track, though the Edit hears Sound');
    // Click sounds alone give the Final audio, from each press as it goes down; verify refuses an Edit that plays them over a Final with none.
    const clicking = { ...edit, sound: { volume: 1, heard: [] }, clickSound: { volume: 0.25 } };
    await fs.writeFile(join(take, 'edit.json'), JSON.stringify(clicking));
    await renderTake(take);
    expect((await read('render.json')).clickSound).toEqual({ volume: 0.25, plays: clicks.flatMap(({ t, end }) => [{ at: t, release: false, ducked: false }, { at: end, release: true, ducked: false }]) });
    expect((await verifyTake(take)).media.audio).toMatchObject({ channels: 1, sampleRate: 48000 });
    const clicked = await audioOnsets(browser, final, [first - 0.15, second - 0.15]);
    for (const [i, onset] of clicked.entries()) expect(Math.abs(onset - clicks[i].t)).toBeLessThan(0.005);
    await fs.writeFile(join(take, 'edit.json'), JSON.stringify({ ...clicking, clickSound: false }));
    await renderTake(take);
    expect((await inspectFinal(final)).audio).toBeNull();
    await fs.writeFile(join(take, 'edit.json'), JSON.stringify(clicking));
    await expect(verifyTake(take)).rejects.toThrow('no audio track, though the Edit plays click sounds');

    // An End card, the built-in laying out words written into the Edit, runs the Final on past the Take, a second
    // here; verify counts its frames, and refuses a Final rendered without it.
    const plain = { ...edit, sound: { volume: 1, heard: [] } }, closing = { ...plain, endCard: { css: 'end-card', html: 'Try it free at <b>example.com</b>', seconds: 1 } };
    await fs.writeFile(join(take, 'edit.json'), JSON.stringify(plain));
    await renderTake(take);
    const without = (await verifyTake(take)).media.packets;
    await fs.writeFile(join(take, 'edit.json'), JSON.stringify(closing));
    await renderTake(take);
    const closed = await verifyTake(take), fps = edit.output.fps;
    expect(closed.media.packets).toBe(without + fps);
    // Times come from frame counts, so they may differ from these sums in the last bit.
    const timed = ({ start, end, ...rest }) => { expect(start).toBeCloseTo(without / fps, 9); expect(end).toBeCloseTo(without / fps + 1, 9); return rest; };
    expect(timed(closed.endCard)).toEqual({});
    expect(timed((await read('render.json')).endCard)).toEqual({ frames: [without, without + fps - 1] });
    await fs.writeFile(join(take, 'edit.json'), JSON.stringify(plain));
    await renderTake(take);
    await fs.writeFile(join(take, 'edit.json'), JSON.stringify(closing));
    await expect(verifyTake(take)).rejects.toThrow(`${without} frames, expected ${without + fps}; the End card was not drawn from frame ${without} to the last; render again`);
  } finally { await browser.close(); server.close(); await fs.rm(dir, { recursive: true, force: true }); }
}, 240_000);

test('Render plays a click sound as each press goes down and a lighter one as it comes up, lower under a Line, none in a fast-forward, and a file of the Edit\'s own', async () => {
  const dir = await fs.mkdtemp(join(tmpdir(), 'cuetake-click-sound-'));
  const browser = testBrowser();
  try {
    const sourcePath = join(dir, 'source.webm'), finalPath = join(dir, 'final.mp4');
    await fs.writeFile(sourcePath, await syntheticSource(browser, 0.6));
    await fs.writeFile(join(dir, 'tick.wav'), toneWav(0.05));
    // A click, a drag and a click inside the fast-forward.
    const events = [
      { type: 'click', t: 0.4, end: 0.5, x: 60, y: 60 }, { type: 'drag', t: 1, end: 1.3, from: { x: 60, y: 60 }, to: { x: 200, y: 60 } },
      { type: 'click', t: 2.2, end: 2.3, x: 200, y: 60 },
    ];
    const timeline = { viewport: { width: 320, height: 240 }, duration: 3, pointer: [[0, 60, 60], [1, 60, 60], [1.3, 200, 60], [3, 200, 60]], events };
    const render = (over, narration) => renderFinal({ sources: [sourcePath], finalPath, timeline, ...forRender(bare({ fastForward: [{ start: 2, end: 2.5, rate: 2 }], ...over }), dir), narration });
    const plays = [[0.4, false], [0.5, true], [1, false], [1.3, true]].map(([at, release]) => ({ at, release, ducked: false }));
    const rendered = await render({});
    expect(rendered.clickSound).toEqual({ volume: 0.25, plays });
    const [clickStarts, dragStarts] = await audioOnsets(browser, finalPath, [0.3, 0.9]);
    expect(Math.abs(clickStarts - 0.4)).toBeLessThan(0.005);
    expect(Math.abs(dragStarts - 1)).toBeLessThan(0.005);
    // Short and quiet: gone 50 ms after the press, the release about half as loud, and nothing while the Final fast-forwards.
    const forwarded = rendered.fastForwards[0];
    const [click, held, release, after, fast] = await audioLevels(browser, finalPath, [[0.4, 0.43], [0.45, 0.5], [0.5, 0.53], [0.55, 0.95], [forwarded.start, forwarded.end]]);
    expect(click).toBeGreaterThan(0.01);
    expect(click).toBeLessThan(0.1);
    expect(held).toBeLessThan(0.001);
    expect(release / click).toBeGreaterThan(0.3);
    expect(release / click).toBeLessThan(0.7);
    expect(after).toBeLessThan(0.001);
    expect(fast).toBeLessThan(0.001);
    // While a Line speaks, here a silent one, the drag's grab plays at half the click's level.
    const silent = toneWav(0.4).fill(0, 44);
    await fs.writeFile(join(dir, 'silent.wav'), silent);
    const ducked = await render({}, { lines: withRows([{ id: 'quiet', start: 0.8, text: 'Hush.', path: join(dir, 'silent.wav') }], 'en') });
    expect(ducked.clickSound.plays.map(play => play.ducked)).toEqual([false, false, true, false]);
    const [loud, quiet] = await audioLevels(browser, finalPath, [[0.4, 0.43], [1, 1.03]]);
    expect(quiet / loud).toBeGreaterThan(0.4);
    expect(quiet / loud).toBeLessThan(0.6);
    // A sound file of the Edit's own plays in its place, at its volume.
    expect((await render({ clickSound: { volume: 0.5, src: 'tick.wav' } })).clickSound).toEqual({ volume: 0.5, src: 'tick.wav', plays });
    const [tick] = await audioLevels(browser, finalPath, [[0.41, 0.44]]);
    expect(tick).toBeGreaterThan(0.12);
    expect(tick).toBeLessThan(0.2);
    // false plays none: without Lines or Sound, the Final has no audio.
    expect(await render({ clickSound: false })).not.toHaveProperty('clickSound');
    expect((await inspectFinal(finalPath)).audio).toBeNull();
    // What cannot play is refused, naming it.
    await expect(render({ clickSound: { volume: -1 } })).rejects.toThrow('The click sound cannot play: clickSound.volume is -1; use a number of 0 or more');
    await fs.writeFile(join(dir, 'bad.wav'), 'not audio');
    await expect(render({ clickSound: { src: 'bad.wav' } })).rejects.toThrow('clickSound.src bad.wav is not a format the browser decodes; use WAV, MP3, M4A, Ogg or FLAC');
  } finally { await browser.close(); await fs.rm(dir, { recursive: true, force: true }); }
}, 120_000);

test('Render refuses Sound it cannot play: spans the Edit gets wrong, and a span in a Take whose Sources have no Sound', async () => {
  const dir = await fs.mkdtemp(join(tmpdir(), 'cuetake-unheard-'));
  const browser = testBrowser();
  try {
    const sourcePath = join(dir, 'source.webm');
    await fs.writeFile(sourcePath, await syntheticSource(browser, 0.6));
    await fs.writeFile(join(dir, 'a.wav'), toneWav(0.3));
    const render = (sound, over = {}, narration = null) => renderFinal({ sources: [sourcePath], finalPath: join(dir, 'final.mp4'), timeline: { viewport: { width: 320, height: 240 }, duration: 1 }, ...forRender(bare({ sound, ...over }), dir), narration });
    await expect(render({ volume: 1, heard: [{ start: 0.5, end: 0.2 }] })).rejects.toThrow('The Sound cannot be heard: The span of Sound from 0.50 s needs an end after its start');
    // Each Line's measured duration places it: the 0.3 s Line overlaps the span from 0.1 s by 0.2 s, and the fast-forward from 0.4 s overlaps its end.
    const narration = { volume: 1, lines: withRows([{ id: 'a', start: 0, text: 'Hello.', path: join(dir, 'a.wav') }], 'en') };
    await expect(render({ volume: 1, heard: [{ start: 0.1, end: 0.6 }] }, { fastForward: [{ start: 0.4, end: 0.8, rate: 2 }] }, narration)).rejects.toThrow(
      "The Sound cannot be heard: The span of Sound from 0.10 s overlaps Line 'a' by 0.20 s of the Final; end the span before the Line, or start it after; The span of Sound from 0.10 s overlaps the fast-forward from 0.40 s by 0.20 s of the Source");
    await expect(render({ volume: 1, heard: [{ start: 0.2, end: 0.5 }] })).rejects.toThrow("The span of Sound from 0.20 s cannot be heard: this Take's Sources have no Sound, since they were recorded before CueTake recorded it, or the browser gave Capture no audio track (capture.json then notes \"audio\": null); record the Take again");
  } finally { await browser.close(); await fs.rm(dir, { recursive: true, force: true }); }
}, 120_000);

test('Render launches its browser again once it is closed', async () => {
  const dir = await fs.mkdtemp(join(tmpdir(), 'cuetake-relaunch-'));
  const browser = testBrowser();
  try {
    const sourcePath = join(dir, 'source.webm');
    await fs.writeFile(sourcePath, await syntheticSource(browser, 0.6));
    const before = await extractFrame(sourcePath, 0.3);
    await closeRenderBrowser();
    expect(await extractFrame(sourcePath, 0.3)).toEqual(before);
  } finally { await browser.close(); await fs.rm(dir, { recursive: true, force: true }); }
}, 60_000);
