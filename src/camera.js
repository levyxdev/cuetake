/**
 * Camera math shared by Node and the render page. Pure functions, no imports.
 *
 * The camera plans its Views over the whole Take (ADR 0022): every event only adds Targets, boxes over
 * spans the viewer must read or see whole, and the plan (planViews) picks the Views the camera rests on
 * and when it moves between them, at the least cost. Between rests it moves on critically damped
 * springs, so it eases in, never overshoots and settles quickly enough to keep text readable, each move
 * as quickly as its size asks (moveSeconds), so a short pan is quick and a zoom in from wide is not
 * rushed (ADR 0020). Because the whole Timeline is known in advance, the camera sets off for a click or
 * drag as the Cursor sets off for it, so the two come to rest together before the press (ADR 0019).
 *
 * The camera measures against the View, what it shows (`bounds`): at zoom 1 its `zoomBox`, the whole
 * Final or the window's box, and zoomed in N times a part of it 1/N as wide and as tall, kept to the
 * `window` (page and chrome) wherever the window can fill it, so near the page's edges the page meets
 * the Final's edge rather than the Background showing beside it. A target is framed with `padding`,
 * and read with the lesser of `padding` and `margin` to the View's edge; the page size never stands in
 * for the View.
 *
 * Everything here is in CSS pixels of the captured viewport, from the page's top left corner, and
 * seconds of the Final.
 */

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));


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

/** The center of `box`. */
export const middle = box => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });

/** The aim of the wide shot: the whole `zoomBox` at zoom 1. */
export const wideAim = bounds => aimOf({ ...middle(bounds.zoomBox), zoom: 1 }, bounds);

/**
 * Each Dialog ({ start, end, box, tab }) as the camera sees it, `{ t, closed, box, tab, dialog: true }`:
 * from `t`, once the press that brought it is seen whole (`pressed`, each { start, end } from a press until
 * the Cursor has sprung back from it), until
 * `closed`, once the press that closed it is seen whole, if it closes.
 */
export function dialogsSeen(dialogs, pressed) {
  const seenWhole = t => Math.max(t, pressedUntil(pressed, t));
  return dialogs.map(({ start, end, box, tab }) => ({ t: seenWhole(start), box, tab, dialog: true, ...(end !== undefined && end !== null && { closed: seenWhole(end) }) }));
}

/** Until when a press that went down before `t` holds the camera (`pressed`, each { start, end }), or -Infinity. */
export const pressedUntil = (pressed, t) => Math.max(-Infinity, ...pressed.filter(p => p.start < t).map(p => p.end));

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

/** Seconds after an action is done that the viewer is to read it: after a click, the last key of typing or a drop. */
export const READ_FOR = 1;
/** The share of the zoom a Target reads at that a View may fall short by and still read it: the springs come to rest just short of their aim. */
export const READ_WITHIN = 0.95;
/** Seconds after the Cursor's glide ends that its end is to show: a short Target, since nothing is pressed there. */
export const GLIDE_READ = READ_FOR / 2;
/** CSS px a box may pass the View's edge by and still count as in it. */
const EDGE = 1;

/**
 * What the plan weighs, in moves of the camera: each second a Target to read goes unread, each second
 * one to see whole is not, and each second a Target to see whole is seen looser than it frames
 * (`loose`, times how much looser), so a Dialog is framed rather than left in the wide shot. Each second
 * zoomed weighs `zoomed`, a slight lean toward the wide shot where going there costs no move. A move
 * that goes through the wide shot costs two, and coming back in from the wide shot on a View overlapping
 * the one the camera left, an out-and-in on the same part of the page, `outAndIn` more.
 */
const COST = { move: 1, outAndIn: 1, read: 4, whole: 5, loose: 2, zoomed: 0.01 };
/** What a `must` Target not met costs: more than any plan that meets it. */
const UNMET = 1e6;
/** How many Targets before and after a moment, in order, the Views weighed then may come from. */
const NEAR = 6;
/** How many Targets after each, in order, a View holding it with its neighbors may take in. */
const NEIGHBORS = 3;
/** The zoom past which the camera counts as zoomed: its View more than 5% inside the wide shot. */
export const ZOOMED = 1.05;
/** Frames a second at which the plan measures how long the camera is zoomed. */
const ZOOM_RATE = 30;
/**
 * Steps of the search for the price of a second zoomed that keeps the Take within `zoomedShare`, and its
 * highest price, a quarter of a move: past it the Take stays zoomed longer. So the camera goes wide to keep
 * within it only in a wait of about 4 s or more before it moves to another part of the page, or of over
 * 12 s in one place, an out-and-in costing three moves, and never leaves a Target unread for it.
 */
