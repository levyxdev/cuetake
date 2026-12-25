import fs from 'node:fs/promises';
import { realpathSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { doctor } from './environment.js';
import { z } from 'zod';
import { startRecording, getRecordingPage, beginCapture, stopRecording, cleanup, passCheck, NARROWEST_WINDOW } from './recorder.js';
import { renderFinal, renderLoop, inspectFinal, inspectLoop, composePreview, measureLines, chromeHeight } from './render.js';
import { outputSize, atShortSide } from './stage.js';
import { resolveAuthProfile } from './auth.js';
import { FINISH, createDirector } from './director.js';
import { createAppDirector } from './app-director.js';
import { appLocators } from './app-locators.js';
import { startDesktop } from './app-capture.js';
import { startSimulator } from './simulator.js';
import { desktopWarnings, windowOpenings } from './desktop.js';
import { appChangeEvents } from './changes.js';
import { collectTimeline } from './probe.js';
import { pageTree } from './page-tree.js';
import { isSelectAll } from './shortcuts.js';
import { createEdit, DEFAULT_STYLE, evenSize, merge, withContent, withDefaults } from './edit.js';
import { loadLook, lookParts, resolvedLook, applyLook, lookFromEdit, saveLook, summarize } from './look.js';
import { ensureHome } from './home.js';
import { absolute, BUILTINS, bundle, forRender } from './styles.js';
import { burnsIn, isCjk, phraseProblem, toSrt, toVtt, withRows } from './narration.js';
import { timeMap } from './time-map.js';
import { CARDS, cardOf, finalCues, finalTiming, placeOf, placesOf, showsCard } from './cards.js';
import { LOOP_FORMATS, loopFileProblems, loopPlan } from './loop.js';
import { marksInFinal } from './marks.js';
import { maskWarnings } from './masks.js';
import { clickPlays, clickSoundProblems } from './click-sound.js';
import { heardInFinal, soundProblems, soundWarnings } from './sound.js';
import { deadTime } from './dead-time.js';
import { cameraReport, cameraWarnings } from './camera-report.js';
import { loadsDocument, popupDialogs } from './tabs.js';
import pkg from '../package.json' with { type: 'json' };

const SCHEMA_VERSION = 7;
/**
 * The resolution scale Capture draws a page at unless the Scenario chooses one. A larger one keeps zoomed
 * text sharper, but on an Apple M4 a page that moves all over kept only about 35 frames a second at 3,
 * where 2 keeps what headless capture gives, about 54.
 */
const CAPTURE_SCALE = 2;
/** The largest resolution scale: at 4 the same page kept only about 20 frames a second. */
const MAX_SCALE = 3;
/**
 * Scenario config: capture settings, validated, plus styling that seeds each Take's Edit, which is not
 * (ADR 0005). A Scenario opens a start page (`url`) or starts Apps (`app`: one App, a `.app` path or
 * bundle id with its arguments, or a list of them sharing one Desktop), never both (ADR 0009). A page
 * without a `viewport` is captured at 1440×900; for Apps, the Scenario's `viewport` sets the Desktop's
 * size in points, and otherwise Capture decides it from the screen (`desktopFor`, ADR 0013): a Look's
 * viewport, shrunk to fit with its proportions, or the usable area. An App with a `simulator`, the name or
 * UDID of a device, is an iOS App that runs there, alone, on the device's own screen (ADR 0026).
 */
const appSchema = z.object({ path: z.string().min(1), args: z.array(z.string()).default([]), simulator: z.string().min(1).optional() }).strict();
export const scenarioSchema = z.object({
  name: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  url: z.string().url().refine(s => /^https?:/.test(s), 'Capture requires HTTP(S)').optional(),
  app: z.union([appSchema, z.array(appSchema).min(1).refine(apps => !apps.some(app => app.simulator), 'An App in the Simulator is recorded alone: name one App, not a list')]).optional(),
  viewport: z.object({ width: evenSize, height: evenSize }).optional(),
  capture: z.object({ fps: z.union([z.literal(30), z.literal(60)]).default(60), resolutionScale: z.number().int().min(1).max(MAX_SCALE).default(CAPTURE_SCALE) }).default({}),
  director: z.object({ speed: z.number().positive().default(1), seed: z.number().int().default(1) }).strict().default({}),
  look: z.string().min(1).optional(),
}).passthrough().refine(config => !config.url !== !config.app, { message: 'A Scenario names exactly one of url or app', path: ['url'] })
  .transform(config => config.url && !config.viewport ? { ...config, viewport: { width: 1440, height: 900 } } : config);
/**
 * A Narration file: Lines in one language, each with its text, its audio (relative to the file) and
 * optionally word timings from the speech tool, the Phrases its Subtitle rows break between, and a
 * start: on the Start card (`startCard`, seconds after the Final starts), in the Take (`start`, Source
 * seconds) or on the End card (`endCard`, seconds after it appears).
 * Any duration it states is ignored: CueTake measures each Line from its audio.
 */
export const narrationSchema = z.object({
  language: z.string().min(2),
  lines: z.array(z.object({
    id: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/, 'Use a short Line id of letters, digits, dots, dashes and underscores'),
    text: z.string().min(1),
    audio: z.string().min(1),
    startCard: z.number().min(0).optional(),
    start: z.number().min(0).optional(),
    endCard: z.number().min(0).optional(),
    words: z.array(z.object({ text: z.string(), start: z.number().min(0), end: z.number().min(0) }).refine(word => word.end >= word.start, 'A word ends before it starts')).optional(),
    phrases: z.array(z.string()).optional(),
  }).superRefine((line, context) => {
    const problem = line.phrases && phraseProblem(line);
    if (problem) context.addIssue({ code: 'custom', path: ['phrases'], message: problem });
    if (placesOf(line).length > 1) context.addIssue({ code: 'custom', path: ['start'], message: 'A Line starts on the Start card (startCard), in the Take (start) or on the End card (endCard): give one' });
  })).min(1).refine(lines => new Set(lines.map(line => line.id)).size === lines.length, 'Line ids must be unique'),
});
const SUBTITLE_FILES = [['subtitles.srt', toSrt], ['subtitles.vtt', toVtt]];
const writeJson = (path, data) => fs.writeFile(path, JSON.stringify(data, null, 2) + '\n');
const readJson = async path => JSON.parse(await fs.readFile(path, 'utf8'));
const readIfPresent = path => readJson(path).catch(error => { if (error.code === 'ENOENT') return null; throw error; });

/**
 * Copies a Narration file and its audio into the Take's narration/ folder, replacing any earlier one,
 * and measures each Line. The audio is renamed after its Line.
 */
async function intoTakeNarration(file, dir) {
  const path = resolve(file), parsed = narrationSchema.safeParse(await readJson(path));
  if (!parsed.success) throw new Error(`${path} is not a Narration file: ${parsed.error.issues.map(issue => `${issue.path.join('.') || 'file'}: ${issue.message}`).join('; ')}`);
  // Read everything first: the file may already be the Take's own.
  const lines = await Promise.all(parsed.data.lines.map(async line => {
    const from = resolve(dirname(path), line.audio);
    const bytes = await fs.readFile(from).catch(error => { throw error.code === 'ENOENT' ? new Error(`Line '${line.id}': no audio at ${from}`) : error; });
    return { line: { ...line, audio: line.id + extname(from).toLowerCase() }, bytes };
  }));
  const folder = join(dir, 'narration');
  await fs.rm(folder, { recursive: true, force: true });
  await fs.mkdir(folder, { recursive: true });
  for (const { line, bytes } of lines) await fs.writeFile(join(folder, line.audio), bytes);
  const narration = { language: parsed.data.language, lines: lines.map(({ line }) => line) };
  await writeJson(join(folder, 'narration.json'), narration);
  return { narration, durations: await measureLines(narration.lines.map(line => ({ id: line.id, path: join(folder, line.audio) }))) };
}

/**
 * The Edit with a Line added for each Narration Line that has a `start`, or a `startCard` or `endCard` once
 * the Edit shows that card, and is not placed yet: the Start card's Lines first, then the Take's, then the End
 * card's, each in the order they start. Also names the Lines left unplaced, and those `waiting` for a card,
 * by card: its words and logo are written into the Edit after recording, so a new Take shows none yet.
 */
export function placeLines(edit, narration) {
  const placed = new Set(edit.narration.lines.map(line => line.id)), fresh = narration.lines.filter(line => !placed.has(line.id));
  const placeable = line => line.start !== undefined || (cardOf(line) !== null && showsCard(edit[cardOf(line)]));
  const added = fresh.filter(placeable).map(line => ({ id: line.id, ...placeOf(line) }));
  // The Start card's Lines, then the Take's, then the End card's.
  const order = line => { const [[key, at]] = Object.entries(placeOf(line)); return [{ startCard: 0, start: 1, endCard: 2 }[key], at]; };
  const lines = [...edit.narration.lines, ...added].sort((a, b) => order(a)[0] - order(b)[0] || order(a)[1] - order(b)[1]);
  const waiting = Object.fromEntries(Object.keys(CARDS).map(key => [key, fresh.filter(line => !placeable(line) && cardOf(line) === key).map(line => line.id)]).filter(([, ids]) => ids.length));
  return {
    edit: { ...edit, narration: { ...edit.narration, lines } },
    unplaced: fresh.filter(line => line.start === undefined && cardOf(line) === null).map(line => line.id),
    waiting,
  };
}

