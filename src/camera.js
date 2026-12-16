/**
 * Camera math shared by Node and the render page. Pure functions, no imports.
 *
 * Modeled on Screen Studio's auto zoom: zooms come from actions; actions close together in time and
 * place form one zoom segment, held at one zoom, that pans to each only when the View does not show it,
 * and follows the Cursor off its target out of a dead zone at the center of the View, while one far from
 * the last is reached through the wide shot
 * (ADR 0021); a shot the Scenario focused holds the camera from the moment it asked until
 * it ends or something else takes the camera; the camera moves on critically damped springs, so it
 * eases in, never overshoots and settles quickly enough to keep text readable, each move as quickly as
 * its size asks (moveSeconds), so a short pan is quick and a zoom in from wide is not rushed. Because
 * the whole Timeline is known in advance, the camera sets off for a click or drag as the Cursor sets
 * off for it, so the two come to rest together before the press (ADR 0019), for any other target
 * `lead` seconds before it, and every Final ends on the wide shot. The camera leaves for each
 * navigation as it starts, once the click that brought it is seen whole, and rests wide once the new
 * page has loaded.
 *
 * The camera measures against the View, what it shows (`bounds`): at zoom 1 its `zoomBox`, the whole
 * Final or the window's box, and zoomed in N times a part of it 1/N as wide and as tall, kept to the
 * `window` (page and chrome) wherever the window can fill it, so near the page's edges the page meets
 * the Final's edge rather than the Background showing beside it. A target is framed with `padding`,
 * a later one counts as in view with `margin`, and the cursor is followed, against the View; the page
 * size never stands in for it.
 *
 * Everything here is in CSS pixels of the captured viewport, from the page's top left corner, and
 * seconds of the Final.
 */

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
/** While zoomed, the camera follows the Cursor once it leaves this central share of the View, its dead zone, across and down. */
export const DEAD_ZONE = 0.3;

/** The zoom whose View frames `box` with `padding` on every side, between 1 and `maxZoom`. */
export function fitZoom(box, { zoomBox }, { maxZoom, padding }) {
  return clamp(Math.min(zoomBox.width / (box.width + 2 * padding), zoomBox.height / (box.height + 2 * padding)), 1, maxZoom);
}

/**
 * The zoom a click, typing or drag asks for: the one that frames its box (fitZoom), or a lower one at
 * which its text, `fontSize` CSS px high, shows at the camera's `textSize`, in 1080p pixels of the
 * Final, `textScale` being 1080p pixels a CSS pixel at zoom 1. With the zoom no higher than the text
 * needs, what is around the action stays in view. One whose font size is unknown is framed whole.
 */
export function actionZoom(target, bounds, camera, textScale) {
  const fit = fitZoom(target.box, bounds, camera);
  return target.fontSize > 0 && textScale > 0 ? Math.min(fit, camera.textSize / (target.fontSize * textScale)) : fit;
}

/** The part of `area` ({ x, y, width, height }) shown at `zoom` centered on (x, y), kept inside it. */
function inside(x, y, zoom, area) {
  const w = area.width / zoom, h = area.height / zoom;
  return { x: clamp(x - w / 2, area.x, area.x + area.width - w), y: clamp(y - h / 2, area.y, area.y + area.height - h), w, h };
}

/** The viewport whole, as an area from its top left corner. */
const whole = viewport => ({ x: 0, y: 0, width: viewport.width, height: viewport.height });

/**
 * The bounds of the View for a page shown with nothing around it, as when the page fills the Final: the
 * View at zoom 1 (`zoomBox`) and the `window` it keeps to are both the viewport. Render's come from the
 * stage (stage.js cameraStage), where the View at zoom 1 holds the chrome and the Final around the window.
 */
export const pageBounds = viewport => ({ zoomBox: whole(viewport), window: whole(viewport) });

/**
 * Where a View `size` long along one axis starts, centered on `center` as nearly as it may be: inside
 * the window's span (`from`, `length`) when it fits there; when it is longer, covering the window whole
 * with as little beside it as it can; and always inside the span of the View at zoom 1 (`box`).
 */
