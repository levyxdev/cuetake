# The camera plans its Views over the whole Take, from what the viewer must see

The camera was a chain of rules, one per kind of event: a click held the zoom `hold` (1.5 s) after it, the next action joined it only within `chainGap` (3 s), a Dialog eased out and rested `dialogRest`, a navigation, a scroll, a Tab switch and a closing Tab each broke the zoom, a press was seen whole, a menu joined its click. Each rule compared a Target only with the one before it, and each fix for one case met another rule. In `examples/showcase.mjs` the camera went wide 1.5 s after Generate weekly report was clicked, in the middle of the Fast-forward, and zoomed back in 1.5 s later on the report, 56 CSS px below the button. In `showcase-dialogs` it went 2.48×, 2.30×, 2.48× within 3 s: in on New project, out to the whole Dialog, in again on its field. In `showcase-app-dialogs` the App moved focus into the save sheet's field 0.3 s after the sheet showed, the camera zoomed in on it as the 0.8 s rest ended, and the sheet was seen whole for less than a second.

So the camera is planned in two steps, and no kind of event has a camera rule of its own:

- **Targets: what the viewer must see.** Every event only adds Targets, each a box over a span that the viewer must either *read*, zoomed until its text shows at `textSize`, or see *whole*, all of it in the View. What the Director clicked, typed into or dragged, a menu it opened, what the action changed on the page or App, and a `d.focus` shot are to read; a Dialog, a page that changed whole, a scroll, a Tab switch, and the opening and ending of the Take are to see whole. A `d.focus` shot must be met; the others weigh against each other.
- **The plan: what the camera shows.** Over the whole Timeline, Render picks the Views the camera rests on and when it moves between them, at the least cost: a Target not seen as it asks, each move (staying costs nothing, a pan costs less than going wide and coming back in), and time zoomed past a share of the Take. The time between two Targets never sends the camera wide: if the next is in the same part of the page, the camera stays, however long the wait. The camera goes wide only for a Target to see whole, for a next Target too far to pan to without losing where on the page it is, or once the Take has been zoomed too long.

What the plan decides, it decides the same way for every kind of event:

- **The Cursor and the camera move together.** Every glide of the Cursor has an end. If the end shows in the View away from its edges, the camera holds. If it is near an edge or outside, the camera comes to rest with the Cursor, as ADR 0019 does for a click, setting off with it, or as much later as a glide longer than the camera's move asks; too far, it goes through the wide shot. The camera never chases the Cursor.
- **A Dialog takes at most two moves.** The camera moves once to show the whole Dialog. If what is used in it reads there, it stays until the Dialog closes; if not, it moves in once more after a beat. Focus an App moves on its own does not cut the beat short.
- **What an action changed is seen with it.** Capture records the boxes of what each action changed, from the page's DOM or an App's Accessibility. They join the action's Targets to read: shown in one View with the action when one View reads both, after it under the rule for far Targets when not, though only where the page announced it to whoever uses it, in a live region or floating over the page as a toast. A far change the page only records, as an activity log does, is not the result the viewer is to see, and a page changes in many places at once: what it announces, not what it changes, says what is shown. A Scenario needs no `d.focus` to show a result beside its action or one the page announces; it points at any other, as at a far result in an App, whose Accessibility announces nothing.
- **The Cursor hides while typing.** It fades as typing starts and shows again as it next moves, in Render from the Timeline's typing, so it never covers what is typed. The Edit can turn it off.

ADR 0019 (the Cursor and the camera come to rest together; a press is seen whole) and ADR 0020 (each move takes as long as its size asks) stand. This replaces ADR 0021's rules for following the Cursor, for when the camera goes wide, and for Dialogs; its `dialog` and `menu` events and its far measured in Views stay.

## Considered options

- **Keep the rules, and chain by distance instead of time.** Rejected: it fixes the case that came up and keeps a rule per kind of event, which is what kept breaking.
- **Group actions into scenes, one View each.** Clearer, but Dialogs, navigations and shots would still need their own rules between scenes.
- **Screen Studio's auto zoom**: zoom ranges made from groups of clicks, the camera chasing the Cursor once it leaves the View, no zoom for typing. Its users complain that it follows too eagerly, pans until they feel dizzy, and starts and ends zooms too late. It must react to a recording as it goes; Render knows the whole Timeline, so the camera can plan ahead instead of chasing.
- **A loupe**, magnifying a small region over the wide shot, as Screen Studio 4's Glass Loupe does. Not now: a plan that shows an action with its result covers most cases, and a second way of magnifying is one more thing for the viewer to learn. Revisit with a Take the plan cannot frame well.
- **Have the agent hide the Cursor around each typing.** Rejected: two calls per field, easily forgotten, for something no demo wants otherwise.
- **Suggest speeding up long typing**, as Screen Studio does. Not needed: the Director types quickly.

## Consequences

- The Edit's camera loses `hold` and `chainGap`; `farPan` and `dialogRest` keep their meaning in the plan. The Timeline gains the boxes of what each action changed.
- Before a glide, the Director asks the plan for the Timeline so far, without `zoomedShare`, the share of a whole Take, which Capture does not know yet, so a Target recorded later can change what Render plans: the Cursor then glides longer than the camera needs, or rests before it, as ADR 0019 already allows.
- A Scenario's `d.focus` calls that only followed a result can go.
- A change to the camera is checked by rendering a fixed set of Takes again, without recording them, beside a report from the plan: how often the camera went wide and came back in, the share of the Take zoomed, how long the plan's Targets went unseen as they asked, each at the zoom it asks for, and the smallest text shown.
