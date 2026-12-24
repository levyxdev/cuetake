/**
 * Where a Take's Marks show in its Final, for a Film built over it: `d.mark` notes a Mark in Source
 * seconds and its Tab's CSS pixels, and here it moves through the time map, the Tab's place in the
 * window and the camera's View, as Render draws them, into Final seconds and Final pixels.
 */
import { finalCamera } from './final-camera.js';
import { layout } from './stage.js';
import { inWindow } from './tabs.js';

const rounded = (value, places) => +value.toFixed(places);

/**
 * Each Mark of the `timeline` as `{ name, t, frame, box? }`: its Final second, the Final's frame that shows
 * it, and its box in Final pixels, from the Edit, the time map and the stage Render reports (stage.js cameraStage).
 */
export function marksInFinal(timeline, edit, map, stage = {}) {
  const marks = (timeline.events ?? []).filter(event => event.type === 'mark');
  if (!marks.length) return [];
  const { fps } = edit.output, final = finalCamera({ pointer: [], ...timeline }, edit, map, stage), views = final.crops(fps);
  const { zoomBox } = layout(edit, timeline.viewport, stage.chrome ?? 0);
  return inWindow({}, marks, final.maps).targets.map(({ name, t, box }) => {
    const at = map.outputAt(t), frame = Math.max(0, Math.min(views.length - 1, Math.round(at * fps))), view = views[frame];
    // The View fills the zoomBox, so its width gives the Final pixels a window CSS pixel covers.
    const k = zoomBox.w / view.w;
    return {
      name, t: rounded(at, 3), frame,
      ...(box && { box: { x: rounded(zoomBox.x + (box.x - view.x) * k, 1), y: rounded(zoomBox.y + (box.y - view.y) * k, 1), width: rounded(box.width * k, 1), height: rounded(box.height * k, 1) } }),
    };
  });
}
