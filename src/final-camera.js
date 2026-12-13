/**
 * The camera through a Take's Final, shared by Node and the render page, so whatever asks how the
 * camera moves sees what Render draws: the Timeline's input and the Edit's camera targets moved into
 * the window's CSS pixels (tabs.js) and into Final time (time-map.js), and what camera.js makes of them.
 */
import { aimOf, cameraTrack, intents, moveSeconds, pageBounds, wideFor, zoomSegments } from './camera.js';
import { PRESS_OUT, heldSpans, pointerAt } from './cursor.js';
import { inWindow, tabTrack, windowMaps } from './tabs.js';
import { retimed } from './time-map.js';

/** Each click and drag in `events`, in Final time from its press until the Cursor has sprung back from it (cursor.js afterPress): nothing takes the camera from it then. */
const pressedOf = (events, map) => heldSpans(events).map(span => ({ start: map.outputAt(span.t), end: map.outputAt(span.end + PRESS_OUT) }));

/**
 * The camera of a Take from its Timeline's `viewport`, `tabs`, `pointer` and `events`, its Edit and its
 * time map, and the stage's `textScale`, `zoomBox` and `window` (stage.js cameraStage): where each Tab sits in the
 * window (`maps`), the input placed there (`placed`), the camera's `targets` and the zoom segments made of
 * them, both in Final time, the Tabs shown (`shownTabs`), and `crops(fps)`, the camera's crop for every
 * output frame. It follows the pointer at each moment's Source
 * time, holds what it framed through a tab's transition and leaves once the window shows the new tab
 * whole, steps back where a page it shows navigates, leaves what it framed on a Tab as the Tab stops
 * showing, is wide for each switch's glide to the strip (tabTrack), and lets nothing take it from a
 * click or drag until the press is seen whole. An action zooms only until
 * its text shows at the camera's `textSize`, from `textScale`, 1080p pixels a window CSS pixel at zoom 1
 * (stage.js textScale); in a Take of Apps (`windows`), an action whose element gave no font size is
 * taken to hold `appTextSize` points of text. It frames and follows against the View (camera.js), which
 * keeps within the `bounds`: the stage's `zoomBox` and `window` in window CSS pixels (stage.js zoomArea,
 * windowArea), or the viewport's without a stage (camera.js pageBounds).
 */
export function finalCamera({ viewport, tabs, pointer, events, windows }, edit, map, { textScale, zoomBox, window } = {}) {
  const { camera } = edit, bounds = zoomBox ? { zoomBox, window } : pageBounds(viewport);
  const sized = windows ? camera.targets.map(target => target.still || target.fontSize ? target : { ...target, fontSize: camera.appTextSize }) : camera.targets;
  const maps = windowMaps(tabs, viewport, edit.tabs.placement), placed = inWindow({ pointer, events }, sized, maps);
  const targets = retimed(placed.targets, map, ['t', 'until', 'setOff']), scrolls = retimed(camera.scrolls ?? [], map, ['start', 'end']);
  // The camera is wide for a switch's glide to the strip as for a scroll: from `response` before it.
  const pressed = pressedOf(events, map);
  const shownTabs = tabTrack({ tabs, events, viewport }, edit.tabs, map), around = { switched: shownTabs.switched, navigations: shownTabs.navigations, hidden: shownTabs.hidden, scrolls: [...scrolls, ...shownTabs.glides], pressed, textScale };
  return {
    maps, placed, targets, shownTabs, bounds,
    segments: zoomSegments(targets, bounds, camera, map.duration, around),
    crops: fps => cameraTrack({ targets, bounds, camera, duration: map.duration, fps, pointerAt: t => pointerAt(placed.pointer, map.sourceAt(t)), ...around }),
  };
}

/**
 * The Final time from which the camera may head for a target after what a Take's Timeline holds
 * (`viewport`, `tabs` and `events`), so it never cuts short a press or the rest after a navigation:
 * each click or drag holds it until the Cursor has sprung back from the press (camera.js zoomSegments
 * `pressed`), and each navigation of a page drawn as it starts (tabTrack), placed in the Final by the
 * time map, keeps the camera wide until it has eased out, the page has loaded and it has rested
 * (camera.js wideFor). -Infinity when nothing holds the camera. Capture asks this before each action
 * that takes the camera, so Render, which reads the same code, finds the camera free there: a click or
 * drag sets off from then, any other target comes `lead` after it.
 */
export function cameraFreeAt({ viewport, tabs, events }, edit, map) {
  const { navigations } = tabTrack({ tabs, events, viewport }, edit.tabs, map);
  return Math.max(-Infinity, ...pressedOf(events, map).map(span => span.end), ...navigations.map(navigation => wideFor(navigation, edit.camera).end));
}

/** Seconds between the moments cameraMoveSeconds follows the camera's aim at. */
const AIM_STEP = 1 / 60;
/** How far the camera's aim may differ, in window CSS px and in log-zoom, and still count as unmoved. */
const STILL_PX = 1, STILL_ZOOM = 0.01;

/**
 * How long the camera takes to come to rest on the action a Director is about to take, as Render will
 * move it (camera.js moveSeconds), or 0 when it does not move: from the Timeline so far (`viewport`,
 * `tabs`, `events`, and `windows` in a Take of Apps), the Edit, whose camera targets hold the action's
 * own, with its `setOff` and its press at `t` (Source seconds), and the stage (stage.js cameraStage).
 * The move is from what the camera holds just before the Cursor sets off to where it rests at the press;
 * it does not move when the camera already frames an earlier action whose zoom segment this one joins,
 * with this box in view. Camera targets that come later, which Capture cannot know yet, may still move
 * it in the Final.
 */
export function cameraMoveSeconds(timeline, edit, map, stage, { setOff, t }) {
  const { segments, bounds } = finalCamera({ pointer: [], ...timeline }, edit, map, stage), { zoomBox } = bounds;
  const intentAt = intents(segments, bounds, edit.camera, null), aimAt = u => aimOf(intentAt(u), bounds);
  const before = map.outputAt(setOff) - AIM_STEP, press = map.outputAt(t);
  // The aim is followed in time order from the start of the segment the camera is in before the Cursor sets off.
  const first = Math.max(0, segments.find(segment => before >= segment.start && before < segment.end)?.start ?? before);
  let from = aimOf({ x: zoomBox.x + zoomBox.width / 2, y: zoomBox.y + zoomBox.height / 2, zoom: 1 }, bounds);
  for (let u = first; u <= before; u += AIM_STEP) from = aimAt(u);
  for (let u = Math.max(first, before + AIM_STEP); u < press; u += AIM_STEP) aimAt(u);
  const to = aimAt(press);
  return Math.abs(to.z - from.z) > STILL_ZOOM || Math.hypot(to.x - from.x, to.y - from.y) > STILL_PX ? moveSeconds(edit.camera, from, to, bounds) : 0;
}
