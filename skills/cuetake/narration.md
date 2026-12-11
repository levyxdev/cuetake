# Narration and Subtitles

A Narration is spoken commentary: Lines in one language, which you write and a separate speech tool voices. CueTake places each Line's audio, mixes it into the Final and draws Subtitles from its text. It never synthesizes speech itself (ADR 0006). Voice the Lines **before** recording, so `d.say` can hold each Line for as long as it is spoken and the picture follows the voice.

## 1. Write and voice the Lines

Write one Line per beat of the demo, in the language the user asked for: a short phrase the viewer hears while the action happens. Have the speech tool the user chose write one audio file per Line (WAV, MP3, M4A, Ogg or FLAC). If none is set up yet, ask the user which one to use. Speech models and their licences are the user's choice, and narration text leaves the machine only when the tool they choose is a cloud service. For a quick pacing draft on macOS, `say -o intro.wav --data-format=LEI16@24000 "Invite a teammate."` works.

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

- `id`: letters, digits, `.`, `-` and `_`; unique in the file.
- `text`: what the audio says. Subtitles show it.
- `audio`: a path relative to the file.
- `words` (optional): word timings from the speech tool or an aligner, in seconds from the start of the Line's audio. With them Subtitles change exactly as each word is spoken; without them, time is spread across the Line by character count.
- `phrases` (optional): the text cut into the runs a Subtitle row must not split, such as words and short phrases. Joined, they must be exactly `text`, spaces and punctuation included; `record` and `narrate import` refuse a Line whose `phrases` do not join to its text. Write them for every Chinese or Japanese Line, since those languages have no spaces to break at.
- `start` (optional): seconds from the start of the Take, for a Line the Scenario does not say.
- `startCard` (optional): seconds after the Final starts, for a Line spoken over the Start card ([styling.md](styling.md)), such as an opening that says what the demo shows.
- `endCard` (optional): seconds after the End card appears ([styling.md](styling.md)), for a Line spoken over it, such as the call to action.

Give a Line one of `startCard`, `start` and `endCard`. A new Take shows no card until you write its words or logo into `edit.json`, so `record` reports a card's Line under `startCard` or `endCard`, unplaced; once the card has words, `narrate import` places it.

Write `phrases` with the text, before voicing: the speech tool only adds `audio` and `words`. When you change a Line's text, write its `phrases` again.

CueTake measures each Line's duration from its audio; any duration the file states is ignored.

## 2. Say each Line in the Scenario

```js
export async function run(d) {
  await d.at(1.5);
  await d.say('intro');                 // holds until the intro audio ends
  await d.type(d.page.getByLabel('Email'), 'ada@example.com');
  await d.say('send');
  await d.click(d.page.getByRole('button', { name: 'Send invite' }));
  await d.wait(2000);
}
```

Record with `record <scenario> --narration narration.json`. The Narration and its audio are copied into the Take's `narration/` folder first. Each `d.say(id)` starts its Line and waits for its audio to end, and the Line's start seeds `edit.json`. To speak over an action, start it without awaiting the Line: `const intro = d.say('intro'); await d.click(...); await intro;`.

To change the picture as the voice names something, wait for that word of the Line:

```js
const build = d.say('build');           // "First to-spec, then TDD."
await d.focus(spec);
await build.word('TDD');                // resolves as the voice starts "TDD"
await d.focus(tdd);
await build;
```

`word(text)` finds `text` in the Line's `text`, ignoring case, in any language, a phrase as well as a word, and resolves when the voice starts it: by the Line's `words` when it has them, otherwise by spreading the Line over its characters, as Subtitles do. Each call looks after the previous one's match, so wait for words in the order they are spoken; a word said twice is two calls, and more of the text (`'then TDD'`) picks one occurrence. Text the Line does not say after the previous match fails the Take, naming the Line and its text.

A focus marked on the word is framed as the word is spoken, since the camera starts moving before its targets. A click, scroll or typing takes its own time, so start it on an earlier word. When the Scenario reaches `word` after the voice already said it, `word` resolves at once, and `verify` warns about each word reached more than 0.2 s late.

