/**
 * Runs inside Chromium (see render.js). Source → VideoDecoder → WebGL2 → VideoEncoder (H.264) →
 * MP4, streamed back to Node in chunks.
 *
 * Each output frame is the Background (drawn once, still in output pixels), the window effects (drawn
 * every frame around the window as the camera moves it), the page, then the chrome; each popup window
 * over it the same way; then click effects and the Cursor, and outside the camera the Subtitles and
 * keycaps, under them the Title; before the Take, the Start card, and after it, the End card (cards.js), over
 * the whole Final. The Title and cards are laid out by a stylesheet in layers and animated by a shader that composes them (loadSheet). Masks (masks.js) blur, cover or highlight parts of a page as it is drawn, and spotlights dim the windows
 * and the Background around parts of them, all in one pass after the last window. Everything but the pages and masks is agent-written shaders, drawing code or images (ADR 0005). Each
 * Tab has its own Source (ADR 0008); tabs.js says which show at each moment. A Take of Apps has one Tab,
 * its Desktop, drawn once per App window showing (desktop.js), each clipped to its frame with its own
 * effects, so the Background shows between them (ADR 0009).
 *
 * Spaces: camera crops are CSS pixels of the viewport, the window's, which each Tab's input is moved
 * into (tabs.js); the Source textures are sampled by UV only;
 * "stage" is the Final's pixels at camera zoom 1, laid out by stage.js.
 *
 * Times: the Timeline and the Edit are in Source time, the Final in its own, and time-map.js maps
 * between them, the Final counting from its Start card. The page's own motion (the Source, the Cursor, click effects) plays at the Final
 * moment's Source time, so it fast-forwards with the page; the camera, keycaps, Subtitles and audio
 * keep their pace in Final time.
 */
import * as MB from '/mediabunny.js';
import { READ_FOR } from '/camera.js';
import { finalCamera } from '/final-camera.js';
import { cameraReport } from '/camera-report.js';
import { cursorHiddenAt, cursorHiddenSpans, cursorTrack, hiddenWhileTyping, drawnShape, presses, sparksAt } from '/cursor.js';
import { layout, windowBox, pageBox, unitOf, outputSize, cameraStage, zoomArea, cameraView, onScreen as screenAt, cueOnTop, previewSheet, brandColor, accentColor } from '/stage.js';
import { burnsIn } from '/narration.js';
import { keycapTrack } from '/shortcuts.js';
import { badgeAt, retimed } from '/time-map.js';
import { CARDS, cardProblems, finalCues, finalTiming, lineReport } from '/cards.js';
import { loopCrop, loopCursor, loopHidden } from '/loop.js';
import { gifWriter } from '/gif.js';
import { cropAt, exposure, moments, shutterOf } from '/shutter.js';
import { mergedPast, maskProblems, maskTrack } from '/masks.js';
import { DRIFT, follower } from '/follow.js';
import { drawnWindows, windowsAt } from '/desktop.js';
import { stripSwitches, tabStrip } from '/tabs.js';
import { SOUND_FADE, SOUND_LAG, audioPowers, heardInFinal, soundProblems } from '/sound.js';
import { RELEASE, UNDER_LINE, clickPlays, clickSamples, clickSoundProblems } from '/click-sound.js';
import { firstEncoder } from '/encoders.js';

const VERTEX = `#version 300 es
in vec2 p; void main() { gl_Position = vec4(p, 0, 1); }`;
/** Prepended to every agent shader, whose own source then starts at line 1. */
const SHADER_HEADER = `#version 300 es
precision highp float;
uniform vec2 uResolution;      // output pixels
uniform float uUnit;           // output pixels per 1080p pixel
uniform vec3 uBrand;           // the page's brand color, RGB 0–1
uniform sampler2D uPrevious;   // Background layers: the layers below; window effects: the Background
uniform sampler2D uPage;       // the page: its first frame for Background layers, the current one for window effects
uniform vec4 uWindow;          // the window (chrome + page) in output pixels: left, top, width, height
uniform float uRadius;         // the window's corner radius in output pixels
uniform float uZoom;           // the camera zoom; 1 for Background layers
out vec4 color;                // premultiplied RGBA
#define main cuetakeMain
vec2 pixel() { return vec2(gl_FragCoord.x, uResolution.y - gl_FragCoord.y); }
vec4 previous(vec2 px) { return texture(uPrevious, vec2(px.x, uResolution.y - px.y) / uResolution); }
float windowDistance(vec2 px) {
  vec2 q = abs(px - uWindow.xy - uWindow.zw * 0.5) - (uWindow.zw * 0.5 - uRadius);
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - uRadius;
}
`;
const HEADER_UNIFORMS = new Set(['uResolution', 'uUnit', 'uBrand', 'uPrevious', 'uPage', 'uWindow', 'uRadius', 'uZoom', 'uOpacity']);
/** Appended to every agent shader: CueTake fades its output, such as a popup window's shadow as it opens. */
const SHADER_FOOTER = `
#undef main
uniform float uOpacity;
void main() { cuetakeMain(); color *= uOpacity; }`;
/** The most layers a Title or card lays out, what no layer holds included: each is a texture of its shader's. */
const MAX_LAYERS = 8;
/** What a Title's or card's shader is given besides SHADER_HEADER, for its `count` layers. */
const SHEET_UNIFORMS = ['uTime', 'uDuration', 'uAccent', 'uRegion', 'uBackground', 'uTake', 'uLayerRect', 'uLayerBox', 'LAYERS'];
const sheetHeader = count => `uniform float uTime;           // seconds since it appeared
uniform float uDuration;       // seconds it shows
uniform vec3 uAccent;          // the accent: the Background's hue, lit, RGB 0–1
uniform vec4 uRegion;          // its box in output pixels: left, top, width, height
uniform sampler2D uBackground; // the Background
uniform sampler2D uTake;       // a card: the Take's first frame (Start card) or last (End card), without the Background; the Title: nothing
#define LAYERS ${count}
uniform vec4 uLayerRect[${Math.max(count, 1)}];   // each layer's texture in output pixels
uniform vec4 uLayerBox[${Math.max(count, 1)}];    // each layer's element as laid out, in output pixels
${Array.from({ length: count }, (_, i) => `uniform sampler2D uLayer${i};`).join('\n')}
// A tent of nine samples about \`blur\` texels across, from the mip level that leaves no blocks between them.
vec4 blurred(sampler2D t, vec2 uv, float blur) {
  if (blur <= 1.0) return textureLod(t, uv, 0.0);
  vec2 d = 0.5 * blur / vec2(textureSize(t, 0));
  float lod = max(log2(blur) - 1.5, 0.0);
  vec4 edges = textureLod(t, uv + vec2(d.x, 0.0), lod) + textureLod(t, uv - vec2(d.x, 0.0), lod) + textureLod(t, uv + vec2(0.0, d.y), lod) + textureLod(t, uv - vec2(0.0, d.y), lod);
  vec4 corners = textureLod(t, uv + d, lod) + textureLod(t, uv - d, lod) + textureLod(t, uv + vec2(d.x, -d.y), lod) + textureLod(t, uv + vec2(-d.x, d.y), lod);
  return (4.0 * textureLod(t, uv, lod) + 2.0 * edges + corners) / 16.0;
}
vec4 layerAt(int i, vec2 px, float blur) {
  vec4 r = uLayerRect[i];
  vec2 uv = (px - r.xy) / r.zw;
  if (!(uv.x >= 0.0 && uv.y >= 0.0 && uv.x <= 1.0 && uv.y <= 1.0)) return vec4(0.0);
${Array.from({ length: count }, (_, i) => `  if (i == ${i}) return blurred(uLayer${i}, uv, blur);`).join('\n')}
  return vec4(0.0);
}
vec4 backgroundAt(vec2 px, float blur) { return blurred(uBackground, vec2(px.x, uResolution.y - px.y) / uResolution, blur); }
vec4 takeAt(vec2 px, float blur) { return blurred(uTake, vec2(px.x, uResolution.y - px.y) / uResolution, blur); }
`;
// An image layer is drawn over the layers below it.
const IMAGE_LAYER = `uniform sampler2D image;
void main() { vec4 top = texture(image, pixel() / uResolution); color = top + previous(pixel()) * (1.0 - top.a); }`;
const BLIT = `#version 300 es
precision highp float;
uniform sampler2D uImage; uniform vec2 uRes; uniform float uAlpha; out vec4 color;
void main() { color = texture(uImage, gl_FragCoord.xy / uRes) * uAlpha; }`;
// Rounded boxes in stage pixels, shared by the page and the spotlight.
const ROUNDED_BOX = `
float roundedBox(vec2 p, vec4 rect, float r) {
  vec2 q = abs(p - rect.xy - rect.zw * 0.5) - (rect.zw * 0.5 - r);
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}`;
/** How many boxes one pass of the page or a spotlight takes; more are merged into the last (masks.js). */
const MASK_BOXES = 32;
// A page inside its window's rounded rectangle, below the chrome, under the camera. Its masked boxes
// are drawn with it, so they fade with the page: blurs and covers replace the page where they sit, so a
// page fading in or out never shows what they hide, and highlights then tint it, over them. Each box has
// a style: its corner radius, its shade (SHADES) and a blur's mip level; and a color, a cover's or a
// highlight's, with its mask's opacity as its alpha. Highlights tint once, by the strongest of the
// bands over a pixel, in the color of the last of them.
const PAGE = `#version 300 es
precision highp float;
uniform vec2 uRes; uniform vec3 uCam; uniform vec4 uPage; uniform vec4 uWindow; uniform float uRadius; uniform float uAlpha;
uniform sampler2D uSource;
uniform int uMaskedBoxes; uniform vec4 uMaskedRect[${MASK_BOXES}]; uniform vec4 uMaskedStyle[${MASK_BOXES}]; uniform vec4 uMaskedColor[${MASK_BOXES}];
out vec4 color;
${ROUNDED_BOX}
// A Gaussian over 7×7 taps of a mip level, two taps to a standard deviation: unreadable, and cheap at any size.
vec3 blurred(vec2 uv, float lod) {
  vec2 step = exp2(lod) / vec2(textureSize(uSource, 0));
  vec3 sum = vec3(0.0); float total = 0.0;
  for (int i = -3; i <= 3; i++) for (int j = -3; j <= 3; j++) {
    float w = exp(-float(i * i + j * j) / 8.0);
    sum += textureLod(uSource, clamp(uv + vec2(i, j) * step, 0.0, 1.0), lod).rgb * w; total += w;
  }
  return sum / total;
}
void main() {
  vec2 pixel = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec2 stage = (pixel - uRes * 0.5) / uCam.z + uCam.xy;
  float inside = clamp(0.5 - roundedBox(stage, uWindow, uRadius) * uCam.z, 0.0, 1.0);
  if (inside <= 0.0 || stage.y < uPage.y) discard;
  vec2 uv = clamp((stage - uPage.xy) / uPage.zw, 0.0, 1.0);
  vec3 rgb = texture(uSource, uv).rgb;
  float tint = 0.0; vec4 tinted = vec4(0.0);
  for (int i = 0; i < ${MASK_BOXES}; i++) {
    if (i >= uMaskedBoxes) break;
    vec4 r = uMaskedRect[i], style = uMaskedStyle[i];
    float covered = clamp(0.5 - roundedBox(stage, r, min(style.x, 0.5 * min(r.z, r.w))) * uCam.z, 0.0, 1.0);
    if (covered <= 0.0) continue;
    if (style.y < 1.5) rgb = mix(rgb, style.y > 0.5 ? uMaskedColor[i].rgb : blurred(uv, style.z), covered);
    else { tint = max(tint, covered * uMaskedColor[i].a); tinted = vec4(uMaskedColor[i].rgb, style.y); }
  }
  if (tint > 0.0) rgb = mix(rgb, tinted.a > 2.5 ? 1.0 - (1.0 - rgb) * (1.0 - tinted.rgb) : rgb * tinted.rgb, tint);
  color = vec4(rgb, 1.0) * inside * uAlpha;
}`;
/** The page's shade of each masked box: a blur, a cover, or a highlight by its blend. */
const SHADES = { blur: 0, cover: 1, multiply: 2, screen: 3 };
// Every spotlight showing, in one pass: the frame dimmed by `uColor.a`, and lit inside its boxes by their
// weight, the light falling off over their feather in stage pixels across the edge. Boxes melt into one
// region where they come within half a box's join of another, joined by curves as wide as it (a smooth
// minimum of their distances), so a tooltip and its trigger light as one shape and boxes further apart
// light alone. Each box's style is its corner radius, its feather, its weight and its join.
const SPOTLIGHT = `#version 300 es
precision highp float;
uniform vec2 uRes; uniform vec3 uCam; uniform int uCount; uniform vec4 uRects[${MASK_BOXES}]; uniform vec4 uStyles[${MASK_BOXES}];
uniform vec4 uColor;
out vec4 color;
${ROUNDED_BOX}
void main() {
  vec2 pixel = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec2 stage = (pixel - uRes * 0.5) / uCam.z + uCam.xy;
  float d = 1e9, weight = 0.0, soft = 0.0;
  for (int i = 0; i < ${MASK_BOXES}; i++) {
    if (i >= uCount) break;
    vec4 r = uRects[i], style = uStyles[i];
    float box = roundedBox(stage, r, min(style.x, 0.5 * min(r.z, r.w))), join = max(style.w, 1e-3);
    // How much of the region here is the regions before (1) rather than this box (0); the weight and the
    // feather blend the same way.
    float before = clamp(0.5 + 0.5 * (box - d) / join, 0.0, 1.0);
    d = mix(box, d, before) - join * before * (1.0 - before);
    weight = mix(style.z, weight, before);
    soft = mix(max(style.y, 1.0 / uCam.z) * 0.5, soft, before);
  }
  // The light falls off across the region's edge, half inside it and half out.
  float lit = weight * (1.0 - smoothstep(-soft, soft, d));
  float a = uColor.a * (1.0 - lit);
  color = vec4(uColor.rgb * a, a);
}`;

/**
 * The spotlights showing (`{ rects, corner, feather, join, color, dim, opacity }`, in stage pixels) as one
 * pass, so none dims another's region: the frame dims as much as the strongest, in its color, and each
 * lights its boxes as far as it has eased in beside the furthest. Null when none dims.
 */
