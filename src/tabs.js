/**
 * Tabs, shared by Node and the render page. Pure functions.
 *
 * A Take shows one Tab or more: the start page and each page the demo opened (ADR 0008). A Tab the
 * size of the viewport is a tab of the same window; any other is a popup window over the Tab that
 * opened it. Each Tab's input is in its own CSS pixels; the window's are those of the viewport, which
 * the camera and the Cursor use.
 *
 * Tabs are the Timeline's `{ id, opener, opened, closed, viewport, start }`, times in Source seconds.
 */
import { afterPress } from './cursor.js';

/**
 * The navigations of the Tabs' pages that changed what a page shows, from the Timeline's `navigate`
 * events (tab-capture.js): each that committed, a page load or reload, a failed one that shows the
 * error page, or a same-document one (`sameDocument`), which commits and ends where it starts. A
 * download commits nothing. Each keeps its times, `t` to `end` around its `commit`, and names its
 * `tab`, the first Tab's when the event names none.
 */
export const pageChanges = events => events.filter(event => event.type === 'navigate' && event.commit !== undefined).map(event => ({ ...event, tab: event.tab ?? 0 }));

/** Whether a navigation, of `pageChanges` or a Tab's capture stats, loads a document: any but a same-document one. */
export const loadsDocument = navigation => !navigation.sameDocument;

/** Whether a Tab is drawn as a popup window rather than as a tab of the window. */
export const isPopup = (tab, viewport) => tab.viewport.width !== viewport.width || tab.viewport.height !== viewport.height;

/**
 * Each popup window as a Dialog, as the Timeline holds it: `{ type: 'dialog', t, end, box, tab, window:
 * true }`, from when it first came in front (the `fronts`, { t, tab }) until it closed, if it did, its box
 * its whole page in its own CSS pixels; Render adds the chrome it draws above it (final-camera.js).
 */
export function popupDialogs(tabs, fronts, viewport) {
  return tabs.filter(tab => isPopup(tab, viewport)).flatMap(tab => {
    const front = fronts.filter(f => f.tab === tab.id).toSorted((a, b) => a.t - b.t)[0];
    return front ? [{ type: 'dialog', t: front.t, ...(tab.closed !== null && tab.closed !== undefined && { end: tab.closed }), box: { x: 0, y: 0, width: tab.viewport.width, height: tab.viewport.height }, tab: tab.id, window: true }] : [];
  });
}

/**
 * Where each Tab's CSS pixels sit in the window's, as `{ x, y, scale }` by Tab id. A popup's page is
 * centered over its opener's page and scaled down to fit it, unless the Edit's `placement` ([{ tab, x,
 * y }], in the opener's CSS pixels) names where; the popups it opened move with it.
 */
export function windowMaps(tabs, viewport, placement = []) {
  const byId = new Map(tabs.map(tab => [tab.id, tab])), maps = new Map();
  const mapOf = (tab, depth = 0) => {
    if (maps.has(tab.id)) return maps.get(tab.id);
    let map = { x: 0, y: 0, scale: 1 };
    const opener = byId.get(tab.opener);
    if (isPopup(tab, viewport) && opener && depth < 32) {
      const outer = mapOf(opener, depth + 1), room = opener.viewport, { width, height } = tab.viewport;
      const scale = Math.min(1, room.width / width, room.height / height);
      const placed = placement.find(p => p.tab === tab.id);
      const x = placed?.x ?? (room.width - width * scale) / 2, y = placed?.y ?? (room.height - height * scale) / 2;
      map = { x: outer.x + x * outer.scale, y: outer.y + y * outer.scale, scale: scale * outer.scale };
    }
    maps.set(tab.id, map);
    return map;
  };
  for (const tab of tabs) mapOf(tab);
  return maps;
}

/**
 * The Tabs shown with Tab `front` in front, as a function of `front`: the tab of the window beneath it,
 * then the popup windows up to it, opener first.
 */
function stacks(tabs, viewport) {
  const byId = new Map(tabs.map(tab => [tab.id, tab]));
  const popup = id => byId.has(id) && isPopup(byId.get(id), viewport);
  return front => {
    const chain = [front];
    for (let id = front; popup(id) && byId.has(byId.get(id).opener) && chain.length < 32;) chain.unshift(id = byId.get(id).opener);
    return chain;
  };
}

