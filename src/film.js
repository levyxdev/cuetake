import fs from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { dirname, join, resolve } from 'node:path';

/**
 * What every Film needs beside its own code (ADR 0025): its music shaped to the story, its mix brought to the
 * loudness of social media, and the pictures and numbers to check it by. All of it runs FFmpeg, which a Film
 * needs anyway for HyperFrames.
 */

const LOUDNESS = -14, PEAK = -1.5, SAMPLE_RATE = 48000;

/** Runs `command`; resolves with what it wrote to both outputs, refused with its last lines when it fails. */
const run = (command, args) => new Promise((done, fail) => {
  const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '', log = '';
  child.stdout.on('data', chunk => { out += chunk; });
  child.stderr.on('data', chunk => { log += chunk; });
  child.on('error', error => fail(error.code === 'ENOENT' ? new Error(`${command} is not installed; a Film needs FFmpeg`) : error));
  child.on('close', code => code === 0 ? done({ out, log }) : fail(new Error(`${command} failed: ${log.trim().split('\n').slice(-3).join('\n')}`)));
});
const ffmpeg = (...args) => run('ffmpeg', ['-hide_banner', '-nostats', '-y', ...args]);
const fixed = (n, digits = 3) => +n.toFixed(digits);

/** The cue list `film.mjs` writes, and the folder its paths start from. */
async function readCues(file) {
  const cues = JSON.parse(await fs.readFile(file, 'utf8'));
  if (!(cues.duration > 0)) throw new Error(`${file} needs the Film's duration, in seconds`);
  return cues;
}

/**
 * FFmpeg's filters that play music as `parts` say: each { t, gain, silent, lowpass, over } holds from `t` on,
 * reached in `over` seconds. Music that is muffled for a while is two copies, one through the filter, faded
 * from one to the other.
 */
export function musicFilter(parts, { duration, gain = 0 }) {
  const steps = parts?.length ? [...parts].sort((a, b) => a.t - b.t) : [{ t: 0 }];
  for (const part of steps) if (!(part.t >= 0)) throw new Error('each part of the music needs the time t it starts at, in seconds');
  if (steps[0].t > 0) steps.unshift({ t: 0 });
  const tones = [...new Set(steps.map(part => part.lowpass ?? 0))];
  const level = (part, tone) => part.silent || (part.lowpass ?? 0) !== tone ? 0 : 10 ** ((gain + (part.gain ?? 0)) / 20);
  const chains = tones.map((tone, i) => {
    const curve = steps.slice(1).map((part, n) => [level(part, tone) - level(steps[n], tone), part]).filter(([change]) => change)
      .map(([change, { t, over = 0.12 }]) => `+(${change.toFixed(5)})*clip((t-${t})/${Math.max(over, 0.005)},0,1)`).join('');
    return `[c${i}]${tone ? `lowpass=f=${tone},lowpass=f=${tone},` : ''}volume='${level(steps[0], tone).toFixed(5)}${curve}':eval=frame[v${i}]`;
  });
  const copies = tones.map((_, i) => `[c${i}]`).join(''), voices = tones.map((_, i) => `[v${i}]`).join('');
  return [`[0:a]aresample=${SAMPLE_RATE},aformat=sample_fmts=fltp:channel_layouts=stereo,apad=whole_dur=${duration},atrim=0:${duration},asetnsamples=256,asplit=${tones.length}${copies}`, ...chains,
    `${voices}amix=inputs=${tones.length}:normalize=0[out]`].join(';');
}

/** Writes the Film's music, cut to its length and shaped by its parts, from the cue list's `music`. */
export async function filmMusic(cuesFile, out) {
  const { duration, music } = await readCues(cuesFile);
  if (!music?.file) throw new Error(`${cuesFile} needs music: { file, from, gain, parts }`);
  await ffmpeg('-ss', String(music.from ?? 0), '-i', resolve(dirname(cuesFile), music.file), '-filter_complex', musicFilter(music.parts, { duration, gain: music.gain }), '-map', '[out]', '-c:a', 'pcm_s24le', out);
  return { out: resolve(out), duration };
}

/** A sound's loudness in LUFS and true peak in dBTP; null when it is silent. */
async function loudnessOf(file) {
  const { log } = await ffmpeg('-i', file, '-vn', '-af', 'ebur128=peak=true:framelog=quiet', '-f', 'null', '-');
  const summary = log.split('Summary:').pop(), read = pattern => Number(summary.match(pattern)?.[1] ?? NaN);
  const loudness = read(/I:\s+(-?[\d.]+) LUFS/), peak = read(/Peak:\s+(-?[\d.]+) dBFS/);
  return loudness > -70 && Number.isFinite(peak) ? { loudness, peak } : null;
}