function spotlightPass(lights) {
  const strongest = lights.reduce((a, b) => (b.dim * b.opacity > a.dim * a.opacity ? b : a), lights[0]);
  if (!strongest || strongest.dim * strongest.opacity <= 0) return null;
  const furthest = Math.max(...lights.map(light => light.opacity));
  const boxes = mergedPast(lights.flatMap(light => light.rects.map(([x, y, width, height]) => ({ rect: { x, y, width, height }, light }))), MASK_BOXES);
  return {
    count: boxes.length, rects: new Float32Array(boxes.flatMap(({ rect }) => [rect.x, rect.y, rect.width, rect.height])),
    styles: new Float32Array(boxes.flatMap(({ light }) => [light.corner, light.feather, light.opacity / furthest, light.join])),
    color: [...strongest.color, strongest.dim * strongest.opacity],
  };
}
// A layer drawn over a clear one, kept inside the rounded box the camera zooms inside (stage.zoomBox),
// or with `uOutside` 1 kept outside it.
const BOX_CLIP = `#version 300 es
precision highp float;
uniform sampler2D uImage; uniform vec2 uRes; uniform vec4 uBox; uniform float uRadius; uniform float uOutside; out vec4 color;
${ROUNDED_BOX}
void main() {
  vec2 pixel = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  float inside = clamp(0.5 - roundedBox(pixel, uBox, uRadius), 0.0, 1.0);
  color = texture(uImage, gl_FragCoord.xy / uRes) * mix(inside, 1.0 - inside, uOutside);
}`;
// Sprites (chrome, cursor, click effects) are premultiplied textures placed by a stage rectangle under the camera.
const SPRITE_VERTEX = `#version 300 es
in vec2 p;
uniform vec2 uRes; uniform vec3 uCam; uniform vec4 uRect;
out vec2 uv;
void main() {
  vec2 pixel = (uRect.xy + p * uRect.zw - uCam.xy) * uCam.z + uRes * 0.5;
  gl_Position = vec4(pixel.x / uRes.x * 2.0 - 1.0, 1.0 - pixel.y / uRes.y * 2.0, 0, 1);
  uv = p;
}`;
const SPRITE_FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D uSprite; uniform float uAlpha;
in vec2 uv; out vec4 color;
void main() { color = texture(uSprite, uv) * uAlpha; }`;

// Item keys CueTake reads itself; every other key is a parameter for the item's shader or drawing code.
// render.js keeps those a stylesheet shares as ITEM_KEYS; neither module can import the other.
const OWN_KEYS = new Set(['shader', 'draw', 'image', 'css', 'html', 'logo', 'files', 'ref', 'kind', 'url', 'shaderUrl']);
const SLOT_KEYS = new Set(['size', 'hotspot', 'press', 'duration', 'singleKeys', 'reach', 'height', 'burn', 'maxChars', 'maxRows', 'minDuration', 'minSeconds', 'seconds']);
const paramsOf = item => Object.fromEntries(Object.entries(item).filter(([key]) => !OWN_KEYS.has(key) && (item.kind === 'shader' || !SLOT_KEYS.has(key))));
const fail = (item, error) => new Error(`${item.ref}: ${error?.message ?? error}`);

/** A parameter as a GLSL uniform: numbers and booleans are floats, 2–4 numbers a vector, '#rrggbb(aa)' a color. */
function uniformOf(value) {
  if (typeof value === 'number') return ['float', [value]];
  if (typeof value === 'boolean') return ['float', [value ? 1 : 0]];
  if (Array.isArray(value) && value.length >= 2 && value.length <= 4 && value.every(n => typeof n === 'number')) return [`vec${value.length}`, value];
  if (typeof value === 'string' && /^#([0-9a-f]{6}|[0-9a-f]{8})$/i.test(value)) {
    const channels = value.slice(1).match(/../g).map(h => parseInt(h, 16) / 255);
    return [`vec${channels.length}`, channels];
  }
  return null;
}

async function loadImage(item, url) {
  const image = new Image();
  image.src = url;
  try { await image.decode(); } catch { throw fail(item, `${url.split('/').pop()} is not an image the browser can open`); }
  return image;
}
const FONT = /\.(woff2?|ttf|otf)$/i;
/** An item's `files` for drawing code: images as <img> elements, fonts registered under their key. */
async function loadFiles(item) {
  const loaded = {};
  for (const [name, url] of Object.entries(item.files ?? {})) {
    if (FONT.test(url)) {
      const face = new FontFace(name, `url(${url})`);
      try { await face.load(); } catch (error) { throw fail(item, error); }
      document.fonts.add(face); loaded[name] = name;
    } else loaded[name] = await loadImage(item, url);
  }
  return loaded;
}
async function loadModule(item) {
  try { return await import(item.url); } catch (error) { throw fail(item, error); }
}
const canvas2d = (width, height) => {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(width)); canvas.height = Math.max(1, Math.ceil(height));
  return canvas.getContext('2d');
};

/** The compositor for one stage: the Background drawn once, then per frame each window's effects, page and chrome, and sprites. */
function createCompositor(stage, brand) {
  const { width, height } = stage, unit = unitOf(stage);
  const canvas = new OffscreenCanvas(width, height);
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false });
  const compile = (type, text, item) => {
    const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw item ? fail(item, gl.getShaderInfoLog(s).trim()) : new Error(gl.getShaderInfoLog(s));
    return s;
  };
  const program = (vertex, fragment, item) => {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl.VERTEX_SHADER, vertex, item)); gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fragment, item));
    gl.bindAttribLocation(p, 0, 'p');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw item ? fail(item, gl.getProgramInfoLog(p)) : new Error(gl.getProgramInfoLog(p));
    gl.useProgram(p);
    for (const name of ['uRes', 'uResolution']) gl.uniform2f(gl.getUniformLocation(p, name), width, height);
    return { p, camera: gl.getUniformLocation(p, 'uCam'), uniform: name => gl.getUniformLocation(p, name) };
  };
  const quad = corners => {
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(corners), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    return vao;
  };
  const texture = (filter = gl.LINEAR_MIPMAP_LINEAR) => {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  };
  const imageTexture = image => {
    const t = texture(); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image); gl.generateMipmap(gl.TEXTURE_2D);
    return t;
  };
  const bind = (unitIndex, t) => { gl.activeTexture(gl.TEXTURE0 + unitIndex); gl.bindTexture(gl.TEXTURE_2D, t); };
  const fullScreen = quad([-1, -1, 1, -1, -1, 1, 1, 1]), unitQuad = quad([0, 0, 1, 0, 0, 1, 1, 1]);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.viewport(0, 0, width, height);

  const pageProgram = program(VERTEX, PAGE), spotlightProgram = program(VERTEX, SPOTLIGHT);
  const blitProgram = program(VERTEX, BLIT), clipProgram = program(VERTEX, BOX_CLIP);
  gl.uniform4f(clipProgram.uniform('uBox'), stage.zoomBox.x, stage.zoomBox.y, stage.zoomBox.w, stage.zoomBox.h); gl.uniform1f(clipProgram.uniform('uRadius'), stage.radius);
  const spriteProgram = program(SPRITE_VERTEX, SPRITE_FRAGMENT), spriteRect = spriteProgram.uniform('uRect'), spriteAlpha = spriteProgram.uniform('uAlpha');

  /**
   * An agent shader with its parameters declared and set, and its `files` bound from texture unit 2; `header`
   * declares more, and a parameter named like one of `taken` is not a uniform.
   */
  async function agentProgram(item, source, header = '', taken = new Set()) {
    const params = Object.entries(paramsOf(item)).map(([name, value]) => [name, uniformOf(value)]).filter(([name, u]) => u && /^[A-Za-z_]\w*$/.test(name) && !taken.has(name));
    const images = await Promise.all(Object.entries(item.files ?? {}).filter(([name]) => !taken.has(name)).map(async ([name, url]) => [name, await loadImage(item, url)]));
    const declarations = [
      header,
      ...params.filter(([name]) => !HEADER_UNIFORMS.has(name)).map(([name, [type]]) => `uniform ${type} ${name};`),
      ...images.flatMap(([name]) => [`uniform sampler2D ${name};`, `uniform vec2 ${name}Size;`]),
    ].join('\n');
    const p = program(VERTEX, `${SHADER_HEADER}${declarations}\n#line 1\n${source}\n${SHADER_FOOTER}`, item);
    gl.uniform1f(p.uniform('uUnit'), unit); gl.uniform3f(p.uniform('uBrand'), ...brand); gl.uniform1f(p.uniform('uOpacity'), 1);
    gl.uniform1i(p.uniform('uPrevious'), 0); gl.uniform1i(p.uniform('uPage'), 1);
    for (const [name, [type, values]] of params) gl[`uniform${type === 'float' ? 1 : type.at(-1)}fv`](p.uniform(name), values);
    const textures = images.map(([name, image], i) => {
      gl.useProgram(p.p); gl.uniform1i(p.uniform(name), 2 + i); gl.uniform2f(p.uniform(`${name}Size`), image.naturalWidth, image.naturalHeight);
      return imageTexture(image);
    });
    return { ...p, textures };
  }
  const shaderSource = async item => {
    const response = await fetch(item.url);
    if (!response.ok) throw fail(item, `could not be read (${response.status})`);
    return response.text();
  };
  /** Draws one program over the full screen with uPrevious and uPage bound; window uniforms in output pixels. */
  const run = (p, previous, page, windowRect, radius, zoom, opacity = 1) => {
    gl.useProgram(p.p);
    gl.uniform4f(p.uniform('uWindow'), ...windowRect); gl.uniform1f(p.uniform('uRadius'), radius); gl.uniform1f(p.uniform('uZoom'), zoom); gl.uniform1f(p.uniform('uOpacity'), opacity);
    bind(0, previous); bind(1, page);
    p.textures?.forEach((t, i) => bind(2 + i, t));
    gl.bindVertexArray(fullScreen); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.activeTexture(gl.TEXTURE0);
  };
  const checkGpu = what => { if (gl.isContextLost()) throw new Error(`${what} stopped the GPU; simplify the shader`); };

  const target = (format = gl.RGBA8) => { const t = texture(gl.LINEAR); gl.texStorage2D(gl.TEXTURE_2D, 1, format, width, height); return t; };
  // A target a shader can sample blurred, by mip level, as the Title's and cards' do the Background and the held Take.
  const mipTarget = () => { const t = texture(); gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(Math.max(width, height))) + 1, gl.RGBA8, width, height); return t; };
  const mipmap = t => { gl.bindTexture(gl.TEXTURE_2D, t); gl.generateMipmap(gl.TEXTURE_2D); };
  const framebuffer = gl.createFramebuffer(), heldBuffer = gl.createFramebuffer();
  let background = target(), effects = [];
  const restWindow = [stage.window.x, stage.window.y, stage.window.w, stage.window.h];
  const blit = (image, alpha = 1) => { gl.useProgram(blitProgram.p); gl.uniform1f(blitProgram.uniform('uAlpha'), alpha); bind(0, image); gl.bindVertexArray(fullScreen); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); };
  const drawInto = (buffer, image) => { gl.bindFramebuffer(gl.FRAMEBUFFER, buffer); if (buffer) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, image, 0); };
  // A frame draws into the canvas, or into `held` while a frame of the Take is held for a card (hold), or
  // into `clipLayer` while what it draws is kept to one side of the camera's box (clipped).
  const clipBuffer = gl.createFramebuffer();
  let clipLayer = null, clipping = false, held = null;
  const drawIntoFrame = () => clipping ? drawInto(clipBuffer, clipLayer) : held ? drawInto(heldBuffer, held) : drawInto(null);
  /** Runs `draw` over a clear layer, then lays that over the frame inside the rounded box the camera zooms inside, or outside it. */
  const clipped = (draw, outside = false) => {
    clipLayer ??= target(); clipping = true; drawIntoFrame();
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    draw();
    clipping = false; drawIntoFrame();
    gl.useProgram(clipProgram.p); gl.uniform1f(clipProgram.uniform('uOutside'), outside ? 1 : 0);
    bind(0, clipLayer); gl.bindVertexArray(fullScreen); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };

  // Motion blur averages moments in a half-float buffer, so many faint moments add up without banding.
  // Without float render targets the Final shows one sharp moment per frame. The buffers are made on
  // the first blurred frame, so a Final without blur holds no extra GPU memory.
  const blurs = !!gl.getExtension('EXT_color_buffer_float');
  const momentBuffer = gl.createFramebuffer(), sumBuffer = gl.createFramebuffer();
  let layer = null, sum = null;
  /**
   * Draws `count` moments of premultiplied content over the frame so far, averaged: each moment over a
   * clear layer, the layers summed at 1/count each, the sum drawn over the frame. Averaging the layers
   * then drawing them over is the average of drawing each over, since the frame below is the same for
   * all. `area`, [x, y, w, h] in output pixels with y down, bounds what the moments draw.
   */
  const averaged = (count, drawMoment, area) => {
    if (count === 1) return drawMoment(0);
    layer ??= target(); sum ??= target(gl.RGBA16F);
    if (area) { gl.enable(gl.SCISSOR_TEST); gl.scissor(Math.floor(area[0]), Math.floor(height - area[1] - area[3]), Math.ceil(area[2]) + 1, Math.ceil(area[3]) + 1); }
    drawInto(sumBuffer, sum); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    for (let i = 0; i < count; i++) {
      drawInto(momentBuffer, layer); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); drawMoment(i);
      drawInto(sumBuffer, sum); gl.blendFunc(gl.ONE, gl.ONE); blit(layer, 1 / count);
    }
    drawIntoFrame(); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); blit(sum);
    gl.disable(gl.SCISSOR_TEST);
  };
  const place = (t, rect, opacity = 1) => { gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform4f(spriteRect, ...rect); gl.uniform1f(spriteAlpha, opacity); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); };
  const sprites = ({ x, y, zoom }) => { gl.useProgram(spriteProgram.p); gl.uniform3f(spriteProgram.camera, x, y, zoom); gl.bindVertexArray(unitQuad); };
  // The Background with mip levels, for a Title's or card's shader to blur; made when the first draws.
  let backgroundMips = null;
  const empty = texture(gl.LINEAR); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, 1, 1);
  /** Draws the Title's or a card's shader (`sheet`) at `time` of its `duration`, inside its region, over the frame so far. */
  const drawSheet = (sheet, time, duration, take = empty) => {
    if (!backgroundMips) {
      backgroundMips = mipTarget(); drawInto(framebuffer, backgroundMips);
      gl.disable(gl.BLEND); blit(background); gl.enable(gl.BLEND);
      mipmap(backgroundMips); drawIntoFrame();
    }
    gl.useProgram(sheet.p); gl.uniform1f(sheet.uniform('uTime'), time); gl.uniform1f(sheet.uniform('uDuration'), duration);
    sheet.layerTextures.forEach((t, i) => bind(sheet.first + i, t));
    bind(sheet.first + sheet.layerTextures.length, backgroundMips); bind(sheet.first + sheet.layerTextures.length + 1, take);
    const { x, y, w, h } = sheet.region;
    gl.enable(gl.SCISSOR_TEST); gl.scissor(Math.floor(x), Math.floor(height - y - h), Math.ceil(w) + 1, Math.ceil(h) + 1);
    run(sheet, backgroundMips, take, restWindow, stage.radius, 1);
    gl.disable(gl.SCISSOR_TEST);
  };
  return {
    canvas,
    /** Whether the GPU can average moments for motion blur. */
    blurs,
    gpu: (() => { const info = gl.getExtension('WEBGL_debug_renderer_info'); return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'unknown'; })(),
    /** The widest and tallest texture the GPU holds; a larger sprite would draw black. */
    maxTextureSize: gl.getParameter(gl.MAX_TEXTURE_SIZE),
    /** Frees the GPU context; a Preview makes one compositor per tile. */
    dispose() { gl.getExtension('WEBGL_lose_context')?.loseContext(); },
    /** A texture for a Source `width` × `height`, which `upload` fills with each frame. */
    pageTexture(width, height) {
      // Mipmaps keep zoomed-out text from aliasing when a Source drawn at a larger scale is minified.
      const t = texture();
      gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(Math.max(width, height))) + 1, gl.RGBA8, width, height);
      return t;
    },
    upload(page, frame) {
      gl.bindTexture(gl.TEXTURE_2D, page);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, frame);
      gl.generateMipmap(gl.TEXTURE_2D);
    },
    /** Draws the Background layers in order, each over the result so far, starting from black; they see `page`. */
    async drawBackground(layers, page) {
      let other = target();
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, background, 0);
      gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
      for (const item of layers) {
        let p;
        if (item.kind === 'image') {
          // Cover the output, centered, at full resolution (SVG rasterizes at this size).
          const image = await loadImage(item, item.url), w = image.naturalWidth || width, h = image.naturalHeight || height;
          const k = Math.max(width / w, height / h), ctx = canvas2d(width, height);
          ctx.drawImage(image, (width - w * k) / 2, (height - h * k) / 2, w * k, h * k);
          p = await agentProgram({ ref: item.ref, kind: 'shader' }, IMAGE_LAYER);
          p.textures = [imageTexture(ctx.canvas)]; gl.uniform1i(p.uniform('image'), 2);
        } else if (item.kind === 'shader') p = await agentProgram(item, await shaderSource(item));
        else throw fail(item, 'Background layers are shaders or images');
        gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, other, 0);
        gl.disable(gl.BLEND);
        run(p, background, page, restWindow, stage.radius, 1);
        [background, other] = [other, background];
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      checkGpu('A Background layer');
    },
    async loadEffects(items) {
      effects = [];
      for (const item of items) {
        if (item.kind !== 'shader') throw fail(item, 'window effects are shaders');
        effects.push(await agentProgram(item, await shaderSource(item)));
      }
    },
    /** A sprite texture from a 2D canvas; pass `into` to reuse one. */
    sprite(image, into, mipmaps = true) {
      const t = into ?? texture(mipmaps ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
      if (mipmaps) gl.generateMipmap(gl.TEXTURE_2D);
      return t;
    },
    /**
     * One frame over the Background. Under each of `views`, the camera ({ x, y, zoom }: the stage point
     * at the Final's center) at the moments the frame averages, each of `windows` is drawn in order, each
     * `{ page, pageRect, window, radius, opacity, effects, chrome: { texture, rect }, maskedBoxes, spotlights }`
     * in stage pixels, with the window effects around it when `effects` and its blurred, covered and
     * highlighted boxes (`maskedBoxes`: `{ count, rects, styles, colors }`) drawn with the page. Every
     * window's `spotlights` (`{ rects, corner, feather, join, color, dim, opacity }`) then dim the windows and the Background together
     * in one pass, and `draw(texture, rect, opacity)` in `overlay` places sprites in stage pixels. Then each of `cursors`, `{ view, texture, rect, opacity }` at the moments
     * the Cursor averages, within `cursorArea` in output pixels; and `screen` places sprites in output
     * pixels, outside the camera. Several views or cursors need `blurs`.
     */
    frame(views, windows, overlay, cursors, cursorArea, screen, title) {
      drawIntoFrame();
      if (held) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); } else { gl.disable(gl.BLEND); blit(background); }
      gl.enable(gl.BLEND);
      const spotlight = spotlightPass(windows.flatMap(w => (w.spotlights ?? []).map(light => ({ ...light, opacity: light.opacity * w.opacity }))));
      // When the camera zooms inside the window's box, what it shows is kept to the box at every zoom, so
      // nothing is cut off only once it zooms. The effects of a window that fills the box, the page's or an
      // App window's, stay around the box as at zoom 1; a smaller window's move with it, inside the box.
      const inBox = stage.zoomBox === stage.window;
      const fills = ({ window: { x, y, w, h } }, box = stage.zoomBox) => Math.max(Math.abs(x - box.x), Math.abs(y - box.y), Math.abs(x + w - box.x - box.w), Math.abs(y + h - box.y - box.h)) < 1;
      const effectsAtRest = w => inBox && fills(w);
      for (const w of windows) if (w.effects && effectsAtRest(w)) for (const p of effects) run(p, background, w.page, restWindow, w.radius, 1, w.opacity);
      const drawWindows = view => {
        const { x, y, zoom } = view;
        for (const w of windows) {
          const shown = [(w.window.x - x) * zoom + width / 2, (w.window.y - y) * zoom + height / 2, w.window.w * zoom, w.window.h * zoom];
          if (w.effects && !effectsAtRest(w)) for (const p of effects) run(p, background, w.page, shown, w.radius * zoom, zoom, w.opacity);
          gl.useProgram(pageProgram.p); gl.uniform3f(pageProgram.camera, x, y, zoom);
          gl.uniform4f(pageProgram.uniform('uPage'), w.pageRect.x, w.pageRect.y, w.pageRect.w, w.pageRect.h);
          gl.uniform4f(pageProgram.uniform('uWindow'), w.window.x, w.window.y, w.window.w, w.window.h);
          gl.uniform1f(pageProgram.uniform('uRadius'), w.radius); gl.uniform1f(pageProgram.uniform('uAlpha'), w.opacity);
          gl.uniform1i(pageProgram.uniform('uMaskedBoxes'), w.maskedBoxes?.count ?? 0);
          if (w.maskedBoxes?.count) {
            gl.uniform4fv(pageProgram.uniform('uMaskedRect'), w.maskedBoxes.rects); gl.uniform4fv(pageProgram.uniform('uMaskedStyle'), w.maskedBoxes.styles); gl.uniform4fv(pageProgram.uniform('uMaskedColor'), w.maskedBoxes.colors);
          }
          bind(0, w.page); gl.bindVertexArray(fullScreen); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
          if (w.chrome) { sprites(view); place(w.chrome.texture, w.chrome.rect, w.opacity); }
        }
      };
      const drawSpotlight = ({ x, y, zoom }) => {
        gl.useProgram(spotlightProgram.p); gl.uniform3f(spotlightProgram.camera, x, y, zoom);
        gl.uniform1i(spotlightProgram.uniform('uCount'), spotlight.count); gl.uniform4fv(spotlightProgram.uniform('uRects'), spotlight.rects);
        gl.uniform4fv(spotlightProgram.uniform('uStyles'), spotlight.styles); gl.uniform4f(spotlightProgram.uniform('uColor'), ...spotlight.color);
        gl.bindVertexArray(fullScreen); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      };
      const drawOverlay = view => { sprites(view); overlay(place); };
      const drawCursors = () => { if (cursors.length) averaged(cursors.length, i => { sprites(cursors[i].view); place(cursors[i].texture, cursors[i].rect, cursors[i].opacity); }, cursorArea); };
      if (inBox) {
        // The spotlight dims the Background around the box too: under the camera inside it, as at zoom 1 outside.
        clipped(() => averaged(views.length, i => drawWindows(views[i])));
        if (spotlight) {
          clipped(() => averaged(views.length, i => drawSpotlight(views[i])));
          clipped(() => drawSpotlight({ x: width / 2, y: height / 2, zoom: 1 }), true);
        }
        clipped(() => { averaged(views.length, i => drawOverlay(views[i])); drawCursors(); });
      } else {
        // One pass per moment, so motion blur averages the windows, the spotlight and the overlay together.
        averaged(views.length, i => { drawWindows(views[i]); if (spotlight) drawSpotlight(views[i]); drawOverlay(views[i]); });
        drawCursors();
      }
      if (title) drawSheet(title.sheet, title.time, title.duration);
      if (screen) { sprites({ x: width / 2, y: height / 2, zoom: 1 }); screen(place); }
      if (effects.length) checkGpu('A window effect');
    },
    /** How light the frame just drawn is, 0 to 1: the mean luma of about 96 samples across it. */
    lightness() {
      const all = new Uint8Array(width * height * 4), step = Math.max(1, Math.floor(width / 96));
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, all);
      let sum = 0, n = 0;
      for (let y = 0; y < height; y += step) for (let x = 0; x < width; x += step, n++) { const i = (y * width + x) * 4; sum += 0.2126 * all[i] + 0.7152 * all[i + 1] + 0.0722 * all[i + 2]; }
      return sum / n / 255;
    },
    /** A sample of the Background's pixels, RGBA, about 96 across, for its accent. */
    backgroundSample() {
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, background, 0);
      const all = new Uint8Array(width * height * 4), step = Math.max(1, Math.floor(width / 96)), sample = [];
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, all);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      for (let y = 0; y < height; y += step) for (let x = 0; x < width; x += step) sample.push(...all.subarray((y * width + x) * 4, (y * width + x) * 4 + 4));
      return sample;
    },
    /**
     * The shader (`item.shaderUrl`) that composes the Title or a card `item` from its `layers` (loadSheet's),
     * in `region` (output pixels), with `accent` as uAccent; drawSheet draws it.
     */
    async sheet(item, layers, region, accent) {
      // The stylesheet's fonts are its own; the shader samples its images.
      const shader = { ...item, ref: item.shader, files: Object.fromEntries(Object.entries(item.files ?? {}).filter(([, url]) => !FONT.test(url))) };
      const p = await agentProgram(shader, await shaderSource({ ...shader, url: item.shaderUrl }), sheetHeader(layers.length), new Set(['color', ...SHEET_UNIFORMS]));
      const first = 2 + p.textures.length, units = first + layers.length + 2;
      if (units > gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS)) throw fail({ ref: item.shader }, `needs ${units} textures with its layers and files, more than the GPU binds; lay out fewer layers or name fewer files`);
      const layerTextures = layers.map(layer => imageTexture(layer.canvas));
      gl.useProgram(p.p);
      layers.forEach((layer, i) => gl.uniform1i(p.uniform(`uLayer${i}`), first + i));
      if (layers.length) { gl.uniform4fv(p.uniform('uLayerRect'), layers.flatMap(layer => layer.rect)); gl.uniform4fv(p.uniform('uLayerBox'), layers.flatMap(layer => layer.box)); }
      gl.uniform3f(p.uniform('uAccent'), ...accent); gl.uniform4f(p.uniform('uRegion'), region.x, region.y, region.w, region.h);
      gl.uniform1i(p.uniform('uBackground'), first + layers.length); gl.uniform1i(p.uniform('uTake'), first + layers.length + 1);
      return { ...p, ref: item.shader, layerTextures, first, region };
    },
    /**
     * Draws a frame of the Take without the Background, as `drawFrame` draws it with `frame`, into a texture
     * a card's shader samples as uTake, blurred by mip level: its first for the Start card, its last for the End card.
     */
    hold(drawFrame) {
      const take = held = mipTarget();
      try { drawFrame(); } finally { held = null; gl.disable(gl.SCISSOR_TEST); }
      mipmap(take); drawIntoFrame();
      return take;
    },
    /** One frame of a card: its shader `sheet` at `time` of its `duration` over black, with `take` held, then `screen` sprites over it. */
    card(sheet, time, duration, take, screen) {
      drawInto(null);
      gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND);
      drawSheet(sheet, time, duration, take);
      if (screen) { sprites({ x: width / 2, y: height / 2, zoom: 1 }); screen(place); }
      checkGpu(sheet.ref);
    },
  };
}

