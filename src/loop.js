/**
 * The Loop: a short, muted video of a Take whose end meets its start, written beside its Final for pages
 * that autoplay it. Shared by Node and the render page. Pure functions, no imports.
 *
 * The Edit's `loop` names the span it shows, `start` and `end` in Source seconds (the whole Take without
 * them), and each file it is written to, `mp4` and `gif`, each `{ width, fps }` or `false`. Its height
 * follows the Final's proportions. Over its last `back` seconds of the Final the Cursor and the camera
 * head back to where they were at its start, so its end meets its start.
 */

/** Each format a Loop is written in, the file it goes to and its size and frame rate by default, suited to a README. */
export const LOOP_FORMATS = {
  mp4: { file: 'loop.mp4', width: 1280, fps: 30 },
  gif: { file: 'loop.gif', width: 800, fps: 25 },
};
/** Seconds of the Final over which a Loop's Cursor and camera head back to where they were at its start. */
export const LOOP_BACK = 1.5;

// A GIF holds a frame for whole hundredths of a second, and browsers slow one held less than 2 to 10.
const FPS_LIMIT = { mp4: [120, ''], gif: [50, ', since a GIF holds each frame at least 2 hundredths of a second'] };
const SPAN_KEYS = new Set(['start', 'end', 'back']);
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const isNumber = value => typeof value === 'number' && Number.isFinite(value);

/** A height for `width` in the proportions of `output`, rounded to an even pixel count. */
const heightFor = (width, { width: w, height: h }) => Math.max(2, Math.round(width * h / w / 2) * 2);

/** What stops the Loop `asked` (an object) of a Take `duration` Source seconds long from being written, each naming its field. */
function loopProblems(asked, duration) {
  const problems = [], { start = 0, end = duration, back = LOOP_BACK } = asked;
  if (!(isNumber(start) && isNumber(end) && start >= 0 && end <= duration + 1e-6 && start < end)) {
    problems.push(`loop.start and loop.end are ${JSON.stringify(start)} and ${JSON.stringify(end)}; give a start before the end, in Source seconds from 0 to ${duration.toFixed(2)}`);
  }
  if (!(isNumber(back) && back > 0)) problems.push(`loop.back is ${JSON.stringify(back)}; use the seconds of the Final the Cursor and camera take to head back to the start, more than 0`);
  for (const key of Object.keys(asked).filter(key => !SPAN_KEYS.has(key) && !(key in LOOP_FORMATS))) problems.push(`loop.${key} is not a format CueTake writes; use ${Object.keys(LOOP_FORMATS).join(' or ')}`);
  for (const [format, defaults] of Object.entries(LOOP_FORMATS)) {
    if (asked[format] === false) continue;
    const { width, fps } = { ...defaults, ...asked[format] }, [most, why] = FPS_LIMIT[format];
    if (!(Number.isInteger(width) && width >= 16 && width % 2 === 0)) problems.push(`loop.${format}.width is ${JSON.stringify(width)}; use an even number of pixels, at least 16`);
    if (!(Number.isInteger(fps) && fps >= 1 && fps <= most)) problems.push(`loop.${format}.fps is ${JSON.stringify(fps)}; use a whole number of frames per second from 1 to ${most}${why}`);
  }
  if (Object.keys(LOOP_FORMATS).every(format => asked[format] === false)) problems.push(`loop writes no file: give ${Object.keys(LOOP_FORMATS).join(' or ')} a { width, fps }, or remove loop`);
  return problems;
}

/**
 * The Loop the Edit's `loop` asks for, under the Take's time map `map` and the Final's `output` size: its
 * `start` and `end` in Final seconds, `back`, and each of its `outputs`, `{ format, file, width, height, fps,
 * frames }`, none while `problems` name what stops it. Null when the Edit names none.
 */
export function loopPlan({ loop, map, output }) {
  if (!loop) return null;
  const duration = map.sourceAt(map.duration);
  if (!isObject(loop)) return { start: 0, end: map.duration, back: LOOP_BACK, outputs: [], problems: [`loop is ${JSON.stringify(loop)}; use {} for the whole Take, or { start, end } in Source seconds`] };
  const asked = loop, problems = loopProblems(asked, duration);
  if (problems.length) return { start: 0, end: map.duration, back: LOOP_BACK, outputs: [], problems };
  const start = asked.start === undefined ? 0 : map.outputAt(asked.start), end = asked.end === undefined ? map.duration : map.outputAt(asked.end);
  const outputs = Object.entries(LOOP_FORMATS).filter(([format]) => asked[format] !== false).map(([format, defaults]) => {
    const { file, width, fps } = { ...defaults, ...asked[format] };
    return { format, file, width, height: heightFor(width, output), fps, frames: Math.round((end - start) * fps) };
  });
  return { start, end, back: Math.min(asked.back ?? LOOP_BACK, (end - start) / 2), outputs, problems };
}

