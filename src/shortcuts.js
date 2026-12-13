/**
 * Shortcuts and their keycaps, shared by Node and the render page. Pure functions, no imports; seconds throughout.
 *
 * A Shortcut is a key pressed outside a text field, or in one with Control, Alt or Meta held, or Enter in
 * a field of one line or Escape in any: typing into a field already shows on the page, a key that acts
 * does not. Its `keys` are the held modifiers in macOS order (Control, Alt, Shift, Meta), then the key,
 * named as the DOM names it (`K`, `Enter`, `ArrowUp`, `Space`), so the same press reads the same on every
 * keyboard layout Playwright plays.
 */

const MODIFIERS = [['ctrlKey', 'Control'], ['altKey', 'Alt'], ['shiftKey', 'Shift'], ['metaKey', 'Meta']];
// Keys that only change another key, or carry no key of their own.
const NOT_SHOWN = new Set(['Control', 'Alt', 'Shift', 'Meta', 'AltGraph', 'CapsLock', 'Fn', 'FnLock', 'Hyper', 'Super', 'Symbol', 'SymbolLock', 'OS', 'Process', 'Dead', 'Unidentified', '']);
const FADE_IN = 0.12, FADE_OUT = 0.25; // seconds keycaps take to appear and to go
const POP = 0.18, POP_FROM = 0.85; // seconds keycaps take to grow to their size as they appear, from this scale

/** The key a keydown names: a letter or digit by its place on the keyboard, so held modifiers do not change it. */
function keyName({ key, code = '' }) {
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit\d$/.test(code)) return code.slice(5);
  if (key === ' ') return 'Space';
  return key?.length === 1 ? key.toUpperCase() : key;
}

/** Whether a key pressed in a text field acts rather than types: Escape, or Enter in a field of one line, where it submits. */
const acts = (key, multiline) => key === 'Escape' || (key === 'Enter' && !multiline);

/**
 * The keys a keydown shows, or null for one that is typing, a modifier on its own or the key repeating.
 * `down` holds the event's `key`, `code`, modifier flags and `repeat`, `field`: whether a text field had
 * focus, and `multiline`: whether that field takes more than one line, where Enter starts a new one.
 */
export function shortcutKeys(down) {
  const key = keyName(down);
  if (down.repeat || NOT_SHOWN.has(key ?? '')) return null;
  if (down.field && !down.ctrlKey && !down.altKey && !down.metaKey && !acts(key, down.multiline)) return null;
  return [...MODIFIERS.filter(([flag]) => down[flag]).map(([, name]) => name), key];
}

/** Whether a keydown types into a text field: a key pressed in one that is neither a modifier on its own nor a Shortcut. */
export const typesIn = down => Boolean(down.field) && !NOT_SHOWN.has(keyName(down) ?? '') && !shortcutKeys(down);

/** Whether a Shortcut's keys are Select All, as Control+A or Meta+A. */
export const isSelectAll = keys => keys.length === 2 && ['Control', 'Meta'].includes(keys[0]) && keys[1] === 'A';

const sameKeys = (a, b) => a.length === b.length && a.every((key, i) => key === b[i]);

/**
 * When each Shortcut's keycaps show: from its press until `duration` after, joined by later presses of
 * the same keys with the same name while it shows, which count up. A new Shortcut replaces the one
 * showing at once, without fading. A show carries its Shortcut's `name`, if it has one.
 */
export function keycapShows(shortcuts, duration) {
  const shows = [];
  for (const { t, keys, name } of shortcuts.toSorted((a, b) => a.t - b.t)) {
    const last = shows.at(-1);
    if (last && t < last.end && sameKeys(last.keys, keys) && last.name === name) { last.presses.push(t); last.end = t + duration; continue; }
    const replacing = Boolean(last && t < last.end);
    if (replacing) { last.end = t; last.replaced = true; }
    shows.push({ t, end: t + duration, keys, ...(name && { name }), presses: [t], replacing, replaced: false });
  }
  return shows;
}

// Past 1 and back, so the keycaps settle into their size as a key springs back.
const easeOutBack = u => 1 + 2.7 * (u - 1) ** 3 + 1.7 * (u - 1) ** 2;

/** Whether a Shortcut's keycaps show: as its own `show` says, else always, but a key pressed alone not with `singleKeys: false`. */
export const shows = (shortcut, keycaps) => shortcut.show ?? (keycaps.singleKeys !== false || shortcut.keys.length > 1);

/**
 * The keycaps through a Take: `at(t)` gives the index of the show on screen, its keys and name, how many
 * times they have been pressed, its opacity and its scale about the middle of what it draws, or null.
 * `keycaps` is the Edit's keycaps item; `false` shows none. A Shortcut shows as its `show` says, and
 * without one a key pressed alone shows unless `singleKeys` is false.
 */
export function keycapTrack(shortcuts, keycaps) {
  const shown = keycaps ? (shortcuts ?? []).filter(shortcut => shows(shortcut, keycaps)) : [];
  const list = keycaps ? keycapShows(shown, keycaps.duration ?? 1.5) : [];
  return {
    shows: list,
    at(t) {
      const index = list.findIndex(show => t >= show.t && t < show.end);
      if (index < 0) return null;
      const show = list[index], appear = show.replacing ? 1 : Math.min(1, (t - show.t) / FADE_IN);
      const grow = show.replacing ? 1 : Math.min(1, (t - show.t) / POP);
      const leave = show.replaced ? 1 : Math.min(1, (show.end - t) / FADE_OUT);
      return {
        index, keys: show.keys, ...(show.name && { name: show.name }), count: show.presses.filter(p => p <= t).length,
        opacity: Math.max(0, Math.min(appear, leave)), scale: POP_FROM + (1 - POP_FROM) * easeOutBack(grow),
      };
    },
  };
}
