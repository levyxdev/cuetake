/**
 * The Desktop of a Take of Apps (ADR 0009), shared by Node and the render page. Pure functions, no imports.
 *
 * The Source shows the Desktop: the windows of the Take's Apps where they are, in their real order, on
 * nothing. The Timeline's `windows` lists which show over time, each state `{ t, shown }` lasting until
 * the next, `shown` back to front as `{ id, app, layer, x, y, width, height, radius }` (`app` indexes
 * the Timeline's `apps`) in Desktop points from its top-left corner,
 * which play the role of CSS pixels. Render draws the Source only inside these windows, so the
 * Background shows between them.
 */

/** The windows showing at Source time `t`, back to front. */
export function windowsAt(windows, t) {
  return (windows ?? []).findLast(state => state.t <= t)?.shown ?? windows?.[0]?.shown ?? [];
}

/**
 * Where `shown` windows are drawn: each clipped to the Desktop (`viewport`, in points), then placed on
 * `page`, the Desktop's rectangle in stage pixels, with its corner radius in stage pixels. A window
 * wholly outside the Desktop is left out. Only a window over no other window drawn under it has the
 * window `effects` (its shadow) around it: the Source already shows the shadow a menu, a sheet or a
 * control's own window casts on the window below.
 */
export function drawnWindows(shown, viewport, page) {
  const scale = page.w / viewport.width, drawn = [];
  for (const { id, x, y, width, height, radius } of shown) {
    const left = Math.max(0, x), top = Math.max(0, y), right = Math.min(viewport.width, x + width), bottom = Math.min(viewport.height, y + height);
    if (right <= left || bottom <= top) continue;
    const w = right - left, h = bottom - top, window = { x: page.x + left * scale, y: page.y + top * scale, w: w * scale, h: h * scale };
    const over = drawn.some(({ window: under }) => window.x >= under.x && window.y >= under.y && window.x + window.w <= under.x + under.w && window.y + window.h <= under.y + under.h);
    drawn.push({ id, window, radius: Math.min(radius, w / 2, h / 2) * scale, effects: !over });
  }
  return drawn;
}

// Seconds after a click within which a window it opens above layer 0 counts as a menu it opened.
const MENU_AFTER_CLICK_S = 1;

// Seconds a Dialog's window keeps its frame to count as settled, done coming in.
const DIALOG_SETTLE_S = 0.2;

/**
 * The Dialogs and menus of a Take of Apps, from its `windows` (the Timeline's) and the Director's input
 * (`events`): a window Accessibility names a sheet, a dialog window or a standard window (its `dialog`)
 * that first shows after the first action, as a `dialog` event from then until it stops showing, boxed
 * where it settled, once its frame held DIALOG_SETTLE_S; and any other window above layer 0, such as a
 * menu, that first shows within MENU_AFTER_CLICK_S after a click, as a `menu` event. Boxes are in Desktop
 * points. During the Take (`now`, seconds), a Dialog whose frame has not held that long yet, or a window
 * Accessibility has yet to tell of (`deciding`), is a `settling` Dialog, so the Director waits for it.
 */
export function windowOpenings(windows = [], events = [], now = Infinity) {
  const acted = Math.min(Infinity, ...events.map(event => event.t)), clicks = events.filter(event => event.type === 'click').map(event => event.t);
  const seen = new Set((windows[0]?.shown ?? []).map(window => window.id)), open = new Map(), found = [];
  const boxOf = window => ({ x: window.x, y: window.y, width: window.width, height: window.height });
  for (const { t, shown } of windows.slice(1)) {
    for (const [id, dialog] of open) {
      const window = shown.find(w => w.id === id);
      if (!window) { dialog.end = t; open.delete(id); continue; }
      const box = boxOf(window), last = dialog.frames.at(-1);
      if (!sameBox(box, last.box)) dialog.frames.push({ t, box });
    }
    for (const window of shown.filter(window => !seen.has(window.id))) {
      seen.add(window.id);
      const box = boxOf(window);
      if ((window.dialog || window.deciding) && t > acted) { const dialog = { type: 'dialog', t, frames: [{ t, box }], deciding: window.deciding }; found.push(dialog); open.set(window.id, dialog); }
      else if (window.layer !== 0 && clicks.some(click => t >= click && t - click <= MENU_AFTER_CLICK_S)) found.push({ type: 'menu', t, box });
    }
  }
  return found.map(({ type, t, end, box, frames, deciding }) => {
    if (type === 'menu') return { type, t, box };
    // The first frame it held DIALOG_SETTLE_S, until the next or until it closed, or the last.
    const until = end ?? now, held = frames.find((frame, i) => (frames[i + 1]?.t ?? until) - frame.t >= DIALOG_SETTLE_S);
    return { type, t, ...(end !== undefined && { end }), box: (held ?? frames.at(-1)).box, ...((deciding || !held) && end === undefined && { settling: true }) };
  });
}

