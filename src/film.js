import fs from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { availableParallelism, tmpdir } from 'node:os';
import { dirname, join, parse, resolve } from 'node:path';
import { lineProblems } from './narration.js';

/**
 * What every Film needs beside its own code (ADR 0025): its music shaped to the story and out of the way of its
 * Narration, its mix brought to the loudness of social media, and the pictures and numbers to check it by. All
 * of it runs FFmpeg, which a Film needs anyway for HyperFrames.
 */

// Peaks are held well under -1 dBTP: the render's AAC encoder raises them, and HyperFrames turns the whole mix down when one then passes it.
const LOUDNESS = -14, PEAK = -3, SAMPLE_RATE = 48000;

/** Runs `command`; resolves with what it wrote to both outputs, `out` as text and `bytes`, refused with its last lines when it fails. */
const run = (command, args) => new Promise((done, fail) => {
  const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] }), chunks = [];
  let log = '';
  child.stdout.on('data', chunk => { chunks.push(chunk); });
  child.stderr.on('data', chunk => { log += chunk; });
  child.on('error', error => fail(error.code === 'ENOENT' ? new Error(`${command} is not installed; a Film needs FFmpeg`) : error));
  child.on('close', code => code === 0 ? done({ bytes: Buffer.concat(chunks), get out() { return this.bytes.toString(); }, log }) : fail(new Error(`${command} failed: ${log.trim().split('\n').slice(-3).join('\n')}`)));
});
const ffmpeg = (...args) => run('ffmpeg', ['-hide_banner', '-nostats', '-y', ...args]);
const fixed = (n, digits = 3) => +n.toFixed(digits);
/** The samples of a sound, heard through `filter`, as numbers from -1 to 1, its channels side by side. */
async function samplesOf(file, rate, channels, filter) {
  const { bytes } = await run('ffmpeg', ['-v', 'error', '-i', file, '-vn', ...(filter ? ['-af', filter] : []), '-ac', String(channels), '-ar', String(rate), '-f', 'f32le', '-']), frame = 4 * channels;
  return new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length - bytes.length % frame));
}

// The three bands beats are heard in, at a rate that holds them, and the seconds between two looks at their level.
const HEARD_RATE = 11025, HOP = 128, LOOK = HOP / HEARD_RATE;

/** The level of the lows, mids and highs of a sound at each look, in dB, and how much each rose since the look before. */
async function heardIn(file) {
  const { bytes } = await run('ffmpeg', ['-v', 'error', '-i', file, '-vn', '-filter_complex', `[0:a]aresample=${HEARD_RATE},aformat=sample_fmts=flt:channel_layouts=mono,asplit=3[a][b][c];[a]lowpass=f=140[l];[b]highpass=f=200,lowpass=f=1800[m];[c]highpass=f=2500[h];[l][m][h]amerge=inputs=3[out]`, '-map', '[out]', '-f', 'f32le', '-']);
  const samples = new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length - bytes.length % 12)), looks = Math.floor(samples.length / 3 / HOP);
  const levels = [0, 1, 2].map(band => Float32Array.from({ length: looks }, (_, i) => {
    let sum = 0;
    for (let n = i * HOP; n < (i + 1) * HOP; n++) sum += samples[n * 3 + band] ** 2;
    return 10 * Math.log10(sum / HOP + 1e-7);
  }));
  const rises = levels.map(level => level.map((v, i) => i ? Math.max(0, v - level[i - 1]) : 0));
  return { looks, levels, rises };
}

// The four octaves chords are heard in, from the A at 110 Hz, by semitone.
const SEMITONES = Array.from({ length: 48 }, (_, i) => 110 * 2 ** (i / 12));
/** How much each beat's harmony differs from the beat's before, 0 to 1: the angle between their twelve notes. */
function harmonyChanges(samples, first, beat, count) {
  const chords = Array.from({ length: count }, (_, k) => {
    const from = Math.max(0, Math.round((first + k * beat) * HEARD_RATE)), length = Math.min(samples.length - from, Math.round(beat * HEARD_RATE)), notes = new Array(12).fill(0);
    // Goertzel's filter: how much of one frequency is in the beat, faded in and out so that its edges add none.
    for (const [i, frequency] of SEMITONES.entries()) {
      const turn = 2 * Math.cos(2 * Math.PI * frequency / HEARD_RATE);
      let last = 0, before = 0;
      for (let n = 0; n < length; n++) [last, before] = [samples[from + n] * (0.5 - 0.5 * Math.cos(2 * Math.PI * n / length)) + turn * last - before, last];
      notes[i % 12] += Math.max(0, last ** 2 + before ** 2 - turn * last * before);
    }
    const size = Math.sqrt(notes.reduce((a, b) => a + b, 0));
    return notes.map(power => size ? Math.sqrt(power) / size : 0);
  });
  return chords.map((chord, k) => k ? 1 - chord.reduce((sum, note, i) => sum + note * chords[k - 1][i], 0) : 0);
}

