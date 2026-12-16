# Directing a Scenario

A Take is one continuous film of the Outcomes a Brief agreed. What the viewer sees, and for how long, comes from the order of the Scenario's actions, the waits between them and the automatic camera. This file is how to direct them; the calls themselves are in [scenarios.md](scenarios.md).

## Story

- A Take proves one or more **Outcomes**: each a change the viewer should remember, such as "the invite is sent" or "the chart shows this week". A short demo proves one, in 15 to 45 seconds. A longer video proves several in turn within the same Take, about 20 to 40 seconds each, so it plays as one continuous film: 2 minutes is 3 to 6 Outcomes. Past about 3 minutes, a story is better told as several Takes, each with its own Brief and telling its own story.
- Build each Outcome from **beats**. A beat is a few actions in one area of the page that end on a **reveal**, the state that shows they worked. An Outcome takes one to five beats, and its last reveal shows the Outcome.
- Check each Outcome as its reveal shows: wait for it, read what it says, and throw when it is wrong. The Take then stops at the step that went wrong, and the error names it, instead of recording the rest of the story on a broken page. The evidence `run` returns confirms the end; these checks find the moment.

  ```js
  await toast.waitFor();
  const text = await toast.textContent();          // text() on a locator of an App
  if (!text.includes('ada@example.com')) throw new Error(`The invite toast says "${text}"`);
  ```

- Open on the page as the viewer would find it, with everything the story needs loaded in `prepare`: examples, assets, dismissed banners and tours. Every action in `run` serves an Outcome.
- Close on the page that shows the last Outcome, wide, so the viewer sees it in the context of the whole page.

## Pacing

The Director already pauses like a person around each press and key, so consecutive actions in a beat follow each other with no waits. Time everything else with `d.wait(ms)`, counted from what just happened, so a page that loads slowly pushes later actions back and every hold keeps its length. `d.at(seconds)` waits for a time since the start; it suits only the opening, since a time already past returns at once and the hold it was meant to give disappears without a warning.

| Moment | Rule of thumb |
| --- | --- |
| Opening | `await d.at(1.5)` before the first action: about a second of the wide page before the camera heads in. A Take for a short-video feed (Douyin, TikTok, Reels, Shorts) starts at once, since the viewer decides in the first two seconds whether to watch on: `await d.at(0.5)`, or with a Narration its first Line at 0 (see Narration). |
| Within a beat | Nothing; the Director's own pauses are enough. |
| Before a decisive action (submit, send, run) | `d.wait(400)`, so the viewer sees what is about to be sent. |
| A reveal | Wait for it (`await toast.waitFor()`), then hold 1.5 s plus 0.3 s for each word, or 0.15 s for each Chinese, Japanese or Korean character, the viewer must read; 2 to 3 s is typical. |
| Between beats | The reveal's hold is the gap. |
| Ending | After the last reveal's hold, `d.wait(2000)`: the camera heads back wide 1.5 s before the end, so the Outcome shows in context. |

`director.speed` scales the Director's moves, pauses and typing, never these waits. When the user finds a Take rushed or slow, change the waits; when the cursor itself feels wrong, change `director.speed`.

## Camera

The camera works like Screen Studio's auto zoom. It follows the clicks, typing into text fields and drags the page observed, whether they came from the Director or from Playwright input directly, and in any frame: input inside an iframe, such as an embedded checkout or sign-in, is placed where the iframe shows on the page, through scrolling, fixed positioning and scaling. An iframe that is rotated, skewed or 3D-transformed is placed as if it were only scaled, and verification warns; record once it is upright, after any opening animation. A Shortcut draws no zoom: what it opens is rarely where it was pressed, so the camera follows the next action, such as typing into the search it opened ([scenarios.md](scenarios.md)).

