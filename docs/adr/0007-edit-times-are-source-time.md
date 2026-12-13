# Edit times are Source time; the Final's time comes from the time map

Every time in the Timeline and the Edit (camera targets, Shortcuts, Line starts, Fast-forwards) stays in Source time, seconds since Capture started, except what happens on a card, the Start card before the Take or the End card after it, where there is no Source time. The Final's time is derived from the Edit's Fast-forwards by one time map (`src/time-map.js`), so a span can be retimed or removed and everything else follows without being rewritten. Cuts and trims, if they come, are the same map with segments removed.

What the page itself does plays at the Final moment's Source time: the Source frame, the Cursor's path, presses and shape, and click effects, so they speed up with the page. What is shown for the viewer keeps its pace in Final time: the camera sets off for a click or drag as the Cursor does and for any other action `lead` before it, and each move takes as long in the Final as its size asks (ADRs 0019, 0020), keycaps and Subtitles show for their duration, and Lines play at their own speed.

## Considered options

- **Rewrite the Edit's times into Final time when a Fast-forward is added.** Rejected: every retime would have to rewrite targets, Shortcuts and Lines, and removing a span could not restore them exactly.
- **Run the camera in Source time.** Rejected: around a Fast-forward its moves would be squeezed into a fraction of `response`, and an action right after a span would get almost no `lead`.
- **Speed up a Line spoken during a Fast-forward, or let it run on over the faster picture.** Rejected: speech cannot be sped up without sounding wrong, and a voice over a picture racing ahead no longer describes it (ADR 0006: the picture follows the voice). The Director refuses `say` inside `fastForward`, and Render refuses a Line placed over one, naming it.

## Consequences

- `render.json` reports times in the Final; `subtitles.srt` and `.vtt` are timed to the Final; `preview --at` takes seconds of the Final.
- The Final's time counts from its Start card, which holds the Take's first moment, so the time map opens with it. A Line placed on a card starts `startCard` or `endCard` seconds after the card appears, and a card's length and the times its shader reads are Final seconds (cards.js).
- While the camera follows the Cursor during a Fast-forward, the Cursor can briefly move faster than the camera follows it and leave the view.
