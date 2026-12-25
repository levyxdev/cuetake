import { chromium } from 'playwright';
import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { openRecorder, startTabCapture, stopTabCapture, watchNavigations, captureArgs } from './tab-capture.js';
import { followTabs } from './follow-tabs.js';
import { installProbe } from './probe.js';
import { isPopup } from './tabs.js';

let browser = null, insets = null;
const sessions = new Map();
// Browsers that dropped their DevTools connection while CueTake used them, and those CueTake closes itself.
const dropped = new WeakSet(), closing = new WeakSet();

/** The narrowest browser window Chromium makes, in CSS pixels. A popup window goes narrower. */
export const NARROWEST_WINDOW = 500;

/**
 * Opens the page Capture records, `width` by `height`. A phone's width is below NARROWEST_WINDOW, where
 * Chromium would keep the window wider than the page and the Source would show both, squeezed; such a page
 * opens in a popup window, without an opener, so the page sees no difference.
 */
async function openPage(context, { width, height }) {
  const page = await context.newPage();
  if (width >= NARROWEST_WINDOW) return page;
  const [popup] = await Promise.all([
    context.waitForEvent('page', { predicate: other => other !== page }),
    page.evaluate(size => { window.open('about:blank', '', `popup,noopener,width=${size.width},height=${size.height}`); }, { width, height }),
  ]);
  await popup.setViewportSize({ width, height });
  await page.close();
  return popup;
}

/**
 * How much bigger than its page, `width` wide, a browser window is, in CSS pixels: the tab strip and
 * toolbar, or a popup's address bar, that Chromium draws inside each window, in its new headless mode too.
 * Measured on a window Playwright does not size.
 */
async function windowInsets(width) {
  const context = await browser.newContext({ viewport: null });
  try {
    const page = await context.newPage();
    if (width < NARROWEST_WINDOW) {
      const [popup] = await Promise.all([context.waitForEvent('page', { predicate: other => other !== page }), page.evaluate(w => { window.open('about:blank', '', `popup,noopener,width=${w},height=800`); }, width)]);
      return await popup.evaluate(() => ({ width: outerWidth - innerWidth, height: outerHeight - innerHeight }));
    }
    return await page.evaluate(() => ({ width: outerWidth - innerWidth, height: outerHeight - innerHeight }));
  } finally { await context.close(); }
}

/**
 * Sizes the window of `page`, a tab of the Tabs' window, to hold `viewport` below its browser UI. As each
 * tab of the window opens, Playwright sizes the window to the viewport alone, leaving no room for the UI
 * in headless mode; each tab is then shorter than the page it lays out, and once a covered Tab shows
 * again, Chromium sends frames of only its top part (capture-page.js). A page the Scenario opens itself
 * opens in the recorder's window instead.
 */
async function fitWindow(page, viewport) {
  const cdp = await page.context().newCDPSession(page);
  try {
    const { windowId } = await cdp.send('Browser.getWindowForTarget');
    await cdp.send('Browser.setWindowBounds', { windowId, bounds: { width: viewport.width + insets.width, height: viewport.height + insets.height } });
  } finally { await cdp.detach().catch(() => {}); }
}

/**
 * Starts the browser Capture records in, unless it runs: headless unless `headed`. Chromium's new
 * headless mode (channel 'chromium') supports tab capture, but only captures at device scale when the
 * scale is also forced on the browser. Under Playwright's --mute-audio tab capture records silence;
 * suppressLocalAudioPlayback keeps the speakers quiet instead.
 */
async function launch(headed, resolutionScale) {
  if (browser) return;
  const launched = browser = await chromium.launch({
    headless: !headed, channel: 'chromium', ignoreDefaultArgs: ['--mute-audio'],
    args: [...captureArgs, '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', ...(headed ? [] : [`--force-device-scale-factor=${resolutionScale}`])],
  });
  launched.on('disconnected', () => { if (!closing.has(launched)) dropped.add(launched); });
}