const sameBox = (a, b) => a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;

// The narrowest empty stretch of a title bar a person would aim a click at, in points.
const TITLE_BAR_MIN = 12;

/**
 * Where to click a window's title bar to bring it in front, as a person would: the middle of the widest
 * stretch where nothing lies, no control, no title and no window over it, from `bar`, the helper's
 * samples along the title bar's middle (`{ y, samples: [[x, empty], ...] }`, Desktop points, left to
 * right). Returns `{ x, y, width }`, the stretch's width as the target's size, or null where no stretch
 * is wide enough.
 */
export function titleBarSpot(bar) {
  let best = null, from = null;
  const samples = bar?.samples ?? [];
  samples.forEach(([x, empty], i) => {
    if (empty && from === null) from = x;
    const last = empty && (i === samples.length - 1 || !samples[i + 1][1]);
    if (last && (!best || x - from > best.width)) best = { from, width: x - from };
    if (!empty) from = null;
  });
  if (!best || best.width < TITLE_BAR_MIN) return null;
  return { x: best.from + best.width / 2, y: bar.y, width: best.width };
}

// How long macOS animates a window closing: TextEdit's shrank for about 70 ms.
const CLOSING_S = 0.3;
const at = t => `${t.toFixed(2)} s`;
const size = w => `${w.width}×${w.height}`;
const inside = (w, viewport) => w.x >= 0 && w.y >= 0 && w.x + w.width <= viewport.width && w.y + w.height <= viewport.height;

/**
 * Where a Take of Apps' Desktop lies in `usable`, the size of the display's usable area (the screen less
 * the menu bar and the Dock), in points from its top-left corner (ADR 0013), from the number of `apps`
 * and the first App's first `window` after Capture made it fill that area. A `viewport` the Scenario
 * names sets the Desktop, centered, and must fit (on `display`). A Look's viewport (`fit`) sets the
 * Desktop's proportions: the largest size in whole points, up to the viewport's own, that fits, centered.
 * Without either, the Desktop is the whole area. Several Apps keep that Desktop, where `prepare` arranges
 * them; one App whose window stayed smaller than it, as a fixed-size window does, gets a Desktop the size
 * of that window, in whole points, so the Final frames it.
 */
export function desktopFor({ usable, apps, window, viewport, fit = false, display = 'the display' }) {
  const centered = ({ width, height }) => ({ x: Math.round((usable.width - width) / 2), y: Math.round((usable.height - height) / 2), width, height });
  if (viewport && !fit) {
    if (viewport.width > usable.width || viewport.height > usable.height) throw new Error(`The Desktop, ${size(viewport)} points, does not fit on ${display} (${size(usable)} points free); use a smaller viewport, or name none so the Desktop takes the usable area`);
    return centered(viewport);
  }
  // Rounding a product no larger than a whole number of points never rounds past it.
  const scale = viewport ? Math.min(1, usable.width / viewport.width, usable.height / viewport.height) : 1;
  const area = viewport ? centered({ width: Math.round(viewport.width * scale), height: Math.round(viewport.height * scale) }) : { x: 0, y: 0, width: usable.width, height: usable.height };
  if (apps > 1 || !window || (Math.round(window.width) >= area.width && Math.round(window.height) >= area.height)) return area;
  const left = Math.max(0, Math.round(window.x)), top = Math.max(0, Math.round(window.y));
  const right = Math.min(usable.width, Math.round(window.x + window.width)), bottom = Math.min(usable.height, Math.round(window.y + window.height));
  return right > left && bottom > top ? { x: left, y: top, width: right - left, height: bottom - top } : area;
}