/**
 * The clock of a piece of music with a steady tempo: its beat in seconds, its first bar, and its bars of four
 * beats with the level of each and of its lows and highs, in dB under the loudest bar. A tempo shows as the
 * rate at which the levels rise again and again. A piece that lasts a whole number of bars is a loop, which
 * starts on the first beat of one, so its bars are `sure`. In any other the bars are a guess: the beat is taken
 * where the levels rise most, which an accent between beats can outdo, and the bar where the harmony changes.
 */
export async function filmBeats(file) {
  const { looks, levels, rises } = await heardIn(file);
  if (looks * LOOK < 8) throw new Error(`${file} is too short to hear a tempo in: give at least 8 s of music`);
  const rise = Float32Array.from({ length: looks }, (_, i) => Math.min(30, rises[0][i] + rises[1][i] + rises[2][i]));
  const mean = rise.reduce((a, b) => a + b, 0) / looks, onsets = rise.map(v => v - mean);
  // How strongly the onsets repeat every `seconds`, around the tempos music is most often in.
  const repeats = seconds => {
    const lag = seconds / LOOK;
    let sum = 0;
    for (const times of [1, 2, 4]) {
      const whole = Math.floor(lag * times), part = lag * times - whole;
      let at = 0;
      for (let i = 0; i + whole + 1 < looks; i++) at += onsets[i] * (onsets[i + whole] * (1 - part) + onsets[i + whole + 1] * part);
      sum += at / (looks - whole);
    }
    return sum * Math.exp(-0.5 * (Math.log2(60 / seconds / 115) / 0.6) ** 2);
  };
  const best = (values, score) => values.reduce((top, value) => { const n = score(value); return n > top.n ? { value, n } : top; }, { n: -Infinity }).value;
  const spread = (from, to, count) => Array.from({ length: count + 1 }, (_, i) => from + (to - from) * i / count);
  const rough = best(spread(66, 190, 496), bpm => repeats(60 / bpm));
  // The beat's rate and its double, heard over the whole piece, give it to a few hundredths of a beat a minute.
  const pulse = bpm => [1, 2].reduce((sum, times) => {
    const turn = 2 * Math.PI * bpm * times / 60 * LOOK;
    let re = 0, im = 0;
    for (let i = 0; i < looks; i++) { re += onsets[i] * Math.cos(turn * i); im += onsets[i] * Math.sin(turn * i); }
    return sum + Math.hypot(re, im);
  }, 0);
  const near = best(spread(rough - 1, rough + 1, 100), pulse), fine = best(spread(near - 0.03, near + 0.03, 60), pulse), round = Math.round(fine);
  // Music made on a computer has a whole tempo; what the ear of this function adds to it is its own error.
  const bpm = Math.abs(fine - round) < 0.06 ? round : fixed(fine, 2), beat = 60 / bpm;
  const beatsFrom = first => Math.floor((looks * LOOK - first) / beat + 0.1);
  const inBars = looks * LOOK / beat / 4, loop = Math.abs(inBars - Math.round(inBars)) * 4 < 0.1;
  const first = loop ? 0 : best(spread(0, beat, 200).slice(0, -1), phase => {
    let sum = 0;
    for (let k = 0; k < beatsFrom(phase); k++) { const i = Math.round((phase + k * beat) / LOOK); sum += [2, 1, 0.5].reduce((all, weight, band) => all + weight * Math.max(rises[band][i] ?? 0, rises[band][i + 1] ?? 0), 0); }
    return sum / beatsFrom(phase);
  });
  const count = beatsFrom(first);
  const level = (band, from, to) => { let sum = 0; const a = Math.max(0, Math.round((first + from * beat) / LOOK)), b = Math.min(looks, Math.round((first + to * beat) / LOOK)); for (let i = a; i < b; i++) sum += 10 ** (levels[band][i] / 10); return 10 * Math.log10(sum / Math.max(1, b - a) + 1e-7); };
  // How much the four beats from each differ from the four before them: a part enters, or leaves.
  const change = Array.from({ length: count }, (_, k) => k < 4 || k + 4 > count ? 0 : [0, 1, 2].reduce((sum, band) => sum + Math.min(12, Math.abs(level(band, k, k + 4) - level(band, k - 4, k))), 0));
  // Harmony changes on the first beat of a bar more than on the others, whether or not a part enters there.
  const harmony = loop ? [] : harmonyChanges(await samplesOf(file, HEARD_RATE, 1), first, beat, count);
  const start = loop ? 0 : best([0, 1, 2, 3], phase => { const own = harmony.filter((_, k) => k && k % 4 === phase); return own.reduce((a, b) => a + b, 0) / own.length; });
  const bars = Array.from({ length: Math.floor((count - start) / 4) }, (_, n) => { const k = start + n * 4; return { t: first + k * beat, change: change[k], levels: [0, 1, 2].map(band => level(band, k, k + 4)) }; });
  const all = bar => 10 * Math.log10(bar.levels.reduce((sum, db) => sum + 10 ** (db / 10), 0)), top = Math.max(...bars.map(all)), lows = Math.max(...bars.map(bar => bar.levels[0])), highs = Math.max(...bars.map(bar => bar.levels[2]));
  const strong = [...bars].sort((a, b) => b.change - a.change).slice(0, 8).filter(bar => bar.change > 6);
  return {
    bpm, beat: fixed(beat, 5), firstBar: fixed(first + start * beat), sure: loop, length: fixed(looks * LOOK, 2),
    changes: strong.map(bar => fixed(bar.t, 2)).sort((a, b) => a - b),
    bars: bars.map((bar, i) => `${i + 1}: ${bar.t.toFixed(2)} s, ${(all(bar) - top).toFixed(0)} dB, lows ${(bar.levels[0] - lows).toFixed(0)}, highs ${(bar.levels[2] - highs).toFixed(0)}`),
  };
}

