# Each camera move takes as long as its size asks

After ADR 0019 the Cursor's glide to an action the camera moved for took as long as the camera took to come to rest, and the camera took about 0.9 s at the default `response` whatever it did: a zoom in from wide, or a pan of a few dozen CSS px within a zoom. In `examples/showcase-clicks.mjs` a hop of 27 CSS px from a menu to its option, which a person makes in about 0.35 s, took 0.95 s, and every click in a row of close ones felt slowed down (#140).

So each move of the camera, as it heads for something new (a target, or the wide shot), settles as quickly as its size asks. Its size is the larger of how far it zooms, as a share of zooming from wide to `maxZoom`, and how far the page slides across the Final, as a share of its width. Its time grows with the square root of that size, from 30% of the largest move's for a nudge to the whole of it for a zoom in from wide; a move to the wide shot, a `d.focus` shot and a pan between actions follow the same rule, and following the Cursor on the way keeps the move's pace. Before a click or drag, the Director asks the same code how long the camera's move for it takes, and the Cursor's glide takes a person's time or that, whichever is longer, so both have come to rest by the press.

## Considered options

- **Move the camera over the span the Timeline recorded for the glide**, as #140 first proposed, so an Edit that changes `response` would still keep the two together. Rejected: Render would time a move one way when the Cursor glides to it and another way for a shot, a page change or the wide shot, and the Timeline would need when each glide ended. One rule for every move, which Capture asks before the glide, keeps both in step without either.
- **The camera first, the Cursor at a person's pace.** The camera would set off before the Cursor by as much as its move outlasts the glide, using the pause before the action when there is one. Rejected: with short moves quick, the camera rarely outlasts the glide by much, and a row of close clicks has no pause before each to start in, so it would take as long and look about the same, for a second time to keep for the camera.

## Consequences

- A row of close clicks goes at nearly a person's pace; a zoom in from wide is unchanged.
- `response` still sets the pace, now of the largest move. Changing it in `edit.json` after recording changes every move by the same share, and a slower camera then rests after the Cursor until the Take is recorded again.
- The camera moves more briskly for small moves, including the first frames of a `d.focus` shot on a small change of view.
