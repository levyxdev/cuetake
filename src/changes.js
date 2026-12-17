/**
 * What an action changed, as the Timeline's `change` events (`{ t, box, tab, after }`): the boxes the
 * camera can frame from the elements that changed. Kept apart from the page's probe (probe.js), which
 * finds what changed on a page and what to leave out before it, so that a Take of Apps can frame what
 * Accessibility finds changed by the same rule.
 */

/**
 * The boxes covering `boxes` (`{ x, y, width, height }`, each a changed element as it shows, in the
 * CSS pixels of `view`, `{ width, height }`): each clipped to the view, those over half of it left out,
 * which are the page changing whole, as a route does, not a part of it, and the rest merged into the
 * smallest boxes covering those that overlap or nearly touch. A merged box too small or too large to
 * frame is left out.
 */
export function changedBoxes(boxes, view) {
  // CSS px between two changed boxes that still makes them one change.
  const GAP = 16;
  // Smaller than this on a side, or in area, the camera has nothing to read.
  const MIN_SIDE = 6, MIN_AREA = 300;
  // A box over this share of the view's area is the whole page changing.
  const WHOLE = 0.5;
  const whole = b => b.width * b.height >= view.width * view.height * WHOLE;
  const clipped = boxes.flatMap(({ x, y, width, height }) => {
    const left = Math.max(0, x), top = Math.max(0, y), right = Math.min(view.width, x + width), bottom = Math.min(view.height, y + height);
    return right > left && bottom > top ? [{ x: left, y: top, width: right - left, height: bottom - top }] : [];
  }).filter(b => !whole(b));
  const near = (a, b) => a.x <= b.x + b.width + GAP && b.x <= a.x + a.width + GAP && a.y <= b.y + b.height + GAP && b.y <= a.y + a.height + GAP;
  const union = (a, b) => {
    const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
    return { x, y, width: Math.max(a.x + a.width, b.x + b.width) - x, height: Math.max(a.y + a.height, b.y + b.height) - y };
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