function along(center, size, window, box) {
  const low = Math.min(window.from, window.from + window.length - size), high = Math.max(window.from, window.from + window.length - size);
  return clamp(clamp(center - size / 2, low, high), box.from, box.from + box.length - size);
}

/**
 * The View framing (x, y) at `zoom`: the part of the View at zoom 1 (`zoomBox`) the zoom shows, 1/zoom as wide
 * and as tall, centered on (x, y) as nearly as the `window` lets it: kept inside the window along a side
 * where it fits there, and covering the window whole along one where it does not, so it shows what lies
 * beside the window, the Background or the chrome, only as far as it must. Its zoom is the `zoomBox`'s
 * width over its own.
 */
export function viewAt(x, y, zoom, { zoomBox, window }) {
  zoom = Math.max(1, zoom);
  const w = zoomBox.width / zoom, h = zoomBox.height / zoom;
  const span = (box, key, size) => ({ from: box[key], length: box[size] });
  return {
    x: along(x, w, span(window, 'x', 'width'), span(zoomBox, 'x', 'width')),
    y: along(y, h, span(window, 'y', 'height'), span(zoomBox, 'y', 'height')),
    w, h,
  };
}

const middle = box => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });

/** The aim of the wide shot: the whole `zoomBox` at zoom 1. */
export const wideAim = bounds => aimOf({ ...middle(bounds.zoomBox), zoom: 1 }, bounds);

/**
 * How many Views apart at `zoom` framing boxes `a` and `b` lie, the larger of across and down, each in the
 * View's own size that way: how far the middle of `b` lies beyond the dead zone of a View centered on
 * `a`'s, wherever the window's edges would stop it, so what `farPan` counts does not hang on the boxes' sizes.
 */
function viewsApart(a, b, zoom, { zoomBox }) {
  const [from, to] = [middle(a), middle(b)], w = zoomBox.width / zoom, h = zoomBox.height / zoom;
  const moved = (d, size) => Math.max(0, Math.abs(d) - size * DEAD_ZONE / 2) / size;
  return Math.max(moved(to.x - from.x, w), moved(to.y - from.y, h));
}

/** Seconds the camera takes to head back wide from the last target of `segment` (moveSeconds). */
function toWide(segment, camera, bounds) {
  const from = middle(segment.targets.at(-1).box);
  return moveSeconds(camera, aimOf({ ...from, zoom: segment.zoom }, bounds), wideAim(bounds), bounds);
}

