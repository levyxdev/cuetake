import { shortcutKeys, typesIn } from './shortcuts.js';
import { contentOf } from './frames.js';
import { isPassageMatch } from './masks.js';
import { changedBoxes } from './changes.js';

/**
 * The Timeline probe. It records input exactly as the page receives it, so director actions and raw
 * Playwright input are captured alike, in every frame of the page: cross-origin and nested iframes,
 * and frames that load after Capture starts. Each frame sends its records to Node as they happen, so a
 * frame removed during the Take (a checkout that closes once paid) keeps what it saw.
 *
 * A frame sees only its own coordinates, and a cross-origin frame cannot ask where it sits. Its parent
 * can: each document measures the iframes Node links to it, once per animation frame, and sends where
 * their content starts and how much they are scaled whenever that changes. Node maps a frame's
 * coordinates up through its parents to top-level CSS pixels, so scrolling, fixed and sticky
 * positioning, translation and scaling are all followed. A rotated, skewed or 3D-transformed iframe is
 * placed as if it were only scaled, and noted. Each document also measures the elements a mask follows
 * (`watch`), once per animation frame, and sends their boxes whenever they change.
 * Times are epoch milliseconds until collectTimeline rebases them. `contentOf` is frames.js's, and
 * `textField`, `passagePattern` and `passageLines` this module's, passed in because the probe runs as page source.
 */