/** What `record` and `narrate import` report of the Lines `waiting` for each card (placeLines): nothing when none wait. */
const waitingForCards = (waiting, dir) => Object.fromEntries(Object.entries(waiting).map(([key, lines]) => [key, { lines, note: `These Lines speak on the ${CARDS[key]}, which the Edit does not show yet: write its words or logo into ${key} in edit.json, then run cuetake narrate import ${dir} <narration.json> to place them` }]));

/**
 * The Edit's Lines joined with the Narration's text, audio and word timings, as Render takes them.
 * A Line the Narration does not voice stops the Render.
 */
function voicedLines(edit, narration, dir) {
  const byId = new Map(narration.lines.map(line => [line.id, line]));
  return edit.narration.lines.map(line => {
    const voiced = byId.get(line.id);
    if (!voiced) throw new Error(`Line '${line.id}' has no audio in the Take's Narration; import one with cuetake narrate import ${dir} <narration.json>`);
    return { ...line, text: voiced.text, words: voiced.words, phrases: voiced.phrases, path: join(dir, 'narration', voiced.audio) };
  });
}

/**
 * The resolution scale Capture uses: the one the Scenario chose, else CAPTURE_SCALE, or 1 when doctor found
 * Chromium drawing without a GPU, where a larger scale starves a busy page of frames.
 */
export function captureScale(chosen, gpu) {
  if (chosen !== undefined) return { resolutionScale: chosen, lowered: false };
  return gpu?.accelerated === false ? { resolutionScale: 1, lowered: true } : { resolutionScale: CAPTURE_SCALE, lowered: false };
}

/** The short side of a Final composed where Chromium draws without a GPU, in output pixels. */
const UNACCELERATED_SHORT_SIDE = 1080;
/**
 * The Final's size for the first Edit: `config.output` (the Scenario's over its Look's) over the default.
 * Where Chromium draws without a GPU, Render composes on the CPU, several times slower at 4K, and the
 * Source is most often captured at resolutionScale 1 (captureScale), so a larger Final adds little of
 * the page: unless the
 * Scenario itself (`own`) names a width or height, a short side over 1080 comes down to 1080, keeping
 * the proportions.
 */
export function finalOutput(config, own, gpu) {
  const output = { ...DEFAULT_STYLE.output, ...config.output }, { width, height } = output;
  const chosen = own?.output?.width !== undefined || own?.output?.height !== undefined;
  if (chosen || gpu?.accelerated !== false || Math.min(width, height) <= UNACCELERATED_SHORT_SIDE) return { width, height, lowered: false };
  return { ...outputSize(atShortSide({ output }, UNACCELERATED_SHORT_SIDE)), lowered: true };
}

/** Seconds the page's clock may differ from the Director's when both time one key press. */
const CLOCK_SLACK_S = 0.05;

/**
 * The Timeline from `take` (its url, viewport and scale), what Capture observed in each Tab (`observed`,
 * the probe's by Tab id), what the Director noted and what the recorder saw: every input and page load carries the Tab it happened in,
 * in that Tab's CSS pixels, and `front` events note which Tab is in front from when. `tabTitle` events
 * note each Tab's title and favicon (an index of `favicons`, its data URLs) as its page changed them, and
 * `switch` events each switch the Director glided to the tab strip for (ADR 0018). Each click and drag
 * the Director glided to has `setOff`, when the Cursor set off for it, and `reached`, when it came to rest
 * there (ADR 0019). Each element a
 * Scenario masked is in `elements`, with its boxes over time, and each mask is a `mask` event. Each
 * `d.wait` and `d.at` is a `hold` event, a Hold the Scenario chose.
 */
export function timelineOf(take, stopped, observed, notes, startedAtMs) {
  const t = ms => Math.round(ms - startedAtMs) / 1000, inTab = (list, tab) => list.map(item => ({ ...item, tab }));
  const pointer = [...[...observed].flatMap(([tab, seen]) => seen.pointer.map(sample => [...sample, tab])), ...notes.pointer.map(([ms, x, y, tab]) => [t(ms), x, y, tab])];
  const shapes = [...observed.values()].flatMap(seen => seen.shapes).sort((a, b) => a[0] - b[0]);
  const frameInput = { turned: [...observed.values()].flatMap(seen => seen.turned).sort((a, b) => a - b), unplaced: [...observed.values()].flatMap(seen => seen.unplaced).sort((a, b) => a - b) };
  // Each element a mask follows, with the boxes the probe in its Tab saw it at.
  const elements = (notes.elements ?? []).map(element => ({ ...element, boxes: observed.get(element.tab)?.watched?.find(watched => watched.id === element.id)?.boxes ?? [] }));
  // The Select All d.type pressed to replace a field's text is typing, not a Shortcut. The page timed it by its own clock.
  const selectedAll = event => event.type === 'shortcut' && isSelectAll(event.keys)
    && (notes.replaced ?? []).some(({ t, end, tab }) => tab === event.tab && event.t >= t - CLOCK_SLACK_S && event.t <= end + CLOCK_SLACK_S);
  // The typing after such a Select All starts at it, within the second that joins keys into one typing burst (probe.js).
  const fromSelectAll = events => {
    const selects = events.filter(selectedAll);
    return events.filter(event => !selectedAll(event)).map(event => {
      if (event.type !== 'type') return event;
      const select = selects.findLast(s => s.tab === event.tab && s.t <= event.t && event.t - s.t <= 1);
      return select && !events.some(other => other.type === 'type' && other.tab === event.tab && other.t >= select.t && other.t < event.t) ? { ...event, t: select.t } : event;
    });
  };
  // A Shortcut d.press pressed with a name carries it. The page timed the key by its own clock.
  const nameOf = event => event.type === 'shortcut'
    && (notes.named ?? []).find(({ t, end, tab }) => tab === event.tab && event.t >= t - CLOCK_SLACK_S && event.t <= end + CLOCK_SLACK_S)?.name;
  const named = event => { const name = nameOf(event); return name ? { ...event, name } : event; };
  // Each Tab's title and favicon as its page changed them; each favicon, a data URL, is kept once and named by its index.
  const favicons = [];
  const faviconOf = url => {
    if (!url) return null;
    if (!favicons.includes(url)) favicons.push(url);
    return favicons.indexOf(url);
  };
  const titles = stopped.tabs.flatMap(tab => (tab.titles ?? []).map(({ t, title, favicon }) => ({ type: 'tabTitle', t, tab: tab.id, title, favicon: faviconOf(favicon) })));
  return {
    schemaVersion: SCHEMA_VERSION, ...take, duration: stopped.durationSeconds,
    tabs: stopped.tabs.map(({ id, opener, opened, closed, viewport, url, start }) => ({ id, opener, opened, closed, viewport, url, start })),
    pointer: pointer.sort((a, b) => a[0] - b[0]), shapes, ...(favicons.length && { favicons }), ...((frameInput.turned.length || frameInput.unplaced.length) && { frameInput }), ...(elements.length && { elements }),
    events: [
      ...setOff(fromSelectAll([...observed].flatMap(([tab, seen]) => inTab(seen.events, tab))).map(named), notes.aims ?? []),
      ...(notes.aims ?? []).filter(aim => aim.type === 'glide'),
      ...notes.focus.map(f => ({ type: 'focus', ...f })), ...notes.said.map(line => ({ type: 'say', ...line })), ...notes.forwarded.map(span => ({ type: 'fastForward', ...span })), ...(notes.masks ?? []).map(mask => ({ type: 'mask', ...mask })),
      ...(notes.scrolls ?? []).map(span => ({ type: 'scroll', ...span })), ...(notes.hidden ?? []).map(span => ({ type: 'cursorHidden', ...span })),
      ...(notes.heard ?? []).map(span => ({ type: 'soundHeard', ...span })), ...(notes.held ?? []).map(span => ({ type: 'hold', ...span })), ...(notes.marks ?? []).map(mark => ({ type: 'mark', ...mark })),
      ...stopped.tabs.flatMap(tab => inTab(tab.navigations.map(load => ({ type: 'navigate', ...load })), tab.id)),
      ...stopped.fronts.filter(front => front.t > 0).map(front => ({ type: 'front', ...front })),
      ...popupDialogs(stopped.tabs, stopped.fronts.filter(front => front.t > 0), take.viewport),
      ...titles, ...(notes.switches ?? []).map(glide => ({ type: 'switch', ...glide })),
    ].sort((a, b) => a.t - b.t),
  };
}

