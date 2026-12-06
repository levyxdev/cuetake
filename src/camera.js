/**
 * Camera math shared by Node and the render page. Pure functions, no imports.
 *
 * Modeled on Screen Studio's auto zoom: zooms come from actions; actions close together form one
 * zoom segment, held at one zoom, that moves between them and follows the cursor only as far as they
 * need to stay in view; a shot the Scenario focused holds the camera from the moment it asked until
 * it ends or something else takes the camera; the camera moves on critically damped springs, so it
 * eases in, never overshoots and settles quickly enough to keep text readable. Because
 * the whole Timeline is known in advance, the camera starts moving `lead` seconds before each
 * action and every Final ends on the wide shot.
 *
 * Everything here is in CSS pixels of the captured viewport and seconds since capture start.
 */

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const SAFE_AREA = 0.8; // while zoomed, the cursor stays within this central fraction of the view

/** The zoom that frames `box` with `padding` on every side, between 1 and `maxZoom`. */
export function fitZoom(box, viewport, { maxZoom, padding }) {
  return clamp(Math.min(viewport.width / (box.width + 2 * padding), viewport.height / (box.height + 2 * padding)), 1, maxZoom);
}

/** The viewport crop centered on (x, y) at `zoom`, kept inside the viewport. */
export function cropAround(x, y, zoom, viewport) {
  zoom = Math.max(1, zoom);
  const w = viewport.width / zoom, h = viewport.height / zoom;
  return { x: clamp(x - w / 2, 0, viewport.width - w), y: clamp(y - h / 2, 0, viewport.height - h), w, h };
}

/**
 * Zoom segments, each holding the camera on one or more shots. A target the Scenario focused (`still`)
 * is a segment of its own, at its own zoom: the camera heads to its box `lead` before its `t`, so it is
 * there when the Scenario asked, and leaves at once at its `until`, or, with none, when something else
 * takes the camera. It replaces the automatic targets (clicks, typing, drags) from `lead` before it to
 * its end, or, open, to its `t`, unless a cut or a scroll ends it first. Automatic targets want the
 * camera from `lead` before them until `hold` after them (or after their typing ends), and share one
 * segment with those whose windows touch or sit within `chainGap`, at the closest zoom that fits them
 * all, so the camera never zooms within one.
 *
 * A focused target takes the camera from what came before it, though not before the moment an earlier
 * focused target was called; an automatic one takes it once a focused target ends, or from the moment
 * an open one was called. A segment taken ends where the next starts, so the camera moves straight
 * there, and each shot's `start` and `end` say when the camera frames it. A target that would barely
 * zoom (below `minZoom`) stays wide: a focused one still takes the camera, holding it at zoom 1, and an
 * automatic one takes nothing. Segments stop `endWide` before the Final ends. None spans one of the
 * `cuts` or the `scrolls` ({ start, end } each): the camera cuts to wide at a cut's start, and is back
 * wide `response` before a scroll starts, and it stays wide until either ends, so the page never moves
 * or changes under a zoom. A shot ends there, and the targets on either side never share a segment.
 */
export function zoomSegments(targets, viewport, camera, duration, cuts = [], scrolls = []) {
  const { lead, hold, chainGap, minZoom, endWide, response = 0 } = camera;
  const last = duration - endWide;
  // Where the camera is wide: from each cut, and from `response` before each scroll, until it ends.
  const breaks = [...cuts, ...scrolls.map(s => ({ start: s.start - response, end: s.end }))];
  const started = t => breaks.filter(b => b.start <= t);
  const wideUntil = t => Math.max(-Infinity, ...started(t).map(b => b.end));
  const nextBreak = t => Math.min(Infinity, ...breaks.filter(b => b.start > t).map(b => b.start));
  // Targets between the same breaks may share a segment, or a shot and the targets it replaces.
  const period = t => started(t).length;
  const focused = targets.filter(target => target.still);
  const replaced = target => !target.still && focused.some(shot => target.t >= shot.t - lead && target.t <= (shot.until ?? shot.t) && period(target.t) === period(shot.t));
  const segments = [];
  for (const target of targets.filter(target => !replaced(target)).toSorted((a, b) => a.t - b.t)) {
    const fit = target.zoom ?? fitZoom(target.box, viewport, camera);
    if ((fit < minZoom && !target.still) || target.t - lead >= last) continue;
    const zoom = fit < minZoom ? 1 : fit;
    const previous = segments.at(-1), held = previous?.still && previous.shots[0];
    const kept = !held ? -Infinity : target.still ? held.t : Math.min(held.until ?? held.t, previous.end);
    const start = Math.max(0, target.t - lead, wideUntil(target.t), kept);
    const leaves = target.still ? target.until ?? Infinity : Math.max(target.t, target.until ?? target.t) + hold;
    const end = Math.min(last, nextBreak(target.t), leaves);
    if (end <= start) continue;
    const shot = { t: target.t, box: target.box, zoom, start, end, ...(target.until !== undefined && { until: target.until }), ...(target.still && { still: true }) };
    if (previous && !previous.still && !target.still && start - previous.end <= chainGap && period(previous.shots[0].t) === period(target.t)) {
      previous.shots.push(shot);
      previous.end = Math.max(previous.end, end);
      previous.zoom = Math.min(previous.zoom, zoom);
      continue;
    }
    if (previous) for (const taken of [previous, ...previous.shots]) taken.end = Math.min(taken.end, start);
    segments.push({ start, end, zoom, shots: [shot], ...(target.still && { still: true }) });
  }
  return segments;
}

