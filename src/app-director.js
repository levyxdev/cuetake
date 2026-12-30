import { ALIGNS, APPS, CORRECTION_PX, FINISH, clockOf, followMask, maskOptions, dragStrokes, options, pressPace } from './director.js';
import { hides } from './masks.js';
import { appLocators, containersOf, elementRef, isAppLocator, isPassage, isAppWindow, resolveAll, resolveNow, resolveOne, resolveWindow, windowOf } from './app-locators.js';
import { SEARCH_STEP, atEnd, passagePlace, placeOf, restSpots, rowsAway, scrollSteps, scrollsAlong, shownIn } from './app-scroll.js';
import { titleBarSpot, windowOpenings, windowsAt } from './desktop.js';
import { ease, landing, pauseMs, random, reach, scrollMs, typingDelays } from './motion.js';
import { DEFAULT_STYLE } from './edit.js';
import { cameraStage, layout } from './stage.js';
import { macKeys } from './mac-keys.js';
import { shortcutKeys } from './shortcuts.js';
import { withWebViews } from './web-views.js';

// The AX roles of an element that takes typing, where a key pressed alone is typing, not a Shortcut,
// unless it acts (shortcuts.js); in a text area, which takes more than one line, Enter is typing too.
const FIELDS = new Set(['AXTextField', 'AXTextArea', 'AXComboBox', 'AXSearchField']);
const isField = ({ role, subrole } = {}) => FIELDS.has(role) || FIELDS.has(subrole);
const fieldOf = element => ({ field: isField(element), multiline: element?.role === 'AXTextArea' || element?.subrole === 'AXTextArea' });
// Characters typed as their key, since a text field takes them as a key press, not as text.
const TYPED_AS_KEYS = { '\n': 'Enter', '\t': 'Tab' };
// How many times d.scroll turns toward a passage the App has not laid out before it searches for it instead.
const PASSAGE_TURNS = 3;
// How d.scroll's errors start when it finds no element to scroll to.
const FOUND_NOTHING = 'found nothing to scroll to';
// How long a window clicked into may take to come in front, and how often the Director looks.
const SWITCH_TIMEOUT_MS = 3000, SWITCH_POLL_MS = 50;
// How a text field in the Simulator selects all it holds: with its own keyboard on the screen, iOS leaves Meta+A undone.
const SELECT_ALL_ON_SCREEN = ['Meta+ArrowDown', 'Shift+Meta+ArrowUp'];
// How long a text field touched in the Simulator may take to get focus, its keyboard coming up for the first time.
const KEYBOARD_TIMEOUT_MS = 10_000;
/** How long the Director waits for the window an action lands in to show on the Desktop, in ms. */
const SHOW_TIMEOUT_MS = 2000;
// The widest a title bar's empty stretch counts as a target, in points: a person aims at a spot of it, not the whole bar.
const TITLE_BAR_AIM = 24;
const where = ({ x, y, width, height }) => `${Math.round(x)}, ${Math.round(y)}, ${Math.round(width)}×${Math.round(height)}`;
// Some Apps report stale frames for a moment after a scroll, so after each turn of the wheel the Director reads them this
// often until two reads in a row agree on something new, or for at most this long, when a turn that changed nothing fails.
const SETTLE_READ_MS = 50, SETTLE_MS = 1000;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// Whether an element or passage shows: it has a frame with a size.
const shows = found => found?.frame?.width > 0 && found.frame.height > 0;
// How a value a Scenario passed reads in a message: a locator as written, a string quoted.
const written = value => typeof value === 'string' ? `'${value}'` : String(value);
// Process taps, which record an App's Sound, came with macOS 14.2 (ADR 0015).
const NO_SOUND = 'has nothing to hear: this Mac records no Sound of Apps, since recording it needs macOS 14.2 or later; update macOS, or remove the call to record the picture alone';
// What the Director does on the Desktop and not on a phone's screen, where a finger touches one App, and what to do instead.
const UNTOUCHED = {
  hover: 'a finger rests on nothing without touching it; use d.move to bring the Cursor there',
  switchTo: 'one App fills the screen',
  scroll: "swipe instead: d.swipe({ x: 200, y: 700 }, { x: 200, y: 300 })",
  mask: 'the Simulator does not tell where an element moves; leave out what must not show',
  unmute: 'no Sound of the Simulator is recorded; add sound in the Film or the Narration',
  mute: 'no Sound of the Simulator is recorded',
};
// How long a finger takes to flick, and how it goes: gathering speed, for the App to go on moving once it lifts.
const SWIPE_MS = 260, flick = t => t ** 1.5;

