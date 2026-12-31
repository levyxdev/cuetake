# A game or a canvas in a Film

It has no elements to take from the page. Three ways bring it in, and one Film can change between them from shot to shot:

| | Brings | Costs, and where it stops |
| --- | --- | --- |
| **Recorded as it is** | The whole screen its players know, with the buttons and counters around the canvas, and no source needed. Where the page's scripts can reach its state, the outcome can be exact too | The product's own speed and framing; soft when enlarged past the Plate's pixels. Waits differ from Take to Take, so cut by Marks |
| **Recorded from a copy you steer** | The same screen, with slow motion, a camera and a layout of your own, every frame drawn anew | Its script has to be patched, and its clock brought to a stop at the right moment; another speed or camera is another Take |
| **Its own code in the composition** | Any moment as a still within seconds, any speed and zoom, and the second of every event before a frame is drawn, so a shot can be fitted to a spoken word | Needs the source, and drawing that follows from a state and a time. What the page puts around the canvas is yours to rebuild |

In one small game made both ways, the computer's time did not decide: a ten-second shot took about 20 s to record, and as long again with another outcome. What differed was how much of the product's screen a shot needed, and how far it left the product's own speed and framing.

**A framing of your own**, by a camera or by a layout moved into a feed's safe area, can show what the product's screen hides, such as where a picture ends. A still beside a screenshot of the product tells. The product's framing with the words moved, a tighter crop, or more of the art drawn on are all open; what was drawn on is what someone who knows the product notices.

## Its own code in the composition

Bundle its rules and its drawing into the Film's page, and let `draw(t)` ([film-picture.md](film-picture.md#one-clock)) step them to the moment and draw. What happens is still what the product computes. The same code run once in Node gives the second of every event, for the cuts and the sounds.

- A frame may be drawn out of order, so each is reached from the start with the same steps, and its random numbers come from a seed.
- Shapes and text are drawn sharp at any size; the pictures it places are not, and a game often ships them just large enough for a phone. Compare one with the size it has in the Film. Where the project keeps larger originals, export from those, and where the code cuts a piece out of a sheet, scale the box it cuts by the same factor.
- Entries of your own (the aim, the camera, what to leave out) are cut into a copy. Check that the copy is the version people have.

## Recorded, as a Plate

As [film-plates.md](film-plates.md) says, but by points and state. Read positions from the game's own state with `d.page.evaluate`, click a point with `d.click({ x, y })`, and stop a drag on its way with `via`, where a Mark can be made:

```js
await d.drag(grip, home, { via: [{ ...wrongSpot, hold: async () => {
  await d.wait(400);
  await d.mark('stuck', boxOf(await state()));
  await d.wait(500);
} }] });
```

Start each level or state in `prepare`, so a shot opens where it matters. A page may save its old state as it is left, over what you stored: store it, reload, and check that it shows.

**Slow motion, a camera, an exact result.** A game's best second is often a third of a second long. Record it from a copy that you may steer, and every frame is drawn anew, sharp and smooth, where slowing or enlarging the video repeats frames and pixels:

- **Its clock.** In the copy's code, let its loop read a clock of your own, whose rate `run` can set, where it reads `Date.now`, `performance.now` or the time `requestAnimationFrame` hands over. The page's own three stay as they are, since CueTake times the recording by them. A rate of 0.05 as the ball meets the rim, 3 to get past a wait. A busy computer overshoots a stop at a high rate, so come in slowly, and read the moment of the hit from the recorded frames, not from the plan.
- **Its camera and layout.** Move the camera where the product draws, by its own scale and offset, instead of enlarging the Plate. In a tall frame the controls and counters can move into the safe area too, which changes what the screen hides below them.
- **Its outcome.** Set the aim or the state just before the press, and let the product compute the rest. What happens is what the product does, though no hand did it on the first try; note it in SPEC.md.

Drive all three from the list of shots in `film.mjs`, in the Film's own seconds, so the voice, the picture and the recording share one clock.
