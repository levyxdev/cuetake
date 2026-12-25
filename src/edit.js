import { z } from 'zod';
import { pageChanges } from './tabs.js';
import { SETTLE } from './cursor.js';
import { union } from './camera.js';

/**
 * An Edit holds every choice Render makes; a Scenario's config only seeds the first one. Styling is
 * agent-written and not validated (ADR 0005): defaults fill in what an Edit leaves out, and anything
 * else an item names is passed to its shader or drawing code as a parameter.
 *
 * Drawn things are items: `{ shader }`, `{ draw }` or `{ image }` naming a file (relative to the Take)
 * or a built-in (a name without an extension, see styles.js), plus optional `files` and parameters.
 */
export const EDIT_VERSION = 4;
export const evenSize = z.number().int().min(240).max(7680).refine(n => n % 2 === 0, 'Must be an even pixel count');

/** Times are seconds except clickEffect.duration, which is milliseconds; geometry is CSS pixels. */
export const DEFAULT_STYLE = {
  // The Cursor shrinks to `press` while a button is held; `false` turns that off. It takes a shape only
  // once the page has asked for it `settle` seconds or at a press; 0 shows every shape. It fades out while
  // a field is typed into and back in before the pointer next moves; `hideWhileTyping: false` keeps it
  // (cursor.js). A click shows on the Cursor, so no click effect is drawn unless named.
  cursor: { draw: 'arrow', size: 24, color: '#ffffff', press: 0.8, settle: SETTLE, hideWhileTyping: true },
  clickEffect: false,
  // A short, quiet sound as each press goes down (click-sound.js): CueTake's own click, or the file `src`
  // names, at `volume`. `false` plays none.
  clickSound: { volume: 0.25 },
  // quality is the H.264 quantizer (lower is sharper and larger). shutter is the fraction of each
  // frame over which the camera and the Cursor blur as they move (shutter.js); 0 turns blur off.
  output: { width: 3840, height: 2160, quality: 22, shutter: 0.5 },
  // padding is a fraction of the short side, one number or [top, right, bottom, left]; radius is in 1080p pixels.
  // The window is centered inside the padding, or at its top with `align: 'top'`.
  frame: { padding: 0.03, radius: 12, chrome: { draw: 'browser' }, background: [{ shader: 'fluted' }], effects: [{ shader: 'shadow' }] },
  // See camera.js. The camera plans its Views over the whole Take from its Targets (ADR 0022). Each is
  // framed with `padding` CSS px around it, to the edges of what the camera shows, zooming at most
  // `maxZoom`; a click, typing or drag zooms no further than shows its text at `textSize`, in 1080p pixels
  // (the frame's short side counted as 1080), an App's element whose font size Accessibility does not give
  // taken to hold `appTextSize` points of text, and reads in any View that shows it with the lesser of
  // `padding` and `margin` to its edges at that zoom or more. Zooms below `minZoom` stay wide. The camera
  // sets off for a click or drag as the Cursor sets off for it, and for any other action or a focus
  // `lead` before it, and does not leave a click or drag until the Cursor has sprung back from it (ADR
  // 0019). It stays in one View however long the wait, and goes wide for what is to be seen whole (a
  // Dialog, a page that changed, a scroll, a Tab switch), for a Target more than `farPan` Views away, or
  // once it has been zoomed `zoomedShare` of the Take. `zoomedShare` is a soft budget: the camera keeps
  // within it only by going wide in waits between two places, never in one place, never leaving a Target
  // unread or a Dialog unframed for it, so a Take busy with Targets to read stays zoomed longer (camera.js
  // MAX_PRICE). It rests on a Dialog `dialogRest` once it shows it whole. Its largest move, a zoom in from wide, settles in about 1.5 × `response`, a smaller one sooner
  // (camera.js moveSeconds), and it returns wide `endWide` before the Take ends, before any End card.
  // After a page change it rests wide `rest` once it is wide and the page has loaded.
  // With `inWindow` the camera zooms inside the window's box at zoom 1 instead of across the Final (stage.js).
  camera: { maxZoom: 3, minZoom: 1.2, textSize: 40, appTextSize: 13, padding: 36, margin: 48, lead: 0.6, farPan: 1, dialogRest: 0.8, response: 0.6, rest: 0.3, zoomedShare: 2 / 3, endWide: 1.5, inWindow: false },
  // Shortcuts show as keycaps over the Final, outside the camera, for `duration` seconds after each
  // press; presses of the same keys meanwhile count up. `singleKeys: false` hides a key pressed without
  // Control, Alt, Shift or Meta; a Shortcut's own `show` overrides it. `false` shows none.
  keycaps: { draw: 'keycaps', duration: 1.5, singleKeys: true },
  // Drawn over the Final, outside the camera, while a Line is spoken; `burn: false` keeps them to the
  // subtitle files. A cue over the window that would cover a target the camera frames, or the point a click
  // lands on, moves to the top; one outside the window, such as one placed `below` it, stays put. Rows hold up to `maxChars`, by default what fits 90% of the Final's width at `fontSize`
  // (at most 16 in Chinese, 42 otherwise; narration.js), `maxRows` (1) to a cue, each shown at least
  // `minDuration`.
  subtitles: { draw: 'subtitles', burn: true },
  // The Title: the Take's words (`html`, the Scenario's `title`) drawn above the window throughout the
  // Take, outside the camera, laid out by `{ css }`, a stylesheet or the built-in `title`, and animated by
  // its `shader`, the built-in `rise` unless it names one (styles.js). Without `css` no Title shows, even
  // when the Take has words; a Look holds only the styling, or `false`.
  title: false,
  // The Start card (cards.js): the Take's words (`html`) and `logo` (an image file), which only the Edit
  // holds, laid out over the whole Final before the Take by `{ css }`, a stylesheet or the built-in
  // `start-card`, and animated by its `shader`, the built-in `overture` unless it names one, which hands
  // over to the Take's first frame; for `seconds` (3) or until its own Lines end. Without `css` none shows;
  // a Look holds only the styling, or `false`.
  startCard: false,
  // The End card (cards.js): the Take's words (`html`) and `logo` (an image file), which only the Edit
  // holds, laid out over the whole Final after the Take by `{ css }`, a stylesheet or the built-in
  // `end-card`, and animated by its `shader`, the built-in `finale` unless it names one, which takes the
  // Take's held last frame away; for `seconds` (3) or until its own Lines end. Without `css` none shows; a
  // Look holds only the styling, or `false`.
  endCard: false,
  // Drawn over the Final, outside the camera, while a span that lasts at least `minSeconds` (3) of the Final
  // fast-forwards, or one with `badge: true`, never in one with `badge: false`; `false` shows none.
  fastForwardBadge: { draw: 'fast-forward' },
  // How the Final shows the Tabs (tabs.js): the window cuts to a tab of its own size, or fades over
  // `{ fade }` seconds; a popup window scales and fades in and out over `duration`, from `scale`, unless
  // `popupAnimation` is false. Times are Final seconds.
  tabs: { transition: 'cut', popupAnimation: { duration: 0.2, scale: 0.9 } },
};

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
/** Naming what draws an item starts a new item, so the old drawing's parameters do not leak into it. */
const namesDrawing = value => ['shader', 'draw', 'image', 'css'].some(key => key in value);
/** `over` wins field by field: nested objects merge; anything else, including arrays and `false`, replaces. */
export function merge(base, over) {
  const merged = { ...base };
  for (const [key, value] of Object.entries(over ?? {})) {
    if (value === undefined) continue;
    merged[key] = isObject(value) && isObject(base?.[key]) && !namesDrawing(value) ? merge(base[key], value) : value;
  }
  return merged;
}

