# Styling a Take

All styling lives in the Take's Edit, `edit.json`, so restyling needs only `render`, never a new recording. A Look is saved styling. To write your own shader, drawing code or stylesheet, read [styling-code.md](styling-code.md).

## Styling with the user

The user never edits files or runs commands: they say what they want and you translate it.

1. Turn their words ("calmer", "match our brand", "a bolder title") into two to four candidate Looks. Write each as a small JSON file outside the Take, holding a `name` label and only the fields it changes, such as `{ "name": "dark", "frame": { "chrome": { "draw": "browser-dark" }, "padding": 0.05 } }`. A saved Look's name works too.
2. Run `preview <take> --look <file-or-name>...` and show the user `preview.png`. In seconds it draws the current Edit, labeled `current`, beside each candidate, exactly as the Final would. It shows the last wide moment; `--at <seconds>` (of the Final) shows a real moment with camera, Cursor and click effect.
3. Ask them to pick or comment, adjust, and preview again. Render only once they are happy.
4. Run `look apply <file-or-name> <take>`, or edit `edit.json`, then `render`.
5. Ask once whether to save the styling as a Look, and under what name. Run `look save <name> <take>`; add `--global` only when they want it in every project, and ask before `--replace` when the name exists. Tell them they can now ask for a recording "with <name>", which you name as the Scenario config's `look`.

When the user asks what styles they have, run `look list`.

## The Edit's styling

These are the main defaults. An **item** such as `chrome` or `cursor` names what draws it (`draw`, `shader`, `image` or `css`), as a built-in name or a file path relative to the Look or Take; its other keys are parameters for that code. `styles` lists every built-in with its file and starting parameters.

```json
{
  "output": { "width": 3840, "height": 2160, "quality": 22, "shutter": 0.5 },
  "frame": {
    "padding": 0.03, "radius": 12,
    "chrome": { "draw": "browser" },
    "background": [{ "shader": "fluted", "count": 36, "strength": 0.09, "angle": 0 }],
    "effects": [{ "shader": "shadow", "blur": 60, "offset": 24, "opacity": 0.5, "rim": 0.12 }]
  },
  "cursor": { "draw": "arrow", "size": 24, "color": "#ffffff", "press": 0.8, "settle": 0.15, "hideWhileTyping": true },
  "clickEffect": false,
  "clickSound": { "volume": 0.25 },
  "keycaps": { "draw": "keycaps", "duration": 1.5, "singleKeys": true, "symbols": true, "fontSize": 34, "theme": "auto", "right": 56, "top": 56, "below": null, "align": "right" },
  "subtitles": { "draw": "subtitles", "burn": true, "fontSize": 56, "color": "#ffffff", "stroke": "#000000", "strokeWidth": 4, "band": "", "bottom": 40, "below": null },
  "fastForwardBadge": { "draw": "fast-forward", "fontSize": 30, "inset": 24 },
  "title": false,
  "startCard": false,
  "endCard": false,
  "tabs": { "transition": "cut", "popupAnimation": { "duration": 0.2, "scale": 0.9 } }
}
```

