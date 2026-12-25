import { webContainers } from './web-views.js';

/**
 * Locators of a Take of Apps: Accessibility elements named by role and name, in the style of Playwright's
 * getByRole (ADR 0009). They hold no element; each read or action resolves them again through the helper,
 * whose `request` answers:
 *   { windows: {} }                           the windows of every App of the Take: { ref, app, title, subrole,
 *                                             focused (the window in front), main (its App's front window), frame, ... },
 *                                             `app` indexing the Take's Apps
 *   { setFrame: { ref, x, y, width, height } } moves and sizes a window, for `prepare` to arrange the Desktop
 *   { find: { within, roles, identifier, values } }
 *                                             the elements under `within`, depth first, with one of `roles` ({ role,
 *                                             subrole }, or null for any) and that `identifier` (or any): { ref, role,
 *                                             subrole, title, description, label, identifier, frame }; with `values`,
 *                                             each also has its `value` (a string, a number or null) and its `parent`'s ref;
 *                                             a static text reported flat also has its `place`, where it lies whole
 *   { read: { ref } }                         the element's { value, text, frame }
 *   { textOf: { ref } }                       a text element's whole text and the range of it that shows: { text,
 *                                             visible: { location, length } }, `visible` null where the App gives none
 *   { textBounds: { ref, ranges } }           the box of each character range ({ location, length }) of a text
 *                                             element, one per range, null where the App has not laid it out
 * Frames are Desktop points; character ranges count UTF-16 code units, as JavaScript's strings do.
 */

// ARIA roles as the AX roles (and subroles) AppKit, SwiftUI and Chromium expose them under.
const ROLES = {
  button: [['AXButton']], link: [['AXLink']], textbox: [['AXTextField'], ['AXTextArea']], searchbox: [['AXTextField', 'AXSearchField']],
  checkbox: [['AXCheckBox']], switch: [['AXCheckBox', 'AXSwitch']], radio: [['AXRadioButton']], combobox: [['AXComboBox'], ['AXPopUpButton']],
  menu: [['AXMenu']], menubar: [['AXMenuBar']], menuitem: [['AXMenuItem'], ['AXMenuBarItem']], slider: [['AXSlider']],
  tab: [['AXRadioButton', 'AXTabButton']], tablist: [['AXTabGroup']], list: [['AXList']], listbox: [['AXList']], table: [['AXTable']],
  grid: [['AXTable']], row: [['AXRow']], cell: [['AXCell']], tree: [['AXOutline']], treeitem: [['AXRow', 'AXOutlineRow']],
  heading: [['AXHeading']], img: [['AXImage']], image: [['AXImage']], group: [['AXGroup']], toolbar: [['AXToolbar']],
  dialog: [['AXWindow', 'AXDialog'], ['AXSheet']], scrollbar: [['AXScrollBar']], progressbar: [['AXProgressIndicator']],
  text: [['AXStaticText']], window: [['AXWindow']],
};
const WORKS = 'getByRole, getByText, getByTestId, value, text, isVisible and waitFor';
// A text element's whole text is one element, as a TextEdit document's: getByText finds a passage inside it, not the element.
const TEXT_ELEMENTS = new Set(['AXTextArea']);
const isTextElement = element => TEXT_ELEMENTS.has(element.role);
const WINDOW = Symbol('window');
const POLL_MS = 100, READ_TIMEOUT_MS = 10_000, WAIT_TIMEOUT_MS = 30_000;
const RESOLVE = Symbol('resolve'), MATCHES = Symbol('matches'), NOW = Symbol('now'), SCOPE = Symbol('scope'), CONTAINERS = Symbol('containers');

/** The AX roles an ARIA role or a raw AX role names, as `{ role, subrole }`. */
function axRoles(role) {
  if (/^AX[A-Z]/.test(role)) return [{ role }];
  const roles = ROLES[role];
  if (!roles) throw new Error(`getByRole does not know the role '${role}'; use an ARIA role (${Object.keys(ROLES).join(', ')}) or an AX role such as AXPopUpButton`);
  return roles.map(([role, subrole]) => subrole ? { role, subrole } : { role });
}

/** Text with each run of spaces and line breaks as one space, and none at either end. */
const normal = text => String(text).replace(/\s+/g, ' ').trim();

/**
 * Every place `name` matches in `text`, both with spaces normalised, as `{ text, index, length }` in the
 * normalised text: a RegExp's matches, the whole text when `whole`, else each part that equals `name`,
 * in the same case when `sameCase`, else in any.
 */
