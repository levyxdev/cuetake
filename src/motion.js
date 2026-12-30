/**
 * How the Director's hand moves: durations from Fitts's law, a quick start and a long settle, a
 * slight arc, pauses around presses and Shortcuts, a held click or key, uneven typing and scrolls that
 * flick quickly and settle long. Pure and
 * seeded, so a Scenario moves the same way on every recording. CSS pixels and milliseconds throughout.
 */

const REACH_MS = 250, REACH_MS_PER_BIT = 150; // Fitts's law: REACH_MS + REACH_MS_PER_BIT * log2(distance / size + 1)
const MAX_AVERAGE_SPEED = 1100; // CSS px/s; with the ease's 1.8× peak, a move at speed 1 stays under about 2000 px/s
const DRAG_SLOWDOWN = 1.5; // a held button makes people slower
const POINT_SIZE = 24; // target size for moves to a bare point
const BEND = 0.1, MAX_BEND = 80; // the arc's sideways offset, as a share of the distance and in CSS px
const LANDING = 0.15, MAX_LANDING = 8; // a click lands at most this share of its box's size, and CSS px, from the center
const SCROLL_MS = 300, SCROLL_MS_PER_BIT = 300, SCROLL_UNIT = 300; // a scroll takes SCROLL_MS + SCROLL_MS_PER_BIT * log2(distance / SCROLL_UNIT + 1)
const MAX_SCROLL_SPEED = 3000; // CSS px/s on average: a quick flick of a wheel or trackpad
const PAUSES = { beforePress: 50, press: 100, betweenPresses: 80, afterRelease: 150, afterGrab: 100, beforeDrop: 100, beforeKey: 150, afterKey: 250, afterScroll: 200, look: 300 }; // beforePress: after the glide's last pixel, which itself settles for a tenth of a second or so (ease); press: how long a click or key is held; betweenPresses: of a double-click; look: at what a search's turn of the wheel brought into view
const PAUSE_JITTER = 0.25, TYPING_JITTER = 0.4, WORD_BREAK = 1.5;

/** A deterministic source of numbers in [0, 1) (mulberry32). */
export function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Where a hand rests on the page before it acts, as shares of the viewport: somewhere on the right, around the middle.
const REST = { x: [0.6, 0.85], y: [0.35, 0.65] };

/** Where the cursor rests in a `viewport` before the first action, in whole CSS px, picked by `rand`. */
export function restSpot(viewport, rand) {
  const within = ([low, high], size) => Math.round(size * (low + (high - low) * rand()));
  return { x: within(REST.x, viewport.width), y: within(REST.y, viewport.height) };
}

/** How long a person takes to move `distance` onto a target `size` across. */
export function reachMs(distance, size = POINT_SIZE, { speed = 1, drag = false } = {}) {
  if (distance < 1) return 0;
  const fitts = REACH_MS + REACH_MS_PER_BIT * Math.log2(distance / Math.max(1, size) + 1);
  return Math.max(fitts, distance / MAX_AVERAGE_SPEED * 1000) * (drag ? DRAG_SLOWDOWN : 1) / speed;
}

/** How long a person takes to scroll `distance` CSS px: longer the farther, but a long scroll flicks fast. */
export function scrollMs(distance, { speed = 1 } = {}) {
  if (distance < 1) return 0;
  return Math.max(SCROLL_MS + SCROLL_MS_PER_BIT * Math.log2(distance / SCROLL_UNIT + 1), distance / MAX_SCROLL_SPEED * 1000) / speed;
}

/** Progress along a move or scroll at time share `t`: minimum-jerk, warped so it peaks early and settles long. */
export const ease = t => { const u = t ** 0.75; return u * u * u * (10 - 15 * u + 6 * u * u); };

/** Points sampled along each stretch of a curve a drag draws. */
const CURVE_STEPS = 16;

/** The smooth curve through `points`, in one stroke (a Catmull-Rom spline): its `length` and its point at the share `k` of that length. */
function curve(points) {
  const line = points.slice(0, -1).flatMap((b, i) => {
    const a = points[i - 1] ?? b, c = points[i + 1], d = points[i + 2] ?? c;
    const on = (axis, t) => b[axis] + (c[axis] - a[axis]) * t / 2 + (2 * a[axis] - 5 * b[axis] + 4 * c[axis] - d[axis]) * t * t / 2 + (3 * b[axis] - a[axis] - 3 * c[axis] + d[axis]) * t ** 3 / 2;
    return Array.from({ length: CURVE_STEPS }, (_, step) => ({ x: on('x', step / CURVE_STEPS), y: on('y', step / CURVE_STEPS) }));
  }).concat(points.at(-1));
  const far = [0];
  for (let i = 1; i < line.length; i++) far.push(far[i - 1] + Math.hypot(line[i].x - line[i - 1].x, line[i].y - line[i - 1].y));
  const length = far.at(-1);
  return {
    length,
    at(k) {
      const i = Math.max(1, far.findIndex(reached => reached >= k * length)), share = (k * length - far[i - 1]) / (far[i] - far[i - 1] || 1);
      return { x: line[i - 1].x + (line[i].x - line[i - 1].x) * share, y: line[i - 1].y + (line[i].y - line[i - 1].y) * share };
    },
  };
}

/**
 * A move from `from` to `to`: its duration and its point at time share `t`, along a slight arc, or in one
 * smooth stroke through the points of `through`.
 */
export function reach(from, to, { size, duration, speed, drag, rand, through = [] }) {
  if (through.length) {
    const { length, at } = curve([from, ...through, to]);
    return { duration: duration ?? reachMs(length, size, { speed, drag }), at: t => t < 1 ? at(ease(t)) : { x: to.x, y: to.y } };
  }
  const dx = to.x - from.x, dy = to.y - from.y, distance = Math.hypot(dx, dy);
  const bend = Math.min(distance * BEND, MAX_BEND) * (0.5 + rand() / 2) * (rand() < 0.5 ? -1 : 1);
  const control = { x: from.x + dx / 2 - dy / (distance || 1) * bend, y: from.y + dy / 2 + dx / (distance || 1) * bend };
  return {
    duration: duration ?? reachMs(distance, size, { speed, drag }),
    at(t) {
      const k = ease(t), j = 1 - k;
      return { x: j * j * from.x + 2 * j * k * control.x + k * k * to.x, y: j * j * from.y + 2 * j * k * control.y + k * k * to.y };
    },
  };
}

/** Where a click lands: a little off the center of its box, never more than a few pixels. */
export function landing(box, rand) {
  const off = size => (rand() * 2 - 1) * Math.min(LANDING * size, MAX_LANDING);
  return { x: box.x + box.width / 2 + off(box.width), y: box.y + box.height / 2 + off(box.height) };
}

/** A named pause as it lasts on average. */
export const typicalPauseMs = (name, speed) => PAUSES[name] / speed;

/** A named pause, a little uneven. */
export const pauseMs = (name, speed, rand) => typicalPauseMs(name, speed) * (1 + (rand() * 2 - 1) * PAUSE_JITTER);

/** The delay after each typed character: uneven, longer after a word, averaging `msPerChar`. */
export function typingDelays(text, msPerChar, rand) {
  const chars = [...text];
  const raw = chars.map(c => (1 + (rand() * 2 - 1) * TYPING_JITTER) * (/[\s.,;:!?，。；：！？]/.test(c) ? WORD_BREAK : 1));
  const total = raw.reduce((sum, d) => sum + d, 0);
  return raw.map(d => d / total * msPerChar * chars.length);
}
