/**
 * The containers of a web view in an App built on Chromium, as an Electron App is. Chromium gives them no
 * scroll bar, so the helper names none, but its frames show them: it reports of each element only the part
 * that shows, and an element wholly beyond its view flat against the edge it lies beyond, with no height at
 * the bottom edge or a height of 1 at the top. A page also holds what is as flat where it lies, such as a
 * text for screen readers alone or an empty place for notices, so only a text tells: the helper gives one
 * reported flat its `place`, the box where it lies whole. What a text beyond its view lies flat against is
 * a container.
 */

const TEXT = 'AXStaticText', WEB_AREA = 'AXWebArea';
// How many texts are asked where they lie before giving up: Chromium places none of a text that is only spaces.
const TEXT_TRIES = 5;
// How much of a container's width its sections take at least, its padding beside them.
const SECTION_WIDTH = 0.8;
// Frames come in whole points, each edge rounded on its own.
const near = (a, b) => Math.abs(a - b) <= 1;
const bottom = ({ y, height }) => y + height;

/** Whether an element's frame is flat, as that of one wholly beyond its view; a separator is as thin where it shows. */
const isFlat = ({ role, frame }) => role !== 'AXSplitter' && frame.width > 1 && frame.height <= 1;
/** The edge of `view` a text lies wholly beyond, flat against it: 'below', 'above' or null. */
const edgeOf = ({ place, frame }, view) => !place ? null
  : near(frame.y, bottom(view)) && place.y >= bottom(view) - 1 ? 'below'
  : near(frame.y, view.y) && bottom(place) <= view.y + 1 ? 'above' : null;

/** A function of what holds each of `elements` ({ ref, parent }), innermost first. */
function holding(elements) {
  const byRef = new Map(), known = new Map();
  // A table lists its cells twice, in their rows, then in their columns: the row is what holds one.
  for (const element of elements) if (!byRef.has(element.ref)) byRef.set(element.ref, element);
  const holdersOf = ({ ref }) => {
    if (!known.has(ref)) {
      const up = byRef.get(byRef.get(ref)?.parent);
      known.set(ref, up ? [up, ...holdersOf(up)] : []);
    }
    return known.get(ref);
  };
  return holdersOf;
}

/**
 * The containers among `elements`, those of a window or web area as `find` lists them ({ ref, parent, role,
 * frame, place }), outermost first: the innermost element with a height that a text beyond it lies flat
 * against, unless it lies flush, at each edge it cuts at, inside another, as a list does in the pane that
 * scrolls it. Chromium reports what lies above a container, yet still in the web area, as if it showed
 * there, cut off at the web area's edge: a text flat there, outside a container that holds it, tells nothing.
 * A view also cuts the sections of its content that reach past it, which then look like containers themselves:
 * one cut at the top over one cut at the bottom lie in a container flush with both.
 */
export function webContainers(elements) {
  const holdersOf = holding(elements), edges = new Map();
  const against = elements.filter(element => element.place).map(element => {
    const holders = holdersOf(element);
    return { element, view: holders.some(holder => holder.role === WEB_AREA) && holders.find(({ frame }) => frame.height > 1 && edgeOf(element, frame)) };
  }).filter(({ view }) => view);
  const views = new Set(against.map(({ view }) => view));
  for (const { element, view } of against) {
    if (holdersOf(element).some(holder => views.has(holder) && element.frame.y < holder.frame.y - 1)) continue;
    edges.set(view, (edges.get(view) ?? new Set()).add(edgeOf(element, view.frame)));
  }
  const cutOnly = edge => [...edges].filter(([, of]) => of.size === 1 && of.has(edge)).map(([view]) => view);
  for (const upper of cutOnly('above')) {
    for (const lower of cutOnly('below').filter(({ frame }) => frame.y >= bottom(upper.frame) - 1)) {
      const around = holdersOf(upper).find(holder => holdersOf(lower).includes(holder));
      if (around && near(around.frame.y, upper.frame.y) && near(bottom(around.frame), bottom(lower.frame))) edges.set(around, new Set(['above', 'below']));
    }
  }
  const flush = (view, holder) => [...edges.get(view)].every(edge => edge === 'below' ? near(bottom(view.frame), bottom(holder.frame)) : near(view.frame.y, holder.frame.y));
  return elements.filter(view => edges.has(view) && !holdersOf(view).some(holder => edges.has(holder) && flush(view, holder)));
}

