---
status: superseded by ADR 0022, which keeps its dialog and menu events and its far measured in Views
---

# The camera follows the Cursor while zoomed, and steps back for far Targets and Dialogs

Zoomed in, the camera held still while each Target was in view and followed the Cursor only past the central 80% of the view. A hover from a field to a tooltip about 470 CSS px away left the tooltip cut at the view's edge. A click about 1000 CSS px from the last one panned across the page zoomed in, a blur of frames. A dialog or popup window a click brought up showed only as far as the click's zoom reached, a corner of it, until a later action panned to it. In `examples/showcase-camera-follow.mjs` and `examples/showcase-dialogs.mjs` none of this reads like Screen Studio, which the camera is meant to work like (#144).

So, zoomed in, the camera follows the Cursor all the time, still within a dead zone at the center of the view. Between the actions of a segment, it pans to a near Target and heads back wide before zooming in on a far one, and far is measured in views, so the deeper the zoom, the sooner a Target counts as far. A Dialog that a click or Shortcut brings up ends the segment. The camera then eases out until the whole Dialog shows, rests there, and only then zooms in on what is used in it. When the Dialog closes, the camera heads back wide. Capture records each Dialog in the Timeline, so Render frames it from the Source and the Timeline alone (ADR 0002).

## Considered options

- **An arc for a far Target**: zoom out partway while panning, then back in, as a long move in Screen Studio does. Rejected: the viewer should see where on the page the Cursor goes, and partway out still hides most of the page. The wide shot shows it whole, as a scroll and a Tab switch already do.
- **Far in CSS pixels**, one distance for every zoom. Rejected: the same distance is a short pan at zoom 1.3 and a sweep across the page at zoom 3. The view is what the viewer loses track of.
- **The Dialog at zoom 1.** Rejected: a small dialog at zoom 1 sits in a sea of page and its text is small. The camera zooms out only as far as the whole Dialog fits, never further in than it already was.
- **Every `role="dialog"`, and menus too.** Rejected: a menu, a listbox or a non-modal popover opens beside what was pressed, inside the click's zoom. Stepping back for it would lose the text the click made readable. Only what takes over the page counts: a modal in the top layer, `aria-modal`, or a popup window.
- **A longer `hold`** to chain actions over 3 s. Rejected: every lone click would then stay zoomed 3 s. Render knows the whole Timeline, so it chains only when the next action comes within `chainGap` and keeps `hold` for the rest.

## Consequences

- The Timeline gains a `dialog` event: its box, its Tab, and when it showed and closed; and a `menu` event, the box of a menu or list that opens beside a click, which joins the click's segment as a Target `beside` it. `edit.json` gains `farPan` and `dialogRest`, and `chainGap` goes from 2 s to 3 s.
- The Cursor's glide to a far Target takes a person's time, and the Cursor waits on the Target while the camera comes in from wide. The press still comes with both at rest (ADR 0019), and the camera's moves keep their size-based times (ADR 0020).
- A Take of Apps follows the same rules, with its Dialogs from Accessibility: a sheet, a dialog window or a new window.