- It sets off for a click or drag as the Cursor sets off for it, and the two come to rest together before the press: the Cursor moves at a person's pace, or, when the camera's move for the action takes longer, as long as that. A camera move takes as long as its size asks: a short pan within a zoom about 0.3 s, a zoom in from wide about 0.9 s. For typing into a field that already has focus, or a key, the camera heads in `lead` (0.6) seconds before. Changing `response` in `edit.json` later leaves the Cursor's pace as recorded, so the two no longer come to rest together.
- An action that comes within `chainGap` (3) seconds of the end of the last one shares its zoom segment: the camera stays zoomed and pans to it instead of zooming out and back in, except across a scroll, a page change, a Tab switch or a Dialog (below). A segment holds one zoom, the closest that fits every target in it.
- A far action does not chain: one more than `farPan` (1) views away, across or down, counted at the zoom and from the central 30% of the view, so the deeper the zoom, the sooner an action is far. For it the camera heads back wide, where the viewer sees where on the page the Cursor goes, then zooms in on it; the Cursor glides there at a person's pace and waits on it until the camera has zoomed in, then presses. The same holds for the first action after a `d.focus` shot: a near one pans from the shot, a far one goes wide first. An action the camera heads for before it could be back wide from a shot, or from a Dialog it rested on, is taken straight from there, so the camera never zooms out partway only to come back in.
- Within a segment the camera centers on the first target. For each later target it holds still while the view shows it with `margin` (48 CSS px) to the view's edge, wherever in the view it lies. Otherwise it pans until the target's middle lies within the central 30% of the view, so a pan is never a nudge of a few pixels, or, along a side the view is too small for the target and its `margin`, centers on it; a menu beside a click it pans to only as far as shows it.
- With no action within `chainGap`, it holds `hold` (1.5) seconds after the segment's last action (after typing ends, for typing), then returns to the wide shot.
- A `d.focus` shot is not an action: it is a segment of its own, at its own zoom, and has no `hold` (see below).
- While zoomed it follows the cursor off the target, keeping it in a dead zone, the central 30% of the view, so a hover from a field to a tooltip beside it brings the tooltip into view; it stays where the cursor left it (`follow: false` turns this off). While the cursor is on the target, within `margin`, it holds still along each side the target fits the view, wherever on the target the cursor lands or presses, or across a board a card is dragged over, since the cursor is in view with the target; it follows only along a side the target is too long for. It starts following only once the cursor comes within `margin` of the target, so it never heads for where the cursor rested before. On a `d.focus` shot it holds still instead, wherever the cursor rests.
- Movement eases in and out and never overshoots. Its largest move, a zoom in from wide, settles in about 1.5 × `response` (0.6) seconds; a smaller pan or zoom settles sooner, down to about 30% of that for a nudge.
- After a page change it rests wide for `rest` (0.3) seconds once it is wide and the page has loaded, before it heads in again (see A page change below).
- Every Take ends wide: the camera heads back `endWide` (1.5) seconds before the Take ends, so before any End card ([styling.md](styling.md)), which comes in over the wide shot.
- What comes next never cuts an action short. The Director sets off for the next action only once the Cursor has sprung back from a click or drag, 0.3 s after the release, and a new tab, a popup or a page the click brings shows only then. The camera stays on a click, a key, typing or a drag until `response` (0.6) seconds after it ends, so the whole press is seen zoomed in, as a Screen Studio zoom holds a click. A `d.focus` shot right after it comes that much late, a `d.scroll` waits until the camera has also headed wide, and the Take, once `run` returns, until it has headed back wide; the Scenario needs no `d.wait` for it.

