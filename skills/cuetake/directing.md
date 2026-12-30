# Directing a Scenario

A Take is one continuous recording that proves something to a viewer. What they see, and for how long, comes from the order of the Scenario's actions, the waits between them and the automatic camera. The calls themselves are in [scenarios.md](scenarios.md).

The camera's behavior and what `verify` warns of are how CueTake works. The story and the times are what has read well so far: starting points, for you to change when this demo asks for something else.

## Where it will be shown

| Shown | What suits it |
| --- | --- |
| A vertical feed (Douyin, TikTok, Reels, Shorts) | `look: 'vertical'`, or `'vertical-3x4'` for 3:4, a `title` in the Scenario config, and an opening that starts at once |
| A website or YouTube | The default 16:9 styling, with a Start card that names the product and what the demo shows ([styling.md](styling.md)) |
| A README, docs page or landing page, muted on a loop | `loop: {}` in the Scenario config ([takes.md](takes.md)), and a story that reads without a voice |
| Anywhere, to promote the product | A Film ([film.md](film.md)), or a demo with an End card where the flow itself sells it |

## Story

- A Take proves one or more **Outcomes**: each a change the viewer should remember, such as "the invite is sent". A short demo proves one, in 15 to 45 seconds. A longer one proves several in turn, about 20 to 40 seconds each: 2 minutes is 3 to 6 Outcomes. Past about 3 minutes, several Takes hold a viewer better than one.
- Build each Outcome from one to five **beats**. A beat is a few actions in one area of the page that end on a **reveal**, the state that shows they worked. The last reveal shows the Outcome.
- A check of each reveal that throws when it is wrong stops the Take at the step that went wrong, instead of recording the rest of the story on a broken page:

  ```js
  await toast.waitFor();
  const text = await toast.textContent();          // text() on a locator of an App
  if (!text.includes('ada@example.com')) throw new Error(`The invite toast says "${text}"`);
  ```

- What `prepare` loads is not in the video, so the Take can open on the page as the viewer would find it. An action in `run` that serves no Outcome costs the viewer time.
- The camera ends wide, so end on the page that shows the last Outcome.

## Pacing

The Director already pauses like a person around each press and key. Time everything else with `d.wait(ms)`, counted from what just happened, so a slow page pushes later actions back and every hold keeps its length. `d.at(seconds)` suits only the opening: a time already past returns at once, and its hold silently disappears.

| Moment | Rule of thumb |
| --- | --- |
| Opening | `await d.at(1.5)`: about a second of the wide page. For a short-video feed (Douyin, TikTok, Reels, Shorts), `await d.at(0.5)`, or the first Line at 0: the viewer decides in two seconds whether to watch on. |
| Within a beat | Nothing. |
| Before a decisive action (submit, send, run) | `d.wait(400)`, so the viewer sees what is about to be sent. |
| A reveal | Wait for it, then hold 1.5 s plus 0.3 s for each word the viewer must read (0.15 s for each Chinese, Japanese or Korean character). 2 to 3 s is typical. |
| Between beats | The reveal's hold is the gap. |
| Ending | `d.wait(2000)` after the last reveal's hold: the camera heads back wide 1.5 s before the end. |

When a Take feels rushed or slow, change the waits. When the Cursor itself feels wrong, change `director.speed`, which never scales the waits.

## Camera

The camera is automatic and handles most Takes alone. Knowing what it does tells you when to step in.

- **It zooms in on each click, typing and drag**, until the text there reads: about zoom 2 for 16px text in a 16:9 Final, 3.3 under a `vertical` Look. It arrives as the Cursor does, before the press, and stays until the action is seen whole.
- **It stays while actions are near each other**, pans to one nearby, and goes out wide and back in for one far away. So finish each area before moving to the next: going back and forth between two areas is a trip each time.
- **It shows what an action changed** when that is near the action. A far change is shown only when the page announces it: a live region (`aria-live`, `role="status"`, `role="alert"`) or something floating over the page, such as a toast. Give a far result two seconds before the next action.
- **It goes wide** for a scroll, a page change, a `d.switchTo`, and the end of the Take.
- **It eases out for a Dialog** until the whole Dialog shows, and rests on it. A Dialog is a modal `<dialog>`, an `aria-modal` dialog, or a popup window. A menu, listbox or tooltip is not one: it is read together with the click that opened it.
- **The Take keeps the camera's pace itself.** The next action waits until the camera can be on it: after a page change, a Dialog opening, or a click seen whole. The Scenario needs no `d.wait` for the camera.

### Shots

`d.focus` puts the camera on an element or a box for a while. It is a shot, not an action: the rest of the Take keeps following actions.

