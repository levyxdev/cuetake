# Scenario API

A scenario is trusted JavaScript exporting `config`, optional `prepare(page)`, and `run(director)`. Do not execute scenario modules from an untrusted source.

```js
export const config = {
  name: 'product-editor',
  url: 'http://localhost:3000/editor',
  viewport: { width: 1440, height: 900 },
  capture: { fps: 60, resolutionScale: 2 },
  director: { speed: 1, seed: 1 },
  // The Look it records with, when record is given no --look: a saved name, or a .json file beside this one.
  look: 'vertical',
  // The Title above the window: a little HTML, shown by a Look that styles it, such as vertical.
  title: 'Record demos with <b>CueTake</b>',
  // Styling seeds the first Edit; see styling.md. File paths are relative to this file.
  output: { width: 3840, height: 2160, quality: 22 },
  frame: { padding: 0.03, chrome: { draw: 'browser' }, background: [{ shader: 'fluted' }] },
  camera: {
    maxZoom: 3,
    minZoom: 1.2,
    textSize: 40,
    appTextSize: 13,
    padding: 36,
    margin: 48,
    lead: 0.6,
    farPan: 1,
    response: 0.6,
    rest: 0.3,
    dialogRest: 0.8,
    zoomedShare: 2 / 3,
    endWide: 1.5,
  },
};

export async function prepare(page) {
  // Runs before capture. Load a free example, wait for assets, open the editor.
  await page.getByRole('button', { name: 'Use example' }).click();
}

export async function run(d) {
  await d.at(1.5);
  await d.click(d.page.getByRole('button', { name: 'Preview' }));
  await d.wait(3000); // hold the result; see directing.md
  return { previewOpened: true }; // Prefer evidence checked against the real UI.
}
```

Only `name` and `url` are required in config; a Scenario of a desktop App names `app` instead of `url` (see Apps below). Other fields use the shown defaults, except that the `viewport` defaults to the one its Look names, if any, and an App's Desktop is decided at Capture (see Apps below). `director.speed` scales how fast the Director moves, pauses and types (`1.25` is a quarter faster); `director.seed` picks another, equally human way to move. `look` names the Look the Scenario records with, so it records the same way each time: a Scenario written for `vertical`, whose focus boxes assume its 1280×960 viewport, names `look: 'vertical'`. `record --look` replaces it for one Take, and `record` stops when the Look named is in no Home and comes with no CueTake; it reports the Look it used under `look`. Capture FPS accepts 30 or 60. Resolution scale accepts 1 to 3: how many device pixels Capture draws for each CSS pixel, so text the camera zooms in on stays sharp, as does an image the page shows smaller than its own size. Left unset, it is 2, or 1 when `doctor` finds Chromium drawing without a GPU, which `record` reports under `capture`. 3 keeps text sharper when a `vertical` Look zooms in to 5, but the browser may not record a page that moves all over, such as a scroll or a full-page animation, that large at 60 frames a second (on an Apple M4 it kept about 35): choose it for a page that mostly holds still. At 3, `record` warns only where the Source kept fewer than 30 frames a second while the page changed. When `record` warns that the browser or its encoder fell behind, lower the scale a step. Widths and heights must be even. `title` names the Title, the demo's name shown above the window throughout the Take, as a little HTML that marks the words to style apart, such as `<b>` or `<span class="accent">`; `record` copies it into the Edit's `title.html`, where it can be changed and rendered again, and a Look that styles it shows it ([styling.md](styling.md)). The default styling shows none, so the same Take renders as a 16:9 Final without it. `loop` asks for a Loop beside the Final, for a README or a page that autoplays it, and seeds the Edit's `loop` ([takes.md](takes.md)). Capture records what each Tab, or the Apps, play aloud, their Sound, but the Final plays it only where the Scenario unmutes it (see Sound below); a voiced Narration is added with `record --narration` ([narration.md](narration.md)).

`run` may navigate, submit forms and reload: one Take records through each, and the Timeline notes each navigation of a Tab's page as a `navigate` event, from its request until the page has loaded. Which navigations change the page, how the camera steps back and rests wide for each, and how the Take holds the next action for it, is in [directing.md](directing.md), A page change. Login still happens in `prepare`, before capture. Capture runs headless; pass `--headed` to `record` to watch it. A Cloudflare check on any page makes Capture record headed past it, once the user passes it ([SKILL.md](SKILL.md), Human check). Headless Chromium renders the generic `monospace` family as Courier rather than Menlo, so record with `--headed` when a page relies on it. Capture is variable frame rate: static scenes reduce cadence and moving scenes can drop frames, so report the observed stats in `capture.json`, not a promise of 60 independent page frames each second.

`prepare` may answer requests with `page.route`, as `examples/showcase.mjs` does, but Chromium takes each body `route.fulfill` answers with in one message of at most 100 MiB, and base64 makes it a third larger: a body over about 74 MiB, such as a large video, drops the browser's connection and fails the Take. Let such a request reach its own server, or serve the file from a local server.

## Director

In a Take of a page, `director.seed` picks where the Cursor rests on the right side of the viewport, near mid-height. The first move starts there. If you hide the Cursor at the start, `await d.showCursor()` fades it in at that same spot.