/** Brings a mix to the loudness social media plays at, its peaks limited, with a fade at its end. */
export async function filmMaster(mix, out, { fade = 1.2 } = {}) {
  if (resolve(mix) === resolve(out)) throw new Error('film master writes a new file: give --out another name than the mix');
  const measured = await loudnessOf(mix);
  if (!measured) throw new Error(`${mix} is silent`);
  const { out: length } = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', mix]), duration = Number(length);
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
 * spans where the picture or the sound stands still. `problems` names what is wrong whatever the Film.
 */
export async function reviewFilm(video, { cues: cuesFile, out = join(dirname(video), 'review') } = {}) {
  const cues = cuesFile ? await readCues(cuesFile) : {}, { beat, offset = 0, seams = [] } = cues;
  const { out: probed } = await run('ffprobe', ['-v', 'error', '-count_packets', '-show_entries', 'stream=codec_type,width,height,r_frame_rate,nb_read_packets,duration:format=duration,size', '-of', 'json', video]);
  const { streams, format } = JSON.parse(probed), picture = streams.find(s => s.codec_type === 'video'), hasSound = streams.some(s => s.codec_type === 'audio');
  if (!picture) throw new Error(`${video} has no picture`);
  const [num, den] = picture.r_frame_rate.split('/').map(Number), fps = num / den, frames = Number(picture.nb_read_packets), duration = Number(picture.duration ?? format.duration);
  const { width, height } = picture, step = beat ? beat / 2 : 0.3, grid = sheetGrid(width / height), perSheet = grid.columns * grid.rows;
  await fs.mkdir(out, { recursive: true });
  // What an earlier review of a longer Film left would be read as this one's.
  await Promise.all((await fs.readdir(out)).filter(name => /^(sheet-\d+|seams-\d+|seam-\d+)\.jpg$/.test(name)).map(name => fs.rm(join(out, name))));
  // The first frame at or after each step.
  const nth = at => `floor((${at}-${offset})/${step}+0.001)`, tile = `scale=${grid.cell}:-2,tile=${grid.columns}x${grid.rows}:padding=4:color=red`;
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
  const at = t => `${fixed(t, 2)} s${beat ? `, beat ${fixed((t - offset) / beat, 2)}` : ''}`, count = Math.ceil((duration - offset) / step - 0.001);
  const problems = [], due = cues.duration ?? duration;
  if (Math.abs(frames - due * fps) > 1.5) problems.push(`it has ${frames} frames, where ${fixed(due, 2)} s at ${fixed(fps, 2)} fps are ${Math.round(due * fps)}`);
  if (/black_start: ?0(\.0+)?\b/.test(still.log)) problems.push('it opens on black: its first frame is the thumbnail');
  if (!hasSound || !loud) problems.push(hasSound ? 'its sound is silent' : 'it has no sound');
  else {
    if (Math.abs(loud.loudness - LOUDNESS) > 1) problems.push(`it plays at ${loud.loudness} LUFS, not ${LOUDNESS}: run film master on the mix`);
    if (loud.peak > -1) problems.push(`its peaks reach ${loud.peak} dBTP, over -1: run film master on the mix`);
  }
  return {
    ok: !problems.length, problems, video: { width, height, fps: fixed(fps, 2), duration: fixed(duration, 2), frames, megabytes: fixed(format.size / 1e6, 1) }, ...(loud && { sound: loud }),
    still: spans(still.log, 'freeze'), silent: quiet ? spans(quiet.log, 'silence') : [],
    cover: join(out, 'cover.png'),
    sheets: Array.from({ length: Math.ceil(count / perSheet) }, (_, i) => ({ file: join(out, `sheet-${i + 1}.jpg`), columns: grid.columns, everySeconds: fixed(step), rowsStartAt: Array.from({ length: Math.min(grid.rows, Math.ceil((count - i * perSheet) / grid.columns)) }, (_, row) => at(offset + (i * perSheet + row * grid.columns) * step)) })),
    seams: pages.map((strips, i) => ({ file: join(out, `seams-${i + 1}.jpg`), everySeconds: SEAM.step, secondsBefore: SEAM.before, rows: strips.map(at) })),
  };
}
