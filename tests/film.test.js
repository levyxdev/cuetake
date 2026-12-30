import { test, expect, afterAll, setDefaultTimeout } from 'bun:test';
import fs from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { filmMaster, filmMix, filmMusic, filmVoice, heardOf, motionGrid, musicFilter, reviewFilm, sheetGrid } from '../src/film.js';
import { filmAudition, filmBeats, filmFit } from '../src/music.js';
import { fetchMusic, findMusic, incompetechTracks, mixkitTracks, trackOf } from '../src/music-sources.js';

// FFmpeg runs many times in one test, and slowly on a busy machine.
setDefaultTimeout(60_000);
const dir = await fs.mkdtemp(join(tmpdir(), 'cuetake-film-test-'));
afterAll(() => fs.rm(dir, { recursive: true, force: true }));
const ffmpeg = (...args) => { const { status, stderr } = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-y', ...args], { encoding: 'utf8' }); if (status) throw new Error(stderr); return stderr; };
/** The mean level of `file` in dB, over `length` seconds from `t`. */
const level = (file, t, length = 0.3) => Number(ffmpeg('-ss', String(t), '-t', String(length), '-i', file, '-af', 'volumedetect', '-f', 'null', '-').match(/mean_volume: (-?[\d.]+)/)[1]);
const write = async (name, data) => { await fs.writeFile(join(dir, name), JSON.stringify(data)); return join(dir, name); };
// macOS hears music in its own way from one version to the next, so no test asks it.
const deaf = async () => null;
const withFfmpeg = test.skipIf(!Bun.which('ffmpeg'));

test('a sheet holds about thirty frames whatever the shape of the Film', () => {
  expect(sheetGrid(16 / 9)).toEqual({ columns: 5, rows: 6, cell: 460 });
  for (const aspect of [16 / 9, 1, 9 / 16]) expect(sheetGrid(aspect).columns * sheetGrid(aspect).rows).toBeWithin(20, 36);
});

test('a row of motion holds whole seconds, and a sheet of it stays within one picture', () => {
  for (const aspect of [16 / 9, 1, 9 / 16]) {
    const { columns, rows, cell, seconds, fps } = motionGrid(aspect);
    expect(columns).toBe(seconds * fps);
    expect(columns * (cell + 4)).toBeLessThanOrEqual(2300);
    expect(rows * (cell / aspect + 4)).toBeLessThanOrEqual(1560);
  }
});

test('music whose parts name no time is refused', () => {
  expect(() => musicFilter([{ gain: 3 }], { duration: 4 })).toThrow('needs the time t');
});

withFfmpeg('music is cut to the Film, silent, muffled and turned down where its parts say', async () => {
  // A high tone, which a lowpass takes away, so muffled music is told from open music by its level.
  ffmpeg('-f', 'lavfi', '-i', 'sine=frequency=6000:duration=10', join(dir, 'tone.wav'));
  const cues = await write('music.json', { duration: 5, music: { file: 'tone.wav', from: 1, parts: [{ t: 0, lowpass: 500 }, { t: 1, silent: true }, { t: 2 }, { t: 3, gain: -12, over: 0.5 }] } }), out = join(dir, 'bed.wav');
  expect((await filmMusic(cues, out)).duration).toBe(5);
  const open = level(out, 2.3);
  expect(level(out, 0.4)).toBeLessThan(open - 30);
  expect(level(out, 1.4)).toBeLessThan(-80);
  expect(level(out, 3.7)).toBeCloseTo(open - 12, 0);
  expect(level(out, 4.7, 0.2)).toBeCloseTo(open - 12, 0);
  expect(ffmpeg('-i', out, '-f', 'null', '-')).toContain('Duration: 00:00:05.00');
});

withFfmpeg('music jumps to another second of its track where a part says', async () => {
  // Silent but for its last two seconds, which a Film ends on by jumping to them.
  ffmpeg('-f', 'lavfi', '-i', "aevalsrc='0.3*sin(2*PI*440*t)*gte(t,8)':d=10:s=48000", join(dir, 'late.wav'));
  const out = join(dir, 'jump.wav');
  await filmMusic(await write('jump.json', { duration: 5, music: { file: 'late.wav', from: 1, parts: [{ t: 0 }, { t: 3, from: 8 }] } }), out);
  expect(level(out, 2.6)).toBeLessThan(-80);
  expect(level(out, 3.05)).toBeGreaterThan(-20);
  expect(level(out, 4.6)).toBeGreaterThan(-20);
});

withFfmpeg('tracks to choose from are heard equally loud, each where the Film would play it', async () => {
  // Kicks at 120 bpm under a tone. The first track rises at 20 s; the second is far quieter, and shorter than the Film.
  const track = (name, seconds, gain, tone) => ffmpeg('-f', 'lavfi', '-i', `aevalsrc='${gain}*(sin(2*PI*60*t)*exp(-30*mod(t,0.5))+${tone}*sin(2*PI*440*t))':d=${seconds}:s=48000`, join(dir, name));
  track('rises.wav', 40, 0.4, '(0.05+0.8*gte(t,20))');
  track('quiet.wav', 9, 0.02, '0.8');
  const film = { length: 25, hit: 15, listener: deaf }, out = join(dir, 'audition'), { loudness, tracks } = await filmAudition([join(dir, 'rises.wav'), join(dir, 'quiet.wav')], out, { ...film, seconds: 12 });
  expect((await fs.readdir(out)).sort()).toEqual(['a-rises.m4a', 'b-quiet.m4a']);
  expect(tracks.map(({ letter, bpm }) => [letter, Math.round(bpm)])).toEqual([['A', 120], ['B', 120]]);
  // The Film starts five seconds into the track, so that its turn meets the rise, which the excerpt has a third in.
  expect(tracks[0].from).toBeCloseTo(5, 1);
  expect(tracks[0].turn).toBe(4);
  expect((await filmFit([join(dir, 'rises.wav')], film)).tracks[0].from).toBe(tracks[0].from);
  expect(level(tracks[0].excerpt, 5)).toBeGreaterThan(level(tracks[0].excerpt, 2) + 10);
  expect(tracks[0].lift).toBeGreaterThan(10);
  expect(tracks[1]).toMatchObject({ from: 0, lift: 0 });
  for (const { excerpt } of tracks) {
    const summary = ffmpeg('-i', excerpt, '-af', 'ebur128=peak=true:framelog=quiet', '-f', 'null', '-').split('Summary:').pop();
    expect(Math.abs(Number(summary.match(/I:\s+(-?[\d.]+) LUFS/)[1]) - loudness)).toBeLessThan(0.7);
    expect(Number(summary.match(/Peak:\s+(-?[\d.]+) dBFS/)[1])).toBeLessThan(-1);
  }
  await expect(filmAudition([join(dir, 'quiet.wav')], out, { ...film, seconds: 2 })).rejects.toThrow('5 to 60 seconds');
});

withFfmpeg('a voice is laid out by its Lines, and the music steps down under each', async () => {
  ffmpeg('-f', 'lavfi', '-i', 'sine=frequency=300:duration=1', '-af', 'volume=6dB', join(dir, 'line.wav'));
  ffmpeg('-f', 'lavfi', '-i', 'sine=frequency=500:duration=10', join(dir, 'music.wav'));
  await write('narration.json', { language: 'en', lines: [{ id: 'one', text: 'One.', audio: 'line.wav' }, { id: 'two', text: 'Two.', audio: 'line.wav' }] });
  const list = starts => ({ duration: 6, music: { file: 'music.wav' }, voice: { file: 'narration.json', starts, duck: -10 } }), out = join(dir, 'voice.wav'), bed = join(dir, 'under.wav');
  const cues = await write('voice.json', list({ one: 1, two: 4 })), voice = await filmVoice(cues, out);
  expect(voice.lines).toEqual([{ id: 'one', start: 1, end: 2 }, { id: 'two', start: 4, end: 5 }]);
  expect(level(out, 0.5)).toBeLessThan(-80);
  expect(level(out, 1.3)).toBeCloseTo(level(out, 4.3), 0);
  expect(ffmpeg('-i', out, '-f', 'null', '-')).toContain('Duration: 00:00:06.00');
  const { lines } = await filmMusic(cues, bed);
  expect(level(bed, 1.3)).toBeCloseTo(level(bed, 3) - 10, 0);
  expect(lines.map(line => line.id)).toEqual(['one', 'two']);
  expect(lines[0].over).toBeGreaterThan(10);

  const refused = async (starts, message) => expect(filmVoice(await write('bad.json', list(starts)), out)).rejects.toThrow(message);
  await refused({ one: 1, two: 1.5 }, /overlap[^]*as long as its audio[^]*one 1 s, two 1 s/);
  await refused({ one: 1, two: 5.5 }, 'the Film');
  await refused({ one: 1 }, 'for two too');
  await refused({ one: 1, two: 4, three: 5 }, 'no Line three');

  // A Line of one short word has a loudness too.
  ffmpeg('-i', join(dir, 'line.wav'), '-t', '0.3', join(dir, 'word.wav'));
  await write('narration.json', { language: 'en', lines: [{ id: 'one', text: 'One.', audio: 'word.wav' }, { id: 'two', text: 'Two.', audio: 'line.wav' }] });
  const [word, sentence] = (await filmMusic(cues, bed)).lines;
  expect(Math.abs(word.over - sentence.over)).toBeLessThan(2);
});

withFfmpeg('music makes room for a voice where words are heard, and keeps its bass', async () => {
  ffmpeg('-f', 'lavfi', '-i', 'sine=frequency=700:duration=2', join(dir, 'speech.wav'));
  await write('speech.json', { language: 'en', lines: [{ id: 'one', text: 'One.', audio: 'speech.wav' }] });
  const stepDown = async frequency => {
    ffmpeg('-f', 'lavfi', '-i', `sine=frequency=${frequency}:duration=6`, join(dir, 'band.wav'));
    const out = join(dir, 'room.wav');
    const { lines: [line] } = await filmMusic(await write('room.json', { duration: 6, music: { file: 'band.wav' }, voice: { file: 'speech.json', starts: { one: 3 }, duck: -10 } }), out);
    return { by: level(out, 1) - level(out, 4), over: line.over };
  };
  const [bass, words] = [await stepDown(60), await stepDown(2500)];
  expect(bass.by).toBeCloseTo(3, 0);
  expect(words.by).toBeWithin(12.5, 14.5);
  // Bass covers no word, so a Line stands far over it, though it is as loud.
  expect(bass.over).toBeGreaterThan(words.over + 10);
});

withFfmpeg('a mix names the effects a phone does not play', async () => {
  ffmpeg('-f', 'lavfi', '-i', 'anoisesrc=color=pink:duration=6:amplitude=0.2:seed=1', join(dir, 'noise.wav'));
  ffmpeg('-f', 'lavfi', '-i', 'sine=frequency=50:duration=0.5', join(dir, 'boom.wav'));
  ffmpeg('-f', 'lavfi', '-i', 'sine=frequency=2000:duration=0.05', join(dir, 'click.wav'));
  // The same tone in both channels, one upside down: joined, they are silent.
  ffmpeg('-i', join(dir, 'click.wav'), '-af', 'pan=stereo|c0=c0|c1=-1*c0', join(dir, 'inverted.wav'));
  const cues = ['boom', 'click', 'inverted'].map((name, i) => ({ t: 1 + i, file: `${name}.wav` }));
  const { lostOnPhone } = await filmMix(await write('phone.json', { duration: 6, music: { file: 'noise.wav' }, cues }), join(dir, 'phone.wav'));
  expect(lostOnPhone.map(cue => cue.t)).toEqual([1, 3]);
  expect(lostOnPhone[0].under).toBeGreaterThan(3);
});

withFfmpeg('an effect under a Line is as far down as the words of the music are', async () => {
  ffmpeg('-f', 'lavfi', '-i', 'sine=frequency=60:duration=6', join(dir, 'bass.wav'));
  ffmpeg('-f', 'lavfi', '-i', 'sine=frequency=2000:duration=0.05', join(dir, 'tick.wav'));
  ffmpeg('-f', 'lavfi', '-i', 'sine=frequency=700:duration=1', join(dir, 'talk.wav'));
  await write('talk.json', { language: 'en', lines: [{ id: 'one', text: 'One.', audio: 'talk.wav' }] });
  const { cues: [open, under], lostOnPhone } = await filmMix(await write('talked.json', { duration: 6, music: { file: 'bass.wav' }, voice: { file: 'talk.json', starts: { one: 4 }, duck: -5 }, cues: [{ t: 1, file: 'tick.wav' }, { t: 4.3, file: 'tick.wav' }] }), join(dir, 'talked.wav'));
  expect(open.gain - under.gain).toBeCloseTo(5, 0);
  expect(under.lines).toEqual(['one']);
  expect(lostOnPhone.filter(cue => cue.t === 4.3).every(cue => cue.lines[0] === 'one')).toBe(true);
});

withFfmpeg('the clock of music is its tempo and, in a loop, its bars; of a cut piece the bars are a guess', async () => {
  const loop = join(dir, 'loop.wav'), cut = join(dir, 'cut.wav');
  // A kick on each beat at 124 bpm and a hat between beats, 64 beats long; a chord enters after 32.
  const beat = 60 / 124;
  ffmpeg('-f', 'lavfi', '-i', `aevalsrc='0.7*sin(2*PI*60*t)*exp(-25*mod(t,${beat}))+0.15*(random(0)*2-1)*exp(-60*mod(t+${beat / 2},${beat}))+0.2*sin(2*PI*440*t)*gte(t,${32 * beat})':d=${64 * beat}:s=44100`, loop);
  const whole = await filmBeats(loop, { listener: deaf });
  expect(whole).toMatchObject({ bpm: 124, beat: 0.48387, firstBar: 0, sure: true });
  expect(whole.bars).toHaveLength(16);
  expect(whole.changes).toEqual([expect.closeTo(32 * beat, 1)]);
  ffmpeg('-ss', '0.3', '-t', '25', '-i', loop, cut);
  const part = await filmBeats(cut, { listener: deaf }), off = (part.firstBar + 0.3) / beat;
  expect(part).toMatchObject({ bpm: 124, sure: false });
  expect(Math.abs(off - Math.round(off))).toBeLessThan(0.1);
});

withFfmpeg('the bars of a cut piece start where its harmony changes, not where a part enters', async () => {
  // A chord a bar at 120 bpm, one from the next, cut one beat into a bar; a louder tone enters on a third beat.
  const song = join(dir, 'song.wav'), chord = root => [0, 4, 7].map(step => `sin(2*PI*${(root * 2 ** (step / 12)).toFixed(2)}*t)`).join('+');
  const bar = (n, root) => `eq(mod(floor(t/2),4),${n})*(${chord(root)})`;
  ffmpeg('-f', 'lavfi', '-i', `aevalsrc='0.5*sin(2*PI*60*t)*exp(-25*mod(t,0.5))+0.06*(${[220, 174.61, 261.63, 196].map((root, n) => bar(n, root)).join('+')})+0.2*sin(2*PI*3000*t)*gte(t,17)':d=32:s=44100`, song);
  const cut = join(dir, 'song-cut.wav');
  ffmpeg('-ss', '0.5', '-t', '29.3', '-i', song, cut);
  const { bpm, firstBar, sure } = await filmBeats(cut, { listener: deaf });
  expect(bpm).toBeCloseTo(120, 0);
  expect(sure).toBe(false);
  expect(firstBar).toBeCloseTo(1.5, 1);

  // What macOS hears, its tempo half or whole: every bar from `from` on, and `every` seconds a beat.
  const hears = (from, every) => ({ listener: async () => ({ beats: Array.from({ length: 14 }, (_, i) => from + i * every), bars: Array.from({ length: 6 }, (_, i) => from + i * every * 4), sections: [[0, 15.5], [15.5, 29.3]] }) });
  expect(await filmBeats(cut, hears(1.5, 0.5))).toMatchObject({ firstBar: expect.closeTo(1.5, 1), sure: true, sections: [0, 15.5] });
  expect(await filmBeats(cut, hears(1.5, 1))).toMatchObject({ firstBar: expect.closeTo(1.5, 1), sure: true });
  // Where the two disagree, macOS is believed, but not for sure; one that hears another tempo is not heard.
  expect(await filmBeats(cut, hears(1, 0.5))).toMatchObject({ firstBar: expect.closeTo(1, 1), sure: false });
  expect(await filmBeats(cut, hears(1, 0.67))).toMatchObject({ firstBar: expect.closeTo(1.5, 1), sure: false });

  // Fifteen whole bars that start between two beats are no loop.
  ffmpeg('-ss', '0.75', '-t', '30', '-i', song, cut);
  expect(await filmBeats(cut, { listener: deaf })).toMatchObject({ firstBar: expect.closeTo(1.25, 1), sure: false });
});

withFfmpeg('a tempo its composer tells is believed over the one a shuffle repeats at', async () => {
  // Hits three quarters of a beat apart, as a shuffle has them, louder than its beat at 90 bpm.
  const file = join(dir, 'shuffle.mp3'), beat = 60 / 90, make = (...tags) => ffmpeg('-f', 'lavfi', '-i', `aevalsrc='0.5*sin(2*PI*60*t)*exp(-30*mod(t,${beat * 0.75}))+0.2*sin(2*PI*900*t)*exp(-40*mod(t,${beat}))':d=40:s=44100`, ...tags, file);
  make();
  expect((await filmBeats(file, { listener: deaf })).bpm).toBeCloseTo(120, 0);
  make('-metadata', 'cuetake={"bpm":90}');
  expect((await filmBeats(file, { listener: deaf })).bpm).toBeCloseTo(90, 0);
});

withFfmpeg('a track suits a Film when it is long enough, unsung under a voice, heard on a phone and lifts at the turn', async () => {
  // Kicks at 120 bpm under a chord, in whole bars; the first rises at 20 s, the second is bass alone, the third is shorter than the Film.
  const track = (name, seconds, sound) => { ffmpeg('-f', 'lavfi', '-i', `aevalsrc='0.4*sin(2*PI*60*t)*exp(-30*mod(t,0.5))+${sound}':d=${seconds}:s=48000`, join(dir, name)); return join(dir, name); };
  const lifts = track('lifts.wav', 40, '0.3*sin(2*PI*440*t)*(0.35+0.65*gte(t,20))'), bass = track('low-bass.wav', 40, '0.3*sin(2*PI*50*t)'), short = track('short.wav', 12, '0.3*sin(2*PI*440*t)');
  // Fainter before it rises than a voice leaves room for, wherever the Film starts.
  const faint = join(dir, 'faint.wav');
  ffmpeg('-i', lifts, '-t', '27', '-af', "volume='if(lt(t,20),0.1,1)':eval=frame", faint);
  const { tracks } = await filmFit([short, bass, faint, lifts], { length: 16, hit: 10, voice: true, listener: deaf });
  // What was not checked is said, not passed over: nobody listened for singing, nor heard the bars twice.
  expect(tracks[0]).toMatchObject({ track: lifts, from: expect.closeTo(10, 1), problems: [], sung: null });
  expect(tracks[0].unchecked.join()).toMatch(/sings/);
  expect(tracks[0].lift).toBeGreaterThan(4);
  const problems = file => tracks.find(found => found.track === file).problems.join();
  expect(problems(bass)).toContain('on a phone');
  expect(problems(short)).toContain('less than the Film');
  expect(problems(faint)).toContain('too quiet to stay with the voice');

  const singer = { listener: async () => ({ sung: [[0, 14], [30, 40]], labels: [{ label: 'music' }, { label: 'choir_singing' }] }) };
  const suits = async (voice, heard = singer) => (await filmFit([lifts], { length: 16, hit: 10, voice, ...heard })).tracks[0];
  expect(await suits(true)).toMatchObject({ sung: expect.closeTo(4, 1), sounds: ['choir_singing'], problems: [expect.stringContaining('against the voice')], unchecked: [] });
  expect((await suits(false)).problems).toEqual([]);
  // A synthesizer that is a voice by one account and none by the other is for someone to listen to.
  expect(await suits(true, { listener: async () => ({ sung: [[0, 40]], labels: [{ label: 'synthesizer' }] }) })).toMatchObject({ problems: [], unchecked: [expect.stringContaining('sings')] });
  await expect(filmFit([lifts], { length: 16, hit: 20, listener: deaf })).rejects.toThrow('--hit');
});

test('a library page and a catalogue tell their tracks, with the credit each asks for', () => {
  const page = { '@graph': [{ '@type': 'WebSite' }, { '@type': 'ItemList', itemListElement: [{ '@type': 'MusicRecording', name: 'Cat Walk', genre: 'House', byArtist: 'Arulo', duration: 'PT2M4S', url: 'https://assets.mixkit.co/music/371/371.mp3', license: 'https://mixkit.co/license/#musicFree' }] }] };
  const link = (path, tag) => `<a href="/free-stock-music/${path}/">${tag}</a>`;
  const card = `<div data-audio-player-item-id-value="4">${link('mood/sad', 'Sad')}</div><div data-audio-player-item-id-value="371">${link('house', 'House')}${link('mood/humorous', 'Humorous')}<i class="item-grid-music-preview__meta-time"></i></div>${link('jazz', 'Jazz')}`;
  expect(mixkitTracks(`${card}<script type="application/ld+json">${JSON.stringify(page)}</script>`, 'https://mixkit.co/x/')).toEqual([expect.objectContaining({ id: 'mixkit-371', title: 'Cat Walk', about: 'House, Humorous', length: 124, credit: null })]);
  const piece = (title, more) => ({ title, isrc: title, genre: '7', feel: 'Calming', instruments: 'Synths', description: null, bpm: '100', length: '00:03:02', uploaded: '2020-01-01', url: 'https://incompetech.com/a.mp3', license: 'https://creativecommons.org/licenses/by/4.0/', credit: `${title} by Kevin`, ...more });
  const found = incompetechTracks([piece('Old'), piece('New', { uploaded: '2026-01-01', bpm: '', description: 'For  amusing\nscenes.' }), piece('Loud', { feel: 'Aggressive', genre: '8' }), piece('Other', { license: 'https://example.com' })], [{ id: 7, genre: 'Electronica' }, { id: 8, genre: 'Funk' }], ['calm', 'electronic']);
  expect(found.map(track => track.note)).toEqual(['For amusing scenes.', null]);
  expect(found.map(({ title, bpm, length, words, credit }) => [title, bpm, length, words, credit])).toEqual([['New', null, 182, ['calm', 'electronic'], 'New by Kevin'], ['Old', 100, 182, ['calm', 'electronic'], 'Old by Kevin']]);
});

withFfmpeg('music is found, downloaded with its license, and its credit comes back with the mix', async () => {
  ffmpeg('-f', 'lavfi', '-i', 'sine=frequency=300:duration=4', join(dir, 'served.mp3'));
  const sent = await fs.readFile(join(dir, 'served.mp3')), real = globalThis.fetch, out = join(dir, 'music');
  const track = (id, more) => ({ id, title: `Song: ${id}`, artist: 'Ada', about: 'Calm', bpm: 100, length: 4, page: 'https://library.test/', url: `https://library.test/${id}.mp3`, license: 'by', terms: 'free', credit: `${id} by Ada`, words: ['calm'], ...more });
  const libraries = [{ name: 'Library', hosts: ['library.test'], search: async words => [track('one'), track('two', { words }), track('fast', { bpm: 180 }), track('away', { url: 'https://elsewhere.test/a.mp3' })] }, { name: 'Down', hosts: [], search: async () => { throw new Error('answered 500'); } }];
  globalThis.fetch = async url => new Response(String(url).includes('two') ? 'not a sound' : sent);
  try {
    const { tracks, missing } = await findMusic(['Calm piano'], out, { bpm: [90, 120], libraries });
    expect(tracks.map(({ id, credit }) => [id, credit])).toEqual([['two', true], ['one', true], ['away', true]]);
    expect(missing).toEqual(['Down: answered 500']);
    expect((await findMusic(['calm', 'competent'], out, { libraries: [{ name: 'Library', hosts: [], search: async () => [track('one')] }] })).unmatched).toEqual(['competent']);
    const got = await fetchMusic(['one', 'two', 'away'], out, { libraries });
    expect(got.tracks).toEqual([{ file: join(out, 'song-one-one.mp3'), title: 'Song: one', artist: 'Ada', license: 'by', terms: 'free', credit: 'one by Ada' }]);
    expect(got.failed.sort()).toEqual([expect.stringContaining('away: '), expect.stringContaining('is not a sound')]);
    expect((await fs.readdir(out)).sort()).toEqual(['song-one-one.mp3', 'tracks.json']);
    await expect(fetchMusic(['three'], out, { libraries })).rejects.toThrow('film find first');
  } finally { globalThis.fetch = real; }
  const { music } = await filmMix(await write('credited.json', { duration: 3, music: { file: 'music/song-one-one.mp3' } }), join(dir, 'credited.wav'));
  expect(music).toEqual({ title: 'Song: one', artist: 'Ada', terms: 'free', credit: 'one by Ada' });
  // The credit goes with the file, and music without one says so.
  await fs.copyFile(join(out, 'song-one-one.mp3'), join(dir, 'renamed.mp3'));
  expect(await trackOf(join(dir, 'renamed.mp3'))).toEqual({ ...music, about: 'Calm', bpm: 100 });
  expect((await filmMix(await write('unknown.json', { duration: 3, music: { file: 'served.mp3' } }), join(dir, 'unknown.wav'))).music).toEqual({ unknown: expect.stringContaining('license') });
});

withFfmpeg('a mix lays each effect on its moment, a margin over the music, and is mastered', async () => {
  ffmpeg('-f', 'lavfi', '-i', 'sine=frequency=200:duration=6', join(dir, 'low.wav'));
  // A quarter of a second of nothing, then a sound that swells for half a second and stops.
  ffmpeg('-f', 'lavfi', '-i', "aevalsrc='gte(t,0.25)*(t-0.25)*sin(2*PI*5000*t)':d=0.75:s=48000", join(dir, 'swell.wav'));
  ffmpeg('-f', 'lavfi', '-i', 'sine=frequency=700:duration=1', join(dir, 'said.wav'));
  await write('said.json', { language: 'en', lines: [{ id: 'one', text: 'One.', audio: 'said.wav' }] });
  const film = { duration: 6, music: { file: 'low.wav' }, voice: { file: 'said.json', starts: { one: 4 } } }, out = join(dir, 'whole.wav');
  const mixed = await filmMix(await write('mix.json', { ...film, cues: [{ t: 1, file: 'swell.wav', over: 12 }, { t: 3, file: 'swell.wav', over: 12, meet: 'peak' }, { t: 4.2, file: 'swell.wav', over: 0 }] }), out, { fade: 0 });
  expect(mixed.loudness).toBeWithin(-14.6, -13.4);
  expect(mixed.lines.map(line => line.id)).toEqual(['one']);
  expect(mixed.cues.map(cue => cue.lines)).toEqual([undefined, undefined, ['one']]);
  expect(mixed.cues[0].gain).toBeCloseTo(mixed.cues[1].gain, 0);
  // Only the effects are up here.
  const high = join(dir, 'high.wav');
  ffmpeg('-i', out, '-af', 'highpass=f=3500,highpass=f=3500', high);
  expect(level(high, 1.35, 0.1)).toBeGreaterThan(level(high, 0.7, 0.2) + 20);
  expect(level(high, 2.85, 0.1)).toBeGreaterThan(level(high, 3.1, 0.2) + 20);

  const refused = async (cue, message) => expect(filmMix(await write('bad-mix.json', { ...film, cues: [cue] }), out)).rejects.toThrow(message);
  await refused({ t: 1, sound: 'click' }, 'needs the file');
  await refused({ t: 7, file: 'swell.wav' }, 'inside the Film');
  await refused({ t: 1, file: 'swell.wav', meet: 'end' }, 'not end');
});

withFfmpeg('a master plays at -14 LUFS under its peak, and never replaces the mix', async () => {
  const mix = join(dir, 'mix.wav');
  // Quiet noise with loud clicks, which gain alone would send over the peak.
  ffmpeg('-f', 'lavfi', '-i', "aevalsrc='0.03*(random(0)*2-1)+0.6*lt(mod(t,0.5),0.002)':d=6:s=48000", '-ac', '2', mix);
  const master = await filmMaster(mix, join(dir, 'master.wav'), { fade: 0.5 });
  expect(master.loudness).toBeWithin(-14.6, -13.4);
  // The AAC encoder of the Film's render raises peaks, and HyperFrames turns the whole mix down when one passes -1 dBTP.
  ffmpeg('-i', join(dir, 'master.wav'), '-c:a', 'aac', '-b:a', '192k', join(dir, 'master.m4a'));
  expect(Number(ffmpeg('-i', join(dir, 'master.m4a'), '-af', 'ebur128=peak=true:framelog=quiet', '-f', 'null', '-').match(/Peak:\s+(-?[\d.]+) dBFS/)[1])).toBeLessThan(-1);
  await expect(filmMaster(mix, mix)).rejects.toThrow('writes a new file');
});

test('what a Film makes heard is told in words, in order, close effects as one run', () => {
  const cues = [{ t: 3, file: '../sounds/pop-2.wav' }, { t: 2.7, file: '../sounds/pop-1.wav' }, { t: 0.5, file: 'press.mp3' }];
  expect(heardOf({ music: { file: 'music.mp3' }, cues }, [{ start: 1.05, text: 'Next!' }], ['3.5 to 4 s'])).toBe([
    'Music plays, except in silence.', '0.5 s: a sound (press)', '1.05 s: a voice says "Next!"', '2.7 to 3 s: 2 sounds (pop-1, pop-2)', '3.5 to 4 s: silence', ''].join('\n'));
});

withFfmpeg('a review draws sheets, seams and the cover, and names what is wrong', async () => {
  const video = join(dir, 'film.mp4'), out = join(dir, 'review');
  // Two seconds that move, then two that stand still, loud enough to be told off for it.
  ffmpeg('-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=30:duration=2', '-f', 'lavfi', '-i', 'color=c=white:size=320x180:rate=30:duration=2', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=4',
    '-filter_complex', '[0][1]concat=n=2:v=1[v];[2]volume=18dB[a]', '-map', '[v]', '-map', '[a]', '-pix_fmt', 'yuv420p', video);
  await fs.mkdir(out);
  await fs.writeFile(join(out, 'sheet-9.jpg'), '');
  const good = await reviewFilm(video, { cues: await write('cues.json', { duration: 4, beat: 0.5, seams: [2] }), out });
  expect(good.video).toMatchObject({ width: 320, height: 180, fps: 30, frames: 120 });
  expect(good.still).toEqual(['2 to 4 s']);
  expect(good.sheets).toHaveLength(1);
  expect(good.sheets[0].rowsStartAt).toEqual(['0 s, beat 0', '1.25 s, beat 2.5', '2.5 s, beat 5', '3.75 s, beat 7.5']);
  expect(good.motion).toEqual([{ file: join(out, 'motion-1.jpg'), columns: 8, everySeconds: 0.125, startsAt: '0 s', secondsPerRow: 1 }]);
  expect(good.seams[0].rows).toEqual(['2 s, beat 4']);
  expect((await fs.readdir(out)).sort()).toEqual(['cover.png', 'motion-1.jpg', 'seams-1.jpg', 'sheet-1.jpg']);
  expect(good.problems).toEqual([expect.stringContaining('LUFS'), expect.stringContaining('dBTP')].slice(0, good.problems.length));
  expect(good.problems.length).toBeGreaterThan(0);

  // The safe area is a cyan line on the sheets: the pixel at its left edge, in the first cell.
  const box = { x: 80, y: 40, width: 160, height: 100 }, { cell } = sheetGrid(320 / 180);
  const cyanAt = x => {
    const [red, green, blue] = spawnSync('ffmpeg', ['-v', 'error', '-i', join(out, 'sheet-1.jpg'), '-vf', `crop=2:2:${Math.round(x * cell / 320)}:${Math.round(90 * cell / 320)},scale=1:1`, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']).stdout;
    return red < 90 && Math.min(green, blue) > 150;
  };
  await reviewFilm(video, { cues: await write('safe.json', { duration: 4, beat: 0.5, safe: box }), out });
  expect(cyanAt(80)).toBe(true);
  // An area wider in one part than in another is a list of boxes.
  await reviewFilm(video, { cues: await write('safe.json', { duration: 4, beat: 0.5, safe: [box, { ...box, x: 40 }] }), out });
  expect([40, 80].map(cyanAt)).toEqual([true, true]);

  const silent = join(dir, 'silent.mp4');
  ffmpeg('-f', 'lavfi', '-i', 'color=c=black:size=180x320:rate=30:duration=1', '-pix_fmt', 'yuv420p', silent);
  const bad = await reviewFilm(silent, { cues: await write('long.json', { duration: 2 }) });
  expect(bad.ok).toBe(false);
  expect(bad.problems).toEqual([expect.stringContaining('30 frames, where 2 s at 30 fps are 60'), expect.stringContaining('opens on black'), 'it has no sound']);
});

withFfmpeg('the sheets of a Film whose music starts late say which second each row starts at', async () => {
  // The picture brightens by 35 a second, so a cell's own second is read off its gray.
  const video = join(dir, 'ramp.mp4'), out = join(dir, 'late');
  ffmpeg('-f', 'lavfi', '-i', "color=black:s=320x180:r=30:d=6,geq=lum='16+T*35':cb=128:cr=128", video);
  const { sheets: [sheet] } = await reviewFilm(video, { cues: await write('late.json', { duration: 6, beat: 0.5, offset: 1.2 }), out });
  expect(sheet.rowsStartAt[0]).toBe('0 s, beat -2.4');
  for (const [row, label] of sheet.rowsStartAt.entries()) {
    const gray = Number(ffmpeg('-i', sheet.file, '-vf', `crop=100:100:100:${row * 263 + 80},signalstats,metadata=print`, '-f', 'null', '-').match(/YAVG=([\d.]+)/)[1]);
    // The sheet is a JPEG, whose gray runs from 0 to 255.
    expect(gray * 219 / 255 / 35).toBeCloseTo(parseFloat(label), 0.7);
  }
});

withFfmpeg('a Film opens on black only when its first frame is black', async () => {
  const problemsOf = async (name, from) => {
    const video = join(dir, name);
    ffmpeg('-f', 'lavfi', '-i', `color=white:s=320x180:r=30:d=2,drawbox=enable='between(t,${from},${from + 0.2})':color=black:t=fill`, video);
    return (await reviewFilm(video, { out: join(dir, `${name}-review`) })).problems.join();
  };
  expect(await problemsOf('flash.mp4', 0.5)).not.toContain('opens on black');
  expect(await problemsOf('black.mp4', 0)).toContain('opens on black');
});