/** The center nearest `center` whose view, `half` wide on each side, holds `low` to `high`. */
const reach = (center, low, high, half) => clamp(center, high - half, low + half);

/**
 * Where the camera wants to be (center and zoom) before spring smoothing, asked frame by frame in time
 * order. It centers on a segment's first target, then moves only as far as each later target, with
 * `padding`, or the cursor needs to stay in view, so actions in one area play out under a still
 * camera. It follows the cursor only once the cursor has reached the latest target's box, with
 * `padding`, so the camera never lurches toward where the cursor rested before; while a `still`
 * target is the latest, as one the Scenario focused, it never follows, so the view stays on that box
 * wherever the cursor rests. `pointerAt(t)` may be null.
 */
export function intents(segments, viewport, camera, pointerAt) {
  let framing = null;
  return t => {
    const segment = segments.find(s => t >= s.start && t < s.end);
    if (!segment) { framing = null; return { x: viewport.width / 2, y: viewport.height / 2, zoom: 1 }; }
    // Reach each shot `lead` before its action, so the camera arrives as the action happens.
    const shot = segment.shots.findLast(s => s.t - camera.lead <= t) ?? segment.shots[0];
    const { zoom } = segment, { box } = shot, pad = camera.padding;
    const half = { x: viewport.width / (2 * zoom), y: viewport.height / (2 * zoom) };
    if (framing?.segment !== segment) framing = { segment, shot, x: box.x + box.width / 2, y: box.y + box.height / 2, reached: false };
    else if (framing.shot !== shot) {
      Object.assign(framing, { shot, reached: false });
      framing.x = reach(framing.x, box.x - pad, box.x + box.width + pad, half.x);
      framing.y = reach(framing.y, box.y - pad, box.y + box.height + pad, half.y);
    }
    const pointer = camera.follow && !shot.still ? pointerAt?.(t) : null;
    // The cursor is followed once it reaches the shot's box, not while it is still on its way from where it rested.
    framing.reached ||= !!pointer && pointer.x >= box.x - pad && pointer.x <= box.x + box.width + pad && pointer.y >= box.y - pad && pointer.y <= box.y + box.height + pad;
    if (pointer && framing.reached) {
      framing.x = clamp(framing.x, pointer.x - half.x * SAFE_AREA, pointer.x + half.x * SAFE_AREA);
      framing.y = clamp(framing.y, pointer.y - half.y * SAFE_AREA, pointer.y + half.y * SAFE_AREA);
    }
    framing.x = clamp(framing.x, half.x, viewport.width - half.x);
    framing.y = clamp(framing.y, half.y, viewport.height - half.y);
    return { x: framing.x, y: framing.y, zoom };
  };
}

/**
 * The visible viewport crop for every output frame. The intent is followed by two critically damped
 * springs in series on center and log-zoom, which ease each move in and out and settle in about
 * `response` seconds. At the start of each of the `cuts` the camera is wide at once.
 */
export function cameraTrack({ targets, viewport, camera, duration, fps, pointerAt, cuts = [], scrolls = [] }) {
  const intentAt = intents(zoomSegments(targets, viewport, camera, duration, cuts, scrolls), viewport, camera, pointerAt);
  // The pair settles about as fast as one spring with omega 4 / response.
  const omega = 6.8 / camera.response, steps = 4, dt = 1 / (fps * steps);
  const start = intentAt(0);
  const spring = () => ({ position: { x: start.x, y: start.y, z: Math.log(start.zoom) }, velocity: { x: 0, y: 0, z: 0 } });
  const aim = spring(), view = spring(), state = view.position;
  const follow = ({ position, velocity }, target, key) => {
    velocity[key] += (omega * omega * (target[key] - position[key]) - 2 * omega * velocity[key]) * dt;
    position[key] += velocity[key] * dt;
  };
  const track = [], cutTimes = cuts.map(c => c.start).toSorted((a, b) => a - b);
  let cut = 0;
  for (let i = 0, frames = Math.round(duration * fps); i < frames; i++) {
    const goal = intentAt(i / fps);
    if (cut < cutTimes.length && i / fps >= cutTimes[cut]) {
      while (cut < cutTimes.length && i / fps >= cutTimes[cut]) cut++;
      for (const { position, velocity } of [aim, view]) Object.assign(position, { x: viewport.width / 2, y: viewport.height / 2, z: 0 }), Object.assign(velocity, { x: 0, y: 0, z: 0 });
      track.push(cropAround(viewport.width / 2, viewport.height / 2, 1, viewport));
      continue;
    }
    const target = { x: goal.x, y: goal.y, z: Math.log(goal.zoom) };
    for (let step = 0; step < steps; step++) for (const key of ['x', 'y', 'z']) {
      follow(aim, target, key);
      follow(view, aim.position, key);
    }
    track.push(cropAround(state.x, state.y, Math.exp(state.z), viewport));
  }
  return track;
}