/**
 * Zoom segments, each holding the camera on one or more targets: `{ start, end, zoom, targets }`, with
 * `still` on a segment that holds a shot. Every time, given and returned, is in seconds of the Final.
 *
 * A shot (`still`), a target the Scenario focused with `d.focus`, is a segment of its own, at its own
 * zoom, the one it was given or the one that frames its box: the camera heads to its box `lead` before its `t`, so it is there when the Scenario asked, and
 * leaves at once at its `until`, or, with none, when something else takes the camera. It replaces the
 * automatic targets (clicks, typing, drags) from its `t` to its end, unless a break ends it first. A
 * shot takes the camera from what came before it, though not before the moment an earlier shot was
 * called, nor before the actions before it are done and seen done, `response` after a click or after
 * typing ends, the time the camera takes to settle: a shot on what an action revealed comes late rather
 * than cutting the action short. One
 * that would barely zoom (below `minZoom`) holds the camera at zoom 1.
 *
 * An automatic target zooms no further than its text needs (actionZoom, with `textScale`), unless it
 * was given a zoom. It wants the camera from `setOff`, when the Cursor set off for it, or else from
 * `lead` before it, until `hold` after it (or after its typing ends), and shares one segment with the
 * actions before it when its window touches theirs or it heads in within `chainGap` of when they are
 * done, at the closest zoom that fits them all, so the camera never zooms within one. It takes the
 * camera once a shot before it ends, or from the moment an open one was called; one that would barely
 * zoom stays wide. One more than `farPan` Views from the segment's last target, or from a shot it
 * takes the camera from, at the zoom the camera would pan at, shares no segment: the one before ends as
 * it heads in (its segment's `fromWide`), and it starts once the camera has headed back wide from there
 * (moveSeconds), so the camera never sweeps across the page zoomed in. A target `beside` the action
 * before it, a menu the click opened, joins that action's segment at its zoom and never starts one; one
 * more than `farPan` Views from it is left out.
 *
 * Each of the `dialogs` ({ start, end?, box, tab }, a popup's box taking in its chrome) ends the segment it shows in, once the press that
 * brought it up is seen whole (dialogsSeen), and is a still segment of its own (`dialog`), at the zoom
 * that shows its box whole with `padding`, never further in than the camera was, so a Dialog over the
 * wide shot stays wide. The next target heads in no sooner than the camera has eased out to it and
 * rested `dialogRest` (the segment's `rested`), and its closing is a break like a navigation's.
 *
 * A segment taken ends where the next starts, so the camera moves straight there, and each target's
 * `start` and `end` say when the camera frames it. Segments stop `endWide` before the Take ends. None
 * spans a break, where the camera leaves for the wide shot, so the page never moves or changes under a
 * zoom: one of the `switched` (times), where the window has shown another tab whole, its transition
 * played under what the camera framed before it, so the click that opened it is seen zoomed through the
 * fade; one of the
 * `navigations` ({ start, end }), which the camera leaves as it starts, easing out as it leaves a shot,
 * until it rests (wideFor); or one of the `scrolls` ({ start, end }), wide from `response` before it
 * until it ends. A shot ends there, and the targets on either side never share a segment. A target,
 * shot or not, also ends where its Tab stops showing, one of the `hidden` ({ tab, t }), as when a popup
 * closes, and shares no segment with the targets after; one on a Tab still showing stays. A target
 * that comes too soon after a break, as when an Edit retimes the camera, is headed in to once the break
 * ends, late, rather than cutting the break short. Nothing takes the camera from a click or drag until
 * the press is seen whole: a target after one of the `pressed` ({ start, end }, from the press until the
 * Cursor has sprung back from it) heads in no sooner than its end, even one that would head in `lead`
 * before it, as something the App focused just after a click.
 */