/**
 * The box where an element beyond its `view` lies: its own text's, else that of an element around it that
 * Chromium reports whole, as it does a table's cells, else the nearest text's in its view, moved past the
 * edge the element lies beyond where that text shows; null without one.
 */
function placeOf(element, view, elements) {
  const holdersOf = holding(elements), holders = holdersOf(element);
  const own = [element, ...elements.filter(e => holdersOf(e).includes(element))].find(e => e.place);
  if (own) return own.place;
  const whole = holders.slice(0, holders.indexOf(view)).find(({ frame }) => frame.height > 1 && (frame.y >= bottom(view.frame) || bottom(frame) <= view.frame.y));
  if (whole) return whole.frame;
  const at = elements.indexOf(element), texts = elements.map((e, i) => ({ ...e, away: Math.abs(i - at) })).filter(e => e.role === TEXT && (e.place || !isFlat(e)) && holdersOf(e).includes(view));
  const [nearest] = texts.sort((a, b) => a.away - b.away);
  if (!nearest) return null;
  const box = nearest.place ?? nearest.frame, above = element.frame.y <= view.frame.y + 1;
  return { ...box, y: above ? Math.min(box.y, view.frame.y - box.height) : Math.max(box.y, bottom(view.frame)) };
}

/**
 * `helper` with a web view's containers among those it answers, for the Director to scroll as any other: its
 * `containers`, `container` and `hit` requests (app-director.js) name them too. `vertical` is how far
 * the container has scrolled, from where its texts lie; `horizontal` is null, since only what
 * scrolls up and down is found. Each also has `showing`, its first and last texts that show and where, which
 * change with every scroll even where a list builds its rows as they show; and the innermost that holds an
 * element beyond its view has `place`, the box where that element lies, or null where nothing tells.
 */