const PRICE_STEPS = 14, MAX_PRICE = COST.move / 4;

/**
 * The zoom a Target asks for: the one it was given, up to `maxZoom`; else, to read, the one at which its
 * text shows at `textSize` (actionZoom), and for a `d.focus` shot or to see whole, the one that frames its
 * box. One below `minZoom` is the wide shot, 1.
 */
export function targetZoom(target, bounds, camera, textScale) {
  const asked = target.zoom ?? (target.need !== 'whole' && !target.must ? actionZoom(target, bounds, camera, textScale) : fitZoom(target.box, bounds, camera));
  const zoom = Math.min(camera.maxZoom, asked);
  return zoom < camera.minZoom ? 1 : zoom;
}

/** A View the camera may rest on, centered on (x, y) at `zoom` as nearly as the bounds let it (viewAt): its center, zoom and `rect`. */
export function viewOf(x, y, zoom, bounds) {
  const rect = viewAt(x, y, zoom, bounds), center = { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 };
  return { ...center, zoom, rect, key: `${center.x.toFixed(1)} ${center.y.toFixed(1)} ${zoom.toFixed(3)}` };
}

/** A Target's own View: centered on its box at the zoom it asks for (targetZoom). */
export function ownView(target, bounds, camera, textScale) {
  const { x, y } = middle(target.box);
  return viewOf(x, y, targetZoom(target, bounds, camera, textScale), bounds);
}

/** The wide shot as a View. */
const wideView = bounds => viewOf(bounds.zoomBox.x + bounds.zoomBox.width / 2, bounds.zoomBox.y + bounds.zoomBox.height / 2, 1, bounds);

/**
 * Whether `rect` shows `box` with `inset` to its edges where the box leaves room for it, though none along
 * an edge the View shares with the `window`, past which there is nothing to show: as much of the box as
 * it holds, across and down.
 */
const shows = (rect, box, inset, window) => [['x', 'w', 'width'], ['y', 'h', 'height']].every(([axis, length, size]) => {
  const pad = Math.min(inset, Math.max(0, (rect[length] - box[size]) / 2)), end = window[axis] + window[size];
  const low = rect[axis] + (rect[axis] <= window[axis] + EDGE ? 0 : pad), high = rect[axis] + rect[length] - (rect[axis] + rect[length] >= end - EDGE ? 0 : pad);
  return Math.min(box[axis] + box[size], high) - Math.max(box[axis], low) >= Math.min(box[size], high - low) - EDGE;
});

/** Whether `rect` holds `box` whole. */
export const holdsWhole = (rect, box) => box.x >= rect.x - EDGE && box.y >= rect.y - EDGE && box.x + box.width <= rect.x + rect.w + EDGE && box.y + box.height <= rect.y + rect.h + EDGE;

/**
 * Whether `view` shows `target` as it asks: whole, all of its box; the end of a glide (`show`), its box
 * in view `margin` from the edges inside the `window`, at any zoom; a `d.focus` shot, at its own zoom
 * with its box in view; to read, with its box in view, `inset` from the edges inside the `window`, at its
 * own zoom or more.
 */
function sees(view, target, inset, window, margin) {
  if (target.need === 'whole') return holdsWhole(view.rect, target.box);
  if (target.need === 'show') return shows(view.rect, target.box, margin, window);
  if (target.must) return Math.abs(Math.log(view.zoom / target.own.zoom)) < 0.05 && shows(view.rect, target.box, 0, window);
  return view.zoom >= target.own.zoom * READ_WITHIN && shows(view.rect, target.box, inset, window);
}

/** Whether Views `a` and `b` (their `rect`s, { x, y, w, h }) overlap. */
export const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** The smallest box holding every box of `boxes`. */
export function union(boxes) {
  const x = Math.min(...boxes.map(b => b.x)), y = Math.min(...boxes.map(b => b.y));
  return { x, y, width: Math.max(...boxes.map(b => b.x + b.width)) - x, height: Math.max(...boxes.map(b => b.y + b.height)) - y };
}

/**
 * Whether one View reads both Targets `a` and `b`: at the higher zoom either asks for (camera.js
 * targetZoom), it holds both boxes with the lesser of `padding` and `margin` around them.
 */