export function zoomSegments(targets, bounds, camera, duration, { switched = [], navigations = [], scrolls = [], hidden = [], pressed = [], dialogs = [], textScale } = {}) {
  const { hold, chainGap, minZoom, maxZoom, endWide, response, farPan, dialogRest } = camera;
  const last = duration - endWide;
  const seenWhole = t => Math.max(-Infinity, ...pressed.filter(p => p.start < t).map(p => p.end));
  const shown = dialogsSeen(dialogs, pressed);
  const breaks = [
    ...switched.map(t => ({ start: t, end: t })),
    ...navigations.map(navigation => wideFor(navigation, camera)),
    ...scrolls.map(s => ({ start: s.start - response, end: s.end })),
    ...shown.map(dialog => ({ start: dialog.t, end: dialog.t })),
    ...shown.filter(dialog => dialog.closed !== undefined).map(dialog => wideFor({ start: dialog.closed, end: dialog.closed }, camera)),
  ];
  const started = t => breaks.filter(b => b.start <= t);
  const wideUntil = t => Math.max(-Infinity, ...started(t).map(b => b.end));
  const nextBreak = t => Math.min(Infinity, ...breaks.filter(b => b.start > t).map(b => b.start));
  // While the camera rests on each Dialog shown, from its `t` until it is `rested`, nothing after it takes the camera.
  const rests = [], restedBy = t => Math.max(-Infinity, ...rests.filter(r => r.start <= t).map(r => r.end));
  // Targets between the same breaks may share a segment, or a shot and the targets it replaces.
  const period = t => started(t).length;
  // When a target's Tab next stops showing, a break for what the camera frames on that Tab alone.
  const hiddenAt = target => Math.min(Infinity, ...hidden.filter(h => h.tab === (target.tab ?? 0) && h.t > target.t).map(h => h.t));
  const shots = targets.filter(target => target.still);
  const replaced = target => shots.some(shot => target.t >= shot.t && target.t <= Math.min(shot.until ?? shot.t, hiddenAt(shot)) && period(target.t) === period(shot.t));
  // A shot called on what an action revealed takes the camera only once the action is done, and the camera settled on it.
  const done = segment => Math.max(...segment.targets.map(target => target.until ?? target.t)) + response;
  // What each kind of target asks of the camera: the zoom that fits it, its zoom from that or from the
  // one it was given (null to stay wide), when it may take the camera from a shot's segment before it
  // (`after`), and when it leaves.
  const kinds = {
    shot: {
      fit: target => fitZoom(target.box, bounds, camera),
      zoom: fit => fit < minZoom ? 1 : fit,
      after: segment => segment.targets[0].t,
      leaves: target => target.until ?? Infinity,
    },
    automatic: {
      fit: target => actionZoom(target, bounds, camera, textScale),
      zoom: fit => fit < minZoom ? null : fit,
      after: segment => Math.min(segment.targets[0].until ?? segment.targets[0].t, segment.end),
      leaves: target => Math.max(target.t, target.until ?? target.t) + hold,
    },
  };
  const segments = [], hiddenAtOf = new Map();
  // When the actions of a segment are done: its last click, or the last key of its typing or the drop of its drag.
  const acted = segment => Math.max(...segment.targets.map(target => target.until ?? target.t));
  const wide = aimOf({ x: bounds.zoomBox.x + bounds.zoomBox.width / 2, y: bounds.zoomBox.y + bounds.zoomBox.height / 2, zoom: 1 }, bounds);
  for (const target of [...targets.filter(target => target.still || !replaced(target)), ...shown].toSorted((a, b) => a.t - b.t)) {
    const previous = segments.at(-1);
    if (target.dialog) {
      // A Dialog takes the camera from what it framed as it shows, easing out until the whole Dialog fits
      // with `padding`, never further in than the camera was, and holds it until the camera has rested
      // there `dialogRest`, then until something else takes it or it closes.
      if (target.t >= last) continue;
      const on = previous && previous.start < target.t && previous.end >= target.t ? previous : null;
      const fit = Math.min(on?.zoom ?? 1, fitZoom(target.box, bounds, camera)), zoom = fit < minZoom ? 1 : fit;
      const from = on ? aimOf({ ...middle(on.targets.at(-1).box), zoom: on.zoom }, bounds) : wide, to = aimOf({ ...middle(target.box), zoom }, bounds);
      const still = Math.abs(to.z - from.z) <= 1e-6 && Math.hypot(to.x - from.x, to.y - from.y) <= 1e-6;
      const rested = target.t + (still ? 0 : moveSeconds(camera, from, to, bounds)) + dialogRest;
      rests.push({ start: target.t, end: rested });
      const end = Math.min(last, nextBreak(target.t), hiddenAt(target));
      if (end <= target.t) continue;
      if (previous) for (const taken of [previous, ...previous.targets]) taken.end = Math.min(taken.end, target.t);
      const framed = { t: target.t, box: target.box, zoom, start: target.t, end, dialog: true };
      hiddenAtOf.set(framed, hiddenAt(target));
      segments.push({ start: target.t, end, zoom, rested, targets: [framed], still: true, dialog: true });
      continue;
    }
    const kind = target.still ? kinds.shot : kinds.automatic;
    const zoom = target.beside ? previous?.zoom ?? null : kind.zoom(Math.min(maxZoom, target.zoom ?? kind.fit(target)));
    const heads = headsAt(target, camera);
    if (zoom === null || heads >= last) continue;
    // When it may take the camera from the segment before it: a shot's, once it was called; an action's, for a shot, once it is done.
    const handedOver = !previous ? -Infinity : previous.still ? kind.after(previous) : target.still ? done(previous) : -Infinity;
    const cut = Math.max(0, heads, seenWhole(target.t), wideUntil(target.t), restedBy(target.t), handedOver);
    const end = Math.min(last, nextBreak(target.t), kind.leaves(target), hiddenAt(target));
    // What the camera frames as the action sets off: the segment before, between the same breaks, while its Tabs still show.
    const after = previous && period(previous.targets[0].t) === period(target.t) && previous.targets.every(taken => hiddenAtOf.get(taken) > target.t);
    // An action farther than `farPan` Views from it, at the zoom the camera would pan at, is reached through
    // the wide shot; a menu that far from the click opened elsewhere, not beside it.
    const apart = after && !previous.dialog && viewsApart(previous.targets.at(-1).box, target.box, previous.still ? previous.zoom : Math.min(previous.zoom, zoom), bounds) > farPan;
    const far = apart && !target.still && !target.beside;
    const start = far ? Math.max(cut, Math.min(previous.end, cut) + toWide(previous, camera, bounds)) : cut;
    if (end <= start) continue;
    const framed = { t: target.t, box: target.box, ...(target.path && { path: target.path }), zoom, start, end, ...(target.setOff !== undefined && { setOff: target.setOff }), ...(target.until !== undefined && { until: target.until }), ...(target.still && { still: true }), ...(target.beside && { beside: true }) };
    hiddenAtOf.set(framed, hiddenAt(target));
    // Automatic targets chain, near each other and while the Tabs of those before still show; a shot or a
    // Dialog never chains with anything. A menu that opened beside an action only joins its segment, at its zoom.
    const chains = !target.still && after && !previous.still && !far && (start <= previous.end || start - acted(previous) <= chainGap);
    if (target.beside && (!chains || apart)) continue;
    if (chains) {
      previous.targets.push(framed);
      previous.end = Math.max(previous.end, end);
      previous.zoom = Math.min(previous.zoom, zoom);
      continue;
    }
    if (previous) for (const taken of [previous, ...previous.targets]) taken.end = Math.min(taken.end, cut);
    // One that takes the camera before it could be back wide from the segment before, as a click soon after
    // a shot ends, takes it straight from there, never zooming out partway only to come back in.
    if (after && !far && previous.end < start && start - previous.end < toWide(previous, camera, bounds)) {
      previous.end = start;
      previous.targets.at(-1).end = start;
    }
    segments.push({ start, end, zoom, targets: [framed], ...(target.still && { still: true }), ...(far && { fromWide: cut }) });
  }
  return segments;
}

