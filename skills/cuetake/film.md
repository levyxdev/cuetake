# Making a Film

A Film makes someone want a product, in 15 to 60 seconds: the real product on screen, with animation, type, music, sound effects and, where it helps, a voice. A demo shows how something is done. CueTake records the footage and makes the sound; [HyperFrames](https://hyperframes.heygen.com) (HTML and GSAP, rendered to MP4) draws the picture.

You are the director. The steps put the decisions that make a Film good before the work that makes it expensive: once footage is recorded, only the surface still changes, and a weak idea with every flaw fixed is a weak Film. Take each step to its **Done when** before you open the next; steps 4 to 6 have guides of their own, read when you get there.

When only a part is asked for (one shot, a recut, new music), go straight to its step.

## The bar

1. **One idea, and it is something seen.** One thing happens before the viewer's eyes that only this product makes happen. For a meeting planner: six people's weeks slide over each other until a single hour stays lit in all of them. It is on screen in the first second, meets a harder case in the middle, and ends the Film changed. A row of features under captions has no idea in it, however well it is cut.
2. **A stranger gets it with the sound off**: what it is, what it does for them, what to do now.
3. **An action and what it changed are in one frame**, in surroundings the viewer has already seen whole. Go closer only for what cannot be read or felt from there, for as long as that takes, and come back.
4. **Every shot changes what the viewer knows, wants or expects.** A picture that returns means something else the second time.
5. **It is true.** What the product does on screen it does today; numbers and quotes are real.

## 1. Know the product and the viewer

Use the product as its viewer would, until you find the moment you would show a friend. Collect as you go: what changes on screen and when, the exact words and numbers, its own sounds, art, typeface and colors, and what people say about it.

Settle who watches, where the Film is posted (which sets its shape: portrait for feeds, landscape for YouTube or a website), and the one act it asks for. When the project or the account has a writing guide or posting rules of its own, read them now; where they differ from this guide, they win. Ask the user only what you cannot find out, all in one go.

Check `node --version` (22.19 or later), `ffmpeg -version`, and that `~/.cache/hyperframes/chrome` exists: the first render downloads that Chrome, about 200 MB. Say what is missing and install it once they agree.

**Done when** you have a list of facts that would surprise a stranger, each one seen by you in the product, and can say which moment is the best.

## 2. Find the idea

Think of three routes that differ in what the viewer *watches*, since three captions over the same footage are one route. The best moment, the exception, a number made visible, what someone said about the product, the thing going wrong: each can start one. For each route make three stills, the first frame, the turn and the last frame, from screenshots of the real product, its art and its type, laid out in HTML at the Film's size. Put the nine on one sheet, look at it, and ask of each row:

- With the words covered, does something happen, and can you tell what?
- With a competitor's name on it, does it fall apart?
- What does the middle do that the opening has not done already?
- Would the first two seconds stop you, small and without a word of set-up? They stop people when something is already going wrong, or is about to.

A row that fails goes, or is drawn again. If all three fail, go back to the product. Give the user the sheet with your pick first when they are there to choose; when they said to just make it, take your pick.

**Done when** one row answers all four, and you can say its idea in one sentence about what is *seen*.

## 3. Write it and board it

**The words**, every one in order, shown and spoken, in the viewer's language and as they would say it to a friend. Someone with something to lose tells it better than a narrator who explains. The screen holds the facts; a voice, if there is one, holds the reaction to them. The word that turns a line comes last, so the picture can turn on it. Cut a line that a competitor could use unchanged, and one that says what the picture shows. A voice reads about 5 Chinese characters or 2.5 English words a second, and rests a third of the time.

**The board** is the whole Film as a sheet, one still per shot in order, made as the stills of step 2 were, with each shot's words on or under it. Look at it at the width the viewer will have, a phone's for a feed: a change that cannot be seen there cannot carry a shot. Note beside each what the viewer has after it that they had not before. A shot with nothing beside it goes, or gives its fact to a neighbor.

Then give the sheet and the words, with no explanation, to an agent that knows nothing of the product. Ask what the product is, what happens, where it would have swiped away, and what it would tell a friend about it tomorrow. Its answers are about the story, and here the story still costs nothing to change: change it, and ask another stranger.

**Done when** a stranger's retelling has your idea in it, and every shot has something noted beside it.

## 4. Give it a voice, music and time

Read [film-sound.md](film-sound.md): voice the words that passed, choose the music, and let the two set the seconds of each shot. The user hears both before you go on, unless they said to just make it.

Then prove the two or three seconds everything depends on, in motion, with [film-picture.md](film-picture.md). Where they are the product's own movement, record that shot first, roughly. When they fall flat, no other shot will save the Film: stage them another way.

**Done when** each shot has its seconds, and those moments are worth watching twice.

## 5. Record the footage

Read [film-footage.md](film-footage.md). Record only what has to move as the real product moves; a panel or a page that holds still is a sharp screenshot, moved in the picture. Record each shot against its still on the board: the same framing, the same numbers.

**Done when** every stand-in that has to move is replaced, and what one shot leaves at 40 the next picks up at 40.

## 6. Build the picture and the sound

[film-picture.md](film-picture.md) and [film-sound.md](film-sound.md). Everything visible comes from the product, its colors, faces, shapes and art, and everything timed comes from one clock.

**Done when** `npx -y hyperframes@<version> check --json` has no errors, every line it calls unread has the time or is there for its shape alone, and a draft plays from start to end: `render -q draft -f 30 --no-best-effort`, which fails where a clip is missing instead of leaving it out.

## 7. Watch it, and make the weakest part again

`cuetake film review draft.mp4 --cues film/cues.json` lays out a frame every half beat, a strip across each seam and the cover, and measures length, loudness and still spans. Look at every sheet, twice, for two different things:

1. **Is it good?** Give the sheets, and the voice's words with their seconds, to an agent that has seen nothing of the Film, and ask where it would swipe away, what repeats, and what it would tell a friend. Stills make a tense move look like a hold, so add a strip of ten frames a second for each fast or suspenseful moment. Add your own weakest shot. For each stretch named, first play the Film without it: when the story still holds, it stays out. Otherwise stage it again with another picture, a new framing or another event; new colors, sizes and timing leave a weak shot weak. A Film that gets shorter here gets better.
2. **Is it right?** What is covered, cut off, soft, unreadable at the size of a phone, or shown for less time than it takes to read; a stray edge or a flash inside a seam; a word the music hides.

A stranger always names something. Show the new cut to two others: what both name is still weak; what only one names is taste.

**Done when** no stretch is named by both, or the only one left is there because the user asked for it, and nothing on the second list is left.

## 8. Hand it over

Render with `caffeinate -i npx -y hyperframes@<version> render -q delivery -f 60 --video-frame-format png --no-best-effort`; `caffeinate` keeps a Mac awake, since sleep fails a render with an error about memory. Review that file too and look at its cover and sheets again: `ok` tells of its length, sound and seams, and is true of a broken picture as well. Give the user the video, `cover.png` and one to three sentences to post with it, with the `credit` that `film mix` prints. Say which shot is the weakest, what you could not check (you have not heard it), whether the voice is synthetic, which some platforms ask to declare, and, for a product that is not theirs, that the Film is unofficial.

A note from the user changes its own shot. When it says the Film is dull or unclear, go back to step 2 or 3 with it.

## Where it lives

`<home>/films/<name>/`: `SPEC.md` (the idea in one sentence, the words, the shots with their seconds, and where every sound, font and quote came from), `scenarios/`, `takes/`, `film.mjs` which writes the HyperFrames project in `film/`, and the finished `<name>.mp4`.
