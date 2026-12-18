/**
 * The camera through a Take's Final, shared by Node and the render page, so whatever asks how the
 * camera moves sees what Render draws: the Timeline's input and the Edit's camera targets moved into
 * the window's CSS pixels (tabs.js) and into Final time (time-map.js), gathered into Targets, and the
 * plan camera.js makes of them (ADR 0022).
 */
import { GLIDE_READ, READ_FOR, READ_WITHIN, aimOf, cameraTrack, dialogsSeen, fitZoom, holdsWhole, moveSeconds, ownView, pageBounds, planViews, pressedUntil, readTogether, union, wideFor } from './camera.js';
import { PRESS_OUT, heldSpans } from './cursor.js';
import { inWindow, tabTrack, windowMaps } from './tabs.js';
import { maskGroupsAt } from './masks.js';
import { retimed } from './time-map.js';

/** Each click and drag in `events`, in Final time from its press until the Cursor has sprung back from it (cursor.js afterPress): nothing takes the camera from it then. */
const pressedOf = (events, map) => heldSpans(events).map(span => ({ start: map.outputAt(span.t), end: map.outputAt(span.end + PRESS_OUT) }));

/** Whether boxes `a` and `b` ({ x, y, width, height }) overlap. */
const overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** The Mask effects a shot holds whole where they show in it: those that show the viewer something, not those that hide. */
const SHOWN = new Set(['highlight', 'spotlight']);

/**
 * The `d.focus` shots of `targets` (`still`, Source seconds, their Tab's CSS pixels), each with its box
 * grown to hold whole every highlight and spotlight of the Edit's `masks` on its Tab that shows while the
 * shot lasts, until its `until` or the next shot, and overlaps the box, as the mask's boxes stand then
 * (`elements`, the Timeline's): a passage's every line, where one of them overlaps. A mask beside the box
 * is left out, framed elsewhere on purpose.
 */
function holdingMasks(targets, masks = [], elements = []) {
  const shown = masks.filter(mask => SHOWN.has(mask.effect)), byId = new Map(elements.map(element => [element.id, element]));
  if (!shown.length) return targets;
  const shots = targets.filter(target => target.still).map(shot => shot.t).sort((a, b) => a - b);
  return targets.map(shot => {
    if (!shot.still) return shot;
    const end = Math.min(shot.until ?? Infinity, shots.find(t => t > shot.t) ?? Infinity), held = [shot.box];
    for (const mask of shown) {
      const element = byId.get(mask.element);
      if ((element ? element.tab : mask.tab ?? 0) !== (shot.tab ?? 0)) continue;
      const from = Math.max(mask.start ?? 0, shot.t), to = Math.min(mask.end ?? Infinity, end);
      if (to <= from) continue;
      const times = [from, ...(element?.boxes ?? []).map(([t]) => t).filter(t => t > from && t < to)];
      for (const s of times) for (const group of maskGroupsAt(mask, element, s)) if (group.some(rect => overlaps(rect, shot.box))) held.push(...group);
    }
    return held.length > 1 ? { ...shot, box: union(held) } : shot;
  });
}

/** Seconds the camera must be able to read a far change for, once there, for it to head there at all. */
const FAR_READ = READ_FOR / 2;

/** Seconds of the opening the camera is wide for, whatever follows: its first frame. */
const OPENING = 0.01;

