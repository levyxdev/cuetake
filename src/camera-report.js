/**
 * The camera report: how the camera of a Final did, so a change to the camera can be compared by
 * numbers as well as by eye (ADR 0022). Measured from the Views Render draws (final-camera.js), so Node
 * and the render page agree, and from the Timeline, the Edit, the time map and the stage alone (ADR 0002).
 */
import { READ_FOR, READ_WITHIN, ZOOMED, holdsWhole, overlap, settleSeconds } from './camera.js';
import { finalCamera } from './final-camera.js';
import { maskGroupsAt } from './masks.js';

/** Seconds within which the camera going wide and coming back in on the same part of the page is an out-and-in. */
const OUT_AND_IN_WITHIN = 5;
/** How far below a stretch's highest log-zoom the camera still counts as at that zoom, as its springs settle. */
const PEAK_WITHIN = 0.01;
/** CSS px a box may pass the View's edge by and still count as in it. */
const EDGE = 1;

/**
 * Seconds the camera must rest still on a shot for the viewer to find and read it: the third of a second
 * the gaze takes to gather again after a cut (Loschky et al. 2015, https://pmc.ncbi.nlm.nih.gov/articles/PMC4659561),
 * then the shortest a subtitle may show, 5/6 s (Netflix's Timed Text Style Guide). Text that takes longer
 * to read needs longer.
 */
export const BRIEF_SHOT = 1 / 3 + 5 / 6;
/** The Mask effects that show the viewer something, which a View should not cut. */
const SHOWN = new Set(['highlight', 'spotlight']);

const rounded = (value, places) => +value.toFixed(places);

/** Whether `box` shows in the View: as much of it as the View holds, across and down. */
const shows = (view, box) => [['x', 'w', 'width'], ['y', 'h', 'height']].every(([axis, length, size]) =>
  Math.min(box[axis] + box[size], view[axis] + view[length]) - Math.max(box[axis], view[axis]) >= Math.min(box[size], view[length]) - EDGE);

/**
 * How the camera did over a Take's Final, as Render draws it: its Views (`views`, one a frame of the
 * Final at the Edit's fps, final-camera.js `crops`, measured afresh when not given) for its Timeline,
 * Edit, time map and stage (stage.js cameraStage), over the Take, from `map.start` until `map.duration`,
 * never on a card:
 * - `outAndIn`: how many times the camera went wide (zoom ZOOMED or less) and came back in on a View
 *   overlapping the one it left, within OUT_AND_IN_WITHIN of leaving it, with no page change between;
 * - `zoomedShare`: the share of the Take the camera was zoomed past ZOOMED;
 * - `unseen`: seconds the Targets went unseen as they ask, `read` and `whole`, and each such Target with
 *   its `t`, `need` and `seconds`. The Targets are the plan's (final-camera.js targetsOf), each over the
 *   span it asks for, from when it happens, its `t`, or, with none, once the camera's largest move
 *   (settleSeconds) would have reached it, and what an action changed over the last READ_FOR of its span,
 *   once the camera could be there: one to read in the View, all of it or as much as the View holds, at
 *   the zoom it asks for (its own View, READ_WITHIN), and one to see whole in the View whole. The end of
 *   a glide, which only moves the camera where the View does not show it, asks for nothing;
 * - `smallestText`: the smallest text, in 1080p pixels, of a Target with a font size the camera zoomed
 *   on, each at the most the camera zoomed while showing it in its readSpan, or null for none;
 * - `briefShots`: each `d.focus` shot the camera rested still on, zoomed, for less than BRIEF_SHOT, with
 *   the Final second it came to rest (`t`) and the `seconds` it stayed;
 * - `cutMasks`: each highlight and spotlight a zoomed View cut while the camera rested, holding part of
 *   it but not all, with the Final second it started showing (`t`), its `effect` and the `seconds` it
 *   was cut.
 */
/** What verify warns of in a camera report (cameraReport): each shot the camera rested on too briefly, and each highlight or spotlight a View cut. */
export function cameraWarnings({ briefShots = [], cutMasks = [] }) {
  return [
    ...briefShots.map(shot => `The camera rested on the shot at ${shot.t.toFixed(2)} s (Final) for only ${shot.seconds.toFixed(2)} s, less than the ${BRIEF_SHOT.toFixed(2)} s a viewer needs to find it and read anything there. Hold it longer, or frame what it shows with the shot beside it, so the camera does not flash from one shot to the next (narration.md, Pacing the picture by the voice).`),
    ...cutMasks.map(mask => `The ${mask.effect} from ${mask.t.toFixed(2)} s (Final) was cut at the edge of the camera's View for ${mask.seconds.toFixed(2)} s. End it once the Line moves on, before the camera frames something else, or focus a box that holds it.`),
  ];
}