function matchesIn(text, name, { whole, sameCase }) {
  text = normal(text);
  let pattern;
  if (name instanceof RegExp) pattern = new RegExp(name.source, `${name.flags.replace(/[gy]/g, '')}g`);
  else {
    name = normal(name);
    if (whole) return text === name ? [{ text, index: 0, length: name.length }] : [];
    pattern = new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), sameCase ? 'g' : 'gi');
  }
  return [...text.matchAll(pattern)].map(found => ({ text, index: found.index, length: found[0].length }));
}
/** Where `name` first matches in `text`, as in an element's name or value: the whole of it, in the same case, with `exact`. */
const matchIn = (text, name, exact) => matchesIn(text, name, { whole: exact, sameCase: exact })[0] ?? null;
const matches = (text, name, exact) => matchIn(text, name, exact) !== null;

/**
 * For each UTF-16 code unit of `raw`'s normalised text, where it lies in `raw`: a run of spaces and line
 * breaks, one space in the normalised text, at the run's first character.
 */
function offsets(raw) {
  const at = [], lead = raw.length - raw.trimStart().length;
  for (const run of raw.trim().matchAll(/\s+|\S+/g)) {
    if (/\s/.test(run[0])) at.push(lead + run.index);
    else for (let i = 0; i < run[0].length; i++) at.push(lead + run.index + i);
  }
  return at;
}

/**
 * The passages of a text element where `text` matches, each `{ ref: null, role, element, match, range }`:
 * every part of its text, in the same case with `exact`, `range` being its characters in the element's own text.
 */
function passagesIn(element, text, exact) {
  const found = matchesIn(element.value, text, { whole: false, sameCase: exact }).filter(match => match.length > 0);
  if (!found.length) return [];
  const at = offsets(element.value);
  return found.map(match => ({
    ref: null, role: element.role, element, match,
    range: { location: at[match.index], length: at[match.index + match.length - 1] + 1 - at[match.index] },
  }));
}
/** Whether what a locator found is a passage of text inside a text element, which has no ref of its own. */
export const isPassage = found => found.ref === null;
/** The ref of the element a locator found, or of the text element around a passage it found. */
export const elementRef = found => isPassage(found) ? found.element.ref : found.ref;

/** An element's accessible name: its title, else description, else label, else a static text's value. */
const nameOf = e => e.title || e.description || e.label || (e.role === 'AXStaticText' && typeof e.value === 'string' ? e.value : '');

/** Where `text` matches in an element's name, else in its value when that is text: matchIn's answer, or null. */
const textIn = (element, text, exact) => matchIn(nameOf(element), text, exact) ?? (typeof element.value === 'string' ? matchIn(element.value, text, exact) : null);

/**
 * The elements of `found` (find's answer with values) where `text` matches, each with its `match`, and in a
 * text element the passages where it does instead (passagesIn), but only the innermost: an element holding
 * another that matches does not count, as a row holding a cell holding the static text that shows it.
 */
function innermost(found, text, exact) {
  const parents = new Map(found.map(e => [e.ref, e.parent])), outer = new Set(), hits = [];
  for (const element of found) {
    const passages = isTextElement(element) && typeof element.value === 'string' ? passagesIn(element, text, exact) : [];
    const match = passages.length ? null : textIn(element, text, exact);
    if (!passages.length && !match) continue;
    hits.push(...(match ? [{ ...element, match }] : passages));
    for (let up = element.parent; parents.has(up) && !outer.has(up); up = parents.get(up)) outer.add(up);
  }
  return hits.filter(e => !outer.has(elementRef(e)));
}

/** The text around a match, about 20 characters either side, in whole words unless a word runs on. */
const around = ({ text, index, length }) => {
  let from = Math.max(0, index - 20), to = Math.min(text.length, index + length + 20);
  for (let n = 0; n < 20 && from > 0 && text[from - 1] !== ' '; n++) from--;
  for (let n = 0; n < 20 && to < text.length && text[to] !== ' '; n++) to++;
  return `${from > 0 ? '…' : ''}${text.slice(from, to).trim()}${to < text.length ? '…' : ''}`;
};