/** How far apart the Director's clock and a page's may place one press, in seconds, for the Director's click or drag to find the page's. */
const PRESS_MATCH_S = 0.5;

/**
 * The probe's `events` with `setOff` and `reached` on each click and drag the Director glided to: when
 * the Cursor set off for it and came to rest there, as the Director noted them (`aims`, with its press at
 * `t` by the Director's clock), on the click or drag in that Tab whose press the page timed nearest to it.
 */
function setOff(events, aims) {
  const pressed = events.filter(event => event.type === 'click' || event.type === 'drag'), found = new Map();
  for (const aim of aims.filter(aim => aim.setOff !== undefined && aim.type !== 'glide')) {
    const match = pressed.filter(event => event.tab === aim.tab && !found.has(event) && Math.abs(event.t - aim.t) <= PRESS_MATCH_S)
      .toSorted((a, b) => Math.abs(a.t - aim.t) - Math.abs(b.t - aim.t))[0];
    if (match) found.set(match, { setOff: aim.setOff, reached: aim.reached });
  }
  return events.map(event => found.has(event) ? { ...event, ...found.get(event) } : event);
}

/** The Apps a Scenario starts, as a list: `config.app` names one or several. */
export const appsOf = config => [config.app].flat().filter(Boolean);
/** Whether a Scenario records an iOS App in the Simulator (ADR 0026). */
const inSimulator = config => Boolean(config.app?.simulator);

/**
 * The Timeline of a Take of Apps (ADR 0009) from `take` (the Apps, the Desktop's size in points as the
 * viewport, and its scale), what the helper saw (`stopped`: the duration, the Apps' windows over time,
 * the system cursor's shapes, each element the App focused, as `focused` events the camera follows, each
 * element the Apps created or whose value or size changed, `changed`, and the frames of each masked
 * element, `watched`) and what the Director noted: its pointer path and
 * input, since the App shows none of its own, focus targets, Lines, fast-forwards, Holds (`hold`), masks, scrolls, where the Cursor is hidden and where the Apps are heard, the Dialogs and menus its windows show (desktop.js windowOpenings), and what each action changed (changes.js appChangeEvents). Input the Director did not make never enters it. The Take has one
 * Tab, its Desktop; positions are Desktop points. An App in the Simulator fills its screen and has no
 * windows, so Render draws its Source whole, as a page's.
 */
export function desktopTimelineOf({ apps, viewport, scale }, stopped, notes) {
  // Each element a mask follows, with the boxes the helper read it at.
  const elements = (notes.elements ?? []).map(element => ({ ...element, boxes: stopped.watched?.find(watched => watched.id === element.id)?.boxes ?? [] }));
  const openings = windowOpenings(stopped.windows, notes.events);
  return {
    schemaVersion: SCHEMA_VERSION, apps, viewport, scale, duration: stopped.duration,
    tabs: [{ id: 0, opener: null, opened: 0, closed: null, viewport, start: 0 }],
    pointer: notes.pointer.map(([t, x, y]) => [t, x, y, 0]), shapes: stopped.shapes ?? [], windows: stopped.windows, ...(elements.length && { elements }),
    events: [
      ...notes.focus.map(f => ({ type: 'focus', ...f })), ...notes.said.map(line => ({ type: 'say', ...line })), ...notes.forwarded.map(span => ({ type: 'fastForward', ...span })),
      ...notes.events.map(event => ({ ...event, tab: 0 })), ...(stopped.focused ?? []).map(f => ({ type: 'focused', ...f, tab: 0 })),
      ...(notes.masks ?? []).map(mask => ({ type: 'mask', ...mask })), ...(notes.scrolls ?? []).map(span => ({ type: 'scroll', ...span })),
      ...(notes.hidden ?? []).map(span => ({ type: 'cursorHidden', ...span })), ...(notes.heard ?? []).map(span => ({ type: 'soundHeard', ...span })),
      ...(notes.held ?? []).map(span => ({ type: 'hold', ...span })), ...(notes.marks ?? []).map(mark => ({ type: 'mark', ...mark })),
      ...[...openings, ...appChangeEvents(stopped.changed, notes.events, { openings, elements, view: viewport })].map(event => ({ ...event, tab: 0 })),
    ].sort((a, b) => a.t - b.t),
  };
}

const exists = path => fs.access(path).then(() => true, () => false);

/** The Source of each of a Take's Tabs, by Tab id; one that is missing stops here, before any Render. */
async function sourcesOf(dir, timeline) {
  const sources = Object.fromEntries(timeline.tabs.map(tab => [tab.id, join(dir, `source-${tab.id}.mp4`)]));
  for (const path of Object.values(sources)) if (!await exists(path)) throw new Error(`${path} is missing, and only Capture writes it: record the Scenario again with cuetake record`);
  return sources;
}

/** The Take's Final; without one, the error says what writes it: Render, or a new Take when Capture never finished. */
export async function finalOf(directory) {
  const dir = resolve(directory), final = join(dir, 'final.mp4');
  if (await exists(final)) return final;
  throw new Error(`${final} is missing: ${await exists(join(dir, 'edit.json')) ? `write it with cuetake render ${dir}` : 'the folder holds no finished Capture to render, so record the Scenario with cuetake record'}`);
}

/**
 * Refuses what does not apply to an App: an Auth profile, since the App runs with the user's own login
 * and data; a resolution scale, since the Desktop takes its display's (ADR 0009); and, in the Simulator,
 * the Scenario's `own` viewport, since the device has its screen.
 */
function refuseForApp(given, options, own) {
  if (options.authProfile) throw new Error('--auth-profile is for web pages: an App runs with the login and data it already has');
  if (given.capture?.resolutionScale !== undefined) throw new Error('capture.resolutionScale does not apply to an App: the Desktop records at the scale of the display it sits on');
  if (options.headed) throw new Error('--headed is for web pages: an App always shows on the screen');
  if (inSimulator(given) && own?.viewport) throw new Error('viewport does not apply to an App in the Simulator: it records the whole screen of the device app.simulator names; name another device for another size');
}

/**
 * Captures a start page: the Tabs' Sources, capture.json and poster.png in `dir`; returns the Timeline,
 * the Director's notes, the evidence, and the hosts whose human check the user passed (`checked`).
 *
 * A human check that holds back a page of a Tab, before or while it records, stops the attempt at once:
 * what it recorded is discarded, the page opens in a headed window for the user to pass the check
 * (recorder.js passCheck), and the Take is recorded again from the start in that headed browser, with
 * the cookies the check left, so nothing of the check reaches the Take. The check's clearance holds only
 * for the browser that earned it, so the Take is recorded headed from then on. A host that asks again
 * once passed stops the Take.
 */
async function capturePage(scenario, config, dir, { authState, headed, voiced }) {
  try {
    return await pastChecks(config, { authState, headed, note: text => console.error(text), again: 'the Take is then recorded again from the start, with the window showing' }, async (attempt, again) => {
      if (again) for (const name of await fs.readdir(dir)) if (/^recording-.*\.mp4$/.test(name)) await fs.rm(join(dir, name), { force: true });
      return captureOnce(scenario, config, dir, { ...attempt, voiced });
    });
  } catch (error) {
    if (await cleanup()) error.message += '\nThe browser dropped its connection to CueTake, as Chromium does when one message to it passes 100 MiB: a response that route.fulfill answers with a body over about 74 MiB does. Let such a request reach its server, or serve the file from a local server, rather than fulfill it.';
    throw error;
  } finally { await cleanup(); }
}

/**
 * Runs `attempt({ authState, headed, onCheck }, again)`, which opens the page and calls `onCheck(url)` when a
 * human check holds it back, until no check does; between attempts the user passes the check in a window,
 * as `note` tells them, with what happens `again`. Resolves with what the attempt returned, with the hosts `checked`.
 */
export async function pastChecks(config, { authState, headed, note, again }, attempt) {
  const checked = [];
  for (let state = authState; ;) {
    let held = null, result;
    try {
      result = await attempt({ authState: state, headed: headed || checked.length > 0, onCheck: url => { held ??= url; cleanup(); } }, checked.length > 0);
    } catch (error) {
      if (!held) throw error;
    }
    if (!held) return { ...result, checked };
    const host = new URL(held).host;
    if (checked.includes(host)) throw new Error(`${host} asked for its human check again after it was passed; Capture cannot record past it`);
    await cleanup();
    note(`${host} holds the page behind a human check (Cloudflare). Pass it in the browser window that opened; ${again}. Closing the window stops it.`);
    state = await passCheck(held, { storageState: state, viewport: config.viewport, resolutionScale: config.capture.resolutionScale });
    checked.push(host);
  }
}

