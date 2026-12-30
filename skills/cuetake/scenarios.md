# Scenario API

A Scenario is trusted JavaScript exporting `config`, an optional `prepare(page)` and `run(director)`. Run only Scenarios from a source you trust.

```js
export const config = {
  name: 'product-editor',                       // required
  url: 'http://localhost:3000/editor',          // required; an App names `app` instead (apps.md)
  viewport: { width: 1440, height: 900 },
  capture: { fps: 60, resolutionScale: 2 },
  director: { speed: 1, seed: 1 },
  look: 'vertical',                             // a saved Look's name, or a .json file beside this one
  title: 'Record demos with <b>CueTake</b>',    // the Title, shown by a Look that styles it
  // Styling: seeds the Take's first Edit (styling.md). File paths are relative to this file.
  output: { width: 3840, height: 2160 },
  frame: { padding: 0.03, chrome: { draw: 'browser' } },
  camera: { maxZoom: 3 },                       // directing.md, Camera settings
};

export async function prepare(page) {
  // Before Capture: log-in check, example data, assets, dismissed banners.
  await page.getByRole('button', { name: 'Use example' }).click();
}

export async function run(d) {
  await d.at(1.5);
  await d.click(d.page.getByRole('button', { name: 'Preview' }));
  await d.wait(3000);                           // hold the result (directing.md)
  return { previewOpened: true };               // evidence, read from the real UI
}
```

| Field | Meaning |
| --- | --- |
| `viewport` | CSS pixels, even numbers. Defaults to the Look's viewport, else 1440×900. A phone is 390×844; a page under 500 px wide has to stay in one tab. |
| `capture.fps` | 30 or 60. |
| `capture.resolutionScale` | 1 to 3 device pixels per CSS pixel, so zoomed text stays sharp. Default 2, or 1 where `doctor` finds no GPU. Choose 3 only for a page that mostly holds still. When `record` warns that the browser fell behind, lower it a step. |
| `director.speed` | Scales how fast the Director moves, pauses and types; `1.25` is a quarter faster. |
| `director.seed` | Picks another, equally human way to move. |
| `look` | The Look the Scenario records with, so it records the same way each time. `record --look` replaces it for one Take. |
| `title` | The demo's name as a little HTML (`<b>`, `<span class="accent">`), drawn above the window by a Look that styles it, such as `vertical`. |
| `loop` | Writes a Loop beside the Final ([takes.md](takes.md)). |

What `run` can rely on:

- It may navigate, submit forms and reload; one Take records through all of it. Login happens in `prepare`, before Capture ([authentication.md](authentication.md)).
- Capture runs headless; `record --headed` shows the window. Headless Chromium draws the generic `monospace` family as Courier, so record headed when the page relies on it.
- Capture is variable frame rate. Report the observed stats in `capture.json`, not a promise of 60 frames a second.
- An exception fails the Take. The first line of its message, printed by `record`, ends with the Scenario line it came from, such as `(at demo.mjs:42)`.
- Use the locators a Rehearsal gives ([rehearsing.md](rehearsing.md)). A canvas has no elements: click and drag by coordinates, measured on its screenshot, which is in CSS pixels, or read from the page's own state.
- `prepare` may answer requests with `page.route`, but a body over about 74 MiB, such as a large video, drops the browser's connection and fails the Take. Let such a request reach its own server, or serve the file from a local one.

## Director

Every action takes `focus: false` to keep the camera wide for it ([directing.md](directing.md), Camera).

| API | Behavior |
| --- | --- |
| `page` | The Tab in front, an isolated Playwright page: use its locators and assertions. A locator inside an iframe (`d.page.frameLocator(...)`) works with every action. |
| `at(seconds)` | Hold until a time since Capture started. A time already past returns at once. |
| `wait(ms)` | Hold the current state. |
| `time()` | Seconds since Capture started. |
| `move(x, y, durationMs?)` | Glide to viewport CSS coordinates. `0` jumps there, and the viewer sees the jump. |
| `hover(locator, { duration })` | Glide onto the element and rest there, so the page shows its hover state. |
| `click(locator, { duration, button, double })` | Glide to the element, pause, press near its center, release. A CSS selector also works, and a point `{ x, y }`, which is pressed as it is, with nothing checked. `button: 'right'` opens the context menu; `double: true` double-clicks, on a page only. It returns without waiting for a page the click loads: follow it with `d.fastForward(() => heading.waitFor())`. |
| `press(keys, { name })` | Press a key or combination on whatever has focus: `'Meta+K'`, `'ControlOrMeta+Z'`, `'Escape'`. The Final shows it as keycaps, followed by `name` (`'Search'`) when given. |
| `type(locator, text, { msPerChar = 70, replace })` | Click the field, then type at an uneven, human pace, after what the field holds. A field that already has focus is not clicked, so this also works while the Cursor is hidden, and in a code editor: place its caret, then give the editor itself (`'.monaco-editor'`), and it types there. `replace: true` types over what the field holds (`''` empties it). A target that is not a text field fails the Take. |
| `drag({x,y}, {x,y}, { duration, via })` | Glide to the start, press, move slowly, release. `via: [{ x, y, hold }]` lists points on the way. Those without `hold` are passed in one smooth stroke, so a few points draw a curve, a signature or a doodle; one with `hold`, ms or a function to run meanwhile, is a stop, such as a wrong spot first. `duration` is each stroke's, from stop to stop. |
| `scroll(locator, { block, inline, duration, within })` | Scroll until the element shows; returns its box. See Scrolling. |
| `focus(locator \| box, { at, for, zoom })` | A camera shot on an element or a box ([directing.md](directing.md), Shots). Resolves to the shot, which has `end()`. |
| `mark(name, locator \| box)` | Name this moment, once per name, and the box when given, for animation to start from: the verification report gives it in the Final's seconds and pixels ([film.md](film.md)). It moves nothing. |
| `say(id, text?)` | Start a Narration Line; its `word(text)` waits until the voice reaches that text ([narration.md](narration.md)). |
| `fastForward(fn, { rate = 4, badge })` | Run `fn`, a function that waits on the page, such as `() => reply.waitFor()`, and return its result. The Final plays that span `rate` times faster. `badge: true` or `false` forces the fast-forward badge on or off. |
| `mask(locator, { effect, text, ... })` | Blur, cover, spotlight or highlight an element. Resolves to the Mask, which has `end()`. See Masks. |
| `hideCursor()`, `showCursor()` | Fade the Cursor out of the Final, and back in where it rests. |
| `unmute()`, `mute()` | Let the viewer hear the page's Sound, and stop. See Sound. |
| `switchTo(page)` | Bring another Tab in front. See Tabs. |

