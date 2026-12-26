import { test, expect } from 'bun:test';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import pkg from '../package.json' with { type: 'json' };
import { scenarioSchema, summarizeFrames, captureWarnings, timelineWarnings, captureScale, finalOutput, narrationSchema, timelineOf, desktopTimelineOf, appReport, recordScenario, atScenario, scenarioOverLook, scenarioLook, saveLookFromTake, applyLookToTake, placeLines } from '../src/pipeline.js';
import { placeRecords } from '../src/probe.js';
import { captureSeconds } from '../src/tab-capture.js';
import { drawsWithGpu } from '../src/environment.js';
import { fitZoom, holdsWhole, viewAt, settleSeconds, moveSeconds, pageBounds, aimOf, wideFor, easeOutSeconds } from '../src/camera.js';
import { cameraTargets, cameraOf, createEdit, DEFAULT_STYLE, withDefaults, addressBar, addressOf, merge } from '../src/edit.js';
import { pointerAt, presses, sparksAt, heldSpans, pressScale, shapeAt, drawnShape, cursorTrack, cursorHiddenSpans, cursorHiddenAt, hiddenWhileTyping, afterPress, PRESS_OUT } from '../src/cursor.js';
import { random, reachMs, reach, landing, pauseMs, typingDelays, scrollMs } from '../src/motion.js';
import { atShortSide, layout, windowBox, zoomArea, cameraStage, cameraView, onScreen, cueOnTop, brandHue, brandColor, accentColor, previewSheet } from '../src/stage.js';
import { draw as drawSubtitles } from '../src/styles/subtitles.js';
import { draw as drawKeycaps } from '../src/styles/keycaps.js';
import { exposure, moments, cropAt, shutterOf } from '../src/shutter.js';
import { lookFromEdit, applyLook, mergeLook, summarize, saveLook, loadLook, listLooks, removeLook, resolvedLook } from '../src/look.js';
import { bundle, codeRefs, forRender, BUILTIN_DIR, BUILTINS } from '../src/styles.js';
import { npxFolders, uninstall } from '../src/uninstall.js';
import { ensureHome } from '../src/home.js';
import { serveRange } from '../src/render.js';
import { subtitleRows, subtitleCues, withRows, lineProblems, toSrt, toVtt, wordInLine } from '../src/narration.js';
import { shortcutKeys, keycapShows, keycapTrack } from '../src/shortcuts.js';
import { timeMap, fastForwardProblems, retimed, linesInFinal, badgeAt } from '../src/time-map.js';
import { windowMaps, tabTrack, inWindow, carried, seenBy, tabStrip, stripSwitches } from '../src/tabs.js';
import { tabBoxes } from '../src/styles/browser.js';
import { BRIEF_MASK, maskTrack, maskProblems, maskWarnings, mergedPast } from '../src/masks.js';
import { DRIFT, follower } from '../src/follow.js';
import { soundProblems, heardInFinal, audioPowers, soundWarnings } from '../src/sound.js';
import { clickPlays, clickSamples, clickSoundProblems, CLICK_LENGTH, RELEASE, UNDER_LINE } from '../src/click-sound.js';
import { deadTime } from '../src/dead-time.js';
import { marksInFinal } from '../src/marks.js';
import { finalTiming, finalCues, cardProblems, CARD_BEAT } from '../src/cards.js';
import { loopPlan, loopCrop, loopCursor, loopHidden, loopFileProblems } from '../src/loop.js';
import { gifWriter } from '../src/gif.js';
import { finalCamera, cameraFreeAt, cameraMove } from '../src/final-camera.js';
import { BRIEF_SHOT, cameraReport, cameraWarnings } from '../src/camera-report.js';
import { windowsAt, drawnWindows, desktopWarnings, titleBarSpot, desktopFor, windowOpenings } from '../src/desktop.js';
import { createAppDirector } from '../src/app-director.js';
import { clockOf, pressPace } from '../src/director.js';
import { macKeys } from '../src/mac-keys.js';
import { deviceNamed, xcodeProblem } from '../src/simulator.js';
import { treeLines, appLocators } from '../src/app-locators.js';
import fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

test('validates capture settings but passes styling through untouched', () => {
  const base = { name: 'demo', url: 'https://example.com' };
  expect(scenarioSchema.safeParse({ ...base, capture: { fps: 45 } }).success).toBe(false);
  expect(scenarioSchema.safeParse({ ...base, viewport: { width: 1441, height: 900 } }).success).toBe(false);
  expect(scenarioSchema.parse(base).capture.fps).toBe(60);
  expect(scenarioSchema.parse(base).capture.resolutionScale).toBe(2);
  expect(scenarioSchema.parse({ ...base, capture: { resolutionScale: 3 } }).capture.resolutionScale).toBe(3);
  expect(scenarioSchema.safeParse({ ...base, capture: { resolutionScale: 4 } }).success).toBe(false);
  expect(scenarioSchema.safeParse({ ...base, capture: { resolutionScale: 2.5 } }).success).toBe(false);
  expect(scenarioSchema.parse(base).director).toEqual({ speed: 1, seed: 1 });
  expect(scenarioSchema.safeParse({ ...base, director: { speed: 0 } }).success).toBe(false);
  expect(scenarioSchema.safeParse({ ...base, director: { pace: 2 } }).success).toBe(false);
  const styling = { output: { width: 1234, height: 4 }, frame: { glow: 'anything' } };
  expect(scenarioSchema.parse({ ...base, ...styling })).toMatchObject(styling);
});

/** A Tab's capture stats: a still page whose encoder kept up, with `overrides`. */
const tabStats = overrides => ({ duration: 3, size: { width: 2880, height: 1800 }, frames: [], droppedFrames: [], behindFrames: [], wrongSizeFrames: [], pageFrames: [60, 60, 60], navigations: [], encoder: { codec: 'avc1.640033' }, ...overrides });

test('reports sparse static capture honestly rather than labeling it 60 unique fps', () => {
  const frames = [{ timeMs: 0 }, { timeMs: 17 }, { timeMs: 34 }, { timeMs: 1034 }];
  const stats = summarizeFrames({ frames, droppedFrames: [20, 1040], behindFrames: [17, 20, 1040], duration: 2 });
  expect(stats.maxIntervalMs).toBe(1000);
  expect(stats.perSecond).toEqual([{ second: 0, frames: 3, dropped: 1, behind: 2 }, { second: 1, frames: 1, dropped: 1, behind: 1 }]);
  // An App's helper counts its dropped frames but not when.
  expect(summarizeFrames({ frames, duration: 2 }).perSecond).toEqual([{ second: 0, frames: 3 }, { second: 1, frames: 1 }]);
});

test('does not count a page load as falling behind, since no document draws while one loads', () => {
  const capture = tabStats({ duration: 6.5, pageFrames: [60, 8, 3, 60, 60, 60], navigations: [{ t: 1.4, end: 2.6, url: 'https://cuetake.test/next' }] });
  expect(captureWarnings(capture, { scale: 2, fps: 60 })).toEqual([]);
  // Slow seconds away from the load still count.
  const [behind] = captureWarnings({ ...capture, pageFrames: [60, 8, 3, 60, 9, 7] }, { scale: 2, fps: 60 });
  expect(behind).toContain('for 2 of 4 s (lowest 7)');
  // A same-document navigation loads nothing, so the second it lands in still counts.
  const pushed = { ...capture, navigations: [...capture.navigations, { t: 4.5, end: 4.5, commit: 4.5, url: 'https://cuetake.test/next#more', sameDocument: true }] };
  expect(captureWarnings({ ...pushed, pageFrames: [60, 8, 3, 60, 9, 7] }, { scale: 2, fps: 60 })[0]).toContain('for 2 of 4 s (lowest 7)');
});

/** Frames at `count` per second through each second, in milliseconds from `from` seconds. */
const framesAt = (from, counts) => counts.flatMap((count, i) => Array.from({ length: count }, (_, n) => (from + i) * 1000 + n * 1000 / count));

test('warns when the encoder fell behind while the page changed, naming those seconds and a lower scale', () => {
  const still = tabStats({ duration: 6.5, pageFrames: [60, 60, 60, 60, 60, 60], encoder: { codec: 'hvc1.1.6.L183.B0' } });
  const at = (counts, behind, dropped = []) => ({ ...still, frames: framesAt(0, counts).map(timeMs => ({ timeMs })), behindFrames: behind, droppedFrames: dropped });
  // A page that holds still sends few frames, and the encoder keeps up: nothing to warn about.
  expect(captureWarnings(at([3, 1, 0, 2, 1, 1], []), { scale: 2, fps: 60 })).toEqual([]);
  // One short second is not enough.
  expect(captureWarnings(at([60, 33, 60, 60, 60, 60], framesAt(1, [30])), { scale: 2, fps: 60 })).toEqual([]);
  // Seconds where the Source kept fewer than 3/4 of the frame rate while most frames found the encoder
  // behind, dropped frames among them.
  const behind = at([60, 33, 40, 60, 20, 58], framesAt(1, [30, 40, 0, 20, 2]), framesAt(4, [10]));
  const [warning] = captureWarnings(behind, { scale: 2, fps: 60 });
  expect(warning).toContain('at 1 s, 2 s and 4 s');
  expect(warning).toContain('lowest 20');
  expect(warning).toContain('resolutionScale: 1');
  // A second in which only some frames found the encoder behind is the page's own pace.
  expect(captureWarnings(at([60, 33, 40, 60, 20, 58], framesAt(1, [30, 10, 0, 20])), { scale: 2, fps: 60 })[0]).toContain('at 1 s and 4 s');
  // A Source short of frames while the encoder kept up is the page's own pace, not the encoder's.
  expect(captureWarnings({ ...behind, behindFrames: [], droppedFrames: [] }, { scale: 2, fps: 60 })).toEqual([]);
  // At scale 1 there is no lower scale to suggest.
  expect(captureWarnings(behind, { scale: 1, fps: 60 })[0]).not.toContain('resolutionScale');
  // At scale 3, chosen for sharpness over motion, a second is short below 30 frames, or 3/4 of a lower rate.
  const sharp = at([60, 33, 28, 60, 25, 58], framesAt(1, [30, 40, 0, 20, 2]));
  expect(captureWarnings(sharp, { scale: 2, fps: 60 })[0]).toContain('at 1 s, 2 s and 4 s');
  expect(captureWarnings(sharp, { scale: 3, fps: 60 })[0]).toContain('kept fewer than 30 of 60 frames per second at 2 s and 4 s (lowest 25)');
  expect(captureWarnings(at([30, 24, 20, 21, 30, 30], framesAt(1, [20, 15, 15])), { scale: 3, fps: 30 })[0]).toContain('fewer than 23 of 30 frames per second at 2 s and 3 s');
  // At 30 fps, 3/4 is 22.5 frames a second.
  expect(captureWarnings(at([30, 24, 20, 21, 30, 30], framesAt(1, [20, 15, 15])), { scale: 2, fps: 30 })[0]).toContain('at 2 s and 3 s');
});

test('warns when the browser sent frames sized unlike the Source, which the Source left out, naming the Tab, when and the sizes', () => {
  const whole = tabStats();
  expect(captureWarnings(whole, { scale: 2, fps: 60 })).toEqual([]);
  const short = { ...whole, wrongSizeFrames: [{ timeMs: 1200, width: 2880, height: 1626 }, { timeMs: 1250, width: 2880, height: 1626 }, { timeMs: 2400, width: 2880, height: 1626 }] };
  const [warning] = captureWarnings(short, { scale: 2, fps: 60 }, { id: 0, opened: 0 });
  expect(warning).toStartWith('In Tab 0, opened at 0.00 s, the browser sent 3 frames sized 2880×1626 where the Source is 2880×1800, at 1.20 s, 1.25 s and 2.40 s');
  expect(warning).toEndWith('This is a CueTake bug: report it.');
  // A new tab's window is wider than a phone's page, which is no bug to report.
  expect(captureWarnings(short, { scale: 2, fps: 60 }, { id: 1, opened: 1, viewport: { width: 390, height: 844 } })[0]).toEndWith('open the link in the same tab, such as by removing its target in prepare.');
  // Sizes that differ are each named, and many times are cut short.
  const many = { ...whole, wrongSizeFrames: [...[1, 2, 3, 4, 5, 6].map(s => ({ timeMs: s * 100, width: 2880, height: 1626 })), { timeMs: 700, width: 2880, height: 1700 }] };
  expect(captureWarnings(many, { scale: 2, fps: 60 })[0]).toStartWith('The browser sent 7 frames sized 2880×1626 or 2880×1700 where the Source is 2880×1800, at 0.10 s, 0.20 s, 0.30 s, 0.40 s, 0.50 s and 2 more');
});

test('places animation frames and navigations in seconds since Capture started', () => {
  const startedAtMs = 10_000;
  const counted = captureSeconds({
    startedAtMs,
    paints: [9_990, 10_000, 10_500, 10_999, 11_000, 12_200, 13_400],
    navigations: [
      { ms: 9_000, end: 9_500, url: 'https://cuetake.test/before' },
      { ms: 10_800, end: 11_650, commit: 11_100, url: 'https://cuetake.test/next' },
      { ms: 12_900, end: null, url: 'https://cuetake.test/slow' },
    ],
    sameDocument: [{ ms: 12_000, url: 'https://cuetake.test/next#pricing' }, { ms: 13_500, url: 'https://cuetake.test/later' }],
  }, 13_300);
  // A paint before the start or after the stop is not counted; a second with none counts as zero.
  expect(counted.pageFrames).toEqual([3, 1, 1]);
  // A navigation noted before the start, such as a popup's first, counts back from it; one still loading at the stop ends there.
  // A same-document one, such as a pushState or a fragment, commits and ends where it starts.
  expect(counted.navigations).toEqual([
    { t: -1, end: -0.5, url: 'https://cuetake.test/before' }, { t: 0.8, end: 1.65, commit: 1.1, url: 'https://cuetake.test/next' },
    { t: 2, end: 2, commit: 2, url: 'https://cuetake.test/next#pricing', sameDocument: true }, { t: 2.9, end: 3.3, url: 'https://cuetake.test/slow' },
  ]);
});

test('the address bar shows the host the page is on, changing when a navigation commits on another', () => {
  const config = scenarioSchema.parse({ name: 'demo', url: 'http://localhost:3000/login' });
  const navigate = (commit, url) => ({ type: 'navigate', t: commit - 0.2, end: commit + 0.3, commit, url });
  const timeline = { url: 'http://localhost:3000/orders', events: [
    { type: 'click', t: 1, x: 0, y: 0 },
    navigate(1.4, 'http://localhost:3000/orders/1'),         // same host: no change
    navigate(3.2, 'https://checkout.stripe.test/pay?id=1'),
    { type: 'navigate', t: 4, end: 4.1, url: 'https://files.example/report.pdf' }, // never committed: a download
    navigate(6.5, 'http://localhost:3000/orders/1?paid=1'),
  ] };
  expect(addressBar(config, timeline)).toEqual({ url: 'localhost:3000', urls: [{ t: 3.2, url: 'checkout.stripe.test', tab: 0 }, { t: 6.5, url: 'localhost:3000', tab: 0 }] });
  // A url the Scenario names stands for the host Capture started on, also when the page comes back to it.
  const named = scenarioSchema.parse({ name: 'demo', url: 'http://localhost:3000/login', frame: { url: 'app.acme.com' } });
  expect(addressBar(named, timeline)).toEqual({ url: 'app.acme.com', urls: [{ t: 3.2, url: 'checkout.stripe.test', tab: 0 }, { t: 6.5, url: 'app.acme.com', tab: 0 }] });
  // Without the start address, a Take of an older version starts from the Scenario's url.
  expect(addressBar(config, { events: [] })).toEqual({ url: 'localhost:3000', urls: [] });
  expect(addressOf('about:blank')).toBe('about:blank');
  const edit = createEdit(config, timeline, []);
  expect(edit.frame).toMatchObject({ url: 'localhost:3000', urls: [{ t: 3.2 }, { t: 6.5 }], chrome: { draw: 'browser' } });
  // The changes belong to the Take: a Look leaves them out, and applying one keeps them.
  expect(lookFromEdit(edit).frame).not.toHaveProperty('urls');
  expect(applyLook(edit, lookFromEdit(withDefaults({})), 'localhost:3000').frame.urls).toEqual(edit.frame.urls);
});

test('each Tab\'s address bar shows its own host, and stays empty until a new Tab\'s first document commits', () => {
  const config = scenarioSchema.parse({ name: 'demo', url: 'http://localhost:3000/', frame: { url: 'app.acme.com' } });
  const timeline = {
    url: 'http://localhost:3000/', viewport: { width: 1440, height: 900 },
    tabs: [
      { id: 0, opener: null, opened: 0, url: 'http://localhost:3000/' },
      { id: 1, opener: 0, opened: 2, url: 'https://accounts.example.test/oauth' },
      { id: 2, opener: 0, opened: 5, url: 'about:blank' },
      { id: 3, opener: 0, opened: 6, url: 'http://localhost:3000/help' },
    ],
    events: [
      { type: 'navigate', t: 2.8, end: 3.2, commit: 3, url: 'https://accounts.example.test/consent', tab: 1 },
      { type: 'navigate', t: 5.2, end: 5.6, commit: 5.4, url: 'https://pay.example.test/x', tab: 2 },
      { type: 'navigate', t: 6.2, end: 6.6, commit: 6.4, url: 'http://localhost:3000/done', tab: 0 },
    ],
  };
  expect(addressBar(config, timeline)).toEqual({ url: 'app.acme.com', urls: [
    { t: 2, url: 'accounts.example.test', tab: 1 },
    { t: 5.4, url: 'pay.example.test', tab: 2 },
    { t: 6, url: 'app.acme.com', tab: 3 },
  ] });
});

test('warns when the page got too few animation frames during Capture, not when it merely sat still', () => {
  // A still page sends few Source frames but keeps its animation frames at the display rate.
  expect(captureWarnings(tabStats({ duration: 4.5, frames: [{ timeMs: 0 }], pageFrames: [60, 59, 60, 58, 20] }), { scale: 2, fps: 60 })).toEqual([]);
  // One slow second, such as the last partial one or a single hitch, is not enough.
  expect(captureWarnings(tabStats({ duration: 4.5, pageFrames: [60, 12, 60, 60, 3] }), { scale: 2, fps: 60 })).toEqual([]);
  const [behind] = captureWarnings(tabStats({ duration: 5.2, pageFrames: [55, 9, 11, 6, 40, 2] }), { scale: 2, fps: 60 });
  expect(behind).toContain('for 3 of 5 s (lowest 6)');
  expect(behind).toContain('resolutionScale: 1');
  const [atThree] = captureWarnings(tabStats({ duration: 5.2, pageFrames: [55, 9, 11, 6, 40, 2] }), { scale: 3, fps: 60 });
  expect(atThree).toContain('resolutionScale: 2');
  const [atOne] = captureWarnings(tabStats({ duration: 3, pageFrames: [9, 8, 7] }), { scale: 1, fps: 60 });
  expect(atOne).toContain('already used resolutionScale 1');
  expect(atOne).toContain('GPU');
  // In a Take with several Tabs, each is judged over its own seconds and named.
  const [inTab] = captureWarnings(tabStats({ duration: 3, pageFrames: [9, 8, 7] }), { scale: 2, fps: 60 }, { id: 2, opened: 4.25, viewport: { width: 1440, height: 900 } });
  expect(inTab).toStartWith('In Tab 2, opened at 4.25 s, the browser fell behind');
});

test('places input from nested iframes in top-level CSS pixels, as each parent measured its iframe at the moment', () => {
  // Frame 0 is the top; frame 1 sits in it and frame 2 in frame 1, shown at half size.
  const records = [
    { kind: 'top', frame: 0 },
    { kind: 'link', frame: 1, parent: 0, element: 0 },
    { kind: 'link', frame: 2, parent: 1, element: 3 },
    { kind: 'frames', frame: 0, ms: 100, rects: [{ id: 0, x: 50, y: 200, sx: 1, sy: 1, turned: false }] },
    // The page scrolls 40 px down at 300 ms, carrying frame 1 up.
    { kind: 'frames', frame: 0, ms: 300, rects: [{ id: 0, x: 50, y: 160, sx: 1, sy: 1, turned: false }] },
    { kind: 'frames', frame: 1, ms: 120, rects: [{ id: 3, x: 10, y: 20, sx: 0.5, sy: 0.5, turned: false }] },
    { kind: 'move', frame: 0, ms: 90, x: 5, y: 5, shape: 'default' },
    // Before frame 1's first measure, its first one holds.
    { kind: 'move', frame: 1, ms: 95, x: 1, y: 2, shape: 'default' },
    { kind: 'move', frame: 2, ms: 200, x: 40, y: 60, shape: 'pointer' },
    { kind: 'down', frame: 2, ms: 210, button: 'left', x: 40, y: 60, box: { x: 20, y: 40, width: 100, height: 40 }, fontSize: 16 },
    { kind: 'up', frame: 2, ms: 260, button: 'left', x: 40, y: 60 },
    { kind: 'key', frame: 2, ms: 400, key: 'a', code: 'KeyA', field: true, box: { x: 0, y: 100, width: 200, height: 20 }, fontSize: 14 },
  ];
  const placed = placeRecords(records.toReversed());
  expect(placed.pointer).toEqual([[90, 5, 5], [95, 51, 202], [200, 50 + 10 + 20, 200 + 20 + 30], [210, 80, 250]]);
  // Text in a frame shown at half size is half as large in the top level.
  expect(placed.downs).toEqual([{ ms: 210, button: 'left', x: 80, y: 250, box: { x: 70, y: 240, width: 50, height: 20 }, fontSize: 8 }]);
  expect(placed.ups).toEqual([{ ms: 260, button: 'left', x: 80, y: 250 }]);
  // After the scroll, the key's field box moves up with its frames.
  expect(placed.keys).toEqual([{ ms: 400, key: 'a', code: 'KeyA', field: true, box: { x: 60, y: 160 + 20 + 50, width: 100, height: 10 }, fontSize: 7 }]);
  expect(placed.shapes).toEqual([[90, 'default'], [200, 'pointer']]);
  expect(placed.turned).toEqual([]);
  expect(placed.unplaced).toEqual([]);
});

test('counts a frame\'s cursor shape only while the pointer is over it, and notes input it cannot place exactly', () => {
  const records = [
    { kind: 'top', frame: 0 },
    { kind: 'link', frame: 1, parent: 0, element: 0 },
    { kind: 'frames', frame: 0, ms: 0, rects: [{ id: 0, x: 100, y: 100, sx: 1, sy: 1, turned: true }] },
    { kind: 'move', frame: 1, ms: 10, x: 5, y: 5, shape: 'text' },
    { kind: 'move', frame: 0, ms: 20, x: 5, y: 5, shape: 'default' },
    // Frame 1 resamples on a key while the pointer is over the top: not shown.
    { kind: 'shape', frame: 1, ms: 30, shape: 'pointer' },
    { kind: 'key', frame: 1, ms: 30, key: 'Enter', code: 'Enter', field: false, box: null },
    { kind: 'down', frame: 1, ms: 40, button: 'left', x: 6, y: 6, box: null },
    // Frame 2 was never linked to its iframe.
    { kind: 'move', frame: 2, ms: 50, x: 1, y: 1, shape: 'grab' },
    { kind: 'down', frame: 2, ms: 60, button: 'left', x: 1, y: 1, box: null },
  ];
  const placed = placeRecords(records);
  expect(placed.shapes).toEqual([[10, 'text'], [20, 'default'], [50, 'grab']]);
  expect(placed.turned).toEqual([30, 40]);
  expect(placed.unplaced).toEqual([60]);
  expect(placed.pointer.map(([ms]) => ms)).toEqual([10, 20, 40]);
});

test('warns about input Capture could not place exactly inside an iframe', () => {
  expect(timelineWarnings({ pointer: [], events: [] })).toEqual([]);
  const [turned, unplaced] = timelineWarnings({ frameInput: { turned: [1.2, 1.5, 2, 2.5, 3, 4, 5], unplaced: [6.25] } });
  expect(turned).toContain('1.20 s, 1.50 s, 2.00 s, 2.50 s, 3.00 s and 2 more');
  expect(turned).toContain('rotated');
  expect(unplaced).toContain('6.25 s');
  expect(timelineWarnings({ frameInput: { turned: [], unplaced: [3] } })).toHaveLength(1);
});

test('warns about each word the Scenario waited for after the voice had said it', () => {
  const events = [{ type: 'say', t: 2, id: 'build', late: [{ text: 'TDD', t: 3.3, by: 0.45 }] }, { type: 'say', t: 6, id: 'ship' }];
  expect(timelineWarnings({ events })).toEqual([
    "Line 'build' said 'TDD' at 3.30 s, but the Scenario waited for it 0.45 s later, so what follows lands after the voice. Start the actions before that word sooner, or wait for an earlier word.",
  ]);
});

test('tells a software renderer from a GPU by the name Chromium reports', () => {
  expect(drawsWithGpu('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)')).toBe(false);
  expect(drawsWithGpu('ANGLE (Mesa, llvmpipe (LLVM 15.0.7, 256 bits), OpenGL 4.5)')).toBe(false);
  expect(drawsWithGpu('ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe(false);
  expect(drawsWithGpu('ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)')).toBe(true);
  expect(drawsWithGpu('ANGLE (NVIDIA Corporation, NVIDIA GeForce RTX 3060/PCIe/SSE2, OpenGL 4.5.0)')).toBe(true);
  expect(drawsWithGpu(null)).toBe(null);
});

test('lowers the resolution scale only when Chromium has no GPU and nothing chose a scale', () => {
  const software = { name: 'gpu', ok: true, accelerated: false, renderer: 'SwiftShader' };
  expect(captureScale(undefined, software)).toEqual({ resolutionScale: 1, lowered: true });
  expect(captureScale(2, software)).toEqual({ resolutionScale: 2, lowered: false });
  expect(captureScale(undefined, { ...software, accelerated: true })).toEqual({ resolutionScale: 2, lowered: false });
  expect(captureScale(undefined, { ...software, accelerated: null })).toEqual({ resolutionScale: 2, lowered: false });
  expect(captureScale(3, { ...software, accelerated: true })).toEqual({ resolutionScale: 3, lowered: false });
  expect(captureScale(1, undefined)).toEqual({ resolutionScale: 1, lowered: false });
});

test('brings the Final down to a 1080-pixel short side only when Chromium has no GPU and the Scenario names no output', () => {
  const software = { name: 'gpu', ok: true, accelerated: false, renderer: 'SwiftShader' };
  const size = (output, scenarioOutput, gpu) => finalOutput({ output }, { output: scenarioOutput }, gpu);
  expect(size(undefined, undefined, software)).toEqual({ width: 1920, height: 1080, lowered: true });
  expect(size({ width: 1800, height: 3900 }, undefined, software)).toEqual({ width: 1080, height: 2340, lowered: true });
  expect(size({ width: 2160, height: 2880 }, undefined, software)).toEqual({ width: 1080, height: 1440, lowered: true });
  expect(size({ width: 1280, height: 720 }, undefined, software)).toEqual({ width: 1280, height: 720, lowered: false });
  expect(size({ width: 3840, height: 2160 }, { width: 3840, height: 2160 }, software)).toEqual({ width: 3840, height: 2160, lowered: false });
  expect(size({ width: 3840, height: 2160, quality: 18 }, { quality: 18 }, software)).toEqual({ width: 1920, height: 1080, lowered: true });
  expect(size(undefined, undefined, { ...software, accelerated: true })).toEqual({ width: 3840, height: 2160, lowered: false });
  expect(size(undefined, undefined, { ...software, accelerated: null })).toEqual({ width: 3840, height: 2160, lowered: false });
});

const viewport = { width: 320, height: 240 };
const bounds = pageBounds(viewport);
const box = { x: 1, y: 2, width: 3, height: 4 };
const small = (x, y) => ({ x, y, width: 20, height: 20 });
// The camera tests work out their crops at zoom 2, whatever the default maxZoom.
const camera = { ...DEFAULT_STYLE.camera, padding: 0, margin: 0, maxZoom: 2 };
const zoomAt = (track, t, fps = 60) => viewport.width / track[Math.round(t * fps)].w;
const centerAt = (track, t, fps = 60) => { const c = track[Math.round(t * fps)]; return { x: c.x + c.w / 2, y: c.y + c.h / 2 }; };

test('a drag frames what it grabbed to where it landed: what the drop changed nearest its release, else the release', () => {
  // A card dragged from Backlog to In progress: it lands at the top of the column, a log row far below records it.
  const card = { x: 286, y: 404, width: 336, height: 73 }, landed = { x: 668, y: 233, width: 336, height: 106 }, logged = { x: 292, y: 826, width: 1088, height: 46 };
  const timeline = { viewport: { width: 1440, height: 900 }, events: [
    { type: 'drag', t: 1, end: 2, from: { x: 454, y: 440 }, to: { x: 836, y: 339 }, box: card, fontSize: 15, setOff: 0.2, reached: 0.8 },
    { type: 'change', t: 2.1, box: logged, after: 1 }, { type: 'change', t: 2.1, box: landed, after: 1 },
    { type: 'drag', t: 4, end: 5, from: { x: 50, y: 10 }, to: { x: 10, y: 40 } },
    // A thumb dragged past the bottom of the page: only what shows.
    { type: 'drag', t: 7, end: 8, from: { x: 300, y: 500 }, to: { x: 300, y: 950 }, box: { x: 290, y: 490, width: 20, height: 20 } },
  ] };
  expect(cameraTargets(timeline, []).filter(target => !target.change)).toEqual([
    { t: 1, box: { x: 286, y: 233, width: 718, height: 244 }, until: 2, fontSize: 15, setOff: 0.2, reached: 0.8 },
    { t: 4, box: { x: 10, y: 10, width: 40, height: 30 }, until: 5 },
    { t: 7, box: { x: 290, y: 490, width: 20, height: 410 }, until: 8 },
  ]);
});

test('the camera\'s targets are the observed clicks, typing and drags, except during focus: false actions', () => {
  const timeline = { events: [
    { type: 'click', t: 1, x: 2, y: 3, box, fontSize: 14 },
    { type: 'type', t: 2, end: 3, box, fontSize: 16 },
    { type: 'drag', t: 4, end: 5, from: { x: 50, y: 10 }, to: { x: 10, y: 40 }, fontSize: 12 },
    { type: 'focused', t: 6, box: small(200, 200), role: 'AXTextField', fontSize: 13 },
  ] };
  // Each keeps the size of its text, for the camera to zoom only as far as it needs.
  expect(cameraTargets(timeline, [])).toEqual([
    { t: 1, box, fontSize: 14 }, { t: 2, box, until: 3, fontSize: 16 }, { t: 4, box: { x: 10, y: 10, width: 40, height: 30 }, until: 5, fontSize: 12 },
    { t: 6, box: small(200, 200), fontSize: 13, moved: true },
  ]);
  expect(cameraTargets(timeline, [], [{ start: 1.5, end: 4.5 }]).map(target => target.t)).toEqual([1, 6]);
  // What an action changed is a target to read after it, unless the action was one with `focus: false`.
  const changed = { events: [...timeline.events, { type: 'change', t: 2.4, box, after: 1, tab: 0 }, { type: 'change', t: 4.8, box, after: 4, tab: 0 }] };
  expect(cameraTargets(changed, []).filter(target => target.change)).toEqual([{ t: 2.4, box, after: 1, tab: 0, change: true }, { t: 4.8, box, after: 4, tab: 0, change: true }]);
  expect(cameraTargets(changed, [], [{ start: 3.5, end: 4.5 }]).filter(target => target.change).map(target => target.t)).toEqual([2.4]);
  const edit = createEdit(scenarioSchema.parse({ name: 'demo', url: 'https://example.com' }), timeline, []);
  expect(edit.schemaVersion).toBe(4);
  expect(edit.camera).toMatchObject({ maxZoom: 3, zoomedShare: 2 / 3, targets: expect.any(Array) });
  for (const gone of ['hold', 'chainGap', 'follow']) expect(edit.camera).not.toHaveProperty(gone);
});

test('the camera follows input in a popup\'s Tab, and holds each Dialog the Timeline recorded; Tabs switch with a cut by default', () => {
  const sheet = { x: 480, y: 220, width: 480, height: 365 }, list = { x: 2, y: 30, width: 200, height: 160 };
  const timeline = { viewport: { width: 1440, height: 900 },
    tabs: [{ id: 0, opener: null, viewport: { width: 1440, height: 900 } }, { id: 1, opener: 0, viewport: { width: 1440, height: 900 } }, { id: 2, opener: 0, viewport: { width: 500, height: 600 } }],
    events: [
      { type: 'front', t: 1, tab: 1 }, { type: 'click', t: 1.5, x: 2, y: 3, box, tab: 1 }, { type: 'menu', t: 1.55, box: list, tab: 1 }, { type: 'front', t: 2, tab: 0 },
      { type: 'dialog', t: 2.5, end: 2.9, box: sheet, tab: 0 },
      { type: 'front', t: 3, tab: 2 }, { type: 'dialog', t: 3, end: 6, box: { x: 0, y: 0, width: 500, height: 600 }, tab: 2, window: true }, { type: 'type', t: 4, end: 5, box, tab: 2 }, { type: 'front', t: 6, tab: 0 },
      { type: 'front', t: 7, tab: 2 },
    ] };
  // A popup is no target of its own: it is a Dialog. A menu that opened beside a click joins the click.
  expect(cameraTargets(timeline, [{ t: 9, box, tab: 0 }])).toEqual([
    { t: 1.5, box, tab: 1 }, { t: 1.55, box: list, tab: 1, beside: true }, { t: 4, box, until: 5, tab: 2 }, { t: 9, box, tab: 0, still: true },
  ]);
  const edit = createEdit(scenarioSchema.parse({ name: 'demo', url: 'https://example.com' }), timeline, []);
  expect(edit.camera.dialogs).toEqual([{ start: 2.5, end: 2.9, box: sheet, tab: 0 }, { start: 3, end: 6, box: { x: 0, y: 0, width: 500, height: 600 }, tab: 2, window: true }]);
  expect(edit.tabs).toEqual({ transition: 'cut', popupAnimation: { duration: 0.2, scale: 0.9 }, placement: [] });
});

test('a click the Cursor glided to keeps when it set off', () => {
  const timeline = { viewport: { width: 1440, height: 900 }, tabs: [{ id: 0, opener: null, viewport: { width: 1440, height: 900 } }], events: [{ type: 'click', t: 2, end: 2.1, x: 2, y: 3, box, tab: 0, setOff: 1.2 }] };
  expect(cameraTargets(timeline, [])).toEqual([{ t: 2, box, tab: 0, setOff: 1.2 }]);
});

test('Render frames a popup window whole as a Dialog, its chrome included, where it sits over its opener, once the click that opened it is seen whole', () => {
  const main = { width: 1440, height: 900 }, stage = cameraStage(layout(withDefaults({}), main, 44));
  expect(stage.chrome).toBeCloseTo(44, 6);
  const tabs = [{ id: 0, opener: null, opened: 0, closed: null, viewport: main, start: 0 }, { id: 1, opener: 0, opened: 2.1, closed: 8, viewport: { width: 460, height: 520 }, start: 2.1 }];
  const events = [{ type: 'click', t: 2, end: 2.1, x: 700, y: 400, box: { x: 650, y: 380, width: 120, height: 40 }, tab: 0, setOff: 1.4 }, { type: 'front', t: 2.15, tab: 1 }, { type: 'front', t: 8, tab: 0 }];
  const edit = withDefaults({ camera: { targets: [{ t: 2, box: events[0].box, tab: 0, setOff: 1.4 }], dialogs: [{ start: 2.15, end: 8, box: { x: 0, y: 0, width: 460, height: 520 }, tab: 1, window: true }] } });
  const final = finalCamera({ viewport: main, tabs, pointer: [], events }, edit, timeMap([], 20), stage), crops = final.crops(60);
  // Centered over the 1440×900 page, the popup's page starts at (490, 190), its 44 px chrome above it.
  const popup = { x: 490, y: 146, width: 460, height: 564 }, zoom = Math.min(stage.zoomBox.width / (460 + 72), stage.zoomBox.height / (564 + 72));
  // On the click until it is seen whole, then on the whole popup, chrome included, at the zoom that frames it.
  expect(final.plan.rests.find(rest => Math.abs(rest.view.zoom - zoom) < 1e-6).from).toBeCloseTo(2.1 + PRESS_OUT, 6);
  const crop = crops[4 * 60];
  expect(stage.zoomBox.width / crop.w).toBeCloseTo(zoom, 1);
  expect([crop.x <= popup.x, crop.y <= popup.y, crop.x + crop.w >= popup.x + popup.width, crop.y + crop.h >= popup.y + popup.height]).toEqual([true, true, true, true]);
});

test('what a click or drag brings shows once the Cursor has sprung back from the press', () => {
  const shown = afterPress([{ type: 'click', t: 2, end: 2.1 }, { type: 'drag', t: 5, end: 6 }, { type: 'shortcut', t: 8 }]);
  expect(shown(1.9)).toBe(1.9);
  // From the press until PRESS_OUT after the release, what happens waits for the spring back.
  expect(shown(2.05)).toBeCloseTo(2.1 + PRESS_OUT, 6);
  expect(shown(2.3)).toBeCloseTo(2.4, 6);
  expect(shown(2.4)).toBe(2.4);
  expect(shown(6.1)).toBeCloseTo(6.3, 6);
  expect(shown(8)).toBe(8);
});

test('Render shows a Tab, a page change and a closing popup a click brings once the click is seen whole', () => {
  const tabs = [tab(0, null, 1440, 900), tab(1, 0, 1440, 900, { opened: 2.15 }), tab(2, 1, 500, 600, { opened: 5.1, closed: 6.1 })];
  const events = [
    { type: 'click', t: 2, end: 2.1, tab: 0 }, { type: 'front', t: 2.15, tab: 1 },
    { type: 'click', t: 3, end: 3.1, tab: 1 }, { type: 'navigate', t: 3.12, end: 3.12, commit: 3.12, sameDocument: true, tab: 1 },
    { type: 'click', t: 5, end: 5.08, tab: 1 }, { type: 'front', t: 5.1, tab: 2 }, { type: 'click', t: 6, end: 6.05, tab: 2 }, { type: 'front', t: 6.1, tab: 1 },
  ];
  const track = tabTrack({ tabs, events, viewport: main }, { transition: 'cut', popupAnimation: false }, timeMap([], 9));
  const shown = t => track.at(t).map(drawn => drawn.tab);
  expect(shown(2.3)).toEqual([0]);
  expect(shown(2.4)).toEqual([1]);
  expect(track.cuts).toEqual([2.4]);
  expect(track.navigations).toEqual([{ start: 3.4, end: 3.4 }]);
  expect(shown(5.3)).toEqual([1]);
  expect(shown(5.4)).toEqual([1, 2]);
  // The popup closes itself 0.05 s after Authorize is released, and goes once the Cursor has sprung back.
  expect(shown(6.3)).toEqual([1, 2]);
  expect(shown(6.35)).toEqual([1]);
  expect(track.hidden.filter(h => h.tab === 2).map(h => +h.t.toFixed(3))).toEqual([6.35, 6.35]);
});

test('nothing takes the camera from a click until the press is seen whole, even something the App focused just after it', () => {
  // In a Take of Apps, the App focuses a field beside it 0.15 s after the click.
  const events = [{ type: 'click', t: 3, end: 3.1, x: 110, y: 110, box: { x: 100, y: 100, width: 80, height: 30 }, setOff: 2, tab: 0 }, { type: 'focused', t: 3.15, box: { x: 500, y: 300, width: 200, height: 24 }, tab: 0 }];
  const take = filmed(events, { windows: true });
  for (const t of [2.9, 3.2, 3.39]) expect(take.center(t).x).toBeLessThan(400);
  // The camera sets off for the field only once the Cursor has sprung back from the press.
  expect(take.final.plan.rests.find(rest => rest.from > 2.5).from).toBeCloseTo(3.1 + PRESS_OUT, 6);
  expect(take.center(4).x).toBeGreaterThan(450);
});

test('the camera sets off for a click as the Cursor sets off for it, and for anything else lead before it', () => {
  const typing = { type: 'type', t: 8, end: 9, box: { x: 900, y: 600, width: 200, height: 30 }, fontSize: 16, tab: 0 };
  const take = filmed([clickOn(reportButton, 3), typing]);
  // Still wide as the Cursor sets off for the click, at 1.8 s, and on its way at once.
  expect(take.zoom(1.79)).toBeLessThan(1.001);
  expect(take.zoom(2.1)).toBeGreaterThan(1.02);
  expect(take.zoom(3)).toBeGreaterThan(2.4);
  // Typing, with no Cursor setting off for it, is headed for `lead` (0.6 s) before its first key.
  expect(take.zoom(7.39)).toBeLessThan(1.001);
  expect(take.zoom(7.7)).toBeGreaterThan(1.02);
  expect(take.center(8.5).x).toBeGreaterThan(900);
});

test('the camera comes to rest about 0.9 s after it sets off at the default response, longer for a slower camera', () => {
  expect(settleSeconds(DEFAULT_STYLE.camera)).toBeCloseTo(0.9, 1);
  expect(settleSeconds({ ...DEFAULT_STYLE.camera, response: 1.2 })).toBeCloseTo(2 * settleSeconds(DEFAULT_STYLE.camera), 1);
});

test('a camera move takes as long as its size asks: a nudge quickly, a zoom in from wide the whole time', () => {
  const camera = DEFAULT_STYLE.camera, bounds = pageBounds({ width: 1440, height: 900 }), longest = settleSeconds(camera);
  const at = (x, y, zoom) => ({ x, y, z: Math.log(zoom) });
  const wideIn = moveSeconds(camera, at(720, 450, 1), at(400, 300, camera.maxZoom), bounds);
  const across = moveSeconds(camera, at(400, 300, 2.5), at(1000, 300, 2.5), bounds);
  const nudge = moveSeconds(camera, at(400, 300, 2.5), at(430, 300, 2.5), bounds);
  expect(wideIn).toBeCloseTo(longest, 5);
  expect(across).toBeCloseTo(longest, 5);
  expect(nudge).toBeLessThan(0.6 * longest);
  expect(nudge).toBeGreaterThan(0.4 * longest);
  // Zooming halfway, or sliding a quarter of the Final, comes in between.
  const half = moveSeconds(camera, at(720, 450, 1), at(720, 450, Math.sqrt(camera.maxZoom)), bounds);
  expect(half).toBeGreaterThan(nudge);
  expect(half).toBeLessThan(longest);
});

test('the camera rests on a short pan within a zoom sooner than on a zoom in from wide', () => {
  // At zoom 2.5 the View is 360 CSS px tall: a click 350 px below the first is panned to, never through the wide shot.
  const take = filmed([clickOn({ x: 400, y: 300, width: 80, height: 30 }, 2.2), clickOn({ x: 400, y: 650, width: 80, height: 30 }, 4.2)], { duration: 8 }), fps = 60;
  const center = i => ({ x: take.crops[i].x + take.crops[i].w / 2, y: take.crops[i].y + take.crops[i].h / 2, w: take.crops[i].w });
  // When the camera is within a CSS px of where it ends up, from the frame `from` on.
  const restsAt = (from, until) => {
    const end = center(until);
    let i = until; while (i > from && Math.hypot(center(i).x - end.x, center(i).y - end.y, center(i).w - end.w) < 1) i--;
    return (i + 1) / fps;
  };
  const zoomIn = restsAt(fps, 3 * fps - 1) - 1, pan = restsAt(3 * fps, 5 * fps) - 3;
  expect(center(3 * fps).y).not.toBeCloseTo(center(5 * fps).y, 0);
  for (let t = 2.2; t < 4.5; t += 0.05) expect(take.zoom(t)).toBeGreaterThan(2.4);
  expect(zoomIn).toBeGreaterThan(0.75);
  expect(pan).toBeLessThan(zoomIn - 0.05);
});

test('Capture tells how long the camera takes to rest for the next click as Render will move it', () => {
  const main = { width: 1440, height: 900 }, edit = withDefaults({});
  const sofar = events => ({ viewport: main, tabs: [{ id: 0, opener: null, viewport: main }], events });
  const seconds = (events, next) => {
    const timeline = sofar([...events, next]);
    return cameraMove(timeline, { ...edit, camera: { ...edit.camera, targets: cameraTargets(timeline, []) } }, timeMap([], 60), { textScale: 1.08, ...pageBounds(main) }, next).seconds;
  };
  const button = (t, x, y, setOff) => ({ type: 'click', t, end: t + 0.1, x, y, box: { x, y, width: 80, height: 30 }, fontSize: 15, tab: 0, setOff });
  const longest = settleSeconds(edit.camera);
  // From the wide shot it zooms in, nearly its largest move.
  expect(seconds([], button(2, 600, 400, 1))).toBeGreaterThan(0.8 * longest);
  // Zoomed on a button, the next one beside it reads in one View with it: the camera holds still, even ten seconds later.
  expect(seconds([button(2, 600, 400, 1)], button(3, 680, 400, 2.5))).toBe(0);
  expect(seconds([button(2, 600, 400, 1)], button(12, 690, 400, 11.5))).toBe(0);
  // One just below what a View reading both holds slides the page by about a View, sooner than a zoom in
  // from wide; one across the page takes longer.
  const near = seconds([button(2, 600, 400, 1)], button(3, 600, 740, 2.5));
  expect(near).toBeGreaterThan(0);
  expect(near).toBeLessThan(0.85 * longest);
  expect(seconds([button(2, 600, 400, 1)], button(3, 100, 680, 2.5))).toBeGreaterThan(near);
});

test('Capture tells when the camera, reaching a far click through the wide shot, has zoomed in on it, so the Cursor glides at its own pace and waits there', () => {
  const main = { width: 1440, height: 900 }, edit = withDefaults({}), stage = { textScale: 1.08, ...pageBounds(main) };
  const button = (t, x, y, setOff) => ({ type: 'click', t, end: t + 0.1, x, y, box: { x, y, width: 80, height: 30 }, fontSize: 15, tab: 0, setOff });
  const first = button(2, 1200, 200, 1), far = button(4, 100, 820, 3);
  const timeline = { viewport: main, tabs: [{ id: 0, opener: null, viewport: main }], events: [first, far] }, camera = { ...edit.camera, targets: cameraTargets(timeline, []) };
  const move = cameraMove(timeline, { ...edit, camera }, timeMap([], 60), stage, far);
  expect(move.wide).toBe(true);
  // From the Cursor setting off: the camera heads back wide, then zooms in on the click, longer than any one move takes.
  const crops = finalCamera({ ...timeline, pointer: [] }, { ...edit, camera }, timeMap([], 60), stage).crops(60), zoomAt = t => main.width / crops[Math.round(t * 60)].w;
  expect(Math.min(...[3.2, 3.4, 3.6, 3.8].map(zoomAt))).toBeLessThan(1.1);
  expect(move.seconds).toBeGreaterThan(settleSeconds(edit.camera));
  expect(zoomAt(3 + move.seconds)).toBeGreaterThan(2.4);
  // A near one just below what a View reading both holds pans, as long as its size asks.
  const near = button(4, 900, 560, 3), panned = { ...timeline, events: [first, near] };
  const pan = cameraMove(panned, { ...edit, camera: { ...edit.camera, targets: cameraTargets(panned, []) } }, timeMap([], 60), stage, near);
  expect(pan.wide).toBe(false);
  expect(pan.seconds).toBeGreaterThan(0);
});

test('the Timeline notes when the Cursor set off for each click and drag the Director glided to, and each hover and move as a glide', () => {
  const stopped = { durationSeconds: 5, fronts: [], tabs: [{ id: 0, opener: null, opened: 0, closed: null, viewport: main, url: 'https://app.test/', start: 0, navigations: [] }] };
  const observed = new Map([[0, { pointer: [], shapes: [], turned: [], unplaced: [], events: [
    { type: 'click', t: 1.02, end: 1.1, x: 1, y: 2 }, { type: 'drag', t: 3.01, end: 3.6, from: { x: 1, y: 2 }, to: { x: 30, y: 40 } }, { type: 'click', t: 4.5, end: 4.6, x: 1, y: 2 },
  ] }]]);
  const notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [], aims: [{ type: 'click', t: 1, setOff: 0.4, tab: 0 }, { type: 'drag', t: 3, setOff: 2.2, tab: 0 }, { type: 'type', t: 3.5, end: 4, tab: 0 }, { type: 'glide', t: 4.4, setOff: 4, box: small(10, 20), tab: 0 }] };
  const timeline = timelineOf({ url: 'https://app.test/', viewport: main, scale: 2 }, stopped, observed, notes, 50_000);
  // The glide's setOff is its own, never given to the click pressed beside it.
  expect(timeline.events.map(event => [event.type, event.setOff])).toEqual([['click', 0.4], ['drag', 2.2], ['glide', 4], ['click', undefined]]);
  expect(cameraTargets(timeline, [])).toContainEqual({ t: 4.4, box: small(10, 20), tab: 0, setOff: 4, glide: true });
});

test('the Select All d.type pressed to replace a field starts the typing after it, so the Cursor hides from it', () => {
  const stopped = { durationSeconds: 5, fronts: [], tabs: [{ id: 0, opener: null, opened: 0, closed: null, viewport: main, url: 'https://app.test/', start: 0, navigations: [] }] };
  const box = small(10, 20), observed = new Map([[0, { pointer: [[1, 15, 25]], shapes: [], turned: [], unplaced: [], events: [
    { type: 'click', t: 1, end: 1.1, x: 15, y: 25, box }, { type: 'shortcut', t: 1.5, keys: ['Meta', 'A'] }, { type: 'type', t: 1.9, end: 2.4, box },
    { type: 'shortcut', t: 3.5, keys: ['Meta', 'A'] }, { type: 'type', t: 3.9, end: 4.2, box },
  ] }]]);
  const notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [], replaced: [{ t: 1.48, end: 1.6, tab: 0 }] };
  const timeline = timelineOf({ url: 'https://app.test/', viewport: main, scale: 2 }, stopped, observed, notes, 50_000);
  // A Select All the Scenario pressed itself stays a Shortcut, and the typing after it starts at its first key.
  expect(timeline.events.map(({ type, t }) => [type, t])).toEqual([['click', 1], ['type', 1.5], ['shortcut', 3.5], ['type', 3.9]]);
  expect(hiddenWhileTyping(timeline, {})[0].start).toBeLessThan(1.6);
});

test('the Edit keeps every click beside the shots the Scenario focused, so Render can replace them as each shot is retimed', () => {
  const timeline = { events: [{ type: 'click', t: 1, x: 0, y: 0, box }, { type: 'click', t: 8, x: 0, y: 0, box }] };
  const focus = [{ t: 1.2, box: small(100, 100), until: 9 }];
  expect(cameraTargets(timeline, focus)).toEqual([{ t: 1, box }, { ...focus[0], still: true }, { t: 8, box }]);
});

test('a focus lasts the seconds it is given, or until its end(), keeping the camera on its box past the actions inside', async () => {
  const notes = { focus: [], said: [], forwarded: [] };
  const clock = clockOf({ startedAt: Date.now() - 2000 }, notes, () => 0);
  // A bare number is still the time of the target, and a focus given no length is open: it has no until.
  await clock.focus(small(200, 40), 0.5);
  await clock.focus(small(20, 110), { at: 1, for: 6 });
  const player = await clock.focus(small(180, 110));
  await new Promise(resolve => setTimeout(resolve, 60));
  player.end();
  player.end();                                                        // a second end() changes nothing
  const [plain, read, played] = notes.focus;
  expect(plain).toEqual({ t: 0.5, box: small(200, 40), tab: 0 });
  expect(read).toEqual({ t: 1, until: 7, box: small(20, 110), tab: 0 });
  expect(played.until - played.t).toBeGreaterThanOrEqual(0.05);
  expect(played.until - played.t).toBeLessThan(0.5);
  expect(() => clock.focus(box, { for: -1 })).toThrow('d.focus lasts a number of seconds of at least 0, not -1');
  expect(() => clock.focus(box, { for: '6' })).toThrow("d.focus lasts a number of seconds of at least 0, not '6'");
  // A shot given a zoom keeps it, so it can stay looser than its box would frame.
  await clock.focus(small(20, 110), { at: 9, zoom: 1.5 });
  expect(notes.focus.at(-1)).toEqual({ t: 9, zoom: 1.5, box: small(20, 110), tab: 0 });
  expect(() => clock.focus(box, { zoom: 0.5 })).toThrow('d.focus zooms to a number of at least 1, not 0.5');
  notes.focus.pop();
  // A click inside the 6 s does not take the camera away from the box.
  const timeline = { events: [{ type: 'click', t: 4, x: 290, y: 20, box: small(280, 10) }] };
  expect(cameraTargets(timeline, [read])).toEqual([{ ...read, still: true }, { t: 4, box: small(280, 10) }]);
  const take = filmed([clickOn({ x: 1300, y: 20, width: 80, height: 30 }, 4)], { focus: [{ ...read, box: small(200, 300) }], duration: 12 });
  // The box stays in view; the click's, at the far right, never comes into it.
  for (const t of [2, 4, 6.5]) expect([take.crop(t).x <= 200, take.crop(t).x + take.crop(t).w >= 220, take.crop(t).x + take.crop(t).w < 1300]).toEqual([true, true, true]);
  expect(take.zoom(6.5)).toBeGreaterThan(2.9);
  expect(take.zoom(11)).toBeCloseTo(1, 2);
});

test('the Cursor fades out over 0.3 s where it is hidden, back in before it shows, and out as the Final ends wide', () => {
  // A fast-forward doubles the pace from 5 s of Source on: Source 6 is Final 5.5.
  const outputAt = t => t < 5 ? t : 5 + (t - 5) / 2;
  const spans = cursorHiddenSpans([{ start: 2, end: 4 }, { start: 6 }], outputAt, { duration: 12, endWide: 1.5 });
  expect(spans).toEqual([{ start: 2, end: 4 }, { start: 5.5, end: Infinity }, { start: 10.5, end: Infinity }]);
  expect(cursorHiddenAt(spans, 1.9)).toBe(0);
  expect(cursorHiddenAt(spans, 2.15)).toBeCloseTo(0.5, 9);
  expect(cursorHiddenAt(spans, 3)).toBe(1);
  expect(cursorHiddenAt(spans, 3.85)).toBeCloseTo(0.5, 9);
  expect(cursorHiddenAt(spans, 4)).toBe(0);
  expect(cursorHiddenAt(spans, 100)).toBe(1);
  // Without hidden spans the Cursor still leaves as the camera heads back wide.
  const ending = cursorHiddenSpans([], t => t, { duration: 12, endWide: 1.5 });
  expect(cursorHiddenAt(ending, 10.4)).toBe(0);
  expect(cursorHiddenAt(ending, 10.8)).toBe(1);
});

test('typing hides the Cursor from its start until the pointer next moves, fading as a hidden Cursor does', () => {
  // The pointer glides to the field by 1 s, rests while each key is typed from 3 s, and sets off again at 6 s.
  const pointer = [[0, 10, 10], [1, 100, 100], [3, 100, 100], [6, 100, 100], [6.5, 300, 300]];
  const events = [{ type: 'type', t: 3, end: 3, box: { x: 80, y: 90, width: 200, height: 24 } }, { type: 'type', t: 3.2, end: 3.2, box: { x: 80, y: 90, width: 200, height: 24 } }];
  const typing = hiddenWhileTyping({ pointer, events }, DEFAULT_STYLE.cursor);
  expect(typing).toEqual([{ start: 3, end: 6 }]);
  const spans = cursorHiddenSpans(typing, t => t, { duration: 10, endWide: 1.5 });
  expect(cursorHiddenAt(spans, 2.9)).toBe(0);
  expect(cursorHiddenAt(spans, 3.15)).toBeCloseTo(0.5, 9);
  expect(cursorHiddenAt(spans, 5)).toBe(1);
  expect(cursorHiddenAt(spans, 5.85)).toBeCloseTo(0.5, 9);
  expect(cursorHiddenAt(spans, 6)).toBe(0);
  // A pointer that never moves again keeps the Cursor hidden to the end.
  expect(hiddenWhileTyping({ pointer: pointer.slice(0, 3), events }, DEFAULT_STYLE.cursor)).toEqual([{ start: 3 }]);
  // The probe samples the pointer only while it moves: from the click it rests with no samples until its next glide's first.
  expect(hiddenWhileTyping({ pointer: [[0.5, 10, 10], [0.516, 50, 50], [1, 100, 100], [6.016, 104, 102], [6.032, 120, 110]], events }, DEFAULT_STYLE.cursor)).toEqual([{ start: 3, end: 6.016 }]);
  // A Take of Apps whose pointer never moved hides it to the end, though it never showed.
  expect(hiddenWhileTyping({ pointer: [], events }, DEFAULT_STYLE.cursor)).toEqual([{ start: 3 }]);
  // Moving to another Tab is a move.
  expect(hiddenWhileTyping({ pointer: [[1, 100, 100, 0], [5, 100, 100, 0], [5.1, 100, 100, 1]], events }, DEFAULT_STYLE.cursor)).toEqual([{ start: 3, end: 5 }]);
});

test('typing hides the Cursor only once the click on its field is seen whole', () => {
  const pointer = [[0, 10, 10], [1.4, 100, 100], [7, 100, 100], [7.5, 300, 300]];
  const events = [{ type: 'click', t: 2, end: 2.1, x: 100, y: 100 }, { type: 'type', t: 2.15, end: 2.15 }, { type: 'type', t: 2.3, end: 2.3 }];
  expect(hiddenWhileTyping({ pointer, events }, DEFAULT_STYLE.cursor)).toEqual([{ start: 2.1 + PRESS_OUT, end: 7 }]);
  // A press where the pointer rests, with no glide before it, shows again as it goes down.
  const again = [...events, { type: 'click', t: 5, end: 5.1, x: 100, y: 100 }];
  expect(hiddenWhileTyping({ pointer: [...pointer.slice(0, 2), [5, 100, 100], ...pointer.slice(2)], events: again }, DEFAULT_STYLE.cursor)).toEqual([{ start: 2.1 + PRESS_OUT, end: 5 }]);
});

test('the Edit hides the Cursor while typing by default; cursor.hideWhileTyping false, in the Edit or a Look, keeps it', () => {
  const take = { pointer: [[0, 10, 10], [1, 100, 100], [6, 100, 100], [6.5, 300, 300]], events: [{ type: 'type', t: 3, end: 3 }] };
  expect(withDefaults({}).cursor.hideWhileTyping).toBe(true);
  expect(hiddenWhileTyping(take, withDefaults({}).cursor)).toEqual([{ start: 3, end: 6 }]);
  expect(hiddenWhileTyping(take, withDefaults({ cursor: { hideWhileTyping: false } }).cursor)).toEqual([]);
  // A cursor item naming its own drawing replaces the default item, and still hides while typing.
  expect(hiddenWhileTyping(take, withDefaults({ cursor: { draw: 'dot' } }).cursor)).toEqual([{ start: 3, end: 6 }]);
  const look = lookFromEdit(withDefaults({ cursor: { hideWhileTyping: false } }));
  expect(look.cursor.hideWhileTyping).toBe(false);
  expect(applyLook(withDefaults({}), look).cursor.hideWhileTyping).toBe(false);
});

// A page Take of one 1440×900 Tab, `duration` Source seconds long, filmed by the Final camera: the default
// Edit with `camera` over it and the Targets cameraOf finds in `events`, `focus` and `wide`, on `stage`, by
// default one 1080p pixel a CSS pixel with nothing around the page, or a Take of Apps with `windows`.
// `crop(t)`, `zoom(t)` and `center(t)` read the Final's crop at Final time `t`; `move(click)` is what Capture asks before gliding to a click, `freeAt()` when the
// camera may head for the next target, and `report` the camera report.
const filmed = (events, { duration = 20, camera = {}, focus = [], wide = [], tabs = [tab(0, null, 1440, 900)], map = timeMap([], duration), stage = { textScale: 1, ...pageBounds(main) }, windows } = {}) => {
  const timeline = { viewport: main, duration, tabs, pointer: [], events, ...(windows && { windows }) };
  const edit = withDefaults({ camera }), full = { ...edit, camera: cameraOf(edit.camera, timeline, focus, wide) };
  const final = finalCamera(timeline, full, map, stage), crops = final.crops(60);
  const at = t => crops[Math.min(crops.length - 1, Math.round(t * 60))];
  return {
    final, timeline, edit: full, map, stage, crops, crop: at,
    zoom: t => stage.zoomBox.width / at(t).w,
    center: t => { const c = at(t); return { x: c.x + c.w / 2, y: c.y + c.h / 2 }; },
    move: click => cameraMove(timeline, full, map, stage, click),
    freeAt: () => cameraFreeAt(timeline, full, map, stage),
    report: () => cameraReport(timeline, full, map, stage, crops),
  };
};

/** The end of a hover or move at `t`, the Cursor setting off `glide` seconds before, onto `box` or the point (x, y). */
const glideTo = (box, t, glide = 0.6) => ({ type: 'glide', t, box: { width: 0, height: 0, ...box }, tab: 0, setOff: t - glide });
/** Whether two crops are one View, to a hundredth of a CSS px. */
const sameView = (a, b) => ['x', 'y', 'w', 'h'].every(key => Math.abs(a[key] - b[key]) < 0.01);

test('a glide whose end shows away from the View\'s edges moves nothing', () => {
  const take = filmed([clickOn(reportButton, 3), glideTo({ x: 300, y: 200 }, 5.5), clickOn(reportButton, 9)], { duration: 14 });
  const held = take.crop(4.6);
  expect(take.zoom(4.6)).toBeGreaterThan(2.4);
  for (let t = 4.6; t <= 6.5; t += 0.1) expect(sameView(take.crop(t), held)).toBe(true);
  expect(take.move(glideTo({ x: 300, y: 200 }, 5.5)).seconds).toBe(0);
  expect(take.report().unseen.read).toBe(0);
});

test('a glide to the View\'s edge or past it moves the camera, setting off as the Cursor does and resting as it does', () => {
  // Zoomed on the button at 2.5, the View is 576 x 360 CSS px; (560, 330) lies inside it, but within `margin` of its edge.
  for (const end of [{ x: 560, y: 330 }, { x: 700, y: 360 }]) {
    const glide = glideTo(end, 5.5), take = filmed([clickOn(reportButton, 3), glide, clickOn(reportButton, 9)], { duration: 14 });
    const before = take.crop(glide.setOff - 0.05), margin = withDefaults({}).camera.margin;
    expect(sameView(take.crop(4.6), before)).toBe(true);
    expect(sameView(take.crop(glide.setOff + 0.1), before)).toBe(false);
    // At rest with the Cursor, at the zoom of the click before, the end `margin` from the View's edges.
    const move = take.move(glide);
    expect(move.wide).toBe(false);
    expect(move.seconds).toBeGreaterThan(0);
    const rest = take.crop(glide.setOff + move.seconds + 0.05);
    expect(take.zoom(glide.setOff + move.seconds + 0.05)).toBeGreaterThan(2.4);
    expect(end.x - rest.x).toBeGreaterThan(margin - 2);
    expect(rest.x + rest.w - end.x).toBeGreaterThan(margin - 2);
    expect(take.report().unseen.read).toBe(0);
  }
});

test('the Director\'s glide for a hover or move takes as long as the camera\'s move, as a click\'s does', () => {
  const sofar = { viewport: main, tabs: [{ id: 0, opener: null, viewport: main }], events: [clickOn(reportButton, 3)] };
  const stage = { textScale: 1, ...pageBounds(main) }, edit = withDefaults({}), from = { x: 240, y: 165 };
  const pace = pressPace({ clock: { time: () => 4.9, finalSoFar: () => timeMap([], 60) }, edit, stage, speed: 1, rand: random(1), focus: [], wide: [], timelineSoFar: () => sofar, following: () => true });
  const aim = end => ({ type: 'glide', box: { width: 0, height: 0, ...end }, tab: 0 });
  // Within the View, away from its edges, the Cursor glides at a person's pace; past its edge, as long as the camera's move.
  const inside = { x: 300, y: 200 }, outside = { x: 700, y: 360 };
  expect(pace.glideMs(from, inside, undefined, aim(inside))).toBe(reachMs(Math.hypot(inside.x - from.x, inside.y - from.y), undefined, { speed: 1 }));
  const own = reachMs(Math.hypot(outside.x - from.x, outside.y - from.y), undefined, { speed: 1 }), ms = pace.glideMs(from, outside, undefined, aim(outside));
  const glide = { ...aim(outside), t: 4.9 + own / 1000, setOff: 4.9 }, timeline = { ...sofar, events: [...sofar.events, glide] };
  const move = cameraMove(timeline, { ...edit, camera: cameraOf(edit.camera, timeline, []) }, timeMap([], 60), stage, glide);
  expect(move.seconds).toBeGreaterThan(0);
  expect(ms).toBeGreaterThanOrEqual(Math.max(own, move.seconds * 1000) - 1);
});

test('a glide more than farPan Views away goes wide, never panning across the page with the Cursor', () => {
  // Back on the button by 12, the camera rests in the wide shot rather than pan far there and back.
  const glide = glideTo({ x: 1300, y: 800 }, 5.5), take = filmed([clickOn(reportButton, 3), glide, clickOn(reportButton, 12)], { duration: 16 });
  for (let t = 4.6; t <= 5.5; t += 0.05) expect(take.center(t).x).toBeLessThan(800);
  expect(take.zoom(5.5)).toBeLessThan(1.05);
  expect(take.report().unseen.read).toBe(0);
});

test('two clicks in one place 8 s apart keep the zoom through the wait between', () => {
  const take = filmed([clickOn(reportButton, 4), clickOn(reportButton, 12)], { duration: 24 });
  // 16 CSS px text reads at zoom 2.5; the camera is there by the first press and stays until after the second.
  for (let t = 4; t <= 13; t += 0.25) expect(take.zoom(t)).toBeGreaterThan(2.45);
  expect(take.report().outAndIn).toBe(0);
});

test('what a click changed beside it is read in the click\'s View, from the click on', () => {
  // A toast 240 px right of the button, past the button's own View: at zoom 2.5 one View, 576 CSS px wide,
  // reads both, so the camera frames them together from the click on and moves nothing for the toast.
  const toast = { x: 520, y: 160, width: 160, height: 30 };
  const take = filmed([clickOn(reportButton, 3), { type: 'change', t: 3.4, box: toast, after: 3, tab: 0 }, clickOn({ x: 1200, y: 760, width: 80, height: 30 }, 9)], { duration: 14 });
  for (let t = 3; t <= 4.4; t += 0.1) {
    expect(take.zoom(t)).toBeGreaterThan(2.45);
    expect(holdsWhole(take.crop(t), toast)).toBe(true);
  }
  expect(take.center(3).x).toBeCloseTo(take.center(4.4).x, 0);
  expect(take.report().unseen.read).toBe(0);
});

test('what a click changed far from it, where the page announced it, is read after the click, in a View of its own', () => {
  const row = { x: 1000, y: 700, width: 300, height: 40 }, toast = { type: 'change', t: 3.4, box: row, after: 3, tab: 0, announced: true };
  const take = filmed([clickOn(reportButton, 3), toast], { duration: 12 });
  // The click is read for READ_FOR after its press, on its own View, before the camera heads for the row.
  for (let t = 3; t <= 3.95; t += 0.05) expect(holdsWhole(take.crop(t), reportButton) && take.zoom(t) > 2.45).toBe(true);
  const rested = take.final.plan.rests.find(rest => rest.targets.some(target => target.kind === 'change'));
  expect(rested.from).toBeGreaterThanOrEqual(4 - 1e-6);
  expect(rested.view.zoom).toBeGreaterThan(1.05);
  expect(holdsWhole(take.crop(rested.start + 0.2), row)).toBe(true);
  // Without the change, or where the page only recorded it, as an activity log, the camera rests on nothing zoomed but the click.
  expect(filmed([clickOn(reportButton, 3)], { duration: 12 }).final.plan.rests.filter(rest => rest.view.zoom > 1).length).toBe(1);
  const logged = filmed([clickOn(reportButton, 3), { ...toast, announced: undefined }], { duration: 12 });
  expect(logged.final.plan.rests.filter(rest => rest.view.zoom > 1).length).toBe(1);
  expect(logged.report().unseen).toEqual({ read: 0, whole: 0, targets: [] });
});

test('focus an App moves on its own as a Dialog closes does not cut short what the click changed', () => {
  // OK closes a Dialog; the App gives focus back to its editor on its own, then a result it announces shows in a pane far below.
  const editor = { x: 0, y: 80, width: 1440, height: 30 }, result = { x: 0, y: 700, width: 900, height: 120 };
  const events = [clickOn(reportButton, 3), { type: 'focused', t: 3.3, box: editor, role: 'AXTextArea', fontSize: 16, tab: 0 }, { type: 'change', t: 3.4, box: result, after: 3, tab: 0, announced: true }];
  const take = filmed(events, { duration: 12 });
  // Read once the click and the focus have been read, in a View of its own.
  expect(take.final.plan.targets.find(target => target.kind === 'change')).toMatchObject({ start: 4.3 });
  const rested = take.final.plan.rests.find(rest => rest.targets.some(target => target.kind === 'change'));
  expect(holdsWhole(take.crop(rested.start + 0.2), result) && take.zoom(rested.start + 0.2) > 1.05).toBe(true);
  expect(take.report().unseen.targets.find(target => target.t === 3.4)?.seconds ?? 0).toBeLessThan(0.2);
  // The Director's own next action, as the Cursor sets off for it, still leaves no time to read it.
  const cut = filmed([...events, clickOn(reportButton, 4.5)], { duration: 12 }).final.plan.targets.find(target => target.kind === 'change');
  expect(!cut || cut.end <= cut.start).toBe(true);
});

test('a click that closes its Dialog is read no longer than the Dialog shows, so what it changed is read after it', () => {
  // OK on a Dialog closes it at 3.2; a result announced shows far below at 3.4; the next click sets off at 5.2.
  const dialog = { x: 500, y: 300, width: 400, height: 200 }, ok = { x: 800, y: 450, width: 80, height: 30 }, result = { x: 100, y: 700, width: 500, height: 80 };
  const events = [{ type: 'dialog', t: 1, end: 3.2, box: dialog, tab: 0 }, clickOn(ok, 3), { type: 'change', t: 3.4, box: result, after: 3, tab: 0, announced: true }, clickOn(reportButton, 6.4)];
  const take = filmed(events, { duration: 12 });
  expect(take.final.plan.targets.find(target => target.kind === 'action' && target.t === 3).end).toBeLessThan(3.5);
  const change = take.final.plan.targets.find(target => target.kind === 'change');
  expect(change.end).toBeGreaterThan(change.start);
  const rested = take.final.plan.rests.find(rest => rest.targets.some(target => target.kind === 'change'));
  expect(holdsWhole(take.crop(rested.start + 0.1), result)).toBe(true);
});

test('what an Enter after typing changed follows the typing; a far change with no time to read before the next action is left out', () => {
  const field = { x: 200, y: 150, width: 300, height: 40 }, typing = { type: 'type', t: 3, end: 4, box: field, tab: 0, fontSize: 16 };
  // A card added under the field by the Enter pressed at 4.2, after the typing: read with it at the typing's text size.
  const card = { x: 200, y: 200, width: 300, height: 60 }, added = filmed([typing, { type: 'change', t: 4.3, box: card, after: 4.2, tab: 0 }], { duration: 10 });
  expect(added.final.plan.targets.find(target => target.kind === 'change')).toMatchObject({ fontSize: 16, start: 4.3 });
  // A toast at the foot of the page that a click 0.8 s later leaves no time to reach: the camera stays for the click.
  const row = { type: 'change', t: 4.4, box: { x: 1000, y: 820, width: 300, height: 40 }, after: 3, tab: 0, announced: true };
  const hurried = filmed([clickOn(reportButton, 3), row, clickOn({ ...reportButton, x: 400 }, 6)], { duration: 10 });
  expect(hurried.final.plan.targets.some(target => target.kind === 'change')).toBe(false);
});

test('with a page change between, two clicks in one place go wide for it and back in', () => {
  // A router changes the page at 7 s: the camera eases out, rests wide once it is wide, and heads in again for the second click.
  const route = { type: 'navigate', t: 7, end: 7, commit: 7, sameDocument: true, url: 'https://app.test/#next', tab: 0 };
  const take = filmed([clickOn(reportButton, 4), route, clickOn(reportButton, 12)], { duration: 24 });
  expect(take.zoom(4.9)).toBeGreaterThan(2.45);
  const { end } = wideFor({ start: 7, end: 7 }, take.edit.camera);
  for (let t = end - take.edit.camera.rest; t <= end; t += 0.05) expect(take.zoom(t)).toBeLessThan(1.01);
  expect(take.zoom(12)).toBeGreaterThan(2.45);
  // A scroll, and a Tab switch, are seen wide too.
  const scrolled = filmed([clickOn(reportButton, 4), { type: 'scroll', t: 7, end: 8, tab: 0 }, clickOn(reportButton, 12)], { duration: 24 });
  for (let t = 7; t <= 8; t += 0.1) expect(scrolled.zoom(t)).toBeLessThan(1.05);
  expect(scrolled.zoom(12)).toBeGreaterThan(2.45);
});

test('a near click pans there zoomed; one more than farPan Views away goes through the wide shot', () => {
  // At zoom 2.5 the View is 576 by 360 CSS px. A click 500 px right of the first is less than a View
  // away, though no View that reads both holds them.
  const first = clickOn(reportButton, 3), near = clickOn({ ...reportButton, x: 700 }, 6), far = clickOn({ x: 1200, y: 760, width: 80, height: 30 }, 5);
  const panned = filmed([first, near]);
  for (let t = 3; t <= 6.5; t += 0.05) expect(panned.zoom(t)).toBeGreaterThan(2.45);
  expect(panned.center(6.5).x).toBeGreaterThan(650);
  const pan = panned.move(near);
  expect(pan.wide).toBe(false);
  expect(pan.seconds).toBeGreaterThan(0);
  expect(pan.seconds).toBeLessThan(settleSeconds(panned.edit.camera));
  // Across and down the page, set off for while the first is still read: the camera heads back wide as the
  // Cursor sets off, then zooms in on it.
  const across = filmed([first, far]), move = across.move(far);
  expect(move.wide).toBe(true);
  expect(Math.min(...[3.8, 4, 4.2, 4.4, 4.6].map(across.zoom))).toBeLessThan(1.1);
  expect(across.zoom(far.setOff + move.seconds)).toBeGreaterThan(2.45);
  expect(across.center(far.setOff + move.seconds).x).toBeGreaterThan(1100);
  // A click 300 px right of the first is framed with it in one View from the first: the camera moves nothing for it.
  const beside = clickOn({ ...reportButton, x: 500 }, 6), both = filmed([first, beside]);
  expect(both.move(beside)).toEqual({ seconds: 0, wide: false });
  expect(both.center(3).x).toBeCloseTo(both.center(6.5).x, 0);
});

test('a d.focus shot is always met, at its zoom, over the clicks inside it; an open one stays until the next Target', () => {
  const chart = { x: 900, y: 500, width: 300, height: 200 }, shot = { t: 4, until: 9, box: chart, tab: 0, zoom: 2 };
  // Clicks across the page inside the shot weigh against nothing: the camera stays on the chart.
  const take = filmed([clickOn(reportButton, 5), clickOn(reportButton, 7)], { focus: [shot] });
  for (let t = 4.3; t <= 9; t += 0.1) {
    expect(take.zoom(t)).toBeCloseTo(2, 1);
    expect(take.center(t).x).toBeCloseTo(1050, -1);
  }
  // Open, it holds the camera until the next click takes it, however long that is.
  const { until, ...open } = shot, later = filmed([clickOn(reportButton, 14)], { focus: [open] });
  for (let t = 4.5; t <= 12; t += 0.25) expect(later.center(t).x).toBeCloseTo(1050, -1);
  expect(later.center(14).x).toBeLessThan(400);
});

test('focus: false keeps the camera wide for an action', () => {
  const take = filmed([clickOn(reportButton, 4)], { wide: [{ start: 3.5, end: 4.5 }] });
  for (let t = 0; t < 20; t += 0.25) expect(take.zoom(t)).toBeLessThan(1.001);
  expect(filmed([clickOn(reportButton, 4)]).zoom(4)).toBeGreaterThan(2.45);
});

test('the Final opens and ends on the wide shot, however close to them the actions are', () => {
  const take = filmed([clickOn(reportButton, 0.4), clickOn({ ...reportButton, x: 260 }, 19.6)]);
  expect(take.zoom(0)).toBeCloseTo(1, 6);
  expect(take.zoom(0.4)).toBeGreaterThan(1.5);
  // The camera heads back wide endWide, 1.5 s, before the end, and the last click, in that time, draws no zoom.
  for (let t = 19.5; t < 20; t += 0.05) expect(take.zoom(t)).toBeLessThan(1.05);
  // A Start card before the Take: the Take still opens wide.
  const carded = filmed([clickOn(reportButton, 0.4)], { map: timeMap([], 20, 3) });
  expect(carded.zoom(3)).toBeCloseTo(1, 6);
});

test('the camera stays zoomed no more than zoomedShare of the Take by going wide in long waits between two places, never in one place', () => {
  // Clicks every 12 s, back and forth between two buttons 500 CSS px apart, a pan at zoom 2.5: zoomed
  // throughout, the camera would be zoomed about 95% of the Take.
  const times = [3, 15, 27, 39, 51, 63, 75], between = times.map((t, i) => clickOn({ ...reportButton, x: i % 2 ? 700 : 200 }, t));
  const take = filmed(between, { duration: 80 });
  expect(take.edit.camera.zoomedShare).toBeCloseTo(2 / 3, 6);
  expect(take.report().zoomedShare).toBeLessThanOrEqual(0.67);
  expect(take.report().zoomedShare).toBeGreaterThan(0.2);
  // Every click is still read as it happens.
  for (const click of between) expect(take.zoom(click.t + 0.2)).toBeGreaterThan(2.4);
  // A share of 1 keeps the zoom through every wait.
  const free = filmed(between, { duration: 80, camera: { zoomedShare: 1 } });
  for (let t = 3; t <= 76; t += 0.25) expect(free.zoom(t)).toBeGreaterThan(2.45);
  // On one button, going wide and back in on it costs more than the zoomed share saves: it keeps the zoom.
  const here = filmed(times.map(t => clickOn(reportButton, t)), { duration: 80 });
  for (let t = 3; t <= 76; t += 0.25) expect(here.zoom(t)).toBeGreaterThan(2.45);
  expect(here.report().outAndIn).toBe(0);
});

test('each target zooms to fit its box with padding, capped, and boxes that would barely zoom stay wide', () => {
  const fit = { maxZoom: 2, padding: 10 };
  expect(fitZoom(small(0, 0), bounds, fit)).toBe(2);
  expect(fitZoom({ x: 0, y: 0, width: 180, height: 50 }, bounds, fit)).toBe(1.6);
  expect(fitZoom({ x: 0, y: 0, width: 400, height: 300 }, bounds, fit)).toBe(1);
  // A click whose box is too large to reach minZoom (1.2) stays wide.
  const large = { type: 'click', t: 4, end: 4.1, x: 700, y: 450, box: { x: 100, y: 100, width: 1200, height: 700 }, tab: 0, setOff: 3 };
  for (let t = 0; t < 20; t += 0.5) expect(filmed([large]).zoom(t)).toBeCloseTo(1, 6);
  expect(viewAt(0, 0, 2, bounds)).toEqual({ x: 0, y: 0, w: 160, h: 120 });
});

test('the camera arrives as the action happens, holds while it is read, and returns wide', () => {
  const take = filmed([clickOn(reportButton, 2)], { duration: 8 });
  expect(take.zoom(0)).toBe(1);
  expect(take.zoom(0.78)).toBeLessThan(1.001);            // wide until the Cursor sets off, at 0.8
  expect(take.zoom(2)).toBeGreaterThan(2.4);               // arrived with the click
  expect(take.zoom(2.9)).toBeCloseTo(2.5, 2);              // read for a second
  expect(take.zoom(4.5)).toBeLessThan(1.02);               // then back to wide, nothing left to read
});

test('an action zooms only until its text shows at textSize; a shot frames its box, or holds the zoom it was given', () => {
  // 1.5 1080p pixels a CSS pixel at zoom 1: 16px text shows at 24, so it reaches 40 at zoom 5/3.
  const wide = { width: 1280, height: 720 }, popup = { width: 2560, height: 1440 };
  const tabs = [{ id: 0, opener: null, opened: 0, closed: null, viewport: wide, start: 0 }, { id: 1, opener: 0, opened: 0, closed: null, viewport: popup, start: 0 }];
  const button = { x: 600, y: 300, width: 100, height: 30 };
  const zooms = (targets, windows) => {
    const edit = withDefaults({ camera: { targets } });
    const timeline = { viewport: wide, tabs: windows ? tabs.slice(0, 1) : tabs, pointer: [], events: [], ...(windows && { windows }) };
    return finalCamera(timeline, edit, timeMap([], 40), { textScale: 1.5 }).plan.rests.filter(rest => rest.view.zoom > 1).map(rest => +rest.view.zoom.toFixed(3));
  };
  expect(zooms([{ t: 1, box: button, fontSize: 16 }])).toEqual([1.667]);
  // Text already large stays wide; a box the text would overflow is framed whole, and maxZoom caps any.
  expect(zooms([{ t: 1, box: button, fontSize: 40 }])).toEqual([]);
  expect(zooms([{ t: 1, box: { x: 0, y: 0, width: 800, height: 300 }, fontSize: 8 }])).toEqual([1.468]);
  expect(zooms([{ t: 1, box: button, fontSize: 4 }])).toEqual([3]);
  // A popup's page is scaled down in the window (to half here), and its text with it.
  expect(zooms([{ t: 1, box: button, fontSize: 32, tab: 1 }])).toEqual([1.667]);
  // In a Take of Apps an element without a text size is taken to hold appTextSize (13) points of text;
  // on a page, such a target is framed whole.
  expect(zooms([{ t: 1, box: button }], [])).toEqual([2.051]);
  expect(zooms([{ t: 1, box: button }])).toEqual([3]);
  // A shot frames its whole box up to maxZoom, or keeps the zoom the Scenario gave it.
  expect(zooms([{ t: 1, box: button, fontSize: 16, still: true }])).toEqual([3]);
  expect(zooms([{ t: 1, box: button, zoom: 1.5, still: true }])).toEqual([1.5]);
  // Any zoom stops at maxZoom, which Render rasterizes for; one below minZoom holds the wide shot.
  expect(zooms([{ t: 1, box: button, zoom: 8, still: true }])).toEqual([3]);
  expect(zooms([{ t: 1, box: button, zoom: 1.1, still: true }])).toEqual([]);
});

// A page Take's Timeline so far, as the Director gives it to the clock, with one navigation of its page.
const loadedAt = (navigation, viewport = { width: 320, height: 240 }) => ({ viewport, tabs: [{ id: 0, opener: null, viewport }], events: [{ type: 'navigate', url: 'https://app.test/next', tab: 0, ...navigation }] });
// A camera that settles in about 0.2 s, eases out in about 0.4 s, rests 0.1 s and arrives 0.2 s before a target, so the waits stay short.
const quickCamera = withDefaults({ camera: { lead: 0.2, response: 0.2, rest: 0.1 } });

test('after a page change, a focus comes no sooner than the camera can be on it: wide, loaded, rested, then lead', async () => {
  const notes = { focus: [], said: [], forwarded: [] };
  // The page started loading at 1.3 s and loaded at 1.9 s, after the camera was wide: it rests from 1.9 to 2 and takes 0.2 s to head in.
  const clock = clockOf({ startedAt: Date.now() - 2000, edit: quickCamera, timelineSoFar: () => loadedAt({ t: 1.3, end: 1.9, commit: 1.6 }) }, notes, () => 0);
  const shot = await clock.focus(small(200, 40));
  expect(notes.focus[0].t).toBeGreaterThanOrEqual(2.2);
  expect(notes.focus[0].t).toBeLessThan(2.3);
  shot.end();
  expect(notes.focus[0].until).toBeGreaterThanOrEqual(notes.focus[0].t);
  // Once the camera may head in, a focus waits for nothing; one given its time is placed there.
  const started = clock.time();
  await clock.focus(small(200, 40));
  expect(notes.focus[1].t - started).toBeLessThan(0.05);
  await clock.focus(small(200, 40), 1.8);
  expect(notes.focus[2].t).toBe(1.8);
});

test('after a Dialog shows, a focus comes no sooner than the camera has rested on it, or it has closed', async () => {
  const main = { width: 1440, height: 900 }, edit = withDefaults({}), stage = cameraStage(layout(edit, main, 44));
  const dialog = { type: 'dialog', t: 1.5, box: { x: 480, y: 220, width: 480, height: 365 }, tab: 0 };
  const sofar = events => () => ({ viewport: main, tabs: [{ id: 0, opener: null, viewport: main }], events });
  const focusAt = async (events, ago) => {
    const notes = { focus: [], said: [], forwarded: [] };
    const clock = clockOf({ startedAt: Date.now() - ago * 1000, edit, stage, timelineSoFar: sofar(events) }, notes, () => 0);
    await clock.focus(small(500, 300));
    return notes.focus[0].t;
  };
  // Shown while the camera was wide, the Dialog holds it there dialogRest; then the focus heads in lead before it is called.
  const shown = await focusAt([dialog], 1.6);
  expect(shown).toBeGreaterThanOrEqual(1.5 + edit.camera.dialogRest + edit.camera.lead - 0.01);
  expect(shown).toBeLessThan(1.5 + edit.camera.dialogRest + edit.camera.lead + 0.1);
  // Closed before the rest is over, it holds the camera no longer.
  const closed = await focusAt([{ ...dialog, end: 2 }], 2.1);
  const due = 2 + edit.camera.lead;
  expect(closed).toBeGreaterThanOrEqual(due - 0.01);
  expect(closed).toBeLessThan(due + 0.1);
}, 10_000);

test('after a page change inside a fast-forward, a focus waits by the Final\'s clock, not the Source\'s', async () => {
  const notes = { focus: [], said: [], forwarded: [{ t: 0.2, end: 1.9, rate: 4 }] };
  const clock = clockOf({ startedAt: Date.now() - 2000, edit: quickCamera, timelineSoFar: () => loadedAt({ t: 0.25, end: 1.8, commit: 0.4 }) }, notes, () => 0);
  await clock.focus(small(200, 40));
  // In the Final the load is quicker, but still outlasts the camera's ease out: once the page has loaded, it rests 0.1 s and heads in over 0.2 s.
  const map = timeMap([{ start: 0.2, end: 1.9, rate: 4 }], 10), due = map.outputAt(1.8) + 0.1 + 0.2;
  expect(map.outputAt(notes.focus[0].t)).toBeGreaterThanOrEqual(due);
  expect(map.outputAt(notes.focus[0].t)).toBeLessThan(due + 0.1);
  expect(notes.focus[0].t).toBeLessThan(2.2);
});

test('a page a click brought takes the camera from when the click is seen whole, so the next action waits that much longer', () => {
  const clicked = { type: 'click', t: 1.6, end: 1.7, box: small(20, 20), tab: 0 };
  const route = loadedAt({ t: 1.7, end: 1.7, commit: 1.7, sameDocument: true }), map = timeMap([], 10);
  const alone = cameraFreeAt(route, quickCamera, map);
  expect(cameraFreeAt({ ...route, events: [clicked, ...route.events] }, quickCamera, map)).toBeCloseTo(alone + PRESS_OUT, 5);
  // A click that changes no page holds the camera too, until it is seen whole, so a shot after it still gets its `lead`.
  expect(cameraFreeAt({ ...route, events: [clicked] }, quickCamera, map)).toBeCloseTo(1.7 + PRESS_OUT, 5);
});

test('while a page is still loading, a focus waits for it to load, then for the camera to rest and head in', async () => {
  const notes = { focus: [], said: [], forwarded: [] }, startedAt = Date.now() - 1000;
  const navigation = { t: 0.5, end: Infinity };
  setTimeout(() => Object.assign(navigation, { commit: 1, end: (Date.now() - startedAt) / 1000 }), 200);
  const clock = clockOf({ startedAt, edit: quickCamera, timelineSoFar: () => loadedAt(navigation) }, notes, () => 0);
  await clock.focus(small(200, 40));
  expect(notes.focus[0].t).toBeGreaterThanOrEqual(navigation.end + 0.3);
  expect(notes.focus[0].t).toBeLessThan(navigation.end + 0.4);
});

test('a scroll, or the end of the Take, right after a click waits until the camera has seen the whole click, zoomed in', async () => {
  const edit = withDefaults({ camera: { lead: 0.2, response: 0.2, rest: 0.1, endWide: 0.3 } }), notes = { focus: [], said: [], forwarded: [] };
  const clock = clockOf({ startedAt: Date.now() - 2000, edit }, notes, () => 0);
  // Before any action, nothing to wait for.
  let started = clock.time();
  await clock.beforeScroll();
  expect(clock.time() - started).toBeLessThan(0.05);
  // The camera stays on the click `response` past it, then takes `response` to head wide before the page moves.
  clock.actionEnded();
  const clicked = clock.time();
  await clock.beforeScroll();
  const scrolled = clock.time();
  expect(scrolled - clicked).toBeGreaterThanOrEqual(0.4 - 1e-9);
  expect(scrolled - clicked).toBeLessThan(0.45);
  // Render's camera, given the scroll then, frames the click until it is seen whole.
  const take = filmed([clickOn(reportButton, clicked), { type: 'scroll', t: scrolled, end: scrolled + 1, tab: 0 }], { camera: edit.camera, duration: 10 });
  expect(take.final.plan.rests.find(rest => rest.targets.some(target => target.t === clicked)).end - clicked).toBeGreaterThanOrEqual(edit.camera.response - 1e-9);
  // The Take ends once the camera, `response` past the last action, has had `endWide` to head back wide.
  clock.actionEnded();
  started = clock.time();
  await clock.ending();
  expect(clock.time() - started).toBeGreaterThanOrEqual(0.5 - 1e-9);
  expect(clock.time() - started).toBeLessThan(0.55);
});

test('the camera is wide before a scroll starts and stays wide until it ends', () => {
  // A shot held up to the scroll ends `response` before it, and a click on what the scroll reached zooms in once it stops.
  const shot = { t: 2, until: 3.9, box: reportButton, tab: 0, zoom: 2 };
  const take = filmed([{ type: 'scroll', t: 4, end: 5, tab: 0 }, clickOn({ x: 900, y: 600, width: 80, height: 30 }, 6)], { focus: [shot] });
  expect(take.zoom(3.3)).toBeCloseTo(2, 2);
  for (let t = 4; t < 5; t += 0.1) expect(take.zoom(t)).toBeLessThan(1.1);
  expect(take.zoom(6)).toBeGreaterThan(2.4);
});

test('a shot the Scenario ended leaves its box at once, with no hold', () => {
  const take = filmed([], { focus: [{ t: 2, until: 4, box: small(700, 400), tab: 0, zoom: 2 }], duration: 10 });
  expect(take.zoom(2)).toBeGreaterThan(1.85);              // already on the box when d.focus was called
  expect(take.zoom(4)).toBeCloseTo(2, 2);
  expect(take.zoom(4.3)).toBeLessThan(1.9);                // leaving as soon as end() was called
  expect(take.zoom(5)).toBeLessThan(1.05);
});

test('a shot called on what an action revealed takes the camera only once the action is done, which the camera has zoomed in on', () => {
  // The reveal shows beside the click, and is focused 0.3 s after it, at zoom 3.
  const reveal = { t: 2.3, until: 5, box: { x: 520, y: 200, width: 100, height: 40 }, tab: 0, zoom: 3 };
  const leaves = take => take.final.plan.rests.find(rest => rest.targets.some(target => target.kind === 'shot')).from;
  const take = filmed([clickOn(reportButton, 2)], { focus: [reveal], duration: 10 });
  expect(take.zoom(2)).toBeGreaterThan(2.4);               // in place as the click lands
  expect(leaves(take)).toBeCloseTo(2 + take.edit.camera.response, 6);
  expect(take.center(2.55).x).toBeCloseTo(take.center(2).x, 0); // and settled on it until then
  expect(take.zoom(4)).toBeCloseTo(3, 2);
  // Typing is done when its last key is: a shot called as it ends waits `response` past that.
  const typed = filmed([{ type: 'type', t: 1, end: 3, box: reportButton, fontSize: 16, tab: 0 }], { focus: [{ ...reveal, t: 3.1 }], duration: 10 });
  expect(leaves(typed)).toBeCloseTo(3 + typed.edit.camera.response, 6);
});

test('a shot holds the camera until the next shot, a scroll, a navigation or the end of the Final takes it', () => {
  const shot = (t, more) => ({ t, box: small(700, 400), tab: 0, zoom: 2, ...more });
  // The spans the camera rests on a shot, `from` when it sets off for it.
  const spans = (focus, events = []) => filmed(events, { focus, camera: { zoomedShare: 1 } }).final.plan.rests.filter(rest => rest.targets.some(target => target.kind === 'shot')).map(rest => [+rest.from.toFixed(3), +rest.end.toFixed(3)]);
  // The next shot takes the camera `lead` before it, even from a shot that has not ended.
  expect(spans([shot(2), shot(5, { zoom: 3 })])).toEqual([[1.4, 4.4], [4.4, 18.5]]);
  expect(spans([shot(2, { until: 8 }), shot(5, { zoom: 3 })])).toEqual([[1.4, 4.4], [4.4, 18.5]]);
  // The camera is wide `response` before a scroll, and leaves as a navigation starts.
  expect(spans([shot(2)], [{ type: 'scroll', t: 6, end: 7, tab: 0 }])).toEqual([[1.4, 5.4]]);
  expect(spans([shot(2)], [{ type: 'navigate', t: 6, end: 7, commit: 6.5, url: 'https://app.test/next', tab: 0 }])).toEqual([[1.4, 6]]);
  // A shot too large to zoom still takes the camera, and holds it wide.
  const take = filmed([], { focus: [shot(2), shot(5, { box: { x: 0, y: 0, width: 1440, height: 900 }, zoom: undefined })] });
  expect(take.zoom(3.5)).toBeCloseTo(2, 2);
  expect(take.zoom(8)).toBeCloseTo(1, 3);
});

test('a shot or an action on a Tab ends when the Tab closes or stops showing, and never shares a segment with what comes after', () => {
  // A 160×120 popup over the first Tab from 1 s, closing itself at 4 s; the first Tab comes back in front.
  const popup = { width: 160, height: 120 };
  const tabs = [{ id: 0, opener: null, opened: 0, closed: null, viewport, start: 0 }, { id: 1, opener: 0, opened: 1, closed: 4, viewport: popup, start: 1 }];
  const events = [{ type: 'front', t: 1, tab: 1 }, { type: 'front', t: 4, tab: 0 }];
  // The spans the camera rests zoomed, `from` when it sets off for each View.
  const spans = (targets, around = { tabs, events }) => finalCamera({ viewport, pointer: [], ...around }, withDefaults({ camera: { ...camera, zoomedShare: 1, targets } }), timeMap([], 12), { textScale: 0 })
    .plan.rests.filter(rest => rest.view.zoom > 1).map(rest => [+rest.from.toFixed(3), +rest.end.toFixed(3)]);
  // A shot on the popup, open or longer than the popup lasts, ends as it closes.
  expect(spans([{ t: 2, box: small(20, 20), still: true, tab: 1 }])).toEqual([[1.4, 4]]);
  expect(spans([{ t: 2, box: small(20, 20), still: true, until: 7, tab: 1 }])).toEqual([[1.4, 4]]);
  // A shot on the Tab behind the popup still shows, so it stays.
  expect(spans([{ t: 2, box: small(20, 20), still: true, tab: 0 }])).toEqual([[1.4, 10.5]]);
  // The click that closes the popup is read only while it shows.
  const closing = finalCamera({ viewport, tabs, pointer: [], events }, withDefaults({ camera: { ...camera, targets: [{ t: 3.5, box: small(20, 20), tab: 1 }] } }), timeMap([], 12), { textScale: 0 });
  expect(closing.plan.targets.find(target => target.t === 3.5).end).toBe(4);
  // A Tab stops showing when a tab of the window replaces it, too.
  const replaced = [{ id: 0, opener: null, opened: 0, closed: null, viewport, start: 0 }, { id: 1, opener: 0, opened: 5, closed: null, viewport, start: 5 }];
  expect(spans([{ t: 2, box: small(20, 20), still: true, until: 8, tab: 0 }], { tabs: replaced, events: [{ type: 'front', t: 5, tab: 1 }] })).toEqual([[1.4, 5]]);
});

test('typing keeps the zoom for the whole burst', () => {
  const take = filmed([{ type: 'type', t: 1, end: 4, box: reportButton, fontSize: 16, tab: 0 }], { duration: 10 });
  for (let t = 1.4; t <= 4.9; t += 0.1) expect(take.zoom(t)).toBeGreaterThan(2.4);
});

test('after a shot ends, a click its View reads keeps the camera there, however long after', () => {
  // The click's 20 CSS px text reads at zoom 2, the shot's, in the shot's View.
  const shot = { t: 2, until: 3, box: small(700, 400), tab: 0, zoom: 2 }, button = { x: 780, y: 400, width: 40, height: 20 };
  for (const t of [4.5, 8]) {
    const take = filmed([clickOn(button, t, 20)], { focus: [shot] });
    for (let u = 2.5; u <= t + 0.5; u += 0.05) expect(take.zoom(u)).toBeGreaterThan(1.99);
    expect(take.center(t).x).toBeCloseTo(take.center(2.9).x, 3);
  }
});

test('the camera eases into each move', () => {
  const take = filmed([clickOn(reportButton, 2)], { duration: 8 });
  // The move starts as the Cursor sets off, at 0.8 s; a lone spring would already be at 1.05×.
  expect(take.zoom(0.85)).toBeLessThan(1.02);
  const speeds = take.crops.slice(48, 60).map((c, i, all) => i ? Math.abs(c.w - all[i - 1].w) : 0).slice(1);
  for (let i = 1; i < speeds.length; i++) expect(speeds[i]).toBeGreaterThan(speeds[i - 1]);
});

const main = { width: 1440, height: 900 };
const tab = (id, opener, width, height, more = {}) => ({ id, opener, opened: id, closed: null, viewport: { width, height }, start: id, ...more });

test('a popup window sits centered over its opener\'s page, scaled down only when it does not fit', () => {
  const tabs = [tab(0, null, 1440, 900), tab(1, 0, 1440, 900), tab(2, 0, 500, 600), tab(3, 0, 800, 1200), tab(4, 2, 200, 100)];
  const maps = windowMaps(tabs, main);
  // A Tab the size of the viewport is a tab of the same window.
  expect(maps.get(0)).toEqual({ x: 0, y: 0, scale: 1 });
  expect(maps.get(1)).toEqual({ x: 0, y: 0, scale: 1 });
  expect(maps.get(2)).toEqual({ x: 470, y: 150, scale: 1 });
  // Too tall for the opener's page: scaled to its height, then centered.
  expect(maps.get(3)).toEqual({ x: 420, y: 0, scale: 0.75 });
  // A popup a popup opened sits over that popup.
  expect(maps.get(4)).toEqual({ x: 620, y: 400, scale: 1 });
  // The Edit places a popup in its opener's CSS pixels; the popups it opened move with it.
  const placed = windowMaps(tabs, main, [{ tab: 2, x: 100, y: 50 }, { tab: 3, x: 10, y: 20 }]);
  expect(placed.get(2)).toEqual({ x: 100, y: 50, scale: 1 });
  expect(placed.get(3)).toEqual({ x: 10, y: 20, scale: 0.75 });
  expect(placed.get(4)).toEqual({ x: 250, y: 300, scale: 1 });
  // Inside a scaled popup, a nested one scales with it.
  const nested = windowMaps([tab(0, null, 1440, 900), tab(1, 0, 800, 1200), tab(2, 1, 400, 200)], main);
  expect(nested.get(2)).toEqual({ x: 570, y: 375, scale: 0.75 });
});

test('the Timeline joins each Tab\'s input with the path the Director wrote where no Tab saw the pointer, and notes which Tab is in front', () => {
  const startedAtMs = 50_000, popup = { width: 500, height: 600 };
  // Tab 1 closed before it could record, so the Tabs recorded are 0 and 2.
  const stopped = { durationSeconds: 5, fronts: [{ t: 2, tab: 2 }, { t: 4, tab: 0 }], tabs: [
    { id: 0, opener: null, opened: 0, closed: null, viewport: main, url: 'https://app.test/', start: 0, navigations: [] },
    { id: 2, opener: 0, opened: 2, closed: 4, viewport: popup, url: 'about:blank', start: 2.1, navigations: [{ t: 2.05, end: 2.4, commit: 2.2, url: 'https://pay.test/' }] },
  ] };
  const observed = new Map([
    [0, { pointer: [[1, 720, 100]], shapes: [[0, 'default']], events: [{ type: 'click', t: 1, x: 720, y: 100 }], turned: [], unplaced: [] }],
    [2, { pointer: [[3, 40, 50]], shapes: [[3, 'pointer']], events: [{ type: 'click', t: 3, x: 40, y: 50 }], turned: [], unplaced: [] }],
  ]);
  const notes = { focus: [{ t: 3.5, box, tab: 2 }], wide: [], said: [], forwarded: [], pointer: [[startedAtMs + 2500, 250, -50, 2]] };
  const timeline = timelineOf({ url: 'https://app.test/', viewport: main, scale: 2 }, stopped, observed, notes, startedAtMs);
  expect(timeline.tabs.map(t => t.id)).toEqual([0, 2]);
  expect(timeline.tabs[1]).toEqual({ id: 2, opener: 0, opened: 2, closed: 4, viewport: popup, url: 'about:blank', start: 2.1 });
  expect(timeline.pointer).toEqual([[1, 720, 100, 0], [2.5, 250, -50, 2], [3, 40, 50, 2]]);
  expect(timeline.shapes).toEqual([[0, 'default'], [3, 'pointer']]);
  // The popup window is a Dialog from when it first came in front until it closed, its box its whole page.
  expect(timeline.events.map(({ type, t, tab }) => [type, t, tab])).toEqual([
    ['click', 1, 0], ['front', 2, 2], ['dialog', 2, 2], ['navigate', 2.05, 2], ['click', 3, 2], ['focus', 3.5, 2], ['front', 4, 0],
  ]);
  expect(timeline.events.find(event => event.type === 'dialog')).toEqual({ type: 'dialog', t: 2, end: 4, box: { x: 0, y: 0, ...popup }, tab: 2, window: true });
  // Over the window, the written path comes down into the popup from above it.
  const placed = inWindow(timeline, [], windowMaps(timeline.tabs, main));
  expect(placed.pointer.slice(1)).toEqual([[2.5, 720, 100], [3, 510, 200]]);
});

test('the Timeline holds each Tab\'s title and favicon as they change, each favicon once, and each switch the Director glided to the strip for', () => {
  const icon = 'data:image/png;base64,iVBORw0KGgo=', other = 'data:image/x-icon;base64,AAABAA==';
  const stopped = { durationSeconds: 6, fronts: [{ t: 1, tab: 1 }, { t: 4.72, tab: 0 }], tabs: [
    { id: 0, opener: null, opened: 0, closed: null, viewport: main, url: 'https://app.test/', start: 0, navigations: [],
      titles: [{ t: 0, title: 'Settings', favicon: icon }, { t: 3, title: 'Settings saved', favicon: icon }] },
    { id: 1, opener: 0, opened: 1, closed: null, viewport: main, url: 'https://docs.test/', start: 1.1, navigations: [],
      titles: [{ t: 1.3, title: '', favicon: null }, { t: 1.5, title: 'Docs', favicon: other }] },
  ] };
  const observed = new Map([[0, { pointer: [], shapes: [], events: [], turned: [], unplaced: [] }], [1, { pointer: [], shapes: [], events: [], turned: [], unplaced: [] }]]);
  const notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [], switches: [{ t: 4, press: 4.6, end: 4.7, tab: 1, to: 0, x: 120, y: -60 }] };
  const timeline = timelineOf({ url: 'https://app.test/', viewport: main, scale: 2 }, stopped, observed, notes, 50_000);
  expect(timeline.favicons).toEqual([icon, other]);
  expect(timeline.events.filter(event => event.type !== 'front')).toEqual([
    { type: 'tabTitle', t: 0, tab: 0, title: 'Settings', favicon: 0 },
    { type: 'tabTitle', t: 1.3, tab: 1, title: '', favicon: null },
    { type: 'tabTitle', t: 1.5, tab: 1, title: 'Docs', favicon: 1 },
    { type: 'tabTitle', t: 3, tab: 0, title: 'Settings saved', favicon: 0 },
    { type: 'switch', t: 4, press: 4.6, end: 4.7, tab: 1, to: 0, x: 120, y: -60 },
  ]);
  // A Take whose pages show no favicon holds none.
  const plain = timelineOf({ url: 'https://app.test/', viewport: main, scale: 2 }, { ...stopped, tabs: [{ ...stopped.tabs[0], titles: [{ t: 0, title: 'Home', favicon: null }] }] }, observed, { ...notes, switches: [] }, 50_000);
  expect(plain.favicons).toBeUndefined();
});

test('a Shortcut d.press pressed with a name carries it into the Timeline; one in another Tab or outside the press does not', () => {
  const main = { width: 1280, height: 800 };
  const stopped = { durationSeconds: 6, fronts: [], tabs: [
    { id: 0, opener: null, opened: 0, closed: null, viewport: main, url: 'https://app.test/', start: 0, navigations: [], titles: [] },
    { id: 1, opener: 0, opened: 1, closed: null, viewport: main, url: 'https://app.test/', start: 1, navigations: [], titles: [] },
  ] };
  const seen = events => ({ pointer: [], shapes: [], events, turned: [], unplaced: [] });
  const observed = new Map([
    [0, seen([{ type: 'shortcut', t: 2.03, keys: ['Meta', 'K'] }, { type: 'shortcut', t: 3, keys: ['Enter'] }])],
    [1, seen([{ type: 'shortcut', t: 2.04, keys: ['Meta', 'K'] }])],
  ]);
  const notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [], named: [{ t: 2, end: 2.1, tab: 0, name: 'Search' }] };
  const timeline = timelineOf({ url: 'https://app.test/', viewport: main, scale: 2 }, stopped, observed, notes, 50_000);
  expect(timeline.events.filter(event => event.type === 'shortcut')).toEqual([
    { type: 'shortcut', t: 2.03, keys: ['Meta', 'K'], tab: 0, name: 'Search' },
    { type: 'shortcut', t: 2.04, keys: ['Meta', 'K'], tab: 1 },
    { type: 'shortcut', t: 3, keys: ['Enter'], tab: 0 },
  ]);
});

test('Render shows the Tab in front: a tab of the window replaces the page, a popup sits over its opener and animates', () => {
  const tabs = [tab(0, null, 1440, 900), tab(1, 0, 1440, 900, { opened: 2 }), tab(2, 0, 500, 600, { opened: 5, closed: 7 })];
  const events = [{ type: 'click', t: 1, tab: 0 }, { type: 'front', t: 2, tab: 1 }, { type: 'front', t: 4, tab: 0 }, { type: 'front', t: 5, tab: 2 }, { type: 'front', t: 7, tab: 0 }];
  const style = { transition: 'cut', popupAnimation: { duration: 0.2, scale: 0.9 } };
  const track = tabTrack({ tabs, events, viewport: main }, style, timeMap([], 9));
  const shown = t => track.at(t).map(({ tab, opacity, scale }) => [tab, +opacity.toFixed(3), +scale.toFixed(3)]);
  expect(shown(1)).toEqual([[0, 1, 1]]);
  expect(shown(2)).toEqual([[1, 1, 1]]);
  expect(shown(4.5)).toEqual([[0, 1, 1]]);
  // The popup scales and fades in over its opener, which keeps playing behind it, and out as it closes.
  expect(shown(5.1)).toEqual([[0, 1, 1], [2, 0.5, 0.95]]);
  expect(shown(6)).toEqual([[0, 1, 1], [2, 1, 1]]);
  expect(shown(7.1)).toEqual([[0, 1, 1], [2, 0.5, 0.95]]);
  expect(shown(7.3)).toEqual([[0, 1, 1]]);
  expect(track.at(6)[1]).toMatchObject({ popup: true });
  // The window starts showing another tab at each cut, and with a cut shows it whole at once.
  expect(track.cuts).toEqual([2, 4]);
  expect(track.switched).toEqual([2, 4]);
  // A fade lays the next tab over the last; without a popup animation a popup simply appears.
  const faded = tabTrack({ tabs, events, viewport: main }, { transition: { fade: 0.2 }, popupAnimation: false }, timeMap([], 9));
  expect(faded.at(2.1).map(({ tab, opacity }) => [tab, +opacity.toFixed(3)])).toEqual([[0, 1], [1, 0.5]]);
  // The tab it showed stops showing once the next has faded in over it, where the window shows that one whole.
  expect(faded.switched).toEqual([2.2, 4.2]);
  expect(faded.hidden.filter(({ t }) => t < 4.5)).toEqual([{ tab: 0, t: 2.2 }, { tab: 1, t: 4.2 }]);
  expect(faded.at(5).map(({ tab, opacity, scale }) => [tab, opacity, scale])).toEqual([[0, 1, 1], [2, 1, 1]]);
  expect(faded.at(7).map(({ tab }) => tab)).toEqual([0]);
  // Switches happen in Source time; their transitions keep their pace in Final time.
  const forwarded = tabTrack({ tabs, events, viewport: main }, style, timeMap([{ start: 2.5, end: 4.5, rate: 4 }], 9));
  expect(forwarded.cuts[1]).toBeLessThan(3.5);
  expect(forwarded.at(forwarded.cuts[1] + 0.05).map(({ tab }) => tab)).toEqual([0]);
});

test('the camera steps back for each navigation of a page the Final shows, from its start until it has loaded', () => {
  const tabs = [tab(0, null, 1440, 900), tab(1, 0, 1440, 900, { opened: 2 }), tab(2, 0, 500, 600, { opened: 5, closed: 7 })];
  const navigate = (t, tab, more) => ({ type: 'navigate', t, end: t, url: 'https://app.test/', tab, ...more });
  const events = [
    navigate(1, 0, { end: 1.8, commit: 1.4 }), { type: 'front', t: 2, tab: 1 }, { type: 'front', t: 4, tab: 0 },
    navigate(4.5, 0, { commit: 4.5, sameDocument: true }),                  // a pushState on the tab shown
    navigate(4.6, 1, { end: 5, commit: 4.8 }),                              // a tab no longer shown
    { type: 'front', t: 5, tab: 2 }, navigate(6, 2, { end: 6.5, commit: 6.2 }),  // the popup over the tab
    navigate(6.6, 0, { end: 6.7 }),                                          // a download: the page stays
    { type: 'front', t: 7, tab: 0 },
  ];
  const track = tabTrack({ tabs, events, viewport: main }, { transition: 'cut', popupAnimation: false }, timeMap([], 9));
  expect(track.navigations).toEqual([{ start: 1, end: 1.8 }, { start: 4.5, end: 4.5 }, { start: 6, end: 6.5 }]);
  expect(track.cuts).toEqual([2, 4]);
  // A load inside a fast-forward keeps its place in Final time.
  const forwarded = tabTrack({ tabs, events, viewport: main }, { transition: 'cut', popupAnimation: false }, timeMap([{ start: 0.5, end: 2, rate: 4 }], 9));
  expect(forwarded.navigations[0].end - forwarded.navigations[0].start).toBeLessThan(0.4);
});

test('a Take that ever shows a second tab of the window draws a strip from its start, each tab with its title and favicon as they were', () => {
  const tabs = [tab(0, null, 1440, 900), tab(1, 0, 500, 600, { opened: 2, closed: 3 }), tab(2, 0, 1440, 900, { opened: 4, closed: 8 }), tab(3, 2, 500, 600, { opened: 6, closed: 7 })];
  const favicons = ['data:image/png;base64,AAAA', 'data:image/png;base64,BBBB'];
  const events = [
    { type: 'tabTitle', t: 0, tab: 0, title: 'Settings', favicon: 0 },
    { type: 'tabTitle', t: 2.5, tab: 1, title: 'Sign in', favicon: null },
    { type: 'front', t: 2, tab: 1 }, { type: 'front', t: 3, tab: 0 },
    { type: 'front', t: 4, tab: 2 }, { type: 'tabTitle', t: 4.5, tab: 2, title: 'Docs', favicon: 1 },
    { type: 'tabTitle', t: 5, tab: 0, title: 'Settings saved', favicon: 0 },
    { type: 'front', t: 6, tab: 3 }, { type: 'front', t: 7, tab: 2 }, { type: 'front', t: 7.5, tab: 0 },
  ];
  const strip = tabStrip({ tabs, events, viewport: main, favicons });
  const at = t => strip.at(t).map(({ tab, title, favicon, front }) => [tab, title, favicon, front]);
  // From the first frame the strip holds the first tab alone; a popup window is no tab of the strip.
  expect(at(0)).toEqual([[0, 'Settings', favicons[0], true]]);
  expect(at(2.6)).toEqual([[0, 'Settings', favicons[0], true]]);
  // A new tab appears as it opens, untitled until its page names itself, and comes in front.
  expect(at(4)).toEqual([[0, 'Settings', favicons[0], false], [2, '', null, true]]);
  expect(at(5)).toEqual([[0, 'Settings saved', favicons[0], false], [2, 'Docs', favicons[1], true]]);
  // While a popup it opened is in front, its tab stays marked.
  expect(at(6.5).map(([id, , , front]) => [id, front])).toEqual([[0, false], [2, true]]);
  expect(at(7.6).map(([id, , , front]) => [id, front])).toEqual([[0, true], [2, false]]);
  // A tab leaves the strip as it closes.
  expect(at(8)).toEqual([[0, 'Settings saved', favicons[0], true]]);
  // One tab, or tabs that are only popup windows, draw no strip.
  expect(tabStrip({ tabs: [tabs[0]], events: [], viewport: main })).toBe(null);
  expect(tabStrip({ tabs: tabs.slice(0, 2), events, viewport: main, favicons })).toBe(null);
});

test('the tab a switch heads for is marked from its glide\'s start, and the built-in bar scrolls it into view by the press', () => {
  const tabs = [tab(0, null, 1024, 700), ...Array.from({ length: 8 }, (_, i) => tab(i + 1, 0, 1024, 700, { opened: i + 1 }))];
  const events = [
    ...tabs.slice(1).map(({ id }) => ({ type: 'front', t: id, tab: id })),
    { type: 'switch', t: 10, press: 10.6, end: 10.7, tab: 8, to: 0, x: 135, y: -22 }, { type: 'front', t: 10.72, tab: 0 },
    { type: 'switch', t: 12, press: 12.2, end: 12.3, tab: 0, to: 8, x: 900, y: -22 },
  ];
  const strip = tabStrip({ tabs, events, viewport: { width: 1024, height: 700 } });
  const next = t => strip.at(t).filter(shown => 'next' in shown).map(({ tab, next }) => [tab, next]);
  // From the glide's start the tab it heads for is `next`, 0 to 1 over the first 0.4 s, eased, by its press at the latest.
  expect(next(9.9)).toEqual([]);
  expect(next(10)).toEqual([[0, 0]]);
  expect(next(10.2)).toEqual([[0, 0.5]]);
  expect(next(10.4)).toEqual([[0, 1]]);
  expect(next(10.65)).toEqual([[0, 1]]);
  expect(next(10.71)).toEqual([]);
  expect(next(12.2)).toEqual([[8, 1]]);
  // Nine tabs overflow a 1024 px bar: with the last in front the first is cut off, and a switch heading for it
  // scrolls the row to show it whole, the last still in view.
  expect(tabBoxes(1024, 9, 8)[0].width).toBe(0);
  const scrolled = tabBoxes(1024, 9, 8, 0);
  expect(scrolled[0]).toMatchObject({ x: 80, width: 110 });
  expect(scrolled[8].width).toBeGreaterThan(0);
  // Where the tab already shows, the row stays.
  expect(tabBoxes(1024, 9, 8, 7)).toEqual(tabBoxes(1024, 9, 8));
});

test('Render moves a switch\'s glide onto the tab where its chrome draws it, presses it there, and eases back onto the recorded path as it enters the page', () => {
  // The Director glided from the page up to where the built-in chrome draws the tab, 300, -60, pressed it,
  // and later glided from there back down into the page, entering it at 2.4.
  const pointer = [[0, 700, 400], [1, 600, 200], [1.2, 400, -20], [1.4, 300, -60], [2, 300, -60], [2.2, 350, -30], [2.4, 420, 10], [3, 500, 100]];
  const events = [{ type: 'click', t: 0.5, end: 0.6, x: 700, y: 400 }, { type: 'switch', t: 0.9, press: 1.5, end: 1.6, to: 1, x: 300, y: -60 }];
  // This chrome draws the tab at 200, -50.
  // The page showed a hand over a link before the switch, and the page switched to was last seen asking for text.
  const shapes = [[0.4, 'pointer'], [0.8, 'text']];
  const moved = stripSwitches({ pointer, shapes, events }, event => event.to === 1 ? { x: 200, y: -50 } : null);
  const at = t => moved.pointer.find(([time]) => time === t).slice(1);
  expect(at(0)).toEqual([700, 400]);
  // The glide arrives on the drawn tab and rests there through the press and until it leaves.
  expect(at(1.4)).toEqual([200, -50]);
  expect(at(2)).toEqual([200, -50]);
  // On the way, the path bends toward it, never jumping.
  const [x1, y1] = at(1);
  expect(x1).toBeLessThan(600); expect(x1).toBeGreaterThan(500); expect(y1).toBeGreaterThan(200);
  const [x2] = at(2.2);
  expect(x2).toBeLessThan(350); expect(x2).toBeGreaterThan(250);
  // Once in the page, the Cursor is where the page saw the pointer.
  expect(at(2.4)).toEqual([420, 10]);
  expect(at(3)).toEqual([500, 100]);
  // The press is a click on the tab, for the Cursor's press, the click effect and the click sound; over the strip it
  // shows the arrow, and back in the page the shape the page last asked for.
  expect(moved.clicks).toEqual([{ type: 'click', t: 1.5, end: 1.6, x: 200, y: -50 }]);
  expect(moved.shapes).toEqual([[0.4, 'pointer'], [0.8, 'text'], [1.2, 'default'], [2.4, 'text']]);
  // Where the chrome draws no tab, such as without chrome, the Cursor presses where the Director aimed.
  const unmoved = stripSwitches({ pointer, shapes, events }, () => null);
  expect(unmoved.pointer).toEqual(pointer);
  expect(unmoved.clicks).toEqual([{ type: 'click', t: 1.5, end: 1.6, x: 300, y: -60 }]);
});

test('the camera is wide before a switch glides to the strip, and the switch\'s press plays a click sound', () => {
  const tabs = [tab(0, null, 1440, 900, { opened: 0 }), tab(1, 0, 1440, 900, { opened: 1 })];
  const events = [{ type: 'front', t: 1, tab: 1 }, { type: 'switch', t: 4, press: 4.6, end: 4.7, tab: 1, to: 0, x: 120, y: -60 }, { type: 'front', t: 4.72, tab: 0 }];
  const edit = withDefaults({ camera: { targets: [{ t: 3, box: { x: 600, y: 300, width: 100, height: 30 }, tab: 1 }] } });
  const { plan } = finalCamera({ viewport: main, tabs, pointer: [], events }, edit, timeMap([], 10), { textScale: 1 });
  // The click before it is left `response` before the glide starts, so the strip shows as the Cursor reaches it.
  expect(plan.rests.filter(rest => rest.view.zoom > 1).map(rest => [rest.from, +rest.end.toFixed(3)])).toEqual([[3 - edit.camera.lead, 4 - edit.camera.response]]);
  expect(clickPlays(events, timeMap([], 10))).toEqual([{ at: 4.6, release: false, ducked: false }, { at: 4.7, release: true, ducked: false }]);
});

test('input in each Tab is placed in the window\'s CSS pixels, through where its popup sits', () => {
  const maps = windowMaps([tab(0, null, 1440, 900), tab(1, 0, 1440, 900), tab(2, 0, 800, 1200)], main, [{ tab: 2, x: 100, y: 0 }]);
  const timeline = {
    pointer: [[1, 10, 20, 0], [2, 10, 20, 1], [3, 0, 100, 2], [4, 400, 400, 2]],
    events: [
      { type: 'click', t: 1, x: 10, y: 20, box: { x: 0, y: 0, width: 40, height: 40 }, tab: 1 },
      { type: 'drag', t: 3, end: 4, from: { x: 0, y: 100 }, to: { x: 400, y: 400 }, tab: 2 },
      { type: 'type', t: 5, end: 6, box: { x: 40, y: 40, width: 400, height: 40 }, tab: 2 },
      { type: 'shortcut', t: 7, keys: ['Meta', 'K'], tab: 2 },
    ],
  };
  const targets = [{ t: 3, box: { x: 0, y: 0, width: 800, height: 1200 }, tab: 2 }, { t: 8, box: { x: 1, y: 2, width: 3, height: 4 } }];
  const placed = inWindow(timeline, targets, maps);
  expect(placed.pointer).toEqual([[1, 10, 20], [2, 10, 20], [3, 100, 75], [4, 400, 300]]);
  expect(placed.events[0]).toMatchObject({ x: 10, y: 20, box: { x: 0, y: 0, width: 40, height: 40 } });
  expect(placed.events[1]).toMatchObject({ from: { x: 100, y: 75 }, to: { x: 400, y: 300 } });
  expect(placed.events[2].box).toEqual({ x: 130, y: 30, width: 300, height: 30 });
  expect(placed.events[3]).toEqual(timeline.events[3]);
  // A popup framed whole, and a target with no Tab, which is the first one's.
  expect(placed.targets).toEqual([{ t: 3, box: { x: 100, y: 0, width: 600, height: 900 }, tab: 2 }, targets[1]]);
});

test('the Director carries its cursor between Tabs, and writes the part of its path the Tab in front cannot see', () => {
  const tabs = [tab(0, null, 1440, 900), tab(1, 0, 1440, 900), tab(2, 0, 500, 600)];
  const maps = windowMaps(tabs, main);
  // Into a tab of the same window it stays where it was; into a popup, it is where the popup sits over it.
  expect(carried({ x: 300, y: 200 }, 0, 1, maps)).toEqual({ x: 300, y: 200 });
  expect(carried({ x: 300, y: 200 }, 0, 2, maps)).toEqual({ x: -170, y: 50 });
  expect(carried({ x: 10, y: 10 }, 2, 0, maps)).toEqual({ x: 480, y: 160 });
  // A popup sees the pointer only over its page; the Director writes the rest of a glide into it itself.
  const glide = [[-170, 50], [-60, 80], [0, 100], [120, 150], [499.5, 599.5], [500, 300]];
  expect(glide.map(([x, y]) => seenBy({ x, y }, tabs[2].viewport))).toEqual([false, false, true, true, true, false]);
});

test('the camera holds the click that opened a tab until the tab shows, then moves on, never jumping', () => {
  // The click opens a tab, shown at 2.5 s; the next click comes on the new tab, the Cursor setting off for it at 3.3.
  const tabs = [tab(0, null, 1440, 900, { opened: 0 }), tab(1, 0, 1440, 900, { opened: 2.5 })];
  const take = filmed([clickOn(reportButton, 2), { type: 'front', t: 2.5, tab: 1 }, { ...clickOn({ x: 900, y: 600, width: 80, height: 30 }, 4.5), tab: 1 }], { tabs });
  const switched = take.final.shownTabs.switched[0];
  expect(switched).toBeGreaterThan(2.4);
  // Up to the switch the camera stays on the click, still.
  for (let t = 2; t < switched; t += 0.05) expect(take.center(t).x).toBeCloseTo(take.center(1.95).x, 0);
  // Then it eases toward the next action: no frame moves the zoom by a cut's jump.
  for (let i = 1; i < take.crops.length; i++) expect(Math.abs(take.crops[i].w - take.crops[i - 1].w)).toBeLessThan(main.width * 0.05);
  expect(take.zoom(4.5)).toBeGreaterThan(2.4);
  expect(take.center(4.5).x).toBeGreaterThan(900);
});

test('a page changes in the wide shot: as a navigation starts the camera eases out, and rests wide once the page has loaded', () => {
  // The click on the link, then a click on the new page; the page takes 2 s to load, longer than the camera takes to ease out.
  const events = rest => [clickOn(reportButton, 2), { type: 'navigate', t: 2.5, end: 4.5, commit: 3, url: 'https://app.test/next', tab: 0 }, clickOn({ x: 300, y: 200, width: 80, height: 30 }, 6.2)];
  const take = filmed(events(), { duration: 12 });
  expect(take.zoom(2.4)).toBeGreaterThan(2.4);             // the click on the link is seen zoomed
  expect(take.zoom(2.6)).toBeGreaterThan(1.5);             // easing out, never cutting
  // Wide from the navigation until the page has loaded, then `rest` (0.3 s) more, wide and still.
  for (let t = 4.5; t <= 4.8; t += 0.05) expect(take.zoom(t)).toBeLessThan(1.001);
  expect(take.zoom(6.2)).toBeGreaterThan(2.4);
  // The rest is an Edit setting: with 0.5 s the camera is still wide at 4.95.
  expect(filmed(events(), { duration: 12, camera: { rest: 0.5 } }).zoom(4.95)).toBeLessThan(1.001);
});

const speedAt = (map, t) => (map.sourceAt(t + 1e-4) - map.sourceAt(t - 1e-4)) / 2e-4;

test('a fast-forward shortens the Final by what its rate saves, and plays the rest as recorded', () => {
  const map = timeMap([{ start: 5, end: 13, rate: 4 }], 20);
  // 0.3 s easing in and out covers 0.75 s of Source each; the other 6.5 s play at 4×.
  expect(map.duration).toBeCloseTo(5 + 0.6 + 6.5 / 4 + 7, 9);
  expect(map.spans).toEqual([{ start: 5, end: expect.closeTo(7.225, 9), rate: 4 }]);
  expect(map.sourceAt(3)).toBe(3);
  expect(map.sourceAt(map.duration)).toBeCloseTo(20, 9);
  expect(map.sourceAt(map.duration - 2)).toBeCloseTo(18, 9);
  expect(timeMap([], 20)).toMatchObject({ duration: 20, spans: [] });
  expect(timeMap([], 20).sourceAt(7.5)).toBe(7.5);
});

test('a fast-forward eases to its rate and back, never jumping, and maps both ways', () => {
  const map = timeMap([{ start: 5, end: 13, rate: 4 }], 20);
  expect(speedAt(map, 4.99)).toBeCloseTo(1, 2);
  expect(speedAt(map, 5.01)).toBeLessThan(1.1);
  expect(speedAt(map, 6)).toBeCloseTo(4, 6);
  expect(speedAt(map, 7.22)).toBeLessThan(1.1);
  expect(speedAt(map, 7.3)).toBeCloseTo(1, 6);
  let previous = -1;
  for (let t = 0; t <= map.duration; t += 0.01) {
    const s = map.sourceAt(t);
    expect(s).toBeGreaterThanOrEqual(previous);
    expect(map.outputAt(s)).toBeCloseTo(t, 9);
    previous = s;
  }
});

test('a fast-forward too short to ease fully still keeps its length exact, and spans clip to the Source', () => {
  const map = timeMap([{ start: 1, end: 1.5, rate: 4 }], 3);
  expect(map.duration).toBeCloseTo(1 + 0.2 + 1.5, 9);
  expect(map.sourceAt(1.2)).toBeCloseTo(1.5, 9);
  expect(timeMap([{ start: 2, end: 9, rate: 2 }], 3).sourceAt(timeMap([{ start: 2, end: 9, rate: 2 }], 3).duration)).toBeCloseTo(3, 9);
});

test('fast-forwards that overlap, are empty or slow down are named, and stop the time map', () => {
  expect(fastForwardProblems([{ start: 1, end: 3, rate: 2 }, { start: 2, end: 4, rate: 2 }])).toEqual(['The fast-forward from 1.00 s overlaps the one from 2.00 s']);
  expect(fastForwardProblems([{ start: 3, end: 3, rate: 2 }, { start: 5, end: 6, rate: 0.5 }])).toEqual([
    'The fast-forward from 3.00 s needs a start before its end, in seconds', 'The fast-forward from 5.00 s needs a rate of at least 1',
  ]);
  expect(fastForwardProblems([{ start: 1, end: 2, rate: 2 }, { start: 2, end: 3, rate: 3 }])).toEqual([]);
  expect(fastForwardProblems([{ start: 1, end: 2, rate: 2, badge: 'false' }, { start: 3, end: 4, rate: 2, badge: false }])).toEqual(['The fast-forward from 1.00 s needs badge true or false, not "false"']);
  expect(() => timeMap([{ start: 1, end: 2 }], 5)).toThrow('The fast-forward spans do not fit: The fast-forward from 1.00 s needs a rate of at least 1');
});

test('Shortcuts and camera targets move to Final time, so the camera keeps its pace across a fast-forward', () => {
  const map = timeMap([{ start: 1, end: 9, rate: 4 }], 12);
  const [target] = retimed([{ t: 10, until: 10.5, box: small(240, 100) }], map, ['t', 'until']);
  expect(target.t).toBeCloseTo(10 - (9 - map.spans[0].end), 9);
  expect(target.until - target.t).toBeCloseTo(0.5, 9);
  expect(retimed([{ t: 0.5, keys: ['Meta', 'K'] }], map)).toEqual([{ t: 0.5, keys: ['Meta', 'K'] }]);
  // Around the moved action the camera moves exactly as it would around the same action without the fast-forward.
  const click = { ...clickOn(reportButton, 10), setOff: 9.2 };
  const forwarded = filmed([click], { duration: 12, map }), plain = filmed([click], { duration: 12 });
  for (const offset of [-0.6, -0.3, 0, 0.4]) expect(forwarded.zoom(map.outputAt(10) + offset)).toBeCloseTo(plain.zoom(10 + offset), 1);
  expect(forwarded.zoom(map.outputAt(10))).toBeGreaterThan(2.4);
});

test('Lines move to Final time, and one spoken while the Final fast-forwards is named', () => {
  const map = timeMap([{ start: 2, end: 6, rate: 4 }], 10);
  const { lines, problems } = linesInFinal([{ id: 'before', start: 0.5, duration: 1.5 }, { id: 'after', start: 7, duration: 1 }], map);
  expect(problems).toEqual([]);
  expect(lines.map(line => line.start)).toEqual([0.5, expect.closeTo(7 - (6 - map.spans[0].end), 9)]);
  expect(linesInFinal([{ id: 'late', start: 1.5, duration: 1 }], map).problems).toEqual([
    expect.stringMatching(/^Line 'late' is spoken from 1\.50 s to 2\.50 s of the Final, while it fast-forwards from 2\.00 s to 3\.\d\d s; move the Line out of it or shorten the fast-forward$/),
  ]);
  expect(linesInFinal([{ id: 'inside', start: 4, duration: 0.1 }], map).problems).toHaveLength(1);
});

const card = { css: 'end-card', html: 'Try it free at <b>example.com</b>' };
const opening = { css: 'start-card', html: '<h1>CueTake</h1><p>Record a demo in one command</p>' };
const timed = (options = {}) => finalTiming({ duration: 10, fps: 30, ...options });

test('without cards the Final is the Take, and a Line running past it is named', () => {
  const timing = timed({ lines: [{ id: 'a', start: 9.5, duration: 1 }] });
  expect(timing).toMatchObject({ startCard: null, take: { start: 0, end: 10 }, endCard: null, frames: 300, seconds: 10 });
  expect(timing.map.start).toBe(0);
  expect(timing.problems).toEqual(["Line 'a' runs 0.50 s past the end of the Final"]);
  // Words without a stylesheet, or a stylesheet without words or a logo, show none.
  for (const item of [{ html: 'Words' }, { css: 'end-card' }]) {
    expect(timed({ startCard: item, endCard: item })).toMatchObject({ startCard: null, endCard: null });
  }
});

test('an End card follows the Take for its own seconds', () => {
  const timing = timed({ fastForward: [{ start: 2, end: 6, rate: 4 }], endCard: card }), takeFrames = Math.round(timing.map.duration * 30);
  expect(timing.problems).toEqual([]);
  expect(timing.take).toEqual({ start: 0, end: takeFrames / 30 });
  expect(timing.endCard).toEqual({ start: takeFrames / 30, end: (takeFrames + 90) / 30, frames: 90 });
  expect(timing.frames).toBe(takeFrames + 90);
  // A logo alone shows one.
  expect(timed({ endCard: { css: 'end-card', logo: 'logo.svg', seconds: 2 } }).endCard).toMatchObject({ frames: 60 });
});

test('a Start card opens the Final for its own seconds, and every Final time after it counts from it', () => {
  const timing = timed({ fastForward: [{ start: 2, end: 6, rate: 4 }], startCard: opening, endCard: card, lines: [{ id: 'a', start: 1, duration: 0.5 }] });
  const take = timeMap([{ start: 2, end: 6, rate: 4 }], 10);
  expect(timing.problems).toEqual([]);
  expect(timing.startCard).toEqual({ start: 0, end: 3, frames: 90 });
  expect(timing.take.start).toBe(3);
  expect(timing.take.end).toBeCloseTo(3 + Math.round(take.duration * 30) / 30, 9);
  expect(timing.endCard.start).toBe(timing.take.end);
  expect(timing.frames).toBe(90 + Math.round(take.duration * 30) + 90);
  // The map holds the Take's first moment through the Start card, then plays it as the Take's own map does, 3 s later.
  expect(timing.map.start).toBe(3);
  expect(timing.map.sourceAt(1)).toBe(0);
  expect(timing.map.outputAt(0)).toBe(3);
  expect(timing.map.outputAt(7)).toBeCloseTo(3 + take.outputAt(7), 9);
  expect(timing.map.sourceAt(3 + take.outputAt(4))).toBeCloseTo(4, 6);
  expect(timing.map.spans).toEqual(take.spans.map(span => ({ ...span, start: span.start + 3, end: span.end + 3 })));
  expect(timing.lines).toEqual([{ id: 'a', start: 4, duration: 0.5 }]);
  // A logo alone shows one, held for whole frames.
  expect(timed({ fps: 24, startCard: { css: 'start-card', logo: 'logo.svg', seconds: 1.01 } }).startCard).toMatchObject({ frames: 25 });
});

test('a card with Lines of its own holds until the last ends, plus a beat, and the Take\'s Lines must end with the Take', () => {
  const lines = [{ id: 'hello', startCard: 0.4, duration: 1.5 }, { id: 'intro', start: 1, duration: 2 }, { id: 'outro', endCard: 0.5, duration: 2 }, { id: 'thanks', endCard: 3, duration: 1.2 }];
  const timing = timed({ startCard: { ...opening, seconds: 10 }, endCard: { ...card, seconds: 1 }, lines });
  const lead = Math.ceil((1.9 + CARD_BEAT) * 30 - 1e-6) / 30;
  expect(timing.problems).toEqual([]);
  expect(timing.startCard.end).toBeCloseTo(lead, 9);
  expect(timing.lines).toEqual([
    { id: 'hello', startCard: 0.4, start: 0.4, duration: 1.5 },
    { id: 'intro', start: lead + 1, duration: 2 },
    { id: 'outro', endCard: 0.5, start: lead + 10.5, duration: 2 },
    { id: 'thanks', endCard: 3, start: lead + 13, duration: 1.2 },
  ]);
  expect(timing.endCard.end).toBeCloseTo(lead + 14.2 + CARD_BEAT, 6);
  expect(timing.frames).toBe(Math.round(lead * 30) + 300 + Math.ceil((4.2 + CARD_BEAT) * 30 - 1e-6));
  expect(timed({ endCard: card, lines: [{ id: 'long', start: 9, duration: 1.5 }, { id: 'outro', endCard: 0, duration: 1 }] }).problems)
    .toEqual(["Line 'long' runs 0.50 s past the end of the Take"]);
  expect(timed({ startCard: opening, lines: [{ id: 'a', startCard: 0, duration: 2 }, { id: 'b', startCard: 1, duration: 1 }] }).problems).toEqual(["Line 'a' overlaps 'b' by 1.00 s"]);
  expect(timed({ endCard: card, lines: [{ id: 'a', endCard: 0, duration: 2 }, { id: 'b', endCard: 1, duration: 1 }] }).problems).toEqual(["Line 'a' overlaps 'b' by 1.00 s"]);
});

test('each card\'s cues end with it, so none stays over the Take or a card, and the End card\'s run on over the end', () => {
  const lines = [{ id: 'hello', startCard: 0.2, duration: 0.3, text: 'Hi.' }, { id: 'last', start: 9.6, duration: 0.3, text: 'Done.' }, { id: 'outro', endCard: 0.2, duration: 0.3, text: 'Try it.' }];
  const timing = timed({ startCard: opening, endCard: card, lines }), lead = timing.take.start;
  const cues = finalCues(withRows(timing.lines, 'en'), {}, timing);
  expect(cues.map(({ id, start, end }) => ({ id, start, end }))).toEqual([
    { id: 'hello', start: 0.2, end: expect.closeTo(1.2, 9) },
    { id: 'last', start: expect.closeTo(lead + 9.6, 9), end: expect.closeTo(lead + 10, 9) },
    { id: 'outro', start: expect.closeTo(lead + 10.2, 9), end: expect.closeTo(lead + 11.2, 9) },
  ]);
  // A Start card cue shorter than its minimum stays only until the Take starts.
  const short = timed({ startCard: opening, lines: [{ id: 'hi', startCard: 0, duration: 0.1, text: 'Hi.' }] });
  expect(short.take.start).toBeCloseTo(1.1, 9);
  expect(finalCues(withRows(short.lines, 'en'), { minDuration: 2 }, short)[0].end).toBeCloseTo(1.1, 9);
});

test('a card\'s Line without the card, or placed in two places, and a card CueTake cannot read are named', () => {
  expect(timed({ lines: [{ id: 'hello', startCard: 0.5, duration: 1 }, { id: 'outro', endCard: 0.5, duration: 1 }] }).problems).toEqual([
    "Line 'hello' is placed on the Start card, but the Edit shows none: give startCard a stylesheet and words, or place the Line in the Take",
    "Line 'outro' is placed on the End card, but the Edit shows none: give endCard a stylesheet and words, or place the Line in the Take",
  ]);
  expect(timed({ startCard: opening, endCard: card, lines: [{ id: 'both', start: 2, endCard: 0.5, duration: 1 }, { id: 'all', startCard: 0, start: 2, endCard: 0, duration: 1 }, { id: 'early', startCard: -1, duration: 1 }] }).problems).toEqual([
    "Line 'both' has a start in the Take and one on the End card; keep one",
    "Line 'all' has a start in the Take and one on the Start card and one on the End card; keep one",
    "Line 'early' has startCard -1; use the seconds after the Start card appears that it starts, 0 or more",
  ]);
  expect(cardProblems({ ...opening, seconds: 0 }, 'startCard')).toEqual(['startCard.seconds is 0; use the seconds of the Final it holds, more than 0']);
  expect(cardProblems({ seconds: 0 }, 'endCard')).toEqual([]);
  const timing = timed({ startCard: { ...opening, seconds: -1 }, endCard: { ...card, seconds: -1 } });
  expect(timing).toMatchObject({ startCard: null, endCard: null, take: { start: 0 } });
  expect(timing.problems).toHaveLength(2);
});

test('without a loop the Edit makes no Loop; an empty one loops the whole Take as a GIF for a README and an MP4 for a page, in the Final\'s proportions', () => {
  const map = timeMap([{ start: 2, end: 6, rate: 4 }], 10), output = { width: 3840, height: 2160 };
  expect(loopPlan({ loop: false, map, output })).toBeNull();
  const plan = loopPlan({ loop: {}, map, output });
  expect(plan.problems).toEqual([]);
  expect(plan).toMatchObject({ start: 0, end: map.duration, back: 1.5 });
  expect(plan.outputs).toEqual([
    { format: 'mp4', file: 'loop.mp4', width: 1280, height: 720, fps: 30, frames: Math.round(map.duration * 30) },
    { format: 'gif', file: 'loop.gif', width: 800, height: 450, fps: 25, frames: Math.round(map.duration * 25) },
  ]);
  // A vertical Final makes a vertical Loop, its height rounded to an even pixel count.
  expect(loopPlan({ loop: {}, map, output: { width: 1800, height: 3900 } }).outputs.map(({ width, height }) => [width, height])).toEqual([[1280, 2774], [800, 1734]]);
});

test('a Loop of a span shows it in Final seconds, past any fast-forward, in the formats it names at their own size and rate', () => {
  const map = timeMap([{ start: 2, end: 6, rate: 4 }], 10), output = { width: 3840, height: 2160 };
  const plan = loopPlan({ loop: { start: 7, end: 9.5, back: 1, mp4: false, gif: { width: 640, fps: 20 } }, map, output });
  expect(plan.problems).toEqual([]);
  expect(plan).toMatchObject({ start: expect.closeTo(map.outputAt(7), 9), end: expect.closeTo(map.outputAt(9.5), 9), back: 1 });
  expect(plan.outputs).toEqual([{ format: 'gif', file: 'loop.gif', width: 640, height: 360, fps: 20, frames: 50 }]);
  // A field a format leaves out keeps its default.
  expect(loopPlan({ loop: { start: 1, gif: { fps: 10 } }, map, output }).outputs.at(-1)).toMatchObject({ width: 800, fps: 10, frames: Math.round((map.duration - 1) * 10) });
  // A Loop shorter than twice `back` heads back over its second half.
  expect(loopPlan({ loop: { start: 7, end: 8 }, map, output }).back).toBe(0.5);
});

test('a Loop CueTake cannot write is named, field by field', () => {
  const map = timeMap([], 10), output = { width: 3840, height: 2160 }, problems = loop => loopPlan({ loop, map, output }).problems;
  expect(problems({ start: 6, end: 4 })).toEqual(['loop.start and loop.end are 6 and 4; give a start before the end, in Source seconds from 0 to 10.00']);
  expect(problems({ end: 12 })).toEqual(['loop.start and loop.end are 0 and 12; give a start before the end, in Source seconds from 0 to 10.00']);
  expect(problems({ start: '2' })).toHaveLength(1);
  expect(problems({ back: 0 })).toEqual(['loop.back is 0; use the seconds of the Final the Cursor and camera take to head back to the start, more than 0']);
  expect(problems({ mp4: { width: 1281 }, gif: { fps: 60 } })).toEqual([
    'loop.mp4.width is 1281; use an even number of pixels, at least 16',
    'loop.gif.fps is 60; use a whole number of frames per second from 1 to 50, since a GIF holds each frame at least 2 hundredths of a second',
  ]);
  expect(problems({ mp4: { fps: 0 } })).toEqual(['loop.mp4.fps is 0; use a whole number of frames per second from 1 to 120']);
  expect(problems({ mp4: { fps: 29.97 } })).toEqual(['loop.mp4.fps is 29.97; use a whole number of frames per second from 1 to 120']);
  expect(problems(true)).toEqual(['loop is true; use {} for the whole Take, or { start, end } in Source seconds']);
  expect(problems({ mp4: false, gif: false })).toEqual(['loop writes no file: give mp4 or gif a { width, fps }, or remove loop']);
  expect(problems({ webp: {} })).toEqual(['loop.webp is not a format CueTake writes; use mp4 or gif']);
  expect(problems('whole')).toEqual(['loop is "whole"; use {} for the whole Take, or { start, end } in Source seconds']);
  expect(loopPlan({ loop: { start: 6, end: 4 }, map, output }).outputs).toEqual([]);
});

test('over a Loop\'s last seconds the camera heads back to where it was at its start, easing in and out, its zoom changing evenly', () => {
  const plan = loopPlan({ loop: {}, map: timeMap([], 10), output: { width: 3840, height: 2160 } });
  const wide = { x: 0, y: 0, w: 1440, h: 900 }, zoomed = { x: 100, y: 100, w: 720, h: 450 };
  const crop = loopCrop(plan, t => (t < 5 ? wide : zoomed));
  expect(crop(0)).toEqual(wide);
  expect(crop(8.5)).toEqual(zoomed);
  // Halfway back the camera is halfway between the centers, at the zoom halfway between in steps: √2.
  const half = crop(9.25), w = 1440 / Math.SQRT2, h = 900 / Math.SQRT2;
  expect(half).toEqual({ x: expect.closeTo(590 - w / 2, 6), y: expect.closeTo(387.5 - h / 2, 6), w: expect.closeTo(w, 6), h: expect.closeTo(h, 6) });
  // It eases: slow as it leaves, slow as it arrives, so the Loop's last frame flows into its first.
  const moved = t => (crop(t).w - zoomed.w) / (wide.w - zoomed.w);
  expect(moved(8.65)).toBeLessThan(0.05);
  expect(moved(9.95)).toBeGreaterThan(0.99);
});

test('over a Loop\'s last seconds the Cursor glides back to its point, size and shape at the start, and shows or hides as it did there', () => {
  const plan = loopPlan({ loop: { start: 2, end: 8, back: 1 }, map: timeMap([], 10), output: { width: 3840, height: 2160 } });
  const at = t => (t < 5 ? { x: 10, y: 20, scale: 1, shape: 'default' } : { x: 410, y: 320, scale: 0.8, shape: 'pointer' });
  const cursor = loopCursor(plan, at);
  expect(cursor(2)).toEqual(at(2));
  expect(cursor(7)).toEqual(at(7));
  expect(cursor(7.5)).toEqual({ x: expect.closeTo(210, 6), y: expect.closeTo(170, 6), scale: expect.closeTo(0.9, 6), shape: 'default' });
  expect(cursor(7.4).shape).toBe('pointer');
  // Where the Cursor is hidden at the start, it fades out as the Loop ends, and in where it shows.
  expect(loopHidden(plan, t => (t < 5 ? 1 : 0), at)(7.5)).toBeCloseTo(0.5, 9);
  expect(loopHidden(plan, t => (t < 5 ? 0 : 1), at)(7.99)).toBeLessThan(0.01);
  // A Loop that starts before the Cursor first shows ends with it gone.
  const before = t => (t < 3 ? null : at(t));
  expect(loopCursor(plan, before)(7.5)).toEqual(at(7.5));
  expect(loopHidden(plan, () => 0, before)(7.99)).toBeGreaterThan(0.99);
});

test('verify passes a Loop file only when it decodes whole at its size, frames and length, an MP4 without audio and a GIF that repeats forever', () => {
  const plan = loopPlan({ loop: {}, map: timeMap([], 10), output: { width: 3840, height: 2160 } }), [mp4, gif] = plan.outputs;
  const video = { width: 1280, height: 720, fps: 30, packets: 300, decodedFrames: 300, audio: null };
  expect(loopFileProblems(mp4, video)).toEqual([]);
  expect(loopFileProblems(mp4, { ...video, width: 1920, packets: 299, decodedFrames: 298, audio: { codec: 'mp4a.40.2' } })).toEqual([
    'loop.mp4 is 1920×720, expected 1280×720',
    'loop.mp4 has 299 frames, expected 300',
    'loop.mp4 decoded only 298 of 299 frames',
    'loop.mp4 has an audio track; a Loop is muted',
  ]);
  const image = { width: 800, height: 450, frames: 12, duration: 10, repeats: 'forever' };
  expect(loopFileProblems(gif, image)).toEqual([]);
  expect(loopFileProblems(gif, { ...image, duration: 9.5, repeats: 1 })).toEqual(['loop.gif lasts 9.50 s, expected 10.00 s', 'loop.gif repeats 1 times, expected forever']);
  expect(loopFileProblems(gif, null)).toEqual(['loop.gif is missing; render again']);
});

/**
 * A GIF as a viewer sees it: its size, how often it repeats (0 forever) and each frame composited over
 * the ones before (`rgba`), with its delay in hundredths of a second and how many of its pixels it left
 * transparent, showing the frame before. Handles only what a GIF writer needs to be checked against.
 */
function decodeGif(bytes) {
  let at = 6;
  const u16 = () => bytes[at++] | (bytes[at++] << 8);
  const table = size => Array.from({ length: size }, () => [bytes[at++], bytes[at++], bytes[at++]]);
  const blocks = () => { const parts = []; for (let n; (n = bytes[at++]);) { parts.push(...bytes.subarray(at, at + n)); at += n; } return parts; };
  const width = u16(), height = u16(), packed = bytes[at++];
  at += 2;
  const global = packed & 0x80 ? table(2 << (packed & 7)) : null;
  const shown = new Uint8Array(width * height * 4), frames = [];
  let repeat = null, control = {};
  while (at < bytes.length) {
    const kind = bytes[at++];
    if (kind === 0x3b) break;
    if (kind === 0x21) {
      const label = bytes[at++], data = blocks();
      if (label === 0xf9) control = { disposal: (data[0] >> 2) & 7, transparent: data[0] & 1 ? data[3] : null, delay: data[1] | (data[2] << 8) };
      if (label === 0xff && String.fromCharCode(...data.slice(0, 11)) === 'NETSCAPE2.0') repeat = data[12] | (data[13] << 8);
      continue;
    }
    const left = u16(), top = u16(), w = u16(), h = u16(), flags = bytes[at++];
    const palette = flags & 0x80 ? table(2 << (flags & 7)) : global;
    const minSize = bytes[at++], data = blocks(), indexes = [];
    // LZW: codes grow from minSize + 1 bits; a clear code resets the dictionary.
    const clear = 1 << minSize, stop = clear + 1;
    let size = minSize + 1, dict = [], previous = null, bit = 0;
    const reset = () => { dict = Array.from({ length: clear + 2 }, (_, i) => [i]); size = minSize + 1; previous = null; };
    reset();
    while (bit + size <= data.length * 8) {
      let code = 0;
      for (let i = 0; i < size; i++, bit++) code |= ((data[bit >> 3] >> (bit & 7)) & 1) << i;
      if (code === clear) { reset(); continue; }
      if (code === stop) break;
      const entry = code < dict.length ? dict[code] : [...previous, previous[0]];
      indexes.push(...entry);
      if (previous) dict.push([...previous, entry[0]]);
      previous = entry;
      if (dict.length === 1 << size && size < 12) size++;
    }
    let left0 = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const index = indexes[y * w + x];
      if (index === control.transparent) { left0++; continue; }
      const o = ((top + y) * width + left + x) * 4, [r, g, b] = palette[index];
      shown.set([r, g, b, 255], o);
    }
    frames.push({ delay: control.delay, transparentPixels: left0, disposal: control.disposal, rgba: shown.slice() });
    control = {};
  }
  return { width, height, repeat, frames };
}

/** A `width` × `height` RGBA frame of `color`, with `block` ({ x, y, w, h, color }) painted over it. */
function solidFrame(width, height, color, block) {
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const inside = block && x >= block.x && x < block.x + block.w && y >= block.y && y < block.y + block.h;
    rgba.set([...(inside ? block.color : color), 255], (y * width + x) * 4);
  }
  return rgba;
}

test('a GIF Loop repeats forever, holds a frame that repeats the one before instead of writing it again, and writes only the pixels that changed', () => {
  const gif = gifWriter({ width: 20, height: 10, fps: 25 });
  const plain = solidFrame(20, 10, [30, 60, 90]), marked = solidFrame(20, 10, [30, 60, 90], { x: 4, y: 2, w: 4, h: 4, color: [250, 200, 0] });
  gif.add(plain); gif.add(plain); gif.add(marked);
  const decoded = decodeGif(gif.finish());
  expect(decoded).toMatchObject({ width: 20, height: 10, repeat: 0 });
  expect(decoded.frames.map(({ delay, transparentPixels }) => ({ delay, transparentPixels }))).toEqual([{ delay: 8, transparentPixels: 0 }, { delay: 4, transparentPixels: 200 - 16 }]);
  expect(decoded.frames[0].rgba).toEqual(plain);
  expect(decoded.frames[1].rgba).toEqual(marked);
});

test('a GIF Loop\'s frames last whole hundredths of a second that add up to its length, never drifting from the frame rate', () => {
  const gif = gifWriter({ width: 4, height: 4, fps: 30 });
  for (let i = 0; i < 30; i++) gif.add(solidFrame(4, 4, [i * 8, 0, 0]));
  const delays = decodeGif(gif.finish()).frames.map(frame => frame.delay);
  expect(delays).toHaveLength(30);
  expect(delays.reduce((a, b) => a + b, 0)).toBe(100);
  expect(new Set(delays)).toEqual(new Set([3, 4]));
});

test('a GIF Loop shows a photo-like frame close to its colors, and leaves alone pixels that change less than a codec\'s noise', () => {
  const width = 64, height = 32, gradient = new Uint8Array(width * height * 4), noisy = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const o = (y * width + x) * 4;
    gradient.set([x * 4, y * 8, 255 - x * 2, 255], o);
    noisy.set([x * 4 + (x % 2), y * 8, 255 - x * 2 - (y % 2), 255], o);
  }
  const gif = gifWriter({ width, height, fps: 25 });
  gif.add(gradient); gif.add(noisy);
  const [first, ...rest] = decodeGif(gif.finish()).frames;
  let worst = 0;
  for (let i = 0; i < gradient.length; i++) if (i % 4 !== 3) worst = Math.max(worst, Math.abs(first.rgba[i] - gradient[i]));
  expect(worst).toBeLessThanOrEqual(12);
  expect(rest).toEqual([]);
  expect(first.delay).toBe(8);
});

test('a fast-forward badge shows only while the Final fast-forwards, fading in and out with its span', () => {
  const map = timeMap([{ start: 2, end: 18, rate: 4 }], 20), [span] = map.spans;
  expect(badgeAt(map, 1.9)).toBeNull();
  expect(badgeAt(map, span.end)).toBeNull();
  expect(badgeAt(map, 2.075)).toEqual({ index: 0, rate: 4, opacity: expect.closeTo(0.5, 6) });
  expect(badgeAt(map, 2.5).opacity).toBe(1);
  expect(badgeAt(map, span.end - 0.1).opacity).toBeCloseTo(0.5, 6);
  expect(badgeAt(timeMap([], 10), 3)).toBeNull();
});

test('a fast-forward badge shows only on a span lasting at least minSeconds of the Final, 3 by default, unless the span asks for one', () => {
  // A 4 s load at 4× lasts about 1.2 s of the Final, a 14 s one about 3.7 s.
  const map = timeMap([{ start: 2, end: 6, rate: 4 }, { start: 7, end: 21, rate: 4 }], 25), [short, long] = map.spans;
  const middle = span => (span.start + span.end) / 2;
  expect(short.end - short.start).toBeLessThan(3);
  expect(badgeAt(map, middle(short))).toBeNull();
  expect(badgeAt(map, middle(long))).toEqual({ index: 1, rate: 4, opacity: 1 });
  expect(badgeAt(map, middle(short), 1)).toEqual({ index: 0, rate: 4, opacity: 1 });
  expect(badgeAt(map, middle(long), 5)).toBeNull();
  const asked = timeMap([{ start: 2, end: 6, rate: 4, badge: true }], 10);
  expect(badgeAt(asked, middle(asked.spans[0]))).toEqual({ index: 0, rate: 4, opacity: 1 });
});

test('a fast-forward with badge false shows no badge, while the others keep theirs', () => {
  const map = timeMap([{ start: 2, end: 16, rate: 4, badge: false }, { start: 17, end: 25, rate: 2 }], 30), [quiet, shown] = map.spans;
  expect(badgeAt(map, (quiet.start + quiet.end) / 2)).toBeNull();
  expect(badgeAt(map, (shown.start + shown.end) / 2)).toEqual({ index: 1, rate: 2, opacity: 1 });
});

test('the fast-forward badge is on by default; Render reads the built-in with its parameters, and a Look keeps it', () => {
  expect(withDefaults({}).fastForwardBadge).toEqual({ draw: 'fast-forward' });
  expect(withDefaults({ fastForwardBadge: false }).fastForwardBadge).toBe(false);
  const { edit } = forRender(withDefaults({ fastForwardBadge: { draw: 'fast-forward', inset: 40 } }), tmpdir());
  expect(edit.fastForwardBadge).toMatchObject({ kind: 'draw', ref: 'fast-forward', inset: 40, fontSize: 30, color: '#ffffff', background: ['#7c5cff', '#ff5c9a'], url: expect.stringMatching(/^\/files\//) });
  const take = withDefaults({ fastForwardBadge: { draw: 'fast-forward' }, fastForward: [{ start: 1, end: 2, rate: 4 }] });
  expect(lookFromEdit(take).fastForwardBadge).toEqual({ draw: 'fast-forward' });
  expect(applyLook(withDefaults({}), lookFromEdit(take)).fastForwardBadge).toEqual({ draw: 'fast-forward' });
});

test('the first Edit fast-forwards the waits the Scenario marked, and a Look keeps them out', () => {
  const timeline = { events: [{ type: 'click', t: 1, x: 0, y: 0, box }, { type: 'fastForward', t: 1.5, end: 6, rate: 4 }, { type: 'fastForward', t: 7, end: 8, rate: 2, badge: true }] };
  const edit = createEdit(scenarioSchema.parse({ name: 'demo', url: 'https://example.com' }), timeline, []);
  expect(edit.fastForward).toEqual([{ start: 1.5, end: 6, rate: 4 }, { start: 7, end: 8, rate: 2, badge: true }]);
  expect(withDefaults({}).fastForward).toEqual([]);
  expect(lookFromEdit(edit)).not.toHaveProperty('fastForward');
  expect(applyLook(edit, lookFromEdit(withDefaults({}))).fastForward).toEqual(edit.fastForward);
});

// A Take of one Tab, `duration` Source seconds long, with the pointer resting at (100, 100) unless it says otherwise.
const stillTake = (more = {}) => ({ viewport, duration: 12, tabs: [{ id: 0, opener: null, opened: 0, closed: null, viewport, start: 0 }], pointer: [[0, 100, 100, 0]], events: [], ...more });
// Its Dead time as [start, end] in Final seconds; `lines` are placed in the Final, with their durations.
const deadIn = (timeline, edit = {}, lines = []) => {
  const full = withDefaults(edit);
  return deadTime(timeline, full, timeMap(full.fastForward, timeline.duration), lines).map(({ final }) => [final.start, final.end]);
};

test('Dead time is each span of at least 0.8 s of the Final where no Line is said and no Sound is heard', () => {
  const lines = [{ id: 'one', start: 1, duration: 2 }, { id: 'two', start: 3.5, duration: 1 }];
  // The 0.5 s between the Lines is too short to count.
  expect(deadIn(stillTake(), { sound: { heard: [{ start: 6, end: 6.5 }] } }, lines)).toEqual([[0, 1], [4.5, 6], [6.5, 12]]);
  expect(deadIn(stillTake(), { sound: { heard: [{ start: 8 }] } })).toEqual([[0, 8]]);
});

test('Dead time includes the opening and the ending of the Final, for the user to decide on like any span', () => {
  expect(deadIn(stillTake(), {}, [{ id: 'one', start: 4, duration: 2 }])).toEqual([[0, 4], [6, 12]]);
});

test('Dead time is only in the Take, never on the Start card before it, and counts in Final seconds from the Final\'s start', () => {
  const full = withDefaults({});
  expect(deadTime(stillTake(), full, timeMap([], 12, 3), [{ start: 7, duration: 2 }]).map(({ final, source }) => [final.start, final.end, source.start, source.end])).toEqual([[3, 7, 0, 4], [9, 15, 6, 12]]);
});

test('Dead time needs the Cursor still: not moving, pressing, typing, or showing a Shortcut', () => {
  const timeline = stillTake({
    pointer: [[0, 100, 100, 0], [2, 100, 100, 0], [2.5, 150, 100, 0], [3, 200, 100, 0], [4, 200, 100, 0]],
    events: [{ type: 'click', t: 5, end: 5.1, x: 200, y: 100, tab: 0 }, { type: 'type', t: 7, end: 8, tab: 0 }],
  });
  // Meta+K shows its keycaps for 1.5 s; Enter, pressed alone and hidden by its own `show`, still is a Shortcut.
  const shortcuts = [{ t: 9, keys: ['Enter'], show: false }, { t: 10, keys: ['Meta', 'K'] }];
  expect(deadIn(timeline, { shortcuts })).toEqual([[0, 2], [3, 5], [5.1, 7], [8, 9], [9, 10]]);
});

test('Dead time needs the camera still: heading in and back out is not, the hold between is', () => {
  // The camera heads in from 3.4 for what was typed from 4 to 5, holds it until it is read, at 6, then heads back wide.
  const timeline = stillTake({ events: [{ type: 'click', t: 4, end: 4.1, x: 250, y: 110, tab: 0 }] });
  const spans = deadIn(timeline, { camera: { targets: [{ t: 4, until: 5, box: small(240, 100), tab: 0 }] } });
  expect(spans).toHaveLength(3);
  expect(spans[0]).toEqual([0, expect.closeTo(3.4, 1)]);
  expect(spans[1][0]).toBeGreaterThan(4.1);
  expect(spans[1][1]).toBeCloseTo(6, 1);
  expect(spans[2][0]).toBeGreaterThan(6);
  expect(spans[2][1]).toBe(12);
});

test('Dead time needs the camera still as it eases out for a page change, as Render moves it', () => {
  // An open shot from 2 ends as the page navigates at 4; the camera then eases out, never cutting.
  const timeline = stillTake({ events: [{ type: 'navigate', t: 4, end: 4, commit: 4, url: 'https://app.test/#next', sameDocument: true, tab: 0 }] });
  const spans = deadIn(timeline, { camera: { targets: [{ t: 2, box: small(240, 100), still: true, tab: 0 }] } });
  expect(spans).toHaveLength(2);
  expect(spans[0]).toEqual([0, expect.closeTo(1.4, 1)]);
  expect(spans[1][0]).toBeGreaterThan(4.5);
  expect(spans[1][1]).toBe(12);
});

test('Dead time leaves out what the Scenario pointed at: a d.focus shot while the camera frames it, and a spotlight', () => {
  const timeline = stillTake({ duration: 16 });
  const spans = deadIn(timeline, {
    camera: { targets: [{ t: 2, until: 6, box: small(240, 100), still: true, tab: 0 }] },
    masks: [{ effect: 'spotlight', box: small(20, 20), tab: 0, start: 10, end: 12 }, { effect: 'blur', box: small(20, 60), tab: 0, start: 13 }],
  });
  expect(spans).toEqual([[0, 1.38], [expect.closeTo(7.1, 0), 10], [12, 16]]);
});

test('Dead time leaves out where a highlight shows, as it does a spotlight', () => {
  const spans = deadIn(stillTake(), { masks: [{ effect: 'highlight', box: small(20, 20), tab: 0, start: 4, end: 6 }] });
  expect(spans).toEqual([[0, 4], [6, 12]]);
});

test('Dead time leaves out where d.scroll turns the wheel, though the Cursor rests over what it scrolls and the camera is wide', () => {
  const timeline = stillTake({ events: [{ type: 'scroll', t: 3, end: 6 }] });
  expect(deadIn(timeline, { camera: { scrolls: [{ start: 3, end: 6 }] } })).toEqual([[0, 3], [6, 12]]);
});

test('Dead time is never a Hold the Scenario chose, even the ending, however still it is', () => {
  const timeline = stillTake({ events: [{ type: 'hold', t: 2, end: 5 }, { type: 'hold', t: 9, end: 12 }] });
  expect(deadIn(timeline)).toEqual([[0, 2], [5, 9]]);
  // A Hold is placed in the Final as the Take is: 4 to 8 s of the Source plays from 4 to 5.225 s of the Final.
  expect(deadIn(stillTake({ events: [{ type: 'hold', t: 8, end: 10 }] }), { fastForward: [{ start: 4, end: 8, rate: 4 }] })).toEqual([[0, 4], [7.23, 9.23]]);
});

test('Dead time is never inside a fast-forward, and names each span in Final and Source seconds, to the hundredth', () => {
  const edit = withDefaults({ fastForward: [{ start: 2, end: 6, rate: 4 }] }), map = timeMap(edit.fastForward, 12);
  // The fast-forward plays 2 to 6 s of the Source from 2 to 3.225 s of the Final.
  expect(deadTime(stillTake(), edit, map, [{ id: 'one', start: 5.784, duration: 4 }])).toEqual([
    { final: { start: 0, end: 2 }, source: { start: 0, end: 2 } },
    { final: { start: expect.closeTo(3.225, 2), end: 5.78 }, source: { start: 6, end: 8.55 } },
  ]);
});

test('a Mark is told in Final seconds and pixels: moved by the fast-forwards before it, the window\'s place and the camera\'s View', () => {
  const box = { x: 700, y: 420, width: 40, height: 60 };
  const timeline = { viewport: main, duration: 14, tabs: [tab(0, null, 1440, 900)], pointer: [[0, 720, 450, 0]], events: [{ type: 'mark', t: 1, name: 'start', tab: 0 }, { type: 'mark', t: 10, name: 'button', box, tab: 0 }, { type: 'click', t: 1.5, end: 1.6, x: 720, y: 450, box, fontSize: 13, tab: 0 }, { type: 'type', t: 1.7, end: 1.9, keys: [1.7, 1.9], box, tab: 0 }] };
  const plate = { output: { width: 2880, height: 1800 }, camera: { maxZoom: 1 }, frame: { padding: 0, radius: 0, chrome: false } };
  const told = (over, focus = []) => {
    const edit = withDefaults({ ...over, fastForward: [{ start: 2, end: 6, rate: 4 }] }), full = { ...edit, camera: cameraOf(edit.camera, timeline, focus) };
    return marksInFinal(timeline, full, timeMap(edit.fastForward, 14), cameraStage(layout(full, main)));
  };
  // The fast-forward plays 4 s in 1.225 s; at 60 fps the Mark shows on frame 433 or 434.
  const { marks: [start, button], actions } = told(plate);
  expect(start).toEqual({ name: 'start', t: 1, frame: 60 });
  expect(button).toEqual({ name: 'button', t: expect.closeTo(7.225, 2), frame: Math.round(button.t * 60), box: { x: 1400, y: 840, width: 80, height: 120 } });
  // The actions are told beside the Marks, a click by its press.
  expect(actions).toEqual([
    { type: 'click', t: 1.5, frame: 90, end: 1.6, at: { x: 1440, y: 900 }, box: { x: 1400, y: 840, width: 80, height: 120 } },
    { type: 'type', t: 1.7, frame: 102, end: 1.9, keys: [1.7, 1.9], box: { x: 1400, y: 840, width: 80, height: 120 } },
  ]);
  // A shot on the box puts its middle in the middle of the Final, as large as the shot zooms.
  const { marks: [, zoomed] } = told({ ...plate, camera: { maxZoom: 3 } }, [{ t: 7, zoom: 2, box, tab: 0 }]);
  expect(zoomed.box.width).toBeCloseTo(160, 0);
  expect(zoomed.box.x + zoomed.box.width / 2).toBeCloseTo(1440, 0);
  expect(zoomed.box.y + zoomed.box.height / 2).toBeCloseTo(900, 0);
  expect(marksInFinal({ ...timeline, events: timeline.events.slice(2) }, withDefaults({}), timeMap([], 14))).toEqual({ marks: [], actions: [] });
});

// A Take of one 1440×900 Tab with the pointer resting mid-page, `duration` Source seconds long, and the
// report of its camera with the default Edit, on a stage of 1080p pixels a CSS pixel; `lead` is a Start card's.
const reported = (events, { duration = 14, lead = 0, focus = [], masks = [], elements = [] } = {}) => {
  const timeline = { viewport: main, duration, tabs: [tab(0, null, 1440, 900)], pointer: [[0, 720, 450, 0]], events, elements };
  const edit = withDefaults({ masks }), full = { ...edit, camera: cameraOf(edit.camera, timeline, focus) };
  return cameraReport(timeline, full, timeMap([], duration, lead), { textScale: 1 });
};
// A click on `box` at `t`, the Cursor setting off for it 1.2 s before, as long as the camera's zoom in from wide takes, its text 16 CSS px unless given.
const clickOn = (box, t, fontSize = 16) => ({ type: 'click', t, end: t + 0.1, x: box.x + box.width / 2, y: box.y + box.height / 2, box, tab: 0, setOff: t - 1.2, fontSize });
const reportButton = { x: 200, y: 150, width: 80, height: 30 };

test('a shot holds whole a highlight it frames part of, zooming only as far as the whole highlight fits', () => {
  // The shot frames the first 200 CSS px of a highlight 540 px long: at zoom 3 the View, 480 px wide, would cut it.
  const shot = { t: 2, until: 6, box: { x: 600, y: 300, width: 200, height: 40 }, tab: 0 };
  const phrase = { id: 0, tab: 0, boxes: [[2, [560, 310, 540, 20]]] };
  const report = reported([], { focus: [shot], masks: [{ effect: 'highlight', element: 0, start: 2, end: 6 }], elements: [phrase] });
  expect(report.cutMasks).toEqual([]);
  expect(report.unseen.read).toBe(0);
  // A highlight beside the shot's box, left on, is the Scenario's to end or frame: the shot keeps its box, and the report names the cut.
  const beside = { id: 1, tab: 0, boxes: [[2, [300, 450, 400, 20]]] };
  const left = reported([], { focus: [shot], masks: [{ effect: 'highlight', element: 1, start: 2, end: 6 }], elements: [beside] });
  expect(left.cutMasks).toEqual([{ t: 2, effect: 'highlight', seconds: expect.any(Number) }]);
  expect(cameraWarnings(left)[0]).toContain('The highlight from 2.00 s (Final) was cut');
  // A mask that hides, such as a blur, grows nothing and is never reported.
  expect(reported([], { focus: [shot], masks: [{ effect: 'blur', element: 0, start: 2, end: 6 }], elements: [phrase] }).cutMasks).toEqual([]);
});

test('the camera report names each shot the camera rested still on for less than BRIEF_SHOT, the gaze settling and the shortest subtitle', () => {
  expect(BRIEF_SHOT).toBeCloseTo(1 / 3 + 5 / 6, 6);
  const near = { box: { x: 200, y: 150, width: 120, height: 30 }, tab: 0 }, far = { box: { x: 1100, y: 750, width: 120, height: 30 }, tab: 0 };
  // Each shot held 0.8 s, across the page from the last: the camera barely comes to rest on one before setting off.
  const flashing = reported([], { focus: [{ ...near, t: 2, until: 2.8 }, { ...far, t: 2.8, until: 3.6 }, { ...near, t: 3.6, until: 8 }] });
  expect(flashing.briefShots.length).toBeGreaterThan(0);
  expect(flashing.briefShots.every(shot => shot.seconds < BRIEF_SHOT)).toBe(true);
  expect(cameraWarnings(flashing)[0]).toMatch(/^The camera rested on the shot at \d+\.\d\d s \(Final\) for only/);
  // Held 3 s each, every shot is read.
  expect(reported([], { focus: [{ ...near, t: 2, until: 5 }, { ...far, t: 5, until: 8 }] }).briefShots).toEqual([]);
});

test('the camera report counts going wide and back in on the same part of the page soon after as one out-and-in', () => {
  // A click, a scroll and a click on the same reportButton: the camera heads wide for the scroll, and back in on it.
  expect(reported([clickOn(reportButton, 2), { type: 'scroll', t: 4, end: 5, tab: 0 }, clickOn(reportButton, 7)]).outAndIn).toBe(1);
  // Without the scroll it stays zoomed through the wait.
  expect(reported([clickOn(reportButton, 2), clickOn(reportButton, 7)]).outAndIn).toBe(0);
  // Back in across the page, or long after, is not the same View again soon.
  expect(reported([clickOn(reportButton, 2), clickOn({ ...reportButton, x: 1200, y: 750 }, 7)]).outAndIn).toBe(0);
  expect(reported([clickOn(reportButton, 2), clickOn(reportButton, 16)], { duration: 22 }).outAndIn).toBe(0);
  expect(reported([clickOn(reportButton, 2)]).outAndIn).toBe(0);
});

test('the camera report counts no out-and-in across a page change, which the camera goes wide for by design', () => {
  // As the scroll does above, the page loading at 4 s takes the camera wide between two clicks on reportButton.
  const navigate = { type: 'navigate', t: 4, end: 4.5, commit: 4.3, url: 'https://cuetake.test/next', tab: 0 };
  expect(reported([clickOn(reportButton, 2), navigate, clickOn(reportButton, 7)]).outAndIn).toBe(0);
  // The click itself loads the page, before the camera has left it.
  expect(reported([clickOn(reportButton, 2), { ...navigate, t: 2.1, end: 2.1, commit: 2.1 }, clickOn(reportButton, 5)]).outAndIn).toBe(0);
});

test('the camera report gives the share of the Take the camera was zoomed, not of a Start card before it', () => {
  expect(reported([]).zoomedShare).toBe(0);
  // Zoomed as the Cursor sets off at 0.8 s until it eases out from 3.5 s: about 3.5 s of 14.
  const { zoomedShare } = reported([clickOn(reportButton, 2)]);
  expect(zoomedShare).toBeGreaterThan(0.15);
  expect(zoomedShare).toBeLessThan(0.3);
  expect(reported([clickOn(reportButton, 2)], { lead: 3 }).zoomedShare).toBe(zoomedShare);
});

test('the camera report gives how long an action went unread at the zoom it asks for, and the smallest text the camera zoomed in on', () => {
  // 16 CSS px text reads at 40 1080p pixels at zoom 2.5, which the camera reaches by the press.
  const read = reported([clickOn(reportButton, 2)]);
  expect(read.unseen).toEqual({ read: 0, whole: 0, targets: [] });
  expect(read.smallestText).toBeCloseTo(40, 0);
  // 10 CSS px text would need zoom 4, past maxZoom 3: read at the most the camera zooms, it shows at 30.
  const small = reported([clickOn(reportButton, 2, 10)]);
  expect(small.unseen.read).toBe(0);
  expect(small.smallestText).toBeCloseTo(30, 0);
  // A shot across the page at 2.6 s takes the camera from the click before it has been read.
  const far = { t: 2.6, until: 6, box: { x: 1100, y: 700, width: 200, height: 40 }, zoom: 3, tab: 0 };
  const taken = reported([clickOn(reportButton, 2)], { focus: [far] }).unseen.targets.find(target => target.t === 2);
  expect(taken).toMatchObject({ need: 'read', seconds: expect.closeTo(0.3, 1) });
  expect(reported([]).smallestText).toBeNull();
});

test('the camera\'s move for an action comes to rest as the Cursor does, set off as late as that asks', () => {
  // The Cursor glides 1.3 s, from 4.5 s, onto a button a short pan away, and presses at 6 s.
  const next = { ...reportButton, x: 700 }, glided = { ...clickOn(next, 6), setOff: 4.5, reached: 5.8 };
  const restOn = take => take.final.plan.rests.find(rest => rest.targets.some(target => target.kind === 'action' && target.t === 6));
  const together = restOn(filmed([clickOn(reportButton, 2), glided], { duration: 12 }));
  expect(together.from).toBeGreaterThan(4.6);
  expect(together.start).toBeCloseTo(5.8, 2);
  // A glide no longer than the move: the camera sets off with the Cursor.
  expect(restOn(filmed([clickOn(reportButton, 2), { ...glided, reached: 4.6 }], { duration: 12 })).from).toBeCloseTo(4.5, 2);
});

test('a click that brings a Dialog is read until the Dialog shows, which is what it did', () => {
  const sheet = { x: 420, y: 200, width: 600, height: 400 };
  const take = filmed([clickOn(reportButton, 2), { type: 'dialog', t: 2.1, end: 9, box: sheet, tab: 0 }], { duration: 14 });
  const click = take.final.plan.targets.find(target => target.kind === 'action');
  expect(click.end).toBeLessThan(2.6);
  expect(take.report().unseen.targets.filter(target => target.t === 2)).toEqual([]);
});

test('the camera report counts a Dialog shown only in part during its beat as unseen', () => {
  const sheet = { x: 420, y: 200, width: 600, height: 400 }, opened = { type: 'dialog', t: 3, end: 9, box: sheet, tab: 0 };
  // Shown whole from as it opens until it closes.
  expect(reported([opened]).unseen.whole).toBe(0);
  // A shot on the sheet's field 0.3 s after it shows takes the camera in on it before the sheet has been seen whole for its beat.
  const field = { t: 3.3, until: 6, box: { x: 460, y: 260, width: 300, height: 24 }, zoom: 3, tab: 0 };
  const { unseen } = reported([opened], { focus: [field] });
  expect(unseen.whole).toBeGreaterThan(0.1);
  expect(unseen.targets.filter(target => target.need === 'whole')).toEqual([{ t: 3, need: 'whole', seconds: unseen.whole }]);
});

test('the cursor interpolates the pointer path and is hidden before the first sample', () => {
  const pointer = [[1, 0, 0], [2, 100, 50], [3, 100, 50]];
  expect(pointerAt(pointer, 0.5)).toBeNull();
  expect(pointerAt(pointer, 1.5)).toEqual({ x: 50, y: 25 });
  expect(pointerAt(pointer, 9)).toEqual({ x: 100, y: 50 });
});

test('a press shrinks the Cursor while the button is held and springs back after release', () => {
  const spans = heldSpans([{ type: 'click', t: 1, end: 1.1, x: 5, y: 6 }, { type: 'type', t: 2, end: 3 }, { type: 'drag', t: 4, end: 5, from: { x: 7, y: 8 }, to: { x: 9, y: 9 } }]);
  expect(spans).toEqual([{ t: 1, end: 1.1 }, { t: 4, end: 5 }]);
  const scale = t => pressScale(spans, 0.8, t);
  expect(scale(0.99)).toBe(1);
  expect(scale(1.02)).toBeLessThan(1);
  expect(scale(1.02)).toBeGreaterThan(0.8);
  expect(scale(1.1)).toBeCloseTo(0.8);
  // After release it springs back past full size for a moment, then rests at 1.
  const after = Array.from({ length: 30 }, (_, i) => scale(1.1 + i / 100));
  expect(Math.max(...after)).toBeGreaterThan(1);
  expect(Math.max(...after)).toBeLessThan(1.05);
  expect(scale(1.5)).toBe(1);
  // A drag stays pressed from grab to drop.
  for (const t of [4.2, 4.6, 5]) expect(scale(t)).toBeCloseTo(0.8);
  expect(scale(5.5)).toBe(1);
  expect(pressScale(spans, false, 1.1)).toBe(1);
  expect(pressScale([], 0.8, 1.1)).toBe(1);
});

test('the Cursor takes the shape the page asked for, its alias, or default', () => {
  const shapes = [[0, 'default'], [1, 'pointer'], [2, 'col-resize'], [3, 'zoom-in']];
  expect(shapeAt(shapes, 0.5)).toBe('default');
  expect(shapeAt(shapes, 1.5)).toBe('pointer');
  expect(shapeAt([], 1.5)).toBe('default');
  const arrow = new Set(['default', 'pointer', 'text', 'ew-resize', 'wait']), dot = new Set(['default']);
  expect(drawnShape(shapeAt(shapes, 1.5), arrow)).toBe('pointer');
  expect(drawnShape(shapeAt(shapes, 2.5), arrow)).toBe('ew-resize');
  expect(drawnShape('progress', arrow)).toBe('wait');
  expect(drawnShape(shapeAt(shapes, 3.5), arrow)).toBe('default');
  expect(drawnShape('pointer', dot)).toBe('default');
});

test('the Cursor track puts point, press and shape together, is hidden before the first sample and shown to the end', () => {
  const track = cursorTrack({ pointer: [[1, 10, 20], [2, 30, 40]], shapes: [[1.5, 'text']], events: [{ type: 'click', t: 2, end: 2.1 }] }, { press: 0.8 });
  expect(track.at(0.5)).toBeNull();
  expect(track.at(1)).toEqual({ x: 10, y: 20, scale: 1, shape: 'default' });
  expect(track.at(2.1)).toMatchObject({ x: 30, y: 40, scale: expect.closeTo(0.8, 6), shape: 'text' });
  expect(track.at(30)).toEqual({ x: 30, y: 40, scale: 1, shape: 'text' });
});

// A move from 0 to 1 s across a list of links and text to an arrow, with the shapes the page asked for on the way.
const passOver = { pointer: [[0, 0, 0], [1, 500, 0]], shapes: [[0, 'default'], [0.2, 'pointer'], [0.26, 'text'], [0.3, 'pointer'], [0.38, 'default'], [0.6, 'pointer'], [0.7, 'default']], events: [] };

test('a Cursor passing over links keeps its shape, unless the Edit settles at 0', () => {
  const track = cursorTrack(passOver, { press: 0.8 });
  for (const t of [0.1, 0.22, 0.28, 0.35, 0.5, 0.65, 0.9]) expect(track.at(t).shape).toBe('default');
  expect(cursorTrack(passOver, { press: 0.8, settle: 0 }).at(0.22).shape).toBe('pointer');
});

test('a Cursor resting on a link shows the hand from its arrival, and a press shows the shape the page asked for', () => {
  const rest = cursorTrack({ ...passOver, shapes: passOver.shapes.slice(0, -1) }, { press: 0.8 });
  expect(rest.at(0.65).shape).toBe('pointer');
  expect(rest.at(3).shape).toBe('pointer');
  const click = cursorTrack({ ...passOver, events: [{ type: 'click', t: 0.62, end: 0.66 }] }, { press: 0.8 });
  expect(click.at(0.6).shape).toBe('pointer');
  expect(click.at(0.62).shape).toBe('pointer');
  expect(click.at(0.22).shape).toBe('default');
  // The page may ask for the hand just after the button goes down, and stop asking as the click navigates.
  const late = cursorTrack({ ...passOver, shapes: [[0, 'default'], [0.63, 'pointer'], [0.67, 'default']], events: [{ type: 'click', t: 0.6, end: 0.7 }] }, { press: 0.8 });
  expect(late.at(0.65).shape).toBe('pointer');
});

test('the default Edit shows clicks on the Cursor, without a click effect', () => {
  expect(DEFAULT_STYLE.clickEffect).toBe(false);
  expect(DEFAULT_STYLE.cursor).toEqual({ draw: 'arrow', size: 24, color: '#ffffff', press: 0.8, settle: 0.15, hideWhileTyping: true });
});

test('clicks and drag starts spark for the click effect duration', () => {
  const list = presses([{ type: 'click', t: 1, x: 5, y: 6 }, { type: 'type', t: 2, end: 3 }, { type: 'drag', t: 4, end: 5, from: { x: 7, y: 8 }, to: { x: 9, y: 9 } }]);
  expect(list).toEqual([{ t: 1, x: 5, y: 6 }, { t: 4, x: 7, y: 8 }]);
  const effect = { draw: 'spark', duration: 400 };
  expect(sparksAt(list, effect, 1.2)).toEqual([{ x: 5, y: 6, progress: expect.closeTo(0.5, 6) }]);
  expect(sparksAt(list, effect, 1.5)).toEqual([]);
  expect(sparksAt(list, false, 1.2)).toEqual([]);
});

test('a key shows outside a text field, or with Control, Alt or Meta inside one, or Enter or Escape acting in one; typing, lone modifiers and repeats do not', () => {
  const down = (key, code, more = {}) => ({ key, code, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, repeat: false, field: false, multiline: false, ...more });
  expect(shortcutKeys(down('k', 'KeyK', { metaKey: true }))).toEqual(['Meta', 'K']);
  expect(shortcutKeys(down('r', 'KeyR'))).toEqual(['R']);
  expect(shortcutKeys(down('Escape', 'Escape'))).toEqual(['Escape']);
  expect(shortcutKeys(down(' ', 'Space'))).toEqual(['Space']);
  // Modifiers come in macOS order, and a letter is named by its key whatever the modifiers made of it.
  expect(shortcutKeys(down('Π', 'KeyP', { metaKey: true, shiftKey: true, altKey: true, ctrlKey: true }))).toEqual(['Control', 'Alt', 'Shift', 'Meta', 'P']);
  expect(shortcutKeys(down('!', 'Digit1', { shiftKey: true }))).toEqual(['Shift', '1']);
  // In a text field only Control, Alt or Meta make a key a Shortcut; Shift is typing a capital.
  expect(shortcutKeys(down('a', 'KeyA', { field: true }))).toBeNull();
  expect(shortcutKeys(down('A', 'KeyA', { field: true, shiftKey: true }))).toBeNull();
  expect(shortcutKeys(down('Tab', 'Tab', { field: true }))).toBeNull();
  expect(shortcutKeys(down('Backspace', 'Backspace', { field: true }))).toBeNull();
  // Enter submits a field of one line, and Escape closes or clears any; in a field of many lines Enter starts a new one.
  expect(shortcutKeys(down('Enter', 'Enter', { field: true }))).toEqual(['Enter']);
  expect(shortcutKeys(down('Escape', 'Escape', { field: true }))).toEqual(['Escape']);
  expect(shortcutKeys(down('Escape', 'Escape', { field: true, multiline: true }))).toEqual(['Escape']);
  expect(shortcutKeys(down('Enter', 'Enter', { field: true, multiline: true }))).toBeNull();
  expect(shortcutKeys(down('Enter', 'Enter', { field: true, multiline: true, shiftKey: true }))).toBeNull();
  expect(shortcutKeys(down('Enter', 'Enter', { field: true, multiline: true, metaKey: true }))).toEqual(['Meta', 'Enter']);
  expect(shortcutKeys(down('a', 'KeyA', { field: true, metaKey: true }))).toEqual(['Meta', 'A']);
  expect(shortcutKeys(down('z', 'KeyZ', { field: true, ctrlKey: true }))).toEqual(['Control', 'Z']);
  expect(shortcutKeys(down('Meta', 'MetaLeft', { metaKey: true }))).toBeNull();
  expect(shortcutKeys(down('Shift', 'ShiftLeft', { shiftKey: true }))).toBeNull();
  expect(shortcutKeys(down('k', 'KeyK', { metaKey: true, repeat: true }))).toBeNull();
  expect(shortcutKeys(down('Process', ''))).toBeNull();
});

test('keycaps show for their duration, count repeated presses, and a new Shortcut replaces the one showing', () => {
  const k = ['Meta', 'K'], z = ['Meta', 'Z'];
  expect(keycapShows([{ t: 1, keys: k }, { t: 4, keys: k }], 1.5).map(show => [show.t, show.end])).toEqual([[1, 2.5], [4, 5.5]]);
  const repeats = keycapShows([{ t: 1, keys: z }, { t: 1.4, keys: z }, { t: 1.8, keys: z }], 1.5);
  expect(repeats).toEqual([{ t: 1, end: 3.3, keys: z, presses: [1, 1.4, 1.8], replacing: false, replaced: false }]);
  const swapped = keycapShows([{ t: 1, keys: k }, { t: 1.5, keys: z }], 1.5);
  expect(swapped.map(({ t, end, replacing, replaced }) => ({ t, end, replacing, replaced }))).toEqual([
    { t: 1, end: 1.5, replacing: false, replaced: true }, { t: 1.5, end: 3, replacing: true, replaced: false },
  ]);

  const track = keycapTrack([{ t: 1, keys: z }, { t: 1.4, keys: z }, { t: 3, keys: k }, { t: 3.5, keys: ['Escape'] }], { duration: 1.5, singleKeys: true });
  expect(track.at(0.9)).toBeNull();
  // Easing in, it fades up and pops into place: it grows from 0.85, a little past its size, and settles.
  expect(track.at(1)).toMatchObject({ opacity: 0, scale: 0.85 });
  expect(track.at(1.06)).toMatchObject({ index: 0, keys: z, count: 1, opacity: expect.closeTo(0.5, 6) });
  expect(track.at(1.06).scale).toBeGreaterThan(0.85);
  expect(track.at(1.1).scale).toBeGreaterThan(1);
  expect(track.at(1.1).scale).toBeLessThan(1.02);
  expect(track.at(1.2)).toEqual({ index: 0, keys: z, count: 1, opacity: 1, scale: 1 });
  expect(track.at(1.5)).toMatchObject({ count: 2, opacity: 1 });
  // It fades out over the end of its duration, from the last press.
  expect(track.at(2.775).opacity).toBeCloseTo(0.5);
  expect(track.at(2.95)).toBeNull();
  // A replacement appears at once, without fading the one before out.
  expect(track.at(3.49)).toMatchObject({ index: 1, opacity: 1 });
  expect(track.at(3.5)).toEqual({ index: 2, keys: ['Escape'], count: 1, opacity: 1, scale: 1 });
  expect(track.at(5.1)).toBeNull();
  expect(keycapTrack([{ t: 1, keys: k }], false).at(1.2)).toBeNull();
  expect(keycapTrack([{ t: 1, keys: k }], {}).at(2.4)).not.toBeNull();
});

test('keycaps show a key pressed alone unless singleKeys is false, and a Shortcut\'s own show overrides it', () => {
  const shortcuts = [{ t: 1, keys: ['Meta', 'K'] }, { t: 3, keys: ['Escape'] }, { t: 5, keys: ['Shift', 'Tab'] }];
  expect(DEFAULT_STYLE.keycaps.singleKeys).toBe(true);
  expect(keycapTrack(shortcuts, DEFAULT_STYLE.keycaps).at(3.2)).toMatchObject({ keys: ['Escape'] });
  const hiding = keycapTrack(shortcuts, { ...DEFAULT_STYLE.keycaps, singleKeys: false });
  expect(hiding.shows.map(show => show.keys)).toEqual([['Meta', 'K'], ['Shift', 'Tab']]);
  expect(hiding.at(3.2)).toBeNull();
  // One Shortcut shown while single keys are hidden, and one hidden while they show.
  const own = [{ t: 1, keys: ['Meta', 'K'], show: false }, { t: 3, keys: ['Escape'], show: true }, { t: 5, keys: ['Enter'] }];
  expect(keycapTrack(own, { ...DEFAULT_STYLE.keycaps, singleKeys: false }).shows.map(show => show.keys)).toEqual([['Escape']]);
  expect(keycapTrack(own, DEFAULT_STYLE.keycaps).shows.map(show => show.keys)).toEqual([['Escape'], ['Enter']]);
});

test('a Shortcut\'s name shows with its keycaps, and presses count up only under the same name', () => {
  const k = ['Meta', 'K'];
  const shows = keycapShows([{ t: 1, keys: k, name: 'Search' }, { t: 1.5, keys: k, name: 'Search' }, { t: 2, keys: k }], 1.5);
  expect(shows.map(({ t, name, presses }) => ({ t, name, presses }))).toEqual([{ t: 1, name: 'Search', presses: [1, 1.5] }, { t: 2, name: undefined, presses: [2] }]);
  expect(keycapTrack([{ t: 1, keys: k, name: 'Search' }], DEFAULT_STYLE.keycaps).at(1.2)).toMatchObject({ keys: k, name: 'Search' });
  // The built-in draws it on a cap of its own after the keys, the whole row still at the right.
  const frame = { width: 1920, height: 1080, window: { x: 0, y: 0, width: 1920, height: 1000 }, count: 1, params: {} };
  const plain = drawnBoxes(drawKeycaps, { ...frame, keys: k }), named = drawnBoxes(drawKeycaps, { ...frame, keys: k, name: 'Search' });
  expect(named).toHaveLength(3);
  expect(named[2].x).toBeGreaterThan(named[1].x + named[1].w);
  expect(named[2].x + named[2].w).toBeCloseTo(1920 - 56, 6);
  expect(named[0].x).toBeLessThan(plain[0].x);
});

test('the first Edit shows the Shortcuts the Timeline recorded, and a Look keeps the keycap styling but not them', () => {
  const timeline = { events: [{ type: 'click', t: 1, x: 0, y: 0, box }, { type: 'shortcut', t: 2, keys: ['Meta', 'K'] }, { type: 'type', t: 2, end: 2, box }] };
  const edit = createEdit(scenarioSchema.parse({ name: 'demo', url: 'https://example.com', keycaps: { symbols: false } }), timeline, []);
  expect(edit.shortcuts).toEqual([{ t: 2, keys: ['Meta', 'K'] }]);
  expect(edit.keycaps).toEqual({ draw: 'keycaps', duration: 1.5, singleKeys: true, symbols: false });
  const named = createEdit(scenarioSchema.parse({ name: 'demo', url: 'https://example.com' }), { events: [{ type: 'shortcut', t: 2, keys: ['Meta', 'K'], name: 'Search' }] }, []);
  expect(named.shortcuts).toEqual([{ t: 2, keys: ['Meta', 'K'], name: 'Search' }]);
  expect(withDefaults({}).shortcuts).toEqual([]);
  const look = lookFromEdit(edit);
  expect(look).not.toHaveProperty('shortcuts');
  expect(look.keycaps).toEqual(edit.keycaps);
  expect(applyLook(edit, { keycaps: false })).toMatchObject({ keycaps: false, shortcuts: edit.shortcuts });
  const { edit: served } = forRender(edit, '/take');
  expect(served.keycaps).toMatchObject({ kind: 'draw', ref: 'keycaps', symbols: false, fontSize: 34, duration: 1.5, url: expect.stringMatching(/^\/files\//) });
});

/** A move sampled the way the Director plays it: one point per frame at 60 fps. */
function sampled(from, to, opts) {
  const path = reach(from, to, { rand: random(1), ...opts }), frames = Math.max(1, Math.round(path.duration * 60 / 1000));
  const points = Array.from({ length: frames + 1 }, (_, i) => path.at(i / frames));
  const speeds = points.slice(1).map((p, i) => Math.hypot(p.x - points[i].x, p.y - points[i].y) * 60);
  return { duration: path.duration, points, speeds, peak: Math.max(...speeds) };
}

test('moves take longer the farther and smaller the target, slower while dragging, scaled by speed', () => {
  expect(reachMs(0)).toBe(0);
  expect(reachMs(100, 40)).toBeLessThan(reachMs(400, 40));
  expect(reachMs(400, 40)).toBeLessThan(reachMs(400, 10));
  expect(reachMs(400, 40, { drag: true })).toBeGreaterThan(reachMs(400, 40));
  expect(reachMs(400, 40, { speed: 2 })).toBeCloseTo(reachMs(400, 40) / 2);
  for (const [distance, size] of [[60, 80], [300, 32], [1058, 32], [1600, 24]]) {
    const ms = reachMs(distance, size);
    expect(ms).toBeGreaterThan(250);
    expect(ms).toBeLessThan(1600);
  }
});

test('a scroll takes longer the farther it goes, quickly at first for a long one, scaled by speed', () => {
  expect(scrollMs(0)).toBe(0);
  expect(scrollMs(300)).toBeLessThan(scrollMs(1200));
  expect(scrollMs(1200, { speed: 2 })).toBeCloseTo(scrollMs(1200) / 2);
  for (const distance of [200, 800, 3000, 8000]) {
    const ms = scrollMs(distance);
    expect(ms).toBeGreaterThan(400);
    expect(ms).toBeLessThan(3000);
    // Never faster on average than a quick flick of a wheel or trackpad.
    expect(distance / ms * 1000).toBeLessThanOrEqual(3000 + 1e-9);
  }
});

test('a move peaks at a human speed early, settles long into its target and arcs slightly', () => {
  const from = { x: 100, y: 800 }, to = { x: 1158, y: 800 };
  const move = sampled(from, to, { size: 32 });
  expect(move.peak).toBeLessThan(2000);
  expect(move.peak).toBeGreaterThan(1000);
  const peakAt = move.speeds.indexOf(move.peak) / move.speeds.length;
  expect(peakAt).toBeGreaterThan(0.2);
  expect(peakAt).toBeLessThan(0.45);
  expect(move.points.at(-1)).toEqual(to);
  const sideways = Math.max(...move.points.map(p => Math.abs(p.y - 800)));
  expect(sideways).toBeGreaterThan(10);
  expect(sideways).toBeLessThanOrEqual(80);
  const across = sampled({ x: 0, y: 0 }, { x: 1440, y: 900 }, { size: 24 });
  expect(across.peak).toBeLessThan(2000);
  expect(sampled(from, to, { size: 32, duration: 450 }).duration).toBe(450);
});

test('the same seed moves the same way; another seed moves differently', () => {
  const run = seed => { const rand = random(seed); return [reach({ x: 0, y: 0 }, { x: 500, y: 300 }, { rand }).at(0.5), landing({ x: 0, y: 0, width: 100, height: 40 }, rand), typingDelays('hello', 70, rand)]; };
  expect(run(1)).toEqual(run(1));
  expect(run(2)).not.toEqual(run(1));
});

test('a click lands a little off the center of its box, at most 8 px however large the box', () => {
  const rand = random(3), box = { x: 10, y: 20, width: 1000, height: 30 };
  const points = Array.from({ length: 200 }, () => landing(box, rand));
  for (const p of points) {
    expect(Math.abs(p.x - 510)).toBeLessThanOrEqual(8);
    expect(Math.abs(p.y - 35)).toBeLessThanOrEqual(4.5);
  }
  expect(points.some(p => p.x !== 510)).toBe(true);
});

test('a click holds the button about a tenth of a second, unevenly, scaled by speed', () => {
  const rand = random(5), holds = Array.from({ length: 100 }, () => pauseMs('press', 1, rand));
  expect(Math.min(...holds)).toBeGreaterThanOrEqual(75);
  expect(Math.max(...holds)).toBeLessThanOrEqual(125);
  expect(new Set(holds.map(Math.round)).size).toBeGreaterThan(10);
  expect(pauseMs('press', 2, random(5))).toBeCloseTo(pauseMs('press', 1, random(5)) / 2);
});

test('typing is uneven, pauses longer after a word, and keeps its average pace', () => {
  const text = 'ada lovelace wrote the first program', delays = typingDelays(text, 70, random(1));
  expect(delays).toHaveLength(text.length);
  expect(delays.reduce((sum, d) => sum + d, 0) / delays.length).toBeCloseTo(70);
  expect(new Set(delays.map(Math.round)).size).toBeGreaterThan(5);
  const mean = list => list.reduce((sum, d) => sum + d, 0) / list.length;
  const afterSpace = delays.filter((_, i) => text[i] === ' '), others = delays.filter((_, i) => text[i] !== ' ');
  expect(mean(afterSpace)).toBeGreaterThan(mean(others));
});

test('the skill launcher pins the version being released', () => {
  const launcher = readFileSync(new URL('../skills/cuetake/scripts/cuetake', import.meta.url), 'utf8');
  expect(launcher).toContain(`cuetake@${pkg.version}`);
});

const pageViewport = { width: 1440, height: 900 };
const framed = (frame = {}, output = {}) => ({ output: { width: 3840, height: 2160, ...output }, frame: { padding: 0.08, radius: 12, ...frame } });

test('Previews scale the output to a short side, keeping its proportions and even sizes', () => {
  expect(atShortSide(framed(), 1080).output).toMatchObject({ width: 1920, height: 1080 });
  expect(atShortSide(framed({}, { width: 1080, height: 1350 }), 1080).output).toMatchObject({ width: 1080, height: 1350 });
  expect(atShortSide(framed({}, { width: 2160, height: 3841 }), 1080).output).toMatchObject({ width: 1080, height: 1920 });
});

test('the window sits centered inside the padding with its chrome above the page', () => {
  const stage = layout(framed(), pageViewport, 44);
  const pad = 2160 * 0.08;
  expect(stage.window.y).toBeGreaterThanOrEqual(pad - 0.001);
  expect(stage.window.x + stage.window.w / 2).toBeCloseTo(1920, 6);
  expect(stage.chrome).toBeCloseTo(44 * stage.scale, 6);
  expect(stage.page.y).toBeCloseTo(stage.window.y + stage.chrome, 6);
  expect(stage.page.w / stage.page.h).toBeCloseTo(1440 / 900, 6);
  expect(stage.radius).toBe(24);
  // Padding per side, as [top, right, bottom, left]: the window shifts away from the larger side.
  const shifted = layout(framed({ padding: [0.05, 0.05, 0.05, 0.3] }), pageViewport);
  expect(shifted.window.x).toBeGreaterThan(0.3 * 2160 - 0.001);
  // Without padding or chrome at the viewport's own proportions, the page fills the output.
  expect(layout(framed({ padding: 0 }, { width: 2880, height: 1800 }), pageViewport).page).toEqual({ x: 0, y: 0, w: 2880, h: 1800 });
});

// The Looks for a vertical feed: their Final in output pixels, and where the window's top sits and how far
// down the feed's own interface leaves the Final clear, in 1080p pixels.
const feedLooks = [
  { name: 'vertical', width: 1800, height: 3900, top: 570, clear: 1708 },
  { name: 'vertical-3x4', width: 2160, height: 2880, top: 320, clear: 1360 },
];

test.each(feedLooks)('under the $name Look the window sits $top down the frame, across its width, or as large as fits and centered', async ({ name, width, height, top }) => {
  const { look } = await loadLook(name);
  const edit = withDefaults(look), unit = width / 1080;
  expect(look.output).toEqual({ width, height });
  // A page at the Look's viewport with the browser chrome, and an App window without it, are width-limited.
  for (const chrome of [44, 0]) {
    const { window } = layout(edit, look.viewport, chrome);
    expect(window.y).toBeCloseTo(top * unit, 6);
    expect(window.x).toBeCloseTo(0.03 * width, 6);
    expect(window.w).toBeCloseTo(width * 0.94, 6);
  }
  // A tall portrait App window is height-limited: still at the top, centered across the width.
  const tall = layout(edit, { width: 230, height: 900 }).window;
  expect(tall.y).toBeCloseTo(top * unit, 6);
  expect(tall.y + tall.h).toBeLessThanOrEqual(height);
  expect(tall.w).toBeLessThan(width * 0.94);
  expect(tall.x + tall.w / 2).toBeCloseTo(width / 2, 6);
});

test('under the vertical Looks the camera zooms up to 5 inside the window\'s box; under the default styling to 3 across the Final', async () => {
  for (const name of ['vertical', 'vertical-3x4']) expect(withDefaults((await loadLook(name)).look).camera.maxZoom).toBe(5);
  const { look } = await loadLook('vertical');
  const vertical = withDefaults(look), button = { x: 600, y: 300, width: 80, height: 32 };
  const stage = layout(vertical, look.viewport, 44);
  expect(stage.zoomBox).toEqual(stage.window);
  expect(fitZoom(button, cameraStage(stage), vertical.camera)).toBe(5);
  const plain = withDefaults({});
  expect(layout(plain, pageViewport, 44).zoomBox).toEqual({ x: 0, y: 0, w: 3840, h: 2160 });
  expect(fitZoom(button, cameraStage(layout(plain, pageViewport, 44)), plain.camera)).toBe(3);
});

test('a cue moves to the top when a target the camera frames while it shows lands under it, and not at the top', () => {
  const stage = layout(framed({ padding: 0.03 }), pageViewport), box = zoomArea(stage);
  const wide = viewAt(720, 450, 1, cameraStage(stage)), zoomedTop = viewAt(360, 225, 2, cameraStage(stage));
  const camera = crop => ({ stage, cropAt: () => crop, fps: 60 });
  // The Subtitles cover the bottom 300 output pixels; the cue shows from 2 s to 4 s.
  const area = [0, 1860, 3840, 300], cue = { start: 2, end: 4 };
  const at = (y, start = 2.4, end = 4.5) => ({ box: { x: 700, y, width: 40, height: 30 }, start, end });
  expect(cueOnTop(cue, [at(860)], area, camera(wide))).toBe(true);
  expect(cueOnTop(cue, [at(20)], area, camera(wide))).toBe(false);
  // A target counts only while the camera frames it, which may start before the cue or end after it.
  expect(cueOnTop(cue, [at(860, 3.9, 6)], area, camera(wide))).toBe(true);
  expect(cueOnTop(cue, [at(860, -0.4, 1.7)], area, camera(wide))).toBe(false);
  expect(cueOnTop(cue, [at(860, -0.6, 2.5)], area, camera(wide))).toBe(true);
  // Where the target lands depends on the camera: zoomed on the top of the page, its middle reaches the bottom.
  expect(cueOnTop(cue, [at(430)], area, camera(wide))).toBe(false);
  expect(cueOnTop(cue, [at(430)], area, camera(zoomedTop))).toBe(true);
  // Moving up must uncover it: not when a target shows at the top too. A box taller than the view is covered
  // either way, so it neither moves the cue nor holds it, while the point a click lands on can.
  const huge = { box: { x: 0, y: -900, width: 1440, height: 2700 }, start: 2.4, end: 4.5 }, point = { box: { x: 700, y: 880, width: 0, height: 0 }, start: 2.4, end: 4.5 };
  expect(cueOnTop(cue, [at(860), at(5)], area, camera(wide))).toBe(false);
  expect(cueOnTop(cue, [huge], area, camera(wide))).toBe(false);
  expect(cueOnTop(cue, [huge, point], area, camera(wide))).toBe(true);
});

/** The rounded boxes built-in screen drawing code draws (a Subtitle band, each keycap), in 1080p pixels. */
function drawnBoxes(draw, what) {
  const boxes = [], noop = () => {};
  draw({ measureText: text => ({ width: 20 * text.length }), createLinearGradient: () => ({ addColorStop: noop }), beginPath: noop, fill: noop, stroke: noop, fillText: noop, strokeText: noop, roundRect: (x, y, w, h) => boxes.push({ x, y, w, h }) }, { files: {}, ...what });
  return boxes;
}

test.each(feedLooks)('under the $name Look the Subtitles sit 40 below the window, and keycaps centered below them, all above $clear', async ({ name, width, height, top, clear }) => {
  const { look } = await loadLook(name);
  const { edit } = forRender(withDefaults(look), tmpdir()), frame = { width: 1080, height: height * 1080 / width };
  // A page with the browser chrome, and a tall portrait App window the window shrinks to fit.
  const page = windowBox(layout(edit, look.viewport, 44)), tall = windowBox(layout(edit, { width: 230, height: 900 }));
  expect(page.x).toBeCloseTo(32.4, 6); expect(page.y).toBeCloseTo(top, 6);
  expect(page.width).toBeCloseTo(1015.2, 6); expect(page.height).toBeCloseTo(1015.2 * 1004 / 1280, 6);
  for (const window of [page, tall]) {
    const [band] = drawnBoxes(drawSubtitles, { ...frame, window, rows: ['Open the editor.'], params: { ...edit.subtitles, band: '#000000' } });
    expect(band.y).toBeCloseTo(window.y + window.height + 40, 6);
    expect(band.h).toBeCloseTo(52 * 1.3 + 2 * 14, 6);
    const caps = drawnBoxes(drawKeycaps, { ...frame, window, keys: ['Meta', 'Shift', 'K'], count: 1, params: edit.keycaps });
    const left = Math.min(...caps.map(c => c.x)), right = Math.max(...caps.map(c => c.x + c.w));
    expect((left + right) / 2).toBeCloseTo(540, 6);
    expect(Math.min(...caps.map(c => c.y))).toBeGreaterThan(band.y + band.h);
    // Keycaps pop up about their middle, at most 2% past their size.
    expect(Math.max(...caps.map(c => c.y + c.h)) + 0.01 * caps[0].h).toBeLessThanOrEqual(clear);
  }
});

test('under the default styling the keycaps sit at the top right of the Final, clear of the Subtitles at its bottom', () => {
  const { edit } = forRender(withDefaults({}), tmpdir()), frame = { width: 1920, height: 1080 };
  const window = windowBox(layout(edit, pageViewport, 44));
  const [band] = drawnBoxes(drawSubtitles, { ...frame, window, rows: ['Open the editor.'], params: { ...edit.subtitles, band: '#000000' } });
  expect(band.y + band.h).toBeCloseTo(1080 - 40, 6);
  const caps = drawnBoxes(drawKeycaps, { ...frame, window, keys: ['Meta', 'K'], count: 1, params: edit.keycaps });
  expect(Math.min(...caps.map(c => c.y))).toBeCloseTo(56, 6);
  expect(Math.max(...caps.map(c => c.x + c.w))).toBeCloseTo(1920 - 56, 6);
  expect(Math.max(...caps.map(c => c.y + c.h))).toBeLessThan(band.y);
  // `align: 'center'` centers them across the Final.
  const centered = drawnBoxes(drawKeycaps, { ...frame, window, keys: ['Meta', 'K'], count: 1, params: { ...edit.keycaps, align: 'center' } });
  expect((Math.min(...centered.map(c => c.x)) + Math.max(...centered.map(c => c.x + c.w))) / 2).toBeCloseTo(960, 6);
});

test('the built-in keycaps are white with dark type over a light Final and dark with white type over a dark one', () => {
  /** The colors each cap's face is filled with and its type drawn in. */
  const colors = what => {
    const faces = [], types = [], noop = () => {};
    const ctx = {
      measureText: text => ({ width: 20 * text.length }), beginPath: noop, roundRect: noop, stroke: noop, strokeText: noop,
      createLinearGradient: () => { const stops = []; return { stops, addColorStop: (at, color) => stops.push(color) }; },
      fill() { faces.push(this.fillStyle.stops?.[0] ?? this.fillStyle); }, fillText() { types.push(this.fillStyle); },
    };
    drawKeycaps(ctx, { width: 1920, height: 1080, window: { x: 0, y: 0, width: 1920, height: 1000 }, keys: ['Meta', 'K'], count: 1, files: {}, ...what });
    return { faces, types };
  };
  const light = colors({ backdrop: 0.8, params: {} }), dark = colors({ backdrop: 0.2, params: {} });
  const luma = hex => [1, 3, 5].reduce((sum, i, j) => sum + [0.2126, 0.7152, 0.0722][j] * parseInt(hex.slice(i, i + 2), 16), 0) / 255;
  for (const face of light.faces) expect(luma(face)).toBeGreaterThan(0.9);
  for (const type of light.types) expect(luma(type)).toBeLessThan(0.2);
  for (const face of dark.faces) expect(luma(face)).toBeLessThan(0.2);
  for (const type of dark.types) expect(luma(type)).toBeGreaterThan(0.9);
  // A theme fixes one whatever the backdrop; `cap` and `color` replace its face and type.
  expect(colors({ backdrop: 0.8, params: { theme: 'dark' } })).toEqual(dark);
  expect(colors({ backdrop: 0.2, params: { theme: 'auto', cap: '#ff0000', color: '#00ff00' } })).toEqual({ faces: ['#ff0000', '#ff0000'], types: ['#00ff00', '#00ff00'] });
});

test('a cue placed outside the window covers no target, so it stays put while the camera zooms', async () => {
  const { look } = await loadLook('vertical');
  const viewport = look.viewport, stage = layout(withDefaults(look), viewport, 44), box = zoomArea(stage);
  const camera = crop => ({ stage, cropAt: () => crop, fps: 60 });
  const cue = { start: 2, end: 4 }, field = { box: { x: 100, y: 920, width: 200, height: 40 }, start: 2.4, end: 4.5 };
  // Zoomed on the bottom left of the page, the field shows where the Subtitles sit below the window.
  const zoomed = viewAt(320, 720, 2, cameraStage(stage));
  const below = [0, stage.window.y + stage.window.h + 80, 2160, 200], over = [0, stage.window.y + stage.window.h - 100, 2160, 200];
  expect(cueOnTop(cue, [field], over, camera(zoomed))).toBe(true);
  expect(cueOnTop(cue, [field], below, camera(zoomed))).toBe(false);
  expect(cueOnTop(cue, [field], below, camera(viewAt(640, 480, 1, cameraStage(stage))))).toBe(false);
});

test('at zoom 1 the camera shows the whole stage; zoomed views stay inside it', () => {
  const stage = layout(framed(), pageViewport, 44), box = zoomArea(stage);
  // The zoom box is the whole Final in the page's CSS pixels: with the chrome and padding beside the page.
  expect(box.y).toBeCloseTo(-stage.page.y / stage.scale, 6); expect(box.width).toBeCloseTo(3840 / stage.scale, 6);
  const wide = cameraView(viewAt(720, 450, 1, cameraStage(stage)), stage);
  expect(wide.x).toBeCloseTo(1920, 6); expect(wide.y).toBeCloseTo(1080, 6); expect(wide.zoom).toBeCloseTo(1, 9);
  // Zoomed on the page's top left corner, the window fills the View: its left edge on the Final's, the chrome at the top.
  const zoomed = viewAt(20, 20, 2, cameraStage(stage)), corner = cameraView(zoomed, stage);
  expect(corner.zoom).toBeCloseTo(2, 9);
  expect(zoomed.x).toBeCloseTo(0, 6); expect(zoomed.y).toBeCloseTo(-44, 6);
  expect(onScreen([stage.window.x, stage.window.y], corner, stage)).toEqual([expect.closeTo(0, 6), expect.closeTo(0, 6)]);
});

test('heading back wide, the camera eases its center and zoom together, so the page never slides into place at the end', () => {
  // With the chrome above the page, the page's middle sits below the Final's: the wide shot is centered on the Final's.
  const stage = layout(framed(), pageViewport, 44), zoomBox = zoomArea(stage), fps = 60;
  const track = filmed([], { focus: [{ t: 1, until: 2.5, box: { x: 680, y: 430, width: 80, height: 40 }, zoom: 2, tab: 0 }], camera, duration: 8, stage: cameraStage(stage) }).crops;
  const views = track.map(crop => cameraView(crop, stage)), held = views[Math.round(2.4 * fps)], end = views.at(-1);
  expect(held.zoom).toBeCloseTo(2, 3);
  expect(end.y).toBeCloseTo(1080, 3); expect(end.zoom).toBeCloseTo(1, 4);
  // From the hold to the wide shot, the view's center has come as far of its way as its log-zoom at every frame.
  const leaving = views.slice(Math.round(2.4 * fps)).filter(view => view.zoom < held.zoom - 1e-3 && view.zoom > 1 + 1e-4);
  expect(leaving.length).toBeGreaterThan(20);
  for (const view of leaving) expect((view.y - end.y) / (held.y - end.y)).toBeCloseTo(Math.log(view.zoom) / Math.log(held.zoom), 3);
  // And it never shows past the Final's edges on the way.
  for (const crop of track) {
    expect(crop.y).toBeGreaterThanOrEqual(zoomBox.y - 1e-6);
    expect(crop.y + crop.h).toBeLessThanOrEqual(zoomBox.y + zoomBox.height + 1e-6);
  }
});

// The default Look: a 1440×900 page below its 44 px chrome, inside the Final's padding, so the View at
// zoom 1, the whole Final, is larger than the page: about 1785×1004 of its CSS px.
const defaultBounds = () => cameraStage(layout(withDefaults({}), pageViewport, 44));
const restingAt = (track, t, fps = 60) => track[Math.round(t * fps)];

test('a shot fills the View with its padding, though the View is larger than the page', () => {
  const { camera } = withDefaults({}), shot = { t: 1, box: { x: 420, y: 300, width: 600, height: 300 }, until: 6, tab: 0 };
  const crop = filmed([], { focus: [shot], duration: 8, stage: defaultBounds() }).crop(4);
  const { box } = shot, gaps = [box.x - crop.x, crop.x + crop.w - box.x - box.width, box.y - crop.y, crop.y + crop.h - box.y - box.height];
  // Along its tighter side the box comes `padding` from the View's edges; along the other, farther.
  expect(Math.min(...gaps)).toBeCloseTo(camera.padding, 1);
  for (const gap of gaps) expect(gap).toBeGreaterThan(camera.padding - 0.1);
});

test('near the page\'s edges the window fills the View: no Background shows beside it, the chrome above it does', () => {
  const { camera } = withDefaults({}), bounds = defaultBounds();
  const at = (box, zoom) => filmed([], { focus: [{ t: 1, until: 5, box, zoom, tab: 0 }], duration: 8, stage: bounds }).crop(2.4);
  const topLeft = at({ x: 20, y: 10, width: 100, height: 40 }, 2);
  expect(topLeft.x).toBeCloseTo(0, 3); expect(topLeft.y).toBeCloseTo(-44, 3);
  const bottomRight = at({ x: 1320, y: 850, width: 100, height: 40 }, 2);
  expect(bottomRight.x + bottomRight.w).toBeCloseTo(1440, 3); expect(bottomRight.y + bottomRight.h).toBeCloseTo(900, 3);
  // Barely zoomed, the View is wider than the window: it shows the whole window across and as little beside it as it can.
  const low = at({ x: 20, y: 10, width: 100, height: 40 }, 1.21);
  expect(low.w).toBeGreaterThan(1440);
  expect(low.x + low.w).toBeCloseTo(1440, 3); expect(low.y).toBeCloseTo(-44, 3);
});

test('a click more than farPan Views away is reached through the wide shot, measured in Views at the zoom', () => {
  const stage = defaultBounds(), box = (x, y) => ({ x, y, width: 40, height: 40 }), textAt = zoom => 40 / (zoom * stage.textScale);
  expect(withDefaults({}).camera.farPan).toBe(1);
  const wide = (zoom, to, camera = {}) => { const next = clickOn(to, 4, textAt(zoom)); return filmed([clickOn(box(200, 200), 2, textAt(zoom)), next], { stage, camera }).move(next).wide; };
  // At zoom 3 the View is about 595 by 335 px: 490 px across is near; 1100 across slides it about 850 px,
  // kept to the window, more than a View.
  expect(wide(3, box(690, 200))).toBe(false);
  expect(wide(3, box(1300, 600))).toBe(true);
  // 650 px down slides a View 1190 by 669 px at zoom 1.5 about 275 px: near, unless farPan is under 0.4.
  // At zoom 2 the View is half the window: nothing on it is far.
  expect(wide(1.5, box(200, 850))).toBe(false);
  expect(wide(1.5, box(200, 850), { farPan: 0.3 })).toBe(true);
  expect(wide(3, box(200, 850))).toBe(true);
  expect(wide(2, box(1300, 600))).toBe(false);
});

test('leaving a shot, a near target pans there, a far one goes through the wide shot', () => {
  const stage = defaultBounds(), box = (x, y) => ({ x, y, width: 40, height: 40 });
  const shot = { t: 1, until: 3, box: box(200, 200), zoom: 3, tab: 0 };
  const from = to => { const next = { ...clickOn(to, 4, 40 / (3 * stage.textScale)), setOff: 3 }; return filmed([next], { stage, focus: [shot] }).move(next).wide; };
  expect(from(box(800, 200))).toBe(false);
  expect(from(box(1300, 700))).toBe(true);
});

test('a Dialog a click brings up is framed whole once the click is seen whole: the camera only eases out for it, never in', () => {
  const stage = defaultBounds(), { camera } = withDefaults({}), fit = { x: 480, y: 220, width: 480, height: 365 };
  const click = clickOn({ x: 1200, y: 100, width: 120, height: 40 }, 2, 40 / (3 * stage.textScale));
  const take = dialog => filmed([click, { type: 'dialog', t: 2.1, box: dialog, tab: 0 }], { stage });
  // The click holds the camera until it is seen whole; then the Dialog takes it, at the zoom that fits it with padding.
  const whole = take(fit);
  expect(whole.zoom(2.39)).toBeCloseTo(3, 1);
  expect(whole.final.plan.rests.find(rest => rest.from > 2).from).toBeCloseTo(2.1 + PRESS_OUT, 6);
  expect(whole.zoom(3.6)).toBeCloseTo(Math.min(stage.zoomBox.width / (480 + 2 * camera.padding), stage.zoomBox.height / (365 + 2 * camera.padding)), 2);
  // The View rests on the whole Dialog, with padding.
  const crop = whole.crop(3.6);
  expect(crop.x).toBeLessThanOrEqual(fit.x - camera.padding + 1);
  expect(crop.y).toBeLessThanOrEqual(fit.y - camera.padding + 1);
  expect(crop.x + crop.w).toBeGreaterThanOrEqual(fit.x + fit.width + camera.padding - 1);
  expect(crop.y + crop.h).toBeGreaterThanOrEqual(fit.y + fit.height + camera.padding - 1);
  // A small Dialog the click's View shows keeps its zoom; one that comes while the camera is wide keeps it wide.
  expect(take({ x: 1150, y: 160, width: 200, height: 120 }).zoom(3.1)).toBeCloseTo(3, 1);
  for (let t = 0; t < 6; t += 0.25) expect(filmed([{ type: 'dialog', t: 2.1, box: fit, tab: 0 }], { stage }).zoom(t)).toBeCloseTo(1, 3);
  // A small Dialog away from a click read at 2.5 is framed no further in than 2.5, though 3 would fit it.
  const read = clickOn({ x: 180, y: 200, width: 80, height: 30 }, 2, 40 / (2.5 * stage.textScale)), small = { x: 900, y: 500, width: 300, height: 200 };
  const away = filmed([read, { type: 'dialog', t: 2.1, box: small, tab: 0 }], { stage });
  for (let t = 3.5; t < 6; t += 0.25) expect(away.zoom(t)).toBeLessThan(2.55);
  // One that shows long after the click, once nothing is read, comes over the wide shot and stays wide.
  const later = filmed([read, { type: 'dialog', t: 10, box: small, tab: 0 }], { stage });
  for (let t = 10; t < 14; t += 0.25) expect(later.zoom(t)).toBeCloseTo(1, 3);
});

test('the camera rests on a Dialog dialogRest before the next action zooms in, and stays where it is as the Dialog closes', () => {
  const stage = defaultBounds(), { camera } = withDefaults({}), sheet = { x: 480, y: 220, width: 480, height: 365 };
  expect(camera.dialogRest).toBe(0.8);
  const textAt = zoom => 40 / (zoom * stage.textScale);
  const button = clickOn({ x: 1200, y: 100, width: 120, height: 40 }, 2, textAt(3)), opened = { type: 'dialog', t: 2.1, end: 9.2, box: sheet, tab: 0 };
  // Capture comes back for the field only once the camera has eased out to the Dialog and rested dialogRest there.
  const shown = 2.1 + PRESS_OUT, free = filmed([button, { ...opened, end: undefined }], { stage }).freeAt();
  expect(free).toBeGreaterThan(shown + camera.dialogRest + 0.3);
  expect(free).toBeLessThan(shown + settleSeconds(camera) + camera.dialogRest + 1e-6);
  const field = { type: 'type', t: free + camera.lead, end: free + 2, box: { x: 520, y: 300, width: 400, height: 40 }, fontSize: textAt(2.5), tab: 0 };
  const create = { type: 'click', t: 9, end: 9.1, x: 870, y: 560, box: { x: 800, y: 540, width: 140, height: 40 }, fontSize: textAt(2.5), setOff: 8.5, tab: 0 };
  const take = filmed([button, opened, field, create, clickOn({ x: 700, y: 500, width: 100, height: 40 }, 12, textAt(2.5))], { stage, duration: 30 });
  for (let t = shown + 1; t < free; t += 0.05) {
    const crop = take.crop(t);
    expect([crop.x <= sheet.x, crop.y <= sheet.y, crop.x + crop.w >= sheet.x + sheet.width, crop.y + crop.h >= sheet.y + sheet.height]).toEqual([true, true, true, true]);
  }
  expect(take.zoom(field.t)).toBeGreaterThan(2.4);
  // The click that closes it is seen whole, and the camera stays zoomed for the click near it after.
  for (let t = 9; t <= 12.5; t += 0.05) expect(take.zoom(t)).toBeGreaterThan(2.4);
});

test('a Dialog takes at most two moves: once to show it whole, once more in where what is used in it does not read there', () => {
  const stage = defaultBounds(), { camera } = withDefaults({}), sheet = { x: 480, y: 220, width: 480, height: 365 };
  const textAt = zoom => 40 / (zoom * stage.textScale), whole = fitZoom(sheet, stage, camera);
  const button = clickOn({ x: 1200, y: 100, width: 120, height: 40 }, 2, textAt(3)), shown = 2.1 + PRESS_OUT;
  const take = zoom => {
    const free = filmed([button, { type: 'dialog', t: 2.1, box: sheet, tab: 0 }], { stage }).freeAt();
    const name = { type: 'type', t: free + camera.lead, end: free + 1.5, box: { x: 520, y: 260, width: 200, height: 30 }, fontSize: textAt(zoom), tab: 0 };
    const kind = clickOn({ x: 760, y: 420, width: 160, height: 30 }, free + 3, textAt(zoom));
    const save = clickOn({ x: 820, y: 530, width: 100, height: 30 }, free + 5, textAt(zoom));
    return filmed([button, { type: 'dialog', t: 2.1, end: save.t, box: sheet, tab: 0 }, name, kind, save], { stage, duration: 20 });
  };
  const movesWhileShown = film => film.final.plan.rests.filter(rest => rest.from > shown - 1e-6 && rest.from < film.final.dialogs[0].end).length;
  // Fields that read when the sheet shows whole: one move, then the camera stays until the sheet closes.
  const reads = take(whole * 0.9);
  expect(movesWhileShown(reads)).toBe(1);
  for (let t = shown + 1; t < reads.final.dialogs[0].end; t += 0.1) expect(reads.zoom(t)).toBeCloseTo(whole, 1);
  // Fields too small to read there: once in more, on a View that reads them all, and no more while it shows.
  const small = take(3);
  expect(movesWhileShown(small)).toBe(2);
  const inner = small.final.plan.rests.findLast(rest => rest.from < small.final.dialogs[0].end);
  expect(inner.view.zoom).toBeGreaterThan(whole);
  expect(small.report().outAndIn).toBe(0);
});

test('a focus the App moves into a Dialog just after it shows does not cut short the rest on the whole Dialog', () => {
  const stage = defaultBounds(), { camera } = withDefaults({}), sheet = { x: 480, y: 220, width: 480, height: 365 };
  const textAt = zoom => 40 / (zoom * stage.textScale), whole = fitZoom(sheet, stage, camera);
  const button = clickOn({ x: 1200, y: 100, width: 120, height: 40 }, 2, textAt(3)), shown = 2.1 + PRESS_OUT;
  const focused = { type: 'focused', t: 2.2, box: { x: 520, y: 260, width: 200, height: 30 }, fontSize: textAt(3), tab: 0 };
  const take = filmed([button, { type: 'dialog', t: 2.1, end: 9, box: sheet, tab: 0 }, focused, clickOn({ x: 820, y: 530, width: 100, height: 30 }, 9, textAt(2.5))], { stage });
  const rested = take.final.plan.rests.find(rest => rest.from >= shown - 1e-6);
  expect(rested.view.zoom).toBeCloseTo(whole, 2);
  expect(rested.end - rested.start).toBeGreaterThanOrEqual(camera.dialogRest - 1e-6);
  for (let t = rested.start; t < rested.start + camera.dialogRest; t += 0.05) expect(holdsWhole(take.crop(t), sheet)).toBe(true);
});

test('a menu that opens beside a click is read with it, in one View when one reads both', () => {
  const stage = defaultBounds();
  // At zoom 3 the View is about 595 by 335; the menu opens under the button.
  const button = { x: 600, y: 300, width: 120, height: 40 }, menu = { type: 'menu', t: 2.05, box: { x: 600, y: 344, width: 200, height: 220 }, tab: 0 };
  const take = filmed([clickOn(button, 2, 40 / (3 * stage.textScale)), menu], { stage });
  for (const t of [2, 2.5, 2.9]) {
    const crop = take.crop(t);
    expect(take.zoom(t)).toBeCloseTo(3, 1);
    expect([crop.y <= 300, crop.y + crop.h >= 344 + 220]).toEqual([true, true]);
  }
});

test('a pan takes as long as the page slides across the View, not across the page', () => {
  const camera = withDefaults({}).camera, at = (x, zoom) => ({ x, y: 450, z: Math.log(zoom) });
  const wider = moveSeconds(camera, at(500, 2), at(700, 2), defaultBounds());
  const alone = moveSeconds(camera, at(500, 2), at(700, 2), pageBounds(pageViewport));
  // The same 200 px slide is a smaller share of a Final 1785 px wide than of one 1440 wide, so it is quicker.
  expect(wider).toBeLessThan(alone);
});

test('with camera.inWindow the camera zooms inside the window\'s box at zoom 1, never past its edges', () => {
  // A 2160×3840 Final with the window across the width: 1920 wide, 1500 tall with its 100 px chrome, top at 600.
  const edit = { output: { width: 2160, height: 3840 }, frame: { padding: [600 / 2160, 120 / 2160, 0.5, 120 / 2160], align: 'top' }, camera: { inWindow: true } };
  const viewport = { width: 1280, height: 933.3333333333334 }, stage = layout(edit, viewport, 66.66666666666667);
  expect(stage.window).toMatchObject({ x: 120, y: 600, w: 1920 }); expect(stage.window.h).toBeCloseTo(1500, 6);
  const shown = (view, p) => onScreen(p, view, stage);
  const box = zoomArea(stage), crop = (x, y, zoom) => viewAt(x, y, zoom, cameraStage(stage));
  // At zoom 1 it is the whole stage, as without the switch.
  const wide = cameraView(crop(640, viewport.height / 2, 1), stage);
  expect(wide.x).toBeCloseTo(1080, 6); expect(wide.y).toBeCloseTo(1920, 6); expect(wide.zoom).toBeCloseTo(1, 9);
  // At zoom 2 on the middle of the page, the point it centers shows at the window's center, not the Final's.
  const middle = cameraView(crop(640, viewport.height / 2 + 50, 2), stage);
  expect(middle.zoom).toBeCloseTo(2, 9);
  const [cx, cy] = shown(middle, [120 + 640 * 1.5, 700 + (viewport.height / 2 + 50) * 1.5]);
  expect(cx).toBeCloseTo(1080, 6); expect(cy).toBeCloseTo(1350, 6);
  // Zoomed on the page's top left corner, its left edge stays on the box's and part of the chrome above it shows.
  const corner = cameraView(crop(320, viewport.height / 4, 2), stage);
  const [x, y] = shown(corner, [120, 700]);
  expect(x).toBeCloseTo(120, 6); expect(y).toBeGreaterThan(600); expect(y).toBeLessThan(800);
  // Wherever it zooms, the box's corners show points of the window: nothing outside it comes into view.
  const seen = (view, [px, py]) => [(px - 1080) / view.zoom + view.x, (py - 1920) / view.zoom + view.y];
  const far = cameraView(crop(960, viewport.height * 3 / 4, 2), stage);
  for (const view of [middle, corner, far, cameraView(crop(160, viewport.height / 8, 4), stage)]) {
    for (const p of [[120, 600], [2040, 600], [120, 2100], [2040, 2100]]) {
      const [sx, sy] = seen(view, p);
      expect(sx).toBeGreaterThanOrEqual(120 - 1e-6); expect(sx).toBeLessThanOrEqual(2040 + 1e-6);
      expect(sy).toBeGreaterThanOrEqual(600 - 1e-6); expect(sy).toBeLessThanOrEqual(2100 + 1e-6);
    }
  }
  const [fx, fy] = shown(far, [2040, 2100]);
  expect(fx).toBeCloseTo(2040, 6); expect(fy).toBeCloseTo(2100, 6);
});

test('a frame exposes the last `shutter` of its time, and shows one sharp instant on the first frame, with no shutter, or across a cut', () => {
  const half = exposure(1, 30, 0.5);
  expect(half.start).toBeCloseTo(0.98333, 5);
  expect(half.end).toBe(1);
  expect(exposure(0, 30, 0.5)).toBeNull();
  expect(exposure(1, 30, 0)).toBeNull();
  // A cut since the frame before jumps the camera, so nothing is blurred across it.
  expect(exposure(1, 30, 0.5, [0.99])).toBeNull();
  expect(exposure(1, 30, 0.5, [1])).toBeNull();
  expect(exposure(1, 30, 0.5, [0.95, 1.2])).not.toBeNull();
  // A shutter past a whole frame exposes the whole frame; anything that is not a positive number is off.
  expect(exposure(1, 30, 3).start).toBeCloseTo(0.96667, 5);
  expect([3, 0.25, -1, '0.5', undefined].map(shutterOf)).toEqual([1, 0.25, 0, 0, 0]);
});

test('a frame averages one moment per `step` output pixels its content moves, up to 16, ending on its own moment', () => {
  const span = { start: 0.98, end: 1 };
  expect(moments(1, null, 50, 2)).toEqual([1]);
  // Moving less than a step stays one sharp instant.
  expect(moments(1, span, 1.5, 2)).toEqual([1]);
  const four = moments(1, span, 6, 2);
  expect(four).toHaveLength(4);
  [0.98, 0.986667, 0.993333, 1].forEach((t, i) => expect(four[i]).toBeCloseTo(t, 5));
  const fast = moments(1, span, 400, 2);
  expect(fast).toHaveLength(16);
  expect(fast[0]).toBeCloseTo(0.98, 9);
  expect(fast.at(-1)).toBe(1);
});

test('between two frames the camera is part way from one frame\'s crop to the next', () => {
  const crops = [{ x: 0, y: 0, w: 100, h: 50 }, { x: 10, y: 20, w: 80, h: 40 }];
  expect(cropAt(crops, 30, 0)).toEqual(crops[0]);
  expect(cropAt(crops, 30, 1 / 30)).toEqual(crops[1]);
  const between = cropAt(crops, 30, 0.25 / 30);
  [['x', 2.5], ['y', 5], ['w', 95], ['h', 47.5]].forEach(([key, value]) => expect(between[key]).toBeCloseTo(value, 9));
  expect(cropAt(crops, 30, 2)).toEqual(crops[1]);
});

test('the Final blurs motion over half a frame by default; an Edit or Look can change or turn off the shutter', () => {
  expect(withDefaults({}).output.shutter).toBe(0.5);
  expect(withDefaults({ output: { shutter: 0 } }).output).toMatchObject({ shutter: 0, width: 3840, fps: 60 });
  expect(lookFromEdit(withDefaults({ output: { shutter: 0.25 } })).output.shutter).toBe(0.25);
});

test('the brand color comes from the brand hue among neutral pixels, or is a neutral gray', () => {
  const pixels = [];
  for (let i = 0; i < 90; i++) pixels.push(245, 245, 245, 255);
  for (let i = 0; i < 10; i++) pixels.push(79, 70, 229, 255);
  expect(brandHue(pixels)).toBeCloseTo(243, 0);
  const [r, g, b] = brandColor(pixels);
  expect(b).toBeGreaterThan(r); expect(r).toBeGreaterThan(g);
  expect(brandHue([250, 250, 250, 255])).toBeNull();
  expect(brandColor([250, 250, 250, 255])).toEqual([0.55, 0.56, 0.6]);
});

test('the accent of the Title and End card is the Background\'s brightest saturated hue, or the page\'s brand color under a colorless Background', () => {
  const lit = [];
  for (let i = 0; i < 80; i++) lit.push(12, 14, 12, 255);
  for (let i = 0; i < 20; i++) lit.push(20, 160, 90, 255);
  const [r, g, b] = accentColor(lit, [1, 0, 0]);
  expect(g).toBeGreaterThan(b); expect(b).toBeGreaterThan(r);
  // Bright enough to read as a glow over a dimmed Background.
  expect(Math.max(r, g, b)).toBeGreaterThan(0.8);
  expect(accentColor([30, 30, 30, 255, 240, 240, 240, 255], [1, 0, 0])).toEqual([1, 0, 0]);
});

const takeEdit = () => createEdit(scenarioSchema.parse({ name: 'demo', url: 'https://app.example.com/editor', capture: { fps: 30 } }), { events: [{ type: 'click', t: 1, x: 0, y: 0, box }] }, []);

test('a Look keeps only the choices that do not depend on one Take', () => {
  const look = lookFromEdit(takeEdit());
  expect(look.frame).not.toHaveProperty('url');
  expect(look.camera).not.toHaveProperty('targets');
  expect(look.output).not.toHaveProperty('fps');
  expect(look).not.toHaveProperty('schemaVersion');
  expect(look.frame).toMatchObject({ chrome: { draw: 'browser' }, background: [{ shader: 'fluted' }], effects: [{ shader: 'shadow' }] });
});

test('adopting a Look keeps camera targets, the frame rate and the address bar', () => {
  const edit = takeEdit();
  const next = applyLook(edit, { frame: { padding: 0.04, background: [{ image: 'photo.jpg' }] }, output: { width: 1080, height: 1920 } }, 'app.example.com');
  expect(next.frame).toMatchObject({ chrome: { draw: 'browser' }, padding: 0.04, background: [{ image: 'photo.jpg' }], url: 'app.example.com' });
  expect(next.output).toMatchObject({ width: 1080, height: 1920, fps: 30, quality: 22 });
  expect(next.camera.targets).toEqual(edit.camera.targets);
  // Changing an item's parameters merges; naming a new drawing replaces the item.
  expect(applyLook(edit, { cursor: { size: 40 } }).cursor).toEqual({ draw: 'arrow', size: 40, color: '#ffffff', press: 0.8, settle: 0.15, hideWhileTyping: true });
  expect(applyLook(edit, { cursor: { image: 'hand.png', hotspot: [4, 2] } }).cursor).toEqual({ image: 'hand.png', hotspot: [4, 2] });
  expect(edit.clickEffect).toBe(false);
  expect(applyLook(edit, { clickEffect: { draw: 'spark' } }).clickEffect).toEqual({ draw: 'spark' });
  // A recorded page keeps its viewport: the Edit never holds one.
  expect(applyLook(edit, { viewport: { width: 1280, height: 960 }, frame: { padding: 0.04 } })).not.toHaveProperty('viewport');
});

test('a Look carries how Tabs switch and popups animate, but not where this Take\'s popups sit', () => {
  const edit = merge(takeEdit(), { tabs: { transition: { fade: 0.3 }, placement: [{ tab: 2, x: 10, y: 20 }] } });
  expect(lookFromEdit(edit).tabs).toEqual({ transition: { fade: 0.3 }, popupAnimation: { duration: 0.2, scale: 0.9 } });
  const next = applyLook(edit, { tabs: { popupAnimation: false, placement: [] } }, 'app.example.com');
  expect(next.tabs).toEqual({ transition: { fade: 0.3 }, popupAnimation: false, placement: [{ tab: 2, x: 10, y: 20 }] });
});

test('fields the Scenario config names win over a Look', () => {
  const merged = mergeLook({ frame: { radius: 20, chrome: { draw: 'macos' } }, cursor: { size: 32 } }, { name: 'demo', url: 'https://example.com', frame: { radius: 4 } });
  const config = scenarioSchema.parse(merged);
  expect(config.frame).toMatchObject({ chrome: { draw: 'macos' }, radius: 4 });
  expect(config.cursor.size).toBe(32);
  expect(withDefaults({ frame: { chrome: false } }).frame).toMatchObject({ chrome: false, padding: 0.03 });
});

test('a Scenario\'s Title reaches the Edit kept apart from the Look\'s Title styling, and the default styling shows none', async () => {
  const page = { name: 'demo', url: 'https://example.com', capture: { fps: 30 } }, words = 'Record demos with <b>CueTake</b>';
  const editOf = (config, look) => createEdit(scenarioSchema.parse(scenarioOverLook(config, look)), { events: [] }, []);
  expect(editOf(page, null).title).toBe(false);
  expect(editOf({ ...page, title: words }, null).title).toEqual({ html: words });
  expect(editOf({ ...page, title: words }, { title: { css: 'title', fontSize: 60 } }).title).toEqual({ css: 'title', fontSize: 60, html: words });
  expect(editOf({ ...page, title: words }, { title: false }).title).toEqual({ html: words });
  expect(editOf({ ...page, title: words }, (await loadLook('vertical')).look).title).toEqual({ css: 'title', top: 349, html: words });
  // A Look's Title is styling only: words written into one never reach a Take.
  expect(editOf(page, { title: { css: 'brand.css', html: 'Other words' } }).title).toEqual({ css: 'brand.css' });
});

test('a Look\'s card styling reaches a new Take without its words or logo, which the Edit holds, and the default styling shows none', () => {
  const page = { name: 'demo', url: 'https://example.com', capture: { fps: 30 } };
  const editOf = (config, look) => createEdit(scenarioSchema.parse(scenarioOverLook(config, look)), { events: [] }, []);
  for (const [key, css] of [['startCard', 'start-card'], ['endCard', 'end-card']]) {
    expect(editOf(page, null)[key]).toBe(false);
    expect(editOf(page, { [key]: { css, seconds: 4, html: 'Other words', logo: 'other.svg' } })[key]).toEqual({ css, seconds: 4 });
    expect(editOf(page, { [key]: { html: 'Other words' } })[key]).toBe(false);
  }
});

test('a Scenario that asks for a Loop seeds the first Edit with it, while a Look never holds one, since its span belongs to one Take', () => {
  const page = { name: 'demo', url: 'https://example.com', capture: { fps: 30 } };
  const editOf = config => createEdit(scenarioSchema.parse(config), { events: [] }, []);
  expect(editOf(page).loop).toBe(false);
  expect(editOf({ ...page, loop: { start: 2, gif: { width: 640 } } }).loop).toEqual({ start: 2, gif: { width: 640 } });
  const edit = withDefaults({ loop: { start: 2, end: 6 } });
  expect(lookFromEdit(edit)).not.toHaveProperty('loop');
  expect(applyLook(edit, { name: 'dark', frame: { padding: 0.05 } }, 'example.com').loop).toEqual({ start: 2, end: 6 });
});

test('a Look names the viewport a page is captured at, or an App\'s Desktop, unless the Scenario names its own', () => {
  const page = { name: 'demo', url: 'https://example.com' }, portrait = { viewport: { width: 1280, height: 960 }, output: { width: 2160, height: 3840 } };
  const config = scenarioSchema.parse(scenarioOverLook(page, portrait));
  expect(config.viewport).toEqual({ width: 1280, height: 960 });
  expect(config.output).toEqual({ width: 2160, height: 3840 });
  // The Scenario's viewport replaces the Look's whole, never mixing a width with the Look's height.
  expect(scenarioOverLook({ ...page, viewport: { width: 1920, height: 1080 } }, portrait).viewport).toEqual({ width: 1920, height: 1080 });
  expect(scenarioSchema.safeParse(scenarioOverLook({ ...page, viewport: { width: 1920 } }, portrait)).success).toBe(false);
  expect(scenarioSchema.parse(scenarioOverLook(page, { output: portrait.output })).viewport).toEqual({ width: 1440, height: 900 });
  expect(scenarioSchema.parse(scenarioOverLook(page, null)).viewport).toEqual({ width: 1440, height: 900 });
  // A Look's viewport sizes an App's Desktop too, and the Scenario's own still wins.
  const app = { name: 'calc', app: { path: 'com.apple.calculator' } };
  expect(scenarioSchema.parse(scenarioOverLook(app, portrait)).viewport).toEqual({ width: 1280, height: 960 });
  expect(scenarioOverLook(app, portrait).output).toEqual(portrait.output);
  expect(scenarioOverLook({ ...app, viewport: { width: 1200, height: 760 } }, portrait).viewport).toEqual({ width: 1200, height: 760 });
  expect(scenarioSchema.parse(scenarioOverLook(app, { output: portrait.output }))).not.toHaveProperty('viewport');
});

test('a Scenario names the Look it records with, a file beside it or a saved name, and record --look wins', async () => {
  const dir = await tmp('cuetake-scenario-look-');
  try {
    await fs.writeFile(join(dir, 'brand.json'), JSON.stringify({ viewport: { width: 1000, height: 800 } }));
    const scenario = join(dir, 'demo.mjs');
    expect((await scenarioLook({ look: 'vertical' }, scenario)).look.viewport).toEqual({ width: 1280, height: 960 });
    // A file is found beside the Scenario, wherever record runs.
    expect(await scenarioLook({ look: './brand.json' }, scenario)).toMatchObject({ name: 'brand', look: { viewport: { width: 1000, height: 800 } } });
    // --look wins over the Scenario's, and a file it names is found from where record runs.
    expect((await scenarioLook({ look: './brand.json' }, scenario, 'vertical')).name).toBe('vertical');
    expect(await scenarioLook({}, scenario)).toBeNull();
    await expect(scenarioLook({ look: 'nowhere' }, scenario)).rejects.toThrow(/^The Scenario's look 'nowhere' cannot be used: No Look named 'nowhere'/);
    await expect(scenarioLook({ look: './nope.json' }, scenario)).rejects.toThrow(`The Scenario's look './nope.json' cannot be used: there is no file ${join(dir, 'nope.json')}. Name a saved Look or a .json file beside the Scenario`);
    await expect(scenarioLook({ look: 3 }, scenario)).rejects.toThrow("The Scenario's look names a saved Look or a .json file, not 3");
    expect(scenarioSchema.safeParse({ name: 'demo', url: 'https://example.com', look: 3 }).success).toBe(false);
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test('summaries name the chrome, Background layers and output size', () => {
  expect(summarize(lookFromEdit(takeEdit()))).toBe('browser · fluted · 3840×2160');
  expect(summarize({ frame: { chrome: false, background: [{ image: 'styles/photo.jpg' }, { shader: 'glass.glsl' }] } })).toBe('none · photo.jpg · glass.glsl');
  expect(summarize({ cursor: { size: 30 } })).toBe('cursor');
});

const tmp = prefix => fs.mkdtemp(join(tmpdir(), prefix));

test('file refs are copied beside their Take or Look, with a suffix when a different file has the name', async () => {
  const from = await tmp('cuetake-from-'), to = await tmp('cuetake-to-');
  try {
    await fs.writeFile(join(from, 'glass.glsl'), 'void main() {}');
    await fs.mkdir(join(from, 'other'));
    await fs.writeFile(join(from, 'other', 'glass.glsl'), 'void main() { }');
    await fs.writeFile(join(from, 'font.woff2'), 'font');
    const style = { frame: { background: [{ shader: 'glass.glsl' }, { shader: 'other/glass.glsl' }, { shader: 'fluted' }], chrome: { draw: 'browser', files: { font: 'font.woff2' } } } };
    const copied = await bundle(style, from, join(to, 'styles'), 'styles/');
    expect(copied.frame.background.map(layer => layer.shader)).toEqual(['styles/glass.glsl', 'styles/glass-2.glsl', 'fluted']);
    expect(copied.frame.chrome.files.font).toBe('styles/font.woff2');
    expect(await fs.readFile(join(to, 'styles', 'glass-2.glsl'), 'utf8')).toBe('void main() { }');
    // Files already in place stay where they are.
    expect(await bundle(copied, to, join(to, 'styles'), 'styles/')).toEqual(copied);
    expect(codeRefs(copied)).toEqual(['styles/glass.glsl', 'styles/glass-2.glsl']);
  } finally { await fs.rm(from, { recursive: true, force: true }); await fs.rm(to, { recursive: true, force: true }); }
});

test('Render reads built-ins with their parameters under the item and every file by URL', () => {
  const files = {};
  const { edit } = forRender(withDefaults({ frame: { background: [{ shader: 'fluted', count: 12 }, { image: 'bg.svg' }], chrome: { draw: 'browser-dark' } } }), '/take', files);
  expect(edit.frame.background[0]).toMatchObject({ count: 12, strength: 0.09, kind: 'shader', ref: 'fluted' });
  expect(edit.frame.chrome).toMatchObject({ dark: true, kind: 'draw' });
  expect(files[edit.frame.background[1].url.slice('/files/'.length)]).toBe('/take/bg.svg');
  expect(files[edit.frame.background[0].url.slice('/files/'.length)]).toBe(join(BUILTIN_DIR, 'fluted.glsl'));
  expect(() => forRender(withDefaults({ cursor: { draw: 'hand' } }), '/take')).toThrow('No built-in named');
});

test('the Title\'s stylesheet and the files it names are copied into the Take and served to Render, the built-in with its parameters', async () => {
  const from = await tmp('cuetake-from-'), to = await tmp('cuetake-to-');
  try {
    await fs.writeFile(join(from, 'brand.css'), 'b { font-family: brand; }');
    await fs.writeFile(join(from, 'brand.woff2'), 'font');
    const copied = await bundle({ title: { css: 'brand.css', files: { brand: 'brand.woff2' }, html: 'Words' } }, from, join(to, 'styles'), 'styles/');
    expect(copied.title).toEqual({ css: 'styles/brand.css', files: { brand: 'styles/brand.woff2' }, html: 'Words' });
    expect(codeRefs(copied)).toEqual([]);
    const files = {}, { edit } = forRender(withDefaults(copied), to, files), served = url => files[url.slice('/files/'.length)];
    expect(edit.title).toMatchObject({ kind: 'css', html: 'Words' });
    expect(served(edit.title.url)).toBe(join(to, 'styles', 'brand.css'));
    expect(served(edit.title.files.brand)).toBe(join(to, 'styles', 'brand.woff2'));
    const builtin = forRender(withDefaults({ title: { css: 'title', color: '#ffcc00', html: 'Words' } }), to, files).edit.title;
    expect(builtin).toMatchObject({ kind: 'css', color: '#ffcc00', fontSize: 56 });
    expect(served(builtin.url)).toBe(join(BUILTIN_DIR, 'title.css'));
    // A shader animates the laid-out Title: the built-in rise, with its parameters, unless the item names its own.
    expect(builtin).toMatchObject({ shader: 'rise', rise: BUILTINS.rise.params.rise });
    expect(served(builtin.shaderUrl)).toBe(join(BUILTIN_DIR, 'rise.glsl'));
    await fs.writeFile(join(to, 'drift.glsl'), 'void main() { color = layerAt(0, pixel(), 0.0); }');
    const own = { title: { css: 'title', shader: 'drift.glsl', html: 'Words' } };
    expect(codeRefs(own)).toEqual(['drift.glsl']);
    const drifting = forRender(withDefaults(own), to, files).edit.title;
    expect(served(drifting.shaderUrl)).toBe(join(to, 'drift.glsl'));
    expect(drifting).not.toHaveProperty('rise');
    expect(() => forRender(withDefaults({ title: { css: 'title', shader: 'wipe', html: 'Words' } }), to)).toThrow("No built-in named 'wipe'");
    // Words with nothing to draw them are no item.
    expect(forRender(withDefaults({ title: { html: 'Words' } }), to).edit.title).toEqual({ html: 'Words' });
  } finally { await fs.rm(from, { recursive: true, force: true }); await fs.rm(to, { recursive: true, force: true }); }
});

test('the End card\'s stylesheet, files and logo are copied into the Take and served to Render, the built-in with its parameters', async () => {
  const from = await tmp('cuetake-from-'), to = await tmp('cuetake-to-');
  try {
    await fs.writeFile(join(from, 'card.css'), '.end-card { color: white; }');
    await fs.writeFile(join(from, 'paper.png'), 'png');
    await fs.writeFile(join(from, 'logo.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
    const copied = await bundle({ endCard: { css: 'card.css', files: { paper: 'paper.png' }, html: 'Words', logo: 'logo.svg' } }, from, join(to, 'styles'), 'styles/');
    expect(copied.endCard).toEqual({ css: 'styles/card.css', files: { paper: 'styles/paper.png' }, html: 'Words', logo: 'styles/logo.svg' });
    const files = {}, { edit } = forRender(withDefaults(copied), to, files), served = url => files[url.slice('/files/'.length)];
    expect(edit.endCard).toMatchObject({ kind: 'css', html: 'Words' });
    expect(served(edit.endCard.url)).toBe(join(to, 'styles', 'card.css'));
    expect(served(edit.endCard.logo)).toBe(join(to, 'styles', 'logo.svg'));
    const builtin = forRender(withDefaults({ endCard: { css: 'end-card', color: '#ffcc00', html: 'Words' } }), to, files).edit.endCard;
    expect(builtin).toMatchObject({ kind: 'css', color: '#ffcc00', fontSize: BUILTINS['end-card'].params.fontSize });
    expect(served(builtin.url)).toBe(join(BUILTIN_DIR, 'end-card.css'));
    expect(builtin).toMatchObject({ shader: 'finale', exit: BUILTINS.finale.params.exit, background: true });
    expect(served(builtin.shaderUrl)).toBe(join(BUILTIN_DIR, 'finale.glsl'));
    // The Start card's the same way, with its own built-ins.
    const opened = await bundle({ startCard: { css: 'card.css', html: 'Words', logo: 'logo.svg' } }, from, join(to, 'styles'), 'styles/');
    expect(opened.startCard).toEqual({ css: 'styles/card.css', html: 'Words', logo: 'styles/logo.svg' });
    expect(served(forRender(withDefaults(opened), to, files).edit.startCard.logo)).toBe(join(to, 'styles', 'logo.svg'));
    const start = forRender(withDefaults({ startCard: { css: 'start-card', html: 'Words' } }), to, files).edit.startCard;
    expect(start).toMatchObject({ kind: 'css', fontSize: BUILTINS['start-card'].params.fontSize, shader: 'overture', enter: BUILTINS.overture.params.enter });
    expect(served(start.url)).toBe(join(BUILTIN_DIR, 'start-card.css'));
    expect(served(start.shaderUrl)).toBe(join(BUILTIN_DIR, 'overture.glsl'));
  } finally { await fs.rm(from, { recursive: true, force: true }); await fs.rm(to, { recursive: true, force: true }); }
});

test('a project Look hides a user Look with the same name; saving never overwrites unless asked', async () => {
  const project = await tmp('cuetake-project-'), user = await tmp('cuetake-user-');
  const own = join(project, '.cuetake'), userLooks = join(user, '.local', 'share', 'cuetake', 'looks');
  try {
    await withEnv({ CUETAKE_HOME: own, HOME: user }, async () => {
      await saveLook('brand', { frame: { chrome: { draw: 'macos' } } }, { global: true });
      await saveLook('minimal', { frame: { chrome: false } }, { global: true });
      expect((await loadLook('brand')).look.frame.chrome.draw).toBe('macos');
      await saveLook('brand', { frame: { chrome: { draw: 'browser-dark' } } });
      expect(await loadLook('brand')).toMatchObject({ scope: 'project', look: { frame: { chrome: { draw: 'browser-dark' } } } });
      expect(await fs.readFile(join(own, '.gitignore'), 'utf8')).toBe('takes/\n');
      await expect(saveLook('brand', { cursor: { size: 30 } })).rejects.toThrow('--replace');
      await saveLook('brand', { frame: { chrome: { draw: 'macos-dark' } } }, { replace: true });
      const listed = await listLooks();
      expect(listed.map(({ name, scope, shadowed }) => [name, scope, shadowed])).toEqual([['brand', 'project', false], ['brand', 'user', true], ['minimal', 'user', false], ['plate', 'cuetake', false], ['plate-vertical', 'cuetake', false], ['vertical', 'cuetake', false], ['vertical-3x4', 'cuetake', false]]);
      expect(listed[0].summary).toBe('macos-dark');
      await fs.writeFile(join(project, 'try.json'), JSON.stringify({ name: 'try-portrait', output: { width: 1080, height: 1920 } }));
      expect(await loadLook('try.json', project)).toEqual({ name: 'try-portrait', dir: project, look: { output: { width: 1080, height: 1920 } } });
      await expect(loadLook('missing')).rejects.toThrow(userLooks);
      await expect(saveLook('../escape', {})).rejects.toThrow();
      await removeLook('brand');
      expect((await loadLook('brand')).scope).toBe('user');
    });
    await withEnv({ CUETAKE_HOME: undefined, HOME: user }, async () => {
      await saveLook('calm', { cursor: { size: 30 } });
      expect((await listLooks()).map(({ name, scope }) => [name, scope])).toEqual([['brand', 'user'], ['calm', 'user'], ['minimal', 'user'], ['plate', 'cuetake'], ['plate-vertical', 'cuetake'], ['vertical', 'cuetake'], ['vertical-3x4', 'cuetake']]);
    });
  } finally { await fs.rm(project, { recursive: true, force: true }); await fs.rm(user, { recursive: true, force: true }); }
});

test('a Look that comes with CueTake is found after the project\'s and the user\'s Looks, which hide it; look rm refuses it', async () => {
  const project = await tmp('cuetake-project-'), user = await tmp('cuetake-user-');
  const row = ({ name, scope, shadowed }) => [name, scope, shadowed];
  try {
    await withEnv({ CUETAKE_HOME: join(project, '.cuetake'), HOME: user }, async () => {
      expect(await loadLook('vertical')).toMatchObject({ scope: 'cuetake', look: { output: { width: 1800, height: 3900 }, viewport: { width: 1280, height: 960 } } });
      expect((await listLooks()).map(row)).toEqual([['plate', 'cuetake', false], ['plate-vertical', 'cuetake', false], ['vertical', 'cuetake', false], ['vertical-3x4', 'cuetake', false]]);
      await expect(removeLook('vertical')).rejects.toThrow('comes with CueTake');
      await saveLook('vertical', { cursor: { size: 30 } }, { global: true });
      expect((await loadLook('vertical')).scope).toBe('user');
      await saveLook('vertical', { cursor: { size: 40 } });
      expect((await loadLook('vertical')).scope).toBe('project');
      expect((await listLooks()).map(row)).toEqual([['vertical', 'project', false], ['vertical', 'user', true], ['plate', 'cuetake', false], ['plate-vertical', 'cuetake', false], ['vertical', 'cuetake', true], ['vertical-3x4', 'cuetake', false]]);
      await removeLook('vertical');
      await removeLook('vertical', { global: true });
      expect((await loadLook('vertical')).scope).toBe('cuetake');
      await expect(removeLook('vertical', { global: true })).rejects.toThrow('comes with CueTake');
    });
  } finally { for (const dir of [project, user]) await fs.rm(dir, { recursive: true, force: true }); }
});

test('look rm of a Look saved only in the other Home names that Home and the flag that reaches it', async () => {
  const project = await tmp('cuetake-project-'), user = await tmp('cuetake-user-');
  try {
    await withEnv({ CUETAKE_HOME: join(project, '.cuetake'), HOME: user }, async () => {
      await saveLook('vertical', { cursor: { size: 30 } }, { global: true });
      await expect(removeLook('vertical')).rejects.toThrow(/user Look named 'vertical'.*--global/);
      await removeLook('vertical', { global: true });
      await saveLook('brand', { cursor: { size: 40 } });
      await expect(removeLook('brand', { global: true })).rejects.toThrow(/project Look named 'brand'.*without --global/);
      expect((await loadLook('brand')).scope).toBe('project');
    });
  } finally { for (const dir of [project, user]) await fs.rm(dir, { recursive: true, force: true }); }
});

test('a Look saved from a Take of a page keeps the viewport it was captured at; one from a Take of Apps names none', async () => {
  const project = await tmp('cuetake-project-'), user = await tmp('cuetake-user-'), page = await tmp('cuetake-take-'), apps = await tmp('cuetake-take-');
  const writeTake = async (dir, config) => {
    await fs.writeFile(join(dir, 'project.json'), JSON.stringify({ schemaVersion: 7, config }));
    await fs.writeFile(join(dir, 'timeline.json'), JSON.stringify({ schemaVersion: 7, viewport: { width: 1280, height: 960 }, scale: 2, duration: 3, events: [] }));
    await fs.writeFile(join(dir, 'edit.json'), JSON.stringify(takeEdit()));
  };
  try {
    await withEnv({ CUETAKE_HOME: join(project, '.cuetake'), HOME: user }, async () => {
      await writeTake(page, { name: 'demo', url: 'https://example.com', viewport: { width: 1280, height: 960 } });
      await writeTake(apps, { name: 'calc', app: { path: 'com.apple.calculator' }, viewport: { width: 1280, height: 960 } });
      await saveLookFromTake('portrait', page);
      expect((await loadLook('portrait')).look.viewport).toEqual({ width: 1280, height: 960 });
      await saveLookFromTake('calc', apps);
      expect((await loadLook('calc')).look).not.toHaveProperty('viewport');
    });
  } finally { for (const dir of [project, user, page, apps]) await fs.rm(dir, { recursive: true, force: true }); }
});

test('look save and look apply carry the Title\'s styling and leave its words with each Take', async () => {
  const project = await tmp('cuetake-project-'), user = await tmp('cuetake-user-'), styled = await tmp('cuetake-take-'), other = await tmp('cuetake-take-');
  const writeTake = async (dir, title) => {
    await fs.writeFile(join(dir, 'project.json'), JSON.stringify({ schemaVersion: 7, config: { name: 'demo', url: 'https://example.com' } }));
    await fs.writeFile(join(dir, 'timeline.json'), JSON.stringify({ schemaVersion: 7, viewport: { width: 1280, height: 960 }, scale: 2, duration: 3, events: [] }));
    await fs.writeFile(join(dir, 'edit.json'), JSON.stringify({ ...takeEdit(), title }));
  };
  try {
    await withEnv({ CUETAKE_HOME: join(project, '.cuetake'), HOME: user }, async () => {
      await writeTake(styled, { css: 'title', color: '#ffcc00', html: 'Record demos with <b>CueTake</b>' });
      await writeTake(other, { html: 'Ship <i>faster</i>' });
      await saveLookFromTake('titled', styled);
      expect((await loadLook('titled')).look.title).toEqual({ css: 'title', color: '#ffcc00' });
      await applyLookToTake('titled', other);
      expect(JSON.parse(await fs.readFile(join(other, 'edit.json'), 'utf8')).title).toEqual({ css: 'title', color: '#ffcc00', html: 'Ship <i>faster</i>' });
      // A Look without a Title hides it and keeps the words for the next Look that shows one.
      await saveLook('plain', { title: false });
      await applyLookToTake('plain', other);
      expect(JSON.parse(await fs.readFile(join(other, 'edit.json'), 'utf8')).title).toEqual({ html: 'Ship <i>faster</i>' });
      expect(lookFromEdit(withDefaults({ title: { html: 'Words' } })).title).toBe(false);
    });
  } finally { for (const dir of [project, user, styled, other]) await fs.rm(dir, { recursive: true, force: true }); }
});

test('look save and look apply carry each card\'s styling and leave its words and logo with each Take', async () => {
  const project = await tmp('cuetake-project-'), user = await tmp('cuetake-user-'), styled = await tmp('cuetake-take-'), other = await tmp('cuetake-take-');
  const writeTake = async (dir, endCard, startCard = false) => {
    await fs.writeFile(join(dir, 'project.json'), JSON.stringify({ schemaVersion: 7, config: { name: 'demo', url: 'https://example.com' } }));
    await fs.writeFile(join(dir, 'timeline.json'), JSON.stringify({ schemaVersion: 7, viewport: { width: 1280, height: 960 }, scale: 2, duration: 3, events: [] }));
    await fs.writeFile(join(dir, 'edit.json'), JSON.stringify({ ...takeEdit(), startCard, endCard }));
  };
  try {
    await withEnv({ CUETAKE_HOME: join(project, '.cuetake'), HOME: user }, async () => {
      await fs.mkdir(join(other, 'styles'));
      await fs.writeFile(join(other, 'styles', 'logo.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
      await writeTake(styled, { css: 'end-card', color: '#ffcc00', seconds: 4, shader: 'finale', exit: 0, html: 'Try it free at <b>example.com</b>', logo: 'styles/logo.svg' }, { css: 'start-card', enter: 0, html: '<h1>CueTake</h1>' });
      await writeTake(other, { html: 'Ship <i>faster</i>', logo: 'styles/logo.svg' }, { html: '<h1>Other</h1>' });
      await saveLookFromTake('closing', styled);
      expect((await loadLook('closing')).look.endCard).toEqual({ css: 'end-card', color: '#ffcc00', seconds: 4, shader: 'finale', exit: 0 });
      await applyLookToTake('closing', other);
      expect((await loadLook('closing')).look.startCard).toEqual({ css: 'start-card', enter: 0 });
      expect(JSON.parse(await fs.readFile(join(other, 'edit.json'), 'utf8')).endCard).toEqual({ css: 'end-card', color: '#ffcc00', seconds: 4, shader: 'finale', exit: 0, html: 'Ship <i>faster</i>', logo: 'styles/logo.svg' });
      expect(JSON.parse(await fs.readFile(join(other, 'edit.json'), 'utf8')).startCard).toEqual({ css: 'start-card', enter: 0, html: '<h1>Other</h1>' });
      // A Look without an End card hides it and keeps the words and logo for the next Look that shows one.
      await saveLook('plain', { endCard: false });
      await applyLookToTake('plain', other);
      expect(JSON.parse(await fs.readFile(join(other, 'edit.json'), 'utf8')).endCard).toEqual({ html: 'Ship <i>faster</i>', logo: 'styles/logo.svg' });
      expect(lookFromEdit(withDefaults({ endCard: { logo: 'logo.svg' } })).endCard).toBe(false);
    });
  } finally { for (const dir of [project, user, styled, other]) await fs.rm(dir, { recursive: true, force: true }); }
});

test('a Look that names files is saved as a folder with copies of them, and lists its code', async () => {
  const project = await tmp('cuetake-project-'), user = await tmp('cuetake-user-'), take = await tmp('cuetake-take-');
  const looks = join(project, '.cuetake', 'looks');
  try {
    await withEnv({ CUETAKE_HOME: join(project, '.cuetake'), HOME: user }, async () => {
      await fs.mkdir(join(take, 'styles'));
      await fs.writeFile(join(take, 'styles', 'glow.glsl'), 'void main() { color = vec4(1.0); }');
      await fs.writeFile(join(take, 'styles', 'photo.png'), 'png');
      const look = { frame: { background: [{ image: 'styles/photo.png' }, { shader: 'styles/glow.glsl', amount: 0.4 }] } };
      const saved = await saveLook('glow', look, { from: take });
      expect(saved.path).toBe(join(looks, 'glow', 'look.json'));
      const loaded = await loadLook('glow');
      expect(loaded.look.frame.background).toEqual([{ image: 'photo.png' }, { shader: 'glow.glsl', amount: 0.4 }]);
      expect(resolvedLook(loaded).frame.background[1].shader).toBe(join(looks, 'glow', 'glow.glsl'));
      expect((await listLooks())[0].code).toEqual([join(looks, 'glow', 'glow.glsl')]);
      await removeLook('glow');
      expect((await listLooks()).filter(({ scope }) => scope !== 'cuetake')).toEqual([]);
    });
  } finally { for (const dir of [project, user, take]) await fs.rm(dir, { recursive: true, force: true }); }
});

test('a Preview shows one tile as is and several at half size, labeled, in up to three columns', () => {
  expect(previewSheet([{ width: 1920, height: 1080 }])).toMatchObject({ width: 1920, height: 1080, tiles: [{ x: 0, y: 0, w: 1920, h: 1080, label: null }] });
  const sheet = previewSheet([{ width: 1920, height: 1080 }, { width: 1080, height: 1920 }, { width: 1920, height: 1080 }]);
  expect(sheet.width).toBe(32 + 2 * (960 + 32));
  expect(sheet.tiles[1]).toMatchObject({ w: 540, h: 960, x: 32 + 992 + 210 });
  expect(sheet.tiles[2].y).toBeGreaterThan(sheet.tiles[1].y + 960);
  const landscapeFirst = previewSheet([{ width: 1920, height: 1080 }, { width: 1920, height: 1080 }, { width: 1080, height: 1920 }]);
  expect(landscapeFirst.tiles[2].y).toBe(32 + 44 + 540 + 32 + 44);   // the landscape row stays 540 tall
  expect(landscapeFirst.height).toBe(landscapeFirst.tiles[2].y + 960 + 32);
  expect(previewSheet(Array(5).fill({ width: 1920, height: 1080 })).tiles[2].y).toBe(sheet.tiles[0].y);
});

const setEnv = vars => { for (const [key, value] of Object.entries(vars)) if (value === undefined) delete process.env[key]; else process.env[key] = value; };
const withEnv = async (vars, run) => {
  const old = Object.fromEntries(Object.keys(vars).map(key => [key, process.env[key]]));
  setEnv(vars);
  try { return await run(); } finally { setEnv(old); }
};

test('a project Home is created with a .gitignore for its Takes, written once; the user Home gets none', async () => {
  const project = await tmp('cuetake-project-'), user = await tmp('cuetake-user-');
  const own = join(project, '.cuetake'), ignore = join(own, '.gitignore');
  try {
    await withEnv({ CUETAKE_HOME: own, HOME: user }, async () => {
      expect(await ensureHome()).toBe(own);
      expect(await fs.readFile(ignore, 'utf8')).toBe('takes/\n');
      await fs.rm(ignore);
      await ensureHome();
      await expect(fs.access(ignore)).rejects.toThrow();
    });
    await withEnv({ CUETAKE_HOME: undefined, HOME: user }, async () => {
      expect(await ensureHome()).toBe(join(user, '.local', 'share', 'cuetake'));
      expect(await fs.readdir(join(user, '.local', 'share', 'cuetake'))).toEqual([]);
    });
  } finally { await fs.rm(project, { recursive: true, force: true }); await fs.rm(user, { recursive: true, force: true }); }
});

test('the launcher sets the Home to the project its skill is installed in, and leaves it to the user Home otherwise', async () => {
  const root = await fs.realpath(await tmp('cuetake-launcher-')), user = join(root, 'home'), project = join(root, 'project');
  const launcher = readFileSync(new URL('../skills/cuetake/scripts/cuetake', import.meta.url), 'utf8');
  const install = async skill => { await fs.mkdir(join(skill, 'scripts'), { recursive: true }); await fs.writeFile(join(skill, 'scripts', 'cuetake'), launcher); return join(skill, 'scripts', 'cuetake'); };
  const homeOf = (path, { cwd = root, ...env } = {}) => spawnSync('sh', [path, 'CUETAKE_HOME'], { cwd, encoding: 'utf8', env: { PATH: process.env.PATH, HOME: user, CUETAKE_BIN: 'printenv', ...env } }).stdout.trim();
  try {
    const own = await install(join(project, '.agents', 'skills', 'cuetake'));
    await fs.mkdir(join(project, '.claude', 'skills'), { recursive: true });
    await fs.symlink('../../.agents/skills/cuetake', join(project, '.claude', 'skills', 'cuetake'));
    await fs.mkdir(join(project, 'src'));
    expect(homeOf(own)).toBe(join(project, '.cuetake'));
    expect(homeOf(join(project, '.claude', 'skills', 'cuetake', 'scripts', 'cuetake'), { cwd: join(project, 'src') })).toBe(join(project, '.cuetake'));
    expect(homeOf('.claude/skills/cuetake/scripts/cuetake', { cwd: project })).toBe(join(project, '.cuetake'));
    expect(homeOf(own, { CUETAKE_HOME: '/elsewhere' })).toBe('/elsewhere');
    expect(homeOf(await install(join(user, '.claude', 'skills', 'cuetake')))).toBe('');
    expect(homeOf(await install(join(user, '.claude', 'plugins', 'cache', 'cuetake', 'cuetake', '0.5.0', 'skills', 'cuetake')))).toBe('');
    expect(homeOf(await install(join(root, 'checkout', 'skills', 'cuetake')))).toBe('');
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});
const writeJson = async (path, data) => { await fs.mkdir(join(path, '..'), { recursive: true }); await fs.writeFile(path, JSON.stringify(data)); };

test('npx folders made for CueTake alone are found, including the one the CLI runs from', async () => {
  const cache = await tmp('cuetake-npm-'), other = await tmp('cuetake-npm-other-');
  try {
    await writeJson(join(cache, '_npx', 'old', 'package.json'), { dependencies: { cuetake: '^0.2.0' } });
    await writeJson(join(cache, '_npx', 'mixed', 'package.json'), { dependencies: { cuetake: '^0.3.0', zod: '^3' } });
    await writeJson(join(cache, '_npx', 'tool', 'package.json'), { dependencies: { prettier: '^3' } });
    await fs.mkdir(join(cache, '_npx', 'broken'));
    await writeJson(join(other, '_npx', 'own', 'package.json'), { dependencies: { cuetake: '^0.3.0' } });
    const packageDir = join(other, '_npx', 'own', 'node_modules', 'cuetake');
    expect(await npxFolders({ cache, packageDir })).toEqual([join(cache, '_npx', 'old'), join(other, '_npx', 'own')].sort());
    expect(await npxFolders({ cache: join(cache, 'missing'), packageDir: '/src/cuetake' })).toEqual([]);
  } finally { await fs.rm(cache, { recursive: true, force: true }); await fs.rm(other, { recursive: true, force: true }); }
});

test('uninstall removes caches and the browser, and keeps the user Home and every project Home unless asked', async () => {
  const user = await tmp('cuetake-uninstall-'), data = join(user, '.local', 'share', 'cuetake'), project = join(user, 'project', '.cuetake');
  const auth = join(data, 'auth'), looks = join(data, 'looks'), takes = join(data, 'takes'), scenarios = join(data, 'scenarios'), films = join(data, 'films'), cache = join(user, 'npm');
  const browser = { path: '/cache/chromium/chrome', existed: true, removed: true };
  const removeBrowser = async ({ dryRun }) => ({ ...browser, removed: !dryRun });
  try {
    await withEnv({ HOME: user, CUETAKE_HOME: project, CUETAKE_AUTH_DIR: undefined, npm_config_cache: cache }, async () => {
      await writeJson(join(cache, '_npx', 'old', 'package.json'), { dependencies: { cuetake: '^0.2.0' } });
      await writeJson(join(auth, 'product-demo.json'), {});
      await writeJson(join(auth, 'product-demo.json.0b6c1a2e-0000-4000-8000-000000000000.tmp'), {});
      await fs.writeFile(join(auth, 'notes.txt'), 'not CueTake\'s');
      await saveLook('brand', { cursor: { size: 30 } }, { global: true });
      await writeJson(join(looks, 'ocean', 'look.json'), {});
      await fs.mkdir(join(looks, 'scratch'));
      for (const take of ['demo/2026-11-01T10-00-00-000Z', 'demo/2026-11-02T10-00-00-000Z', 'signup/2026-11-03T10-00-00-000Z']) await writeJson(join(takes, take, 'project.json'), {});
      await writeJson(join(scenarios, 'demo.mjs'), {});
      await writeJson(join(scenarios, 'helpers.mjs'), {});
      await writeJson(join(films, 'launch', 'film', 'cues.json'), {});
      await saveLook('mine', { cursor: { size: 40 } });

      const plan = await uninstall({ dryRun: true, removeBrowser });
      expect(plan.wouldRemove.map(r => r.item)).toEqual(['npx cache', 'browser']);
      expect(plan.kept).toMatchObject([
        { item: 'Auth profile', path: auth, count: 2, reason: 'pass --auth to remove' }, { item: 'Look', path: looks, count: 2, reason: 'pass --looks to remove' },
        { item: 'Take', path: takes, count: 3, reason: 'pass --takes to remove' }, { item: 'Scenario', path: scenarios, count: 2, reason: 'pass --scenarios to remove' },
        { item: 'Film', path: films, count: 1, reason: 'pass --films to remove' },
      ]);
      await fs.access(join(cache, '_npx', 'old'));

      const done = await uninstall({ removeBrowser });
      expect(done.removed).toEqual([{ item: 'npx cache', path: join(cache, '_npx', 'old') }, { item: 'browser', path: browser.path }]);
      expect((await fs.readdir(auth)).length).toBe(3);

      const all = await uninstall({ auth: true, looks: true, takes: true, scenarios: true, films: true, removeBrowser: async () => ({ ...browser, removed: false }) });
      expect(all.kept).toEqual([{ item: 'browser', path: browser.path, reason: 'another Playwright installation still uses it' }]);
      expect(all.removed.map(r => r.path)).toEqual([
        join(auth, 'product-demo.json'), join(auth, 'product-demo.json.0b6c1a2e-0000-4000-8000-000000000000.tmp'), join(looks, 'brand.json'), join(looks, 'ocean'),
        join(takes, 'demo', '2026-11-01T10-00-00-000Z'), join(takes, 'demo', '2026-11-02T10-00-00-000Z'), join(takes, 'signup', '2026-11-03T10-00-00-000Z'),
        join(scenarios, 'demo.mjs'), join(scenarios, 'helpers.mjs'), join(films, 'launch'),
      ]);
      expect((await fs.readdir(data)).sort()).toEqual(['auth', 'looks']);
      expect(await fs.readdir(auth)).toEqual(['notes.txt']);
      expect(await fs.readdir(looks)).toEqual(['scratch']);
      expect(await fs.readdir(join(project, 'looks'))).toEqual(['mine.json']);
    });
  } finally { await fs.rm(user, { recursive: true, force: true }); }
});

test('subtitle rows break at sentence and clause ends, then between words, within the row width', () => {
  expect(subtitleRows('Open the editor. Then pick a color for the title, and press save.', 42))
    .toEqual(['Open the editor.', 'Then pick a color for the title,', 'and press save.']);
  expect(subtitleRows('Hi. This one is the longer sentence of the two.', 42)).toEqual(['Hi. This one is the longer', 'sentence of the two.']);
  expect(subtitleRows('先打开编辑器，然后给标题选一个颜色，再点击保存。', 16)).toEqual(['先打开编辑器，', '然后给标题选一个颜色，', '再点击保存。']);
  expect(subtitleRows('点击 Preview 按钮，就能看到效果。', 16)).toEqual(['点击 Preview 按钮，', '就能看到效果。']);
  for (const row of subtitleRows('A very long sentence that keeps going without any punctuation at all for quite a while', 42)) expect(row.length).toBeLessThanOrEqual(42);
});

test('subtitle rows break at the Phrases the agent marked before a space or between characters', () => {
  const text = '还有，在群里转发明知是假的灾情消息，可能被拘留五到十天。';
  expect(subtitleRows(text, 16, ['还有，', '在群里', '转发', '明知', '是假的', '灾情消息，', '可能被', '拘留', '五到十天。']))
    .toEqual(['还有，在群里转发明知是假的', '灾情消息，可能被拘留五到十天。']);
  const english = 'Open the settings page and pick a dark theme for the editor';
  expect(subtitleRows(english, 42)).toEqual(['Open the settings page and pick', 'a dark theme for the editor']);
  expect(subtitleRows(english, 42, ['Open the settings page ', 'and pick a dark theme ', 'for the editor']))
    .toEqual(['Open the settings page', 'and pick a dark theme for the editor']);
  // A Phrase that ends in the first half of an even row is no better a break than a space.
  expect(subtitleRows(`So ${english}`, 42, ['So ', 'Open the settings page ', 'and pick a dark theme ', 'for the editor']))
    .toEqual(['So Open the settings page', 'and pick a dark theme for the editor']);
});

test('Chinese subtitle rows without Phrases, or a Phrase longer than a row, break between characters at an even width', () => {
  expect(subtitleRows('我们在这里把文件上传到服务器上然后等待它处理完成', 16)).toEqual(['我们在这里把文件上传到服', '务器上然后等待它处理完成']);
  expect(subtitleRows('先看这里，我们在这里把文件上传到服务器上然后等待它处理完成', 16, ['先看这里，', '我们在这里把文件上传到服务器上然后等待它处理完成']))
    .toEqual(['先看这里，我们在这里把文件上传', '到服务器上然后等待它处理完成']);
  // An opening quote joins what it opens, and closing punctuation what it closes.
  const quoted = subtitleRows('今天我们要给大家详细介绍一下「智能助手」的全部新功能', 16).join('/');
  expect(quoted).not.toContain('「/');
  expect(quoted).not.toMatch(/\/[」，。]/);
});

test('cues show the rows a Line was broken into before Render, so the burned-in Subtitles and the files agree', () => {
  const [cue] = subtitleCues([{ id: 'a', text: '先打开编辑器然后保存', rows: ['先打开编辑器', '然后保存'], start: 0, duration: 2 }], { maxRows: 2 });
  expect(cue.rows).toEqual(['先打开编辑器', '然后保存']);
});

test('cue rows are punctuated as subtitles in the Narration language are, and keep their sentence breaks', () => {
  const shown = (language, rows, maxRows) => subtitleCues(withRows([{ id: 'a', text: rows.join(''), start: 0, duration: 20 }], language).map(line => ({ ...line, rows })), { maxRows }).flatMap(cue => cue.rows);
  // Simplified Chinese uses no commas or full stops: a space inside a row, nothing at its end.
  expect(shown('zh-CN', ['先打开编辑器，然后保存。', '再看效果；就好了', '他说「好。」', '买了苹果、香蕉、', '真的吗？', '等一下……', 'Open it, then save.']))
    .toEqual(['先打开编辑器 然后保存', '再看效果 就好了', '他说「好」', '买了苹果、香蕉', '真的吗？', '等一下……', 'Open it, then save.']);
  // Traditional Chinese keeps commas inside a row but no full stops, and nothing at a row's end.
  expect(shown('zh-TW', ['先打開編輯器，然後儲存。', '好了。再看', '蘋果、香蕉，'])).toEqual(['先打開編輯器，然後儲存', '好了 再看', '蘋果、香蕉']);
  // Japanese: a half-width space for 、, a full-width one for 。 and after ？ or ！ that a sentence follows.
  expect(shown('ja', ['今日は、晴れです。明日も', 'まさか？そんな！', '「はい。」'])).toEqual(['今日は 晴れです　明日も', 'まさか？　そんな！', '「はい」']);
  // Korean: a comma between two sentences of a row, and no comma or full stop at its end.
  expect(shown('ko', ['사랑해. 그게 내가', '하고 싶은 말이었어.', '그래...'])).toEqual(['사랑해, 그게 내가', '하고 싶은 말이었어', '그래...']);
  expect(shown('en', ['Open it, then save.', 'e.g. this one.'])).toEqual(['Open it, then save.', 'e.g. this one.']);
  // A cue still ends after a sentence, as if its full stop were there.
  expect(subtitleCues(withRows([{ id: 'a', text: '先打开。然后保存', start: 0, duration: 2 }], 'zh-CN').map(line => ({ ...line, rows: ['先打开。', '然后保存'] })), { maxRows: 2 }).map(cue => cue.rows))
    .toEqual([['先打开'], ['然后保存']]);
});

const sentences = 'Open the editor from the dashboard menu. Then pick a color and press save.';
const wordsOf = (text, from, to) => { const list = text.split(' '), step = (to - from) / list.length; return list.map((word, i) => ({ text: word, start: from + i * step, end: from + (i + 1) * step })); };

test('cues share a Line by its spoken characters, or by its word timings when it has them', () => {
  const line = { id: 'intro', text: sentences, start: 2, duration: 4 };
  const even = subtitleCues(withRows([line]));
  expect(even.map(c => c.rows)).toEqual([['Open the editor from the dashboard menu.'], ['Then pick a color and press save.']]);
  expect(even[0]).toMatchObject({ id: 'intro', start: 2, end: expect.closeTo(2 + 4 * 33 / 59, 6) });
  expect(even[1].end).toBe(6);
  const words = [...wordsOf('Open the editor from the dashboard menu', 0.1, 1.5), ...wordsOf('Then pick a color and press save', 2, 3.2)];
  const timed = subtitleCues(withRows([{ ...line, words }]));
  expect(timed[0].start).toBeCloseTo(2.1, 6);
  expect(timed[0].end).toBeCloseTo(3.5, 6);
  expect(timed[1].start).toBeCloseTo(4, 6);
});

const build = { id: 'build', text: 'First to-spec, then TDD.', duration: 2 };
const buildWords = [{ text: 'First', start: 0, end: 0.3 }, { text: 'to-spec,', start: 0.4, end: 0.9 }, { text: 'then', start: 1, end: 1.2 }, { text: 'TDD.', start: 1.3, end: 1.7 }];

test('a word of a Line starts when its word timing says, or by its spoken characters without them', () => {
  // 15 of the Line's 18 spoken characters come before "TDD".
  expect(wordInLine(build, 'TDD').at).toBeCloseTo(2 * 15 / 18, 6);
  expect(wordInLine({ ...build, words: buildWords }, 'tdd').at).toBeCloseTo(1.3, 6);
  expect(wordInLine({ ...build, words: buildWords }, 'to-spec').at).toBeCloseTo(0.4, 6);
  // 7 of the Line's 9 characters come before 工单.
  expect(wordInLine({ id: 'plan', text: '先写规格，再拆成工单。', duration: 1.8 }, '工单').at).toBeCloseTo(1.4, 6);
});

test('each word of a Line is looked for after the one before, and a word the Line does not say fails naming the Line', () => {
  const twice = { id: 'twice', text: 'TDD first, then TDD again.', duration: 2.2 };
  const first = wordInLine(twice, 'TDD'), second = wordInLine(twice, 'TDD', first.next);
  expect(first.at).toBe(0);
  // 12 of the Line's 20 spoken characters come before the second "TDD".
  expect(second.at).toBeCloseTo(2.2 * 12 / 20, 6);
  expect(() => wordInLine(twice, 'TDD', second.next)).toThrow(`Line 'twice' does not say 'TDD' after the word before; its text is "TDD first, then TDD again."`);
  expect(() => wordInLine(build, 'tickets')).toThrow(`Line 'build' does not say 'tickets'; its text is "First to-spec, then TDD."`);
  // İ lowercases to two characters; the match still counts the Line's own characters.
  const istanbul = { id: 'city', text: 'İstanbul, then Ankara.', duration: 1.9 };
  expect(wordInLine(istanbul, 'ankara').at).toBeCloseTo(1.9 * 12 / 18, 6);
});

test('Chinese Lines break at about 16 characters, one row to a cue unless maxRows asks for more', () => {
  const lines = withRows([{ id: 'a', text: '先打开编辑器然后给标题选一个颜色再点击保存按钮就能看到效果', start: 0, duration: 6 }], 'zh-CN');
  const cues = subtitleCues(lines);
  expect(cues).toHaveLength(2);
  expect(cues.map(c => c.rows.length)).toEqual([1, 1]);
  for (const row of cues.flatMap(c => c.rows)) expect(Array.from(row).length).toBeLessThanOrEqual(16);
  expect(subtitleCues(lines, { maxRows: 2 })[0].rows).toHaveLength(2);
});

const english = 'Open the settings page from the dashboard menu and pick a dark theme for the editor.';
const chinese = '先打开编辑器然后给标题选一个颜色再点击保存按钮就能看到效果';
const rowsIn = (edit, text, language) => withRows([{ id: 'a', text, start: 0, duration: 9 }], language, edit, BUILTINS.subtitles.params.fontSize)[0].rows;
const portrait = subtitles => withDefaults({ output: { width: 2160, height: 3840 }, subtitles });

test('a 16:9 Final at the built-in font size breaks Subtitle rows at 42 characters, or 16 in Chinese, as before', () => {
  for (const edit of [withDefaults({}), withDefaults({ output: { width: 1920, height: 1080 }, subtitles: { fontSize: 56 } })]) {
    expect(rowsIn(edit, english, 'en')).toEqual(['Open the settings page from the dashboard', 'menu and pick a dark theme for the editor.']);
    expect(rowsIn(edit, chinese, 'zh-CN')).toEqual(['先打开编辑器然后给标题选一个颜', '色再点击保存按钮就能看到效果']);
  }
});

test('a Korean word in an English Line counts a full em only for itself, so a 16:9 Final breaks the Line as before', () => {
  const mixed = 'Open the settings page, type 설정 into the search box and pick a dark theme for the editor.';
  const korean = '설정 페이지를 열고 편집기의 어두운 테마를 고른 다음 저장을 누르세요';
  const sixteenByNine = withDefaults({ output: { width: 3840, height: 2160 } });
  expect(rowsIn(sixteenByNine, mixed, 'en')).toEqual(subtitleRows(mixed, 42));
  expect(rowsIn(sixteenByNine, korean, 'ko')).toEqual(subtitleRows(korean, 16));
});

test('Subtitle rows of a portrait Final hold what fits 90% of its width at the Subtitles font size', () => {
  // 2160x3840 is 1080 x 1920 in 1080p units; 90% of 1080 is 972 px, 37 Latin characters at 52 px (half an em each).
  expect(rowsIn(portrait({ fontSize: 52 }), english, 'en')).toEqual(['Open the settings page from', 'the dashboard menu and pick a', 'dark theme for the editor.']);
  expect(rowsIn(portrait({ fontSize: 52 }), 'Open the settings page from the menu, then pick a theme.', 'en'))
    .toEqual(['Open the settings page from the menu,', 'then pick a theme.']);
  // CJK characters take a full em: 18 fit, capped at today's 16.
  expect(rowsIn(portrait({ fontSize: 52 }), chinese, 'zh-CN')).toEqual(['先打开编辑器然后给标题选一个颜', '色再点击保存按钮就能看到效果']);
  // A larger font fits fewer: 972 / 72 is 13.5 ems, 13 CJK characters and 27 Latin ones. Hangul takes
  // a full em too and a space half of one, so a row of Korean holds 12 syllables and 3 spaces.
  expect(rowsIn(portrait({ fontSize: 72 }), chinese, 'zh-CN')).toEqual(['先打开编辑器然后给标', '题选一个颜色再点击保', '存按钮就能看到效果']);
  expect(rowsIn(portrait({ fontSize: 72 }), '설정 페이지를 열고 편집기의 어두운 테마를 고른 다음 저장을 누르세요', 'en'))
    .toEqual(['설정 페이지를 열고 편집기의', '어두운 테마를 고른 다음', '저장을 누르세요']);
  expect(rowsIn(portrait({ fontSize: 72 }), english, 'en')).toEqual(['Open the settings page', 'from the dashboard menu', 'and pick a dark theme', 'for the editor.']);
  // Subtitles drawn by other code are sized as the built-in's 56 px are: 34 characters.
  expect(rowsIn(portrait({ draw: 'my-subtitles.js' }), 'Open the settings page from the menu, then pick a theme.', 'en'))
    .toEqual(['Open the settings page from', 'the menu, then pick a theme.']);
});

test("the Edit's maxChars sets the Subtitle row width, whatever the Final's size", () => {
  const rows = ['Open the settings', 'page from the', 'dashboard menu and', 'pick a dark theme', 'for the editor.'];
  expect(rowsIn(portrait({ fontSize: 52, maxChars: 20 }), english, 'en')).toEqual(rows);
  expect(rowsIn(withDefaults({ subtitles: { maxChars: 20 } }), english, 'en')).toEqual(rows);
});

test('a short cue stays at least a second, taking time from the next cue or the silence after', () => {
  const words = [...wordsOf('Open the editor from the dashboard menu', 0, 0.5), ...wordsOf('Then pick a color and press save', 0.5, 3)];
  const [first, second] = subtitleCues(withRows([{ id: 'a', text: sentences, start: 0, duration: 3, words }]));
  expect(first.end).toBeCloseTo(1, 6);
  expect(second.start).toBeCloseTo(1, 6);
  const [alone] = subtitleCues(withRows([{ id: 'a', text: 'Hi.', start: 0, duration: 0.3 }, { id: 'b', text: 'Next.', start: 0.8, duration: 1 }]));
  expect(alone.end).toBe(0.8);
});

test('Lines that overlap, start early or run past the end are named with the seconds involved', () => {
  const lines = [{ id: 'b', start: 3, duration: 2 }, { id: 'a', start: 1, duration: 2.5 }, { id: 'c', start: 9, duration: 2 }];
  expect(lineProblems(lines, 10)).toEqual(["Line 'a' overlaps 'b' by 0.50 s", "Line 'c' runs 1.00 s past the end of the Final"]);
  expect(lineProblems([{ id: 'a', start: -0.2, duration: 1 }], 10)).toEqual(["Line 'a' starts 0.20 s before the Take"]);
  expect(lineProblems([{ id: 'a', start: 0, duration: 1 }, { id: 'b', start: 1, duration: 1 }], 2)).toEqual([]);
});

test('a span of Sound that overlaps a Line in the Final is named with the seconds involved; one that only touches it is not', () => {
  const take = { fastForward: [], map: timeMap([], 10), duration: 10 };
  const lines = [{ id: 'early', start: 0, duration: 1.5 }, { id: 'a', start: 3, duration: 2 }, { id: 'after', start: 4.5, duration: 1 }, { id: 'c', start: 8, duration: 1 }];
  expect(soundProblems({ volume: 1, heard: [{ start: 2, end: 4.5 }, { start: 6 }] }, { ...take, lines })).toEqual([
    "The span of Sound from 2.00 s overlaps Line 'a' by 1.50 s of the Final; end the span before the Line, or start it after",
    "The span of Sound from 6.00 s overlaps Line 'c' by 1.00 s of the Final; end the span before the Line, or start it after",
  ]);
  // Lines are placed in Final time, so the span is moved there too: earlier, by what a fast-forward before it saves.
  const fastForward = [{ start: 4, end: 6, rate: 4 }], map = timeMap(fastForward, 10);
  expect(soundProblems({ volume: 1, heard: [{ start: 8, end: 9 }] }, { fastForward, map, duration: 10, lines: [{ id: 'late', start: map.outputAt(8) - 0.5, duration: 0.75 }] }))
    .toEqual(["The span of Sound from 8.00 s overlaps Line 'late' by 0.25 s of the Final; end the span before the Line, or start it after"]);
});

test('a span of Sound that starts at or after the end of the Take is named, as it would never be heard', () => {
  const take = { fastForward: [], map: timeMap([], 10), duration: 10, lines: [] };
  expect(soundProblems({ volume: 1, heard: [{ start: 2, end: 3 }, { start: 12 }, { start: 10, end: 11 }] }, take)).toEqual([
    'The span of Sound from 10.00 s starts at or after the end of the Take, at 10.00 s, so it is never heard; start it earlier, or remove it',
    'The span of Sound from 12.00 s starts at or after the end of the Take, at 10.00 s, so it is never heard; start it earlier, or remove it',
  ]);
});

test('a span of Sound that overlaps a Fast-forward in the Source is named with the seconds involved; one that only touches it is not', () => {
  const fastForward = [{ start: 5, end: 7, rate: 4 }], take = { fastForward, map: timeMap(fastForward, 10), duration: 10, lines: [] };
  expect(soundProblems({ volume: 1, heard: [{ start: 1, end: 5 }, { start: 7, end: 8 }] }, take)).toEqual([]);
  expect(soundProblems({ volume: 1, heard: [{ start: 6.5, end: 8 }] }, take)).toEqual(['The span of Sound from 6.50 s overlaps the fast-forward from 5.00 s by 0.50 s of the Source; end the span before the fast-forward, or start it after']);
  expect(soundProblems({ volume: 1, heard: [{ start: 4 }] }, take)).toEqual(['The span of Sound from 4.00 s overlaps the fast-forward from 5.00 s by 2.00 s of the Source; end the span before the fast-forward, or start it after']);
});

test('subtitle files time each cue to the millisecond', () => {
  const cues = [{ id: 'a', start: 1.5, end: 3.25, rows: ['Open the editor.'] }, { id: 'b', start: 3661.001, end: 3662, rows: ['Two', 'rows'] }];
  expect(toSrt(cues)).toBe('1\n00:00:01,500 --> 00:00:03,250\nOpen the editor.\n\n2\n01:01:01,001 --> 01:01:02,000\nTwo\nrows\n');
  expect(toVtt(cues)).toBe('WEBVTT\n\n00:00:01.500 --> 00:00:03.250\nOpen the editor.\n\n01:01:01.001 --> 01:01:02.000\nTwo\nrows\n');
});

test('the first Edit starts each Line where the Scenario said it; a Look keeps Subtitle styling but no Lines', () => {
  const timeline = { events: [{ type: 'say', t: 0.5, id: 'intro' }, { type: 'click', t: 1, x: 0, y: 0, box }, { type: 'say', t: 2.25, id: 'save', text: 'Save it.' }] };
  const edit = createEdit(scenarioSchema.parse({ name: 'demo', url: 'https://example.com', subtitles: { fontSize: 48 } }), timeline, []);
  expect(edit.narration).toEqual({ volume: 1, lines: [{ id: 'intro', start: 0.5 }, { id: 'save', start: 2.25 }] });
  expect(edit.camera.targets.map(target => target.t)).toEqual([1]);
  expect(edit.subtitles).toEqual({ draw: 'subtitles', burn: true, fontSize: 48 });
  const look = lookFromEdit(edit);
  expect(look).not.toHaveProperty('narration');
  expect(look.subtitles).toEqual(edit.subtitles);
  expect(applyLook(edit, { subtitles: { burn: false } })).toMatchObject({ narration: edit.narration, subtitles: { draw: 'subtitles', burn: false, fontSize: 48 } });
  expect(withDefaults({}).narration).toEqual({ volume: 1, lines: [] });
});

test('a Narration file needs unique Line ids, text and audio, and its stated durations are ignored', () => {
  const line = { id: 'intro', text: 'Hello.', audio: 'intro.wav' };
  expect(narrationSchema.parse({ language: 'zh-CN', lines: [{ ...line, duration: 9 }] }).lines[0]).toEqual(line);
  expect(narrationSchema.safeParse({ language: 'en', lines: [line, line] }).success).toBe(false);
  expect(narrationSchema.safeParse({ language: 'en', lines: [{ ...line, id: '../x' }] }).success).toBe(false);
  expect(narrationSchema.safeParse({ language: 'en', lines: [{ ...line, audio: '' }] }).success).toBe(false);
});

test('a Narration Line starts on the Start card, in the Take or on the End card, in one only, and import places each where the file says', () => {
  const line = { id: 'outro', text: 'Try it free.', audio: 'outro.wav' };
  expect(narrationSchema.parse({ language: 'en', lines: [{ ...line, endCard: 0.5 }] }).lines[0]).toEqual({ ...line, endCard: 0.5 });
  expect(narrationSchema.parse({ language: 'en', lines: [{ ...line, startCard: 0 }] }).lines[0]).toEqual({ ...line, startCard: 0 });
  expect(narrationSchema.safeParse({ language: 'en', lines: [{ ...line, endCard: -1 }] }).success).toBe(false);
  for (const two of [{ start: 2, endCard: 0.5 }, { startCard: 0, start: 2 }]) {
    const both = narrationSchema.safeParse({ language: 'en', lines: [{ ...line, ...two }] });
    expect(both.error.issues.map(issue => issue.message)).toEqual(['A Line starts on the Start card (startCard), in the Take (start) or on the End card (endCard): give one']);
  }
  const edit = withDefaults({ narration: { lines: [{ id: 'said', start: 4 }] } });
  const narration = { lines: [{ id: 'said' }, { id: 'outro', endCard: 0.5 }, { id: 'early', start: 1 }, { id: 'loose' }, { id: 'hello', startCard: 0.2 }] };
  // A card's Line waits until the Edit shows that card, which only words or a logo written into it after recording do.
  expect(placeLines(edit, narration)).toEqual({ edit: { ...edit, narration: { ...edit.narration, lines: [{ id: 'early', start: 1 }, { id: 'said', start: 4 }] } }, unplaced: ['loose'], waiting: { startCard: ['hello'], endCard: ['outro'] } });
  const carded = { ...edit, startCard: opening, endCard: { css: 'end-card', html: 'Try it free' } };
  expect(placeLines(carded, narration)).toEqual({ edit: { ...carded, narration: { ...carded.narration, lines: [{ id: 'hello', startCard: 0.2 }, { id: 'early', start: 1 }, { id: 'said', start: 4 }, { id: 'outro', endCard: 0.5 }] } }, unplaced: ['loose'], waiting: {} });
});

test('a Narration keeps the Phrases of a Line and refuses Phrases that do not join to its text', () => {
  const line = { id: 'group', text: '还有，在群里转发', audio: 'group.wav', phrases: ['还有，', '在群里', '转发'] };
  expect(narrationSchema.parse({ language: 'zh-CN', lines: [line] }).lines[0]).toEqual(line);
  const edited = narrationSchema.safeParse({ language: 'zh-CN', lines: [{ ...line, text: '还有，在微信群里转发' }] });
  expect(edited.error.issues.map(issue => issue.message))
    .toEqual(["Line 'group' has Phrases that part from its text at character 5 (群里转发, not 微信群里转发); write its Phrases again from its text"]);
});

test('Render and Looks read the built-in Subtitles with their parameters, and bundle a font they name', async () => {
  const dir = await tmp('cuetake-subtitles-');
  try {
    await fs.writeFile(join(dir, 'brand.woff2'), 'font');
    const { edit } = forRender(withDefaults({ subtitles: { fontSize: 50, files: { font: 'brand.woff2' } } }), dir);
    expect(edit.subtitles).toMatchObject({ kind: 'draw', ref: 'subtitles', fontSize: 50, stroke: '#000000', band: '', url: expect.stringMatching(/^\/files\//) });
    expect(edit.subtitles.files.font).toMatch(/^\/files\/style-\d+\.woff2$/);
    const take = join(dir, 'take');
    expect((await bundle({ subtitles: { draw: 'subtitles', files: { font: 'brand.woff2' } } }, dir, join(take, 'styles'), 'styles/')).subtitles.files.font).toBe('styles/brand.woff2');
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test('a fixed mask covers its box, padded, only during its span', () => {
  const masks = [{ effect: 'cover', box: { x: 100, y: 50, width: 200, height: 40 }, start: 1, end: 3 }];
  const track = maskTrack(masks, [], timeMap([], 5));
  expect(track.at(0.5)).toEqual([]);
  expect(track.at(1)).toEqual([{ index: 0, tab: 0, effect: 'cover', drawn: 'hide', opacity: 1, rects: [{ x: 96, y: 46, width: 208, height: 48 }], color: '#000000', padding: 4, radius: 6 }]);
  expect(track.at(2.99)).toHaveLength(1);
  expect(track.at(3)).toEqual([]);
});

test('a mask on an element covers exactly the boxes it is given at each moment, whatever its effect', () => {
  // The element, as Render followed it (follow.js), scrolls up between 0.5 s and 2 s, and is hidden from 1.5 s to 2 s.
  const elements = [{ id: 0, tab: 1, name: "getByTestId('email')", boxes: [[0.5, [10, 100, 50, 20]], [1, [10, 60, 50, 20]], [1.5], [2, [10, 20, 50, 20]]] }];
  const at = (masks, t) => maskTrack(masks, elements, timeMap([], 3)).at(t).map(mask => [mask.tab, mask.rects.map(r => r.y)]);
  const cover = [{ effect: 'cover', element: 0, padding: 0 }];
  // Before the first box it holds that box, so a mask made first thing covers the Take from its first frame.
  expect(at(cover, 0.2)).toEqual([[1, [100]]]);
  expect(at(cover, 0.97)).toEqual([[1, [100]]]);
  expect(at(cover, 1.03)).toEqual([[1, [60]]]);
  // Hidden, nothing is drawn, until it shows again.
  expect(at(cover, 1.98)).toEqual([]);
  expect(at(cover, 2)).toEqual([[1, [20]]]);
  expect(at([{ effect: 'spotlight', element: 0, padding: 0, ease: 0 }], 0.97)).toEqual([[1, [100]]]);
  expect(at([{ effect: 'highlight', element: 0, padding: 0, sweep: 0 }], 1.03)).toEqual([[1, [60]]]);
});

/**
 * A Source frame as follow.js reads it: a light page in gray, one byte per CSS pixel, with `blocks` of
 * noise drawn on it as lines of text look, blurred as Render reads one. A block's pixels come from its `seed`; `tail` gives its last
 * part, the last 30% or from `split` on, a seed of its own, so blocks sharing a seed but not a tail look
 * alike, as emails in a list do. One with a `clip`, [top, bottom], shows only between them, as in a list that scrolls.
 */
function grayPage(width, height, blocks) {
  const data = new Uint8Array(width * height).fill(245);
  for (const { x, y, w, h, seed, tail, split = 0.7, clip: [top, bottom] = [0, height] } of blocks) {
    inkBlock(data, width, Math.round(x), Math.round(y), w, h, random(seed), random(tail ?? seed), tail === undefined ? w : Math.round(w * split), Math.max(0, top), Math.min(height, bottom));
  }
  return { data: blurred(data, width, height), width, height, stride: width };
}

// The pixel loops take numbers and arrays only: blocks of the many shapes the tests give would leave
// JavaScriptCore unable to optimize them, so a test late in the run that draws many frames would take several times as long.

/** Draws a block of noise, `w` × `h` at (x, y), into `data`, a frame `width` wide, between rows `top` and `bottom`. */
function inkBlock(data, width, x, y, w, h, head, rest, split, top, bottom) {
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
    const ink = (c < split ? head : rest)() < 0.35, X = x + c, Y = y + r;
    if (X >= 0 && Y >= top && X < width && Y < bottom) data[Y * width + X] = ink ? 40 : 245;
  }
}

/** `data` blurred by a 3×3 box, as Render reads a Source frame. */
function blurred(data, width, height) {
  const out = new Uint8Array(data);
  for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) {
    let sum = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) sum += data[(y + dy) * width + x + dx];
    out[y * width + x] = Math.round(sum / 9);
  }
  return out;
}

/**
 * Follows `elements` through frames at 60 a second from 0 to `until`, each drawn by `blocksAt(s)`, as Render
 * does for a Tab: the followed elements and what could not be followed.
 */
function followThrough(elements, blocksAt, { until = 2, drift = DRIFT.page, width = 400, height = 300 } = {}) {
  const spans = new Map(elements.map(element => [element.id, [[0, Infinity]]]));
  const follow = follower(elements, { width, height, drift, spans });
  for (let i = 0; i <= Math.round(until * 60); i++) follow.push(i / 60, grayPage(width, height, blocksAt(i / 60)));
  return follow.end();
}

/** The boxes a followed element holds at Source second `s`, as [x, y] of each, to the pixel. */
const followedAt = (element, s) => element.boxes.findLast(sample => sample[0] <= s + 1e-9).slice(1).map(box => [Math.round(box[0]) + 0, Math.round(box[1]) + 0]);

test('an element that holds still is masked where the Timeline places it', () => {
  const email = { x: 100, y: 120, w: 60, h: 12, seed: 7 };
  const { elements } = followThrough([{ id: 0, tab: 0, name: "getByText('ada@example.com')", boxes: [[0, [100, 120, 60, 12]]] }], () => [email]);
  expect([0, 0.5, 1.9].map(s => followedAt(elements[0], s))).toEqual([[[100, 120]], [[100, 120]], [[100, 120]]]);
  expect(elements[0].boxes.at(-1)[1]).toEqual([100, 120, 60, 12]);
});

test('an element that goes away where it stood, dimmed first, is masked where it stood until the Source drops it', () => {
  // A dialog's backdrop dims the email from 0.9 s; the page leaves at 1 s, which its Source shows at 1.06 s.
  const email = { x: 100, y: 120, w: 60, h: 12, seed: 7 }, at = s => s < 0.9 ? [email] : s < 1.06 ? [{ ...email, seed: 8 }] : [];
  const { elements } = followThrough([{ id: 0, tab: 0, name: "getByText('ada@example.com')", boxes: [[0, [100, 120, 60, 12]], [1]] }], at);
  expect([0.95, 1.05].map(s => followedAt(elements[0], s))).toEqual([[[100, 120]], [[100, 120]]]);
  expect(followedAt(elements[0], 1.5)).toEqual([]);
  expect(elements[0].lost).toEqual([]);
});

test('an element gone from a page that then holds still masks nothing while its Source holds that frame', () => {
  // The page routes away at 1 s; its Source shows the new page at 1.06 s, then nothing new until 4 s.
  const email = { x: 100, y: 120, w: 60, h: 12, seed: 7 }, other = { x: 20, y: 20, w: 80, h: 20, seed: 3 };
  const times = [...Array.from({ length: 61 }, (_, i) => i / 60), 1.06, 4];
  const follow = follower([{ id: 0, tab: 0, name: "getByText('ada@example.com')", boxes: [[0, [100, 120, 60, 12]], [1]] }], { width: 400, height: 300, drift: DRIFT.page, spans: new Map([[0, [[0, Infinity]]]]) });
  for (const s of times) follow.push(s, grayPage(400, 300, s < 1.06 ? [email] : [other]));
  const { elements } = follow.end();
  expect([1.06, 3].map(s => followedAt(elements[0], s))).toEqual([[], []]);
  expect(elements[0].lost).toEqual([]);
});

test('a Mask over a still page is drawn where the frame its Source still shows places the element', () => {
  // The page changes until 0.5 s and again from 6 s; the Source has no frame between, and the Mask's span,
  // from 3 s to 5 s, starts after the Director first noted the element, at 3 s.
  const email = { x: 100, y: 120, w: 60, h: 12, seed: 7 }, boxes = [[3, [100, 120, 60, 12]]];
  const follow = follower([{ id: 0, tab: 0, name: "getByText('ada@example.com')", boxes }], { width: 400, height: 300, drift: DRIFT.page, spans: new Map([[0, [[3, 5]]]]) });
  for (const s of [...Array.from({ length: 31 }, (_, i) => i / 60), ...Array.from({ length: 31 }, (_, i) => 6 + i / 60)]) follow.push(s, grayPage(400, 300, [email]));
  const { elements } = follow.end();
  expect([3, 4, 5].map(s => followedAt(elements[0], s))).toEqual([[[100, 120]], [[100, 120]], [[100, 120]]]);
  expect(elements[0].lost).toEqual([]);
});

test('a Mask made as the page last drew follows its element through a scroll, learned from the frame its Source holds until then', () => {
  // The page draws its last frame at 0.6 s, and the Director first notes the email just after, at 0.61 s. Its
  // Source shows nothing new until the page scrolls the email up from 1.7 s to 2.2 s, a box each frame,
  // and nothing again until 5 s.
  const y = s => Math.round(s < 1.7 ? 250 : s > 2.2 ? 50 : 250 - 200 * Math.sin((s - 1.7) / 0.5 * Math.PI / 2));
  const scroll = Array.from({ length: 31 }, (_, i) => 1.7 + i / 60);
  const boxes = [[0.61, [100, 250, 60, 12]], ...scroll.map(s => [s, [100, y(s), 60, 12]])];
  const follow = follower([{ id: 0, tab: 0, name: "locator('.key')", boxes }], { width: 400, height: 300, drift: DRIFT.page, spans: new Map([[0, [[0, Infinity]]]]) });
  for (const s of [...Array.from({ length: 37 }, (_, i) => i / 60), ...scroll, 5]) follow.push(s, grayPage(400, 300, [{ x: 100, y: y(s), w: 60, h: 12, seed: 7 }]));
  const { elements } = follow.end();
  expect(elements[0].lost).toEqual([]);
  expect(scroll.map(s => followedAt(elements[0], s))).toEqual(scroll.map(s => [[100, y(s)]]));
});

test('a Mask follows its element as a scroll brings it into view, learned from the frame its Source holds once the page stops', () => {
  // The email lies below the view until the page scrolls it up from 1.7 s to 2.2 s, a box each frame; then
  // the page holds still and its Source shows nothing new until 5 s.
  const y = s => Math.round(s < 1.7 ? 340 : s > 2.2 ? 100 : 340 - 240 * Math.sin((s - 1.7) / 0.5 * Math.PI / 2));
  const scroll = Array.from({ length: 31 }, (_, i) => 1.7 + i / 60);
  const boxes = [[0.61, [100, 340, 60, 12]], ...scroll.map(s => [s, [100, y(s), 60, 12]])];
  const follow = follower([{ id: 0, tab: 0, name: "locator('.guest')", boxes }], { width: 400, height: 300, drift: DRIFT.page, spans: new Map([[0, [[0, Infinity]]]]) });
  for (const s of [...Array.from({ length: 37 }, (_, i) => i / 60), ...scroll, 5]) follow.push(s, grayPage(400, 300, [{ x: 100, y: y(s), w: 60, h: 12, seed: 7 }]));
  const { elements } = follow.end();
  expect(elements[0].lost).toEqual([]);
  const shown = scroll.filter(s => y(s) <= 288);
  expect(shown.map(s => followedAt(elements[0], s))).toEqual(shown.map(s => [[100, y(s)]]));
});

test('a Mask over a Tab whose Source lags the Timeline past its drift follows its element or is lost', () => {
  // The Timeline notes a scroll from 1 s to 1.3 s; a busy machine's Source shows each move 0.3 s later. A
  // still page adds no frame, so its Source has one each 60th of a second while a spinner turns until 0.5 s,
  // then one each 60th of a second it shows the scroll. A row like the key's lies just above it.
  const y = t => Math.round(t < 1 ? 250 : t > 1.3 ? 50 : 250 - 200 * Math.sin((t - 1) / 0.3 * Math.PI / 2));
  const boxes = [[0, [100, 250, 60, 12]], ...Array.from({ length: 19 }, (_, i) => 1 + i / 60).map(t => [t, [100, y(t), 60, 12]])];
  const times = [...Array.from({ length: 31 }, (_, i) => i / 60), ...Array.from({ length: 19 }, (_, i) => 1.3 + 1 / 60 + i / 60), 3];
  const follow = follower([{ id: 0, tab: 0, name: "locator('.key')", boxes }], { width: 400, height: 300, drift: DRIFT.page, spans: new Map([[0, [[0, Infinity]]]]) });
  const page = s => [{ x: 100, y: y(s - 0.3), w: 60, h: 12, seed: 7 }, { x: 100, y: y(s - 0.3) - 18, w: 60, h: 12, seed: 7, tail: 9 }, { x: 300, y: 20, w: 20, h: 20, seed: s < 0.5 ? Math.round(s * 60) + 100 : 99 }];
  for (const s of times) follow.push(s, grayPage(400, 300, page(s)));
  const [element] = follow.end().elements;
  const lost = s => element.lost.some(({ from, until }) => s >= from - 1e-9 && s <= until + 1e-9);
  const off = times.filter(s => { const at = followedAt(element, s); return at.length !== 1 || Math.abs(at[0][1] - y(s - 0.3)) > 2; });
  expect(off.filter(s => !lost(s))).toEqual([]);
});

test('a Mask follows its element where the Source shows it, though an App\'s Timeline notes the move late', () => {
  // The App draws the email at its new place at 1 s; Accessibility reports it there only at 1.3 s.
  const email = { w: 60, h: 12, seed: 7 }, at = s => [{ ...email, ...(s < 1 ? { x: 100, y: 120 } : { x: 220, y: 200 }) }];
  const { elements } = followThrough([{ id: 0, tab: 0, name: "getByText('ada@example.com')", boxes: [[0, [100, 120, 60, 12]], [1.3, [220, 200, 60, 12]]] }], at, { drift: DRIFT.apps });
  expect([0.98, 1, 1.15, 1.29, 1.5].map(s => followedAt(elements[0], s))).toEqual([[[100, 120]], [[220, 200]], [[220, 200]], [[220, 200]], [[220, 200]]]);
  expect(elements[0].lost).toEqual([]);
});

test('a Mask follows its element through a scroll whose ends alone the Timeline notes', () => {
  // The App scrolls the email from y 250 to y 30 between 1 s and 1.25 s; the Timeline has its box only before and after.
  const y = s => Math.round(s < 1 ? 250 : s > 1.25 ? 30 : 250 - 220 * (s - 1) / 0.25);
  const { elements } = followThrough([{ id: 0, tab: 0, name: "getByText('ada@example.com')", boxes: [[0, [100, 250, 60, 12]], [1.4, [100, 30, 60, 12]]] }], s => [{ x: 100, y: y(s), w: 60, h: 12, seed: 7 }], { drift: DRIFT.apps });
  const frames = Array.from({ length: 21 }, (_, i) => 0.95 + i / 60);
  expect(frames.map(s => followedAt(elements[0], s))).toEqual(frames.map(s => [[100, y(s)]]));
  expect(elements[0].lost).toEqual([]);
});

test('a Mask stays on its element among rows that look like it as they scroll', () => {
  // Twelve emails 24 px apart share how they start; the third is masked. The list scrolls up 120 px from 1 s to 1.2 s.
  const top = s => Math.round(s < 1 ? 40 : s > 1.2 ? -80 : 40 - 120 * (s - 1) / 0.2);
  const rows = s => Array.from({ length: 12 }, (_, i) => ({ x: 100, y: top(s) + 24 * i, w: 80, h: 12, seed: 3, tail: 100 + i }));
  const { elements } = followThrough([{ id: 0, tab: 0, name: "getByText('cy@example.com')", boxes: [[0, [100, 88, 80, 12]], [1.3, [100, -32, 80, 12]]] }], rows, { drift: DRIFT.apps });
  expect([0.5, 1.05, 1.1, 1.15].map(s => followedAt(elements[0], s))).toEqual([0.5, 1.05, 1.1, 1.15].map(s => [[100, top(s) + 48]]));
});

test('a Mask follows its element out of the frame and leaves nothing behind', () => {
  // The email scrolls up out of the frame from 1 s to 1.2 s; the Timeline loses it only at 1.3 s.
  const y = s => Math.round(s < 1 ? 100 : 100 - 600 * (s - 1));
  const { elements } = followThrough([{ id: 0, tab: 0, name: "getByText('ada@example.com')", boxes: [[0, [100, 100, 60, 12]], [1.3]] }], s => [{ x: 100, y: y(s), w: 60, h: 12, seed: 7 }], { drift: DRIFT.apps });
  // It shows whole at 1 + 10/60 s, and the Mask is on it; the next frame shows too little of it, and carries it on.
  expect(followedAt(elements[0], 1.1)).toEqual([[100, 40]]);
  expect(followedAt(elements[0], 1 + 10 / 60)).toEqual([[100, 0]]);
  expect(followedAt(elements[0], 1 + 11 / 60)).toEqual([[100, -10]]);
  for (const s of [1.2, 1.25, 1.35]) expect(followedAt(elements[0], s).every(([, top]) => top + 12 <= 0)).toBe(true);
  expect(elements[0].lost).toEqual([]);
});

test('a Mask on an element the page has scrolled out of view draws nothing, though the Timeline still places it', () => {
  // The page scrolls the email up out of view from 1 s; Capture goes on noting its box above the viewport, where it
  // moves from side to side every 0.3 s.
  const y = s => Math.round(s < 1 ? 100 : Math.max(-300, 100 - 900 * (s - 1))), x = s => s < 1.5 || Math.floor(s / 0.3) % 2 ? 100 : 250;
  const boxes = Array.from({ length: 181 }, (_, i) => [i / 60, [x(i / 60), y(i / 60), 60, 12]]);
  const { elements } = followThrough([{ id: 0, tab: 0, name: "getByText('ada@example.com')", boxes }], s => [{ x: x(s - 4 / 60), y: y(s - 4 / 60), w: 60, h: 12, seed: 7 }], { until: 3 });
  expect([1.5, 2.2, 2.9].map(s => followedAt(elements[0], s).filter(([, top]) => top + 12 > 0))).toEqual([[], [], []]);
  expect(elements[0].lost).toEqual([]);
});

test('a Mask stays where the Timeline holds its element still, though the frame no longer shows it there', () => {
  // A menu opens over the email from 1 s to 1.5 s: the frame shows the menu there, the Timeline still the email.
  const email = { x: 100, y: 120, w: 60, h: 12, seed: 7 }, menu = { x: 90, y: 110, w: 120, h: 60, seed: 50 };
  const { elements } = followThrough([{ id: 0, tab: 0, name: "getByText('ada@example.com')", boxes: [[0, [100, 120, 60, 12]]] }], s => s >= 1 && s < 1.5 ? [email, menu] : [email]);
  expect([1.2, 1.6].map(s => followedAt(elements[0], s))).toEqual([[[100, 120]], [[100, 120]]]);
  expect(elements[0].lost).toEqual([]);
});

test('a moving element no frame shows is lost there, at the Timeline\'s place', () => {
  // The field changes every frame as it scrolls, as one typed into does, alone on a blank page, so no frame of the scroll shows it as before or after.
  const y = s => Math.round(s < 1 ? 200 : s > 1.25 ? 100 : 200 - 400 * (s - 1));
  const at = s => [{ x: 100, y: y(s), w: 60, h: 12, seed: s < 1 ? 7 : s > 1.25 ? 8 : 1000 + Math.round(s * 60) }];
  const { elements } = followThrough([{ id: 0, tab: 0, name: "getByRole('textbox')", boxes: [[0, [100, 200, 60, 12]], [1.1, [100, 160, 60, 12]], [1.3, [100, 100, 60, 12]]] }], at);
  expect(elements[0].boxes.findLast(sample => sample[0] <= 1.2)[1]).toEqual([100, 160, 60, 12]);
  expect(elements[0].lost.map(({ from, until }) => [+from.toFixed(2), +until.toFixed(2)])).toEqual([[1, 1.25]]);
});

test('a Mask in a list of look-alike rows stays on its own row as the list scrolls it out of view', () => {
  // Rows 36 px apart, each a border line and an email; the emails look alike, sharing all but their ends, as
  // ana.lopez40@ and ben.kim41@example.com do. The list pages up 300 px from 1 s to 1.25 s, taking the masked
  // email, on the row at 100, out of view; an App's Timeline notes only where the scroll ends.
  const top = s => Math.round(s < 1 ? 0 : s > 1.25 ? -300 : -1200 * (s - 1));
  const rows = s => Array.from({ length: 20 }, (_, i) => [{ x: 0, y: top(s) + i * 36, w: 400, h: 1, seed: 1 }, { x: 100, y: top(s) + i * 36 + 12, w: 60, h: 12, seed: 7, tail: i === 2 ? 99 : 40 + i }]).flat();
  const { elements } = followThrough([{ id: 0, tab: 0, name: "getByText('maria.lopez@example.com')", boxes: [[0, [100, 84, 60, 12]], [1.3, [100, -216, 60, 12]]] }], rows, { drift: DRIFT.apps });
  const frames = Array.from({ length: 40 }, (_, i) => 0.9 + i / 60);
  // Each frame masks the email's own row while it shows, and nothing once it has left.
  expect(frames.map(s => followedAt(elements[0], s).filter(([, y]) => y + 12 > 0))).toEqual(frames.map(s => top(s) + 84 + 12 > 0 ? [[100, top(s) + 84]] : []));
  expect(elements[0].lost).toEqual([]);
});

test('every effect masks its element at one place, though a frame shows another just like it', () => {
  // The email shows twice, the same, 40 px apart in one column, and both scroll up together; the Timeline notes the one it found at the scroll's ends.
  const y = s => Math.round(s < 1 ? 200 : s > 1.25 ? 100 : 200 - 400 * (s - 1));
  const at = s => [{ x: 40, y: y(s), w: 60, h: 12, seed: 7 }, { x: 40, y: y(s) + 40, w: 60, h: 12, seed: 7 }];
  const { elements } = followThrough([{ id: 0, tab: 0, name: "getByText('ada@example.com')", boxes: [[0, [40, 200, 60, 12]], [1.3, [40, 100, 60, 12]]] }], at, { drift: DRIFT.apps });
  const frames = [0.5, 1.05, 1.1, 1.2, 1.5];
  expect(frames.map(s => followedAt(elements[0], s))).toEqual(frames.map(s => [[40, y(s)]]));
  const shown = (effect, t) => maskTrack([{ effect, element: 0, padding: 0, ease: 0, sweep: 0 }], elements, timeMap([], 3)).at(t)[0].rects.length;
  expect(['cover', 'blur', 'spotlight', 'highlight'].map(effect => shown(effect, 1.1))).toEqual([1, 1, 1, 1]);
});

test('an element that a jump takes out of view is gone at once, though the Timeline notes it later', () => {
  // The App pages down at 1 s with no animation; the Timeline notes it at 1.3 s.
  const rows = s => Array.from({ length: 20 }, (_, i) => ({ x: 100, y: 12 + i * 36 - (s < 1 ? 0 : 300), w: 60, h: 12, seed: 20 + i }));
  const { elements } = followThrough([{ id: 0, tab: 0, name: "getByText('ada@example.com')", boxes: [[0, [100, 84, 60, 12]], [1.3, [100, -216, 60, 12]]] }], rows, { drift: DRIFT.apps });
  expect([0.95, 1, 1.1, 1.25, 1.5].map(s => followedAt(elements[0], s).filter(([, y]) => y + 12 > 0))).toEqual([[[100, 84]], [], [], [], []]);
  expect(elements[0].lost).toEqual([]);
});

test('a Mask made before its passage shows covers it from the first frame that shows it, however late the Timeline notes it', () => {
  // The Mask is made at 0.5 s and the text pasted at 0.7 s, then scrolled up 60 px from 1 s to 1.25 s; Accessibility gives the passage a box at 2 s.
  const y = s => Math.round(s < 1 ? 120 : s > 1.25 ? 60 : 120 - 240 * (s - 1));
  const follow = follower([{ id: 0, tab: 0, name: "getByRole('AXTextArea')", text: 'ada@example.com', boxes: [[0.5], [2, [[100, 60, 60, 12]]]] }], { width: 400, height: 300, drift: DRIFT.apps, spans: new Map([[0, [[0.5, Infinity]]]]) });
  for (let i = 0; i <= 180; i++) follow.push(i / 60, grayPage(400, 300, i < 42 ? [] : [{ x: 100, y: y(i / 60), w: 60, h: 12, seed: 7 }]));
  const [element] = follow.end().elements, at = s => element.boxes.findLast(sample => sample[0] <= s + 1e-9).slice(1);
  expect([0.5, 0.68].map(at)).toEqual([[], []]);
  expect([0.7, 0.9, 1.1, 1.2, 1.5, 2.5].map(at)).toEqual([0.7, 0.9, 1.1, 1.2, 1.5, 2.5].map(s => [[[100, y(s), 60, 12]]]));
  expect(element.lost).toEqual([]);
});

test('an element that comes into a page or App is masked from the frame that shows it or the moment the Timeline notes it, not before', () => {
  // A menu holding the email opens over other text at 1 s and, closed at 2 s, again at 3 s. An App's Timeline notes each 0.2 s late, a page's 0.06 s early.
  const open = s => (s >= 1 && s < 2) || s >= 3, frames = [0.7, 0.9, 0.98, 1, 1.1, 1.9, 2.7, 2.98, 3, 3.3];
  const at = s => [{ x: 80, y: 118, w: 200, h: 12, seed: 5 }, ...open(s) ? [{ x: 100, y: 120, w: 60, h: 12, seed: 7 }] : []];
  for (const [drift, late] of [[DRIFT.apps, 0.2], [DRIFT.page, -0.06]]) {
    const { elements } = followThrough([{ id: 0, tab: 0, name: "getByText('ada@example.com')", boxes: [[0], [1 + late, [100, 120, 60, 12]], [2 + late], [3 + late, [100, 120, 60, 12]]] }], at, { drift, until: 4 });
    // Once noted it is masked though the frame does not show it yet, as while it fades in.
    expect(frames.map(s => followedAt(elements[0], s))).toEqual(frames.map(s => open(s) || open(s - late) ? [[100, 120]] : []));
  }
});

test('following tells which Masks began when their element already showed', () => {
  // The email shows from 1 s on; Masks on it begin at 0.5 s, as the page still has none, and at 1.5 s and 2.2 s, on a frame the still page has held since 2 s.
  const follow = follower([{ id: 0, tab: 0, name: "getByText('ada@example.com')", boxes: [[0.5], [1, [100, 120, 60, 12]]] }], { width: 400, height: 300, drift: DRIFT.page, spans: new Map([[0, [[0.5, 1.2], [1.5, 2], [2.2, 4]]]]) });
  for (const s of [...Array.from({ length: 121 }, (_, i) => i / 60), 4]) follow.push(s, grayPage(400, 300, s < 1 ? [] : [{ x: 100, y: 120, w: 60, h: 12, seed: 7 }]));
  expect(follow.end().elements[0].alreadyShown).toEqual([1.5, 2.2]);
});

test('a blur or cover made when its element already showed is warned about, naming it and when it began', () => {
  const elements = [{ id: 0, tab: 0, name: "getByText('Account')", boxes: [[0, [100, 120, 60, 12]]] }, { id: 1, tab: 0, name: "getByRole('AXTextArea')", text: 'ada@example.com', boxes: [[1.1, [[100, 120, 60, 12]]]] }];
  const masks = [{ effect: 'blur', element: 0 }, { effect: 'cover', element: 1, start: 1.081 }, { effect: 'highlight', element: 1, start: 1.081 }, { effect: 'cover', element: 0, start: 2 }];
  // What render.json says of each Mask.
  const drawn = [{ alreadyShown: true }, { alreadyShown: true }, { alreadyShown: true }, {}];
  expect(maskWarnings(masks, elements, drawn)).toEqual([
    "Mask 1 (cover from 1.08 s) began when 'ada@example.com' in getByRole('AXTextArea') already showed, so the Final shows it uncovered before 1.08 s of the Take: call d.mask before the step that shows it and record again, or start the Mask earlier in edit.json",
  ]);
  expect(maskWarnings(masks, elements)).toEqual([]);
});

test('an element scrolled out of view that Chromium gives a box one pixel high at the edge masks nothing', () => {
  // Below an 80 px toolbar the list scrolls up 120 px from 1 s to 1.25 s, taking the email under the toolbar; Accessibility then clamps its box to the toolbar's edge.
  const y = s => Math.round(s < 1 ? 160 : s > 1.25 ? 40 : 160 - 480 * (s - 1));
  const at = s => [...Array.from({ length: 8 }, (_, i) => ({ x: 100, y: y(s) + i * 36, w: 60, h: 12, seed: 7 + i })), { x: 0, y: 0, w: 400, h: 80, seed: 3 }];
  const { elements } = followThrough([{ id: 0, tab: 0, name: "getByText('ada@example.com')", boxes: [[0, [100, 160, 60, 12]], [1.3, [100, 80, 60, 1]]] }], at, { drift: DRIFT.apps, until: 3 });
  expect([0.5, 1.1, 1.5, 2, 2.9].map(s => followedAt(elements[0], s))).toEqual([[[100, 160]], [[100, y(1.1)]], [], [], []]);
  expect(elements[0].lost).toEqual([]);
});

test('an element that a jump brings into view masks nothing before the Source shows it', () => {
  // The App jumps back to the top at 1.2 s, which its Timeline notes a little before its Source shows it.
  const rows = s => Array.from({ length: 20 }, (_, i) => ({ x: 100, y: 12 + i * 36 - (s < 1.2 ? 300 : 0), w: 60, h: 12, seed: 20 + i }));
  const { elements } = followThrough([{ id: 0, tab: 0, name: "getByText('ada@example.com')", boxes: [[0, [100, -216, 60, 12]], [1.17, [100, 84, 60, 12]]] }], rows, { drift: DRIFT.apps });
  expect([0.5, 0.9, 1.1, 1.18, 1.2, 1.5].map(s => followedAt(elements[0], s).filter(([, y]) => y + 12 > 0))).toEqual([[], [], [], [], [[100, 84]], [[100, 84]]]);
  expect(elements[0].lost).toEqual([]);
});

test('an element that scrolls out as the Timeline drops it is never masked where it was', () => {
  // The list scrolls down from 1 s, ever faster: the email shows for two frames more, then is out below; the Timeline notes only that it is gone, at 1.02 s.
  const y = s => { const frame = Math.round((s - 1) * 60); return frame < 0 ? 160 : [180, 220, 400][frame] ?? 560; };
  const rows = s => Array.from({ length: 24 }, (_, i) => ({ x: 100, y: y(s) + (i - 16) * 36, w: 60, h: 12, seed: 20 + i }));
  const { elements } = followThrough([{ id: 0, tab: 0, name: "getByText('ada@example.com')", boxes: [[0, [100, 160, 60, 12]], [1.02]] }], rows, { drift: DRIFT.apps });
  expect([0.95, 1, 1 + 1 / 60].map(s => followedAt(elements[0], s))).toEqual([[[100, 160]], [[100, 180]], [[100, 220]]]);
  const after = Array.from({ length: 30 }, (_, i) => 1 + (i + 2) / 60);
  expect(after.flatMap(s => followedAt(elements[0], s)).filter(([, top]) => top <= 220)).toEqual([]);
  expect(elements[0].lost).toEqual([]);
});

/** A Timeline that samples `boxAt` each frame from 0 to `until`, as a page's probe does, whenever it changes. */
const probed = (boxAt, until) => Array.from({ length: until * 60 + 1 }, (_, i) => [i / 60, ...boxAt(i / 60)]).filter((sample, i, all) => !i || JSON.stringify(sample.slice(1)) !== JSON.stringify(all[i - 1].slice(1)));

test('an element in a list that scrolls is masked over just the part of it that shows there', () => {
  // A list from y 80 to 280. Its row rests with 5 of its 20 px below the list's top edge, scrolls in over 2.5 s, rests, then scrolls out of it again, each frame shown twice.
  const top = s => Math.round(s < 1 ? 65 : s < 3.5 ? 65 + 40 * (s - 1) : s < 4.5 ? 165 : Math.max(20, 165 - 80 * (s - 4.5)));
  const twice = s => Math.floor(s * 30 + 1e-6) / 30, clip = [80, 280];
  const rows = s => Array.from({ length: 9 }, (_, i) => ({ x: 100, y: top(twice(s)) + (i - 2) * 36, w: 120, h: 20, seed: 20 + i, clip }));
  const { elements } = followThrough([{ id: 0, tab: 0, name: "getByText('ada@example.com')", boxes: probed(s => [[100, top(twice(s)), 120, 20, 90, 80, 200, 200]], 7) }], rows, { until: 7 });
  for (let i = 0; i <= 420; i++) {
    const s = i / 60, y = Math.max(80, top(twice(s))), height = top(twice(s)) + 20 - y, [box] = elements[0].boxes.findLast(sample => sample[0] <= s + 1e-9).slice(1);
    // Where less than half of it shows, it is carried along its motion, a few pixels off; under 4 px, too little to read, it goes unmasked.
    if (height >= 10 || s < 1) expect([s, ...box ?? []].map(Math.round)).toEqual([s, 100, y, 120, height].map(Math.round));
    else if (height >= 7) { expect([s, box[1]]).toEqual([s, 80]); expect(Math.abs(box[3] - height)).toBeLessThan(4); }
    else if (height <= -5) expect([s, box]).toEqual([s, undefined]);
    // No thin bar at the list's edge over what is too little to read.
    if (box) expect(box[3]).toBeGreaterThanOrEqual(4);
  }
  expect(elements[0].lost).toEqual([]);
});

test('a large element with little on it is masked until it has left the view', () => {
  // A card, nearly all blank, alone on its page, scrolls out at the top.
  const y = s => Math.round(s < 1 ? 60 : 60 - 300 * (s - 1)), card = s => [{ x: 20, y: y(s) + 120, w: 60, h: 12, seed: 7 }, { x: 20, y: y(s) + 20, w: 60, h: 12, seed: 8 }];
  const { elements } = followThrough([{ id: 0, tab: 0, name: "locator('.card')", boxes: probed(s => [[10, y(s), 360, 140]], 2) }], card);
  for (let s = 1; y(s) + 140 > 4; s += 1 / 60) expect([s, followedAt(elements[0], s)]).toEqual([s, [[10, y(s)]]]);
  expect(elements[0].lost).toEqual([]);
});

test('an element that scrolls into view before its App\'s Timeline notes it is masked as it comes in', () => {
  // A row enters at the bottom from 1 s at 120 px/s and rests at 2 s; Accessibility first notes it 0.25 s after it enters.
  const y = s => Math.round(s < 1 ? 300 : Math.max(180, 300 - 120 * (s - 1)));
  const boxes = [[0], ...probed(s => [[100, y(s), 120, 20]], 3).filter(([s]) => s > 1.01).map(([s, box]) => [s + 0.25, box])];
  const { elements } = followThrough([{ id: 0, tab: 0, name: "getByText('ada@example.com')", boxes }], s => [{ x: 100, y: y(s), w: 120, h: 20, seed: 7 }], { drift: DRIFT.apps, until: 3 });
  for (let i = 0; i <= 180; i++) {
    const s = i / 60;
    if (y(s) <= 296) expect([s, followedAt(elements[0], s)]).toEqual([s, [[100, y(s)]]]);
    if (y(s) >= 300) expect([s, followedAt(elements[0], s)]).toEqual([s, []]);
  }
  expect(elements[0].lost).toEqual([]);
});

test('a Mask goes to no row like its own once that has scrolled out of view', () => {
  // Rows alike but for 10, 6 or 4% of their width, at their end, scroll up 240 px, taking the masked one out of view.
  const top = s => Math.round(s < 1 ? 0 : s > 1.25 ? -240 : -960 * (s - 1));
  for (const split of [0.9, 0.94, 0.96]) {
    const rows = s => Array.from({ length: 24 }, (_, i) => ({ x: 100, y: top(s) + 10 + i * 24, w: 150, h: 12, seed: 7, tail: 40 + i, split }));
    const { elements } = followThrough([{ id: 0, tab: 0, name: "getByText('$1,240')", boxes: [[0, [100, 130, 150, 12]], [1.3, [100, -110, 150, 12]]] }], rows, { drift: DRIFT.apps, until: 3 });
    for (let i = 50; i <= 180; i++) { const s = i / 60, y = top(s) + 130; expect([split, s, followedAt(elements[0], s).filter(([, at]) => at + 12 > 0)]).toEqual([split, s, y + 12 > 0 ? [[100, y]] : []]); }
    expect(elements[0].lost).toEqual([]);
  }
});

test('a frame a still App holds for seconds before a passage shows does not count as showing it', () => {
  // The App holds still from 0 s until a paste at 4 s, so its Source has one frame until then; the Timeline notes the passage at 4.2 s.
  const follow = follower([{ id: 0, tab: 0, name: "getByRole('AXTextArea')", text: 'ada@example.com', boxes: [[0], [4.2, [[100, 60, 60, 12]]]] }], { width: 400, height: 300, drift: DRIFT.apps, spans: new Map([[0, [[0, Infinity]]]]) });
  for (const s of [0, ...Array.from({ length: 120 }, (_, i) => 4 + i / 60)]) follow.push(s, grayPage(400, 300, s < 4 ? [] : [{ x: 100, y: 60, w: 60, h: 12, seed: 7 }]));
  const [element] = follow.end().elements;
  expect(element.lost).toEqual([]);
  expect([3.9, 4, 4.1, 5].map(s => element.boxes.findLast(([t]) => t <= s + 1e-9).length - 1)).toEqual([0, 1, 1, 1]);
});

test('an element that showed for longer than is searched before the Timeline noted it is lost, so Render refuses to leave it uncovered', () => {
  // It shows from 0.7 s; the Timeline notes it at 4.7 s.
  const { elements } = followThrough([{ id: 0, tab: 0, name: "getByRole('AXTextArea')", text: 'ada@example.com', boxes: [[0], [4.7, [[100, 60, 60, 12]]]] }], s => s < 0.7 ? [] : [{ x: 100, y: 60, w: 60, h: 12, seed: 7 }], { drift: DRIFT.apps, until: 6 });
  expect(elements[0].lost).toEqual([{ from: 0, until: expect.closeTo(2.7, 1) }]);
});

test('copies of one email that a Mask matches are each masked, as they scroll and as they jump', () => {
  // Three copies 40 px apart scroll up 100 px from 1 s to 1.25 s, then jump up 60 px at 2 s; the top one leaves.
  const y = s => Math.round(s < 1 ? 160 : s > 2 ? 0 : s > 1.25 ? 60 : 160 - 400 * (s - 1)), copies = [-40, 0, 40];
  const at = s => copies.map(dy => ({ x: 40, y: y(s) + dy, w: 60, h: 12, seed: 7 })), boxes = s => copies.map(dy => [40, y(s) + dy, 60, 12]);
  const { elements } = followThrough([{ id: 0, tab: 0, name: "getByText('ada@example.com')", boxes: [[0, ...boxes(0)], [1.3, ...boxes(1.3)], [2.3, ...boxes(2.3)]] }], at, { drift: DRIFT.apps, until: 3 });
  const frames = [0.5, 1.05, 1.1, 1.2, 1.5, 2.05, 2.2, 2.8], inView = places => places.map(([, top]) => top).filter(top => top + 12 > 0).toSorted((a, b) => a - b);
  expect(frames.map(s => inView(followedAt(elements[0], s)))).toEqual(frames.map(s => inView(at(s).map(({ x, y }) => [x, y]))));
});

test('a Mask stays on its own amount among amounts that differ in their last digit', () => {
  // Amounts 24 px apart, alike but for their last digit, scroll up by exactly two rows from 1 s to 1.25 s, so another comes to rest where the masked one was.
  const top = s => Math.round(s < 1 ? 0 : s > 1.25 ? -48 : -192 * (s - 1));
  const rows = s => Array.from({ length: 12 }, (_, i) => ({ x: 100, y: top(s) + 10 + i * 24, w: 100, h: 12, seed: 7, tail: 40 + i, split: 0.94 }));
  const { elements } = followThrough([{ id: 0, tab: 0, name: "getByText('$1,240')", boxes: [[0, [100, 130, 100, 12]], [1.3, [100, 82, 100, 12]]] }], rows, { drift: DRIFT.apps });
  const frames = Array.from({ length: 60 }, (_, i) => 0.8 + i / 60);
  expect(frames.map(s => followedAt(elements[0], s))).toEqual(frames.map(s => [[100, top(s) + 130]]));
});

test('Render refuses a blur or cover over a span where it lost its element, naming the Mask, the element and the span', () => {
  const elements = [{ id: 0, tab: 0, name: "getByRole('textbox')", boxes: [[0, [100, 200, 60, 12]]], lost: [{ from: 1, until: 1.25 }] }];
  expect(maskProblems([{ effect: 'cover', element: 0 }, { effect: 'blur', element: 0, start: 1.2, end: 3 }], elements, [0])).toEqual([
    "Mask 0 (cover) lost getByRole('textbox') in its Tab's Source from 1.00 s to 1.25 s of the Take: it moved while no frame showed it as it looked when it held still, and a blur or cover is never drawn wider than its element. Let the element hold still while it changes, such as typing before or after a scroll",
    "Mask 1 (blur from 1.20 s) lost getByRole('textbox') in its Tab's Source from 1.20 s to 1.25 s of the Take: it moved while no frame showed it as it looked when it held still, and a blur or cover is never drawn wider than its element. Let the element hold still while it changes, such as typing before or after a scroll",
  ]);
  // Outside its span, or pointing at it rather than hiding it, a Mask can do without it there.
  expect(maskProblems([{ effect: 'cover', element: 0, start: 2 }, { effect: 'spotlight', element: 0 }, { effect: 'highlight', element: 0 }], elements, [0])).toEqual([]);
});

test('a Mask follows its element on a page whose Source shows each move after the Timeline notes it', () => {
  // The page scrolls the email up 6 px a frame from 1 s; the Timeline has every frame's box, and the Source shows each 4 frames later.
  const y = s => Math.round(s < 1 ? 200 : Math.max(20, 200 - 360 * (s - 1)));
  const boxes = Array.from({ length: 121 }, (_, i) => [i / 60, [100, y(i / 60), 60, 12]]);
  const { elements } = followThrough([{ id: 0, tab: 0, name: "getByText('ada@example.com')", boxes }], s => [{ x: 100, y: y(s - 4 / 60), w: 60, h: 12, seed: 7 }]);
  const frames = [1, 1.05, 1.1, 1.2, 1.3, 1.6];
  expect(frames.map(s => followedAt(elements[0], s))).toEqual(frames.map(s => [[100, y(s - 4 / 60)]]));
  expect(elements[0].lost).toEqual([]);
});

test('a Mask on a passage follows each of its lines, and keeps them one match', () => {
  // A passage wraps on two lines, and the article scrolls up 50 px at 1 s; the Timeline notes it at 1.3 s.
  const lines = s => { const dy = s < 1 ? 0 : -50; return [{ x: 40, y: 150 + dy, w: 200, h: 12, seed: 21 }, { x: 40, y: 166 + dy, w: 90, h: 12, seed: 22 }]; };
  const boxes = [[0, [{ x: 40, y: 150, width: 200, height: 12 }, { x: 40, y: 166, width: 90, height: 12 }]], [1.3, [[40, 100, 200, 12], [40, 116, 90, 12]]]];
  const { elements } = followThrough([{ id: 0, tab: 0, name: "getByRole('article')", text: '144 FPS', boxes }], lines, { drift: DRIFT.apps });
  expect(elements[0].boxes.findLast(sample => sample[0] <= 1.1).slice(1)).toEqual([[[40, 100, 200, 12], [40, 116, 90, 12]]]);
});

test('a spotlight eases in and out over Final seconds, while a blur or cover shows fully from its first frame', () => {
  const box = { x: 0, y: 0, width: 10, height: 10 };
  const opacity = (masks, map, t) => maskTrack(masks, [], map).at(t).map(mask => +mask.opacity.toFixed(3));
  const spotlight = [{ effect: 'spotlight', box, start: 1, end: 3, ease: 0.4 }];
  expect([0.9, 1, 1.2, 2, 2.8, 3].map(t => opacity(spotlight, timeMap([], 5), t))).toEqual([[], [0], [0.5], [1], [0.5], []]);
  // The ease keeps its pace in the Final, though the span ends in a fast-forward.
  const map = timeMap([{ start: 2, end: 6, rate: 4 }], 8), end = map.outputAt(6);
  expect(opacity([{ ...spotlight[0], end: 6 }], map, end - 0.2)).toEqual([0.5]);
  expect(opacity([{ effect: 'blur', box, start: 1, end: 3 }], timeMap([], 5), 1)).toEqual([1]);
  // One never ended eases out before the Final ends.
  expect(opacity([{ effect: 'spotlight', box, start: 1, ease: 0.4 }], timeMap([], 5), 4.8)).toEqual([0.5]);
});

test('a highlight sweeps in from left to right over Final seconds, with no fade-in, and fades out before its end', () => {
  // A 100 px wide box, padded by 2 on each side, so its band is 104 px wide from x 8.
  const box = { x: 10, y: 20, width: 100, height: 10 };
  const bands = (masks, map, t) => maskTrack(masks, [], map).at(t).map(mask => [+mask.opacity.toFixed(3), mask.rects.map(r => [r.x, +r.width.toFixed(3)])]);
  const highlight = { effect: 'highlight', box, start: 1, end: 3, sweep: 0.4, ease: 0.2 };
  expect(bands([highlight], timeMap([], 5), 0.9)).toEqual([]);
  expect(bands([highlight], timeMap([], 5), 1.1)).toEqual([[1, [[8, 26]]]]);
  expect(bands([highlight], timeMap([], 5), 1.3)).toEqual([[1, [[8, 78]]]]);
  expect(bands([highlight], timeMap([], 5), 2)).toEqual([[1, [[8, 104]]]]);
  expect(bands([highlight], timeMap([], 5), 2.9)).toEqual([[0.5, [[8, 104]]]]);
  expect(bands([highlight], timeMap([], 5), 3)).toEqual([]);
  // The sweep keeps its pace in the Final, though the highlight starts in a fast-forward.
  const map = timeMap([{ start: 0, end: 4, rate: 4 }], 8);
  expect(bands([{ ...highlight, start: 2, end: 8 }], map, map.outputAt(2) + 0.2)).toEqual([[1, [[8, 52]]]]);
  // Ending before its sweep finishes, it fades out from where the sweep reached: here half way, 0.2 s in.
  const short = { ...highlight, end: 1.4 };
  expect(bands([short], timeMap([], 5), 1.3)).toEqual([[0.5, [[8, 52]]]]);
  // Shorter than its ease, it still shows: its fade-out takes half its span, here from 0.1 s in, a quarter of the way across.
  const brief = { ...highlight, end: 1.2, ease: 0.3 };
  expect(bands([brief], timeMap([], 5), 1.05)).toEqual([[1, [[8, 13]]]]);
  expect(bands([brief], timeMap([], 5), 1.15)).toEqual([[0.5, [[8, 26]]]]);
  // Several boxes, as of an element the locator matched twice, sweep together.
  const elements = [{ id: 0, tab: 0, name: "getByRole('cell')", boxes: [[0, [10, 20, 100, 10], [10, 40, 50, 10]]] }];
  expect(maskTrack([{ effect: 'highlight', element: 0, start: 1, end: 3, padding: 0 }], elements, timeMap([], 5)).at(1.2).map(mask => mask.rects.map(r => +r.width.toFixed(3)))).toEqual([[50, 25]]);
});

test('a highlight on a passage sweeps its lines one after another in reading order, each by its width, while separate matches sweep together', () => {
  // Two matches of the passage: one wraps, a 300 px line and a 100 px line below it; the other is 40 px on one line.
  const elements = [{ id: 0, tab: 0, name: "getByRole('article')", text: '144 FPS', boxes: [[0, [[10, 20, 300, 10], [10, 32, 100, 10]], [[200, 60, 40, 10]]]] }];
  const bands = (t, padding = 0) => maskTrack([{ effect: 'highlight', element: 0, start: 1, end: 3, sweep: 0.4, padding }], elements, timeMap([], 5)).at(t).map(mask => mask.rects.map(r => [r.y, +r.width.toFixed(3)]));
  // A quarter through the sweep the wrapped match has crossed 100 of its 400 px, all on its first line; the other match, a quarter of its own width.
  expect(bands(1.1)).toEqual([[[20, 100], [60, 10]]]);
  expect(bands(1.35)).toEqual([[[20, 300], [32, 50], [60, 35]]]);
  expect(bands(2)).toEqual([[[20, 300], [32, 100], [60, 40]]]);
  // Padded, each line takes its padded width's share: 304 of 408 px.
  expect(bands(1.2, 2)).toEqual([[[18, 204], [58, 22]]]);
});

test('a blur, cover or spotlight on a passage marks each line it covers', () => {
  // The passage wraps on two lines, and scrolls up 40 px at 1 s.
  const elements = [{ id: 0, tab: 0, name: "getByRole('article')", text: { regexp: '\\d+ FPS', flags: '' }, boxes: [[0, [[10, 100, 300, 10], [10, 112, 100, 10]]], [1, [[10, 60, 300, 10], [10, 72, 100, 10]]]] }];
  const at = (mask, t) => maskTrack([{ element: 0, padding: 0, ...mask }], elements, timeMap([], 3)).at(t).map(m => m.rects.map(r => r.y));
  expect(at({ effect: 'blur' }, 0.5)).toEqual([[100, 112]]);
  expect(at({ effect: 'cover' }, 1.1)).toEqual([[60, 72]]);
  expect(at({ effect: 'spotlight', ease: 0 }, 1.1)).toEqual([[60, 72]]);
});

test('a highlight\'s color follows its blend unless it names one', () => {
  const box = { x: 0, y: 0, width: 10, height: 10 };
  const at = mask => maskTrack([{ effect: 'highlight', box, ...mask }], [], timeMap([], 5)).at(2)[0];
  expect(at({})).toMatchObject({ blend: 'multiply', color: '#b3d7ff', sweep: 0.4, ease: 0.3, padding: 2, radius: 2 });
  expect(at({ blend: 'screen' })).toMatchObject({ blend: 'screen', color: '#264f78' });
  expect(at({ blend: 'screen', color: '#ffcc00' })).toMatchObject({ blend: 'screen', color: '#ffcc00' });
  expect(at({})).not.toHaveProperty('dim');
});

test('masks Render cannot draw safely are named: unknown effects and parameters, missing boxes or elements, empty spans and blurs too weak to hide text', () => {
  const box = { x: 0, y: 0, width: 10, height: 10 }, elements = [{ id: 0, tab: 0, boxes: [] }];
  expect(maskProblems([{ effect: 'blur', element: 0 }, { effect: 'spotlight', box, start: 1, end: 2 }, { effect: 'cover', box, tab: 1, color: '#18181b' }], elements, [0, 1])).toEqual([]);
  expect(maskProblems([{ effect: 'highlight', box, start: 1, end: 2, blend: 'screen', color: '#ffcc00', sweep: 0.6, ease: 0.2, padding: 0, radius: 4 }], elements, [0])).toEqual([]);
  expect(maskProblems([
    { effect: 'pixelate', box },
    { effect: 'cover' },
    { effect: 'cover', box: { x: 0, y: 0, width: 0, height: 10 } },
    { effect: 'blur', element: 3, start: 2 },
    { effect: 'cover', box, start: 3, end: 3 },
    { effect: 'blur', box, blur: 4 },
    { effect: 'cover', box, tab: 5 },
    { effect: 'cover', box, element: 0 },
    { effect: 'cover', box, color: '#f00' },
    { effect: 'cover', box, padding: 'wide' },
    { effect: 'spotlight', box, dim: 2 },
    { effect: 'highlight', box, opacity: 0.5 },
    { effect: 'highlight', box, blend: 'overlay' },
    { effect: 'highlight', box, color: 'yellow', sweep: '1s' },
    { effect: 'blur', box, color: '#000000', dim: 0.5 },
  ], elements, [0, 1])).toEqual([
    "Mask 0 has effect 'pixelate'; use blur, cover, spotlight or highlight",
    'Mask 1 (cover) needs a box { x, y, width, height } in CSS pixels, or the element a Scenario masked',
    'Mask 2 (cover) needs a box { x, y, width, height } in CSS pixels, or the element a Scenario masked',
    'Mask 3 (blur from 2.00 s) follows element 3, which the Timeline does not record',
    'Mask 4 (cover from 3.00 s) needs a start before its end, in seconds',
    'Mask 5 (blur) blurs 4 CSS px, too little to hide text; use at least 8',
    'Mask 6 (cover) is on Tab 5, which the Take does not show; its Tabs are 0, 1',
    'Mask 7 (cover) names both a box and an element; keep one',
    "Mask 8 (cover) has color '#f00'; use '#rrggbb'",
    "Mask 9 (cover) has padding 'wide'; use a number",
    'Mask 10 (spotlight) has dim 2; use a share of the light from 0 to 1',
    'Mask 11 (highlight) takes color, blend, sweep, ease, padding or radius, not opacity',
    "Mask 12 (highlight) has blend 'overlay'; use 'multiply' or 'screen'",
    "Mask 13 (highlight) has color 'yellow'; use '#rrggbb'",
    "Mask 13 (highlight) has sweep '1s'; use a number",
    'Mask 14 (blur) takes blur, padding or radius, not color, dim',
  ]);
  expect(maskProblems({ effect: 'blur' }, elements)).toEqual(['masks must be a list of masks']);
});

test('the Timeline keeps the boxes of each element the Scenario masked, and the first Edit masks it for the span, which a Look leaves out', () => {
  const stopped = { durationSeconds: 5, fronts: [], tabs: [{ id: 0, opener: null, opened: 0, closed: null, viewport: main, url: 'https://app.test/', start: 0, navigations: [] }] };
  const boxes = [[0, [10, 100, 50, 20]], [1.2, [10, 60, 50, 20]]];
  const observed = new Map([[0, { pointer: [], shapes: [], events: [], turned: [], unplaced: [], watched: [{ id: 0, boxes }] }]]);
  const notes = {
    focus: [], wide: [], said: [], forwarded: [], pointer: [],
    elements: [{ id: 0, tab: 0, name: "getByTestId('email')" }, { id: 1, tab: 0, name: "getByRole('button', { name: 'Pay' })" }],
    masks: [{ t: 0, end: null, element: 0, effect: 'blur' }, { t: 2, end: 4, element: 1, effect: 'spotlight', dim: 0.7 }],
  };
  const timeline = timelineOf({ url: 'https://app.test/', viewport: main, scale: 2 }, stopped, observed, notes, 50_000);
  // An element the probe never saw has no boxes, and its mask draws nothing.
  expect(timeline.elements).toEqual([{ id: 0, tab: 0, name: "getByTestId('email')", boxes }, { id: 1, tab: 0, name: "getByRole('button', { name: 'Pay' })", boxes: [] }]);
  expect(timeline.events.map(({ type, t }) => [type, t])).toEqual([['mask', 0], ['mask', 2]]);
  const edit = createEdit(scenarioSchema.parse({ name: 'demo', url: 'https://app.test/' }), timeline, []);
  // A mask the Scenario never ended lasts to the end of the Take.
  expect(edit.masks).toEqual([{ effect: 'blur', element: 0, start: 0 }, { effect: 'spotlight', element: 1, start: 2, end: 4, dim: 0.7 }]);
  expect(withDefaults({}).masks).toEqual([]);
  expect(lookFromEdit(edit)).not.toHaveProperty('masks');
  expect(applyLook(edit, lookFromEdit(withDefaults({}))).masks).toEqual(edit.masks);
  // A mask on a passage records it beside its element's locator, a RegExp as its source and flags; the first Edit names the element as before.
  const passages = { ...notes, elements: [{ id: 0, tab: 0, name: "locator('p')", text: '144 FPS' }, { id: 1, tab: 0, name: "locator('li')", text: { regexp: '\\S+@\\S+', flags: 'i' } }],
    masks: [{ t: 1, end: null, element: 0, effect: 'highlight' }, { t: 0, end: null, element: 1, effect: 'blur' }] };
  const grouped = [[0, [[10, 100, 50, 20], [0, 120, 30, 20]]]], withPassages = timelineOf({ url: 'https://app.test/', viewport: main, scale: 2 }, stopped, new Map([[0, { ...observed.get(0), watched: [{ id: 0, boxes: grouped }] }]]), passages, 50_000);
  expect(withPassages.elements).toEqual([{ id: 0, tab: 0, name: "locator('p')", text: '144 FPS', boxes: grouped }, { id: 1, tab: 0, name: "locator('li')", text: { regexp: '\\S+@\\S+', flags: 'i' }, boxes: [] }]);
  expect(createEdit(scenarioSchema.parse({ name: 'demo', url: 'https://app.test/' }), withPassages, []).masks).toEqual([{ effect: 'blur', element: 1, start: 0 }, { effect: 'highlight', element: 0, start: 1 }]);
  // A Timeline without masked elements stays as it was.
  expect(timelineOf({ url: 'https://app.test/', viewport: main, scale: 2 }, stopped, observed, { ...notes, elements: [], masks: [] }, 50_000)).not.toHaveProperty('elements');
});

test('places the boxes of a masked element in top-level CSS pixels, moving them when an iframe holding it moves', () => {
  const records = [
    { kind: 'top', frame: 0 },
    { kind: 'link', frame: 1, parent: 0, element: 0 },
    { kind: 'frames', frame: 0, ms: 100, rects: [{ id: 0, x: 50, y: 200, sx: 0.5, sy: 0.5, turned: false }] },
    // The page scrolls 40 px at 300 ms, carrying the iframe and the element in it up, though the element's own box stays.
    { kind: 'frames', frame: 0, ms: 300, rects: [{ id: 0, x: 50, y: 160, sx: 0.5, sy: 0.5, turned: false }] },
    { kind: 'box', frame: 1, ms: 150, watch: 0, boxes: [{ x: 20, y: 20, width: 40, height: 10 }] },
    // Element 1 is on the top page and stops showing at 400 ms.
    { kind: 'box', frame: 0, ms: 120, watch: 1, boxes: [{ x: 5, y: 6, width: 7, height: 8 }, { x: 15, y: 6, width: 7, height: 8 }] },
    { kind: 'box', frame: 0, ms: 400, watch: 1, boxes: [] },
    // A box from a frame never linked cannot be placed.
    { kind: 'box', frame: 2, ms: 160, watch: 2, boxes: [{ x: 0, y: 0, width: 1, height: 1 }] },
  ];
  const placed = placeRecords(records.toReversed());
  expect(placed.boxes).toEqual([
    { ms: 120, watch: 1, boxes: [[5, 6, 7, 8], [15, 6, 7, 8]] },
    { ms: 150, watch: 0, boxes: [[60, 210, 20, 5]] },
    { ms: 300, watch: 0, boxes: [[60, 170, 20, 5]] },
    { ms: 400, watch: 1, boxes: [] },
  ]);
  expect(placed.pointer).toEqual([]);
});

test('places each match of a masked passage with its line boxes in reading order, through the iframe holding it', () => {
  const records = [
    { kind: 'top', frame: 0 },
    { kind: 'link', frame: 1, parent: 0, element: 0 },
    { kind: 'frames', frame: 0, ms: 100, rects: [{ id: 0, x: 50, y: 200, sx: 0.5, sy: 0.5, turned: false }] },
    // One match wraps onto a second line; the other sits on one line. Then none shows.
    { kind: 'box', frame: 1, ms: 150, watch: 0, boxes: [[{ x: 20, y: 20, width: 40, height: 10 }, { x: 0, y: 40, width: 20, height: 10 }], [{ x: 60, y: 60, width: 8, height: 10 }]] },
    { kind: 'box', frame: 1, ms: 200, watch: 0, boxes: [] },
  ];
  expect(placeRecords(records).boxes).toEqual([
    { ms: 150, watch: 0, boxes: [[[60, 210, 20, 5], [50, 220, 10, 5]], [[80, 230, 4, 5]]] },
    { ms: 200, watch: 0, boxes: [] },
  ]);
});

test('boxes past what one pass draws are merged into one box around them, never dropped', () => {
  const box = (x, y) => ({ rect: { x, y, width: 10, height: 10 }, effect: 'cover' });
  const boxes = [box(0, 0), box(100, 0), box(50, 200), box(300, 40)];
  expect(mergedPast(boxes, 4)).toEqual(boxes);
  expect(mergedPast(boxes, 2)).toEqual([box(0, 0), { rect: { x: 50, y: 0, width: 260, height: 210 }, effect: 'cover' }]);
});

test('verification warns about a mask whose element never showed during its span, since it hid nothing', () => {
  const elements = [
    { id: 0, tab: 0, name: "getByTestId('email')", boxes: [[0, [10, 10, 50, 20]], [2], [4, [10, 10, 50, 20]]] },
    { id: 1, tab: 0, name: "getByText('Total')", boxes: [] },
  ];
  expect(maskWarnings([{ effect: 'blur', element: 0 }, { effect: 'blur', element: 0, start: 1, end: 3 }, { effect: 'cover', box: { x: 0, y: 0, width: 1, height: 1 } }], elements)).toEqual([]);
  expect(maskWarnings([{ effect: 'blur', element: 0, start: 2.5, end: 3.5 }, { effect: 'spotlight', element: 1 }], elements)).toEqual([
    "Mask 0 (blur from 2.50 s) found no getByTestId('email') on the page during its span, so it drew nothing; check the locator, or when the element shows",
    "Mask 1 (spotlight) found no getByText('Total') on the page during its span, so it drew nothing; check the locator, or when the element shows",
  ]);
});

test('verification warns about a spotlight or highlight the Final showed too briefly to read, naming its element and when it showed', () => {
  const elements = [{ id: 0, tab: 0, name: "getByTestId('total')", boxes: [[0, [10, 10, 50, 20]]] }];
  const box = { x: 0, y: 0, width: 10, height: 10 };
  const masks = [
    { effect: 'spotlight', element: 0, start: 2, end: 2.65 },
    { effect: 'highlight', box, start: 4, end: 4.86 },
    { effect: 'highlight', element: 0, start: 6, end: 7.5 },
    { effect: 'blur', element: 0, start: 8, end: 8.5 },
    { effect: 'spotlight', element: 0, start: 9, end: 9.5 },
  ];
  // What render.json says of each Mask at 30 fps: the first spotlight shows from its start, the highlight's element only from 4.2 s, and the last spotlight never shows.
  const drawn = [{ frames: [60, 79] }, { frames: [126, 145] }, { frames: [180, 224] }, { frames: [240, 254] }, { frames: null }];
  expect(maskWarnings(masks, elements, drawn, 30)).toEqual([
    `Mask 0 (spotlight from 2.00 s) on getByTestId('total') showed for only 0.67 s from 2.00 s (Final), less than the ${BRIEF_MASK.toFixed(2)} s a viewer needs to find and read what it points at: hold it longer before its end(), past the next word, and outside d.fastForward (directing.md, Waiting and emphasis)`,
    `Mask 1 (highlight from 4.00 s) on its box showed for only 0.67 s from 4.20 s (Final), less than the ${BRIEF_MASK.toFixed(2)} s a viewer needs to find and read what it points at: hold it longer before its end(), past the next word, and outside d.fastForward (directing.md, Waiting and emphasis)`,
  ]);
  expect(maskWarnings(masks, elements)).toEqual([]);
});

test('verification warns about a mask whose passage never showed during its span, naming the passage', () => {
  // The paragraph shows throughout; its passage matches only from 4 s.
  const elements = [
    { id: 0, tab: 0, name: "getByRole('paragraph')", text: '144 FPS', boxes: [[0], [4, [[10, 10, 50, 20]]]] },
    { id: 1, tab: 0, name: "locator('p')", text: { regexp: '\\S+@\\S+', flags: 'i' }, boxes: [[0]] },
  ];
  expect(maskWarnings([{ effect: 'highlight', element: 0, start: 3, end: 5 }], elements)).toEqual([]);
  expect(maskWarnings([{ effect: 'highlight', element: 0, start: 1, end: 3 }, { effect: 'blur', element: 1 }], elements)).toEqual([
    "Mask 0 (highlight from 1.00 s) found no '144 FPS' in getByRole('paragraph') on the page during its span, so it drew nothing; check the passage and the locator, or when the passage shows",
    "Mask 1 (blur) found no /\\S+@\\S+/i in locator('p') on the page during its span, so it drew nothing; check the passage and the locator, or when the passage shows",
  ]);
});

// A Take of Apps (ADR 0009): a sidecar as cuetake-capture writes it, for a 1200×760-point Desktop.
const desktopViewport = { width: 1200, height: 760 };
const appWindow = { id: 7, layer: 0, x: 0, y: 0, width: 1200, height: 760, radius: 16 };
const contextMenu = { id: 9, layer: 101, x: 1100, y: 300, width: 230, height: 593, radius: 0 };
const sidecarWindows = [{ t: 0, shown: [appWindow] }, { t: 2.3, shown: [appWindow, contextMenu] }, { t: 4.2, shown: [appWindow] }];

test('in a Take of Apps, a window Accessibility names a sheet, a dialog window or a new window is a Dialog once an action brought it up, and one above layer 0 a click opens is a menu', () => {
  const sheet = { id: 11, layer: 0, x: 300, y: 28, width: 600, height: 260, radius: 10, dialog: 'sheet' }, tooltip = { id: 12, layer: 101, x: 40, y: 500, width: 120, height: 24, radius: 0 };
  // A panel at layer 0 that is neither, such as an inspector, never takes the camera.
  const panel = { id: 13, layer: 0, x: 900, y: 100, width: 260, height: 400, radius: 10 };
  const windows = [{ t: 0, shown: [appWindow] }, { t: 1.6, shown: [appWindow, sheet] }, { t: 2.3, shown: [appWindow, sheet, contextMenu] }, { t: 2.8, shown: [appWindow, sheet] }, { t: 5, shown: [appWindow] }, { t: 6, shown: [appWindow, tooltip] }, { t: 7, shown: [appWindow, panel] }];
  const notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [], events: [
    { type: 'shortcut', t: 1.4, keys: ['Meta', 'S'] }, { type: 'click', t: 2.2, end: 2.25, x: 1110, y: 310, box: small(1100, 300), button: 'right' }, { type: 'click', t: 6.8, end: 6.85, x: 600, y: 400, box: small(600, 400) },
  ] };
  const timeline = desktopTimelineOf({ apps: [{ path: 'com.apple.TextEdit', args: [] }], viewport: desktopViewport, scale: 2 }, { duration: 8, windows }, notes);
  // The App's own window showed from the start; the sheet ⌘S brought up is a Dialog; the menu the click opened beside it is a menu; a tooltip no press opened is neither.
  expect(timeline.events.filter(event => event.type === 'dialog' || event.type === 'menu')).toEqual([
    { type: 'dialog', t: 1.6, end: 5, box: { x: 300, y: 28, width: 600, height: 260 }, tab: 0 },
    { type: 'menu', t: 2.3, box: { x: 1100, y: 300, width: 230, height: 593 }, tab: 0 },
  ]);
});

test('a Take of Apps records what each action changed as `change` events, leaving out the control, a Dialog it opened, what no longer shows, a Mask, a clock and the hover', () => {
  const sheet = { id: 12, layer: 0, x: 300, y: 28, width: 600, height: 260, radius: 10, dialog: 'sheet' };
  const windows = [{ t: 0, shown: [appWindow] }, { t: 4.2, shown: [appWindow, sheet] }, { t: 6, shown: [appWindow] }];
  const field = { x: 100, y: 100, width: 400, height: 30 }, result = { x: 100, y: 500, width: 400, height: 80 };
  const notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [], elements: [{ id: 0, name: 'secret' }], events: [
    { type: 'type', t: 1, end: 2, box: field }, { type: 'click', t: 3, end: 3.05, x: 900, y: 120, box: small(900, 120) },
    { type: 'shortcut', t: 4, keys: ['Meta', 'S'] }, { type: 'click', t: 7, end: 7.05, x: 600, y: 400, box: small(600, 400), setOff: 6.5 },
  ] };
  const clock = (t, settled) => ({ t, id: 9, settled, box: { x: 1000, y: 700, width: 80, height: 20 } });
  const changed = [
    { t: 1.1, id: 1, settled: 1.4, box: field },                                  // the field typed into
    clock(0.2, 0.5), clock(0.7, 1), clock(1.5, 1.8), clock(2.5, 2.8), clock(3.5, 3.8), // a clock, changing on its own
    { t: 3.1, id: 2, settled: 3.5, box: result }, { t: 3.2, id: 3, settled: 3.6, box: { x: 100, y: 590, width: 400, height: 20 } }, // what the click changed, together
    { t: 4.3, id: 4, settled: 4.6, box: { x: 320, y: 60, width: 300, height: 30 } }, // inside the sheet ⌘S opened
    { t: 4.4, id: 5, settled: 4.7, box: { x: 700, y: 600, width: 100, height: 20 } }, // what a Mask follows
    { t: 6.6, id: 6, settled: 6.9, box: { x: 100, y: 300, width: 200, height: 40 } }, // a tooltip as the pointer sets off for the next click
    { t: 7.1, id: 7, settled: 7.4, box: { x: 320, y: 100, width: 300, height: 30 } }, // the field of the sheet, which closed before the click
  ];
  const timeline = desktopTimelineOf({ apps: [{ path: 'com.apple.TextEdit', args: [] }], viewport: desktopViewport, scale: 2 }, { duration: 8, windows, changed, watched: [{ id: 0, boxes: [[0, [700, 600, 100, 20]]] }] }, notes);
  expect(timeline.events.filter(event => event.type === 'change')).toEqual([{ type: 'change', t: 3.6, box: { x: 100, y: 500, width: 400, height: 110 }, after: 3, tab: 0 }]);
});

test('an App\'s Dialog that grows in is boxed where its window settled, and settling until then during the Take', () => {
  const dialog = (t, width, height) => ({ t, shown: [appWindow, { id: 14, layer: 0, x: 600 - width / 2, y: 380 - height / 2, width, height, radius: 10, dialog: 'dialog' }] });
  const windows = [{ t: 0, shown: [appWindow] }, dialog(1.2, 300, 200), dialog(1.25, 400, 260), dialog(1.3, 420, 280), { t: 4, shown: [appWindow] }];
  const events = [{ type: 'click', t: 1, end: 1.05, x: 600, y: 400, box: small(600, 400) }];
  // Shown from its first frame, boxed at the frame it held DIALOG_SETTLE_S.
  expect(windowOpenings(windows, events)).toEqual([{ type: 'dialog', t: 1.2, end: 4, box: { x: 390, y: 240, width: 420, height: 280 } }]);
  // During the Take, until the frame has held that long, the Director waits for it to settle.
  expect(windowOpenings(windows.slice(0, 4), events, 1.4)).toEqual([{ type: 'dialog', t: 1.2, box: { x: 390, y: 240, width: 420, height: 280 }, settling: true }]);
  expect(windowOpenings(windows.slice(0, 4), events, 1.6)).toEqual([{ type: 'dialog', t: 1.2, box: { x: 390, y: 240, width: 420, height: 280 } }]);
  // A window Accessibility has yet to tell of may be a Dialog: the Director waits for it too, at any layer.
  const deciding = { id: 15, layer: 8, x: 390, y: 82, width: 420, height: 176, radius: 10, deciding: true };
  expect(windowOpenings([{ t: 0, shown: [appWindow] }, { t: 1.2, shown: [appWindow, deciding] }], events, 2)).toEqual([{ type: 'dialog', t: 1.2, box: { x: 390, y: 82, width: 420, height: 176 }, settling: true }]);
  // A script's dialog, above layer 0, is a Dialog once Accessibility names it, even when a click brought it up.
  const { deciding: _, ...told } = deciding;
  expect(windowOpenings([{ t: 0, shown: [appWindow] }, { t: 1.2, shown: [appWindow, { ...told, dialog: 'dialog' }] }, { t: 3, shown: [appWindow] }], events)).toEqual([{ type: 'dialog', t: 1.2, end: 3, box: { x: 390, y: 82, width: 420, height: 176 } }]);
  expect(windowOpenings([{ t: 0, shown: [appWindow] }, { t: 1.2, shown: [appWindow, told] }], events)).toEqual([{ type: 'menu', t: 1.2, box: { x: 390, y: 82, width: 420, height: 176 } }]);
});

test('Render draws the App windows showing at each moment, back to front, clipped to the Desktop where it is on the stage, with effects only around those over no other', () => {
  expect(windowsAt(sidecarWindows, 0).map(w => w.id)).toEqual([7]);
  expect(windowsAt(sidecarWindows, 3).map(w => w.id)).toEqual([7, 9]);
  expect(windowsAt(sidecarWindows, 9).map(w => w.id)).toEqual([7]);
  expect(windowsAt([], 1)).toEqual([]);
  // The Desktop fills a 2400×1520 page at stage scale 2, at 100, 50: a window fills it, with its corners at stage scale;
  // the menu is cut where it leaves the Desktop. The menu lies over the window, where the Source already shows its
  // own shadow, so only the window gets the window effects around it.
  const page = { x: 100, y: 50, w: 2400, h: 1520 };
  expect(drawnWindows(windowsAt(sidecarWindows, 3), desktopViewport, page)).toEqual([
    { id: 7, window: { x: 100, y: 50, w: 2400, h: 1520 }, radius: 32, effects: true },
    { id: 9, window: { x: 2300, y: 650, w: 200, h: 920 }, radius: 0, effects: false },
  ]);
  // A window wholly outside the Desktop is not drawn; a radius never passes half the side it rounds; a window over
  // the Background has its effects.
  expect(drawnWindows([{ ...appWindow, x: 1300 }, { ...appWindow, width: 20, height: 10, radius: 16 }], desktopViewport, page)).toEqual([
    { id: 7, window: { x: 100, y: 50, w: 40, h: 20 }, radius: 10, effects: true },
  ]);
});

test('verification warns when a window leaves the Desktop, the first window moves or resizes, or the Desktop is not at scale 2', () => {
  const frames = scale => [{ timeMs: 0, scale }, { timeMs: 16.7, scale }];
  const timeline = (windows, more = {}) => ({ viewport: desktopViewport, windows, ...more });
  expect(desktopWarnings(timeline([{ t: 0, shown: [appWindow] }]), { frames: frames(2), dropped: 0 })).toEqual([]);
  expect(desktopWarnings(timeline(sidecarWindows), { frames: frames(2), dropped: 0 })).toEqual([
    'At 2.30 s a window of the App (230×593 points) reached outside the Desktop, so the Final shows it cut off.',
  ]);
  const moved = [{ t: 0, shown: [appWindow] }, { t: 3, shown: [{ ...appWindow, x: 40, y: 20 }] }];
  expect(desktopWarnings(timeline(moved), { frames: frames(2), dropped: 0 })).toEqual([
    'At 3.00 s the App\'s first window moved or resized, to 40, 20, 1200×760 points; Render does not correct it, so leave it where the Take put it.',
  ]);
  // A window shrinks for a moment as it closes, as TextEdit's did after Meta+W; that is no move.
  const closed = [{ t: 0, shown: [appWindow] }, { t: 10.717, shown: [{ ...appWindow, x: 3, y: 1, width: 1194, height: 758 }] },
    { t: 10.75, shown: [{ ...appWindow, x: 9, y: 6, width: 1182, height: 748 }] }, { t: 10.767, shown: [] }];
  expect(desktopWarnings(timeline(closed), { frames: frames(2), dropped: 0 })).toEqual([]);
  // The Take may end while the window is still shrinking, before it goes.
  expect(desktopWarnings(timeline(closed.slice(0, -1), { duration: 10.76 }), { frames: frames(2), dropped: 0 })).toEqual([]);
  expect(desktopWarnings(timeline(moved, { duration: 12 }), { frames: frames(2), dropped: 0 })).toHaveLength(1);
  // A move the window then stays at is still reported, even when the window closes later.
  expect(desktopWarnings(timeline([...moved, { t: 9, shown: [] }]), { frames: frames(2), dropped: 0 })).toHaveLength(1);
  // The first window is the first layer-0 window to show, even when a dialog shows before it.
  const late = [{ t: 0, shown: [{ ...appWindow, id: 3, layer: 8, width: 260, height: 266 }] }, { t: 20.9, shown: [{ ...appWindow, width: 586, height: 488 }] }];
  expect(desktopWarnings(timeline(late), { frames: frames(2), dropped: 0 })[0]).toBe(
    'The App\'s first window is 586×488 points, not the Desktop\'s 1200×760, so the Background shows around it: the App may limit its size; choose a viewport it can fill, or name none so the Desktop takes its window\'s size.');
  const small = [{ t: 0, shown: [{ ...appWindow, width: 800, height: 600 }] }];
  expect(desktopWarnings(timeline(small), { frames: frames(1), dropped: 3 })).toEqual([
    'The App\'s first window is 800×600 points, not the Desktop\'s 1200×760, so the Background shows around it: the App may limit its size; choose a viewport it can fill, or name none so the Desktop takes its window\'s size.',
    'The Desktop was recorded at scale 1, so the Final is half as sharp; record on a Retina display.',
    'The encoder could not keep up and 3 frames were dropped from the Source; close other work and record again.',
  ]);
});

test('a Take of Apps records the usable area, one App\'s smaller window, or the viewport the Scenario names', () => {
  // A 14-inch MacBook Pro's screen less the menu bar and the Dock, in points; the first window after it was made to fill that.
  const usable = { width: 1512, height: 905 }, filled = { x: 0, y: 0, width: 1512, height: 905 };
  expect(desktopFor({ usable, apps: 1, window: filled })).toEqual({ x: 0, y: 0, width: 1512, height: 905 });
  // Calculator's window cannot grow: the Desktop shrinks to it, in whole points, cut to the usable area.
  expect(desktopFor({ usable, apps: 1, window: { x: 0, y: 0, width: 230, height: 408 } })).toEqual({ x: 0, y: 0, width: 230, height: 408 });
  expect(desktopFor({ usable, apps: 1, window: { x: 640.4, y: 12.6, width: 230.2, height: 408 } })).toEqual({ x: 640, y: 13, width: 231, height: 408 });
  expect(desktopFor({ usable, apps: 1, window: { x: 1400, y: -20, width: 230, height: 408 } })).toEqual({ x: 1400, y: 0, width: 112, height: 388 });
  // A window that grew only one way still leaves the rest of the screen out.
  expect(desktopFor({ usable, apps: 1, window: { x: 0, y: 0, width: 800, height: 905 } })).toEqual({ x: 0, y: 0, width: 800, height: 905 });
  // Several Apps keep the whole area, where prepare arranges their windows.
  expect(desktopFor({ usable, apps: 2, window: { x: 0, y: 0, width: 230, height: 408 } })).toEqual(filled);
  // The Scenario's viewport sets the Desktop, centered in the usable area, whatever the window did.
  expect(desktopFor({ usable, apps: 1, window: { x: 0, y: 0, width: 230, height: 408 }, viewport: { width: 1200, height: 760 } })).toEqual({ x: 156, y: 73, width: 1200, height: 760 });
  expect(desktopFor({ usable, apps: 2, window: filled, viewport: { width: 1200, height: 760 } })).toEqual({ x: 156, y: 73, width: 1200, height: 760 });
  expect(() => desktopFor({ usable, apps: 1, window: filled, viewport: { width: 1600, height: 900 }, display: 'Built-in Retina Display' })).toThrow(
    'The Desktop, 1600×900 points, does not fit on Built-in Retina Display (1512×905 points free); use a smaller viewport, or name none so the Desktop takes the usable area');
});

test('a Look\'s viewport sizes the Desktop of a Take of Apps, fitted to the usable area with its proportions', () => {
  const look = { width: 1280, height: 960 }, fit = true;
  // This Mac's usable area holds the Look's viewport: a resizable App's window, made to fill the area, gets a Desktop that size, centered.
  const usable = { width: 1710, height: 1014 }, filled = { x: 0, y: 0, ...usable };
  expect(desktopFor({ usable, apps: 1, window: filled, viewport: look, fit })).toEqual({ x: 215, y: 27, width: 1280, height: 960 });
  // A 13-inch MacBook Air's is about 900 points high: the Desktop is the largest size with the same proportions that fits.
  const air = { width: 1470, height: 900 };
  expect(desktopFor({ usable: air, apps: 1, window: { x: 0, y: 0, ...air }, viewport: look, fit })).toEqual({ x: 135, y: 0, width: 1200, height: 900 });
  expect(desktopFor({ usable: { width: 1512, height: 905 }, apps: 1, window: { x: 0, y: 0, width: 1512, height: 905 }, viewport: look, fit })).toEqual({ x: 153, y: 0, width: 1207, height: 905 });
  // A window that cannot grow to that size, as Calculator's, still gets a Desktop the size of the window.
  expect(desktopFor({ usable, apps: 1, window: { x: 0, y: 0, width: 230, height: 408 }, viewport: look, fit })).toEqual({ x: 0, y: 0, width: 230, height: 408 });
  expect(desktopFor({ usable, apps: 1, window: { x: 0, y: 0, width: 1710, height: 900 }, viewport: look, fit })).toEqual({ x: 0, y: 0, width: 1710, height: 900 });
  // Several Apps share the Look's Desktop, where prepare arranges their windows.
  expect(desktopFor({ usable: air, apps: 2, window: { x: 0, y: 0, width: 230, height: 408 }, viewport: look, fit })).toEqual({ x: 135, y: 0, width: 1200, height: 900 });
  // The Scenario's own viewport is never fitted: one that does not fit is refused.
  expect(() => desktopFor({ usable: air, apps: 1, window: { x: 0, y: 0, ...air }, viewport: look })).toThrow('The Desktop, 1280×960 points, does not fit on the display (1470×900 points free)');
});

test('verification warns when someone used the Mac during a Take of Apps, naming what and when', () => {
  const timeline = { viewport: desktopViewport, windows: [{ t: 0, shown: [appWindow] }] }, frames = [{ timeMs: 0, scale: 2 }];
  expect(desktopWarnings(timeline, { frames, dropped: 0, otherInput: [] })).toEqual([]);
  // The helper notes each burst of input the Director did not make, as [t, 'pointer' | 'key' | 'scroll'].
  const otherInput = [[2.4, 'pointer'], [2.9, 'pointer'], [5.1, 'key'], [6, 'pointer'], [7, 'pointer'], [8, 'pointer'], [9, 'pointer'], [10, 'pointer']];
  expect(desktopWarnings(timeline, { frames, dropped: 0, otherInput })).toEqual([
    'Someone used the Mac during the Take: the pointer at 2.40 s, 2.90 s, 6.00 s, 7.00 s, 8.00 s and 2 more; a key at 5.10 s. The Final\'s Cursor follows only the Scenario, but the App may have reacted; check those moments with frame, or record again and leave the Mac alone.',
  ]);
});

test('a Scenario names exactly one of a start page or an App, given by path or bundle id with arguments', () => {
  expect(scenarioSchema.parse({ name: 'notes', app: { path: 'com.apple.TextEdit' } }).app).toEqual({ path: 'com.apple.TextEdit', args: [] });
  expect(scenarioSchema.parse({ name: 'notes', app: { path: '/Applications/LocalSend.app', args: ['--hidden'] } }).app.args).toEqual(['--hidden']);
  expect(() => scenarioSchema.parse({ name: 'notes' })).toThrow('exactly one of url or app');
  expect(() => scenarioSchema.parse({ name: 'notes', url: 'https://example.com', app: { path: 'com.apple.TextEdit' } })).toThrow('exactly one of url or app');
  expect(() => scenarioSchema.parse({ name: 'notes', app: { path: '' } })).toThrow();
  // Several Apps share one Desktop, the first App's first window filling it.
  const apps = scenarioSchema.parse({ name: 'copy', app: [{ path: 'com.apple.TextEdit' }, { path: 'com.apple.ScriptEditor2', args: ['-x'] }] }).app;
  expect(apps).toEqual([{ path: 'com.apple.TextEdit', args: [] }, { path: 'com.apple.ScriptEditor2', args: ['-x'] }]);
  expect(() => scenarioSchema.parse({ name: 'copy', app: [] })).toThrow();
  // Only a page falls back to 1440×900: without a viewport of its own, an App's Desktop is decided at Capture.
  expect(scenarioSchema.parse({ name: 'notes', app: { path: 'com.apple.TextEdit' } })).not.toHaveProperty('viewport');
  expect(scenarioSchema.parse({ name: 'notes', app: { path: 'com.apple.TextEdit' }, viewport: { width: 1200, height: 760 } }).viewport).toEqual({ width: 1200, height: 760 });
});

test('a Scenario names a device of the Simulator for an iOS App, which is recorded alone', () => {
  expect(scenarioSchema.parse({ name: 'notes', app: { path: 'com.example.notes', simulator: 'iPhone 17' } }).app).toEqual({ path: 'com.example.notes', args: [], simulator: 'iPhone 17' });
  expect(() => scenarioSchema.parse({ name: 'notes', app: { path: 'com.example.notes', simulator: '' } })).toThrow();
  expect(() => scenarioSchema.parse({ name: 'notes', app: [{ path: 'com.example.notes', simulator: 'iPhone 17' }, { path: 'com.apple.TextEdit' }] })).toThrow('An App in the Simulator is recorded alone');
});

test('the device a Scenario names is found by name or UDID, a booted one first, then the one with the newest iOS', () => {
  const runtime = 'com.apple.CoreSimulator.SimRuntime.', listed = { devices: {
    [`${runtime}iOS-26-4`]: [{ udid: 'A1', name: 'iPhone 17', state: 'Booted' }, { udid: 'A2', name: 'iPad mini', state: 'Shutdown' }],
    [`${runtime}iOS-27-2`]: [{ udid: 'B1', name: 'iPhone 17', state: 'Shutdown' }, { udid: 'B2', name: 'iPad mini', state: 'Shutdown' }],
    [`${runtime}iOS-27-10`]: [{ udid: 'C2', name: 'iPad mini', state: 'Shutdown' }],
    [`${runtime}watchOS-27-0`]: [{ udid: 'W1', name: 'Apple Watch', state: 'Booted' }],
  } };
  expect(deviceNamed('iphone 17', listed)).toEqual({ udid: 'A1', name: 'iPhone 17', booted: true, system: 'iOS 26.4' });
  expect(deviceNamed('b1', listed)).toMatchObject({ udid: 'B1', booted: false, system: 'iOS 27.2' });
  expect(deviceNamed('iPad mini', listed).udid).toBe('C2');
  expect(() => deviceNamed('Apple Watch', listed)).toThrow("The Simulator has no device 'Apple Watch'; it has iPhone 17, iPad mini");
});

test('an iOS App needs an Xcode whose Simulator the helper knows, and says which one the Mac has', () => {
  expect(xcodeProblem({ version: '27.2' })).toBeNull();
  expect(xcodeProblem({ version: '26.4' })).toContain('needs Xcode 27 or newer, with an iOS Simulator; this Mac uses Xcode 26.4');
  expect(xcodeProblem(null)).toContain('xcode-select names none');
});

test('a Take of an iOS App has no windows, warns of no one using the Mac, and draws a finger unless the Scenario draws its own Cursor', () => {
  const app = { path: 'com.example.notes', args: [], simulator: 'iPhone 17' }, notes = { focus: [], said: [], forwarded: [], pointer: [[1, 120, 20]], events: [] };
  const timeline = desktopTimelineOf({ apps: [app], viewport: { width: 402, height: 874 }, scale: 3 }, { duration: 5 }, notes);
  expect(timeline.windows).toBeUndefined();
  expect(desktopWarnings(timeline, { frames: [{ timeMs: 0, scale: 3 }], dropped: 0 })).toEqual([]);
  const cursor = more => createEdit(scenarioSchema.parse({ name: 'notes', app, ...more }), timeline, []).cursor;
  expect(cursor()).toMatchObject({ draw: 'dot' });
  expect(cursor({ cursor: { size: 40 } })).toMatchObject({ draw: 'dot', size: 40 });
  expect(cursor({ cursor: { draw: 'ring' } }).draw).toBe('ring');
  expect(cursor({ cursor: false })).toBe(false);
  expect(createEdit(scenarioSchema.parse({ name: 'notes', app: { path: 'com.apple.TextEdit' } }), timeline, []).cursor?.draw).not.toBe('dot');
});

test('a Take of Apps has no browser chrome or address bar by default, unless the Scenario names a chrome', () => {
  const app = scenarioSchema.parse({ name: 'notes', app: { path: 'com.apple.TextEdit' } });
  const edit = createEdit(app, { viewport: desktopViewport, windows: sidecarWindows, events: [] }, []);
  expect(edit.frame.chrome).toBe(false);
  expect(edit.frame.url).toBeUndefined();
  expect(edit.frame.effects).toEqual(DEFAULT_STYLE.frame.effects);
  const named = createEdit({ ...app, frame: { chrome: { draw: 'macos' } } }, { viewport: desktopViewport, windows: sidecarWindows, events: [] }, []);
  expect(named.frame.chrome).toEqual({ draw: 'macos' });
});

test('in a Take of Apps, a new line typed into a field of one line submits it, a Shortcut, and Enter pressed there is one too', async () => {
  const notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [], events: [] };
  const d = createAppDirector({ startedAt: Date.now(), helper: fakeHelper(textEdit(), { focused: { role: 'AXTextField' } }) }, notes);
  await d.type({ x: 100, y: 70 }, 'board\n', { msPerChar: 5 });
  await d.press('Enter');
  await d.press('Tab');
  expect(notes.events.filter(e => e.type === 'shortcut').map(e => e.keys)).toEqual([['Enter'], ['Enter']]);
  const [typed] = notes.events.filter(e => e.type === 'shortcut'), typing = notes.events.find(e => e.type === 'type');
  expect(typed.t).toBeGreaterThanOrEqual(typing.t);
  expect(typed.t).toBeLessThanOrEqual(typing.end);
});

test('in a Take of Apps, a drag notes what it grabs, the smallest element where it starts, and when the Cursor came to rest there', async () => {
  const board = { x: 40, y: 80, width: 700, height: 500 };
  const app = [{ role: 'AXWindow', subrole: 'AXStandardWindow', title: 'Board', focused: true, frame: { x: 0, y: 0, width: 800, height: 620 }, children: [
    { role: 'AXGroup', frame: board, children: [
      { role: 'AXGroup', frame: { x: 40, y: 80, width: 340, height: 500 }, children: [button('Card', { frame: { x: 50, y: 90, width: 320, height: 60 } })] },
      { role: 'AXGroup', frame: { x: 400, y: 80, width: 340, height: 500 } },
    ] },
  ] }];
  const notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [], events: [] };
  const d = createAppDirector({ startedAt: Date.now(), helper: fakeHelper(app, { covered: ({ x }) => x > 760 && 'Notes' }) }, notes);
  await d.drag({ x: 200, y: 120 }, { x: 560, y: 300 }, { duration: 50 });
  expect(notes.events.at(-1)).toMatchObject({ type: 'drag', box: { x: 50, y: 90, width: 320, height: 60 } });
  expect(notes.events.at(-1).reached).toBeGreaterThanOrEqual(notes.events.at(-1).setOff);
});

test('a drag passes the points it is given on its way in one stroke, held where asked for a time or while a function runs, which can make a Mark', async () => {
  const notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [], events: [] }, helper = fakeHelper(textEdit());
  const d = createAppDirector({ startedAt: Date.now(), helper }, notes);
  let where;
  await d.drag({ x: 100, y: 100 }, { x: 500, y: 300 }, { duration: 40, via: [{ x: 200, y: 200, hold: 100 }, { x: 300, y: 500, hold: async () => {
    where = notes.pointer.at(-1).slice(1);
    await d.mark('stuck', { x: 280, y: 480, width: 40, height: 40 });
    await d.wait(400);
  } }] });
  expect(where).toEqual([300, 500]);
  const [drag] = notes.events.filter(event => event.type === 'drag'), [stuck] = notes.marks;
  expect(drag).toMatchObject({ from: { x: 100, y: 100 }, to: { x: 500, y: 300 } });
  expect(stuck).toMatchObject({ name: 'stuck', tab: 0, box: { x: 280, y: 480, width: 40, height: 40 } });
  expect(stuck.t).toBeGreaterThan(drag.t);
  expect(drag.end - stuck.t).toBeGreaterThan(0.35);
  expect(notes.held.map(({ t, end }) => end - t)).toEqual([expect.closeTo(0.1, 1), expect.closeTo(0.4, 1)]);
  notes.pointer.length = 0;
  await d.drag({ x: 100, y: 100 }, { x: 300, y: 100 }, { duration: 300, via: [{ x: 150, y: 200 }, { x: 200, y: 220 }, { x: 250, y: 200 }] });
  const pressed = notes.pointer.findLastIndex(([, x, y]) => x === 100 && y === 100), drawn = notes.pointer.slice(pressed).filter(([, , y]) => y > 110), steps = drawn.slice(1).map(([, x, y], i) => Math.hypot(x - drawn[i][1], y - drawn[i][2]));
  expect(Math.max(...drawn.map(([, , y]) => y))).toBeWithin(215, 226);
  expect(Math.min(...steps.slice(0, -3))).toBeGreaterThan(1);
  const timeline = desktopTimelineOf({ apps: [{ path: 'com.apple.TextEdit', args: [] }], viewport: desktopViewport, scale: 2 }, { duration: 2, windows: sidecarWindows }, notes);
  expect(timeline.events.filter(event => event.type === 'mark')).toEqual([{ type: 'mark', ...stuck }]);
  await expect(d.drag({ x: 100, y: 100 }, { x: 200, y: 100 }, { via: [{ x: 150 }] })).rejects.toThrow('d.drag passes via a list of points');
  await expect(d.mark('stuck')).rejects.toThrow("d.mark('stuck') was already marked at");
  await expect(d.mark('')).rejects.toThrow('d.mark needs a name');
  await expect(d.mark('far', { x: 1, y: 2 })).rejects.toThrow('width: undefined');
});

test('d.wait and d.at are Holds the Timeline keeps, but the Director\'s own pauses and a Line it waits on are not', async () => {
  const notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [], events: [] };
  const d = createAppDirector({ startedAt: Date.now(), helper: fakeHelper(textEdit()), voiced: new Map([['build', quickBuild]]) }, notes);
  await d.say('build');
  await d.wait(200);
  await d.type({ x: 100, y: 70 }, 'board', { msPerChar: 5 });
  const typed = d.time();
  await d.at(typed + 0.3);
  const timeline = desktopTimelineOf({ apps: [{ path: 'com.apple.TextEdit', args: [] }], viewport: desktopViewport, scale: 2 }, { duration: 2, windows: sidecarWindows }, notes);
  const holds = timeline.events.filter(event => event.type === 'hold');
  expect(holds).toHaveLength(2);
  // The wait starts as the 0.5 s Line ends; the hold until a time ends at it.
  expect(holds[0].t).toBeCloseTo(0.5, 1);
  expect(holds[0].end - holds[0].t).toBeCloseTo(0.2, 1);
  expect(holds[1].t).toBeCloseTo(typed, 1);
  expect(holds[1].end).toBeCloseTo(typed + 0.3, 1);
  // A wait that asks for no time holds nothing, so it never splits a still span in two.
  await d.wait(0);
  await d.at(0.1);
  expect(notes.held).toHaveLength(2);
});

test('in a Take of Apps, the Cursor glides to a click as long as the camera takes to come to rest on it, and no longer for a nudge', async () => {
  const notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [], events: [] };
  const d = createAppDirector({ startedAt: Date.now(), fps: 120, speed: 8, helper: fakeHelper(textEdit()), edit: DEFAULT_STYLE, viewport: desktopViewport }, notes);
  await d.click({ x: 600, y: 400 });
  await d.click({ x: 610, y: 404 });
  const [far, near] = notes.events.filter(event => event.type === 'click'), longest = settleSeconds(DEFAULT_STYLE.camera);
  // From wide, the camera zooms in: the Cursor, quick at speed 8, still takes the camera's time to press.
  expect(far.t - far.setOff).toBeGreaterThan(0.8 * longest);
  // A click beside it, in the zoom already framing it, moves the camera not at all: a person's time.
  expect(near.t - near.setOff).toBeLessThan(0.3);
  // A click the camera does not follow is never paced.
  await d.click({ x: 100, y: 100 }, { focus: false });
  const loose = notes.events.at(-1);
  expect(loose.t - loose.setOff).toBeLessThan(0.3);
});

test('in a Take of Apps, after a click brings up a Dialog, the next action the camera follows waits until the camera has rested on it', async () => {
  const notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [], events: [] }, startedAt = Date.now(), edit = DEFAULT_STYLE;
  // A sheet shows 0.1 s after the first click is released, and stays.
  const sheet = { id: 11, layer: 0, x: 300, y: 28, width: 600, height: 400, radius: 10, dialog: 'sheet' };
  const shown = () => {
    const click = notes.events.find(event => event.type === 'click'), t = click && click.end + 0.1;
    return click && (Date.now() - startedAt) / 1000 >= t ? [{ t: 0, shown: [appWindow] }, { t, shown: [appWindow, sheet] }] : [{ t: 0, shown: [appWindow] }];
  };
  const d = createAppDirector({ startedAt, fps: 120, speed: 8, helper: fakeHelper(textEdit(), { shown }), edit, viewport: desktopViewport }, notes);
  await d.click({ x: 600, y: 300 });
  await d.wait(0.2);
  await d.click({ x: 700, y: 380 }, 50);
  const [first, second] = notes.events.filter(event => event.type === 'click'), appeared = first.end + 0.1;
  // The camera eases out to the sheet once the press is seen whole, then rests dialogRest before the Cursor sets off for the next click.
  expect(second.setOff).toBeGreaterThan(appeared + edit.camera.dialogRest);
  // Without the Dialog, a click a person's pause later sets off at once.
  const plain = { focus: [], wide: [], said: [], forwarded: [], pointer: [], events: [] };
  const p = createAppDirector({ startedAt: Date.now(), fps: 120, speed: 8, helper: fakeHelper(textEdit()), edit, viewport: desktopViewport }, plain);
  await p.click({ x: 600, y: 300 });
  await p.wait(0.2);
  await p.click({ x: 700, y: 380 }, 50);
  const [one, two] = plain.events.filter(event => event.type === 'click');
  expect(two.setOff - one.end).toBeLessThan(edit.camera.dialogRest);
}, 15_000);

test('in a Take of Apps, an action in a window Accessibility gives before it shows waits for it to show, then for the camera to rest on it', async () => {
  const notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [], events: [] }, startedAt = Date.now(), edit = DEFAULT_STYLE;
  // The Fonts window, a dialog window, shows on the Desktop only 0.4 s into the Take, though its field is there from the start.
  const fonts = { id: 20, layer: 3, x: 800, y: 100, width: 300, height: 400, radius: 10, dialog: 'dialog' };
  const shown = () => (Date.now() - startedAt) / 1000 >= 0.4 ? [{ t: 0, shown: [appWindow] }, { t: 0.4, shown: [appWindow, fonts] }] : [{ t: 0, shown: [appWindow] }];
  const d = createAppDirector({ startedAt, fps: 120, speed: 8, helper: fakeHelper(textEdit(), { shown }), edit, viewport: desktopViewport, apps: [TEXTEDIT] }, notes);
  await d.click({ x: 600, y: 300 }, 50);
  await d.type(d.app('TextEdit').window('Fonts').getByRole('textbox', { name: 'Size' }), '14');
  const click = notes.events.filter(event => event.type === 'click')[1];
  expect(click.setOff).toBeGreaterThan(0.4 + edit.camera.dialogRest);
}, 15_000);

test('the Director of a Take of Apps keeps time, says Lines, fast-forwards and focuses', async () => {
  const notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [], events: [] };
  const d = createAppDirector({ startedAt: Date.now(), helper: fakeHelper(textEdit()) }, notes);
  await d.focus({ x: 10, y: 20, width: 300, height: 40 }, 1);
  await d.say('open', 'Open a document');
  expect(await d.fastForward(async () => 'done', 3)).toBe('done');
  expect(notes.focus).toEqual([{ t: 1, box: { x: 10, y: 20, width: 300, height: 40 }, tab: 0 }]);
  expect(notes.said).toMatchObject([{ id: 'open', text: 'Open a document' }]);
  expect(notes.forwarded).toMatchObject([{ rate: 3 }]);
});

test('a wait fast-forwarded with badge false keeps the badge off in the first Edit', async () => {
  const notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [], events: [] };
  const d = createAppDirector({ startedAt: Date.now(), helper: fakeHelper(textEdit()) }, notes);
  await d.fastForward(async () => {}, { rate: 2, badge: false });
  await d.fastForward(async () => {});
  const timeline = desktopTimelineOf({ apps: [{ path: 'com.apple.TextEdit', args: [] }], viewport: desktopViewport, scale: 2 }, { duration: 1, windows: sidecarWindows }, notes);
  const edit = createEdit(scenarioSchema.parse({ name: 'notes', app: { path: 'com.apple.TextEdit' } }), timeline, []);
  expect(edit.fastForward).toMatchObject([{ rate: 2, badge: false }, { rate: 4 }]);
  expect(edit.fastForward[1]).not.toHaveProperty('badge');
  await expect(d.fastForward(async () => {}, { badge: 'no' })).rejects.toThrow("d.fastForward's badge is true or false, not 'no'");
});

test('the Director hides and shows the Cursor, and refuses to move the pointer while it is hidden', async () => {
  const notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [], events: [] };
  const d = createAppDirector({ startedAt: Date.now(), helper: fakeHelper(textEdit()) }, notes);
  expect(() => d.showCursor()).toThrow('d.showCursor was called while the Cursor shows; hide it first with d.hideCursor()');
  d.hideCursor();
  expect(() => d.hideCursor()).toThrow('d.hideCursor was called while the Cursor is already hidden, since 0.00 s; remove this call, or d.showCursor() before it');
  await expect(d.move(10, 10)).rejects.toThrow('The pointer cannot move while the Cursor is hidden, since 0.00 s; call d.showCursor() first');
  await expect(d.click({ x: 10, y: 10 })).rejects.toThrow('The pointer cannot move while the Cursor is hidden');
  expect(notes.pointer).toEqual([]);
  await d.wait(20);
  d.showCursor();
  await d.move(10, 10, 0);
  d.hideCursor();
  expect(notes.hidden).toEqual([{ t: expect.any(Number), end: expect.any(Number) }, { t: expect.any(Number) }]);
  expect(notes.hidden[0].end).toBeGreaterThan(notes.hidden[0].t);
});

test('a Take that hides the Cursor before it first waits draws no Cursor from its first frame, and fades it in as it shows', async () => {
  const notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [], events: [] };
  // The Director starts a little into Capture, yet a span it starts before any wait starts at 0.
  const d = createAppDirector({ startedAt: Date.now() - 280, helper: fakeHelper(textEdit()) }, notes);
  d.hideCursor();
  await d.wait(400);
  d.showCursor();
  const timeline = desktopTimelineOf({ apps: [{ path: 'com.apple.TextEdit', args: [] }], viewport: desktopViewport, scale: 2 }, { duration: 1, windows: sidecarWindows }, notes);
  const edit = createEdit(scenarioSchema.parse({ name: 'notes', app: { path: 'com.apple.TextEdit' } }), timeline, []);
  const [{ start, end }] = edit.cursorHidden;
  expect(start).toBe(0);
  // The 280 ms and the wait of 400 ms, less what a timer may be early.
  expect(end).toBeGreaterThan(0.67);
  // A Start card of 2 s holds the Take's first frame as it hands over: the Cursor is gone there too, with no fade-out.
  const spans = cursorHiddenSpans(edit.cursorHidden, t => t + 2, { duration: 12, endWide: 1.5 });
  for (const t of [0, 1.9, 2, 2.1]) expect(cursorHiddenAt(spans, t)).toBe(1);
  expect(cursorHiddenAt(spans, 2 + end - 0.15)).toBeCloseTo(0.5, 9);
  expect(cursorHiddenAt(spans, 2 + end)).toBe(0);
  // Once the Scenario has waited, a span starts where it is called, and fades out.
  d.hideCursor();
  expect(notes.hidden[1].t).toBeGreaterThan(0.67);
});

test('the Director of a Take of Apps marks where the Apps are heard, with the rules of a page, naming the Apps, and the first Edit hears them there', async () => {
  const notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [], events: [] };
  const d = createAppDirector({ startedAt: Date.now(), helper: fakeHelper(textEdit()) }, notes);
  expect(() => d.mute()).toThrow('d.mute was called while the Apps are not heard; unmute them first with d.unmute()');
  d.unmute();
  expect(() => d.unmute()).toThrow(/^d\.unmute was called while the Apps are already heard, since 0\.0\d s; remove this call, or d\.mute\(\) before it$/);
  await expect(d.say('open', 'Open a document')).rejects.toThrow(/^Line 'open' is said while the Apps are heard, since 0\.0\d s; call d\.mute\(\) before it$/);
  await expect(d.fastForward(async () => {})).rejects.toThrow(/^d\.fastForward was called while the Apps are heard, since 0\.0\d s; call d\.mute\(\) before it$/);
  await d.wait(20);
  d.mute();
  await d.fastForward(async () => expect(() => d.unmute()).toThrow(/^d\.unmute was called inside the d\.fastForward from 0\.\d\d s, which the Final plays faster than Sound can play; unmute after the wait$/));
  d.unmute();
  expect(notes.heard).toEqual([{ t: expect.any(Number), end: expect.any(Number) }, { t: expect.any(Number) }]);
  expect(notes.heard[0].end).toBeGreaterThan(notes.heard[0].t);
  const timeline = desktopTimelineOf({ apps: [{ path: 'com.apple.TextEdit', args: [] }], viewport: desktopViewport, scale: 2 }, { duration: 1, windows: sidecarWindows }, notes);
  expect(timeline.events.filter(event => event.type === 'soundHeard')).toEqual(notes.heard.map(span => ({ type: 'soundHeard', ...span })));
  const edit = createEdit(scenarioSchema.parse({ name: 'notes', app: { path: 'com.apple.TextEdit' } }), timeline, []);
  expect(edit.sound).toEqual({ volume: 1, heard: [{ start: notes.heard[0].t, end: notes.heard[0].end }, { start: notes.heard[1].t }] });
});

test('the Director of a Take of Apps refuses to unmute on a Mac whose helper records no Sound, naming macOS 14.2', () => {
  const notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [], events: [] };
  const d = createAppDirector({ startedAt: Date.now(), helper: fakeHelper(textEdit(), { sound: false }) }, notes);
  const why = 'this Mac records no Sound of Apps, since recording it needs macOS 14.2 or later; update macOS, or remove the call to record the picture alone';
  expect(() => d.unmute()).toThrow(`d.unmute has nothing to hear: ${why}`);
  expect(() => d.mute()).toThrow(`d.mute has nothing to hear: ${why}`);
  expect(notes.heard ?? []).toEqual([]);
});

test('the first Edit hides the Cursor where the Scenario did, and a Look keeps that out', () => {
  const notes = { focus: [], said: [], forwarded: [], pointer: [], events: [], hidden: [{ t: 2, end: 3 }, { t: 6 }] };
  const timeline = desktopTimelineOf({ apps: [{ path: 'com.apple.TextEdit', args: [] }], viewport: desktopViewport, scale: 2 }, { duration: 8, windows: sidecarWindows }, notes);
  expect(timeline.events).toEqual([{ type: 'cursorHidden', t: 2, end: 3 }, { type: 'cursorHidden', t: 6 }]);
  const edit = createEdit(scenarioSchema.parse({ name: 'notes', app: { path: 'com.apple.TextEdit' } }), timeline, []);
  expect(edit.cursorHidden).toEqual([{ start: 2, end: 3 }, { start: 6 }]);
  expect(withDefaults({}).cursorHidden).toEqual([]);
  expect(lookFromEdit(edit)).not.toHaveProperty('cursorHidden');
  expect(applyLook(edit, lookFromEdit(withDefaults({}))).cursorHidden).toEqual(edit.cursorHidden);
  // A Take of a page carries them the same way.
  const stopped = { durationSeconds: 8, fronts: [], tabs: [{ id: 0, opener: null, opened: 0, closed: null, viewport: main, url: 'https://app.test/', start: 0, navigations: [] }] };
  const observed = new Map([[0, { pointer: [], shapes: [], events: [], turned: [], unplaced: [] }]]);
  const page = timelineOf({ url: 'https://app.test/', viewport: main, scale: 2 }, stopped, observed, notes, 50_000);
  expect(createEdit(scenarioSchema.parse({ name: 'demo', url: 'https://app.test/' }), page, []).cursorHidden).toEqual(edit.cursorHidden);
});

test('the first Edit hears Sound where the Scenario unmuted it, at volume 1, and a Look keeps the spans out', () => {
  const notes = { focus: [], said: [], forwarded: [], pointer: [], heard: [{ t: 1.5, end: 3 }, { t: 6 }] };
  const stopped = { durationSeconds: 8, fronts: [], tabs: [{ id: 0, opener: null, opened: 0, closed: null, viewport: main, url: 'https://app.test/', start: 0, navigations: [] }] };
  const observed = new Map([[0, { pointer: [], shapes: [], events: [], turned: [], unplaced: [] }]]);
  const timeline = timelineOf({ url: 'https://app.test/', viewport: main, scale: 2 }, stopped, observed, notes, 50_000);
  expect(timeline.events).toEqual([{ type: 'soundHeard', t: 1.5, end: 3 }, { type: 'soundHeard', t: 6 }]);
  const edit = createEdit(scenarioSchema.parse({ name: 'demo', url: 'https://app.test/' }), timeline, []);
  expect(edit.sound).toEqual({ volume: 1, heard: [{ start: 1.5, end: 3 }, { start: 6 }] });
  // A Take recorded before Sound, or without a span, hears none.
  expect(withDefaults({}).sound).toEqual({ volume: 1, heard: [] });
  const look = lookFromEdit(merge(edit, { sound: { volume: 0.5 } }));
  expect(look.sound).toEqual({ volume: 0.5 });
  expect(applyLook(edit, look).sound).toEqual({ volume: 0.5, heard: edit.sound.heard });
});

test('the Sound an Edit hears is refused for a span that starts before the Take, ends before it starts or overlaps another, and a bad volume', () => {
  const take = { map: timeMap([], 10), duration: 10, lines: [], fastForward: [] };
  expect(soundProblems({ volume: 1, heard: [{ start: 0, end: 2 }, { start: 2, end: 3 }, { start: 5 }] }, take)).toEqual([]);
  expect(soundProblems({ volume: 0.5, heard: [] }, take)).toEqual([]);
  expect(soundProblems({ volume: 1, heard: [{ start: -0.5, end: 1 }] }, take)).toEqual(['The span of Sound from -0.50 s starts before the Take; give it a start of 0 s or later']);
  expect(soundProblems({ volume: 1, heard: [{ start: 2, end: 2 }, { start: 4, end: 3 }] }, take)).toEqual([
    'The span of Sound from 2.00 s needs an end after its start, in seconds, or none to last to the end',
    'The span of Sound from 4.00 s needs an end after its start, in seconds, or none to last to the end',
  ]);
  expect(soundProblems({ volume: 1, heard: [{ start: 4 }, { start: 1, end: 4.5 }] }, take)).toEqual(['The span of Sound from 1.00 s overlaps the one from 4.00 s']);
  expect(soundProblems({ volume: 1, heard: [{ start: 1 }, { start: 3, end: 4 }] }, take)).toEqual(['The span of Sound from 1.00 s overlaps the one from 3.00 s']);
  expect(soundProblems({ volume: 1, heard: [{ end: 4 }] }, take)).toEqual(['The span of Sound {"end":4} needs a start in seconds']);
  for (const volume of [-1, 'loud', null]) expect(soundProblems({ volume, heard: [] }, take)).toEqual([`sound.volume is ${JSON.stringify(volume)}; use a number of 0 or more, 1 as recorded`]);
  expect(soundProblems({ volume: 1, heard: 'all' }, take)).toEqual(['sound.heard is "all"; use a list of spans such as { "start": 2, "end": 5 } in seconds']);
});

test('Sound is heard in Final time, each span to its end or the end of the Take', () => {
  const map = timeMap([{ start: 4, end: 6, rate: 4 }], 10);
  const [before, after, open] = heardInFinal([{ start: 1, end: 3 }, { start: 7, end: 8 }, { start: 9 }], { map, duration: 10 });
  expect(before).toEqual({ start: 1, end: 3, from: 1, until: 3 });
  expect(after.start).toBeCloseTo(map.outputAt(7), 9);
  expect(after.end - after.start).toBeCloseTo(1, 9);
  expect(open.end - open.start).toBeCloseTo(1, 9);
  // A span past the Take plays to its end; one after it, not at all.
  expect(heardInFinal([{ start: 1, end: 30 }, { start: 12 }], { map: timeMap([], 10), duration: 10 })).toEqual([{ start: 1, end: 10, from: 1, until: 10 }]);
});

test('every Edit plays a quiet click sound unless it says false, and a Look carries it', () => {
  expect(withDefaults({}).clickSound).toEqual({ volume: 0.25 });
  // An Edit written before click sounds plays them on its next render.
  expect(withDefaults({ schemaVersion: 4, clickEffect: false }).clickSound).toEqual({ volume: 0.25 });
  expect(withDefaults({ clickSound: false }).clickSound).toBe(false);
  expect(withDefaults({ clickSound: { src: 'tick.wav' } }).clickSound).toEqual({ volume: 0.25, src: 'tick.wav' });
  const edit = withDefaults({ clickSound: { volume: 0.4 } });
  expect(lookFromEdit(edit).clickSound).toEqual({ volume: 0.4 });
  expect(applyLook(withDefaults({}), { clickSound: false }).clickSound).toBe(false);
  expect(applyLook(edit, { clickSound: { volume: 0.1 } }).clickSound).toEqual({ volume: 0.1 });
});

test('a click sound is refused when it is neither false nor an object, with a bad volume, or with a src that names no file', () => {
  expect(clickSoundProblems(false)).toEqual([]);
  expect(clickSoundProblems({ volume: 0.25 })).toEqual([]);
  expect(clickSoundProblems({ volume: 0, src: 'styles/tick.wav' })).toEqual([]);
  for (const clickSound of [true, null, 'click', [1]]) expect(clickSoundProblems(clickSound)).toEqual([`clickSound is ${JSON.stringify(clickSound)}; use false for none, or { "volume": 0.25 }, with "src" naming a sound file of your own`]);
  for (const volume of [-0.1, '0.3', undefined]) expect(clickSoundProblems({ volume })).toEqual([`clickSound.volume is ${JSON.stringify(volume)}; use a number of 0 or more`]);
  for (const src of ['tick', 3, '']) expect(clickSoundProblems({ volume: 1, src })).toEqual([`clickSound.src is ${JSON.stringify(src)}; name a sound file with its extension, relative to the Look or Take`]);
});

test('a click sound plays as each press goes down and comes up, a drag\'s at its grab and drop, in Final time, and none inside a fast-forward', () => {
  const events = [
    { type: 'click', t: 1, end: 1.1, x: 5, y: 6 }, { type: 'type', t: 2, end: 3 },
    { type: 'drag', t: 4, end: 5, from: { x: 1, y: 2 }, to: { x: 3, y: 4 } }, { type: 'shortcut', t: 6, keys: 'Meta+S' }, { type: 'click', t: 0.5, end: 0.6, x: 1, y: 1 },
  ];
  const play = (at, release = false) => ({ at, release, ducked: false });
  expect(clickPlays(events, timeMap([], 10))).toEqual([play(0.5), play(0.6, true), play(1), play(1.1, true), play(4), play(5, true)]);
  // After a fast-forward, each plays where the Final shows it; inside one, its ramps included, none plays,
  // so a press just before one plays without its release.
  const map = timeMap([{ start: 2, end: 3.5, rate: 4 }], 10);
  expect(clickPlays(events, map)).toEqual([play(0.5), play(0.6, true), play(1), play(1.1, true), play(map.outputAt(4)), play(map.outputAt(5), true)]);
  const click = t => ({ type: 'click', t, end: t + 0.1, x: 0, y: 0 });
  expect(clickPlays([click(2.01), click(3), click(3.39)], map)).toEqual([]);
  expect(clickPlays([click(1.95)], map)).toEqual([play(1.95)]);
});

test('a click sound is lowered while a Line speaks, and only then', () => {
  const click = t => ({ type: 'click', t, end: t + 0.05, x: 0, y: 0 });
  const lines = [{ start: 1, duration: 2 }];
  expect(clickPlays([click(0.9), click(1), click(2.95)], timeMap([], 10), lines).map(({ release, ducked }) => [release, ducked]))
    .toEqual([[false, false], [true, false], [false, true], [true, true], [false, true], [true, false]]);
  expect(UNDER_LINE).toBe(0.5);
  expect(RELEASE).toBe(0.5);
});

test('CueTake\'s own click and its release are short and the same every time, start and end on silence, and peak at 0.8', () => {
  const energy = list => list.reduce((sum, v) => sum + v * v, 0);
  for (const release of [false, true]) {
    const samples = clickSamples(48000, release);
    expect(samples.length).toBe(Math.round(CLICK_LENGTH * 48000));
    expect(CLICK_LENGTH).toBeLessThanOrEqual(0.05);
    expect(clickSamples(48000, release)).toEqual(samples);
    expect(Math.max(...samples.map(Math.abs))).toBeCloseTo(0.8, 6);
    expect(Math.abs(samples[0])).toBeLessThan(0.05);
    expect(Math.abs(samples.at(-1))).toBeLessThan(0.01);
    // Most of its energy is in its first 15 ms, so it reads as a tap, not a tone.
    expect(energy(samples.subarray(0, 720)) / energy(samples)).toBeGreaterThan(0.9);
  }
  expect(clickSamples(48000, true)).not.toEqual(clickSamples(48000));
});

test('a click sound\'s own file is copied beside its Take or Look and served to Render by URL', async () => {
  const from = await tmp('cuetake-from-'), to = await tmp('cuetake-to-');
  try {
    await fs.writeFile(join(from, 'tick.wav'), 'RIFF');
    const copied = await bundle({ clickSound: { volume: 0.3, src: 'tick.wav' } }, from, join(to, 'styles'), 'styles/');
    expect(copied.clickSound).toEqual({ volume: 0.3, src: 'styles/tick.wav' });
    expect(await fs.readFile(join(to, 'styles', 'tick.wav'), 'utf8')).toBe('RIFF');
    expect(resolvedLook({ look: { clickSound: { src: 'tick.wav' } }, dir: from }).clickSound.src).toBe(join(from, 'tick.wav'));
    const { edit, files } = forRender(withDefaults(copied), to);
    expect(edit.clickSound).toEqual({ volume: 0.3, src: 'styles/tick.wav', url: expect.stringMatching(/^\/files\/style-\d+\.wav$/) });
    expect(files[edit.clickSound.url.slice('/files/'.length)]).toBe(join(to, 'styles', 'tick.wav'));
    // CueTake's own click needs no file.
    expect(forRender(withDefaults({}), to).edit.clickSound).toEqual({ volume: 0.25 });
  } finally { await fs.rm(from, { recursive: true, force: true }); await fs.rm(to, { recursive: true, force: true }); }
});

/** A mono 48 kHz track `seconds` long, silent but for a 440 Hz tone of amplitude `amplitude` over each [from, to] of `tones`. */
function track(seconds, tones) {
  const rate = 48000, samples = new Float32Array(Math.round(seconds * rate));
  for (const [from, to, amplitude] of tones) for (let i = Math.round(from * rate); i < Math.round(to * rate); i++) samples[i] = amplitude * Math.sin(2 * Math.PI * 440 * i / rate);
  return audioPowers(samples, rate);
}

test('verify warns about a heard span that is nearly silent, naming it, and not about one the page plays in', () => {
  // The page plays from 2 to 4 s of the Final; the span from 5 s hears nothing, as when its sound was blocked.
  const powers = track(8, [[2, 4, 0.5]]);
  const heard = [{ start: 2, end: 4, from: 2 }, { start: 5, end: 7, from: 9.5 }];
  expect(soundWarnings({ volume: 1, heard, lines: [], powers })).toEqual([
    "The span of Sound from 9.50 s (5.00 to 7.00 s of the Final) is nearly silent: its Sound may have been blocked or never started. Start it with a click in the Scenario before d.unmute(), or move or remove the span in sound.heard.",
  ]);
  // A Take that hears no Sound gets no warning about it.
  expect(soundWarnings({ volume: 1, heard: [], lines: [{ id: 'a', start: 1, duration: 2 }], powers })).toEqual([]);
});

test('verify warns that it could not measure the heard Sound when the Final\'s audio does not decode whole', () => {
  const heard = [{ start: 2, end: 4, from: 2 }];
  expect(soundWarnings({ volume: 1, heard, lines: [{ id: 'a', start: 0.5, duration: 1 }], powers: null })).toEqual([
    "The Sound in the heard spans could not be measured, since the browser did not decode the Final's audio as a whole, so verify cannot tell whether a span is nearly silent or how loud it is against the Lines. Play the Final and listen to each span.",
  ]);
  expect(soundWarnings({ volume: 1, heard: [], lines: [], powers: null })).toEqual([]);
});

test('verify measures a heard span shorter than its measuring blocks by every block it overlaps', () => {
  // From 2.16 to 2.19 s the span covers no block's middle; it lies inside the tone, so it is not silent.
  const powers = track(8, [[2, 4, 0.5]]);
  expect(soundWarnings({ volume: 1, heard: [{ start: 2.16, end: 2.19, from: 2.16 }], lines: [], powers })).toEqual([]);
  expect(soundWarnings({ volume: 1, heard: [{ start: 5.16, end: 5.19, from: 5.16 }], lines: [], powers })).toEqual([
    'The span of Sound from 5.16 s (5.16 to 5.19 s of the Final) is nearly silent: its Sound may have been blocked or never started. Start it with a click in the Scenario before d.unmute(), or move or remove the span in sound.heard.',
  ]);
});

test('verify reports how much louder or quieter the heard Sound is than the Lines, and the volume that would match them', () => {
  // Sound at half of full scale from 2 to 4 s; Lines at a quarter, 6 dB quieter, with a pause in the second.
  const powers = track(10, [[2, 4, 0.5], [0.5, 1.5, 0.25], [4.5, 5.5, 0.25], [6, 7, 0.25]]);
  const lines = [{ id: 'a', start: 0.5, duration: 1 }, { id: 'b', start: 4.5, duration: 2.5 }];
  const heard = [{ start: 2, end: 4, from: 2 }];
  const louder = 'The Sound in the heard spans is 6.0 dB louder than the Lines; sound.volume 0.4 would make it as loud as them.';
  expect(soundWarnings({ volume: 0.8, heard, lines, powers })).toEqual([louder]);
  // A silent span counts toward neither level; it only warns.
  expect(soundWarnings({ volume: 0.8, heard: [...heard, { start: 7.5, end: 9, from: 7.5 }], lines, powers })[1]).toBe(louder);
  const quiet = track(10, [[2, 4, 0.125], [0.5, 1.5, 0.25]]);
  expect(soundWarnings({ volume: 1, heard, lines: lines.slice(0, 1), powers: quiet })).toEqual(['The Sound in the heard spans is 6.0 dB quieter than the Lines; sound.volume 2 would make it as loud as them.']);
  // Without Lines there is nothing to compare it with.
  expect(soundWarnings({ volume: 1, heard, lines: [], powers })).toEqual([]);
});

test('the Director of a Take of Apps refuses a focus on anything but a box of finite numbers, at the call', () => {
  const notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [], events: [] };
  const d = createAppDirector({ startedAt: Date.now(), helper: fakeHelper(textEdit()) }, notes);
  const save = d.page.getByRole('button', { name: 'Save' });
  expect(() => d.focus(save)).toThrow(`d.focus needs a box { x, y, width, height } of finite numbers, but got the locator ${save}; an App's locator has no box to read, so pass the element's frame in Desktop points, as scripts/cuetake tree lists it`);
  expect(() => d.focus({ x: 10, y: 20, width: 300 })).toThrow('d.focus needs a box { x, y, width, height } of finite numbers, but got { x: 10, y: 20, width: 300, height: undefined }');
  expect(() => d.focus({ x: 10, y: NaN, width: 300, height: 40 })).toThrow('but got { x: 10, y: NaN, width: 300, height: 40 }');
  expect(() => d.focus(null)).toThrow('d.focus needs a box { x, y, width, height } of finite numbers, but got null');
  expect(() => d.focus({ x: 10, y: 20, width: 300, height: 40 }, '1')).toThrow("d.focus needs its time in seconds as a finite number, not '1'");
  expect(notes.focus).toEqual([]);
});

const quickBuild = { ...build, duration: 0.5, words: [{ text: 'First', start: 0, end: 0.05 }, { text: 'to-spec,', start: 0.1, end: 0.2 }, { text: 'then', start: 0.22, end: 0.27 }, { text: 'TDD.', start: 0.3, end: 0.4 }] };

test('the Director refuses to unmute while a voiced Line the Scenario did not wait for is still said', async () => {
  const notes = { focus: [], said: [], forwarded: [] };
  const clock = clockOf({ startedAt: Date.now(), voiced: new Map([['build', quickBuild]]) }, notes, () => 0);
  const line = clock.say('build');
  expect(() => clock.unmute()).toThrow(/^d\.unmute was called while Line 'build' is said, until 0\.5\d s; await its d\.say\(\) before unmuting$/);
  await line;
  clock.unmute();
  expect(notes.heard).toEqual([{ t: expect.any(Number) }]);
});

test('a voiced Line resolves each of its words as the voice reaches it, and still ends with the Line', async () => {
  const notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [], events: [] };
  const d = createAppDirector({ startedAt: Date.now(), helper: fakeHelper(textEdit()), voiced: new Map([['build', quickBuild]]) }, notes);
  const line = d.say('build');
  await line.word('to-spec');
  expect(d.time()).toBeCloseTo(0.1, 1);
  await line.word('TDD');
  await d.focus({ x: 10, y: 20, width: 300, height: 40 });
  await line;
  expect(notes.focus[0].t).toBeGreaterThanOrEqual(0.3);
  expect(notes.focus[0].t).toBeLessThan(0.35);
  expect(d.time()).toBeGreaterThanOrEqual(0.5);
  expect(notes.said).toEqual([{ t: expect.any(Number), id: 'build' }]);
});

test('a voiced Line without word timings resolves a word by its spoken characters', async () => {
  const notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [], events: [] };
  const d = createAppDirector({ startedAt: Date.now(), helper: fakeHelper(textEdit()), voiced: new Map([['build', { ...build, duration: 0.36 }]]) }, notes);
  const line = d.say('build');
  await line.word('TDD');
  await d.focus({ x: 10, y: 20, width: 300, height: 40 });
  // 15 of the Line's 18 spoken characters come before "TDD": 0.3 s into 0.36 s.
  expect(notes.focus[0].t).toBeGreaterThanOrEqual(0.3);
  expect(notes.focus[0].t).toBeLessThan(0.35);
  await line;
});

test('without a Narration a word resolves at once, but one the Line does not say still fails', async () => {
  const notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [], events: [] };
  const d = createAppDirector({ startedAt: Date.now(), helper: fakeHelper(textEdit()) }, notes);
  const line = d.say('build', build.text);
  await line.word('TDD');
  expect(d.time()).toBeLessThan(0.05);
  await expect(line.word('tickets')).rejects.toThrow(`Line 'build' does not say 'tickets' after the word before; its text is "First to-spec, then TDD."`);
});

test('a word the Scenario waits for after the voice said it resolves at once and is noted as late', async () => {
  const notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [], events: [] };
  const d = createAppDirector({ startedAt: Date.now(), helper: fakeHelper(textEdit()), voiced: new Map([['build', quickBuild]]) }, notes);
  const line = d.say('build');
  await line.word('First');
  await d.wait(350);
  await line.word('to-spec');
  expect(d.time()).toBeLessThan(0.4);
  // "TDD" is under 0.2 s late by now, which is not worth a warning.
  await line.word('TDD');
  await line;
  expect(notes.said[0].late).toEqual([{ text: 'to-spec', t: expect.closeTo(0.1, 1), by: expect.closeTo(0.25, 1) }]);
  const timeline = desktopTimelineOf({ apps: [{ path: 'com.apple.TextEdit', args: [] }], viewport: desktopViewport, scale: 2 }, { duration: 1, windows: sidecarWindows }, notes);
  expect(timelineWarnings(timeline)).toEqual([expect.stringContaining("Line 'build' said 'to-spec' at 0.1")]);
});

test('the Timeline of a Take of Apps has one Tab, its Desktop, with the windows the helper saw and what the Director noted', () => {
  const click = { type: 'click', t: 3.2, end: 3.3, x: 140, y: 22, box: { x: 100, y: 10, width: 80, height: 24 } };
  const notes = { focus: [{ t: 1, box: { x: 10, y: 20, width: 300, height: 40 }, tab: 0 }], said: [{ t: 0.5, id: 'open', text: 'Open' }], forwarded: [{ t: 2, end: 3, rate: 4 }], pointer: [[1, 120, 20], [1.1, 140, 22]], events: [click, { type: 'shortcut', t: 4, keys: ['Meta', 'S'] }] };
  const timeline = desktopTimelineOf({ apps: [{ path: 'com.apple.TextEdit', args: [] }], viewport: desktopViewport, scale: 2 }, { duration: 5.04, windows: sidecarWindows }, notes);
  expect(timeline).toMatchObject({
    apps: [{ path: 'com.apple.TextEdit' }], viewport: desktopViewport, scale: 2, duration: 5.04, windows: sidecarWindows, pointer: [[1, 120, 20, 0], [1.1, 140, 22, 0]], shapes: [],
    tabs: [{ id: 0, opener: null, opened: 0, closed: null, viewport: desktopViewport, start: 0 }],
  });
  // The Director's input is in the Desktop's one Tab, where Render draws the Cursor and keycaps and the camera follows it.
  expect(timeline.events.map(event => event.type)).toEqual(['say', 'focus', 'fastForward', 'click', 'shortcut']);
  expect(timeline.events[3]).toEqual({ ...click, tab: 0 });
  // The first Edit of such a Take keeps the Director's camera target, Line and fast-forward.
  const edit = createEdit(scenarioSchema.parse({ name: 'notes', app: { path: 'com.apple.TextEdit' } }), timeline, notes.focus);
  expect(edit.camera.targets).toEqual([{ ...notes.focus[0], still: true }, { t: 3.2, box: click.box, tab: 0 }]);
  expect(edit.shortcuts).toMatchObject([{ t: 4, keys: ['Meta', 'S'] }]);
  expect(edit.narration.lines).toEqual([{ id: 'open', start: 0.5 }]);
  expect(edit.fastForward).toEqual([{ start: 2, end: 3, rate: 4 }]);
});

test('a scroll in a Take of Apps is a scroll in its Timeline, and a span of camera.scrolls in its first Edit, as on a page', async () => {
  const notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [], events: [] }, d = appDirector(fakeHelper(longList()), notes);
  await d.scroll(row(d, 50));
  const [{ t, end }] = notes.scrolls, timeline = desktopTimelineOf({ apps: [{ path: 'com.apple.TextEdit', args: [] }], viewport: desktopViewport, scale: 2 }, { duration: 5, windows: sidecarWindows }, notes);
  expect(timeline.events.filter(event => event.type === 'scroll')).toEqual([{ type: 'scroll', t, end }]);
  expect(createEdit(scenarioSchema.parse({ name: 'notes', app: { path: 'com.apple.TextEdit' } }), timeline, []).camera.scrolls).toEqual([{ start: t, end }]);
});

test('a Take of Apps draws the Cursor in the shape the helper saw, and the camera follows the element the App focused', () => {
  const notes = { focus: [], said: [], forwarded: [], pointer: [[1, 120, 20]], events: [] };
  const findField = { x: 820, y: 60, width: 200, height: 22 };
  const stopped = { duration: 6, windows: sidecarWindows, shapes: [[0, 'default'], [1.5, 'text'], [2.8, 'default']], focused: [{ t: 2, box: findField, role: 'AXTextField' }] };
  const timeline = desktopTimelineOf({ apps: [{ path: 'com.apple.TextEdit', args: [] }], viewport: desktopViewport, scale: 2 }, stopped, notes);
  expect(timeline.shapes).toEqual(stopped.shapes);
  expect(shapeAt(timeline.shapes, 2)).toBe('text');
  expect(timeline.events).toEqual([{ type: 'focused', t: 2, box: findField, role: 'AXTextField', tab: 0 }]);
  // The focused element is an automatic camera target, as a click is: a d.focus shot replaces it within its span.
  const app = scenarioSchema.parse({ name: 'notes', app: { path: 'com.apple.TextEdit' } });
  expect(createEdit(app, timeline, []).camera.targets).toEqual([{ t: 2, box: findField, tab: 0, moved: true }]);
  const chosen = { t: 1.8, until: 3, box: { x: 0, y: 0, width: 400, height: 300 }, tab: 0 };
  const { camera } = createEdit(app, timeline, [chosen]);
  const { plan } = finalCamera({ ...timeline, pointer: [] }, withDefaults({ camera }), timeMap([], 10), { textScale: 1 });
  expect(plan.rests.filter(rest => rest.view.zoom > 1).map(rest => rest.targets.map(target => target.box))).toEqual([[chosen.box]]);
  // A click that focuses what holds it, such as the text area around a link, already framed the camera there; the
  // larger focused box would only pull it back out. Focus that a press or another element brings stays a target.
  const link = { x: 40, y: 120, width: 60, height: 16 }, body = { x: 0, y: 100, width: 1200, height: 654 };
  const clicked = desktopTimelineOf({ apps: [{ path: 'com.apple.TextEdit', args: [] }], viewport: desktopViewport, scale: 2 },
    { ...stopped, focused: [{ t: 1.04, box: body, role: 'AXTextArea' }, { t: 4, box: body, role: 'AXTextArea' }] },
    { ...notes, events: [{ type: 'click', t: 1, end: 1.1, x: 70, y: 128, box: link }] });
  expect(createEdit(app, clicked, []).camera.targets.map(target => target.t)).toEqual([1, 4]);
});

test('a key or combination names the macOS key code to post, the modifiers to hold, and the keydown a page would see', () => {
  // Letters and digits by their place on an ANSI keyboard; a letter's case never adds Shift, so Meta+K is not Meta+Shift+K.
  expect(macKeys('Meta+K')).toEqual({ keyCode: 40, modifiers: ['command'], down: { key: 'k', code: 'KeyK', ctrlKey: false, altKey: false, shiftKey: false, metaKey: true } });
  expect(macKeys('k')).toEqual(macKeys('K'));
  expect(macKeys('Enter')).toMatchObject({ keyCode: 36, modifiers: [], down: { key: 'Enter', code: 'Enter' } });
  expect(macKeys('Control+Alt+Shift+Meta+ArrowUp')).toMatchObject({ keyCode: 126, modifiers: ['control', 'option', 'shift', 'command'] });
  // ControlOrMeta presses Meta on the Mac, where Apps record; codes such as KeyZ work too.
  expect(macKeys('ControlOrMeta+KeyZ')).toMatchObject({ keyCode: 6, modifiers: ['command'] });
  expect(macKeys('Space').keyCode).toBe(49);
  expect(macKeys('Escape').keyCode).toBe(53);
  expect(macKeys('Backspace').keyCode).toBe(51);
  expect(macKeys('Meta+,')).toMatchObject({ keyCode: 43, down: { key: ',', code: 'Comma' } });
  expect(macKeys('7').keyCode).toBe(26);
  expect(macKeys('F5').keyCode).toBe(96);
  // The keydown shows as the same Shortcut a page would record for it.
  expect(shortcutKeys({ ...macKeys('Meta+Shift+Z').down, field: true })).toEqual(['Shift', 'Meta', 'Z']);
  expect(shortcutKeys({ ...macKeys('Space').down, field: false })).toEqual(['Space']);
  expect(() => macKeys('Meta+Hyperdrive')).toThrow("d.press does not know the key 'Hyperdrive'");
  expect(() => macKeys('Meta+')).toThrow("d.press does not know the key ''");
});

/**
 * A stand-in for the helper's Accessibility and input requests during a Take of Apps: `windows` of every App,
 * each element `{ role, subrole, title, description, label, identifier, value, text, frame, children }` in
 * Desktop points; a window names its `app` (0 when it does not), and `focused` marks the window in front, `main`
 * its App's own front window. It notes what it posted; `covered` names the app whose window lies over a point,
 * `titleBar` answers for a window's title bar,
 * `holding` for the innermost element holding both ends of a drag, and `clicked` sees each press released. `sound` is false on a Mac
 * whose helper records no Sound, as before macOS 14.2. A container is an element with `content`, the size of what
 * it scrolls; its descendants' frames are where they lie before it scrolls, and move up as a `wheel` under the
 * point scrolls it down, which stops at its end. One that is `stuck` takes the wheel without scrolling; one with a
 * `scale` scrolls that share of what the wheel turns; one with `barEnd` reads that at its end, not 1, as an App rounding its scroll bar does. With `lag`, the App reports frames and scroll bars as they
 * were that many ms ago, as some Apps do for a moment after a scroll. A container with `exposes: 'view'` exposes only the children
 * that meet its view, as an App that builds its rows as they show; with `exposes: 'indexed'`, it exposes every
 * child, reporting each one's index and a place, with a size, only for those that meet its view, and answers
 * which row holds an element and which rows it shows (`rows`). One that `clips` is a container of a web view in an App built on Chromium: it
 * takes the wheel, but the App names it no container, and reports of what it holds only the part that shows, with no height
 * at the bottom edge of its view for what lies wholly below, and a height of 1 at its top edge for what lies wholly above,
 * unless that still lies in the web area, such as beside a bar above the view, where it is reported as if it showed. A static text
 * reported flat also has its `place`, where it lies whole; with
 * `exposes: 'view'`, an `overscan` exposes as many points of rows beyond its view at either end. A text area lays its `value` out in lines of 20 points, 8 points
 * to each UTF-16 code unit, from its top-left corner, as far as its `laidOut` character (all by default), or with
 * `laidOut: 'view'` only the lines that meet its container's view; `visible` is the range of it that shows (all by
 * default, those lines with `laidOut: 'view'`), and `fontSize` may be a function of a character. An element with
 * `placedInView` reports a frame of no size outside the window until it meets its container's view, as the buttons in
 * System Settings' sidebar rows below the fold do, while the rows report theirs, and meanwhile has no Accessibility
 * parent: its `ancestors` and `containers` are none, and only a walk of the tree finds it in its row. As the helper
 * does, it reads what each `watch` names whenever `sample(t)` is called: each element's frame, and each passage's
 * line boxes, the part of each of its lines without the spaces at either end, in reading order; `watched()` gives
 * them as the helper's answer at the end of a Take, a sample noted at each change.
 */
function fakeHelper(windows, { covered = () => null, focused = { role: 'AXTextArea' }, titleBar = () => null, clicked = () => {}, sound = true, lag = 0, shown = () => [] } = {}) {
  const refs = [], posted = [];
  const ref = element => { if (!refs.includes(element)) refs.push(element); return refs.indexOf(element); };
  const descendants = e => (e.children ?? []).flatMap(child => [child, ...descendants(child)]);
  const parents = new Map(windows.flatMap(w => [w, ...descendants(w)].flatMap(e => (e.children ?? []).map(child => [child, e]))));
  const ancestors = e => parents.has(e) ? [...ancestors(parents.get(e)), parents.get(e)] : [];
  // How far a container has scrolled, as the App reports it `ago` ms later: each wheel notes where it took it, and when.
  const scrolledOf = (c, ago = lag) => (c.scrolled ?? []).findLast(([ms]) => ms <= Date.now() - ago)?.[1] ?? { x: 0, y: 0 };
  // Where an element lies now: its own frame, moved by how far each container around it has scrolled.
  const frameOf = e => ancestors(e).filter(a => a.content).reduce((f, a) => ({ ...f, x: f.x - scrolledOf(a).x, y: f.y - scrolledOf(a).y }), e.frame);
  const range = (c, axis) => axis === 'y' ? c.content.height - c.frame.height : c.content.width - c.frame.width;
  const bar = (c, axis) => range(c, axis) > 0 ? scrolledOf(c)[axis] / range(c, axis) * (c.barEnd ?? 1) : null;
  // The containers the App names as ones: it names none that `clips`.
  const named = e => Boolean(e.content) && !e.clips;
  // What a web view reports of a frame: the part inside each view around it, flat against the edge it lies beyond.
  const clipped = (e, frame) => ancestors(e).filter(a => a.clips).reverse().reduce((f, a) => {
    const area = ancestors(e).find(up => up.role === 'AXWebArea').frame, within = f.y + f.height <= frameOf(a).y && f.y + f.height > area.y;
    const v = within ? area : frameOf(a), top = Math.max(f.y, v.y), bottom = Math.min(f.y + f.height, v.y + v.height);
    return f.y >= v.y + v.height ? { ...f, y: v.y + v.height, height: 0 } : f.y + f.height <= v.y ? { ...f, y: v.y, height: 1 } : { ...f, y: top, height: bottom - top };
  }, frame);
  const inside = ({ x, y }, f) => x >= f.x && x < f.x + f.width && y >= f.y && y < f.y + f.height;
  // The innermost container under a point that scrolls along `axis`, as a wheel there reaches it.
  const containerAt = (point, axis) => windows.flatMap(descendants).filter(e => e.content && range(e, axis) > 0 && inside(point, frameOf(e))).at(-1) ?? null;
  // Whether a container's child meets its view, and so is exposed and placed where the container exposes only those.
  const meets = (child, c) => { const f = frameOf(child), v = frameOf(c); return f.y + f.height > v.y - (c.content.overscan ?? 0) && f.y < v.y + v.height + (c.content.overscan ?? 0); };
  const exposed = e => ancestors(e).every((a, i, all) => a.content?.exposes !== 'view' || meets(all[i + 1] ?? e, a));
  const placed = e => { const up = parents.get(e); return up?.content?.exposes !== 'indexed' || meets(e, up); };
  const orphan = e => e.placedInView && !meets(e, ancestors(e).findLast(a => a.content));
  const frameNow = e => orphan(e) ? { x: -901, y: 893, width: 0, height: 0 }
    : placed(e) ? clipped(e, frameOf(e)) : { ...frameOf(e), width: 0, height: 0 };
  // The rows a container with indexed children shows, and the one holding `element`.
  const rowsOf = (c, element) => {
    if (c.content.exposes !== 'indexed') return {};
    const shown = c.children.map((child, i) => meets(child, c) ? i : -1).filter(i => i >= 0), holder = [...ancestors(element), element].find(e => parents.get(e) === c);
    return { rows: { index: c.children.indexOf(holder), first: shown[0], last: shown.at(-1) } };
  };
  const container = (c, element) => ({ ref: ref(c), role: c.role, frame: frameNow(c), vertical: named(c) ? bar(c, 'y') : null, horizontal: named(c) ? bar(c, 'x') : null, ...(element && rowsOf(c, element)) });
  // As the helper does, a static text's title is its value, its text.
  const summary = e => ({ ref: ref(e), role: e.role, subrole: e.subrole ?? null, title: e.title || (e.role === 'AXStaticText' && e.value) || '', description: e.description ?? '', label: e.label ?? '', identifier: e.identifier ?? '', frame: frameNow(e),
    ...(e.role === 'AXStaticText' && frameNow(e).width > 1 && frameNow(e).height <= 1 && { place: bounds(e, { location: 0, length: (e.value ?? '').length }) }) });
  // The characters of a text area in the lines that meet its container's view, all it lays out with `laidOut: 'view'`.
  const shownText = e => {
    const frame = frameOf(e), view = frameOf(ancestors(e).findLast(a => a.content));
    let start = 0, from = null, to = 0;
    e.value.split('\n').forEach((line, i) => {
      if (frame.y + i * 20 + 20 > view.y && frame.y + i * 20 < view.y + view.height) { from ??= start; to = start + line.length; }
      start += line.length + 1;
    });
    return { location: from ?? 0, length: from === null ? 0 : to - from };
  };
  const bounds = (e, { location, length }) => {
    const frame = frameOf(e), shown = e.laidOut === 'view' ? shownText(e) : { location: 0, length: e.laidOut ?? e.value.length };
    if (location < shown.location || location + length > shown.location + shown.length) return null;
    let box = null;
    e.value.split('\n').reduce((start, line, i) => {
      const from = Math.max(location, start) - start, to = Math.min(location + length, start + line.length) - start;
      if (to > from) {
        const x = frame.x + from * 8, y = frame.y + i * 20, right = frame.x + to * 8;
        box = box ? { x: Math.min(box.x, x), y: box.y, width: Math.max(box.x + box.width, right) - Math.min(box.x, x), height: y + 20 - box.y } : { x, y, width: right - x, height: 20 };
      }
      return start + line.length + 1;
    }, 0);
    return box;
  };
  // The line boxes of a passage, as [x, y, width, height], or none where the App has not laid it out.
  const lineBoxes = (e, { location, length }) => {
    if (!bounds(e, { location, length })) return [];
    const frame = frameOf(e), lines = [];
    e.value.split('\n').reduce((start, line, i) => {
      const part = line.slice(Math.max(location, start) - start, Math.max(0, Math.min(location + length, start + line.length) - start));
      const lead = part.length - part.trimStart().length, from = Math.max(location, start) - start + lead, width = part.trim().length;
      if (width) lines.push([frame.x + from * 8, frame.y + i * 20, width * 8, 20]);
      return start + line.length + 1;
    }, 0);
    return lines;
  };
  const watching = new Map(), boxLog = new Map();
  return {
    posted, windows, ready: { sound },
    /** Reads every watched element's frame and passage's lines at `t` seconds, noting a sample where they changed. */
    sample(t) {
      for (const [id, { refs: elements, passages }] of watching) {
        const boxes = [
          ...elements.map(r => frameNow(refs[r])).filter(f => f.width > 0 && f.height > 0).map(f => [f.x, f.y, f.width, f.height]),
          ...passages.map(p => lineBoxes(refs[p.ref], p)).filter(lines => lines.length),
        ], log = boxLog.get(id) ?? [];
        if (JSON.stringify(log.at(-1)?.slice(1)) !== JSON.stringify(boxes)) boxLog.set(id, [...log, [t, ...boxes]]);
      }
    },
    watched: () => [...boxLog].map(([id, boxes]) => ({ id, boxes })),
    async request(message) {
      const [[kind, body]] = Object.entries(message);
      // The windows over time so far, as the Timeline's `windows`.
      if (kind === 'windowsSoFar') return shown();
      if (kind === 'windows') return windows.map(w => ({ ...summary(w), app: w.app ?? 0, focused: !!w.focused, main: !!(w.main ?? w.focused) }));
      if (kind === 'titleBar') return titleBar(refs[body.ref]);
      if (kind === 'find') {
        return descendants(refs[body.within]).filter(e => exposed(e) && (!body.roles || body.roles.some(r => r.role === e.role && (!r.subrole || r.subrole === e.subrole))) && (!body.identifier || e.identifier === body.identifier))
          .map(e => ({ ...summary(e), parent: ref(parents.get(e)), ...(body.values && { value: e.value ?? null }) }));
      }
      if (kind === 'read') { const e = refs[body.ref]; return { value: e.value ?? null, text: e.text ?? '', frame: frameNow(e) }; }
      if (kind === 'container') return container(refs[body.ref]);
      if (kind === 'ancestors') return orphan(refs[body.ref]) ? [] : ancestors(refs[body.ref]).slice(1).reverse().map(a => ({ ref: ref(a), role: a.role, frame: frameNow(a) }));
      if (kind === 'containers' && body.within !== undefined) return descendants(refs[body.within]).filter(named).map(c => container(c));
      if (kind === 'containers') return orphan(refs[body.ref]) ? [] : ancestors(refs[body.ref]).filter(named).map(c => container(c, refs[body.ref]));
      // The innermost element of an App holding both points, with its frame; null where another app's
      // window or nothing lies over one.
      if (kind === 'holding') {
        const under = point => covered(point) ? null : windows.flatMap(w => [w, ...descendants(w)]).filter(e => e.frame && inside(point, frameNow(e))).at(-1);
        const [from, to] = [under(body.from), under(body.to)];
        const held = from && to && [from, ...ancestors(from).reverse()].find(e => e === to || ancestors(to).includes(e));
        return held ? { frame: frameNow(held) } : null;
      }
      if (kind === 'hit') return body.points.map(point => covered(point) === true ? { ref: null, nothing: true } : covered(point) ? { ref: null, covered: covered(point) } : { ref: named(containerAt(point, body.axis) ?? {}) ? ref(containerAt(point, body.axis)) : null });
      if (kind === 'wheel') {
        for (const [axis, delta] of [['x', body.dx], ['y', body.dy]]) {
          const container = delta && containerAt(body, axis), at = container && scrolledOf(container, 0);
          if (container && !container.stuck) (container.scrolled ??= []).push([Date.now(), { ...at, [axis]: Math.min(Math.max(at[axis] + delta * (container.scale ?? 1), 0), range(container, axis)) }]);
        }
      }
      // `focused` is an element of `windows`, answered as the helper names it, or the role alone, as of an element it does not name.
      if (kind === 'focused') return focused.frame ? { ref: ref(focused), role: focused.role, subrole: focused.subrole ?? null } : focused;
      if (kind === 'fontSize') { const { fontSize } = refs[body.ref]; return { size: (typeof fontSize === 'function' ? fontSize(body.location ?? 0) : fontSize) ?? null }; }
      if (kind === 'textOf') { const e = refs[body.ref]; return { text: e.value ?? '', visible: e.visible ?? (e.laidOut === 'view' ? shownText(e) : { location: 0, length: (e.value ?? '').length }) }; }
      if (kind === 'textBounds') return body.ranges.map(range => bounds(refs[body.ref], range));
      if (kind === 'watch') { watching.set(body.id, body); if (!boxLog.has(body.id)) boxLog.set(body.id, []); }
      // `covered` gives the covering app's name, or true where nothing at all lies under the point.
      if (kind === 'down' && covered(body)) return covered(body) === true ? { nothing: true } : { covered: covered(body) };
      posted.push({ [kind]: body });
      if (kind === 'up') clicked(body);
      return {};
    },
  };
}
const field = (more = {}) => ({ role: 'AXTextArea', frame: { x: 20, y: 60, width: 1160, height: 680 }, value: 'Hello', ...more });
const button = (title, more = {}) => ({ role: 'AXButton', title, frame: { x: 100, y: 10, width: 80, height: 24 }, ...more });
const textEdit = (body = {}) => [
  { role: 'AXWindow', subrole: 'AXStandardWindow', title: 'Untitled', focused: true, frame: { x: 0, y: 0, width: 1200, height: 760 }, children: [
    { role: 'AXToolbar', frame: { x: 0, y: 0, width: 1200, height: 52 }, children: [button('Bold'), button('Italic', { frame: { x: 200, y: 10, width: 80, height: 24 } })] },
    { role: 'AXScrollArea', frame: { x: 20, y: 60, width: 1160, height: 680 }, children: [field({ identifier: 'body', ...body })] },
  ] },
  { role: 'AXWindow', subrole: 'AXStandardWindow', title: 'Fonts', frame: { x: 800, y: 100, width: 300, height: 400 }, children: [
    button('', { description: 'Close fonts' }), button('Done', { description: 'Dismiss' }), { role: 'AXTextField', label: 'Size', frame: { x: 820, y: 140, width: 60, height: 22 }, value: '12' },
  ] },
];
const TEXTEDIT = { path: 'com.apple.TextEdit', name: 'TextEdit', bundle: 'com.apple.TextEdit' }, SCRIPT_EDITOR = { path: 'com.apple.ScriptEditor2', name: 'Script Editor', bundle: 'com.apple.ScriptEditor2' };
const appDirector = (helper, notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [], events: [] }, apps = [TEXTEDIT]) => createAppDirector({ startedAt: Date.now(), fps: 120, speed: 8, helper, apps }, notes);
// TextEdit on the left of the Desktop, and Script Editor's window over its right side, in front.
const twoApps = () => [
  { ...textEdit()[0], focused: false, main: true, frame: { x: 0, y: 0, width: 760, height: 760 } },
  { role: 'AXWindow', subrole: 'AXStandardWindow', title: 'Untitled', app: 1, focused: true, frame: { x: 500, y: 80, width: 700, height: 600 }, children: [
    { role: 'AXTextArea', frame: { x: 500, y: 140, width: 700, height: 540 }, value: 'tell app' },
  ] },
];

test('an App is located by Accessibility role and name in the window in front, as with getByRole, chained to narrow it', async () => {
  const d = appDirector(fakeHelper(textEdit()));
  // ARIA roles map to AX roles: a textbox is a text field or a text area; a name matches the title, a part of it, any case.
  expect(await d.page.getByRole('textbox').value()).toBe('Hello');
  expect(await d.page.getByRole('button', { name: 'bol' }).isVisible()).toBe(true);
  expect(await d.page.getByRole('button', { name: 'bol', exact: true }).isVisible()).toBe(false);
  expect(await d.page.getByRole('button', { name: /^Ital/ }).isVisible()).toBe(true);
  expect(await d.page.getByRole('AXToolbar').getByRole('button', { name: 'Bold' }).isVisible()).toBe(true);
  expect(await d.page.getByTestId('body').value()).toBe('Hello');
  // Another window by its title; the name is the title, else the description, else the label.
  expect(await d.app('TextEdit').window('Fonts').getByRole('button', { name: 'Close fonts' }).isVisible()).toBe(true);
  expect(await d.app('TextEdit').window('Fonts').getByRole('button', { name: 'Dismiss' }).isVisible()).toBe(false);
  // With one App in the Take, d.app() names it.
  expect(await d.app().window('Fonts').getByRole('textbox', { name: 'Size' }).value()).toBe('12');
  expect(await d.page.getByRole('button', { name: 'Close fonts' }).isVisible()).toBe(false);
  // Several matches fail at once, naming them, as Playwright's strict mode does.
  await expect(d.page.getByRole('button').value()).rejects.toThrow("d.page.getByRole('button') matches 2 elements: AXButton 'Bold' at 100, 10, 80×24; AXButton 'Italic' at 200, 10, 80×24");
  await expect(d.page.getByRole('link').waitFor({ timeout: 50 })).rejects.toThrow("d.page.getByRole('link') did not become visible within 50 ms");
  await d.page.getByRole('link').waitFor({ state: 'hidden', timeout: 50 });
  // Only Accessibility locators work; Playwright's other methods throw, naming those that do.
  expect(() => d.page.locator('#body')).toThrow('d.page.locator does not work in a Take of an App: use getByRole, getByText, getByTestId');
  expect(() => d.page.setFrame({ x: 0, y: 0, width: 10, height: 10 })).toThrow('d.page.setFrame does not work in a Take of an App');
  expect(() => d.page.getByRole('textbox').fill('x')).toThrow('fill does not work on a locator of an App: use getByRole, getByText, getByTestId, value, text, isVisible and waitFor, and act with d.click, d.type');
  expect(() => d.page.getByRole('blink')).toThrow("getByRole does not know the role 'blink'");
});

// System Settings: a sidebar whose rows hold a cell holding the static text the viewer reads, and a pane.
const settings = (bluetooth = {}) => {
  const at = (x, y, width, height) => ({ x, y, width, height });
  const row = (text, y, more = {}) => ({ role: 'AXRow', frame: at(10, y, 200, 28), ...more.row, children: [
    { role: 'AXCell', frame: at(10, y, 200, 28), ...more.cell, children: [{ role: 'AXStaticText', value: text, frame: at(40, y + 4, 120, 20) }] },
  ] });
  return [{ role: 'AXWindow', subrole: 'AXStandardWindow', title: 'System Settings', focused: true, frame: at(0, 0, 1200, 760), children: [
    { role: 'AXOutline', description: 'Sidebar', frame: at(10, 60, 200, 690), children: [row('Wi-Fi', 60), row('Bluetooth', 88, bluetooth), row('Network', 116)] },
    { role: 'AXGroup', frame: at(220, 60, 970, 690), children: [
      { role: 'AXStaticText', value: 'Bluetooth\n  accessories   nearby', frame: at(240, 80, 400, 40) },
      { role: 'AXTextField', value: 'Mystic Mac', frame: at(240, 140, 300, 24) },
      { role: 'AXTextArea', value: 'Pair your keyboard, mouse or trackpad over Bluetooth to use it with this Mac', frame: at(240, 180, 600, 80) },
    ] },
  ] }];
};

test('an App\'s getByText finds the element whose name or value holds the text, for d.click and d.hover', async () => {
  const helper = fakeHelper(settings()), d = appDirector(helper);
  await d.click(d.page.getByText('Wi-Fi'));
  const near = ({ x, y }, center, size) => Math.abs(x - center.x) <= size.width / 8 && Math.abs(y - center.y) <= size.height / 4;
  // The press lands a little off the middle of the static text the row shows, not of the row.
  expect(near(helper.posted.find(p => p.down).down, { x: 100, y: 74 }, { width: 120, height: 20 })).toBe(true);
  // A value holds the text as well as a name, such as a text field's.
  await d.hover(d.page.getByText('mystic'));
  expect(near(helper.posted.at(-1).move, { x: 390, y: 152 }, { width: 300, height: 24 })).toBe(true);
  expect(await d.page.getByText('mystic').value()).toBe('Mystic Mac');
  // It chains, inside another locator, and names itself as written.
  expect(await d.page.getByRole('tree').getByText('Network').isVisible()).toBe(true);
  expect(String(d.page.getByRole('tree').getByText('Network', { exact: true }))).toBe("d.page.getByRole('tree').getByText('Network', { exact: true })");
});

test('an App\'s getByText matches as getByRole\'s name does, a part in any case, the whole with exact, or a RegExp, with spaces normalised', async () => {
  const d = appDirector(fakeHelper(settings()));
  // Runs of spaces and line breaks match one space, in the text and in what the Scenario looks for.
  expect(await d.page.getByText('bluetooth accessories  nearby').value()).toBe('Bluetooth\n  accessories   nearby');
  expect(await d.page.getByText('Bluetooth accessories nearby', { exact: true }).value()).toBe('Bluetooth\n  accessories   nearby');
  expect(await d.page.getByRole('tree').getByText('Bluetooth', { exact: true }).value()).toBe('Bluetooth');
  expect(await d.page.getByText('bluetooth', { exact: true }).isVisible()).toBe(false);
  expect(await d.page.getByText(/^Net/).value()).toBe('Network');
  expect(String(d.page.getByText(/^Net/))).toBe('d.page.getByText(/^Net/)');
  // getByRole's name normalises spaces the same way.
  expect(await d.page.getByRole('text', { name: 'Bluetooth accessories' }).isVisible()).toBe(true);
});

test('an App\'s getByText counts only the innermost element holding the text, so a row, its cell and its static text are one match', async () => {
  const helper = fakeHelper(settings({ row: { title: 'Bluetooth' }, cell: { description: 'Bluetooth' } })), d = appDirector(helper);
  const sidebar = d.page.getByRole('tree');
  expect(await sidebar.getByText('Bluetooth').isVisible()).toBe(true);
  await d.click(sidebar.getByText('Bluetooth'));
  expect(helper.posted.find(p => p.up).up.x).toBeLessThan(160);
  // An element holding the text with nothing inside it that does counts itself.
  expect(await d.page.getByText('sidebar').isVisible()).toBe(true);
});

test('an App\'s getByText that matches several elements or passages fails with the text around each match and the element it is in', async () => {
  const d = appDirector(fakeHelper(settings()));
  await expect(d.click(d.page.getByText('Bluetooth'))).rejects.toThrow("d.page.getByText('Bluetooth') matches 3 times: 'Bluetooth' in AXStaticText at 40, 92, 120×20; "
    + "'Bluetooth accessories nearby' in AXStaticText at 240, 80, 400×40; '…mouse or trackpad over Bluetooth to use it with this…' in AXTextArea at 584, 180, 72×20. "
    + 'Look for a longer part of the text around one, or inside a locator that holds only one');
});

// A TextEdit document, its whole text one text area: a heading in 24 points, then a story in 13 with a character JavaScript counts twice.
const STORY = 'Chapter 1\n\nIt was a dark  and stormy night. 🌧 The rain fell\nin torrents, except at\n occasional intervals.';
const story = (more = {}) => textEdit({ value: STORY, fontSize: at => at < 9 ? 24 : 13, ...more });
const inside = ({ x, y }, box) => x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height;

test('an App\'s getByText finds a passage inside a text element as the box of its characters, for d.click, d.hover and d.type', async () => {
  const helper = fakeHelper(story()), notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [], events: [] }, d = appDirector(helper, notes);
  await d.click(d.page.getByText('stormy night'));
  // The press lands inside the passage, and the click notes its box and the size of its own text, not the document's.
  expect(notes.events[0]).toMatchObject({ type: 'click', box: { x: 172, y: 100, width: 96, height: 20 }, fontSize: 13 });
  expect(inside(helper.posted.find(p => p.down).down, notes.events[0].box)).toBe(true);
  await d.click(d.page.getByText('chapter'));
  expect(notes.events[1]).toMatchObject({ box: { x: 20, y: 60, width: 56, height: 20 }, fontSize: 24 });
  // Past a character JavaScript counts twice and a run of spaces, in any case.
  await d.hover(d.page.getByText('THE RAIN'));
  expect(inside(helper.posted.at(-1).move, { x: 308, y: 100, width: 64, height: 20 })).toBe(true);
  // A passage across a line break holds both lines; typing clicks into it first.
  await d.type(d.page.getByText('the rain fell in torrents'), '!', { msPerChar: 5 });
  expect(notes.events.at(-1)).toMatchObject({ type: 'type', box: { x: 20, y: 100, width: 392, height: 40 } });
  expect(helper.posted.filter(p => p.text).map(p => p.text)).toEqual(['!']);
  // Inside the text element itself, as well as inside the window.
  expect(await d.page.getByTestId('body').getByText('stormy night').isVisible()).toBe(true);
});

test('an App\'s getByText matches a passage in the same case with exact, not the whole text, with spaces normalised, and is strict across passages', async () => {
  const d = appDirector(fakeHelper(story()));
  expect(await d.page.getByText('the rain', { exact: true }).isVisible()).toBe(false);
  expect(await d.page.getByText('The rain', { exact: true }).isVisible()).toBe(true);
  expect(await d.page.getByText('night.\n  🌧 THE').isVisible()).toBe(true);
  expect(await d.page.getByText(/r\w+n f/).isVisible()).toBe(true);
  // Every place the text matches counts, each passage shown with the text around it and its box.
  await expect(d.hover(d.page.getByText('in'))).rejects.toThrow("d.page.getByText('in') matches 3 times: '…stormy night. 🌧 The rain fell in torrents, except…' in AXTextArea at 356, 100, 16×20; "
    + "'…night. 🌧 The rain fell in torrents, except at…' in AXTextArea at 20, 120, 16×20; '…except at occasional intervals.' in AXTextArea at 116, 140, 16×20. Look for a longer part of the text around one");
  // A passage is not an element: reading its value, or looking inside it, says so.
  await expect(d.page.getByText('stormy night').value()).rejects.toThrow("d.page.getByText('stormy night') is a passage inside an AXTextArea, which has no value of its own; read the element around it");
  await expect(d.page.getByText('stormy night').getByRole('button').isVisible()).rejects.toThrow("d.page.getByText('stormy night') matches a passage of text, which holds no elements; look inside the element around it instead");
});

test('an App\'s passage that the App has not laid out has no box until it does', async () => {
  const windows = story({ laidOut: 40 }), notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [], events: [] }, d = appDirector(fakeHelper(windows), notes);
  const rain = d.page.getByText('the rain fell');
  expect(await rain.isVisible()).toBe(false);
  await expect(rain.waitFor({ timeout: 50 })).rejects.toThrow("d.page.getByText('the rain fell') did not become visible within 50 ms");
  await rain.waitFor({ state: 'hidden', timeout: 50 });
  await expect(d.hover(d.page.getByText('in'))).rejects.toThrow("'…stormy night. 🌧 The rain fell in torrents, except…' in AXTextArea not laid out yet; ");
  setTimeout(() => { windows[0].children[1].children[0].laidOut = undefined; }, 150);
  await rain.waitFor({ timeout: 2000 });
  expect(await rain.isVisible()).toBe(true);
});

test('the App Director glides the real pointer at the capture rate, presses where it landed and notes it all in Desktop points', async () => {
  const helper = fakeHelper(textEdit()), notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [], events: [] };
  const d = createAppDirector({ startedAt: Date.now(), fps: 60, speed: 4, helper }, notes);
  await d.click(d.page.getByRole('button', { name: 'Bold' }));
  const moves = helper.posted.filter(p => p.move).map(p => p.move), down = helper.posted.find(p => p.down).down, up = helper.posted.find(p => p.up).up;
  // The pointer starts at the Desktop's top-left corner and arrives a little off the button's center, in several steps.
  expect(moves.length).toBeGreaterThan(5);
  expect(moves.at(-1)).toEqual({ x: down.x, y: down.y });
  expect(Math.abs(down.x - 140)).toBeLessThanOrEqual(8);
  expect(Math.abs(down.y - 22)).toBeLessThanOrEqual(4);
  expect(down.button).toBe('left');
  expect(up).toEqual(down);
  expect(notes.pointer.length).toBe(moves.length);
  expect(notes.pointer.at(-1).slice(1)).toEqual([down.x, down.y]);
  const [click] = notes.events;
  expect(click).toMatchObject({ type: 'click', x: down.x, y: down.y, box: { x: 100, y: 10, width: 80, height: 24 } });
  expect(click.end).toBeGreaterThan(click.t);

  // Typing clicks the field, then posts each character; Return and Tab go as their keys.
  await d.type(d.page.getByRole('textbox'), 'Hi\n', { msPerChar: 5 });
  expect(helper.posted.filter(p => p.text || p.key).map(p => p.text ?? p.key)).toEqual(['H', 'i', { keyCode: 36, modifiers: [], down: true }, { keyCode: 36, modifiers: [], down: false }]);
  expect(notes.events.map(e => e.type)).toEqual(['click', 'click', 'type']);
  expect(notes.events[2]).toMatchObject({ box: { x: 20, y: 60, width: 1160, height: 680 } });

  // A Shortcut is noted as a page would note it, with the name it is pressed with; a key alone in a text
  // field is typing, not a Shortcut, unless it acts, as Escape does. In a text area Enter is typing (above).
  await d.press('Meta+B', { name: 'Bold' });
  await d.press('ArrowLeft');
  await d.press('Escape');
  expect(helper.posted.filter(p => p.key).slice(-6, -2).map(p => p.key)).toEqual([
    { keyCode: 11, modifiers: ['command'], down: true }, { keyCode: 11, modifiers: ['command'], down: false },
    { keyCode: 123, modifiers: [], down: true }, { keyCode: 123, modifiers: [], down: false },
  ]);
  expect(notes.events.filter(e => e.type === 'shortcut').map(({ keys, name }) => ({ keys, name }))).toEqual([{ keys: ['Meta', 'B'], name: 'Bold' }, { keys: ['Escape'], name: undefined }]);

  // A point in Desktop points works where the App exposes no element; a drag notes where it went.
  await d.click({ x: 600, y: 400 });
  expect(helper.posted.filter(p => p.down).at(-1).down).toMatchObject({ x: 600, y: 400 });
  await d.drag({ x: 300, y: 300 }, { x: 500, y: 320 });
  expect(notes.events.at(-1)).toMatchObject({ type: 'drag', from: { x: 300, y: 300 }, to: { x: 500, y: 320 } });
  expect(helper.posted.at(-1)).toEqual({ up: { x: 500, y: 320, button: 'left' } });
  // focus: false keeps the camera wide for an action.
  await d.hover(d.page.getByRole('button', { name: 'Italic' }), { focus: false });
  expect(notes.wide.length).toBe(1);
});

test('the App Director types over what a field holds after Select All, which is not a Shortcut, and refuses a target that is not a field', async () => {
  const helper = fakeHelper(textEdit()), notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [], events: [] };
  const d = appDirector(helper, notes);
  const typed = () => helper.posted.filter(p => p.text || p.key).map(p => p.text ?? p.key);
  await d.type(d.page.getByRole('textbox'), 'Yo', { replace: true, msPerChar: 5 });
  expect(typed()).toEqual([{ keyCode: 0, modifiers: ['command'], down: true }, { keyCode: 0, modifiers: ['command'], down: false }, 'Y', 'o']);
  // With no text, it empties the field.
  helper.posted.length = 0;
  await d.type(d.page.getByRole('textbox'), '', { replace: true });
  expect(typed()).toEqual([{ keyCode: 0, modifiers: ['command'], down: true }, { keyCode: 0, modifiers: ['command'], down: false }, { keyCode: 51, modifiers: [], down: true }, { keyCode: 51, modifiers: [], down: false }]);
  expect(notes.events.filter(e => e.type === 'shortcut')).toEqual([]);
  expect(notes.events.filter(e => e.type === 'type').length).toBe(2);
  // The typing starts at its Select All, so the Cursor hides before it covers the selected text.
  const [first] = notes.events.filter(e => e.type === 'type');
  expect(first.end - first.t).toBeGreaterThan(0.03);
  const onButton = appDirector(fakeHelper(textEdit(), { focused: { role: 'AXButton' } }));
  await expect(onButton.type(onButton.page.getByRole('button', { name: 'Bold' }), 'x', { replace: true })).rejects.toThrow("d.type(d.page.getByRole('button', { name: 'Bold' }), { replace: true }) needs a text field, but after the click AXButton has focus");
});

// A phone's screen: a field above a button, as the Simulator's helper lists it.
const phone = () => [{ role: 'AXWindow', title: 'Notes', focused: true, frame: { x: 0, y: 0, width: 402, height: 874 }, children: [
  { role: 'AXTextField', label: 'Title', value: 'Old', frame: { x: 40, y: 480, width: 320, height: 44 } }, button('Add', { frame: { x: 100, y: 400, width: 200, height: 50 } }),
] }];
const finger = (helper, notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [], events: [] }) => createAppDirector({ startedAt: Date.now(), fps: 120, speed: 8, helper, touch: true }, notes);

test('d.swipe drags a finger from one point to another and lifts it while it moves, and the camera is wide for it as for a scroll', async () => {
  const helper = fakeHelper(phone()), notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [], events: [] }, d = finger(helper, notes);
  await d.swipe({ x: 200, y: 700 }, { x: 200, y: 300 }, { duration: 200 });
  const from = helper.posted.findIndex(p => p.down), moves = helper.posted.slice(from + 1, -1).map(p => p.move.y);
  expect(helper.posted[from].down).toMatchObject({ x: 200, y: 700, button: 'left' });
  expect(helper.posted.at(-1)).toEqual({ up: { x: 200, y: 300, button: 'left' } });
  expect(moves.at(-1)).toBe(300);
  // It sets off slowly and is fastest as it lifts, so the App throws the list on.
  const middle = moves[Math.floor(moves.length / 2)];
  expect(middle).toBeGreaterThan(500);
  expect(moves).toEqual(moves.toSorted((a, b) => b - a));
  const [event] = notes.events, [scroll] = notes.scrolls;
  expect(event).toMatchObject({ type: 'drag', from: { x: 200, y: 700 }, to: { x: 200, y: 300 } });
  expect(event.end - event.t).toBeGreaterThanOrEqual(0.19);
  expect(scroll.t).toBeLessThan(event.t);
  expect(scroll.end).toBe(event.end);
  expect(notes.wide.length).toBe(1);
  await expect(d.swipe(d.page.getByRole('button'), { x: 0, y: 0 })).rejects.toThrow('d.swipe goes from one point { x, y } to another');
  const mac = appDirector(fakeHelper(textEdit()));
  await expect(mac.swipe({ x: 0, y: 10 }, { x: 0, y: 0 })).rejects.toThrow('d.swipe is for an App in the Simulator; scroll a macOS App with d.scroll');
});

test('in the Simulator the Director refuses what a finger or the Simulator cannot do, saying what to do instead', async () => {
  const d = finger(fakeHelper(phone())), add = d.page.getByRole('button', { name: 'Add' });
  expect(() => d.scroll(add)).toThrow('d.scroll does not work in the Simulator: swipe instead: d.swipe(');
  for (const name of ['hover', 'switchTo', 'mask', 'unmute', 'mute']) expect(() => d[name](add)).toThrow(`d.${name} does not work in the Simulator: `);
  await expect(d.click(add, { button: 'right' })).rejects.toThrow("d.click has one button in the Simulator: a finger's tap");
});

test('in the Simulator typing waits until the touched field has focus, and types over what it holds after a Select All its keyboard obeys', async () => {
  const windows = phone(), focused = {}, helper = fakeHelper(windows, { focused }), d = finger(helper);
  setTimeout(() => { focused.role = 'AXTextField'; helper.posted.push('focused'); }, 900);
  await d.type(d.page.getByRole('textbox', { name: 'Title' }), 'Hi', { replace: true, msPerChar: 5 });
  const after = helper.posted.slice(helper.posted.indexOf('focused') + 1), keys = helper.posted.filter(p => p.key || p.text);
  expect(after.filter(p => p.key || p.text)).toEqual(keys);
  expect(keys.map(p => p.text ?? p.key)).toEqual([
    { keyCode: 125, modifiers: ['command'], down: true }, { keyCode: 125, modifiers: ['command'], down: false },
    { keyCode: 126, modifiers: ['shift', 'command'], down: true }, { keyCode: 126, modifiers: ['shift', 'command'], down: false }, 'H', 'i',
  ]);
});

test('in the Simulator a click waits for an element that is still moving, as a list does after a swipe', async () => {
  const windows = phone(), add = windows[0].children[1], helper = fakeHelper(windows), d = finger(helper);
  const rolling = setInterval(() => { add.frame = { ...add.frame, y: Math.max(100, add.frame.y - 20) }; }, 20);
  await d.click(d.page.getByRole('button', { name: 'Add' }));
  clearInterval(rolling);
  const { y } = helper.posted.find(p => p.down).down;
  expect(y).toBeGreaterThan(100);
  expect(y).toBeLessThan(150);
});

test('the App Director types into the field that has focus without clicking it, but clicks a passage, which places the caret', async () => {
  const windows = story(), text = windows[0].children[1].children[0], notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [], events: [] };
  const helper = fakeHelper(windows, { focused: text }), d = appDirector(helper, notes);
  // The Cursor may stay hidden: typing where the caret already is moves no pointer.
  d.hideCursor();
  await d.type(d.page.getByRole('textbox'), 'Hi', { msPerChar: 5 });
  expect(helper.posted.filter(p => p.down || p.move)).toEqual([]);
  expect(helper.posted.filter(p => p.text).map(p => p.text)).toEqual(['H', 'i']);
  expect(notes.events).toEqual([expect.objectContaining({ type: 'type', box: { x: 20, y: 60, width: 1160, height: 680 }, fontSize: 24 })]);
  // A locator of what holds the focused element names it too.
  await d.type(d.page.getByRole('AXScrollArea'), '!', { msPerChar: 5 });
  expect(notes.events.map(e => e.type)).toEqual(['type', 'type']);
  d.showCursor();
  await d.type(d.page.getByText('the rain fell in torrents'), '?', { msPerChar: 5 });
  expect(notes.events.map(e => e.type)).toEqual(['type', 'type', 'click', 'type']);
});

test('an App\'s Mask follows every element its locator matches, as the helper reads their frames, and the first Edit masks it', async () => {
  const windows = textEdit(), helper = fakeHelper(windows), ran = new AbortController();
  const notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [], events: [] };
  const d = createAppDirector({ startedAt: Date.now(), fps: 120, helper, signal: ran.signal }, notes);
  // A blur made before the Director first waits covers the Take from its first frame; several matches are all masked.
  const masked = await d.mask(d.page.getByRole('button'));
  const watched = () => helper.posted.filter(p => p.watch).map(p => p.watch);
  expect(watched()).toEqual([{ id: 0, refs: [expect.any(Number), expect.any(Number)], passages: [] }]);
  expect(notes.elements).toEqual([{ id: 0, tab: 0, name: "d.page.getByRole('button')" }]);
  expect(notes.masks).toEqual([{ t: 0, end: null, element: 0, effect: 'blur' }]);
  // The App may replace the element: the Director resolves the locator again and the helper reads what it matches now.
  const toolbar = windows[0].children[0];
  toolbar.children = [button('Bold', { frame: { x: 140, y: 10, width: 80, height: 24 } })];
  await d.wait(700);
  expect(watched().at(-1).refs).toHaveLength(1);
  expect(watched().at(-1).refs[0]).not.toBe(watched()[0].refs[0]);
  const spotlight = await d.mask(d.page.getByRole('textbox'), { effect: 'spotlight', dim: 0.5 });
  await d.wait(50);
  spotlight.end();
  ran.abort();
  expect(notes.masks[1]).toMatchObject({ element: 1, effect: 'spotlight', dim: 0.5 });
  expect(notes.masks[1].t).toBeGreaterThan(0.6);
  expect(notes.masks[1].end).toBeGreaterThan(notes.masks[1].t);
  await expect(d.mask(d.page.getByRole('button'), { effect: 'smudge' })).rejects.toThrow("d.mask needs effect blur, cover, spotlight or highlight, not 'smudge'");
  await expect(d.mask({ x: 1, y: 2 })).rejects.toThrow("d.mask needs a locator of the App, such as d.page.getByRole('button', { name: 'Save' })");

  // The helper's frames of each watched element join the Timeline as the boxes of its element, as a page's probe's do.
  const boxes = [[0.02, [100, 10, 80, 24], [200, 10, 80, 24]], [0.7, [140, 10, 80, 24]]];
  const timeline = desktopTimelineOf({ apps: [{ path: 'com.apple.TextEdit', args: [] }], viewport: desktopViewport, scale: 2 },
    { duration: 3, windows: sidecarWindows, watched: [{ id: 0, boxes }, { id: 1, boxes: [] }] }, notes);
  expect(timeline.elements).toEqual([{ id: 0, tab: 0, name: "d.page.getByRole('button')", boxes }, { id: 1, tab: 0, name: "d.page.getByRole('textbox')", boxes: [] }]);
  const edit = createEdit(scenarioSchema.parse({ name: 'notes', app: { path: 'com.apple.TextEdit' } }), timeline, []);
  expect(edit.masks[0]).toEqual({ effect: 'blur', element: 0, start: 0 });
  expect(maskProblems(edit.masks, timeline.elements)).toEqual([]);
});

test('an App\'s highlight tints its element from the call, not from the Take\'s first frame as a blur does, and the first Edit keeps it', async () => {
  const helper = fakeHelper(textEdit()), ran = new AbortController();
  const notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [], events: [] };
  const d = createAppDirector({ startedAt: Date.now() - 1000, fps: 120, helper, signal: ran.signal }, notes);
  await d.mask(d.page.getByRole('button', { name: 'Bold' }), { effect: 'highlight', blend: 'screen', sweep: 0.6 });
  ran.abort();
  expect(helper.posted.filter(p => p.watch).map(p => p.watch)).toEqual([{ id: 0, refs: [expect.any(Number)], passages: [] }]);
  expect(notes.masks).toEqual([{ t: expect.closeTo(1, 0), end: null, element: 0, effect: 'highlight', blend: 'screen', sweep: 0.6 }]);
  const boxes = [[0.02, [100, 10, 80, 24]]];
  const timeline = desktopTimelineOf({ apps: [{ path: 'com.apple.TextEdit', args: [] }], viewport: desktopViewport, scale: 2 },
    { duration: 3, windows: sidecarWindows, watched: [{ id: 0, boxes }] }, notes);
  const edit = createEdit(scenarioSchema.parse({ name: 'notes', app: { path: 'com.apple.TextEdit' } }), timeline, []);
  expect(edit.masks).toEqual([{ effect: 'highlight', element: 0, start: notes.masks[0].t, blend: 'screen', sweep: 0.6 }]);
  expect(maskProblems(edit.masks, timeline.elements)).toEqual([]);
  expect(maskTrack(edit.masks, timeline.elements, timeMap([], 3)).at(2)).toMatchObject([{ effect: 'highlight', color: '#264f78', rects: [{ x: 98, y: 8, width: 84, height: 28 }] }]);
});

test('an App\'s d.mask refuses, at the call, options Render could not draw, and masks nothing', async () => {
  const notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [], events: [] };
  const d = createAppDirector({ startedAt: Date.now(), helper: fakeHelper(textEdit()) }, notes);
  const bold = d.page.getByRole('button', { name: 'Bold' });
  await expect(d.mask(bold, { effect: 'cover', color: 'red' })).rejects.toThrow("d.mask with effect 'cover' has color 'red'; use '#rrggbb'");
  await expect(d.mask(bold, { blur: 4 })).rejects.toThrow("d.mask with effect 'blur' blurs 4 CSS px, too little to hide text; use at least 8");
  await expect(d.mask(bold, { effect: 'blur', color: '#18181b' })).rejects.toThrow("d.mask with effect 'blur' takes blur, padding or radius, not color");
  await expect(d.mask(bold, 'cover')).rejects.toThrow("d.mask needs its options as an object, such as { effect: 'cover' }, not 'cover'");
  await expect(d.mask(bold, { effect: 'highlight', opacity: 0.5 })).rejects.toThrow("d.mask with effect 'highlight' takes color, blend, sweep, ease, padding or radius, not opacity");
  await expect(d.mask(bold, { effect: 'highlight', blend: 'overlay' })).rejects.toThrow("d.mask with effect 'highlight' has blend 'overlay'; use 'multiply' or 'screen'");
  await expect(d.mask(bold, { effect: 'highlight', color: '#ff0' })).rejects.toThrow("d.mask with effect 'highlight' has color '#ff0'; use '#rrggbb'");
  await expect(d.mask(bold, { effect: 'highlight', sweep: '1s' })).rejects.toThrow("d.mask with effect 'highlight' has sweep '1s'; use a number");
  await expect(d.mask(bold, { text: '  ' })).rejects.toThrow("d.mask needs text as a string or a RegExp, such as '144 FPS' or /\\S+@\\S+/, not '  '");
  // A passage holds no elements, so no passage inside it.
  await expect(d.mask(d.page.getByText('Hello'), { text: 'ell' })).rejects.toThrow("d.page.getByText('Hello') matches a passage of text, which holds no elements; look inside the element around it instead");
  expect(notes.masks).toEqual([]);
});

test('an App\'s Mask with text follows each match inside its element as getByText finds it, a box per line in reading order, as it moves', async () => {
  const windows = story(), helper = fakeHelper(windows), ran = new AbortController();
  const notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [], events: [] };
  const d = createAppDirector({ startedAt: Date.now(), fps: 120, helper, signal: ran.signal }, notes);
  // As getByText matches, a string in any case, with runs of spaces as one; the passage wraps onto a second line.
  await d.mask(d.page.getByTestId('body'), { effect: 'highlight', text: 'THE RAIN FELL  IN TORRENTS' });
  expect(helper.posted.filter(p => p.watch).at(-1).watch).toEqual({ id: 0, refs: [], passages: [{ ref: expect.any(Number), location: 47, length: 25 }] });
  expect(notes.elements).toEqual([{ id: 0, tab: 0, name: "d.page.getByTestId('body')", text: 'THE RAIN FELL  IN TORRENTS' }]);
  helper.sample(0.5);
  // The App moves the text down and adds a line before it: the helper reads the lines where they are, and the
  // Director finds the passage again at its new place in the text.
  const body = windows[0].children[1].children[0];
  body.frame = { ...body.frame, y: 100 };
  helper.sample(1);
  body.value = `Prologue\n${STORY}`;
  await d.wait(300);
  helper.sample(1.3);
  ran.abort();
  expect(helper.posted.filter(p => p.watch).at(-1).watch.passages).toEqual([{ ref: expect.any(Number), location: 56, length: 25 }]);
  const [{ boxes }] = helper.watched();
  expect(boxes).toEqual([
    [0.5, [[308, 100, 104, 20], [20, 120, 88, 20]]],
    [1, [[308, 140, 104, 20], [20, 160, 88, 20]]],
    [1.3, [[308, 160, 104, 20], [20, 180, 88, 20]]],
  ]);
  const timeline = desktopTimelineOf({ apps: [{ path: 'com.apple.TextEdit', args: [] }], viewport: desktopViewport, scale: 2 },
    { duration: 3, windows: sidecarWindows, watched: helper.watched() }, notes);
  const edit = createEdit(scenarioSchema.parse({ name: 'story', app: { path: 'com.apple.TextEdit' } }), timeline, []);
  expect(edit.masks).toEqual([{ effect: 'highlight', element: 0, start: notes.masks[0].t }]);
  // The highlight sweeps the first line, then the second, each padded by 2 points: halfway, the first line is
  // swept almost whole, and the second not yet.
  const track = maskTrack(edit.masks, timeline.elements, timeMap([], 3)), start = notes.masks[0].t;
  expect(track.at(start + 0.2)[0].rects).toEqual([{ x: 306, y: 98, width: 100, height: 24 }]);
  expect(track.at(start + 0.5)[0].rects).toEqual([{ x: 306, y: 98, width: 108, height: 24 }, { x: 18, y: 118, width: 92, height: 24 }]);
  expect(track.at(1.1)[0].rects.map(r => r.y)).toEqual([138, 158]);
});

test('an App\'s Mask on a passage getByText found follows its lines; with text, a matching element that is not a text element is masked whole', async () => {
  const windows = story({ laidOut: 50 }), helper = fakeHelper(windows), ran = new AbortController();
  const notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [], events: [] };
  const d = createAppDirector({ startedAt: Date.now(), fps: 120, helper, signal: ran.signal }, notes);
  // A RegExp matches as written; each match is its own passage, and they sweep together.
  await d.mask(d.page.getByText(/(stormy|occasional) \w+/), { effect: 'highlight', sweep: 1.4 });
  expect(helper.posted.filter(p => p.watch).at(-1).watch).toEqual({ id: 0, refs: [], passages: [
    { ref: expect.any(Number), location: 30, length: 12 }, { ref: expect.any(Number), location: 85, length: 20 },
  ] });
  // A passage the App has not laid out masks nothing until it does.
  helper.sample(0);
  windows[0].children[1].children[0].laidOut = undefined;
  helper.sample(0.5);
  // With text, the toolbar's Bold button matches by its name, as getByText finds it, so it is masked whole.
  await d.mask(d.page.getByRole('toolbar'), { effect: 'cover', text: 'bold' });
  helper.sample(0.6);
  ran.abort();
  expect(helper.posted.filter(p => p.watch).at(-1).watch).toEqual({ id: 1, refs: [expect.any(Number)], passages: [] });
  const watched = helper.watched();
  expect(watched).toEqual([
    { id: 0, boxes: [[0, [[172, 100, 96, 20]]], [0.5, [[172, 100, 96, 20]], [[28, 140, 160, 20]]]] },
    { id: 1, boxes: [[0.6, [100, 10, 80, 24]]] },
  ]);
  const timeline = desktopTimelineOf({ apps: [{ path: 'com.apple.TextEdit', args: [] }], viewport: desktopViewport, scale: 2 },
    { duration: 3, windows: sidecarWindows, watched }, notes);
  expect(timeline.elements[0]).toEqual({ id: 0, tab: 0, name: 'd.page.getByText(/(stormy|occasional) \\w+/)', boxes: watched[0].boxes });
  const edit = createEdit(scenarioSchema.parse({ name: 'story', app: { path: 'com.apple.TextEdit' } }), timeline, []);
  const track = maskTrack(edit.masks, timeline.elements, timeMap([], 3)), start = notes.masks[0].t;
  // Halfway through its sweep, each match is half swept; the cover hides the whole button. The cover,
  // made before the first wait, starts at 0, so it may come first: compare by effect.
  expect(Object.fromEntries(track.at(start + 0.7).map(m => [m.effect, m.rects]))).toEqual({
    highlight: [{ x: 170, y: 98, width: 50, height: 24 }, { x: 26, y: 138, width: 82, height: 24 }],
    cover: [{ x: 96, y: 6, width: 88, height: 32 }],
  });
  expect(maskWarnings(edit.masks, timeline.elements)).toEqual([]);
});

test('a press over another app\'s window fails the Take, naming that app, and presses nothing', async () => {
  const helper = fakeHelper(textEdit(), { covered: ({ x }) => x > 150 ? 'Finder' : null });
  const d = createAppDirector({ startedAt: Date.now(), fps: 60, speed: 8, helper }, { focus: [], wide: [], said: [], forwarded: [], pointer: [], events: [] });
  await expect(d.click(d.page.getByRole('button', { name: 'Italic' }))).rejects.toThrow("d.click target, d.page.getByRole('button', { name: 'Italic' }), is covered by a window of Finder");
  expect(helper.posted.some(p => p.down)).toBe(false);
  // Where nothing lies under the point, as off the Desktop, the press is refused as missing the App.
  const empty = createAppDirector({ startedAt: Date.now(), fps: 60, speed: 8, helper: fakeHelper(textEdit(), { covered: () => true }) }, { focus: [], wide: [], said: [], forwarded: [], pointer: [], events: [] });
  await expect(empty.click({ x: 1300, y: 20 })).rejects.toThrow('d.click target lands at 1300, 20, where no window shows; it may lie outside the Desktop');
  // A drag goes between points; a locator there is refused, not moved to as NaN.
  await expect(empty.drag(empty.page.getByRole('textbox'), { x: 1, y: 1 })).rejects.toThrow('d.drag goes from one point { x, y } to another, in Desktop points');
});

// A window whose sidebar lists 100 rows of 40 points in a container 680 points high, below a toolbar button.
const longList = () => [
  { role: 'AXWindow', subrole: 'AXStandardWindow', title: 'Settings', focused: true, frame: { x: 0, y: 0, width: 1200, height: 760 }, children: [
    button('Bold'),
    { role: 'AXScrollArea', frame: { x: 20, y: 60, width: 1160, height: 680 }, content: { width: 1160, height: 4000 }, children: Array.from({ length: 100 }, (_, i) => (
      { role: 'AXStaticText', title: `Row ${i}`, frame: { x: 20, y: 60 + i * 40, width: 1160, height: 40 } })) },
  ] },
];
const row = (d, i) => d.page.getByRole('text', { name: `Row ${i}`, exact: true });

test('d.scroll in an App turns the wheel over the container until the element shows at its start, a tenth of the view from the edge', async () => {
  const helper = fakeHelper(longList()), notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [], events: [] }, d = appDirector(helper, notes);
  const box = await d.scroll(row(d, 50));
  // Row 50 lay at 2060, 1932 points below where the container's view starts a tenth (68 points) down from its top at 60.
  expect(box).toEqual({ x: 20, y: 128, width: 1160, height: 40 });
  const wheels = helper.posted.filter(p => p.wheel).map(p => p.wheel);
  expect(wheels.length).toBeGreaterThan(3);
  expect(wheels.reduce((sum, w) => sum + w.dy, 0)).toBe(1932);
  expect(wheels.every(w => w.dx === 0 && w.dy > 0)).toBe(true);
});

test('d.scroll in an App glides the pointer onto the middle of the container first, and leaves it where a wheel reaches the container', async () => {
  const helper = fakeHelper(longList()), notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [], events: [] }, d = appDirector(helper, notes);
  await d.click(d.page.getByRole('button', { name: 'Bold' }));
  helper.posted.length = 0;
  await d.scroll(row(d, 50));
  // The pointer rested on the toolbar's button, where no wheel reaches the container: it glides to the container's middle, then turns the wheel there.
  const moves = helper.posted.filter(p => p.move).map(p => p.move), wheels = helper.posted.filter(p => p.wheel).map(p => p.wheel);
  expect(moves.at(-1)).toEqual({ x: 600, y: 400 });
  expect(helper.posted.findIndex(p => p.wheel)).toBeGreaterThan(helper.posted.findLastIndex(p => p.move));
  expect(wheels.every(w => w.x === 600 && w.y === 400)).toBe(true);
  expect(notes.pointer.at(-1).slice(1)).toEqual([600, 400]);
  // Over the container already, it stays put and scrolls back up.
  helper.posted.length = 0;
  expect(await d.scroll(row(d, 3))).toEqual({ x: 20, y: 128, width: 1160, height: 40 });
  expect(helper.posted.some(p => p.move)).toBe(false);
  expect(helper.posted.filter(p => p.wheel).reduce((sum, p) => sum + p.wheel.dy, 0)).toBe(-1932 + 52);
});

test('d.scroll in an App puts the element at the center, end or nearest edge of the container\'s view, as block says', async () => {
  const scrolled = async (i, block) => { const d = appDirector(fakeHelper(longList())); return (await d.scroll(row(d, i), { block })).y; };
  // The view runs from 60 to 740; end leaves a tenth of it, 68 points, below the element.
  expect(await scrolled(50, 'center')).toBe(380);
  expect(await scrolled(50, 'end')).toBe(632);
  // Nearest brings an element below the view to its end, one above to its start, and leaves one inside it where it is.
  expect(await scrolled(50, 'nearest')).toBe(632);
  expect(await scrolled(5, 'nearest')).toBe(260);
  const d = appDirector(fakeHelper(longList()));
  await d.scroll(row(d, 50));
  expect((await d.scroll(row(d, 40), { block: 'nearest' })).y).toBe(128);
  await expect(d.scroll(row(d, 50), { block: 'top' })).rejects.toThrow(/^d\.scroll\(d\.page\.getByRole\('text', \{ name: 'Row 50', exact: true \}\)\) at \d+\.\d s needs block 'start', 'center', 'end', 'nearest', not 'top'$/);
});

test('d.scroll in an App turns the wheel at the page\'s pace, quickly at first and settling long, or over the duration given, as one scroll in the notes', async () => {
  const scrollOf = async opts => {
    const helper = fakeHelper(longList()), notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [], events: [] }, wheels = [];
    const { request } = helper;
    helper.request = message => { if (message.wheel) wheels.push({ ms: Date.now(), dy: message.wheel.dy }); return request(message); };
    const d = createAppDirector({ startedAt: Date.now(), fps: 60, speed: 1, helper }, notes);
    // Row 17 lies 612 points below the start of the view.
    await d.move(600, 400, 0);
    await d.scroll(row(d, 17), opts);
    return { wheels, scrolls: notes.scrolls };
  };
  const { wheels, scrolls } = await scrollOf();
  // About 0.8 s for 600 points, a little each frame, more than 60% of the way in the first half.
  const ms = wheels.at(-1).ms - wheels[0].ms, half = wheels.filter(w => w.ms - wheels[0].ms <= ms / 2).reduce((sum, w) => sum + w.dy, 0);
  expect(ms).toBeGreaterThan(650);
  expect(ms).toBeLessThan(950);
  expect(wheels.length).toBeGreaterThan(20);
  expect(half / 612).toBeGreaterThan(0.6);
  // The scroll is one span in the notes, from the call until the wheel stops.
  expect(scrolls).toHaveLength(1);
  expect(scrolls[0].end - scrolls[0].t).toBeGreaterThanOrEqual(ms / 1000);
  expect(scrolls[0].end - scrolls[0].t).toBeLessThan(0.95);
  const quick = await scrollOf({ duration: 300 });
  expect(quick.wheels.at(-1).ms - quick.wheels[0].ms).toBeLessThan(380);
  expect(quick.wheels.reduce((sum, w) => sum + w.dy, 0)).toBe(612);
});

test('d.scroll in an App scrolls the outermost container first, then the one inside it, diagonally where it scrolls both ways, placing the element by inline', async () => {
  // A table 2000×1600 points in a view of 500×400, far down a list that scrolls only vertically; its cell lies 1500 points right, 1000 down.
  const windows = [
    { role: 'AXWindow', subrole: 'AXStandardWindow', title: 'Sheet', focused: true, frame: { x: 0, y: 0, width: 1200, height: 760 }, children: [
      { role: 'AXScrollArea', frame: { x: 20, y: 60, width: 1160, height: 680 }, content: { width: 1160, height: 3000 }, children: [
        { role: 'AXScrollArea', frame: { x: 640, y: 1560, width: 500, height: 400 }, content: { width: 2000, height: 1600 }, children: [
          { role: 'AXStaticText', title: 'Cell', frame: { x: 2140, y: 2560, width: 100, height: 30 } }] }] }] },
  ];
  const helper = fakeHelper(windows), notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [], events: [] }, d = appDirector(helper, notes);
  // The list brings the table to the nearest edge of its view, 68 points above its end; the table puts the cell a tenth
  // of its view below its top and in its middle sideways.
  expect(await d.scroll(d.page.getByText('Cell'), { inline: 'center' })).toEqual({ x: 840, y: 312, width: 100, height: 30 });
  const wheels = helper.posted.filter(p => p.wheel).map(p => p.wheel), outer = wheels.filter(w => w.x === 600 && w.y === 400), inner = wheels.filter(w => w.x === 890 && w.y === 472);
  expect(outer.length + inner.length).toBe(wheels.length);
  expect(wheels.indexOf(inner[0])).toBe(outer.length);
  expect(outer.reduce((sum, w) => ({ x: sum.x + w.dx, y: sum.y + w.dy }), { x: 0, y: 0 })).toEqual({ x: 0, y: 1288 });
  expect(inner.reduce((sum, w) => ({ x: sum.x + w.dx, y: sum.y + w.dy }), { x: 0, y: 0 })).toEqual({ x: 1300, y: 960 });
  // The table moves both ways at once, as one scroll in the notes.
  expect(inner.filter(w => w.dx && w.dy).length).toBeGreaterThan(inner.length / 2);
  expect(notes.scrolls).toHaveLength(1);
});

test('d.scroll in an App plans again once the App\'s frames settle after each turn, so an App whose frames lag still lands where asked', async () => {
  const helper = fakeHelper(longList(), { lag: 40 }), d = appDirector(helper);
  expect(await d.scroll(row(d, 50))).toEqual({ x: 20, y: 128, width: 1160, height: 40 });
  expect(helper.posted.filter(p => p.wheel).reduce((sum, p) => sum + p.wheel.dy, 0)).toBe(1932);
});

test('d.scroll in an App turns a container again to correct an element it left more than 4 points off, once', async () => {
  // The App scrolls half what the wheel turns: 966 of 1932 points, leaving row 50 966 points short; the second turn
  // takes it 483 points closer, and there it stays.
  const windows = longList();
  windows[0].children[1].scale = 0.5;
  const helper = fakeHelper(windows), d = appDirector(helper);
  expect(await d.scroll(row(d, 50))).toEqual({ x: 20, y: 128 + 483, width: 1160, height: 40 });
  expect(helper.posted.filter(p => p.wheel).reduce((sum, p) => sum + p.wheel.dy, 0)).toBe(1932 + 966);
});

test('d.scroll in an App stops a container at its end and returns normally, and scrolls nothing for an element already where asked', async () => {
  const helper = fakeHelper(longList()), notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [], events: [] }, d = appDirector(helper, notes);
  // The list scrolls 3320 points at most, so row 99, at 4020, ends at 700, short of the start of the view.
  expect(await d.scroll(row(d, 99))).toEqual({ x: 20, y: 700, width: 1160, height: 40 });
  // Row 0 cannot come to the center: the list stops at its top.
  expect(await d.scroll(row(d, 0), { block: 'center' })).toEqual({ x: 20, y: 60, width: 1160, height: 40 });
  expect(notes.scrolls).toHaveLength(2);
  helper.posted.length = 0;
  expect(await d.scroll(row(d, 0), { block: 'center' })).toEqual({ x: 20, y: 60, width: 1160, height: 40 });
  expect(await d.scroll(row(d, 5), { block: 'nearest' })).toEqual({ x: 20, y: 260, width: 1160, height: 40 });
  expect(helper.posted.some(p => p.wheel || p.move)).toBe(false);
  expect(notes.scrolls).toHaveLength(2);
});

test('d.scroll in an App takes a scroll bar reading a hair short of its end as the end, so a container that cannot go farther stops there', async () => {
  const windows = longList();
  windows[0].children[1].barEnd = 0.999;
  const helper = fakeHelper(windows), d = appDirector(helper);
  expect(await d.scroll(row(d, 99))).toEqual({ x: 20, y: 700, width: 1160, height: 40 });
  // A search stops at that end too, then searches back up.
  const lazy = lazyList('view', 1660);
  lazy[0].children[1].barEnd = 0.999;
  const searching = appDirector(fakeHelper(lazy));
  await expect(searching.scroll(row(searching, 100))).rejects.toThrow(/ found nothing to scroll to in the AXScrollArea at 20, 60, 1160×680, searching it from 50% of the way down to its end and back up to its start;/);
});

test('d.scroll in an App stops a container that already moved in the call and then moves nothing, as at its end, though its scroll bar reads short of it', async () => {
  // System Settings' sidebar reads 1 right after a scroll to its end, then 0.904 a moment later.
  const windows = longList();
  windows[0].children[1].barEnd = 0.9;
  const helper = fakeHelper(windows), notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [], events: [] }, d = appDirector(helper, notes);
  expect(await d.scroll(row(d, 99), { block: 'center' })).toEqual({ x: 20, y: 700, width: 1160, height: 40 });
  expect(notes.scrolls).toHaveLength(1);
});

test('d.scroll in an App fails as having moved nothing when a turn changes neither a frame nor a scroll bar, naming the call, its second and where the wheel turned', async () => {
  const windows = longList();
  windows[0].children[1].stuck = true;
  const d = appDirector(fakeHelper(windows));
  await expect(d.scroll(row(d, 50))).rejects.toThrow(/^d\.scroll\(d\.page\.getByRole\('text', \{ name: 'Row 50', exact: true \}\)\) at \d+\.\d s moved nothing: a wheel at \(600, 400\) did not scroll the AXScrollArea at 20, 60, 1160×680; the App may take the wheel itself, or something lies over it$/);
});

test('d.scroll in an App turns the wheel where another App\'s window leaves the container showing, and fails, naming that App, where it covers all of it', async () => {
  // Script Editor's window lies over the right of the list, its middle among it: the wheel turns at the spot nearest the middle that shows.
  const helper = fakeHelper(longList(), { covered: ({ x }) => x >= 500 ? 'Script Editor' : null }), d = appDirector(helper);
  expect(await d.scroll(row(d, 50))).toEqual({ x: 20, y: 128, width: 1160, height: 40 });
  expect(helper.posted.filter(p => p.wheel).every(p => p.wheel.x === 455 && p.wheel.y === 400)).toBe(true);
  const covered = appDirector(fakeHelper(longList(), { covered: () => 'Script Editor' }));
  await expect(covered.scroll(row(covered, 50))).rejects.toThrow(/^d\.scroll\(d\.page\.getByRole\('text', \{ name: 'Row 50', exact: true \}\)\) at \d+\.\d s cannot scroll the AXScrollArea at 20, 60, 1160×680: it is covered by a window of Script Editor at 600, 400; close or move that window, then record again$/);
});

test('d.scroll in an App fails while the Cursor is hidden, even with nothing to scroll, and every failure starts with the call and its second', async () => {
  const helper = fakeHelper(longList()), d = appDirector(helper);
  d.hideCursor();
  await expect(d.scroll(row(d, 3), { block: 'nearest' })).rejects.toThrow(/^d\.scroll\(d\.page\.getByRole\('text', \{ name: 'Row 3', exact: true \}\)\) at \d+\.\d s: The pointer cannot move while the Cursor is hidden, since 0\.00 s; call d\.showCursor\(\) first$/);
  d.showCursor();
  // Rows 1 and 10 to 19 all hold 'Row 1'.
  await expect(d.scroll(d.page.getByRole('text', { name: 'Row 1' }))).rejects.toThrow(/^d\.scroll\(d\.page\.getByRole\('text', \{ name: 'Row 1' \}\)\) at \d+\.\d s: d\.page\.getByRole\('text', \{ name: 'Row 1' \}\) matches 11 elements/);
  await expect(d.scroll('#far')).rejects.toThrow(/^d\.scroll\('#far'\) at \d+\.\d s needs a locator of the App, such as d\.page\.getByRole\('row', \{ name: 'Privacy' \}\)$/);
  await expect(d.scroll(row(d, 3), { inline: 'left' })).rejects.toThrow(/^d\.scroll\(d\.page\.getByRole\('text', \{ name: 'Row 3', exact: true \}\)\) at \d+\.\d s needs inline 'start', 'center', 'end', 'nearest', not 'left'$/);
  expect(helper.posted).toEqual([]);
});

// longList whose container exposes only the rows that meet its view ('view'), or every row with its index but a place only for those ('indexed'), scrolled `scrolled` points down.
const lazyList = (exposes, scrolled = 0) => { const windows = longList(), list = windows[0].children[1]; list.content.exposes = exposes; list.scrolled = [[0, { x: 0, y: scrolled }]]; return windows; };
// The points each turn of the wheel scrolled, a turn ending wherever the Director asks anything but the wheel in between.
const turnsOf = helper => {
  const turns = [], { request } = helper;
  let turning = false;
  helper.request = message => {
    if (message.wheel) { if (!turning) turns.push(0); turns[turns.length - 1] += message.wheel.dy; turning = true; }
    else if (!message.hit && !message.move) turning = false;
    return request(message);
  };
  return turns;
};

test('d.scroll in an App searches for a row the App has not exposed yet, 80% of the view at a time, down first, then up, as one scroll noted as a search', async () => {
  const helper = fakeHelper(lazyList('view')), notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [], events: [] }, d = appDirector(helper, notes), turns = turnsOf(helper);
  // Row 50 shows once the view has scrolled three times 544 points, 80% of its 680; then it scrolls straight to it.
  expect(await d.scroll(row(d, 50))).toEqual({ x: 20, y: 128, width: 1160, height: 40 });
  expect(turns).toEqual([544, 544, 544, 300]);
  expect(notes.scrolls).toHaveLength(1);
  expect(notes.searches).toEqual([{ call: String(row(d, 50)), ...notes.scrolls[0] }]);
  // Near the end, it searches down to the end, then up until row 3 shows.
  const near = fakeHelper(lazyList('view', 2800)), up = appDirector(near), upTurns = turnsOf(near);
  expect(await up.scroll(row(up, 3))).toEqual({ x: 20, y: 128, width: 1160, height: 40 });
  expect(upTurns).toEqual([544, -544, -544, -544, -544, -544, -544, -4]);
});

test('d.scroll in an App lists its window\'s containers once for a search, and after each turn reads only the container it turned and the element', async () => {
  const helper = fakeHelper(lazyList('view', 0)), d = appDirector(helper), asked = [], { request } = helper;
  helper.request = message => { asked.push(message); return request(message); };
  await d.scroll(row(d, 50));
  expect(asked.filter(m => m.containers?.within !== undefined)).toHaveLength(1);
  // Between the turns of the search, each read until the list settles asks for the list alone.
  const ends = asked.map((m, i) => m.wheel && !asked[i + 1]?.wheel ? i : -1).filter(i => i >= 0);
  expect(ends).toHaveLength(4);
  for (const end of ends.slice(0, 3)) {
    const reads = asked.slice(end + 1, asked.findIndex((m, j) => j > end && m.windows));
    expect(reads.length).toBeGreaterThan(1);
    expect(reads.every(m => m.container)).toBe(true);
  }
});

test('d.scroll in an App fixes the first turn of the whole call by duration, a search\'s first, and turns the rest at the page\'s pace', async () => {
  const helper = fakeHelper(lazyList('view')), d = appDirector(helper), turns = [], { request } = helper;
  // Each turn, as [first wheel ms, last wheel ms], a turn ending wherever the Director asks anything but the wheel in between.
  let turning = false;
  helper.request = message => {
    if (message.wheel) { if (!turning) turns.push([Date.now(), Date.now()]); turns.at(-1)[1] = Date.now(); turning = true; }
    else if (!message.hit && !message.move) turning = false;
    return request(message);
  };
  await d.scroll(row(d, 50), { duration: 500 });
  const lengths = turns.map(([first, last]) => last - first);
  // At speed 8, a turn of 544 points takes under 100 ms; the first takes the 500 ms given, less its first frame.
  expect(lengths).toHaveLength(4);
  expect(lengths[0]).toBeGreaterThan(450);
  expect(lengths.slice(1).every(ms => ms < 200)).toBe(true);
});

test('d.scroll in an App notes its scroll from when the call starts, before the pointer glides onto the container, as on a page', async () => {
  const notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [], events: [] }, d = appDirector(fakeHelper(longList()), notes);
  await d.wait(200);
  const called = d.time();
  await d.scroll(row(d, 50));
  const [{ t }] = notes.scrolls;
  expect(t).toBeGreaterThanOrEqual(Math.floor(called * 1000) / 1000);
  // The pointer glided from the Desktop's corner onto the container after the call started, within its scroll.
  expect(t).toBeLessThanOrEqual(notes.pointer[0][0]);
});

// System Settings' sidebar: 80 rows of 30 points in a scroll area 700 high, each holding a button that reports a frame
// of no size outside the window, and no Accessibility parent, until its row meets the view.
const settingsSidebar = () => {
  const panes = Array.from({ length: 80 }, (_, i) => i === 40 ? 'printerAndScanner' : `pane${i}`);
  return [{ role: 'AXWindow', subrole: 'AXStandardWindow', title: 'System Settings', focused: true, frame: { x: 0, y: 0, width: 1200, height: 760 }, children: [
    { role: 'AXScrollArea', frame: { x: 0, y: 52, width: 200, height: 700 }, content: { width: 200, height: 2500 }, children: [
      { role: 'AXOutline', description: 'Sidebar', frame: { x: 0, y: 52, width: 200, height: 2500 }, children: panes.map((pane, i) => (
        { role: 'AXRow', subrole: 'AXOutlineRow', frame: { x: 0, y: 52 + i * 30, width: 200, height: 28 }, children: [
          { role: 'AXButton', identifier: `com.apple.settings.${pane}`, placedInView: true, frame: { x: 10, y: 56 + i * 30, width: 180, height: 20 } }] })) }] }] }];
};

test('d.scroll in an App scrolls straight to an element that has no frame yet by the innermost element holding it that has one', async () => {
  const helper = fakeHelper(settingsSidebar()), notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [], events: [] }, d = appDirector(helper, notes), turns = turnsOf(helper);
  const printers = d.page.getByTestId('com.apple.settings.printerAndScanner');
  // A click would still wait for it: it has no size until it shows.
  expect(await printers.isVisible()).toBe(false);
  // Its row lies at 1252, 1130 points below where the view starts a tenth down; once there, the button 4 points into the row is close enough.
  expect(await d.scroll(printers)).toEqual({ x: 10, y: 126, width: 180, height: 20 });
  expect(turns).toEqual([1130]);
  expect(notes.searches).toEqual([]);
  expect(await printers.isVisible()).toBe(true);
});

test('d.scroll in an App scrolls toward a row its list numbers, as its index shows, without searching', async () => {
  // Scrolled 2800 points down, the list shows rows 70 to 86; row 3 lies 67 rows up, about 2680 points at 17 rows to the view.
  const helper = fakeHelper(lazyList('indexed', 2800)), notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [], events: [] }, d = appDirector(helper, notes), turns = turnsOf(helper);
  expect(await d.scroll(row(d, 3))).toEqual({ x: 20, y: 128, width: 1160, height: 40 });
  expect(turns).toEqual([-2680, -68]);
  expect(notes.scrolls).toHaveLength(1);
  expect(notes.searches).toEqual([]);
});

test('d.scroll in an App that searched both ways without finding the element fails, naming the container and how far it searched', async () => {
  const helper = fakeHelper(lazyList('view', 1660)), d = appDirector(helper), turns = turnsOf(helper);
  await expect(d.scroll(row(d, 100))).rejects.toThrow(/^d\.scroll\(d\.page\.getByRole\('text', \{ name: 'Row 100', exact: true \}\)\) at \d+\.\d s found nothing to scroll to in the AXScrollArea at 20, 60, 1160×680, searching it from 50% of the way down to its end and back up to its start; it may not show yet: wait for it with waitFor, or open what holds it first$/);
  expect(turns).toEqual([544, 544, 544, 544, -544, -544, -544, -544, -544, -544, -544]);
  // The view is at its start again; the scroll noted nothing.
  expect(await d.page.getByRole('text', { name: 'Row 0', exact: true }).isVisible()).toBe(true);
});

// lazyList's rows in a sidebar 560 points wide, beside a pane 580 points wide that also exposes only what meets its view: a text area, then 60 notes of 40 points.
const sidebarAndPane = () => {
  const windows = lazyList('view'), [list] = windows[0].children.splice(1, 1);
  windows[0].children.push({ ...list, frame: { ...list.frame, width: 560 } }, { role: 'AXScrollArea', frame: { x: 600, y: 60, width: 580, height: 680 }, content: { width: 580, height: 2480, exposes: 'view' }, children: [
    { role: 'AXTextArea', frame: { x: 600, y: 60, width: 580, height: 40 }, value: '' },
    ...Array.from({ length: 60 }, (_, i) => ({ role: 'AXStaticText', title: `Note ${i}`, frame: { x: 600, y: 100 + i * 40, width: 580, height: 40 } })),
  ] });
  return windows;
};

test('d.scroll in an App does not search a window with several containers that scroll vertically, listing each with the locator within takes', async () => {
  const windows = sidebarAndPane();
  windows[0].children.push({ role: 'AXScrollArea', frame: { x: 0, y: 740, width: 1200, height: 20 }, content: { width: 1200, height: 400 }, children: [] });
  const helper = fakeHelper(windows), d = appDirector(helper);
  await expect(d.scroll(row(d, 50))).rejects.toThrow(/ at \d+\.\d s found nothing to scroll to, and its window has 3 containers that scroll vertically to search: AXScrollArea at 20, 60, 560×680, within: d\.page\.getByRole\('text', \{ name: 'Row 0' \}\); AXScrollArea at 600, 60, 580×680, within: d\.page\.getByRole\('textbox'\); AXScrollArea at 0, 740, 1200×20, which no locator names; pass the one that holds it as within$/);
  expect(helper.posted.some(p => p.wheel)).toBe(false);
  // Where the element shows already, within is not needed, and is not looked at.
  expect(await d.scroll(row(d, 5), { within: d.page.getByTestId('nowhere') })).toEqual({ x: 20, y: 128, width: 1160, height: 40 });
});

test('d.scroll in an App searches only the container within names, by the container or an element inside it', async () => {
  const helper = fakeHelper(sidebarAndPane()), notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [], events: [] }, d = appDirector(helper, notes), turns = turnsOf(helper);
  const [sidebar, pane] = helper.windows[0].children.slice(1), down = c => c.scrolled?.at(-1)?.[1].y ?? 0;
  // Note 30 lies 1240 points down the pane; it shows after two turns of 80% of the view, then the pane scrolls straight to it.
  expect(await d.scroll(d.page.getByRole('text', { name: 'Note 30', exact: true }), { within: d.page.getByRole('textbox') })).toEqual({ x: 600, y: 128, width: 580, height: 40 });
  expect(turns).toEqual([544, 544, 84]);
  expect(helper.posted.filter(p => p.wheel).every(p => p.wheel.x >= 600)).toBe(true);
  expect(down(sidebar)).toBe(0);
  expect(down(pane)).toBe(1172);
  expect(notes.searches).toHaveLength(1);
  // The container itself names it as well.
  sidebar.description = 'Sidebar';
  expect(await d.scroll(row(d, 50), { within: d.page.getByRole('AXScrollArea', { name: 'Sidebar' }) })).toEqual({ x: 20, y: 128, width: 1160, height: 40 });
  expect(down(pane)).toBe(1172);
  await expect(d.scroll(row(d, 60), { within: 'Sidebar' })).rejects.toThrow(/^d\.scroll\(d\.page\.getByRole\('text', \{ name: 'Row 60', exact: true \}\)\) at \d+\.\d s needs within as a locator of the App that names a container or an element inside it, such as d\.page\.getByRole\('list'\), not 'Sidebar'$/);
});

test('d.scroll in an App searches a container that runs past the one around it with the wheel over what of it shows', async () => {
  // A list 580 points wide and 1000 high, 340 of them showing at the bottom left of a page's view, exposing only the rows that meet its own view.
  const windows = [{ role: 'AXWindow', subrole: 'AXStandardWindow', title: 'Results', focused: true, frame: { x: 0, y: 0, width: 1200, height: 760 }, children: [
    { role: 'AXScrollArea', frame: { x: 20, y: 60, width: 1160, height: 680 }, content: { width: 1160, height: 2000 }, children: [
      { role: 'AXScrollArea', description: 'Results', frame: { x: 20, y: 400, width: 580, height: 1000 }, content: { width: 580, height: 4000, exposes: 'view' }, children: Array.from({ length: 100 }, (_, i) => (
        { role: 'AXStaticText', title: `Row ${i}`, frame: { x: 20, y: 400 + i * 40, width: 580, height: 40 } })) }] }] }];
  const helper = fakeHelper(windows), d = appDirector(helper), turns = turnsOf(helper);
  // Two turns of 800 points bring row 50 into the list's view; the page then brings the list's top 68 points below its own, and the list the row.
  expect(await d.scroll(row(d, 50), { within: d.page.getByRole('AXScrollArea', { name: 'Results' }) })).toEqual({ x: 20, y: 228, width: 580, height: 40 });
  expect(turns).toEqual([800, 800, 272, 300]);
  // Every turn, the search's too, turns the wheel where the list shows inside the page's view, from 60 to 740.
  expect(helper.posted.filter(p => p.wheel).every(p => p.wheel.y >= 60 && p.wheel.y < 740)).toBe(true);
});

// A TextEdit document of 300 lines of 20 points, 'the lighthouse keeper' on line `at`, in a container 680 points high
// scrolled `scrolled` points down, that lays out only the lines that show, as an App laying out a long document as it scrolls.
const longDocument = (at, scrolled = 0) => {
  const lines = Array.from({ length: 300 }, (_, i) => `Line ${i}: ${'word '.repeat(3 + i % 5).trim()}${i === at ? ' the lighthouse keeper' : ''}`);
  return [{ role: 'AXWindow', subrole: 'AXStandardWindow', title: 'Story', focused: true, frame: { x: 0, y: 0, width: 1200, height: 760 }, children: [
    { role: 'AXScrollArea', frame: { x: 20, y: 60, width: 1160, height: 680 }, content: { width: 1160, height: 6000 }, scrolled: [[0, { x: 0, y: scrolled }]], children: [
      { role: 'AXTextArea', frame: { x: 20, y: 60, width: 1160, height: 6000 }, value: lines.join('\n'), laidOut: 'view' },
    ] },
  ] }];
};
const keeper = d => d.page.getByText('the lighthouse keeper');

test('d.scroll in an App scrolls to a passage laid out below the view, as to an element', async () => {
  const windows = longDocument(30), helper = fakeHelper(windows), d = appDirector(helper), turns = turnsOf(helper);
  windows[0].children[0].children[0].laidOut = undefined;
  // Line 30 lies at 660, 532 points below where the view starts, a tenth down from its top; the passage starts 24 characters into the line.
  expect(await d.scroll(keeper(d))).toEqual({ x: 212, y: 128, width: 168, height: 20 });
  expect(turns).toEqual([532]);
});

test('d.scroll in an App scrolls toward a passage the App has not laid out, as far as its place in the text shows, then lands it, as one scroll', async () => {
  const helper = fakeHelper(longDocument(200)), notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [], events: [] }, d = appDirector(helper, notes), turns = turnsOf(helper);
  // Line 200 lies 3932 points below where the view starts; the text that shows puts the passage about that far down.
  expect(await d.scroll(keeper(d))).toEqual({ x: 220, y: 128, width: 168, height: 20 });
  expect(turns[0]).toBeGreaterThan(3932 * 0.9);
  expect(turns[0]).toBeLessThan(3932 * 1.1);
  expect(turns.length).toBeLessThanOrEqual(3);
  expect(turns.reduce((sum, dy) => sum + dy, 0)).toBe(3932);
  expect(notes.scrolls).toHaveLength(1);
  expect(notes.searches).toEqual([]);
  // A passage above the view scrolls up: from the end of the document, line 20 lies 4988 points above.
  const end = fakeHelper(longDocument(20, 5320)), up = appDirector(end), upTurns = turnsOf(end);
  expect(await up.scroll(keeper(up))).toEqual({ x: 212, y: 128, width: 168, height: 20 });
  expect(upTurns[0]).toBeLessThan(-4988 * 0.9);
  expect(upTurns[0]).toBeGreaterThan(-4988 * 1.1);
  expect(upTurns.reduce((sum, dy) => sum + dy, 0)).toBe(-4988);
});

test('d.scroll in an App fails, naming the call, when a passage it scrolls to is no longer laid out after a turn', async () => {
  const windows = longDocument(30), text = windows[0].children[0].children[0], helper = fakeHelper(windows), d = appDirector(helper);
  text.laidOut = undefined;
  const { request } = helper;
  helper.request = message => { if (message.wheel) text.laidOut = 0; return request(message); };
  await expect(d.scroll(keeper(d))).rejects.toThrow(/^d\.scroll\(d\.page\.getByText\('the lighthouse keeper'\)\) at \d+\.\d s lost its element: the App no longer shows it, as when it replaces it or no longer lays it out; wait until the App settles before d\.scroll$/);
});

// A messenger built on Chromium, in a window 760 points high: a top bar over channels and messages, each scrolling on its own in a
// `clips` container, the messages 100 rows of 60 points from 16 points into theirs, each a sender's email over a button. Like
// Claude's page, it also holds what is as flat as Chromium reports what lies beyond a view, at the edges of the page: a text for
// screen readers alone, and an empty place for notices.
const messenger = ({ scrolled = 0, ...content } = {}) => {
  const rows = (count, { x, width }, row) => Array.from({ length: count }, (_, i) => row(i, { x, y: 128 + i * 60, width, height: 60 }));
  return [{ role: 'AXWindow', subrole: 'AXStandardWindow', title: 'Messenger', focused: true, frame: { x: 0, y: 0, width: 1200, height: 760 }, children: [
    { role: 'AXWebArea', title: 'Messenger', frame: { x: 0, y: 32, width: 1200, height: 728 }, children: [
      { role: 'AXGroup', frame: { x: 0, y: 32, width: 1200, height: 80 }, children: [{ role: 'AXStaticText', value: 'Top bar', frame: { x: 16, y: 60, width: 56, height: 20 } }] },
      { role: 'AXGroup', description: 'Channels', clips: true, frame: { x: 0, y: 112, width: 260, height: 648 }, content: { width: 260, height: 3632 }, children: rows(60, { x: 0, width: 260 }, (i, frame) => (
        { role: 'AXStaticText', value: `channel ${i}`, frame: { ...frame, height: 20 } })) },
      { role: 'AXGroup', description: 'Messages', clips: true, frame: { x: 260, y: 112, width: 940, height: 648 }, content: { width: 940, height: 6032, ...content }, scrolled: [[0, { x: 0, y: scrolled }]], children: rows(100, { x: 260, width: 940 }, (i, frame) => (
        { role: 'AXGroup', frame, children: [
          { role: 'AXStaticText', value: `sender${i}@example.com`, frame: { ...frame, width: 180, height: 20 } },
          { role: 'AXButton', title: `Reply ${i}`, frame: { x: 260, y: frame.y + 24, width: 60, height: 24 } }] })) },
      { role: 'AXStaticText', value: 'Skip to messages', frame: { x: 0, y: 32, width: 128, height: 1 } },
      { role: 'AXGroup', description: 'Notices', frame: { x: 0, y: 760, width: 1200, height: 0 }, children: [] },
    ] },
  ] }];
};
const scrolledTo = helper => helper.windows[0].children[0].children.slice(1, 3).map(c => c.scrolled?.at(-1)[1].y ?? 0);

test('d.scroll in an App built on Chromium scrolls straight to an element below the fold, which has no height at the view\'s bottom edge', async () => {
  const helper = fakeHelper(messenger()), notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [], events: [] }, d = appDirector(helper, notes), turns = turnsOf(helper);
  const sender = d.page.getByText('sender67@example.com');
  expect(await sender.isVisible()).toBe(false);
  // Its text lies at 4148; a tenth of the view of 648 points down from its top at 112 is 177.
  expect(await d.scroll(sender)).toEqual({ x: 260, y: 177, width: 180, height: 20 });
  expect(turns).toEqual([3971]);
  expect(notes.scrolls).toHaveLength(1);
  expect(notes.searches).toEqual([]);
  // The wheel turned over the messages, not the channels beside them.
  expect(scrolledTo(helper)).toEqual([0, 3971]);
});

test('d.scroll in an App built on Chromium places an element below the fold that a locator finds inside a group of the page', async () => {
  // The search inside Messages lists what lies in it, not the web area around it, which tells where the text lies.
  const helper = fakeHelper(messenger()), d = appDirector(helper), turns = turnsOf(helper);
  const sender = d.page.getByRole('group', { name: 'Messages' }).getByText('sender67@example.com');
  expect(await d.scroll(sender)).toEqual({ x: 260, y: 177, width: 180, height: 20 });
  expect(turns).toEqual([3971]);
  expect(scrolledTo(helper)).toEqual([0, 3971]);
});

test('d.scroll in an App built on Chromium scrolls back up to an element above the view, which has a height of 1 at its top edge', async () => {
  const helper = fakeHelper(messenger({ scrolled: 3000 })), notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [], events: [] }, d = appDirector(helper, notes), turns = turnsOf(helper);
  // The text lies at 728, 2272 points above the top of the window; it lands a tenth of the view down.
  expect(await d.scroll(d.page.getByText('sender10@example.com'))).toEqual({ x: 260, y: 177, width: 180, height: 20 });
  expect(turns).toEqual([-2449]);
  expect(notes.searches).toEqual([]);
  // The first one cannot go a tenth down: the view stops at its start.
  expect(await d.scroll(d.page.getByText('sender0@example.com'))).toEqual({ x: 260, y: 128, width: 180, height: 20 });
  expect(scrolledTo(helper)).toEqual([0, 0]);
});

test('d.scroll in an App built on Chromium scrolls to an element without text of its own by the text nearest it, then corrects', async () => {
  const helper = fakeHelper(messenger()), d = appDirector(helper), turns = turnsOf(helper);
  expect(await d.scroll(d.page.getByRole('button', { name: 'Reply 67' }))).toEqual({ x: 260, y: 177, width: 60, height: 24 });
  expect(turns).toEqual([3971, 24]);
});

test('d.scroll in an App built on Chromium scrolls to a passage of a text area below the fold by the passage\'s own place', async () => {
  const windows = messenger(), [, , list] = windows[0].children[0].children;
  list.children.push({ role: 'AXTextArea', frame: { x: 260, y: 3000, width: 900, height: 400 }, value: Array.from({ length: 20 }, (_, i) => i === 15 ? 'the lighthouse keeper' : `Line ${i}`).join('\n') });
  const helper = fakeHelper(windows), d = appDirector(helper), turns = turnsOf(helper);
  expect(await d.scroll(d.page.getByText('the lighthouse keeper'))).toEqual({ x: 260, y: 177, width: 168, height: 20 });
  expect(turns).toEqual([3123]);
});

test('d.scroll in an App built on Chromium scrolls an element that shows already in what scrolls it, and the last one as far as its end', async () => {
  const helper = fakeHelper(messenger()), d = appDirector(helper);
  // Reply 5 shows at 452: at the center of the view, 436, once the view scrolls 28 points.
  expect(await d.scroll(d.page.getByRole('button', { name: 'Reply 5', exact: true }), { block: 'center' })).toEqual({ x: 260, y: 424, width: 60, height: 24 });
  expect(await d.scroll(d.page.getByText('sender99@example.com'))).toMatchObject({ y: 684 });
  expect(scrolledTo(helper)).toEqual([0, 5384]);
  expect(await d.scroll(d.page.getByText('channel 40'))).toEqual({ x: 0, y: 177, width: 260, height: 20 });
});

test('d.scroll in an App built on Chromium scrolls back up to a button above the view, beside a section the view cuts', async () => {
  // Scrolled 160 points, the first text lies above the view too; 140 points, the view's top edge cuts near it, so only the button is flat.
  for (const scrolled of [160, 140]) {
    const windows = messenger({ scrolled }), [, , list] = windows[0].children[0].children, at = (y, height, width = 900) => ({ x: 260, y, width, height });
    list.children = [{ role: 'AXGroup', frame: at(128, 300), children: [
      { role: 'AXButton', title: 'Environment', frame: at(140, 24), children: [] },
      { role: 'AXGroup', frame: at(168, 260), children: ['cuetake', 'dev', 'Memory'].map((value, i) => ({ role: 'AXStaticText', value, frame: at(170 + i * 80, 20, 80) })) }] },
    { role: 'AXGroup', frame: at(440, 5700), children: [{ role: 'AXStaticText', value: 'Context', frame: at(450, 20, 80) }, { role: 'AXStaticText', value: 'Changes', frame: at(6100, 20, 80) }] }];
    const helper = fakeHelper(windows), d = appDirector(helper);
    expect(await d.scroll(d.page.getByRole('button', { name: 'Environment' }))).toEqual({ x: 260, y: 140, width: 900, height: 24 });
    expect(scrolledTo(helper)).toEqual([0, 0]);
  }
});

test('d.scroll in an App built on Chromium takes sections cut at the top and the bottom of a view for what it scrolls, not for containers', async () => {
  const windows = messenger({ scrolled: 1000 }), [, , list] = windows[0].children[0].children, rows = list.children;
  list.children = [rows.slice(0, 20), rows.slice(20)].map(children => ({ role: 'AXGroup', frame: { x: 260, y: children[0].frame.y, width: 940, height: children.length * 60 }, children }));
  const d = appDirector(fakeHelper(windows));
  await expect(d.scroll(d.page.getByText('nowhere'))).rejects.toThrow(/its window has 2 containers that scroll vertically to search: AXGroup at 0, 112, 260×648, .*; AXGroup at 260, 112, 940×648, within: d\.page\.getByRole\('group', \{ name: 'Messages' \}\); pass/);
});

// messenger whose messages are built only within 120 points of the view, scrolled `scrolled` points down.
const lazyMessenger = scrolled => fakeHelper(messenger({ exposes: 'view', overscan: 120, scrolled }));

test('d.scroll in an App built on Chromium searches the container within names for a row it builds only near the view', async () => {
  const helper = lazyMessenger(0), notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [], events: [] }, d = appDirector(helper, notes), turns = turnsOf(helper);
  const within = d.page.getByRole('group', { name: 'Messages' }), sender = d.page.getByText('sender50@example.com');
  await expect(d.scroll(sender)).rejects.toThrow(/its window has 2 containers that scroll vertically to search: AXGroup at 0, 112, 260×648, within: d\.page\.getByRole\('group', \{ name: 'Channels' \}\); AXGroup at 260, 112, 940×648, within: d\.page\.getByRole\('group', \{ name: 'Messages' \}\); pass/);
  expect(await d.scroll(sender, { within })).toMatchObject({ y: 177 });
  // 80% of the view of 648 points at a time, until the row is built.
  expect(turns.slice(0, -1).every(dy => dy === 518)).toBe(true);
  expect(scrolledTo(helper)).toEqual([0, 2951]);
  expect(notes.searches).toHaveLength(1);
});

test('d.scroll in an App built on Chromium takes no row for a container that Chromium reports above the view, behind the bar there', async () => {
  // The text of row 40 ends 1 point into the web area, and so does the row around it as far as Chromium reports it.
  const helper = fakeHelper(messenger({ scrolled: 2515 })), d = appDirector(helper);
  await expect(d.scroll(d.page.getByText('nobody@example.com'))).rejects.toThrow(/its window has 2 containers that scroll vertically to search: AXGroup at 0, 112, 260×648, [^;]*; AXGroup at 260, 112, 940×648, /);
});

test('d.scroll in an App built on Chromium reads the web view once each time it looks for an element by its text', async () => {
  const helper = fakeHelper(messenger()), d = appDirector(helper), asked = [], { request } = helper;
  helper.request = message => { asked.push(message); return request(message); };
  await d.scroll(d.page.getByText('sender67@example.com'));
  expect(asked.filter(m => m.find).length).toBe(asked.filter(m => m.windows).length);
});

test('d.scroll in an App built on Chromium searches down to the end of a web view, then back up to its start', async () => {
  const helper = lazyMessenger(5000), d = appDirector(helper), turns = turnsOf(helper), within = d.page.getByRole('group', { name: 'Messages' });
  expect(await d.scroll(d.page.getByText('sender70@example.com'), { within })).toMatchObject({ y: 177 });
  expect(turns.slice(0, 2)).toEqual([518, -518]);
  const other = lazyMessenger(4000), nobody = appDirector(other);
  await expect(nobody.scroll(nobody.page.getByText('nobody@example.com'), { within: nobody.page.getByRole('group', { name: 'Messages' }) })).rejects.toThrow(/found nothing to scroll to in the AXGroup at 260, 112, 940×648, searching it from \d+% of the way down to its end and back up to its start/);
});

test('an App\'s Accessibility tree lists each element with the locator that names it and its frame from its window\'s corner, a static text by its text', () => {
  const at = (x, y, width, height) => ({ x, y, width, height });
  const tree = { app: 'LocalSend', bundle: 'org.localsend.localsend_app', truncated: false, windows: [
    { role: 'AXWindow', subrole: 'AXStandardWindow', title: 'LocalSend', frame: at(405, 239, 900, 600), children: [
      { role: 'AXStaticText', value: 'Send\nTab 2 of 3', frame: at(405, 417, 256, 44), children: [] },
      { role: 'AXButton', title: '', description: 'Receive via link', frame: at(897, 754, 172, 40), children: [] },
      { role: 'AXTextField', identifier: 'alias', label: 'Alias', value: 'Mystic', frame: at(713, 301, 300, 24), children: [] },
      { role: 'AXGroup', identifier: '_NS:6', frame: at(405, 271, 900, 568), children: [{ role: 'AXSplitter', frame: at(661, 271, 1, 568), children: [] }] },
      { role: 'AXMenuButton', title: 'list style', frame: at(930, 278, 48, 22), children: [] },
    ] },
  ] };
  expect(treeLines(tree)).toEqual([
    "LocalSend (org.localsend.localsend_app): frames in points from each window's top-left corner, which are Desktop points for the window that fills the Desktop",
    "window 'LocalSend' 900×600: d.app('LocalSend').window('LocalSend')",
    "  text 'Send\\nTab 2 of 3' 0, 178, 256×44: getByText('Send')",
    "  button 'Receive via link' 492, 515, 172×40: getByRole('button', { name: 'Receive via link' })",
    "  textbox 'Alias' = 'Mystic' 308, 62, 300×24: getByTestId('alias')",
    '  group 0, 32, 900×568',
    '    AXSplitter 256, 32, 1×568',
    "  AXMenuButton 'list style' 525, 39, 48×22: getByRole('AXMenuButton', { name: 'list style' })",
  ]);
  // The Simulator's tree knows no bundle id.
  expect(treeLines({ ...tree, bundle: undefined })[0]).toStartWith('LocalSend: frames in points');
  expect(treeLines({ ...tree, truncated: true }).at(-1)).toBe('… the tree is longer than 5000 elements; the rest is left out');
});

test('an App\'s Accessibility tree lists the containers of a web view, which Chromium gives no scroll bar, by what lies beyond them', () => {
  const at = (x, y, width, height) => ({ x, y, width, height }), text = (value, x, y, height = 20, place) => ({ role: 'AXStaticText', value, frame: at(x, y, 180, height), ...(place && { place: at(x, place, 180, 20) }), children: [] });
  const tree = { app: 'Messenger', bundle: 'com.example.messenger', truncated: false, windows: [
    { role: 'AXWindow', subrole: 'AXStandardWindow', title: 'Messenger', frame: at(0, 0, 1200, 760), children: [
      { role: 'AXWebArea', title: 'Messenger', frame: at(0, 32, 1200, 728), children: [
        // A text for screen readers alone and an empty group are flat where they lie: the page itself scrolls nothing.
        text('Skip to messages', 0, 32, 1, 32), { role: 'AXGroup', frame: at(0, 760, 1200, 0), children: [] },
        { role: 'AXGroup', description: 'Channels', frame: at(0, 112, 260, 648), children: [{ role: 'AXList', frame: at(0, 128, 260, 632), children: [text('general', 16, 128), text('random', 16, 760, 0, 900)] }] },
        { role: 'AXGroup', description: 'Messages', frame: at(260, 112, 940, 648), children: [text('Hello', 260, 112, 1, -40), text('Bye', 260, 300)] },
      ] },
    ] },
  ] };
  expect(treeLines(tree).slice(2)).toEqual([
    "  AXWebArea 'Messenger' 0, 32, 1200×728: getByRole('AXWebArea', { name: 'Messenger' })",
    "    text 'Skip to messages' 0, 32, 180×1: getByText('Skip to messages')",
    '    group 0, 760, 1200×0',
    "    group 'Channels' 0, 112, 260×648: getByRole('group', { name: 'Channels' })",
    "      list 0, 128, 260×632 scrolls vertically, within: getByRole('list')",
    "        text 'general' 16, 128, 180×20: getByText('general')",
    "        text 'random' 16, 760, 180×0: getByText('random')",
    "    group 'Messages' 260, 112, 940×648 scrolls vertically, within: getByRole('group', { name: 'Messages' })",
    "      text 'Hello' 260, 112, 180×1: getByText('Hello')",
    "      text 'Bye' 260, 300, 180×20: getByText('Bye')",
  ]);
});

test('an App\'s Accessibility tree lists each container with what it scrolls and the locator d.scroll\'s within takes, unique in its window', () => {
  const at = (x, y, width, height) => ({ x, y, width, height }), text = (value, y) => ({ role: 'AXStaticText', value, frame: at(0, y, 200, 20), children: [] });
  // Like System Settings: an unnamed sidebar and pane, each holding its own text; the pane holds a list that scrolls sideways.
  const tree = { app: 'System Settings', bundle: 'com.apple.systempreferences', truncated: false, windows: [
    { role: 'AXWindow', subrole: 'AXStandardWindow', title: 'General', frame: at(100, 100, 700, 500), children: [
      { role: 'AXScrollArea', vertical: 0, horizontal: null, frame: at(100, 152, 200, 448), children: [
        { role: 'AXGroup', frame: at(100, 152, 200, 900), children: [
          { role: 'AXOutline', description: 'Sidebar', frame: at(100, 152, 200, 900), children: [{ role: 'AXRow', subrole: 'AXOutlineRow', frame: at(100, 152, 200, 20), children: [text('General', 152)] }] },
        ] },
      ] },
      { role: 'AXScrollArea', vertical: 0.5, horizontal: null, frame: at(300, 152, 500, 448), children: [
        { role: 'AXGroup', frame: at(300, 152, 500, 448), children: [text('General', 160), text('About', 180), { role: 'AXScrollArea', vertical: null, horizontal: 0, frame: at(300, 200, 500, 60), children: [text('Wallpaper', 200)] }] },
      ] },
      { role: 'AXScrollArea', description: 'Notes', vertical: 0, horizontal: 0, frame: at(100, 560, 700, 40), children: [] },
    ] },
  ] };
  expect(treeLines(tree).slice(2)).toEqual([
    "  AXScrollArea 0, 52, 200×448 scrolls vertically, within: getByRole('tree', { name: 'Sidebar' })",
    '    group 0, 52, 200×900',
    "      tree 'Sidebar' 0, 52, 200×900: getByRole('tree', { name: 'Sidebar' })",
    '        treeitem 0, 52, 200×20',
    "          text 'General' -100, 52, 200×20: getByText('General')",
    "  AXScrollArea 200, 52, 500×448 scrolls vertically, within: getByRole('text', { name: 'About' })",
    '    group 200, 52, 500×448',
    "      text 'General' -100, 60, 200×20: getByText('General')",
    "      text 'About' -100, 80, 200×20: getByText('About')",
    "      AXScrollArea 200, 100, 500×60 scrolls horizontally, within: getByRole('text', { name: 'Wallpaper' })",
    "        text 'Wallpaper' -100, 100, 200×20: getByText('Wallpaper')",
    "  AXScrollArea 'Notes' 0, 460, 700×40 scrolls both ways, within: getByRole('AXScrollArea', { name: 'Notes' })",
  ]);
});

test('several Apps share the Desktop: d.app(name) locates in one App, and d.page is the window in front, whichever App owns it', async () => {
  const d = appDirector(fakeHelper(twoApps()), undefined, [TEXTEDIT, SCRIPT_EDITOR]);
  expect(await d.page.getByRole('textbox').value()).toBe('tell app');
  // An App is named by its name, in any case, or by the bundle id or path the Scenario gave; its locators look in its front window.
  expect(await d.app('TextEdit').getByRole('textbox').value()).toBe('Hello');
  expect(await d.app('script editor').getByRole('textbox').value()).toBe('tell app');
  expect(await d.app('com.apple.ScriptEditor2').window('Untitled').getByRole('textbox').value()).toBe('tell app');
  expect(await d.app('TextEdit').window('Untitled').getByRole('textbox').value()).toBe('Hello');
  expect(String(d.app('Script Editor').window('Untitled').getByRole('textbox'))).toBe("d.app('Script Editor').window('Untitled').getByRole('textbox')");
  expect(() => d.app('Notes')).toThrow("d.app('Notes') is not an App of this Take, which has TextEdit and Script Editor");
  expect(() => d.app()).toThrow('d.app needs the name of one of the Take\'s Apps: TextEdit or Script Editor');
});

test('prepare arranges the Apps\' windows with setFrame, in Desktop points, before Capture', async () => {
  const helper = fakeHelper(twoApps()), locators = appLocators(helper, [TEXTEDIT, SCRIPT_EDITOR], { arrange: true });
  const page = locators.page('first'), app = locators.app;
  await page.setFrame({ x: 0, y: 0, width: 760, height: 760 });
  await app('Script Editor').setFrame({ x: 500, y: 80, width: 700, height: 600 });
  await app('Script Editor').window('Untitled').setFrame({ x: 480, y: 60, width: 720, height: 640 });
  expect(helper.posted.filter(p => p.setFrame).map(p => p.setFrame)).toEqual([
    { ref: expect.any(Number), x: 0, y: 0, width: 760, height: 760 }, { ref: expect.any(Number), x: 500, y: 80, width: 700, height: 600 },
    { ref: expect.any(Number), x: 480, y: 60, width: 720, height: 640 },
  ]);
  expect(helper.posted[0].setFrame.ref).not.toBe(helper.posted[1].setFrame.ref);
  await expect(page.setFrame({ x: 0, y: 0, width: 0, height: 10 })).rejects.toThrow('setFrame needs a box { x, y, width, height } in Desktop points, with a size');
});

test('a title bar is clicked at the middle of its widest stretch that is empty and shows', () => {
  // The helper samples the title bar along its middle, every 4 points, noting where nothing lies: no control, no title, no window over it.
  const samples = (from, to, empty) => Array.from({ length: (to - from) / 4 + 1 }, (_, i) => [from + i * 4, empty(from + i * 4)]);
  const bar = { y: 96, samples: samples(500, 1196, x => (x > 580 && x < 700) || (x > 900 && x < 1100)) };
  expect(titleBarSpot(bar)).toEqual({ x: 1000, y: 96, width: 192 });
  // A stretch narrower than 12 points is not a target a person would aim at.
  expect(titleBarSpot({ y: 14, samples: samples(0, 100, x => x > 40 && x < 52) })).toBeNull();
  expect(titleBarSpot({ y: 14, samples: [] })).toBeNull();
});

test('d.switchTo glides to an empty part of the window\'s title bar and clicks it, so the switch shows, then waits for the window to come in front', async () => {
  const windows = twoApps(), notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [], events: [] };
  const helper = fakeHelper(windows, {
    titleBar: window => window.title === 'Untitled' && window.app !== 1 ? { y: 14, samples: [[300, true], [320, true], [340, true], [360, true]] } : null,
    clicked: ({ x }) => { if (x === 330) { windows[0].focused = true; windows[1].focused = false; } },
  });
  const d = appDirector(helper, notes, [TEXTEDIT, SCRIPT_EDITOR]);
  await d.switchTo(d.app('TextEdit'));
  const down = helper.posted.find(p => p.down).down;
  expect(down).toEqual({ x: 330, y: 14, button: 'left' });
  // The click is noted for the Cursor and click effect; the camera frames the window it brought in front.
  expect(notes.events).toMatchObject([{ type: 'click', x: 330, y: 14, box: { x: 0, y: 0, width: 760, height: 760 } }]);
  expect(await d.page.getByRole('textbox').value()).toBe('Hello');
  // A window already in front needs no click.
  const posted = helper.posted.length;
  await d.switchTo(d.app('TextEdit').window('Untitled'));
  expect(helper.posted.length).toBe(posted);
  // A window whose title bar is wholly hidden, by another window or off the Desktop, cannot be clicked into.
  await expect(d.switchTo(d.app('Script Editor'))).rejects.toThrow("d.switchTo(d.app('Script Editor')) finds no empty part of the window's title bar showing on the Desktop; arrange the windows in prepare with setFrame so that it shows, or press 'Meta+Tab'");
  await expect(d.switchTo(d.page.getByRole('textbox'))).rejects.toThrow("d.switchTo needs a window of the Take, such as d.app('Script Editor') or d.app('TextEdit').window('Untitled')");
});

test('a click that brings no window in front fails the switch, naming the window', async () => {
  const helper = fakeHelper(twoApps(), { titleBar: () => ({ y: 14, samples: [[300, true], [320, true], [340, true]] }) });
  const d = createAppDirector({ startedAt: Date.now(), fps: 120, speed: 8, helper, apps: [TEXTEDIT, SCRIPT_EDITOR], switchTimeout: 200 }, { focus: [], wide: [], said: [], forwarded: [], pointer: [], events: [] });
  await expect(d.switchTo(d.app('TextEdit'))).rejects.toThrow("d.switchTo(d.app('TextEdit')) clicked the window's title bar at 320, 14, but the window did not come in front within 200 ms");
});

test('the Timeline of several Apps lists each, and a warning names the App whose window reached outside the Desktop', () => {
  const editor = { id: 12, app: 1, layer: 0, x: 900, y: 80, width: 700, height: 600, radius: 16 };
  const windows = [{ t: 0, shown: [{ ...appWindow, app: 0 }, editor] }];
  const apps = [{ ...TEXTEDIT, args: [] }, { ...SCRIPT_EDITOR, args: [] }];
  const timeline = desktopTimelineOf({ apps, viewport: desktopViewport, scale: 2 }, { duration: 4, windows }, { focus: [], said: [], forwarded: [], pointer: [], events: [] });
  expect(timeline.apps).toEqual(apps);
  expect(desktopWarnings(timeline, { frames: [{ timeMs: 0, scale: 2 }], dropped: 0 })).toEqual([
    'At 0.00 s a window of Script Editor (700×600 points) reached outside the Desktop, so the Final shows it cut off.',
  ]);
  // prepare arranges several Apps' windows, so the first need not fill the Desktop; moving later is still warned about.
  const arranged = [{ t: 0, shown: [{ ...appWindow, app: 0, width: 760 }, { ...editor, x: 500 }] }, { t: 2, shown: [{ ...appWindow, app: 0, width: 700 }, { ...editor, x: 500 }] }];
  expect(desktopWarnings({ ...timeline, windows: arranged }, { frames: [{ timeMs: 0, scale: 2 }], dropped: 0 })).toEqual([
    'At 2.00 s the first window of TextEdit moved or resized, to 0, 0, 700×760 points; Render does not correct it, so leave it where the Take put it.',
  ]);
});

test('record reports the Apps the user runs, which it left running, and refuses --use-running for a page', async () => {
  // One the user started is left running on purpose; the Apps the Take started always quit, so they go unreported.
  expect(appReport({ running: ['Claude'] })).toEqual({ running: ['Claude'], note: 'Claude was recorded as the user runs it: CueTake left it running and put its windows back.' });
  expect(appReport({ running: [] })).toBeNull();
  // A Take of Apps that recorded no Sound says so and why: the Final can hear none of it.
  expect(appReport({ running: [], sound: { recorded: false, why: 'this Mac runs macOS 14.1, and recording the Sound of Apps needs macOS 14.2 or later' } })).toEqual({
    sound: false, note: 'The Take recorded no Sound of the Apps, since this Mac runs macOS 14.1, and recording the Sound of Apps needs macOS 14.2 or later. The Final can hear none of it, and Render refuses a span in sound.heard.',
  });
  // One whose helper hit an error still has a track, silent where it could not record.
  expect(appReport({ running: [], sound: { recorded: false, track: true, why: 'the helper could not record it: Core Audio refused a tap of the App\'s processes (-1)' } }).note).toBe(
    'The Take recorded no Sound of the Apps, since the helper could not record it: Core Audio refused a tap of the App\'s processes (-1). Its Source holds silence instead, so a span in sound.heard plays nothing and verify warns that it is nearly silent; record again to try once more.');
  expect(appReport({ running: [], sound: { recorded: true } })).toBeNull();
  // A d.scroll that searched for its element is reported with its span in Source seconds, for a step that scrolls near it first.
  const call = "d.page.getByRole('row', { name: 'Privacy' })";
  expect(appReport({ running: [], notes: { searches: [{ call, t: 2.25, end: 7.5 }] } })).toEqual({
    searched: [{ call, start: 2.25, end: 7.5 }],
    note: `d.scroll(${call}) searched for its element from 2.25 s to 7.50 s of the Source, since the App had not exposed it; to scroll straight to it, add a d.scroll to an element near it first.`,
  });
  const dir = await tmp('cuetake-use-running-');
  await fs.writeFile(join(dir, 'page.mjs'), "export const config = { name: 'page', url: 'https://example.test/' };\nexport async function run() {}\n");
  await expect(recordScenario(join(dir, 'page.mjs'), join(dir, 'take'), { useRunning: true })).rejects.toThrow('--use-running is for Apps');
});

test('a failure names the line of the Scenario it came from, and nothing when the Scenario is not on its stack', async () => {
  const dir = await tmp('cuetake-at-scenario-');
  const path = join(dir, 'demo.mjs');
  await fs.writeFile(path, "export async function run(d) {\n  await d.wait(10);\n  await d.scroll('#far');\n}\n");
  const scenario = await import(pathToFileURL(path).href);
  const director = { wait: ms => new Promise(r => setTimeout(r, ms)), async scroll() { await new Promise(r => setTimeout(r, 5)); throw new Error('Scroll failed'); } };
  const error = await scenario.run(director).catch(e => e);
  expect(atScenario(error, path).message).toBe(`Scroll failed (at ${path}:3)`);
  // A message of several lines, such as Playwright's with its call log, names the line at the end of its first.
  const timedOut = await scenario.run({ wait: async () => {}, async scroll() { await new Promise(r => setTimeout(r, 5)); throw new Error('locator.textContent: Timeout 300ms exceeded.\nCall log:\n  - waiting for locator(\'#far\')'); } }).catch(e => e);
  expect(atScenario(timedOut, path).message).toBe(`locator.textContent: Timeout 300ms exceeded. (at ${path}:3)\nCall log:\n  - waiting for locator('#far')`);
  // An error from outside the Scenario, such as a timer it started, is left as it is.
  const loose = new Error('Page crashed');
  expect(atScenario(loose, path).message).toBe('Page crashed');
  expect(atScenario('not an error', path)).toBe('not an error');
});

test('a file is served to the render page in bounded parts, so a long Source or Final never crosses Playwright at once', async () => {
  const dir = await tmp('cuetake-range-');
  const path = join(dir, 'final.mp4');
  const size = 9 * 1024 * 1024 + 5;
  const bytes = Buffer.alloc(size);
  for (let i = 0; i < size; i += 4096) bytes[i] = (i / 4096) % 251;
  await fs.writeFile(path, bytes);
  const served = async range => {
    let answer;
    await serveRange({ request: () => ({ headers: () => (range ? { range } : {}) }), fulfill: async a => { answer = a; } }, path);
    return answer;
  };
  // An open-ended range gets the first 8 MB and says where it stops, so the reader asks again from there.
  const first = await served('bytes=0-');
  expect(first.status).toBe(206);
  expect(first.headers['content-range']).toBe(`bytes 0-8388607/${size}`);
  expect(first.body.equals(bytes.subarray(0, 8388608))).toBe(true);
  const rest = await served('bytes=8388608-');
  expect(rest.headers['content-range']).toBe(`bytes 8388608-${size - 1}/${size}`);
  expect(rest.body.equals(bytes.subarray(8388608))).toBe(true);
  // A bounded range is answered as asked; a request without one, such as a Line's audio, gets the whole file.
  expect((await served('bytes=100-199')).headers['content-range']).toBe(`bytes 100-199/${size}`);
  const whole = await served(null);
  expect(whole.status).toBe(200);
  expect(whole.body.equals(bytes)).toBe(true);
});

test('frame on a Take without its Final fails at once, naming the file and what writes it', async () => {
  const dir = await tmp('cuetake-no-final-'), final = join(dir, 'final.mp4');
  const frame = () => spawnSync('node', [join(import.meta.dir, '../src/cli.js'), 'frame', dir, '1'], { encoding: 'utf8', timeout: 10_000 });
  // Capture never finished, so there is nothing to render.
  expect(frame()).toMatchObject({ status: 1, stdout: '', stderr: `CueTake: ${final} is missing: the folder holds no finished Capture to render, so record the Scenario with cuetake record\n` });
  await fs.writeFile(join(dir, 'edit.json'), '{}');
  expect(frame()).toMatchObject({ status: 1, stdout: '', stderr: `CueTake: ${final} is missing: write it with cuetake render ${dir}\n` });
}, 30_000);

test('every skill has frontmatter that installers can parse, and only cuetake is offered to users', () => {
  // The skills CLI skips a SKILL.md whose YAML does not parse, so an unquoted colon once hid cuetake
  // and left only the maintainer's release skill to install.
  const root = new URL('../', import.meta.url).pathname;
  const files = ['skills/*/SKILL.md', '.agents/skills/*/SKILL.md'].flatMap((glob) => [...new Bun.Glob(glob).scanSync({ cwd: root, dot: true })]);
  expect(files).toContain('.agents/skills/release/SKILL.md');
  const skills = Object.fromEntries(files.map((file) => {
    const front = readFileSync(root + file, 'utf8').match(/^---\n([\s\S]*?)\n---\n/);
    expect(front, file).not.toBeNull();
    const meta = Bun.YAML.parse(front[1]);
    expect(typeof meta.name, file).toBe('string');
    expect(typeof meta.description, file).toBe('string');
    return [file, meta];
  }));
  const cuetake = skills['skills/cuetake/SKILL.md'];
  expect(cuetake['disable-model-invocation']).toBe(true);
  const openai = Bun.YAML.parse(readFileSync(root + 'skills/cuetake/agents/openai.yaml', 'utf8'));
  expect(openai.policy.allow_implicit_invocation).toBe(false);
  expect(skills['.agents/skills/release/SKILL.md'].metadata.internal).toBe(true);
});
