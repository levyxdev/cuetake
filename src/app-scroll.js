import { SCROLL_MARGIN } from './director.js';

/**
 * How the Director of a Take of Apps scrolls to an element, planned in Desktop points from what the
 * helper reports, as the page Director plans in CSS pixels (director.js scrollPlan). A container is one
 * the helper's `containers` request answers: { ref, role, frame, vertical, horizontal }, where `vertical`
 * and `horizontal` are its scroll bars' values, 0 at the start to 1 at the end, or null when it does not
 * scroll that way.
 */

const BARS = { x: 'horizontal', y: 'vertical' };

/** Whether a container scrolls along `axis`. */
export const scrollsAlong = (container, axis) => typeof container[BARS[axis]] === 'number';

// A scroll bar this close to 0 or 1 is at its start or end: some Apps round its value, reading 0.999 at the end.
const AT_END = 0.002;
/** Whether a scroll bar's `value` is at its start (`way` below 0) or its end (above 0), where it goes no farther that way. */
export const atEnd = (value, way) => way > 0 ? value >= 1 - AT_END : value <= AT_END;

/**
 * How far a container showing `view` must scroll along `axis` to put `box` where `align` says, as
 * scrollIntoView places it: `start` and `end` leave SCROLL_MARGIN of the view at the edge, `nearest`
 * scrolls only a box that does not show within those edges.
 */
function want(box, view, align, axis) {
  const [low, size, start, length] = axis === 'y' ? [box.y, box.height, view.y, view.height] : [box.x, box.width, view.x, view.width];
  const edge = SCROLL_MARGIN * length, toStart = low - (start + edge), toEnd = low + size - (start + length - edge);
  if (align === 'start') return toStart;
  if (align === 'end') return toEnd;
  if (align === 'center') return low + size / 2 - (start + length / 2);
  if (toStart >= 0 && toEnd <= 0) return 0;
  return toStart < 0 || size > length - 2 * edge ? toStart : toEnd;
}

/** The part of `box` inside `clip`, empty where they do not meet. */
function overlap(box, clip) {
  const x = Math.max(box.x, clip.x), y = Math.max(box.y, clip.y);
  return { x, y, width: Math.max(0, Math.min(box.x + box.width, clip.x + clip.width) - x), height: Math.max(0, Math.min(box.y + box.height, clip.y + clip.height) - y) };
}

/** What of a container's `frame` shows inside `outers`, the containers around it. */
export const shownIn = (frame, outers) => outers.reduce((shown, outer) => overlap(shown, outer.frame), frame);

/**
 * How a person would scroll to an element at `box` in `containers`, outermost first. Each container
 * that scrolls either way is one step: it brings the next container in that scrolls the same way into
 * view (`nearest`), or the element itself by `block` and `inline`, where no container inside it does.
 * Each step has the `container`, its `delta`, what is left to scroll in whole points, none toward an end
 * its scroll bar has reached, and `shown`, what of it shows inside the containers around it.
 */
export function scrollSteps(box, containers, { block, inline }) {
  return containers.map((container, index) => {
    const delta = {};
    for (const axis of ['x', 'y']) {
      if (!scrollsAlong(container, axis)) { delta[axis] = 0; continue; }
      const inner = containers.slice(index + 1).find(c => scrollsAlong(c, axis)), bar = container[BARS[axis]];
      const wanted = Math.round(want(inner?.frame ?? box, container.frame, inner ? 'nearest' : axis === 'y' ? block : inline, axis));
      delta[axis] = wanted && atEnd(bar, wanted) ? 0 : wanted;
    }
    return { container, delta, shown: shownIn(container.frame, containers.slice(0, index)) };
  });
}

/** The spots of `shown` a hand would rest on to scroll it, nearest its middle first: a grid of eighths, the middle among them. */
export function restSpots(shown) {
  const spots = [], middle = { x: shown.x + shown.width / 2, y: shown.y + shown.height / 2 };
  for (let i = 1; i < 8; i++) for (let j = 1; j < 8; j++) spots.push({ x: shown.x + shown.width * i / 8, y: shown.y + shown.height * j / 8 });
  return spots.sort((a, b) => Math.hypot(a.x - middle.x, a.y - middle.y) - Math.hypot(b.x - middle.x, b.y - middle.y));
}

/** How much of a container's view each turn of a search scrolls: most of it, so what was at its end stays in sight. */
export const SEARCH_STEP = 0.8;

/**
 * How far a container must scroll vertically to bring a row it reports by index to the edge of its
 * view, from `rows`, { index, first, last }, the row's index and those of the rows it shows, at the
 * height they show at on average; 0 where the row is among those shown.
 */
export function rowsAway({ index, first, last }, view) {
  const away = index < first ? index - first : index > last ? index - last : 0;
  return Math.round(away * view.height / (last - first + 1));
}

/**
 * Where a passage of a text element that the App has not laid out probably lies, in Desktop points: its
 * `range` of the element's whole text placed against the `visible` range of it, whose characters lie in
 * `shown`, as many points down for each character as the visible ones take on average.
 */
export function passagePlace(range, visible, shown) {
  const perCharacter = shown.height / visible.length;
  return { ...shown, y: shown.y + (range.location - visible.location) * perCharacter, height: Math.max(1, range.length * perCharacter) };
}

/** Where a container has scrolled to, by its scroll bar's value, as a message says it. */
export const placeOf = value => atEnd(value, -1) ? 'its start' : atEnd(value, 1) ? 'its end' : `${Math.round(value * 100)}% of the way`;