**The Director moves like a person.** A move takes longer the farther and smaller its target, travels a slight arc, and pauses before pressing and after releasing. The same Scenario and `seed` move the same way on every recording. `duration` (ms) fixes one move's length and `msPerChar` one field's typing pace. All of this is decided at Capture: changing it means recording again.

**The Cursor** starts at rest on the right side of the viewport, near mid-height, and every move starts where it is, so `run` needs no move to place it. It takes the shape the page asks for (a hand over links, an I-beam over text).

**Hiding the Cursor.** Called before the first wait or action, `hideCursor()` hides it from the Take's first frame. While it is hidden, an action that moves the pointer fails the Take: `move`, `hover`, `click`, `drag`, `scroll`, `type` into a field without focus, and `switchTo`. `press`, and `type` into the focused field, still work. When to hide it is in [directing.md](directing.md), Cursor.

**Shortcuts.** The Final shows keycaps for each Shortcut: a key pressed outside a text field, a combination with Control, Alt or Meta, Enter that submits a one-line field, or Escape. Plain typing shows none.

- Keys show as pressed, so press `Meta` for a macOS demo; `ControlOrMeta` presses the recording platform's.
- A Shortcut draws no zoom: the camera follows what it opened from the next action.
- A click on a control the viewer can see, such as a Save button, shows what caused the change; a key does not, unless the keys are what the demo teaches.

**Fast-forward.** The page, the Cursor and click effects speed up; the camera, keycaps and Subtitles keep their pace. A Line and Sound cannot play faster, so `say` inside `fastForward` fails the Take: say the Line before the wait. What to fast-forward is in [directing.md](directing.md), Waiting and emphasis.

Fast-forwards, hidden-Cursor spans, Shortcuts, Masks, Sound spans, scrolls and shots are all copied into `edit.json`, where each can be retimed, removed or added without recording again ([takes.md](takes.md)).

## Sound

Capture records what every Tab plays, its Sound, for the whole Take, with the computer's speakers quiet. The Final stays silent, apart from click sounds, except where the Scenario lets the viewer hear it:

```js
await d.click(d.page.getByRole('button', { name: 'Play' }));
const lesson = await d.focus(d.page.locator('video'));   // the camera stays on what plays
d.unmute();
await d.page.getByText('Lesson complete').waitFor();
d.mute();
lesson.end();
```

- A span runs from `unmute()` to `mute()`, or to the end of the Take, and mixes every open Tab.
- Sound is heard only between Lines and outside fast-forwards. `say` or `fastForward` while Sound is heard, and `unmute()` inside `fastForward` or while a Line still plays, fail the Take: call `mute()` first, and await a `say` before `unmute()`.
- `unmute()` twice, or `mute()` while muted, fails the Take.
- A page that plays on load, before any click or key of the Scenario, follows the browser's autoplay rules and may stay silent.
- `verify` warns when a heard span is nearly silent, and how many dB louder or quieter than the Lines it is, with the `sound.volume` for `edit.json` that would match.

## Scrolling

A scroll goes to an element the viewer should see, not by a distance.

```js
const install = d.page.getByRole('heading', { name: 'Installation' });
await d.scroll(install);                                     // block: 'start' by default
await d.scroll(d.page.getByRole('cell', { name: 'Total' }), { block: 'center' });
```