Sizes are in 1080p pixels (the frame's short side counts as 1080) unless said otherwise. `chrome`, `cursor`, `clickEffect`, `clickSound`, `keycaps`, `fastForwardBadge` and `popupAnimation` take `false` to show nothing.

| Field | Notes |
| --- | --- |
| `output` | Any even width and height. `quality` is the H.264 quantizer: lower is sharper. `shutter` (0 to 1) is motion blur on camera and Cursor moves; `0` turns it off. |
| `frame.padding` | A fraction of the short side: one number or `[top, right, bottom, left]`. The window is centered inside it; `"align": "top"` puts it at the top instead. With `padding: 0`, `chrome: false`, `radius: 0` and an output at the viewport's proportions, the page fills the Final. |
| `frame.background` | A list of layers, each drawn over the one before. It stays still while the camera moves. |
| `frame.effects` | Drawn around the window, and around each popup, following it as the camera moves. |
| `frame.chrome` | Built-ins: `browser`, `browser-dark`, `macos`, `macos-dark`. |
| `cursor` | Built-ins: `arrow`, `arrow-thin`, `dot`. `press` is the scale it shrinks to while a button is held (`false` for none). `settle` is how many seconds the page must ask for a shape before the Cursor takes it, so a pass over links does not flicker. `hideWhileTyping: false` keeps it visible over a field being typed into. |
| `clickEffect` | A click already shows on the Cursor. To add one: `{ "draw": "spark", "duration": 420, "radius": 32, "length": 16, "count": 8 }`. |
| `clickSound` | A quiet tap at each press and a lighter one at each release, at half volume while a Line speaks. `src` names a sound file of your own: give it one tap, and keep `volume` low. |
| `keycaps` | Each Shortcut, for `duration` seconds, at the top right (`top`, `right`), or `below` the window when that is a number; `align: "center"` centers it. `singleKeys: false` hides a key pressed alone, such as Escape. `theme` is `"auto"`, `"light"` or `"dark"`. `symbols: false` writes Cmd, Shift, Alt, Ctrl. |
| `subtitles` | See [narration.md](narration.md), Subtitles. `bottom` is the distance above the Final's bottom edge, or `below` the window when that is a number. `band` is a color behind the rows, such as `"#000000b3"`. `stroke: ""` drops the outline. `maxChars`, `maxRows` (1) and `minDuration` (1 s) shape the cues. `files: { "font": "brand.woff2" }` sets the font. `burn: false` keeps Subtitles to the files. |
| `fastForwardBadge` | Shows the rate (`⏩ 4×`) on a fast-forward lasting at least `minSeconds` (3) in the Final. |
| `tabs` | `transition` is `"cut"` or `{ "fade": 0.2 }` where the window shows another tab. `popupAnimation` scales and fades a popup window in and out. Both are in Final seconds. |

## Looks

A Look is a partial Edit: any styling and camera settings, the files they name, and optionally a `viewport`. It never holds what belongs to one Take: camera targets, Masks, fast-forwards, the Title's and cards' words and logo, or the Loop.

- **Scope.** `look save` writes to the Home: the project's, which can be committed, or the user's with `--global`. A project Look hides a user Look of the same name, and both hide the Looks that come with CueTake.
- **Recording with one.** The Scenario config's `look`, or `record --look`, seeds the Take's Edit. Fields the Scenario config names still win.
- **Viewport.** A Look's `viewport` (`{ "width": 1280, "height": 960 }`, CSS pixels) is the size a page is captured at. It is fixed at Capture, so `look apply` and `preview --look` leave a recorded Take's viewport alone: another viewport means recording again.
- **Files.** `look apply` and `record --look` copy a Look's files into the Take's `styles/` folder. Render has no network: download any font or image next to the Look and name it by relative path.

### Vertical Looks

Two Looks come with CueTake for a vertical feed (Douyin, TikTok, Reels, Shorts). Open such a Take at once ([directing.md](directing.md), Pacing).

| Look | Final | Use |
| --- | --- | --- |
| `vertical` | 1800×3900 (9:19.5) | The default for a feed: the shape of a current phone's screen, shown full screen. A 9:16 Final would lose its edges there. |
| `vertical-3x4` | 2160×2880 (3:4) | Shown whole, with the feed's bands above and below. Use it when the user asks for 3:4, or for none of the feed's interface over the video. |

Both capture the page at 1280×960, still the site's desktop layout, with the window across the width. The Scenario's `title` shows above the window, Subtitles and keycaps below it, all clear of the feed's interface, and the camera zooms up to 5 inside the window. With more than one Subtitle row (`maxRows`), raise `keycaps.below` (156) by about 68 for each further row. To change one for the user, save a Look named `vertical` or `vertical-3x4`.

### Plate Looks

`plate` and `plate-vertical` also come with CueTake: the page and the Cursor alone, filling the Final, for footage that a Film animates over and cuts ([film.md](film.md)).

## Title, Start card and End card

All three are off by default. Each is an item naming a stylesheet (`css`) and, optionally, a shader that animates it. A Look carries their styling; the words and logo belong to the Take.

| | Shows | Turn it on with | Words and logo |
| --- | --- | --- | --- |
| `title` | Above the window for the whole Take. Use it only in vertical Looks: a 16:9 Final has no room above the window. | `{ "css": "title" }` | `html`, from the Scenario's `title` |
| `startCard` | Before the Take, for a Final on YouTube or a website. Its last moments hand over to the Take's first frame. | `{ "css": "start-card" }` | `html` and `logo`, written into `edit.json` |
| `endCard` | After the Take's last frame, for a promotional Final. | `{ "css": "end-card" }` | `html` and `logo`, written into `edit.json` |

```json
"startCard": { "css": "start-card", "html": "<h1>CueTake</h1><p>Record a product demo in one command</p>", "logo": "styles/logo.svg" },
"endCard": { "css": "end-card", "html": "<h1>Ship demos faster</h1><code>example.com</code><a>Try it free</a>", "logo": "styles/logo.svg" }
```

- In the words, `<h1>` is the headline, `<p>` a subline, and `<b>` in a Title the accented words. On an End card, `<code>` is an address and `<a>` a call to action.
- Put the logo in the Take's folder, such as `styles/logo.svg`, and `render`.
- A card holds `seconds` (3), or until the last Line placed on it ends plus a second ([narration.md](narration.md)). A card without words or a logo does not show.
- A Start card adds its seconds to the start of the Final, so every Final time counts from it: `render.json`, the verification report, the subtitle files and `preview --at`. Times in the Edit stay Source seconds.
- No Line of the Take may run into the End card.