const quote = value => value instanceof RegExp ? String(value) : `'${String(value).replaceAll('\\', '\\\\').replaceAll('\n', '\\n').replaceAll("'", "\\'")}'`;
const shown = element => `${element.role} ${quote(nameOf(element) || element.identifier)}`;
const where = frame => frame ? `at ${[frame.x, frame.y].map(v => +v.toFixed(2)).join(', ')}, ${+frame.width.toFixed(2)}×${+frame.height.toFixed(2)}` : 'not laid out yet';
const visible = found => found.frame?.width > 0 && found.frame?.height > 0;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

/** How a chain of steps reads in a Scenario, for messages. */
function describe(steps) {
  return steps.map(step => {
    if (step.window === 'front') return 'd.page';
    if (step.window === 'first') return 'page';
    if (step.window) return `d.app(${step.window.label === undefined ? '' : quote(step.window.label)})${step.window.name === undefined ? '' : `.window(${quote(step.window.name)})`}`;
    if (step.testId !== undefined) return `.getByTestId(${quote(step.testId)})`;
    if (step.text !== undefined) return `.getByText(${quote(step.text)}${step.exact ? ', { exact: true }' : ''})`;
    const options = step.name === undefined ? '' : `, { name: ${quote(step.name)}${step.exact ? ', exact: true' : ''} }`;
    return `.getByRole(${quote(step.role)}${options})`;
  }).join('');
}