A click, typing or drag zooms only until its text is readable: until the text where it happened shows at `textSize` (40) in the Final, counted in 1080p pixels (the frame's short side as 1080), the same in every Look. For 16px text that is about zoom 2 in 16:9 and about 3.3 under a `vertical` Look, and what is around the action comes into view with it. The camera zooms less where the box with `padding` (36 CSS px, or 16 in the `vertical` Looks, whose zoomed view is narrow) would not fit, and never past `maxZoom` (3, or 5 in the `vertical` Looks). An action whose text is already that large, or whose box is too large to reach `minZoom` (1.2), stays wide. A drag's box is the smallest element holding both its ends, such as the whole board for a card dragged from one column to another, or the slider a thumb moves along, so a drag across a page stays wide; where it holds nothing of the page, such as across two frames, the box is the pointer's path. To frame a drag closer, `d.focus` around it. In a Take of an App, Accessibility gives the font size; an element that gives none, such as an icon button, is taken to hold `appTextSize` (13) points of text. Set `zoom` on a target in `edit.json` to fix it; its segment then zooms no further.

To look closely at something small, such as a figure in a table or the label on an icon, focus it, pointing at it as every shot does (Waiting and emphasis): `d.focus(figure)` frames its whole box, up to `maxZoom`, whatever its text, and `d.focus(figure, { zoom: 2 })` holds zoom 2 instead, to keep its surroundings in view. A given zoom stops at `maxZoom`, and one below `minZoom` holds the wide shot. `d.focus(figure)` is a shot, like a manual zoom in Screen Studio; the rest of the Take keeps following actions:

- The camera is on the box when `d.focus` is called: it starts heading there `lead` before. A shot on what a click revealed, such as a menu that opens, comes late instead, once the click is seen whole (see above).
- `await d.focus(box, { for: 6 })` keeps it there 6 s, and `const shot = await d.focus(box)` until `shot.end()`; then it leaves at once, back to wide. Clicks, typing and drags inside the shot do not take the camera away. A click the Cursor sets off for as the shot ends takes the camera straight there, without first going wide.
- A shot with neither stays until something else takes the camera: the next shot, a click, typing or drag that zooms, a scroll, a page change, a Tab switch, or the end of the Final heading wide.
- The next shot, or the next action after an open shot, takes the camera straight from it, without going wide in between, each at its own zoom. A shot never chains with the actions around it, so it never lowers their zoom nor they its.

In `edit.json` a shot is a target with `still: true`, its `zoom` when it was given one, and `until` (Source seconds) when it ends; without `until` it stays until something else takes the camera. The targets of the actions inside a shot stay listed, and Render leaves them out while the shot lasts, so a shot can be retimed, lengthened, made open or turned into an action's target (removing `still`) without recording again. Pass `focus: false` to an action to keep the camera wide for it; a bare number still works as the action's timing. Focus boxes always use CSS pixels, even when the Source is captured at a larger scale; in a Take of an App they are Desktop points, read from `cuetake tree`.

Zoomed, the page fills the Final by default, and what is drawn outside the camera, such as Subtitles, lies over it. Near the page's edges the window still fills it: what the camera shows keeps to the window, so a target at the page's edge sits as near the Final's edge, with the chrome above one at the top, rather than the camera centering it with the Background beside the page. Only a zoom too low for the window to fill the Final across, below about 1.24 under the default styling, shows a strip of what lies beside the window. `padding`, `margin` and the central 30% are measured against what the camera shows, the whole Final at zoom 1 and half as wide and tall at zoom 2, not against the page. With `inWindow: true` the camera zooms inside the box the window, chrome included, has at zoom 1 instead: the page grows inside that box and never past its rounded edges, and the Background, the window's shadow, the Title, Subtitles and keycaps stay as they are at zoom 1. The `vertical` Looks set it, with `maxZoom` 5, since a phone shows the page at about a third of its CSS size.

In a vertical Final, plan for the deeper zoom:

- Give every reveal away from the Cursor its own `d.focus`, such as a toast. A click on 16px text zooms to about 3.3 under a `vertical` Look, a view about 390 CSS px wide. A menu that opens beside the button clicked joins the click's zoom (see A Dialog below), and one wider or taller than that view is cut unless the camera frames the menu itself; focused, it zooms only as far as the whole menu fits, at most 5, a view about 256 CSS px wide.
- A paragraph as wide as the page cannot be both whole and readable on a phone. Focus a line or two of it, or say it in the Narration rather than asking the viewer to read it.

Trust the automatic camera, and step in only for these:

- **A reveal away from the action.** A toast in a corner, a chart beside the form, a row added to a list: the camera follows the click, not its result. When the reveal shows, `await d.focus(reveal)`. `hover` adds no target either: zoomed in, the camera follows the Cursor onto a tooltip beside what it hovers, but focus on one it reveals elsewhere.
- **A long read.** The camera leaves a click 1.5 s after it. A focus on the reveal stays until the next action takes the camera; to head back wide once the viewer has read it, give the focus the length of the read, `await d.focus(box, { for: 3 })`, and mark what they read there (Waiting and emphasis).
- **What plays.** After a click on Play, the camera frames the button and leaves it 1.5 s later, though what plays is the subject. Keep it on the player for as long as the page plays, the whole span where its Sound is heard ([scenarios.md](scenarios.md), Sound): `const shot = await d.focus(player)` after the click, and `shot.end()` when it stops: the camera leaves the player at once.
- **An incidental action.** Closing a dialog, clicking a tab to get somewhere, moving focus, a link in a sidebar or menu that only takes the viewer to the next page: pass `focus: false`, so the camera stays wide and does not chain the beats around it into one long zoom. A click that changes the page is seen zoomed otherwise, which suits a click the demo is about, such as Save or Publish.
- **A busy camera.** Actions within 3 s of each other chain into one segment, and the camera pans between them, or heads wide and back in for one far away. Finish each area before moving to the next, and never go back and forth between two areas: each change of area is a pan or a trip out wide.

- **A scroll.** The camera steps back for it: it is wide by the time `d.scroll` starts the wheel, cutting short the hold of whatever came before, though not the action itself (see above), and stays wide until the page stops, so the viewer sees where on the page they are going. `d.scroll` adds no target of its own. The viewer has watched the page arrive wide, so a shot on what the scroll reached points at something there, as every shot does (Waiting and emphasis), once the page stops; otherwise the camera stays wide for the next action. Finish talking about a zoomed area before scrolling away from it.
- **A page change.** The click that changes the page is seen whole, zoomed, until the Cursor has sprung back from it; then the camera eases back to wide, as it leaves a shot that ends, and the new page replaces the old one as the camera steps back; a shot still on the old page ends there. A page that changes within that moment, such as a router's, does so under the zoom, an instant before the camera eases out. After a page load or reload it stays wide until the page has loaded. Once it is wide and the page has loaded, it rests wide and still for `rest` (0.3) seconds, so the viewer sees where they are, then heads in to the next target as usual. The Take keeps this pace itself: the action after a page change that the camera follows (a click, typing, a drag or a key into a field, unless `focus: false`) and `d.focus` without `at` wait until the camera can be on them in the Final, a load inside `d.fastForward` counting only for what the Final shows of it, so the Scenario needs no `d.wait` for it. Give the viewer longer on the new page with a Line about it, or a `d.wait`. Changing `rest` or `lead` in `edit.json` later keeps the rest: the camera heads in later, which may bring it in after the action, or after the Cursor sets off. This counts every navigation that changes the page: a page load, a reload, a load that fails and shows the browser's error page, a same-document one that adds a history entry, as a router changing pages makes, a fragment jump (`#section`), and back or forward. Two leave the page as it was and do not count: a `replaceState` that only rewrites the address, as a search box syncing it while typing does, and a download. The Timeline notes each navigation that counts as a `navigate` event with its `commit`, the moment the page took its new address; a same-document one is marked `sameDocument`, and starts, commits and ends at once.
- **A Tab switch.** The window shows another tab without the camera jumping. A click that opens a new tab is seen zoomed and whole, press, release and the Cursor springing back, and then the new tab fades in under that same zoom, by `tabs.transition` ([styling.md](styling.md)); once it shows whole, the camera eases out or heads to the next target, and a shot on the tab it left ends there. A `d.switchTo` to a tab of the strip is seen wide instead: the camera steps back before the Cursor glides to the strip, as before a scroll ([scenarios.md](scenarios.md), Tabs). Under a zoom the fade shows only the part of the new tab where the click was, so give the viewer the whole page after it, with a Line about it or a `d.wait`, before the next action.
- **A Dialog.** What takes over the page: a `<dialog>` opened with `showModal()`, an element with `role="dialog"` or `role="alertdialog"` and `aria-modal="true"`, or a popup window ([scenarios.md](scenarios.md), Tabs). A menu, a listbox, a tooltip or a non-modal popover is not one. A Dialog ends the zoom segment: once the click or key that brought it up is seen whole, the camera eases out until the whole Dialog shows with `padding`, a popup with its window's chrome. It only ever zooms out for it: a Dialog that a Shortcut brings up over the wide shot stays wide, and one too large to reach `minZoom` is seen wide. The camera rests on it `dialogRest` (0.8) seconds, so the viewer takes in what came up, before the next action zooms in on what is used in it; the Take keeps that pace itself, as after a page change, so the Scenario needs no `d.wait` for it. When the Dialog closes, the camera eases back wide, as after a page change. A menu or listbox that opens within a second of a click, within `farPan` views of it, is no Dialog: it joins the click's segment, and the camera stays zoomed and pans as far as shows it whole with `margin`. Capture notes each Dialog in the Timeline as a `dialog` event, boxed once its opening animation settles, with when it closes, and each such menu as a `menu` event. In a Take of an App, a window the App opens after its first action that Accessibility names a sheet, a dialog window or a standard window is a Dialog, and a menu or popover window that opens within a second of a click is a menu; a panel, such as an inspector, is neither. The Take keeps the same pace there, with no `d.wait`.

## Cursor

Open a Take of a page with the Cursor visible, as it is by default. Call `await d.hideCursor()` before the first wait or action only if the user asks to open without the Cursor.

Keep the Cursor visible when `d.hover` demonstrates a hover effect or opens a menu to pick an item. When it reveals a tooltip or popover for the viewer to read, call `await d.hideCursor()` after the hover. The pointer stays in place, so the popover stays open. Call [`await d.showCursor()`](scenarios.md#director) when the Cursor is needed again.

At the end, leave the Cursor where it rests. It fades out on its own as the camera heads back wide ([styling.md](styling.md)).

## Waiting and emphasis

- **A wait** goes in `d.fastForward`: a page load, a server, an AI response streaming in. A hold on a result stays outside it, so the viewer can read it. Keep the cursor still inside it: a move there plays `rate` times faster, and a zoomed camera can lose it. If the cursor would cover what the viewer waits for, hide it before the wait.
- **Dead time** is the Take waiting on the page or App where the Scenario did not foresee it, such as a load it left outside `d.fastForward`, a `waitFor` on the page or a silence between Lines. The verification report lists it as `deadTime`: each span of at least 0.8 s of the Final where no Line is said, no Sound is heard, the Cursor and the camera are still, no `d.scroll` turns the wheel, no `d.focus` shot, spotlight, highlight or fast-forward shows, and no Hold of `d.wait` or `d.at` lasts, with its seconds in the Final (`final`) and in the Source (`source`). A Hold is deliberate and never listed, even the ending, so leave a `d.wait` only where the viewer needs it. Suggest every span to the user with its time in the Final ([SKILL.md](SKILL.md), Workflow), and the user decides; beside a span that looks deliberate, such as an animation the viewer should watch, say so. Once they agree, add each to `fastForward` in `edit.json` as `{ "start": <source.start>, "end": <source.end>, "rate": 4 }`, or lengthen the fast-forward it touches, since fast-forwards never overlap, and render, without recording again. A span too brief to read the badge shows none ([styling.md](styling.md)).
- **Every shot points at something.** A `d.focus` shot tells the viewer where to look, so give it something there to see while it lasts: an action the camera follows, a reveal that shows in it (a menu, a tooltip, a toast, a row added), a Line about it, or a spotlight or highlight on what matters in it, ended with the shot. A region the viewer has already seen, only framed closer, such as the figures of a page just opened or the section a scroll reached, leaves them hunting for the point: spotlight or highlight what they should see, and keep the camera wide when nothing needs pointing at. Dead time counts every shot as chosen, so check each shot yourself.
- **A small change** in a busy page, such as one figure in a table, is hard to see even zoomed in. Spotlight it for its hold with `d.mask(locator, { effect: 'spotlight' })` and `end()` the spotlight when the hold ends ([scenarios.md](scenarios.md), Masks). Keep it showing at least 1.25 s: it eases in over its first `ease` (0.3) seconds and out over its last, so a shorter one barely reaches full light and reads as a flicker. When the viewer must read what it lights, hold it as long as a reveal (Pacing), or for the Line that names it, and keep it outside `d.fastForward`, which shortens it in the Final. The Cursor fades out while a spotlight shows, so pointing at the element first is fine: the light takes over from the Cursor, which comes back where it rests when the spotlight ends. A spotlight does not take the camera: the camera leaves what it was on as it would without the light, so it often heads back wide while the light fades in. To keep it on the light, focus the same region for the spotlight's span: `const shot = await d.focus(locator, { zoom: 2 })` before the `d.mask`, and `shot.end()` with the spotlight's `end()`; a `zoom` keeps the dimmed page around it in view, so the light reads against it.
- **A phrase a Line stresses**, such as a figure or a setting name in a paragraph, is highlighted, as a person would drag-select it while saying it: `d.mask(locator, { effect: 'highlight' })` from when the Line names it, and `end()` it once the Line moves on ([scenarios.md](scenarios.md), Masks). Keep the spotlight for the one or two figures the demo turns on; a highlight leaves the page and the Cursor as they are, so it can mark several phrases in a row without dimming the frame each time. Hold it at least 1.25 s from its start, counting its sweep (0.4 s): a shorter one fades out before the viewer finds the words. On a dark page use `blend: 'screen'`, which lifts the background instead of darkening it.

## Narration

With a voiced Narration ([narration.md](narration.md)), the Lines set the pace: `d.say(id)` holds until its Line ends, so a Line about a reveal is its hold, and a wait after it is needed only for text the viewer must read beyond what the Line says. Write one Line per beat. Start a Line as its beat starts, without awaiting it, so the voice and the action run together, and await it before the reveal:

```js
const line = d.say('send');
await d.type(email, 'ada@example.com');
await d.click(send);
await line;
```

A beat that starts by loading a page, such as `goto`, a click on a link or on the next slide, is the exception: the voice would talk over a loading page while the camera is wide for it. Let the previous Line end, start the load, fast-forward the wait, frame what the Line names, and only then start the Line. The focus waits until the camera has rested wide on the new page and arrived on its box, so it is in place as the voice starts:

```js
await intro;                                                       // the last Line ends before the page changes
await d.click(d.page.getByRole('link', { name: 'Courses' }), { focus: false });   // no zoom on the link
const list = d.page.getByRole('list', { name: 'Courses' });
await d.fastForward(() => list.waitFor());                         // a short load shows no badge
await d.focus(list);                                               // after a moment of the new page, wide
const courses = d.say('courses');
```

With a Narration the camera follows the voice, not only the input the automatic camera follows: frame what each Line names, keep it on what the page plays, and have the picture in place before the voice talks about it.

Inside a Line, move the picture on the words the voice names, with `line.word(text)` ([narration.md](narration.md)) rather than timed waits, which drift from the voice: a Line listing three steps moves the camera as each step is named.

On a page or in a talk the opening still waits about a second before the first Line. A Take for a short-video feed opens on its hook instead: the first Line starts at 0, over the wide page, and the camera heads in on the first thing it names:

```js
const hook = d.say('hook');                                        // at 0, without d.at
await hook.word('invite');
await d.focus(d.page.getByRole('button', { name: 'Invite' }));
await hook;
```

The ending keeps its 2 s after the last Line.

## Example

```js
export const config = { name: 'invite', url: 'http://localhost:3000/team' };

export async function prepare(page) {
  await page.getByRole('button', { name: 'Invite' }).waitFor();   // loaded before Capture starts
}

export async function run(d) {
  const email = d.page.getByLabel('Email'), toast = d.page.getByRole('status');
  await d.at(1.5);                                                   // opening: the page, wide

  // Beat 1: fill the invite.
  await d.click(d.page.getByRole('button', { name: 'Invite' }));
  await d.type(email, 'ada@example.com');
  await d.wait(400);                                                 // see the address before sending

  // Beat 2: send it. The toast shows in the top right, away from the button.
  await d.click(d.page.getByRole('button', { name: 'Send invite' }));
  await toast.waitFor();
  await d.focus(toast, { for: 3.2 });                                // the reveal, not the button: "Invite sent to ada@example.com"
  await d.wait(3200);

  await d.wait(2000);                                                // ending: the Outcome, wide
  return { status: await toast.textContent() };
}
```
