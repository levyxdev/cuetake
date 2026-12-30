import fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, parse, resolve } from 'node:path';
import { askHelper } from './app-capture.js';
import { trackOf } from './music-sources.js';
import { LOUDNESS, PEAK, STEREO, few, ffmpeg, fixed, loudnessOf, run, samplesOf } from './ffmpeg.js';

/**
 * Listening to music for a Film (ADR 0025), since the agent that chooses it cannot hear it: the beat and the bars
 * of a track, how well each of several suits the Film, and excerpts to choose by ear.
 */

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

/** What macOS hears in a sound: { labels, beats, bars, sections, sung }, the last four from macOS 27 on; null on another system, and where its helper does not answer. */
async function heardByMac(file) {
  if (process.platform !== 'darwin') return null;
  const work = await fs.mkdtemp(join(tmpdir(), 'cuetake-music-')), wav = join(work, 'music.wav');
  try {
    // A WAV, so that its seconds are FFmpeg's: decoders disagree on where an MP3 starts.
    await ffmpeg('-i', file, '-vn', '-ac', '2', '-ar', '44100', wav);
    return await askHelper(['music', wav]);
  } catch { return null; } finally { await fs.rm(work, { recursive: true, force: true }); }
}

// Two listeners agree on a beat when they place it within this share of it.
const SAME_BEAT = 0.15;
/** How far `t` is from the nearest of the beats that start at `first`, as a share of a beat, from -0.5 to 0.5. */
const offBeat = (t, first, beat) => { const k = (t - first) / beat; return k - Math.round(k); };
/** The beat of `beats` as { first, sure } on a grid of `beat` seconds: `sure`, from 0 to 1, tells how well they keep to one. */
function gridOf(beats, beat) {
  let re = 0, im = 0;
  for (const t of beats) { re += Math.cos(2 * Math.PI * t / beat); im += Math.sin(2 * Math.PI * t / beat); }
  return { first: (Math.atan2(im, re) / (2 * Math.PI) + 1) % 1 * beat, sure: Math.hypot(re, im) / Math.max(1, beats.length) };
}
/** Which of four beats most of `bars` start on, or null when they do not agree. */
function barOf(bars, first, beat) {
  const votes = [0, 0, 0, 0];
  for (const t of bars) votes[((Math.round((t - first) / beat) % 4) + 4) % 4]++;
  const most = Math.max(...votes);
  return bars.length > 2 && most / bars.length > 0.75 ? votes.indexOf(most) : null;
}

/**
 * The clock of a piece of music, and what else is heard in it: `steady` tells, from 0 to 1, how well it keeps to
 * its beat, `onsets` how many notes and hits start a second, `mac` what macOS hears, where it does, `track` what its library tells. The rest is
 * as filmBeats tells it.
 *
 * A tempo shows as the rate at which the levels rise again and again. The beat is where they rise most, which an
 * accent between beats can outdo, and the bar where the harmony changes: a guess, right about as often as not.
 * macOS 27 guesses too, and somewhat better, so its beat and bar are taken where it hears the same tempo. Where
 * both name the same bar, it was the right one in every loop tried, so the bars are `sure`. So they are in a loop:
 * a piece that lasts a whole number of bars and has a beat at its start, unless macOS hears a bar start elsewhere.
 */