/**
 * Whether `response` is a page of a Tab that a human check holds back: Cloudflare marks the response of
 * its challenge page `cf-mitigated: challenge`, its documented signal. Subresources and frames do not count.
 */
function isCheck(response) {
  if (response.headers()['cf-mitigated'] !== 'challenge') return false;
  try { return response.request().isNavigationRequest() && !response.frame().parentFrame(); } catch { return false; }
}

/**
 * Opens `url` in a window of a headed browser, the one Capture records in next (cleanup first closes a
 * headless one), for the user to pass the human check that holds it back, in a context with
 * `storageState`. Resolves with the context's state, the cookies the check left included, once the page
 * answers without the check; rejects when the user closes the window first.
 */
export async function passCheck(url, { storageState, viewport, resolutionScale }) {
  await launch(true, resolutionScale);
  const context = await browser.newContext({ viewport, deviceScaleFactor: resolutionScale, ...(storageState ? { storageState } : {}) });
  try {
    const page = await context.newPage();
    const passed = new Promise((resolve, reject) => {
      page.on('response', response => {
        let main = false;
        try { main = response.request().isNavigationRequest() && !response.frame().parentFrame(); } catch {}
        if (main && !isCheck(response) && response.status() < 400) resolve();
      });
      page.once('close', () => reject(new Error(`The window of the human check on ${new URL(url).host} was closed before the check let the page through; nothing was recorded`)));
    });
    passed.catch(() => {});
    await page.bringToFront();
    await page.goto(url, { waitUntil: 'commit', timeout: 0 }).catch(() => {});
    await passed;
    return await context.storageState({ indexedDB: true });
  } finally { await context.close().catch(() => {}); }
}

export async function startRecording(url, options = {}) {
  const width = options.width || 1440, height = options.height || 900;
  const { resolutionScale } = options;
  await launch(options.headed, resolutionScale);
  insets = await windowInsets(width);
  const { outputDir } = options;
  await mkdir(outputDir, { recursive: true });
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: resolutionScale, ...(options.storageState ? { storageState: options.storageState } : {}) });
  if (options.onCheck) context.on('response', response => { if (isCheck(response)) options.onCheck(response.url()); });
  const sessionId = randomUUID().slice(0, 8);
  try {
    const page = await openPage(context, { width, height });
    await page.goto(url, { waitUntil: 'load', timeout: 30_000 });
    sessions.set(sessionId, { context, page, viewport: { width, height }, resolutionScale, options, outputDir });
    if (!options.deferCapture) await beginCapture(sessionId);
    return { sessionId, url };
  } catch (error) { sessions.delete(sessionId); await context.close(); throw error; }
}

export function getRecordingPage(sessionId) {
  const session = sessions.get(sessionId);
  if (!session) throw new Error(`Unknown session ${sessionId}`);
  return session.page;
}

/**
 * Starts the Timeline probe and the recorder on the page, and follows each Tab the demo opens from it
 * (follow-tabs.js), recording each the same way. Returns when the first Tab records, with its capture
 * and `tabs`, the Tabs followed.
 */
export async function beginCapture(sessionId) {
  const session = sessions.get(sessionId);
  if (!session || session.tabs) throw new Error('Session is missing or already recording');
  // Preparation may navigate through login, before the probe and the recorder start; both then follow
  // the page through any navigation or reload until Capture stops.
  const recorder = await openRecorder(session.page), scale = session.resolutionScale;
  session.tabs = followTabs(session.page, {
    watch: tab => watchNavigations(tab.page),
    async start(tab) {
      // Playwright has sized the window as the Tab opened; a popup window keeps the size it has.
      if (!isPopup(tab, session.viewport)) await fitWindow(tab.page, session.viewport);
      await installProbe(tab.page);
      const { width, height } = tab.viewport;
      tab.capture = await startTabCapture(tab.page, recorder, { width: width * scale, height: height * scale, fps: session.options.fps || 60, path: join(session.outputDir, `recording-${sessionId}-${tab.id}.mp4`) });
    },
  });
  await session.tabs.ready(session.page);
  return { ...session.tabs.list()[0].capture, tabs: session.tabs };
}