/**
 * Each Dialog ({ start, end, box, tab }) as the camera sees it, `{ t, closed, box, tab, dialog: true }`:
 * from `t`, once the press that brought it is seen whole (`pressed`, as zoomSegments takes them), until
 * `closed`, once the press that closed it is seen whole, if it closes.
 */
export function dialogsSeen(dialogs, pressed) {
  const seenWhole = t => Math.max(t, ...pressed.filter(p => p.start < t).map(p => p.end));
  return dialogs.map(({ start, end, box, tab }) => ({ t: seenWhole(start), box, tab, dialog: true, ...(end !== undefined && end !== null && { closed: seenWhole(end) }) }));
}

/** The soonest the camera heads for a target: as the Cursor set off for it (`setOff`), or `lead` before it, or, for a menu that opened `beside` an action, as it opened; a press before it or a break can hold it later (zoomSegments `start`). */
export const headsAt = (target, camera) => target.beside ? target.t : target.setOff ?? target.t - camera.lead;

/** Spring steps a second, whatever the frame rate, so the camera moves the same at every one. */
const SPRING_RATE = 240;
/** How close to zoom 1 the camera counts as wide: its crop then differs from the whole view by under a thousandth, too little to see. */
const WIDE_WITHIN = 0.001;

/**
 * Two critically damped springs in series on center and log-zoom (`z`), from `start`: `aim` follows
 * the target and `view`, the camera, follows `aim`, so each move eases in and out and never overshoots.
 * Each move's pace is its `within`, `response` unless given: the springs come to rest about 1.5 times
 * `within` after they set off (settleSeconds), and a smaller `within` rests as much sooner.
 */
