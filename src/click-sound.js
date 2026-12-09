/**
 * Click sounds: a short, quiet sound the Final plays as each press goes down, shared by Node and the
 * render page. Pure functions, no imports.
 *
 * The Edit's `clickSound` is `false`, or `{ volume, src? }`: CueTake's own click, or the sound file `src`
 * names (relative to the Look or Take, ADR 0005), at `volume`. It plays over Lines and Sound, unducked.
 */

/**
 * What stops the Edit's `clickSound` from playing, which Render and verify refuse: anything but `false`
 * or an object, a volume that is not a number of 0 or more, or a `src` that names no file.
 */
export function clickSoundProblems(clickSound) {
  if (clickSound === false) return [];
  if (clickSound === null || typeof clickSound !== 'object' || Array.isArray(clickSound)) return [`clickSound is ${JSON.stringify(clickSound)}; use false for none, or { "volume": 0.25 }, with "src" naming a sound file of your own`];
  const { volume, src } = clickSound;
  return [
    !(typeof volume === 'number' && volume >= 0) && `clickSound.volume is ${JSON.stringify(volume)}; use a number of 0 or more`,
    src !== undefined && !(typeof src === 'string' && /\.[^./\\]+$/.test(src)) && `clickSound.src is ${JSON.stringify(src)}; name a sound file with its extension, relative to the Look or Take`,
  ].filter(Boolean);
}

/**
 * The Final seconds where a click sound plays, in order: once per press the Timeline recorded (`events`),
 * as its button goes down, a drag at its start, placed by the Take's time map `map`. A press inside a
 * fast-forward plays none, as Lines and Sound never play sped up.
 */
export function clickPlays(events, map) {
  return events.filter(event => event.type === 'click' || event.type === 'drag').map(event => map.outputAt(event.t))
    .filter(start => !map.spans.some(span => start >= span.start && start < span.end))
    .sort((a, b) => a - b);
}

/** Seconds CueTake's own click lasts. */
export const CLICK_LENGTH = 0.03;

/**
 * CueTake's own click as mono samples at `sampleRate`, peaking at 0.8: a tap of high noise over a short
 * tick near 3 kHz, gone in CLICK_LENGTH, like a trackpad's click. The same samples every time.
 */
export function clickSamples(sampleRate) {
  const samples = new Float32Array(Math.round(CLICK_LENGTH * sampleRate));
  let seed = 7, previous = 0;
  for (let i = 0; i < samples.length; i++) {
    const t = i / sampleRate;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    // White noise less the sample before it keeps the tap's highs, so it reads as a click rather than a thud.
    const noise = seed / 2 ** 32 - 0.5, tap = (noise - previous) * Math.exp(-t / 0.0007);
    previous = noise;
    const tick = (Math.sin(2 * Math.PI * 2900 * t) + 0.5 * Math.sin(2 * Math.PI * 4700 * t)) * Math.exp(-t / 0.004);
    // Short ramps in keep the tap and the tick from starting on a step, and the last 5 ms fade both to silence.
    const release = Math.min(1, (CLICK_LENGTH - t) / 0.005);
    samples[i] = (tap * Math.min(1, t / 0.0003) + 0.6 * tick * Math.min(1, t / 0.001)) * release;
  }
  const peak = samples.reduce((most, v) => Math.max(most, Math.abs(v)), 0);
  return samples.map(v => v * 0.8 / peak);
}