/**
 * The Targets of a Take (camera.js planViews), in Final seconds and window CSS pixels, gathered from every
 * kind of event, none with a camera rule of its own:
 * - to read: each click, typing, drag and focus an App moved (`targets`, the Edit's camera targets),
 *   from when the Cursor set off for it, or `lead` before it, until READ_FOR after it is done, or, once
 *   it is done, until the next such action starts, a Dialog shows, as one it brought does, or the Dialog it
 *   closed is gone; each menu that opened beside a click from as it opened;
 *   what an action changed (`change`), its text taken to be the size of the action's, for READ_FOR
 *   from as it shows, beside the action where one View reads both (readTogether), else from when the
 *   action, and focus the App moved since, are no longer read, so the camera moves to it after them, for
 *   READ_FOR once it can be there, either way no longer than until the Director's next action starts
 *   (focus the App moves on its own is none), a Dialog shows or the page changes whole. A far one is
 *   read only where the page announced it (`announced`), as a toast, and not where that leaves less than
 *   FAR_READ to read it: one is the result the viewer is shown, the other a record the page keeps, as an
 *   activity log;
 * - to show: the end of each glide of the Cursor nothing is pressed after (`glide`, a hover or a move),
 *   from when the Cursor set off for it until GLIDE_READ after it, or until the next action starts,
 *   `margin` from the View's edges at any zoom, so the camera holds where it shows so and otherwise
 *   moves with the Cursor, at the zoom of the action read before it, and rests with it;
 * - a `d.focus` shot (`still`) must be met: from `lead` before it, though not before the actions before
 *   it are done and seen done (`response` after) nor before an earlier shot was called, until its
 *   `until`, or, open, for READ_FOR and then to read until the next Target, so it stays until something
 *   else takes the camera. It ends where the next shot starts, where the page changes whole, and where
 *   its Tab stops showing;
 * - to see whole: each Dialog (`dialogs`, dialogsSeen) from when the press that brought it is seen whole
 *   until it closes, framed from the View of the action still read as it shows, else the wide shot, at
 *   the zoom that holds it with `padding`, though never further in than that View, so a Dialog over the
 *   wide shot stays wide. Where the actions used in it, those pressed on it while it shows, read in that
 *   View, the camera stays there; where not, from when the first of them starts, once the camera has
 *   moved to the Dialog and rested `dialogRest`, a Target to read takes over until it closes, on all of
 *   them at the highest zoom one asks for, or at the zoom that holds them all where none reads them all,
 *   each then read at that zoom: two moves at most. Focus an App moves into it is one of them, so it
 *   cuts the rest short no more than a click would; each navigation of a page drawn (tabTrack) until it has
 *   loaded and the camera rested (wideFor), each Tab switch as long or until the next action starts,
 *   since nothing waits on it, and each scroll and glide to the strip from `response` before it until it
 *   ends: these three the whole page (`page`). A Dialog that closes adds nothing: what is under it shows
 *   again where the camera is;
 * - the opening and the ending, wide, which must be met: the first frame of the Take, and its last
 *   `endWide` seconds. Nothing else starts in the ending; what runs into it stops there.
 * Nothing takes the camera from a click or drag until the press is seen whole (`pressed`): a Target after
 * one starts no sooner. A Target on a Tab stops where the Tab stops showing (`hidden`). Also returns the
 * Final time until which each navigation and Dialog keeps the camera (`busy`), a Dialog until the camera
 * has moved to it and rested `dialogRest`, whether or not it falls
 * in the ending.
 */