async function listen(file, listener = heardByMac) {
  const [{ looks, levels, rises }, mac, track] = await Promise.all([heardIn(file), listener(file), trackOf(file)]);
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
  // A shuffle repeats every three quarters of its beat too, so where its composer tells the tempo, it is looked for there.
  const told = track?.bpm, rough = best(told ? spread(told * 0.98, told * 1.02, 40) : spread(66, 190, 496), bpm => repeats(60 / bpm));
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
  const own = best(spread(0, beat, 200).slice(0, -1), phase => {
    let sum = 0;
    for (let k = 0; k < beatsFrom(phase); k++) { const i = Math.round((phase + k * beat) / LOOK); sum += [2, 1, 0.5].reduce((all, weight, band) => all + weight * Math.max(rises[band][i] ?? 0, rises[band][i + 1] ?? 0), 0); }
    return sum / beatsFrom(phase);
  });
  const macGrid = mac?.beats?.length > 8 ? gridOf(mac.beats, beat) : null, macHears = macGrid?.sure > 0.9;
  const sameBeat = macHears && Math.abs(offBeat(macGrid.first, own, beat)) < SAME_BEAT, heard = macHears && !sameBeat ? macGrid.first : own;
  const inBars = looks * LOOK / beat / 4, loop = Math.abs(inBars - Math.round(inBars)) * 4 < 0.1 && Math.abs(offBeat(0, heard, beat)) < SAME_BEAT;
  const first = loop ? 0 : heard;
  const count = beatsFrom(first);
  const level = (band, from, to) => { let sum = 0; const a = Math.max(0, Math.round((first + from * beat) / LOOK)), b = Math.min(looks, Math.round((first + to * beat) / LOOK)); for (let i = a; i < b; i++) sum += 10 ** (levels[band][i] / 10); return 10 * Math.log10(sum / Math.max(1, b - a) + 1e-7); };
  // How much the four beats from each differ from the four before them: a part enters, or leaves.
  const change = Array.from({ length: count }, (_, k) => k < 4 || k + 4 > count ? 0 : [0, 1, 2].reduce((sum, band) => sum + Math.min(12, Math.abs(level(band, k, k + 4) - level(band, k - 4, k))), 0));
  // Harmony changes on the first beat of a bar more than on the others, whether or not a part enters there.
  const harmony = loop ? [] : harmonyChanges(await samplesOf(file, HEARD_RATE, 1), first, beat, count);
  const byHarmony = loop ? 0 : best([0, 1, 2, 3], phase => { const own = harmony.filter((_, k) => k && k % 4 === phase); return own.reduce((a, b) => a + b, 0) / own.length; });
  const byMac = macHears ? barOf(mac.bars, first, beat) : null, start = loop ? 0 : byMac ?? byHarmony;
  const bars = Array.from({ length: Math.floor((count - start) / 4) }, (_, n) => { const k = start + n * 4; return { t: first + k * beat, change: change[k], levels: [0, 1, 2].map(band => level(band, k, k + 4)) }; });
  const all = bar => 10 * Math.log10(bar.levels.reduce((sum, db) => sum + 10 ** (db / 10), 0)), top = Math.max(...bars.map(all)), lows = Math.max(...bars.map(bar => bar.levels[0])), highs = Math.max(...bars.map(bar => bar.levels[2]));
  // Eight beats at a time, how far their pulse is from where the whole piece has it: a player who speeds up and slows
  // down drifts. Of the beat, its half and its quarter, the steadiest counts, since the accents of a part can move by half a beat.
  const steady = Math.max(...[1, 2, 4].map(times => {
    const turns = Array.from({ length: Math.floor(count / 8) }, (_, n) => {
      let re = 0, im = 0;
      for (let i = Math.round((first + n * 8 * beat) / LOOK); i < Math.min(looks, Math.round((first + (n + 1) * 8 * beat) / LOOK)); i++) { const turn = 2 * Math.PI * times * i * LOOK / beat; re += onsets[i] * Math.cos(turn); im += onsets[i] * Math.sin(turn); }
      return { re, im };
    });
    return Math.hypot(...['re', 'im'].map(part => turns.reduce((sum, turn) => sum + turn[part], 0))) / Math.max(1e-6, turns.reduce((sum, { re, im }) => sum + Math.hypot(re, im), 0));
  }));
  const starts = rise.reduce((sum, v, i) => sum + (v > 9 && v >= (rise[i - 1] ?? 0) && v > (rise[i + 1] ?? 0) ? 1 : 0), 0);
  const strong = [...bars].sort((a, b) => b.change - a.change).slice(0, 8).filter(bar => bar.change > 6);
  return {
    bpm, beat: fixed(beat, 5), firstBar: fixed(first + start * beat), sure: loop ? !byMac : sameBeat && byMac === byHarmony, length: fixed(looks * LOOK, 2),
    changes: strong.map(bar => fixed(bar.t, 2)).sort((a, b) => a - b),
    bars: bars.map(bar => ({ t: bar.t, all: all(bar) - top, lows: bar.levels[0] - lows, highs: bar.levels[2] - highs })),
    steady: fixed(steady, 2), onsets: fixed(starts / (looks * LOOK), 1), mac, track,
  };
}

/**
 * The clock of a piece of music with a steady tempo: its beat in seconds, its first bar, and its bars of four
 * beats with the level of each and of its lows and highs, in dB under the loudest bar; `changes`, the seconds it
 * changes most at, and `sections`, those its parts start at, where macOS tells them. `listener` takes the place of macOS.
 */
export async function filmBeats(file, { listener } = {}) {
  const { bpm, beat, firstBar, sure, length, changes, bars, steady, mac } = await listen(file, listener);
  return {
    bpm, beat, firstBar, sure, steady, length, changes, ...(mac?.sections && { sections: mac.sections.map(([start]) => fixed(start, 2)) }),
    bars: bars.map((bar, i) => `${i + 1}: ${bar.t.toFixed(2)} s, ${bar.all.toFixed(0)} dB, lows ${bar.lows.toFixed(0)}, highs ${bar.highs.toFixed(0)}`),
  };
}