export function readTogether(a, b, bounds, camera, textScale) {
  const zoom = Math.max(...[a, b].map(target => targetZoom({ need: 'read', ...target }, bounds, camera, textScale)));
  const inset = 2 * Math.min(camera.padding, camera.margin), x = Math.min(a.box.x, b.box.x), y = Math.min(a.box.y, b.box.y);
  const width = Math.max(a.box.x + a.box.width, b.box.x + b.box.width) - x, height = Math.max(a.box.y + a.box.height, b.box.y + b.box.height) - y;
  return width + inset <= bounds.zoomBox.width / zoom && height + inset <= bounds.zoomBox.height / zoom;
}

/** Whether a move from View `a` to View `b`, both zoomed, goes farther than `farPan` Views at the lesser zoom, across or down, and so through the wide shot. */
function far(a, b, { zoomBox }, { farPan }) {
  if (a.zoom <= 1 || b.zoom <= 1) return false;
  const zoom = Math.min(a.zoom, b.zoom);
  return Math.max(Math.abs(b.x - a.x) / (zoomBox.width / zoom), Math.abs(b.y - a.y) / (zoomBox.height / zoom)) > farPan;
}

/** What a move from `a` to `b` costs: nothing to stay, one move to pan or zoom, two through the wide shot. */
const moveCost = (a, b, bounds, camera) => a.key === b.key ? 0 : far(a, b, bounds, camera) ? 2 * COST.move : COST.move;

/**
 * The plan of the camera over a Take (ADR 0022): from its `targets`, each `{ start, end, box, need: 'read' |
 * 'whole' | 'show', zoom?, fontSize?, must?, reached? }` in Final seconds (`start` when the camera may set
 * off for it, so it is there as the Target happens, and for an action the Cursor glides to, `reached`, when
 * the Cursor comes to rest on it, so a move for it comes to rest no sooner), the bounds of the View, the
 * Edit's camera and the stage's `textScale`, the Views the camera rests on and when it moves between them:
 * `{ targets, rests }`, each Target with its own View (`own`), and each rest `{ from, start, end, view: { x, y, zoom }, targets }`, the camera
 * setting off for it at `from`, at rest from `start` (moveSeconds) until it sets off for the next at
 * `end`, framing the `targets` it shows as they ask. A move to a View more than `farPan` Views away is
 * made through the wide shot, a rest of its own (`through`), left once the camera has come back wide.
 *
 * The plan is found by dynamic programming over the moments between the Targets' starts and ends, and
 * over candidate Views: each Target's own (targetZoom), each View holding a Target to read with its next
 * neighbors that still reads them all, the end of a glide never among them, and the wide shot. It costs (COST) each second a Target goes
 * unseen as it asks, each move (staying costs nothing, a pan less than going wide and back in), and each
 * second zoomed, priced, by a search, just high enough that the camera is zoomed no more than
 * `zoomedShare` of the Take, from `start` (a Start card's end) until `duration`, as its springs move it,
 * where waits it can go wide in allow. A `must` Target, a `d.focus` shot, the opening and the ending,
 * costs more unmet than any plan that meets it (UNMET), so it is always met.
 */
