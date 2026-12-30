# The picture of a Film

An HTML page on one clock, drawn by HyperFrames. Anything HTML can show can be in it, WebGL and Three.js included. The rules under One clock are the engine's; the rest is craft that has worked, with its reasons. Take the newest version once (`npm view hyperframes version`) and name it in every command, so the Film renders the same later:

```sh
export DO_NOT_TRACK=1
npx -y hyperframes@<version> init film --example blank --resolution portrait --non-interactive --skip-skills
```

`docs` lists the format's pages, such as `docs data-attributes`; this guide replaces the workflow and the installs that the new project's own `AGENTS.md` asks for. `snapshot --at 1.5,4.3 --no-end -o <folder>` draws single moments in seconds, a file each and on contact sheets (`contact-sheet.jpg`, or `contact-sheet-1.jpg` and on when there are many): the stills of the ideas and the board, and a change as you work.

## One clock

Time everything in beats of the music. `cuetake film beats <music>` gives the beat, the first bar, and how loud each bar is, which shows where a part enters or leaves; derive every time from a beat's number. Where it says `sure: false`, the bars are a guess: when most moments in `changes` and `sections` lie off them, set beat 0 on one of those. With `steady` under 0.9 the music keeps no even beat, so time the Film by its `sections` instead. End on a whole number of frames. `film.mjs` holds that clock, the shots and the cue list, and writes both `film/index.html` and `film/cues.json`, so moving a shot moves its sound. The cue list also tells CueTake where the beats and the seams are, and what the music does:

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
- **Or one function draws the picture**, `draw(t)`, for what tweens cannot hold: text that turns into an image, particles, a canvas, many parts that follow one number. It sets every part from `t` alone, and the timeline drives it:

  ```js
  const clock = { s: 0, get t() { return this.s; }, set t(s) { this.s = s; draw(s); } };
  tl.fromTo(clock, { t: 0 }, { t: 27.1, duration: 27.1, ease: 'none' }, 0);
  draw(0);
  ```
- A wrapper that holds a video has no `data-start` of its own, which would shift the video in the render alone: show and hide it from the timeline, with `opacity`: the engine sets `visibility` on a video itself, so one inside a hidden parent shows.
- Use `fromTo`, so a frame drawn out of order is right. `z-index` decides what lies above. Give the root an opaque color.
- Fonts and images are files in the project: the render draws a font it lacks in another face without a word. A system font that has no file to copy, such as macOS's PingFang, loads with `@font-face { font-family: "PF"; src: local("PingFangSC-Semibold") }`, and then renders right on this machine alone. Use the product's own typeface, colors and art.
- Outlined type in two colors (`-webkit-text-stroke` with `paint-order: stroke fill`): the outline of the second part covers the edge of the glyph before it. Lay the words twice, a layer that is only outline beneath one that is only fill, and open the `letter-spacing` a little.

**`check`** (`npx -y hyperframes@<version> check film --json`) finds text that overlaps, is too small, has little contrast or leaves before it is read. A product page in the composition brings its own small print and floods the report: `data-layout-ignore` on the page, and on anything that flies by in a crowd, leaves it out of most of it, and `--components '#title,#claim'` keeps the findings on what you wrote. Its transitions are listed too, and matter only for a property you animate.

## Ready-made motion

HyperFrames has a catalog of about 450 blocks and components: transitions, titles, kinetic type, cursors, device frames, UI states, charts, maps, particles, shaders, 3D. Each installs as source in the project, needs no HyperFrames skill, and is yours to cut down and restyle. Look there before writing a named effect by hand:

```sh
npx -y hyperframes@<version> catalog --query "cards fly apart into a grid" --json    # English words; --type block|component
npx -y hyperframes@<version> add <name> --no-clipboard --json                        # prints the files and the snippet
```

- A **block** is a scene with a timeline of its own, `compositions/<name>.html`, mounted by the snippet with `data-composition-src`, `data-start` and `data-duration`. A **component** is a part or a move in `compositions/components/`: its header tells what to copy into your scene and your timeline.
- `add` needs the network, and `catalog` searches by words alone: try the thing, the motion and the feeling.
- Put the product's colors, typeface and real content in it. An effect left as it came is the part of a Film that looks like every other.
- `compare` renders variants on one sheet.

## Staging

- **The whole first, then the part.** A viewer who has seen the page once knows where a close-up is. A part usually keeps at least one neighbor that tells what it belongs to, and what the action changes: the control beside the picture it controls, the button beside the count.
- **A camera that is calm while a person acts, and travels while the product answers,** keeps the action readable. The space around answers too: an amount leaves its row and lands where it counts.
- **Before, during, after.** The target is in the frame 0.3 to 0.5 s before the press, with the Cursor on it; it changes on the press; the result holds long enough to be seen as a result.
- **Neighboring shots differ** in size, in place or in ground, and share one thing the eye can hold on to.
- **The first frame is the thumbnail** in most feeds, so something to see stands on it, bright enough to tell from black: `film review` fails one that is nearly all dark.
- **Text to read** wants 40 px or more, in a frame 1080 px wide or 1920, measured after every zoom: a landscape Film on an upright phone is shown small, and readers of one still called 33 px small. A shot of a whole App shows its shape: what must be read there stands large beside it, or as the panel enlarged. An App with the action in one pane and the answer in another fits as two enlarged [pieces](film-plates.md#on-the-stage) of the same Plate, one above the other.
- **The end card** needs its reading time and about a second more. Viewers leave a still one, so let something of the Film go on moving there.
- **The product's own words** (a button's label, a result) say what they can; yours are for what they leave out.

## Motion

- **Alive between the events.** A Film that stops whenever its words are read feels slow. While the words hold still, let something else go on: a slow push, a value counting, light or the product's own art moving behind.
- Fast moves take 0.3 to 0.6 s. Arrivals ease out hard, camera moves ease in and out, exits are half as long as arrivals.
- Words come in 60 to 120 ms apart, and are read in half a second plus 0.3 s a word.
- Let the way words come in follow what they say: typed where someone types, dropped in on a hit, wiped on by what crosses them, cut in whole for a blunt line. The same arrival more than twice looks like a template.
- Motion blur, `data-motion-blur="on"` on the root, smooths a fast move that stutters and gives a filmic look; it makes the render slower. Look at a few frames of each fast move, since a mover with a `clip-path` or a mask of its own gets hard edges; `data-motion-blur="off"` leaves one out.
- Something new every 2 to 4 s keeps a viewer, a cut lands on a beat, and a change of world on the first beat of a bar.

## Seams

One thing stays on screen through each seam, in place or moving to its new place, while the rest leaves: a word, a card, a character, the cursor. The next shot grows from it. And each seam has a cause in the picture: a zoom into the thing that becomes the next world, a color flooding out of what was pressed, a whip in the direction of the drag, the same gesture matched across two Plates. Vary the kinds, and let what leaves and what arrives move the same way at the same speed. A crossfade of two busy pictures shows both and neither. Going from a Plate to its cut-outs, show them all on one frame, then fade the page behind them. Hide a world once the next one covers it.