/** How a list of names reads: 'A', 'A or B', 'A, B or C'. */
const either = (names, word) => names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} ${word} ${names.at(-1)}`;

/**
 * Locators for the Apps behind `helper` (`apps`, the Take's, each { name, bundle, path }): `page(which)`
 * is a window as a page offers it, `'front'` (the window in front when resolved, whichever App owns it)
 * or `'first'` (the first App's first standard window); `app(name)` is one App, offering its front
 * window's locators and `window(title)`, another of its windows by a part of its title. With `arrange`,
 * as for `prepare`, a window also offers `setFrame(box)`, in Desktop points.
 */
export function appLocators(helper, apps = [], { arrange = false } = {}) {
  /** The elements a chain of steps matches now. */
  async function resolve(steps) {
    const [first, ...rest] = steps, windows = await helper.request({ windows: {} });
    const own = first.window.app === undefined ? windows : windows.filter(w => (w.app ?? 0) === first.window.app);
    let found = first.window === 'front' ? [windows.find(w => w.focused) ?? windows[0]]
      : first.window === 'first' ? [windows.find(w => !w.app && w.subrole === 'AXStandardWindow') ?? windows[0]]
      : first.window.name === undefined ? [own.find(w => w.main) ?? own.find(w => w.subrole === 'AXStandardWindow') ?? own[0]]
      : own.filter(w => matches(w.title ?? '', first.window.name, false));
    found = found.filter(Boolean);
    for (const [i, step] of rest.entries()) {
      const next = new Map();
      for (const scope of found) {
        if (isPassage(scope)) throw new Error(`${describe(steps.slice(0, i + 1))} matches a passage of text, which holds no elements; look inside the element around it instead`);
        if (step.text !== undefined) {
          // A text element looks for passages in its own text too.
          const own = isTextElement(scope) ? [{ ...scope, value: (await helper.request({ textOf: { ref: scope.ref } })).text, parent: null }] : [];
          const hits = innermost([...own, ...await helper.request({ find: { within: scope.ref, roles: null, identifier: null, values: true } })], step.text, step.exact);
          await layOut(hits.filter(isPassage));
          for (const hit of hits) next.set(isPassage(hit) ? `${hit.element.ref}:${hit.range.location}:${hit.range.length}` : hit.ref, hit);
          continue;
        }
        const query = step.testId !== undefined ? { within: scope.ref, roles: null, identifier: step.testId } : { within: scope.ref, roles: axRoles(step.role), identifier: null };
        for (const element of await helper.request({ find: query })) {
          if (step.name === undefined || matches(nameOf(element), step.name, step.exact)) next.set(element.ref, element);
        }
      }
      found = [...next.values()];
    }
    return found;
  }

  /** Gives each passage its `frame`, the box of its characters, or null where the App has not laid them out. */
  async function layOut(passages) {
    for (const ref of new Set(passages.map(p => p.element.ref))) {
      const own = passages.filter(p => p.element.ref === ref), frames = await helper.request({ textBounds: { ref, ranges: own.map(p => p.range) } });
      own.forEach((passage, i) => { passage.frame = frames[i] ?? null; });
    }
  }

  /** The one element or passage `steps` match now, or null; several fail at once, as in Playwright's strict mode. */
  async function single(steps) {
    const found = await resolve(steps);
    if (found.length > 1) {
      // A text match shows the text around it, for a longer part to look for.
      const listed = found.slice(0, 5).map(e => `${e.match ? `${quote(around(e.match))} in ${e.role}` : shown(e)} ${where(e.frame)}`).join('; ') + (found.length > 5 ? `; and ${found.length - 5} more` : '');
      const narrow = steps.at(-1).text !== undefined ? 'Look for a longer part of the text around one' : 'Narrow it by name';
      throw new Error(`${describe(steps)} matches ${found.length} ${found.some(isPassage) ? 'times' : 'elements'}: ${listed}. ${narrow}, or inside a locator that holds only one`);
    }
    return found[0] ?? null;
  }

  /** The one visible element `steps` match, waiting up to `timeout` ms for it. */
  async function visibleOne(steps, timeout = READ_TIMEOUT_MS) {
    for (const deadline = Date.now() + timeout; ;) {
      const element = await single(steps);
      if (element && visible(element)) return element;
      const why = !element ? '' : isPassage(element) ? ': the App has not laid that text out yet' : ': it has no size';
      if (Date.now() >= deadline) throw new Error(`${describe(steps)} did not become visible within ${timeout} ms${why}`);
      await sleep(POLL_MS);
    }
  }

  function locator(steps) {
    /** The ref of the one visible element `steps` match, for a read a passage has nothing of its own for. */
    async function elementOf(read) {
      const found = await visibleOne(steps);
      if (isPassage(found)) throw new Error(`${describe(steps)} is a passage inside an ${found.role}, which has no ${read} of its own; read the element around it`);
      return found.ref;
    }
    const methods = {
      getByRole: (role, { name, exact = false } = {}) => (axRoles(role), locator([...steps, { role, name, exact }])),
      getByText: (text, { exact = false } = {}) => locator([...steps, { text, exact }]),
      getByTestId: testId => locator([...steps, { testId }]),
      async value() { return (await helper.request({ read: { ref: await elementOf('value') } })).value; },
      async text() { return (await helper.request({ read: { ref: await elementOf('text') } })).text; },
      async isVisible() { const element = await single(steps); return Boolean(element && visible(element)); },
      /** Waits until the locator is `visible` (one element with a size) or `hidden` (none, or one without). */
      async waitFor({ state = 'visible', timeout = WAIT_TIMEOUT_MS } = {}) {
        if (state !== 'visible' && state !== 'hidden') throw new Error(`waitFor needs state 'visible' or 'hidden', not '${state}'`);
        for (const deadline = Date.now() + timeout; ;) {
          const element = await single(steps);
          if (Boolean(element && visible(element)) === (state === 'visible')) return;
          if (Date.now() >= deadline) throw new Error(`${describe(steps)} did not become ${state} within ${timeout} ms`);
          await sleep(POLL_MS);
        }
      },
      toString: () => describe(steps),
      [RESOLVE]: () => visibleOne(steps),
      [MATCHES]: () => resolve(steps),
      [NOW]: () => single(steps),
      [SCOPE]: async () => (await resolve(steps.slice(0, 1)))[0] ?? null,
      [CONTAINERS]: async () => {
        const [window] = await resolve(steps.slice(0, 1));
        if (!window) return [];
        const all = await helper.request({ containers: { within: window.ref } });
        const named = containerSteps(await helper.request({ find: { within: window.ref, roles: null, identifier: null, values: true } }), all.map(c => c.ref));
        return all.map(c => ({ ...c, within: named.get(c.ref) ? describe([steps[0], named.get(c.ref)]) : null }));
      },
    };
    return new Proxy(methods, {
      get(target, prop) {
        if (typeof prop === 'symbol' || prop in target || prop === 'then') return target[prop];
        throw new Error(`${prop} does not work on a locator of an App: use ${WORKS}, and act with d.click, d.type, d.hover and d.drag`);
      },
    });
  }

  function page(which, more = {}) {
    const steps = [{ window: which }], window = locator(steps), prefix = describe(steps);
    const methods = { getByRole: window.getByRole, getByText: window.getByText, getByTestId: window.getByTestId, toString: () => prefix, ...more, [WINDOW]: () => visibleOne(steps) };
    if (arrange) methods.setFrame = async box => {
      const { x, y, width, height } = box ?? {};
      if (![x, y, width, height].every(Number.isFinite) || width <= 0 || height <= 0) throw new Error('setFrame needs a box { x, y, width, height } in Desktop points, with a size');
      await helper.request({ setFrame: { ref: (await visibleOne(steps)).ref, x, y, width, height } });
    };
    return new Proxy(methods, {
      get(target, prop) {
        if (typeof prop === 'symbol' || prop in target || prop === 'then') return target[prop];
        throw new Error(`${prefix}.${prop} does not work in a Take of an App: use getByRole, getByText, getByTestId, or d.app(name).window(title) for another window${arrange ? '' : '; arrange windows with setFrame in prepare'}`);
      },
    });
  }

  /** The App `name` names, by its name in any case, or the bundle id or path the Scenario gave; with one App, any. */
  function app(name) {
    const names = apps.map(a => a.name);
    const index = name === undefined ? (apps.length <= 1 ? 0 : -1)
      : apps.findIndex(a => [a.name, a.bundle, a.path].some(known => typeof known === 'string' && known.toLowerCase() === String(name).toLowerCase()));
    if (name === undefined && index < 0) throw new Error(`d.app needs the name of one of the Take's Apps: ${either(names, 'or')}`);
    if (index < 0) throw new Error(`d.app(${quote(name)}) is not an App of this Take, which has ${either(names, 'and')}`);
    return page({ app: index, label: name }, { window: title => page({ app: index, label: name, name: title }) });
  }

  return { page, app };
}