function springs({ response }, start) {
  const spring = () => ({ position: { ...start }, velocity: { x: 0, y: 0, z: 0 } });
  const aim = spring(), view = spring();
  const follow = ({ position, velocity }, target, key, dt, omega) => {
    velocity[key] += (omega * omega * (target[key] - position[key]) - 2 * omega * velocity[key]) * dt;
    position[key] += velocity[key] * dt;
  };
  return {
    view: view.position,
    /** Moves both springs `seconds` toward `target` at the pace `within` (seconds, `response` unless given). */
    toward(target, seconds, within = response) {
      const omega = 6.8 / within;
      for (let i = 0, steps = Math.max(1, Math.round(seconds * SPRING_RATE)); i < steps; i++) for (const key of ['x', 'y', 'z']) {
        follow(aim, target, key, seconds / steps, omega);
        follow(view, aim.position, key, seconds / steps, omega);
      }
    },
  };
}

/**
 * Seconds the camera takes to ease back to wide on its springs: from `maxZoom`, the farthest in it
 * zooms, held still, until its zoom is within WIDE_WITHIN of 1, where it looks wide and still.
 */
export function easeOutSeconds(camera) {
  const pair = springs(camera, { x: 0, y: 0, z: Math.log(camera.maxZoom) }), wide = { x: 0, y: 0, z: 0 };
  let steps = 0;
  for (; Math.exp(pair.view.z) - 1 > WIDE_WITHIN; steps++) pair.toward(wide, 1 / SPRING_RATE);
  return steps / SPRING_RATE;
}

/** How close to the end of a move the camera counts as at rest: a hundredth of the way left no longer reads as motion. */
const SETTLED_WITHIN = 0.01;

/**
 * Seconds the camera takes to come to rest after it sets off on its largest move, on its springs:
 * until less than SETTLED_WITHIN of the way is left. A smaller move rests sooner (moveSeconds).
 */
export function settleSeconds(camera) {
  const pair = springs(camera, { x: 0, y: 0, z: 1 }), goal = { x: 0, y: 0, z: 0 };
  let steps = 0;
  for (; pair.view.z > SETTLED_WITHIN; steps++) pair.toward(goal, 1 / SPRING_RATE);
  return steps / SPRING_RATE;
}

/** The share of the largest move's time (settleSeconds) the smallest move takes, so even a nudge eases in and out rather than snapping. */
const LEAST_MOVE = 0.3;

/**
 * The share of the largest move's time (settleSeconds) a move of the camera takes, from `from` to `to`
 * (springs' { x, y, z }: center in CSS px, log-zoom), and so the share of `response` its springs' pace
 * is: the larger of how far it zooms, as a share of zooming from wide to `maxZoom`, and how far the
 * page slides across the View, as a share of its width at zoom 1, gives its size, 0 to 1; a move's time grows
 * with the square root of its size, from LEAST_MOVE for a nudge to the whole for a zoom in from wide,
 * so a short move is quick and a long one is not rushed.
 */
function moveShare(camera, from, to, { zoomBox }) {
  const zoomed = Math.abs(to.z - from.z) / Math.log(camera.maxZoom) || 0;
  const slid = Math.hypot(to.x - from.x, to.y - from.y) * Math.exp(Math.max(from.z, to.z)) / zoomBox.width;
  return LEAST_MOVE + (1 - LEAST_MOVE) * Math.sqrt(clamp(Math.max(zoomed, slid), 0, 1));
}

/**
 * Seconds the camera takes to come to rest on a move from `from` to `to` (springs' { x, y, z }), as
 * cameraTrack moves it: as long as its size asks (moveShare). The Cursor's glide to a target the camera
 * moves for takes at least as long (director.js), so the camera has come to rest by the press.
 */
export const moveSeconds = (camera, from, to, bounds) => settleSeconds(camera) * moveShare(camera, from, to, bounds);

