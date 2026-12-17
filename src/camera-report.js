/**
 * The camera report: how the camera of a Final did, so a change to the camera can be compared by
 * numbers as well as by eye (ADR 0022). Measured from the Views Render draws (final-camera.js), so Node
 * and the render page agree, and from the Timeline, the Edit, the time map and the stage alone (ADR 0002).
 */
import { GLIDE_READ, READ_FOR, READ_WITHIN, ZOOMED, dialogsSeen, holdsWhole, overlap, settleSeconds } from './camera.js';
import { finalCamera } from './final-camera.js';

/** Seconds within which the camera going wide and coming back in on the same part of the page is an out-and-in. */
const OUT_AND_IN_WITHIN = 5;
/** How far below a stretch's highest log-zoom the camera still counts as at that zoom, as its springs settle. */
const PEAK_WITHIN = 0.01;
/** CSS px a box may pass the View's edge by and still count as in it. */
const EDGE = 1;

const rounded = (value, places) => +value.toFixed(places);
const sameBox = (a, b) => a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;

/** When a camera target is to be read, in Final seconds: from its `t` until READ_FOR after it is done, a glide's end GLIDE_READ, or a shot until its `until`. */
const readSpan = target => ({ start: target.t, end: target.still && target.until !== undefined ? target.until : (target.until ?? target.t) + (target.glide ? GLIDE_READ : READ_FOR) });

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
 *   its `t`, `need` and `seconds`. A camera target is to read over its readSpan, what an action changed over
 *   the last READ_FOR the plan gives it: in the View, all of it
 *   or as much as the View holds, and with its text, where its font size is known, at `textSize`
 *   (READ_WITHIN). A Dialog is to show whole for its beat: from when the camera's largest move
 *   (settleSeconds) would have reached it after it shows, for `dialogRest`, or until it closes;
 * - `smallestText`: the smallest text, in 1080p pixels, of a Target with a font size the camera zoomed
 *   on, each at the most the camera zoomed while showing it in its readSpan, or null for none.
 */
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
  const reads = (target, view) => {
    const text = textAt(target, zoomOf(view));
    return shows(view, target.box) && (text === null || text >= camera.textSize * READ_WITHIN);
  };
  const beat = settleSeconds(camera);
  // What an action changed is to read over the last READ_FOR the plan gives it, which for a far one comes
  // after its action has been read and the camera moved there; one the plan left out, from as it shows.
  const planned = final.plan.targets.filter(target => target.kind === 'change' && target.end > target.start);
  const spanOf = target => {
    const change = target.change && planned.find(other => other.t === target.t && sameBox(other.box, target.box));
    return change ? { start: Math.max(change.start, change.end - READ_FOR), end: change.end } : readSpan(target);
  };
  const asks = [
    ...final.targets.map(target => ({ t: target.t, need: 'read', frames: framesIn(spanOf(target)), seen: view => reads(target, view) })),
    ...dialogsSeen(final.dialogs, final.pressed).map(dialog => ({
      t: dialog.t, need: 'whole', frames: framesIn({ start: dialog.t + beat, end: Math.min(dialog.closed ?? Infinity, dialog.t + beat + camera.dialogRest) }), seen: view => holdsWhole(view, dialog.box),
    })),
  ];
  const missed = asks.map(ask => ({ t: rounded(ask.t, 2), need: ask.need, seconds: rounded(ask.frames.filter(i => !ask.seen(views[i])).length / fps, 2) })).filter(ask => ask.seconds > 0);
  const total = need => rounded(missed.filter(ask => ask.need === need).reduce((sum, ask) => sum + ask.seconds, 0), 2);

  const texts = final.targets.flatMap(target => {
    const most = Math.max(0, ...framesIn(spanOf(target)).filter(i => shows(views[i], target.box)).map(i => zoomOf(views[i]))), text = textAt(target, most);
    return most > ZOOMED && text !== null ? [text] : [];
  });
  return {
    outAndIn,
    zoomedShare: take.length ? rounded(take.filter(i => zoomOf(views[i]) > ZOOMED).length / take.length, 2) : 0,
    unseen: { read: total('read'), whole: total('whole'), targets: missed },
    smallestText: texts.length ? rounded(Math.min(...texts), 1) : null,
  };
}