/**
 * The chrome bar: drawing code exporting `height` (CSS px), a number or a function of the item's
 * parameters, and `draw(ctx, { width, height, radius, url, tabs, params, files })`, or an image as wide as
 * the window. `canvas(width, scale, radius, url, tabs)` rasterizes it `width` CSS px wide, the window's or
 * a popup window's, showing `url`, clipped to the window's rounded top, and with the tabs of the window
 * when `tabs` lists them ({ tab, title, favicon, front, next }, favicon an image or null; tabStrip), or null without, as a popup
 * window's or a Take showing one tab of the window. It returns the canvas and `boxes`, the box of each tab
 * ({ x, y, width, height } in CSS px from the chrome's top left) as `draw` returns them, or null.
 */
async function loadChrome(item, windowWidth) {
  let height, paint;
  if (item.kind === 'image') {
    const image = await loadImage(item, item.url);
    height = item.height ?? image.naturalHeight * windowWidth / image.naturalWidth;
    paint = (ctx, width) => ctx.drawImage(image, 0, 0, width, height);
  } else {
    const module = await loadModule(item), files = await loadFiles(item), params = paramsOf(item);
    height = item.height ?? (typeof module.height === 'function' ? module.height(params) : module.height) ?? 0;
    paint = (ctx, width, radius, url, tabs) => module.draw(ctx, { width, height, radius, url, tabs, params, files });
  }
  return {
    height,
    canvas(width, scale, radius, url, tabs = null) {
      const ctx = canvas2d(width * scale, height * scale);
      ctx.scale(scale, scale);
      ctx.beginPath(); ctx.roundRect(0, 0, width, height + radius, [radius, radius, 0, 0]); ctx.clip();
      let boxes;
      try { boxes = paint(ctx, width, radius, url, tabs); } catch (error) { throw fail(item, error); }
      return { canvas: ctx.canvas, boxes: Array.isArray(boxes) ? boxes : null };
    },
  };
}

/**
 * The cursor: drawing code exporting `shapes` (each shape's { width, height, hotspot: [x, y] } in the
 * code's own units, `default` among them, with `frames` for one that loops each second) and
 * `draw(ctx, { shape, phase, params, files })` in those units, or an image of the default shape whose
 * `hotspot` the item names. The default shape is `size` CSS px wide and the others share its scale;
 * each sprite has a margin of a quarter box around it for shadows.
 */
async function loadCursor(item) {
  let boxes, paint;
  if (item.kind === 'image') {
    const image = await loadImage(item, item.url);
    boxes = { default: { width: image.naturalWidth || 32, height: image.naturalHeight || 32, hotspot: item.hotspot ?? [0, 0] } };
    paint = ctx => ctx.drawImage(image, 0, 0, boxes.default.width, boxes.default.height);
  } else {
    const module = await loadModule(item), files = await loadFiles(item), params = paramsOf(item);
    boxes = module.shapes;
    if (!boxes?.default) throw fail(item, 'a cursor exports `shapes` with a `default` box');
    paint = (ctx, shape, phase) => module.draw(ctx, { shape, phase, params, files });
  }
  const k = (item.size ?? 24) / boxes.default.width;
  return Object.fromEntries(Object.entries(boxes).map(([shape, box]) => {
    const margin = Math.max(box.width, box.height) / 4;
    return [shape, {
      /** Where the sprite's top-left sits relative to the pointer, and its size, in CSS px. */
      offset: { x: -(box.hotspot[0] + margin) * k, y: -(box.hotspot[1] + margin) * k },
      size: { w: (box.width + 2 * margin) * k, h: (box.height + 2 * margin) * k },
      /** The shape's pictures through one second, or its only one. */
      canvases(scale) {
        return Array.from({ length: Math.max(1, Math.round(box.frames ?? 1)) }, (_, frame, frames = box.frames ?? 1) => {
          const ctx = canvas2d((box.width + 2 * margin) * k * scale, (box.height + 2 * margin) * k * scale);
          ctx.scale(k * scale, k * scale); ctx.translate(margin, margin);
          try { paint(ctx, shape, frame / frames); } catch (error) { throw fail(item, error); }
          return ctx.canvas;
        });
      },
    }];
  }));
}

/**
 * A click effect: drawing code exporting `reach` (CSS px it may draw from the click, or a function of
 * its parameters) and `draw(ctx, { progress, params, files, cursor })` with the origin at the click,
 * or an image that fades out over the effect.
 */
async function loadClickEffect(item, cursor) {
  if (item.kind === 'image') {
    const image = await loadImage(item, item.url), w = item.size ?? (image.naturalWidth || 48), h = w * (image.naturalHeight / image.naturalWidth || 1);
    return { reach: Math.max(w, h) / 2, paint: (ctx, progress) => { ctx.globalAlpha = 1 - progress; ctx.drawImage(image, -w / 2, -h / 2, w, h); } };
  }
  const module = await loadModule(item), files = await loadFiles(item), params = paramsOf(item);
  const reach = item.reach ?? (typeof module.reach === 'function' ? module.reach(params) : module.reach) ?? 64;
  return { reach, paint: (ctx, progress) => { try { module.draw(ctx, { progress, params, files, cursor }); } catch (error) { throw fail(item, error); } } };
}

/**
 * Drawing code over the whole Final in 1080p pixels, outside the camera, such as Subtitles and keycaps:
 * `draw(ctx, { width, height, window, page, ...what, params, files })`, with the boxes at zoom 1 of the
 * window and of the page below its chrome (windowBox, pageBox). `canvas(what)` rasterizes it at the size of the `stage`.
 */
