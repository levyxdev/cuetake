# The sound of a Film

Music carries the Film and acts the story: held back or muffled in the tension, silent for the moment that ends it, open on the product's name or first action, and pulled down for the last beat before the payoff. Each effect has a cause on screen. Use the product's own sounds, and write down where each came from. `cuetake film mix film/cues.json --out film/assets/mix.wav` writes the whole sound from the cue list: the track cut and shaped, the voice, and the effects over them, at -14 LUFS with its peaks under -1 dBTP and its end faded. When you mix with another tool, `film music` and `film voice` give it the parts, and `film master` finishes what it made.

## Which music

The product's own or the user's first. Otherwise search, download and compare, then let the user choose. CueTake brings no music: these fetch it from Mixkit, which asks for no credit, and incompetech, which does.

```bash
cuetake film find minimal techno confident --bpm 100-128 --out music
cuetake film fetch mixkit-160 mixkit-134 incompetech-USUAN2300006 --out music
cuetake film fit music/*.mp3 --length 33 --hit 22 --voice
```

1. Write the Film's tone in one sentence before you search, from its pictures and its words: who is on screen, how they behave, what the viewer should feel. Then name the music such a scene has in films and shows. Two birds with blank stares who talk past each other on a sofa are deadpan comedy: plucked strings, a bass clarinet, a dry bass, room for the pauses. The product being an App says nothing about it; minimal techno belongs to a sleek product, not to a joke.
2. `find` takes one to five single words out of that sentence, for the feel, the genre or an instrument: `humorous pizzicato dialog`, `calm piano`, `minimal techno confident`. Search two or three times, with words for different music that would each suit the tone. Read each `about` and `note`, where the composer says what the piece is for, and fetch six to eight that fit in so many words; "bad under dialog" rules one out under a voice. Leave out the one your last Film used.
3. `fit` measures each against this Film: `--length` in seconds, `--hit` the second of the turn, where the Film changes, `--voice` when someone speaks. The best comes first, with the second of the track to start `from` so that the first beat of a bar meets the turn, its `lift` there in dB, and `held`, how far the music before the turn is under the music after it. Under a voice an even track with a small lift works better than a big one: what plays 20 dB lower before the turn has to be raised until its lift is gone. A track with `problems` goes, unless you can say how the Film answers each. Tell the user what is `unchecked`, and ask them to listen for it. It measures how a track lies in the Film, not whether it suits the tone: one that does not goes, however well it measures. Where a story has no turn, `--hit` is where its first example starts.
4. Judge the feel by what it prints: `onsets`, the notes and hits a second, are 1.5 to 3 in a calm track and 5 to 7 in a driving one, so a quiet or warm Film takes a low number; `sounds` are the instruments heard. With a low `lift`, the parts of the cue list must hold the music back before the turn.
5. Nobody has heard the tracks yet: the numbers rule out, the user's ear chooses.

With a music skill the user has, or a track from elsewhere, read its license yourself, then run `fit` on it too. When nothing suits, ask the user for a track; never write music in code, which nobody has heard.

**The music, by ear.** Shots, cuts and motion are timed to the music, so the user picks it before the board is timed, unless they gave a track or said to just make it. Keep two or three that would each make a different Film of the story, and write an excerpt of each:

```sh
cuetake film audition a.mp3 b.mp3 c.mp3 --length 33 --hit 22 --voice --out music/audition
```

Each excerpt is what the Film would play around its turn, so give `film fit`'s numbers from the board. It prints each track's `lift` there in dB: near 0 the track stays level, and only its parts in the cue list can hold it back and open it. Give the user the files by their letters, with a few words on what each does to the story, its terms and whether it needs a credit, and your recommendation first. Say of each why it suits the tone. When the pictures exist already, lay each track under them instead of sending excerpts: what suits is heard only there. When they like none, ask what was wrong and look again. When they said to just make it, take your own first and name it in your reply. Sound effects are not part of this: you choose them, and they hear them in the Film.

**Where the music goes.** A part with `from` jumps to another second of the track, so that a song longer than the Film still ends on its own last bars: find where they start in `changes`, and jump there on the first beat of a bar, from the same place in a bar, best out of a silence.

## A voice

A voice carries what the picture cannot: a dialogue, a joke with a punch line, a character of the product who speaks. When the words on screen already tell it, music alone is stronger. Ask the user when they have not said, and let them hear one Line before the Film is built on a voice they do not know.

Voice the Lines before the board is timed, with a voice skill the user has, as [narration.md](narration.md) says: the Film is timed to what was read, not the other way round. Then name the second each Line starts at in the cue list, by its id:

```json
"voice": { "file": "../voice/narration.json", "starts": { "ask": 0.05, "pick": 3.6 }, "duck": -10 }
```

- Lines may not overlap. The music steps down `duck` dB under each, most where words are heard and least in the bass, so it keeps its body, and comes back between them. `lines` tells how many LU each Line is over the music where words are heard: 12 to 18 is clear. Lower the music's `gain` or `duck` until it is.
- A shot starts on a beat, and its Line up to half a beat after. The picture answers on the word: take the word's time from `words` in the completed Narration, add the Line's start, and put the press, the number or the cut there.
- A feed is often watched without sound, so the story must hold on the screen too: the product's own text shows what is said, or the two or three words that matter do. A subtitle of every Line would be one more thing to read over text that says the same.
- Leave holes. A burst of quick shots, the silence before the payoff and the last bar of the music are better without a voice.
- **With a voice, transcribe the finished mix**, when the user's voice skill can, and compare it with the Lines. A word heard wrong there and right in the Line alone is covered, even where `lines` looks fine, since a short consonant needs more room than a Line's average tells. Transcribe the voice with the music alone and with the effects alone to see which covers it, then move the effect, or hold the music back with a part under that Line.

## Effects

- An effect lands on the frame of its picture, or one after.
- Fewer than you think: one a second at most, over the whole Film, for what the viewer should notice, and none for what merely moves. A sound that comes back takes another of two or three files, or drops out after the first few times. Give the payoff the highest `over` of the Film, small clicks and pops the lowest, and leave the end card to the music.
- Short and dry: a click, a tick, a tap, paper, cloth, gone within 0.2 s, a whoosh within 0.4. Launch films of the best studios have no bells, chimes, dings or sparkles, which argue with the key of the music; those, risers and booms are for a game, a joke, or a product that makes them itself. Four to eight files make the palette of a Film.
- The turn belongs to the music: a breath of silence, a third to half a second long, then the music back on the beat is the hit. An effect there is a soft tap under it, or none.
- `over` is how far an effect's peak is above the mean of the music under it: 9 to 15 dB, 11 when you leave it out. In a silence it is measured from the rest of the music. The effect starts to sound at `t`; with `meet: "peak"` it is loudest there, for a whoosh that carries a cut.
- Take sounds from the product itself first, then from a sound skill the user has. `film mix` prints the `lines` each effect sounds over: move it off a word, or lower its `over`.
- A phone's speaker has no bass and joins both channels, and most viewers of a feed listen on one. `lostOnPhone` in `film mix` lists the effects it leaves under the rest: for one that matters, take a sound with a click or a crack in it, or lay one over it; one that does not matter goes. Raising `over` only makes a deep sound boom on headphones.