// What a phone's speaker plays of music: both channels as one, without lows or the highest highs.
const PHONE = 'aformat=channel_layouts=stereo,pan=stereo|c0=0.5*c0+0.5*c1|c1=0.5*c0+0.5*c1,highpass=f=280,highpass=f=280,lowpass=f=6400';
// A beat steadier than this holds a cut. What stops a track from suiting a Film: more loss than this, in LU, leaves a
// phone little of it, and what is sung for longer than this, in seconds, is heard against the voice.
const STEADY = 0.9, PHONE_LOSS = 9, SUNG = 1;
// How many dB the music before the turn may be under the music after it. Further down it is not heard; under a voice,
// which the music must keep near all along, less is too much already: raising it takes away the lift it was chosen for.
const HELD = 22, HELD_UNDER_VOICE = 12;

// What macOS calls a voice among the sounds it names.
const VOICES = /^(speech|singing|choir_singing|rapping|humming|yodeling)$/;

/**
 * How `file` suits a Film of `length` seconds whose turn is at `hit`: what filmFit tells of it, with `rank`, which
 * orders tracks with as many problems, and `seconds`, how long it lasts. The rank is after cinetic's `sfx.mjs fit`:
 * a lift at the turn, music that is there under the whole Film, and an opening that is heard.
 */
async function suits(file, { length, hit, voice, listener }) {
  const { bpm, beat, bars, sure, steady, onsets, length: seconds, mac, track } = await listen(file, listener), bar = 4 * beat, most = voice ? HELD_UNDER_VOICE : HELD;
  // Of what is `floor` dB under the loudest bar, all counts as equally quiet, so that a rise out of silence is no lift.
  const mean = (from, to, floor = -80) => { const part = bars.slice(Math.max(0, from), to); return part.length ? 10 * Math.log10(part.reduce((sum, { all }) => sum + 10 ** (Math.max(floor, all) / 10), 0) / part.length) : floor; };
  const starts = bars.flatMap(({ t }, i) => {
    const from = t - hit, first = i - Math.round(hit / bar), end = i + Math.max(1, Math.round((length - hit) / bar));
    if (from < 0 || from + length > seconds) return [];
    const lift = mean(i, i + 2) - mean(i - 2, i), held = mean(i, end) - mean(first, i);
    // A part of the music that starts there is a turn of its own.
    const section = mac?.sections?.some(([start]) => Math.abs(start - t) < beat) ? 2 : 0;
    const rank = Math.min(mean(i, i + 2, -20) - mean(i - 2, i, -20), 12) + section + 1.5 * Math.min(0, mean(first, end) + 8) + 0.5 * Math.min(0, mean(first, first + 1) + HELD) + 1.5 * Math.min(0, most - held);
    return [{ from: fixed(from), lift: fixed(lift, 1), held: fixed(held, 1), rank }];
  });
  const best = starts.reduce((top, start) => start.rank > top.rank ? start : top, { from: 0, lift: 0, held: 0, rank: -Infinity }), part = ['-ss', String(best.from), '-t', String(length)];
  const open = await loudnessOf(file, part), small = await loudnessOf(file, part, PHONE), onPhone = open && small ? fixed(open.loudness - small.loudness, 1) : null;
  const sung = mac?.sung ? fixed(mac.sung.reduce((sum, [start, end]) => sum + Math.max(0, Math.min(end, best.from + length) - Math.max(start, best.from)), 0), 1) : null;
  // Where macOS hears singing comes and goes with a few milliseconds in some synthesizers, so its names for the sounds must tell of a voice too.
  const voices = mac?.labels?.some(({ label }) => VOICES.test(label));
  const problems = [
    seconds < length && `lasts ${seconds} s, less than the Film`,
    seconds >= length && !starts.length && 'is too short to have a bar at the turn: give the turn a part with from',
    best.held > most && `plays ${best.held} dB lower before the turn than after it, too quiet to ${voice ? 'stay with the voice' : 'be heard'}`,
    voice && sung > SUNG && voices && `someone sings for ${sung} s of it, against the voice`,
    onPhone > PHONE_LOSS && `loses ${onPhone} LU on a phone, which plays none of its bass`,
  ].filter(Boolean);
  const unchecked = [
    voice && sung === null && 'whether someone sings in it, which only macOS 27 tells',
    voice && sung > SUNG && !voices && `whether someone sings for ${sung} s of it: macOS hears it one way and not another`,
    steady < STEADY ? 'where its beats are: it is played freely, as slow piano and strings often are, so time the Film by its sections' : !sure && starts.length && 'whether the turn meets the first beat of a bar: its bars are a guess',
  ].filter(Boolean);
  // The level of each tenth of what the Film would play: where it swells, dips and ends is not told by one number.
  const tenths = Array.from({ length: 10 }, (_, i) => { const at = n => best.from + length * n / 10, heard = bars.map((_, k) => k).filter(k => bars[k].t < at(i + 1) && bars[k].t + bar > at(i)); return heard.length ? mean(heard[0], heard.at(-1) + 1) : null; }), top = Math.max(...tenths.filter(level => level !== null));
  const { title, about, note } = track ?? {};
  return { rank: best.rank, seconds, track: file, ...(track && { title, about, note }), from: best.from, lift: best.lift, held: best.held, levels: tenths.map(level => level === null ? null : Math.round(level - top)), bpm, sure, steady, onsets, onPhone, sung, ...(mac?.labels && { sounds: mac.labels.map(({ label }) => label).filter(label => label !== 'music').slice(0, 5) }), problems, unchecked };
}
function checkTurn({ length, hit }) {
  if (!(length > 0 && hit > 0 && hit < length)) throw new Error('give --length, the seconds the Film lasts, and --hit, the second of its Reveal or payoff');
}