async function loadScreenDrawing(item, name, stage) {
  if (item.kind !== 'draw') throw fail(item, `${name} are drawing code`);
  const module = await loadModule(item), files = await loadFiles(item), params = paramsOf(item), box = windowBox(stage), page = pageBox(stage);
  return {
    canvas(what) {
      const { width, height } = stage, unit = unitOf(stage), ctx = canvas2d(width, height);
      ctx.scale(unit, unit);
      try { module.draw(ctx, { width: width / unit, height: height / unit, window: box, page, ...what, params, files }); } catch (error) { throw fail(item, error); }
      return ctx.canvas;
    },
  };
}

/** 1080p pixels kept around what a layer draws, room for its shader to blur it or light a halo around it. */
const SHEET_PAD = 96;
const hexOf = rgb => `#${rgb.map(v => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('')}`;

/**
 * The layers of a stylesheet item (`what`: `title`, `startCard` or `endCard`) laid out by Node in a page of its own
 * (render.js rasterizeSheet) over `region` of the stage, with `properties` ({ accent, ... }) under its own
 * parameters: each layer that draws anything, the base first, as `{ canvas, rect, box }`, its texture cropped
 * to what it draws and SHEET_PAD around it, at `rect`, and its element laid out at `box`, both [x, y, w, h] in
 * output pixels (the base's box is the region).
 */
async function loadSheet(item, what, region, stage, properties) {
  const name = CARDS[what] ? `the ${CARDS[what]}` : 'the Title';
  if (item.kind !== 'css') throw fail(item, `${name} is laid out by a stylesheet, { css }`);
  const unit = unitOf(stage);
  let shots;
  try { shots = await window.cuetakeStylesheet({ ...properties, ...item }, { width: region.w / unit, height: region.h / unit, scale: unit }, what); } catch (error) { throw fail(item, error); }
  const pad = Math.ceil(SHEET_PAD * unit), layers = [];
  for (const { png, box } of shots) {
    const image = await createImageBitmap(new Blob([Uint8Array.from(atob(png), c => c.charCodeAt(0))], { type: 'image/png' }));
    const whole = canvas2d(region.w, region.h);
    whole.drawImage(image, 0, 0, whole.canvas.width, whole.canvas.height);
    const area = drawnArea(whole.canvas);
    if (!area) continue;
    const [x, y, w, h] = area, crop = canvas2d(w + 2 * pad, h + 2 * pad);
    crop.drawImage(whole.canvas, x, y, w, h, pad, pad, w, h);
    layers.push({
      canvas: crop.canvas, rect: [region.x + x - pad, region.y + y - pad, w + 2 * pad, h + 2 * pad],
      box: box ? [region.x + box.x * unit, region.y + box.y * unit, box.width * unit, box.height * unit] : [region.x, region.y, region.w, region.h],
    });
  }
  if (layers.length > MAX_LAYERS) throw fail(item, `${name} lays out ${layers.length} layers, what no layer holds included; give at most ${MAX_LAYERS - 1} elements --layer`);
  return layers;
}

/** The accent a stylesheet item's shader and stylesheet receive: its own `accent` color, or the Background's (`accent`). */
const accentFor = (item, accent) => uniformOf(item.accent)?.[1].slice(0, 3) ?? accent;

/** The Title (`edit.title`) laid out in the band between the top of the Final and the window, and its shader, or null when nothing draws it. */
async function loadTitle(item, stage, compositor, accent) {
  if (!item?.kind || item.html === undefined || stage.window.y < 1) return null;
  const region = { x: 0, y: 0, w: stage.width, h: stage.window.y }, own = accentFor(item, accent);
  return compositor.sheet(item, await loadSheet(item, 'title', region, stage, { accent: hexOf(own) }), region, own);
}

/**
 * A card (`key`, `startCard` or `endCard`: the Edit's `item`) laid out over the whole Final, `band` 1080p pixels
 * at the bottom left to the Subtitles of its Lines, and its shader; null when the Final shows none (`card`, finalTiming's).
 */
async function loadCard(key, item, card, stage, compositor, accent, band) {
  if (!card) return null;
  const region = { x: 0, y: 0, w: stage.width, h: stage.height }, own = accentFor(item, accent);
  return compositor.sheet(item, await loadSheet(item, key, region, stage, { accent: hexOf(own), subtitleBand: band }), region, own);
}

/** The part of a canvas that is drawn on, as [x, y, w, h], or null when nothing is. */
function drawnArea(canvas) {
  const { width, height } = canvas, alpha = canvas.getContext('2d').getImageData(0, 0, width, height).data;
  let top = height, bottom = -1, left = width, right = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0, i = y * width * 4 + 3; x < width; x++, i += 4) {
      if (!alpha[i]) continue;
      if (y < top) top = y;
      bottom = y;
      if (x < left) left = x;
      if (x > right) right = x;
    }
  }
  return bottom < 0 ? null : [left, top, right - left + 1, bottom - top + 1];
}

const SAMPLE_RATE = 48000, AUDIO_BITRATE = 128000;
/** WebCodecs microseconds as samples at SAMPLE_RATE. */
const samplesIn = microseconds => Math.round(microseconds * SAMPLE_RATE / 1e6);
/** Each Line's audio decoded at 48 kHz; the error names a Line whose audio cannot be read. */
async function decodeLines(lines) {
  const context = new OfflineAudioContext(1, 1, SAMPLE_RATE);
  return Promise.all(lines.map(async line => {
    const response = await fetch(line.url);
    if (!response.ok) throw new Error(`Line '${line.id}': its audio ${line.audio} could not be read (${response.status})`);
    try { return await context.decodeAudioData(await response.arrayBuffer()); }
    catch { throw new Error(`Line '${line.id}': its audio ${line.audio} is not a format the browser decodes; use WAV, MP3, M4A, Ogg or FLAC`); }
  }));
}

/**
 * The Final as Render plays it, under the Edit `edit` for a Take `duration` Source seconds long: its timing
 * (cards.js finalTiming), its time map included, and the Narration's Lines (`voice`), each with its decoded
 * audio, placed in Final time, and their subtitle cues, or null without Lines. A card CueTake cannot read, and
 * Lines that overlap, run past the end of the Take or a card, or speak while it fast-forwards, stop the Render.
 */
async function prepareFinal(edit, narration, duration) {
  for (const [key, name] of Object.entries(CARDS)) {
    const cardIssues = cardProblems(edit[key], key);
    if (cardIssues.length) throw new Error(`The ${name} cannot be shown: ${cardIssues.join('; ')}`);
  }
  const lines = narration?.lines ?? [], buffers = await decodeLines(lines), byId = new Map(lines.map((line, i) => [line.id, buffers[i]]));
  const timing = finalTiming({ fastForward: edit.fastForward, duration, fps: edit.output.fps, startCard: edit.startCard, endCard: edit.endCard, lines: lines.map((line, i) => ({ ...line, duration: buffers[i].duration })) });
  if (timing.problems.length) throw new Error(`The Narration does not fit: ${timing.problems.join('; ')}`);
  const voice = lines.length ? { placed: timing.lines, buffers: timing.lines.map(line => byId.get(line.id)), cues: finalCues(timing.lines, edit.subtitles, timing) } : null;
  return { timing, voice };
}

/** Why a span of Sound cannot be heard in a Take whose Sources have no audio track. */
const SOURCES_HAVE_NO_SOUND = 'this Take\'s Sources have no Sound, since they were recorded before CueTake recorded it, or the browser gave Capture no audio track (capture.json then notes "audio": null); record the Take again';
const DESKTOP_HAS_NO_SOUND = 'this Take\'s Desktop has no Sound, since it was recorded before CueTake recorded the Sound of Apps, or on a Mac older than macOS 14.2 (capture.json then notes "audio": null); record the Take again';

/**
 * The Sound each opened Source recorded (`sources`, openSources), for the spans `heard`, each Tab's as one
 * AudioBuffer from its Source's first frame, `origin` seconds into its file, placed on the Timeline at the
 * Tab's `start`, `lag` seconds earlier than recorded so it is in step with the picture: SOUND_LAG for a
 * Tab, none for a Desktop, whose Sound and picture share the host clock (ADR 0015). Null without a span; a
 * Take whose Sources have no audio track is refused, naming the span and why it has none (`missing`).
 */
async function decodeSound(sources, heard, { lag, missing }) {
  if (!heard.length) return null;
  const decoded = [];
  for (const { url, origin, start } of sources.values()) {
    const track = await new MB.Input({ formats: MB.ALL_FORMATS, source: new MB.UrlSource(url) }).getPrimaryAudioTrack();
    if (!track) {
      const span = heard.toSorted((a, b) => a.start - b.start)[0];
      throw new Error(`The span of Sound from ${span.start.toFixed(2)} s cannot be heard: ${missing}`);
    }
    const chunks = [];
    for await (const { buffer, timestamp } of new MB.AudioBufferSink(track).buffers()) chunks.push({ buffer, at: timestamp - origin - lag });
    if (!chunks.length) continue;
    const { sampleRate, numberOfChannels } = chunks[0].buffer, end = Math.max(...chunks.map(({ buffer, at }) => at + buffer.duration));
    const whole = new AudioBuffer({ length: Math.max(1, Math.ceil(end * sampleRate)), sampleRate, numberOfChannels });
    for (const { buffer, at } of chunks) {
      const offset = Math.round(at * sampleRate), skip = Math.max(0, -offset);
      for (let channel = 0; channel < numberOfChannels; channel++) {
        const samples = buffer.getChannelData(Math.min(channel, buffer.numberOfChannels - 1)).subarray(skip, Math.max(skip, whole.length - offset));
        whole.copyToChannel(samples, channel, offset + skip);
      }
    }
    decoded.push({ buffer: whole, start });
  }
  return decoded;
}

/**
 * The click sound (`clickSound`, its Edit item as forRender serves it) as AudioBuffers at SAMPLE_RATE,
 * `{ press, release }`: CueTake's own click and its release (clickSamples), or the file its `url` names for
 * both. The error names a file it cannot read.
 */
async function decodeClickSound(clickSound) {
  if (!clickSound.url) {
    const buffer = samples => {
      const made = new AudioBuffer({ length: samples.length, sampleRate: SAMPLE_RATE, numberOfChannels: 1 });
      made.copyToChannel(samples, 0);
      return made;
    };
    return { press: buffer(clickSamples(SAMPLE_RATE)), release: buffer(clickSamples(SAMPLE_RATE, true)) };
  }
  const response = await fetch(clickSound.url);
  if (!response.ok) throw new Error(`clickSound.src ${clickSound.src} could not be read (${response.status})`);
  let decoded;
  try { decoded = await new OfflineAudioContext(1, 1, SAMPLE_RATE).decodeAudioData(await response.arrayBuffer()); }
  catch { throw new Error(`clickSound.src ${clickSound.src} is not a format the browser decodes; use WAV, MP3, M4A, Ogg or FLAC`); }
  return { press: decoded, release: decoded };
}

/**
 * The Lines (`voice`, at `volume`), the Sound (`sound`: each Tab's from decodeSound, in the spans `heard`
 * in Final time, at `sound.volume`) and the click sounds (`clicks`: its `press` or `release` buffer starting at
 * each of `plays`, from clickPlays, at `volume`, a release at RELEASE of it, and either at UNDER_LINE of that
 * where ducked) mixed into one mono track `seconds` long.
 * Each span of Sound plays the Tabs from its Source time `from`, fading in and out over SOUND_FADE.
 */
function mixAudio({ voice, volume, sound, clicks }, seconds) {
  const context = new OfflineAudioContext(1, Math.max(1, Math.round(seconds * SAMPLE_RATE)), SAMPLE_RATE);
  voice?.placed.forEach((line, i) => {
    const source = new AudioBufferSourceNode(context, { buffer: voice.buffers[i] });
    source.connect(new GainNode(context, { gain: (volume ?? 1) * (line.volume ?? 1) })).connect(context.destination);
    source.start(line.start);
  });
  for (const { start, end, from } of sound?.heard ?? []) {
    const fade = Math.min(SOUND_FADE, (end - start) / 2), gain = new GainNode(context, { gain: 0 });
    gain.gain.setValueAtTime(0, start).linearRampToValueAtTime(sound.volume, start + fade).setValueAtTime(sound.volume, end - fade).linearRampToValueAtTime(0, end);
    gain.connect(context.destination);
    for (const tab of sound.tabs) {
      // Where the span starts in the Tab's Sound; a Tab that opened inside the span joins it `delay` seconds in.
      const offset = from - tab.start, delay = Math.max(0, -offset);
      if (end - start <= delay || offset + delay >= tab.buffer.duration) continue;
      const source = new AudioBufferSourceNode(context, { buffer: tab.buffer });
      source.connect(gain);
      source.start(start + delay, offset + delay, end - start - delay);
    }
  }
  for (const { at, release, ducked } of clicks?.plays ?? []) {
    const source = new AudioBufferSourceNode(context, { buffer: release ? clicks.release : clicks.press });
    source.connect(new GainNode(context, { gain: clicks.volume * (release ? RELEASE : 1) * (ducked ? UNDER_LINE : 1) })).connect(context.destination);
    source.start(at);
  }
  return context.startRendering();
}

/** The first audio encoder config the browser supports: AAC where the platform encodes it (macOS, Windows), else Opus. */
async function audioConfig() {
  for (const [codec, codecString] of [['aac', 'mp4a.40.2'], ['opus', 'opus']]) {
    const config = { codec: codecString, numberOfChannels: 1, sampleRate: SAMPLE_RATE, bitrate: AUDIO_BITRATE };
    if ((await AudioEncoder.isConfigSupported(config).catch(() => ({}))).supported) return { codec, config };
  }
  throw new Error('This browser encodes neither AAC nor Opus audio');
}

/**
 * How many samples `config`'s encoder delays its input, measured: a burst of noise is encoded, decoded
 * and lined up against itself. AAC encoders start with priming (2112 samples on macOS) yet stamp the
 * first packet 0; Opus declares its own pre-skip, so it measures 0. Lengths here are in samples.
 */
async function encoderDelay(config) {
  const burst = 4096, longest = 8192, sent = new Float32Array(burst + longest + 2048);
  for (let i = 0, seed = 1; i < burst; i++) { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; sent[i] = seed / 2 ** 32 - 0.5; }
  const chunks = [];
  let decoderConfig = null, failure = null;
  const encoder = new AudioEncoder({ output: (chunk, meta) => { chunks.push(chunk); decoderConfig ??= meta?.decoderConfig; }, error: error => { failure ??= error; } });
  const received = new Float32Array(sent.length + longest);
  const decoder = new AudioDecoder({
    output: data => {
      // Each decoded sample goes where its timestamp says, so a delay the encoder declares itself counts as none.
      const at = samplesIn(data.timestamp), samples = new Float32Array(data.numberOfFrames);
      data.copyTo(samples, { planeIndex: 0, format: 'f32-planar' });
      data.close();
      const from = Math.max(0, -at);
      received.set(samples.subarray(from, Math.max(from, received.length - at)), at + from);
    },
    error: error => { failure ??= error; },
  });
  try {
    encoder.configure(config);
    const input = new AudioData({ format: 'f32-planar', sampleRate: SAMPLE_RATE, numberOfFrames: sent.length, numberOfChannels: 1, timestamp: 0, data: sent });
    encoder.encode(input); input.close();
    await encoder.flush();
    decoder.configure(decoderConfig);
    for (const chunk of chunks) decoder.decode(chunk);
    await decoder.flush();
  } finally {
    if (encoder.state !== 'closed') encoder.close();
    if (decoder.state !== 'closed') decoder.close();
  }
  if (failure) throw failure;
  let best = 0, delay = -1;
  for (let lag = 0; lag <= longest; lag++) {
    let sum = 0;
    for (let i = 0; i < burst; i++) sum += sent[i] * received[i + lag];
    if (sum > best) { best = sum; delay = lag; }
  }
  const energy = sent.reduce((sum, v) => sum + v * v, 0);
  if (best < energy / 2) throw new Error(`Could not measure the ${config.codec} encoder's delay`);
  return delay;
}

