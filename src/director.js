import { ease, landing, pauseMs, random, reach, reachMs, restSpot, scrollMs, typicalPauseMs, typingDelays } from './motion.js';
import { boxOnPage, onPage, placeOf } from './frames.js';
import { openedSoFar, textField } from './probe.js';
import { carried, isPopup, popupDialogs, seenBy, windowMaps } from './tabs.js';
import { height as barHeight, tabBoxes } from './styles/browser.js';
import { EFFECT_NAMES, MASK_EFFECTS, hides, paramProblems, passageToJson, unknownParams } from './masks.js';
import { wordInLine } from './narration.js';
import { isAppLocator } from './app-locators.js';
import { DEFAULT_STYLE, cameraOf } from './edit.js';
import { PRESS_OUT } from './cursor.js';
import { cameraStage, layout } from './stage.js';
import { cameraFreeAt, cameraMove } from './final-camera.js';
import { navigationsSince } from './tab-capture.js';
import { timeMap } from './time-map.js';

/** Milliseconds between the Director's checks of what a mask's locator matches, so a replaced element is followed. */
const REWATCH_MS = 100;

/**
 * d.mask's options as { effect, params, text }, refused at the call when Render could not draw them: an
 * effect masks.js does not draw, a parameter the effect does not take, or a value it cannot use. `text`,
 * the passage the mask follows inside its element, is a string or a RegExp, or undefined for the whole element.
 */
export function maskOptions(opts = {}) {
  if (opts === null || typeof opts !== 'object') throw new Error(`d.mask needs its options as an object, such as { effect: 'cover' }, not ${typeof opts === 'string' ? `'${opts}'` : opts}`);
  const { effect = 'blur', text, ...params } = opts;
  if (text !== undefined && !(text instanceof RegExp) && !(typeof text === 'string' && text.trim())) throw new Error(`d.mask needs text as a string or a RegExp, such as '144 FPS' or /\\S+@\\S+/, not ${typeof text === 'string' ? `'${text}'` : text}`);
  if (!Object.hasOwn(MASK_EFFECTS, effect)) throw new Error(`d.mask needs effect ${EFFECT_NAMES}, not '${effect}'`);
  const unknown = unknownParams(effect, Object.keys(params));
  if (unknown) throw new Error(`d.mask with effect '${effect}' ${unknown}`);
  const [problem] = paramProblems(effect, params);
  if (problem) throw new Error(`d.mask with effect '${effect}' ${problem}`);
  return { effect, params, text };
}

/**
 * Notes a mask of the element `id` (in `notes.elements`, with the passage `text` it follows in it,
 * if any, and `notes.masks`) from `t`, and calls `watch` every REWATCH_MS until `signal` aborts, unless
 * `skip()`, so the element is followed when its page or App replaces it. Returns the mask's handle,
 * whose `end()` ends it at `time()`.
 */
export function followMask({ id, tab, name, text, t, effect, params }, notes, { watch, skip = () => false, signal, time }) {
  notes.elements.push({ id, tab, name, ...(text !== undefined && { text: passageToJson(text) }) });
  const entry = { t, end: null, element: id, effect, ...params };
  notes.masks.push(entry);
  let busy = false;
  const timer = setInterval(() => {
    if (busy || skip()) return;
    busy = true;
    watch().catch(() => {}).finally(() => { busy = false; });
  }, REWATCH_MS);
  timer.unref?.();
  signal?.addEventListener('abort', () => clearInterval(timer), { once: true });
  if (signal?.aborted) clearInterval(timer);
  return { end() { entry.end ??= time(); } };
}

/** Where `d.scroll` puts its element in what scrolls it, as scrollIntoView names them. */
export const ALIGNS = ['start', 'center', 'end', 'nearest'];
// A scroll lands its element this share of the scrolled view from its edge, so it is not flush against it.
export const SCROLL_MARGIN = 0.1;
// A container already scrolled once is scrolled again only to correct an element this far off, such as after images loaded above it;
// a scroll that fails names a move of the layout, or of a scroll position past where the wheel took it, this large as the reason.
// In an App, the same number of Desktop points.
export const CORRECTION_PX = 4;
// Chromium scrolls a frame or so after it takes a wheel event, so the Director plans again once the page has drawn two frames, or after this many ms.
const DRAWN_MS = 100;
const SETTLE = 'wait until the page settles before d.scroll';

/**
 * Runs in the element's frame: how a person would scroll to `target`, outermost container first. Each
 * container that scrolls either way, the page last of all, is one step: it brings the next container in
 * that scrolls the same way into view (`nearest`), or the element itself, by `block` and `inline`, where
 * no container inside it does. Each step's `delta` is what is left to scroll, in its frame's CSS pixels,
 * clamped to where the container can go; `aim` is null when `point`, where the cursor rests, is over
 * what shows of that container and a wheel there reaches it first, else a spot of it a wheel does reach,
 * or false when none shows; `at` is its scroll position, to see that it moved. Null when the element shows no box.
 */
function scrollPlan(target, { block, inline, point, margin }) {
  if (!target.getClientRects().length) return null;
  const page = document.scrollingElement ?? document.documentElement;
  const parentOf = node => node.parentElement ?? node.getRootNode().host ?? null;
  const scrolls = (e, axis) => {
    const range = axis === 'y' ? e.scrollHeight - e.clientHeight : e.scrollWidth - e.clientWidth;
    if (range < 1) return false;
    if (e === page) return ![document.documentElement, document.body].some(root => root && /hidden|clip/.test(getComputedStyle(root)[axis === 'y' ? 'overflowY' : 'overflowX']));
    return /auto|scroll|overlay/.test(getComputedStyle(e)[axis === 'y' ? 'overflowY' : 'overflowX']);
  };
  const containers = [];
  for (let node = parentOf(target); node; node = parentOf(node)) if (node !== page && node instanceof Element && (scrolls(node, 'y') || scrolls(node, 'x'))) containers.push(node);
  containers.push(page);
  containers.reverse();
  const viewOf = e => {
    // The scrolling element's client size is the viewport's, less any scroll bars, in standards and quirks mode alike.
    if (e === page) return { x: 0, y: 0, width: page.clientWidth, height: page.clientHeight };
    const r = e.getBoundingClientRect();
    return { x: r.x + e.clientLeft, y: r.y + e.clientTop, width: e.clientWidth, height: e.clientHeight };
  };
  const shown = v => {
    const x = Math.max(0, v.x), y = Math.max(0, v.y), right = Math.min(innerWidth, v.x + v.width), bottom = Math.min(innerHeight, v.y + v.height);
    return { x, y, width: Math.max(0, right - x), height: Math.max(0, bottom - y) };
  };
  const want = (subject, view, align, axis) => {
    const r = subject.getBoundingClientRect();
    const [low, size, start, length] = axis === 'y' ? [r.top, r.height, view.y, view.height] : [r.left, r.width, view.x, view.width];
    const edge = margin * length, toStart = low - (start + edge), toEnd = low + size - (start + length - edge);
    if (align === 'start') return toStart;
    if (align === 'end') return toEnd;
    if (align === 'center') return low + size / 2 - (start + length / 2);
    if (toStart >= 0 && toEnd <= 0) return 0;
    return toStart < 0 || size > length - 2 * edge ? toStart : toEnd;
  };
  const innermost = (element, axis) => {
    for (let node = element; node; node = parentOf(node)) if (node === page || (node instanceof Element && scrolls(node, axis))) return node;
    return page;
  };
  const hitAt = (x, y) => {
    let hit = document.elementFromPoint(x, y);
    for (let inner; hit?.shadowRoot && (inner = hit.shadowRoot.elementFromPoint(x, y)) && inner !== hit;) hit = inner;
    return hit;
  };
  // Whether a wheel at (x, y) scrolls `container` first along `axis`: no frame and no other container lies there.
  const reaches = (x, y, container, axis) => { const hit = hitAt(x, y); return !!hit && !/^(iframe|frame|embed|object)$/.test(hit.localName) && innermost(hit, axis) === container; };
  const steps = containers.map((container, index) => {
    const view = viewOf(container), delta = {}, at = { x: container.scrollLeft, y: container.scrollTop };
    for (const axis of ['x', 'y']) {
      if (!scrolls(container, axis)) { delta[axis] = 0; continue; }
      const inner = containers.slice(index + 1).find(c => scrolls(c, axis));
      const wanted = want(inner ?? target, view, inner ? 'nearest' : axis === 'y' ? block : inline, axis);
      const range = axis === 'y' ? container.scrollHeight - container.clientHeight : container.scrollWidth - container.clientWidth;
      delta[axis] = Math.round(Math.min(Math.max(wanted, -at[axis]), range - at[axis]));
    }
    const axis = delta.y ? 'y' : 'x', visible = shown(view);
    // Where the cursor goes when it rests outside what shows of the container, or a wheel where it
    // rests would not reach the container: the middle of what shows of it, or the first spot nearest
    // the middle that reaches it.
    const over = point.x >= visible.x && point.x < visible.x + visible.width && point.y >= visible.y && point.y < visible.y + visible.height;
    let aim = null;
    if (!over || !reaches(point.x, point.y, container, axis)) {
      const spots = [];
      for (let i = 1; i < 8; i++) for (let j = 1; j < 8; j++) spots.push({ x: visible.x + visible.width * i / 8, y: visible.y + visible.height * j / 8 });
      const middle = { x: visible.x + visible.width / 2, y: visible.y + visible.height / 2 };
      spots.sort((a, b) => Math.hypot(a.x - middle.x, a.y - middle.y) - Math.hypot(b.x - middle.x, b.y - middle.y));
      aim = spots.find(spot => reaches(spot.x, spot.y, container, axis)) ?? false;
    }
    const name = container === page ? 'the page' : `<${container.localName}${container.id ? `#${container.id}` : ''}>`;
    return { index, delta, aim, at, name, page: container === page };
  });
  return { steps };
}