/** The cue list `film.mjs` writes, and the folder its paths start from. */
async function readCues(file) {
  const cues = JSON.parse(await fs.readFile(file, 'utf8'));
  if (!(cues.duration > 0)) throw new Error(`${file} needs the Film's duration, in seconds`);
  return cues;
}

const STEREO = `aresample=${SAMPLE_RATE},aformat=sample_fmts=fltp:channel_layouts=stereo`;
// Music steps down before a Line and comes back after it, slower; between Lines closer than both it stays down.
const DUCK = { gain: -8, before: 0.15, after: 0.35 };
// The share of the step down each band of the music takes, split at these frequencies: words are told apart
// between 1 and 5 kHz, so that band steps down most, and the bass, which covers no word, stays under them.
const ROOM = { splits: [200, 1000, 5000], shares: [0.3, 1, 1.4, 0.8] };
/** FFmpeg's filters that take music from `input` to `[out]` with room for a voice: `gain` dB, by band, under each span of `lines`. */
function ducked(lines, gain, input) {
  const spans = [];
  for (const { start, end } of [...lines].sort((a, b) => a.start - b.start)) {
    const last = spans.at(-1);
    if (last && start - last.end < DUCK.before + DUCK.after) last.end = Math.max(last.end, end);
    else spans.push({ start, end });
  }
  const curve = share => `1${spans.map(({ start, end }) => `-${(1 - 10 ** (gain * share / 20)).toFixed(5)}*clip((t-${fixed(start - DUCK.before)})/${DUCK.before},0,1)*clip((${fixed(end + DUCK.after)}-t)/${DUCK.after},0,1)`).join('')}`;
  const bands = ROOM.shares.map((_, i) => `[r${i}]`).join('');
  return [`${input}asetnsamples=256,acrossover=split='${ROOM.splits.join(' ')}':order=4th${bands}`, ...ROOM.shares.map((share, i) => `[r${i}]volume='${curve(share)}':eval=frame[d${i}]`),
    `${bands.replaceAll('r', 'd')}amix=inputs=${ROOM.shares.length}:normalize=0[out]`];
}

/**
 * FFmpeg's filters that play music as `parts` say: each { t, from, gain, silent, lowpass, over } holds from `t`
 * on, reached in `over` seconds. The music plays on from second `from` of the track, and jumps to that of a part
 * that names one. Music that is muffled for a while is two copies, one through the filter, faded from one to the
 * other. Under each of `lines`, { start, end }, it steps `duck` dB down, most where words are heard (ROOM).
 */
export function musicFilter(parts, { duration, from = 0, gain = 0, lines = [], duck = DUCK.gain }) {
  const steps = parts?.length ? [...parts].sort((a, b) => a.t - b.t) : [{ t: 0 }];
  for (const part of steps) if (!(part.t >= 0)) throw new Error('each part of the music needs the time t it starts at, in seconds');
  if (steps[0].t > 0) steps.unshift({ t: 0 });
  const jumps = steps.filter((part, i) => !i || part.from !== undefined);
  // Each stretch of the track, with an edge too short to hear where two meet, so that the jump does not click.
  const stretches = jumps.map((part, i) => {
    const length = fixed((jumps[i + 1]?.t ?? duration) - part.t, 5), start = part.from ?? from;
    return `[s${i}]atrim=start=${start}:end=${fixed(start + length, 5)},asetpts=PTS-STARTPTS,apad=whole_dur=${length},atrim=0:${length}${i ? ',afade=t=in:d=0.004' : ''}${jumps[i + 1] ? `,afade=t=out:st=${fixed(length - 0.004, 5)}:d=0.004` : ''}[p${i}]`;
  });
  const tones = [...new Set(steps.map(part => part.lowpass ?? 0))];
  const level = (part, tone) => part.silent || (part.lowpass ?? 0) !== tone ? 0 : 10 ** ((gain + (part.gain ?? 0)) / 20);
  const chains = tones.map((tone, i) => {
    const curve = steps.slice(1).map((part, n) => [level(part, tone) - level(steps[n], tone), part]).filter(([change]) => change)
      .map(([change, { t, over = 0.12 }]) => `+(${change.toFixed(5)})*clip((t-${t})/${Math.max(over, 0.005)},0,1)`).join('');
    return `[c${i}]${tone ? `lowpass=f=${tone},lowpass=f=${tone},` : ''}volume='${level(steps[0], tone).toFixed(5)}${curve}':eval=frame[v${i}]`;
  });
  const labels = (name, list) => list.map((_, i) => `[${name}${i}]`).join('');
  return [`[0:a]${STEREO},asplit=${jumps.length}${labels('s', jumps)}`, ...stretches,
    `${labels('p', jumps)}concat=n=${jumps.length}:v=0:a=1,asetnsamples=256,asplit=${tones.length}${labels('c', tones)}`, ...chains,
    `${labels('v', tones)}amix=inputs=${tones.length}:normalize=0${lines.length ? '[full]' : '[out]'}`, ...(lines.length ? ducked(lines, duck, '[full]') : [])].join(';');
}