/**
 * Keeps what `page` showed when the Scenario failed with `error`, as failure.png and its accessibility tree
 * in failure.txt in the Take, and names them in the error, so the next try starts from what was there. A
 * page that has closed shows nothing.
 */
async function noteFailure(error, page, dir) {
  const picture = join(dir, 'failure.png'), tree = join(dir, 'failure.txt');
  try {
    await fs.writeFile(tree, `${await pageTree(page)}\n`);
    await page.screenshot({ path: picture, scale: 'css', timeout: 10_000 });
  } catch { return; }
  if (error instanceof Error) error.message += `\nThe page as it was then: ${picture}, and its elements: ${tree}. Before recording again, run cuetake rehearse on the Scenario: it stops at the same step with the page held, to try steps on.`;
}

/** One attempt of capturePage, which `onCheck(url)` hears of a human check from. */
async function captureOnce(scenario, config, dir, { authState, headed, voiced, onCheck }) {
  // The camera, Tabs, frame and output as the first Edit will hold them (createEdit), and the chrome as
  // Render will draw it, so the Director paces the actions for that camera.
  const edit = withDefaults({ camera: config.camera, tabs: config.tabs, frame: config.frame, output: config.output });
  const chrome = await chromeHeight(edit, dir, config.viewport.width);
  const session = await startRecording(config.url, {
    ...config.viewport, ...config.capture, outputDir: dir, deferCapture: true, storageState: authState, headed, onCheck,
  });
  const page = getRecordingPage(session.sessionId);
  /** Runs a function of the Scenario; when it fails, notes the page `front()` as it stands. */
  const played = (fn, front) => (async () => fn())().catch(async error => { await noteFailure(error, front(), dir); throw error; });
  await played(() => scenario.prepare?.(page), () => page);
  await page.evaluate(() => document.fonts.ready);
  const capture = await beginCapture(session.sessionId);
  const startedAtMs = Date.parse(capture.startedAt);
  const notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [], elements: [], masks: [] };
  const ran = new AbortController();
  const director = createDirector(capture.tabs, { startedAt: startedAtMs, fps: config.capture.fps, voiced, ...config.director, signal: ran.signal, edit, chrome }, notes);
  const evidence = await played(() => scenario.run(director), () => capture.tabs.front.page).then(async evidence => { await director[FINISH](); return evidence; }).finally(() => ran.abort());
  const finishedAtMs = Date.now();
  await capture.tabs.started();
  await capture.tabs.front.page.screenshot({ path: join(dir, 'poster.png') });
  const observed = new Map();
  for (const tab of capture.tabs.list()) if (tab.recorded) observed.set(tab.id, await collectTimeline(tab.page, startedAtMs, finishedAtMs));
  const stopped = await stopRecording(session.sessionId);
  for (const tab of stopped.tabs) await fs.rename(tab.path, join(dir, `source-${tab.id}.mp4`));
  await writeJson(join(dir, 'capture.json'), { tabs: stopped.tabs.map(tab => ({ tab: tab.id, ...tab.stats })) });
  const timeline = timelineOf({ url: capture.url, viewport: config.viewport, scale: config.capture.resolutionScale }, stopped, observed, notes, startedAtMs);
  return { timeline, notes, evidence };
}

/**
 * Captures a Desktop of the Apps (ADR 0009), or an App on the screen of a Simulator's device (ADR 0026), through the helper: source-0.mp4, capture.json and
 * poster.png in `dir`. The Desktop records at its display's scale, which `config.capture` then holds,
 * and at the size Capture decided (ADR 0013), which the Timeline holds as its viewport; the config keeps
 * the viewport asked for, if any: the Scenario's own, or with `fit` the Look's, which the Desktop fits.
 * `prepare(page, { app })` gets the first App's first window, and every App by `app(name)`, before
 * Capture starts, to wait for what the demo needs and arrange the windows with `setFrame`.
 * Returns the Timeline, the Director's notes, the evidence, the Apps the user runs that it recorded, and whether it recorded their Sound.
 */
async function captureApp(scenario, config, dir, { voiced, useRunning, fit }) {
  const { fps } = config.capture, given = appsOf(config), touch = inSimulator(config);
  if (touch) process.stderr.write(`CueTake records ${given[0].path} on ${given[0].simulator} in the Simulator, which it boots if it must; the Mac stays free.\n`);
  else process.stderr.write(`CueTake ${useRunning ? 'records' : 'starts'} ${given.map(app => app.path).join(', ')}${useRunning ? ', as the user runs it where it is running' : ` and records ${given.length > 1 ? 'them' : 'it'}`}. Leave the Mac alone until the Take ends: the Scenario moves the real pointer and acts on the real ${given.length > 1 ? 'Apps' : 'App'} and their data.\n`);
  const files = { source: join(dir, 'source-0.mp4'), poster: join(dir, 'poster.png') };
  const desktop = touch ? await startSimulator({ app: given[0], fps, ...files, useRunning }) : await startDesktop({ apps: given, viewport: config.viewport, fit, fps, ...files, useRunning });
  try {
    config.capture.resolutionScale = desktop.ready.scale;
    const viewport = { width: desktop.ready.desktop.width, height: desktop.ready.desktop.height };
    // The camera, frame and output as the first Edit will hold them (createEdit), and the chrome as Render
    // will draw it, none unless the Scenario names one, so the Director paces its glides for that camera.
    const edit = withDefaults({ camera: config.camera, frame: { chrome: false, ...config.frame }, output: config.output });
    const chrome = await chromeHeight(edit, dir, viewport.width);
    const apps = given.map((app, i) => ({ ...app, name: desktop.ready.apps[i].name, bundle: desktop.ready.apps[i].bundle }));
    if (scenario.prepare) {
      const arranged = appLocators(desktop, apps, { arrange: true });
      await scenario.prepare(arranged.page('first'), { app: arranged.app });
    }
    // The pointer starts at the Desktop's top-left corner, where the Director's starts.
    await desktop.request({ move: { x: 0, y: 0 } });
    const startedAtMs = await desktop.start();
    const notes = { focus: [], wide: [], said: [], forwarded: [], pointer: [], events: [], elements: [], masks: [] };
    const ran = new AbortController();
    const director = createAppDirector({ startedAt: startedAtMs, fps, voiced, ...config.director, helper: desktop, apps, signal: ran.signal, edit, chrome, viewport, touch }, notes);
    const evidence = await scenario.run(director).then(async evidence => { await director[FINISH](); return evidence; }).finally(() => ran.abort());
    const stopped = await desktop.stop();
    const { width, height } = stopped.size;
    await writeJson(join(dir, 'capture.json'), { tabs: [{
      tab: 0, settings: { width, height, frameRate: fps }, audio: stopped.audio ?? null, ...(stopped.audioError && { audioError: stopped.audioError }), duration: stopped.duration, dropped: stopped.dropped, otherInput: stopped.otherInput ?? [],
      frames: stopped.frames.map(([t, scale]) => ({ timeMs: Math.round(t * 1e6) / 1000, scale })),
    }] });
    const timeline = desktopTimelineOf({ apps, viewport, scale: desktop.ready.scale }, stopped, notes);
    return { timeline, notes, evidence, running: desktop.ready.apps.filter(app => app.running).map(app => app.name), ...(desktop.ready.device && { device: desktop.ready.device }), sound: soundOf(desktop.ready, stopped) };
  } finally { await desktop.kill(); }
}

/**
 * Whether the helper recorded the Apps' Sound into the Desktop's Source, from its `ready` (`sound` false
 * where macOS cannot, before 14.2, with the `macOS` it runs, or the `device` of the Simulator's, which gives none) and `stopped` (`audio`, the Sound's format,
 * or null, and `audioError`, why it could not record it): { recorded, why, track }, `track` true when
 * the Source still has an audio track, silent where the helper could not record.
 */
function soundOf(ready, stopped) {
  if (ready.device) return { recorded: false, why: 'the Simulator gives none', track: false };
  if (ready.sound === false) return { recorded: false, why: `this Mac runs macOS ${ready.macOS}, and recording the Sound of Apps needs macOS 14.2 or later`, track: false };
  if (stopped.audioError || !stopped.audio) return { recorded: false, why: `the helper could not record it: ${stopped.audioError ?? 'it wrote no audio track'}`, track: Boolean(stopped.audio) };
  return { recorded: true };
}

/**
 * What `record` reports of the Apps after a Take, or null when there is nothing to report: those the
 * user runs that it recorded as they were (`running`), when the helper recorded no Sound of the Apps,
 * why (`sound`: soundOf), and each d.scroll that searched for its element, with its span in Source
 * seconds (`searched`, from the Director's `notes`).
 */