/**
 * The tab strip the window's chrome draws (ADR 0018), or null when the Take never shows a second tab of
 * the window, only popup windows or one Tab. A Take that does draws it from its first frame, so the
 * chrome keeps its height throughout. `at(t)` lists, at Source time `t`, the tabs of the window open
 * then, in the order they opened, each as `{ tab, title, favicon, front }`: the title and favicon its
 * page had then (the Timeline's `tabTitle` events; `favicon` indexes the Timeline's `favicons`, here
 * resolved to its data URL, or null), '' and null until its page names itself, and `front` for the tab
 * the window shows, the one in front or beneath the popup in front. A tab a click opens or closes, or
 * brings in front, does so once the click is seen whole (cursor.js afterPress), as the window shows it. The tab a switch heads for (the
 * Timeline's `switch` events) also has `next`, from its glide's start until the window shows it: 0 to 1
 * over the first NEXT_SECONDS, eased, or by the press where the glide is shorter, in twelfths, so a
 * chrome can scroll it into view as the Cursor heads there.
 */
const NEXT_SECONDS = 0.4;

export function tabStrip({ tabs, events = [], viewport, favicons = [] }) {
  const windowTabs = tabs.filter(tab => !isPopup(tab, viewport));
  if (windowTabs.length < 2) return null;
  const stackOf = stacks(tabs, viewport);
  const seen = afterPress(events);
  const fronts = events.filter(event => event.type === 'front').map(event => ({ ...event, t: seen(event.t) })).toSorted((a, b) => a.t - b.t);
  const titles = events.filter(event => event.type === 'tabTitle').toSorted((a, b) => a.t - b.t);
  const switches = events.filter(event => event.type === 'switch');
  return {
    at(t) {
      const front = stackOf(fronts.findLast(event => event.t <= t)?.tab ?? tabs[0].id)[0];
      const heading = switches.find(event => event.t <= t && t < event.end);
      const k = heading && Math.min(1, (t - heading.t) / Math.min(NEXT_SECONDS, heading.press - heading.t));
      return windowTabs.filter(tab => seen(tab.opened) <= t && (tab.closed === null || seen(tab.closed) > t)).map(tab => {
        const named = titles.findLast(event => event.tab === tab.id && event.t <= t);
        const shown = { tab: tab.id, title: named?.title ?? '', favicon: favicons[named?.favicon] ?? null, front: tab.id === front };
        return heading?.to === tab.id ? { ...shown, next: Math.round(k * k * (3 - 2 * k) * 12) / 12 } : shown;
      });
    },
  };
}

/**
 * What the Final shows of the Tabs through the Take. `at(t)` lists, at Final time `t`, what to draw in
 * order, each as `{ tab, popup, opacity, scale }`: the tab the window shows (two while one fades into
 * the next), then each popup window over it, opener first. The window shows the Tab in front, or, while
 * a popup is in front, the tab beneath it; the popups between them show over it. `cuts` are the Final
 * times the window starts showing another tab, and `switched` the times it shows that tab whole, once
 * its transition has played: the camera holds what it framed until then (camera.js), so a click that
 * opens a tab is seen zoomed through the fade. `navigations` are the Final spans { start, end } of each
 * navigation of a page drawn as it starts (pageChanges: a page load until it has loaded, a
 * same-document one for an instant), which the camera steps back for (camera.js) once the click that
 * brought it is seen whole. `hidden` lists each moment a Tab stops showing, `{ tab, t }` in Final time:
 * the window has shown another tab whole, a popup goes from over it, or the Tab closes; the camera
 * leaves what it framed on that Tab then.
 * `glides` are the Final spans { start, end } of each switch to a tab of the strip, from the start of
 * the Cursor's glide to its release, which the camera is wide for like a scroll, so the strip shows as
 * the Cursor reaches it.
 *
 * Tabs switch in Source time (the Timeline's `front` events; the first Tab is in front until one), and
 * a page changes or a Tab closes where its event says, except that what a click or drag brings comes
 * once the Cursor has sprung back from that press (cursor.js afterPress), so the press is seen whole
 * under the camera before the window shows anything else; their transitions keep their pace in Final time: `style` is the Edit's `tabs`, whose `transition` is
 * 'cut' or `{ fade }` seconds, and whose `popupAnimation` (`{ duration, scale }`, or false) scales and
 * fades a popup window in as it comes to show and out as it goes.
 */
