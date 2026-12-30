# Plates: recordings in a Film

## Recording one

One short Scenario per shot, so one shot can be recorded again alone; actions that build on each other on one page stay together. Rehearse and record each as [SKILL.md](SKILL.md) says, with `look: 'plate'`, which draws a 1920×1080 page and the Cursor alone, filling a 3840×2160 Final, with the camera still. For another `viewport`, set `output` to twice its size, so the page is not scaled. Phone pages and iOS Apps are in [film-vertical.md](film-vertical.md).

**The same data in every Plate** lets one shot pick up where another left. Open the page twice before you record. Where names or numbers differ, fix them in `prepare`: import the same data, or seed `Math.random` before the page loads, in its worker's script too when they are made there (`page.context().route`), and throw when an amount you count on is not there.

**Marks.** `d.mark(name, target)` names a moment, with the box of a locator, or a box `{ x, y, width, height }` in CSS pixels where there is no element. The verification report lists each Mark in the Final's seconds, frames and pixels, and beside `marks` the `actions`, each click, drag, typing and Shortcut the same way. An action's `t` is the press itself, which is what a cut or a sound goes on, and `keys` holds the time of every key typed:

```json
"marks": [{ "name": "stuck", "t": 6.977, "frame": 419, "box": { "x": 172.4, "y": 882.2, "width": 601.4, "height": 400.8 } }]
```

- Mark while the thing holds still, and hold it half a second after, since the picture reaches the Source a few frames late.
- Where the page moves things that no Mark holds, return their boxes from `run`: what it returns is `evidence` in the Take's `project.json`.
- Mark what animation will leave from or land on, and the moment a result shows, which goes on a beat.
- To see that a cut-out lines up, lay it half transparent over `frame <take> <t>`.

**Too little and too much.** A native `<select>` opens a list that belongs to the system and is not in the recording: show the choice by what it changes, or draw the list in the picture. The product's own tooltips, autocomplete lists, banners and callouts are in it, over what the shot is about: look for them in a Rehearsal, and close them by the page's own settings or hide them with a style in `prepare`.

**A second person** in a product people share is real too: in `prepare`, open the invite link in `page.context().browser().newContext()`, and in `run` act there with that page's own `mouse` and `keyboard`, while the viewer watches it arrive on `d.page`.

**Pixels for the pieces.** A piece stays sharp up to about 1.5 times the Final's own pixels: its `k` [below](#on-the-stage) is at most 1.5 times `output` over `viewport`. Raise both `output` and `capture.resolutionScale` for a closer one, then look at a frame at full size. For one word or digit that fills the frame, record that moment alone in a `viewport` twice as wide, with the `output` and nothing else to match: a phone layout sized by its width comes out twice as large. The product may be what is soft: a canvas can cap its own resolution, and a game's sprites are packed for a phone. In a copy of the product, lift the cap and pack the sprites from the original art, larger; what happens on screen stays the same.

**The product as it is today.** Build it anew before the recordings that go in the Film: one changed screen dates it.

## On the stage

**One stage, one camera.** Put the Plates, the words and the cut-outs in one layer the size of the page, in the page's CSS pixels, so a Mark's box divided by the Plate's scale is a place on it, and move the camera by moving that layer. Shots on the same page then need no cut, and words lie beside what they name:

```js
// The page's point (cx, cy) in the middle of a 1920×1080 frame; a 1280 px page fills it at z = 1.5.
const look = (cx, cy, z) => ({ x: 960 - cx * z, y: 540 - cy * z, scale: z });   // #stage has transform-origin 0 0
tl.fromTo('#stage', look(640, 360, 1.5), { ...look(642, 455, 2.5), duration: .7, ease: 'power3.inOut' }, 8.5);
```

Frame each stop so that no half toolbar, hint or cursor hangs in at an edge, and give the stage a ground of the page's own color for where the camera sees past its end. What must keep its colors over a ground that changes goes in a second layer above it, moved by the same tweens. An app that draws its picture in a frame or a rounded card shows that frame's edge at a scale of 1: go in until it leaves the picture. Where the camera must see past it, carry the scene on instead of a flat band, with the product's own art mirrored below the edge, or an empty part of the same Plate, large and blurred, behind it.

**A piece** is a window on a Plate or a screenshot, for a part shown alone or two parts side by side:

```js
// The page's box, k times its size, with its corner at (x, y) in the frame. `videos` is the Plate's <video> elements, each as wide as the page in CSS pixels.
const piece = (id, box, k, x, y, videos) => `<div id="${id}" style="position:absolute;overflow:hidden;opacity:0;left:${x}px;top:${y}px;width:${box.width * k}px;height:${box.height * k}px">
  <div class="cam" style="transform-origin:0 0;transform:translate(${-box.x * k}px,${-box.y * k}px) scale(${k})">${videos}</div></div>`;
```

- Take the box from a Mark, divided by the Plate's scale, or from a frame, and end it between words and rows: every word and every face in it is whole. When a word cannot be left out or kept whole, frame wider until it can be read.
- Start its clip once the part stands still in the Plate. A dialog that is still sliding in shows the page behind it through the window.
- Move `.cam` to go closer inside the window, and the window to bring it on, sink it under a press or send it off.

## Footage at a beat

A Plate's actions land on beats when you say which second of it plays on which beat, and let each stretch between two of them be a clip at its own rate. `null` is a jump cut, for the waits:

```js
const knots = [[20, 2.05], [21, 2.84], [22.5, 3.92], null, [22.5, 4.45], [24, 5.72]];   // [beat, second of the Plate]
const clips = knots.slice(1).flatMap((to, i) => { const from = knots[i]; return from && to ? [{ start: B(from[0]), duration: B(to[0]) - B(from[0]), mediaStart: from[1], rate: (to[1] - from[1]) / (B(to[0]) - B(from[0])) }] : []; });
```

A rate of 0.7 to 2 still looks like a person's hand. Slower than that, or frozen, take the frames from the product itself, on a slowed clock ([film-game.md](film-game.md)); to hold or reverse what is recorded, make the clip once with FFmpeg (`tpad`, `reverse`). Look at 60 fps around each jump: a page may flash an old state for a few frames as a dialog closes. To carry a cut-out from a Mark, give it the Mark's box as its place at that beat, under the Plate's own zoom, and let it leave from there. A product's sound made for one animation (a riser, a slam, applause) no longer fits where its Plate is slowed: place it by the hit that matters, with `t` the beat of that hit minus the seconds from the sound's start to it.