// What an item shows of the Take, as opposed to how it is styled: the Title's and each card's words, and a card's logo.
const CONTENT = ['html', 'logo'];

/**
 * The Title, Start card or End card with the Take's `content` (`{ html, logo }`) around the styling `item` names, kept
 * apart from it as the address bar's url is from the frame's styling: content in `item` is dropped, and
 * without content the item is its styling, or `false` when nothing draws it.
 */
export function withContent(item, content = {}) {
  const styling = Object.fromEntries(Object.entries(isObject(item) ? item : {}).filter(([key]) => !CONTENT.includes(key)));
  const own = Object.fromEntries(Object.entries(content).filter(([key, value]) => CONTENT.includes(key) && value !== undefined));
  if (Object.keys(own).length) return { ...('css' in styling ? styling : {}), ...own };
  return 'css' in styling ? styling : false;
}

/** What the Title, Start card or End card `item` shows of the Take: its `html` and `logo`. */
export const contentOf = item => Object.fromEntries(Object.entries(isObject(item) ? item : {}).filter(([key]) => CONTENT.includes(key)));

/** The Timeline's events of `type`, each lasting from `t` to `end` or to the end of the Take, as the Edit's spans `{ start, end? }`. */
const spansOf = (timeline, type) => timeline.events.filter(event => event.type === type).map(({ t, end }) => ({ start: t, ...(end !== undefined && { end }) }));