export function tabTrack({ tabs, events = [], viewport }, style, map) {
  const byId = new Map(tabs.map(tab => [tab.id, tab]));
  const stackOf = stacks(tabs, viewport);
  const seen = afterPress(events);
  const fronts = events.filter(event => event.type === 'front').map(event => ({ ...event, t: seen(event.t) })).toSorted((a, b) => a.t - b.t);
  const states = [{ t: 0, stack: stackOf(tabs[0]?.id ?? 0) }, ...fronts.map(event => ({ t: map.outputAt(event.t), stack: stackOf(event.tab) }))];
  // Each time the window shows another tab, with the one it showed before.
  const switches = states.flatMap((state, i) => i && state.stack[0] !== states[i - 1].stack[0] ? [{ t: state.t, before: states[i - 1].stack[0] }] : []);
  // Each popup's spans of the Final while it shows: [from, until), until Infinity while still showing.
  const spans = new Map();
  states.forEach((state, i) => {
    const until = states[i + 1]?.t ?? Infinity;
    for (const id of state.stack.slice(1)) {
      const list = spans.get(id) ?? [], last = list.at(-1);
      if (last && last.until === state.t) last.until = until; else list.push({ from: state.t, until });
      spans.set(id, list);
    }
  });
  const depth = id => stackOf(id).length;
  const fade = typeof style?.transition === 'object' ? style.transition.fade ?? 0 : 0;
  const animation = style?.popupAnimation || null, duration = animation?.duration ?? 0, smallest = animation?.scale ?? 1;
  const at = t => {
    const k = states.findLastIndex(state => state.t <= t), shown = [];
    const switched = switches.findLast(({ t: at }) => at <= t);
    if (fade > 0 && switched && t - switched.t < fade) {
      shown.push({ tab: switched.before, popup: false, opacity: 1, scale: 1 }, { tab: states[k].stack[0], popup: false, opacity: (t - switched.t) / fade, scale: 1 });
    } else shown.push({ tab: states[k].stack[0], popup: false, opacity: 1, scale: 1 });
    const popups = [];
    for (const [id, list] of spans) for (const { from, until } of list) {
      const progress = duration > 0 ? Math.min(1, (t - from) / duration, (until + duration - t) / duration) : t < until ? 1 : 0;
      if (t >= from && progress > 0) popups.push({ tab: id, popup: true, opacity: progress, scale: smallest + (1 - smallest) * progress, from });
    }
    popups.sort((a, b) => depth(a.tab) - depth(b.tab) || a.from - b.from);
    return [...shown, ...popups.map(({ from, ...drawn }) => drawn)];
  };
  const navigations = pageChanges(events).map(({ t, end, tab }) => ({ start: map.outputAt(seen(t)), end: map.outputAt(Math.max(end, seen(t))), tab }))
    .filter(navigation => at(navigation.start).some(drawn => drawn.tab === navigation.tab))
    .map(({ start, end }) => ({ start, end })).toSorted((a, b) => a.start - b.start);
  // The tab the window showed is drawn until the next has faded in over it; a popup goes from over it at once.
  const hidden = [
    ...states.flatMap((state, i) => i ? states[i - 1].stack.filter(id => !state.stack.includes(id)).map(tab => ({ tab, t: state.t + (tab === states[i - 1].stack[0] && switches.some(({ t }) => t === state.t) ? fade : 0) })) : []),
    ...tabs.filter(tab => tab.closed != null).map(tab => ({ tab: tab.id, t: map.outputAt(seen(tab.closed)) })),
  ].toSorted((a, b) => a.t - b.t);
  // Each switch to a tab of the strip, from the start of its glide to its release (stripSwitches).
  const glides = events.filter(event => event.type === 'switch').map(({ t, end }) => ({ start: map.outputAt(t), end: map.outputAt(end) })).toSorted((a, b) => a.start - b.start);
  return { cuts: switches.map(({ t }) => t), switched: switches.map(({ t }) => t + fade), navigations, hidden, glides, at };
}

/**
 * The Timeline's pointer path and events, and the camera's targets, moved from each Tab's CSS pixels
 * to the window's by `maps` (windowMaps). A sample or item without a `tab` is the first Tab's.
 */
