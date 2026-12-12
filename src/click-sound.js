/**
 * Click sounds: a short, quiet sound the Final plays as each press goes down and a lighter one as it comes
 * up, shared by Node and the render page. Pure functions, no imports.
 *
 * The Edit's `clickSound` is `false`, or `{ volume, src? }`: CueTake's own click, or the sound file `src`
 * names (relative to the Look or Take, ADR 0005), at `volume`; a release plays at RELEASE of it, and either
 * at UNDER_LINE of that while a Line speaks.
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

/** How loud a release plays, as a share of the press's volume: a button coming up is lighter than one going down. */
export const RELEASE = 0.5;

/** How loud a click sound plays while a Line speaks, as a share of its volume: 6 dB lower, so it never covers the voice. */
export const UNDER_LINE = 0.5;

/**
 * Where a click sound plays, in order: `{ at, release, ducked }` twice per press the Timeline recorded
 * (`events`), `at` the Final second its button goes down and then comes up (`release`), a drag's at its grab
 * and its drop, a switch's as it presses the tab in the strip, placed by the Take's time map `map`. `ducked` marks one while one of the placed `lines`
 * ([{ start, duration }] in Final seconds) speaks. None plays inside a fast-forward, as Lines and Sound
 * never play sped up.
 */
export function clickPlays(events, map, lines = []) {
  return events.filter(event => event.type === 'click' || event.type === 'drag' || event.type === 'switch')
    .flatMap(event => [{ t: event.press ?? event.t, release: false }, ...(event.end === undefined ? [] : [{ t: event.end, release: true }])])
    .map(({ t, release }) => ({ at: map.outputAt(t), release }))
    .filter(({ at }) => !map.spans.some(span => at >= span.start && at < span.end))
    .sort((a, b) => a.at - b.at)
    .map(play => ({ ...play, ducked: lines.some(line => play.at >= line.start && play.at < line.start + line.duration) }));
}

/** Seconds CueTake's own click lasts. */
export const CLICK_LENGTH = 0.04;

/**
 * CueTake's own click as mono samples at `sampleRate`, peaking at 0.8: a muted tap, like a key or a mouse
 * button, of low-passed noise over a short knock falling from 520 to 380 Hz, gone in CLICK_LENGTH. With
 * `release`, the lighter tap of the button coming up: the same, a quarter higher and shorter. The same
 * samples every time.
 */
export function clickSamples(sampleRate, release = false) {
  const k = release ? 1.25 : 1, samples = new Float32Array(Math.round(CLICK_LENGTH * sampleRate));
  // A two-pole low-pass (RBJ) at 2600 Hz takes the hiss off the noise, which then reads as a tap rather than a tick.
  const w = 2 * Math.PI * 2600 * k / sampleRate, cos = Math.cos(w), alpha = Math.sin(w) / 1.6, a0 = 1 + alpha;
  const [b0, b1, a1, a2] = [(1 - cos) / 2 / a0, (1 - cos) / a0, -2 * cos / a0, (1 - alpha) / a0];
  let seed = release ? 31 : 7, x1 = 0, x2 = 0, y1 = 0, y2 = 0, phase = 0;
  for (let i = 0; i < samples.length; i++) {
    const t = i / sampleRate;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const x = seed / 2 ** 32 - 0.5, y = b0 * x + b1 * x1 + b0 * x2 - a1 * y1 - a2 * y2;
    [x2, x1, y2, y1] = [x1, x, y1, y];
    // The knock's pitch falls fast from 520 to 380 Hz (times k), as a struck body's does.
    phase += 2 * Math.PI * k * (380 + 140 * Math.exp(-t / 0.004)) / sampleRate;
    const knock = Math.sin(phase) * Math.exp(-t * k / 0.007) * Math.min(1, t / 0.0005);
    // A ramp in over 0.3 ms keeps the tap from starting on a step, and the last 4 ms fade it to silence.
    const fade = Math.min(1, t / 0.0003, (CLICK_LENGTH - t) / 0.004);
    samples[i] = (y * Math.exp(-t * k / 0.003) + 0.35 * knock) * fade;
  }
  const peak = samples.reduce((most, v) => Math.max(most, Math.abs(v)), 0);
  return samples.map(v => v * 0.8 / peak);
}
