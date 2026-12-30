# Take folders and editing a Take

What happens on the page is fixed at Capture. Everything else lives in `edit.json`: change it, then run `render <take>`, which also verifies. Copy a Take folder before editing it to keep several versions.

```text
<home>/takes/<scenario>/<take>/   or the --out directory
  project.json        Scenario config, status, application evidence, duration, and `error` for a failed Take
  scenario.mjs        Snapshot of the Scenario: a record, not runnable on its own
  source-<tab>.mp4    Source of each Tab (0 is the first page, or an App's Desktop), with its Sound
  capture.json        Per Tab: track settings, encoder, the Source's size, frames kept and dropped
  timeline.json       Timeline: everything Capture observed, with its time
  edit.json           Edit: every decision Render makes
  narration/          The Narration: narration.json and each Line's audio
  subtitles.srt/.vtt  Subtitles of the placed Lines, from the last Render
  styles/             Shaders, drawing code and images the Edit names
  poster.png          The Tab in front at the end, at capture resolution
  failure.png/.txt    The page and its elements when the Scenario failed
  preview.png         The last `preview`
  final.mp4           Final
  loop.mp4/.gif       Loop, when the Edit names a `loop`
  render.json         What the last Render did, in Final seconds
  verification.json   The verification report: warnings, `deadTime`, `marks` and `actions`, how the camera did
```

Times in `edit.json` and `timeline.json` are Source seconds, from the start of Capture. Times in `render.json` and the verification report are Final seconds: fast-forwards and a Start card shift them. Boxes are CSS pixels of their Tab, or Desktop points for an App.

## What the Edit holds

Capture copies what the Scenario did into the Edit. Retime, remove or add any entry there; an entry without `end` lasts to the end of the Take.

| Edit field | From | Entry |
| --- | --- | --- |
| `camera.targets` | Clicks, typing, drags | `{ "t", "box", "until", "tab" }`. Set `zoom` to fix one's zoom. A `d.focus` shot has `still: true`, its `zoom`, and `until` when it ends: without `until` it stays until something else takes the camera. |
| `camera.scrolls` | `d.scroll` | `{ "start", "end" }`: the camera stays wide. Remove one to keep a zoom through that scroll. |
| `camera.dialogs` | Dialogs | `{ "start", "end", "box", "tab" }`. Change a box, or remove one to keep the camera on the actions. |
| `camera.*` | Scenario config | The settings [below](#camera-settings). |
| `fastForward` | `d.fastForward` | `{ "start": 3.2, "end": 9.8, "rate": 4 }`, and `"badge"` to force the badge on or off. Spans never overlap. |
| `cursorHidden` | `d.hideCursor` | `{ "start": 12.3, "end": 15 }` |
| `shortcuts` | Each Shortcut | `{ "t": 2.4, "keys": ["Meta", "K"], "name": "Search" }`. `"show": false` hides one; `"show": true` shows one even when `keycaps.singleKeys` is off. |
| `masks` | `d.mask` | `{ "effect": "blur", "element": 0, "start": 0 }` with its parameters. `element` points into the Timeline, so changing a locator or passage means recording again. |
| `sound` | `d.unmute` | `{ "volume": 1, "heard": [{ "start": 4.2, "end": 9.6 }] }`. Spans obey the rules in [scenarios.md](scenarios.md), Sound. |
| `narration` | `d.say` | `{ "volume", "lines": [{ "id", "start", "volume" }] }` ([narration.md](narration.md)) |
| `frame.url`, `frame.urls` | The page's host | The address bar's text, and each change of it: `{ "t": 3.2, "url": "checkout.stripe.com", "tab": 0 }`. |
| `tabs.placement` | Popups | `[{ "tab": 2, "x": 100, "y": 60 }]` moves a popup window; by default it is centered over its opener. |
| `title`, `startCard`, `endCard` | Scenario `title` | Their words and logo ([styling.md](styling.md)). |
| `output.fps` | `capture.fps` | The Final's frame rate. |
| `loop` | Scenario `loop` | See below. |
| Everything else | Scenario config, Look | Styling ([styling.md](styling.md)). |

### Camera settings

Under `camera` in `edit.json`, a Look or the Scenario config.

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

### Masks and highlights by hand

To mask or highlight what the Scenario did not, add a fixed box:

```json
"masks": [
  { "effect": "cover", "box": { "x": 1100, "y": 16, "width": 220, "height": 36 }, "start": 2.5, "end": 9, "tab": 0 },
  { "effect": "highlight", "box": { "x": 320, "y": 240, "width": 180, "height": 22 }, "start": 4, "end": 6, "blend": "screen" }
]
```

Render and `verify` refuse an entry they cannot honor, such as overlapping spans or a Line where Sound is heard, and name it with the seconds involved. `verify <take>` checks without rendering.

## A Loop for a README or a page

A README, a docs page or a landing page plays its demo muted, on a loop. `loop` in the Scenario config or in `edit.json` makes `render` write the Loop beside the Final:

```json
"loop": { "start": 2.4, "end": 11, "gif": { "width": 800, "fps": 25 }, "mp4": { "width": 1280, "fps": 30 } }
```

- `loop.gif` is for a README, since GitHub autoplays an image but not a video. `loop.mp4` is for a page's `<video autoplay muted loop playsinline>`.
- `{}` loops the whole Take with the defaults above. `start` and `end` (Source seconds) loop a span. `false` for a format skips it.
- It shows the camera, Cursor, keycaps and Title, without Lines, Sound, Subtitles or cards.
- Over its last `back` seconds (1.5) the Cursor and the camera return to where they were at its start. The page itself shows what was recorded, so end the Scenario with the page as it began (scrolled back, what it opened closed), or loop a span that does.
- A GIF is far larger than the MP4, so about 800 px wide and a short span suit it. `render.json` tells each file's size: a shorter span, a smaller `width` or a lower `fps` makes one that is too large for where it goes fit.
