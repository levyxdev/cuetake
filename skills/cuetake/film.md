# Making a Film

A Film promotes a product in 15 to 45 seconds: real footage of it, animation, type, music, sound effects and, where it helps, a voice, cut together. A demo shows how something is done; a Film makes someone want it. CueTake records the footage as Plates and tells where things are in them. [HyperFrames](https://hyperframes.heygen.com) (HTML and GSAP, rendered to MP4) draws the animation and cuts it together; `cuetake film` makes its sound.

Each step also stands alone: record one Plate, animate the user's own footage, or recut a finished Film.

A Film lives in `<home>/films/<name>/`: `scenarios/`, `takes/`, the HyperFrames project in `film/`, `film.mjs` which writes it, and the finished `<name>.mp4`.

## 1. Set up

HyperFrames needs Node 22.19 or later, FFmpeg, and a Chrome of its own, which its first render downloads without asking (about 200 MB in `~/.cache/hyperframes`), even where the user has Chrome. Check `node --version`, `ffmpeg -version` and whether `~/.cache/hyperframes/chrome` is there, tell the user what is missing, and go on only after they agree. Take the newest version once (`npm view hyperframes version`) and name it in every command, so the Film renders the same later:

```sh
export DO_NOT_TRACK=1
npx -y hyperframes@<version> init film --example blank --resolution portrait --non-interactive --skip-skills
```

Portrait is for feeds, landscape for YouTube or a website. When the user names no place, plan both from the start, as *Both shapes* below says, and build the portrait one first. `npx -y hyperframes@<version> docs data-attributes`, `docs compositions`, `docs audio` and `docs motion-blur` hold the format; this guide replaces the workflow and the installs that the project's own `AGENTS.md` asks for. When the user has HyperFrames' own skill, read it too.

## 2. Agree on the story

Look at the product, its copy, its art and its sounds first. Then find the one thing the viewer should remember, and offer three stories that would be three different films, not three wordings: another opening, another world, another device that carries it. Give each as two sentences, your recommendation first, and let the user pick. When they said to just make it, take the first and name the others in your reply.

A story that holds a stranger:

| Beat | Share | What it does |
| --- | --- | --- |
| Hook | 8% | The problem or the oddest true thing, already happening on the first frame. That frame is the thumbnail: the subject and a few words, never black, never a logo alone. |
| Tension | 12% | Why it matters, made bigger. |
| Reveal | 8% | The product's name, 20 to 40% in. |
| Proof | 40% | Three to six verbs in the real product, one shot and a few words each. |
| Payoff | 20% | The result, the biggest moment, at normal speed. |
| Claim and end card | 12% | One line, the name, where to get it. It holds at least 2 s. |

**One example carries the whole Film.** Pick a case with names and stakes, such as getting a pizza to the moon on a whiteboard, or three customers reporting the same bug in a tracker, and let every verb work on it from the hook to the payoff. A list of features with a new example each is a tour. Plant a detail in the middle that comes back at the end.

The payoff answers the hook in its own words: "He doesn't fit." returns as "He fits." Its result is the largest thing in the Film, filling the frame, and the shot before it is smaller and quieter. The end card grows from what the payoff left on screen, and says in a few words what the product is, for someone who still does not know. Claim only what is true today: ask before saying that a product is out, free or fastest.

**A voice or not.** Decide with the story, since the voice sets the length of the shots. A voice carries what the picture cannot: a dialogue, a joke with a punch line, a character of the product who speaks. When the words on screen already tell it, music alone is stronger. Ask the user when they have not said; section 6 says how to build one in. When they have not heard the voice yet, let them hear one Line before the Film is built on it: a voice they dislike costs the whole mix.

**The music, by ear.** Shots, cuts and motion are timed to the music, so the user picks it before anything is, unless they gave a track or said to just make it. Find them as *Which music* in section 6 says, keep two or three that would each make a different Film of the story, and write an excerpt of each:

```sh
cuetake film audition a.mp3 b.mp3 c.mp3 --length 33 --hit 22 --voice --out music/audition
```

Each excerpt is what the Film would play around its turn, so give `film fit`'s numbers; the shares of the beats above are near enough. It prints each track's `lift` there in dB: near 0 the track stays level, and only its parts in the cue list can hold it back and open it. Give the user the files by their letters, with a few words on what each does to the story, its terms and whether it needs a credit, and your recommendation first. Wait for their pick before you time a shot; the words and the Plates do not depend on it. Say of each why it suits the tone. When the pictures exist already, lay each track under them instead of sending excerpts: what suits is heard only there. When they like none, ask what was wrong and look again. When they said to just make it, take your own first and name it in your reply. Sound effects are not part of this: you choose them, and they hear them in the Film.

**The words.** Before the shots, write every word of the Film in order, shown and spoken, in the language of its viewers. Someone who reads only that list should be able to retell the story.

- **Someone is speaking, with something to lose.** Decide who before the first line: the character, the thing being made, the person it went wrong for; proud, sulking, holding a grudge. Let it get worse for them, in a number that changes on screen where the story has one. The cat of a personality test keeps score: 「行，我记住你了」. A voice with no stake reads out instructions, however short its lines.
- **The screen carries the facts, the voice the reaction.** Rules, amounts and names are shown; what is said is what the speaker makes of them, best when it plays down or denies what the viewer sees. The screen counts six seconds over "how much do you earn?", and the cat says 「想了六秒，说身材很曼妙」. Two things are said plainly, once: what is wrong without the product, before its name, and what it does about it.
- **The first line is trouble already happening**, whole enough to get without the picture, and shown so that it works without the sound: who did what to whom, a mistake anyone sees or hears at once, or a question the viewer answers in their head. "He doesn't fit." "How do you get a pizza to the moon?" The product's name waits for the Reveal.
- **The last line asks for one act**, one that works where the Film is posted: an address on YouTube, 「点我头像，主页就能测」 on Douyin, where a link in the picture cannot be tapped. The joke or the detail of the opening comes back beside it.
- **About this case, in the words of a friend telling it.** "Cover December. Name Tokyo." is a budget app; "Take control of your money" is any of them. Rewrite each line a competitor could use unchanged.
- **The turn comes last in its line**, so the picture can change on it: 「洗过澡了。没洗。」, "A box. A moon. An arrow. A rocket, obviously."
- **Count.** A voice reads about 5 Chinese characters or 2.5 English words a second, and speaks for at most two thirds of the Film: some 130 characters or 65 words in 40 seconds. Check each line against its shot, with what is on screen to read in the same seconds. Over that, cut a line, not the pauses.

Write five first lines, each spoken by someone else or about another trouble, and keep the one you would stop for. Then read the list aloud: a line that explains how to use the product goes to the screen, and one nobody would say to a friend is written again. Last, give the list alone to an agent that knows nothing of the product and ask what it is, what happens and what to do now. What it gets wrong is cheapest to change here.

## 3. Fix the look, list the shots

Write `SPEC.md` in the Film's folder, with a number or a name wherever an adjective would go: ground, ink, one accent and what may wear it, typeface and four sizes at most, all taken from the product. Then list what this Film must not fall back on. Generated films land on the same few: small type on a black void, glow and gradients, glass cards, three cards in a row, a title over a dimmed page, everything fading in and sliding up.

In it, write the shots as a table: beats, picture, words, sound, what stays on screen into the next shot, and one of three kinds.

- **Real**: a Plate. Everything the product does is real, never redrawn.
- **Drawn**: type, shapes, or the product's own art in motion.
- **Both**: animation that starts from something in a Plate, or lands on it. This is what CueTake is for: a button, a card or a character leaves the real page from the exact place it was in.

**Stage the Proof.** Take the interface apart, keep its footage running, and give each shot one part, large. The middle goes slack when it shows the whole page shot after shot, its text too small for a phone, under words that repeat what the button already says. Write each shot's framing in the table too:

| Framing | What is in the frame |
| --- | --- |
| Whole | The page, once, to say where we are. |
| Piece | One part cut out of the Plate, about 80% of the frame's width, on a ground in a color of the product that sets it off: a dialog, a card, the button about to be pressed. In a vertical feed its text stays inside the safe area (section 5). |
| Macro | One detail filling the frame: the digit that changes, the face, the knob. |
| Split | Two crops of the same Plate running together, edge to edge: the cause in one, the effect in the other. |
| Many | Copies of the piece, or its siblings, arriving faster and faster. |
| Word | One to three words, or a number, as the picture itself. |

- **The next shot takes another framing**, and shares one thing with the last: the button seen in the Whole fills the Piece.
- **The product's own words** (a button's label, a result) say the verb wherever they can be read; yours are for what they leave out.
- **Text to be read is at least 40 px** in a frame 1080 px wide, 30 px in one 1920 px wide, measured after every zoom. When a piece cannot reach that, cut a smaller one: the part the action changes. A row as wide as the page is mostly the space between its name and its amount: cut out those two and set them one above the other.
- **Before, during, after.** The target is in the frame for 0.3 to 0.5 s before the press, with the Cursor on it; it changes on the press, on a beat, as what was not chosen goes dim; the result shows where the press was.
- **The camera is calm while the person acts and travels while the product answers.** The space around the piece answers too: the amount leaves its row and lands beside it, the copies pile up.
- **What a shot hands over, the next one uses.** The upgrade picked on a card is seen working in the shot after it, and the card goes into the hand that will use it. One shot that opens on a new state, small and unexplained, is where a viewer feels the Film break.
- **The numbers add up across Plates.** What a shot leaves at 67 of 100 is 33 short in the next. Write every number the Film shows in the table, and set up the Scenarios to give them.
- **Build once**: the first action slowly, each next one shorter, the last in a burst that stops dead before the payoff.