const at = ({ x, y }) => `(${Math.round(x)}, ${Math.round(y)})`;
const boxText = box => box ? `${at(box)} ${Math.round(box.width)}×${Math.round(box.height)}` : 'gone';

/**
 * What `d.scroll` saw when its element ended out of view, and why when it can tell. `startBox` and `box`
 * are the element's box at the start and the end, in top-level CSS px, with `startMap` and `map` placing
 * its frame on the page then (placeOf). `containers` are those that scrolled or that the wheel turned,
 * outermost first, each with its scroll position `from` and `to` in its frame's CSS px and what the wheel
 * `sent` it, or null. The reasons: the layout moved the element, a container moved past where the wheel
 * took it, and the element is in an iframe.
 */
function outOfView({ startBox, box, startMap, map, viewport, framed, containers }) {
  const facts = `its box on the page was ${boxText(startBox)} at the start and ${boxText(box)} at the end, in the ${viewport.width}×${viewport.height} viewport`;
  const scrolled = containers.length ? `, and ${containers.map(c => `${c.name} scrolled from ${at(c.from)} to ${at(c.to)}`).join(', ')}` : ', and nothing scrolled';
  const why = [];
  // In its frame's CSS px, an element the layout leaves alone moves exactly as far as what scrolls it moves the other way.
  if (startBox && box) {
    const drift = (axis, size) => (box[axis] - map[axis]) / map[size] - (startBox[axis] - startMap[axis]) / startMap[size] + containers.reduce((sum, c) => sum + c.to[axis] - c.from[axis], 0);
    const moved = Math.round(Math.max(Math.abs(drift('x', 'sx')), Math.abs(drift('y', 'sy'))));
    if (moved > CORRECTION_PX) why.push(`the page's layout moved the element ${moved} px while it scrolled, as a list still filtering or loading does; ${SETTLE}`);
  }
  // A container short of where the wheel took it reached its end; one past it was moved by the page.
  const pushed = containers.filter(c => c.sent).map(c => {
    const axis = Math.abs(c.to.y - c.from.y - c.sent.y) >= Math.abs(c.to.x - c.from.x - c.sent.x) ? 'y' : 'x', moved = c.to[axis] - c.from[axis];
    const atEnd = moved * c.sent[axis] >= 0 && Math.abs(moved) <= Math.abs(c.sent[axis]);
    return { name: c.name, extra: atEnd ? 0 : Math.round(moved - c.sent[axis]) };
  }).find(c => Math.abs(c.extra) > CORRECTION_PX);
  if (pushed) why.push(`${pushed.name} moved its own scroll position ${pushed.extra} px past where the wheel took it, as when scroll anchoring answers content added above the view, or the page grows shorter under it; ${SETTLE}`);
  if (framed) why.push("the element is inside an iframe, and d.scroll scrolls only within the iframe's page: scroll the iframe into view first with d.scroll(d.page.locator('iframe'))");
  return `${facts}${scrolled}.${why.map(w => ` ${w[0].toUpperCase()}${w.slice(1)}.`).join('')}`;
}

/** What has focus in a target's document, through shadow roots, when it is not a text field; null when it is one. It runs in the page. */
function focusedNotField(element, isTextField) {
  let active = element.ownerDocument.activeElement;
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
  if (!active) return 'nothing';
  return isTextField(active) ? null : `<${active.localName}${active.id ? `#${active.id}` : ''}>`;
}
// Built from source, so Playwright sends the page probe.js's textField with it.
const focusedNotTextField = new Function('element', `return (${focusedNotField})(element, ${textField});`);
// Whether an element has focus in its document or shadow root, or holds the element that has.
const holdsFocus = element => { const active = element.getRootNode().activeElement; return !!active && (active === element || element.contains(active)); };

/** How long after the voice said a word the Scenario may wait for it before `verify` warns. */
const LATE_WORD_S = 0.2;

const BOX_KEYS = ['x', 'y', 'width', 'height'];
/** Whether a box in a page's CSS pixels lies wholly outside its `viewport`. */
const offView = (box, viewport) => box.x + box.width <= 0 || box.y + box.height <= 0 || box.x >= viewport.width || box.y >= viewport.height;
const isBox = box => box !== null && typeof box === 'object' && !isAppLocator(box) && BOX_KEYS.every(key => Number.isFinite(box[key]));
/** Whether `target` is a point { x, y }, rather than a locator. */
const isPoint = target => target !== null && typeof target === 'object' && Number.isFinite(target.x) && Number.isFinite(target.y);
/**
 * The strokes a drag to `to` makes, from the points it passes on its way (`via`, each { x, y } with the
 * `hold` there, ms to hold for or a function to run meanwhile): each ends at `to`, a held point or the
 * drag's own end, after passing `through` the points not held without stopping, and then runs `stay`.
 * Refused when one of `via` is not a point.
 */
export function dragStrokes(via, to, clock) {
  const points = via ?? [];
  if (!Array.isArray(points) || !points.every(point => isPoint(point) && (point.hold === undefined || point.hold >= 0 || typeof point.hold === 'function'))) throw new Error('d.drag passes via a list of points, such as { via: [{ x: 200, y: 120, hold: 800 }] }, each with the ms it is held there or a function to run meanwhile');
  const strokes = [];
  let through = [];
  for (const { x, y, hold } of points) {
    if (!hold) through.push({ x, y });
    else {
      strokes.push({ through, to: { x, y }, stay: typeof hold === 'function' ? hold : () => clock.holdFor(hold) });
      through = [];
    }
  }
  return [...strokes, { through, to }];
}
/** What d.focus got instead of a box, and how to pass one. An App's locator is checked first: reading other properties of it throws. */
function notBox(value) {
  if (isAppLocator(value)) return `the locator ${value}; an App's locator has no box to read, so pass the element's frame in Desktop points, as scripts/cuetake tree lists it`;
  if (value === null) return 'null, as boundingBox() gives for an element that is hidden or gone';
  if (typeof value === 'object') return `{ ${BOX_KEYS.map(key => `${key}: ${value[key]}`).join(', ')} }`;
  return typeof value === 'string' ? `'${value}'` : String(value);
}

/** Seconds the camera waits for a page to finish loading before the next action that takes it fails the Take. */
const LOAD_TIMEOUT_S = 30;
/** Milliseconds between checks of whether a page has finished loading, or a Dialog settled. */
const LOAD_POLL_MS = 50;
/** Seconds the camera waits for a Dialog coming in to settle: past the probe's longest wait for it (probe.js SETTLE_MAX_MS), and an App window's (desktop.js windowOpenings). */
const DIALOG_SETTLE_S = 2.5;
/** Seconds a fast-forward still running is taken to go on, so the Final's clock can place the moments inside it. */
const RUNNING_S = 3600;

/** How the Director's messages name what the viewer hears: a Take's page, or its Apps. */
const PAGE = { is: 'the page is', it: 'it' };
export const APPS = { is: 'the Apps are', it: 'them' };

/**
 * How many times faster than in a Take the Director moves, pauses and types in a Rehearsal, and the most
 * seconds it holds there: a longer Hold is for the viewer, while a page may need a short one.
 */
