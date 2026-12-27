# The CLI shapes the sound of a Film and reviews it

The first two Films each came with the same helpers, written by hand: FFmpeg expressions that muffle, silence and open the music along the story, a pass that brings the mix to -14 LUFS, and scripts that lay out a frame per half beat and the frames across each seam. They were rewritten, and debugged, each time. They are now `cuetake film music`, `film master` and `film review` (`src/film.js`). An agent that made a Film from the guide alone then wrote one more of its own, to find the beat and the bars of its track, which is now `film beats`.

The line of ADR 0024 stays where it was. The agent writes the Film, its story, pictures, motion and cues, as code of its own. The CLI does what is the same whatever the Film is: arithmetic on sound, and showing an agent, which cannot watch or listen, what it made. `film music`, `film voice` and `film review` read the cue list that `film.mjs` writes, so the beat and the seams have one source.

The first Film with a voice added `film voice`, and music that steps down under it. The cue list holds the Narration and when each of its Lines starts; the CLI lays them out, refuses Lines that overlap, and measures how far each is over the music, a first sign of whether a voice the agent cannot hear can be understood; a transcript of the mix is the surer one.

Three Films in a row then came with the same mixer, copied from one to the next, because the sounds that fit a Film best are its product's own and no library's tool takes those. `film mix` lays any sound file on its moment, at a margin over the music there, and writes the whole sound, mastered. Which sound, where and how strong stays in the cue list, with the agent.

The music stepped down by the same amount in every band, bass included, which covers no word but is most of what makes music feel present. It now steps down by band, most from 1 to 5 kHz, where words are told apart, and little under 200 Hz. On a finished Film with a voice, as much of the voice stood clear of the music as before, with the music 5 LU louder under it. HyperFrames' carve gave the idea; its filters follow the voice moment to moment, which is the pumping rejected below. How far a Line is over the music is measured where words are heard, since bass would otherwise count against it.

`film mix` also listens as a phone does, both channels joined and without lows, and lists the effects that disappear there. Nobody finds those on headphones, and an agent finds them nowhere.

The agent chose the music alone, though it cannot hear it, and the user first heard it in a finished Film, whose every cut was timed to it. `film audition` now writes an excerpt of each track worth considering, and the user picks before a shot is timed. The excerpts are equally loud, because the louder of two sounds better whatever it is, and each has the track's lift in it, where it has one, because that is what the Reveal or the payoff will lean on.

## Considered options

- **Scripts in the skill's folder.** Rejected: the CLI is the only interface, and scripts there have no tests.
- **A library of sounds, or advice on which to take.** Rejected: that is a sound skill's work. `film mix` knows files alone. `film music`, `film voice` and `film master` stay for a mix made with such a skill's own tool.
- **A gain for each effect**, in dB. Rejected: a file's own level is unknown to the agent, so each gain was found by mixing twice. A margin over the music says what is meant, and stays right when the music changes.
- **Auditioning tracks in one file, one after the other.** Rejected: the user wants to hear one again, and to name it.
- **Ducking the music by the voice's level**, as a compressor does. Rejected: it pumps with every syllable and between two sentences. When each Line starts and ends is known, so the music steps down once under it.
- **Bands chosen for each voice**, as HyperFrames' carve does. Rejected: fixed bands held for every Line of the Film they were tried on, and chosen ones are one more thing an agent cannot hear go wrong.
- **Finding what a phone loses by loudness as a whole.** Rejected: it called short clicks lost that stand out in one band, 27 of a Film's 105 effects. By band it named four.
- **Judging the picture in the review**, such as text too small or a cut that jars. Rejected: its `problems` hold only what is wrong in any Film. The rest is laid out for the agent to look at.
- **Doing it without FFmpeg**, as Render does. Rejected: HyperFrames already requires FFmpeg, so nobody who makes a Film lacks it.

- **Naming the first beat of a bar in any music.** Rejected: of ten loops whose first beat is known, the beat was found in seven from the sound alone, and the bar in six, by where the harmony changes. Where the level changes, which was tried first, gave it in three: a part often enters on an upbeat. A loop, which lasts a whole number of bars, starts on one, so there the answer is `sure`; elsewhere it says that it guesses.

## Consequences

- FFmpeg stays unnecessary for demos: only the `film` commands start it.
