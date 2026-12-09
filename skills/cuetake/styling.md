# Styling a Take

Everything drawn around the page is code or images you write: CueTake fills in defaults and renders what you give it, without validating. Check the result with `preview`; errors name the file and line.

## The Edit's styling

```json
{
  "output": { "width": 3840, "height": 2160, "quality": 22, "shutter": 0.5 },
  "frame": {
    "padding": 0.03, "radius": 12,
    "chrome": { "draw": "browser" },
    "background": [{ "shader": "fluted", "count": 36, "strength": 0.09, "angle": 0 }],
    "effects": [{ "shader": "shadow", "blur": 60, "offset": 24, "opacity": 0.5, "rim": 0.12 }]
  },
  "cursor": { "draw": "arrow", "size": 24, "color": "#ffffff", "press": 0.8, "settle": 0.15 },
  "clickEffect": false,
  "clickSound": { "volume": 0.25 },
  "keycaps": { "draw": "keycaps", "duration": 1.5, "singleKeys": false, "symbols": true, "fontSize": 34, "color": "#ffffff", "cap": "#1f1f23e6", "edge": "#ffffff40", "right": 80, "bottom": 40, "below": null, "align": "right" },
  "subtitles": { "draw": "subtitles", "burn": true, "fontSize": 56, "weight": 600, "color": "#ffffff", "stroke": "#000000", "strokeWidth": 4, "shadow": "#00000066", "shadowBlur": 8, "shadowOffset": 2, "band": "", "padding": 14, "bottom": 40, "below": null },
  "fastForwardBadge": { "draw": "fast-forward", "fontSize": 30, "color": "#ffffff", "background": ["#7c5cff", "#ff5c9a"], "inset": 24 },
  "title": false,
  "tabs": { "transition": "cut", "popupAnimation": { "duration": 0.2, "scale": 0.9 } }
}
```

