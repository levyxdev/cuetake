/**
 * Where the Final lets the viewer hear the Sound each Tab recorded (ADR 0014), shared by Node and the
 * render page. Pure functions, no imports.
 *
 * The Edit's `sound` is `{ volume, heard: [{ start, end? }] }`: each span in Source seconds, lasting to
 * the end of the Take when it has no `end`, and the Sound of every Tab mixed in it at `volume`.
 */

/** Seconds of the Final over which a span of Sound fades in at its start and out at its end. */
export const SOUND_FADE = 0.05;
/**
 * Seconds a Tab's Sound reaches its Source after the picture it goes with, which Render takes back. Chromium's
 * path from the page's audio to tab capture adds it whatever plays the Sound: 53–86 ms on a Mac and on Linux,
 * headless and headed, with or without an output device (#69). An `<audio>` element adds its own start, about
 * 50 ms more, which a visitor waits for too, so it stays. The floor, not the median, so Sound is never early by
 * more than a few milliseconds.
 */
export const SOUND_LAG = 0.06;
const EPSILON = 0.005;
const seconds = s => `${s.toFixed(2)} s`;
const named = span => `The span of Sound ${typeof span?.start === 'number' ? `from ${seconds(span.start)}` : JSON.stringify(span)}`;

/**
 * What stops the Edit's `sound` from being heard as placed, which Render and verify both refuse: first
 * what is wrong in `sound` itself (formatProblems), then, if nothing is, where its spans fall in the Take
 * (placementProblems). `take` is `{ map, duration, lines, fastForward }`: the Take's time map and its length
 * in Source seconds, its placed Lines in Final time, and its fast-forwards in Source time.
 */
export function soundProblems(sound, take) {
  const problems = formatProblems(sound);
  return problems.length ? problems : placementProblems(sound.heard, take);
}

/** A bad volume, or a span that starts before the Take, ends before it starts or overlaps another. */
function formatProblems({ volume, heard } = {}) {
  const problems = [];
  if (!(typeof volume === 'number' && volume >= 0)) problems.push(`sound.volume is ${JSON.stringify(volume)}; use a number of 0 or more, 1 as recorded`);
  if (!Array.isArray(heard)) return [...problems, `sound.heard is ${JSON.stringify(heard)}; use a list of spans such as { "start": 2, "end": 5 } in seconds`];
  const timed = [];
  for (const span of heard) {
    if (!(typeof span?.start === 'number' && Number.isFinite(span.start))) { problems.push(`${named(span)} needs a start in seconds`); continue; }
    if (span.start < 0) problems.push(`${named(span)} starts before the Take; give it a start of 0 s or later`);
    if (span.end !== undefined && !(typeof span.end === 'number' && span.end > span.start)) { problems.push(`${named(span)} needs an end after its start, in seconds, or none to last to the end`); continue; }
    timed.push(span);
  }
  const sorted = timed.sort((a, b) => a.start - b.start);
  for (const [i, span] of sorted.entries()) {
    const next = sorted[i + 1];
    if (next && next.start < (span.end ?? Infinity) - EPSILON) problems.push(`${named(span)} overlaps the one from ${seconds(next.start)}`);
  }
  return problems;
}

/**
 * Each span of `heard` that starts at or after the end of the Take, or overlaps a placed Line, in Final
 * time, or a fast-forward, in Source time, with the seconds involved.
 */
function placementProblems(heard, { lines, fastForward, ...take }) {
  const problems = heard.filter(span => span.start >= take.duration).sort((a, b) => a.start - b.start)
    .map(span => `${named(span)} starts at or after the end of the Take, at ${seconds(take.duration)}, so it is never heard; start it earlier, or remove it`);
  for (const span of heardInFinal(heard, take)) {
    const name = named({ start: span.from });
    for (const line of [...lines].sort((a, b) => a.start - b.start)) {
      const overlap = Math.min(span.end, line.start + line.duration) - Math.max(span.start, line.start);
      if (overlap > EPSILON) problems.push(`${name} overlaps Line '${line.id}' by ${seconds(overlap)} of the Final; end the span before the Line, or start it after`);
    }
    for (const forward of [...fastForward].sort((a, b) => a.start - b.start)) {
      const overlap = Math.min(span.until, forward.end) - Math.max(span.from, forward.start);
      if (overlap > EPSILON) problems.push(`${name} overlaps the fast-forward from ${seconds(forward.start)} by ${seconds(overlap)} of the Source; end the span before the fast-forward, or start it after`);
    }
  }
  return problems;
}