export function appReport({ running, sound, notes: noted }) {
  const notes = [], silent = sound?.recorded === false;
  const searched = (noted?.searches ?? []).map(({ call, t, end }) => ({ call, start: t, end }));
  if (running.length) notes.push(`${running.join(', ')} ${running.length > 1 ? 'were' : 'was'} recorded as the user runs ${running.length > 1 ? 'them' : 'it'}: CueTake left ${running.length > 1 ? 'them' : 'it'} running and put ${running.length > 1 ? 'their' : 'its'} windows back.`);
  if (silent) notes.push(`The Take recorded no Sound of the Apps, since ${sound.why}. ${sound.track
    ? 'Its Source holds silence instead, so a span in sound.heard plays nothing and verify warns that it is nearly silent; record again to try once more.'
    : 'The Final can hear none of it, and Render refuses a span in sound.heard.'}`);
  for (const { call, start, end } of searched) notes.push(`d.scroll(${call}) searched for its element from ${start.toFixed(2)} s to ${end.toFixed(2)} s of the Source, since the App had not exposed it; to scroll straight to it, add a d.scroll to an element near it first.`);
  if (!notes.length) return null;
  return { ...(running.length && { running }), ...(silent && { sound: false }), ...(searched.length && { searched }), note: notes.join(' ') };
}

const realPath = path => { try { return realpathSync(path); } catch { return path; } };

/**
 * Names the line of the Scenario at `scenarioPath` that `error` came from, the innermost one on its
 * stack, at the end of its message's first line, so a failed Take says which call failed. An error whose stack
 * does not pass through the Scenario, such as one from a timer it started, is left as it is.
 */
export function atScenario(error, scenarioPath) {
  if (!(error instanceof Error) || typeof error.stack !== 'string') return error;
  // Node names an imported module by its real path, with any symlink, such as macOS's /var, resolved.
  const files = [...new Set([resolve(scenarioPath), realPath(resolve(scenarioPath))])];
  const names = files.flatMap(file => [pathToFileURL(file).href, file]);
  for (const frame of error.stack.split('\n').filter(line => /^\s+at /.test(line))) {
    for (const name of names) {
      const line = frame.includes(`${name}:`) && /^:(\d+)/.exec(frame.slice(frame.indexOf(`${name}:`) + name.length))?.[1];
      if (line) { error.message = error.message.replace(/^[^\n]*/, first => `${first} (at ${scenarioPath}:${line})`); return error; }
    }
  }
  return error;
}

/**
 * The config a Scenario gives over a Look, before validation: every field the config names wins. The
 * Look's `viewport` sizes a page's viewport, or an App's Desktop, when the config names none, as a whole
 * (ADR 0013). The config's `title` is the Title's words, which sit in the Look's Title styling and never
 * replace it (edit.js withContent).
 */
export function scenarioOverLook(config, look) {
  const { viewport, styling } = lookParts(look);
  const { title, ...own } = config ?? {};
  const merged = merge({ ...styling, ...(viewport && !config?.viewport && { viewport }) }, own);
  return title === undefined && merged.title === undefined ? merged : { ...merged, title: withContent(merged.title, { html: title }) };
}

/**
 * The Look a Take is recorded with: the one `record --look` names (a file from where record runs), else
 * the Scenario's `look` (a file beside the Scenario), else none. A name is found as `look apply` finds it.
 */
export async function scenarioLook(config, scenarioPath, given) {
  if (given) return loadLook(given);
  if (config?.look === undefined) return null;
  if (typeof config.look !== 'string' || !config.look) throw new Error(`The Scenario's look names a saved Look or a .json file, not ${JSON.stringify(config.look)}`);
  return loadLook(config.look, dirname(resolve(scenarioPath))).catch(error => {
    const reason = error.code === 'ENOENT' ? `there is no file ${error.path}` : error.message;
    throw new Error(`The Scenario's look '${config.look}' cannot be used: ${reason}. Name a saved Look or a .json file beside the Scenario`);
  });
}

/**
 * Loads the Scenario at `scenarioPath` as Capture plays it: its module, the `look` it uses, its validated
 * `config` over that Look, the saved login (`authState`) and the machine's `gpu` check, with whether the
 * lack of a GPU `lowered` the resolution scale. Refuses what this machine cannot record.
 */
export async function openScenario(scenarioPath, options = {}) {
  const scenario = await import(pathToFileURL(resolve(scenarioPath)).href);
  // A Look sits under the Scenario. File refs resolve against the Look and the Scenario file, and the
  // files are copied into the Take.
  const look = await scenarioLook(scenario.config, scenarioPath, options.look);
  const given = scenarioOverLook(absolute(scenario.config, dirname(resolve(scenarioPath))), look && resolvedLook(look));
  const config = scenarioSchema.parse(given);
  if (config.app) refuseForApp(given, options, scenario.config);
  else if (options.useRunning) throw new Error('--use-running is for Apps: it records an App the user already runs, as it is');
  // The device's screen sets the size, whatever the Look was made for.
  if (inSimulator(config)) delete config.viewport;
  // A relative .app path names an App beside the Scenario.
  for (const app of appsOf(config)) if (app.path.includes('/')) app.path = resolve(dirname(resolve(scenarioPath)), app.path);
  const authState = options.authProfile ? await resolveAuthProfile(options.authProfile) : undefined;
  const ready = await doctor();
  if (!ready.ok) throw new Error(JSON.stringify(ready));
  const wanted = inSimulator(config) ? ready.simulator : ready.apps;
  if (config.app && !wanted?.ok) {
    const missing = wanted ? ready.checks.filter(check => !check.ok && (inSimulator(config) ? check.for !== 'Apps' || check.name === 'helper' : check.for !== 'iOS Apps')).map(check => `${check.name}: ${check.fix}`) : ['Recording an App needs macOS'];
    throw new Error(`This Mac cannot record an App yet. ${missing.join(' ')} Nothing was requested; run cuetake doctor after the change.`);
  }
  const gpu = ready.checks.find(check => check.name === 'gpu');
  const { resolutionScale, lowered } = config.app ? { resolutionScale: config.capture.resolutionScale, lowered: false } : captureScale(given.capture?.resolutionScale, gpu);
  config.capture.resolutionScale = resolutionScale;
  return { scenario, look, config, authState, gpu, lowered };
}

/** A Narration's Lines by id for a Rehearsal, which checks that each exists and holds the words waited for, and takes no time to say them. */
export async function rehearsedLines(file) {
  const { data, error } = narrationSchema.safeParse(await readJson(resolve(file)));
  if (error) throw new Error(`${resolve(file)} is not a Narration file: ${error.issues.map(issue => `${issue.path.join('.') || 'file'}: ${issue.message}`).join('; ')}`);
  return new Map(data.lines.map(line => [line.id, { ...line, duration: 0 }]));
}

/** New take directories are exclusive: reruns never overwrite a previous take. */
export async function recordScenario(scenarioPath, outputDir, options = {}) {
  const { scenario, look, config, authState, gpu, lowered } = await openScenario(scenarioPath, options);
  if (typeof scenario.run !== 'function') throw new Error('Scenario must export run(director)');
  const final = config.app ? { lowered: false } : finalOutput(config, scenario.config, gpu);
  if (final.lowered) config.output = { ...config.output, width: final.width, height: final.height };
  const dir = resolve(outputDir || join(await ensureHome(), 'takes', config.name, new Date().toISOString().replace(/[:.]/g, '-')));
  await fs.mkdir(resolve(dir, '..'), { recursive: true });
  await fs.mkdir(dir); // EEXIST is intentional, including for empty existing folders.
  let project = { schemaVersion: SCHEMA_VERSION, tool: 'CueTake', version: pkg.version, createdAt: new Date().toISOString(), status: 'recording', authenticated: Boolean(authState), ...(look && { look: look.name }), config };
  await writeJson(join(dir, 'project.json'), project);
  await fs.copyFile(resolve(scenarioPath), join(dir, 'scenario.mjs'));
  let unplaced = [], waiting = [], unvoiced = [], captured;
  try {
    // The Narration is voiced before Capture, so d.say can hold each Line for its audio (ADR 0006).
    const imported = options.narration ? await intoTakeNarration(options.narration, dir) : null;
    const voiced = imported && new Map(imported.narration.lines.map(line => [line.id, { ...line, duration: imported.durations[line.id] }]));
    captured = config.app ? await captureApp(scenario, config, dir, { voiced, useRunning: options.useRunning, fit: !scenario.config?.viewport }) : await capturePage(scenario, config, dir, { authState, headed: options.headed, voiced });
    const { timeline, notes: { focus, wide }, evidence } = captured;
    await writeJson(join(dir, 'timeline.json'), timeline);
    let edit = createEdit(config, timeline, focus, wide);
    if (imported) ({ edit, unplaced, waiting } = placeLines(edit, imported.narration));
    else unvoiced = edit.narration.lines.map(line => line.id);
    await writeJson(join(dir, 'edit.json'), await intoTake(edit, dir));
    project = { ...project, status: 'captured', duration: timeline.duration, evidence: evidence ?? null };
    await writeJson(join(dir, 'project.json'), project);
  } catch (error) {
    atScenario(error, scenarioPath);
    await writeJson(join(dir, 'project.json'), { ...project, status: 'failed', error: error.message });
    throw error;
  }
  await renderTake(dir);
  const verification = await verifyTake(dir);
  return { directory: dir, final: join(dir, 'final.mp4'), verification,
    ...(look && { look: { name: look.name, from: options.look ? '--look' : "the Scenario's look" } }),
    ...(lowered && { capture: { resolutionScale, note: `Chromium draws without a GPU here (${gpu.renderer}), so Capture used resolutionScale 1; set capture.resolutionScale to ${CAPTURE_SCALE} in the Scenario to override` } }),
    ...(config.app && { capture: { resolutionScale: config.capture.resolutionScale, ...(captured.device && { device: captured.device }), note: captured.device ? "The device's own screen, pixel for pixel" : 'The Desktop records at the scale of the display it sits on' } }),
    ...(captured.checked?.length && { checked: { hosts: captured.checked, note: 'A human check held back these hosts; the user passed it in a window and the Take was recorded again from the start, headed, without it' } }),
    ...(final.lowered && { output: { width: final.width, height: final.height, note: `Chromium draws without a GPU here, so the Final is ${final.width}×${final.height}, 1080 pixels on its short side, which Render composes several times faster; to raise it, set output in edit.json and run cuetake render, or name output in the Scenario` } }),
    ...(config.app && appReport(captured) && { app: appReport(captured) }),
    ...(unplaced.length && { unplaced: { lines: unplaced, note: 'These Lines were never said and have no start; add d.say, a start in edit.json, or a startCard or endCard to speak them on a card' } }),
    ...waitingForCards(waiting, dir),
    ...(unvoiced.length && { unvoiced: { lines: unvoiced, note: `These Lines have no audio yet; voice them and run cuetake narrate import ${dir} <narration.json>` } }) };
}