/**
 * The Director of a Take of Apps (ADR 0009). It keeps time, says Lines, fast-forwards waits, adds
 * camera focus targets and marks where the Apps are heard (ADR 0015) as the page Director does, in Desktop points, and locates the App's elements by
 * Accessibility role and name (app-locators.js). It acts with real input at a human pace (motion.js):
 * it moves the real pointer at `fps`, presses, releases and posts keys through `helper`, whose
 * `request` also answers:
 *   { move: { x, y } }                       moves the pointer there, dragging while a button is down
 *   { down: { x, y, button } }               presses there, unless another app's window lies over the
 *                                            point, when it presses nothing and answers { covered: name },
 *                                            or nothing does, { nothing: true }
 *   { up: { x, y, button } }                 releases there
 *   { key: { keyCode, modifiers, down } }    presses or releases a key with modifiers held
 *   { text: char }                           types one character
 *   { focused: {} }                          the focused element's { ref, role, subrole }, ref null where none has focus
 *   { fontSize: { ref, location } }          the point size of the element's text, at its `location` character when
 *                                            given (UTF-16), or of its first static text: { size }, null where neither gives one
 *   { watch: { id, refs, passages } }        reads the frames of these elements, and the line boxes of these passages
 *                                            ({ ref, location, length }, a character range of a text element), at the
 *                                            capture rate, as the boxes of the masked element `id`, until watched again
 *   { titleBar: { ref } }                    samples the window's title bar along its middle, every 4 points of it on
 *                                            the Desktop: { y, samples: [[x, empty]] }, `empty` where nothing lies, no
 *                                            control, no title and no window over it; null when it has none
 *   { containers: { ref } }                  the containers that hold the element, outermost first: { ref, role, frame,
 *                                            vertical, horizontal }, each its scroll bar's value from 0 at the start to 1
 *                                            at the end, or null where it does not scroll that way; a list or table that
 *                                            numbers its rows also has `rows`, { index, first, last }: the index of the
 *                                            row that holds the element, and of the first and last rows it shows
 *   { containers: { within } }               the containers inside an element, such as a window, depth first, the same way
 *   { container: { ref } }                   one container, the same way, without `rows`: a search reads it alone as it settles
 *   { ancestors: { ref } }                   the elements that hold the element, innermost first, up to its window: { ref, role, frame }
 *   { hit: { points, axis } }                for each point, the innermost container that scrolls along `axis` ('x' or
 *                                            'y') a wheel there reaches: { ref }, null where none does, with `covered` or
 *                                            `nothing` as `down` answers them
 *   { wheel: { x, y, dx, dy } }              turns the wheel at the pointer, at x, y, scrolling by dx and dy points, down
 *                                            and right where positive, as a trackpad does with no gesture phase
 * `apps` are the Take's Apps, { name, bundle, path }, in order: the first's first window fills the Desktop.
 * Since the App draws no pointer of its own, the Director notes in `notes` everything Render draws:
 * the pointer path (`pointer`, as [seconds, x, y]) and the clicks, drags, typing and Shortcuts (`events`),
 * each element masked (`elements`, { id, tab, name }) with its mask (`masks`), and each scroll (`scrolls`, { t, end }), with those
 * that searched for their element (`searches`, { call, t, end }). The pointer starts
 * at the Desktop's top-left corner, where Capture puts it. `signal` aborts once the Scenario has run,
 * when masks stop following their locators. Each click and drag notes `setOff`, when the Cursor set off
 * for it, and `reached`, when it came to rest there: the Cursor's glide to what the camera moves for takes as long as the camera takes to come to
 * rest, as `edit` (the camera, frame and output the first Edit will hold) moves it over the Desktop of
 * `viewport` points, below the `chrome` Render draws above it, its height in points (render.js
 * chromeHeight), none by default (ADR 0019). With `touch`, the App runs in the Simulator (ADR 0026): the pointer is a finger, which touches
 * the device's screen, its points those of the Desktop, and swipes; what a finger or the Simulator cannot do says so (UNTOUCHED).
 */