function targetsOf({ targets, dialogs, pressed, shownTabs, scrolls }, bounds, camera, map, textScale) {
  const { lead, response, endWide, dialogRest } = camera, duration = map.duration, last = duration - endWide;
  const page = bounds.window, pressedBefore = t => pressedUntil(pressed, t);
  const hiddenAt = (tab, t) => Math.min(Infinity, ...shownTabs.hidden.filter(h => h.tab === (tab ?? 0) && h.t > t).map(h => h.t));
  const whole = (kind, start, end, box = page) => ({ kind, need: 'whole', start, end, box });
  const own = ({ tab, fontSize, zoom }) => ({ ...(tab !== undefined && { tab }), ...(fontSize !== undefined && { fontSize }), ...(zoom !== undefined && { zoom }) });

  const actions = targets.filter(target => !target.still && !target.change && !target.glide).map(target => ({
    kind: target.beside ? 'menu' : 'action', need: 'read', t: target.t, done: target.until ?? target.t, box: target.box, ...own(target), ...(target.moved && { moved: true }), ...(target.reached !== undefined && { reached: target.reached }),
    start: Math.max(target.beside ? target.t : target.setOff ?? target.t - lead, pressedBefore(target.t)),
    end: Math.min((target.until ?? target.t) + READ_FOR, hiddenAt(target.tab, target.t)),
  }));
  // An action is read until the next one takes over, as the Cursor sets off for it, once it is done.
  for (const [i, action] of actions.entries()) {
    const next = actions.slice(i + 1).find(other => other.kind === 'action' && other.start > action.start);
    if (next) action.end = Math.min(action.end, Math.max(next.start, action.done));
  }
  const seen = dialogsSeen(dialogs, pressed);
  // An action is read no longer than until a Dialog shows, as one it brought does: the Dialog is what it did.
  for (const action of actions) {
    const shown = seen.find(dialog => action.kind === 'action' && dialog.t > action.t && dialog.t < action.end && (action.tab ?? 0) === (dialog.tab ?? 0));
    if (shown) action.end = Math.max(action.done, shown.t);
  }
  // A click that closes the Dialog it was on, as OK does, is read no longer than the Dialog shows.
  for (const action of actions) {
    const closed = seen.find((dialog, i) => dialog.closed !== undefined && action.kind === 'action' && action.t >= dialogs[i].start && action.t <= dialogs[i].end
      && (action.tab ?? 0) === (dialog.tab ?? 0) && overlaps(action.box, dialog.box) && dialog.closed < action.end)?.closed;
    if (closed !== undefined) action.end = Math.max(action.done, closed);
  }
  const changes = [
    ...shownTabs.navigations.map(navigation => whole('navigation', navigation.start, wideFor(navigation, camera).end)),
    ...shownTabs.switched.map(t => whole('switch', t, Math.min(wideFor({ start: t, end: t }, camera).end, ...actions.filter(action => action.start > t).map(action => action.start)))),
    ...[...scrolls, ...shownTabs.glides].map(scroll => whole('scroll', scroll.start - response, scroll.end)),
  ];
  const changedAfter = t => Math.min(Infinity, ...changes.filter(change => change.start > t).map(change => change.start));
  // What an action changed, read for READ_FOR once the camera can be on it, though no longer than until
  // the next action takes over or the page changes whole: alongside the action from as it shows where one
  // View reads both, else once the action has been read, lengthened by the time the camera takes to move
  // there; a far one the camera could not read for FAR_READ before then is left out. It follows the
  // action pressed at `after`, or else the last one before, such as the typing an Enter ended, and its
  // text is taken to be the size of that action's. Focus an App moves on its own, as when a Dialog closes,
  // is no action the change follows nor cuts it short, as the Director's next action does: the change is
  // read once that focus has been read, until a Dialog shows.
  const results = targets.filter(target => target.change).map(target => {
    const pressed = actions.filter(action => action.kind === 'action' && !action.moved);
    const action = pressed.findLast(action => action.t <= target.after + 1e-6);
    const change = { ...target, ...(target.fontSize === undefined && action?.fontSize !== undefined && { fontSize: action.fontSize }) };
    // Read after what is read before it: the action, and focus the App moved since, whichever is read last.
    const last = action && [action, ...actions.filter(other => other.moved && other.t > action.t && other.t <= change.t)].reduce((a, b) => b.end > a.end ? b : a);
    const far = last && !readTogether(last, change, bounds, camera, textScale);
    const start = Math.max(change.t, pressedBefore(change.t), far ? last.end : -Infinity);
    const travel = far ? moveSeconds(camera, aimOf(ownView(last, bounds, camera, textScale), bounds), aimOf(ownView(change, bounds, camera, textScale), bounds), bounds) : 0;
    const next = Math.min(Infinity, ...pressed.filter(other => other.t > change.after).map(other => other.start));
    const shows = Math.min(Infinity, ...dialogs.filter(dialog => dialog.start > change.t && (dialog.tab ?? 0) === (change.tab ?? 0)).map(dialog => dialog.start));
    const end = Math.min(start + travel + READ_FOR, next, shows, changedAfter(change.t), hiddenAt(change.tab, change.t));
    const left = far && (!change.announced || end - start - travel < FAR_READ);
    return { kind: 'change', need: 'read', t: change.t, box: change.box, ...own(change), start, end: left ? start : Math.max(start, end) };
  });
  // Each Dialog takes at most two moves (dialogHold): framed from the View of the action still read as it
  // shows, or else the wide shot, at the zoom that holds it whole with `padding`, never further in than
  // that View; then, where what is used in it does not read there, in once more on all of it.
  const viewOf = target => ownView(target, bounds, camera, textScale);
  const dialogTargets = seen.flatMap((dialog, i) => {
    const inside = actions.filter(action => action.t >= dialogs[i].start && action.t <= (dialog.closed ?? Infinity) && (action.tab ?? 0) === (dialog.tab ?? 0) && overlaps(action.box, dialog.box));
    const read = actions.findLast(action => action.start < dialog.t && action.end >= dialog.t && !inside.includes(action));
    // The zoom that holds the Dialog whole and reads the actions in it as nearly as one may: no further out
    // than it fits with `padding`, no further in than it fits at all.
    const asks = action => action.kind === 'action' ? viewOf(action).zoom : 1, most = Math.max(1, ...inside.map(asks));
    const want = Math.max(fitZoom(dialog.box, bounds, camera), Math.min(most, fitZoom(dialog.box, bounds, { ...camera, padding: 0 })));
    // Whether `view` reads an action in the Dialog: at its zoom, or a menu beside one held whole, read at
    // the zoom the camera stays at.
    const readIn = (view, action) => view.zoom >= asks(action) * READ_WITHIN && holdsWhole(view.rect, action.box);
    const readAt = zoom => { for (const action of inside) if (viewOf(action).zoom > zoom) action.zoom = zoom; };
    const closer = viewOf({ need: 'whole', box: dialog.box, zoom: want });
    const near = inside.every(action => action.kind !== 'action' || readIn(closer, action));
    const from = viewOf(read ?? { need: 'whole', box: bounds.zoomBox, zoom: 1 });
    const to = holdsWhole(from.rect, dialog.box) ? from : viewOf({ need: 'whole', box: dialog.box, zoom: Math.min(from.zoom, near ? want : fitZoom(dialog.box, bounds, camera)) });
    const rested = dialog.t + (from === to ? 0 : moveSeconds(camera, aimOf(from, bounds), aimOf(to, bounds), bounds)) + dialogRest;
    const end = Math.min(dialog.closed ?? Infinity, hiddenAt(dialog.tab, dialog.t), changedAfter(dialog.t));
    const tab = dialog.tab !== undefined && { tab: dialog.tab };
    const hold = { ...whole('dialog', dialog.t, end, dialog.box), ...tab, zoom: to.zoom, busy: Math.min(rested, end) };
    const unread = inside.filter(action => !readIn(to, action));
    if (!unread.length) return readAt(to.zoom), [hold];
    // The camera moves in as the first action it does not read there starts, or the click a menu opened beside.
    const opener = menu => inside.findLast(action => action.kind === 'action' && action.t <= menu.t + 1e-6) ?? menu;
    const moveIn = Math.min(end, Math.max(rested, Math.min(...unread.map(action => (action.kind === 'action' ? action : opener(action)).start))));
    // In once more, on a View that reads everything used in the Dialog, or, where none does, holds it all,
    // each action then read at its zoom.
    const box = union(inside.map(action => action.box));
    const zoom = Math.min(Math.max(most, to.zoom), fitZoom(box, bounds, { ...camera, padding: Math.min(camera.padding, camera.margin) }));
    readAt(zoom);
    return [{ ...hold, zoom: to.zoom, end: moveIn }, { kind: 'dialog', need: 'read', start: moveIn, end, box, ...tab, zoom }];
  });

  // The end of each glide of the Cursor with nothing pressed there, a hover or a move: from as the Cursor
  // sets off until GLIDE_READ after it comes to rest, or until the next action takes over, to show `margin`
  // from the View's edges at any zoom. Where the View shows it so, the camera holds; where not, it moves
  // with the Cursor onto its own View, at the zoom of the action read before it, and rests with it.
  const glides = targets.filter(target => target.glide).map(glide => {
    const before = actions.findLast(action => action.kind === 'action' && action.t <= glide.t);
    const start = Math.max(glide.setOff ?? glide.t, pressedBefore(glide.t));
    const next = Math.min(Infinity, ...actions.filter(action => action.kind === 'action' && action.t > glide.t).map(action => action.start));
    const end = Math.min(glide.t + GLIDE_READ, Math.max(next, glide.t), changedAfter(glide.t), hiddenAt(glide.tab, glide.t));
    return { kind: 'glide', need: glide.asked ? 'read' : 'show', t: glide.t, box: glide.box, ...own(glide), zoom: before ? viewOf(before).zoom : 1, start, end: Math.max(start, end) };
  });

  const stills = targets.filter(target => target.still).toSorted((a, b) => a.t - b.t);
  const starts = stills.map((shot, i) => Math.max(shot.t - lead, pressedBefore(shot.t), stills[i - 1]?.t ?? -Infinity,
    ...targets.filter(action => !action.still && !action.change && !action.glide && action.t < shot.t).map(action => (action.until ?? action.t) + response)));
  const others = [...actions, ...results, ...glides, ...dialogTargets, ...changes];
  const shots = stills.flatMap((shot, i) => {
    const start = starts[i], end = Math.min(shot.until ?? Infinity, starts[i + 1] ?? Infinity, changedAfter(start), hiddenAt(shot.tab, shot.t), last);
    const met = { kind: 'shot', need: 'read', must: true, t: shot.t, box: shot.box, ...own(shot), start, end: shot.until === undefined ? Math.min(end, Math.max(start, shot.t) + READ_FOR) : end };
    if (shot.until !== undefined || met.end >= end) return [met];
    const next = Math.min(end, ...others.filter(other => other.start >= met.end).map(other => other.start));
    return [met, { ...met, must: false, start: met.end, end: next }];
  });

  const opening = { kind: 'opening', need: 'whole', must: true, start: 0, end: map.start + OPENING, box: page };
  const ending = { kind: 'ending', need: 'whole', must: true, start: last, end: duration, box: page };
  const kept = [...others, ...shots].flatMap(target => {
    const start = Math.max(target.start, opening.end), end = Math.min(target.end, last);
    return start < last && end > start ? [{ ...target, start, end }] : [];
  });
  const busy = [...changes.filter(change => change.kind === 'navigation').map(change => change.end), ...dialogTargets.filter(dialog => dialog.busy !== undefined).map(dialog => dialog.busy)];
  return { targets: [opening, ...kept, ...(last > 0 ? [ending] : [])], busy };
}