- `output`: any even width and height; `quality` is the H.264 quantizer, lower is sharper. `shutter` is the fraction of each frame over which motion blurs, as in a film camera: the window blurs while the camera pans and zooms, and the Cursor while it moves, so fast moves read as motion rather than strobing, most visibly at 30 fps. Still frames stay sharp, and motion inside the page, such as scrolling, is not blurred. `0` turns blur off; a higher value up to `1` gives longer streaks. `render.json` counts the frames it blurred.
- `padding` is a fraction of the short side, one number or `[top, right, bottom, left]`; `radius` is in 1080p pixels. The window is as large as fits inside the padding and centered in it; `"align": "top"` puts it at the top of that space instead, so its top stays put whatever the window's proportions. With `padding: 0`, `chrome: false`, `radius: 0` and an output at the viewport's proportions (2880×1800 for 1440×900), the page fills the Final.
- `background` is a list of layers, each drawn over the one before. It stays still while the camera moves the window.
- `effects` are drawn around the window every frame and follow it as the camera zooms and moves, and around each popup window, faded with it. When the camera zooms inside the window's box (`camera.inWindow`, [directing.md](directing.md)), the effects of a window that fills the box stay around it as at zoom 1.
- `chrome`, `cursor` and `clickEffect` take `false` to show nothing. A popup window gets its own chrome, drawn at its width with its own address.
- `tabs` sets how the Final shows Tabs ([scenarios.md](scenarios.md)): `transition` is `"cut"` or `{ "fade": 0.2 }` (seconds) where the window shows another tab, and `popupAnimation` scales a popup window from `scale` and fades it in as it opens and out as it closes, over `duration` seconds; `false` shows it at once. These are Final seconds, unlike the Edit's other times, so a transition keeps its pace through a fast-forward.
- The Cursor takes the shape the page asked for, as the Timeline recorded it, once the page has asked for it at least `settle` seconds or at a press, from the moment it asked. A shape asked for only while the Cursor passes over links and text keeps the one before it, so a move across a list shows no flicker, while a hand (`pointer`) resting on a link or pressing it shows. `0` shows every shape as recorded; any value applies to existing Takes on the next `cuetake render`. CueTake reads `settle` and `press` (the scale it shrinks to around its hotspot while a button is held, springing back on release) itself; `press: false` turns the press off. The Cursor shows from its first move until the camera heads back wide `endWide` before the end, when it fades out; it also fades out while a spotlight shows and where the Scenario hides it (`d.hideCursor`, [scenarios.md](scenarios.md)), which is how to clear it from a result.
- A click shows on the Cursor, so there is no click effect by default. Name one, such as `{ "draw": "spark", "duration": 420, "radius": 32, "length": 16, "count": 8 }`, to add one.
- `clickSound` plays a short, quiet click in the Final as each press goes down and a lighter one, at half its volume, as it comes up, a drag's at its grab and its drop: CueTake's own, a muted tap like a key or a mouse button, or a sound file of yours named by `src` (WAV, MP3, M4A, Ogg or FLAC, relative to the Look or Take, copied with it like other files), which plays at both, so give it one tap, not a whole click. `volume` scales it; 1 plays a file as recorded, so keep a file's volume low. It plays at every press and release except one inside a fast-forward, even where the page sounds the click itself, and at half its volume while a Line speaks, so it never covers the voice; it lowers neither Lines nor Sound. Render reads the presses from the Timeline, so a change applies to an existing Take on the next `cuetake render`. `false` plays none. `render.json` lists where each plays under `clickSound.plays`: `at` in Final seconds, `release` for a button coming up, and `ducked` where a Line lowered it.
- `keycaps` draws each Shortcut the Edit lists ([scenarios.md](scenarios.md)) over the Final, outside the camera. CueTake reads `duration` (seconds shown after the last press; pressing the same keys again meanwhile counts up) itself, fades the keycaps in and out and lifts them into place; a new Shortcut replaces the one showing. A key pressed without Control, Alt, Shift or Meta, such as Escape or Enter, shows only with `singleKeys: true`. The built-in draws the keycaps at the bottom right, `bottom` (1080p pixels) above the Final's bottom edge like the Subtitles, or `below` the window's bottom edge (1080p pixels from it to the top of the keycaps, at camera zoom 1) when it is a number, and `right` from the Final's right edge, or centered across the Final with `align: "center"`. It shows `⌘ ⇧ ⌥ ⌃` and symbols for keys like Enter and Escape; `symbols: false` writes Cmd, Shift, Alt, Ctrl instead. `false` shows none.
- `fastForwardBadge` shows the rate (`⏩ 4×`) over the Final, outside the camera, while it fast-forwards ([scenarios.md](scenarios.md)); CueTake fades it in and out with each span. It reads `minSeconds` (3) itself: a span lasting less than that in the Final, about its length in the Edit divided by its rate plus a few tenths of a second as it eases in and out, shows none, since it would be gone before the viewer could read it; `0` shows one on every span. A span with `"badge": true` shows one whatever its length, one with `"badge": false` none; `false` here shows none at all. The built-in draws a pill centered `inset` (1080p pixels) below the page's top edge at camera zoom 1, under the chrome, or the Desktop's in a Take of Apps, over the title bar of a window that reaches it: `background` is one color, or two for a gradient from left to right, and `color` the arrowheads and rate.
- `subtitles` draws a Narration's Subtitles ([narration.md](narration.md)) over the Final, outside the camera. The built-in draws white text with a black outline (`stroke`, `strokeWidth` in 1080p pixels outside the letters) and a light shadow (`shadow`, `shadowBlur`, `shadowOffset`); `stroke: ""` or `shadow: ""` drops one, and a `band` color such as `"#000000b3"` puts a rounded band behind the rows. The built-in draws its rows over the page, the bottom of their block (the band's edge when one is drawn) `bottom` (1080p pixels) above the Final's bottom edge, or, when `below` is a number, the top of their block `below` the window's bottom edge at camera zoom 1, outside the page when the padding leaves room. A cue over the window that would cover a target the camera frames, or the point a click lands on, while it shows, such as a field typed into at the bottom of the page, moves up, as far from the top as it was from the bottom, unless it would cover another there; `render.json` marks it `top`. A cue outside the window at zoom 1, such as one placed `below` it, covers no target and stays put while the camera zooms. `burn: false` keeps them to the subtitle files. CueTake reads `maxChars` (characters per row; by default what fits 90% of the Final's width at `fontSize`, at most 16 in Chinese, Japanese or Korean and 42 otherwise), `maxRows` (rows per cue, 1) and `minDuration` (seconds, 1) itself. `files: { "font": "brand.woff2" }` sets the font, which burned-in Chinese, Japanese or Korean needs outside macOS.
- `title` styles the Title: the Take's words (`html`, from the Scenario's `title`; [scenarios.md](scenarios.md)) drawn above the window, in the band between the top of the Final and the window, for the whole Final, outside the camera, without animating. It is an item naming a stylesheet, `{ "css": "title" }` or `{ "css": "title.css", "files": { … } }`; see Stylesheet below. `false`, the default, shows none, even when the Take has words: the Edit then keeps them as `{ "html": "…" }`. A Look carries the styling but never the words: `look save` leaves them out, and `look apply` keeps the Take's.

