# A game or a canvas in a Film

Recorded as a Plate ([film-plates.md](film-plates.md)), but it has no elements. Read positions from the game's own state with `d.page.evaluate`, click a point with `d.click({ x, y })`, and stop a drag on its way with `via`, where a Mark can be made:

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
- **Its outcome.** Set the aim or the state just before the press, and let the product compute the rest. What happens is what the product does, though no hand did it on the first try; note it in SPEC.md.

Drive all three from the list of shots in `film.mjs`, in the Film's own seconds, so the voice, the picture and the recording share one clock.