/**
 * Where the springs head for an intent ({ x, y, zoom }): the center of the View resting on it
 * (viewAt), and its log-zoom.
 */
export function aimOf({ x, y, zoom }, bounds) {
  const view = viewAt(x, y, zoom, bounds);
  return { x: view.x + view.w / 2, y: view.y + view.h / 2, z: Math.log(zoom) };
}

/**
 * The span of the Final a navigation ({ start, end }, the page loading until `end`) keeps the camera
 * wide: from its start, as the camera eases out (easeOutSeconds), until it is wide and the page has
 * loaded, whichever is later, and `rest` seconds more, wide and still, before it may head in again.
 */
export const wideFor = ({ start, end }, camera) => ({ start, end: Math.max(start + easeOutSeconds(camera), end) + camera.rest });

/** The center nearest `center` whose View, `half` wide on each side, holds `low` to `high`, or their middle when the View is too small to hold them. */
const reach = (center, low, high, half) => high - low > 2 * half ? (low + high) / 2 : clamp(center, high - half, low + half);

/**
 * Where the camera wants to be (center and zoom) before spring smoothing, asked frame by frame in time
 * order. It centers on a segment's first target, then holds while each later target shows with
 * `margin`, so actions in one area play out under a still camera, and pans for one that does not until
 * its middle lies within the View's central DEAD_ZONE, never by a nudge. Once the cursor has reached
 * the latest target's box, with `margin`, the camera follows it out of the View's central DEAD_ZONE
 * wherever it goes off the target; while it is on a target the View can hold, it holds, so a Cursor
 * landing off a box's middle or crossing a board sways nothing. Not before it reaches the target, so
 * the camera never lurches toward where the cursor rested before. In a still segment, a
 * shot or a Dialog, it never follows, so the View stays on that box wherever the cursor rests. Each center is where the View rests (viewAt), so near the window's
 * edges it is no nearer them than the View lets it be. `heading` names what it heads for: the target,
 * or null for the wide shot. `pointerAt(t)` may be null.
 */
