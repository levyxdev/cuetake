# A game or a canvas in a Film

It has no elements to take from the page. There are two ways to bring it in, and one Film can use both.

## Its own code in the composition

With the source, bundle its rules and its drawing into the Film's page, and let `draw(t)` ([film-picture.md](film-picture.md#one-clock)) step them to the moment and draw. Nothing is recorded: the camera goes as close and time as slow as a shot wants, and what happens is still what the product computes. Run the same code once in Node for the second of every event, and place the sounds by those.

- It suits what draws itself from a state and a time. What needs its server, its page around it or a device goes in as a Plate.
- A frame may be drawn out of order, so each is reached from the start with the same steps, and its random numbers come from a seed.
- Shapes and text are drawn sharp at any size; the pictures it places are not, and a game often ships them just large enough for a phone. Compare one with the size it has in the Film. Where the project keeps larger originals, export from those, and where the code cuts a piece out of a sheet, scale the box it cuts by the same factor.
- Entries of your own (the aim, the camera, what to leave out) are cut into a copy. Check that the copy is the version people have.
- A camera of your own can show what the product's screen hides: a picture that ends just past its edge, a part that a button covers. Players know that screen, so lay a still of the Film beside a screenshot of it; where something hangs loose or looks longer, frame it as the product does and move the words instead of drawing the missing part.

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
- **Its camera and layout.** Move the camera where the product draws, by its own scale and offset, instead of enlarging the Plate. In a tall frame, move the controls and counters into the safe area too, and let its ground go on beneath.
- **Its outcome.** Set the aim or the state just before the press, and let the product compute the rest. What happens is what the product does, though no hand did it on the first try; note it in SPEC.md.

Drive all three from the list of shots in `film.mjs`, in the Film's own seconds, so the voice, the picture and the recording share one clock.
