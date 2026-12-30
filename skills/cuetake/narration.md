# Narration and Subtitles

A Narration is spoken commentary: Lines in one language, which you write and a separate speech tool voices. CueTake places each Line's audio, mixes it into the Final and draws Subtitles from its text; it never synthesizes speech. Voice the Lines **before** recording, so `d.say` can hold each Line for as long as it is spoken and the picture follows the voice.

## 1. Write and voice the Lines

One Line per beat reads well: a short phrase the viewer hears while the action happens. Have a speech tool write one audio file per Line (WAV, MP3, M4A, Ogg or FLAC). Use the one the user has; where there is none, a new one brings a model, a licence and perhaps text leaving the machine, so installing it is theirs to agree to. For a quick pacing draft on macOS, `say -o intro.wav --data-format=LEI16@24000 "Invite a teammate."` works.

Then write `narration.json` beside the audio:

```json
{
  "language": "en",
  "lines": [
    { "id": "intro", "text": "Invite a teammate by email.", "audio": "intro.wav" },
    { "id": "send", "text": "Then send the invite.", "audio": "send.wav",
      "words": [{ "text": "Then", "start": 0.08, "end": 0.3 }] },
    { "id": "share", "text": "Copy the link and send it to your team.", "audio": "share.wav",
      "phrases": ["Copy the link ", "and send it ", "to your team."] }
  ]
}
```

| Field | Meaning |
| --- | --- |
| `id` | Letters, digits, `.`, `-` and `_`; unique in the file. |
| `text` | What the audio says. Subtitles show it. |
| `audio` | A path relative to the file. CueTake measures the Line's length from it. |
| `words` (optional) | Word timings from the speech tool or an aligner, in seconds from the start of the Line's audio. With them, Subtitles and `word()` follow each word exactly; without, time is spread across the Line by character count. |
| `phrases` (optional) | The text cut into runs a Subtitle row must not split. Joined, they must be exactly `text`. Write them for every Chinese or Japanese Line, which has no spaces to break at, and again whenever the text changes. |
| `start` (optional) | Seconds from the start of the Take, for a Line the Scenario does not say. |
| `startCard`, `endCard` (optional) | Seconds after that card appears, for a Line spoken over it ([styling.md](styling.md)): an opening that says what the demo shows, or the call to action. |

A Line takes at most one of `start`, `startCard` and `endCard`. A new Take shows no card until you write its words or logo into `edit.json`, so `record` reports a card's Line as unplaced; once the card has words, `narrate import` places it.

## 2. Say each Line in the Scenario

```js
export async function run(d) {
  await d.at(1.5);
  await d.say('intro');                 // holds until the intro audio ends
  await d.type(d.page.getByLabel('Email'), 'ada@example.com');
  const send = d.say('send');           // not awaited: the voice runs over the click
  await d.click(d.page.getByRole('button', { name: 'Send invite' }));
  await send;
  await d.wait(2000);
}
```

Record with `record <scenario> --narration narration.json`. To change the picture as the voice names something, wait for that word of the Line:

```js
const build = d.say('build');           // "First to-spec, then TDD."
await d.focus(spec);
await build.word('TDD');                // resolves as the voice starts "TDD"
await d.focus(tdd);
await build;
```

- `word(text)` finds a word or phrase in the Line's `text`, ignoring case, in any language.
- Each call looks after the previous match, so wait for words in the order they are spoken. A word said twice is two calls; more of the text (`'then TDD'`) picks one occurrence.
- Text the Line does not say after the previous match fails the Take.
- A focus on a word is framed as the word is spoken. A click, scroll or typing takes its own time, so start it on an earlier word. `verify` warns about each word the Scenario reached more than 0.2 s late.

Without `--narration`, `d.say(id, text)` only marks where a Line starts: it does not wait, and `word` resolves at once. Use it for a first draft, then import audio for the same ids.

`record` reports the Lines that were never said and have no `start`, `startCard` or `endCard`. Render leaves them out.

### Pacing the picture by the voice

