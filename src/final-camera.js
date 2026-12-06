/**
 * The camera through a Take's Final, shared by Node and the render page, so whatever asks how the
 * camera moves sees what Render draws: the Timeline's input and the Edit's camera targets moved into
 * the window's CSS pixels (tabs.js) and into Final time (time-map.js), and what camera.js makes of them.
 */
import { cameraTrack, zoomSegments } from './camera.js';
import { pointerAt } from './cursor.js';
import { inWindow, tabTrack, windowMaps } from './tabs.js';
import { retimed } from './time-map.js';

/**
 * The camera of a Take from its Timeline's `viewport`, `tabs`, `pointer` and `events`, its Edit and its
 * time map: where each Tab sits in the window (`maps`), the input placed there (`placed`), the camera's
 * `targets` and the zoom segments made of them, both in Final time, the Tabs shown (`shownTabs`), and
 * `crops(fps)`, the camera's crop for every output frame. It follows the pointer at each moment's Source
 * time and cuts to wide where the window shows another tab or a page it shows navigates (tabTrack).
 */
export function finalCamera({ viewport, tabs, pointer, events }, edit, map) {
  const { camera } = edit;
  const maps = windowMaps(tabs, viewport, edit.tabs.placement), placed = inWindow({ pointer, events }, camera.targets, maps);
  const targets = retimed(placed.targets, map, ['t', 'until']), scrolls = retimed(camera.scrolls ?? [], map, ['start', 'end']);
  const shownTabs = tabTrack({ tabs, events, viewport }, edit.tabs, map);
  return {
    maps, placed, targets, shownTabs,
    segments: zoomSegments(targets, viewport, camera, map.duration, shownTabs.cuts, scrolls),
    crops: fps => cameraTrack({ targets, viewport, camera, duration: map.duration, fps, pointerAt: t => pointerAt(placed.pointer, map.sourceAt(t)), cuts: shownTabs.cuts, scrolls }),
  };
}