/** The seconds a sound or video lasts. */
const lengthOf = async file => Number((await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file])).out);

/** The Lines of the cue list's `voice`, each with its audio and when it starts and ends in the Film. */
async function voiceLines(cuesFile, { duration, voice }) {
  if (!voice?.file || !voice.starts) throw new Error(`${cuesFile} needs voice: { file, starts }`);
  const file = resolve(dirname(cuesFile), voice.file), { lines } = JSON.parse(await fs.readFile(file, 'utf8'));
  const unknown = Object.keys(voice.starts).filter(id => !lines.some(line => line.id === id)), unplaced = lines.filter(line => !(voice.starts[line.id] >= 0));
  if (unknown.length) throw new Error(`${file} has no Line ${unknown.join(', ')}`);
  if (unplaced.length) throw new Error(`voice.starts needs the second each Line starts at, for ${unplaced.map(line => line.id).join(', ')} too`);
  const placed = await Promise.all(lines.map(async line => {
    const audio = resolve(dirname(file), line.audio), start = voice.starts[line.id], length = await lengthOf(audio);
    return { id: line.id, text: line.text, audio, start, duration: length, end: start + length };
  }));
  placed.sort((a, b) => a.start - b.start);
  const problems = lineProblems(placed, duration, 'the Film');
  if (problems.length) throw new Error(problems.join('\n'));
  return placed;
}

/** Writes the Film's Narration as one sound of the Film's length, from the cue list's `voice`. */
export async function filmVoice(cuesFile, out) {
  const cues = await readCues(cuesFile), lines = await voiceLines(cuesFile, cues), gain = cues.voice.gain ?? 0;
  await ffmpeg(...lines.flatMap(line => ['-i', line.audio]), '-filter_complex', [
    ...lines.map((line, i) => `[${i}:a]${STEREO},adelay=${Math.round(line.start * SAMPLE_RATE)}S:all=1[l${i}]`),
    `${lines.map((_, i) => `[l${i}]`).join('')}amix=inputs=${lines.length}:normalize=0,volume=${gain}dB,apad=whole_dur=${cues.duration},atrim=0:${cues.duration}[out]`].join(';'), '-map', '[out]', '-c:a', 'pcm_s24le', out);
  return { out: resolve(out), duration: cues.duration, lines: lines.map(({ id, start, end }) => ({ id, start: fixed(start), end: fixed(end) })) };
}

/** Writes the music of a cue list as `musicFilter` shapes it, stepping down under `lines`. */
const writeMusic = (cuesFile, { duration, music, voice }, out, lines = []) => ffmpeg('-i', resolve(dirname(cuesFile), music.file), '-filter_complex',
  musicFilter(music.parts, { duration, from: music.from, gain: music.gain, lines, duck: voice?.duck }), '-map', '[out]', '-c:a', 'pcm_s24le', out);

/**
 * Writes the Film's music, cut to its length and shaped by its parts, from the cue list's `music`. In a Film with
 * a `voice` it steps down under each Line; `lines` then tells how many LU each is over the music under it,
 * both heard through SPEECH, since bass that is louder than a voice does not cover it.
 */
export async function filmMusic(cuesFile, out) {
  const cues = await readCues(cuesFile), { duration, music, voice } = cues;
  if (!music?.file) throw new Error(`${cuesFile} needs music: { file, from, gain, parts }`);
  const lines = voice ? await voiceLines(cuesFile, cues) : [];
  await writeMusic(cuesFile, cues, out, lines);
  const over = await few(lines.map(line => async () => {
    const [spoken, under] = [await loudnessOf(line.audio, ['-t', String(line.duration)], SPEECH), await loudnessOf(out, ['-ss', String(line.start), '-t', String(line.duration)], SPEECH)];
    return { id: line.id, over: spoken && under ? fixed(spoken.loudness + (voice.gain ?? 0) - under.loudness, 1) : null };
  }));
  return { out: resolve(out), duration, ...(voice && { lines: over }) };
}

// Where words are heard.
const SPEECH = 'highpass=f=300,highpass=f=300,lowpass=f=5000';
/** The loudness in LUFS and true peak in dBTP of a sound, or of the `part` of it FFmpeg's options name, heard through `filter`; null when it is silent. */
async function loudnessOf(file, part = [], filter) {
  // Loudness is measured over 0.4 s at a time, so what may be shorter, a Line or a part, is repeated to fill it.
  const { log } = await ffmpeg(...part, '-i', file, '-vn', '-af', `${filter ? `${filter},` : ''}${part.length ? 'aloop=loop=8:size=2147483647,' : ''}ebur128=peak=true:framelog=quiet`, '-f', 'null', '-');
  const summary = log.split('Summary:').pop(), read = pattern => Number(summary.match(pattern)?.[1] ?? NaN);
  const loudness = read(/I:\s+(-?[\d.]+) LUFS/), peak = read(/Peak:\s+(-?[\d.]+) dBFS/);
  return loudness > -70 && Number.isFinite(peak) ? { loudness, peak } : null;
}