```js
await d.focus(figure);                         // until something else takes the camera
await d.focus(figure, { for: 3 });             // 3 s, then the camera is free
const shot = await d.focus(figure, { zoom: 2 });   // until shot.end(); zoom 2 keeps the surroundings in view
shot.end();
```

- Without `zoom` it frames the whole box, as close as `maxZoom` allows. A `zoom` below `minZoom` holds the wide shot.
- The camera is already on the box when `d.focus` resolves. Always await it.
- A box is `{ x, y, width, height }` in CSS pixels of the Tab in front, for a region no single element covers.
- The element must be in view: for one that is not, `await d.focus(await d.scroll(locator))`.
- Clicks, typing and drags inside a shot leave the camera where it is.
- A shot grows to hold every spotlight and highlight that overlaps it. A phrase that wraps across the page then leaves the camera nearly wide: highlight a shorter phrase.

### When to step in

| Case | What to do |
| --- | --- |
| A reveal the camera does not see: one shown by CSS alone, one in another frame, a far one the page does not announce, or what a `hover` reveals | `await d.focus(reveal)` |
| A long read | `await d.focus(box, { for: 3 })`, with the length of the read, and mark what to read |
| Something that plays (video, audio) | `const shot = await d.focus(player)` after the click on Play; `shot.end()` when it stops |
| An incidental action: closing a dialog, a tab or sidebar link that only gets you somewhere | Pass `focus: false`, so the camera stays wide |
| Something small, such as a figure in a table or an icon's label | `d.focus(figure)`, with a spotlight or highlight on it |
| A drag framed wrongly | `d.focus` a box around it |
| After a scroll | The camera is wide and stays wide. Focus only to point at something there. Finish talking about a zoomed area before scrolling away from it. |
| After a click that opens a new tab | The new tab fades in under the zoom, showing only part of it. Give the viewer the whole page with a Line or a `d.wait` before the next action. |
| After a page change | The camera rests wide for a moment by itself. Add a Line or a `d.wait` to give the viewer longer. |

### Vertical Finals

Under a `vertical` Look the camera zooms up to 5, inside the window's box, so a view is only 250 to 400 CSS px wide.

- A result beside its button is often read after the click, in a view of its own.
- A paragraph as wide as the page cannot be both whole and readable on a phone. Focus a line or two of it, or say it in the Narration.

### Camera settings

Set these under `camera` in the Scenario config or a Look, or change them in `edit.json` and `render` ([takes.md](takes.md)).

| Setting | Default | Meaning |
| --- | --- | --- |
| `textSize` | 40 | How large text reads when zoomed, in 1080p pixels. |
| `appTextSize` | 13 | Points of text assumed for an App element that gives no font size. |
| `maxZoom`, `minZoom` | 3, 1.2 | The deepest zoom (5 in the `vertical` Looks); below `minZoom` the camera stays wide. |
| `padding` | 36 | CSS px kept around what the camera frames (16 in the `vertical` Looks). |
| `margin` | 48 | CSS px from the view's edge within which an action still reads. |
| `farPan` | 1 | Views away beyond which an action is far, reached through the wide shot. |
| `lead` | 0.6 | Seconds the camera heads in before typing, a key or a shot. |
| `response` | 0.6 | Seconds it stays on an action after it ends; its largest move settles in about 1.5 times this. |
| `rest`, `dialogRest` | 0.3, 0.8 | Seconds it rests wide after a page change, and on a Dialog. |
| `zoomedShare` | 2/3 | The share of the Take it may spend zoomed, where waits allow going wide. |
| `endWide` | 1.5 | Seconds before the end at which it heads back wide. |
| `inWindow` | false | Zoom inside the window's box, so the Background, Title and Subtitles stay as at zoom 1. The `vertical` Looks set it. |

## Cursor

- A Take opens with the Cursor visible; `await d.hideCursor()` before the first wait or action opens it without.
- `d.hideCursor()` leaves the pointer in place, so a tooltip or popover a `d.hover` revealed stays open and nothing covers it. `await d.showCursor()` brings it back.
- At the end it fades out on its own as the camera heads back wide.

## Waiting and emphasis

- **A wait** goes in `d.fastForward`: a page load, a server, an AI response streaming in. A hold on a result stays outside it, so the viewer can read it. Keep the Cursor still inside it, and hide it first if it would cover what the viewer waits for.
- **Dead time** is the Take waiting where the Scenario did not foresee it: a load left outside `d.fastForward`, a `waitFor`, a silence between Lines. The verification report lists it as `deadTime`, each span with its seconds in the Final (`final`) and in the Source (`source`). A `d.wait` or `d.at` is deliberate and never listed, so leave one only where the viewer needs it.
  - Look at each: an animation the viewer should watch may be worth its seconds.
  - To shorten one, add it to `fastForward` in `edit.json` as `{ "start": <source.start>, "end": <source.end>, "rate": 4 }`, or lengthen the fast-forward it touches, since fast-forwards never overlap. Then `render`.