A Look may also name a `viewport`, such as `{ "width": 1280, "height": 960 }` in CSS pixels: the size a page is captured at, which the Edit does not hold, since a Source cannot be reshaped after Capture. Its width decides the page's layout and how large its text is, and its proportions how the window fills the frame inside the padding. `record` captures a page at its Look's viewport unless the Scenario names its own `viewport`; with neither, the page is captured at 1440×900. `look save` from a Take of a page writes the viewport it was captured at. `look apply` and `preview --look` leave a recorded Take's viewport alone: the window is fitted again and the Background shows around it, so another viewport means recording again. It sizes the Desktop of a Take of Apps the same way, in points, shrunk to the largest size with the same proportions where the screen is too small for it; a Scenario's own `viewport` wins there too, and with neither the Desktop is the screen's usable area ([scenarios.md](scenarios.md), Apps).

Some Looks come with CueTake. `look list` shows them with the scope `cuetake`, after the Home's Looks; a project or user Look with the same name hides one, and `look rm` refuses to remove it. Two are for a vertical feed, Douyin, TikTok, Reels or Shorts; name one in the Scenario config's `look` when the user wants a vertical video for social, and, as for any Take for a feed, open it at once ([directing.md](directing.md), Pacing):

- `vertical`, the default for a feed, makes a 1800×3900 Final, 9:19.5, the shape of a current phone's screen, so the feed shows it full screen. A feed fills its screen with any video close to that shape and crops what overflows: a 9:16 Final loses 4–10% of its width on each side on current phones, cutting the window's edges, which a Preview of the whole frame never shows. 9:19.5 is one of the shapes Douyin asks for; a wider one, 2160×4680, is past what H.264 encoders take.
- `vertical-3x4` makes a 2160×2880 Final, 3:4. The feed shows it whole, with bands above and below, at the same size as `vertical`'s window: nothing is cropped on any phone, and it shows larger on a computer, but it does not fill the phone's screen. Use it when the user asks for 3:4 or for no bands of the feed's interface over the video.