/**
 * Imports a Narration into a recorded Take, replacing its earlier one. Lines keep their place in the
 * Edit; a new Line is placed at its `start`, if the file gives one. Problems are reported here and
 * stop the next Render.
 */
export async function importNarration(directory, file) {
  const dir = resolve(directory);
  const { timeline, edit } = await loadTake(dir);
  const { narration, durations } = await intoTakeNarration(file, dir);
  const { edit: next, unplaced, waiting } = placeLines(edit, narration);
  await writeJson(join(dir, 'edit.json'), next);
  const lines = next.narration.lines.filter(line => line.id in durations).map(line => ({ ...line, duration: durations[line.id] }));
  const missing = next.narration.lines.filter(line => !(line.id in durations)).map(line => line.id);
  const timing = finalTiming({ fastForward: next.fastForward, duration: timeline.duration, fps: next.output.fps, startCard: next.startCard, endCard: next.endCard, lines });
  const problems = [...timing.problems, ...missing.map(id => `Line '${id}' is placed in edit.json but the Narration has no audio for it`)];
  return { narration: join(dir, 'narration', 'narration.json'), lines, unplaced, ...waitingForCards(waiting, dir), problems, next: `cuetake render ${dir}` };
}

/** The Edit with every file it names copied into the Take's styles/ folder, so the Take stands alone (ADR 0002). */
const intoTake = (edit, dir) => bundle(edit, dir, join(dir, 'styles'), 'styles/');

/** Reads a Take's project.json, Timeline and Edit, refusing Takes from an older schema. */
async function loadTake(dir) {
  const project = await readJson(join(dir, 'project.json'));
  if (project.schemaVersion !== SCHEMA_VERSION) throw new Error(`${dir} was recorded by an older CueTake (schema ${project.schemaVersion ?? 1}); record it again`);
  return {
    project, config: scenarioSchema.parse(project.config), timeline: await readJson(join(dir, 'timeline.json')),
    edit: withDefaults(await readJson(join(dir, 'edit.json'))), narration: await readIfPresent(join(dir, 'narration', 'narration.json')),
  };
}

/**
 * The Narration as Render takes it, its Lines broken into subtitle rows here so the render page and
 * verify use the same rows, or null for a Take without Lines or without a Narration yet (a
 * draft whose Lines `d.say` placed before any audio existed). Burned-in Chinese, Japanese or Korean
 * Subtitles drawn by the built-in need a font: macOS has PingFang SC; elsewhere the Edit or Look names one.
 */
function narrationForRender(edit, narration, dir) {
  if (!edit.narration.lines.length || !narration) return null;
  const lines = voicedLines(edit, narration, dir), { subtitles } = edit;
  const builtin = burnsIn(subtitles) && subtitles.draw === 'subtitles' && !subtitles.files?.font;
  if (builtin && process.platform !== 'darwin' && lines.some(line => isCjk(line.text, narration.language))) {
    throw new Error('Burned-in Subtitles in this language need a font outside macOS: add one to the Edit or Look as subtitles.files.font (a .woff2, .ttf or .otf file), or set subtitles.burn to false');
  }
  return { volume: edit.narration.volume, lines: withRows(lines, narration.language, edit, BUILTINS.subtitles.params.fontSize) };
}

/**
 * Writes preview.png: the Take's current Edit beside each Look (names or JSON files), composed with a
 * 1080-pixel short side in each output's own proportions. `at` is seconds of the Final; without it the
 * Preview shows the last moment with the camera wide.
 */
export async function previewTake(directory, refs = [], { at } = {}) {
  const dir = resolve(directory);
  const { config, timeline, edit, narration } = await loadTake(dir);
  // The render page refuses an `at` past the Final, whose cards it measures by their Lines.
  if (at !== undefined && !(at >= 0)) throw new Error('--at must be 0 or more seconds of the Final');
  const host = config.url && new URL(config.url).host;
  const looks = await Promise.all(refs.map(ref => loadLook(ref)));
  const tiles = [{ name: 'current', edit }, ...looks.map(look => ({ name: look.name, edit: applyLook(edit, resolvedLook(look), host) }))];
  // Each tile's own Narration, so its rows follow that tile's output and subtitles.
  const files = {}, shown = tiles.map(({ name, edit }) => ({ name, edit: forRender(atShortSide(edit, 1080), dir, files).edit, narration: narrationForRender(edit, narration, dir) }));
  const png = await composePreview({ sources: await sourcesOf(dir, timeline), timeline, at, tiles: shown, files });
  const preview = join(dir, 'preview.png');
  await fs.writeFile(preview, png);
  return { preview, at: at ?? 'end, camera wide', tiles: tiles.map(({ name, edit }) => ({ name, summary: summarize(lookFromEdit(edit)) })) };
}

/** Adopts a Look into the Take's edit.json; the Final changes only after the next Render. */
export async function applyLookToTake(ref, directory) {
  const dir = resolve(directory);
  const { config, edit } = await loadTake(dir);
  const look = await loadLook(ref);
  const next = await intoTake(applyLook(edit, resolvedLook(look), config.url && new URL(config.url).host), dir);
  await writeJson(join(dir, 'edit.json'), next);
  return { look: look.name, edit: join(dir, 'edit.json'), summary: summarize(lookFromEdit(next)), next: `cuetake render ${dir}` };
}

/**
 * Saves the Take's styling as a Look in the Home, or the user Home when `global`. A Take of a page adds
 * the viewport it was captured at, so the Look records the next page as this one; a Desktop is no viewport.
 */
export async function saveLookFromTake(name, directory, options) {
  const dir = resolve(directory), { config, timeline, edit } = await loadTake(dir);
  return saveLook(name, { ...lookFromEdit(edit), ...(config.url && { viewport: timeline.viewport }) }, { ...options, from: dir });
}

/** Writes subtitles.srt and subtitles.vtt for the cues Render drew from, or removes them for a Take without Lines. */
async function writeSubtitles(dir, cues) {
  for (const [name, format] of SUBTITLE_FILES) {
    if (cues) await fs.writeFile(join(dir, name), format(cues)); else await fs.rm(join(dir, name), { force: true });
  }
}

/** The Loop the Take's Edit asks for (loop.js loopPlan), or null; one CueTake cannot write stops here, before any Render. */
function plannedLoop(edit, duration) {
  const plan = loopPlan({ loop: edit.loop, map: timeMap(edit.fastForward, duration), output: outputSize(edit) });
  if (plan?.problems.length) throw new Error(`The Loop cannot be written: ${plan.problems.join('; ')}`);
  return plan;
}

/** Where a file of the Take is written first, so the last complete one stays if writing fails: `final.mp4` to `final.pending.mp4`. */
const pendingPath = (dir, file) => join(dir, file.replace(/(\.\w+)$/, '.pending$1'));

