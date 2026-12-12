# Masks follow their element by the Source's own pixels

A Mask that follows an element is drawn where each Source frame shows the element, not where the Timeline notes it. The Timeline and the Source run on different clocks.

- **A Tab's Source runs late.** It shows a change 50 to 75 ms after the page made it.
- **An App's Source runs early.** It showed a move up to 276 ms before Chromium's Accessibility reported it (`docs/research/source-lag.md`).
- **An App's Timeline can miss a scroll's middle.** It can hold only a scroll's ends, with nothing between them.

A margin around each box in time never closed those gaps, and stretched each blur or cover over places the element had left. So, before it draws, Render follows each masked element through its Tab's Source (`src/follow.js`):

1. **Template.** Where the Timeline holds the element still, its pixels become a template: gray, one byte per CSS pixel, blurred by a 3×3 box. It is taken again whenever the element no longer looks as it did while it holds still, such as under a hover tint. So is a ring of the frame around it, such as the rest of its row.
2. **Check.** Each frame checks the element's last place.
3. **Search.** Where that place no longer shows it, the frame is searched near the Timeline's boxes and along the path between them. Where none of those shows it, the search runs along both axes through them, as a scroll moves it. A place shows the element where its normalized cross-correlation with the template is 0.9 or more.
4. **Surroundings.** Where the element changes as it moves, such as a field typed into as it scrolls, the ring around it is searched for the same way, and the element is placed inside it.

A blur or cover is drawn at every place found, frame by frame, with no margin; a spotlight or highlight at the best one. The Timeline only says where to look. The Edit keeps naming the element, so a Mask can still be changed or removed without recording again. This amends ADR 0010, under which a Mask followed its element's boxes as Capture recorded them, from 0.2 s before each moment to 0.25 s after.

Where a frame shows neither the element nor its ring, Render falls back in this order:

- **It is moving.** It is carried along its motion for up to 0.3 s, as when it slides out of the frame, where that keeps it among the places the Timeline gives it.
- **The page holds still.** A still page adds no frame to its Source, so one frame can show for seconds. Its element is where the Timeline settles before the next frame, or nowhere.
- **The Timeline gives it one place.** It stays there, as when a menu opens over it, or as it comes or goes.
- **None of these.** The element is lost there. A spotlight or highlight stays where the Timeline places it. A blur or cover over that span stops Render, as a Mask it cannot draw does: the error names the Mask, the element and the Take's seconds.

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
- **Hiding the element in the page itself as Capture records it.** Rejected for three reasons:
  - It works only on pages, and on Apps built on Chromium through their debugging port.
  - It fixes a Mask at Capture, so changing one would mean recording again.
  - It would leave two ways to mask.
- **Finding private data in the frames with text recognition.** Rejected: the Scenario already names what to mask, and the Timeline says where to look, so matching that element's own pixels is surer and cheaper.

## Consequences

- **Each blur or cover is drawn the size of its element.** On a page, a Chromium App and TextEdit, none of the Final's frames showed what its Mask hid.
- **Render decodes the Sources of masked Tabs twice.** The extra pass reads each frame in gray on the GPU and follows from 5 s before each Mask's span, and the frame a span starts on, however long before it came. On an Apple M4, following a 22 s page Take took about 1 s past the decoding. A Preview follows up to the moment it shows.
- **A Scenario can make a Take Render refuses.** An element that changes while it moves, with nothing around it that moves with it, is lost, and a blur or cover on it stops Render. The Scenario then lets it hold still while it changes, or masks the element around it.
- **A flat element, such as an empty field, has no pixels to follow.** It stays where the Timeline places it, until it is no longer flat.
