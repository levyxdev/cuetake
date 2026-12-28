import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';

/** FFmpeg, and what the `film` commands measure of a sound with it (ADR 0025). */

export const SAMPLE_RATE = 48000;
// The loudness of social media. Peaks are held well under -1 dBTP: the render's AAC encoder raises them, and HyperFrames turns the whole mix down when one then passes it.
export const LOUDNESS = -14, PEAK = -3;
export const STEREO = `aresample=${SAMPLE_RATE},aformat=sample_fmts=fltp:channel_layouts=stereo`;

/** Runs `command`; resolves with what it wrote to both outputs, `out` as text and `bytes`, refused with its last lines when it fails. */
export const run = (command, args) => new Promise((done, fail) => {
  const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] }), chunks = [];
  let log = '';
  child.stdout.on('data', chunk => { chunks.push(chunk); });
  child.stderr.on('data', chunk => { log += chunk; });
  child.on('error', error => fail(error.code === 'ENOENT' ? new Error(`${command} is not installed; a Film needs FFmpeg`) : error));
  child.on('close', code => code === 0 ? done({ bytes: Buffer.concat(chunks), get out() { return this.bytes.toString(); }, log }) : fail(new Error(`${command} failed: ${log.trim().split('\n').slice(-3).join('\n')}`)));
});
export const ffmpeg = (...args) => run('ffmpeg', ['-hide_banner', '-nostats', '-y', ...args]);
export const fixed = (n, digits = 3) => +n.toFixed(digits);
/** The samples of a sound, heard through `filter`, as numbers from -1 to 1, its channels side by side. */
export async function samplesOf(file, rate, channels, filter) {
  const { bytes } = await run('ffmpeg', ['-v', 'error', '-i', file, '-vn', ...(filter ? ['-af', filter] : []), '-ac', String(channels), '-ar', String(rate), '-f', 'f32le', '-']), frame = 4 * channels;
  return new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length - bytes.length % frame));
}

/** The seconds a sound or video lasts. */
export const lengthOf = async file => Number((await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file])).out);

/** The loudness in LUFS and true peak in dBTP of a sound, or of the `part` of it FFmpeg's options name, heard through `filter`; null when it is silent. */
export async function loudnessOf(file, part = [], filter) {
  // Loudness is measured over 0.4 s at a time, so what may be shorter, a Line or a part, is repeated to fill it.
  const { log } = await ffmpeg(...part, '-i', file, '-vn', '-af', `${filter ? `${filter},` : ''}${part.length ? 'aloop=loop=8:size=2147483647,' : ''}ebur128=peak=true:framelog=quiet`, '-f', 'null', '-');
  const summary = log.split('Summary:').pop(), read = pattern => Number(summary.match(pattern)?.[1] ?? NaN);
  const loudness = read(/I:\s+(-?[\d.]+) LUFS/), peak = read(/Peak:\s+(-?[\d.]+) dBFS/);
  return loudness > -70 && Number.isFinite(peak) ? { loudness, peak } : null;
}

/** The root of the mean power of samples, from one to another. */
export const meanOf = (samples, from = 0, to = samples.length) => { let sum = 0; for (let i = from; i < to; i++) sum += (samples[i] ?? 0) ** 2; return Math.sqrt(sum / Math.max(1, to - from)); };

/** Runs `jobs` a few at a time, so that checking a Film leaves the computer usable. */
export async function few(jobs) {
  const queue = [...jobs.entries()], results = [];
  await Promise.all(Array.from({ length: Math.min(4, Math.max(1, availableParallelism() >> 1)) }, async () => {
    for (let next; (next = queue.shift());) results[next[0]] = await next[1]();
  }));
  return results;
}
