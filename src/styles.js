import fs from 'node:fs/promises';
import { basename, extname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CARDS } from './cards.js';

/**
 * The files an Edit or Look draws with (ADR 0005). A ref with an extension is a file, relative to the
 * Take, Look or Scenario that names it; a ref without one is a built-in from src/styles, with the
 * parameters it starts from. Built-ins are ordinary files agents can read and copy.
 */
export const BUILTIN_DIR = fileURLToPath(new URL('./styles/', import.meta.url));
export const BUILTINS = {
  fluted: { file: 'fluted.glsl', params: { count: 36, strength: 0.09, angle: 0 } },
  shadow: { file: 'shadow.glsl', params: { blur: 60, offset: 24, opacity: 0.5, rim: 0.12 } },
  browser: { file: 'browser.js', params: { dark: false } },
  'browser-dark': { file: 'browser.js', params: { dark: true } },
  macos: { file: 'macos.js', params: { dark: false } },
  'macos-dark': { file: 'macos.js', params: { dark: true } },
  arrow: { file: 'arrow.js', params: { thin: false } },
  'arrow-thin': { file: 'arrow.js', params: { thin: true } },
  dot: { file: 'dot.js', params: {} },
  spark: { file: 'spark.js', params: { radius: 32, length: 16, count: 8 } },
  keycaps: { file: 'keycaps.js', params: { symbols: true, fontSize: 34, color: '#ffffff', cap: '#1f1f23e6', edge: '#ffffff40', right: 80, bottom: 40, below: null, align: 'right' } },
  subtitles: { file: 'subtitles.js', params: { fontSize: 56, weight: 600, color: '#ffffff', stroke: '#000000', strokeWidth: 4, shadow: '#00000066', shadowBlur: 8, shadowOffset: 2, band: '', padding: 14, bottom: 40, below: null } },
  'fast-forward': { file: 'fast-forward.js', params: { fontSize: 30, color: '#ffffff', background: ['#7c5cff', '#ff5c9a'], inset: 24 } },
  title: { file: 'title.css', params: { fontSize: 56, weight: 700, color: '#ffffff', shadow: '0 4px 16px #00000099', top: 240 } },
  'start-card': { file: 'start-card.css', params: { fontSize: 84, weight: 700, color: '#ffffff', shadow: '0 4px 16px #00000099', logoHeight: 150, gap: 56 } },
  'end-card': { file: 'end-card.css', params: { fontSize: 76, weight: 700, color: '#ffffff', shadow: '0 4px 16px #00000099', logoHeight: 150, gap: 56 } },
  rise: { file: 'rise.glsl', params: { delay: 0.15, entrance: 0.6, stagger: 0.12, rise: 16, blur: 8, sweep: 0.9 } },
  overture: { file: 'overture.glsl', params: { background: true, dim: 0.4, backgroundBlur: 8, delay: 0.3, entrance: 0.8, stagger: 0.12, rise: 24, blur: 12, glow: 0.6, enter: 0.7, recede: 0.9, takeBlur: 16 } },
  finale: { file: 'finale.glsl', params: { background: true, dim: 0.4, backgroundBlur: 8, exit: 0.7, recede: 0.9, takeBlur: 16, delay: 0.3, entrance: 0.8, stagger: 0.12, rise: 24, blur: 12, glow: 0.6, breathe: 0.25 } },
};
/** The shader that animates each stylesheet item from its layout, unless the item names its own. */
export const SHEET_SHADERS = { title: 'rise', startCard: 'overture', endCard: 'finale' };
// A Title and each card are laid out by a stylesheet (`css`), which runs no code, and animated by a shader.
export const KINDS = ['shader', 'draw', 'image', 'css'];
export const isFile = ref => typeof ref === 'string' && extname(ref) !== '';

/** Every drawn item an Edit or (partial) Look holds. */
function items(style) {
  const { frame, cursor, clickEffect, keycaps, subtitles, fastForwardBadge, title } = style ?? {};
  return [...(Array.isArray(frame?.background) ? frame.background : []), ...(Array.isArray(frame?.effects) ? frame.effects : []), frame?.chrome, cursor, clickEffect, keycaps, subtitles, fastForwardBadge, title, ...Object.keys(CARDS).map(key => style?.[key])]
    .filter(item => item && typeof item === 'object');
}

/** A copy of `style` with every file ref (an item's drawing and its `files`) replaced by `map(ref)`. */
export function mapFiles(style, map) {
  const copy = structuredClone(style);
  for (const item of items(copy)) {
    for (const key of KINDS) if (isFile(item[key])) item[key] = map(item[key]);
    if (item.files) item.files = Object.fromEntries(Object.entries(item.files).map(([name, ref]) => [name, isFile(ref) ? map(ref) : ref]));
  }
  // A click sound names its file as `src`, and a card its logo as `logo`.
  if (isFile(copy?.clickSound?.src)) copy.clickSound.src = map(copy.clickSound.src);
  for (const key of Object.keys(CARDS)) if (isFile(copy?.[key]?.logo)) copy[key].logo = map(copy[key].logo);
  return copy;
}