/** The page's brand color from the Source's first frame. */
function brandOf(firstFrame) {
  const ctx = new OffscreenCanvas(96, 60).getContext('2d', { willReadFrequently: true });
  ctx.drawImage(firstFrame, 0, 0, 96, 60);
  return brandColor(ctx.getImageData(0, 0, 96, 60).data);
}

/**
 * Frames decoded at most this many packets ahead. An H.264 decoder may hold back up to its 16-frame
 * buffer before it outputs one, as with an App's MP4 Source, so fewer would wait on it forever.
 */
const DECODE_AHEAD = 20;

/** Decodes a track with bounded look-ahead so memory stays flat on long Takes. */
function frameReader(track, decoderConfig) {
  const ready = [], waiting = [];
  let failure = null, submitted = 0, decoded = 0, ended = false;
  const wake = () => waiting.splice(0).forEach(resolve => resolve());
  const decoder = new VideoDecoder({ output: frame => { decoded++; ready.push(frame); wake(); }, error: error => { failure = error; wake(); } });
  decoder.configure({ ...decoderConfig, optimizeForLatency: true });
  const packets = new MB.EncodedPacketSink(track).packets();
  return {
    stats: () => ({ submitted, decoded }),
    async next() {
      while (!ready.length) {
        if (failure) throw failure;
        if (ended) return null;
        if (submitted - decoded >= DECODE_AHEAD) { await new Promise(resolve => waiting.push(resolve)); continue; }
        const packet = await packets.next();
        if (packet.done) { await decoder.flush(); ended = true; continue; }
        decoder.decode(packet.value.toEncodedVideoChunk());
        submitted++;
      }
      return ready.shift();
    },
    close() { ready.splice(0).forEach(frame => frame.close()); if (decoder.state !== 'closed') decoder.close(); },
  };
}


/**
 * Everything Render draws for one Edit (as forRender in styles.js serves it). `timeline` holds the
 * pointer path, cursor shapes, events, Tabs and the boxes of masked elements; `sizes` maps each Tab to its Source's size. `firstFrame`
 * is the first Tab's first frame: Background layers see it, and it picks the brand color. `timing` is the
 * Final's (cards.js finalTiming), its time map included: the Start card holds the Take's first frame
 * until it hands over to the Take, and after the Take's last frame, which holds, the End card comes in. Each Tab's input is moved into the window's CSS pixels by where its popup sits.
 * With `loop`, the Loop's plan (loop.js), the Cursor heads back to where it was at the Loop's start as it
 * ends, and the Loop's first frame is sharp, as the Final's is; its Edit has the camera stay until the
 * end (`endWide: 0`), so nothing heads back wide.
 */