/** A complete Edit: the defaults under whatever `edit` names. */
export function withDefaults(edit) {
  return merge({ schemaVersion: EDIT_VERSION, ...DEFAULT_STYLE, output: { ...DEFAULT_STYLE.output, fps: 60 }, camera: { ...DEFAULT_STYLE.camera, targets: [], scrolls: [], dialogs: [] }, tabs: { ...DEFAULT_STYLE.tabs, placement: [] }, shortcuts: [], fastForward: [], masks: [], cursorHidden: [], sound: { volume: 1, heard: [] }, narration: { volume: 1, lines: [] }, loop: false }, edit);
}

/** A point as a box with no size. */
const spot = ({ x, y }) => ({ x, y, width: 0, height: 0 });
/** How far `point` lies from `box`, 0 inside it. */
const apart = (box, point) => Math.hypot(Math.max(box.x - point.x, 0, point.x - box.x - box.width), Math.max(box.y - point.y, 0, point.y - box.y - box.height));

/** The part of `box` inside a viewport `view` ({ width, height }), or `box` itself without one. */
const within = (box, view) => {
  if (!view) return box;
  const x = Math.max(0, box.x), y = Math.max(0, box.y);
  return { x, y, width: Math.min(view.width, box.x + box.width) - x, height: Math.min(view.height, box.y + box.height) - y };
};

// Seconds after a click within which the App's focus moving to what holds its target counts as the click's.
const FOCUS_AFTER_CLICK = 1;

/**
 * Camera targets: observed clicks, typing and drags, and each element an App focused, each in the CSS
 * pixels of its Tab (a drag's box is the part inside its Tab of the box spanning what it grabbed, or where
 * it was pressed, and where it landed: what the drop changed nearest its release, or the release) with
 * the font size of its text (`fontSize`, CSS px) where Capture read one, a click or drag with `setOff`
 * and `reached`, when the Cursor set off for it and came to rest there, where the Timeline has them, and each menu or
 * list that opened beside a click (`menu`), `beside` it, a Target to read from as it opened (final-camera.js),
 * and what an action changed on the page (`change`), a `change` read `after` that action, `announced` where
 * the page announced it (final-camera.js),
 * focus an App moved on its own marked `moved`, since it is no action a change follows,
 * and the end of each glide of the Cursor with no press after it, a hover or a move (`glide`, its `box`
 * the hovered element's or the point it came to, at `t` when it came to rest, with its `setOff`), a `glide`
 * the View is to show (final-camera.js), except those made inside a `wide` window ({ start, end } seconds) or changed by an action with `focus: false`, and
 * focus a click gave to what holds its target. A popup window is a Dialog, not a target (cameraOf). Each target the Scenario focused (`d.focus`) is `still`, with its
 * `until` when it has an end: Render's plan must meet it (final-camera.js), so retiming it here needs no
 * new recording.
 */
