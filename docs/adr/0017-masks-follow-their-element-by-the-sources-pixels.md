# Masks follow their element by the Source's own pixels

A Mask that follows an element is drawn where each Source frame shows the element, not where the Timeline notes it. The Timeline and the Source run on different clocks.

- **A Tab's Source runs late.** It shows a change 50 to 75 ms after the page made it.
- **An App's Source runs early.** It showed a move up to 276 ms before Chromium's Accessibility reported it (`docs/research/source-lag.md`).
- **An App's Timeline can miss a scroll's middle.** It can hold only a scroll's ends, with nothing between them.

A margin around each box in time never closed those gaps, and stretched each blur or cover over places the element had left. So, before it draws, Render follows each masked element through its Tab's Source (`src/follow.js`):

1. **Template.** Where the Timeline holds the element still, its pixels become a template: gray, one byte per CSS pixel, blurred by a 3×3 box, only the part that shows where a list that scrolls, or the frame, cuts it. It is taken again whenever the element no longer looks as it did while it holds still, such as under a hover tint. A still page adds no frame, so a frame its Source holds until the next gives one too, where the Timeline holds the element still all that while: an element first noted just after the page last drew, or that comes to rest as the page stops, may show still on no other frame.
2. **Check.** While the Timeline holds the element still, each frame checks its place there, then the element's last place.
3. **Search.** Otherwise the frame is searched at the last place, near the Timeline's boxes and along the path between them. Where none of those surely shows it, the search runs along both axes through them, as a scroll moves it. A place can show the element where its normalized cross-correlation with the template is 0.95 or more. It surely does from 0.03 above what the place most like it scored in the frame the template came from, and from 0.99 at most: in recorded Takes an element scored 0.968 or more as it scrolled, and the email most like it in its list 0.89.
4. **Out of view or not.** Where the Timeline may take the element out of view by then, a row like its own can be the best match there is. A place that does not surely show it then counts only where the element's motion takes it.
5. **One place each.** Each element, or line of a passage, gets one place a frame: the best score and, among places that score as well, such as copies of one email, the nearest to where its motion takes it. Two that the Timeline puts at two places never share one, so every copy a locator matches is masked.
6. **Back to where it first shows.** Accessibility can note a passage after it shows, as after a paste. So the frames from the moment the Mask was made, up to 2 s before the Timeline first notes the element, are searched for it too. It is masked from the first that shows it, or as its motion brings it into view before. One that already showed at the start of those 2 s, and after the Mask was made, is lost before them.

A Mask of any effect is drawn at that place, frame by frame, with no margin. In a list that scrolls, only the part of it the list shows is masked, and under 4 px of it, too little to read, none: the probe on a page records the region that clips each element, and Chromium's Accessibility in an App clamps the box of an element scrolled out of a list to one pixel at the list's edge. The Timeline only says where to look. The Edit keeps naming the element, so a Mask can still be changed or removed without recording again. This amends ADR 0010, under which a Mask followed its element's boxes as Capture recorded them, from 0.2 s before each moment to 0.25 s after.

Where a frame does not show the element, Render falls back in this order:

- **The view jumped.** The Timeline takes it between out of view and wholly in view around then, and the picture stays the same for 0.1 s before or after the frame, so nothing is moving: nothing is drawn.
- **It is moving.** It is carried along its motion for up to 0.3 s, as when it slides out of the frame, among the places the Timeline gives it or out of view.
- **The page holds still.** A still page adds no frame to its Source, so one frame can show for seconds. Its element is where the Timeline settles before the next frame, or nowhere.
- **The Timeline gives it one place.** It stays there, as when a menu opens over it, or as it goes.
- **None of these.** The element is lost there. A spotlight or highlight stays where the Timeline places it. A blur or cover over that span stops Render, as a Mask it cannot draw does: the error names the Mask, the element and the Take's seconds.

A Source can also lag further than that, as on a machine too busy as it records: a Tab's Source ran 0.27 to 0.3 s behind its Timeline, past the 0.15 s Render allows. The Timeline then holds an element still at its next place while the frames still show it moving, so Render would take its pixels there as its own and draw a blur or cover where it is not. So Render measures it in two ways: where the Timeline moves an element from where it held still and its place in the Source stays unchanged past 0.15 s, and where a frame shows an element only where the Timeline had it more than 0.15 s before. Either way it is lost, with how far behind the Source ran, from the moment until the Timeline has held it still for as long, and so is every followed element of that Tab, since its whole Source lags. This applies to a Tab and an App alike, each with its own allowance. Render does not move the Masks by that delay, as the considered options below explain: a blur or cover there stops it, and the error says to record again while the machine is less busy.

## Considered options

- **A margin in time around each box (ADR 0010's 0.2 s before and 0.25 s after).** Rejected for three reasons:
  - It leaked in Apps, whose Source runs further ahead than the margin.
  - It leaked wherever the Timeline held only a scroll's ends.
  - It stretched each blur or cover while its element moved. Prototypes left 33 and 28 frames uncovered in Apps, and covered 2.76 boxes a frame on a page.
- **Each Take's measured delay, applied to the Timeline's boxes (#134).** Rejected for three reasons:
  - It fits a page's Source, whose delay holds within a few milliseconds.
  - It does not fit an App's Source, whose delay grows as the App gets busy.
  - It cannot follow a scroll the Timeline holds only the ends of.
- **Covering every place the Timeline gives a lost element, with a warning.** Rejected: a cover wider than its element is what the margin did, and a warning is easy to miss. A lost element is rare, and the Scenario can avoid it.
- **Matching what is around an element that changes as it moves, such as the rest of its row.** Rejected: in a list, a table or a document of like lines, every row's surroundings look alike, and that is where private data sits. They matched up to 13 rows at once.
- **Covering every place that matches the template.** Rejected: it turns each false match into a cover. A copy of a secret is masked where the locator or `text` matches it, since the Timeline then lists it.
- **Hiding the element in the page itself as Capture records it.** Rejected for three reasons:
  - It works only on pages, and on Apps built on Chromium through their debugging port.
  - It fixes a Mask at Capture, so changing one would mean recording again.
  - It would leave two ways to mask.
- **Finding private data in the frames with text recognition.** Rejected: the Scenario already names what to mask, and the Timeline says where to look, so matching that element's own pixels is surer and cheaper.

## Consequences

- **Each blur or cover is drawn the size of its element.** On a page, a Chromium App and TextEdit, none of the Final's frames showed what its Mask hid.
- **Render decodes the Sources of masked Tabs twice.** The extra pass reads each frame in gray on the GPU and follows from 5 s before each Mask's span, and the frame a span starts on, however long before it came. On an Apple M4, following a 22 s page Take took about 1 s past the decoding. A Preview follows up to the moment it shows.
- **A Scenario can make a Take Render refuses.** An element that changes while it moves, such as a field typed into as it scrolls, is lost, and a blur or cover on it stops Render. The Scenario then lets it hold still while it changes.
- **A Take recorded on a busy machine can be one Render refuses.** Its Source can lag its Timeline past what Render allows, and a blur or cover over that span stops Render: the Take is recorded again while the machine is less busy.
- **A Mask made late is told.** Where the frame a blur or cover starts on already shows its element, `render.json` says so (`alreadyShown`) and verification warns that the Final shows it uncovered before.
- **A flat element, such as an empty field, has no pixels to follow.** It stays where the Timeline places it, until it is no longer flat.