async function createScene(edit, viewport, { pointer, shapes, events, tabs, elements = [], windows = null, favicons = [] }, sizes, firstFrame, cues, timing, loop = null) {
  const { map } = timing;
  const { cursor, clickEffect, keycaps, shortcuts, frame, subtitles, fastForwardBadge } = edit, { endWide, maxZoom, lead } = edit.camera;
  // A mask Render cannot draw would show what it hides, so it stops the Render.
  const maskIssues = maskProblems(edit.masks, elements, tabs.map(tab => tab.id));
  if (maskIssues.length) throw new Error(`The masks cannot be drawn: ${maskIssues.join('; ')}`);
  const masks = maskTrack(edit.masks, elements, map);
  const chrome = frame.chrome ? await loadChrome(frame.chrome, viewport.width) : null;
  // A Take that ever shows a second tab of the window draws its tabs from its first frame (ADR 0018).
  const strip = tabStrip({ tabs, events, viewport, favicons });
  const windowChrome = chrome ? chrome.height : 0;
  const stage = layout(edit, viewport, windowChrome);
  const brand = brandOf(firstFrame), compositor = createCompositor(stage, brand);
  const pages = new Map();
  const upload = (tab, videoFrame) => {
    if (!pages.has(tab)) pages.set(tab, compositor.pageTexture(sizes.get(tab).width, sizes.get(tab).height));
    compositor.upload(pages.get(tab), videoFrame);
  };
  upload(tabs[0].id, firstFrame);
  await compositor.drawBackground(frame.background ?? [], pages.get(tabs[0].id));
  await compositor.loadEffects(frame.effects ?? []);
  const accent = accentColor(compositor.backgroundSample(), brand);
  const camera = finalCamera({ viewport, tabs, pointer, events, windows, elements }, edit, map, cameraStage(stage)), { maps, placed, shownTabs } = camera, byId = new Map(tabs.map(tab => [tab.id, tab]));
  // Where a frame shows one sharp instant: where the window starts showing another tab, and a Loop's first frame, as the Final's first.
  const cuts = loop ? [...shownTabs.cuts, loop.start] : shownTabs.cuts;
  // What a cue must leave in view (cueOnTop): each Target to read, a shot too, over its span in the plan
  // (final-camera.js), whether the camera zooms on it or stays wide, and the point each click lands on
  // from when the Cursor sets off for it until READ_FOR after it, since a click's box is what holds its
  // target and can be larger than the view.
  const clickPoints = retimed(placed.events.filter(event => event.type === 'click').map(event => ({ t: event.t, until: event.end, setOff: event.setOff, box: { x: event.x, y: event.y, width: 0, height: 0 } })), map, ['t', 'until', 'setOff']);
  const inView = [
    ...camera.plan.targets.filter(target => target.need === 'read').map(({ box, start, end }) => ({ box, start, end })),
    ...clickPoints.map(point => ({ box: point.box, start: point.setOff ?? point.t - lead, end: (point.until ?? point.t) + READ_FOR })),
  ];
  const framing = { stage, fps: edit.output.fps };
  // Window CSS pixels → stage pixels; sprites are rasterized for the closest zoom and mipmapped below it.
  const at = (x, y) => [stage.page.x + x * stage.scale, stage.page.y + y * stage.scale];
  const sharpest = stage.scale * maxZoom * 2;
  // A sprite past the GPU's texture limit draws black, so a large one is rasterized only as sharp as fits.
  const fitting = (w, h) => Math.min(sharpest, compositor.maxTextureSize / Math.max(w, h, 1));
  // Each Tab's address bar shows its text from `frame.urls` at each Source time; the first Tab starts on
  // `frame.url`, any other empty. One sprite per width and text.
  const addresses = (frame.urls ?? []).toSorted((a, b) => a.t - b.t);
  const addressAt = (tab, source) => addresses.findLast(address => (address.tab ?? 0) === tab && address.t <= source)?.url ?? (tab === tabs[0].id ? frame.url ?? '' : '');
  // Each tab of the strip with its title, or its address while its page has none, as a browser shows, and its favicon decoded.
  const faviconImages = await Promise.all(favicons.map(async url => { const image = new Image(); image.src = url; try { await image.decode(); return image; } catch { return null; } }));
  const faviconImage = new Map(favicons.map((url, i) => [url, faviconImages[i]]));
  const stripAt = source => strip?.at(source).map(shown => ({ ...shown, title: shown.title || addressAt(shown.tab, source), favicon: shown.favicon && (faviconImage.get(shown.favicon) ?? null) })) ?? null;
  // One sprite per width, text and strip, with where it drew each tab.
  const chromeDrawings = new Map();
  const chromeFor = (width, url, tabs = null) => {
    const key = `${width} ${url} ${JSON.stringify(tabs?.map(({ tab, title, favicon, front, next }) => [tab, title, favicons.indexOf(favicon?.src), front, next]) ?? null)}`;
    if (!chromeDrawings.has(key)) {
      const { canvas, boxes } = chrome.canvas(width, fitting(width, chrome.height), stage.radius / stage.scale, url, tabs);
      chromeDrawings.set(key, { texture: compositor.sprite(canvas), boxes });
    }
    return chromeDrawings.get(key);
  };
  /** A window as the compositor draws it: the window's own tab, or a popup window where it sits, scaled by its animation. */
  const windowOf = ({ tab, popup, opacity, scale }, source, effects) => {
    const url = addressAt(tab, source);
    if (!popup) return { page: pages.get(tab), pageRect: stage.page, window: stage.window, radius: stage.radius, opacity, effects, chrome: chrome && { texture: chromeFor(viewport.width, url, stripAt(source)).texture, rect: [stage.window.x, stage.window.y, stage.window.w, stage.chrome] } };
    const m = maps.get(tab), { width, height } = byId.get(tab).viewport, bar = chrome ? chrome.height * m.scale : 0;
    const [x, y] = at(m.x, m.y - bar), w = width * m.scale * stage.scale, h = (height * m.scale + bar) * stage.scale;
    const window = { x: x + w * (1 - scale) / 2, y: y + h * (1 - scale) / 2, w: w * scale, h: h * scale }, top = bar * stage.scale * scale;
    return {
      page: pages.get(tab), pageRect: { x: window.x, y: window.y + top, w: window.w, h: window.h - top }, window, radius: stage.radius * m.scale * scale, opacity, effects,
      chrome: chrome && { texture: chromeFor(width, url).texture, rect: [window.x, window.y, window.w, top] },
    };
  };
  /**
   * The App windows of a Take of Apps (desktop.js) showing at Source time `source`, as the compositor
   * draws them: each a window of its own over the Desktop's page, clipped to its frame and corners, with
   * the window effects around those over no other (drawnWindows), so the Background shows between them. The chrome, if any, sits over the
   * first; its spotlights are drawn once, with the last.
   */
  const desktopWindows = (desktop, source) => {
    const drawn = drawnWindows(windowsAt(windows, source), viewport, stage.page);
    return drawn.map(({ window, radius, effects }, i) => ({ ...desktop, window, radius, effects, chrome: i === 0 ? desktop.chrome : null, spotlit: i === drawn.length - 1 }));
  };
  /**
   * A window with the masks on its Tab (`now`, maskTrack's `at(t)`) in stage pixels: its masked boxes,
   * drawn with its page, blurs and covers hiding it, a blur at the mip level of its strength in the
   * Tab's Source, then highlights tinting it; and its spotlights. Past what one pass draws, boxes are merged with blurs and covers first, so a
   * merged box is one that hides, never a highlight over what should be hidden.
   */
  const masked = (w, tab, now) => {
    const own = now.filter(mask => mask.tab === tab);
    if (!own.length) return w;
    const { width, height } = byId.get(tab).viewport, sx = w.pageRect.w / width, sy = w.pageRect.h / height, devicePerCss = sizes.get(tab).width / width;
    const toStage = r => [w.pageRect.x + r.x * sx, w.pageRect.y + r.y * sy, r.width * sx, r.height * sy];
    const boxes = masks => masks.flatMap(mask => mask.rects.map(rect => ({ rect, mask })));
    const onPage = mergedPast([...boxes(own.filter(mask => mask.drawn === 'hide')), ...boxes(own.filter(mask => mask.drawn === 'tint'))], MASK_BOXES);
    const color = value => uniformOf(value)?.[1] ?? [0, 0, 0];
    return {
      ...w, masks: own.map(mask => mask.index),
      maskedBoxes: onPage.length ? {
        count: onPage.length, rects: new Float32Array(onPage.flatMap(({ rect }) => toStage(rect))),
        styles: new Float32Array(onPage.flatMap(({ mask }) => [mask.radius * sx, SHADES[mask.drawn === 'tint' ? mask.blend : mask.effect], Math.max(0, Math.log2(mask.blur * devicePerCss / 2) || 0), 0])),
        colors: new Float32Array(onPage.flatMap(({ mask }) => [...color(mask.color), mask.opacity])),
      } : null,
      spotlights: w.spotlit === false ? [] : own.filter(mask => mask.drawn === 'light').map(mask => ({
        rects: mask.rects.map(toStage), corner: mask.radius * sx, feather: mask.feather * sx, join: mask.join * sx, color: color(mask.color), dim: mask.dim, opacity: mask.opacity,
      })),
    };
  };
  const cursorSprites = cursor ? await loadCursor(cursor) : {};
  const cursorTextures = Object.fromEntries(Object.entries(cursorSprites).map(([shape, sprite]) => [shape, sprite.canvases(fitting(sprite.size.w, sprite.size.h)).map(canvas => compositor.sprite(canvas))]));
  // Each switch to a tab of the window: the Cursor glides onto the tab where the Edit's chrome draws it, at
  // the moment it presses, in the window's CSS pixels above the page, and presses it (stripSwitches).
  const tabSpot = event => {
    const tabs = chrome && stripAt(event.press), index = tabs?.findIndex(shown => shown.tab === event.to) ?? -1;
    const front = tabs?.find(shown => shown.front)?.tab ?? event.to;
    const box = index >= 0 ? chromeFor(viewport.width, addressAt(front, event.press), tabs).boxes?.[index] : null;
    return box ? { x: box.x + box.width / 2, y: box.y + box.height / 2 - windowChrome } : null;
  };
  const switched = stripSwitches({ ...placed, shapes }, tabSpot), pressing = [...placed.events, ...switched.clicks];
  const glided = { pointer: switched.pointer, shapes: switched.shapes, events: pressing };
  const drawn = new Set(Object.keys(cursorSprites)), track = cursor && cursorTrack(glided, cursor);
  // Where the Scenario hid the Cursor, where typing hides it (after the presses it draws, a tab's in the strip
  // included), and from when the camera heads back wide, in Final time.
  const cursorHidden = cursorHiddenSpans([...edit.cursorHidden, ...hiddenWhileTyping(glided, cursor)], t => map.outputAt(t), { duration: map.duration, endWide });
  const effect = clickEffect ? await loadClickEffect(clickEffect, cursor ? Object.fromEntries(Object.entries(cursor).filter(([key]) => !['ref', 'kind', 'url', 'files'].includes(key))) : {}) : null;
  const pressList = presses(pressing);
  const subtitleDrawing = burnsIn(subtitles) && cues.length ? await loadScreenDrawing(subtitles, 'Subtitles', stage) : null;
  const keys = keycapTrack(retimed(shortcuts, map), keycaps), keycapDrawing = keys.shows.length ? await loadScreenDrawing(keycaps, 'Keycaps', stage) : null;
  const minSeconds = fastForwardBadge?.minSeconds;
  if (minSeconds !== undefined && !(typeof minSeconds === 'number' && minSeconds >= 0)) throw new Error(`fastForwardBadge.minSeconds is the seconds of the Final a fast-forward lasts at least to show a badge, not ${JSON.stringify(minSeconds)}`);
  const badgeDrawing = fastForwardBadge && map.spans.length ? await loadScreenDrawing(fastForwardBadge, 'Fast-forward badges', stage) : null;
  const title = await loadTitle(edit.title, stage, compositor, accent);
  // Each card: its span of the Final, its cues, laid out, and the frame of the Take it holds, once drawn. A card's
  // Lines are subtitled where the Look places Subtitles; its layout leaves them the band from the top of the highest to the bottom.
  const lastTake = timing.take.end - 1 / edit.output.fps;
  const cards = await Promise.all(Object.keys(CARDS).filter(key => timing[key]).map(async key => {
    const span = timing[key], own = cues.filter(cue => cue.start >= span.start - 1e-9 && cue.start < span.end), drawing = own.length ? subtitleDrawing : null;
    const band = drawing ? Math.max(0, ...own.map(cue => drawnArea(drawing.canvas({ rows: cue.rows }))).filter(Boolean).map(([, y]) => (stage.height - y) / unitOf(stage))) : 0;
    const sheet = await loadCard(key, edit[key], span, stage, compositor, accent, band);
    const holds = key === 'startCard' ? { frame: 'first', at: timing.take.start } : { frame: 'last', at: lastTake };
    return { key, span, cues: own, drawing, sheet, holds, take: null };
  }));
  // Before the Take, and from the End card on, the Take holds its first or last frame, which the card's shader receives.
  const takeAt = time => Math.min(time, lastTake);
  const unit = unitOf(stage), spacing = 2 * unit; // on-screen pixels between the moments a frame averages
  /** Where stage point `p` shows on screen, in output pixels, under the camera `view`. */
  const onScreen = (p, view) => screenAt(p, view, stage);
  const apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]); // the distance between two points
  const corners = [[0, 0], [stage.width, 0], [0, stage.height], [stage.width, stage.height]];
  /** How far, in output pixels, what the camera shows at view `to` has moved on screen since view `from`: the most at any corner of the Final. */
  const cameraMoved = (from, to) => Math.max(...corners.map(c => apart(onScreen([(c[0] - stage.width / 2) / to.zoom + to.x, (c[1] - stage.height / 2) / to.zoom + to.y], from), c)));
  /** The Cursor's point, scale and shape at Final time `time`, heading back to the Loop's start as it ends; null before the first pointer sample. */
  const pointed = time => track && track.at(map.sourceAt(time)), pointerAt = loop ? loopCursor(loop, pointed) : pointed;
  /** How hidden the Cursor is at Final time `t`, where the Scenario or typing hid it and as the Final or the Loop ends. */
  const hiddenAt = loop ? loopHidden(loop, t => cursorHiddenAt(cursorHidden, t), pointed) : t => cursorHiddenAt(cursorHidden, t);
  /** The Cursor at Final time `time` under `view`, as the compositor places it, with its tip in stage pixels; null before the first pointer sample. */
  const cursorAt = (time, view) => {
    const now = pointerAt(time);
    if (!now) return null;
    // The Cursor scales around its hotspot, so a press keeps its tip on the target.
    const shape = drawnShape(now.shape, drawn), sprite = cursorSprites[shape], k = now.scale, frames = cursorTextures[shape];
    return { view, tip: at(now.x, now.y), texture: frames[Math.floor(time * frames.length) % frames.length], rect: [...at(now.x + sprite.offset.x * k, now.y + sprite.offset.y * k), sprite.size.w * k * stage.scale, sprite.size.h * k * stage.scale] };
  };
  /** The output pixels the Cursor covers at its moments, [x, y, w, h], inside the Final. */
  const areaOf = cursors => {
    const points = cursors.flatMap(({ view, rect: [x, y, w, h] }) => [onScreen([x, y], view), onScreen([x + w, y + h], view)]);
    const left = Math.max(0, Math.min(...points.map(p => p[0]))), top = Math.max(0, Math.min(...points.map(p => p[1])));
    return [left, top, Math.max(0, Math.min(stage.width, Math.max(...points.map(p => p[0]))) - left), Math.max(0, Math.min(stage.height, Math.max(...points.map(p => p[1]))) - top)];
  };
  const effectTextures = [];
  let subtitleTexture = null, shown = -1, shownOnCard = null, top = false, raise = 0, keycapTexture = null, keycapsShown = null, keycapMiddle = null, keycapBackdrop = { index: -1 }, badgeTexture = null, badgeShown = null;
  /**
   * Draws the Take at Final time `t` into the compositor's frame, with its Subtitles unless `held`: the frame
   * a card holds, `first` for the Start card, without the Title, which comes in with the Take, or `last` for
   * the End card. A card shows its own Subtitles.
   */
  const drawTake = (t, cropAt, held = null) => {
    const viewAt = time => cameraView(cropAt(time), stage), view = viewAt(t), source = map.sourceAt(t);
    const span = compositor.blurs ? exposure(t, edit.output.fps, edit.output.shutter, cuts) : null, startView = span && viewAt(span.start);
    const views = moments(t, span, span ? cameraMoved(startView, view) : 0, spacing).map(time => time === t ? view : viewAt(time));
    // The window's effects are drawn once, under the tab it shows first. Each window carries the masks on its Tab.
    const maskedNow = masks.at(t);
    // The Cursor fades out as a spotlight fades in, so nothing but the light draws the eye, and where it is hidden.
    const gone = Math.max(hiddenAt(t), ...maskedNow.filter(mask => mask.drawn === 'light').map(mask => mask.opacity));
    const cursorEnd = gone < 1 ? cursorAt(t, view) : null, cursorStart = span && cursorEnd && cursorAt(span.start, startView);
    const cursors = moments(t, cursorStart ? span : null, cursorStart ? apart(onScreen(cursorStart.tip, startView), onScreen(cursorEnd.tip, view)) : 0, spacing)
      .map(time => time === t ? cursorEnd : cursorAt(time, viewAt(time))).filter(Boolean).map(cursor => ({ ...cursor, opacity: 1 - gone }));
    const shownNow = shownTabs.at(t).filter(({ tab }) => pages.has(tab)).flatMap((shownTab, i) => {
      const w = windowOf(shownTab, source, i === 0 || shownTab.popup);
      return (windows ? desktopWindows(w, source) : [w]).map(each => masked(each, shownTab.tab, maskedNow));
    });
    const cue = subtitleDrawing && !held ? cues.findIndex(c => t >= c.start && t < c.end) : -1;
    if (cue >= 0 && cue !== shown) {
      const canvas = subtitleDrawing.canvas({ rows: cues[cue].rows }), area = inView.length ? drawnArea(canvas) : null;
      subtitleTexture = compositor.sprite(canvas, subtitleTexture, false);
      // A cue that would cover what must stay in view while it shows moves up, as far from the top as it was from the bottom;
      // one outside the window stays put.
      top = Boolean(area) && cueOnTop(cues[cue], inView, area, { ...framing, cropAt });
      raise = top ? stage.height - 2 * area[1] - area[3] : 0;
    }
    shown = cue;
    // A badge is drawn once per rate; CueTake fades it in and out with its span.
    const badge = badgeDrawing && badgeAt(map, t, fastForwardBadge.minSeconds);
    if (badge && badge.rate !== badgeShown) badgeTexture = compositor.sprite(badgeDrawing.canvas({ rate: badge.rate }), badgeTexture, false);
    badgeShown = badge ? badge.rate : badgeShown;
    // Each click effect is drawn once a frame, at its on-screen scale so thin strokes stay crisp, then placed under each view.
    const sparks = (effect ? sparksAt(pressList, clickEffect, source) : []).map((press, i) => {
      const scale = stage.scale * view.zoom, ctx = canvas2d(2 * effect.reach * scale, 2 * effect.reach * scale);
      ctx.scale(scale, scale); ctx.translate(effect.reach, effect.reach);
      effect.paint(ctx, press.progress);
      effectTextures[i] = compositor.sprite(ctx.canvas, effectTextures[i], false);
      return [effectTextures[i], [...at(press.x - effect.reach, press.y - effect.reach), 2 * effect.reach * stage.scale, 2 * effect.reach * stage.scale]];
    });
    // Each show is drawn once, and again when its count goes up; CueTake fades it in and grows it into
    // place about the middle of what it drew (keycapMiddle), so it pops up where the viewer will read it.
    // A show is drawn for how light the Final is (backdrop) on its first frame, measured on that frame drawn without anything over it.
    const keycap = keycapDrawing && keys.at(t), drawnAs = keycap && `${keycap.index}×${keycap.count}`;
    const frame = screen => compositor.frame(views, shownNow, draw => { for (const [texture, rect] of sparks) draw(texture, rect); }, cursors, cursors.length > 1 ? areaOf(cursors) : null, screen, title && held !== 'first' && { sheet: title, time: t - timing.take.start, duration: timing.take.end - timing.take.start });
    if (keycap && keycap.index !== keycapBackdrop.index) { frame(null); keycapBackdrop = { index: keycap.index, lightness: compositor.lightness() }; }
    if (keycap && drawnAs !== keycapsShown) {
      const canvas = keycapDrawing.canvas({ keys: keycap.keys, ...(keycap.name && { name: keycap.name }), count: keycap.count, backdrop: keycapBackdrop.lightness }), area = drawnArea(canvas);
      keycapTexture = compositor.sprite(canvas, keycapTexture, false);
      keycapMiddle = area ? [area[0] + area[2] / 2, area[1] + area[3] / 2] : [stage.width / 2, stage.height / 2];
    }
    keycapsShown = drawnAs ?? keycapsShown;
    frame(cue >= 0 || keycap || badge ? draw => {
      if (keycap) {
        const [mx, my] = keycapMiddle, k = keycap.scale;
        draw(keycapTexture, [mx * (1 - k), my * (1 - k), stage.width * k, stage.height * k], keycap.opacity);
      }
      if (badge) draw(badgeTexture, [0, 0, stage.width, stage.height], badge.opacity);
      if (cue >= 0) draw(subtitleTexture, [0, raise, stage.width, stage.height]);
    } : null);
    return { cue, top: cue >= 0 && top, keycap: keycap && { ...keycap, backdrop: keycapBackdrop.lightness }, badge, masks: [...new Set(shownNow.flatMap(w => w.masks ?? []))], averaged: { camera: views.length, cursor: cursors.length }, card: null };
  };
  return {
    stage, compositor, keycapShows: keys.shows,
    /** The Tabs shown at Final time `t`, in drawing order, those of the Take's first frame before it and its last from the End card on. */
    shown: t => shownTabs.at(takeAt(t)),
    /** The Source time the Final shows at `t`, held at the Take's first frame before it and its last from the End card on. */
    sourceAt: t => map.sourceAt(takeAt(t)),
    /** Fills a Tab's page with a frame of its Source. */
    upload,
    /** The camera's crop for every frame of the Final (final-camera.js). */
    crops() {
      return camera.crops(edit.output.fps);
    },
    /** How the camera did over the Take, drawn as `crops` (camera-report.js). */
    cameraReport: crops => cameraReport({ viewport, tabs, pointer, events, windows, elements }, edit, map, cameraStage(stage), crops),
    /**
     * Draws Final time `moment` with the camera showing `cropAt(time)`, a viewport rectangle in CSS pixels at
     * any Final time; returns the index of the cue it shows, or -1, and whether it moved to the top
     * (`top`), the keycap show, or null, the fast-forward badge, or null, the indexes of the masks it drew, how many moments the camera
     * and the Cursor averaged (`averaged`), and the card it drew (`card`, `startCard` or `endCard`), or null.
     *
     * While a card shows, its shader draws every frame from the Background, the frame of the Take it holds,
     * without the Background (its windows and everything over them: the Title on the End card, not the Start
     * card), and its layers; the Subtitles of its Lines go over it.
     *
     * Motion blur: over the frame's exposure (shutter.js) the window and what moves with it are composed
     * under the camera at several moments, and the Cursor at several points of its path, each one moment
     * per two 1080p pixels it moves on screen. The Background stays still, and the page shows one Source
     * frame, so motion inside the page is not blurred.
     */
    draw(moment, cropAt) {
      const card = cards.find(({ span }) => moment >= span.start - 1e-9 && moment < span.end - 1e-9);
      if (!card) return drawTake(moment, cropAt);
      // A card: its shader composes the Background, the frame of the Take it holds, and its layers; its Lines' Subtitles go over it.
      card.take ??= compositor.hold(() => drawTake(card.holds.at, cropAt, card.holds.frame));
      const cue = card.drawing ? card.cues.findIndex(c => moment >= c.start && moment < c.end) : -1;
      if (cue >= 0 && card.cues[cue] !== shownOnCard) subtitleTexture = compositor.sprite(card.drawing.canvas({ rows: card.cues[cue].rows }), subtitleTexture, false);
      shownOnCard = cue >= 0 ? card.cues[cue] : null;
      compositor.card(card.sheet, moment - card.span.start, card.span.end - card.span.start, card.take, cue >= 0 ? draw => draw(subtitleTexture, [0, 0, stage.width, stage.height]) : null);
      return { cue: cue >= 0 ? cues.indexOf(card.cues[cue]) : -1, top: false, keycap: null, badge: null, masks: [], averaged: { camera: 1, cursor: 0 }, card: card.key };
    },
  };
}

/** A WritableStream that posts each positioned chunk to Node, which writes it into the Final. */
const uploadStream = url => new WritableStream({
  async write(chunk) {
    const response = await fetch(`${url}?position=${chunk.position}`, { method: 'POST', body: chunk.data });
    if (!response.ok) throw new Error(`Writing the Final failed: ${response.status}`);
  },
});

/**
 * Each frame of a Source as follow.js reads it: in gray at its Tab's size in CSS px (`width` ×
 * `height`), one byte a pixel, blurred by a 3×3 box. The GPU draws four pixels into each texel, which
 * reads back as the pixels in order, row by row from the top.
 */
function grayFrames(width, height) {
  const columns = Math.ceil(width / 4), gl = new OffscreenCanvas(1, 1).getContext('webgl2', { antialias: false, depth: false });
  const compile = (type, text) => { const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl.VERTEX_SHADER, VERTEX));
  gl.attachShader(p, compile(gl.FRAGMENT_SHADER, `#version 300 es
precision highp float;
uniform sampler2D uSource; uniform vec2 uSize; out vec4 color;
// A CSS pixel's gray, sampled at its center: a Source drawn at a larger scale averages the device pixels under it.
float luma(vec2 px) { return dot(texture(uSource, clamp(px, vec2(0.5), uSize - 0.5) / uSize).rgb, vec3(0.299, 0.587, 0.114)); }
float gray(vec2 px) { float sum = 0.0; for (int dy = -1; dy <= 1; dy++) for (int dx = -1; dx <= 1; dx++) sum += luma(px + vec2(dx, dy)); return sum / 9.0; }
void main() { vec2 px = vec2(floor(gl_FragCoord.x) * 4.0 + 0.5, gl_FragCoord.y); color = vec4(gray(px), gray(px + vec2(1, 0)), gray(px + vec2(2, 0)), gray(px + vec2(3, 0))); }`));
  gl.bindAttribLocation(p, 0, 'p'); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  gl.useProgram(p); gl.uniform2f(gl.getUniformLocation(p, 'uSize'), width, height);
  gl.bindVertexArray(gl.createVertexArray()); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const source = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, source);
  for (const [key, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, key, value);
  const target = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, target); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, columns, height);
  gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer()); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target, 0);
  gl.viewport(0, 0, columns, height);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, source);
  return {
    read(frame) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, frame);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      const data = new Uint8Array(columns * 4 * height);
      gl.readPixels(0, 0, columns, height, gl.RGBA, gl.UNSIGNED_BYTE, data);
      return { data, width, height, stride: columns * 4 };
    },
    dispose() { gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}

/** Seconds before a Mask's span whose frames are followed too, so its element's template and place are known as it starts. */
const FOLLOW_AHEAD = 5;

/**
 * The Timeline's `elements` with each one a Mask in `masks` follows, of any Edit, moved where its
 * Source's frames show it (follow.js), from FOLLOW_AHEAD before its Masks' spans, up to Source second
 * `until`. `apps` says the Take is of Apps, whose Source can show a change before its Timeline notes it.
 * A followed element also has the spans it was `lost` in and the starts of those whose first frame
 * already shows it, `alreadyShown`. Also `seconds`, how long following took, null where no Mask follows
 * an element.
 */
