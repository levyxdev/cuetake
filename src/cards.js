/**
 * The Start card, the End card and the Final's timing, shared by Node and the render page.
 *
 * The Edit's `startCard` and `endCard` are items like the Title: a stylesheet (`css`) laying out the Take's
 * words (`html`) and `logo` (an image file) over the whole Final, and a shader (`shader`) composing each frame
 * of it from that layout, the Background and a frame of the Take, held. The Start card opens the Final before
 * the Take starts, holding its first frame, and hands over to it; the End card closes the Final after the
 * Take's last frame, holding that one. CueTake reads `seconds`, how long a card holds without Lines of its
 * own; the rest are custom properties for its stylesheet and parameters for its shader, which says how the
 * card and the Take come and go. Without `css`, or without words or a logo, the Final starts or ends with the Take.
 *
 * A Line is spoken on the Start card, `startCard` seconds after the Final starts, in the Take, at its `start`
 * in Source time, or on the End card, `endCard` seconds after the End card appears, since a card has no Source
 * time. A card holds until its last Line ends, plus CARD_BEAT, so the picture follows the voice; no Line runs
 * from a card into the Take or from the Take into a card. The Final's time map opens with the Start card
 * (time-map.js), so every Final time counts from it.
 */
import { cuesFor, lineProblems } from './narration.js';
import { linesInFinal, timeMap } from './time-map.js';

/** Each card's key in the Edit and on a Line, and its name. */
export const CARDS = { startCard: 'Start card', endCard: 'End card' };
/** What CueTake reads of a card that does not name it. */
export const CARD = { seconds: 3 };
/** Seconds a card holds after its last Line ends. */
export const CARD_BEAT = 1;
const EPSILON = 1e-6;
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);

/** Where `line` is spoken: each of `start` (the Take), `startCard` and `endCard` it names. */
export const placesOf = line => ['start', ...Object.keys(CARDS)].filter(key => line[key] !== undefined);
/** The card `line` is spoken on, `startCard` or `endCard`, or null for one spoken in the Take; once placed, a card's Line has a `start` in Final time too. */
export const cardOf = line => Object.keys(CARDS).find(key => line[key] !== undefined) ?? null;
/** Where the Edit places `line`: `{ startCard }` or `{ endCard }` on a card, else `{ start }` in the Take. */
export const placeOf = line => { const key = cardOf(line) ?? 'start'; return { [key]: line[key] }; };

/** Whether `item`, the Edit's `startCard` or `endCard`, shows one: a stylesheet with words or a logo to lay out. */
export const showsCard = item => isObject(item) && item.css !== undefined && item.css !== false && (item.html !== undefined || item.logo !== undefined);

/** What stops the card `item` (the Edit's `key`) from showing: a length CueTake cannot read. None when it shows none. */
export function cardProblems(item, key) {
  if (!showsCard(item)) return [];
  const { seconds: length } = { ...CARD, ...item };
  return typeof length === 'number' && length > 0 ? [] : [`${key}.seconds is ${JSON.stringify(length)}; use the seconds of the Final it holds, more than 0`];
}

/** How many frames at `fps` a card holds: until its last Line ends plus CARD_BEAT, or its `seconds` without Lines. */
function cardFrames(item, lines, from, fps) {
  const length = lines.length ? Math.max(...lines.map(line => line.start + line.duration)) - from + CARD_BEAT : { ...CARD, ...item }.seconds;
  return Math.max(1, Math.ceil(length * fps - EPSILON));
}

/**
 * The Final of a Take `duration` Source seconds long with the Edit's `fastForward` spans, at `fps`, its
 * `startCard` and `endCard` and its `lines`, each `{ id, start }`, `{ id, startCard }` or `{ id, endCard }`
 * with its `duration`:
 * - `map`: its time map (time-map.js), opening with the Start card;
 * - `startCard` and `endCard`: each card's `start`, `end` and `frames`, or null when it shows none;
 * - `take`: the Final seconds the Take `start`s and `end`s at;
 * - `frames` and `seconds`: the whole Final;
 * - `lines`: each Line with its `start` in Final time, a card's Line keeping its `startCard` or `endCard`;
 * - `problems`: what stops the Lines or the cards from playing as placed, each naming what it is about.
 */
