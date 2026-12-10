/**
 * The End card and the Final's length, shared by Node and the render page.
 *
 * The Edit's `endCard` is an item like the Title: a stylesheet (`css`) laying out the Take's words (`html`)
 * and `logo` (an image file) over the whole Final, and a shader (`shader`) composing each frame of it from
 * that layout, the Background and the Take's held last frame, which CueTake shows after the Take's last
 * frame. CueTake reads `seconds`, how long it holds without Lines of its own; the rest are custom properties
 * for its stylesheet and parameters for its shader, which says how the Take leaves and the End card comes in.
 * Without `css`, or without words or a logo, the Final ends with the Take.
 *
 * A Line is spoken in the Take, at its `start` in Source time, or on the End card, `endCard` seconds after
 * the End card appears, since the End card has no Source time. The Take's Lines end before the Take does;
 * the End card holds until its last Line ends, plus END_CARD_BEAT, so the picture follows the voice.
 */
import { cuesFor, lineProblems } from './narration.js';
import { linesInFinal } from './time-map.js';

/** What CueTake reads of an End card that does not name it. */
export const END_CARD = { seconds: 3 };
/** Seconds the End card holds after its last Line ends. */
export const END_CARD_BEAT = 1;
const EPSILON = 1e-6;
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
/** Whether `line` is spoken on the End card: it names an `endCard` start instead of one in the Take. */
const onEndCard = line => line.endCard !== undefined;
const placesOnCard = line => typeof line.endCard === 'number' && line.endCard >= 0;

/** Whether `item`, the Edit's `endCard`, shows one: a stylesheet with words or a logo to lay out. */
export const showsEndCard = item => isObject(item) && item.css !== undefined && item.css !== false && (item.html !== undefined || item.logo !== undefined);

/** What stops the End card `item` from showing: a length CueTake cannot read. None when it shows none. */
export function endCardProblems(item) {
  if (!showsEndCard(item)) return [];
  const { seconds: length } = { ...END_CARD, ...item };
  return typeof length === 'number' && length > 0 ? [] : [`endCard.seconds is ${JSON.stringify(length)}; use the seconds of the Final it holds, more than 0`];
}

/**
 * The Final's length and its Lines, for a Take whose time map is `map` at `fps`, the Edit's `endCard` and
 * the Edit's `lines`, each `{ id, start }` or `{ id, endCard }` with its `duration`:
 * - `take`: the Take's `frames` and the Final second it `end`s at;
 * - `card`: the End card's `start` (the Take's end), `end` and `frames`, or null when it shows none;
 * - `frames` and `seconds`: the whole Final;
 * - `lines`: each Line with its `start` in Final time, an End card Line keeping its `endCard`;
 * - `problems`: what stops the Lines or the End card from playing as placed, each naming what it is about.
 */
export function finalTiming({ map, fps, endCard, lines = [] }) {
  const takeFrames = Math.round(map.duration * fps), takeEnd = takeFrames / fps;
  const shows = showsEndCard(endCard), problems = endCardProblems(endCard);
  const both = lines.filter(line => onEndCard(line) && line.start !== undefined);
  problems.push(...both.map(line => `Line '${line.id}' has a start in the Take and one on the End card; keep one`));
  const inTake = lines.filter(line => !onEndCard(line)), onCard = lines.filter(line => onEndCard(line) && line.start === undefined);
  const placed = linesInFinal(inTake, map);
  problems.push(...placed.problems, ...lineProblems(placed.lines, takeEnd, shows ? 'the Take' : 'the Final'));
  for (const line of onCard) {
    if (!placesOnCard(line)) problems.push(`Line '${line.id}' has endCard ${JSON.stringify(line.endCard)}; use the seconds after the End card appears that it starts, 0 or more`);
    else if (!shows) problems.push(`Line '${line.id}' is placed on the End card, but the Edit shows none: give endCard a stylesheet and words, or place the Line in the Take`);
  }
  const card = onCard.filter(placesOnCard).map(line => ({ ...line, start: takeEnd + line.endCard }));
  problems.push(...lineProblems(card, Infinity));
  const all = [...placed.lines, ...card];
  if (!shows || problems.length) return { take: { frames: takeFrames, end: takeEnd }, card: null, frames: takeFrames, seconds: takeEnd, lines: all, problems };
  const { seconds: held } = { ...END_CARD, ...endCard };
  const length = card.length ? Math.max(...card.map(line => line.start + line.duration)) - takeEnd + END_CARD_BEAT : held;
  const cardFrames = Math.max(1, Math.ceil(length * fps - EPSILON)), frames = takeFrames + cardFrames;
  return {
    take: { frames: takeFrames, end: takeEnd },
    card: { start: takeEnd, end: frames / fps, frames: cardFrames },
    frames, seconds: frames / fps, lines: all, problems,
  };
}

/**
 * The subtitle cues of the Lines `timing` placed (finalTiming's, each Line with its `rows`), as the Edit's
 * `subtitles` item lays them out: the Take's ending by the end of the Take, so none stays over the End card,
 * and the End card's by the end of the Final.
 */
export const finalCues = (lines, subtitles, timing) => [
  ...cuesFor(lines.filter(line => !onEndCard(line)), subtitles, timing.take.end),
  ...cuesFor(lines.filter(onEndCard), subtitles, timing.seconds),
];

/** Each placed Line as render.json and verify report it: `{ id, start, duration }`, an End card Line with its `endCard`. */
export const lineReport = ({ id, start, duration, endCard }) => ({ id, start, duration, ...(endCard !== undefined && { endCard }) });
