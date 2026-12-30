#!/usr/bin/env node
import { parseArgs } from 'node:util';
import pkg from '../package.json' with { type: 'json' };
import { recordScenario, renderTake, verifyTake, previewTake, applyLookToTake, saveLookFromTake, importNarration, finalOf } from './pipeline.js';
import { listLooks, removeLook } from './look.js';
import { ensureHome } from './home.js';
import { BUILTINS, BUILTIN_DIR } from './styles.js';
import { doctor, installBrowser } from './environment.js';
import { uninstall } from './uninstall.js';
import { filmMix, filmMusic, filmVoice, filmMaster, reviewFilm } from './film.js';
import { filmAudition, filmBeats, filmFit } from './music.js';
import { fetchMusic, findMusic } from './music-sources.js';
import { login } from './auth.js';
import { extractFrame, closeRenderBrowser } from './render.js';
import { appTree } from './app-capture.js';
import { simulatorTree } from './simulator.js';
import { askRehearsal, closeRehearsal, rehearse } from './rehearsal.js';
import { treeLines } from './app-locators.js';
import { writeFile } from 'node:fs/promises';
import { text } from 'node:stream/consumers';
import { join, resolve } from 'node:path';

const help = `CueTake ${pkg.version} — browser demos directed by code

  cuetake doctor
  cuetake install-browser
  cuetake home
  cuetake uninstall [--auth] [--looks] [--takes] [--scenarios] [--films] [--dry-run]
  cuetake rehearse <scenario.mjs> [--auth-profile <name>] [--look <name|file.json>] [--narration <narration.json>] [--headed]
  cuetake rehearse <scenario.mjs> --close
  cuetake step <scenario.mjs> [<code>] [--try]
  cuetake record <scenario.mjs> [--out <new-directory>] [--auth-profile <name>] [--look <name|file.json>] [--narration <narration.json>] [--headed] [--use-running]
  cuetake tree <app|scenario.mjs>
  cuetake tree --simulator <device>
  cuetake narrate import <take-directory> <narration.json>
  cuetake preview <take-directory> [--look <name|file.json>]... [--at <seconds>]
  cuetake render <take-directory>
  cuetake verify <take-directory>
  cuetake frame <take-directory> <seconds> [--out <file.png>]
  cuetake login <profile> <login-url>
  cuetake look list
  cuetake look save <name> <take-directory> [--global] [--replace]
  cuetake look apply <name|file.json> <take-directory>
  cuetake look rm <name> [--global]
  cuetake styles
  cuetake film find <word>... --out <directory> [--bpm <from>-<to>]
  cuetake film fetch <id>... --out <directory>
  cuetake film fit <music>... --length <seconds> --hit <seconds> [--voice]
  cuetake film audition <music>... --length <seconds> --hit <seconds> --out <directory> [--voice] [--seconds <seconds>]
  cuetake film beats <music>
  cuetake film mix <cues.json> --out <mix.wav> [--fade <seconds>]
  cuetake film voice <cues.json> --out <voice.wav>
  cuetake film music <cues.json> --out <bed.wav>
  cuetake film master <mix.wav> --out <master.wav> [--fade <seconds>]
  cuetake film review <video> [--cues <cues.json>] [--out <directory>]

install-browser downloads the Chromium build this CueTake version drives (about 150 MB).
home prints the Home, where Scenarios, Takes, Looks and Films live, and creates it when missing: <project>/.cuetake
  when the skill that ran is installed in a project, else the user Home, ~/.local/share/cuetake.
  CUETAKE_HOME overrides it. A project Home starts with a .gitignore for takes/, which you may change.
uninstall removes CueTake's npx cache and its browser, unless another Playwright installation uses it.
  It keeps Auth profiles unless --auth, and the user Home's Looks, Takes, Scenarios and Films unless
  --looks, --takes, --scenarios and --films; a project Home is never touched. --dry-run lists what would go and removes nothing.
rehearse walks a page's Scenario in the browser record uses, without recording: it opens the page, plays
  prepare and run, acting four times faster and holding for a second at most, prints the page's elements,
  and holds the page open for step. Where the Scenario fails, it holds the page as it was then. A Scenario
  with only its config gets a run for step to fill. The actions are real. It closes by itself after 30
  minutes without a command, with --close, or when the Scenario is recorded.
step runs code, one or more statements with the Director as d, on the held page, prints what changed, and adds
  the code to the Scenario when it worked. Without <code> it reads it from standard input. ref('e12') in it is
  the element listed as [ref=e12], and is written into the Scenario as a locator. Code that returns a value
  prints it and is never added; --try runs any code without adding it.
record captures, renders and verifies a new take in <home>/takes/<name>/<time>, or in --out; an existing
  directory is never overwritten.
  Capture runs headless; --headed shows the browser window while recording. A Cloudflare
  check stops it: the page opens in a window for the user to pass it, and the Take is
  recorded again from the start in that window.
  A Scenario naming an app instead of a url records a desktop App on macOS: its windows on a Desktop.
  An App the user already runs stops it; --use-running, with the user's consent, records it as it is,
  leaves it running and puts its windows back.
  An app with a simulator, such as 'iPhone 17', is an iOS App recorded on that device of Xcode's Simulator,
  which needs no window, no grant and leaves the Mac free.
  --look seeds the first Edit from a Look and captures a page at the Look's viewport; fields the Scenario
  config names win. Without --look, the Look the Scenario config's look names is used, if any.
  --narration copies a Narration and its audio into the Take first: d.say(id) holds each Line for its audio.
tree lists the Accessibility tree of a running App (bundle id, name or .app path) with the locator for each
  element, for writing a Scenario of the App. It only reads the App. For a Scenario being rehearsed, it lists
  the elements of the held page. With --simulator, it lists the App in front on that booted device.
narrate import copies a Narration and its audio into a recorded Take, replacing its earlier one. Lines keep
  their start in edit.json; a new Line takes the start the file gives it. Render plays and subtitles them.
preview writes preview.png in the take: the current Edit beside each Look, at --at seconds of the
  Final or at the end with the camera wide. It never changes edit.json or final.mp4.
render reuses the Sources, timeline.json and edit.json, replacing final.mp4 only on success, and writes the Loop,
  loop.mp4 and loop.gif, beside it when edit.json names a loop.
verify checks final.mp4 and prints the verification report, as record and render do. Its deadTime lists every span
  of Dead time, where the Take is still with nothing said and no d.wait or d.at holds, in Final and Source
  seconds, each a fast-forward to consider; none is applied. Its camera reports, as render.json
  does, how often the camera went wide and soon came back in on the same part of the page (outAndIn), the
  share of the Take it was zoomed, how long the Targets went unseen as they ask (an action unread, a Dialog not
  shown whole) and the smallest text it zoomed in on, in 1080p pixels. Its marks give each d.mark in Final seconds,
  frames and pixels.
frame saves one Final frame as a PNG for inspection.
login opens a separate browser; close its window after logging in to save the profile.
A Look is a take's reusable styling, with the files it draws with. Looks are saved in the Home, or the
  user Home with --global; a project Look hides a user Look with the same name, and both hide the Looks
  that come with CueTake, such as vertical and plate, which rm refuses to remove. list names the code
  each Look runs. apply rewrites edit.json and copies files into styles/.
film find searches Mixkit and incompetech for music that one to five words describe, a mood, a genre or an
  instrument each, and adds what it finds to tracks.json in <directory>, with the license of each. --bpm leaves
  out other tempos where the library tells them. about is a track's genre, feel and instruments, note what its
  composer says of it; unmatched are the words no track carries. It downloads no music.
film fetch downloads tracks film find found, by id, 12 at most, and prints their files, licenses and the credit
  some need where the video is published.
film fit tells how each piece of music suits a Film of --length seconds whose turn is at --hit, with --voice when
  someone speaks in it, the best measured first: from, the second of the track to start at so that a bar meets the
  turn; its lift there, in dB, two bars against two; held, how many dB all the music before the turn is under all
  that follows; levels, each tenth of it in dB under the loudest; sure, whether its bars are known or guessed;
  steady, how evenly it keeps its beat, to 1; onsets, the notes and hits a second; onPhone, the LU a phone's speaker
  loses; sung, the seconds someone sings, and sounds, what is heard, both as macOS tells them; problems; and
  unchecked, what it could not tell and someone must listen for.
film audition writes an excerpt of each piece of music, to choose a Film's music by ear: a-<name>.m4a,
  b-<name>.m4a and so on, 15 seconds each unless --seconds says, all equally loud. Each is what the Film would
  play around its turn, placed as film fit does. It prints turn, the second of the excerpt the turn is at, the second
  of the track the Film starts from, its lift there, in dB, and its bpm.
film beats prints the clock of music with a steady tempo: bpm, beat and firstBar in seconds, the level of each bar
  of four beats under the loudest, changes, where the music changes most, and sections, where macOS 27 hears its
  parts start. sure is true for a loop, which starts on the first beat of a bar, and where CueTake and macOS 27
  hear the same bar; otherwise firstBar is a guess. steady, from 0 to 1, tells how evenly the beat is kept.
film mix writes a Film's whole sound: its music and voice, as film music and film voice below make them, and the
  cue list's cues, each { t, file, over, meet }: a sound file relative to the cue list, heard from t seconds, or
  loudest there with meet: "peak", its peak over dB, 11 by default, above the music at that moment. The result is
  mastered as film master does. It prints the gain each cue got, the Lines it sounds over, and lostOnPhone: the
  cues that a phone's speaker, one channel without lows, leaves under the music and voice, by how many dB, and
  under which Lines.
  For music film fetch downloaded, under whatever name, music tells its terms and the credit to publish with the
  video; for other music it says that they are unknown.
film voice lays a Film's Narration out as the cue list's voice says: { file, starts, gain, duck }, the file a
  Narration relative to the cue list, starts the second each Line starts at, by its id. Lines may not overlap, and
  each lasts as long as its audio file; it prints when each starts and ends.
film music cuts and shapes a Film's music as the cue list's music says: { file, from, gain, parts }, the file
  relative to the cue list, each part { t, from, gain, silent, lowpass, over } holding from t seconds on; from
  jumps to that second of the track. With a voice the music steps duck dB, -8 by default, down under each Line,
  most where words are heard and least in the bass, and lines tells how many LU each Line is over it there.
film master brings a mix to -14 LUFS with peaks under -1 dBTP and fades its end, over 1.2 s unless --fade says.
film review writes what to check a Film by into <directory>, review/ beside the video by default: sheets of a
  frame every half beat, to read it by, sheets of small frames eight a second, a row for each second, or two where
  the video is upright, to see how it moves, strips across the seams, the cover, and heard.txt, what the cue list
  makes heard, in words and seconds, for a reader who has only the pictures. It prints its length, loudness, spans
  where the picture stands still or the sound is silent, and its problems. The cue list gives its duration, beat,
  the offset of the first beat and seams, in seconds, and safe, the area { x, y, width, height } of the frame that
  the feed leaves clear, or a list of such boxes, which the sheets then show. The film commands need FFmpeg.
styles lists the built-in shaders and drawing code, with their files and starting parameters.
Styling is agent-written code and is not validated; the render page has no network.
Scenario files are trusted JavaScript. Recording runs locally and records each page's or App's Sound, which the
  Final plays only where the Scenario unmutes it; Narration is voiced beforehand by a speech tool of your choice.
`;
try {
  const { values, positionals } = parseArgs({ args: process.argv.slice(2), allowPositionals: true, options: { out: { type: 'string' }, help: { type: 'boolean', short: 'h' }, 'auth-profile': { type: 'string' }, headed: { type: 'boolean' }, look: { type: 'string', multiple: true }, narration: { type: 'string' }, at: { type: 'string' }, global: { type: 'boolean' }, replace: { type: 'boolean' }, auth: { type: 'boolean' }, looks: { type: 'boolean' }, takes: { type: 'boolean' }, scenarios: { type: 'boolean' }, films: { type: 'boolean' }, 'dry-run': { type: 'boolean' }, 'use-running': { type: 'boolean' }, close: { type: 'boolean' }, try: { type: 'boolean' }, cues: { type: 'string' }, simulator: { type: 'string' }, fade: { type: 'string' }, seconds: { type: 'string' }, bpm: { type: 'string' }, length: { type: 'string' }, hit: { type: 'string' }, voice: { type: 'boolean' } } });
  const [command, target] = positionals, looks = values.look ?? [];
  const print = data => console.log(JSON.stringify(data, null, 2));
  /** Prints found music a track to a line, so that many can be compared at a glance. */
  const printTracks = ({ tracks, ...rest }) => console.log(`{"tracks": [\n${tracks.map(track => `  ${JSON.stringify(track)}`).join(',\n')}\n]${Object.entries(rest).map(([key, value]) => `, ${JSON.stringify(key)}: ${JSON.stringify(value)}`).join('')}}`);
  const tempos = given => {
    if (given === undefined) return undefined;
    const range = given.split('-').map(Number);
    if (range.length !== 2 || !(range[0] > 0 && range[1] >= range[0])) throw new Error('--bpm takes two tempos, such as 90-120');
    return range;
  };
  if (values.help || !command) console.log(help);
  else if (command === 'doctor') { const result = await doctor(); console.log(JSON.stringify(result, null, 2)); if (!result.ok) process.exitCode = 1; }
  else if (command === 'install-browser') console.log(JSON.stringify(await installBrowser(), null, 2));
  else if (command === 'home' && !target) console.log(await ensureHome());
  else if (command === 'uninstall' && !target) print(await uninstall({ auth: values.auth, looks: values.looks, takes: values.takes, scenarios: values.scenarios, films: values.films, dryRun: values['dry-run'] }));
  else if (command === 'rehearse' && target && values.close) console.log(await closeRehearsal(target) ? 'The Rehearsal is closed' : 'No Rehearsal of it was open');
  else if (command === 'rehearse' && target && looks.length <= 1) console.log(await rehearse(target, { authProfile: values['auth-profile'], look: looks[0]?.endsWith('.json') ? resolve(looks[0]) : looks[0], narration: values.narration && resolve(values.narration), headed: values.headed }));
  else if (command === 'step' && target) console.log(await askRehearsal(target, 'step', { code: positionals[2] ?? await text(process.stdin), tried: values.try }));
  else if (command === 'tree' && !target && values.simulator) console.log(treeLines(await simulatorTree(values.simulator)).join('\n'));
  else if (command === 'tree' && target?.endsWith('.mjs')) console.log(await askRehearsal(target, 'tree'));
  else if (command === 'record' && target && looks.length <= 1) {
    // The page a Rehearsal holds would go on running beside Capture.
    await closeRehearsal(target).catch(() => {});
    print(await recordScenario(target, values.out, { authProfile: values['auth-profile'], look: looks[0], narration: values.narration, headed: values.headed, useRunning: values['use-running'] }));
  }
  else if (command === 'tree' && target) console.log(treeLines(await appTree(target)).join('\n'));
  else if (command === 'narrate' && target === 'import' && positionals[3]) print(await importNarration(positionals[2], positionals[3]));
  else if (command === 'preview' && target) print(await previewTake(target, looks, { at: values.at === undefined ? undefined : Number(values.at) }));
  else if (command === 'render' && target) { await renderTake(target); console.log(JSON.stringify(await verifyTake(target), null, 2)); }
  else if (command === 'verify' && target) console.log(JSON.stringify(await verifyTake(target), null, 2));
  else if (command === 'frame' && target && positionals[2]) {
    const out = resolve(values.out || join(target, `frame-${positionals[2]}s.png`));
    await writeFile(out, await extractFrame(await finalOf(target), Number(positionals[2])));
    console.log(out);
  }
  else if (command === 'login' && target && positionals[2]) console.log(JSON.stringify(await login(positionals[2], target), null, 2));
  else if (command === 'look' && target === 'list') print(await listLooks());
  else if (command === 'look' && target === 'save' && positionals[3]) print(await saveLookFromTake(positionals[2], positionals[3], { global: values.global, replace: values.replace }));
  else if (command === 'look' && target === 'apply' && positionals[3]) print(await applyLookToTake(positionals[2], positionals[3]));
  else if (command === 'look' && target === 'rm' && positionals[2]) print(await removeLook(positionals[2], { global: values.global }));
  else if (command === 'film' && target === 'find' && positionals[2] && values.out) printTracks(await findMusic(positionals.slice(2), values.out, { bpm: tempos(values.bpm) }));
  else if (command === 'film' && target === 'fetch' && positionals[2] && values.out) print(await fetchMusic(positionals.slice(2), values.out));
  else if (command === 'film' && target === 'fit' && positionals[2]) printTracks(await filmFit(positionals.slice(2), { length: Number(values.length), hit: Number(values.hit), voice: values.voice }));
  else if (command === 'film' && target === 'audition' && positionals[2] && values.out) print(await filmAudition(positionals.slice(2), values.out, { length: Number(values.length), hit: Number(values.hit), voice: values.voice, seconds: values.seconds === undefined ? undefined : Number(values.seconds) }));
  else if (command === 'film' && target === 'beats' && positionals[2]) print(await filmBeats(positionals[2]));
  else if (command === 'film' && target === 'mix' && positionals[2] && values.out) print(await filmMix(positionals[2], values.out, { fade: values.fade === undefined ? undefined : Number(values.fade) }));
  else if (command === 'film' && target === 'voice' && positionals[2] && values.out) print(await filmVoice(positionals[2], values.out));
  else if (command === 'film' && target === 'music' && positionals[2] && values.out) print(await filmMusic(positionals[2], values.out));
  else if (command === 'film' && target === 'master' && positionals[2] && values.out) print(await filmMaster(positionals[2], values.out, { fade: values.fade === undefined ? undefined : Number(values.fade) }));
  else if (command === 'film' && target === 'review' && positionals[2]) { const result = await reviewFilm(positionals[2], { cues: values.cues, out: values.out }); print(result); if (!result.ok) process.exitCode = 1; }
  else if (command === 'styles') print(Object.entries(BUILTINS).map(([name, { file, params }]) => ({ name, kind: file.endsWith('.glsl') ? 'shader' : file.endsWith('.css') ? 'css' : 'draw', path: join(BUILTIN_DIR, file), params })));
  else throw new Error(`Unknown or incomplete command.\n${help}`);
} catch (error) { console.error(`CueTake: ${error.message}`); process.exitCode = 1; }
finally { await closeRenderBrowser(); }
// A browser that dropped its DevTools connection is still running, but Playwright no longer closes it
// (recorder.js), and it would keep the process alive. Exiting kills every browser Playwright launched,
// once what was printed has been written: to a pipe, Node writes it later.
await Promise.all([process.stdout, process.stderr].map(stream => new Promise(resolve => stream.write('', resolve))));
process.exit();
