# The sound of a Film

Music carries the Film and acts the story: held back or muffled in the tension, silent for the moment that ends it, open on the product's name or first action, and pulled down for the last beat before the payoff. Each effect has a cause on screen. Use the product's own sounds, and write down where each came from. `cuetake film mix film/cues.json --out film/assets/mix.wav` writes the whole sound from the cue list: the track cut and shaped, the voice, and the effects over them, at -14 LUFS with its peaks under -1 dBTP and its end faded. When you mix with another tool, `film music` and `film voice` give it the parts, and `film master` finishes what it made.

## Which music

The product's own or the user's, if there is one. Otherwise search, download, compare and choose. CueTake brings no music: these fetch it from Mixkit, which asks for no credit, and incompetech, which does.

```bash
cuetake film find minimal techno confident --bpm 100-128 --out music
cuetake film fetch mixkit-160 mixkit-134 incompetech-USUAN2300006 --out music
cuetake film fit music/*.mp3 --length 33 --hit 22 --voice
```

1. Put the Film's tone in one sentence first, from its pictures and its words: who is on screen, how they behave, what the viewer should feel. Then name the music a scene like that has in films and shows. The kind of product says little: a bank's app, a drawing app for children and a racing game are all software and share no music, and one product can have a solemn Film and a silly one. Searches that skip this step come back with the same cool electronic track for everything.
2. `find` looks for one to five single words: a feel, a genre, an instrument, such as `humorous plucked`, `nostalgic piano`, `aggressive electronic`. The libraries tag by those, so "competent" or "cooking" finds little or a pun; it lists the words nothing carries as `unmatched`. Two or three searches for different music that would each suit the tone give more to choose from than one. Judge a track by its `about`, and by its `note` where the composer wrote one: some say outright what the piece is for, or that it is bad under dialog.
3. `fit` tells how each track lies in this Film: `--length` in seconds, `--hit` the second of the turn, where the Film changes for good (after a crash, the restart; without a turn, the first example), `--voice` when someone speaks. Its order knows nothing of tone, so a track that suits the story and comes third is better than one that measures well and does not; and it favors a rise at the turn, so where the turn is a hush, a light going out or a loss, let a part of the cue list silence or muffle the music there. What it tells:
   - `lift` is the step at the turn itself, `held` how much quieter everything before it is, `levels` the shape of the whole: a dip or a swell in the wrong place shows there. With a `lift` near 0 the parts of the cue list have to hold the music back before the turn. Under a voice a level track works better than a big rise: what plays 20 dB lower has to be raised until its lift is gone.
   - `onsets`, the notes and hits a second, are the pace: about 1 to 3 is sparse, 5 and more is busy. It is not the mood: a crowded kitchen is warm and busy. Under constant speech, fewer leave more room.
   - `problems` are what a viewer would hear go wrong, each with an answer only if the Film gives one. `unchecked` is what nobody knows yet, and is worth passing on when you hand over. Neither says whether the music is good: nobody has heard it.

With a music skill the user has, or a track from elsewhere, read its license yourself, then run `fit` on it too. Music written in code is a last resort: nobody has heard it.

**An excerpt of each track**, for ears other than yours. You cannot hear, so when two tracks would each make a different Film and the user is there, theirs can settle it before the shots are timed to one of them:

```sh
cuetake film audition a.mp3 b.mp3 c.mp3 --length 33 --hit 22 --voice --out music/audition
```

Each excerpt is what the Film would play around its turn, all equally loud. It prints each track's `lift` there in dB: near 0 the track stays level, and only its parts in the cue list can hold it back and open it.

**Where the music goes.** A part with `from` jumps to another second of the track, so that a song longer than the Film still ends on its own last bars: find where they start in `changes`, and jump there on the first beat of a bar, from the same place in a bar, best out of a silence.

## A voice

A voice carries what the picture cannot: a dialogue, a joke with a punch line, a character of the product who speaks. When the words on screen already tell it, music alone is stronger. 

Voice the Lines before the board is timed, with a voice skill the user has, as [narration.md](narration.md) says: the Film is timed to what was read, not the other way round. Then name the second each Line starts at in the cue list, by its id:

```json
"voice": { "file": "../voice/narration.json", "starts": { "ask": 0.05, "pick": 3.6 }, "duck": -10 }
```

- Lines may not overlap, and a Line lasts as long as its audio file, a little past its last word in `words`: `film voice` prints where each ends. Where Lines follow each other fast, cut the silence off their ends. The music steps down `duck` dB under each, most where words are heard and least in the bass, so it keeps its body, and comes back between them. `lines` tells how many LU each Line is over the music where words are heard: 12 to 18 is clear. Lower the music's `gain` or `duck` until it is.
- A shot starts on a beat, and its Line up to half a beat after. The picture answers on the word: take the word's time from `words` in the completed Narration, add the Line's start, and put the press, the number or the cut there.
- A feed is often watched without sound, so the story must hold on the screen too: the product's own text shows what is said, or the two or three words that matter do. A subtitle of every Line is one more thing to read over text that says the same.
- Leave holes. A burst of quick shots, the silence before the payoff and the last bar of the music are better without a voice.
- **With a voice, transcribe the finished mix**, when the user's voice skill can, and compare it with the Lines. A word heard wrong there and right in the Line alone is covered, even where `lines` looks fine, since a short consonant needs more room than a Line's average tells. Transcribe the voice with the music alone and with the effects alone to see which covers it, then move the effect, or hold the music back with a part under that Line.

## Effects

- An effect lands on the frame of its picture, or one after.
- Fewer than you think: about one a second is a lot, for what the viewer should notice; what merely moves needs none. A sound that comes back takes another of two or three files, or drops out after the first few times. Give the payoff the highest `over` of the Film, small clicks and pops the lowest, and leave the end card to the music.
- Short and dry: a click, a tick, a tap, paper, cloth, gone within 0.2 s, a whoosh within 0.4. Launch films of the best studios have no bells, chimes, dings or sparkles, which argue with the key of the music; those, risers and booms are for a game, a joke, or a product that makes them itself. Four to eight files make the palette of a Film.
- The turn belongs to the music: a breath of silence, a third to half a second long, then the music back on the beat is the hit. An effect there is a soft tap under it, or none.
- `over` is how far an effect's peak is above the mean of the music under it: 9 to 15 dB, 11 when you leave it out. Under a Line it steps down by `duck` with the music. In a silence it is measured from the rest of the music. The effect starts to sound at `t`; with `meet: "peak"` it is loudest there, for a whoosh that carries a cut.
- Take sounds from the product itself first, then from a sound skill the user has. `film mix` prints the `lines` each effect sounds over: move it off a word, or lower its `over`.
- A phone's speaker has no bass and joins both channels, and most viewers of a feed listen on one. `lostOnPhone` in `film mix` lists the effects it leaves under the rest: for one that matters, take a sound with a click or a crack in it, or lay one over it; one that does not matter goes. Raising `over` only makes a deep sound boom on headphones. One lost under a Line, which its `lines` names, needs a hole in the voice: move it past the Line, or shorten the Line.
