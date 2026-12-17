/**
 * Cursor and click-effect state at a moment of a Take, derived from the Timeline.
 * Pure functions shared by Node and the render page; CSS pixels and seconds throughout.
 */

const PRESS_IN = 0.08; // seconds to shrink when a button goes down
/** Seconds the Cursor takes to spring back after a button is released: a press is seen whole once it has. */
export const PRESS_OUT = 0.3;

/** The index of the last entry of `list` (sorted by `time(entry)`) at or before `t`, or -1. */
function lastAt(list, t, time) {
  let low = 0, high = list.length - 1, found = -1;
  while (low <= high) { const mid = (low + high) >> 1; if (time(list[mid]) <= t) { found = mid; low = mid + 1; } else high = mid - 1; }
  return found;
}

/** Seconds of the Final over which the Cursor fades out where it is hidden, and back in. */
export const CURSOR_FADE = 0.3;

/**
 * The spans of the Final, in Final seconds, where the Cursor is hidden: each the Edit lists
 * (`cursorHidden`, in Source seconds, moved by `outputAt`), open to the end when it has none, and one
 * from `endWide` before the Take ends, as the camera heads back wide. A span from Source 0 is open at
 * its start too, so the Cursor is gone from the Final's first frame, through a Start card, with no fade-out.
 */
export function cursorHiddenSpans(cursorHidden, outputAt, { duration, endWide }) {
  return [...cursorHidden.map(({ start, end }) => ({ start: start === 0 ? -Infinity : outputAt(start), end: end === undefined ? Infinity : outputAt(end) })), { start: duration - endWide, end: Infinity }];
}

/** How hidden the Cursor is at Final time `t`, 0 shown to 1 gone: it fades out over `fade` after a span starts and back in over `fade` before it ends. */
export function cursorHiddenAt(spans, t, fade = CURSOR_FADE) {
  return Math.max(0, ...spans.map(({ start, end }) => Math.min(1, Math.max(0, Math.min((t - start) / fade, (end - t) / fade)))));
}

/** Where the pointer moves, in Source seconds: between each two samples at different points or on different Tabs. */
export const pointerMoves = pointer => pointer.slice(1).flatMap(([t, x, y, tab], i) => {
  const [from, x0, y0, tab0] = pointer[i];
  return x !== x0 || y !== y0 || tab !== tab0 ? [{ start: from, end: t }] : [];
});

/**
 * When the pointer next sets off after Source time `t`, given its `moves` (pointerMoves). The probe samples
 * the pointer only while it moves, so one at rest has no samples, and the move that spans `t` from its last
 * sample at rest starts about as its first sample away comes; a move that starts after `t` starts then.
 * Undefined when it never moves again.
 */
function nextMove(moves, t) {
  const move = moves.find(({ end }) => end > t);
  return move && (move.start > t ? move.start : move.end);
}

/**
 * The spans of the Take, in Source seconds and shaped as the Edit's `cursorHidden`, where typing hides
 * the Cursor so it does not cover the text: from each typing's start, or once the press before it is
 * seen whole (afterPress), until the pointer next moves or presses where it rests, open when it does
 * neither again. `cursor` is the Edit's cursor item; `hideWhileTyping: false` hides none.
 */
export function hiddenWhileTyping({ pointer, events }, cursor) {
  if (cursor?.hideWhileTyping === false) return [];
  const seenAt = afterPress(events), moves = pointerMoves(pointer), held = heldSpans(events).toSorted((a, b) => a.t - b.t), spans = [];
  for (const typing of events.filter(event => event.type === 'type').toSorted((a, b) => a.t - b.t)) {
    const start = seenAt(typing.t), end = Math.min(nextMove(moves, start) ?? Infinity, held.find(({ t }) => t > start)?.t ?? Infinity);
    if (spans.length && (spans.at(-1).end ?? Infinity) === end) continue;
    spans.push(end === Infinity ? { start } : { start, end });
  }
  return spans;
}

/** The pointer position at `t`, interpolated between samples; null before the first sample. */
export function pointerAt(pointer, t) {
  const low = lastAt(pointer, t, sample => sample[0]);
  if (low < 0) return null;
  const [t0, x0, y0] = pointer[low], next = pointer[low + 1];
  if (!next || next[0] === t0) return { x: x0, y: y0 };
  const k = (t - t0) / (next[0] - t0);
  return { x: x0 + (next[1] - x0) * k, y: y0 + (next[2] - y0) * k };
}

/** Presses that spark: clicks at their point, drags where they start. */
export function presses(events) {
  return events.flatMap(event => event.type === 'click' ? [{ t: event.t, x: event.x, y: event.y }]
    : event.type === 'drag' ? [{ t: event.t, ...event.from }] : []);
}