async function followMasks(sourceUrls, tabs, elements, masks, { apps, until = Infinity }) {
  const started = performance.now(), spans = new Map();
  for (const { element, start = 0, end = Infinity } of masks) if (element !== undefined) spans.set(element, [...spans.get(element) ?? [], [start, end]]);
  const followed = new Map();
  for (const { tab, url } of sourceUrls) {
    const mine = elements.filter(element => spans.has(element.id) && element.tab === tab), { viewport, start = 0 } = tabs.find(other => other.id === tab) ?? {};
    if (!mine.length || !viewport) continue;
    const drift = apps ? DRIFT.apps : DRIFT.page, follow = follower(mine, { width: viewport.width, height: viewport.height, drift, spans });
    const wanted = s => mine.some(element => spans.get(element.id).some(([from, to]) => s >= from - FOLLOW_AHEAD && s <= to + 2));
    // Whether a span starts from frame `s` up to the next frame, at `next`: frame `s` is then shown as it starts.
    const opens = (s, next) => mine.some(element => spans.get(element.id).some(([from]) => s <= from && next > from));
    const track = await new MB.Input({ formats: MB.ALL_FORMATS, source: new MB.UrlSource(url) }).getPrimaryVideoTrack();
    const reader = frameReader(track, await track.getDecoderConfig()), gray = grayFrames(viewport.width, viewport.height);
    try {
      // The frame before a wanted one is held, since a still page adds none: it may be the one a span starts on.
      let origin = null, held = null;
      for (let frame = await reader.next(); frame; frame = await reader.next()) {
        origin ??= frame.timestamp;
        const s = start + (frame.timestamp - origin) / 1e6;
        if (held && (wanted(s) || opens(held.s, s))) follow.push(held.s, gray.read(held.frame));
        else if (held) follow.skip(held.s);
        held?.frame.close();
        held = null;
        if (s > until + 2) { frame.close(); break; }
        if (wanted(s)) { follow.push(s, gray.read(frame)); frame.close(); } else held = { s, frame };
      }
      if (held && opens(held.s, Infinity)) follow.push(held.s, gray.read(held.frame));
      held?.frame.close();
    } finally { reader.close(); gray.dispose(); }
    for (const element of follow.end().elements) followed.set(element.id, element);
  }
  return { elements: elements.map(element => followed.get(element.id) ?? element), seconds: spans.size ? +((performance.now() - started) / 1000).toFixed(2) : null };
}

/**
 * Each Tab's Source read in order, for sample and hold: `at(seconds)` gives the latest frame at or
 * before that Source time of the Take, or the first before it. A Tab that records nothing is left out.
 */
async function openSources(sources, tabs) {
  const opened = new Map();
  for (const { tab, url } of sources) {
    const track = await new MB.Input({ formats: MB.ALL_FORMATS, source: new MB.UrlSource(url) }).getPrimaryVideoTrack();
    const reader = frameReader(track, await track.getDecoderConfig());
    const current = await reader.next();
    if (!current) { reader.close(); continue; }
    const start = tabs.find(t => t.id === tab)?.start ?? 0, state = { current, next: await reader.next(), origin: current.timestamp };
    opened.set(tab, {
      url, start, reader, size: { width: track.codedWidth, height: track.codedHeight }, first: current, origin: current.timestamp / 1e6,
      async at(seconds) {
        const due = state.origin + Math.round((seconds - start) * 1e6);
        while (state.next && state.next.timestamp <= due) {
          if (state.current !== current) state.current.close();
          state.current = state.next; state.next = await reader.next();
        }
        return state.current;
      },
      close() { if (state.current !== current) state.current.close(); state.next?.close(); current.close(); reader.close(); },
    });
  }
  if (!opened.has(tabs[0].id)) throw new Error('Source has no video frames');
  return opened;
}

/**
 * An MP4 streamed to `url` as it is written: an H.264 track `width` × `height` at `fps`, `frames` long, at the
 * quantizer `quality` where the hardware encoder takes one and at a bitrate otherwise. `output` takes any other
 * track before `start()`; `mux(source, packet, meta)` adds a packet of one in order with the video's, and
 * `fail(error)` stops the writing at the next frame. `add(canvas, i)` encodes frame `i` from the canvas, and
 * `finish(drain)` flushes the encoder, waits for `drain` to finish the other tracks and finalizes the file.
 */
function mp4Writer(url, { width, height, fps, frames, quality }) {
  const output = new MB.Output({ format: new MB.Mp4OutputFormat({ fastStart: 'reserve' }), target: new MB.StreamTarget(uploadStream(url), { chunked: true }) });
  const packets = new MB.EncodedVideoPacketSource('avc');
  output.addVideoTrack(packets, { frameRate: fps, maximumPacketCount: frames });
  let failure = null, muxed = Promise.resolve(), encoder = null, chosen = null;
  const fail = error => { failure ??= error; };
  const mux = (source, packet, meta) => { muxed = muxed.then(() => source.add(packet, meta)).catch(fail); };
  const check = () => { if (failure) throw failure; };
  return {
    output, mux, fail,
    get codec() { return chosen.config.codec; },
    get rateControl() { return chosen.rateControl; },
    async start() {
      await output.start();
      // Constant quality in hardware; any other H.264 encoder at a bitrate.
      chosen = await firstEncoder([
        { codec: 'avc', hardwareAcceleration: 'prefer-hardware', quantizer: quality },
        { codec: 'avc', hardwareAcceleration: 'no-preference', bitsPerPixel: 0.07 },
      ], { width, height, fps, latencyMode: 'quality' });
      if (!chosen) throw new Error(`No H.264 encoder supports ${width}×${height} at ${fps} fps`);
      encoder = new VideoEncoder({
        output(chunk, meta) {
          // Chromium tags the stream sRGB; the pixels are BT.709, so label them as such.
          const colorSpace = meta?.decoderConfig?.colorSpace;
          if (colorSpace) meta = { ...meta, decoderConfig: { ...meta.decoderConfig, colorSpace: { ...colorSpace, transfer: 'bt709' } } };
          mux(packets, MB.EncodedPacket.fromEncodedChunk(chunk), meta);
        },
        error: fail,
      });
      encoder.configure(chosen.config);
    },
    async add(canvas, i) {
      check();
      const videoFrame = new VideoFrame(canvas, { timestamp: Math.round(i * 1e6 / fps), duration: Math.round(1e6 / fps) });
      encoder.encode(videoFrame, { keyFrame: i % (fps * 2) === 0, ...chosen.encodeOptions });
      videoFrame.close();
      while (encoder.encodeQueueSize > 4) await new Promise(resolve => encoder.addEventListener('dequeue', resolve, { once: true }));
    },
    async finish(drain) {
      await encoder.flush();
      check();
      await drain?.();
      await muxed;
      check();
      await output.finalize();
    },
    close() { if (encoder && encoder.state !== 'closed') encoder.close(); },
  };
}

window.cuetakeRender = async ({ sources: sourceUrls, finalUrl, duration, viewport, pointer, shapes, events, tabs, elements, windows, favicons, edit, narration }) => {
  const { quality, fps } = edit.output;
  const { width, height } = outputSize(edit);
  const started = performance.now();
  const sources = await openSources(sourceUrls, tabs);
  const { timing, voice } = await prepareFinal(edit, narration, duration), { map } = timing, frameCount = timing.frames, seconds = timing.seconds;
  const followed = await followMasks(sourceUrls, tabs, elements, edit.masks ?? [], { apps: !!windows });
  // Sound is heard only in the spans the Edit names, each moved into Final time, and never under a Line or in a fast-forward.
  const take = { map, duration };
  const soundIssues = soundProblems(edit.sound, { ...take, lines: voice?.placed ?? [], fastForward: edit.fastForward });
  if (soundIssues.length) throw new Error(`The Sound cannot be heard: ${soundIssues.join('; ')}`);
  const tabSounds = await decodeSound(sources, edit.sound.heard, windows ? { lag: 0, missing: DESKTOP_HAS_NO_SOUND } : { lag: SOUND_LAG, missing: SOURCES_HAVE_NO_SOUND });
  const sound = tabSounds && { volume: edit.sound.volume, tabs: tabSounds, heard: heardInFinal(edit.sound.heard, take) };
  // A click sound plays as each press goes down and comes up, lower while a Line speaks, never in a fast-forward.
  const clickIssues = clickSoundProblems(edit.clickSound);
  if (clickIssues.length) throw new Error(`The click sound cannot play: ${clickIssues.join('; ')}`);
  const plays = edit.clickSound ? clickPlays(events, map, voice?.placed) : [];
  const clicks = plays.length ? { ...await decodeClickSound(edit.clickSound), volume: edit.clickSound.volume, plays } : null;
  const writer = mp4Writer(finalUrl, { width, height, fps, frames: frameCount, quality });
  // The mix is fed a second ahead of the video.
  let audio = null;
  if (voice || sound || clicks) {
    const { codec, config } = await audioConfig(), source = new MB.EncodedAudioPacketSource(codec);
    // Mediabunny's bound: a packet per 10 ms at most, plus a third for safety.
    writer.output.addAudioTrack(source, { maximumPacketCount: Math.ceil(seconds * 100 * 4 / 3) + 16 });
    // Both in samples: the encoder's delay, and the mix, as long as the video.
    const delay = await encoderDelay(config), mix = await mixAudio({ voice, volume: narration?.volume, sound, clicks }, seconds);
    const encoder = new AudioEncoder({
      output(chunk, meta) {
        // Each packet is stamped by the input it encodes: the priming falls before 0, which the MP4's
        // edit list then skips, and packets that start after the video are left out.
        const start = samplesIn(chunk.timestamp) - delay;
        if (start >= mix.length) return;
        const packet = MB.EncodedPacket.fromEncodedChunk(chunk).clone({ timestamp: start / SAMPLE_RATE, duration: samplesIn(chunk.duration) / SAMPLE_RATE });
        writer.mux(source, packet, meta);
      },
      error: writer.fail,
    });
    encoder.configure(config);
    audio = { codec, delay, encoder, mix, fed: 0 };
  }
  const feedAudio = async until => {
    const end = Math.min(audio.mix.length, Math.round(until * SAMPLE_RATE));
    if (end <= audio.fed) return;
    const data = new AudioData({ format: 'f32-planar', sampleRate: SAMPLE_RATE, numberOfFrames: end - audio.fed, numberOfChannels: 1, timestamp: Math.round(audio.fed * 1e6 / SAMPLE_RATE), data: audio.mix.getChannelData(0).slice(audio.fed, end) });
    audio.fed = end;
    audio.encoder.encode(data); data.close();
    while (audio.encoder.encodeQueueSize > 2) await new Promise(resolve => audio.encoder.addEventListener('dequeue', resolve, { once: true }));
  };
  await writer.start();

  const cues = voice?.cues ?? [], shownFrames = cues.map(() => null), raised = cues.map(() => false), keycapFrames = [], keycapBackdrops = [], badgeFrames = [], maskFrames = [];
  const cardFrames = {};
  const sizes = new Map([...sources].map(([tab, source]) => [tab, source.size]));
  const recorded = tabs.filter(tab => sources.has(tab.id)), uploaded = new Map();
  const scene = await createScene(edit, viewport, { pointer, shapes, events, tabs: recorded, elements: followed.elements, windows, favicons }, sizes, sources.get(recorded[0].id).first, cues, timing), { compositor } = scene;
  const crops = scene.crops(), camera = time => cropAt(crops, fps, time), blurred = { camera: 0, cursor: 0 };
  try {
    for (let i = 0; i < frameCount; i++) {
      // Sample and hold: each Tab shown shows the latest frame of its Source at or before this moment's Source time (VFR → CFR).
      for (const { tab } of scene.shown(i / fps)) {
        const frame = await sources.get(tab)?.at(scene.sourceAt(i / fps));
        if (frame && uploaded.get(tab) !== frame) { scene.upload(tab, frame); uploaded.set(tab, frame); }
      }
      if (audio && i % fps === 0) await feedAudio(i / fps + 1);
      const { cue, top, keycap, badge, masks, averaged, card } = scene.draw(i / fps, camera);
      if (card) cardFrames[card] = [cardFrames[card]?.[0] ?? i, i];
      for (const index of masks) maskFrames[index] = [maskFrames[index]?.[0] ?? i, i];
      if (averaged.camera > 1) blurred.camera++;
      if (averaged.cursor > 1) blurred.cursor++;
      if (cue >= 0) { shownFrames[cue] = [shownFrames[cue]?.[0] ?? i, i]; raised[cue] = top; }
      if (keycap) { keycapFrames[keycap.index] = [keycapFrames[keycap.index]?.[0] ?? i, i]; keycapBackdrops[keycap.index] = keycap.backdrop; }
      if (badge) badgeFrames[badge.index] = [badgeFrames[badge.index]?.[0] ?? i, i];
      await writer.add(compositor.canvas, i);
    }
    await writer.finish(async () => { if (audio) { await feedAudio(Infinity); await audio.encoder.flush(); } });
  } finally {
    for (const source of sources.values()) source.close();
    writer.close();
    if (audio && audio.encoder.state !== 'closed') audio.encoder.close();
  }
  return {
    width, height, frames: frameCount, sourceFrames: [...sources.values()].reduce((sum, source) => sum + source.reader.stats().decoded, 0), codec: writer.codec,
    rateControl: writer.rateControl, gpu: compositor.gpu,
    // What the camera knew of the stage, for verify to find the camera Render drew (dead-time.js).
    stage: cameraStage(scene.stage),
    // How the camera did over the Take, for camera changes to be compared by numbers (camera-report.js).
    camera: scene.cameraReport(crops),
    // How many frames blurred the camera's and the Cursor's motion; a GPU without float render targets blurs none.
    motionBlur: { shutter: compositor.blurs ? shutterOf(edit.output.shutter) : 0, ...(!compositor.blurs && shutterOf(edit.output.shutter) > 0 && { note: 'This GPU cannot render to float textures, so the Final has no motion blur' }), frames: blurred },
    seconds: +((performance.now() - started) / 1000).toFixed(2),
    // Each fast-forward in Final seconds, with the first and last frame its badge was drawn on (null without a badge).
    ...(map.spans.length && { fastForwards: map.spans.map((span, i) => ({ ...span, frames: badgeFrames[i] ?? null })) }),
    // Each mask with its span in Final seconds, the first and last frame it was drawn on (null when its element never showed), and whether its element already showed as it began.
    ...(edit.masks?.length && { masks: edit.masks.map(({ effect, element, box, start = 0, end }, i) => ({
      effect, ...(element !== undefined ? { element } : { box }), start: map.outputAt(start), end: end === undefined ? timing.take.end : map.outputAt(end), frames: maskFrames[i] ?? null,
      ...(followed.elements.find(({ id }) => id === element)?.alreadyShown?.includes(start) && { alreadyShown: true }),
    })) }),
    // How long finding each masked element in its Source's frames took (follow.js).
    ...(followed.seconds !== null && { following: { seconds: followed.seconds } }),
    // Each keycap show with the first and last output frame it was drawn on, and how light the Final was as it showed (0 to 1).
    ...(scene.keycapShows.length && { keycaps: scene.keycapShows.map((show, i) => ({ t: show.t, keys: show.keys, ...(show.name && { name: show.name }), presses: show.presses.length, frames: keycapFrames[i] ?? null, ...(keycapBackdrops[i] !== undefined && { backdrop: +keycapBackdrops[i].toFixed(2) }) })) }),
    // `encoderDelay`: the samples the encoder delays its input by (AAC's priming), which the MP4's edit list skips.
    ...(audio && { audio: { codec: audio.codec, sampleRate: SAMPLE_RATE, channels: 1, bitrate: AUDIO_BITRATE, encoderDelay: audio.delay } }),
    // Where the viewer hears the Sound, in Final seconds.
    ...(sound && { sound: { volume: sound.volume, heard: sound.heard.map(({ start, end }) => ({ start, end })) } }),
    // Where a click sound plays, in Final seconds, whether as a release, and whether a Line lowered it.
    ...(clicks && { clickSound: { volume: clicks.volume, ...(edit.clickSound.src && { src: edit.clickSound.src }), plays: clicks.plays } }),
    // Each card in Final seconds, with the first and last frame it was drawn on.
    ...Object.fromEntries(Object.keys(CARDS).filter(key => timing[key]).map(key => [key, { start: timing[key].start, end: timing[key].end, frames: cardFrames[key] ?? null }])),
    ...(voice && {
      lines: voice.placed.map(lineReport),
      // Each cue with the first and last output frame it was drawn on (null when Subtitles are not burned in),
      // and whether it moved to the top so as not to cover a target.
      subtitles: cues.map((cue, i) => ({ ...cue, frames: shownFrames[i], top: raised[i] })),
    }),
  };
};

