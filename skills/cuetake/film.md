# Making a Film

A Film makes someone want a product: usually 15 to 60 seconds of it, with animation, type, music, sound effects and sometimes a voice. A demo shows how something is done.

You are its director: what it says, what it is made of, how it moves and in what order you work are yours to judge. Below is what you have, what the better Films had in common, and what cost other agents their time.

## What the better Films had

- **One idea, and it is something seen.** One thing that only this product makes happen, before the viewer's eyes, from the first second or two. For a meeting planner: six people's weeks slide over each other until a single hour stays lit in all of them. Features listed under captions have no idea in them, however well they are cut.
- **Something to wait for.** The opening promises it, or shows a trouble the viewer has had, and it nearly goes wrong before it comes right. "There's a cake in here", over a wall of code, holds a stranger until the cake is there, and the cake has to be worth it.
- **The change happens before the eyes.** The word leaves the code and opens into the box; the whole diagram turns on its side. Where the product answers at once, draw the way from one real state to the next. A caption over a picture that has jumped tells the same and shows nothing.
- **The idea lasts to the end.** The usual fall is at a third of the way: after a lively opening comes a recording with captions, and strangers call it a tutorial.
- **One subject.** Every extra feature, joke or quote takes seconds from the idea.
- **A stranger gets it with the sound off**: what it is, what it does for them, what to do now.
- **It is true.** What the product does on screen it does today, and numbers and quotes are real. How it is drawn is open.

## What you can make it of

Mix these, within one shot too. Ask of each thing on screen how much it has to move by itself, and how much the viewer has to believe it. Read the guide of what you use.

| Material | Good at | Costs |
| --- | --- | --- |
| **The product's page as code**, or a **screenshot** of a state or a panel: [film-page.md](film-page.md) | As code, every part moves, splits and recolors by itself, sharp at any size, and still looks like the product. A screenshot is a state in one picture | You set its states yourself; a saved page comes without what a canvas or a script draws |
| **The product's own drawing code**, run in your composition, for a game or a canvas: [film-game.md](film-game.md) | Any speed, and any zoom, as sharp as the pictures it draws from, with the time of every event known before it is drawn | Needs the source, and entries cut into it; the page around the canvas does not come along |
| **A recording**, called a Plate: [film-plates.md](film-plates.md); of a game or a canvas, [film-game.md](film-game.md) too | The product really working: a gesture, data arriving, an App. Marks tell where each thing is, to the pixel and the frame, so animation can leave from it | Pixels and framing are fixed once recorded |
| **What the product exports**, and its own art, icons and sounds | Its result, sharp and exact | |
| **Something you draw**: a diagram, a scale, a character, a metaphor | What the product cannot show about itself | It proves nothing by itself |
| **Ready-made motion**: about 450 effects, transitions, titles, device frames, charts and 3D scenes ([film-picture.md](film-picture.md#ready-made-motion)) | A strong move in minutes, as code you can change | Looks like anyone's until it is fitted to the product |
| **Sound**: `cuetake film` finds, measures, cuts and mixes music, a voice and effects ([film-sound.md](film-sound.md)) | Pace, feeling, the weight of a moment | You cannot hear it: you measure it |

[film-picture.md](film-picture.md) tells how all of it becomes one picture in [HyperFrames](https://hyperframes.heygen.com), HTML and GSAP rendered to MP4. [film-vertical.md](film-vertical.md) is for a phone's feed.

## What has paid off

- **Read what the product's project tells its own agents**: its `AGENTS.md`, and the skills and docs that names for its audience, its platform and how its texts are written. They settle what you would otherwise guess.
- **Use the product first**, until you find the moment you would show a friend.
- **Compare ideas as stills.** Once footage is recorded only the surface still changes, so a weak idea stays weak. Two or three routes that differ in what the viewer *watches*, each as a first frame, a turn and a last frame on one sheet, cost minutes. Cover the words: does something happen? Put a competitor's name on it: does it fall apart?
- **Board the whole Film** as one sheet, a still per shot with its words, at the width the viewer will have. A change you cannot see there cannot carry a shot.
- **The board is the cheapest thing to show whoever asked for the Film.** Whether the idea is the one they want is theirs to tell, strangers cannot, and most of the work comes after it. It is worth a stop when their request leaves the idea open, and not when they asked for the finished Film.
- **Show it to an agent that knows nothing of the product**, the board first and the draft later: what is it, what happens, where would you swipe away, what would you tell a friend? What two strangers both name is weak; what one names is taste. Of a draft, give them the review's `sheet-*.jpg` to read, `motion-*.jpg` to see it move and `heard.txt`, since a pause that the sound explains looks dead without it.
- **Prove the two or three seconds everything depends on**, in motion, before building the rest.
- **Choose the music, and voice the Lines, before the shots are timed.** Moving every cut to a new track later is most of the work again. Where `film.mjs` works out each shot's second from the Lines before it and their lengths, a changed word moves all that follows by itself.
- **Look first at what strangers name most:** the same action shown a second and third time (show how once, then only results), a wait for a reply or a load, a whole App with its text too small, and a name that comes only at the end.
- **Cut before you polish.** When the story holds without its weakest stretch, leave that out: new colors and timing leave a weak shot weak.
- **Make each draft answer several questions.** Collect what is wrong from `snapshot` stills, change it all, then render.

## Finished when

- someone who has never seen the product can retell your idea from it, and no stretch is one that strangers keep naming;
- nothing is covered, cut off, soft, unreadable at the viewer's size, or gone before it is read;
- `cuetake film review <video> --cues film/cues.json` reports no problem you cannot explain, and its cover, `sheet` and `motion` images look right to you. Its `ok` tells of length, sound and seams alone.

Hand over the video, `cover.png`, one to three sentences to post with it and the `credit` that `film mix` prints. Say what you could not check (you have not heard it), whether the voice is synthetic, which some platforms ask to declare, and that the Film is unofficial when the product is someone else's.

## Where it lives

`<home>/films/<name>/` holds `SPEC.md` (the idea, the words, the shots with their seconds, and where every sound, font and quote came from), `scenarios/`, `takes/`, `film.mjs`, which writes the HyperFrames project in `film/`, and the finished `<name>.mp4`.

A Film needs more on the machine than a demo; what, and how to ask for it, is in [setup.md](setup.md#for-a-film).