Both capture a page at 1280×960 CSS pixels, still the site's desktop layout, and put the window across the width (`padding` of 0.03 at the sides, `align: "top"`); a tall App window stays as large as fits, centered. They record an App on a 1280×960 Desktop too, or the largest size with those proportions on a smaller screen, so a resizable App's window fills the width as a page's does. Sizes and distances below are in 1080p pixels, so 1080 is the frame's width. `vertical` puts the window's top 570 down a frame 2340 tall (`padding` of 0.528 at the top and 0.9 at the bottom), so the Title, window and Subtitles sit together a little above the middle of what the feed leaves clear: its interface covers the top 290, a column of buttons along the right from 860 to 1990, and everything below 1708. `vertical-3x4` puts it 320 down a frame 1440 tall (0.296 at the top, 0.295 at the bottom), a little above the middle. Their camera zooms up to 5 inside the window's box at zoom 1 (`camera: { "maxZoom": 5, "padding": 16, "inWindow": true }`, [directing.md](directing.md)), so the zoomed page never lies under the Title, the Subtitles or the keycaps; at zoom 5 the view is 256 CSS px wide, so a `padding` of 16 leaves a large element room to zoom. Their Title is the built-in one, `top` 301 under `vertical` and 100 under `vertical-3x4`. Their Subtitles sit 40 below the window (`subtitles: { "fontSize": 52, "below": 40 }`), and their keycaps centered below them (`keycaps: { "below": 156, "align": "center" }`), clear of the buttons along the right. The keycaps' `below` is measured from the window too, so it must clear the Subtitle rows: 156 leaves room for one; with a `maxRows` above 1, raise it by about 68 for each further row, which `vertical` has room for above 1708. Everything else is the default styling. Save a Look named `vertical` or `vertical-3x4` to change one for the user.

An **item** names what draws it, `shader`, `draw`, `image` or, for the Title, `css`, as a built-in name or a file path with its extension, relative to the Look or Take. Every other key is a parameter for its code. Images also go in `files: { "photo": "photo.jpg" }`. Changing an item's parameters keeps the rest; naming a new drawing replaces the whole item.

