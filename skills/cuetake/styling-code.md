# Writing styling code

Everything drawn around the page is code or images you can write. CueTake renders what you give it without validating: check the result with `preview`, whose errors name the file and line.

**Start from a built-in.** They are ordinary files: `styles` lists each one's path and starting parameters. Copy the one closest to what you want.

**An item** names its code by file path with its extension, relative to the Look or Take: `{ "shader": "halo.glsl", "tint": "#7c3aed" }`. Every other key is a parameter for the code. Images and fonts go in `files: { "photo": "photo.jpg" }`. Changing an item's parameters keeps the rest; naming new code replaces the whole item.

**No network.** A Render or Preview that fetches anything, such as a stylesheet's `@import url(https://…)` or a web font, fails and names it. Download the file next to the Look and name it by relative path.

## Shaders: `background` and `effects`

Write only the body of a GLSL ES 3.0 fragment shader, with `main()` writing premultiplied `color`. CueTake declares:

| Name | Meaning |
| --- | --- |
| `uResolution` | Output pixels. |
| `uUnit` | Output pixels per 1080p pixel. |
| `uBrand` | The page's brand color, RGB 0–1. |
| `uWindow`, `uRadius` | The window's left, top, width, height in output pixels, and its corner radius. |
| `uZoom` | Camera zoom; 1 for the Background. |
| `previous(px)` | The layers below, for a Background layer; the whole Background, for an effect. |
| `uPage` | The page's first frame for the Background, the current frame for effects; sampled by 0–1 UV from the top left. |
| `pixel()` | This pixel, from the top left. |
| `windowDistance(px)` | Signed distance to the window's rounded edge. |

- Each parameter is a uniform with its own name: a number or boolean is a `float`, 2–4 numbers a `vec2`–`vec4`, `"#rrggbb"` a `vec3`. A parameter named like a declared uniform, such as `uBrand`, sets it instead.
- Each image in `files` is a `sampler2D` with its name, plus `<name>Size` in pixels.
- Scale sizes by `uUnit` (and by `uZoom` in effects), so a Preview at 1080p matches the 4K Final.

```glsl
// halo.glsl, used as { "shader": "halo.glsl", "tint": "#7c3aed", "spread": 0.07 }
void main() {
  float d = max(windowDistance(pixel()), 0.0) / uResolution.y;
  color = vec4(vec3(0.03) + tint * exp(-d / spread), 1.0);
}
```

## Drawing code: `chrome`, `cursor`, `clickEffect`, `keycaps`, `subtitles`, `fastForwardBadge`

An ES module drawing on a 2D canvas. `params` holds the item's parameters, and `files` its images (as `<img>`) and fonts (registered as a font family under their key).

| Item | Exports | Draws in |
| --- | --- | --- |
| Chrome | `height` (CSS px, or a function of `params`) and `draw(ctx, { width, height, radius, url, tabs, params, files })` | CSS pixels; clipped to the window's rounded top |
| Cursor | `shapes` and `draw(ctx, { shape, phase, params, files })` | The shape's own box |
| Click effect | `reach` (CSS px around the click, or a function of `params`) and `draw(ctx, { progress, params, files, cursor })` | CSS pixels, origin at the click; `progress` runs 0 to 1 over `duration` ms |
| Keycaps | `draw(ctx, { width, height, window, page, keys, name, count, backdrop, params, files })` | The whole Final, 1080p pixels |
| Subtitles | `draw(ctx, { width, height, window, page, rows, params, files })` | The whole Final, 1080p pixels |
| Fast-forward badge | `draw(ctx, { width, height, window, page, rate, params, files })` | The whole Final, 1080p pixels |