export function cameraReport(timeline, edit, map, stage = {}, views) {
  const { fps } = edit.output, { camera } = edit, { textScale } = stage;
  const final = finalCamera({ pointer: [], ...timeline }, edit, map, stage), { zoomBox } = final.bounds;
  views ??= final.crops(fps);
  const zoomOf = view => zoomBox.width / view.w;
  const frame = t => Math.ceil(t * fps - 1e-6), first = Math.max(0, frame(map.start)), last = Math.min(views.length, frame(map.duration));
  const framesIn = ({ start, end }) => {
    const from = Math.max(first, frame(start));
    return Array.from({ length: Math.max(0, Math.min(last, frame(end)) - from) }, (_, i) => from + i);
  };
  const take = framesIn({ start: map.start, end: map.duration });

  // Each stretch the camera is zoomed, with the frames it arrived at its highest zoom and left it.
  const stretches = [];
  for (const i of take) {
    if (zoomOf(views[i]) <= ZOOMED) continue;
    if (stretches.at(-1)?.end === i) stretches.at(-1).end++; else stretches.push({ start: i, end: i + 1 });
  }
  const peaks = stretches.map(stretch => {
    const frames = framesIn({ start: stretch.start / fps, end: stretch.end / fps }), peak = Math.max(...frames.map(i => Math.log(zoomOf(views[i]))));
    const atPeak = frames.filter(i => Math.log(zoomOf(views[i])) >= peak - PEAK_WITHIN);
    return { arrived: atPeak[0], left: atPeak.at(-1) };
  });
  // A page change, a navigation or a Tab switch, takes the camera wide by design and shows another page,
  // from while the camera is still zoomed, as a click that loads a page starts it.
  const changes = [...final.shownTabs.navigations.map(navigation => navigation.start), ...final.shownTabs.switched].map(frame);
  const outAndIn = peaks.slice(1).filter((next, i) => (next.arrived - peaks[i].left) / fps <= OUT_AND_IN_WITHIN && overlap(views[peaks[i].left], views[next.arrived])
    && !changes.some(change => change > peaks[i].arrived && change <= next.arrived)).length;

  // Text `fontSize` CSS px high at `zoom`, in 1080p pixels, or null where the font size or the stage's scale is unknown.
  const textAt = (target, zoom) => target.fontSize > 0 && textScale > 0 ? target.fontSize * textScale * zoom : null;
  const beat = settleSeconds(camera);
  const spanOf = target => target.kind === 'change'
    ? { start: Math.max(target.start, target.end - READ_FOR), end: target.end }
    : { start: target.t ?? target.start + beat, end: target.end };
  const asks = final.plan.targets.filter(target => target.need !== 'show').map(target => ({
    t: target.t ?? target.start, need: target.need, frames: framesIn(spanOf(target)),
    seen: target.need === 'whole' ? view => holdsWhole(view, target.box) : view => shows(view, target.box) && zoomOf(view) >= target.own.zoom * READ_WITHIN,
  }));
  const missed = asks.map(ask => ({ t: rounded(ask.t, 2), need: ask.need, seconds: rounded(ask.frames.filter(i => !ask.seen(views[i])).length / fps, 2) })).filter(ask => ask.seconds > 0);
  const total = need => rounded(missed.filter(ask => ask.need === need).reduce((sum, ask) => sum + ask.seconds, 0), 2);

  const texts = final.plan.targets.filter(target => target.need === 'read').flatMap(target => {
    const most = Math.max(0, ...framesIn(spanOf(target)).filter(i => shows(views[i], target.box)).map(i => zoomOf(views[i]))), text = textAt(target, most);
    return most > ZOOMED && text !== null ? [text] : [];
  });
  const ending = map.duration - camera.endWide;
  const briefShots = final.plan.rests.filter(rest => rest.view.zoom > ZOOMED && rest.start < ending && rest.end - rest.start < BRIEF_SHOT && rest.targets.some(target => target.kind === 'shot'))
    .map(rest => ({ t: rounded(rest.start, 2), seconds: rounded(Math.max(0, rest.end - rest.start), 2) }));

  // Whether the camera is at rest at frame `i`, not passing over the page on its way.
  const still = i => final.plan.rests.some(rest => i / fps >= rest.start && i / fps < rest.end);
  const elements = new Map((timeline.elements ?? []).map(element => [element.id, element]));
  const cutMasks = (edit.masks ?? []).filter(mask => SHOWN.has(mask.effect)).flatMap(mask => {
    const element = elements.get(mask.element), placed = final.maps.get(element ? element.tab : mask.tab ?? 0) ?? { x: 0, y: 0, scale: 1 };
    const start = map.outputAt(mask.start ?? 0), end = mask.end === undefined ? map.duration : map.outputAt(mask.end);
    const cut = framesIn({ start, end }).filter(i => {
      const view = views[i];
      if (zoomOf(view) <= ZOOMED || !still(i)) return false;
      return maskGroupsAt(mask, element, map.sourceAt(i / fps)).flat().some(rect => {
        const box = { x: placed.x + rect.x * placed.scale, y: placed.y + rect.y * placed.scale, width: rect.width * placed.scale, height: rect.height * placed.scale };
        const crosses = box.x < view.x + view.w && view.x < box.x + box.width && box.y < view.y + view.h && view.y < box.y + box.height;
        return crosses && !holdsWhole(view, box);
      });
    }).length;
    return cut ? [{ t: rounded(start, 2), effect: mask.effect, seconds: rounded(cut / fps, 2) }] : [];
  });
  return {
    outAndIn,
    zoomedShare: take.length ? rounded(take.filter(i => zoomOf(views[i]) > ZOOMED).length / take.length, 2) : 0,
    unseen: { read: total('read'), whole: total('whole'), targets: missed },
    smallestText: texts.length ? rounded(Math.min(...texts), 1) : null,
    briefShots, cutMasks,
  };
}