export function cameraTargets(timeline, focus, wide = []) {
  const inside = (t, windows) => windows.some(w => t >= w.start && t <= w.end);
  const tabs = new Map((timeline.tabs ?? []).map(tab => [tab.id, tab]));
  // Focus a click gave to what holds its target, such as the text area around a link, adds only a larger box.
  const holds = (outer, inner) => outer.x <= inner.x && outer.y <= inner.y && outer.x + outer.width >= inner.x + inner.width && outer.y + outer.height >= inner.y + inner.height;
  const byClick = focused => timeline.events.some(event => event.type === 'click' && event.box && event.tab === focused.tab && event.t <= focused.t && focused.t - event.t <= FOCUS_AFTER_CLICK && holds(focused.box, event.box));
  const automatic = timeline.events.filter(event => !inside(event.type === 'change' ? event.after : event.t, wide)).flatMap(event => {
    const tab = event.tab === undefined ? {} : { tab: event.tab }, text = event.fontSize === undefined ? {} : { fontSize: event.fontSize };
    const setOff = { ...(event.setOff !== undefined && { setOff: event.setOff }), ...(event.reached !== undefined && { reached: event.reached }) };
    if (event.type === 'focused' && byClick(event)) return [];
    if (event.type === 'click' && event.box) return [{ t: event.t, box: event.box, ...text, ...tab, ...setOff }];
    if (event.type === 'focused' && event.box) return [{ t: event.t, box: event.box, ...text, ...tab, moved: true }];
    if (event.type === 'type' && event.box) return [{ t: event.t, box: event.box, until: event.end, ...text, ...tab }];
    if (event.type === 'drag') {
      // From what it grabbed to where it landed: what the drop changed nearest its release, else the release.
      const dropped = timeline.events.filter(other => other.type === 'change' && other.after === event.t && other.tab === event.tab && other.box)
        .map(change => change.box).toSorted((a, b) => apart(a, event.to) - apart(b, event.to))[0];
      const view = tabs.get(event.tab)?.viewport ?? timeline.viewport, ends = [event.box ?? spot(event.from), dropped ?? spot(event.to)];
      return [{ t: event.t, box: within(union(ends), view), until: event.end, ...text, ...tab, ...setOff }];
    }
    if (event.type === 'glide') return [{ t: event.t, box: event.box, ...tab, ...setOff, glide: true }];
    if (event.type === 'menu' && event.box) return [{ t: event.t, box: event.box, ...tab, beside: true }];
    if (event.type === 'change' && event.box) return [{ t: event.t, box: event.box, after: event.after, ...tab, change: true, ...(event.announced && { announced: true }) }];
    return [];
  });
  return [...automatic, ...focus.map(target => ({ ...target, still: true }))].sort((a, b) => a.t - b.t);
}

/**
 * The Edit's `camera`: its settings with the camera targets of the Timeline (cameraTargets), its
 * scrolls, which Render keeps wide, and its Dialogs ({ start, end, box, tab, window }), each of which
 * Render frames whole (final-camera.js).
 */
export function cameraOf(camera, timeline, focus, wide = []) {
  return {
    ...camera, targets: cameraTargets(timeline, focus, wide), scrolls: timeline.events.filter(event => event.type === 'scroll').map(({ t, end }) => ({ start: t, end })),
    dialogs: timeline.events.filter(event => event.type === 'dialog' && event.box).map(({ t, end, box, tab, window }) => ({ start: t, ...(end !== undefined && end !== null && { end }), box, ...(tab !== undefined && { tab }), ...(window && { window }) })),
  };
}

/** What the address bar shows for a page address: its host, or the whole address when it has none. */
export function addressOf(url) {
  try { const parsed = new URL(url); return /^https?:$/.test(parsed.protocol) ? parsed.host : url; } catch { return url; }
}