/** Whether `target` is a window of the Take, as d.page, d.app(name) or window(title) give it. */
export const isAppWindow = target => typeof target?.[WINDOW] === 'function';

/** The window an App window names, waited for: { ref, app, focused, main, frame, ... } in Desktop points. */
export const resolveWindow = target => target[WINDOW]();

/** The ARIA role a Scenario names an AX role and subrole by, or the AX role where none fits. */
function ariaRole(role, subrole) {
  const fits = loose => Object.keys(ROLES).find(aria => ROLES[aria].some(([r, s]) => r === role && (s ? s === subrole : loose)));
  return fits(false) ?? fits(true) ?? role;
}

const relative = ({ x, y, width, height }, origin) => `${Math.round(x - origin.x)}, ${Math.round(y - origin.y)}, ${Math.round(width)}×${Math.round(height)}`;

/**
 * The lines `cuetake tree` prints for the tree the helper lists (`cuetake-capture tree`, or `simulator-tree`, which knows no `bundle`): each element,
 * indented under its parent, with its role, name, value and frame from its window's top-left corner, and
 * the locator that finds it, by test id where it has one of its own, else a static text by the first line of
 * its text and any other element by role and the first line of its name. A container, an element with a
 * scroll bar (`vertical` or `horizontal` not null) or one of a web view's (webContainers), which scroll
 * vertically, says which way it scrolls and, instead, the locator `d.scroll`'s `within` takes for it
 * (containerSteps).
 */
export function treeLines({ app, bundle, windows, truncated }) {
  const lines = [`${app}${bundle ? ` (${bundle})` : ''}: frames in points from each window's top-left corner, which are Desktop points for the window that fills the Desktop`];
  for (const window of windows) {
    const { width, height } = window.frame;
    lines.push(`window ${quote(nameOf(window))} ${Math.round(width)}×${Math.round(height)}: d.app(${quote(app)}).window(${quote(nameOf(window))})`);
    // The window's elements as find lists them, numbered, for containerSteps.
    const refs = new Map([[window, 0]]), flat = [];
    const number = (element, parent) => { refs.set(element, refs.size); flat.push({ ...element, ref: refs.get(element), parent: refs.get(parent) }); for (const child of element.children ?? []) number(child, element); };
    for (const child of window.children ?? []) number(child, window);
    const web = new Set(webContainers(flat).map(e => e.ref));
    const waysOf = ({ ref, vertical, horizontal }) => vertical != null && horizontal != null ? 'both ways' : vertical != null || web.has(ref) ? 'vertically' : horizontal != null ? 'horizontally' : null;
    const within = containerSteps(flat, flat.filter(waysOf).map(e => e.ref));
    const visit = (element, depth) => {
      const role = ariaRole(element.role, element.subrole), name = nameOf(element), own = element.identifier && !element.identifier.startsWith('_NS:');
      const value = typeof element.value === 'string' && element.value && element.value !== name ? ` = ${quote(element.value)}` : typeof element.value === 'number' ? ` = ${element.value}` : '';
      const locator = own ? `getByTestId(${quote(element.identifier)})`
        : name && element.role === 'AXStaticText' ? `getByText(${quote(name.split('\n')[0])})`
        : name ? `getByRole('${role}', { name: ${quote(name.split('\n')[0])} })` : '';
      const ways = waysOf({ ...element, ref: refs.get(element) }), step = within.get(refs.get(element));
      const end = ways ? ` scrolls ${ways}${step ? `, within: ${stepText(step)}` : '; no locator names it for within'}` : locator ? `: ${locator}` : '';
      lines.push(`${'  '.repeat(depth)}${role}${name ? ` ${quote(name)}` : ''}${value} ${relative(element.frame, window.frame)}${end}`);
      for (const child of element.children ?? []) visit(child, depth + 1);
    };
    for (const child of window.children ?? []) visit(child, 1);
  }
  if (truncated) lines.push('… the tree is longer than 5000 elements; the rest is left out');
  return lines;
}