/**
 * The spans of `heard` in Final time, by the time map `map` of a Take `duration` Source seconds long, in
 * order, each to its end or the end of the Take, with the Source seconds it starts `from` and lasts
 * `until`; one that never overlaps a fast-forward lasts as long as in the Source. A span that starts
 * after the Take is left out.
 */
export function heardInFinal(heard, { map, duration }) {
  return heard.filter(span => span.start < duration).sort((a, b) => a.start - b.start).map(span => {
    const until = Math.min(span.end ?? duration, duration);
    return { start: map.outputAt(span.start), end: map.outputAt(until), from: span.start, until };
  });
}

/** Seconds of the Final over which verify measures the audio's level. */
export const LEVEL_BLOCK = 0.1;
/** The level in dB of full scale below which a span of Sound counts as nearly silent, at its loudest moment. */
const SILENT_DB = -50;
const decibels = power => 10 * Math.log10(power);

/** The mean square of each LEVEL_BLOCK of mono `samples` at `sampleRate`, for verify to measure the Final's audio by. */
export function audioPowers(samples, sampleRate) {
  const size = Math.round(LEVEL_BLOCK * sampleRate), powers = [];
  for (let at = 0; at < samples.length; at += size) {
    const block = samples.subarray(at, at + size);
    powers.push(block.reduce((sum, v) => sum + v * v, 0) / block.length);
  }
  return powers;
}

/** The powers of the blocks whose middle lies in a span of `spans` ([{ start, end }] in Final seconds). */
const powersIn = (powers, spans) => powers.filter((_, i) => spans.some(({ start, end }) => (i + 0.5) * LEVEL_BLOCK >= start && (i + 0.5) * LEVEL_BLOCK < end));
/** The powers of every block that overlaps `span` ({ start, end } in Final seconds), however short it is. */
const powersOver = (powers, { start, end }) => powers.filter((_, i) => i * LEVEL_BLOCK < end && (i + 1) * LEVEL_BLOCK > start);

/**
 * The level in dB of `powers` while they sound, gated as EBU R128 gates loudness: blocks under -70 dB, then
 * those 10 dB under the mean of the rest, are left out, so pauses between words or sounds do not lower it.
 * Null when nothing sounds.
 */
function level(powers) {
  const mean = list => list.reduce((sum, p) => sum + p, 0) / list.length;
  const sounding = powers.filter(p => decibels(p) >= -70);
  if (!sounding.length) return null;
  const gate = mean(sounding) / 10;
  return decibels(mean(sounding.filter(p => p >= gate)));
}

/**
 * What verify warns about the Sound the Final plays, from its audio's `powers` (audioPowers): each span of
 * `heard` (heardInFinal) that is nearly silent, and how much louder or quieter than the Lines (`lines`, in
 * Final time with their durations) the Sound is at `volume`. Spans of Sound and Lines never overlap, so each
 * is measured where it alone plays. `powers` is null when the audio could not be measured, which it warns
 * about instead. Never a reason to fail the Take.
 */
export function soundWarnings({ volume, heard, lines, powers }) {
  if (!heard.length) return [];
  if (!powers) return ["The Sound in the heard spans could not be measured, since the browser did not decode the Final's audio as a whole, so verify cannot tell whether a span is nearly silent or how loud it is against the Lines. Play the Final and listen to each span."];
  const warnings = [];
  for (const span of heard) {
    const loudest = Math.max(...powersOver(powers, span));
    if (!(decibels(loudest) >= SILENT_DB)) warnings.push(`The span of Sound from ${span.from.toFixed(2)} s (${span.start.toFixed(2)} to ${span.end.toFixed(2)} s of the Final) is nearly silent: its Sound may have been blocked or never started. Start it with a click in the Scenario before d.unmute(), or move or remove the span in sound.heard.`);
  }
  const sound = level(powersIn(powers, heard));
  const spoken = level(powersIn(powers, lines.map(({ start, duration }) => ({ start, end: start + duration }))));
  if (sound !== null && spoken !== null) {
    const difference = sound - spoken, matching = +(volume * 10 ** (-difference / 20)).toFixed(2);
    warnings.push(`The Sound in the heard spans is ${Math.abs(difference).toFixed(1)} dB ${difference >= 0 ? 'louder' : 'quieter'} than the Lines; sound.volume ${matching} would make it as loud as them.`);
  }
  return warnings;
}