const REHEARSAL_PACE = 4, REHEARSAL_HOLD_S = 1;

/** Options may be a bare number for the action's main timing; `focus: false` keeps the camera wide. */
export const options = (value, key) => typeof value === 'number' ? { [key]: value } : value ?? {};

/**
 * The Director's clock, shared by pages and Apps: waits, camera focus targets, Lines, fast-forwarded
 * waits, the Holds the Scenario chose (`held`, { t, end }), where the Cursor is hidden (`hidden`, { t, end? }) and where the Sound is heard (`heard`,
 * { t, end? }), timed from `startedAt` (epoch ms) and
 * noted in `notes`. `front()` is the Tab a focus target is in. `state.waited` turns true once the
 * Scenario first waits or acts, as every action waits; until then `opening()` is true, and a span that
 * hides something starts at 0, so it holds from the Take's first frame. `audible` names what is heard in its messages: the page, or the Apps (APPS).
 * `timelineSoFar()` gives the Timeline so far, or a promise of it, as far as the camera needs it after a
 * page change or a Dialog (cameraFree), `edit` the camera and Tabs settings the first Edit will hold, and
 * `stage` where Render will lay out the camera (stage.js cameraStage). In a `rehearsal` there is no camera
 * to wait for, a Hold is cut to REHEARSAL_HOLD_S, and a Line needs no text yet.
 */