/** The file refs `style` names, in order, without repeats. */
export function fileRefs(style) {
  const refs = new Set();
  mapFiles(style, ref => refs.add(ref));
  return [...refs];
}

/** The shader and drawing-code files `style` runs, for an agent to review before using a Look. */
export function codeRefs(style) {
  return [...new Set(items(style).flatMap(item => ['shader', 'draw'].map(key => item[key]).filter(isFile)))];
}

/** Refs made absolute against `dir`, so styling from several places can be merged. */
export const absolute = (style, dir) => mapFiles(style, ref => resolve(dir, ref));

/**
 * Copies every file `style` names (resolved against `fromDir`) into `toDir` and points the refs at the
 * copies as `prefix + name`. Files already inside `toDir` stay; a different file with a taken name gets a suffix.
 */
export async function bundle(style, fromDir, toDir, prefix = '') {
  const copies = new Map();
  for (const ref of fileRefs(style)) {
    const source = resolve(fromDir, ref);
    if (!relative(toDir, source).startsWith('..') && !isAbsolute(relative(toDir, source))) { copies.set(ref, prefix + relative(toDir, source)); continue; }
    const bytes = await fs.readFile(source);
    await fs.mkdir(toDir, { recursive: true });
    const ext = extname(source), stem = basename(source, ext);
    for (let n = 1; ; n++) {
      const name = n === 1 ? stem + ext : `${stem}-${n}${ext}`, target = join(toDir, name);
      const existing = await fs.readFile(target).catch(error => { if (error.code === 'ENOENT') return null; throw error; });
      if (existing && !existing.equals(bytes)) continue;
      if (!existing) await fs.writeFile(target, bytes);
      copies.set(ref, prefix + name);
      break;
    }
  }
  return mapFiles(style, ref => copies.get(ref));
}

const PAGE_TYPES = { '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.ogg': 'audio/ogg', '.flac': 'audio/flac', '.js': 'text/javascript', '.css': 'text/css', '.mjs': 'text/javascript', '.glsl': 'text/plain', '.frag': 'text/plain', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.otf': 'font/otf' };
export const contentType = path => PAGE_TYPES[extname(path).toLowerCase()] ?? 'application/octet-stream';

/**
 * The Edit as the render page reads it: each drawing becomes a URL under `/files/` (with its built-in
 * parameters underneath the item's own), and so do a click sound's file, as its `url`, and a card's
 * logo, in its place. A stylesheet item, the Title or a card, is served as its stylesheet's `url` and its
 * shader's `shaderUrl`, the built-in SHEET_SHADERS names when it names none, with the parameters of both
 * built-ins underneath its own. Refs resolve against `dir`; `files` collects the served names and paths, and
 * may be shared by several Edits.
 */
export function forRender(edit, dir, files = {}) {
  const serve = path => {
    let name = Object.keys(files).find(key => files[key] === path);
    if (!name) { name = `style-${Object.keys(files).length}${extname(path)}`; files[name] = path; }
    return `/files/${name}`;
  };
  /** The served URL of `ref`, a file or a built-in, and the built-in's parameters. */
  const drawing = ref => {
    if (isFile(ref)) return { url: serve(resolve(dir, ref)), params: {} };
    const builtin = BUILTINS[ref];
    if (!builtin) throw new Error(`No built-in named '${ref}'; built-ins are ${Object.keys(BUILTINS).join(', ')}, or name a file with its extension`);
    return { url: serve(join(BUILTIN_DIR, builtin.file)), params: builtin.params };
  };
  const copy = structuredClone(edit);
  for (const [slot, shader] of Object.entries(SHEET_SHADERS)) if (copy[slot]?.css !== undefined) copy[slot].shader ??= shader;
  for (const item of items(copy)) {
    const kind = item.css !== undefined ? 'css' : KINDS.find(key => item[key] !== undefined);
    if (!kind) continue;
    const ref = item[kind], { url, params } = drawing(ref), animated = kind === 'css' && drawing(item.shader);
    Object.assign(item, { ...animated?.params, ...params, ...item, ref, kind, url, ...(animated && { shaderUrl: animated.url }) });
    if (item.files) item.files = Object.fromEntries(Object.entries(item.files).map(([name, file]) => [name, serve(resolve(dir, file))]));
  }
  if (isFile(copy.clickSound?.src)) copy.clickSound.url = serve(resolve(dir, copy.clickSound.src));
  for (const key of Object.keys(CARDS)) if (isFile(copy[key]?.logo)) copy[key].logo = serve(resolve(dir, copy[key].logo));
  return { edit: copy, files };
}
