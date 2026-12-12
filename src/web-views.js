/**
 * The containers of a web view in an App built on Chromium, as an Electron App is. Chromium gives them no
 * scroll bar, so the helper names none, but its frames show them: it reports of each element only the part
 * that shows, and an element wholly beyond its view flat against the edge it lies beyond, with no height at
 * the bottom edge or a height of 1 at the top. What such an element lies flat against is a container.
 */

const TEXT = 'AXStaticText', WEB_AREA = 'AXWebArea';
// How many texts are asked where they lie before giving up: Chromium places none of a text that is only spaces.
const TEXT_TRIES = 5;
// Frames come in whole points, each edge rounded on its own.
const near = (a, b) => Math.abs(a - b) <= 1;
const bottom = ({ y, height }) => y + height;

/** Whether an element's frame is flat, as that of one wholly beyond its view; a separator is as thin where it shows. */
const isFlat = ({ role, frame }) => role !== 'AXSplitter' && frame.width > 1 && frame.height <= 1;
/** The edge of `view` a flat `frame` lies against: 'below', 'above' or null. */
const edgeOf = (frame, view) => near(frame.y, bottom(view)) ? 'below' : near(frame.y, view.y) ? 'above' : null;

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
 * frame }), outermost first: the innermost element with a height that a flat one lies against, unless it
 * lies flush, at each edge it cuts at, inside another, as a list does in the pane that scrolls it. Chromium
 * reports what lies above a container, yet still in the web area, as if it showed there, cut off at the
 * web area's edge: one that looks flat there, outside a container that holds it, tells nothing.
 */
export function webContainers(elements) {
  const holdersOf = holding(elements), edges = new Map();
  const against = elements.filter(isFlat).map(element => {
    const holders = holdersOf(element);
    return { element, view: holders.some(holder => holder.role === WEB_AREA) && holders.find(({ frame }) => frame.height > 1 && edgeOf(element.frame, frame)) };
  }).filter(({ view }) => view);
  const views = new Set(against.map(({ view }) => view));
  for (const { element, view } of against) {
    if (holdersOf(element).some(holder => views.has(holder) && element.frame.y < holder.frame.y - 1)) continue;
    edges.set(view, (edges.get(view) ?? new Set()).add(edgeOf(element.frame, view.frame)));
  }
  const flush = (view, holder) => [...edges.get(view)].every(edge => edge === 'below' ? near(bottom(view.frame), bottom(holder.frame)) : near(view.frame.y, holder.frame.y));
  return elements.filter(view => edges.has(view) && !holdersOf(view).some(holder => edges.has(holder) && flush(view, holder)));
}

/**
 * `helper` with a web view's containers among those it answers, for the Director to scroll as any other: its
 * `containers`, `container` and `hit` requests (app-director.js) name them too. `vertical` is how far
 * the container has scrolled from where its first and last texts lie; `horizontal` is null, since only what
 * scrolls up and down is found. Each also has `from`, its first text and where that lies, which changes
 * with every scroll even where a list builds its rows as they show; and the innermost that holds an
 * element beyond its view has `place`, the box where that element lies, or null where nothing tells.
 */
export function withWebViews(helper) {
  // The web views' containers as last read, by ref, for `hit` to find the one under a point.
  let known = new Map();
  // Everything the last request found in a window, to place the element it was asked for among the rest without
  // walking them again, which takes tenths of a second.
  let found = null;
  const inside = ref => helper.request({ find: { within: ref, roles: null, identifier: null, values: true } });

  /** Where the first of `elements` that is a text Chromium places lies, beyond its view or not: { text, box }, or null. */
  async function placed(elements) {
    for (const { ref, value } of elements.filter(e => e.role === TEXT && typeof e.value === 'string' && e.value.trim()).slice(0, TEXT_TRIES)) {
      const [box] = await helper.request({ textBounds: { ref, ranges: [{ location: 0, length: value.length }] } });
      if (box) return { text: value, box };
    }
    return null;
  }
  /** A container as the helper answers one, from its `view`, { ref, role, frame }, and the elements inside it. */
  async function read({ ref, role, frame }, held) {
    const first = await placed(held), last = await placed(held.toReversed());
    const edges = new Set(held.filter(isFlat).map(e => edgeOf(e.frame, frame)));
    // How far its content runs past its view at either end; content without text only shows that it does.
    const over = Math.max(edges.has('above') ? 1 : 0, first ? frame.y - first.box.y : 0);
    const under = Math.max(edges.has('below') ? 1 : 0, last ? bottom(last.box) - bottom(frame) : 0);
    const vertical = over < 1 ? 0 : under < 1 ? 1 : Math.min(0.99, Math.max(0.01, over / (over + under)));
    const container = { ref, role, frame, vertical, horizontal: null, from: first && [first.text, first.box.y] };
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
  /**
   * The box where an element beyond its `view` lies: its own text's, else that of an element around it that
   * Chromium reports whole, as it does a table's cells, else the nearest text's in its view.
   */
  async function placeOf(element, view, elements) {
    const holdersOf = holding(elements), holders = holdersOf(element), own = await placed([element, ...elements.filter(e => holdersOf(e).includes(element))]);
    if (own) return own.box;
    const whole = holders.slice(0, holders.indexOf(view)).find(({ frame }) => frame.height > 1 && (frame.y >= bottom(view.frame) || bottom(frame) <= view.frame.y));
    if (whole) return whole.frame;
    const at = elements.indexOf(element), texts = elements.map((e, i) => ({ ...e, away: Math.abs(i - at) })).filter(e => e.role === TEXT && holdersOf(e).includes(view));
    return (await placed(texts.sort((a, b) => a.away - b.away)))?.box ?? null;
  }
  /** The elements around the one `ref` names, { elements, element }, from those already `listed` where it is among them; null outside a web view. */
  async function around(ref, listed) {
    const element = listed?.find(e => e.ref === ref);
    if (element) return holding(listed)(element).some(holder => holder.role === WEB_AREA) ? { elements: listed, element } : null;
    const area = (await helper.request({ ancestors: { ref } })).findLast(up => up.role === WEB_AREA);
    if (!area) return null;
    const elements = [{ ...area, parent: null }, ...await inside(area.ref)];
    return { elements, element: elements.find(e => e.ref === ref) };
  }
  /** The containers that hold the element `ref` names, outermost first, the innermost with its `place` where it lies beyond it. */
  async function containersOf(ref, listed) {
    const { elements, element } = await around(ref, listed) ?? {};
    if (!elements) return [];
    const all = await readAll(elements), holders = element ? holding(elements)(element) : [];
    const own = all.filter(container => holders.some(holder => holder.ref === container.ref)), view = holders.find(holder => holder.ref === own.at(-1)?.ref);
    return view && isFlat(element) ? [...own.slice(0, -1), { ...own.at(-1), place: await placeOf(element, view, elements) }] : own;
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
        const { x, y } = message.hit.points[i];
        return { ref: [...known.values()].findLast(({ frame }) => x >= frame.x && x < frame.x + frame.width && y >= frame.y && y < bottom(frame))?.ref ?? null };
      });
    }
    return answer;
  }
  return { ready: helper.ready, request };
}