- **A shot points at something.** A `d.focus` shot tells the viewer where to look, so there should be something to see while it lasts: an action, a reveal (a menu, a toast, a row added), a Line about it, or a spotlight or highlight ended with the shot. A region the viewer has already seen, only framed closer, leaves them hunting for the point. Keep the camera wide when nothing needs pointing at.
- **A small change** in a busy page, such as one figure in a table, gets a spotlight for its hold: `d.mask(locator, { effect: 'spotlight' })`, and `end()` when the hold ends.
  - Keep it showing at least 1.25 s, or it reads as a flicker, and `verify` warns. When the viewer must read what it lights, hold it as long as a reveal, or for the Line that names it. Keep it outside `d.fastForward`.
  - The Cursor fades out while it shows, so pointing at the element first is fine.
  - A spotlight does not hold the camera. To keep the camera on the light, focus the same region for its span: `const shot = await d.focus(locator, { zoom: 2 })` before the `d.mask`, and `shot.end()` with the spotlight's `end()`.
- **A phrase a Line stresses**, such as a figure or a setting's name, gets a highlight, as a person would drag-select it while saying it: `d.mask(locator, { effect: 'highlight' })` from when the Line names it.
  - A highlight leaves the page and the Cursor as they are, so it can mark several phrases in a row. Keep the spotlight for the one or two figures the demo turns on.
  - Hold it at least 1.25 s, then `end()` it once the Line moves on, before the camera frames something else: `verify` warns of one left on and cut at the edge of the next view.
  - On a dark page use `blend: 'screen'`.

## Narration

With a voiced Narration ([narration.md](narration.md)) the Lines set the pace. `d.say(id)` holds until its Line ends, so a Line about a reveal is its hold. Write one Line per beat. Start it as the beat starts, without awaiting it, so voice and action run together, and await it before the reveal:

```js
const line = d.say('send');
await d.type(email, 'ada@example.com');
await d.click(send);
await line;
```

A beat that starts by loading a page is the exception: the voice would talk over a loading page. Let the previous Line end, load, frame what the Line names, and only then start the Line:

```js
await intro;                                                       // the last Line ends before the page changes
await d.click(d.page.getByRole('link', { name: 'Courses' }), { focus: false });
const list = d.page.getByRole('list', { name: 'Courses' });
await d.fastForward(() => list.waitFor());
await d.focus(list);                                               // in place before the voice starts
const courses = d.say('courses');
```

With a Narration the camera follows the voice: frame what each Line names, and have the picture in place before the voice talks about it. Inside a Line, move the picture on the words the voice names with `line.word(text)`, not timed waits, which drift from the voice.

- **Every move lands and rests.** The words a Line moves the camera on are at least about 1.5 s apart: the camera needs up to 0.9 s to get there, and the viewer about 1.2 s to settle and take it in. Where the voice names things faster, frame them in one shot and highlight each as it is named. `verify` warns of each shot the camera rested on for less than 1.17 s.
- **Keep an even beat.** Spread the moves over the Line, on the words that name what to look at. A burst of quick moves reads as jitter.
- **A far move takes longer.** A shot more than a view away is reached through the wide shot, about 1.5 s. Give it that much more time, or frame what the viewer compares in one shot, at a lower `zoom` if needed.
- **Give each page change its time.** Every page change steps back wide and comes in again. Say everything a page shows while it is on screen, rather than leaving and coming back for each point.

A Take for a short-video feed opens on its hook: the first Line starts at 0, over the wide page, and the camera heads in on the first thing it names. Anywhere else the opening waits about a second before the first Line. The ending keeps its 2 s after the last Line.

```js
const hook = d.say('hook');                                        // at 0, without d.at
await hook.word('invite');
await d.focus(d.page.getByRole('button', { name: 'Invite' }));
await hook;
```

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

  // Beat 2: send it. The toast is far from the button, and announced: the camera shows it after the click.
  await d.click(d.page.getByRole('button', { name: 'Send invite' }));
  await toast.waitFor();
  await d.wait(3200);                                                // the reveal's hold: "Invite sent to ada@example.com"

  await d.wait(2000);                                                // ending: the Outcome, wide
  return { status: await toast.textContent() };
}
```