/** How far a Loop (loopPlan's) has headed back to its start at Final time `t`, 0 to 1, easing in and out over its last `back` seconds. */
function homeward({ end, back }, t) {
  const u = Math.min(1, Math.max(0, (t - (end - back)) / back));
  return u * u * (3 - 2 * u);
}

/**
 * The camera of a Loop (loopPlan's) at any Final time, from `cropAt`, the Final's: as the Final's until its
 * last `back` seconds, then heading back to its crop at the start, its center evenly and its zoom in even
 * steps, so it moves as fast zoomed in as wide.
 */
export function loopCrop(plan, cropAt) {
  const first = cropAt(plan.start);
  return t => {
    const u = homeward(plan, t), now = cropAt(t);
    if (u <= 0) return now;
    const w = now.w * (first.w / now.w) ** u, h = now.h * (first.h / now.h) ** u;
    const cx = now.x + now.w / 2 + (first.x + first.w / 2 - now.x - now.w / 2) * u, cy = now.y + now.h / 2 + (first.y + first.h / 2 - now.y - now.h / 2) * u;
    return { x: cx - w / 2, y: cy - h / 2, w, h };
  };
}

/**
 * The Cursor of a Loop (loopPlan's) at any Final time, from `cursorAt`, the Final's (`{ x, y, scale, shape }`
 * or null): over the Loop's last `back` seconds it glides back to its point and size at the start, taking
 * the shape it had there halfway. One that had not shown yet at the start stays where it is, and loopHidden fades it out.
 */
export function loopCursor(plan, cursorAt) {
  const first = cursorAt(plan.start);
  return t => {
    const u = homeward(plan, t), now = cursorAt(t);
    if (u <= 0 || !now || !first) return now;
    const toward = key => now[key] + (first[key] - now[key]) * u;
    return { ...now, x: toward('x'), y: toward('y'), scale: toward('scale'), shape: u >= 0.5 ? first.shape : now.shape };
  };
}

/**
 * How hidden a Loop's Cursor is at any Final time, 0 shown to 1 gone, from `hiddenAt`, the Final's: over
 * its last `back` seconds it heads to how hidden it was at the start, gone when `cursorAt` (the Final's
 * Cursor) had not shown yet then.
 */
export function loopHidden(plan, hiddenAt, cursorAt) {
  const first = cursorAt(plan.start) ? hiddenAt(plan.start) : 1;
  return t => {
    const u = homeward(plan, t), now = hiddenAt(t);
    return now + (first - now) * u;
  };
}

/**
 * What stops a Loop file, `output` of its plan, from playing as planned, from `media`, what a browser decoded of
 * it (render.js inspectLoop), or null when it is missing: an MP4 at another size, with frames missing or that
 * do not decode, or with audio; a GIF at another size, of another length, or that does not repeat forever.
 */
export function loopFileProblems(output, media) {
  const { file, width, height, fps, frames } = output;
  if (!media) return [`${file} is missing; render again`];
  const problems = [];
  if (media.width !== width || media.height !== height) problems.push(`${file} is ${media.width}×${media.height}, expected ${width}×${height}`);
  if (output.format === 'gif') {
    // A GIF's frames last whole hundredths of a second, which add up to its length rounded once.
    const length = Math.round(frames * 100 / fps) / 100;
    if (Math.abs(media.duration - length) > 0.005) problems.push(`${file} lasts ${media.duration.toFixed(2)} s, expected ${length.toFixed(2)} s`);
    if (media.repeats !== 'forever') problems.push(`${file} repeats ${media.repeats} times, expected forever`);
    return problems;
  }
  if (media.packets !== frames) problems.push(`${file} has ${media.packets} frames, expected ${frames}`);
  if (media.decodedFrames !== media.packets) problems.push(`${file} decoded only ${media.decodedFrames} of ${media.packets} frames`);
  if (media.audio) problems.push(`${file} has an audio track; a Loop is muted`);
  return problems;
}