- `block` (vertical) and `inline` (sideways) take `'start'`, `'center'`, `'end'` or `'nearest'`, as `scrollIntoView` does. `duration` (ms) fixes the scroll's length; by default it takes about 0.8 s for 600 CSS px and 2 s for 6000.
- It turns the wheel like a person, the page first, then each container inside it. The Cursor first glides over what it scrolls when it is not there already.
- An element already in place scrolls nothing, and a container at its end stops there; both return normally.
- Scroll once the page has settled. A list still filtering, or content loading above the view, moves the element while the wheel turns: wait for the result first, such as `await results.first().waitFor()`.
- An element inside an iframe scrolls only within the iframe's document: scroll to the iframe first.
- A scroll fails the Take when the wheel moves nothing (the page takes the wheel itself, or something lies over the container) or the element is still out of view at the end. The error says where and why.
- The camera goes wide for every scroll ([directing.md](directing.md), Camera). Wheel input sent through Playwright directly is not recorded, and the camera ignores it.

## Masks

A Take often starts from an Auth profile signed in to a real account. A Mask made before the first wait or action hides its emails, names, amounts and keys from the first frame:

```js
export async function run(d) {
  await d.mask(d.page.getByTestId('account-email'));                         // blur, the whole Take
  await d.mask(d.page.locator('.api-key'), { effect: 'cover', color: '#18181b' });
  await d.mask(d.page.getByText('Signed in as'), { text: /\S+@\S+/ });       // only the email in the sentence
  await d.at(1);
  // ...
  const total = await d.mask(d.page.getByTestId('total'), { effect: 'spotlight' });
  await d.wait(3000);
  total.end();                                                               // the spotlight ends here
  const fps = await d.mask(d.page.locator('.specs'), { effect: 'highlight', text: '144 FPS' });
  await d.wait(2000);
  fps.end();
}
```

| Effect | What it does | Parameters (defaults) |
| --- | --- | --- |
| `blur` | Blurs the region past reading. | `blur` (16 CSS px, at least 8), `padding` (4), `radius` |
| `cover` | Fills it with a color. | `color` (black), `padding` (4), `radius` |
| `spotlight` | Dims the rest of the frame; the Cursor fades out while it shows. | `dim` (0.6), `feather` (16), `join` (48), `ease` (0.3 s), `padding` (8), `radius` |
| `highlight` | Tints the words as a selection, sweeping in from the left. | `color`, `blend` (`'multiply'` for light pages, `'screen'` for dark ones), `sweep` (0.4 s), `ease` (0.3 s), `padding` (2), `radius` (2) |

- A Mask covers every element its locator matches, in any Tab, and follows each as the page scrolls, the layout changes or the element is replaced, inside iframes too. A locator that matches nothing yet masks nothing until it does.
- `text` (a string or RegExp) masks only that passage inside each element, across inline elements such as `<b>144</b> FPS`, one box per line it covers.
- A blur or cover made before the first wait or action covers the Take from its first frame. Any other Mask starts when it is made, so make it before the step that shows the private data, such as a paste or the click that opens it.
- A spotlight lights elements that sit close as one region, such as a tooltip and its button: `d.mask(button.or(tooltip), { effect: 'spotlight' })`.
- Keep a spotlight or highlight showing at least 1.25 s; `verify` warns of a shorter one ([directing.md](directing.md), Waiting and emphasis).
- An element that changes while it moves, such as a field typed into as it scrolls, cannot be followed, and Render refuses a blur or cover on it. Type before or after the scroll and record again.
- A Mask is a last guard. Where a real secret must never show, sign in to an account with demo data.

Check with `preview <take> --at <seconds>` that nothing private shows: a Preview draws Masks as the Final does. Verification warns when a Mask's element never showed, or already showed before a blur or cover began. To mask what the Scenario did not, add a fixed box to `edit.json` ([takes.md](takes.md)).

## Tabs

Capture follows every page the demo opens (a `target="_blank"` link, `window.open`, an OAuth or payment popup) and records each as a Tab. A page opened with `context.newPage()` is not followed. Get the new page before the click that opens it:

```js
const app = d.page;                          // keep the first page, to come back to it
const opened = d.page.waitForEvent('popup');
await d.click(d.page.getByRole('link', { name: 'Open docs' }));
const docs = await opened;                   // now in front: d.page is docs
await d.click(docs.getByRole('button', { name: 'Copy' }));
await d.switchTo(app);
```

- A new Tab comes in front as it opens; when it closes, the Tab that opened it comes back. `d.switchTo(page)` brings any other open Tab in front.
- Every action and `d.focus` work on the Tab in front. A locator of a Tab behind fails and names `d.switchTo`.
- A Tab the size of the viewport shows as a new tab in the same window, and the window's bar then shows a strip of tabs for the whole Take. `d.switchTo` to it plays as a person's switch: the Cursor glides to the tab in the strip and presses it.
- Any other Tab is a popup window over its opener, which the camera treats as a Dialog ([directing.md](directing.md), Camera). `d.switchTo` to a popup brings it in front at once.
- There is no call to close a Tab. A popup that closes itself after a click stays in front until it has closed, so wait for that before acting on the Tab behind:

```js
const closed = popup.waitForEvent('close');
await d.click(popup.getByRole('button', { name: 'Authorize' }));
await closed;                                // the first page is in front again
await d.focus(app.getByRole('heading', { name: 'Connected' }));
```