function probe(contentOf, textField, passagePattern, passageLines) {
  window.__cuetakeProbe?.dispose();
  const abort = new AbortController();
  const send = record => { try { window.__cuetakeRecord?.(record)?.catch?.(() => {}); } catch {} };
  const on = (type, fn) => document.addEventListener(type, fn, { capture: true, passive: true, signal: abort.signal });
  const at = event => performance.timeOrigin + event.timeStamp;
  const interactive = 'a,button,input,textarea,select,label,summary,[role],[tabindex],[contenteditable]';
  const boxOf = r => ({ x: r.x, y: r.y, width: r.width, height: r.height });
  // What the camera frames for an element: the control holding it, with the size of that control's text.
  const framed = element => {
    const target = element?.closest?.(interactive) || element;
    const r = target?.getBoundingClientRect?.(), size = target?.nodeType === Node.ELEMENT_NODE ? parseFloat(getComputedStyle(target).fontSize) : NaN;
    return { box: r ? boxOf(r) : null, ...(size > 0 && { fontSize: size }) };
  };
  const BUTTONS = { 0: 'left', 2: 'right' };
  const where = e => ({ x: e.clientX, y: e.clientY });
  // The tab capture never shows the pointer, so the page keeps its cursor and Render draws the shape it
  // asks for, as the browser would show it: `auto` is text over editable fields and selectable text,
  // otherwise default; an image cursor gives way to its fallback keyword.
  const deepest = (x, y) => {
    let element = document.elementFromPoint(x, y);
    for (let inner; element?.shadowRoot && (inner = element.shadowRoot.elementFromPoint(x, y)) && inner !== element;) element = inner;
    return element;
  };
  const overText = (element, x, y) => {
    const caret = document.caretPositionFromPoint?.(x, y), node = caret?.offsetNode;
    const parent = node?.nodeType === Node.TEXT_NODE && node.data.trim() && element.contains(node) && node.parentElement;
    if (!parent || parent.closest('button, select') || getComputedStyle(parent).userSelect === 'none') return false;
    const range = document.createRange();
    range.selectNodeContents(node);
    return [...range.getClientRects()].some(r => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom);
  };
  const shapeAt = (x, y) => {
    const element = deepest(x, y);
    if (!element) return 'default';
    const keyword = getComputedStyle(element).cursor.match(/([a-z-]+)\s*$/)?.[1] ?? 'auto';
    return keyword !== 'auto' ? keyword : textField(element) || overText(element, x, y) ? 'text' : 'default';
  };
  // Read after the page's own handlers have run, since they often set the cursor themselves. A move
  // carries the shape it found, since the pointer may have left this frame and come back to the same
  // one; other samples are sent only when the shape changed.
  let point = null, due = null, last = null;
  const later = fn => setTimeout(() => { try { fn(); } catch {} });
  const sampleShape = ms => {
    if (!point || due !== null) return;
    due = ms;
    later(() => {
      try {
        const shape = shapeAt(point.x, point.y);
        if (shape !== last) { last = shape; send({ kind: 'shape', ms: due, shape }); }
      } finally { due = null; }
    });
  };
  on('pointermove', e => {
    point = { x: e.clientX, y: e.clientY };
    const record = { kind: 'move', ms: at(e), ...where(e) };
    later(() => { record.shape = last = shapeAt(record.x, record.y); });
    later(() => send(record));
  });
  // A drag's box: the smallest of the pressed element and those holding it that holds where the drag
  // ends, by their boxes as laid out at the press, so nothing the drag moves or replaces changes it; none
  // where the release lies outside them all, as outside this frame.
  const boxesUp = element => {
    const boxes = [];
    for (; element; element = parentOf(element)) boxes.push(boxOf(element.getBoundingClientRect()));
    return boxes;
  };
  const holding = (boxes, x, y) => boxes.find(b => x >= b.x && x <= b.x + b.width && y >= b.y && y <= b.y + b.height);
  let pressed = [];
  // Presses and releases are sent at once: a frame may be removed right after the click it took.
  on('pointerdown', e => {
    point = { x: e.clientX, y: e.clientY };
    pressed = boxesUp(e.composedPath()[0]);
    send(BUTTONS[e.button] ? { kind: 'down', ms: at(e), button: BUTTONS[e.button], ...where(e), ...framed(e.target) } : { kind: 'move', ms: at(e), ...where(e) });
    sampleShape(at(e));
  });
  on('pointerup', e => {
    point = { x: e.clientX, y: e.clientY };
    const box = holding(pressed, e.clientX, e.clientY);
    if (BUTTONS[e.button]) send({ kind: 'up', ms: at(e), button: BUTTONS[e.button], ...where(e), ...(box && { box }) });
    pressed = [];
    sampleShape(at(e));
  });
  // Each key with what Node needs to tell typing from a Shortcut (shortcuts.js); only Shortcuts reach the Timeline.
  const focused = () => { let element = document.activeElement; while (element?.shadowRoot?.activeElement) element = element.shadowRoot.activeElement; return element; };
  on('keydown', e => {
    const element = focused();
    const { key, code, ctrlKey, altKey, shiftKey, metaKey, repeat } = e;
    const field = Boolean(element && textField(element)), multiline = field && (element.isContentEditable || element.localName === 'textarea');
    send({ kind: 'key', ms: at(e), ...framed(element), key, code, ctrlKey, altKey, shiftKey, metaKey, repeat, field, multiline });
    sampleShape(at(e));
  });
  on('keyup', e => sampleShape(at(e)));
  on('scroll', e => sampleShape(at(e)));
  // Child iframes Node has linked to this document, measured each animation frame and sent on change.
  const ids = new WeakMap(), tracked = new Map();
  let nextId = 0, looping = false;
  const turned = element => {
    for (let node = element; node; node = node.parentElement ?? node.getRootNode().host) {
      const style = getComputedStyle(node);
      if (style.rotate !== 'none') return true;
      if (style.transform === 'none') continue;
      const m = new DOMMatrixReadOnly(style.transform);
      if (!m.is2D || m.b || m.c) return true;
    }
    return false;
  };
  const sampleFrames = () => {
    const rects = [];
    for (const [element, entry] of tracked) {
      if (!element.isConnected) { tracked.delete(element); continue; }
      const rect = contentOf(element), key = [rect.x, rect.y, rect.sx, rect.sy].map(v => v.toFixed(2)).join();
      if (key === entry.key) continue;
      entry.key = key;
      rects.push({ id: entry.id, ...rect, turned: turned(element) });
    }
    if (rects.length) send({ kind: 'frames', ms: performance.timeOrigin + performance.now(), rects });
  };
  // The elements each mask follows (by Node's `watch` id), measured each animation frame and sent on
  // change: a box per element, or for a passage, each match in it with its line boxes, each with the
  // region that clips it, its `clip`, such as a list that scrolls. An element removed from the page
  // keeps its last boxes until Node watches what replaced it.
  const watches = new Map(), texts = new WeakMap();
  const parentOf = e => e.assignedSlot ?? e.parentElement ?? e.getRootNode().host ?? null;
  // The nearest ancestor that clips `e` if it clips at all, null at the page. One that does not place an
  // absolute element lets it out, as everything does a fixed one and what is in the top layer.
  const clipperOf = e => {
    const { position } = getComputedStyle(e);
    if (position === 'fixed' || e.matches(':modal, :popover-open')) return null;
    let up = parentOf(e);
    if (position === 'absolute') while (up && getComputedStyle(up).position === 'static') up = parentOf(up);
    return up === document.body || up === document.documentElement ? null : up;
  };
  // The part of the window that what `e` holds shows in, through `e` and each ancestor that clips it, such
  // as a list that scrolls; null where only the page's own window does. Of one scrolled out of another it
  // is the edge of that, with no width or height. `clips` keeps what each clips this frame.
  const clipThrough = (e, clips) => {
    if (!e) return window === window.top ? null : { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
    if (clips.has(e)) return clips.get(e);
    const around = clipThrough(clipperOf(e), clips), style = getComputedStyle(e), boxed = !/^(inline|contents)$/.test(style.display);
    const across = boxed && style.overflowX !== 'visible', down = boxed && style.overflowY !== 'visible';
    let region = around;
    if (across || down) {
      const { left, top, right, bottom } = around ?? { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
      const rect = e.getBoundingClientRect(), clamp = (v, from, to) => Math.min(to, Math.max(from, v));
      region = { left: across ? clamp(rect.left, left, right) : left, right: across ? clamp(rect.right, left, right) : right, top: down ? clamp(rect.top, top, bottom) : top, bottom: down ? clamp(rect.bottom, top, bottom) : bottom };
    }
    clips.set(e, region);
    return region;
  };
  // `box` with the region that clips what `holders` hold: around each one's, and none where one has none.
  const clippedBy = ({ x, y, width, height }, holders, clips) => {
    const regions = holders.map(e => clipThrough(e, clips));
    if (regions.includes(null)) return { x, y, width, height };
    const left = Math.min(...regions.map(r => r.left)), top = Math.min(...regions.map(r => r.top));
    return { x, y, width, height, clip: { x: left, y: top, width: Math.max(...regions.map(r => r.right)) - left, height: Math.max(...regions.map(r => r.bottom)) - top } };
  };
  const sampleBoxes = () => {
    const clips = new Map();
    for (const [id, entry] of watches) {
      const boxes = [];
      for (const element of entry.elements) {
        if (!element.isConnected) { if (entry.last.has(element)) boxes.push(...entry.last.get(element)); continue; }
        if (!element.getClientRects().length) { entry.last.delete(element); continue; }
        const own = entry.pattern
          ? passageLines(element, entry.pattern, texts).map(lines => lines.map(line => clippedBy(line, line.holders, clips)))
          : [clippedBy(element.getBoundingClientRect(), [clipperOf(element)], clips)];
        entry.last.set(element, own); boxes.push(...own);
      }
      const key = JSON.stringify(boxes, (_, v) => typeof v === 'number' ? v.toFixed(2) : v);
      if (key === entry.key) continue;
      entry.key = key;
      send({ kind: 'box', ms: performance.timeOrigin + performance.now(), watch: id, boxes });
    }
  };
  const loop = () => {
    if (abort.signal.aborted || (!tracked.size && !watches.size)) { looping = false; return; }
    try { sampleFrames(); sampleBoxes(); } finally { requestAnimationFrame(loop); }
  };
  const run = () => { if (!looping) { looping = true; requestAnimationFrame(loop); } };
  const track = element => {
    if (!(element instanceof Element)) return null;
    let id = ids.get(element);
    if (id === undefined) ids.set(element, id = nextId++);
    if (!tracked.has(element)) tracked.set(element, { id, key: null });
    sampleFrames();
    run();
    return id;
  };
  /**
   * Follows the elements a mask's locator matches now, replacing those it matched before, or with
   * `text` (a string, or a RegExp as { regexp, flags }), the passage it matches in each of them.
   */
  const watch = (id, elements, text) => {
    const entry = watches.get(id) ?? { elements: [], last: new Map(), key: null, pattern: passagePattern(text) };
    entry.elements = elements;
    for (const element of entry.last.keys()) if (!elements.includes(element)) entry.last.delete(element);
    watches.set(id, entry);
    sampleBoxes();
    run();
    return true;
  };
  // What takes over the page, a Dialog: a modal in the top layer, or a dialog marked aria-modal; and the
  // menus and lists that open beside a press. Each is sent once it shows and has settled, boxed as it then
  // is, and a Dialog again as it closes. A menu showing when no press opened it, as one showing all
  // along, is never one. Looked for each animation frame for a second after the page changes or a press,
  // and while one is open, so a page that sits still costs nothing.
  const DIALOG = 'dialog:modal, [role=dialog][aria-modal=true], [role=alertdialog][aria-modal=true]', MENU = '[role=menu], [role=listbox]';
  // A menu opens beside a press within OPENS_AFTER_PRESS_MS of it; a box has settled once it holds still
  // SETTLED_FRAMES frames with no animation on it or what holds it, or once SETTLE_MAX_MS have passed.
  const OPENS_AFTER_PRESS_MS = 1000, SETTLED_FRAMES = 3, SETTLE_MAX_MS = 2000, LOOK_MS = 1000;
  const opened = new Map();
  let openings = 0, lastPress = -Infinity, lookUntil = 0, looking = false;
  const now = () => performance.timeOrigin + performance.now();
  const showing = e => {
    if (!e.isConnected || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
    const r = e.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const animating = e => document.getAnimations().some(a => a.playState === 'running' && a.effect?.target?.contains?.(e));
  // Whether what `entry` waits on has settled: its `layout`, a string of its boxes to the half pixel, held
  // still SETTLED_FRAMES frames while `moving()` is false, or SETTLE_MAX_MS have passed since `entry.since`.
  const layoutOf = boxes => boxes.map(b => [b.x, b.y, b.width, b.height].map(v => Math.round(v * 2) / 2).join()).join(';');
  const settles = (entry, layout, ms, moving) => {
    entry.still = layout === entry.layout ? entry.still + 1 : 0;
    entry.layout = layout;
    return (entry.still >= SETTLED_FRAMES && !moving()) || ms - entry.since > SETTLE_MAX_MS;
  };
  const OPENS = `${DIALOG}, ${MENU}`;
  const lookForOpenings = () => {
    const ms = now();
    for (const e of document.querySelectorAll(OPENS)) {
      if (opened.has(e) || !showing(e)) continue;
      const kind = e.matches(DIALOG) ? 'dialog' : ms - lastPress <= OPENS_AFTER_PRESS_MS ? 'menu' : null, id = openings++;
      opened.set(e, { kind, id, since: ms, layout: null, still: 0, sent: false });
      // The Director waits for a Dialog coming in to settle before the next action the camera follows.
      if (kind === 'dialog') send({ kind: 'dialogSeen', ms, id });
    }
    for (const [e, entry] of opened) {
      if (!showing(e) || (entry.kind === 'dialog' && !e.matches(DIALOG))) {
        if (entry.kind === 'dialog') send({ kind: 'dialogEnd', ms, id: entry.id });
        opened.delete(e);
        continue;
      }
      if (entry.sent || !entry.kind) continue;
      const box = boxOf(e.getBoundingClientRect());
      if (settles(entry, layoutOf([box]), ms, () => animating(e))) { entry.sent = true; send({ kind: entry.kind, ms, id: entry.id, box }); }
    }
  };
  const lookLoop = () => {
    if (abort.signal.aborted || (now() > lookUntil && ![...opened.values()].some(entry => entry.kind))) { looking = false; return; }
    try { lookForOpenings(); } finally { requestAnimationFrame(lookLoop); }
  };
  const look = () => { lookUntil = now() + LOOK_MS; if (!looking) { looking = true; requestAnimationFrame(lookLoop); } };
  // What an action changed: for CHANGE_WATCH_MS after each press, key and drop, the elements the page
  // adds, or whose attributes or text it changes, are gathered, and once their boxes have settled (as a
  // Dialog's, and with no button held) they are sent, each clipped to the frame, with the time of the
  // action they followed (`after`); Node merges them into the boxes covering them (changeEvents). A later
  // action takes what changes after it. Left out: the control acted on and what it holds, which the camera
  // already has; a Dialog or menu the action opened, and what it holds; what a Mask follows; what no
  // longer shows; and what the page changes on its own. That is what it changes as it handles the pointer
  // moving with no button held, as a tooltip or something that follows the pointer, and what it changed
  // CHURN_CHANGES times on its own in the CHANGE_CHURN_MS before the action, as a clock, which changes
  // whatever the action does. What the page only removes is no change. A navigation within the top
  // document, as a router changing pages makes (as tab-capture.js notes `sameDocument` ones), ends the
  // watch: what it changes is the page changing whole.
  const CHANGE_WATCH_MS = 10000, CHANGE_CHURN_MS = 3000, CHURN_CHANGES = 2;
  // What counts as the element acted on: the control holding it, never a region holding much else.
  const CONTROL = 'a,button,input,textarea,select,label,summary,[contenteditable],[role=button],[role=link],[role=checkbox],[role=radio],[role=switch],[role=tab],[role=menuitem],[role=option],[role=combobox],[role=textbox],[role=slider]';
  const MODIFIER_KEYS = new Set(['Shift', 'Control', 'Alt', 'AltGraph', 'Meta', 'CapsLock', 'Fn']);
  // The last few times each element changed on its own, and each action watched, latest last.
  const ownChanges = new WeakMap(), actions = [];
  // `held`: the action of the press held down; `hovering`: while the page handles the pointer moving.
  let held = null, dragging = false, hovering = false, changing = false;
  const watchFrom = (ms, element) => {
    for (let i = actions.length - 1; i >= 0; i--) if (!actions[i].changed.size && actions[i] !== held) actions.splice(i, 1);
    const action = { after: ms, until: ms + CHANGE_WATCH_MS, acted: element?.closest?.(CONTROL) ?? null, churn: new WeakSet(), changed: new Set(), since: 0, layout: null, still: 0 };
    actions.push(action);
    return action;
  };
  // A press ending, as a drop does, keeps watching the action it began, and what it changed settles from then.
  const released = ms => {
    const action = held;
    held = null; dragging = false;
    if (!action) return;
    action.until = Math.max(action.until, ms + CHANGE_WATCH_MS);
    if (action.changed.size) Object.assign(action, { since: now(), layout: null, still: 0 });
  };
  const changedOnItsOwn = (target, ms) => ownChanges.set(target, [...(ownChanges.get(target) ?? []).slice(-3), ms]);
  const noteChanges = records => {
    const ms = now(), action = actions.at(-1), live = !hovering && action && ms <= action.until;
    for (const record of records) {
      const target = record.target.nodeType === Node.ELEMENT_NODE ? record.target : record.target.parentElement;
      if (!target) continue;
      if (!live || action.churn.has(target)) { changedOnItsOwn(target, ms); continue; }
      if ((ownChanges.get(target) ?? []).filter(t => t >= action.after - CHANGE_CHURN_MS && t < action.after).length >= CHURN_CHANGES) {
        action.churn.add(target);
        changedOnItsOwn(target, ms);
        continue;
      }
      const elements = record.type === 'childList' ? [...record.addedNodes].map(node => node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement) : [target];
      for (const element of elements) if (element) action.changed.add(element);
      if (action.changed.size && !action.since) action.since = ms;
    }
    if (live && action.changed.size && !changing) { changing = true; requestAnimationFrame(changeLoop); }
  };
  // Whether a Dialog or menu `e` showed with `action` or after it, rather than being open before it.
  const openedBy = (e, action) => !(opened.get(e)?.since < action.after);
  const isChange = (e, action, masked) => {
    if (!showing(e) || (action.acted && action.acted.contains(e))) return false;
    const around = e.closest(OPENS);
    if (around && openedBy(around, action)) return false;
    if ([...e.querySelectorAll(OPENS)].some(inner => showing(inner) && openedBy(inner, action))) return false;
    for (let up = e; up; up = parentOf(up)) if (masked.has(up)) return false;
    return true;
  };
  // `box` clipped to the frame's window, or none where it lies outside it.
  const inWindow = ({ x, y, width, height }) => {
    const left = Math.max(0, x), top = Math.max(0, y), right = Math.min(innerWidth, x + width), bottom = Math.min(innerHeight, y + height);
    return right > left && bottom > top ? [{ x: left, y: top, width: right - left, height: bottom - top }] : [];
  };
  const settleChanges = (action, ms) => {
    if (!action.changed.size || held) return;
    const present = [...action.changed].filter(e => e.isConnected), boxes = present.map(e => boxOf(e.getBoundingClientRect()));
    const moving = () => {
      const targets = document.getAnimations().filter(a => a.playState === 'running' && a.effect?.target).map(a => a.effect.target);
      return present.some(e => targets.some(target => target.contains?.(e) || e.contains(target)));
    };
    if (!settles(action, layoutOf(boxes), ms, moving)) return;
    const masked = new Set([...watches.values()].flatMap(entry => entry.elements));
    const changed = present.flatMap((e, i) => isChange(e, action, masked) ? inWindow(boxes[i]) : []);
    Object.assign(action, { since: 0, layout: null, still: 0 });
    action.changed.clear();
    if (changed.length) send({ kind: 'change', ms, after: action.after, boxes: changed });
  };
  const changeLoop = () => {
    if (abort.signal.aborted) { changing = false; return; }
    try {
      const ms = now();
      for (const action of actions) settleChanges(action, ms);
    } finally {
      if (actions.some(action => action.changed.size)) requestAnimationFrame(changeLoop); else changing = false;
    }
  };
  // Text changing alone opens no Dialog or menu, so it does not look for one.
  const changes = new MutationObserver(records => { if (records.some(record => record.type !== 'characterData')) look(); noteChanges(records); });
  changes.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  abort.signal.addEventListener('abort', () => { changes.disconnect(); opened.clear(); actions.length = 0; });
  // What the page does as it handles the pointer moving, or coming over another element as the page
  // moves under it, with no button held, in the same task, is the hover's. The boundary events come first.
  const hover = e => { if (!e.buttons) { hovering = true; setTimeout(() => { hovering = false; }); } };
  for (const type of ['pointerout', 'pointerover', 'pointermove']) on(type, hover);
  // A menu may open as a button goes down, as a context menu does, or as it comes up.
  on('pointerdown', e => { lastPress = now(); look(); hovering = false; if (BUTTONS[e.button]) held = watchFrom(at(e), e.target); });
  on('pointerup', e => { lastPress = now(); look(); released(at(e)); });
  // A drag the page handles itself cancels the pointer as it starts, and ends with its drop.
  on('dragstart', () => { dragging = true; });
  on('pointercancel', e => { if (!dragging) released(at(e)); });
  on('drop', e => released(at(e)));
  on('dragend', e => released(at(e)));
  // A modifier on its own acts on nothing, and a key repeating goes on with the action it began.
  on('keydown', e => {
    look();
    hovering = false;
    if (MODIFIER_KEYS.has(e.key)) return;
    if (e.repeat) { const last = actions.at(-1); if (last) last.until = Math.max(last.until, at(e) + CHANGE_WATCH_MS); return; }
    watchFrom(at(e), focused());
  });
  if (window === window.top) window.navigation?.addEventListener('currententrychange', event => {
    if (event.navigationType === 'replace') return;
    for (const action of actions) { action.until = 0; action.changed.clear(); }
  }, { signal: abort.signal });
  on('toggle', look);
  look();
  // The box a drag from `from` to `to` will hold, as the release will note it, for the Director to pace by.
  const willHold = (from, to) => holding(boxesUp(deepest(from.x, from.y)), to.x, to.y) ?? null;
  window.__cuetakeProbe = { track, watch, willHold, dispose() { abort.abort(); } };
  // Announced at once, so Node links this frame before any input reaches it.
  send({ kind: 'hello' });
}

/** Whether an element takes typed text: an enabled text input or textarea, or editable content. It runs in the page. */
export function textField(element) {
  return element.isContentEditable
    || element.matches('textarea:not(:disabled), input:not(:disabled):not([type=button],[type=submit],[type=reset],[type=checkbox],[type=radio],[type=range],[type=color],[type=file],[type=image])');
}

/**
 * The global RegExp a mask's passage matches with: a string in the same case, its runs of whitespace
 * as one space, or a RegExp as { regexp, flags }; null for a whole element. It runs in the page.
 */
export function passagePattern(text) {
  if (text === undefined || text === null) return null;
  if (typeof text === 'string') return new RegExp(text.replace(/\s+/g, ' ').replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g');
  return new RegExp(text.regexp, `${text.flags.replace(/[gy]/g, '')}g`);
}

/**
 * Where each match of `pattern` (a global RegExp) shows in `element`'s rendered text, as [[{ x, y,
 * width, height, holders }, ...], ...]: per match, a box per line it covers, in reading order, and the
 * elements that hold its text there. The text is read as a person reads it: across inline elements,
 * runs of whitespace as one space, and a space between blocks and at a line break; text that does not
 * show is left out, and found from the moment it shows, however the page reveals it: a details
 * opening, a class or a style. `cache`, a WeakMap, keeps an element's text while its content and the
 * text nodes that show stay the same. It runs in the page.
 */
export function passageLines(element, pattern, cache) {
  // The text nodes that show now, each parent asked once.
  const shown = [], showing = new Map(), texts = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  for (let node = texts.nextNode(); node; node = texts.nextNode()) {
    const parent = node.parentElement;
    if (!showing.has(parent)) showing.set(parent, parent.checkVisibility());
    if (showing.get(parent)) shown.push(node);
  }
  let read = cache.get(element);
  if (read?.content !== element.textContent || read.nodes.length !== shown.length || read.nodes.some((node, i) => node !== shown[i])) {
    // Each character of the text with where it starts in the page, [node, offset, length]; a space
    // added between blocks takes no character of the page.
    const chars = [], at = [], nodes = [];
    const blockOf = node => {
      for (let e = node.parentElement; e && e !== element; e = e.parentElement) { const { display } = getComputedStyle(e); if (!display.startsWith('inline') && display !== 'contents') return e; }
      return element;
    };
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    let block = null, last = null, gap = false, space = true;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.nodeType !== Node.TEXT_NODE) { if (node.localName === 'br') gap = true; continue; }
      if (!showing.get(node.parentElement)) continue;
      const own = blockOf(node);
      if (last && (gap || own !== block) && !space) { chars.push(' '); at.push([last, last.length, 0]); space = true; }
      block = own; last = node; gap = false; nodes.push(node);
      for (let i = 0; i < node.data.length; i++) {
        const white = /\s/.test(node.data[i]);
        if (white && space) continue;
        chars.push(white ? ' ' : node.data[i]); at.push([node, i, 1]); space = white;
      }
    }
    cache.set(element, read = { content: element.textContent, nodes, text: chars.join(''), at });
  }
  const matches = [];
  pattern.lastIndex = 0;
  for (let match; (match = pattern.exec(read.text));) {
    if (!match[0]) { pattern.lastIndex++; continue; }
    const [startNode, startOffset] = read.at[match.index], [endNode, endOffset, endLength] = read.at[match.index + match[0].length - 1];
    // Each text node's part on its own, so an element inside the match adds no box of its own.
    const rects = [];
    for (const node of read.nodes.slice(read.nodes.indexOf(startNode), read.nodes.indexOf(endNode) + 1)) {
      const range = document.createRange();
      range.setStart(node, node === startNode ? startOffset : 0);
      range.setEnd(node, node === endNode ? endOffset + endLength : node.length);
      rects.push(...[...range.getClientRects()].filter(r => r.width > 0 && r.height > 0).map(({ left, top, right, bottom, height }) => ({ left, top, right, bottom, height, holder: node.parentElement })));
    }
    // Fragments that share most of their height are on one line.
    const lines = [];
    for (const r of rects) {
      const line = lines.find(l => Math.min(r.bottom, l.bottom) - Math.max(r.top, l.top) >= Math.min(r.height, l.bottom - l.top) / 2);
      if (line) { line.holders.push(r.holder); Object.assign(line, { left: Math.min(line.left, r.left), top: Math.min(line.top, r.top), right: Math.max(line.right, r.right), bottom: Math.max(line.bottom, r.bottom) }); }
      else lines.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom, holders: [r.holder] });
    }
    if (lines.length) matches.push(lines.sort((a, b) => a.top - b.top || a.left - b.left).map(l => ({ x: l.left, y: l.top, width: l.right - l.left, height: l.bottom - l.top, holders: l.holders })));
  }
  return matches;
}

const collectors = new WeakMap(), script = `(${probe})(${contentOf}, ${textField}, ${passagePattern}, ${passageLines})`;

/**
 * The page's frames that hold a document now. One that has not loaded one yet, such as a lazy iframe
 * the page has not scrolled near, would keep an evaluate in it waiting until it does, which may be
 * never; the init script reaches it when it loads.
 */
const loadedFrames = page => page.frames().filter(frame => frame.url() !== '');

/**
 * Installs the probe in every frame of the page, now and in frames that load later, and starts
 * collecting what it sends. Calling it again on the same page starts the collection over.
 */
export async function installProbe(page) {
  let collector = collectors.get(page);
  if (!collector) {
    collector = { pending: new Set() };
    collectors.set(page, collector);
    await page.exposeBinding('__cuetakeRecord', ({ frame }, record) => {
      if (!record || typeof record !== 'object') return;
      collector.records.push({ ...record, frame: collector.idOf(frame) });
      collector.link(frame);
    });
    await page.addInitScript(script);
  }
  const ids = new WeakMap(), linked = new WeakSet(), records = [];
  let count = 0;
  const idOf = frame => { let id = ids.get(frame); if (id === undefined) ids.set(frame, id = count++); return id; };
  // A subframe is linked to its iframe element when its probe starts, so its parent starts measuring it;
  // a record that finds it unlinked tries again.
  const link = frame => {
    const parent = frame.parentFrame();
    if (!parent || linked.has(frame)) return;
    linked.add(frame);
    const linking = (async () => {
      const element = await frame.frameElement();
      const id = await element.evaluate(e => window.__cuetakeProbe?.track(e) ?? null);
      // The parent's probe may not be running yet; the frame's next record tries again.
      if (id === null) { linked.delete(frame); return; }
      records.push({ kind: 'link', frame: idOf(frame), parent: idOf(parent), element: id });
      link(parent);
    })().catch(() => linked.delete(frame));
    collector.pending.add(linking);
    linking.finally(() => collector.pending.delete(linking));
  };
  records.push({ kind: 'top', frame: idOf(page.mainFrame()) });
  Object.assign(collector, { idOf, link, records });
  // Parents first (frames() lists them in tree order), so each child finds its parent's probe to link to.
  for (const frame of loadedFrames(page)) await frame.evaluate(script).catch(() => {});
}

/** The entry of `list`, sorted by `ms`, last at or before `ms`, or its first. */
function latest(list, ms) {
  let low = 0, high = list.length - 1, found = 0;
  while (low <= high) { const mid = (low + high) >> 1; if (list[mid].ms <= ms) { found = mid; low = mid + 1; } else high = mid - 1; }
  return list[found];
}

/**
 * Places the probe's records from every frame in top-level CSS pixels. A subframe's point goes up
 * through each iframe holding it, by where that iframe's content started and how it was scaled at the
 * moment (the parent's last measure before it, or its first). Each frame's cursor shape counts only
 * while the pointer is over it. A masked element's boxes (`box` records, by `watch` id), or each
 * match of a masked passage with its line boxes, are placed the same way, each with what clips it, and
 * again whenever an iframe holding it moves. Returns the records as the top frame alone would have made them, plus
 * the times of presses and keys inside a rotated, skewed or 3D-transformed iframe (`turned`) and in a
 * frame that could not be placed (`unplaced`).
 */
export function placeRecords(records) {
  const top = new Set(), links = new Map(), measures = new Map();
  for (const r of records) {
    if (r.kind === 'top') top.add(r.frame);
    if (r.kind === 'link') links.set(r.frame, r);
    if (r.kind === 'frames') for (const rect of r.rects) {
      const key = `${r.frame}:${rect.id}`;
      if (!measures.has(key)) measures.set(key, []);
      measures.get(key).push({ ms: r.ms, ...rect });
    }
  }
  for (const list of measures.values()) list.sort((a, b) => a.ms - b.ms);
  // The map from a frame's coordinates to the top level at `ms`: an offset and a scale.
  const toTop = (frame, ms) => {
    let map = { x: 0, y: 0, sx: 1, sy: 1, turned: false };
    for (let f = frame, depth = 0; !top.has(f); depth++) {
      const link = links.get(f), list = link && measures.get(`${link.parent}:${link.element}`);
      if (!list?.length || depth > 32) return null;
      const m = latest(list, ms);
      map = { x: m.x + map.x * m.sx, y: m.y + map.y * m.sy, sx: map.sx * m.sx, sy: map.sy * m.sy, turned: map.turned || m.turned };
      f = link.parent;
    }
    return map;
  };
  // When each frame's place in the top level can change: each measure of an iframe holding it.
  const movesOf = frame => {
    const times = [];
    for (let f = frame, depth = 0; !top.has(f) && depth <= 32; depth++) {
      const link = links.get(f);
      if (!link) break;
      times.push(...(measures.get(`${link.parent}:${link.element}`) ?? []).map(m => m.ms));
      f = link.parent;
    }
    return times;
  };
  const placed = { pointer: [], downs: [], ups: [], keys: [], shapes: [], boxes: [], seen: [], openings: [], closings: [], changes: [] }, turned = [], unplaced = [];
  // A masked element's boxes are placed when they change and whenever an iframe holding them moves.
  const watched = new Map();
  for (const r of records) if (r.kind === 'box' && typeof r.ms === 'number') { if (!watched.has(r.watch)) watched.set(r.watch, []); watched.get(r.watch).push(r); }
  for (const [watch, list] of watched) {
    list.sort((a, b) => a.ms - b.ms);
    const times = [...new Set([...list.map(r => r.ms), ...list.flatMap(r => movesOf(r.frame))])].filter(ms => ms >= list[0].ms).sort((a, b) => a - b);
    let last = null;
    for (const ms of times) {
      const r = latest(list, ms), map = toTop(r.frame, ms);
      if (!map) continue;
      const inTop = b => [map.x + b.x * map.sx, map.y + b.y * map.sy, b.width * map.sx, b.height * map.sy];
      const place = ({ clip, ...b }) => [...inTop(b), ...(clip ? inTop(clip) : [])];
      const boxes = r.boxes.map(b => isPassageMatch(b) ? b.map(place) : place(b)), key = JSON.stringify(boxes);
      if (key !== last) placed.boxes.push({ ms, watch, boxes });
      last = key;
    }
  }
  placed.boxes.sort((a, b) => a.ms - b.ms);
  let over = null;
  for (const r of records.filter(r => typeof r.ms === 'number' && r.kind !== 'frames' && r.kind !== 'box').toSorted((a, b) => a.ms - b.ms)) {
    if (r.kind === 'move') over = r.frame;
    if (r.shape) {
      if (r.frame === over && r.shape !== placed.shapes.at(-1)?.[1]) placed.shapes.push([r.ms, r.shape]);
      if (r.kind === 'shape') continue;
    }
    const map = toTop(r.frame, r.ms), pressed = r.kind === 'down' || r.kind === 'key';
    if (!map) { if (pressed) unplaced.push(r.ms); continue; }
    if (map.turned && pressed) turned.push(r.ms);
    const box = b => b && { x: map.x + b.x * map.sx, y: map.y + b.y * map.sy, width: b.width * map.sx, height: b.height * map.sy };
    // Text grows and shrinks with its frame's height.
    const text = typeof r.fontSize === 'number' ? { fontSize: r.fontSize * map.sy } : {};
    if (r.kind === 'key') { const { kind, frame, ms, box: own, fontSize, ...key } = r; placed.keys.push({ ms, box: box(own), ...key, ...text }); continue; }
    if (r.kind === 'dialog' || r.kind === 'menu') { placed.openings.push({ ms: r.ms, kind: r.kind, id: `${r.frame}:${r.id}`, box: box(r.box) }); continue; }
    if (r.kind === 'dialogEnd') { placed.closings.push({ ms: r.ms, id: `${r.frame}:${r.id}` }); continue; }
    if (r.kind === 'dialogSeen') { placed.seen.push({ ms: r.ms, id: `${r.frame}:${r.id}` }); continue; }
    if (r.kind === 'change') { placed.changes.push({ ms: r.ms, after: r.after, boxes: r.boxes.map(box) }); continue; }
    const x = map.x + r.x * map.sx, y = map.y + r.y * map.sy;
    over = r.frame;
    if (r.kind === 'move' || r.kind === 'down') placed.pointer.push([r.ms, x, y]);
    if (r.kind === 'down') placed.downs.push({ ms: r.ms, button: r.button, x, y, box: box(r.box), ...text });
    if (r.kind === 'up') placed.ups.push({ ms: r.ms, button: r.button, x, y, box: box(r.box) });
  }
  return { ...placed, turned, unplaced };
}

const CLICK_SLOP = 6; // CSS px a press may travel and still count as a click

/**
 * The Dialogs and menus the probe saw open (placeRecords `openings` and `closings`) from `startedAtMs`,
 * as the Timeline's `dialog` events, `{ type, t, end, box }` from when it showed, boxed once it settled,
 * with `end` once it closed, and its `menu`
 * events, `{ type, t, box }`, timed by `t` (epoch ms to seconds of the Take).
 */
function openedEvents({ seen, openings, closings }, t, startedAtMs) {
  return openings.filter(opening => opening.ms >= startedAtMs).map(opening => {
    if (opening.kind === 'menu') return { type: 'menu', t: t(opening.ms), box: opening.box };
    const shown = seen.find(first => first.id === opening.id)?.ms ?? opening.ms;
    const closed = closings.find(closing => closing.id === opening.id && closing.ms >= opening.ms);
    return { type: 'dialog', t: t(shown), ...(closed && { end: t(closed.ms) }), box: opening.box };
  });
}

/** The kinds of event a change can follow. */
const ACTIONS = new Set(['click', 'drag', 'type', 'shortcut']);

const overlap = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/**
 * What the probe saw actions change (placeRecords `changes`) from `startedAtMs`, as the Timeline's
 * `change` events, `{ type, t, box, after }`, timed by `t` (epoch ms to seconds of the Take) once settled:
 * each a box covering what changed together in `view`, the Tab's viewport (changedBoxes), and `after` the
 * `t` of the click, drag, typing or Shortcut among `events` it followed: the one pressed then, else the
 * typing under way then, else the last before it. What changed again after the same action, overlapping, as results drawn again for each
 * key typed, is only its latest. Changes settled after `finishedAtMs`, when the Scenario finished, are left
 * out: the Take ends before they could be seen, and CueTake's own poster screenshot changes the page then.
 */
function changeEvents(changes, events, t, { startedAtMs, finishedAtMs, view }) {
  const actions = events.filter(event => ACTIONS.has(event.type)).sort((a, b) => a.t - b.t);
  const actionAt = after => actions.find(event => event.t === after)
    ?? actions.find(event => event.t <= after && after <= (event.end ?? event.t)) ?? actions.findLast(event => event.t <= after);
  const found = [];
  for (const change of changes.filter(change => change.after >= startedAtMs && change.ms <= finishedAtMs).sort((a, b) => a.ms - b.ms)) {
    const after = actionAt(t(change.after))?.t ?? t(change.after);
    for (const box of changedBoxes(change.boxes, view)) {
      for (let i = found.length - 1; i >= 0; i--) if (found[i].after === after && overlap(found[i].box, box)) found.splice(i, 1);
      found.push({ type: 'change', t: t(change.ms), box, after });
    }
  }
  return found;
}

/** The records that place a Dialog or a menu: what links each frame to its parent and where each iframe sat, and the openings and closings themselves. */
const PLACES_OPENINGS = new Set(['top', 'link', 'frames', 'dialog', 'dialogSeen', 'dialogEnd', 'menu']);

/**
 * The Dialogs and menus the page's probe has sent so far, as collectTimeline will hold them (openedEvents),
 * in seconds since `startedAtMs`, and each Dialog still coming in, `{ type: 'dialog', t, settling: true }`:
 * what the Director paces the camera by while Capture runs.
 */
export function openedSoFar(page, startedAtMs) {
  const collector = collectors.get(page);
  if (!collector?.records) return [];
  const t = ms => Math.round(ms - startedAtMs) / 1000, raw = placeRecords(collector.records.filter(record => PLACES_OPENINGS.has(record.kind)));
  const settling = raw.seen.filter(seen => seen.ms >= startedAtMs && !raw.openings.some(o => o.id === seen.id) && !raw.closings.some(c => c.id === seen.id));
  return [...openedEvents(raw, t, startedAtMs), ...settling.map(seen => ({ type: 'dialog', t: t(seen.ms), settling: true }))];
}

/**
 * Rebases probe records to seconds since capture start and derives clicks and drags (from press to
 * release, a drag with the `box` of the smallest element holding both its ends where the probe found
 * one; a right click is marked `button: 'right'`), typing, each with the size of the text where it
 * started (`fontSize`, CSS px), Shortcuts with their keys, and the
 * cursor shapes: each change as [t, keyword], starting with the one shown when Capture began.
 * `turned` lists when a press or key landed in a rotated, skewed or 3D-transformed iframe, placed as
 * if it were only scaled, and `unplaced` when one landed in a frame that could not be placed at all.
 * `watched` lists the boxes of each element a mask follows, by its `watch` id: one box per element the
 * locator matched, or for a passage, each match with its line boxes in reading order. Each Dialog the
 * page showed is a `dialog` event from when it settled until it closed, and each menu or list a press
 * opened beside it a `menu` event (openedEvents). What each click, drag, typing and Shortcut changed on
 * the page is a `change` event per box, once settled, until `finishedAtMs`, when the Scenario finished
 * (changeEvents).
 */
export async function collectTimeline(page, startedAtMs, finishedAtMs = Infinity) {
  const collector = collectors.get(page);
  if (!collector) throw new Error('The Timeline probe was never installed on this page');
  // Records a frame sent before this call arrive before its answer to an evaluate.
  await Promise.all(loadedFrames(page).map(frame => frame.evaluate(() => 0).catch(() => {})));
  while (collector.pending.size) await Promise.all(collector.pending);
  const raw = placeRecords(collector.records);
  const t = ms => Math.round(ms - startedAtMs) / 1000;
  const pointer = raw.pointer.filter(([ms]) => ms >= startedAtMs).map(([ms, x, y]) => [t(ms), x, y]);
  const events = [];
  for (const down of raw.downs.filter(d => d.ms >= startedAtMs)) {
    const up = raw.ups.find(u => u.ms >= down.ms && u.button === down.button);
    // Only the left button drags; a right click opens a context menu wherever it is released.
    const moved = down.button === 'left' && up && Math.hypot(up.x - down.x, up.y - down.y) > CLICK_SLOP;
    const text = down.fontSize === undefined ? {} : { fontSize: down.fontSize };
    events.push(moved
      ? { type: 'drag', t: t(down.ms), end: t(up.ms), from: { x: down.x, y: down.y }, to: { x: up.x, y: up.y }, ...(up.box && { box: up.box }), ...text }
      : { type: 'click', t: t(down.ms), end: t(up?.ms ?? down.ms), x: down.x, y: down.y, box: down.box, ...text, ...(down.button === 'right' && { button: 'right' }) });
  }
  // Consecutive keys typed into the same field within a second form one typing burst, which the camera
  // follows. A Shortcut is no typing: it acts, often by opening something other than the element it was pressed on.
  const keys = raw.keys.filter(k => k.ms >= startedAtMs), typing = [];
  for (const key of keys) {
    const shown = shortcutKeys(key);
    if (shown) events.push({ type: 'shortcut', t: t(key.ms), keys: shown });
    if (!typesIn(key)) continue;
    const last = typing.at(-1);
    if (last && t(key.ms) - last.end <= 1 && JSON.stringify(last.box) === JSON.stringify(key.box)) last.end = t(key.ms);
    else typing.push({ type: 'type', t: t(key.ms), end: t(key.ms), box: key.box, ...(key.fontSize !== undefined && { fontSize: key.fontSize }) });
  }
  const view = page.viewportSize() ?? await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
  events.push(...typing, ...openedEvents(raw, t, startedAtMs));
  events.push(...changeEvents(raw.changes, events, t, { startedAtMs, finishedAtMs, view }));
  const before = raw.shapes.filter(([ms]) => ms < startedAtMs).at(-1);
  const shapes = [...(before ? [[0, before[1]]] : []), ...raw.shapes.filter(([ms]) => ms >= startedAtMs).map(([ms, shape]) => [t(ms), shape])];
  const times = list => [...new Set(list.filter(ms => ms >= startedAtMs).map(t))];
  // Each masked element's boxes (masks.js) as [t, ...boxes], or a passage's as [t, ...[...boxes]] with each
  // match's line boxes, held back to the start of Capture.
  const watched = new Map(), round = box => box.map(v => Math.round(v * 100) / 100);
  for (const { ms, watch, boxes } of raw.boxes) {
    if (!watched.has(watch)) watched.set(watch, []);
    watched.get(watch).push([Math.max(0, t(ms)), ...boxes.map(box => isPassageMatch(box) ? box.map(round) : round(box))]);
  }
  return {
    pointer, shapes, events: events.sort((a, b) => a.t - b.t), turned: times(raw.turned), unplaced: times(raw.unplaced),
    watched: [...watched].map(([id, boxes]) => ({ id, boxes })),
  };
}