export function inWindow({ pointer = [], events = [] }, targets = [], maps) {
  const mapOf = tab => maps.get(tab ?? 0) ?? { x: 0, y: 0, scale: 1 };
  const point = (m, p) => p && { ...p, x: m.x + p.x * m.scale, y: m.y + p.y * m.scale };
  const box = (m, b) => b && { x: m.x + b.x * m.scale, y: m.y + b.y * m.scale, width: b.width * m.scale, height: b.height * m.scale };
  const placed = item => {
    const m = mapOf(item.tab), moved = { ...item };
    if (typeof item.x === 'number') Object.assign(moved, point(m, { x: item.x, y: item.y }));
    for (const key of ['from', 'to']) if (item[key]) moved[key] = point(m, item[key]);
    if (item.box) moved.box = box(m, item.box);
    if (typeof item.fontSize === 'number') moved.fontSize = item.fontSize * m.scale;
    return moved;
  };
  return {
    pointer: pointer.map(([t, x, y, tab]) => { const m = mapOf(tab); return [t, m.x + x * m.scale, m.y + y * m.scale]; }),
    events: events.map(placed),
    targets: targets.map(placed),
  };
}

/** A point in one Tab's CSS pixels as it sits in another's, through the window (`maps`: windowMaps). */
export function carried(point, from, to, maps) {
  const a = maps.get(from), b = maps.get(to);
  return { x: (a.x + point.x * a.scale - b.x) / b.scale, y: (a.y + point.y * a.scale - b.y) / b.scale };
}

/** Whether a Tab's page sees the pointer at `point`, which it does only over its viewport. */
export const seenBy = (point, viewport) => point.x >= 0 && point.y >= 0 && point.x < viewport.width && point.y < viewport.height;

/**
 * Each switch to a tab of the strip (the Timeline's `switch` events, ADR 0018) as Render draws it, from
 * the input placed in the window's CSS pixels (inWindow) and the cursor `shapes` the pages asked for. The
 * Director glided to where the built-in chrome draws the tab (`x`, `y`), the browser's pointer being
 * unable to reach the chrome; `spotOf(event)` gives where the Edit's chrome draws it, or null where it
 * draws none. The `pointer` path bends onto that spot as it glides there, rests on it through the press,
 * and eases back onto the recorded path as it leaves for the page, joining it where it enters the page;
 * `clicks` presses each tab at its spot, from `press` to `end`; `shapes` shows the arrow from where each
 * glide leaves the page, and the shape a page last asked for from where the pointer enters it again.
 */
export function stripSwitches({ pointer, shapes = [], events }, spotOf) {
  const switches = events.filter(event => event.type === 'switch').toSorted((a, b) => a.t - b.t);
  const clicks = [], overStrip = [], offsets = new Map();
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const share = (part, whole) => whole < 1e-6 ? 1 : Math.min(1, part / whole);
  const asked = t => shapes.findLast(([at]) => at <= t)?.[1] ?? 'default';
  // The offset the Cursor is drawn at as one switch's glide starts, from the one before it when the pointer never reached the page between.
  let held = { x: 0, y: 0 };
  switches.forEach((event, k) => {
    const aimed = { x: event.x, y: event.y }, spot = spotOf(event) ?? aimed;
    const off = { x: spot.x - aimed.x, y: spot.y - aimed.y }, until = switches[k + 1]?.t ?? Infinity;
    clicks.push({ type: 'click', t: event.press, end: event.end, x: spot.x, y: spot.y });
    const leaves = pointer.find(([t, , y]) => t >= event.t && t <= event.press && y < 0);
    overStrip.push([leaves?.[0] ?? event.press, 'default']);
    const start = pointer[pointer.findLastIndex(([t]) => t <= event.t)];
    const from = start ? { x: start[1], y: start[2] } : aimed, before = held;
    // Where the path enters the page again after the press, before the next switch.
    const entry = pointer.find(([t, , y]) => t > event.end && t < until && y >= 0);
    if (entry) overStrip.push([entry[0], asked(entry[0])]);
    pointer.forEach(([t, x, y], i) => {
      if (t < event.t || t >= until || (entry && t >= entry[0])) return;
      const p = { x, y };
      if (t <= event.press) {
        const w = share(distance(p, from), distance(aimed, from));
        offsets.set(i, { x: before.x + (off.x - before.x) * w, y: before.y + (off.y - before.y) * w });
      } else {
        const w = 1 - (entry ? share(distance(p, aimed), distance({ x: entry[1], y: entry[2] }, aimed)) : 0);
        offsets.set(i, { x: off.x * w, y: off.y * w });
      }
    });
    held = entry ? { x: 0, y: 0 } : off;
  });
  return {
    pointer: pointer.map((sample, i) => {
      const off = offsets.get(i);
      return off && (off.x || off.y) ? [sample[0], sample[1] + off.x, sample[2] + off.y, ...sample.slice(3)] : sample;
    }),
    clicks,
    shapes: [...shapes, ...overStrip].sort((a, b) => a[0] - b[0]),
  };
}