/**
 * The camera of a Take from its Timeline's `viewport`, `tabs`, `events` and the `elements` its Masks
 * follow (its `pointer` is not followed), its Edit, each shot holding the Masks it frames (holdingMasks) and its time map, and the stage's `textScale`, `zoomBox` and `window` (stage.js
 * cameraStage): where each Tab sits in the window (`maps`), the input placed there (`placed`), the
 * camera targets of the Edit in Final time (`targets`), the Tabs shown (`shownTabs`), the press of each
 * click and drag (`pressed`), each Dialog (`dialogs`), the `plan` of the camera (camera.js planViews) from
 * the Targets gathered from all of them (targetsOf), until when each navigation and Dialog keeps the
 * camera (`busy`), and `crops(fps)`, the camera's crop for every output frame. A Dialog that is a popup window takes in its chrome, `chrome` CSS px high at zoom 1. An action
 * zooms only until its text shows at the camera's `textSize`, from `textScale`, 1080p pixels a window CSS
 * pixel at zoom 1 (stage.js textScale); in a Take of Apps (`windows`), an action whose element gave no
 * font size is taken to hold `appTextSize` points of text. It frames against the View (camera.js), which
 * keeps within the `bounds`: the stage's `zoomBox` and `window` in window CSS pixels (stage.js zoomArea,
 * windowArea), or the viewport's without a stage (camera.js pageBounds).
 */
