/**
 * Where a Take's Marks and actions show in its Final, for a Film built over it: `d.mark` notes a Mark in Source
 * seconds and its Tab's CSS pixels, as the Timeline holds each action, and here both move through the time map, the Tab's place in the
 * window and the camera's View, as Render draws them, into Final seconds and Final pixels.
 */
import { finalCamera } from './final-camera.js';
import { layout } from './stage.js';
import { ACTIONS } from './changes.js';
import { inWindow } from './tabs.js';

const rounded = (value, places) => +value.toFixed(places);

/**
 * The Marks of the `timeline` as `{ name, t, frame, box? }`, and, in a Take that has any, its clicks, drags, typing
 * and Shortcuts as `{ type, t, frame, end, at?, from?, to?, box?, keys? }`, `t` being the press itself: Final seconds, the Final's
 * frame that shows it, and Final pixels, from the Edit, the time map and the stage Render reports
 * (stage.js cameraStage). `keys` are the seconds of each key typed, or a Shortcut's keys.
 */
export function marksInFinal(timeline, edit, map, stage = {}) {
  const events = timeline.events ?? [];
  if (!events.some(event => event.type === 'mark')) return { marks: [], actions: [] };
  const { fps } = edit.output, final = finalCamera({ pointer: [], ...timeline }, edit, map, stage), views = final.crops(fps);
  const { zoomBox } = layout(edit, timeline.viewport, stage.chrome ?? 0);
  const at = t => rounded(map.outputAt(t), 3);
  const place = ({ name, type, t, end, x, y, from, to, box, keys }) => {
    const frame = Math.max(0, Math.min(views.length - 1, Math.round(map.outputAt(t) * fps))), view = views[frame];
    // The View fills the zoomBox, so its width gives the Final pixels a window CSS pixel covers.
    const k = zoomBox.w / view.w, point = p => ({ x: rounded(zoomBox.x + (p.x - view.x) * k, 1), y: rounded(zoomBox.y + (p.y - view.y) * k, 1) });
    const placed = box && { box: { ...point(box), width: rounded(box.width * k, 1), height: rounded(box.height * k, 1) } };
    if (type === 'mark') return { name, t: at(t), frame, ...placed };
    return {
      type, t: at(t), frame, ...(end !== undefined && { end: at(end) }), ...(typeof x === 'number' && { at: point({ x, y }) }),
      ...(from && { from: point(from), to: point(to) }), ...placed, ...(keys && { keys: type === 'type' ? keys.map(at) : keys }),
    };
  };
  const of = wanted => inWindow({}, events.filter(event => wanted(event.type)), final.maps).targets.map(place);
  return { marks: of(type => type === 'mark'), actions: of(type => ACTIONS.has(type)) };
}