// What an effect is placed by: its first sample this near its peak, and the seconds of music it is measured against.
const ONSET = 0.05, UNDER = 0.4;
const meanOf = (samples, from = 0, to = samples.length) => { let sum = 0; for (let i = from; i < to; i++) sum += (samples[i] ?? 0) ** 2; return Math.sqrt(sum / Math.max(1, to - from)); };
// What a phone's speaker plays of a sound: both channels as one, in the bands it reaches, looked at LOOKED seconds
// at a time. An effect is heard there by the one band where it stands out most, and lost when even that stays
// under everything else by LOST dB. A rest that is silent counts as a tenth of its mean, the noise of a room.
const PHONE = { rate: 16000, bands: [[280, 1000], [1000, 3000], [3000, 6400]] }, LOOKED = 0.02, LOST = -3;
/** The level of a sound at each look, in each band of a phone's speaker. */
const onPhone = file => Promise.all(PHONE.bands.map(async ([low, high]) => {
  const samples = await samplesOf(file, PHONE.rate, 1, `aformat=channel_layouts=stereo,pan=mono|c0=0.5*c0+0.5*c1,highpass=f=${low},highpass=f=${low},lowpass=f=${high},lowpass=f=${high}`), step = LOOKED * PHONE.rate;
  return Array.from({ length: Math.ceil(samples.length / step) }, (_, i) => meanOf(samples, i * step, (i + 1) * step));
}));
/** How many dB an effect of `gain` that starts at `from` seconds stands over `rest` on a phone, both as `onPhone` gives them. */
function overOnPhone(effect, gain, from, rest) {
  const first = Math.round(from / LOOKED), over = effect.flatMap((levels, band) => {
    const room = meanOf(rest[band]) / 10;
    return levels.map((level, i) => first + i < 0 || first + i >= rest[band].length ? 0 : level * gain / Math.max(room, rest[band][first + i]));
  });
  return 20 * Math.log10(Math.max(1e-6, ...over));
}

// The least a track rises by, in dB, to be said to lift: every track is a little louder here than there.
const LIFTS = 3;
/**
 * Where to hear `seconds` of a track from: the first beat of the bar whose first third is held back most against
 * the rest, `lift` dB under it. A track that lifts nowhere, or is no longer than that, is heard from its start.
 */
async function liftIn(file, seconds) {
  const { bpm, beat, firstBar, length } = await filmBeats(file), step = 0.1;
  if (length <= seconds) return { bpm, from: 0, lift: 0 };
  const samples = await samplesOf(file, HEARD_RATE, 1), size = Math.round(step * HEARD_RATE);
  const powers = Array.from({ length: Math.floor(samples.length / size) }, (_, i) => meanOf(samples, i * size, (i + 1) * size) ** 2);
  const mean = (from, to) => { const part = powers.slice(Math.round(from / step), Math.round(to / step)); return part.reduce((a, b) => a + b, 0) / Math.max(1, part.length); };
  // Anything 20 dB under the track counts as equally quiet, so that a silence before its first note is no better than a held back part.
  const floor = mean(0, length) / 100, third = seconds / 3;
  let best = { from: firstBar, lift: LIFTS };
  for (let from = firstBar; from + seconds <= length; from += 4 * beat) {
    const lift = 10 * Math.log10(mean(from + third, from + seconds) / Math.max(floor, mean(from, from + third)));
    if (lift > best.lift) best = { from, lift };
  }
  return { bpm, from: fixed(best.from), lift: best.lift > LIFTS ? fixed(best.lift, 1) : 0 };
}

/**
 * Writes `seconds` of each track to the folder `out`, for the user to choose the Film's music by ear: named by
 * a letter, each around its lift where it has one, and all equally loud, since the louder of two tracks sounds like the better.
 */
export async function filmAudition(tracks, out, { seconds = 15 } = {}) {
  if (!(seconds >= 5 && seconds <= 60)) throw new Error('film audition plays 5 to 60 seconds of each track');
  if (tracks.length > 26) throw new Error('film audition names tracks by a letter, so it takes 26 at most');
  const heard = await few(tracks.map(file => async () => {
    const { bpm, from, lift } = await liftIn(file, seconds), part = ['-ss', String(from), '-t', String(seconds)], level = await loudnessOf(file, part);
    if (!level) throw new Error(`${file} is silent`);
    return { file, bpm, from, lift, part, ...level };
  }));
  // The loudness they all reach with a gain alone, their peaks under PEAK.
  const loudness = Math.min(LOUDNESS, ...heard.map(track => track.loudness - track.peak + PEAK));
  await fs.mkdir(out, { recursive: true });
  return {
    loudness: fixed(loudness, 1), tracks: await few(heard.map(({ file, bpm, from, lift, part, loudness: own }, i) => async () => {
      const letter = String.fromCharCode(97 + i), excerpt = join(resolve(out), `${letter}-${parse(file).name}.m4a`), length = Math.min(seconds, await lengthOf(file) - from);
      await ffmpeg(...part, '-i', file, '-vn', '-af', `${STEREO},volume=${(loudness - own).toFixed(2)}dB,afade=t=in:d=0.02,afade=t=out:st=${fixed(length - 0.6)}:d=0.6`, '-c:a', 'aac', '-b:a', '192k', excerpt);
      return { letter: letter.toUpperCase(), track: file, excerpt, from, lift, bpm };
    })),
  };
}