/** The locators that might name an element, as single steps: by its own test id, by role and its name, then by role alone. */
function namings(element) {
  const aria = ariaRole(element.role, element.subrole), name = normal(nameOf(element)), line = nameOf(element).split('\n')[0].trim();
  return [
    ...(element.identifier && !element.identifier.startsWith('_NS:') ? [{ testId: element.identifier }] : []),
    ...(line ? [{ role: aria, name: line, exact: false }] : []),
    // A long static text's value is cut short in `cuetake tree`, so only a short name is matched whole.
    ...(name && name !== line && name.length < 80 ? [{ role: aria, name, exact: true }] : []),
    { role: aria }, ...(aria === element.role ? [] : [{ role: element.role }]),
  ];
}

/**
 * How `d.scroll`'s `within` names each container among `elements`, the elements of one window (find's
 * answer with values: { ref, parent, role, subrole, title, ..., value }), `containers` being the refs of
 * those that scroll: a Map from ref to the step that matches only the container itself, else only one
 * element inside it that no other container inside it holds, the shallowest first, so the container is
 * the innermost one holding what it matches; null where no step matches only one.
 */
export function containerSteps(elements, containers) {
  const scrolls = new Set(containers), children = new Map(), byRole = new Map(), byId = new Map();
  for (const element of elements) {
    for (const [map, key] of [[children, element.parent], [byRole, element.role], [byId, element.identifier]]) map.set(key, [...map.get(key) ?? [], element]);
  }
  const count = step => step.testId !== undefined ? (byId.get(step.testId) ?? []).length
    : axRoles(step.role).flatMap(({ role, subrole }) => (byRole.get(role) ?? []).filter(e => !subrole || e.subrole === subrole))
      .filter(e => step.name === undefined || matches(nameOf(e), step.name, step.exact)).length;
  const stepOf = ref => {
    // Breadth first from the container, leaving out the containers inside it and what they hold.
    for (let level = elements.filter(e => e.ref === ref); level.length; level = level.flatMap(e => (children.get(e.ref) ?? []).filter(child => !scrolls.has(child.ref)))) {
      for (const element of level) {
        const step = namings(element).find(naming => count(naming) === 1);
        if (step) return step;
      }
    }
    return null;
  };
  return new Map(containers.map(ref => [ref, stepOf(ref)]));
}

/** How a step reads as the start of a locator, as `cuetake tree` prints it after its window. */
const stepText = step => describe([{ window: 'front' }, step]).slice('d.page.'.length);

/** Whether `target` is a locator of an App. */
export const isAppLocator = target => typeof target?.[RESOLVE] === 'function';

/** The one visible element an App locator matches, waiting for it, with its frame in Desktop points. */
export const resolveOne = target => target[RESOLVE]();

/** Every element an App locator matches now, shown or not, without waiting. */
export const resolveAll = target => target[MATCHES]();

/** The one element an App locator matches now, shown or not, without waiting; null where none does. */
export const resolveNow = target => target[NOW]();

/** The window an App locator looks in now, { ref, frame, ... }, or null. */
export const windowOf = target => target[SCOPE]();

/**
 * The containers of the window an App locator looks in, as the helper lists them ({ ref, role, frame,
 * vertical, horizontal }), each with `within`, the locator that names it for `d.scroll`, or null.
 */
export const containersOf = target => target[CONTAINERS]();