/**
 * Follows the Tabs from the page as Capture does, with the Timeline probe the Director reads, and records
 * nothing: a Rehearsal. Resolves with the Tabs followed once the first is ready.
 */
export async function beginRehearsal(sessionId) {
  const session = sessions.get(sessionId);
  session.tabs = followTabs(session.page, {
    watch: tab => watchNavigations(tab.page),
    async start(tab) {
      if (!isPopup(tab, session.viewport)) await fitWindow(tab.page, session.viewport);
      await installProbe(tab.page);
    },
  });
  await session.tabs.ready(session.page);
  return session.tabs;
}

/**
 * Stops recording every Tab and closes the session. Each recorded Tab's Source is written to
 * `recording-<session>-<tab>.mp4` while it records, and returned as `path` beside its stats; times are seconds since Capture started, when the
 * first Tab began recording, except in each Tab's stats, which count from its Source's first frame, at
 * the Tab's `start`. Each Tab's `titles` hold its title and favicon as they changed (tab-capture.js
 * captureSeconds). `fronts` lists when each Tab came in front.
 */
export async function stopRecording(sessionId) {
  const session = sessions.get(sessionId);
  if (!session?.tabs) throw new Error('Session has not started recording');
  // A Tab the demo opened just before the end may still be starting.
  await session.tabs.started();
  const tabs = session.tabs.list().filter(tab => tab.recorded);
  const startedAtMs = Date.parse(tabs[0].capture.startedAt), t = ms => ms === null ? null : Math.round(Math.max(0, ms - startedAtMs)) / 1000;
  const stopped = await Promise.all(tabs.map(async tab => {
    // The stats count from the start of the Tab's Source, its first frame, which `start` places on the
    // Timeline; for the first Tab it may lie a little before or after the start of Capture.
    const { titles, ...stats } = await stopTabCapture(tab.page), start = Math.round(Date.parse(stats.startedAt) - startedAtMs) / 1000;
    const at = s => Math.max(0, Math.round((s + start) * 1000) / 1000);
    const navigations = stats.navigations.filter(load => load.end + start >= 0).map(({ t, end, commit, ...load }) => ({ t: at(t), end: at(end), ...(commit !== undefined && { commit: at(commit) }), ...load }));
    return { id: tab.id, opener: tab.opener, opened: t(tab.openedMs), closed: t(tab.closedMs), viewport: tab.viewport, url: tab.id === 0 ? tab.capture.url : tab.url, start, path: tab.capture.path, stats, navigations, titles: titles.map(({ t, ...title }) => ({ t: at(t), ...title })) };
  }));
  const recorded = new Set(tabs.map(tab => tab.id));
  // Closing the context closes every Tab, which would bring each one's opener, or another, in front; the Take has ended before.
  const fronts = session.tabs.fronts.filter(front => recorded.has(front.tab)).map(front => ({ t: t(front.ms), tab: front.tab }));
  await session.context.close();
  sessions.delete(sessionId);
  // The Take lasts until the last Tab stops, even when the first one closed before.
  const durationSeconds = Math.max(...stopped.map(tab => Math.round((tab.start + tab.stats.duration) * 1000) / 1000));
  return { durationSeconds, tabs: stopped, fronts };
}

/**
 * Closes every session and the browser. What it closes is taken at the call, so a browser launched while it
 * runs is left open. Resolves true when that browser had dropped its DevTools connection, as Chromium does
 * when one message to it passes 100 MiB: it then still runs, and Playwright no longer closes it (cli.js).
 */
export async function cleanup() {
  const open = browser, contexts = [...sessions.values()].map(session => session.context);
  sessions.clear();
  browser = insets = null;
  for (const context of contexts) await context.close().catch(() => {});
  if (!open) return false;
  closing.add(open);
  await open.close().catch(() => {});
  return dropped.has(open);
}