/**
 * Writes the Film's whole sound, mastered: its music, its voice, and the cue list's `cues`, each { t, file, over,
 * meet }. An effect is heard from `t`, or is loudest there when it is to `meet: 'peak'`, as a whoosh is. Its peak
 * is `over` dB above the mean of the music at that moment, or above half the music's own mean where that is
 * quieter, so that an effect in a silence is not lost. Under a Line the music counts as `duck` dB lower in every
 * band, so that the bass left there makes no effect louder. `cues` tells what each was given and the Lines it is
 * over, and `lostOnPhone` the ones a phone's speaker does not let through.
 */
export async function filmMix(cuesFile, out, { fade } = {}) {
  const film = await readCues(cuesFile), { duration, voice, cues = [] } = film;
  for (const [i, cue] of cues.entries()) {
    if (!cue.file) throw new Error(`cue ${i + 1} at ${cue.t} s needs the file of its sound`);
    if (!(cue.t >= 0 && cue.t < duration)) throw new Error(`cue ${i + 1}, ${cue.file}, needs a time t inside the Film's ${duration} s`);
    if (![undefined, 'start', 'peak'].includes(cue.meet)) throw new Error(`cue ${i + 1} meets its start or its peak, not ${cue.meet}`);
  }
  const work = await fs.mkdtemp(join(tmpdir(), 'cuetake-mix-'));
  try {
    const bedFile = join(work, 'bed.wav'), openFile = voice ? join(work, 'open.wav') : bedFile, voiceFile = join(work, 'voice.wav'), sumFile = join(work, 'sum.f32');
    const [{ lines }, spoken] = await Promise.all([filmMusic(cuesFile, bedFile), voice && filmVoice(cuesFile, voiceFile), voice && writeMusic(cuesFile, film, openFile)]);
    const [bed, open, ...rest] = await Promise.all([samplesOf(bedFile, SAMPLE_RATE, 2), samplesOf(openFile, SAMPLE_RATE, 2), ...[bedFile, ...(voice ? [voiceFile] : [])].map(onPhone)]);
    const sum = Float32Array.from({ length: Math.round(duration * SAMPLE_RATE) * 2 }, (_, i) => bed[i] ?? 0);
    if (voice) (await samplesOf(voiceFile, SAMPLE_RATE, 2)).forEach((value, i) => { if (i < sum.length) sum[i] += value; });
    const paths = [...new Set(cues.map(cue => resolve(dirname(cuesFile), cue.file)))];
    const sounds = new Map(await few(paths.map(path => async () => {
      const samples = await samplesOf(path, SAMPLE_RATE, 2), peak = samples.reduce((top, value) => Math.max(top, Math.abs(value)), 0);
      if (!peak) throw new Error(`${path} is silent`);
      return [path, { samples, small: await onPhone(path), peak, start: samples.findIndex(value => Math.abs(value) >= peak * ONSET) >> 1, loudest: samples.findIndex(value => Math.abs(value) === peak) >> 1 }];
    })));
    const floor = meanOf(open) / 2, lostOnPhone = [];
    const others = rest[0].map((levels, band) => levels.map((level, i) => Math.hypot(level, rest[1]?.[band][i] ?? 0)));
    const laid = cues.map(({ t, file, over = 11, meet = 'start' }) => {
      const { samples, small, peak, start, loudest } = sounds.get(resolve(dirname(cuesFile), file)), at = Math.round(t * SAMPLE_RATE);
      const lower = spoken?.lines.some(line => line.start < t + UNDER && line.end > t) ? 10 ** ((voice.duck ?? DUCK.gain) / 20) : 1;
      const gain = Math.max(floor, meanOf(open, at * 2, (at + UNDER * SAMPLE_RATE) * 2)) * lower * 10 ** (over / 20) / peak, first = (at - (meet === 'peak' ? loudest : start)) * 2;
      for (let i = Math.max(0, -first); i < samples.length && first + i < sum.length; i++) sum[first + i] += samples[i] * gain;
      const from = Math.max(0, first / 2 / SAMPLE_RATE), to = from + samples.length / 2 / SAMPLE_RATE, under = spoken?.lines.filter(line => line.start < to && line.end > from).map(line => line.id) ?? [];
      const heard = overOnPhone(small, gain, first / 2 / SAMPLE_RATE, others);
      if (heard < LOST) lostOnPhone.push({ t, file, under: fixed(-heard, 1) });
      return { t, file, gain: fixed(20 * Math.log10(gain), 1), ...(under.length && { lines: under }) };
    });
    await fs.writeFile(sumFile, Buffer.from(sum.buffer));
    const mix = join(work, 'mix.wav');
    await ffmpeg('-f', 'f32le', '-ar', String(SAMPLE_RATE), '-ac', '2', '-i', sumFile, '-c:a', 'pcm_f32le', mix);
    return { ...await filmMaster(mix, out, { fade }), duration, ...(lines && { lines }), cues: laid, ...(cues.length && { lostOnPhone }) };
  } finally { await fs.rm(work, { recursive: true, force: true }); }
}