The Lines set the pace. `d.say(id)` holds until its Line ends, so a Line about a reveal is its hold. Write one Line per beat. Start it as the beat starts, without awaiting it, so voice and action run together, and await it before the reveal:

```js
const line = d.say('send');
await d.type(email, 'ada@example.com');
await d.click(send);
await line;
```

A beat that starts by loading a page is the exception: the voice would talk over a loading page. Let the previous Line end, load, frame what the Line names, and only then start the Line:

```js
await intro;                                                       // the last Line ends before the page changes
await d.click(d.page.getByRole('link', { name: 'Courses' }), { focus: false });
const list = d.page.getByRole('list', { name: 'Courses' });
await d.fastForward(() => list.waitFor());
await d.focus(list);                                               // in place before the voice starts
const courses = d.say('courses');
```

With a Narration the camera follows the voice: frame what each Line names, and have the picture in place before the voice talks about it. Inside a Line, move the picture on the words the voice names with `line.word(text)`, not timed waits, which drift from the voice.

- **Every move lands and rests.** The words a Line moves the camera on are at least about 1.5 s apart: the camera needs up to 0.9 s to get there, and the viewer about 1.2 s to settle and take it in. Where the voice names things faster, frame them in one shot and highlight each as it is named. `verify` warns of each shot the camera rested on for less than 1.17 s.
- **Keep an even beat.** Spread the moves over the Line, on the words that name what to look at. A burst of quick moves reads as jitter.
- **A far move takes longer.** A shot more than a view away is reached through the wide shot, about 1.5 s. Give it that much more time, or frame what the viewer compares in one shot, at a lower `zoom` if needed.
- **Give each page change its time.** Every page change steps back wide and comes in again. Say everything a page shows while it is on screen, rather than leaving and coming back for each point.

A Take for a short-video feed opens on its hook: the first Line starts at 0, over the wide page, and the camera heads in on the first thing it names. Anywhere else the opening waits about a second before the first Line. The ending keeps its 2 s after the last Line.

```js
const hook = d.say('hook');                                        // at 0, without d.at
await hook.word('invite');
await d.focus(d.page.getByRole('button', { name: 'Invite' }));
await hook;
```

## 3. Change Lines after recording

- **New audio or text**: voice again, then run `narrate import <take> narration.json`. Lines keep their start in `edit.json`. The command reports each Line's start and duration, and any Line that overlaps the next one or runs past the end.
- **Timing and volume**: change a Line's `start` or `volume` (1 is as recorded) under `narration.lines` in `edit.json`, then `render`. A Line on a card has `startCard` or `endCard` in place of `start`; change one into another to move it. Keep the start of a Line the Scenario waited on with `word`, since the actions stay where Capture recorded them.

Render and `verify` stop on a Line that overlaps the next one, runs past the end of the Take or onto the End card, or is spoken during a fast-forward or while Sound is heard. The error names the Line and the seconds involved. Move or shorten the Line, or place it on a card: CueTake never moves Lines or stretches the picture. Record again only when the picture must change to make room.

## Subtitles

`render` always writes `subtitles.srt` and `subtitles.vtt`, and by default also burns the Subtitles into the Final, outside the camera, so they keep their size while it zooms.

- Each cue is one row at the bottom of the Final, on screen at least a second. A cue that would cover what the camera frames moves to the top.
- A row holds what fits 90% of the Final's width, at most 16 characters in Chinese, Japanese or Korean and 42 otherwise. `subtitles.maxChars` in the Edit sets the width yourself.
- Rows break at a sentence or clause end, then at the end of one of the Line's `phrases`, then at a space.
- Rows are punctuated as subtitles in the Narration's `language` are; Chinese rows, for example, drop commas and full stops.
- Burned-in Chinese, Japanese or Korean needs a font. On macOS the built-in uses PingFang SC; anywhere else `render` stops until the Edit or Look names one as `subtitles.files.font`.
- Styling and placement are in [styling.md](styling.md). `"subtitles": { "burn": false }` keeps them to the files.

The Final gets one mono audio track mixing the Lines, the heard Sound and the click sounds. `verify` checks that it is there and decodes, and that the subtitle files match the Lines.