export function clockOf({ startedAt, voiced = null, audible = PAGE, edit = DEFAULT_STYLE, stage, timelineSoFar = () => null, rehearsal = false }, notes, front) {
  const { focus: focusTargets, said, forwarded } = notes, hidden = notes.hidden ??= [], heard = notes.heard ??= [], held = notes.held ??= [], marks = notes.marks ??= [];
  const state = { waited: false, forwarding: null };
  // Node's clock, not a page's, since the page in front may close mid-wait.
  const wait = ms => { state.waited = true; return new Promise(resolve => setTimeout(resolve, Math.max(0, ms))); };
  const time = () => (Date.now() - startedAt) / 1000;
  /**
   * The Final's clock so far: the time map of the fast-forwards noted. One still running is taken to go
   * on at its rate, which places each moment inside it no later in the Final than it will be, and two
   * moments no further apart.
   */
  function finalSoFar() {
    const now = time(), running = state.forwarding ? [{ ...state.forwarding, end: now + RUNNING_S }] : [];
    return timeMap([...forwarded, ...running].map(({ t, end, rate }) => ({ start: t, end, rate })), now + RUNNING_S);
  }
  /**
   * Waits until the camera may head for a target `ahead` seconds from now: after a press, the camera
   * heads for nothing sooner in the Final than the press is seen whole, and after a page change, than it
   * is eased out to wide, the page loaded and rested (final-camera.js cameraFreeAt, the code Render's
   * camera follows), and after a Dialog shows, than the camera has moved to it and rested there, or it
   * has closed; a Dialog still coming in is waited for. A click or drag sets off
   * then (`ahead` 0); any other target comes `lead` later, the time the camera heads in before it.
   * Capture knows the camera as the first Edit will hold it (`edit`), and places the Timeline so far in
   * the Final by the fast-forwards noted, so a load inside `d.fastForward` waits only for what the Final
   * shows of it, and a wait inside one lasts `rate` times longer. While a page is still loading (a
   * navigation ending at Infinity, committed or not) it waits for the load to end. An Edit that later
   * retimes the camera keeps the rest anyway: Render heads in later.
   */
  async function cameraFree(ahead = edit.camera.lead) {
    for (const since = time(); ;) {
      const sofar = await timelineSoFar();
      if (!sofar) return;
      const loading = sofar.events.find(event => event.type === 'navigate' && event.end === Infinity);
      if (loading) {
        if (time() - since > LOAD_TIMEOUT_S) throw new Error(`Tab ${loading.tab}'s page has been loading ${loading.url} since ${loading.t.toFixed(2)} s; the camera takes the next target only once the page has loaded, as its load event says`);
        await wait(LOAD_POLL_MS);
        continue;
      }
      // A Dialog still coming in is framed once it has settled, which the probe notes within SETTLE_MAX_MS.
      if (sofar.events.some(event => event.type === 'dialog' && event.settling) && time() - since < DIALOG_SETTLE_S) { await wait(LOAD_POLL_MS); continue; }
      if (rehearsal) return;
      const map = finalSoFar(), camera = cameraOf(edit.camera, sofar, notes.focus, notes.wide ?? []);
      const late = cameraFreeAt(sofar, { ...edit, camera }, map, stage) + ahead - map.outputAt(time());
      if (late <= 0) return;
      await wait(late * 1000 * (state.forwarding?.rate ?? 1));
    }
  }
  /**
   * Adds a camera target at `at` (now by default; a bare number is `at`), refusing at the call what the
   * camera could not frame, such as a locator. It frames the box, or holds `zoom` when given, so the
   * Scenario can keep what is around the box in view. The camera is on it by then and stays `for` seconds, or
   * until `end()` is called on the shot it resolves to, then leaves at once; with neither, it stays until
   * something else takes the camera (camera.js). Without `at` it first waits until the camera may take
   * it (cameraFree), so the Scenario awaits it before what should follow the camera's arrival. The shot
   * is in the Tab in front then, or, with `locate`, where `locate()` places it as the shot starts: the
   * `{ box, tab }` of a locator a page's Director measures in place of `box`.
   */
  function focus(box, opts, locate = null) {
    const { at: given, for: seconds, zoom } = opts !== null && typeof opts === 'object' ? opts : opts === undefined ? {} : { at: opts };
    const shown = value => typeof value === 'string' ? `'${value}'` : value;
    if (!locate && !isBox(box)) throw new Error(`d.focus needs a box { x, y, width, height } of finite numbers, but got ${notBox(box)}`);
    if (given !== undefined && !Number.isFinite(given)) throw new Error(`d.focus needs its time in seconds as a finite number, not ${shown(given)}`);
    if (seconds !== undefined && !(typeof seconds === 'number' && seconds >= 0 && Number.isFinite(seconds))) throw new Error(`d.focus lasts a number of seconds of at least 0, not ${shown(seconds)}`);
    if (zoom !== undefined && !(typeof zoom === 'number' && zoom >= 1 && Number.isFinite(zoom))) throw new Error(`d.focus zooms to a number of at least 1, not ${shown(zoom)}`);
    const shot = (placed, t) => {
      const { x, y, width, height } = placed.box, target = { t, ...(seconds !== undefined && { until: t + seconds }), ...(zoom !== undefined && { zoom }), box: { x, y, width, height }, tab: placed.tab };
      focusTargets.push(target);
      return { end() { if (target.until === undefined) target.until = Math.max(t, time()); } };
    };
    const place = async () => locate ? locate() : { box, tab: front() };
    if (given !== undefined) return place().then(placed => shot(placed, given));
    return cameraFree().then(async () => { const t = time(); return shot(await place(), t); });
  }
  /**
   * Runs `action`, a wait the viewer need not sit through, such as `() => reply.waitFor()`;
   * the Final plays it `rate` times faster, with the Edit's badge when `badge` is true, never when false, and
   * otherwise when it lasts long enough in the Final to read one (time-map.js). Speech and
   * Sound cannot speed up with it, so no Line is said and the page is not heard inside.
   */
  async function fastForward(action, opts) {
    const { rate = 4, badge } = options(opts, 'rate');
    if (typeof action !== 'function') throw new Error('d.fastForward needs a function that waits, such as () => reply.waitFor()');
    if (!(typeof rate === 'number' && rate >= 1)) throw new Error(`d.fastForward needs a rate of at least 1, not ${rate}`);
    if (badge !== undefined && typeof badge !== 'boolean') throw new Error(`d.fastForward's badge is true or false, not ${typeof badge === 'string' ? `'${badge}'` : badge}`);
    if (state.forwarding) throw new Error(`d.fastForward was called inside the one from ${state.forwarding.t.toFixed(2)} s`);
    if (hearing()) throw new Error(`d.fastForward was called while ${audible.is} heard, since ${hearing().t.toFixed(2)} s; call d.mute() before it`);
    state.waited = true;
    state.forwarding = { t: time(), rate };
    try { return await action(); }
    finally { forwarded.push({ t: state.forwarding.t, end: time(), rate, ...(badge !== undefined && { badge }) }); state.forwarding = null; }
  }
  /**
   * Names this moment, and the `box` given with it in the CSS pixels of the Tab in front, for what is built
   * over the Final to start from (marks.js). It moves nothing and waits for nothing, so it also marks a
   * moment inside an action under way. `tab` is the Tab a locator's box was read in.
   */
  function mark(name, box, tab = front()) {
    if (typeof name !== 'string' || !name) throw new Error(`d.mark needs a name, such as d.mark('sent', locator), not ${typeof name === 'string' ? "''" : name}`);
    if (box !== undefined && !isBox(box)) throw new Error(`d.mark('${name}') marks a box { x, y, width, height } of finite numbers, but got ${notBox(box)}`);
    const earlier = marks.find(mark => mark.name === name);
    if (earlier) throw new Error(`d.mark('${name}') was already marked at ${earlier.t.toFixed(2)} s; give each Mark its own name`);
    marks.push({ t: time(), name, ...(box && { box: Object.fromEntries(BOX_KEYS.map(key => [key, box[key]])) }), tab });
  }
  const at = seconds => wait(seconds * 1000 - (Date.now() - startedAt));
  /**
   * Waits `seconds`, a wait the Scenario chose (`d.wait`, `d.at`), noting it as a Hold, which is never Dead time.
   * One that asks for no time holds nothing, so it never splits a still span in two.
   */
  const hold = async seconds => {
    if (!(seconds > 0)) return wait(0);
    const t = time();
    await wait((rehearsal ? Math.min(seconds, REHEARSAL_HOLD_S) : seconds) * 1000);
    held.push({ t, end: time() });
  };
  /**
   * Starts a Line. With a Narration it holds for the Line's audio, so the picture follows the voice.
   * The promise's `word(text)` resolves when the voice reaches `text`, each looked for after the last.
   */
  function say(id, text) {
    const t = time();
    let line, entry, from = 0;
    try {
      const earlier = said.find(previous => previous.id === id);
      if (earlier) throw new Error(`Line '${id}' was already said at ${earlier.t.toFixed(2)} s`);
      if (state.forwarding) throw new Error(`Line '${id}' is said inside d.fastForward, which the Final plays faster than speech; say it before the wait`);
      if (hearing()) throw new Error(`Line '${id}' is said while ${audible.is} heard, since ${hearing().t.toFixed(2)} s; call d.mute() before it`);
      if (voiced) {
        if (!voiced.has(id)) throw new Error(`The Narration has no Line '${id}'; its Lines are ${[...voiced.keys()].join(', ')}`);
        said.push(entry = { t, id });
        line = voiced.get(id);
      } else {
        if (!rehearsal && (typeof text !== 'string' || !text)) throw new Error(`d.say('${id}') needs the Line's text when recording without --narration`);
        said.push({ t, id, text });
        line = { id, text, duration: 0 };
      }
    } catch (error) {
      return Object.assign(Promise.reject(error), { word: () => Promise.reject(error) });
    }
    async function word(phrase) {
      if (typeof phrase !== 'string' || !phrase) throw new Error(`d.say('${id}').word() needs the text to wait for`);
      if (line.text === undefined) return;
      const found = wordInLine(line, phrase, from);
      from = found.next;
      if (!voiced) return;
      const spoken = t + found.at, late = time() - spoken;
      if (late > LATE_WORD_S) (entry.late ??= []).push({ text: phrase, t: spoken, by: late });
      await at(spoken);
    }
    return Object.assign(voiced ? at(t + line.duration) : Promise.resolve(), { word });
  }
  /** The span the Cursor is hidden in now, if any. */
  const hiding = () => hidden.at(-1)?.end === undefined ? hidden.at(-1) : null;
  /** Whether the Scenario has yet to wait or act: the Director starts a moment into Capture, and what it hides now hides the Take from its first frame. */
  const opening = () => !state.waited;
  /** Hides the Cursor in the Final from now until `showCursor`, or to the end; while `opening()`, from 0, so the Take opens without it. */
  function hideCursor() {
    if (hiding()) throw new Error(`d.hideCursor was called while the Cursor is already hidden, since ${hiding().t.toFixed(2)} s; remove this call, or d.showCursor() before it`);
    hidden.push({ t: opening() ? 0 : time() });
  }
  /** Shows the Cursor again where it rests. */
  function showCursor() {
    if (!hiding()) throw new Error('d.showCursor was called while the Cursor shows; hide it first with d.hideCursor()');
    hiding().end = time();
  }
  /** Refuses to move the pointer while the Cursor is hidden: the viewer would see the page react to nothing. */
  function assertCursorShown() {
    if (hiding()) throw new Error(`The pointer cannot move while the Cursor is hidden, since ${hiding().t.toFixed(2)} s; call d.showCursor() first`);
  }
  /** The span the page is heard in now, if any. */
  const hearing = () => heard.at(-1)?.end === undefined ? heard.at(-1) : null;
  /** Lets the viewer hear the Sound of every Tab from now until `mute`, or to the end, with no Line said or fast-forward in between. */
  function unmute() {
    if (state.forwarding) throw new Error(`d.unmute was called inside the d.fastForward from ${state.forwarding.t.toFixed(2)} s, which the Final plays faster than Sound can play; unmute after the wait`);
    if (hearing()) throw new Error(`d.unmute was called while ${audible.is} already heard, since ${hearing().t.toFixed(2)} s; remove this call, or d.mute() before it`);
    // Only a voiced Line has a known end; without a Narration, Render refuses a span over a Line instead. A timer
    // may fire a millisecond early, so an awaited say ends a little before its Line.
    const now = time(), speaking = voiced && said.map(line => ({ id: line.id, end: line.t + voiced.get(line.id).duration })).find(line => line.end > now + 0.01);
    if (speaking) throw new Error(`d.unmute was called while Line '${speaking.id}' is said, until ${speaking.end.toFixed(2)} s; await its d.say() before unmuting`);
    heard.push({ t: now });
  }
  /** Ends the span the page is heard in. */
  function mute() {
    if (!hearing()) throw new Error(`d.mute was called while ${audible.is} not heard; unmute ${audible.it} first with d.unmute()`);
    hearing().end = time();
  }
  // When the last action the camera follows ended, in Source seconds; null before the first.
  let acted = null;
  /** Notes that an action the camera follows, a click, a key, typing or a drag, has just ended. */
  function actionEnded() { acted = time(); }
  /**
   * Waits until the camera, which stays on the last action it follows `response` past its end (camera.js),
   * has had `then` seconds of the Final more, so what comes next never cuts that action short: the whole
   * press is seen zoomed in, as a Screen Studio zoom holds a click.
   */
  async function actionSeen(then) {
    if (acted === null || rehearsal) return;
    const map = finalSoFar(), late = map.outputAt(acted) + edit.camera.response + then - map.outputAt(time());
    if (late > 0) await wait(late * 1000 * (state.forwarding?.rate ?? 1));
  }
  return {
    state, opening, wait, time, finalSoFar,
    /** `d.wait` and `d.at`: the Holds the Scenario chose. */
    holdFor: ms => hold(ms / 1000), holdUntil: seconds => hold(seconds - time()),
    cameraFree, focus, mark, fastForward, say, hideCursor, showCursor, assertCursorShown, cursorHidden: () => !!hiding(), unmute, mute, actionEnded,
    /** Before a scroll: the camera is wide `response` before the page moves (camera.js), so it heads out only once the action is seen. */
    beforeScroll: () => actionSeen(edit.camera.response),
    /** Before the Take ends: the camera heads back wide `endWide` before it, only once the last action is seen. */
    ending: () => actionSeen(edit.camera.endWide),
  };
}

/**
 * How a Director paces a press the camera follows, shared by pages and Apps (ADRs 0019, 0020), with
 * the `clock` (clockOf), the camera `edit` holds, the `stage` it needs (stage.js cameraStage), the
 * Director's `speed` and `rand`, the camera's `focus` targets and `wide` windows it notes, the Timeline
 * so far (`timelineSoFar()`, its click and drag events in the Timeline's shape) and whether the camera
 * follows the action under way (`following()`), never in a `rehearsal`.
 */