/** Brings a mix to the loudness social media plays at, its peaks limited, with a fade at its end. */
export async function filmMaster(mix, out, { fade = 1.2 } = {}) {
  if (resolve(mix) === resolve(out)) throw new Error('film master writes a new file: give --out another name than the mix');
  const measured = await loudnessOf(mix);
  if (!measured) throw new Error(`${mix} is silent`);
  const duration = await lengthOf(mix);
  let gain = LOUDNESS - measured.loudness, ceiling = PEAK, result;
  // The limiter takes some loudness away, and resampling after it raises sharp peaks again, so both are corrected until they fit.
  for (let pass = 0; pass < 5; pass++) {
    await ffmpeg('-i', mix, '-af', [`volume=${gain.toFixed(2)}dB`, 'aresample=192000', `alimiter=limit=${(10 ** (ceiling / 20)).toFixed(4)}:level=false:attack=2:release=60`, `aresample=${SAMPLE_RATE}`,
      ...(fade > 0 ? [`afade=t=out:st=${Math.max(0, duration - fade).toFixed(3)}:d=${fade}`] : [])].join(','), '-c:a', 'pcm_s24le', out);
    result = await loudnessOf(out);
    if (Math.abs(LOUDNESS - result.loudness) < 0.2 && result.peak < PEAK + 0.3) break;
    gain += LOUDNESS - result.loudness;
    ceiling -= Math.max(0, result.peak - PEAK);
  }
  return { out: resolve(out), ...result, gain: fixed(gain, 1) };
}

/** Columns, rows and the width of a cell, for sheets of about thirty frames that an agent sees whole. */
export function sheetGrid(aspect, { width = 2300, height = 1560, cells = 30 } = {}) {
  const columns = Math.max(1, Math.round(Math.sqrt(cells * width / height / aspect)));
  const cell = 2 * Math.floor(width / columns / 2);
  return { columns, rows: Math.max(1, Math.floor(height / (cell / aspect))), cell };
}

const SEAM = { before: 0.1, step: 0.05, frames: 9 };
/** Runs `jobs` a few at a time, so that checking a Film leaves the computer usable. */
async function few(jobs) {
  const queue = [...jobs.entries()], results = [];
  await Promise.all(Array.from({ length: Math.min(4, Math.max(1, availableParallelism() >> 1)) }, async () => {
    for (let next; (next = queue.shift());) results[next[0]] = await next[1]();
  }));
  return results;
}

/**
 * The pictures and numbers to check a Film by, written to `out`: sheets with a frame every half beat, a strip
 * of frames across each seam and the first frame as the cover, beside the Film's length, loudness, and the
 * spans where the picture or the sound stands still. The cue list's `safe` area is drawn on the sheets.
 * `problems` names what is wrong whatever the Film.
 */