export async function renderTake(directory) {
  const dir = resolve(directory);
  const { project, timeline, edit, narration } = await loadTake(dir);
  const spoken = narrationForRender(edit, narration, dir), plan = plannedLoop(edit, timeline.duration), sources = await sourcesOf(dir, timeline);
  // The Final and each Loop file go to temporary names, and take their own only once all are written, so a
  // failure keeps the last complete Render whole, its files and render.json together.
  const pending = [{ file: 'final.mp4', path: pendingPath(dir, 'final.mp4') }, ...(plan?.outputs ?? []).map(({ file }) => ({ file, path: pendingPath(dir, file) }))];
  try {
    const render = await renderFinal({ sources, finalPath: pending[0].path, timeline, ...forRender(edit, dir), narration: spoken });
    const written = plan ? await renderLoop({ sources, timeline, ...forRender(edit, dir), plan, paths: Object.fromEntries(plan.outputs.map(({ format, file }) => [format, pendingPath(dir, file)])) }) : [];
    for (const { file, path } of pending) await fs.rename(path, join(dir, file));
    // A Loop, or a format of one, the Edit no longer asks for is removed.
    const kept = new Set(pending.map(({ file }) => file));
    await Promise.all(Object.values(LOOP_FORMATS).filter(({ file }) => !kept.has(file)).map(({ file }) => fs.rm(join(dir, file), { force: true })));
    await writeSubtitles(dir, render.subtitles?.map(({ frames, ...cue }) => cue) ?? null);
    // The Loop leaves the Start card out, so its span moves by it in Final seconds, as verify's does by the Take's start.
    const opening = render.startCard?.end ?? 0, loop = plan && { start: opening + plan.start, end: opening + plan.end, back: plan.back, files: written.map(({ path, ...report }) => report) };
    await writeJson(join(dir, 'render.json'), { ...render, ...(loop && { loop }) });
    await fs.rm(join(dir, 'verification.json'), { force: true });
    await writeJson(join(dir, 'project.json'), { ...project, status: 'rendered' });
  } catch (error) { await Promise.all(pending.map(({ path }) => fs.rm(path, { force: true }))); throw error; }
  return join(dir, 'final.mp4');
}

/**
 * What stops the Final from playing what the Edit has it play aloud (`plays`, such as 'places Lines'):
 * no audio track, one that does not decode, or one not as long as the video.
 */
function audioProblems(media, plays) {
  if (!media.audio) return [`no audio track, though the Edit ${plays}`];
  return [
    media.audio.error && `the audio track does not decode: ${media.audio.error}`,
    Math.abs(media.audio.duration - media.duration) > 0.1 && `audio lasts ${media.audio.duration.toFixed(3)} s, video ${media.duration.toFixed(3)} s`,
  ].filter(Boolean);
}

/**
 * What stops the Final from playing the Narration as placed: a missing or undecodable audio track or
 * Line, Lines that do not fit (`timing`, cards.js finalTiming, its Lines in Final time), subtitle files
 * that do not match the Lines, and burned-in Subtitles Render did not draw for a Line.
 */
async function narrationProblems(dir, edit, media, timing) {
  const problems = audioProblems(media, 'places Lines'), fps = edit.output.fps;
  if (!media.audio) return problems;
  for (const line of media.lines) if (line.error) problems.push(line.error);
  if (problems.length) return problems;
  problems.push(...timing.problems);
  if (problems.length) return problems;
  const cues = finalCues(timing.lines, edit.subtitles, timing);
  for (const [name, format] of SUBTITLE_FILES) {
    const text = await fs.readFile(join(dir, name), 'utf8').catch(() => null);
    if (text !== format(cues)) problems.push(`${name} ${text === null ? 'is missing' : 'does not match the Lines'}; render again`);
  }
  if (burnsIn(edit.subtitles)) {
    const drawn = (await readIfPresent(join(dir, 'render.json')))?.subtitles ?? [];
    for (const line of timing.lines) {
      const own = drawn.filter(cue => cue.id === line.id);
      if (!own.length || own.some(cue => !cue.frames || cue.frames[0] > Math.ceil(cue.start * fps) + 1 || cue.frames[1] < Math.floor(cue.end * fps) - 2)) problems.push(`Subtitles for Line '${line.id}' were not drawn while it is spoken`);
    }
  }
  return problems;
}

/**
 * A Source's frames per second of its `duration`, and for a Tab's Source the frames its encoder dropped
 * (`droppedFrames`) and those that reached it while it was behind (`behindFrames`); an App's helper counts
 * only how many it dropped.
 */
export function summarizeFrames({ frames, droppedFrames, behindFrames, duration }) {
  const intervals = frames.slice(1).map((f, i) => f.timeMs - frames[i].timeMs);
  const sorted = intervals.toSorted((a, b) => a - b);
  const inSecond = (times, second) => times.filter(ms => ms >= second * 1000 && ms < (second + 1) * 1000).length;
  const perSecond = Array.from({ length: Math.ceil(duration) }, (_, second) => ({ second, frames: inSecond(frames.map(f => f.timeMs), second), ...(droppedFrames && { dropped: inSecond(droppedFrames, second), behind: inSecond(behindFrames, second) }) }));
  return {
    frames: frames.length, ...(droppedFrames && { dropped: droppedFrames.length, behind: behindFrames.length }), medianIntervalMs: sorted[Math.floor(sorted.length / 2)] ?? null, maxIntervalMs: sorted.at(-1) ?? null, perSecond,
    note: 'A Source is variable frame rate: a page sends a frame only when it changes, so a still page has few. The Final is constant frame rate without motion interpolation.',
  };
}

/** Animation frames per second below which the page in a Final visibly jumps. */
const SLOW_PAGE_FRAMES = 20;

/** The share of the capture frame rate below which a second of a page that changes visibly jumps. */
const KEPT_SHARE = 3 / 4;
/**
 * Frames a second below which a page that changes visibly jumps at MAX_SCALE: a Scenario chooses it for
 * sharp text over smooth motion, and no encoder in Chromium holds 60 there on a page that moves all over.
 */
const SHARP_KEPT = 30;

/** What to do when Capture fell behind at resolution `scale`, which `atOne` says at scale 1. */
const lowerScale = (scale, atOne) => scale > 1 ? `Record again with capture: { resolutionScale: ${scale - 1} } in the Scenario, or close other work` : atOne;

/**
 * Warns when Capture fell behind, so the page in the Final jumps while the Cursor moves smoothly. The
 * browser fell behind when the page got fewer than SLOW_PAGE_FRAMES animation frames in at least two whole
 * seconds; a second that a page load or reload touches is left out, since no document draws while one
 * loads. The encoder fell behind when, in at least two seconds, the Source kept fewer than KEPT_SHARE of
 * `fps`, or SHARP_KEPT if that is fewer at MAX_SCALE, while most frames reached the encoder behind, so the page was changing faster than it kept; the
 * Source's frames alone cannot tell, since a still page sends few. Lowering the resolution `scale` a step helps, except at 1. It also warns when
 * the browser sent frames sized unlike the Source (`wrongSizeFrames`), which the Source left out (capture-page.js),
 * as in a new Tab narrower than its window (recorder.js openPage). `tab`, the Timeline's
 * Tab, is named in a Take with several Tabs.
 */
export function captureWarnings(capture, { scale, fps }, tab = null) {
  const lead = tab ? `In Tab ${tab.id}, opened at ${tab.opened.toFixed(2)} s, the` : 'The';
  const loading = second => capture.navigations.some(load => loadsDocument(load) && load.t < second + 1 && load.end >= second);
  const whole = capture.pageFrames.slice(0, Math.floor(capture.duration)).filter((_, second) => !loading(second));
  const slow = whole.filter(n => n < SLOW_PAGE_FRAMES);
  const kept = scale === MAX_SCALE ? Math.min(SHARP_KEPT, fps * KEPT_SHARE) : fps * KEPT_SHARE;
  const short = summarizeFrames(capture).perSecond
    .filter(({ second, frames, dropped, behind }) => second + 1 <= capture.duration && frames < kept && behind * 2 > frames + dropped);
  const listed = times => {
    const at = times.slice(0, 5), more = times.length - at.length;
    return more ? `${at.join(', ')} and ${more} more` : at.length > 1 ? `${at.slice(0, -1).join(', ')} and ${at.at(-1)}` : at[0];
  };
  const seconds = listed(short.map(({ second }) => `${second} s`));
  const narrowTab = tab && tab.id !== 0 && tab.viewport.width < NARROWEST_WINDOW;
  const wrongSize = capture.wrongSizeFrames, dimensions = ({ width, height }) => `${width}×${height}`;
  return [
    wrongSize.length > 0 && `${lead} browser sent ${wrongSize.length} frame${wrongSize.length > 1 ? 's' : ''} sized ${[...new Set(wrongSize.map(dimensions))].join(' or ')} where the Source is ${dimensions(capture.size)}, at ${listed(wrongSize.map(frame => `${(frame.timeMs / 1000).toFixed(2)} s`))} of its Source; Capture left ${wrongSize.length > 1 ? 'them' : 'it'} out, so the page may hold still there. ${narrowTab ? `A new tab has a window at least ${NARROWEST_WINDOW} px wide, so a narrower page records wrong in one: open the link in the same tab, such as by removing its target in prepare` : 'This is a CueTake bug: report it'}.`,
    slow.length >= 2 && `${lead} browser fell behind during Capture: the page got fewer than ${SLOW_PAGE_FRAMES} frames per second for ${slow.length} of ${whole.length} s (lowest ${Math.min(...slow)}), so the page in the Final jumps while the Cursor moves smoothly. ${lowerScale(scale, 'Capture already used resolutionScale 1: close other work, use a smaller viewport, or record on a machine with a GPU')}.`,
    short.length >= 2 && `${lead} encoder (${capture.encoder.codec}) fell behind during Capture: while the page changed, the Source kept fewer than ${Math.ceil(kept)} of ${fps} frames per second at ${seconds} (lowest ${Math.min(...short.map(s => s.frames))}), so the page in the Final jumps there. ${lowerScale(scale, 'Capture already recorded at the lowest resolution scale: close other work, use a smaller viewport, or record on a machine whose GPU encodes video')}.`,
  ].filter(Boolean);
}