export function pressPace({ clock, edit, stage, speed, rand, focus, wide, timelineSoFar, following, rehearsal = false }) {
  const beforePress = typicalPauseMs('beforePress', speed) / 1000;
  // How long after the Cursor sets off the camera, reaching the action under way through the wide shot, has
  // zoomed in on it (`throughWide`), until it sets off; then the Final time by which it has (`zoomedIn`).
  let throughWide = null, zoomedIn = null;
  return {
    /**
     * How long the Cursor's glide from `from` to `to`, onto a target `size` across, takes, in ms: a
     * person's (motion.js reachMs), or, for a click, drag, hover or move the camera follows whose move as
     * Render will move it takes longer (final-camera.js cameraMove), as long as that, so both have come to
     * rest by the press, or, for a hover or a move (`glide`), as the Cursor comes to rest. One the camera reaches through the wide shot, far from the last, glides at a
     * person's pace, and the press waits until the camera has zoomed in on it (cameraIn). `aim` is the
     * click or drag as the Timeline will hold it, without its times: its press is taken a typical pause
     * after the glide. The plan is asked without the Take's `zoomedShare`, which only the whole Take has.
     */
    glideMs(from, to, size, aim) {
      const own = reachMs(Math.hypot(to.x - from.x, to.y - from.y), size, { speed });
      throughWide = null;
      if (rehearsal || !following()) return own;
      // A glide with no press after it, a hover or a move, ends where the Cursor comes to rest.
      const setOff = clock.time(), press = setOff + own / 1000 + (aim.type === 'glide' ? 0 : beforePress), sofar = timelineSoFar(), map = clock.finalSoFar();
      const target = { ...aim, t: press, end: press, setOff }, timeline = { ...sofar, events: [...sofar.events, target] };
      const move = cameraMove(timeline, { ...edit, camera: cameraOf(edit.camera, timeline, focus, wide) }, map, stage, target);
      if (move.wide) { throughWide = move.seconds; return own; }
      return Math.max(own, move.seconds * 1000);
    },
    /** As the Cursor sets off on the glide glideMs paced: when it does, the clock's time. */
    setOff() {
      const at = clock.time();
      zoomedIn = throughWide === null ? null : clock.finalSoFar().outputAt(at) + throughWide;
      throughWide = null;
      return at;
    },
    /** Before the press: waits, the Cursor resting on the target, until the camera reaching it through the wide shot has zoomed in on it (glideMs). */
    async cameraIn() {
      if (zoomedIn === null) return;
      const map = clock.finalSoFar(), late = zoomedIn - map.outputAt(clock.time());
      zoomedIn = null;
      if (late > 0) await clock.wait(late * 1000);
    },
    /** After a release: a person's pause, and at least until the Cursor has sprung back, so nothing follows before the press is seen whole (ADR 0019). */
    seenWhole: () => clock.wait(Math.max(pauseMs('afterRelease', speed, rand), PRESS_OUT * 1000)),
  };
}

/**
 * What the pipeline calls on a Director once the Scenario's run returns, before Capture stops: it holds
 * the Take until its last action is seen and the camera has headed back wide (clockOf ending). A Symbol,
 * so it is no call of the Scenario API.
 */
export const FINISH = Symbol('finish');

/**
 * Timed, viewport-aligned interactions shared by all scenarios, moving like a person (see motion.js).
 * `tabs` are the Tabs Capture follows (follow-tabs.js); the Director acts only on the one in front.
 * `notes` collects the camera's focus targets and `wide` windows, each scroll (`scrolls`, { t, end }),
 * each Select All `type` pressed to replace a field's text (`replaced`, { t, end, tab }), each `press`
 * given a name (`named`, { t, end, tab, name }), each switch
 * to a tab of the strip (`switches`, { t, press, end, tab, to, x, y }: the glide from `t` to where it aimed
 * in Tab `tab`'s CSS pixels, the press from `press` to `end`, bringing in Tab `to`),
 * each click, drag and typing as the Director made it (`aims`, in the Timeline's shape, by its clock:
 * a click or drag with `setOff` and `reached`, when the Cursor set off for it and came to rest there),
 * where each Line starts (`said`),
 * each fast-forwarded wait (`forwarded`) and the pointer path no Tab could see (`pointer`, as
 * [epoch ms, x, y, tab]), and each element masked (`elements`, { id, tab, name }) with its mask
 * (`masks`). `voiced` maps the Narration's Line ids to their Lines ({ id, text, duration, words? }), or is null
 * without one. `speed` scales every move, pause and typing delay it chooses; `seed` picks one of many
 * equally human ways to move. `signal` aborts once the Scenario has run, when masks stop following.
 * `edit` holds the camera, Tabs, frame and output settings the first Edit will have, which pace the
 * actions after a page change (clockOf, cameraFree) and the Cursor's glide to what the camera moves for
 * (pressPace), with `chrome`, the height in CSS px of the chrome Render draws above the page (render.js
 * chromeHeight). In a `rehearsal` nothing is recorded: the Director acts the same way, REHEARSAL_PACE
 * times faster, and never waits for the camera.
 */