export async function reviewFilm(video, { cues: cuesFile, out = join(dirname(video), 'review') } = {}) {
  const cues = cuesFile ? await readCues(cuesFile) : {}, { beat, offset = 0, seams = [], safe } = cues;
  const { out: probed } = await run('ffprobe', ['-v', 'error', '-count_packets', '-show_entries', 'stream=codec_type,width,height,r_frame_rate,nb_read_packets,duration:format=duration,size', '-of', 'json', video]);
  const { streams, format } = JSON.parse(probed), picture = streams.find(s => s.codec_type === 'video'), hasSound = streams.some(s => s.codec_type === 'audio');
  if (!picture) throw new Error(`${video} has no picture`);
  const [num, den] = picture.r_frame_rate.split('/').map(Number), fps = num / den, frames = Number(picture.nb_read_packets), duration = Number(picture.duration ?? format.duration);
  const { width, height } = picture, step = beat ? beat / 2 : 0.3, grid = sheetGrid(width / height), perSheet = grid.columns * grid.rows;
  await fs.mkdir(out, { recursive: true });
  // What an earlier review of a longer Film left would be read as this one's.
  await Promise.all((await fs.readdir(out)).filter(name => /^(sheet-\d+|seams-\d+|seam-\d+)\.jpg$/.test(name)).map(name => fs.rm(join(out, name))));
  // The first frame at or after each step, and before them the Film's own first, in the step the Film opens in: `opening`.
  const opening = Math.floor(-offset / step + 0.001), stepAt = cell => cell ? offset + (opening + cell) * step : 0;
  const nth = at => `floor((${at}-${offset})/${step}+0.001)`, tile = `${safe ? `drawbox=x=${safe.x}:y=${safe.y}:w=${safe.width}:h=${safe.height}:color=cyan:t=${Math.ceil(width / grid.cell)},` : ''}scale=${grid.cell}:-2,tile=${grid.columns}x${grid.rows}:padding=4:color=red`;
  const seamWidth = 2 * Math.floor(2300 / SEAM.frames / 2), seamHeight = seamWidth * height / width + 6, stripsPerPage = Math.max(1, Math.floor(1560 / seamHeight));
  const pages = Array.from({ length: Math.ceil(seams.length / stripsPerPage) }, (_, i) => seams.slice(i * stripsPerPage, (i + 1) * stripsPerPage));
  const [, loud, still, quiet] = await few([
    () => ffmpeg('-i', video, '-an', '-vf', `select='isnan(prev_selected_t)+gt(${nth('t')},${nth('prev_selected_t')})',${tile}`, '-fps_mode', 'passthrough', '-q:v', '3', join(out, 'sheet-%d.jpg')),
    () => hasSound ? loudnessOf(video) : null,
    () => ffmpeg('-i', video, '-an', '-vf', 'scale=320:-2,freezedetect=n=-60dB:d=1.5,blackdetect=d=0.05:pix_th=0.06', '-f', 'null', '-'),
    () => hasSound ? ffmpeg('-i', video, '-vn', '-af', 'silencedetect=n=-50dB:d=0.4', '-f', 'null', '-') : null,
    () => ffmpeg('-i', video, '-frames:v', '1', '-update', '1', join(out, 'cover.png')),
    ...seams.map((t, i) => () => ffmpeg('-ss', String(Math.max(0, t - SEAM.before)), '-i', video, '-an', '-vf', `fps=${1 / SEAM.step},scale=${seamWidth}:-2,tile=${SEAM.frames}x1:padding=4:color=red,pad=iw:ih+4:0:0:red`, '-frames:v', '1', '-update', '1', '-q:v', '3', join(out, `seam-${i + 1}.jpg`))),
  ]);
  for (const [page, strips] of pages.entries()) {
    const files = strips.map((_, i) => join(out, `seam-${page * stripsPerPage + i + 1}.jpg`));
    if (files.length === 1) await fs.copyFile(files[0], join(out, `seams-${page + 1}.jpg`));
    else await ffmpeg(...files.flatMap(file => ['-i', file]), '-filter_complex', `vstack=inputs=${files.length}`, '-frames:v', '1', '-update', '1', '-q:v', '3', join(out, `seams-${page + 1}.jpg`));
    await Promise.all(files.map(file => fs.rm(file)));
  }
  const spans = (log, name) => {
    const starts = [...log.matchAll(new RegExp(`${name}_start: ?(-?[\\d.]+)`, 'g'))].map(m => Number(m[1])), ends = [...log.matchAll(new RegExp(`${name}_end: ?([\\d.]+)`, 'g'))].map(m => Number(m[1]));
    return starts.map((from, i) => `${fixed(Math.max(0, from), 2)} to ${fixed(ends[i] ?? duration, 2)} s`);
  };
  const at = t => `${fixed(t, 2)} s${beat ? `, beat ${fixed((t - offset) / beat, 2)}` : ''}`, count = Math.ceil((duration - offset) / step - 0.001) - opening;
  const problems = [], due = cues.duration ?? duration;
  if (Math.abs(frames - due * fps) > 1.5) problems.push(`it has ${frames} frames, where ${fixed(due, 2)} s at ${fixed(fps, 2)} fps are ${Math.round(due * fps)}`);
  if (/black_start: ?0(\.0+)?(?![\d.])/.test(still.log)) problems.push('it opens on black: its first frame is the thumbnail');
  if (!hasSound || !loud) problems.push(hasSound ? 'its sound is silent' : 'it has no sound');
  else {
    if (Math.abs(loud.loudness - LOUDNESS) > 1) problems.push(`it plays at ${loud.loudness} LUFS, not ${LOUDNESS}: run film master on the mix`);
    if (loud.peak > -1) problems.push(`its peaks reach ${loud.peak} dBTP, over -1: run film master on the mix`);
  }
  return {
    ok: !problems.length, problems, video: { width, height, fps: fixed(fps, 2), duration: fixed(duration, 2), frames, megabytes: fixed(format.size / 1e6, 1) }, ...(loud && { sound: loud }),
    still: spans(still.log, 'freeze'), silent: quiet ? spans(quiet.log, 'silence') : [],
    cover: join(out, 'cover.png'),
    sheets: Array.from({ length: Math.ceil(count / perSheet) }, (_, i) => ({ file: join(out, `sheet-${i + 1}.jpg`), columns: grid.columns, everySeconds: fixed(step), rowsStartAt: Array.from({ length: Math.min(grid.rows, Math.ceil((count - i * perSheet) / grid.columns)) }, (_, row) => at(stepAt(i * perSheet + row * grid.columns))) })),
    seams: pages.map((strips, i) => ({ file: join(out, `seams-${i + 1}.jpg`), everySeconds: SEAM.step, secondsBefore: SEAM.before, rows: strips.map(at) })),
  };
}