export function planViews(targets, bounds, camera, { start = 0, duration, textScale }) {
  const inset = Math.min(camera.margin, camera.padding), wide = wideView(bounds);
  const ordered = targets.filter(target => target.end > target.start).toSorted((a, b) => a.start - b.start)
    .map(target => ({ ...target, own: ownView(target, bounds, camera, textScale) }));
  // Every candidate View, once, with the order of the Targets it comes from.
  const views = new Map();
  const add = (view, index) => { const entry = views.get(view.key) ?? views.set(view.key, { view, from: [] }).get(view.key); entry.from.push(index); };
  add(wide, -1);
  ordered.forEach((target, i) => {
    add(target.own, i);
    const grouped = other => other.need === 'read' && !other.must && other.kind !== 'glide';
    if (!grouped(target)) return;
    for (let j = i + 1, group = [target]; j < ordered.length && j <= i + NEIGHBORS; j++) {
      if (!grouped(ordered[j])) continue;
      group.push(ordered[j]);
      const box = union(group.map(t => t.box)), zoom = Math.max(...group.map(t => t.own.zoom));
      if (zoom <= 1) continue;
      const w = bounds.zoomBox.width / zoom, h = bounds.zoomBox.height / zoom;
      if (box.width > w + EDGE || box.height > h + EDGE) break;
      add(viewOf(box.x + box.width / 2, box.y + box.height / 2, zoom, bounds), i);
    }
  });
  const entries = [...views.values()];

  // The moments between which the camera holds one View, and the Targets it is to show over each.
  const times = [...new Set([0, duration, ...ordered.flatMap(t => [t.start, t.end])].filter(t => t >= 0 && t <= duration))].sort((a, b) => a - b);
  const moments = times.slice(1).map((end, i) => ({ start: times[i], end })).filter(m => m.end - m.start > 1e-9).map(moment => {
    const active = ordered.flatMap((target, i) => target.start <= moment.start + 1e-9 && target.end >= moment.end - 1e-9 ? [i] : []);
    const last = ordered.findLastIndex(target => target.start <= moment.start + 1e-9);
    const near = index => index === -1 || (index >= last - NEAR && index <= last + NEAR + 1) || active.includes(index);
    return { ...moment, active: active.map(i => ordered[i]), views: entries.filter(entry => entry.from.some(near)).map(entry => entry.view) };
  });
  const zoomedFor = moment => Math.max(0, moment.end - Math.max(moment.start, start));
  const costAt = (moment, view, price) => {
    let cost = view.zoom > 1 ? price * zoomedFor(moment) : 0;
    const seconds = moment.end - moment.start;
    for (const target of moment.active) {
      if (!sees(view, target, inset, bounds.window, camera.margin)) cost += target.must ? UNMET : (target.need === 'whole' ? COST.whole : COST.read) * seconds;
      else if (target.need === 'whole' && view.zoom < target.own.zoom) cost += COST.loose * (1 - view.zoom / target.own.zoom) * seconds;
    }
    return cost;
  };
  // The Views of least cost at the price of a second zoomed, one for each moment. Each state is a View and,
  // in the wide shot, the zoomed View the camera left for it (`left`), so coming back in on one overlapping
  // it, an out-and-in, costs COST.outAndIn more.
  const solve = price => {
    let best = moments.length ? moments[0].views.map(view => ({ view, left: null, cost: costAt(moments[0], view, price), back: null })) : [];
    for (const moment of moments.slice(1)) {
      const states = new Map();
      for (const view of moment.views) {
        const here = costAt(moment, view, price);
        for (const before of best) {
          const left = view.zoom > 1 ? null : before.view.zoom > 1 ? before.view : before.left;
          const back = view.zoom > 1 && before.left && overlap(before.left.rect, view.rect) ? COST.outAndIn : 0;
          const cost = before.cost + moveCost(before.view, view, bounds, camera) + back + here, key = `${view.key}|${left?.key ?? ''}`, kept = states.get(key);
          // At an equal cost, arriving now wins over having arrived before, so the camera moves as late as its Targets let it.
          if (!kept || cost < kept.cost - 1e-9 || (cost <= kept.cost + 1e-9 && kept.back.view.key === view.key && before.view.key !== view.key)) states.set(key, { view, left, cost, back: before });
        }
      }
      best = [...states.values()];
    }
    const chosen = [];
    for (let step = best.reduce((a, b) => b.cost < a.cost ? b : a, { cost: Infinity }); step?.view; step = step.back) chosen.unshift(step.view);
    return chosen;
  };
  const budget = camera.zoomedShare * Math.max(0, duration - start);
  // When the Cursor comes to rest on the actions the camera sets off for at `t`.
  const arriving = t => Math.max(-Infinity, ...ordered.filter(target => Math.abs(target.start - t) < 1e-9 && target.reached !== undefined).map(target => target.reached));
  // The rests of the Views chosen for the moments: each run of moments on one View, and a pass through the
  // wide shot between two far apart.
  const restsOf = chosen => {
    const runs = [];
    chosen.forEach((view, i) => { if (runs.at(-1)?.view.key !== view.key) runs.push({ from: moments[i].start, view }); });
    if (!runs.length) runs.push({ from: 0, view: wide });
    const rests = [];
    runs.forEach((run, i) => {
      const before = rests.at(-1), next = runs[i + 1]?.from ?? duration;
      let from = run.from;
      if (before && far(before.view, run.view, bounds, camera)) {
        const back = Math.min(moveSeconds(camera, aimOf(before.view, bounds), aimOf(wide, bounds), bounds), (next - from) / 2);
        before.end = from;
        rests.push({ from, start: from + back, end: from + back, view: wide, through: true });
        from += back;
      }
      const move = before ? moveSeconds(camera, aimOf(rests.at(-1).view, bounds), aimOf(run.view, bounds), bounds) : 0;
      // A move for an action the Cursor glides to comes to rest as the Cursor does (`reached`), not before.
      if (before && !rests.at(-1).through) from = Math.min(Math.max(from, arriving(run.from) - move), next);
      if (rests.at(-1)) rests.at(-1).end = from;
      rests.push({ from, start: from + move, end: next, view: run.view });
    });
    return rests;
  };
  // Seconds the camera is zoomed past ZOOMED from `start` on, moving on its springs as it does in the Final,
  // measured only when it may be past the budget: when the moments zoomed, with as long as its largest move
  // for each time it leaves a zoom, are.
  const zoomedIn = chosen => {
    const leaves = chosen.filter((view, i) => view.zoom > 1 && chosen[i + 1]?.zoom === 1).length;
    const most = chosen.reduce((sum, view, i) => sum + (view.zoom > 1 ? zoomedFor(moments[i]) : 0), 0) + leaves * settleSeconds(camera);
    if (most <= budget) return most;
    let seconds = 0;
    moving(restsOf(chosen), bounds, camera, duration, ZOOM_RATE, (t, zoom) => { if (t >= start && zoom > ZOOMED) seconds += 1 / ZOOM_RATE; });
    return seconds;
  };
  let chosen = solve(COST.zoomed);
  if (zoomedIn(chosen) > budget + 1e-6) {
    let low = COST.zoomed, high = MAX_PRICE;
    chosen = solve(high);
    for (let i = 0; i < PRICE_STEPS; i++) {
      const price = (low + high) / 2, tried = solve(price);
      if (zoomedIn(tried) <= budget + 1e-6) [high, chosen] = [price, tried]; else low = price;
    }
  }

  const rests = restsOf(chosen);
  for (const rest of rests) {
    rest.targets = ordered.filter(target => target.start < rest.end && target.end > rest.from && sees(rest.view, target, inset, bounds.window, camera.margin));
    rest.view = { x: rest.view.x, y: rest.view.y, zoom: rest.view.zoom };
  }
  return { targets: ordered, rests };
}