export function finalCamera({ viewport, tabs, pointer, events, windows, elements }, edit, map, { textScale, zoomBox, window, chrome = 0 } = {}) {
  const { camera } = edit, bounds = zoomBox ? { zoomBox, window } : pageBounds(viewport);
  const framed = holdingMasks(camera.targets, edit.masks, elements);
  const sized = windows ? framed.map(target => target.still || target.change || target.fontSize ? target : { ...target, fontSize: camera.appTextSize }) : framed;
  const maps = windowMaps(tabs, viewport, edit.tabs.placement), placed = inWindow({ pointer, events }, sized, maps);
  const targets = retimed(placed.targets, map, ['t', 'until', 'setOff', 'reached', 'after']), scrolls = retimed(camera.scrolls ?? [], map, ['start', 'end']);
  // Each Dialog where it sits in the window, a popup window's with the chrome drawn above its page, scaled with it.
  const dialogs = retimed(inWindow({}, camera.dialogs, maps).targets.map(dialog => {
    const bar = dialog.window ? chrome * (maps.get(dialog.tab)?.scale ?? 1) : 0;
    return bar ? { ...dialog, box: { ...dialog.box, y: dialog.box.y - bar, height: dialog.box.height + bar } } : dialog;
  }), map, ['start', 'end']);
  const pressed = pressedOf(events, map), shownTabs = tabTrack({ tabs, events, viewport }, edit.tabs, map);
  const gathered = targetsOf({ targets, dialogs, pressed, shownTabs, scrolls }, bounds, camera, map, textScale);
  // Planned only when asked for: what holds the camera (cameraFreeAt) needs no plan.
  let plan;
  const planned = () => plan ??= planViews(gathered.targets, bounds, camera, { start: map.start, duration: map.duration, textScale });
  return {
    maps, placed, targets, shownTabs, bounds, dialogs, pressed, busy: gathered.busy,
    get plan() { return planned(); },
    crops: fps => cameraTrack({ rests: planned().rests, bounds, camera, duration: map.duration, fps }),
  };
}

