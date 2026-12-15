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

/**
 * How much bigger than its page a browser window is, in CSS pixels: the tab strip and toolbar Chromium
 * draws inside each window, in its new headless mode too. Measured on a window Playwright does not size.
 */
async function windowInsets() {
  const context = await browser.newContext({ viewport: null });
  try {
    return await (await context.newPage()).evaluate(() => ({ width: outerWidth - innerWidth, height: outerHeight - innerHeight }));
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

export async function startRecording(url, options = {}) {
  const width = options.width || 1440, height = options.height || 900;
  const { resolutionScale } = options;
  // Headless by default. Chromium's new headless mode (channel 'chromium') supports tab capture,
  // but only captures at device scale when the scale is also forced on the browser. Under Playwright's
  // --mute-audio tab capture records silence; suppressLocalAudioPlayback keeps the speakers quiet instead.
  browser ||= await chromium.launch({
    headless: !options.headed, channel: 'chromium', ignoreDefaultArgs: ['--mute-audio'],
    args: [...captureArgs, '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', ...(options.headed ? [] : [`--force-device-scale-factor=${resolutionScale}`])],
  });
  insets ??= await windowInsets();
  const { outputDir } = options;
  await mkdir(outputDir, { recursive: true });
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: resolutionScale, ...(options.storageState ? { storageState: options.storageState } : {}) });
  const sessionId = randomUUID().slice(0, 8);
  try {
    const page = await context.newPage();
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

export async function cleanup() {
  for (const session of sessions.values()) await session.context.close().catch(() => {});
  sessions.clear();
  await browser?.close().catch(() => {});
  browser = insets = null;
}
