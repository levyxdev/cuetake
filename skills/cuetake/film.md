# Making a Film

A Film makes someone want a product: usually 15 to 60 seconds of the product, with animation, type, music, sound effects and sometimes a voice. A demo shows how something is done.

You are its director. What it says, what it is made of, how it moves and in what order you work are yours to judge, for this product and this viewer. Below is what you have, what the better Films had in common, and what cost other agents their time. Where the Film in front of you asks for something else, do that.

## What the better Films had

- **One idea, and it is something seen.** One thing happens before the viewer's eyes that only this product makes happen, and it starts in the first second or two. For a meeting planner: six people's weeks slide over each other until a single hour stays lit in all of them. Features listed under captions have no idea in them, however well they are cut.
- **Something to wait for.** The opening promises it, or shows a trouble the viewer has had, and it nearly goes wrong before it comes right. "There's a cake in here", over a wall of code, holds a stranger until the cake is there, and the cake has to be worth it.
- **The change happens before the eyes.** The word leaves the code and opens into the box, the whole diagram turns on its side. Where the product answers at once, the Film may draw the way from one real state to the next. A caption that says it over a picture that has jumped tells the same and shows nothing.
- **The idea lasts to the end.** The usual fall is at a third of the way: after a drawn, lively opening comes a recording with captions, and strangers call it a tutorial. What moved in the opening goes on moving.
- **One subject.** Every extra feature, joke or quote takes seconds from the idea, and a viewer keeps one thing.
- **A stranger gets it with the sound off**: what it is, what it does for them, what to do now.
- **It is true.** What the product does on screen it does today, and numbers and quotes are real. How it is drawn is open.

## What you can make it of

Mix these freely, within one shot too. Ask of each thing on screen how much it has to move by itself, and how much the viewer has to believe it.

| Material | Good at | Costs |
| --- | --- | --- |
| **The product's own page as code**: its markup, styles, SVG and components in your composition ([film-footage.md](film-footage.md#the-page-as-code)) | Every part moves, splits, grows and recolors by itself, sharp at any size, and still looks like the product | You set its states yourself; what its scripts or a canvas draw does not come along |
| **A recording**, called a Plate ([film-footage.md](film-footage.md#a-plate)) | The product really working: a game, a canvas, a gesture, data arriving, an App. `d.mark` tells where each thing is, to the pixel and the frame, so animation can leave from it | Pixels and framing are fixed once recorded; the parts do not come apart |
| **A screenshot**, whole or one panel on a transparent ground | A state that holds still, moved, stacked or cut out | One picture a state |
| **What the product exports**, and its own art, icons and sounds | Its result, sharp and exact | |
| **Something you draw**: a diagram, a scale, a character, a metaphor | What the product cannot show about itself | It proves nothing by itself |
| **Ready-made motion**: about 450 effects, transitions, titles, cursors, device frames, charts and 3D scenes in the HyperFrames catalog ([film-picture.md](film-picture.md#ready-made-motion)) | A strong move in minutes, as code you can change | Looks like anyone's until it is fitted to the product |
| **Sound**: `cuetake film` finds, measures, cuts and mixes music, a voice and effects ([film-sound.md](film-sound.md)) | Pace, feeling, the weight of a moment | You cannot hear it: you measure it |

[film-picture.md](film-picture.md) tells how the picture is put together in [HyperFrames](https://hyperframes.heygen.com), HTML and GSAP rendered to MP4.

## What has paid off

Ways of working that made Films better or saved a lost hour. Each says what it is for, so you can tell when to skip it.

- **Use the product first**, until you find the moment you would show a friend. Ideas come from what it does, and so do the words and numbers.
- **Compare ideas as stills.** Once footage is recorded, only the surface still changes, so a weak idea stays weak. Two or three routes that differ in what the viewer *watches*, each as a first frame, a turn and a last frame, side by side on one sheet, cost minutes. Cover the words: does something happen? Put a competitor's name on it: does it fall apart?
- **Board the whole Film** as one sheet, a still per shot with its words, at the width the viewer will have. A change you cannot see there cannot carry a shot.
- **Show it to an agent that knows nothing of the product**, the board first and the draft later: what is it, what happens, where would you swipe away, what would you tell a friend? You stop seeing your own Film quickly. What two strangers both name is weak; what one names is taste. They see pictures, not video: of a draft, give them the review's `sheet-*.jpg` to read and `motion-*.jpg` to see it move.
- **Prove the two or three seconds everything depends on**, in motion, before building the rest.
- **Let the sound set the time.** Music, and a voice if there is one, before the shots are timed: moving every cut to a new track later is most of the work again.
- **Look first at the stretches strangers name most:** the same action shown a second and third time (show how once, then only results), a wait for a reply or a load, a whole App on screen with its text too small, and a name that comes only at the end.
- **Cut before you polish.** Play the Film without its weakest stretch: when the story still holds, leave it out. New colors, sizes and timing leave a weak shot weak.
- **Make each draft answer several questions.** Look at stills with `snapshot`, collect what is wrong, change it all, then render a draft.

## Finished when

- someone who has never seen the product can retell your idea from it, and no stretch is one that strangers keep naming;
- nothing is covered, cut off, soft, unreadable at the viewer's size, or gone before it is read;
- `cuetake film review <video> --cues film/cues.json` reports no problem you cannot explain, and its cover and sheets look right to you, the `motion` ones, eight frames a second, for where it hurries, jumps or stands still: its `ok` tells of length, sound and seams, and is true of a broken picture as well.

Hand over the video, `cover.png`, one to three sentences to post with it and the `credit` that `film mix` prints. Say what you could not check (you have not heard it), whether the voice is synthetic, which some platforms ask to declare, and that the Film is unofficial when the product is someone else's.

## What it needs

Node 22.19 or later, `ffmpeg`, and the Chrome HyperFrames renders with, about 200 MB in `~/.cache/hyperframes/chrome`, which the first render downloads: installing any of them is the user's to agree to ([setup.md](setup.md)).

A Film lives in `<home>/films/<name>/`: `SPEC.md` (the idea, the words, the shots with their seconds, and where every sound, font and quote came from), `scenarios/`, `takes/`, `film.mjs` which writes the HyperFrames project in `film/`, and the finished `<name>.mp4`.
