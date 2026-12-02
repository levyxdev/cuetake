/**
 * Where the Final lets the viewer hear the Sound each Tab recorded (ADR 0014), shared by Node and the
 * render page. Pure functions, no imports.
 *
 * The Edit's `sound` is `{ volume, heard: [{ start, end? }] }`: each span in Source seconds, lasting to
 * the end of the Take when it has no `end`, and the Sound of every Tab mixed in it at `volume`.
 */

/** Seconds of the Final over which a span of Sound fades in at its start and out at its end. */
export const SOUND_FADE = 0.05;
const EPSILON = 0.005;

/** What stops the Edit's Sound from playing: a bad volume, or a span that starts before the Take, ends before it starts or overlaps another. */
export function soundProblems({ volume, heard } = {}) {
  const problems = [];
  if (!(typeof volume === 'number' && volume >= 0)) problems.push(`sound.volume is ${JSON.stringify(volume)}; use a number of 0 or more, 1 as recorded`);
  if (!Array.isArray(heard)) return [...problems, `sound.heard is ${JSON.stringify(heard)}; use a list of spans such as { "start": 2, "end": 5 } in seconds`];
  const name = span => `The span of Sound ${typeof span?.start === 'number' ? `from ${span.start.toFixed(2)} s` : JSON.stringify(span)}`;
  const timed = [];
  for (const span of heard) {
    if (!(typeof span?.start === 'number' && Number.isFinite(span.start))) { problems.push(`${name(span)} needs a start in seconds`); continue; }
    if (span.start < 0) problems.push(`${name(span)} starts before the Take; give it a start of 0 s or later`);
    if (span.end !== undefined && !(typeof span.end === 'number' && span.end > span.start)) { problems.push(`${name(span)} needs an end after its start, in seconds, or none to last to the end`); continue; }
    timed.push(span);
  }
  const sorted = timed.sort((a, b) => a.start - b.start);
  for (const [i, span] of sorted.entries()) {
    const next = sorted[i + 1];
    if (next && next.start < (span.end ?? Infinity) - EPSILON) problems.push(`${name(span)} overlaps the one from ${next.start.toFixed(2)} s`);
  }
  return problems;
}

/**
 * The spans of `heard` in Final time, by the time map `map` of a Take `duration` Source seconds long,
 * in order, each to its end or the end of the Take, with the Source time it starts `from`; one that never
 * overlaps a fast-forward lasts as long as in the Source. A span that starts after the Take is left out.
 */
export function heardInFinal(heard, map, duration) {
  return heard.filter(span => span.start < duration).sort((a, b) => a.start - b.start)
    .map(span => ({ start: map.outputAt(span.start), end: map.outputAt(Math.min(span.end ?? duration, duration)), from: span.start }));
}