export function createAppDirector({ startedAt, fps = 60, voiced = null, speed = 1, seed = 1, helper: desktop, apps = [], signal, switchTimeout = SWITCH_TIMEOUT_MS, edit = DEFAULT_STYLE, chrome = 0, viewport = null, touch = false }, notes) {
  const { elements = [], masks = [], scrolls = [], searches = [] } = notes;
  Object.assign(notes, { elements, masks, scrolls, searches });
  // The camera as Render will lay out the Final (stage.js cameraStage), with the chrome it draws; without a
  // viewport the Director paces nothing by the camera.
  const stage = viewport && cameraStage(layout(edit, viewport, chrome));
  const clock = clockOf({ startedAt, voiced, audible: APPS, edit, stage, timelineSoFar: () => windowsSoFar() }, notes, () => 0), { wait, time } = clock;
  // Every request goes through it, so a web view's containers scroll as any other's.
  const helper = withWebViews(desktop), locators = appLocators(helper, apps);
  // The helper records the Apps' Sound unless this macOS cannot (`ready.sound` false).
  const sound = helper.ready?.sound !== false;
  const rand = random(seed), pause = name => wait(pauseMs(name, speed, rand));
  // What the Director notes is rounded to the millisecond and to a hundredth of a point.
  const now = () => Math.round(time() * 1000) / 1000, round = v => Math.round(v * 100) / 100;
  let cursor = { x: 0, y: 0 };

  async function point(x, y) {
    notes.pointer.push([now(), round(x), round(y)]);
    await helper.request({ move: { x: round(x), y: round(y) } });
  }
  async function glide(to, { size, duration, drag, through } = {}) {
    clock.assertCursorShown();
    const path = reach(cursor, to, { size, duration, speed, drag, rand, through });
    const start = Date.now();
    for (let i = 1, t = 0; t < 1; i++) {
      await wait(start + i * 1000 / fps - Date.now());
      t = path.duration ? Math.min(1, (Date.now() - start) / path.duration) : 1;
      const { x, y } = path.at(t);
      await point(x, y);
    }
    cursor = { x: to.x, y: to.y };
  }
  // An action the camera follows first waits until the camera may take it after a Dialog (cameraFree): one
  // the Cursor glides to sets off once the camera is free (`ahead` 0), any other comes `lead` later.
  // `following` tells the glide inside whether the camera follows the action it is for.
  let following = false;
  async function act({ focus: follow = true }, action, { ahead } = {}) {
    if (follow !== false) await clock.cameraFree(ahead);
    const start = time(), was = following;
    following = follow !== false;
    try {
      const result = await action();
      if (follow !== false) clock.actionEnded();
      return result;
    } finally {
      following = was;
      if (follow === false) notes.wide.push({ start, end: time() });
    }
  }
  /**
   * The Timeline so far, as far as the camera needs it: the Desktop's, of `viewport` points, as one Tab, with
   * the Director's input, its scrolls, and the Dialogs and menus the Apps' windows showed (desktop.js
   * windowOpenings) as the helper last told them (`windowsShown`); null without a viewport.
   */
  let windowsShown = [];
  const timelineSoFar = () => viewport && ({
    viewport, tabs: [{ id: 0, opener: null, viewport }], windows: true,
    events: [...notes.events, ...scrolls.map(({ t, end }) => ({ type: 'scroll', t, end })), ...windowOpenings(windowsShown, notes.events, time())].map(event => ({ ...event, tab: 0 })),
  });
  /** The Timeline so far with the windows the helper shows now. */
  async function windowsSoFar() {
    if (!viewport) return null;
    windowsShown = await helper.request({ windowsSoFar: {} }) ?? windowsShown;
    return timelineSoFar();
  }
  const { glideMs, setOff: settingOff, cameraIn, seenWhole } = pressPace({
    clock, edit, stage, speed, rand,
    focus: notes.focus, wide: notes.wide, timelineSoFar, following: () => following && !!viewport,
  });
  /**
   * Glides onto `to`, `size` across, for `aim`: over `duration` ms, or as long as pressPace glideMs paces
   * it, once that is known. Returns when the Cursor set off (`setOff`) and came to rest (`reached`).
   */
  async function glideFor(to, { size, duration } = {}, aim) {
    const ms = duration ?? glideMs(cursor, to, size, { ...aim, tab: 0 }), setOff = settingOff();
    await glide(to, { size, duration: ms });
    return { setOff, reached: now() };
  }
  /**
   * Where a target lies, `{ box, text }`: an App locator's element, waited for, with the size of its
   * text where Accessibility gives one (`text`, { fontSize } or empty), or a point or box in Desktop points.
   */
  async function boxOf(target, action) {
    if (isAppLocator(target)) {
      // A passage's text is its own characters' in the text element around it.
      const found = await resolveOne(target), of = { ref: elementRef(found), ...(isPassage(found) && { location: found.range.location }) };
      const { size } = await helper.request({ fontSize: of }) ?? {};
      return { box: found.frame, text: size > 0 ? { fontSize: size } : {} };
    }
    if (typeof target?.x === 'number' && typeof target?.y === 'number') return { box: { width: 0, height: 0, ...target }, text: {} };
    throw new Error(`d.${action} needs a locator of the App, such as d.page.getByRole('button', { name: 'Save' }), or a point { x, y } in Desktop points`);
  }
  /**
   * Waits until the window an App locator looks in shows on the Desktop, as the helper's windows tell, up to
   * SHOW_TIMEOUT_MS: Accessibility gives a dialog's elements before the dialog shows, and nothing is done in a
   * window still coming in. Returns whether it waited, after which the camera may first rest on a Dialog.
   * A sheet slides out as it shows, so a window of the same size and left edge within its height counts.
   */
  async function windowShown(target) {
    if (!viewport || !isAppLocator(target)) return false;
    const { frame } = await windowOf(target) ?? {};
    if (!frame) return false;
    const at = window => Math.abs(window.x - frame.x) <= 1 && Math.abs(window.y - frame.y) <= frame.height && Math.abs(window.width - frame.width) <= 1 && Math.abs(window.height - frame.height) <= 1;
    for (const since = Date.now(); ; await wait(SWITCH_POLL_MS)) {
      await windowsSoFar();
      if (windowsAt(windowsShown, Infinity).some(at)) return Date.now() - since >= SWITCH_POLL_MS;
      if (Date.now() - since >= SHOW_TIMEOUT_MS) return true;
    }
  }
  /** Where a target lies once it holds still: in the Simulator a list goes on after a swipe, and a screen slides in. */
  async function restingBox(target, action) {
    const look = () => boxOf(target, action);
    return touch && isAppLocator(target) ? settled(look) : look();
  }
  /** Moves onto a target, landing a little off its center; returns its box, the size of its text (boxOf), where it landed, and when the Cursor set off and came to rest (glideFor). */
  async function approach(target, duration, action, type = 'click') {
    if (await windowShown(target) && following) await clock.cameraFree(0);
    const { box, text } = await restingBox(target, action);
    const land = box.width && box.height ? landing(box, rand) : box, at = { x: round(land.x), y: round(land.y) };
    const size = Math.min(box.width, box.height) || undefined;
    const { setOff, reached } = await glideFor(at, { size, duration }, { type, box, ...text });
    return { box, text, at, setOff, reached };
  }
  /** Presses at `at`, refused when another app's window, or nothing, lies there: the App would never get the press. */
  async function down(at, button, action, target) {
    const { covered, nothing } = await helper.request({ down: { ...at, button } }) ?? {}, spot = `${Math.round(at.x)}, ${Math.round(at.y)}`;
    const named = `d.${action} target${target ? `, ${target},` : ''}`;
    if (covered) throw new Error(`${named} is covered by a window of ${covered} at ${spot}; close or move that window, then record again`);
    if (nothing) throw new Error(`${named} lands at ${spot}, where no window shows; it may lie outside the Desktop`);
  }
  /**
   * Presses and releases at `at`, where the pointer is, noting a click on `box`, with its `text` size and
   * when the Cursor set off for it and came to rest there (`glided`, glideFor), for the Cursor, click effect and camera.
   */
  async function clickAt(at, box, button, action, target, text, { setOff, reached }) {
    await Promise.all([pause('beforePress'), cameraIn()]);
    await down(at, button, action, target);
    const t = now();
    // A person holds the button for a moment, so the Cursor's press shows.
    await wait(pauseMs('press', speed, rand));
    await helper.request({ up: { ...at, button } });
    notes.events.push({ type: 'click', t, end: now(), x: at.x, y: at.y, box, ...text, ...(button === 'right' && { button }), setOff, reached });
    await seenWhole();
  }
  /** `button: 'right'` opens the App's context menu instead. */
  function click(target, opts) {
    const { duration, button = 'left', double, ...rest } = options(opts, 'duration');
    if (double) return Promise.reject(new Error('d.click presses once in an App; a double-click works on a page'));
    if (touch && button !== 'left') return Promise.reject(new Error("d.click has one button in the Simulator: a finger's tap"));
    return act(rest, async () => {
      const { box, text, at, ...glided } = await approach(target, duration, 'click');
      await clickAt(at, box, button, 'click', isAppLocator(target) && String(target), text, glided);
    }, { ahead: 0 });
  }
  /**
   * Brings a window in front as a person would: glides to an empty part of its title bar that shows on
   * the Desktop and clicks it, so the switch shows in the Final, then waits for it to come in front. The
   * camera frames the window. A window already in front needs nothing.
   */
  function switchTo(target, opts) {
    if (!isAppWindow(target)) return Promise.reject(new Error("d.switchTo needs a window of the Take, such as d.app('Script Editor') or d.app('TextEdit').window('Untitled')"));
    return act(options(opts), async () => {
      const window = await resolveWindow(target), named = `d.switchTo(${target})`;
      if (window.focused) return;
      const spot = titleBarSpot(await helper.request({ titleBar: { ref: window.ref } }));
      if (!spot) throw new Error(`${named} finds no empty part of the window's title bar showing on the Desktop; arrange the windows in prepare with setFrame so that it shows, or press 'Meta+Tab'`);
      const at = { x: round(spot.x), y: round(spot.y) }, size = Math.min(spot.width, TITLE_BAR_AIM);
      const glided = await glideFor(at, { size }, { type: 'click', box: window.frame });
      await clickAt(at, window.frame, 'left', 'switchTo', String(target), {}, glided);
      for (const deadline = Date.now() + switchTimeout; !(await resolveWindow(target)).focused;) {
        if (Date.now() >= deadline) throw new Error(`${named} clicked the window's title bar at ${Math.round(at.x)}, ${Math.round(at.y)}, but the window did not come in front within ${switchTimeout} ms`);
        await wait(SWITCH_POLL_MS);
      }
    }, { ahead: 0 });
  }
  async function key(keys, hold) {
    const { keyCode, modifiers } = macKeys(keys);
    await helper.request({ key: { keyCode, modifiers, down: true } });
    await wait(hold);
    await helper.request({ key: { keyCode, modifiers, down: false } });
  }
  /**
   * Presses a key or combination, such as 'Meta+K', on whatever has focus; the Final shows a Shortcut as
   * keycaps, with its `name`, if given, after them.
   */
  function press(keys, opts) {
    const { name, ...rest } = options(opts);
    return act(rest, async () => {
      const { down: keydown } = macKeys(keys);
      await pause('beforeKey');
      const focused = await helper.request({ focused: {} }) ?? {}, t = now();
      await key(keys, pauseMs('press', speed, rand));
      const shown = shortcutKeys({ ...keydown, ...fieldOf(focused) });
      if (shown) notes.events.push({ type: 'shortcut', t, keys: shown, ...(name && { name: String(name) }) });
      await pause('afterKey');
    });
  }
  /** Rests the pointer on a target without pressing, so the App shows its hover state. */
  async function hover(target, opts) {
    const { duration, ...rest } = options(opts, 'duration');
    await act(rest, async () => {
      const { box, setOff, reached } = await approach(target, duration, 'hover', 'glide');
      notes.events.push({ type: 'glide', t: reached, box, setOff });
    });
  }
  /**
   * Whether the element an App locator names has focus, or holds the one that has, so typing goes there
   * as it is, without a click. A passage, or a point, names where the caret should go, so it is clicked.
   */
  async function hasFocus(target) {
    if (!isAppLocator(target)) return false;
    const found = await resolveOne(target), { ref } = await helper.request({ focused: {} }) ?? {};
    if (isPassage(found) || ref == null) return false;
    const own = elementRef(found);
    return ref === own || (await helper.request({ ancestors: { ref } }) ?? []).some(holder => holder.ref === own);
  }
  /**
   * Types into a field, clicking it first unless it has focus already (hasFocus), as a person types on
   * where the caret is. `replace: true` first selects what the field holds with Select All, as on a page,
   * so the first character replaces it; with no text, it empties the field. That Select All is typing,
   * so it notes no Shortcut.
   */
  function type(target, text, opts) {
    const { msPerChar = 70 / speed, replace = false, ...rest } = options(opts, 'msPerChar');
    return act(rest, async () => {
      const focused = await hasFocus(target);
      // Typing on a field the Cursor does not glide to takes the camera `lead` after it is free, as a shot does.
      if (!focused) await click(target, rest);
      else {
        await windowShown(target);
        if (following) await clock.cameraFree();
      }
      // An App in the Simulator stands still for a second, or several on a device just booted, as the keyboard first comes up, and
      // would show the first characters late, all at once: it says what has focus only once it goes on.
      for (const since = Date.now(); touch && !isField(await helper.request({ focused: {} }) ?? {}); await wait(SWITCH_POLL_MS)) {
        if (Date.now() - since >= KEYBOARD_TIMEOUT_MS) throw new Error(`d.type(${written(target)}) touched it, but no text field has focus`);
      }
      // The typing is noted on the field's box: the one the click just noted, or the focused field's own.
      const { box, fontSize } = focused ? await boxOf(target, 'type').then(({ box, text }) => ({ box, ...text })) : notes.events.at(-1);
      const chars = [...text], delays = typingDelays(text, msPerChar, rand);
      // The typing starts at its Select All, so the Cursor hides before it covers the selected text.
      let selected;
      if (replace) {
        const has = await helper.request({ focused: {} }) ?? {};
        if (!isField(has)) throw new Error(`d.type(${isAppLocator(target) ? target : `{ x: ${target.x}, y: ${target.y} }`}, { replace: true }) needs a text field, but ${focused ? '' : 'after the click '}${has.role ?? 'nothing'} has focus`);
        await pause('beforeKey');
        selected = now();
        for (const keys of touch ? SELECT_ALL_ON_SCREEN : ['Meta+A']) await key(keys, pauseMs('press', speed, rand));
        await pause('afterKey');
        if (!chars.length) await key('Backspace', 0);
      }
      // A new line typed into a field of one line submits it, a Shortcut, as when pressed (shortcuts.js).
      const into = chars.includes('\n') ? fieldOf(await helper.request({ focused: {} }) ?? {}) : null;
      const t = selected ?? now(), keys = [];
      for (let i = 0; i < chars.length; i++) {
        if (i) await wait(delays[i - 1]);
        keys.push(now());
        if (chars[i] === '\n' && shortcutKeys({ ...macKeys('Enter').down, ...into })) notes.events.push({ type: 'shortcut', t: now(), keys: ['Enter'] });
        if (TYPED_AS_KEYS[chars[i]]) await key(TYPED_AS_KEYS[chars[i]], 0);
        else await helper.request({ text: chars[i] });
      }
      notes.events.push({ type: 'type', t, end: now(), keys, box, ...(fontSize !== undefined && { fontSize }) });
    }, { ahead: 0 });
  }
  function drag(from, to, opts) {
    const { duration, via, ...rest } = options(opts, 'duration');
    const point = p => !isAppLocator(p) && typeof p?.x === 'number' && typeof p?.y === 'number';
    if (!point(from) || !point(to)) return Promise.reject(new Error('d.drag goes from one point { x, y } to another, in Desktop points'));
    return act(rest, async () => {
      const strokes = dragStrokes(via, to, clock);
      // What the drag grabs, read before it moves anything: the smallest element of the Apps where it starts.
      const { frame: box } = await helper.request({ holding: { from: { x: from.x, y: from.y }, to: { x: from.x, y: from.y } } }) ?? {};
      const { setOff, reached } = await glideFor(from, {}, { type: 'drag', from, to, ...(box && { box }) });
      await Promise.all([pause('beforePress'), cameraIn()]);
      await down(from, 'left', 'drag');
      const t = now();
      try {
        await pause('afterGrab');
        for (const { through, to, stay } of strokes) {
          await glide(to, { duration, drag: true, through });
          await stay?.();
        }
        await pause('beforeDrop');
      } finally { await helper.request({ up: { x: to.x, y: to.y, button: 'left' } }); }
      notes.events.push({ type: 'drag', t, end: now(), from: { x: from.x, y: from.y }, to: { x: to.x, y: to.y }, ...(box && { box }), setOff, reached });
      await seenWhole();
    }, { ahead: 0 });
  }
  /**
   * Flicks a finger from one point to another, in `duration` ms, and lifts it while it still moves, so the App
   * scrolls on, turns its page or opens a row's actions; d.drag rests at both ends, which picks a thing up instead.
   */
  function swipe(from, to, opts) {
    const { duration = SWIPE_MS / speed, ...rest } = options(opts, 'duration');
    if (!touch) return Promise.reject(new Error('d.swipe is for an App in the Simulator; scroll a macOS App with d.scroll'));
    if (![from, to].every(p => !isAppLocator(p) && typeof p?.x === 'number' && typeof p?.y === 'number')) return Promise.reject(new Error("d.swipe goes from one point { x, y } to another, in points of the device's screen"));
    // It moves what the screen shows, so the camera is wide for it, as for a scroll, unless `focus` is on.
    return act({ focus: false, ...rest }, async () => {
      clock.assertCursorShown();
      await clock.beforeScroll();
      const begun = now(), { setOff, reached } = await glideFor(from, {}, { type: 'drag', from, to });
      await pause('beforePress');
      await down(from, 'left', 'swipe');
      const t = now(), start = Date.now();
      try {
        for (let i = 1, k = 0; k < 1; i++) {
          await wait(start + i * 1000 / fps - Date.now());
          k = Math.min(1, (Date.now() - start) / duration);
          await point(from.x + (to.x - from.x) * flick(k), from.y + (to.y - from.y) * flick(k));
        }
      } finally { await helper.request({ up: { x: to.x, y: to.y, button: 'left' } }); }
      cursor = { x: to.x, y: to.y };
      const end = now();
      notes.events.push({ type: 'drag', t, end, from: { x: from.x, y: from.y }, to: { x: to.x, y: to.y }, setOff, reached });
      scrolls.push({ t: begun, end });
      await pause('afterScroll');
    });
  }
  /**
   * Masks every element or passage `locator` matches from now until `end()` is called or the Take ends,
   * as on a page: the helper reads each element's frame, and each passage's line boxes, at the capture
   * rate, and the locator is resolved again as a page's is, so an element the App replaced, or a passage
   * that moved in its text, is followed. With `text`, it masks what `locator.getByText(text)` finds: in a
   * text element, each passage where `text` matches, else each element whose name or value holds it. A
   * blur or cover made before the Director first waits or acts covers the Take from its first frame.
   */
  async function mask(locator, opts) {
    const { effect, params, text } = maskOptions(opts);
    if (!isAppLocator(locator)) throw new Error("d.mask needs a locator of the App, such as d.page.getByRole('button', { name: 'Save' })");
    const t = hides(effect) && clock.opening() ? 0 : now(), id = elements.length, target = text === undefined ? locator : locator.getByText(text);
    const watch = async () => {
      const found = await resolveAll(target);
      const passages = found.filter(isPassage).map(({ element, range }) => ({ ref: element.ref, ...range }));
      return helper.request({ watch: { id, refs: found.filter(element => !isPassage(element)).map(element => element.ref), passages } });
    };
    await watch();
    return followMask({ id, tab: 0, name: String(locator), text, t, effect, params }, notes, { watch, signal, time: now });
  }
  /** Turns the wheel where the pointer rests by `delta` points over `duration` ms, a little each frame, starting fast and settling long. */
  async function wheel(delta, duration) {
    const start = Date.now(), sent = { x: 0, y: 0 };
    for (let i = 1, t = 0; t < 1; i++) {
      await wait(start + i * 1000 / fps - Date.now());
      t = duration ? Math.min(1, (Date.now() - start) / duration) : 1;
      const k = ease(t), step = { x: Math.round(delta.x * k) - sent.x, y: Math.round(delta.y * k) - sent.y };
      if (!step.x && !step.y) continue;
      sent.x += step.x; sent.y += step.y;
      await helper.request({ wheel: { x: cursor.x, y: cursor.y, dx: step.x, dy: step.y } });
    }
  }
  /**
   * Puts the pointer where a wheel reaches a step's container along `axis`: where it rests when a wheel
   * there does, else the spot of what shows of it nearest the middle that a wheel reaches. Where none
   * does, it fails, naming the App whose window covers the container as a press does.
   */
  async function onto({ container, shown }, axis, fail) {
    const [here] = await helper.request({ hit: { points: [cursor], axis } });
    if (here.ref === container.ref) return;
    const spots = restSpots(shown).map(({ x, y }) => ({ x: round(x), y: round(y) }));
    const hits = await helper.request({ hit: { points: spots, axis } }), reached = hits.findIndex(hit => hit.ref === container.ref);
    if (reached >= 0) return glide(spots[reached]);
    const named = `the ${container.role} at ${where(container.frame)}`, covered = hits.findIndex(hit => hit.covered);
    if (covered >= 0) throw fail(`cannot scroll ${named}: it is covered by a window of ${hits[covered].covered} at ${Math.round(spots[covered].x)}, ${Math.round(spots[covered].y)}; close or move that window, then record again`);
    throw fail(`cannot reach ${named}: no part of it a wheel would scroll shows`);
  }
  /** Reads with `look` until two reads in a row agree on something other than `before`, or SETTLE_MS pass; returns the last read. */
  async function settled(look, before) {
    const deadline = Date.now() + SETTLE_MS;
    for (let last = await look(); ;) {
      await wait(SETTLE_READ_MS);
      const next = await look();
      if ((same(next, last) && !same(next, before)) || Date.now() >= deadline) return next;
      last = next;
    }
  }
  /**
   * Turns a container once, as one of `scrollSteps` says: puts the pointer where a wheel reaches it
   * (onto), turns the wheel by the step's delta, then waits until what `look` reads settles (settled),
   * and returns that. `before` is what `look` read before the turn: when the turn changed none of it,
   * neither a frame nor a scroll bar, it fails as having moved nothing. The `call`'s first turn takes
   * its `duration` where it has one, every other the page's pace; `call.turned` notes that it turned.
   */
  async function turn(step, { look, before }, call) {
    await onto(step, step.delta.y ? 'y' : 'x', call.fail);
    const at = `(${Math.round(cursor.x)}, ${Math.round(cursor.y)})`;
    await wheel(step.delta, !call.turned && call.duration !== undefined ? call.duration : scrollMs(Math.hypot(step.delta.x, step.delta.y), { speed }));
    call.turned = true;
    const after = await settled(look, before);
    const { ref } = step.container;
    if (!same(after, before)) call.moved.add(ref);
    // A container the wheel already moved in this call that moves no more is at its end, whatever its scroll
    // bar reads: System Settings' sidebar reads 1 at its end, then 0.904 a moment later.
    else if (call.moved.has(ref)) call.ended.add(ref);
    else throw call.fail(`moved nothing: a wheel at ${at} did not scroll the ${step.container.role} at ${where(step.container.frame)}; the App may take the wheel itself, or something lies over it`);
    return after;
  }
  /**
   * Turns containers, outermost first, until what `look` reads, the element's `box` and its `containers`,
   * needs no turn more by `scrollSteps`: each container once, and once more only to correct the element
   * still more than CORRECTION_PX off. Each turn plans from what settled after the last one.
   */
  async function bring(look, { block, inline }, call) {
    const times = new Map();
    for (let seen = await look(); ;) {
      if (!seen.box) throw call.fail('lost its element: the App no longer shows it, as when it replaces it or no longer lays it out; wait until the App settles before d.scroll');
      const step = scrollSteps(seen.box, seen.containers, { block, inline }).find(({ container, delta }) => {
        const far = Math.max(Math.abs(delta.x), Math.abs(delta.y)), done = times.get(container.ref) ?? 0;
        return far >= 1 && !call.ended.has(container.ref) && (done === 0 || (done === 1 && far > CORRECTION_PX));
      });
      if (!step) return;
      seen = await turn(step, { look, before: seen }, call);
      times.set(step.container.ref, (times.get(step.container.ref) ?? 0) + 1);
    }
  }
  /**
   * Where `found`, an element or passage resolved now, lies, as `bring` reads it: its `box` and the
   * `containers` that hold it, a passage's those of the text element around it. An element the App exposes
   * without placing it, as System Settings exposes the buttons in its sidebar's rows below the fold with
   * a frame of no size outside the window while the rows have theirs, lies where the innermost element
   * holding it inside its innermost container that has a frame lies; one beyond a web view's, where the
   * container says (`place`, web-views.js). `box` is null where nothing shows, as for a passage the App
   * no longer lays out.
   */
  async function reading(found) {
    const ref = found && elementRef(found);
    let containers = ref == null ? [] : await helper.request({ containers: { ref } });
    const place = containers.at(-1)?.place;
    if (place !== undefined && !isPassage(found)) return { box: place, containers };
    if (!found || shows(found) || isPassage(found)) return { box: found?.frame ?? null, containers };
    let ups = await helper.request({ ancestors: { ref } });
    // System Settings gives the buttons in its sidebar's rows below the fold no parent at all: the walk that
    // found one knows its row.
    if (!ups.length && found.parent != null) {
      const { frame } = await helper.request({ read: { ref: found.parent } });
      ups = [{ ref: found.parent, frame }, ...await helper.request({ ancestors: { ref: found.parent } })];
      containers = await helper.request({ containers: { ref: found.parent } });
    }
    for (const up of ups) {
      if (up.ref === containers.at(-1)?.ref) break;
      if (shows(up)) return { box: up.frame, containers };
    }
    return { box: null, containers };
  }
  /**
   * How far the container of a passage the App has not laid out must scroll vertically to put it where
   * `block` says, from its place in its element's whole text against the part that shows (passagePlace):
   * { container, dy }, or null where the App shows no part of the text to measure against.
   */
  async function passageAway({ element, range }, block) {
    const { visible } = await helper.request({ textOf: { ref: element.ref } });
    if (!visible?.length) return null;
    const [shown] = await helper.request({ textBounds: { ref: element.ref, ranges: [visible] } });
    const containers = await helper.request({ containers: { ref: element.ref } }), container = containers.findLast(c => scrollsAlong(c, 'y'));
    if (!shown || !container) return null;
    const dy = scrollSteps(passagePlace(range, visible, shown), containers, { block, inline: 'nearest' }).find(step => step.container.ref === container.ref).delta.y;
    return dy ? { container, dy } : null;
  }
  /**
   * The container `within` names, among `all`, its window's: the element it matches when that is a
   * container, else the innermost container holding it. A search scrolls it vertically, so it must.
   */
  async function containerOf(within, all, { fail }) {
    let found;
    try { found = await resolveOne(within); } catch (error) { throw fail(`cannot search within ${within}: ${error.message}`); }
    const ref = elementRef(found);
    const container = all.find(c => c.ref === ref) ?? (await helper.request({ containers: { ref } })).at(-1);
    if (!container) throw fail(`cannot search within ${within}: no container holds it`);
    if (!scrollsAlong(container, 'y')) throw fail(`cannot search within ${within}: the ${container.role} at ${where(container.frame)} that holds it does not scroll vertically`);
    return container;
  }
  /**
   * Brings an element the App has not exposed to Accessibility yet, or not placed, into view, as a person
   * would find it, for `bring` to scroll straight to; one that lies where an element holding it lies
   * (reading) needs nothing. It turns toward its row where its list numbers its rows,
   * toward a passage of text as far as its place in the text shows (passageAway), else by searching the
   * container `within` names, or its window's only container that scrolls vertically, SEARCH_STEP of its
   * view at a time, down to its end, then up to its start. Each turn is one of `turn`'s, pausing after it
   * to look at what it brought into view. Answers whether it searched.
   */
  async function seek(locator, { block, within }, call) {
    const { fail } = call;
    let element;
    // Whether the element, resolved again, now lies where `bring` can scroll straight to it (reading).
    const placed = async () => (await reading(element = await resolveNow(locator))).box !== null;
    if (await placed()) return false;
    // Turns `container` by `dy` points, up or down, with the wheel over what of it shows inside the containers
    // around it, reading it alone until it settles, then pauses to look: the container as it reads then.
    const turnBy = async (container, dy) => {
      const look = () => helper.request({ container: { ref: container.ref } });
      const shown = shownIn(container.frame, await helper.request({ containers: { ref: container.ref } }));
      const after = await turn({ container, delta: { x: 0, y: dy }, shown }, { look, before: await look() }, call);
      await pause('look');
      return after;
    };
    // A row's index against those of the rows its list shows tells which way it lies, and about how far.
    const listOf = async ({ ref }, list) => (await helper.request({ containers: { ref } })).findLast(c => c.rows && scrollsAlong(c, 'y') && (!list || c.ref === list.ref)) ?? null;
    let listed = element?.ref != null && await listOf(element);
    while (listed && rowsAway(listed.rows, listed.frame)) {
      const list = listed;
      await turnBy(list, rowsAway(list.rows, list.frame));
      if (await placed()) return false;
      const next = element?.ref != null && await listOf(element, list);
      listed = next?.vertical !== list.vertical ? next : null;
    }
    // A passage's place in its element's whole text against the part that shows tells which way it lies, and about how far.
    for (let turns = 0; element?.ref === null && turns < PASSAGE_TURNS; turns++) {
      const away = await passageAway(element, block);
      if (!away) break;
      await turnBy(away.container, away.dy);
      if (await placed()) return false;
    }
    const window = await windowOf(within ?? locator), all = window ? await helper.request({ containers: { within: window.ref } }) : [];
    let container = within && await containerOf(within, all, call);
    if (!container) {
      const searchable = all.filter(c => scrollsAlong(c, 'y'));
      if (!searchable.length) throw fail(`${FOUND_NOTHING}, and no container of its window scrolls vertically to search; it may not show yet: wait for it with waitFor, or open what holds it first`);
      if (searchable.length > 1) {
        const listed = (await containersOf(locator)).filter(c => scrollsAlong(c, 'y')).map(c => `${c.role} at ${where(c.frame)}${c.within ? `, within: ${c.within}` : ', which no locator names'}`);
        throw fail(`${FOUND_NOTHING}, and its window has ${listed.length} containers that scroll vertically to search: ${listed.join('; ')}; pass the one that holds it as within`);
      }
      [container] = searchable;
    }
    const from = container.vertical;
    let farthest = from;
    for (const way of [1, -1]) {
      while (!atEnd(container.vertical, way)) {
        const next = await turnBy(container, way * Math.round(SEARCH_STEP * container.frame.height));
        if (await placed()) return true;
        if (same(next, container)) break;
        container = next;
        farthest = Math.max(farthest, container.vertical);
      }
    }
    throw fail(`${FOUND_NOTHING} in the ${container.role} at ${where(container.frame)}, searching it from ${placeOf(from)} down to ${placeOf(farthest)} and back up to ${placeOf(container.vertical)}; it may not show yet: wait for it with waitFor, or open what holds it first`);
  }
  /**
   * Scrolls until the element shows where `block` (vertically) and `inline` (horizontally) put it in
   * what scrolls it, as a person turns a wheel or swipes a trackpad, at the page's pace: the outermost
   * container first, then each one inside it, diagonally where one scrolls both ways (bring). An element
   * the App has not exposed or placed yet it finds first (seek), in the same scroll. A container at its
   * end stops there, and an element already where asked scrolls nothing. Returns the element's box in
   * Desktop points. Every failure starts with the call and the second it started at.
   */
  async function scroll(locator, opts) {
    const { duration, block = 'start', inline = 'nearest', within } = options(opts, 'duration');
    const start = now(), named = `d.scroll(${written(locator)}) at ${start.toFixed(1)} s`, fail = text => new Error(`${named} ${text}`);
    for (const [name, value] of [['block', block], ['inline', inline]]) if (!ALIGNS.includes(value)) throw fail(`needs ${name} ${ALIGNS.map(a => `'${a}'`).join(', ')}, not '${value}'`);
    if (!isAppLocator(locator)) throw fail("needs a locator of the App, such as d.page.getByRole('row', { name: 'Privacy' })");
    if (within !== undefined && !isAppLocator(within)) throw fail(`needs within as a locator of the App that names a container or an element inside it, such as d.page.getByRole('list'), not ${written(within)}`);
    try {
      // A scroll may move the pointer onto a container, so it needs the Cursor shown, whether or not it does.
      clock.assertCursorShown();
      // The camera heads out for the scroll only once the action before it is seen whole.
      await clock.beforeScroll();
      const from = now(), call = { fail, duration, turned: false, moved: new Set(), ended: new Set() }, searched = await seek(locator, { block, within }, call);
      await bring(async () => reading(await resolveNow(locator)), { block, inline }, call);
      if (call.turned) {
        // The camera goes wide before the App scrolls and stays wide until it stops (camera.js).
        const end = now();
        scrolls.push({ t: from, end });
        if (searched) searches.push({ call: String(locator), t: from, end });
        await pause('afterScroll');
      }
      return (await resolveOne(locator)).frame;
    } catch (error) {
      throw error.message.startsWith(named) ? error : new Error(`${named}: ${error.message}`, { cause: error });
    }
  }
  /** Marks this moment (director.js clockOf mark), with the frame of an App locator's element as it is now, or a box in Desktop points. */
  const mark = async (name, target) => clock.mark(name, isAppLocator(target) ? (await resolveOne(target)).frame : target);
  const director = {
    /** The window in front, whichever App owns it, offering Accessibility locators. */
    get page() { return locators.page('front'); },
    app: locators.app,
    wait: clock.holdFor, time, at: clock.holdUntil, focus: (box, opts) => clock.focus(box, opts), mark, say: clock.say, fastForward: clock.fastForward, hideCursor: clock.hideCursor, showCursor: clock.showCursor,
    move: (x, y, duration) => act({}, async () => {
      const box = { x, y, width: 0, height: 0 }, { setOff, reached } = await glideFor({ x, y }, { duration }, { type: 'glide', box });
      notes.events.push({ type: 'glide', t: reached, box, setOff });
    }), hover, click, press, type, drag, swipe, scroll, mask, switchTo,
    unmute() { if (!sound) throw new Error(`d.unmute ${NO_SOUND}`); clock.unmute(); },
    mute() { if (!sound) throw new Error(`d.mute ${NO_SOUND}`); clock.mute(); },
    [FINISH]: clock.ending,
  };
  if (touch) for (const [name, why] of Object.entries(UNTOUCHED)) director[name] = () => { throw new Error(`d.${name} does not work in the Simulator: ${why}`); };
  return director;
}
