/**
 * Narration timing and Subtitles, shared by Node and the render page. Pure functions, no imports.
 *
 * A placed Line is `{ id, text, start, duration, words?, phrases?, language, rows }`: `start` is
 * seconds of Source time, `duration` is measured from its audio, each word is `{ text, start, end }`
 * in seconds from the start of the Line's audio, `phrases` are its text cut where the agent lets a
 * row break, `language` is its Narration's, and `rows` is its text as subtitle rows. Node breaks the
 * rows once (`withRows`) and hands them to the render page, so the burned-in Subtitles and the
 * subtitle files agree. Subtitle cues are
 * `{ id, start, end, rows }`, `id` naming their Line.
 */

const CJK_CHARS = '⺀-鿿豈-﫿＀-￯';
const CJK = new RegExp(`[${CJK_CHARS}]`, 'u');
/** Spaces, a run of CJK text, or a run of other non-space characters. */
const RUNS = new RegExp(`\\s+|[${CJK_CHARS}]+|[^\\s${CJK_CHARS}]+`, 'gu');
const SENTENCE_END = /[.!?。！？…]["'”’）)]*$/u;
const CLAUSE_END = /[,;:，、；：—–]["'”’）)]*$/u;
// Closing punctuation never starts a row; it joins what it follows.
const CLOSING = /^[.,;:!?)\]}'"”’。，、；：！？）》」』…]/u;
// Opening punctuation never ends a row; what follows it joins it.
const OPENING = /[(\[{“‘（《「『【〈]$/u;
/** The characters that are spoken, which word timings count: no spaces or punctuation. */
const spoken = text => Array.from(text.replace(/[\s\p{P}\p{S}]/gu, '')).length;
const length = text => Array.from(text).length;
// Punctuation a row drops before a closing quote, as at its end.
const BEFORE_CLOSE = '(?=[」』”’）》]|$)';
/**
 * How subtitles in each language punctuate a row, as Netflix's timed text style guides say: each
 * pair replaces a pattern. Simplified Chinese uses no commas or full stops, a space standing for one
 * inside a row; Traditional Chinese keeps commas inside a row but no full stops; Japanese has a
 * half-width space for 、 and a full-width one for 。 and after a ？ or ！ that a sentence follows;
 * Korean has a comma between two sentences of a row. None ends a row on a comma or full stop. Other
 * languages keep their punctuation.
 */
const PUNCTUATION = [
  [/^zh-(hant|tw|hk|mo)\b/i, [[new RegExp(`。+${BEFORE_CLOSE}`, 'gu'), ''], [/。+/gu, ' '], [/[，、；：]+$/u, '']]],
  [/^zh\b/i, [[new RegExp(`[，。；]+${BEFORE_CLOSE}`, 'gu'), ''], [/[，。；]+/gu, ' '], [/[、：]+$/u, '']]],
  [/^ja\b/i, [[new RegExp(`[、。]+${BEFORE_CLOSE}`, 'gu'), ''], [/。+/gu, '　'], [/、+/gu, ' '], [/([？！])(?=[^\s？！」』”’）》])/gu, '$1　']]],
  [/^ko\b/i, [[/(?<!\.)\.(?=\s)/gu, ','], [/(?<!\.)[.,]$/u, '']]],
];
/** A row punctuated as subtitles in `language` are; a row that would be left empty stays as it is. */
const asShown = (row, language) => (PUNCTUATION.find(([tag]) => tag.test(language ?? ''))?.[1] ?? [])
  .reduce((text, [pattern, by]) => text.replace(pattern, by), row) || row;

/** Whether `text` (or a language tag such as zh-CN) is written without spaces between words. */
export const isCjk = (text, language) => /^(zh|ja|ko)\b/i.test(language ?? '') || CJK.test(text);

/** Whether `piece` belongs to the atom before it: closing punctuation, or what an opening quote opens. */
const joinsLast = (last, piece) => CLOSING.test(piece) || OPENING.test(last.text);

/**
 * The text broken into atoms that rows never split: a CJK character or a run of other non-space
 * characters, cut where a Phrase ends, with any punctuation that clings to it. `space` marks a space
 * before the atom, and `phrase` a Phrase ending after it.
 */
function atoms(text, phrases) {
  const ends = new Set(), list = [];
  let at = 0;
  for (const phrase of phrases ?? []) ends.add(at += phrase.length);
  const add = (piece, end, cjk) => {
    const last = list.at(-1);
    if (last && !last.spaceAfter && joinsLast(last, piece)) Object.assign(last, { text: last.text + piece, phrase: ends.has(end) });
    else list.push({ text: piece, space: Boolean(last?.spaceAfter), cjk, phrase: ends.has(end) });
  };
  for (const { 0: run, index } of text.matchAll(RUNS)) {
    if (/^\s+$/u.test(run)) {
      const last = list.at(-1);
      if (last) { last.spaceAfter = true; for (let i = index; i <= index + run.length; i++) if (ends.has(i)) last.phrase = true; }
      continue;
    }
    const cjk = CJK.test(run);
    let piece = '', end = index;
    for (const character of run) {
      piece += character; end += character.length;
      if (cjk || ends.has(end)) { add(piece, end, cjk); piece = ''; }
    }
    if (piece) add(piece, end, cjk);
  }
  return list;
}
/**
 * How good a break after `atom` is: sentence end, clause end, the end of a Phrase, a space, and last
 * between two characters.
 */
const breakScore = (atom, next) => SENTENCE_END.test(atom.text) ? 3 : CLAUSE_END.test(atom.text) ? 2
  : atom.phrase ? 1 : next.space ? 0.5 : 0;
const join = list => list.map((atom, i) => (i && atom.space ? ' ' : '') + atom.text).join('');

/**
 * The text as subtitle rows of at most `maxChars` characters, broken at the best place: a sentence
 * end after the first third of an even row, then a clause end or the end of one of its `phrases`
 * (ADR 0012) after its first half, then a space or two CJK characters nearest an even width, so a
 * Line one word too long does not leave that word alone on a row. Rows that do not fit their count take one
 * more row, all of them even again. A single word longer than a row gets a row of its own.
 */
export function subtitleRows(text, maxChars, phrases) {
  const list = atoms(text, phrases), total = length(text.trim());
  for (let count = Math.ceil(total / maxChars); ; count++) {
    const rows = rowsOf(list, maxChars, Math.min(maxChars, Math.ceil(total / count)));
    if (rows.length <= count) return rows;
  }
}

/**
 * Atoms as rows of at most `maxChars` characters, each broken as near `even` as its best break
 * allows, at the fuller row of two equally near, so the Line keeps to fewer rows.
 */
function rowsOf(list, maxChars, even) {
  const least = { 3: even * 0.3, 2: even * 0.5, 1: even * 0.5 };
  const rows = [];
  let row = [];
  for (const atom of list) {
    row.push(atom);
    if (row.length < 2 || length(join(row)) <= maxChars) continue;
    let cut = row.length - 1, best = -1, distance = Infinity;
    for (let i = 0; i < row.length - 1; i++) {
      const score = breakScore(row[i], row[i + 1]), prefix = length(join(row.slice(0, i + 1)));
      if (prefix < (least[score] ?? 0)) continue;
      if (score > best || (score === best && Math.abs(prefix - even) <= distance)) { best = score; distance = Math.abs(prefix - even); cut = i + 1; }
    }
    rows.push(join(row.slice(0, cut)));
    row = row.slice(cut);
  }
  if (row.length) rows.push(join(row));
  return rows;
}

/**
 * When a Line's spoken characters are said, in seconds from the start of its audio: `start(k)` when
 * the `k`th begins and `end(k)` when the one before it ends. With word timings each character takes
 * an equal share of its word, so a pause between words shows as a gap; without, of the whole Line.
 */
function clock(line) {
  const total = spoken(line.text);
  if (!line.words?.length) { const at = k => line.duration * (total ? k / total : 0); return { start: at, end: at }; }
  const spans = [];
  let count = 0;
  for (const word of line.words) { const n = Math.max(1, spoken(word.text)); spans.push({ from: count, n, ...word }); count += n; }
  const at = (k, closing) => {
    const position = total ? k * count / total : 0;
    const span = spans.find(s => closing ? position <= s.from + s.n : position < s.from + s.n) ?? spans.at(-1);
    return span.start + (span.end - span.start) * Math.min(1, Math.max(0, (position - span.from) / span.n));
  };
  return { start: k => at(k, false), end: k => at(k, true) };
}

/**
 * Where `text` is said in `line`, a case-insensitive substring of its text found at or after
 * character `from`: `at` is seconds from the start of the Line's audio, by the clock Subtitles use,
 * and `next` is where to look for the next word.
 */
export function wordInLine(line, text, from = 0) {
  // A case-insensitive match on the text itself, so indices stay those of the text in every language.
  const pattern = new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'giu');
  pattern.lastIndex = from;
  const match = pattern.exec(line.text), index = match?.index ?? -1;
  if (index < 0) throw new Error(`Line '${line.id}' does not say '${text}'${from ? ' after the word before' : ''}; its text is "${line.text}"`);
  return { at: clock(line).start(spoken(line.text.slice(0, index))), next: index + match[0].length };
}

// CJK characters and Hangul jamo and syllables, a full em wide, though Korean rows break at spaces.
const WIDE = new RegExp(`[${CJK_CHARS}\\u1100-\\u11ff\\uac00-\\ud7af]`, 'u');
/** How wide `text`'s characters are on average, in ems: a wide character takes one, any other half of one. */
function emsPerCharacter(text) {
  const characters = Array.from(text);
  return characters.reduce((sum, character) => sum + (WIDE.test(character) ? 1 : 0.5), 0) / (characters.length || 1);
}

/**
 * How many characters a subtitle row of `text` holds in the Final `edit` describes: its Subtitles'
 * `maxChars` if named, otherwise what fits 90% of the Final's width, in 1080p units, at their
 * `fontSize` (else `fontSize`), by the average width of the Line's characters, at most 16 characters in
 * CJK text and 42 otherwise. Without an Edit or a font size, those 16 or 42.
 */
function rowChars(text, language, { output, subtitles } = {}, fontSize) {
  if (subtitles?.maxChars) return subtitles.maxChars;
  const most = isCjk(text, language) ? 16 : 42, size = subtitles?.fontSize ?? fontSize;
  if (!output || !size) return most;
  const width = output.width * 1080 / Math.min(output.width, output.height) * 9 / 10;
  return Math.max(1, Math.min(most, Math.floor(width / (size * emsPerCharacter(text)))));
}

/**
 * Lines with their text broken at their Phrases into subtitle rows as wide as the Final `edit`
 * describes allows (`rowChars`), each with the Narration's `language` its cues punctuate by.
 * `fontSize` is what the Subtitles draw at when the Edit names none: the built-in's, which Node reads
 * from styles.js.
 */
export const withRows = (lines, language, edit, fontSize) =>
  lines.map(line => ({ ...line, language, rows: subtitleRows(line.text, rowChars(line.text, language, edit, fontSize), line.phrases) }));

/**
 * Subtitle cues for placed Lines: each Line's `rows`, `maxRows` to a cue (a cue also ends after a
 * sentence), shown while they are spoken, each row punctuated as subtitles in its Line's language
 * are. A cue shorter than `minDuration` takes time from the next cue of its Line, or from the silence after
 * its Line, up to `end`, the end of the Final.
 */
export function subtitleCues(lines, { maxRows = 1, minDuration = 1, end = Infinity } = {}) {
  const cues = [];
  for (const line of [...lines].sort((a, b) => a.start - b.start)) {
    const said = clock(line), groups = [];
    for (const row of line.rows) {
      const last = groups.at(-1);
      if (last && last.length < maxRows && !SENTENCE_END.test(last.at(-1))) last.push(row); else groups.push([row]);
    }
    let k = 0;
    const own = groups.map(rows => {
      const n = rows.reduce((sum, row) => sum + spoken(row), 0);
      const cue = { id: line.id, start: line.start + said.start(k), end: line.start + (k + n >= spoken(line.text) ? line.duration : said.end(k + n)), rows: rows.map(row => asShown(row, line.language)) };
      k += n;
      return cue;
    });
    cues.push(...own);
  }
  for (const [i, cue] of cues.entries()) {
    if (cue.end - cue.start >= minDuration) continue;
    const next = cues[i + 1], want = cue.start + minDuration;
    if (next?.id === cue.id) cue.end = next.start = Math.min(want, Math.max(cue.end, (cue.start + next.end) / 2));
    else cue.end = Math.min(want, next ? Math.max(cue.end, next.start) : Math.max(cue.end, end));
  }
  return cues;
}

/** Whether the Edit's `subtitles` item draws them into the Final; otherwise they go only to the subtitle files. */
export const burnsIn = subtitles => Boolean(subtitles) && subtitles.burn !== false;

/** The cues of placed Lines as the Edit's `subtitles` item lays them out, ending by `end`; its `maxChars` already broke their rows. */
export const cuesFor = (lines, subtitles, end) => subtitleCues(lines, { maxRows: subtitles?.maxRows, minDuration: subtitles?.minDuration, end });

/**
 * What stops Lines from playing as placed: a Line overlapping the next one, starting before the
 * Take, or running past the end of the Final (`end` seconds). Each problem names its Line.
 */
export function lineProblems(lines, end) {
  const sorted = [...lines].sort((a, b) => a.start - b.start), problems = [];
  const seconds = s => `${s.toFixed(2)} s`;
  for (const [i, line] of sorted.entries()) {
    const next = sorted[i + 1], stops = line.start + line.duration;
    if (line.start < 0) problems.push(`Line '${line.id}' starts ${seconds(-line.start)} before the Take`);
    if (next && stops > next.start + 0.005) problems.push(`Line '${line.id}' overlaps '${next.id}' by ${seconds(stops - next.start)}`);
    if (stops > end + 0.005) problems.push(`Line '${line.id}' runs ${seconds(stops - end)} past the end of the Final`);
  }
  return problems;
}

/**
 * What stops the Edit's spans of Sound (`heard`, Source seconds, each lasting to the end of the Take
 * when it has no `end`) from being heard as placed (ADR 0014): a span that overlaps a placed Line, in
 * Final time by the time map `map`, or a `fastForward` span, in Source time. A Take is `duration`
 * Source seconds long; a span that starts after it is never heard. Each problem names its span.
 */
export function heardProblems(heard, { lines, fastForward, map, duration }) {
  const problems = [], seconds = s => `${s.toFixed(2)} s`;
  for (const span of heard.filter(span => span.start < duration).sort((a, b) => a.start - b.start)) {
    const name = `The span of Sound from ${seconds(span.start)}`, end = Math.min(span.end ?? duration, duration);
    const from = map.outputAt(span.start), to = map.outputAt(end);
    for (const line of [...lines].sort((a, b) => a.start - b.start)) {
      const overlap = Math.min(to, line.start + line.duration) - Math.max(from, line.start);
      if (overlap > 0.005) problems.push(`${name} overlaps Line '${line.id}' by ${seconds(overlap)} of the Final; end the span before the Line, or start it after`);
    }
    for (const forward of [...fastForward].sort((a, b) => a.start - b.start)) {
      const overlap = Math.min(end, forward.end) - Math.max(span.start, forward.start);
      if (overlap > 0.005) problems.push(`${name} overlaps the fast-forward from ${seconds(forward.start)} by ${seconds(overlap)} of the Source; end the span before the fast-forward, or start it after`);
    }
  }
  return problems;
}

/** Why a Line's Phrases do not join to its text (ADR 0012), naming the character where they part, or null. */
export function phraseProblem({ id, text, phrases }) {
  const said = Array.from(text), joined = Array.from(phrases.join(''));
  let at = 0;
  while (at < said.length && said[at] === joined[at]) at++;
  if (at === said.length && at === joined.length) return null;
  const from = list => list.slice(at, at + 8).join('') || 'nothing';
  return `Line '${id}' has Phrases that part from its text at character ${at + 1} (${from(joined)}, not ${from(said)}); write its Phrases again from its text`;
}
const stamp = (seconds, separator) => {
  const ms = Math.max(0, Math.round(seconds * 1000)), pad = (n, w = 2) => String(n).padStart(w, '0');
  return `${pad(Math.floor(ms / 3600000))}:${pad(Math.floor(ms / 60000) % 60)}:${pad(Math.floor(ms / 1000) % 60)}${separator}${pad(ms % 1000, 3)}`;
};
/** Cues as a SubRip (.srt) file. */
export const toSrt = cues => cues.map((cue, i) => `${i + 1}\n${stamp(cue.start, ',')} --> ${stamp(cue.end, ',')}\n${cue.rows.join('\n')}\n`).join('\n');
/** Cues as a WebVTT (.vtt) file. */
export const toVtt = cues => `WEBVTT\n\n${cues.map(cue => `${stamp(cue.start, '.')} --> ${stamp(cue.end, '.')}\n${cue.rows.join('\n')}\n`).join('\n')}`;