/**
 * The address bar's text when Capture started (`url`), and each change after it (`urls`, as
 * { t, url, tab } in Source time): a full navigation to another host shows the new one from the moment
 * the page took its address. A Tab the demo opens shows the host it opened on, or nothing until its
 * first document commits when it opened on about:blank. The Scenario's `frame.url`, when set, names
 * the host Capture started on, also when a navigation comes back to it.
 */
export function addressBar(config, timeline) {
  const first = addressOf(timeline.url ?? config.url), shown = host => host === first ? config.frame?.url ?? first : host;
  const urls = [], current = new Map([[0, first]]);
  const change = (t, url, tab) => {
    const host = !url || url === 'about:blank' ? '' : addressOf(url);
    if (host !== (current.get(tab) ?? '')) urls.push({ t, url: shown(host), tab });
    current.set(tab, host);
  };
  const opened = (timeline.tabs ?? []).slice(1).map(tab => ({ t: tab.opened, url: tab.url, tab: tab.id }));
  const committed = pageChanges(timeline.events ?? []).map(({ commit, url, tab }) => ({ t: commit, url, tab }));
  for (const { t, url, tab } of [...opened, ...committed].sort((a, b) => a.t - b.t)) change(t, url, tab);
  return { url: shown(first), urls };
}

/**
 * The first Edit of a Take. Each Line starts where the Scenario said it (`d.say`); its text, audio and
 * word timings stay in the Take's Narration, since they change only with new audio. The Shortcuts the
 * Timeline recorded are the ones shown, so one can be relabeled, named, hidden or shown (`show`)
 * without recording again, and so are the waits the Scenario fast-forwarded (`d.fastForward`), so one can be retimed (time-map.js),
 * the elements it masked (`d.mask`), so a mask can be retimed, restyled or removed (masks.js), and
 * where it hid the Cursor (`d.hideCursor`), so a span can be retimed or removed (cursor.js), and where
 * the viewer hears the Sound (`d.unmute`), so a span can be retimed, removed or added (sound.js). The
 * Scenario's `loop` seeds the Loop written beside the Final (loop.js), which a Look never holds.
 */
export function createEdit(config, timeline, focus, wide = []) {
  return withDefaults({
    // A finger presses the screen of an App in the Simulator, unless the config draws the Cursor itself.
    cursor: config.app?.simulator && !(isObject(config.cursor) && namesDrawing(config.cursor)) && config.cursor !== false ? { draw: 'dot', ...config.cursor } : config.cursor, clickEffect: config.clickEffect, clickSound: config.clickSound, keycaps: config.keycaps, subtitles: config.subtitles, fastForwardBadge: config.fastForwardBadge, output: { ...config.output, fps: config.capture.fps },
    // The browser chrome shows the host the page is on, unless the config names something else. A Take
    // of Apps shows the App's own windows, without chrome, unless the config names one (ADR 0009).
    frame: config.app ? { chrome: false, ...config.frame } : { ...config.frame, ...addressBar(config, timeline) },
    camera: cameraOf(config.camera, timeline, focus, wide), tabs: config.tabs,
    shortcuts: timeline.events.filter(event => event.type === 'shortcut').map(({ t, keys, name }) => ({ t, keys, ...(name && { name }) })),
    fastForward: timeline.events.filter(event => event.type === 'fastForward').map(({ t, end, rate, badge }) => ({ start: t, end, rate, ...(badge !== undefined && { badge }) })),
    cursorHidden: spansOf(timeline, 'cursorHidden'),
    sound: { heard: spansOf(timeline, 'soundHeard') },
    masks: timeline.events.filter(event => event.type === 'mask').map(({ type, t, end, effect, element, ...params }) => ({ effect, element, start: t, ...(end !== null && end !== undefined && { end }), ...params })),
    narration: { lines: timeline.events.filter(event => event.type === 'say').map(event => ({ id: event.id, start: event.t })) },
    title: config.title, startCard: withContent(config.startCard), endCard: withContent(config.endCard), loop: config.loop,
  });
}