/**
 * Where the camera wants to be at each moment, asked in time order: the View of the rest it has set off
 * for (planViews), its center and zoom, and that rest as what it heads for (`heading`).
 */
function intents(rests, bounds) {
  const wide = wideView(bounds);
  return t => {
    const rest = rests.findLast(r => r.from <= t) ?? rests[0];
    return rest ? { ...rest.view, heading: rest } : { x: wide.x, y: wide.y, zoom: 1, heading: null };
  };
}

/**
 * The View for every output frame, as a crop of the `zoomBox` in the viewport's CSS pixels: the View of
 * each rest of the plan (planViews `rests`), and between them where the springs are. The springs follow
 * the center and zoom of each rest from when the camera sets off for it, so it never jumps: it eases each
 * move in and out, and settles as quickly as its size asks (moveSeconds), measured from where the camera
 * is then. What it shows stays inside `zoomBox` all the way, since the springs' view is a weighted mean of
 * where they were headed, and every center and log-zoom that keeps inside it lies between two that do; on
 * the way between two Views it may show beside the window what neither shows.
 */
export function cameraTrack({ rests, bounds, camera, duration, fps }) {
  const track = [];
  moving(rests, bounds, camera, duration, fps, (t, zoom, state) => track.push(inside(state.x, state.y, zoom, bounds.zoomBox)));
  return track;
}

/**
 * The camera moving on its springs over `rests`, at `fps` frames a second for `duration` seconds: calls
 * `each(t, zoom, center)` for every frame, as cameraTrack draws it.
 */
function moving(rests, bounds, camera, duration, fps, each) {
  const intentAt = intents(rests, bounds), first = intentAt(0), pair = springs(camera, aimOf(first, bounds)), state = pair.view;
  let heading = first.heading, within = camera.response;
  for (let i = 0, frames = Math.round(duration * fps); i < frames; i++) {
    const intent = intentAt(i / fps), aim = aimOf(intent, bounds);
    if (intent.heading !== heading) [heading, within] = [intent.heading, camera.response * moveShare(camera, state, aim, bounds)];
    pair.toward(aim, 1 / fps, within);
    each(i / fps, Math.max(1, Math.exp(state.z)), state);
  }
}