- **Chrome tabs.** In a Take that opens a new tab, `tabs` lists the window's tabs in the order they opened, each `{ title, favicon, front, next }`: `front` marks the tab the window shows, and `next` rises from 0 to 1 on the tab a switch heads for. Otherwise `tabs` is null and the chrome shows `url`. When it draws tabs, `draw` returns each tab's box, `[{ x, y, width, height }]`, in the same order: a switch's Cursor presses the middle of that box.
- **Cursor shapes.** `shapes = { default: { width, height, hotspot: [x, y] }, pointer: { … }, … }`, keyed by CSS cursor keyword. A box with `frames: n` loops once a second through n pictures, and `phase` (0 to 1) says how far through. The item's `size` sets the default shape's width in CSS px; the other shapes share its scale. A shape the cursor does not draw shows as a close one, or as `default`.
- **Keycaps.** Drawn once per Shortcut, and again when `count` (presses in a row) goes up. `keys` are the held modifiers in macOS order (`Control`, `Alt`, `Shift`, `Meta`), then the key as the DOM names it (`K`, `Enter`, `ArrowUp`, `Space`). `backdrop` is how light the Final is behind them, from 0 to 1.
- **Subtitles.** Drawn once per cue; `rows` are its lines of text. The built-in uses `files.font` when given.
- **`window` and `page`** are `{ x, y, width, height }` at camera zoom 1: the window with its chrome, and the page below the chrome. Use them to place a drawing by the window, such as below it.

An image works in place of code: chrome as wide as the window, a cursor with `hotspot` and `size` (its only shape), or a click effect that fades out.

## Stylesheets and their shaders: `title`, `startCard`, `endCard`

A stylesheet lays the item out in layers; a shader then composes those layers every frame.

**Layout.** Each is a page of its own, laid out once per Render, in 1080p pixels.

| Item | Body | Markup |
| --- | --- | --- |
| Title | The band above the window (1080×570 under `vertical`) | `<div class="title">` holding the words |
| Card | The whole Final (1920×1080 for 16:9, 1080×2340 under `vertical`; tell them apart with `@media (orientation: portrait)`) | `<div class="start-card">` or `<div class="end-card">`, holding `<img class="logo">` and `<div class="words">` |

- Each parameter is a custom property on `:root`: `var(--fontSize)` (a number without a unit), `var(--color)`.
- Each font in `files` is a font family named by its key; each other file is a custom property holding its `url()`.
- `--accent` is the Background's hue lit bright; an item's own `accent` parameter wins.
- On a card, `--subtitleBand` is how many pixels at the bottom to leave for the Subtitles of its Lines, or 0.

**Layers.** An element the stylesheet gives `--layer` (any value), or the words mark `data-layer`, is a layer of its own. Whatever no layer holds is the base. Each becomes a texture, the base first, then the others in document order, at most 8.

**Shader.** Written like a Background shader, with those uniforms plus:

| Name | Meaning |
| --- | --- |
| `uTime`, `uDuration` | Seconds since it appeared, and how long it shows. |
| `uAccent`, `uRegion` | `--accent` as RGB 0–1, and its box in output pixels (left, top, width, height). |
| `LAYERS`, `layerAt(i, px, blur)` | How many layers, and layer `i` at output pixel `px`, premultiplied, blurred by about `blur` output pixels. |
| `uLayerRect[i]`, `uLayerBox[i]` | The layer's texture box, and its element as laid out, in output pixels. |
| `backgroundAt(px, blur)` | The Background. |
| `takeAt(px, blur)` | On a card: the Take's first frame (Start card) or last frame (End card), without the Background. A Start card's last frame should show it as it is, since the Take starts from it. |

The stylesheet and shader share the item's parameters, so name them apart from GLSL's own functions, such as `mix` or `step`.

```css
/* brand.css, used as { "css": "brand.css", "files": { "brand": "Inter-Bold.woff2" } } */
html, body { margin: 0; height: 100%; }
body { display: flex; align-items: center; justify-content: center; padding-top: 240px; box-sizing: border-box; }
.title { font: 700 60px brand; color: white; }
.title b { --layer: 1; background: linear-gradient(90deg, #f472b6, var(--accent)); -webkit-background-clip: text; color: transparent; }
```

```glsl
// drop.glsl, used as { "css": "brand.css", "shader": "drop.glsl", "fall": 40 }: each layer drops into place.
void main() {
  vec2 px = pixel();
  vec4 c = vec4(0.0);
  for (int i = 0; i < LAYERS; i++) {
    float e = smoothstep(0.0, 1.0, uTime - 0.2 * float(i));
    vec4 l = layerAt(i, px + vec2(0.0, (1.0 - e) * fall * uUnit), 0.0) * e;
    c = l + c * (1.0 - l.a);
  }
  color = c;
}
```