/**
 * The Final time from which the camera may head for a target after what a Take's Timeline holds
 * (`viewport`, `tabs` and `events`), so it never cuts short a press, the rest after a navigation or the
 * rest on a Dialog: each click or drag holds it until the Cursor has sprung back from the press, each
 * navigation of a page drawn as it starts (tabTrack), placed in the Final by the time map, keeps the
 * camera wide until it has eased out, the page has loaded and it has rested (camera.js wideFor), and
 * each Dialog holds it until the camera has moved to the whole Dialog and rested there `dialogRest`, or
 * until it closes (finalCamera `busy`). The Edit's camera holds the
 * targets and Dialogs of the Timeline so far (edit.js cameraOf), and the stage (stage.js cameraStage) the
 * View they are framed in. -Infinity when nothing holds the camera. Capture asks this before each action
 * that takes the camera, so Render, which reads the same code, finds the camera free there: a click or
 * drag sets off from then, any other target comes `lead` after it.
 */
export function cameraFreeAt({ viewport, tabs, events, windows }, edit, map, stage) {
  const { pressed, busy } = finalCamera({ viewport, tabs, pointer: [], events, windows }, edit, map, stage);
  return Math.max(-Infinity, ...pressed.map(span => span.end), ...busy);
}

/** Seconds before the Cursor sets off at which cameraMove reads where the camera rests. */
const AIM_STEP = 1 / 60;

/**
 * How the camera moves for the action a Director is about to take, as Render will move it, from the
 * Timeline so far (`viewport`, `tabs`, `events`, and `windows` in a Take of Apps), the Edit, whose camera
 * targets hold the action's own, with its `setOff` and its press at `t` (Source seconds), and the stage
 * (stage.js cameraStage): `{ seconds, wide }`, how long after the Cursor sets off the camera has come to
 * rest on it, in Final seconds, and whether it gets there through the wide shot, from the plan (camera.js
 * planViews): when the camera comes to rest on the View it rests on at the press, through as many moves
 * as the plan makes, or 0 when it is already at rest there as the Cursor sets off. A near action is panned
 * or zoomed to, in as long as the move's size asks (camera.js moveSeconds). A far one, more than `farPan` Views away, is reached
 * through the wide shot: the camera heads back wide as the Cursor sets off, then zooms in on it, and the
 * Cursor, gliding at its own pace, waits on it (ADR 0019). A hover or move (`glide`) is answered as the
 * same move, of the camera that holds the zoom of the action before it. Targets that come later, which Capture cannot
 * know yet, may still change the plan in the Final.
 */
export function cameraMove(timeline, edit, map, stage, { setOff, t }) {
  // Nothing after a hover or move is known yet, so the end of its glide, which the wide shot shows, would
  // send the camera wide for want of anything to read; it is asked about as an end to read instead, at the
  // zoom of the action before it, as Render reads it when another action follows near it.
  // The share of the Take the camera may stay zoomed is the whole Take's, which Capture does not know yet.
  const asked = edit.camera.targets.map(target => target.glide && target.setOff === setOff ? { ...target, asked: true } : target);
  const { rests } = finalCamera({ pointer: [], ...timeline }, { ...edit, camera: { ...edit.camera, targets: asked, zoomedShare: 1 } }, map, stage).plan;
  const off = map.outputAt(setOff), restAt = u => rests.findLast(rest => rest.from <= u) ?? rests[0];
  const before = restAt(off - AIM_STEP), after = restAt(map.outputAt(t));
  const wide = rests.slice(rests.indexOf(before) + 1, rests.indexOf(after)).some(rest => rest.through);
  return { seconds: Math.max(0, after.start - off), wide };
}
