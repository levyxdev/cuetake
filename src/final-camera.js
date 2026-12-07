/**
 * The camera through a Take's Final, shared by Node and the render page, so whatever asks how the
 * camera moves sees what Render draws: the Timeline's input and the Edit's camera targets moved into
 * the window's CSS pixels (tabs.js) and into Final time (time-map.js), and what camera.js makes of them.
 */
import { cameraTrack, wideFor, zoomSegments } from './camera.js';
import { pointerAt } from './cursor.js';
import { inWindow, tabTrack, windowMaps } from './tabs.js';
import { retimed } from './time-map.js';

/**
 * The camera of a Take from its Timeline's `viewport`, `tabs`, `pointer` and `events`, its Edit and its
 * time map: where each Tab sits in the window (`maps`), the input placed there (`placed`), the camera's
 * `targets` and the zoom segments made of them, both in Final time, the Tabs shown (`shownTabs`), and
 * `crops(fps)`, the camera's crop for every output frame. It follows the pointer at each moment's Source
 * time, cuts to wide where the window shows another tab, and steps back where a page it shows
 * navigates (tabTrack).
 */
export function finalCamera({ viewport, tabs, pointer, events }, edit, map) {
  const { camera } = edit;
  const maps = windowMaps(tabs, viewport, edit.tabs.placement), placed = inWindow({ pointer, events }, camera.targets, maps);
  const targets = retimed(placed.targets, map, ['t', 'until']), scrolls = retimed(camera.scrolls ?? [], map, ['start', 'end']);
  const shownTabs = tabTrack({ tabs, events, viewport }, edit.tabs, map), breaks = { cuts: shownTabs.cuts, navigations: shownTabs.navigations };
  return {
    maps, placed, targets, shownTabs,
    segments: zoomSegments(targets, viewport, camera, map.duration, { ...breaks, scrolls }),
    crops: fps => cameraTrack({ targets, viewport, camera, duration: map.duration, fps, pointerAt: t => pointerAt(placed.pointer, map.sourceAt(t)), ...breaks, scrolls }),
  };
}

/**
 * The earliest Final time the camera may take a target after the page changes a Take's Timeline holds
 * (`viewport`, `tabs` and `events`), so that, heading in `lead` before it, it never cuts short the rest
 * after a navigation: each navigation of a page drawn as it starts (tabTrack), placed in the Final by the
 * time map, keeps the camera wide until it has eased out, the page has loaded and it has rested
 * (camera.js wideFor). -Infinity when no navigation holds the camera. Capture asks this before each
 * action that takes the camera, so Render, which reads the same code, finds the camera free there.
 */
export function earliestTarget({ viewport, tabs, events }, edit, map) {
  const { navigations } = tabTrack({ tabs, events, viewport }, edit.tabs, map);
  return Math.max(-Infinity, ...navigations.map(navigation => wideFor(navigation, edit.camera).end)) + edit.camera.lead;
}