Without `--narration`, `d.say(id, text)` only marks where a Line starts and does not wait, and `word` resolves at once, still failing on text the Line does not say. Use it for a first draft, then import audio for the same ids.

`record` reports the Lines that were never said and have no `start`, `startCard` or `endCard`; Render leaves them out.

## 3. Change Lines after recording

- **New audio or text**: voice again, then `narrate import <take> narration.json`. It replaces the Take's Narration. Lines keep their start in `edit.json`, and a new Line takes the `start`, `startCard` or `endCard` the file gives it. The command reports each Line's start and duration, and any Line that overlaps the next one or runs past the end.
- **Timing and volume**: `edit.json` holds `narration: { volume, lines: [{ id, start, volume }] }`. Change `start` (seconds) or `volume` (1 is as recorded), then `render`. A Line on a card has `startCard` or `endCard` in place of `start`: seconds from when the card appears, since a card has no Source time; change one into another to move a Line between them. You only need to record again when the picture must change to make room. Moving a Line leaves the actions that waited for its words where Capture recorded them, so keep the start of a Line the Scenario waited on with `word`.

A Line that overlaps the next one, runs past the end of the Take, onto the End card or past the end of the Final, or is spoken while the Final fast-forwards ([scenarios.md](scenarios.md)) stops `render` and `verify`, with an error naming the Line and the seconds involved, and so does one where Sound is heard ([Sound](scenarios.md#sound)). Move or shorten the Line, or place it on a card; CueTake never moves Lines or stretches the picture. The cards are where the picture waits for the voice, before and after the Take: each holds until its last Line ends, plus a second, and a Start card's Lines always end before the Take starts.

## Subtitles

`render` always writes `subtitles.srt` and `subtitles.vtt` into the Take. By default it also burns them into the Final, drawn outside the camera so they keep their size while it zooms. Rows hold what fits 90% of the Final's width at the Subtitles' font size, by the average width of the Line's characters, a Chinese, Japanese or Korean character taking one em and any other half of one, but never more than 16 characters in Chinese or Japanese text or a Narration in Korean, or 42 otherwise: a 16:9 Final at the built-in 56 px gets those 16 and 42, and a portrait Final, 1080 1080p pixels wide, at 52 px gets 37 in English. Set the Edit's `subtitles.maxChars` to choose the width yourself. They break at a sentence or clause end where one is near, otherwise at the end of one of the Line's `phrases`, then at a space, and only then between two Chinese or Japanese characters. Rows are punctuated as subtitles in the Narration's `language` are: Simplified Chinese drops commas and full stops, a space standing for one inside a row; Traditional Chinese keeps commas inside a row but no full stops; Japanese turns `、` into a space and `。` into a full-width one; Korean joins two sentences in a row with a comma. None of them ends a row on a comma or full stop, and `？！…` stay. English and other languages keep their punctuation. By default each cue shows one row at the bottom of the Final, over the page, and stays on screen at least a second; a cue that would cover a target the camera frames, or the point a click lands on, moves to the top.

Subtitles are an item in the Edit, and a Look can save them like the cursor: see [styling.md](styling.md). Set `"subtitles": { "burn": false }` to keep them to the files.

Burned-in Chinese, Japanese or Korean needs a font. On macOS the built-in uses PingFang SC. Anywhere else, `render` stops until the Edit or Look names a font file as `subtitles.files.font`.

## Audio in the Final

The Final gets one mono 48 kHz track, mixing the Lines, the heard Sound and the click sounds ([styling.md](styling.md)): AAC where the platform encodes it (macOS, Windows), Opus otherwise. `render.json` records which. `verify` checks that:

- the track is there whenever the Edit places Lines, hears Sound or plays click sounds, decodes, and lasts as long as the video;
- every Line's audio decodes;
- no Lines overlap and none runs past the end;
- every span of Sound is heard where [Sound](scenarios.md#sound) allows;
- the subtitle files match the Lines;
- burned-in Subtitles were drawn while each Line is spoken.
