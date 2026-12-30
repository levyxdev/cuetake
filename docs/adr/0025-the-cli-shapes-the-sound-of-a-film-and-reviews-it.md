# The CLI shapes the sound of a Film and reviews it

The first two Films each came with the same helpers, written by hand: FFmpeg expressions that muffle, silence and open the music along the story, a pass that brings the mix to -14 LUFS, and scripts that lay out a frame per half beat and the frames across each seam. They were rewritten, and debugged, each time. They are now `cuetake film music`, `film master` and `film review` (`src/film.js`). An agent that made a Film from the guide alone then wrote one more of its own, to find the beat and the bars of its track, which is now `film beats`.

The line of ADR 0024 stays where it was. The agent writes the Film, its story, pictures, motion and cues, as code of its own. The CLI does what is the same whatever the Film is: arithmetic on sound, and showing an agent, which cannot watch or listen, what it made. `film music`, `film voice` and `film review` read the cue list that `film.mjs` writes, so the beat and the seams have one source.

The first Film with a voice added `film voice`, and music that steps down under it. The cue list holds the Narration and when each of its Lines starts; the CLI lays them out, refuses Lines that overlap, and measures how far each is over the music, a first sign of whether a voice the agent cannot hear can be understood; a transcript of the mix is the surer one.

Three Films in a row then came with the same mixer, copied from one to the next, because the sounds that fit a Film best are its product's own and no library's tool takes those. `film mix` lays any sound file on its moment, at a margin over the music there, and writes the whole sound, mastered. Which sound, where and how strong stays in the cue list, with the agent.

The music stepped down by the same amount in every band, bass included, which covers no word but is most of what makes music feel present. It now steps down by band, most from 1 to 5 kHz, where words are told apart, and little under 200 Hz. On a finished Film with a voice, as much of the voice stood clear of the music as before, with the music 5 LU louder under it. HyperFrames' carve gave the idea; its filters follow the voice moment to moment, which is the pumping rejected below. How far a Line is over the music is measured where words are heard, since bass would otherwise count against it.

`film mix` also listens as a phone does, both channels joined and without lows, and lists the effects that disappear there. Nobody finds those on headphones, and an agent finds them nowhere.

The agent chose the music alone, though it cannot hear it, and the user first heard it in a finished Film, whose every cut was timed to it. `film audition` now writes an excerpt of each track worth considering, and the user picks before a shot is timed. The excerpts are equally loud, because the louder of two sounds better whatever it is, and each is the stretch around the turn that `film fit` would play, as cinetic-studio compares takes aligned to one cut, because that is what the Reveal or the payoff will lean on.

An agent had no music to offer unless the user had a music skill, so `film find` searches two libraries whose licenses allow a promo video, `film fetch` downloads what was chosen, and `film fit` measures each track against the Film: whether it is long enough, where to start it so that a bar meets the turn, whether someone sings against the voice, what a phone loses of it. The measures rule tracks out and find the place to start; they do not tell which is good, which stays with the user's ear, nor which suits the tone: techno that measured well was offered for a deadpan comedy, and was wrong from its first bar. So the search starts from the Film's tone in words, and `film find` shows how the library tags a piece, by mood and instrument, and what its composer says it is for. Agents that had only the guide then chose for four other Films, from a grandmother's photographs to a racing game: the tone led each search, but a beat played freely counted as a problem, which put a metronomic track before tender piano, so it is now only told. The placement is after cinetic's `sfx.mjs fit`, which ranks the starts of one track by the lift at the turn, the level under the whole film and an opening that is heard. It knows of no voice: a track 18 dB lower before the turn than after it came first, and had to be raised by up to 25 dB there to stay with the voice, so under a voice a track may be held back by 12 dB at most. Where macOS 27 hears singing is no proof alone: 11 ms cut from one synthesizer track turned 0.7 s of it into 9.4. So Sound Analysis must name a voice too, or the user is asked to listen. What `film fit` could not check it says, as HyperFrames' audio reader does. CueTake ships no track and no list of tracks: a list goes stale, and the libraries' own data name the title, the length, the file and the license. `film mix` repeats the credit a track asks for, since that is due long after it was chosen, and says so when music has no known source, as cinetic's `credits` does. The credit is a tag in the file itself: a record beside it is lost when the file is renamed or moved into the Film.

Mixkit's terms forbid mass downloads by script, so a search reads one page a word, five at most, and a fetch takes twelve tracks at most, each named. incompetech publishes its catalogue for programs to read.

The bars of a track were a guess, right in 17 of 30 cuts of 15 loops whose first beat is known. macOS 27 has Music Understanding, which found it in 20; the helper of ADR 0009 asks it, so that no compiler is needed. In the 15 cuts where the two agreed they were right each time, so that is when `film beats` is `sure` of music that is no loop. Where they disagree macOS is believed, but not for sure; on other systems it stays a guess.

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

- **A track is a loop when it lasts a whole number of bars.** Rejected: a minute cut from a song at 120 bpm does too, and was given a first bar 1.3 s off, for sure. It must also have a beat at its start.
- **Openverse, FreePD and ccMixter as libraries.** Rejected: the first answers programs with a check for humans, the second has closed, and in the third the license of a remix rests on what was put into it.
- **A model that judges whether music matches words**, as cinetic had its effects judged. Rejected: it needs Python and a large download, and the user hears the last two or three anyway.
- **Generating music**, as HyperFrames and OpenMontage can. Rejected: nobody has heard it, and it needs an account or a model.

## Consequences

- FFmpeg stays unnecessary for demos: only the `film` commands start it.