export function withWebViews(helper) {
  // The web views' containers as last read, by ref, for `hit` to find the one under a point.
  let known = new Map();
  // Everything the last request found in a window, to place the element it was asked for among the rest without
  // walking them again, which takes tenths of a second.
  let found = null;
  const inside = ref => helper.request({ find: { within: ref, roles: null, identifier: null, values: true } });

  /** The whole box of the first of `texts` that Chromium places, whose frame may be the part that shows alone; null without one. */
  async function wholeOf(texts) {
    for (const { ref, value } of texts.filter(e => typeof e.value === 'string' && e.value.trim()).slice(0, TEXT_TRIES)) {
      const [box] = await helper.request({ textBounds: { ref, ranges: [{ location: 0, length: value.length }] } });
      if (box) return box;
    }
    return null;
  }
  const textsOf = held => held.filter(e => e.role === TEXT && e.frame.width > 1);
  /** How far the texts among `held`, the elements inside a view, run past its `frame` at either end: { over, under }. */
  async function overflow(frame, held) {
    const texts = textsOf(held), showing = texts.filter(e => !isFlat(e));
    const beyond = edge => texts.filter(text => edgeOf(text, frame) === edge).map(text => text.place);
    const first = await wholeOf(showing), last = await wholeOf(showing.toReversed());
    const over = Math.max(0, ...[...beyond('above'), ...(first ? [first] : [])].map(box => frame.y - box.y));
    const under = Math.max(0, ...[...beyond('below'), ...(last ? [last] : [])].map(box => bottom(box) - bottom(frame)));
    return { over, under };
  }
  /** A container as the helper answers one, from its `view`, { ref, role, frame }, and the elements inside it. */
  async function read({ ref, role, frame }, held) {
    const showing = textsOf(held).filter(e => !isFlat(e)), ends = [showing[0], showing.at(-1)].filter(Boolean), { over, under } = await overflow(frame, held);
    const vertical = over < 1 ? 0 : under < 1 ? 1 : Math.min(0.99, Math.max(0.01, over / (over + under)));
    const container = { ref, role, frame, vertical, horizontal: null, showing: ends.map(({ value, frame }) => [value, frame]) };
    known.set(ref, container);
    return container;
  }
  /** Reads every container among `elements`. */
  async function readAll(elements) {
    const holdersOf = holding(elements), views = webContainers(elements);
    known = new Map();
    const all = [];
    for (const view of views) all.push(await read(view, elements.filter(e => holdersOf(e).includes(view))));
    return all;
  }
  /** The containers last read that a point lies over, outermost first. */
  const under = ({ x, y }) => [...known.values()].filter(({ frame }) => x >= frame.x && x < frame.x + frame.width && y >= frame.y && y < bottom(frame));
  /**
   * The elements around the one `ref` names, { elements, element }, from those already `listed` where they hold
   * its web area, as a search of the window does; a search inside the page lists no web area, so the area is read
   * then. Null outside a web view.
   */
  async function around(ref, listed) {
    const element = listed?.find(e => e.ref === ref);
    if (element && holding(listed)(element).some(holder => holder.role === WEB_AREA)) return { elements: listed, element };
    const area = (await helper.request({ ancestors: { ref } })).findLast(up => up.role === WEB_AREA);
    if (!area) return null;
    const elements = [{ ...area, parent: null }, ...await inside(area.ref)];
    return { elements, element: elements.find(e => e.ref === ref) };
  }
  /**
   * The containers that hold the element `ref` names, outermost first, the innermost with its `place` where it
   * lies beyond it. Where no text tells of one around a flat element, as of a button above the view beside a
   * section the view cuts, which is then taken for the container, what it lies flat against is one when its
   * texts run past that edge: the outermost about as wide, since the view cuts the sections around the button too.
   */
  async function containersOf(ref, listed) {
    const { elements, element } = await around(ref, listed) ?? {};
    if (!elements) return [];
    const all = await readAll(elements), holdersOf = holding(elements), holders = element ? holdersOf(element) : [];
    const own = all.filter(container => holders.some(holder => holder.ref === container.ref));
    let view = holders.find(holder => holder.ref === own.at(-1)?.ref);
    if (!view && element && isFlat(element) && element.role !== TEXT) {
      const above = holders.some(({ frame }) => frame.height > 1 && near(element.frame.y, frame.y));
      const flush = holders.filter(({ frame }) => frame.height > 1 && near(element.frame.y, above ? frame.y : bottom(frame)));
      const against = flush.findLast(({ frame }) => flush[0].frame.width >= SECTION_WIDTH * frame.width);
      const held = elements.filter(e => holdersOf(e).includes(against)), past = against && await overflow(against.frame, held);
      if (past && (above ? past.over : past.under) >= 1) own.push(await read(view = against, held));
    }
    return view && isFlat(element) ? [...own.slice(0, -1), { ...own.at(-1), place: placeOf(element, view, elements) }] : own;
  }

  async function request(message) {
    const answer = await helper.request(message), last = found;
    found = message.find && !message.find.roles && !message.find.identifier && message.find.values ? answer : null;
    if (message.containers?.ref !== undefined) return answer.length ? answer : containersOf(message.containers.ref, last);
    if (message.containers) {
      const { within } = message.containers, areas = await helper.request({ find: { within, roles: [{ role: WEB_AREA }], identifier: null } });
      return areas.length ? [...answer, ...await readAll(await inside(within))] : answer;
    }
    if (message.container && known.has(message.container.ref)) return read(answer, await inside(answer.ref));
    if (message.hit?.axis === 'y') {
      return answer.map((hit, i) => {
        if (hit.ref !== null || hit.covered || hit.nothing) return hit;
        return { ref: under(message.hit.points[i]).at(-1)?.ref ?? null };
      });
    }
    return answer;
  }
  return { ready: helper.ready, request };
}
