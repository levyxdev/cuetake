/**
 * Dead time (GLOSSARY.md): the spans of the Final where nothing happens that the Scenario chose, the
 * Take waiting on the page or App, found so the agent can suggest them to the user as Fast-forwards.
 * CueTake never applies them. Read from the Timeline and the Edit only, never from pixels.
 */
import { finalCamera } from './final-camera.js';
import { hides, maskTrack } from './masks.js';
import { heardInFinal } from './sound.js';
import { keycapTrack } from './shortcuts.js';
import { retimed } from './time-map.js';

/** Seconds of the Final a span of Dead time lasts at least. */
export const DEAD_TIME_MIN = 0.8;

/** CSS pixels of the wide shot a second below which the camera counts as still: a drift too slow to see as the spring settles. */
const CAMERA_STILL = 3;

/** Where the camera moves, in Final seconds: between each two frames whose crops of `zoomBox` (`crops`, one per frame) differ. */
function cameraMoves(crops, fps, zoomBox) {
  const moves = [];
  crops.forEach((crop, i) => {
    const before = crops[i - 1];
    if (!before) return;
    const moved = Math.max(...['x', 'y', 'w', 'h'].map(key => Math.abs(crop[key] - before[key]))) * zoomBox.width / crop.w;
    if (moved * fps > CAMERA_STILL) moves.push({ start: (i - 1) / fps, end: i / fps });
  });
  return moves;
}

/** `seconds` to the hundredth by `round` (Math.round, ceil or floor), not moved by float error. */
const hundredths = (round, seconds) => round(+(seconds * 100).toFixed(6)) / 100;

/** Where the Cursor moves, in Source seconds: between each two pointer samples at different points. */
const cursorMoves = pointer => pointer.slice(1).flatMap(([t, x, y, tab], i) => {
  const [from, x0, y0, tab0] = pointer[i];
  return x !== x0 || y !== y0 || tab !== tab0 ? [{ start: from, end: t }] : [];
});

/**
 * The Dead time of a Take, from its Timeline, its Edit (with defaults), the Final's time map and the Take's
 * Lines placed in the Final (`{ start, duration }`): each span of at least DEAD_TIME_MIN of the Take in the Final with no
 * Line, no Sound heard, the Cursor still (no move, press, typing or Shortcut), no `d.scroll` turning the wheel, the camera still as Render
 * moved it (final-camera.js, with the `stage` Render reported, its `textScale`, `zoomBox` and `window`), no `d.focus` shot the camera frames, spotlight, highlight or Fast-forward,
 * and no Hold, which the Scenario chose. Each span
 * is `final` and `source` `{ start, end }`, to the hundredth.
 */
export function deadTime(timeline, edit, map, lines, stage = {}) {
  const spansOf = types => timeline.events.filter(event => types.includes(event.type)).map(({ t, end }) => ({ start: t, end: end ?? t }));
  const shortcuts = retimed(edit.shortcuts, map), { fps } = edit.output;
  const camera = finalCamera(timeline, edit, map, stage);
  // What the viewer listens to, watches or looks at, and what the Scenario held on, in Final seconds.
  const busy = [
    ...lines.map(({ start, duration }) => ({ start, end: start + duration })),
    ...heardInFinal(edit.sound.heard, { map, duration: timeline.duration }),
    ...retimed([...cursorMoves(timeline.pointer), ...spansOf(['click', 'drag', 'type', 'scroll', 'hold'])], map, ['start', 'end']),
    ...shortcuts.map(({ t }) => ({ start: t, end: t })),
    ...keycapTrack(shortcuts, edit.keycaps).shows.map(({ t, end }) => ({ start: t, end })),
    ...cameraMoves(camera.crops(fps), fps, camera.bounds.zoomBox),
    ...camera.segments.flatMap(segment => segment.targets).filter(target => target.still),
    ...maskTrack(edit.masks, timeline.elements, map).spans.filter(mask => !hides(mask.effect)),
    ...map.spans,
  ];
  const spans = [];
  let from = map.start;
  for (const { start, end } of busy.toSorted((a, b) => a.start - b.start)) {
    if (start - from >= DEAD_TIME_MIN) spans.push({ start: from, end: start });
    from = Math.max(from, end);
  }
  if (map.duration - from >= DEAD_TIME_MIN) spans.push({ start: from, end: map.duration });
  // The Source span is rounded inward, so a Fast-forward written from it never reaches what is around it.
  return spans.map(({ start, end }) => ({
    final: { start: hundredths(Math.round, start), end: hundredths(Math.round, end) },
    source: { start: hundredths(Math.ceil, map.sourceAt(start)), end: hundredths(Math.floor, map.sourceAt(end)) },
  }));
}