Built-ins are ordinary files: `styles` lists their paths and starting parameters. Copy one to start your own. They are `fluted` and `shadow` (shaders), `browser`, `browser-dark`, `macos` and `macos-dark` (chrome), `arrow` and `arrow-thin` (cursors drawn from Phosphor icons, with a bold or thin dark edge: default, pointer, text, crosshair, grab, grabbing, move, not-allowed, the resize shapes, and wait and progress as a spinning ball) and `dot` (a dot whatever the page asks for), `spark` (click effect), `keycaps`, `subtitles`, `fast-forward` (the fast-forward badge) and `title` (the Title's stylesheet).

## Shaders: `background` and `effects`

Write only the body of a GLSL ES 3.0 fragment shader, with `main()` writing premultiplied `color`. CueTake declares:

- `uResolution` (output pixels), `uUnit` (output pixels per 1080p pixel), `uBrand` (the page's brand color, RGB 0–1).
- `uWindow` (window left, top, width, height in output pixels), `uRadius` (its corner radius), `uZoom` (camera zoom, 1 for the Background).
- `uPrevious`: the layers below for a Background layer, the whole Background for an effect. Read it with `previous(px)`.
- `uPage`: the page's first frame for the Background, the current frame for effects, sampled by 0–1 UV from the top left.
- `pixel()` (this pixel, from the top left) and `windowDistance(px)` (signed distance to the window's rounded edge).
- Each parameter as a uniform with its own name: a number or boolean is `float`, 2–4 numbers a `vec2`–`vec4`, `"#rrggbb"` a `vec3`. A parameter named like a declared uniform, such as `uBrand`, sets it instead.
- Each image in `files` as a `sampler2D` with its name, plus `<name>Size` in pixels.

Scale sizes by `uUnit` (and `uZoom` in effects), so Previews at 1080p match the 4K Final.

```glsl
// halo.glsl, used as { "shader": "halo.glsl", "tint": "#7c3aed", "spread": 0.07 }
void main() {
  float d = max(windowDistance(pixel()), 0.0) / uResolution.y;
  color = vec4(vec3(0.03) + tint * exp(-d / spread), 1.0);
}
```

## Drawing code: `chrome`, `cursor`, `clickEffect`, `keycaps`, `subtitles`, `fastForwardBadge`

An ES module drawing on a 2D canvas in CSS pixels. `params` holds the item's parameters, and `files` its images (as `<img>`) and fonts (`.woff2`, `.ttf`…, registered under their key as a font family).

- Chrome: `export const height` (CSS px), `export function draw(ctx, { width, height, radius, url, params, files })`. CueTake clips it to the window's rounded top.
- Cursor: `export const shapes = { default: { width, height, hotspot: [x, y] }, pointer: { … }, … }`, a box for each shape it draws, keyed by CSS cursor keyword, in its own units; a box with `frames: n` loops once a second through n pictures. `export function draw(ctx, { shape, phase, params, files })` draws one shape in its box's units, `phase` (0 to 1) of the way through its loop. The item's `size` sets the default shape's width in CSS px, and the other shapes share its scale. A shape the cursor does not draw shows as a close one (`progress` as `wait`, `col-resize` as `ew-resize`) or as `default`. Each picture is drawn once; CueTake scales and fades it.
- Click effect: `export const reach` (CSS px around the click, or a function of `params`), `export function draw(ctx, { progress, params, files, cursor })` with the origin at the click and `progress` from 0 to 1 over `duration` ms.
- Keycaps: `export function draw(ctx, { width, height, window, page, keys, count, params, files })` over the whole Final in 1080p pixels, once per Shortcut and again when `count` (how many times its keys were pressed in a row) goes up. `keys` are the held modifiers in macOS order, `Control`, `Alt`, `Shift`, `Meta`, then the key as the DOM names it: a capital letter or digit, `Enter`, `Escape`, `ArrowUp`, `Space`.
- Subtitles: `export function draw(ctx, { width, height, window, page, rows, params, files })` over the whole Final in 1080p pixels (1920×1080 for a 16:9 Final, 1080×1920 for a 9:16 one), once per cue; `rows` are the cue's lines of text. A font in `files` is its key: the built-in uses `files.font` when given.
- Fast-forward badge: `export function draw(ctx, { width, height, window, page, rate, params, files })` over the whole Final in 1080p pixels, once per rate; `rate` is the span's rate.
- Keycaps, Subtitles and the fast-forward badge receive `window`, `{ x, y, width, height }`: the window's box, its chrome included, at camera zoom 1 in the same 1080p pixels, so they can place themselves by the window, such as below it; `page` is the box of the page below the chrome. For a Take of Apps both are the Desktop's box, unless the Edit names a chrome.

An image works in place of code: chrome as wide as the window (`height` optional), a cursor with `hotspot` and `size` (its only shape, shown whatever the page asks for), a click effect that fades out.

## Stylesheet: `title`

The Title is a page of its own, laid out by Chromium once per Render and Preview and drawn as a still image: its body is the band above the window, in 1080p pixels (1080 wide and 570 tall under `vertical`), and the words sit in `<div class="title">`, so bold words, colors, gradients, glows and bands behind them are plain CSS. Each parameter of the item is a custom property on `:root`, such as `var(--fontSize)` (a number, without a unit) or `var(--color)`; each font in `files` is a font family named by its key, and each other file a custom property holding its `url()`, such as `background-image: var(--texture)`. The built-in `title` centers the words in the band, below `top`: `{ "css": "title", "fontSize": 56, "weight": 700, "color": "#ffffff", "shadow": "0 4px 16px #00000099", "top": 240 }`. Copy `title.css` to start your own:

```css
/* brand.css, used as { "css": "brand.css", "files": { "brand": "Inter-Bold.woff2" } } */
html, body { margin: 0; height: 100%; }
body { display: flex; align-items: center; justify-content: center; padding-top: 240px; box-sizing: border-box; }
.title { font: 700 60px brand; color: white; }
.title b { background: linear-gradient(90deg, #f472b6, #60a5fa); -webkit-background-clip: text; color: transparent; }
```

## Files and the network

The render page has no network, nor has the Title's page: a Render or Preview that fetches anything else, such as a stylesheet's `@import url(https://…)` or a web font, fails and names it. Download any font or image the styling needs next to the Look or candidate file and name it by relative path. Files travel with the styling: `look apply` and `record --look` copy them into the Take's `styles/` folder, and `look save` keeps them in a folder Look.