| API | Behavior |
| --- | --- |
| `page` | The Tab in front, an isolated Playwright page; use its locators and assertions. A locator inside an iframe, such as `d.page.frameLocator('iframe[name=checkout]').getByLabel('Card number')`, works with every action, cross-origin and nested frames included. |
| `at(seconds)` | Hold until a time relative to the capture start. Past times return immediately. |
| `wait(ms)` | Hold the current state. Its Hold, as `at`'s, is deliberate, so it is never listed as Dead time ([directing.md](directing.md), Waiting and emphasis). |
| `move(x, y, durationMs?)` | Move along a slight arc using viewport CSS coordinates. `0` jumps there. The camera shows where the Cursor comes to rest, moving with it when that is near the view's edge or outside ([directing.md](directing.md), Camera). |
| `hover(locator, { duration, focus })` | Move onto a visible locator and rest there without pressing, so the page shows its hover state. The camera shows where it rests, as for `move`, but not what it reveals; use `focus` to frame that. |
| `click(locator, { duration, button, focus })` | Move to a visible locator, pause, press near its center for about a tenth of a second, release, and wait until the Cursor has sprung back. The move takes a person's time, or as long as the camera's move for the click when that takes longer, so both come to rest before the press; `duration` (ms) sets the move instead. It returns without waiting for a page the click loads, so `d.fastForward(() => heading.waitFor())` after it covers the whole load; the next action the camera follows waits for the load itself, but an action with `focus: false` or a read of `d.page` may still find the old page. A CSS selector also works. `button: 'right'` opens the page's context menu. |
| `press(keys, { name, focus })` | Pause, press a key or combination on whatever has focus, such as `'Meta+K'`, `'ControlOrMeta+Z'` or `'Escape'`, hold it for a moment, pause. The Final shows it as keycaps (see below), with `name`, such as `'Search'`, after them when given. |
| `type(locator, text, { msPerChar=70, replace, focus })` | Click a field, then type with uneven per-character delays averaging `msPerChar`, longer after a word. A field that already has focus, such as a search a Shortcut just opened or the field the last `type` typed in, is not clicked: it types where the caret is, without moving the pointer, so it also works while the Cursor is hidden. It types after what a clicked field holds; `replace: true` first selects it with Select All, so the new text types over it and the field never shows empty, as when searching again in the same box. With `''`, it empties the field, and on a target that is not a text field it fails the Take. |
| `drag({x,y}, {x,y}, { duration, focus })` | Move to the start, at a person's pace or as long as the camera's move for the drag when that takes longer, press, move more slowly than an empty-handed move, then release and wait until the Cursor has sprung back. `duration` (ms) times the move while the button is held. The camera frames what it grabbed and where it landed ([directing.md](directing.md), Camera). |
| `scroll(locator, { block='start', inline='nearest', duration, within })` | Scroll until the element shows where `block` (vertically) and `inline` (sideways) put it in the container that scrolls it, named as `scrollIntoView` names them: `'start'`, `'center'`, `'end'` or `'nearest'`; `start` and `end` leave a tenth of the view at the edge. It turns the wheel a little each frame, the page first, then each container inside it, diagonally where one scrolls both ways, with the cursor over what it scrolls. Returns the element's box on the page, or in Desktop points in an App. In an App, `within` names the container to search when the element is not in the tree yet; a page refuses it. See Scrolling below. |
| `focus(locator \| {x,y,width,height}, { at, for, zoom })` | Put the camera on a visible locator's box, or on a box in CSS pixels of the Tab in front (Desktop points for an App), at `at` seconds, the current time by default; a bare number is `at`. It frames the whole box, up to `maxZoom`, or holds `zoom` to keep what is around it in view: at most `maxZoom`, and below `minZoom` the wide shot. The camera is already on it then, stays `for` seconds, or until `end()` is called on the shot it resolves to, and leaves at once. With neither, it stays until something else takes the camera. Await it: without `at`, after a page change it resolves once the camera can be on the box ([directing.md](directing.md), A page change). A locator is measured, through any iframes, in the Tab in front as `focus` resolves; one of a Tab behind fails (see Tabs below), and one outside the page's view fails, naming `d.scroll`: `await d.focus(await d.scroll(locator))` frames it once the page has stopped, for a shot that points at something there ([directing.md](directing.md), Waiting and emphasis). Pass a box for a region no element covers, such as one around two elements; an App's elements are framed by their frame in Desktop points. See [directing.md](directing.md), Camera. |
| `say(id, text?)` | Start a Narration Line. With `--narration` it waits until the Line's audio ends; without, `text` is required and it does not wait. Its `word(text)` waits until the voice reaches that text of the Line. See [narration.md](narration.md). |
| `fastForward(wait, { rate=4, badge })` | Run `wait`, a function that waits on the page, such as `() => reply.waitFor()`, and return its result; the Final plays that span `rate` times faster. `badge: true` or `false` shows or hides the fast-forward badge whatever the span's length (see below). |
| `mask(locator, { effect='blur', text, ... })` | Mask every element the locator matches, in any Tab, from now until the returned `end()` is called or the Take ends; with `text`, only the passage that matches inside each. `effect` is `'blur'`, `'cover'`, `'spotlight'` or `'highlight'`. See Masks below. |
| `hideCursor()` | Fade the Cursor out of the Final from now until `showCursor()`, or to the end. Called before the Scenario first waits or acts, it hides the Cursor from the Take's first frame, with no fade, so the Take opens without it. While it is hidden, an action that moves the pointer (`move`, `hover`, `click`, `type` into a field without focus, `drag`, `scroll`, and `switchTo` a tab of the window or a window of an App) fails the Take; `press` still works. When to hide it is in [directing.md](directing.md). |
| `showCursor()` | Fade the Cursor back in where it rests. |
| `unmute()` | Let the viewer hear the Sound of every Tab, or of the Take's Apps, from now until `mute()`, or to the end. See Sound below. |
| `mute()` | Stop the viewer hearing the Sound. |
| `switchTo(page)` | Bring a Tab back in front, such as the first page after a new tab opened over it: the Cursor presses its tab in the strip. See Tabs below. In a Take of several Apps, bring a window in front; see Apps below. |
| `time()` | Seconds elapsed since capture started. |

