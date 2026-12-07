import { writeFile } from 'node:fs/promises';
import { Input, BufferSource, ALL_FORMATS, EncodedPacketSink } from 'mediabunny';

/** The title the demo page wears for an instant, so Chromium hands its tab to the recorder. */
const CAPTURE_TITLE = '__cuetake_capture__';
/** Chromium flags Capture needs: pick the tab with that title without asking. */
export const captureArgs = [`--auto-select-tab-capture-source-by-title=${CAPTURE_TITLE}`];
/** The recorder's page, answered by its own route so it is a secure context that loads nothing. */
const RECORDER_URL = 'https://recorder.cuetake.invalid/';

const captures = new WeakMap(), instrumented = new WeakSet();
let nextKey = 0;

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
      await recorder.route(RECORDER_URL, route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>CueTake recorder</title>' }));
      await recorder.goto(RECORDER_URL);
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
 * Captures the page's tab at its device-pixel resolution from `recorder` (openRecorder), so the Source
 * keeps recording across full navigations and reloads of the page, whether the tab is in front or not,
 * until it closes. One recorder records several tabs, one stream each. Unlike Playwright recordVideo,
 * this does not use the 25 fps / 1 Mbps VP8 encoder. Its navigations are noted (watchNavigations), and
 * its same-document ones as the page reports them.
 * Returns the page's address when Capture started as `url`.
 */
export async function startTabCapture(page, recorder, options) {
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
  let timeout;
  try {
    await page.evaluate(countAnimationFrames);
    await page.evaluate(reportSameDocumentNavigations);
    // Headless Chromium paints only on change, so a settled page sends no frame and play() never
    // resolves. A near-invisible pixel flickers until recording starts to force paints.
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
      return await Promise.race([recorder.evaluate(async ({ key, fps, width, height, bitrate }) => {
        // The stage names the step a stalled start is waiting on.
        window.__cuetakeCaptureStage = 'getDisplayMedia';
        const stream = await navigator.mediaDevices.getDisplayMedia({
          video: { width: { ideal: width }, height: { ideal: height }, frameRate: { ideal: fps, max: fps } },
          // The Tab's Sound as the page played it, not through the speakers (ADR 0014).
          audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, suppressLocalAudioPlayback: true },
          selfBrowserSurface: 'exclude',
        });
        let twin = null;
        try {
          const track = stream.getVideoTracks()[0];
          window.__cuetakeCaptureStage = 'applyConstraints';
          await track.applyConstraints({ width, height, frameRate: fps });
          const video = document.createElement('video');
          video.srcObject = stream;
          video.muted = true;
          // Subscribe before play: a static tab may never produce a second frame.
          const firstFrame = new Promise(resolve => video.requestVideoFrameCallback(resolve));
          window.__cuetakeCaptureStage = 'play';
          await video.play();
          window.__cuetakeCaptureStage = 'first frame';
          await firstFrame;
          // A browser that gives no audio track still records the picture; `audio` null notes the Source has no Sound.
          const sound = stream.getAudioTracks()[0];
          const mimeType = sound ? 'video/webm;codecs=vp9,opus' : 'video/webm;codecs=vp9';
          if (!MediaRecorder.isTypeSupported(mimeType)) throw new Error(`Tab capture unavailable: this browser cannot record ${mimeType}`);
          const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: bitrate, ...(sound && { audioBitsPerSecond: 128_000 }) });
          const state = { stream, video, recorder, chunks: [], frames: [], settings: track.getSettings(), audio: sound?.getSettings() ?? null, error: null, endedAtMs: null };
          (window.__cuetakeCaptures ??= {})[key] = state;
          // A tab that closes ends its stream, and with it the recording.
          state.stopped = new Promise(resolve => { recorder.onstop = resolve; });
          track.addEventListener('ended', () => { state.endedAtMs ??= Date.now(); });
          const tick = (now, metadata) => {
            if (recorder.state !== 'recording') return;
            state.frames.push({ timeMs: performance.timeOrigin + now - state.startedAtMs, mediaTime: metadata.mediaTime, presentedFrames: metadata.presentedFrames });
            video.requestVideoFrameCallback(tick);
          };
          recorder.ondataavailable = event => { if (event.data.size) state.chunks.push(event.data); };
          recorder.onerror = event => { state.error = event.error?.message || 'MediaRecorder error'; };
          // A second reader on the track notes each frame's timestamp on the capture clock and when it
          // reached this page, for sourceStart. Opened before start(), it reads the first recorded frame too.
          twin = track.clone();
          const reader = new MediaStreamTrackProcessor({ track: twin }).readable.getReader();
          state.captured = [];
          state.endReading = () => { reader.cancel().catch(() => {}); twin.stop(); };
          (async () => {
            while (state.captured.length < 600) {
              const { value, done } = await reader.read();
              if (done) return;
              state.captured.push([value.timestamp / 1000, performance.timeOrigin + performance.now()]);
              value.close();
            }
            state.endReading();
          })().catch(() => {});
          window.__cuetakeCaptureStage = 'MediaRecorder start';
          await new Promise(resolve => {
            recorder.onstart = () => { state.startedAtMs = Date.now(); video.requestVideoFrameCallback(tick); resolve(); };
            recorder.start(1000);
          });
          return { startedAt: new Date(state.startedAtMs).toISOString(), settings: state.settings, audio: state.audio };
        } catch (error) {
          twin?.stop();
          stream.getTracks().forEach(track => track.stop());
          throw error;
        }
      }, { ...options, key }), new Promise((_, reject) => {
        timeout = setTimeout(async () => {
          const stage = await recorder.evaluate(() => window.__cuetakeCaptureStage).catch(() => 'unknown');
          reject(new Error(`Tab capture did not start within 15 seconds (waiting on: ${stage})`));
        }, 15_000);
      })]).then(started => { state.startedAtMs = Date.parse(started.startedAt); return { ...started, url: page.url() }; });
    } finally { clearTimeout(timeout); await page.bringToFront().catch(() => {}); await restore(); }
  } catch (error) {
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

/** The times of the first `count` frames of the Source in `bytes`, in seconds. */
async function packetTimes(bytes, count = 300) {
  const track = await new Input({ formats: ALL_FORMATS, source: new BufferSource(bytes) }).getPrimaryVideoTrack();
  const times = [];
  if (!track) return times;
  for await (const packet of new EncodedPacketSink(track).packets(undefined, undefined, { metadataOnly: true })) {
    times.push(packet.timestamp);
    if (times.length === count) break;
  }
  return times;
}

/**
 * Epoch milliseconds when the Source's first frame was captured, from the frames a second reader on its
 * track saw (`frames`, each [capture-clock ms, epoch ms it arrived]) and the Source's frame times (`times`,
 * seconds). MediaRecorder times each frame by its capture timestamp less the first frame's, so the first
 * frame's timestamp is the one that lands the most Source frames on frames the reader saw; it is not
 * simply the reader's first, which the recorder may have missed or the reader may have dropped. The frame
 * that reached the reader soonest after its capture maps the capture clock onto the epoch. Null when
 * fewer than two Source frames line up.
 */
export function sourceStart(frames, times) {
  const captured = frames.map(([ms]) => ms).sort((a, b) => a - b), due = times.map(s => (s - times[0]) * 1000);
  // Whether the reader saw a frame at `ms`, give or take the Source's rounding to whole milliseconds.
  const seen = ms => {
    let low = 0, high = captured.length;
    while (low < high) { const mid = (low + high) >> 1; if (captured[mid] < ms - 1.5) low = mid + 1; else high = mid; }
    return low < captured.length && captured[low] <= ms + 1.5;
  };
  let first = null, best = 1;
  for (const ms of captured.slice(0, 60)) for (const t of due.slice(0, 60)) {
    const matched = due.filter(other => seen(ms - t + other)).length;
    if (matched > best) { first = ms - t; best = matched; }
  }
  if (first === null) return null;
  // The reader's own timestamp for that frame, when it saw it, is finer than the Source's milliseconds.
  first = captured.find(ms => Math.abs(ms - first) <= 1.5) ?? first;
  return first + Math.min(...frames.map(([ms, arrived]) => arrived - ms));
}

/**
 * Stops capturing the page's tab, or reads what it recorded until it closed, and writes the Source and its
 * stats, which count from the Source's first frame, captured at `startedAt`.
 */
export async function stopTabCapture(page, outputPath) {
  const state = captures.get(page);
  if (!state) throw new Error('This page is not being captured');
  try {
    // Animation frames the page counted before the stop arrive before its answer to an evaluate.
    await page.evaluate(() => 0).catch(() => {});
    const result = await state.recorder.evaluate(async key => {
      const state = window.__cuetakeCaptures[key];
      const stoppedAtMs = state.endedAtMs ?? Date.now();
      if (state.recorder.state !== 'inactive') state.recorder.stop();
      await state.stopped;
      state.endReading();
      state.stream.getVideoTracks().forEach(track => track.stop());
      // The audio track stays live, so the Tab's Sound stays off the speakers until the browser closes.
      (window.__cuetakeQuiet ??= []).push(...state.stream.getAudioTracks());
      state.video.srcObject = null;
      if (state.error) throw new Error(state.error);
      const bytes = new Uint8Array(await new Blob(state.chunks).arrayBuffer());
      let binary = '';
      for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
      delete window.__cuetakeCaptures[key];
      return { data: btoa(binary), stoppedAtMs, captured: state.captured, settings: state.settings, audio: state.audio, frames: state.frames };
    }, state.key);
    const bytes = Buffer.from(result.data, 'base64');
    await writeFile(outputPath, bytes);
    // The Source starts at its first frame, not when Capture started (its recorder's start event, which
    // comes once that frame is encoded); the stats count from the Source's start.
    const startedAtMs = Math.round(sourceStart(result.captured, await packetTimes(bytes)) ?? state.startedAtMs), shift = state.startedAtMs - startedAtMs;
    state.startedAtMs = startedAtMs;
    return {
      startedAt: new Date(startedAtMs).toISOString(), settings: result.settings, audio: result.audio, duration: (result.stoppedAtMs - startedAtMs) / 1000,
      frames: result.frames.map(frame => ({ ...frame, timeMs: frame.timeMs + shift })), ...captureSeconds(state, result.stoppedAtMs),
    };
  } finally { stopListening(page); }
}