Give the user the table when they want to approve it; otherwise go on.

## 4. Record the Plates

One short Scenario per shot, so one shot can be recorded again alone; actions that build on each other on one page stay together. Rehearse and record each as [SKILL.md](SKILL.md) says, with a plate Look, which draws the page and the Cursor alone, filling the Final, with the camera still:

| Look | Page | Final |
| --- | --- | --- |
| `plate` | 1920×1080 | 3840×2160 |
| `plate-vertical` | 540×960 | 1080×1920 |

For another `viewport`, set `output` to twice its size, so the page is not scaled. For a 9:21.5 Film, a phone page is 432×1032, recorded at three times that. For a vertical Film of a product with a phone layout, record that: `viewport: { width: 390, height: 844 }`, `capture.resolutionScale: 3`, an `output` three times the viewport, and `cursor: { draw: 'dot' }` for a finger. For an iOS App, record the App itself in the Simulator ([apps.md](apps.md#an-ios-app-in-the-simulator)), with the `plate` Look and an `output` of the device's own pixels, which `record` reports as `capture.device`; the finger is the default there. A product without one goes in as a landscape Plate, cropped or moved over in the composition.

**The same data in every Plate.** Open the page twice before you record. Where names or numbers differ, fix them in `prepare`: import the same data, or seed `Math.random` before the page loads, in its worker's script too when they are made there (`page.context().route`), and throw when an amount you count on is not there.

**Marks.** `d.mark(name, target)` names a moment, with the box of a locator, or a box `{ x, y, width, height }` in CSS pixels where there is no element. The verification report lists each Mark in the Final's seconds, frames and pixels, and beside `marks` the `actions`, each click, drag, typing and Shortcut the same way. An action's `t` is the press itself, which is what a cut or a sound goes on, and `keys` holds the time of every key typed:

```json
"marks": [{ "name": "stuck", "t": 6.977, "frame": 419, "box": { "x": 172.4, "y": 882.2, "width": 601.4, "height": 400.8 } }]
```

- Mark while the thing holds still, and hold it half a second after: the picture reaches the Source a few frames after the page draws it.
- Mark what animation will leave from or land on, and the moment a result shows, which goes on a beat.
- To see that a cut-out lines up, lay it half transparent over `frame <take> <t>`.

**Canvases and games** have no elements. Read positions from the game's own state with `d.page.evaluate`, click a point with `d.click({ x, y })`, and stop a drag on its way with `via`, where a Mark can be made:

```js
await d.drag(grip, home, { via: [{ ...wrongSpot, hold: async () => {
  await d.wait(400);
  await d.mark('stuck', boxOf(await state()));
  await d.wait(500);
} }] });
```

Start each level or state in `prepare`, so a shot opens where it matters. A page may save its old state as it is left, over what you stored: store it, reload, and check that it shows.

**A second person** in a product people share is real too: in `prepare`, open the invite link in `page.context().browser().newContext()`, and in `run` act there with that page's own `mouse` and `keyboard`, while the viewer watches it arrive on `d.page`.

**Pixels for the pieces.** A piece stays sharp up to about 1.5 times the Final's own pixels: `k` in section 5 is at most 1.5 times `output` over `viewport`. Raise both `output` and `capture.resolutionScale` for a closer one, then look at a frame at full size. For a Macro of one word, record that moment alone in a `viewport` twice as wide, with the `output` and nothing else to match: a phone layout sized by its width comes out twice as large. The product may be what is soft: a canvas can cap its own resolution, and a game's sprites are packed for a phone. In a copy of the product, lift the cap and pack the sprites from the original art, larger; what happens on screen stays the same.

**Record the product as it is today.** Ask what changed since you last looked, and build it anew before the recordings that go in the Film: one changed screen dates it.

**The product's own drawing.** Where the product exports what it shows (copy as SVG, an image, its data), take the cut-outs from there: they are sharp at any zoom, transparent, and lie exactly over the Plate. Return the state from `run`, export each cut-out alone, and keep its place on the page.

## 5. Build on one clock

Everything is timed in beats of the music. `cuetake film beats <music>` gives the beat, the first bar, and how loud each bar is, so you can see where a part enters or leaves; derive every time from a beat's number. Where it says `sure: false`, the bars are a guess: when most moments in `changes` and `sections` lie off them, set beat 0 on one of those. With `steady` under 0.9 the music keeps no even beat, so time the Film by its `sections` instead. End on a whole number of frames. `film.mjs` holds that clock, the shots and the cue list, and writes both `film/index.html` and `film/cues.json`, so moving a shot moves its sound. The cue list also tells CueTake where the beats and the seams are, and what the music does:

```json
{ "duration": 33.14, "beat": 0.5714, "offset": 0, "seams": [4.6, 10.29],
  "safe": { "x": 90, "y": 290, "width": 800, "height": 960 },
  "music": { "file": "../music.mp3", "from": 0, "parts": [{ "t": 0, "lowpass": 700 }, { "t": 4.51, "silent": true }, { "t": 6.86 }, { "t": 22.2, "gain": -16, "over": 0.3 }, { "t": 24, "from": 52.29 }] },
  "cues": [{ "t": 8.14, "file": "../sounds/press.wav", "over": 11 }, { "t": 10.29, "file": "../sounds/whoosh.wav", "over": 9, "meet": "peak" }] }
```

```html
<div id="root" data-composition-id="main" data-start="0" data-duration="27.1" data-width="1080" data-height="1920">
  <!-- A Plate: trimmed and slowed without cutting the file. Animate the wrapper, never the video. -->
  <div id="hook-w" class="scene" style="z-index:1">
    <video id="hook" class="clip" src="assets/shots/reject.mp4" muted playsinline
      data-start="0" data-duration="1.65" data-media-start="5.96" data-playback-rate="0.7" data-track-index="1"></video>
  </div>
  <div id="title" class="clip scene" data-start="1.2" data-duration="3" data-track-index="2" style="z-index:2"><p>It fits.</p></div>
  <audio id="mix" class="clip" src="assets/mix.wav" data-start="0" data-duration="27.1" data-track-index="9" data-volume="1"></audio>
</div>
<script>
  const tl = gsap.timeline({ paused: true });
  tl.fromTo('#title p', { opacity: 0, scale: 1.35 }, { opacity: 1, scale: 1, duration: 0.16, ease: 'power3.out' }, 1.21);
  window.__timelines = window.__timelines || {}; window.__timelines.main = tl;
</script>
```

- One paused timeline, registered under the composition's id. Motion comes from it alone: no timers, `Date.now()` or `Math.random()`, and no `play()` or `seek()` on media.
- A wrapper that holds a video has no `data-start` of its own, which would shift the video in the render alone: show and hide it from the timeline, with `opacity`: the engine sets `visibility` on a video itself, so one inside a hidden parent shows.
- Use `fromTo`, so a frame drawn out of order is right. `z-index` decides what lies above. Give the root an opaque color.
- Fonts and images are files in the project. Use the product's own typeface, colors and art.

**One stage, one camera.** Put the Plates, the words and the cut-outs in one layer the size of the page, in the page's CSS pixels, so a Mark's box divided by the Plate's scale is a place on it, and move the camera by moving that layer. Shots on the same page then need no cut, and words lie beside what they name:

```js
// The page's point (cx, cy) in the middle of a 1920×1080 frame; a 1280 px page fills it at z = 1.5.
const look = (cx, cy, z) => ({ x: 960 - cx * z, y: 540 - cy * z, scale: z });   // #stage has transform-origin 0 0
tl.fromTo('#stage', look(640, 360, 1.5), { ...look(642, 455, 2.5), duration: .7, ease: 'power3.inOut' }, 8.5);
```

Frame each stop so that no half toolbar, hint or cursor hangs in at an edge, and give the stage a ground of the page's own color for where the camera sees past its end. What must keep its colors over a ground that changes goes in a second layer above it, moved by the same tweens. An app that draws its picture in a frame or a rounded card shows that frame's edge at a scale of 1: go in until it leaves the picture. Where the camera must see past it, carry the scene on instead of a flat band, with the product's own art mirrored below the edge, or an empty part of the same Plate, large and blurred, behind it.

**A piece** is a window on a Plate, and a Macro or one side of a Split is the same window filled further:

```js
// The page's box, k times its size, with its corner at (x, y) in the frame. `videos` is the Plate's <video> elements, each as wide as the page in CSS pixels.
const piece = (id, box, k, x, y, videos) => `<div id="${id}" style="position:absolute;overflow:hidden;opacity:0;left:${x}px;top:${y}px;width:${box.width * k}px;height:${box.height * k}px">
  <div class="cam" style="transform-origin:0 0;transform:translate(${-box.x * k}px,${-box.y * k}px) scale(${k})">${videos}</div></div>`;
```

- Take the box from a Mark, divided by the Plate's scale, or from a frame, and end it between words and rows: every word and every face in it is whole. When a word cannot be left out or kept whole, frame wider until it can be read.
- Start its clip once the part stands still in the Plate. A dialog that is still sliding in shows the page behind it through the window.
- Move `.cam` to go closer inside the window, and the window to bring it on, sink it under a press or send it off.

**Footage at a beat.** A Plate's actions land on beats when you say which second of it plays on which beat, and let each stretch between two of them be a clip at its own rate. `null` is a jump cut, for the waits:

```js
const knots = [[20, 2.05], [21, 2.84], [22.5, 3.92], null, [22.5, 4.45], [24, 5.72]];   // [beat, second of the Plate]
const clips = knots.slice(1).flatMap((to, i) => { const from = knots[i]; return from && to ? [{ start: B(from[0]), duration: B(to[0]) - B(from[0]), mediaStart: from[1], rate: (to[1] - from[1]) / (B(to[0]) - B(from[0])) }] : []; });
```

A rate of 0.7 to 2 still looks like a person's hand. Look at 60 fps around each jump: a page may flash an old state for a few frames as a dialog closes. To carry a cut-out from a Mark, give it the Mark's box as its place at that beat, under the Plate's own zoom, and let it leave from there. A sound of the product that holds several hits, such as a riser, a slam and applause made for one animation, no longer fits where its Plate is slowed: place it by the hit that matters, `t` = the beat of that hit minus the seconds from the sound's start to it, where the Plate runs at its own rate from there on, and read the finished mix around the beat.

**Motion.**

- Fast moves take 0.3 to 0.6 s. Arrivals ease out hard, camera moves ease in and out, exits are half as long as arrivals.
- Words come in 60 to 120 ms apart, then stand dead still for half a second plus 0.3 s a word. Nothing wobbles to look alive.
- Let the way words come in follow what they say: typed where someone types, dropped in on a hit, wiped on by what crosses them, cut in whole for a blunt line. The same arrival more than twice looks like a template.
- Leave motion blur off, as HyperFrames does. Turn it on, with `data-motion-blur="on"` on the root, only when the user asks for blur or a filmic look, or when a fast move stutters in the draft; it makes the render slower. Then look at a few frames of each fast move, since a mover with a `clip-path` or a mask of its own gets hard edges; `data-motion-blur="off"` leaves one out.
- Something new shows every 2 to 4 s. Cut on a beat, and change the world on the first beat of a bar.

**Seams.** One thing stays on screen through each seam, in place or moving to its new place, while the rest leaves: a word, a card, a character, the cursor. The next shot grows from it. And each seam has a cause in the picture: a zoom into the thing that becomes the next world, a color flooding out of what was pressed, a whip in the direction of the drag, the same gesture matched across two Plates. Use three to five kinds, and let what leaves and what arrives move the same way at the same speed. Never crossfade two worlds. Going from a Plate to its cut-outs, show them all on one frame, then fade the page behind them. Hide a world once the next one covers it.

**A vertical feed** covers the edges: keep what must be read, the claims, names, amounts and the address, within y 290 to 1250 and x 90 to 890. In Douyin's taller 9:21.5 frame, 1080×2580, that is about y 420 to 1900 and x 80 to 900, and what stands above y 1200 may run wider, since the buttons start below it. One huge word may run wider anywhere. About five words a line. Give the area as `safe` in the cue list: the review draws it on the sheets.

**Both shapes** share the story, the clock, the Plates and the mix; the camera and the words are placed for each. Let `film.mjs` build a page per shape from one function, with a value for each where they differ. The second page goes in `film/compositions/`, its assets under `../assets/`, and renders with `-c compositions/vertical.html`; `check` reads `index.html` alone, so look at the second one's sheets with more care:

- Aim a vertical camera at y 800 rather than the middle, and set words above or below what they name, where a landscape frame has them beside it.
- A tall frame sees past the top and bottom of a landscape Plate. Clip the Plate to what the shot is about, over a ground of the page's own color, or go closer.
- Record a shot again for the tall frame, with the `plate-vertical` Look, when it lives on its width: a table, a line of text, a wide board.
- A move that ran left to right in landscape often runs bottom to top here.

## 6. Sound

Music carries the Film and acts the story: held back or muffled in the tension, silent for the moment that ends it, open on the product's name or first action, and pulled down for the last beat before the payoff. Each effect has a cause on screen. Use the product's own sounds, and write down where each came from. `cuetake film mix film/cues.json --out film/assets/mix.wav` writes the whole sound from the cue list: the track cut and shaped, the voice, and the effects over them, at -14 LUFS with its peaks under -1 dBTP and its end faded. When you mix with another tool, `film music` and `film voice` give it the parts, and `film master` finishes what it made.

**Which music.** The product's own or the user's first. Otherwise search, download and compare, then let the user choose (section 2). CueTake brings no music: these fetch it from Mixkit, which asks for no credit, and incompetech, which does.

```bash
cuetake film find minimal techno confident --bpm 100-128 --out music
cuetake film fetch mixkit-160 mixkit-134 incompetech-USUAN2300006 --out music
cuetake film fit music/*.mp3 --length 33 --hit 22 --voice
```

1. Write the Film's tone in one sentence before you search, from its pictures and its words: who is on screen, how they behave, what the viewer should feel. Then name the music such a scene has in films and shows. Two birds with blank stares who talk past each other on a sofa are deadpan comedy: plucked strings, a bass clarinet, a dry bass, room for the pauses. The product being an App says nothing about it; minimal techno belongs to a sleek product, not to a joke.
2. `find` takes one to five single words out of that sentence, for the feel, the genre or an instrument: `humorous pizzicato dialog`, `calm piano`, `minimal techno confident`. Search two or three times, with words for different music that would each suit the tone. Read each `about` and `note`, where the composer says what the piece is for, and fetch six to eight that fit in so many words; "bad under dialog" rules one out under a voice. Leave out the one your last Film used.
3. `fit` measures each against this Film: `--length` in seconds, `--hit` the second of the Reveal or the payoff, `--voice` when someone speaks. The best comes first, with the second of the track to start `from` so that the first beat of a bar meets the turn, its `lift` there in dB, and `held`, how far the music before the turn is under the music after it. Under a voice an even track with a small lift works better than a big one: what plays 20 dB lower before the turn has to be raised until its lift is gone. A track with `problems` goes, unless you can say how the Film answers each. Tell the user what is `unchecked`, and ask them to listen for it. It measures how a track lies in the Film, not whether it suits the tone: one that does not goes, however well it measures. Where a story has no Reveal, `--hit` is where its first example starts.
4. Judge the feel by what it prints: `onsets`, the notes and hits a second, are 1.5 to 3 in a calm track and 5 to 7 in a driving one, so a quiet or warm Film takes a low number; `sounds` are the instruments heard. With a low `lift`, the parts of the cue list must hold the music back before the turn.
5. Nobody has heard the tracks yet: the numbers rule out, the user's ear chooses.

With a music skill the user has, or a track from elsewhere, read its license yourself, then run `fit` on it too. When nothing suits, ask the user for a track; never write music in code, which nobody has heard.

**Where the music goes.** A part with `from` jumps to another second of the track, so that a song longer than the Film still ends on its own last bars: find where they start in `changes`, and jump there on the first beat of a bar, from the same place in a bar, best out of a silence.

**A voice.** Write its Lines with the story and voice them before you build, with a voice skill the user has, as [narration.md](narration.md) says: the Film is timed to what was read, not the other way round. Then name the second each Line starts at in the cue list, by its id:

```json
"voice": { "file": "../voice/narration.json", "starts": { "ask": 0.05, "pick": 3.6 }, "duck": -10 }
```

- Lines may not overlap. The music steps down `duck` dB under each, most where words are heard and least in the bass, so it keeps its body, and comes back between them. `lines` tells how many LU each Line is over the music where words are heard: 12 to 18 is clear. Lower the music's `gain` or `duck` until it is.
- A shot starts on a beat, and its Line up to half a beat after. The picture answers on the word: take the word's time from `words` in the completed Narration, add the Line's start, and put the press, the number or the cut there.
- A feed is often watched without sound, so the story must hold on the screen too: the product's own text shows what is said, or the two or three words that matter do. A subtitle of every Line would be one more thing to read over text that says the same.
- Leave holes. A burst of quick shots, the silence before the payoff and the last bar of the music are better without a voice.
- A platform may ask to declare a synthetic voice: tell the user when you hand the Film over.

**Effects.**

- An effect lands on the frame of its picture, or one after.
- Fewer than you think: one a second at most, over the whole Film, for what the viewer should notice, and none for what merely moves. A sound that comes back takes another of two or three files, or drops out after the first few times. Give the payoff the highest `over` of the Film, small clicks and pops the lowest, and leave the end card to the music.
- Short and dry: a click, a tick, a tap, paper, cloth, gone within 0.2 s, a whoosh within 0.4. Launch films of the best studios have no bells, chimes, dings or sparkles, which argue with the key of the music; those, risers and booms are for a game, a joke, or a product that makes them itself. Four to eight files make the palette of a Film.
- The turn belongs to the music: a breath of silence, a third to half a second long, then the music back on the beat is the hit. An effect there is a soft tap under it, or none.
- `over` is how far an effect's peak is above the mean of the music under it: 9 to 15 dB, 11 when you leave it out. In a silence it is measured from the rest of the music. The effect starts to sound at `t`; with `meet: "peak"` it is loudest there, for a whoosh that carries a cut.
- Take sounds from the product itself first, then from a sound skill the user has. `film mix` prints the `lines` each effect sounds over: move it off a word, or lower its `over`.
- A phone's speaker has no bass and joins both channels, and most viewers of a feed listen on one. `lostOnPhone` in `film mix` lists the effects it leaves under the rest: for one that matters, take a sound with a click or a crack in it, or lay one over it; one that does not matter goes. Raising `over` only makes a deep sound boom on headphones.

## 7. Check, then show

1. `npx -y hyperframes@<version> check --json` until it has no errors; read each warning and fix what is real.
2. Look at single moments as you build with `npx -y hyperframes@<version> snapshot --at 1.5,4.3`, which takes seconds and lays the moments out on a contact sheet; `--no-end -o <folder>` keeps it to those moments, outside the project. For the second shape, snapshot a folder that holds the page as `index.html` beside a link to `assets/`, its `../assets/` made `assets/`: a page in `compositions/` alone shows no pictures. Then render a draft (`render -q draft -f 30`) and run `cuetake film review draft.mp4 --cues film/cues.json`. It lays out a frame every half beat, a strip across each seam and the cover, and prints what is wrong in numbers: length, loudness, a black opening. Look at every sheet. Write each problem as `beat · where · problem → change`, and fix first what stops a stranger from following: name every object as they would, and look for what is covered, cut off, soft, on the list of what the Film must not be, too small to read, framed like the shot before it, or, in a vertical feed, outside the box of the safe area. A cell of a landscape sheet is about as large as the Film on a phone held upright. Read the words alone, then the pictures alone. A second round after the fixes finds what the first hid.
3. **Show the draft to eyes that did not make it.** Start one agent that knows nothing of the Film, and give it only what a viewer gets: the sheets, the strips, what the cyan box means, and the words of the voice with their times; no `SPEC.md` and none of your doubts. Ask it first as a stranger: what is this product, what happens, what am I asked to do, and at which second was I lost or bored? Then as an editor: at most eight problems, the most harmful first, each with its change. It finds what you know too well to see, such as a result shown twice, a speech bubble that points at the wrong one, or a line that explains it all and stands for less than a second. Weigh each one against the story, and look again after the changes.
4. **With a voice, transcribe the finished mix**, when the user's voice skill can, and compare it with the Lines. A word heard wrong there and right in the Line alone is covered, even where `lines` looks fine, since a short consonant needs more room than a Line's average tells. Transcribe the voice with the music alone and with the effects alone to see which covers it, then move the effect, or hold the music back with a part under that Line.
5. On the strips, look at the frames just before, inside and after every seam: that is where a stray edge, a flash or a jump hides. Lay out the 60 fps frames around each cut of the full render as well: words left over from the moment before a clip starts show for three frames that a draft can skip. `still` and `silent` in the report are spans to answer for: a hold you meant, or a hole.
6. Render at full quality: `render -q delivery -f 60 --video-frame-format png -o ../<name>.mp4`. Review it too; `ok` must be true.
7. Give the user the video in each shape, `cover.png` and one to three sentences to post with it, followed by the `credit` that `film mix` prints under `music`, which its license requires (where it says `unknown`, find out before you hand the Film over), and the `terms` when they mean to show it elsewhere than on the web, and say for each shot what kind it is, so their notes can name one. Say which shot is the weakest, and what you measured but could not hear. For a product that is not theirs, say that the Film is unofficial.

A note changes its shot alone: words, timing and motion in `film.mjs`, what the product does by recording that Plate again. Then render and look at the seams on both sides of it.