/** Bytes posted to Node at once, as the render page's reads are served (render.js RANGE_CHUNK). */
const POST_CHUNK = 8 * 1024 * 1024;

/**
 * A GIF written to `url` (gif.js), in mp4Writer's shape so a Loop writes either: `add(canvas)` reads each
 * frame's pixels from the compositor's canvas, in turn, and `finish()` posts the whole file to Node in parts.
 * It has nothing to start or release.
 */
function gifFile(url, { width, height, fps }) {
  const gif = gifWriter({ width, height, fps }), ctx = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true });
  return {
    async start() {},
    add(canvas) {
      ctx.drawImage(canvas, 0, 0);
      gif.add(ctx.getImageData(0, 0, width, height).data);
    },
    async finish() {
      const bytes = gif.finish(), post = uploadStream(url).getWriter();
      for (let position = 0; position < bytes.length; position += POST_CHUNK) await post.write({ position, data: bytes.subarray(position, position + POST_CHUNK) });
      await post.close();
    },
    close() {},
  };
}

/**
 * Writes one file of the Take's Loop, `plan` (loop.js loopPlan's): its output in `format`, to `url`. The same
 * scene as the Final composes it at that output's size and frame rate, from the Loop's start to its end, muted
 * and bare: no audio, Subtitles or cards, and as it ends the Cursor and the camera head back to where they
 * were at its start, where the Final's camera heads back wide and its Cursor fades out.
 */
window.cuetakeLoop = async ({ sources: sourceUrls, url, duration, viewport, pointer, shapes, events, tabs, elements, windows, favicons, edit, plan, format }) => {
  const started = performance.now();
  const { file, width, height, fps, frames } = plan.outputs.find(output => output.format === format);
  const looped = { ...edit, output: { ...edit.output, width, height, fps }, camera: { ...edit.camera, endWide: 0 }, ...Object.fromEntries(Object.keys(CARDS).map(key => [key, false])) };
  const sources = await openSources(sourceUrls, tabs), followed = await followMasks(sourceUrls, tabs, elements, edit.masks ?? [], { apps: !!windows });
  const sizes = new Map([...sources].map(([tab, source]) => [tab, source.size]));
  const recorded = tabs.filter(tab => sources.has(tab.id)), uploaded = new Map();
  const writer = format === 'gif' ? gifFile(url, { width, height, fps }) : mp4Writer(url, { width, height, fps, frames, quality: edit.output.quality });
  try {
    const scene = await createScene(looped, viewport, { pointer, shapes, events, tabs: recorded, elements: followed.elements, windows, favicons }, sizes, sources.get(recorded[0].id).first, [], finalTiming({ fastForward: edit.fastForward, duration, fps }), plan);
    const crops = scene.crops(), camera = loopCrop(plan, time => cropAt(crops, fps, time));
    await writer.start();
    for (let i = 0; i < frames; i++) {
      const t = plan.start + i / fps;
      for (const { tab } of scene.shown(t)) {
        const frame = await sources.get(tab)?.at(scene.sourceAt(t));
        if (frame && uploaded.get(tab) !== frame) { scene.upload(tab, frame); uploaded.set(tab, frame); }
      }
      scene.draw(t, camera);
      await writer.add(scene.compositor.canvas, i);
    }
    await writer.finish();
  } finally {
    for (const source of sources.values()) source.close();
    writer.close();
  }
  return { format, file, width, height, fps, frames, ...(format === 'mp4' && { codec: writer.codec, rateControl: writer.rateControl }), seconds: +((performance.now() - started) / 1000).toFixed(2) };
};

/** Decodes every packet of an audio track; returns how many packets and how many decoded chunks it saw. */
async function decodeAudioTrack(track) {
  let decoded = 0, packets = 0, failure = null;
  const decoder = new AudioDecoder({ output: data => { decoded++; data.close(); }, error: error => { failure = error; } });
  decoder.configure(await track.getDecoderConfig());
  try {
    for await (const packet of new MB.EncodedPacketSink(track).packets()) {
      decoder.decode(packet.toEncodedAudioChunk()); packets++;
      while (decoder.decodeQueueSize > 16) await new Promise(resolve => decoder.addEventListener('dequeue', resolve, { once: true }));
    }
    await decoder.flush();
  } finally { if (decoder.state !== 'closed') decoder.close(); }
  if (failure) throw failure;
  return { packets, decoded };
}

/**
 * The whole file at `url`, read in the bounded parts the render page is served (render.js serveRange):
 * a long 4K Final asked for at once would not fit in one Playwright message and would close the browser.
 */
async function readWhole(url) {
  let whole = null, at = 0;
  do {
    const response = await fetch(url, { headers: { range: `bytes=${at}-` } });
    if (!response.ok) throw new Error(`${url} could not be read (${response.status})`);
    const part = new Uint8Array(await response.arrayBuffer());
    const size = Number(/\/(\d+)$/.exec(response.headers.get('content-range') ?? '')?.[1] ?? part.length);
    whole ??= new Uint8Array(size);
    if (!part.length) break;
    whole.set(part, at); at += part.length;
  } while (at < whole.length);
  return whole.buffer;
}

/**
 * Reads a Final's container metadata and decodes every frame and audio packet. `lines` ([{ id, url,
 * audio }]) are decoded too, giving each Line's duration or the reason it cannot be read. `powers` are
 * the levels of its audio as a viewer hears it (sound.js audioPowers), null without an audio track or when the
 * browser cannot decode it whole.
 */
window.cuetakeInspect = async (url, lines = []) => {
  const input = new MB.Input({ formats: MB.ALL_FORMATS, source: new MB.UrlSource(url) });
  const track = await input.getPrimaryVideoTrack();
  const stats = await track.computePacketStats();
  const reader = frameReader(track, await track.getDecoderConfig());
  let frames = 0;
  try { for (let frame; (frame = await reader.next());) { frames++; frame.close(); } }
  finally { reader.close(); }
  const audioTrack = await input.getPrimaryAudioTrack();
  let audio = null;
  if (audioTrack) {
    audio = { codec: await audioTrack.getCodecParameterString(), sampleRate: audioTrack.sampleRate, channels: audioTrack.numberOfChannels, duration: await audioTrack.computeDuration() };
    try { audio = { ...audio, ...await decodeAudioTrack(audioTrack) }; } catch (error) { audio.error = error.message; }
  }
  // Decoded whole, as a player does, so the encoder's priming is skipped and each sample sits at its time in the Final.
  const powers = audio && !audio.error ? await readWhole(url)
    .then(bytes => new OfflineAudioContext(1, 1, SAMPLE_RATE).decodeAudioData(bytes))
    .then(buffer => audioPowers(buffer.getChannelData(0), buffer.sampleRate), () => null) : null;
  const measured = await Promise.all(lines.map(line => decodeLines([line]).then(([buffer]) => ({ id: line.id, duration: buffer.duration }), error => ({ id: line.id, error: error.message }))));
  return {
    codec: await track.getCodecParameterString(), width: track.displayWidth, height: track.displayHeight,
    duration: await track.computeDuration(), fps: +stats.averagePacketRate.toFixed(3), packets: stats.packetCount, decodedFrames: frames,
    audio, lines: measured, powers,
  };
};

/**
 * A GIF as a viewer's browser decodes it: its size, how many frames it shows, how long they last together in
 * seconds, and how often it repeats (`'forever'`, or a count).
 */
window.cuetakeInspectGif = async url => {
  const decoder = new ImageDecoder({ data: await readWhole(url), type: 'image/gif' });
  try {
    await decoder.tracks.ready;
    await decoder.completed;
    const track = decoder.tracks.selectedTrack;
    let duration = 0;
    for (let frameIndex = 0; frameIndex < track.frameCount; frameIndex++) {
      const { image } = await decoder.decode({ frameIndex });
      duration += image.duration ?? 0;
      image.close();
    }
    const { image } = await decoder.decode({ frameIndex: 0 }), width = image.displayWidth, height = image.displayHeight;
    image.close();
    return { width, height, frames: track.frameCount, duration: duration / 1e6, repeats: track.repetitionCount === Infinity ? 'forever' : track.repetitionCount };
  } finally { decoder.close(); }
};

/** The height in CSS px of the chrome `item` (forRender) drawn across a window `width` CSS px wide, as Render draws it (loadChrome); 0 for none. */
window.cuetakeChromeHeight = async (item, width) => item ? (await loadChrome(item, width)).height : 0;

/** Each Line's audio duration in seconds, for the Director to hold each Line while it is spoken. */
window.cuetakeMeasure = async lines => {
  const buffers = await decodeLines(lines);
  return Object.fromEntries(lines.map((line, i) => [line.id, buffers[i].duration]));
};

/**
 * The latest frame of `sink`'s track at or before `seconds`, or null before its first. Mediabunny looks for
 * a frame's key frame from the cluster that frame is in onwards; a Source with Sound has clusters that start
 * on audio and hold only delta frames, where it finds none, so the track is then decoded from its first key frame.
 */
async function sampleAt(sink, seconds) {
  const sample = await sink.getSample(seconds);
  if (sample) return sample;
  for await (const found of sink.samples(seconds, seconds + 1e-6)) if (found.timestamp <= seconds) return found; else found.close();
  return null;
}

/**
 * A Preview as a base64 PNG: each tile's Edit composed by the same scene as Render, over the Sources at
 * `at` seconds of the current Edit's Final with its camera, a card while one shows, or (`at` null) over the last
 * moment of the Take with the camera wide. Every tile shows the same moment of the Take, or the same second of
 * a card, though a Look's cards may be longer or shorter: one without the Start card `at` falls on shows the Take's first moment. An `at` past the end of the current Edit's Final is refused.
 */
window.cuetakePreview = async ({ sources: sourceUrls, duration, viewport, pointer, shapes, events, tabs, elements, windows, favicons, tiles, at }) => {
  const finals = [];
  for (const { edit, narration } of tiles) finals.push(await prepareFinal(edit, narration, duration));
  const current = finals[0].timing, last = current.take.end - 1 / tiles[0].edit.output.fps;
  if (at !== null && at > current.seconds) throw new Error(`--at must be between 0 and ${+current.seconds.toFixed(3)} seconds of the Final`);
  const t = at ?? last, source = current.map.sourceAt(Math.min(t, current.take.end));
  // Masks are drawn where the Source shows their elements, followed up to this moment as the Final follows them.
  const followed = await followMasks(sourceUrls, tabs, elements, tiles.flatMap(({ edit }) => edit.masks ?? []), { apps: !!windows, until: source });
  /** The second of `timing`'s Final that shows what `t` shows in the current Edit's. */
  const momentIn = timing => t < current.take.start ? Math.min(t, timing.take.start) : t >= current.take.end ? timing.take.end + t - current.take.end : timing.take.start + t - current.take.start;
  // Each Tab's first frame, and its frame at `t`, the latest at or before it or else its first.
  const frames = new Map(), samples = [];
  for (const { tab, url } of sourceUrls) {
    const track = await new MB.Input({ formats: MB.ALL_FORMATS, source: new MB.UrlSource(url) }).getPrimaryVideoTrack();
    const sink = new MB.VideoSampleSink(track), origin = await track.getFirstTimestamp(), start = tabs.find(other => other.id === tab)?.start ?? 0;
    const first = await sink.getSample(origin);
    if (!first) continue;
    const latest = await sampleAt(sink, origin + Math.max(0, source - start)) ?? first;
    samples.push(first, latest);
    frames.set(tab, { size: { width: track.codedWidth, height: track.codedHeight }, first: first.toVideoFrame(), now: latest.toVideoFrame() });
  }
  try {
    if (!frames.has(tabs[0].id)) throw new Error('Source has no video frames');
    const recorded = tabs.filter(tab => frames.has(tab.id)), sizes = new Map([...frames].map(([tab, { size }]) => [tab, size]));
    const sheet = previewSheet(tiles.map(({ edit }) => outputSize(edit)));
    const ctx = new OffscreenCanvas(sheet.width, sheet.height).getContext('2d');
    ctx.fillStyle = '#111114'; ctx.fillRect(0, 0, sheet.width, sheet.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.font = '600 22px system-ui, -apple-system, sans-serif'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#e5e7eb';
    for (const [i, { name, edit }] of tiles.entries()) {
      const { timing, voice } = finals[i], moment = momentIn(timing);
      const scene = await createScene(edit, viewport, { pointer, shapes, events, tabs: recorded, elements: followed.elements, windows, favicons }, sizes, frames.get(recorded[0].id).first, voice?.cues ?? [], timing);
      // At `at` the camera moves as in the Final, blurred the same way; otherwise it is wide and still.
      const { x, y, width: w, height: h } = zoomArea(scene.stage), wide = { x, y, w, h }, path = at === null ? [] : scene.crops();
      for (const { tab } of scene.shown(moment)) scene.upload(tab, frames.get(tab).now);
      scene.draw(moment, path.length ? time => cropAt(path, edit.output.fps, time) : () => wide);
      // Copy before yielding: the WebGL canvas does not keep its drawing buffer.
      const tile = sheet.tiles[i];
      ctx.drawImage(scene.compositor.canvas, tile.x, tile.y, tile.w, tile.h);
      if (tile.label) ctx.fillText(name, tile.label.x, tile.label.y);
      scene.compositor.dispose();
    }
    return await pngBase64(ctx.canvas);
  } finally {
    for (const { first, now } of frames.values()) { first.close(); now.close(); }
    for (const sample of samples) sample.close();
  }
};

async function pngBase64(canvas) {
  const blob = canvas.convertToBlob ? await canvas.convertToBlob({ type: 'image/png' }) : await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(binary);
}

/**
 * One frame of a Final, or of a Source, at `seconds`, as a base64 PNG. A Final's MP4 seeks to any frame; a
 * Source with Sound needs sampleAt.
 */
window.cuetakeFrame = async (url, seconds) => {
  const input = new MB.Input({ formats: MB.ALL_FORMATS, source: new MB.UrlSource(url) });
  const sample = await sampleAt(new MB.VideoSampleSink(await input.getPrimaryVideoTrack()), seconds);
  if (!sample) throw new Error(`No frame at ${seconds} s`);
  try {
    const canvas = new OffscreenCanvas(sample.displayWidth, sample.displayHeight);
    sample.draw(canvas.getContext('2d'), 0, 0);
    return pngBase64(canvas);
  } finally { sample.close(); }
};