export function createDirector(tabs, { startedAt, fps, voiced = null, speed: pace = 1, seed = 1, signal, edit = DEFAULT_STYLE, chrome = 0, rehearsal = false }, notes) {
  const speed = rehearsal ? pace * REHEARSAL_PACE : pace;
  /** A length in ms the Scenario fixed, at the Rehearsal's pace in one. */
  const paced = ms => rehearsal && ms !== undefined ? ms / REHEARSAL_PACE : ms;
  const { wide: wideWindows, pointer, elements = [], masks = [], scrolls = [], replaced = [], named = [], switches = [], aims = [] } = notes;
  Object.assign(notes, { elements, masks, scrolls, replaced, named, switches, aims });
  const rand = random(seed), first = tabs.front;
  // Its own stream, so where the hand rests leaves every move, pause and keystroke a seed picks as it was.
  let cursor = { ...restSpot(first.viewport, random(seed)), tab: first.id };
  // The `aims` so far, in their Tab's CSS pixels, tell before an action whether the camera moves for
  // it, and hold back what a press brought until the press is seen whole (cursor.js afterPress).
  /**
   * The Timeline so far, as far as the camera needs it: the Tabs, which is in front from when, each
   * navigation of a Tab still open, one still loading ending at Infinity, the switches, scrolls and aims,
   * and each Dialog and menu seen so far, a popup's included.
   */
  const timelineSoFar = () => {
    const list = tabs.list(), seconds = ms => (ms - startedAt) / 1000;
    const fronts = tabs.fronts.filter(front => front.ms > startedAt).map(front => ({ type: 'front', t: seconds(front.ms), tab: front.tab }));
    const opened = list.map(({ id, opener, viewport, closedMs }) => ({ id, opener, viewport, closed: closedMs ? seconds(closedMs) : null }));
    return {
      viewport: list[0].viewport, tabs: list.map(({ id, opener, viewport }) => ({ id, opener, viewport })),
      events: [
        ...list.filter(tab => !tab.closedMs).flatMap(tab => navigationsSince(tab.page, startedAt).map(navigation => ({ type: 'navigate', ...navigation, tab: tab.id }))),
        ...list.flatMap(tab => openedSoFar(tab.page, startedAt).map(event => ({ ...event, tab: tab.id }))),
        ...fronts, ...popupDialogs(opened, fronts, list[0].viewport),
        ...switches.map(glide => ({ type: 'switch', ...glide })), ...scrolls.map(({ t, end }) => ({ type: 'scroll', t, end })),
        ...aims,
      ],
    };
  };
  // The camera as Render will lay out the Final (stage.js cameraStage), with the chrome it draws.
  const stage = cameraStage(layout(edit, first.viewport, chrome));
  const clock = clockOf({ startedAt, voiced, edit, stage, timelineSoFar, rehearsal }, notes, () => tabs.front.id), { wait, time, fastForward, say, hideCursor } = clock;
  const pause = name => wait(pauseMs(name, speed, rand));
  /** Moves the front Tab's mouse; where its page cannot see the pointer, the Director notes the path itself. */
  async function point(front, x, y) {
    if (!seenBy({ x, y }, front.viewport)) pointer.push([Date.now(), x, y, front.id]);
    // A popup may close itself while the cursor is on its way; the next action carries the cursor on.
    await front.page.mouse.move(x, y).catch(error => { if (!front.page.isClosed()) throw error; });
  }
  // Whether the front Tab's mouse is where the cursor is.
  let placed = false;
  /** Puts the front Tab's mouse where the cursor rests, unless it is there; a failed move leaves it to the next action that needs it. */
  async function rest(front) {
    if (placed) return;
    placed = true;
    await point(front, cursor.x, cursor.y).catch(error => { placed = false; throw error; });
  }
  // A person's hand rests on the page from the start of the Take, and the first action starts from it,
  // never sweeping in from the corner over the page's menus. The page hears of it only once the Director
  // runs, a moment into Capture, so the Director notes it from Capture's start, where the Final draws it
  // from its first frame. A Cursor hidden from the start rests once an action shows it, so the page
  // reacts to no hover the viewer can't see.
  let restNoted = false;
  /** Notes that the cursor rests where the seed put it from Capture's start, so the Final draws it there from its first frame. */
  const noteRest = ({ x, y }) => {
    if (restNoted) return;
    restNoted = true;
    pointer.push([startedAt, x, y, first.id]);
  };
  const firstRest = tabs.ready(first.page).then(async () => {
    if (clock.cursorHidden()) return;
    const at = cursor;
    await rest(first);
    noteRest(at);
  }).catch(() => {});
  /**
   * Shows the Cursor again where it rests. One hidden before the cursor first rested has rested there all
   * along in the Final, so it fades in there rather than appearing as the next action starts; the page's
   * mouse is put there by that action.
   */
  function showCursor() {
    clock.showCursor();
    if (!placed) noteRest(cursor);
  }
  /**
   * The Tab in front, once it records and the cursor rests on the page. The cursor follows a change of
   * Tab: it stays where it was over the window, so the new page's mouse is moved there, as converted
   * through where a popup sits.
   */
  async function inFront() {
    await firstRest;
    const front = tabs.front;
    await tabs.ready(front.page);
    if (cursor.tab !== front.id) {
      const all = tabs.list(), at = carried(cursor, cursor.tab, front.id, windowMaps(all, all[0].viewport));
      cursor = { ...at, tab: front.id };
      placed = true;
      await point(front, at.x, at.y);
    }
    return front;
  }
  async function glide(to, { size, duration, drag, through } = {}) {
    clock.assertCursorShown();
    const front = await inFront();
    const path = reach(cursor, to, { size, duration, speed, drag, rand, through });
    // Progress follows the clock, so a page slow to take each move cannot stretch the move.
    const start = Date.now();
    for (let i = 1, t = 0; t < 1; i++) {
      await wait(start + i * 1000 / fps - Date.now());
      t = path.duration ? Math.min(1, (Date.now() - start) / path.duration) : 1;
      const { x, y } = path.at(t);
      await point(front, x, y);
    }
    cursor = { x: to.x, y: to.y, tab: front.id };
    placed = true;
  }
  /** Glides to (x, y) in the front Tab's CSS pixels, its end a `glide` the camera shows (edit.js cameraTargets). */
  const move = (x, y, duration) => act({}, async () => {
    const aim = { type: 'glide', box: { x, y, width: 0, height: 0 }, tab: tabs.front.id };
    const { setOff, reached } = await glideFor({ x, y }, { duration }, aim);
    aims.push({ ...aim, t: reached, setOff });
  });
  // Clicks, typing, drags and cursor shapes are recorded by the in-page probe; only deliberate camera choices live here.
  // An action the camera follows first waits until the camera may take it after a page change (cameraFree):
  // one the Cursor glides to sets off once the camera is free (`ahead` 0), any other comes `lead` later.
  // `following` tells the glide inside whether the camera follows the action it is for.
  let following = false;
  async function act({ focus: follow = true }, action, { ahead } = {}) {
    if (follow !== false) await clock.cameraFree(ahead);
    const start = time(), was = following;
    following = follow !== false;
    try {
      const result = await action();
      if (follow !== false) clock.actionEnded();
      return result;
    } finally {
      following = was;
      if (follow === false) wideWindows.push({ start, end: time() });
    }
  }
  const { glideMs, setOff: settingOff, cameraIn, seenWhole } = pressPace({
    clock, edit, stage, speed, rand,
    focus: notes.focus, wide: wideWindows, timelineSoFar, following: () => following, rehearsal,
  });
  /**
   * Glides onto `to`, `size` across, for `aim`: over `duration` ms, or as long as pressPace glideMs paces
   * it, once that is known. Returns when the Cursor set off (`setOff`) and came to rest (`reached`).
   */
  async function glideFor(to, { size, duration, drag } = {}, aim) {
    const ms = paced(duration) ?? glideMs(cursor, to, size, aim), setOff = settingOff();
    await glide(to, { size, duration: ms, drag });
    return { setOff, reached: time() };
  }
  /** The located target, refused unless it is in the Tab in front: a person can't click a tab they can't see. */
  async function located(locator, action) {
    return inTab(locator, await inFront(), `${action} target`);
  }
  /**
   * `locator`, or the CSS selector, in the `front` Tab, refused when it is in a Tab behind or on a page
   * Capture does not follow, naming `what` it is. A popup that closes itself after a click is still in
   * front until it has closed.
   */
  function inTab(locator, front, what) {
    const target = typeof locator === 'string' ? front.page.locator(locator) : locator;
    if (target.page() !== front.page) {
      const tab = tabs.of(target.page());
      throw new Error(tab
        ? `${what} is in Tab ${tab.id}, behind Tab ${front.id} in front; bring it in front first with d.switchTo(page), or, when Tab ${front.id} closes itself, as a popup may after a click, wait until it has closed with await popup.waitForEvent('close')`
        : `${what} is on a page Capture does not follow; use d.page, or a page the demo opened`);
    }
    return target;
  }
  /**
   * Moves onto a target, landing a little off its center, measured through any iframes it is in.
   * Returns the target and the `position` that makes Playwright press where it landed: Playwright
   * counts it from the padding edge of its own box, which is off inside a cross-origin iframe. Where
   * Playwright's box is off, it would also check the wrong spot for what the press hits, so `share`,
   * where it landed as a share of the box, is returned for the Director to check instead, with when the
   * Cursor set off and came to rest (glideFor).
   */
  async function approach(locator, duration, action, type = 'click') {
    const target = await located(locator, action);
    const [box, seen, style] = await Promise.all([
      boxOnPage(target), target.boundingBox(),
      target.evaluate(e => { const style = getComputedStyle(e); return { left: parseInt(style.borderLeftWidth, 10) || 0, top: parseInt(style.borderTopWidth, 10) || 0, fontSize: parseFloat(style.fontSize) }; }),
    ]);
    if (!box || !seen) throw new Error(`${action} target has no visible bounding box`);
    const point = landing(box, rand), size = Math.min(box.width, box.height), tab = tabs.front.id, aim = { type, box, tab, ...(style.fontSize > 0 && { fontSize: style.fontSize }) };
    const { setOff, reached } = await glideFor(point, { size, duration }, aim);
    const placed = ['x', 'y', 'width', 'height'].every(key => Math.abs(seen[key] - box[key]) < 0.5);
    return { target, aim, setOff, reached, position: { x: point.x - seen.x - style.left, y: point.y - seen.y - style.top }, share: !placed && { x: (point.x - box.x) / box.width, y: (point.y - box.y) / box.height } };
  }
  /** Glides onto a point of the page in front, which has no element to check, such as one on a canvas; the camera takes what lies there, as the press will. */
  async function approachPoint(at, duration) {
    const { id: tab, page } = await inFront();
    const box = await grabbed(page, at) ?? { x: at.x, y: at.y, width: 0, height: 0 }, aim = { type: 'click', box, tab };
    return { page, aim, ...await glideFor({ x: at.x, y: at.y }, { duration }, aim) };
  }
  /** The box of what a press at `at` grabs, or null where the probe finds nothing. */
  const grabbed = (page, at) => page.evaluate(point => window.__cuetakeProbe?.grabbed(point) ?? null, { x: at.x, y: at.y }).catch(() => null);
  /** Waits until the target is enabled and is what a press at `share` of its box hits, as Playwright's click waits. */
  async function unblocked(target, share, action) {
    for (const deadline = Date.now() + 10_000; ;) {
      const blocker = await target.evaluate((e, share) => {
        if (e.matches(':disabled')) return 'disabled';
        const r = e.getBoundingClientRect(), hit = e.getRootNode().elementFromPoint(r.x + share.x * r.width, r.y + share.y * r.height);
        return !hit || hit === e || e.contains(hit) ? null : `covered by <${hit.localName}${hit.id ? `#${hit.id}` : ''}>`;
      }, share);
      if (!blocker) return;
      if (Date.now() > deadline) throw new Error(`${action} target is ${blocker} where the Director landed`);
      await wait(100);
    }
  }
  /** Clicks an element, or a point { x, y } of the page in front. `button: 'right'` opens the page's context menu instead, and `double: true` presses twice, as a double-click. */
  function click(locator, opts) {
    const { duration, button = 'left', double = false, ...rest } = options(opts, 'duration');
    return act(rest, async () => {
      const { target, page = target.page(), aim, setOff, reached, position, share } = isPoint(locator) ? await approachPoint(locator, duration) : await approach(locator, duration, 'Click');
      // A person's pause on the target, during which the Director checks what the press will hit, as
      // Playwright's click does, so the Cursor rests only the pause unless the check takes longer.
      await Promise.all([pause('beforePress'), cameraIn(), share ? unblocked(target, share, 'Click') : target?.click({ position, button, trial: true })]);
      // The mouse, already where the Cursor landed, presses there, so the click returns without waiting for a
      // page it loads, as Playwright's click would: a d.fastForward after it covers the load, and the next
      // action the camera follows waits for the load anyway (cameraFree). A person holds the button for a
      // moment, so the Cursor's press shows. A popup may close itself on the click.
      for (let clickCount = 1; clickCount <= (double ? 2 : 1); clickCount++) {
        if (clickCount > 1) await wait(pauseMs('betweenPresses', speed, rand));
        const press = time();
        await page.mouse.down({ button, clickCount });
        await wait(pauseMs('press', speed, rand));
        await page.mouse.up({ button, clickCount }).catch(error => { if (!page.isClosed()) throw error; });
        aims.push({ ...aim, t: press, end: time(), setOff, reached });
      }
      await seenWhole();
    }, { ahead: 0 });
  }
  /**
   * Presses a key or combination on whatever has focus; the page sees it, and a Shortcut reaches the
   * Timeline from there. A `name` is noted with the span of the press (`named`), for the Shortcut in it.
   */
  function press(keys, opts) {
    const { name, ...rest } = options(opts);
    return act(rest, async () => {
      const { page } = await inFront();
      await pause('beforeKey');
      const start = time();
      await page.keyboard.press(keys, { delay: pauseMs('press', speed, rand) }).catch(error => { if (!page.isClosed()) throw error; });
      if (name) named.push({ t: start, end: time(), tab: tabs.front.id, name: String(name) });
      await pause('afterKey');
    });
  }
  /** Rests the cursor on a target without pressing, so the page shows its hover state. */
  function hover(locator, opts) {
    const { duration, ...rest } = options(opts, 'duration');
    return act(rest, async () => {
      const { aim, setOff, reached } = await approach(locator, duration, 'Hover', 'glide');
      aims.push({ ...aim, t: reached, setOff });
    });
  }
  /**
   * Types into a field, clicking it first unless it has focus already, or holds what has, as a person
   * types on where the caret is, such as in a search a Shortcut opened. `replace: true` first selects
   * what the field holds, as a person does with Select All, so the first character replaces it and the
   * field never shows empty; with no text, it empties the field. That Select All is typing, not a
   * Shortcut (`replaced`).
   */
  function type(locator, text, opts) {
    const { msPerChar: fixed, replace = false, ...rest } = options(opts, 'msPerChar'), msPerChar = paced(fixed) ?? 70 / speed;
    return act(rest, async () => {
      const field = await located(locator, 'Type'), focused = await field.evaluate(holdsFocus);
      // Typing on a field the Cursor does not glide to takes the camera `lead` after it is free, as a shot does.
      if (!focused) await click(locator, rest);
      else if (following) await clock.cameraFree();
      const { page } = await inFront(), chars = [...text], delays = typingDelays(text, msPerChar, rand);
      if (replace) {
        const target = await located(locator, 'Type'), other = await target.evaluate(focusedNotTextField);
        if (other) throw new Error(`d.type(${target}, { replace: true }) needs a text field, but ${focused ? '' : 'after the click '}${other} has focus`);
        await pause('beforeKey');
        const start = time();
        await page.keyboard.press('ControlOrMeta+A', { delay: pauseMs('press', speed, rand) });
        replaced.push({ t: start, end: time(), tab: tabs.front.id });
        await pause('afterKey');
        if (!chars.length) await page.keyboard.press('Backspace');
      }
      const start = time(), [box, fontSize] = await Promise.all([boxOnPage(field), field.evaluate(e => parseFloat(getComputedStyle(e).fontSize)).catch(() => NaN)]);
      for (let i = 0; i < chars.length; i++) {
        if (i) await wait(delays[i - 1]);
        await page.keyboard.type(chars[i]);
      }
      if (box) aims.push({ type: 'type', t: start, end: time(), box, tab: tabs.front.id, ...(fontSize > 0 && { fontSize }) });
    }, { ahead: 0 });
  }
  /** Drags from one point to another, through the `via` points on the way, stopping at those with a `hold`. */
  function drag(from, to, opts) {
    const { duration, via, ...rest } = options(opts, 'duration');
    return act(rest, async () => {
      const strokes = dragStrokes(via, to, clock), { id: tab, page: front } = await inFront(), box = await grabbed(front, from);
      const aim = { type: 'drag', from: { x: from.x, y: from.y }, to: { x: to.x, y: to.y }, ...(box && { box }), tab };
      const { setOff, reached } = await glideFor(from, {}, aim);
      const { page } = await inFront();
      await Promise.all([pause('beforePress'), cameraIn()]);
      const press = time();
      await page.mouse.down();
      try {
        await pause('afterGrab');
        for (const { through, to, stay } of strokes) {
          await glide(to, { duration: paced(duration), drag: true, through });
          await stay?.();
        }
        await pause('beforeDrop');
      } finally { await page.mouse.up(); }
      aims.push({ ...aim, t: press, end: time(), setOff, reached });
      await seenWhole();
    }, { ahead: 0 });
  }
  /**
   * Masks every element `locator` matches, in any Tab, from now until `end()` is called or the Take
   * ends: `blur` and `cover` hide it, `spotlight` dims the page around it, `highlight` tints it. With
   * `text`, it masks only the passage that matches inside each element, a box per line it covers.
   * Capture records each element's box, or each match's line boxes, as it moves; a blur or cover made
   * before the Director first waits or acts covers the Take from its first frame. Other options are
   * the effect's parameters (masks.js).
   */
  async function mask(locator, opts) {
    const { effect, params, text } = maskOptions(opts);
    const target = typeof locator === 'string' ? tabs.front.page.locator(locator) : locator, tab = tabs.of(target.page());
    if (!tab) throw new Error('d.mask target is on a page Capture does not follow; mask on d.page, or on a page the demo opened');
    const t = hides(effect) && clock.opening() ? 0 : time();
    await tabs.ready(tab.page);
    const id = elements.length;
    const watch = () => target.evaluateAll((found, [id, text]) => window.__cuetakeProbe?.watch(id, found, text) ?? false, [id, passageToJson(text)]);
    if (!await watch()) throw new Error(`d.mask could not follow ${target} in Tab ${tab.id}: Capture's probe is not running in its frame`);
    // The page may replace the element, or navigate; watching again follows what the locator matches now.
    return followMask({ id, tab: tab.id, name: String(target), text, t, effect, params }, notes, { watch, skip: () => target.page().isClosed(), signal, time });
  }
  /**
   * The Director's plan to scroll to `target` (scrollPlan), with where the element's frame shows on the
   * page and whether that frame is an iframe; null when the element has no visible box.
   */
  async function scrollSteps(target, block, inline) {
    const handle = await target.elementHandle();
    try {
      const frame = await handle.ownerFrame(), map = await placeOf(frame), framed = Boolean(frame.parentFrame());
      const point = { x: (cursor.x - map.x) / map.sx, y: (cursor.y - map.y) / map.sy };
      const plan = await handle.evaluate(scrollPlan, { block, inline, point, margin: SCROLL_MARGIN });
      if (!plan) return null;
      if (framed) for (const step of plan.steps) if (step.page) step.name = "the iframe's page";
      return { map, framed, steps: plan.steps };
    } finally { await handle.dispose(); }
  }
  /** Turns the wheel by `delta` CSS px over `duration` ms, a little each frame, starting fast and settling long. */
  async function wheel(page, delta, duration) {
    const start = Date.now(), sent = { x: 0, y: 0 };
    for (let i = 1, t = 0; t < 1; i++) {
      await wait(start + i * 1000 / fps - Date.now());
      t = duration ? Math.min(1, (Date.now() - start) / duration) : 1;
      const k = ease(t), step = { x: Math.round(delta.x * k) - sent.x, y: Math.round(delta.y * k) - sent.y };
      if (!step.x && !step.y) continue;
      sent.x += step.x; sent.y += step.y;
      await page.mouse.wheel(step.x, step.y);
    }
    await page.evaluate(ms => new Promise(done => { requestAnimationFrame(() => requestAnimationFrame(done)); setTimeout(done, ms); }), DRAWN_MS).catch(() => {});
  }
  /**
   * Scrolls until the element shows where `block` (vertically) and `inline` (horizontally) put it in
   * what scrolls it, as a person turns a wheel or swipes a trackpad: the page first, then each container
   * inside it, each moving both ways at once where it scrolls both. Before the wheel turns, the cursor
   * glides onto the page or container being scrolled when it rests outside what shows of it, or a wheel
   * where it rests would scroll something else; one already over it stays. A container that cannot go farther
   * stops there; one that does not move at all fails the Take. Returns the element's box on the page. `within` is for Apps, and refused.
   */
  async function scroll(locator, opts) {
    const { duration, block = 'start', inline = 'nearest', within } = options(opts, 'duration');
    if (within !== undefined) throw new Error("d.scroll takes within only in a Take of Apps, to name the container to search for an element the App has not exposed yet; on a page, remove it");
    // A scroll may move the pointer onto a container, so it needs the Cursor shown, whether or not it does.
    clock.assertCursorShown();
    for (const [name, value] of [['block', block], ['inline', inline]]) if (!ALIGNS.includes(value)) throw new Error(`d.scroll needs ${name} ${ALIGNS.map(a => `'${a}'`).join(', ')}, not '${value}'`);
    const target = await located(locator, 'Scroll');
    // The camera heads out for the scroll only once the action before it is seen whole.
    await clock.beforeScroll();
    const times = new Map(), sent = new Map(), start = time();
    // Each failure names the call, so a Scenario with many scrolls says which one failed and when.
    const fail = text => new Error(`d.scroll(${target}) at ${start.toFixed(1)} s ${text}`);
    const startBox = await boxOnPage(target);
    let first = true, plan = await scrollSteps(target, block, inline);
    if (!plan) throw fail('found no visible box for its element; wait until it shows, such as with await locator.waitFor()');
    const begun = plan;
    for (;;) {
      const { map, steps } = plan;
      const step = steps.find(({ index, delta }) => {
        const far = Math.max(Math.abs(delta.x), Math.abs(delta.y)), done = times.get(index) ?? 0;
        return far >= 1 && (done === 0 || (done === 1 && far > CORRECTION_PX));
      });
      if (!step) break;
      const front = await inFront(), { page } = front;
      await rest(front);
      if (step.aim === false) throw fail(`cannot reach ${step.name}: no part of it a wheel would scroll shows`);
      if (step.aim) await glide(onPage(map, { ...step.aim, width: 0, height: 0 }));
      await wheel(page, step.delta, first && duration !== undefined ? paced(duration) : scrollMs(Math.hypot(step.delta.x, step.delta.y), { speed }));
      first = false;
      times.set(step.index, (times.get(step.index) ?? 0) + 1);
      const total = sent.get(step.index) ?? { x: 0, y: 0 };
      sent.set(step.index, { x: total.x + step.delta.x, y: total.y + step.delta.y });
      plan = await scrollSteps(target, block, inline);
      if (!plan) throw fail(`lost its element: it no longer has a visible box, as when the page replaces or hides it; ${SETTLE}`);
      const after = plan.steps[step.index];
      if (after?.at.x === step.at.x && after?.at.y === step.at.y) {
        throw fail(`moved nothing: a wheel at (${Math.round(cursor.x)}, ${Math.round(cursor.y)}) did not scroll ${step.name}; the page may take the wheel itself, or something lies over it`);
      }
    }
    if (!first) {
      // The camera goes wide before the page moves and stays wide until it stops (camera.js).
      scrolls.push({ t: start, end: time() });
      await pause('afterScroll');
    }
    const box = await boxOnPage(target), { viewport } = tabs.front;
    if (!box || offView(box, viewport)) {
      // Where everything ended, read with the box: the page may have moved during the pause after the wheel.
      const end = await scrollSteps(target, block, inline) ?? plan;
      const containers = begun.steps.map(step => ({ step, last: end.steps[step.index] }))
        .filter(({ step, last }) => last?.name === step.name && (sent.has(step.index) || last.at.x !== step.at.x || last.at.y !== step.at.y))
        .map(({ step, last }) => ({ name: step.name, from: step.at, to: last.at, sent: sent.get(step.index) ?? null }));
      throw fail(`could not bring the element into view: ${outOfView({ startBox, box, startMap: begun.map, map: end.map, viewport, framed: end.framed, containers })}`);
    }
    return box;
  }
  /**
   * Puts the camera on a box in the CSS pixels of the Tab in front, or on a locator's box (a CSS
   * selector works too) as it shows there when the shot starts (clockOf focus). A locator of a Tab
   * behind is refused, as an action refuses it: its box would be framed over the Tab in front.
   */
  function focus(target, opts) {
    const locator = typeof target === 'string' || (!isAppLocator(target) && typeof target?.boundingBox === 'function');
    if (!locator && !isBox(target)) throw new Error(`d.focus needs a locator or a box { x, y, width, height } of finite numbers, but got ${notBox(target)}`);
    return locator ? clock.focus(null, opts, () => locatedBox(target)) : clock.focus(target, opts);
  }
  /** Marks this moment (clockOf mark), with the box of a locator (a CSS selector works too) as it shows now, or a box in the CSS pixels of the Tab in front. */
  async function mark(name, target) {
    const locator = typeof target === 'string' || typeof target?.boundingBox === 'function';
    if (!locator) return clock.mark(name, target);
    const { box, tab } = await locatedBox(target, 'mark');
    clock.mark(name, box, tab);
  }
  /** The box of the locator a `call` was given on the page in front, and that Tab, refused unless the box shows there. */
  async function locatedBox(locator, call = 'focus') {
    const front = tabs.front, target = inTab(locator, front, `d.${call}'s locator`);
    const box = await boxOnPage(target);
    if (!box) throw new Error(`d.${call}(${target}) found no visible box for its element; wait until it shows, such as with await locator.waitFor()`);
    if (offView(box, front.viewport)) throw new Error(`d.${call}(${target}) found its element outside the page's view; scroll to it first with d.scroll(locator), which returns its box`);
    return { box, tab: front.id };
  }
  /**
   * Brings a Tab back in front, such as the one a closed tab's demo continues in. A tab of the window comes
   * in front as a person brings it: the Director glides to its tab in the bar, where the built-in chrome
   * draws it, presses it, and the window shows it as the button comes up. The browser's pointer cannot
   * reach the chrome, so the Director notes the glide it spent the time on (`switches`), and Render draws
   * it onto the Edit's chrome (ADR 0018). The camera is wide before it glides, as before a scroll. A popup
   * window comes in front at once, the cursor staying where it was, and so does the tab the window already
   * shows beneath a popup in front, whose tab is already marked; a Tab in front needs nothing.
   */
  async function switchTo(page) {
    // A switch of Tab is an action the viewer sees, though it need not wait.
    clock.state.waited = true;
    const tab = tabs.of(page), all = tabs.list(), viewport = all[0].viewport;
    if (tab && tab === tabs.front) return;
    // The tab the window shows: the one in front, or the one beneath the popup in front.
    let shown = tabs.front;
    while (isPopup(shown, viewport) && all[shown.opener]) shown = all[shown.opener];
    if (!tab || tab.closedMs || isPopup(tab, viewport) || tab === shown) {
      await tabs.switchTo(page);
      await inFront();
      return;
    }
    clock.assertCursorShown();
    await clock.beforeScroll();
    const front = await inFront();
    const strip = all.filter(other => !other.closedMs && !isPopup(other, viewport)), box = tabBoxes(viewport.width, strip.length, strip.indexOf(shown), strip.indexOf(tab))[strip.indexOf(tab)];
    // The tabs lie in the bar above the page, in the window's CSS pixels, and over a popup in front in its own.
    const spot = { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2 - barHeight) };
    const aim = carried(spot, tab.id, front.id, windowMaps(all, viewport)), t = time();
    await glide(aim, { size: box.height });
    await pause('beforePress');
    const press = time();
    await wait(pauseMs('press', speed, rand));
    const end = time();
    await tabs.switchTo(page);
    switches.push({ t, press, end, tab: front.id, to: tab.id, x: aim.x, y: aim.y });
    await inFront();
    await pause('afterRelease');
  }
  return {
    /** The Tab in front. */
    get page() { return tabs.front.page; },
    wait: clock.holdFor, time, at: clock.holdUntil, move, hover, click, press, type, drag, scroll, focus, mark, say, fastForward, mask, switchTo, hideCursor, showCursor, unmute: clock.unmute, mute: clock.mute,
    [FINISH]: clock.ending,
  };
}
