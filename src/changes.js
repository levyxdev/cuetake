/**
 * What an action changed, as the Timeline's `change` events (`{ t, box, tab, after, announced? }`): the
 * boxes the camera can frame from the elements that changed, `announced` where the page announced it to
 * whoever uses it, as a toast does. A page's probe (probe.js) finds what changed on a page, what it
 * announced and what to leave out; a Take of Apps finds it from what Accessibility told (appChangeEvents),
 * which announces nothing. Both frame it by the same rule (changeEvents).
 */

/**
 * The boxes covering `boxes` (`{ x, y, width, height, announced? }`, each a changed element as it shows,
 * in the CSS pixels of `view`, `{ width, height }`): each clipped to the view, those over half of it left
 * out, which are the page changing whole, as a route does, not a part of it, and the rest merged into the
 * smallest boxes covering those that overlap or nearly touch, `announced` where any of them is. A merged
 * box too small or too large to frame is left out.
 */
export function changedBoxes(boxes, view) {
  // CSS px between two changed boxes that still makes them one change.
  const GAP = 16;
  // Smaller than this on a side, or in area, the camera has nothing to read.
  const MIN_SIDE = 6, MIN_AREA = 300;
  // A box over this share of the view's area is the whole page changing.
  const WHOLE = 0.5;
  const whole = b => b.width * b.height >= view.width * view.height * WHOLE;
  const clipped = boxes.flatMap(({ x, y, width, height, announced }) => {
    const left = Math.max(0, x), top = Math.max(0, y), right = Math.min(view.width, x + width), bottom = Math.min(view.height, y + height);
    return right > left && bottom > top ? [{ x: left, y: top, width: right - left, height: bottom - top, ...(announced && { announced }) }] : [];
  }).filter(b => !whole(b));
  const near = (a, b) => a.x <= b.x + b.width + GAP && b.x <= a.x + a.width + GAP && a.y <= b.y + b.height + GAP && b.y <= a.y + a.height + GAP;
  const union = (a, b) => {
    const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
    return { x, y, width: Math.max(a.x + a.width, b.x + b.width) - x, height: Math.max(a.y + a.height, b.y + b.height) - y, ...((a.announced || b.announced) && { announced: true }) };
  };
  const merged = [];
  for (let box of clipped) {
    // A union may reach boxes merged before it, so each pass takes in all it now touches.
    for (let i = merged.findIndex(m => near(m, box)); i !== -1; i = merged.findIndex(m => near(m, box))) box = union(merged.splice(i, 1)[0], box);
    merged.push(box);
  }
  return merged
    .filter(b => Math.min(b.width, b.height) >= MIN_SIDE && b.width * b.height >= MIN_AREA && !whole(b))
    .sort((a, b) => a.y - b.y || a.x - b.x);
}

/** The kinds of event a change can follow. */
export const ACTIONS = new Set(['click', 'drag', 'type', 'shortcut']);

const overlap = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/**
 * The `change` events of what changed together, `groups` (`{ t, after, boxes }`: when the group settled,
 * the `t` of the action it followed, and the boxes of what changed, in the CSS pixels of `view`), each box
 * covering what changed together (changedBoxes), `announced` where the page announced it. What changed again after the same action, overlapping,
 * as results drawn again for each key typed, is only its latest.
 */
export function changeEvents(groups, view) {
  const found = [];
  for (const { t, after, boxes } of groups.toSorted((a, b) => a.t - b.t)) {
    for (const { announced, ...box } of changedBoxes(boxes, view)) {
      for (let i = found.length - 1; i >= 0; i--) if (found[i].after === after && overlap(found[i].box, box)) found.splice(i, 1);
      found.push({ type: 'change', t, box, after, ...(announced && { announced }) });
    }
  }
  return found;
}

/**
 * The action among `actions` (click, drag, typing and Shortcut events, by time) a change at `t` follows:
 * the one pressed then, else the last before it.
 */
export const actionAt = (actions, t) => actions.find(event => event.t <= t && t <= (event.end ?? event.t)) ?? actions.findLast(event => event.t <= t);

/**
 * What the actions of a Take of Apps changed, as `change` events in Desktop points (changeEvents), from
 * `changed`, each element Accessibility told was created, or whose value or size changed (`{ t, id,
 * settled, box }`: when, the element, so the same each time it changes, when its frame settled, and that
 * frame), as a page's probe finds them: each follows the action pressed then, else the last before it,
 * within CHANGE_WATCH_S, and before the pointer sets off for the next. Left out: the element acted on and
 * what it holds (the click's or typing's `box`); what lies in a Dialog or menu the action opened or one
 * opened after it (`openings`, the Timeline's `dialog` and `menu` events), or in a Dialog that closed before
 * it settled, which no longer shows; what a Mask follows (`elements`,
 * the Timeline's); what the App changed CHURN_CHANGES times in the CHURN_S before the action, as a clock;
 * and what had not settled when Capture stopped, which the helper never tells of. An action's changes settle together:
 * one settling before the next changed is a group of its own.
 */
export function appChangeEvents(changed = [], events = [], { openings = [], elements = [], view }) {
  const CHANGE_WATCH_S = 10, CHURN_S = 3, CHURN_CHANGES = 2;
  const actions = events.filter(event => ACTIONS.has(event.type)).toSorted((a, b) => a.t - b.t);
  const within = (box, outer) => box.x >= outer.x - 1 && box.y >= outer.y - 1 && box.x + box.width <= outer.x + outer.width + 1 && box.y + box.height <= outer.y + outer.height + 1;
  // Each box a Mask followed: an element's, or each line of a passage's.
  const masked = elements.flatMap(element => element.boxes.flatMap(([, ...boxes]) => boxes.flatMap(box => Array.isArray(box[0]) ? box : [box])))
    .map(([x, y, width, height]) => ({ x, y, width, height }));
  const byAction = new Map();
  for (const change of changed.toSorted((a, b) => a.t - b.t)) {
    const action = actionAt(actions, change.t);
    if (!action || change.t > action.t + CHANGE_WATCH_S) continue;
    const next = actions.find(event => event.t > action.t);
    if (next && change.t >= (next.setOff ?? next.t)) continue;
    if (changed.filter(other => other.id === change.id && other.t >= action.t - CHURN_S && other.t < action.t).length >= CHURN_CHANGES) continue;
    if (action.box && within(change.box, action.box)) continue;
    if (openings.some(opening => within(change.box, opening.box) && (opening.t >= action.t || opening.end <= change.settled))) continue;
    if (masked.some(box => overlap(box, change.box))) continue;
    byAction.set(action, [...(byAction.get(action) ?? []), change]);
  }
  const groups = [];
  for (const [action, changes] of byAction) {
    let group = null;
    for (const change of changes) {
      if (group && change.t > group.t) { groups.push(group); group = null; }
      group = { t: Math.max(group?.t ?? 0, change.settled), after: action.t, boxes: [...(group?.boxes ?? []), change.box] };
    }
    groups.push(group);
  }
  return changeEvents(groups, view);
}
