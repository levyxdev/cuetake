# Footage for a Film

| What the shot needs | Take |
| --- | --- |
| The product moving as it really moves: a game, a gesture, an animation, a result appearing | a Plate |
| A page, a panel or a result that holds still, or only its numbers change | a screenshot at two to three times the size it is shown, one for each state, moved in the picture |
| Something the product exports: an SVG, an image, its data | the export itself, sharp at any zoom, transparent, and lying exactly over the Plate |

The product shows its own pixels in all three: it is moved and cut, never redrawn.

**A panel alone, on nothing**, to move over a picture of your own: in a Scenario's `prepare`, hide what is not the panel, clear the grounds behind it, and take it at `capture.resolutionScale`, once for each state the shot shows.

```js
const style = await page.addStyleTag({ content: 'html, body { background: none !important } .stage { visibility: hidden }' });
await page.screenshot({ path: '/absolute/path/panel.png', omitBackground: true, clip: { x: 960, y: 60, width: 320, height: 660 } });
await style.evaluate(e => e.remove());
```

## A Plate

One short Scenario per shot, so one shot can be recorded again alone; actions that build on each other on one page stay together. Rehearse and record each as [SKILL.md](SKILL.md) says, with a plate Look, which draws the page and the Cursor alone, filling the Final, with the camera still:

| Look | Page | Final |
| --- | --- | --- |
| `plate` | 1920×1080 | 3840×2160 |
| `plate-vertical` | 540×960 | 1080×1920 |

For another `viewport`, set `output` to twice its size, so the page is not scaled. For a 9:21.5 Film, a phone page is 432×1032, recorded at three times that. For a vertical Film of a product with a phone layout, record that: `viewport: { width: 390, height: 844 }`, `capture.resolutionScale: 3`, an `output` three times the viewport, and `cursor: { draw: 'dot' }` for a finger. For an iOS App, record the App itself in the Simulator ([apps.md](apps.md#an-ios-app-in-the-simulator)), with the `plate` Look and an `output` of the device's own pixels, which `record` reports as `capture.device`; the finger is the default there. A product without a phone layout goes in as a landscape Plate, cropped or moved over in the picture.

**The same data in every Plate.** Open the page twice before you record. Where names or numbers differ, fix them in `prepare`: import the same data, or seed `Math.random` before the page loads, in its worker's script too when they are made there (`page.context().route`), and throw when an amount you count on is not there.

**Marks.** `d.mark(name, target)` names a moment, with the box of a locator, or a box `{ x, y, width, height }` in CSS pixels where there is no element. The verification report lists each Mark in the Final's seconds, frames and pixels, and beside `marks` the `actions`, each click, drag, typing and Shortcut the same way. An action's `t` is the press itself, which is what a cut or a sound goes on, and `keys` holds the time of every key typed:

```json
"marks": [{ "name": "stuck", "t": 6.977, "frame": 419, "box": { "x": 172.4, "y": 882.2, "width": 601.4, "height": 400.8 } }]
```

- Mark while the thing holds still, and hold it half a second after: the picture reaches the Source a few frames after the page draws it.
- Mark what animation will leave from or land on, and the moment a result shows, which goes on a beat.
- To see that a cut-out lines up, lay it half transparent over `frame <take> <t>`.

**What a recording lacks.**

- **A native `<select>`** opens a list that belongs to the system and is not in the recording: show the choice by what it changes, or in the picture.
- **A wait** of the product (an upload, an encoder) is waited for by its result, and cut out in the picture.

**A second person** in a product people share is real too: in `prepare`, open the invite link in `page.context().browser().newContext()`, and in `run` act there with that page's own `mouse` and `keyboard`, while the viewer watches it arrive on `d.page`.

**Pixels for the pieces.** A piece stays sharp up to about 1.5 times the Final's own pixels: `k` in [film-picture.md](film-picture.md) is at most 1.5 times `output` over `viewport`. Raise both `output` and `capture.resolutionScale` for a closer one, then look at a frame at full size. For one word or digit that fills the frame, record that moment alone in a `viewport` twice as wide, with the `output` and nothing else to match: a phone layout sized by its width comes out twice as large. The product may be what is soft: a canvas can cap its own resolution, and a game's sprites are packed for a phone. In a copy of the product, lift the cap and pack the sprites from the original art, larger; what happens on screen stays the same.

**Record the product as it is today.** Ask what changed since you last looked, and build it anew before the recordings that go in the Film: one changed screen dates it.

## A game or a canvas

It has no elements. Read positions from the game's own state with `d.page.evaluate`, click a point with `d.click({ x, y })`, and stop a drag on its way with `via`, where a Mark can be made:

```js
await d.drag(grip, home, { via: [{ ...wrongSpot, hold: async () => {
  await d.wait(400);
  await d.mark('stuck', boxOf(await state()));
  await d.wait(500);
} }] });
```

Start each level or state in `prepare`, so a shot opens where it matters. A page may save its old state as it is left, over what you stored: store it, reload, and check that it shows.

**Slow motion, a camera, an exact result.** A game's best second is often a third of a second long. Record it from a copy of the product that you may steer, and every frame is drawn anew, sharp and smooth, where slowing or enlarging the video repeats frames and pixels:

- **Its clock.** In the copy's code, let its loop read a clock of your own, whose rate `run` can set, where it reads `Date.now`, `performance.now` or the time `requestAnimationFrame` hands over. The page's own three stay as they are, since CueTake times the recording by them. A rate of 0.05 as the ball meets the rim, 3 to get past a wait. A busy computer overshoots a stop at a high rate, so come in slowly, and read the moment of the hit from the recorded frames, not from the plan.
- **Its camera and layout.** Move the camera where the product draws, by its own scale and offset, instead of enlarging the Plate. In a tall frame, move the controls and counters into the safe area too, and let its ground go on beneath.
- **Its outcome.** Set the aim or the state just before the press, and let the product compute the rest. Say so in SPEC.md: what happens is what the product does, though no hand did it on the first try.

Drive all three from the list of shots in `film.mjs`, in the Film's own seconds, so the voice, the picture and the recording share one clock.