const OTHER_INPUT = { pointer: 'the pointer', key: 'a key', scroll: 'a scroll' };
const listed = times => times.slice(0, 5).map(at).join(', ') + (times.length > 5 ? ` and ${times.length - 5} more` : '');

/**
 * What a Final of Apps shows other than as recorded: the first App's first window (the largest at the
 * start) not filling the Desktop, when the Take has one App (with several, `prepare` arranges them), or
 * moving or resizing later; any other window reaching outside the Desktop, which is cut off there; a
 * Desktop recorded at scale 1 or across a change of scale; frames the encoder dropped; and input the
 * Director did not make (`otherInput`, as [t, kind]), which the Timeline leaves out but the App may have
 * reacted to. `capture` is the Tab's stats in capture.json.
 */
export function desktopWarnings({ viewport, windows = [], duration = Infinity, apps = [] }, { frames = [], dropped = 0, otherInput = [] }) {
  // The first window is the largest of the first App's first layer-0 windows to show: a dialog may show before it.
  const layer0 = state => state.shown.filter(w => w.layer === 0 && !w.app);
  const several = apps.length > 1, ofApp = w => several ? apps[w.app ?? 0]?.name ?? 'an App' : 'the App';
  const warnings = [], first = layer0(windows.find(state => layer0(state).length) ?? { shown: [] }).sort((a, b) => b.width * b.height - a.width * a.height)[0];
  const same = (a, b) => a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
  if (first && !several && !same(first, { x: 0, y: 0, ...viewport })) warnings.push(`The App's first window is ${size(first)} points, not the Desktop's ${size(viewport)}, so the Background shows around it: the App may limit its size; choose a viewport it can fill, or name none so the Desktop takes its window's size.`);
  // A closing window shrinks for a moment before it goes; a change it leaves within CLOSING_S of is that, not a move,
  // and so is one within CLOSING_S of the Take's end, which may come before the window goes.
  const showsFirst = state => state.shown.some(w => w.id === first.id);
  const closing = state => duration - state.t <= CLOSING_S || windows.some(later => later.t > state.t && later.t - state.t <= CLOSING_S && !showsFirst(later));
  const moved = first && windows.find(state => state.shown.some(w => w.id === first.id && !same(w, first)) && !closing(state));
  if (moved) {
    const w = moved.shown.find(w => w.id === first.id);
    warnings.push(`At ${at(moved.t)} ${several ? `the first window of ${ofApp(w)}` : "the App's first window"} moved or resized, to ${w.x}, ${w.y}, ${size(w)} points; Render does not correct it, so leave it where the Take put it.`);
  }
  const reported = new Set([first?.id]);
  for (const state of windows) for (const w of state.shown) {
    if (reported.has(w.id) || inside(w, viewport)) continue;
    reported.add(w.id);
    warnings.push(`At ${at(state.t)} a window of ${ofApp(w)} (${size(w)} points) reached outside the Desktop, so the Final shows it cut off.`);
  }
  const scales = new Set(frames.map(frame => frame.scale));
  if (scales.has(1)) warnings.push('The Desktop was recorded at scale 1, so the Final is half as sharp; record on a Retina display.');
  if (scales.size > 1) warnings.push(`The Desktop's scale changed during the Take (${[...scales].join(', ')}), as when a window moves to another display; record again with the App on one display.`);
  if (otherInput.length) {
    const kinds = Object.keys(OTHER_INPUT).filter(kind => otherInput.some(([, k]) => k === kind));
    const what = kinds.map(kind => `${OTHER_INPUT[kind]} at ${listed(otherInput.filter(([, k]) => k === kind).map(([t]) => t))}`).join('; ');
    warnings.push(`Someone used the Mac during the Take: ${what}. The Final's Cursor follows only the Scenario, but the App may have reacted; check those moments with frame, or record again and leave the Mac alone.`);
  }
  if (dropped) warnings.push(`The encoder could not keep up and ${dropped} frames were dropped from the Source; close other work and record again.`);
  return warnings;
}