export function finalTiming({ fastForward = [], duration, fps, startCard = false, endCard = false, lines = [] }) {
  const items = { startCard, endCard }, problems = [];
  const shows = Object.fromEntries(Object.entries(items).map(([key, item]) => {
    const issues = cardProblems(item, key);
    problems.push(...issues);
    return [key, showsCard(item) && !issues.length];
  }));
  const names = { start: 'a start in the Take', ...Object.fromEntries(Object.entries(CARDS).map(([key, name]) => [key, `one on the ${name}`])) };
  for (const line of lines) {
    const places = placesOf(line);
    if (places.length > 1) problems.push(`Line '${line.id}' has ${places.map(key => names[key]).join(' and ')}; keep one`);
  }
  const placed = lines.filter(line => placesOf(line).length === 1);
  const onCard = key => placed.filter(line => line[key] !== undefined).filter(line => {
    if (!(typeof line[key] === 'number' && line[key] >= 0)) problems.push(`Line '${line.id}' has ${key} ${JSON.stringify(line[key])}; use the seconds after the ${CARDS[key]} appears that it starts, 0 or more`);
    else if (!showsCard(items[key])) problems.push(`Line '${line.id}' is placed on the ${CARDS[key]}, but the Edit shows none: give ${key} a stylesheet and words, or place the Line in the Take`);
    else return shows[key];
    return false;
  });
  // The Start card first, since the Take starts when it ends.
  const opening = onCard('startCard').map(line => ({ ...line, start: line.startCard }));
  problems.push(...lineProblems(opening, Infinity));
  const startFrames = shows.startCard ? cardFrames(startCard, opening, 0, fps) : 0, takeStart = startFrames / fps;
  const map = timeMap(fastForward, duration, takeStart);
  // The map's `duration` is the Final second the Take ends at, its frames counted from the Final's first.
  const untilTakeEnds = Math.round(map.duration * fps), takeEnd = untilTakeEnds / fps;
  const inTake = linesInFinal(placed.filter(line => line.start !== undefined), map);
  problems.push(...inTake.problems, ...lineProblems(inTake.lines, takeEnd, shows.endCard ? 'the Take' : 'the Final'));
  const closing = onCard('endCard').map(line => ({ ...line, start: takeEnd + line.endCard }));
  problems.push(...lineProblems(closing, Infinity));
  const endFrames = shows.endCard ? cardFrames(endCard, closing, takeEnd, fps) : 0, frames = untilTakeEnds + endFrames;
  return {
    map,
    startCard: shows.startCard ? { start: 0, end: takeStart, frames: startFrames } : null,
    take: { start: takeStart, end: takeEnd },
    endCard: shows.endCard ? { start: takeEnd, end: frames / fps, frames: endFrames } : null,
    frames, seconds: frames / fps, lines: [...opening, ...inTake.lines, ...closing], problems,
  };
}

/**
 * The subtitle cues of the Lines `timing` placed (finalTiming's, each Line with its `rows`), as the Edit's
 * `subtitles` item lays them out: the Start card's ending by the start of the Take, the Take's by its end,
 * so none stays over a card, and the End card's by the end of the Final.
 */
export const finalCues = (lines, subtitles, timing) => [
  ...cuesFor(lines.filter(line => cardOf(line) === 'startCard'), subtitles, timing.take.start),
  ...cuesFor(lines.filter(line => cardOf(line) === null), subtitles, timing.take.end),
  ...cuesFor(lines.filter(line => cardOf(line) === 'endCard'), subtitles, timing.seconds),
];

/** Each placed Line as render.json and verify report it: `{ id, start, duration }`, a card's Line with its `startCard` or `endCard`. */
export const lineReport = ({ id, start, duration, startCard, endCard }) => ({ id, start, duration, ...(startCard !== undefined && { startCard }), ...(endCard !== undefined && { endCard }) });