The Director moves like a person. A move takes longer the farther and smaller its target is (Fitts's law), starts quickly and settles slowly, and at the default speed stays under about 2000 CSS px/s; it pauses briefly before pressing and after releasing, and holds a click's button for a moment, so the Cursor's press shows. A `duration` fixes one move's length in ms and `msPerChar` one field's typing pace; the arc, pauses and uneven typing stay. The same Scenario and `seed` move the same way on every recording. Changing any of this needs a new recording.

A scroll takes longer the farther it goes, quickly at first and settling long, about 0.8 s for 600 CSS px (Desktop points in an App) and 2 s for 6000, never faster than 3000 CSS px/s on average; `duration` fixes the first container's in ms.

Every move starts where the Cursor is, which in a Take of a page is that rest spot until the first move, so `run` needs no move to place it. `d.move(x, y, 0)` jumps the Cursor, and the viewer sees it jump.

Capture records each Shortcut, a key pressed outside a text field, or in one with Control, Alt or Meta held, or Enter in a field of one line (submitting it) or Escape in any, whether it came from `press`, from a new line `type` typed, or from Playwright input directly, and the Final shows its keycaps for a moment, outside the camera, with platform symbols (`⌃ ⌥ ⇧ ⌘`) and its `name`, if `press` gave one. Typing into a field shows nothing extra, since the page shows it: Tab, and Enter in a field of many lines, are typing, nor does the Select All of `type`'s `replace`; the typed text never reaches the Timeline. A Shortcut is shown as pressed, so press `Meta` for a macOS demo; `ControlOrMeta` presses the one the recording platform uses. The Shortcuts are copied into `edit.json`, where one can be relabeled, named (`name`), hidden (`"show": false`) or removed without recording again; a key pressed alone, such as `Escape`, shows unless the Edit's `keycaps.singleKeys` is `false`, and `"show": true` shows one even then ([styling.md](styling.md)). A Shortcut draws no zoom: the camera follows what it opened from the next action, such as `type` into the search it opened.

Click a control the viewer can see, such as a palette's item or a Save button, rather than pressing its key: the Cursor then shows what caused the change. Press keys only when nothing on screen does it, or when the keys are what the demo teaches.

Capture records the cursor shape the page asks for (a hand over links, an I-beam over text, whatever a canvas app sets), and Render draws the Cursor in that shape; the page's own cursor never appears in the Source.

The camera follows the clicks, typing and drags the page observed, in any frame, and shows what they changed; how it moves, and when to steer it with `focus`, is in [directing.md](directing.md), Camera.

`fastForward` eases into and out of the faster speed inside the span; the page, the Cursor and click effects speed up with it, while the camera, keycaps and Subtitles keep their pace. The Edit's `fastForwardBadge` shows viewers that the Final fast-forwards ([styling.md](styling.md)) on a span long enough in the Final to read it ([styling.md](styling.md)), or one with `badge: true`, and never on one with `badge: false`. A Line cannot play faster, so `say` inside `fastForward` fails the Take: say it before the wait. Sound has the same limit; see Sound below. Each span is copied into `edit.json` as `fastForward: [{ "start": 3.2, "end": 9.8, "rate": 4 }]` (Source seconds, with `"badge"` when the span names one), where it can be retimed or removed, or a span added, without recording again. What to fast-forward is in [directing.md](directing.md).

Each span `hideCursor` starts is copied into `edit.json` as `cursorHidden: [{ "start": 12.3, "end": 15 }]` (Source seconds; without `end` it lasts to the end of the Take), where it can be retimed or removed, or a span added, without recording again. The Cursor fades out over 0.3 s of the Final after a span starts and back in over 0.3 s before it ends; a span that starts at 0 has no fade-out, so the Cursor is gone from the first frame, a Start card's included.

## Sound

Capture records the Sound of every Tab into its Source, unprocessed and on the Source's clock; while a Tab is captured, the computer's speakers stay quiet. A Take of Apps records their Sound into the Desktop's Source the same way, with the speakers quiet too: what each App plays, and what the processes working for it play, such as a web view inside it or an Electron App's helpers, even one that starts only when the App first plays. It leaves out everything else: other apps, the user's music and notifications, the microphone, and Sound an App asks a service every app shares to play, such as text spoken by macOS's speech synthesis. It needs macOS 14.2 or later and no grant beyond Screen Recording; on an older macOS the Take records the picture alone, `record` says so, and `unmute()` fails the Take. Apart from click sounds ([styling.md](styling.md)), the Final stays silent except where the Scenario lets the viewer hear the Sound, from `d.unmute()` to `d.mute()`, or to the end of the Take when it never mutes, such as a demo that clicks Play on a product that speaks:

```js
await d.click(d.page.getByRole('button', { name: 'Play' }));
const lesson = await d.focus(d.page.locator('video'));   // the camera stays on what plays
d.unmute();
await d.page.getByText('Lesson complete').waitFor();
d.mute();
lesson.end();
```

One span is open at a time: `unmute()` while Sound is heard, or `mute()` while it is not, fails the Take. A span mixes the Sound of every open Tab, the one behind a popup included, or of every App of the Take. Sound the page starts in answer to the Scenario's clicks, key presses and evaluates is recorded; a page that plays on load, before any of them, keeps the autoplay rules a real visitor's browser applies, and may stay silent.

Sound is heard only between Lines and outside fast-forwards: speech over speech is hard to follow, and Sound cannot play faster with the picture. So `say` or `fastForward` while Sound is heard, and `unmute()` inside `fastForward`, fail the Take; call `mute()` before the Line or the wait. With `--narration`, `unmute()` while a Line's audio still plays, as after a `say` that was not awaited, fails the Take, naming the Line; await the `say` first. Without a Narration a Line has no length yet, so Render refuses the span instead, once the Line is voiced.

Each span is copied into `edit.json` as `sound: { "volume": 1, "heard": [{ "start": 4.2, "end": 9.6 }] }` (Source seconds; without `end` it lasts to the end of the Take). Capture records Sound for the whole Take, heard or not, so a span can be retimed, removed or added there and rendered without recording again. Render and `verify` refuse a span that starts before the Take or at or after its end, ends before it starts, overlaps another span, or breaks the rule above, measuring each Line in the Final as long as its audio; the error names the span and the seconds involved. A Take whose Sources have no Sound refuses every span: one recorded before CueTake recorded Sound, one where the browser gave Capture no audio track, or a Take of Apps recorded on a macOS older than 14.2, which `capture.json` notes as `"audio": null`. Record it again. A Take of Apps whose Sound could not be recorded, as when macOS denied it or Core Audio failed, holds silence instead, which `verify` warns about as a nearly silent span; `record` and `capture.json` (`audioError`) also name a Core Audio failure.

`volume` scales the Sound, 1 as the page or App played it. In a Take with Lines, `verify` warns how many dB louder or quieter than them the heard Sound is, and which `volume` would match. It also warns about a span that is nearly silent in the Final, as when its Sound was blocked or never started, and when it could not measure the Sound at all. None of these warnings fails the Take. Each span fades in and out over 50 ms, and `render.json` lists the spans in Final seconds under `sound`.

## Scrolling

Scroll to the element the viewer should see, never by a distance: the page's or App's layout decides how far that is. Pages and Apps scroll alike; what scrolls the element, the page itself or a list, pane or document inside it, is its container.

```js
const install = d.page.getByRole('heading', { name: 'Installation' });
await d.scroll(install);
const marked = await d.mask(install, { effect: 'highlight' });   // the heading, marked once the page has stopped
await d.wait(1500);
marked.end();
await d.scroll(d.page.getByRole('cell', { name: 'Total' }), { block: 'center', inline: 'nearest' });
await d.scroll(d.app('System Settings').getByRole('text', { name: 'Privacy & Security' }));   // in an App, a row below the fold of a sidebar
```

- The cursor is over what the wheel scrolls, as a person's hand is. Resting over the container already, where a wheel reaches it, it stays put; resting outside what shows of it, or where a wheel would scroll something else, it first glides to the middle of what shows, or the spot nearest the middle that a wheel reaches.
- An element already where it was asked to be scrolls nothing. A container that cannot go farther stops at its end, and the call returns normally.
- In an App, `d.scroll` scrolls straight to an element in the App's Accessibility tree, as `cuetake tree` lists it, through the containers that hold it. Many Apps expose only the rows that show, or list every row without a place, so an element below the fold may not be in the tree yet. Some list it with a frame of no size, as System Settings does for the buttons in its sidebar's rows below the fold: `d.scroll` scrolls straight to the innermost element holding it that has a frame, such as its row, then lands the element once it shows. An App built on Chromium, as an Electron App is, lists what its page has built beyond the view flat against the view's edge, with no height, and names no container: `d.scroll` takes whatever holds a text that lies beyond its edge for a container that scrolls vertically, as `cuetake tree` then lists it, and scrolls straight to where the element's text lies, or the text nearest it. It finds none that scrolls only sideways there. Otherwise `d.scroll` finds the element as a person would. Where its list or table numbers its rows, the row's index against those that show gives the direction and about the distance. A passage of a long document the App has not laid out yet lies, by its place in the document's whole text against the part that shows, about as far up or down as that part's lines suggest: `d.scroll` turns there, then lands it where `block` says. Otherwise it searches the container `within` names, or else the window's only container that scrolls vertically: 80% of its view at a time, pausing to look after each turn, down to its end, then up to its start. Once the element shows, it scrolls straight to it. However many turns it takes, it is one scroll in the Timeline. `record` reports each scroll that searched, with its span in Source seconds, under `app.searched`. If the search looks aimless, add a `d.scroll` to an element near it first.
- A search fails the Take when it finds nothing down to the end and back up to the start, naming the container and what it scrolled from and to: the element may not show yet, so wait for it with `waitFor`, or open what holds it first. It also fails when the window has several containers that scroll vertically and no `within` says which to search, listing each container's place, size and the locator `within` takes for it.
- `within` names the container to search, such as System Settings' sidebar rather than its pane: `d.scroll(d.page.getByText('Privacy & Security', { exact: true }), { within: d.page.getByRole('tree', { name: 'Sidebar' }) })`. Its locator matches the container itself, or one element inside it, when the container is the innermost one holding that element. Copy it from `cuetake tree` or from the error. `d.scroll` looks at `within` only when it must search, so an element already in the tree scrolls straight to it.
- After each turn of the wheel the Director looks again: in an App, once two reads of its frames in a row agree, since some Apps report stale frames for a moment after a scroll. A container already scrolled gets one short second scroll to correct the element, only when it is off by more than 4 CSS px (Desktop points in an App), as when images load above it on a page, or an App scrolls a little less than the wheel turned.
- A scroll fails the Take when the wheel moves nothing, naming where it turned: the page or App takes the wheel itself, or something lies over the container. It also fails when no part of a container the wheel would reach shows; in an App, when another App's window covers it, the error names that App, as a click's does: arrange the windows in `prepare`. On a page it also fails when the element still is not in view at the end. Every error starts with the call and the Source second the scroll started at; on a page, when the element ends out of view, it also gives the element's box at the start and the end and what each container scrolled from and to, and says when the page's layout moved the element or the page moved its own scroll position during the scroll.
- Scroll once the page or App has settled. A list still filtering after typing, or content added above the view (which Chromium's scroll anchoring answers by moving the scroll position), moves the element while the wheel turns: wait for the result first, such as `await results.first().waitFor()`.
- On a page, an element inside an iframe scrolls only within the iframe's own document; scroll to the iframe first with `d.scroll(d.page.locator('iframe'))`.
- Each scroll is recorded in the Timeline as a `scroll` event and copied into `edit.json` as `camera.scrolls: [{ "start": 8.1, "end": 9.9 }]` (Source seconds): the camera is back wide `response` before a scroll starts and stays wide until it ends ([directing.md](directing.md), Camera). Remove a span there to keep a zoom through that scroll. Wheel input sent through Playwright directly is not recorded, and the camera ignores it.

## Masks

Takes often start from an Auth profile signed in to a real account, so real emails, names, amounts or keys can end up on camera. Mask them in the Scenario, before the Director first waits or acts:

```js
export async function run(d) {
  await d.mask(d.page.getByTestId('account-email'));                        // blur, the whole Take
  await d.mask(d.page.locator('.api-key'), { effect: 'cover', color: '#18181b' });
  await d.at(1);
  // ...
  const result = await d.mask(d.page.getByRole('row', { name: 'Paid' }), { effect: 'spotlight' });
  await d.wait(3000);
  result.end();                                                            // the spotlight ends here
  const total = await d.mask(d.page.getByTestId('total'), { effect: 'highlight' });
  await d.wait(2000);                                                      // hold it at least 1.25 s
  total.end();
  const fps = await d.mask(d.page.locator('.specs'), { effect: 'highlight', text: '144 FPS' });
  await d.wait(2000);
  fps.end();
}
```

- `blur` blurs the region past reading (`blur`, 16 CSS px by default, at least 8); `cover` fills it with `color` (black by default); `spotlight` dims the rest of the frame by `dim` (0.6), the light falling off over `feather` (16 CSS px) across the region's edge, the boxes it lights melting into one region where they come within half of `join` (48 CSS px) of each other, easing in and out over `ease` Final seconds (0.3). Each takes `padding` around the element (4 CSS px, 8 for a spotlight) and a corner `radius`.
- `highlight` tints the region as a selection a hand just made. Its band sweeps in from left to right over `sweep` Final seconds (0.4), with no fade-in, and fades out over `ease` (0.3) before its end, or over half its span when that is shorter, so even a brief one shows; one ended before its sweep finishes fades from where the sweep reached. `blend: 'multiply'` (the default) multiplies the page by `color`, for light pages; `blend: 'screen'` screens it, for dark ones; either way the text under the band keeps its color. Without `color` (`'#rrggbb'`) the band is a light selection blue, `#b3d7ff`, to multiply, and a dark one, `#264f78`, to screen. It hugs the words, with `padding` 2 and `radius` 2 CSS px, and has no `opacity`: how strong the tint is lies in `color`. Several boxes, such as every element a locator matches or every match of a passage, sweep together; the lines of one match sweep one after another (see `text` below); overlapping bands tint once.
- `text` masks only a passage inside each element the locator matches, with any effect: `d.mask(d.page.locator('.specs'), { effect: 'highlight', text: '144 FPS' })` marks the words, and `d.mask(d.page.getByText('Signed in as'), { text: /\S+@\S+/ })` blurs only the email in the sentence. A string matches in the same case on a page and in any case in an App, as `getByText` does there; a RegExp matches as written. Either is matched against the element's text as it reads: across inline elements, such as `<b>144</b> FPS`, with runs of spaces and line breaks as one space and a space between blocks. Every match in every element counts. A passage gets one box per line it covers, so a phrase that wraps is marked on each line, and a highlight sweeps those lines one after another in reading order as one drag, each line taking its width's share of `sweep`. A passage is followed as its element is, found again when the page replaces the element, and masks nothing until the page shows it. In a Take of Apps, `text` masks what `getByText` finds inside the locator (see Apps below).
- `d.mask` refuses, at the call, a parameter its effect does not take (such as `opacity`, or `dim` for a highlight), a `color` that is not `'#rrggbb'`, a `blend` other than `'multiply'` or `'screen'`, or a size or time that is not a number.
- Capture records each element's box as it moves, so the Mask stays on it as the page scrolls, the layout changes or the element is replaced, and inside iframes. A locator matching several elements masks all of them; one that matches nothing masks nothing until it does.
- A blur or cover made before the Director first waits or acts covers the Take from its first frame. A spotlight or highlight, and any Mask made later, starts when it is made, so make it before the step that shows the private data, such as a paste, a click that opens it or a scroll to it: the locator or `text` need not match yet, and the Mask starts on the first frame that shows it. Verification warns of a blur or cover made when its element already showed.
- Render puts each Mask where the Source's frames themselves show its element, so it stays the element's size and on it as it moves, though the page or App reports a move a little before or after showing it, or only a scroll's ends. It is put on that element alone, not on rows or copies that look like it: to mask each copy, let the locator or `text` match them all. An element that changes as it moves, such as a field typed into as it scrolls, cannot be followed: Render refuses a blur or cover there rather than cover more than the element, naming the Mask and the span. Let the element hold still while it changes, such as typing before or after the scroll, and record again. A Mask is a last guard: where a real secret must not show at all, sign in to an account with demo data.
- Masks sit on the page under the camera, so they stay on their element as the camera zooms and pans. A spotlight dims every window, popups included, their chrome and the Background, but not click effects, keycaps or Subtitles. The Cursor fades out as a spotlight fades in and back as it ends. Spotlights showing together dim the rest once, and the elements they light melt into one region where they sit close, such as a tooltip and the button that opened it, lit with `button.or(tooltip)`; elements further apart, or with `join: 0`, light alone. A highlight is part of the page: it touches nothing outside it, fades with its Tab, is drawn over a blur or cover without showing what they hide, and leaves the Cursor as it is.

Each Mask is copied into `edit.json` as `masks: [{ "effect": "blur", "element": 0, "start": 0 }]` (Source seconds; without `end` it lasts to the end of the Take), where its span or parameters can be changed or it can be removed without recording again. `element` is one of `timeline.json`'s `elements`, which names its locator and any passage (`text`, a RegExp as `{ "regexp", "flags" }`); changing the passage means recording again. To mask or highlight what the Scenario did not, add a fixed box in the Tab's CSS pixels and render again:

```json
"masks": [
  { "effect": "cover", "box": { "x": 1100, "y": 16, "width": 220, "height": 36 }, "start": 2.5, "end": 9, "tab": 0 },
  { "effect": "highlight", "box": { "x": 320, "y": 240, "width": 180, "height": 22 }, "start": 4, "end": 6, "blend": "screen" }
]
```

Check with `preview --at` that nothing private shows before rendering: Previews draw Masks as the Final does. Render refuses a Mask it cannot draw, naming it, and verification warns when a Mask's element, or its passage, never showed during its span, already showed before a blur or cover began, or showed under a spotlight or highlight for less than 1.25 s of the Final. `render.json` lists each Mask with the first and last frame it was drawn on, and `alreadyShown` where its element showed as it began.

## Tabs

Capture follows every page the demo opens, from a link with `target="_blank"`, `window.open`, or an iframe, such as an OAuth or payment popup, and records each as a Tab with its own Source. Pages a Scenario opens with `context.newPage()` are not followed. Get the new page with Playwright's idiom, before the click that opens it:

```js
const opened = d.page.waitForEvent('popup');
await d.click(d.page.getByRole('link', { name: 'Open docs' }));
const docs = await opened;   // now in front: d.page is docs
await d.click(docs.getByRole('button', { name: 'Copy' }));
```

Which Tab is in front follows the browser: a new Tab comes in front when it opens, and when it closes, the Tab that opened it comes back. Bring back any other open Tab with `d.switchTo(page)`; keep a reference to the first page (`const app = d.page` at the start of `run`) to return to it. Every action works on the Tab in front, and an action on a locator of a Tab behind fails and names `d.switchTo`, since a person can't click a tab they can't see. A click that makes a popup close itself is fine. There is no call to close a Tab: a Tab the page closes itself, such as a popup after Authorize, goes as it closes.

`d.focus` frames the Tab in front: a box is taken in that Tab's CSS pixels, and a locator of a Tab behind fails, as an action's does. A popup that closes itself after a click stays in front until it has closed, so wait for that before focusing the Tab behind:

```js
const closed = popup.waitForEvent('close');
await d.click(popup.getByRole('button', { name: 'Authorize' }));   // the popup closes itself
await closed;                                                        // the first page is in front again
await d.focus(app.getByRole('heading', { name: 'Connected' }));
```

A shot, like any camera target, ends when its Tab closes or stops showing, as a shot on the old page ends at a page change.

In the Final, a Tab the size of the viewport replaces the page in the same window, with a cut by default, under whatever the camera framed, such as the click that opened it, which the camera leaves once the window shows the new tab whole ([directing.md](directing.md), A Tab switch). Any other Tab is a popup window over the Tab that opened it, which keeps playing behind it. A popup is a Dialog: once the click that opened it is seen whole, the camera eases out until the whole window, its chrome included, shows, rests there, and heads back wide when it closes ([directing.md](directing.md), A Dialog). The Cursor stays one pointer across Tabs, where it was on the window. Each Tab's input is in its own CSS pixels in `timeline.json`, and each event names its `tab`.

A Take that ever opens a new tab, one the size of the viewport, draws a strip of tabs in the window's bar from its first frame, in place of the address field, holding the first tab alone until the next opens, so the bar keeps its height (ADR 0018). Each tab shows its favicon and its page's title, or its address while the page has none, centered, the tab the window shows lit as the address field was, as they were at each moment; a tab appears as it opens and leaves as it closes. A Take with only popup windows, or one Tab, draws no strip. `d.switchTo` to a tab of the window then plays as a person's switch: the camera goes wide, as before a scroll, the Cursor glides to that tab in the strip and presses it, with the press, click effect and click sound of a click, and the window shows the tab as the button comes up. The Director spends that time, so the pacing holds; `timeline.json` notes it as a `switch` event, `{ t, press, end, tab, to, x, y }`: the glide from `t` toward where the built-in chrome draws the tab (`x`, `y` in Tab `tab`'s CSS pixels, above the page), the press from `press` to `end`, bringing in Tab `to`. Render moves the glide onto where the Edit's chrome draws the tab ([styling.md](styling.md)). `d.switchTo` to a popup window brings it in front at once, and to the Tab in front does nothing. Like any move of the pointer, a switch to a tab fails while the Cursor is hidden. The Timeline notes each Tab's title and favicon as `tabTitle` events, `{ t, tab, title, favicon }`, `favicon` an index into its `favicons`, data URLs read from the page, or null.

Use actual locators for clicks. Canvas drags often require coordinates; derive or validate them for the configured viewport. Keep setup outside capture and assert meaningful application changes. An exception marks the take failed and closes the isolated browser; the first line of its message, printed by `record` and kept in the Take's `project.json` as `error`, ends with the line of the scenario it came from, such as `(at demo.mjs:42)`.

## Apps

On macOS a Scenario can record a desktop App instead of a page. CueTake starts the App on the sharpest display and records its Desktop, the region of the screen the Final shows. The Desktop is the screen's usable area, without the menu bar and the Dock, as the App runs full screen: CueTake makes the first window fill it. A Look that names a `viewport`, such as `vertical`'s 1280×960, sets the Desktop instead, as it sets a page's viewport: a region that size in points at the center of the usable area, or, on a screen too small for it, the largest size with the same proportions that fits, such as 1200×900 on a 13-inch MacBook Air. When the first window cannot grow to fill the Desktop, as Calculator's fixed-size window cannot, the Desktop shrinks to the window, so the Final frames the App and not a corner of the screen. A `viewport` in the config wins over both, a region that size in points at the center of the usable area, which it must fit, or `record` stops; name one only when the App needs that size. `timeline.json` holds the Desktop's size the Take ended up with as its `viewport`. CueTake records only the App's own windows there: menus, pop-up lists, sheets and second windows included, with nothing else on the screen and without the pointer. The Final draws each window over the Background with its own corners and shadow.

```js
export const config = {
  name: 'notes-demo',
  // A bundle id or a .app path; args are the App's command line. These two, which any Cocoa App takes for
  // one launch only, open an untitled document rather than the Open panel and restore no earlier windows.
  app: { path: 'com.apple.TextEdit', args: ['-NSShowAppCentricOpenPanelInsteadOfUntitledFile', 'NO', '-ApplePersistenceIgnoreState', 'YES'] },
  // No viewport: the Desktop is the Look's viewport, or the screen's usable area, which the window fills.
};

// Optional: the App's first window, before Capture starts. Only locators work here.
export async function prepare(page) {
  await page.getByRole('textbox').waitFor();
}

export async function run(d) {
  const body = d.page.getByRole('textbox'), bold = d.page.getByRole('checkbox', { name: 'bold' });
  await d.say('intro', 'A fresh note in TextEdit.');
  await d.type(body, 'Hello from CueTake.');
  await d.press('Meta+A');
  await d.click(bold);
  await d.wait(1500);
  return { text: await body.value(), bold: await bold.value() };
}
```

- **Before recording, tell the user** that the Mac cannot be used until the Take ends, and that the Scenario acts on their real App, with their own login and data. The Director moves the real pointer and posts real keys, so the user's own input would mix with it. CueTake also prints this when Capture starts.
- **An App that is already running** stops `record` before Capture, naming it. Its Take acts on the windows it has open: `d.page` is the one in front, not the fresh window it opens when CueTake starts it, so typing and clicks written for a new untitled document land in whatever document is in front. Run `cuetake tree` on it first, then ask the user whether to record it as it is, naming each window and document the Scenario will type into, click in or close: its windows and data then show in the Take, which does not start afresh. On yes, record again with `--use-running`: CueTake records that instance, moves its first window to fill the Desktop, puts its windows back when the Take ends and leaves it running. Otherwise ask the user to quit it; never quit it for them. This is also how you record your own host app, such as Claude: type into it, but never send. CueTake quits an App it started when the Take ends, failed or not, and forces one that asks to save first, discarding what the Scenario changed, so the Scenario need not close its documents.
- **Permissions.** Recording needs the Screen Recording, Accessibility and Input Monitoring grants of the app CueTake runs in (the terminal, or the agent's host); Input Monitoring lets CueTake notice input the Scenario did not make. `doctor` reports them under `apps` without asking for them; follow its fix, with the user's agreement.
- **Windows.** `d.page` is the window in front, whichever App owns it; `d.app(name)` is one App, offering the locators of its own front window, and `d.app(name).window(title)` another of its windows, by a part of its title; `prepare(page)` gets the first window. An App is named by its name, in any case, or by the bundle id or path the Scenario gave; with one App, `d.app()` names it.
- **Locators.** A window offers only Accessibility locators, chainable to narrow inside one: `getByRole(role, { name, exact })`, `getByText(text, { exact })` and `getByTestId(id)`, which matches the element's `AXIdentifier`. `role` is an ARIA role (`button`, `textbox`, `link`, `checkbox`, `radio`, `combobox`, `menuitem`, `tab`, `group`, `text`, ...), each mapped to the AX roles AppKit, SwiftUI and Chromium use (`textbox` is `AXTextField` or `AXTextArea`), or a raw AX role such as `AXPopUpButton`. `name` matches the element's AX title, description or label (a static text's text is its title): a part of it in any case, the whole of it with `exact: true`, or a RegExp; runs of spaces and line breaks match one space. A locator also offers `value()` (the AX value: a field's text, a checkbox's 0 or 1), `text()` (its text, or the text inside it), `isVisible()` and `waitFor({ state: 'visible' | 'hidden', timeout })`, for evidence and for `d.fastForward(() => reply.waitFor())`. Reads and actions wait up to 10 s for the element; several matches fail at once, naming them, as Playwright's strict mode does. Playwright's other methods and `expect` do not apply, and throw.
- **Text.** `getByText` finds an element by what the viewer reads, such as a row of a list: its name or its AX value holds the text, matched as `name` is. Only the innermost element holding the text counts, so a row, its cell and its static text are one match. Inside a text area whose whole text is one element, such as a TextEdit document, it finds the passage instead, a sentence or a few words, as the box of its characters, and the passages count instead of the text area: there `exact: true` means the same case, not the whole text. A passage works wherever a box is enough: `d.click`, `d.hover` and `d.type` land on it, `d.mask` follows its lines, and `isVisible` and `waitFor` wait until the App has laid it out, giving it a box; it has no `value()` or `text()` of its own and holds no elements to look inside. When `getByText` matches several times, in elements or passages, the error shows the text around each match and the element it is in, so pick a longer part of that text.
- **Finding locators.** Run `scripts/cuetake tree <app>` on the running App (bundle id, name or `.app` path) to list its Accessibility tree: each element's role, name, value and frame, with the locator that finds it (`getByText` for a static text), and each container with the way it scrolls and the locator `d.scroll`'s `within` takes for it. It only reads, so it may look at the user's own instance; or start a Take that holds the App open with `d.at(30)` and list it meanwhile. Use your computer use to explore the App while writing the Scenario, never to perform it. An App built on Chromium (an Electron app such as Claude) or Flutter (such as LocalSend) builds its tree only once asked; CueTake asks for it when the App starts, and `tree` waits for it. Where an App exposes no element, act on a point in Desktop points instead: `d.click({ x: 600, y: 400 })`.
- **Actions** work as for a page, in Desktop points: `click`, `hover`, `type` and `move` glide the real pointer at the capture rate and press where they land, except that `type` into the element that has focus, or one holding it, types where the caret is, while `type` into a passage clicks it to put the caret there; `press` posts keys such as `'Meta+S'` (`ControlOrMeta` is Meta); `drag` takes points; `scroll` turns the real wheel over the container (see Scrolling above). Before each press the Director checks that an App of the Take owns what lies under the pointer: a click covered by another app's window fails the Take, naming that app, and keys are refused while an app outside the Take is in front. The Final draws the Cursor, click effects and keycaps from what the Director did, and the camera follows it. The Cursor takes the shape macOS showed (an I-beam over text, an arrow elsewhere, a hand over a link), and the camera also follows the element the App focuses, such as a field a sheet opens with. Input the Scenario did not make, such as a hand on the trackpad, never moves the Cursor, but `verify` warns about it and when it happened, since the App may have reacted; meanwhile the Cursor takes the shape the App's element under it suggests (an I-beam over text, an arrow elsewhere).
- **Masks** work as for a page: `d.mask(locator, { effect })` takes an App locator, masks every element it matches, and follows each as it moves: the helper reads their frames at the capture rate, the locator is resolved again ten times a second, and Render puts the Mask where the frames show the element, though Accessibility may report a move tenths of a second after it shows. `text` and passages work too, as on a page: `d.mask(d.page.getByRole('textbox'), { effect: 'highlight', text: 'the rain fell in torrents' })`, or `d.mask(d.page.getByText('the rain fell in torrents'), { effect: 'highlight' })`, marks the sentence in a TextEdit document, a box per line it covers, read from the App's own bounds of each line's characters, and a highlight sweeps those lines in reading order. With `text`, the Mask follows what `getByText(text)` finds inside the locator: in a text area, each passage that matches, and elsewhere each element whose name or value holds the text, masked whole. A passage the App has not laid out masks nothing until it does, and one that moves in its text, as the user types before it, is found again. Fixed boxes in `edit.json` are in Desktop points.
- **Refused for an App:** `--auth-profile` (the App starts with the login it already has), `--headed`, and `capture.resolutionScale` (the Desktop records at its display's scale, 2 on a Retina display, which `record` reports under `capture`). Start the App in the state the demo needs through `args`. A sandboxed App, such as TextEdit, refuses a document passed there with a dialog; `record` then refuses too, since only a standard window fills the Desktop. A Cocoa App also reopens the windows and panels of its last session unless `args` holds `-ApplePersistenceIgnoreState YES`.
- **Several Apps** share one Desktop when `app` is a list, `[{ path, args }, ...]`: a demo that copies in one App and pastes into another, or drags a file across. `record` stops if any of them is running, as above, then starts them in order. They keep the whole Desktop, the Look's or the usable area, even when the first window cannot fill it, and the camera moves between their windows. That Desktop's size depends on the screen, so name a `viewport` when `prepare` places windows by fixed points. The first App's first window fills the Desktop and the first App is in front; the others' windows open where those Apps put them, usually behind it. Arrange them in `prepare(page, { app })`, whose `app(name)` is `d.app(name)` with `setFrame({ x, y, width, height })` on each window, in Desktop points; only `prepare` moves windows, since a window jumping during a Take would look like no person's doing. The Desktop shows the windows of every App of the Take in their real order, and no other app's, even one lying over the Desktop. `d.switchTo(window)` switches like a person: the Director glides to an empty part of that window's title bar showing on the Desktop, clicks it, so the switch shows in the Final, and waits for the window to come in front; the camera frames the window. It fails when no empty part of the title bar shows, so leave one uncovered, and waits for nothing when the window is already in front. `d.press('Meta+Tab')` also switches, without waiting for the other App to come in front, so hold a moment after it; the system's app switcher is not an App of the Take, so it does not show. A click lands on whichever App's window lies at that point, so an element of one App under another App's window is clicked through that window: bring its window in front with `d.switchTo` first. Copying in a Take replaces the user's clipboard, so tell the user before recording.

  ```js
  const ARGS = ['-NSShowAppCentricOpenPanelInsteadOfUntitledFile', 'NO', '-ApplePersistenceIgnoreState', 'YES'];
  export const config = {
    name: 'copy-across',
    app: [{ path: 'com.apple.TextEdit', args: ARGS }, { path: 'com.apple.ScriptEditor2', args: ARGS }],
    viewport: { width: 1200, height: 760 },   // a Desktop of a known size, so the frames below fit it
  };
  export async function prepare(page, { app }) {
    await page.setFrame({ x: 0, y: 0, width: 760, height: 760 });
    await app('Script Editor').setFrame({ x: 480, y: 90, width: 700, height: 560 });   // its title bar shows right of TextEdit
  }
  export async function run(d) {
    await d.type(d.app('TextEdit').getByRole('textbox'), 'display dialog (current date) as text');
    await d.press('Meta+A');
    await d.press('Meta+C');
    await d.switchTo(d.app('Script Editor'));
    await d.click(d.app('Script Editor').getByRole('textbox', { name: 'script source' }));
    await d.press('Meta+V');
    // ...
  }
  ```
- A Take of an App has no browser chrome by default (`frame.chrome: false`); a `frame.chrome` the Scenario names still applies. A window that leaves the Desktop is cut off where it does, and the first window moving or resizing is not corrected; `verify` warns about both, naming the App when the Take has several, about a first window that does not fill the Desktop in a Take of one App, as when the App cannot grow to the `viewport` the Scenario names, and about a Desktop recorded at scale 1. Menus opened from the menu bar sit outside the Desktop and are not recorded.

Login is passed separately as a named runtime auth profile, never embedded in scenario config; see [authentication.md](authentication.md).