/**
 * How each of `files` suits a Film of `length` seconds whose turn, the Reveal or the payoff, is at `hit`, with a
 * `voice` or without: the ones with the fewest `problems` first, of those the ones that lift most there. `from` is the
 * second of the track to start at, so that its first beat of a bar, and the lift nearest to a real one, meets the turn;
 * `held` is how many dB the music before the turn is under the music after it, `levels` how loud each tenth of the Film's music is, and `unchecked` what nobody has told.
 */
export async function filmFit(files, { length, hit, voice = false, listener } = {}) {
  checkTurn({ length, hit });
  const tracks = await few(files.map(file => () => suits(file, { length, hit, voice, listener })));
  return { tracks: tracks.sort((a, b) => a.problems.length - b.problems.length || b.rank - a.rank).map(({ rank: _, seconds: __, ...track }) => track) };
}

/**
 * Writes `seconds` of each track to the folder `out`, to choose the Film's music by ear: named by a
 * letter, each where filmFit places it in the Film, the turn a third of the way in, so that what is heard is what the
 * Film will play, and all equally loud, since the louder of two tracks sounds like the better.
 */
export async function filmAudition(files, out, { length, hit, voice = false, seconds = 15, listener } = {}) {
  checkTurn({ length, hit });
  if (!(seconds >= 5 && seconds <= 60)) throw new Error('film audition plays 5 to 60 seconds of each track');
  if (files.length > 26) throw new Error('film audition names tracks by a letter, so it takes 26 at most');
  const heard = await few(files.map(file => async () => {
    const { from, lift, bpm, seconds: lasts } = await suits(file, { length, hit, voice, listener });
    const start = fixed(Math.max(0, Math.min(from + Math.max(0, Math.min(hit - seconds / 3, length - seconds)), lasts - seconds))), part = ['-ss', String(start), '-t', String(seconds)], level = await loudnessOf(file, part);
    if (!level) throw new Error(`${file} is silent`);
    return { file, bpm, from, lift, start, plays: Math.min(seconds, lasts - start), part, ...level };
  }));
  // The loudness they all reach with a gain alone, their peaks under PEAK.
  const loudness = Math.min(LOUDNESS, ...heard.map(track => track.loudness - track.peak + PEAK));
  await fs.mkdir(out, { recursive: true });
  return {
    loudness: fixed(loudness, 1), tracks: await few(heard.map(({ file, bpm, from, lift, start, plays, part, loudness: own }, i) => async () => {
      const letter = String.fromCharCode(97 + i), excerpt = join(resolve(out), `${letter}-${parse(file).name}.m4a`);
      await ffmpeg(...part, '-i', file, '-vn', '-af', `${STEREO},volume=${(loudness - own).toFixed(2)}dB,afade=t=in:d=0.02,afade=t=out:st=${fixed(plays - 0.6)}:d=0.6`, '-c:a', 'aac', '-b:a', '192k', excerpt);
      return { letter: letter.toUpperCase(), track: file, excerpt, turn: fixed(from + hit - start, 2), from, lift, bpm };
    })),
  };
}