/** Click effects alive at `t`, each with its progress from 0 to 1; `clickEffect: false` shows none. */
export function sparksAt(pressList, clickEffect, t) {
  if (!clickEffect) return [];
  const life = (clickEffect.duration ?? 400) / 1000;
  return pressList.filter(p => t >= p.t && t < p.t + life).map(p => ({ x: p.x, y: p.y, progress: (t - p.t) / life }));
}

/** When a button is held: each click and drag from press to release. */
export const heldSpans = events => events.filter(event => event.type === 'click' || event.type === 'drag').map(event => ({ t: event.t, end: event.end ?? event.t }));

/**
 * When what the page did at Source time `t` shows, given the Timeline's `events`: a moment from a
 * press until the Cursor has sprung back from it (PRESS_OUT after the release) shows once it has, so
 * a Tab, a popup or a page a click brings shows only once the click is seen whole; any other, as it is.
 */
export function afterPress(events) {
  const spans = heldSpans(events);
  return t => Math.max(t, ...spans.filter(span => t >= span.t && t < span.end + PRESS_OUT).map(span => span.end + PRESS_OUT));
}

const easeOut = u => 1 - (1 - u) ** 3;
const springBack = u => { const c = 1.70158; return 1 + (c + 1) * (u - 1) ** 3 + c * (u - 1) ** 2; };

/** The Cursor's scale at `t`: down to `press` while a button is held, springing back after; `press: false` keeps 1. */
export function pressScale(spans, press, t) {
  if (typeof press !== 'number') return 1;
  const span = spans[lastAt(spans, t, s => s.t)];
  if (!span) return 1;
  const down = held => 1 - (1 - press) * easeOut(Math.min(1, held / PRESS_IN));
  if (t <= span.end) return down(t - span.t);
  const u = (t - span.end) / PRESS_OUT, from = down(span.end - span.t);
  return u >= 1 ? 1 : from + (1 - from) * springBack(u);
}

/** The cursor shape the page asked for at `t`, as a CSS keyword; `default` before the first. */
export function shapeAt(shapes, t) {
  return shapes[lastAt(shapes, t, entry => entry[0])]?.[1] ?? 'default';
}

// Keywords that name the same picture as one a cursor is more likely to draw.
const ALIASES = {
  progress: 'wait', 'all-scroll': 'move', 'no-drop': 'not-allowed',
  'col-resize': 'ew-resize', 'e-resize': 'ew-resize', 'w-resize': 'ew-resize',
  'row-resize': 'ns-resize', 'n-resize': 'ns-resize', 's-resize': 'ns-resize',
  'ne-resize': 'nesw-resize', 'sw-resize': 'nesw-resize', 'nw-resize': 'nwse-resize', 'se-resize': 'nwse-resize',
};

/** The shape a cursor drawing `drawn` (a Set of names) shows for `keyword`: itself, its alias, or `default`. */
export const drawnShape = (keyword, drawn) => drawn.has(keyword) ? keyword : drawn.has(ALIASES[keyword]) ? ALIASES[keyword] : 'default';

// Seconds a shape must be asked for before the Cursor takes it. The Edit's default, also used when its cursor
// item has no `settle`: an item naming its own drawing, and any Edit written before `settle`, replace the default item.
export const SETTLE = 0.15;

/**
 * The shapes the Cursor shows: each the page asked for at least `settle` seconds, or while a button was held
 * (`spans`), from the moment it was asked; a shorter one, asked only while the Cursor passed over, keeps the
 * shape before it.
 */
function settledShapes(shapes, spans, settle) {
  if (!(settle > 0)) return shapes;
  const shown = [];
  shapes.forEach(([t, shape], i) => {
    const end = shapes[i + 1]?.[0] ?? Infinity;
    const keep = end - t >= settle || spans.some(span => span.t < end && span.end >= t);
    if (keep && shape !== (shown.at(-1)?.[1] ?? 'default')) shown.push([t, shape]);
  });
  return shown;
}

/**
 * The Cursor through a Take: `at(t)` gives its point, scale and the shape it shows, or null before
 * the first pointer sample. `cursor` is the Edit's cursor item.
 */
export function cursorTrack({ pointer, shapes = [], events }, cursor) {
  const spans = heldSpans(events), shown = settledShapes(shapes, spans, cursor.settle ?? SETTLE);
  return {
    at(t) {
      const point = pointerAt(pointer, t);
      if (!point) return null;
      return { ...point, scale: pressScale(spans, cursor.press, t), shape: shapeAt(shown, t) };
    },
  };
}