/**
 * Warns when input landed inside an iframe Capture could not place exactly: one rotated, skewed or
 * 3D-transformed, placed as if it were only scaled, or one it could not place at all, which the Cursor
 * and camera do not follow; and when the Scenario waited for a word of a Line after the voice said it.
 */
export function timelineWarnings(timeline) {
  const { turned = [], unplaced = [] } = timeline.frameInput ?? {};
  const at = times => times.slice(0, 5).map(t => `${t.toFixed(2)} s`).join(', ') + (times.length > 5 ? ` and ${times.length - 5} more` : '');
  return [
    turned.length && `Input at ${at(turned)} landed inside an iframe that is rotated, skewed or 3D-transformed, which Capture places as if it were only scaled, so the Cursor and camera there may sit off what the page shows. Check those moments with frame, and record again once the iframe is upright, after any opening animation.`,
    unplaced.length && `Input at ${at(unplaced)} landed inside an iframe Capture could not place, so the Cursor and camera do not follow it there. Check those moments with frame.`,
    ...(timeline.events ?? []).filter(event => event.type === 'say').flatMap(line => (line.late ?? []).map(word =>
      `Line '${line.id}' said '${word.text}' at ${word.t.toFixed(2)} s, but the Scenario waited for it ${word.by.toFixed(2)} s later, so what follows lands after the voice. Start the actions before that word sooner, or wait for an earlier word.`)),
  ].filter(Boolean);
}

export async function verifyTake(directory) {
  const dir = resolve(directory);
  const { project, config, timeline, edit, narration } = await loadTake(dir);
  const spoken = narrationForRender(edit, narration, dir);
  const media = await inspectFinal(await finalOf(dir), spoken?.lines ?? []);
  const { fps } = edit.output;
  // Each Line in Final time, as long as its measured audio; one whose audio does not decode is left out. The
  // Final opens with its Start card and runs on after the Take for its End card, each holding until its Lines end.
  const measured = new Map(media.lines.map(line => [line.id, line.duration]));
  const timing = finalTiming({ fastForward: edit.fastForward, duration: project.duration, fps, startCard: edit.startCard, endCard: edit.endCard, lines: (spoken?.lines ?? []).filter(line => measured.get(line.id) !== undefined).map(line => ({ ...line, duration: measured.get(line.id) })) });
  const { map } = timing, spokenInFinal = timing.lines, rendered = await readIfPresent(join(dir, 'render.json'));
  const expected = { ...outputSize(edit), fps, frames: timing.frames };
  // The Final has audio when it places Lines, hears Sound or plays a click sound.
  let audio = [];
  if (spoken) audio = await narrationProblems(dir, edit, media, timing);
  else if (edit.sound.heard.length) audio = audioProblems(media, 'hears Sound');
  else if (edit.clickSound && clickPlays(timeline.events ?? [], map).length) audio = audioProblems(media, 'plays click sounds');
  const take = { map, duration: project.duration };
  const problems = [
    media.width !== expected.width || media.height !== expected.height ? `size ${media.width}×${media.height}, expected ${expected.width}×${expected.height}` : null,
    Math.abs(media.fps - expected.fps) > 0.01 ? `${media.fps} fps, expected ${expected.fps}` : null,
    media.packets !== expected.frames ? `${media.packets} frames, expected ${expected.frames}` : null,
    media.decodedFrames !== media.packets ? `only ${media.decodedFrames} of ${media.packets} frames decoded` : null,
    ...audio,
    ...(spoken ? [] : timing.problems),
    timing.startCard && !(rendered?.startCard?.frames?.[0] === 0 && rendered.startCard.frames[1] === timing.startCard.frames - 1) ? `the Start card was not drawn from the first frame to frame ${timing.startCard.frames - 1}; render again` : null,
    timing.endCard && !(rendered?.endCard?.frames?.[0] === timing.frames - timing.endCard.frames && rendered.endCard.frames[1] === timing.frames - 1) ? `the End card was not drawn from frame ${timing.frames - timing.endCard.frames} to the last; render again` : null,
    ...soundProblems(edit.sound, { ...take, lines: spokenInFinal, fastForward: edit.fastForward }),
    ...clickSoundProblems(edit.clickSound),
  ].filter(Boolean);
  if (problems.length) throw new Error(`Final failed verification: ${problems.join('; ')}`);
  // Each Loop file, decoded whole as a page that autoplays it would.
  const plan = plannedLoop(edit, project.duration), loopFiles = [];
  for (const output of plan?.outputs ?? []) {
    const path = join(dir, output.file), bytes = (await fs.stat(path).catch(() => null))?.size;
    const media = bytes === undefined ? null : await inspectLoop(path);
    const issues = loopFileProblems(output, media);
    if (issues.length) throw new Error(`Loop failed verification: ${issues.join('; ')}`);
    loopFiles.push({ file: output.file, bytes, width: media.width, height: media.height, fps: output.fps, frames: output.frames, duration: media.duration });
  }
  const capture = await readJson(join(dir, 'capture.json')), several = capture.tabs.length > 1;
  const tabOf = id => timeline.tabs.find(tab => tab.id === id);
  const { lines, powers, ...final } = media;
  // Where the Final plays Sound and Lines, for verify to measure each where it alone plays.
  const heard = heardInFinal(edit.sound.heard, take);
  // How the camera did, as render.json reports it, for camera changes to be compared by numbers.
  const camera = cameraReport(timeline, edit, map, rendered?.stage);
  const { marks, actions } = marksInFinal(timeline, edit, map, rendered?.stage);
  const verification = {
    passed: true, checkedAt: new Date().toISOString(), media: final,
    warnings: [...(timeline.apps ? [] : capture.tabs.flatMap(stats => captureWarnings(stats, { scale: config.capture.resolutionScale, fps: config.capture.fps }, several ? tabOf(stats.tab) : null))), ...timelineWarnings(timeline), ...maskWarnings(edit.masks, timeline.elements, rendered?.masks, edit.output.fps), ...(timeline.apps ? desktopWarnings(timeline, capture.tabs[0]) : []),
      ...soundWarnings({ volume: edit.sound.volume, heard, lines: spokenInFinal, powers }), ...cameraWarnings(camera)],
    sources: capture.tabs.map(stats => ({ tab: stats.tab, settings: stats.settings, ...summarizeFrames(stats), ...(stats.pageFrames && { pageFramesPerSecond: stats.pageFrames }) })), fullDecode: 'passed',
    ...(spoken && { narration: { lines: spoken.lines.map(line => ({ id: line.id, ...placeOf(line), duration: lines.find(each => each.id === line.id).duration })), subtitles: SUBTITLE_FILES.map(([name]) => name), burned: burnsIn(edit.subtitles) } }),
    ...(timing.startCard && { startCard: { start: timing.startCard.start, end: timing.startCard.end } }),
    ...(timing.endCard && { endCard: { start: timing.endCard.start, end: timing.endCard.end } }),
    // The Loop's span in Final seconds, and each of its files with its size in bytes.
    ...(plan && { loop: { start: timing.take.start + plan.start, end: timing.take.start + plan.end, files: loopFiles } }),
    // Each Mark, and beside them each action, in Final seconds and pixels, for a Film to build on.
    ...(marks.length && { marks, actions }),
    // Spans of the Take to suggest to the user as Fast-forwards, never applied here.
    deadTime: deadTime(timeline, edit, map, spokenInFinal.filter(line => cardOf(line) === null), rendered?.stage),
    camera,
  };
  await writeJson(join(dir, 'verification.json'), verification);
  await writeJson(join(dir, 'project.json'), { ...project, status: 'verified' });
  return verification;
}