export function intents(segments, bounds, camera, pointerAt) {
  const { zoomBox } = bounds;
  let framing = null;
  return t => {
    const segment = segments.find(s => t >= s.start && t < s.end);
    if (!segment) { framing = null; return { ...middle(zoomBox), zoom: 1, heading: null }; }
    // Head for each target from its `start`: as the Cursor sets off for it, or `lead` before it, so the
    // camera is there for the action, but not before an earlier press is seen whole (zoomSegments).
    const target = segment.targets.findLast(s => s.start <= t) ?? segment.targets[0];
    const { zoom } = segment, { box } = target, { margin } = camera;
    const near = { left: box.x - margin, top: box.y - margin, right: box.x + box.width + margin, bottom: box.y + box.height + margin };
    const half = { x: zoomBox.width / (2 * zoom), y: zoomBox.height / (2 * zoom) };
    // A Dialog is framed from what the camera framed as it showed, moving only as far as shows it whole with `padding`.
    if (framing?.segment !== segment && segment.dialog && framing) {
      const { padding } = camera;
      framing = { segment, target, x: reach(framing.x, box.x - padding, box.x + box.width + padding, half.x), y: reach(framing.y, box.y - padding, box.y + box.height + padding, half.y), reached: false };
    } else if (framing?.segment !== segment) framing = { segment, target, x: box.x + box.width / 2, y: box.y + box.height / 2, reached: false };
    else if (framing.target !== target) {
      // A later target the View shows with `margin` moves nothing, and the Cursor on it is not followed
      // (below). Along a side it does not show, the camera pans until its middle lies within the dead
      // zone, so a pan is never a nudge to the edge; a menu beside the click, only as far as shows it.
      Object.assign(framing, { target, reached: false });
      for (const [axis, low, high] of [['x', near.left, near.right], ['y', near.top, near.bottom]]) {
        const shown = reach(framing[axis], low, high, half[axis]);
        if (shown === framing[axis]) continue;
        const mid = (low + high) / 2;
        framing[axis] = target.beside || high - low > 2 * half[axis] ? shown : clamp(shown, mid - half[axis] * DEAD_ZONE, mid + half[axis] * DEAD_ZONE);
      }
    }
    const pointer = camera.follow && !segment.still ? pointerAt?.(t) : null;
    // The cursor is followed once it reaches the target's box, or a drag's path, not while it is still on
    // its way from where it rested: a drag's box holds much it crosses on the way to the grab.
    const goal = target.path ?? box, reached = { left: goal.x - margin, top: goal.y - margin, right: goal.x + goal.width + margin, bottom: goal.y + goal.height + margin };
    framing.reached ||= !!pointer && pointer.x >= reached.left && pointer.x <= reached.right && pointer.y >= reached.top && pointer.y <= reached.bottom;
    if (pointer && framing.reached) {
      // On the target, with `margin`, the Cursor is in view wherever the View shows the target: along each
      // side the target fits, the camera holds it in view, with `margin` where that fits too, so a Cursor
      // landing off the target's middle, or crossing a board a card is dragged over, sways nothing.
      // Elsewhere, or along a side too long for the View, it keeps the Cursor within the dead zone.
      const on = pointer.x >= near.left && pointer.x <= near.right && pointer.y >= near.top && pointer.y <= near.bottom;
      for (const [axis, low, high, start, size] of [['x', near.left, near.right, box.x, box.width], ['y', near.top, near.bottom, box.y, box.height]]) {
        if (on && size <= 2 * half[axis]) framing[axis] = high - low <= 2 * half[axis] ? reach(framing[axis], low, high, half[axis]) : reach(framing[axis], start, start + size, half[axis]);
        else framing[axis] = clamp(framing[axis], pointer[axis] - half[axis] * DEAD_ZONE, pointer[axis] + half[axis] * DEAD_ZONE);
      }
    }
    const view = viewAt(framing.x, framing.y, zoom, bounds);
    [framing.x, framing.y] = [view.x + half.x, view.y + half.y];
    return { x: framing.x, y: framing.y, zoom, heading: target };
  };
}

/**
 * The View for every output frame, as a crop of the `zoomBox` in the viewport's CSS pixels: the View
 * resting on each intent (viewAt), and between them where the springs are. The camera's springs follow the center and zoom of what it would show resting on each intent,
 * so it never jumps and nothing moves it after them: it eases each move in and out, after each of the
 * `switched` (times) and for the `navigations` and `scrolls` like anything else, the segments made of
 * the targets and what else zoomSegments takes (`around`: `switched`, `navigations`, `scrolls`,
 * `hidden`, `pressed`, `textScale`). Each
 * move, as it heads for something new, a target or the wide shot, settles as quickly as its size asks
 * (moveSeconds), measured from where the camera is then; following the cursor on the way keeps that pace.
 * What it shows stays inside `zoomBox` all the way, since the springs' view is a weighted mean of where
 * they were headed, and every center and log-zoom that keeps inside it lies between two that do; on the
 * way between two Views it may show beside the window what neither shows.
 */
export function cameraTrack({ targets, bounds, camera, duration, fps, pointerAt, ...around }) {
  const { zoomBox } = bounds, intentAt = intents(zoomSegments(targets, bounds, camera, duration, around), bounds, camera, pointerAt);
  const first = intentAt(0), pair = springs(camera, aimOf(first, bounds)), state = pair.view;
  let heading = first.heading, within = camera.response;
  const track = [];
  for (let i = 0, frames = Math.round(duration * fps); i < frames; i++) {
    const intent = intentAt(i / fps), aim = aimOf(intent, bounds);
    if (intent.heading !== heading) [heading, within] = [intent.heading, camera.response * moveShare(camera, state, aim, bounds)];
    pair.toward(aim, 1 / fps, within);
    track.push(inside(state.x, state.y, Math.max(1, Math.exp(state.z)), zoomBox));
  }
  return track;
}
