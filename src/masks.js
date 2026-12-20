/**
 * Masks, shared by Node and the render page. Pure functions, no imports.
 *
 * A Mask hides or points at a region of a Tab's page for a span of the Take: `blur` blurs it past
 * reading, `cover` fills it with a solid color, `spotlight` dims everything outside it, and `highlight`
 * tints it as a selection a hand just made, keeping the text under it legible. A mask
 * names either a fixed `box` in its Tab's CSS pixels, or an `element`: one of the Timeline's
 * `elements`, whose boxes Capture recorded over time, or with its `text`, the line boxes of each match
 * of that passage in it, which Render then follows by the Source's pixels (follow.js). Its `start` and `end` are Source seconds; without
 * them it runs from the start or to the end of the Take. Masks sit on the page under the camera.
 */

const clamp = value => Math.max(0, Math.min(1, value));

/**
 * A highlight shown from Final second `from` to `until`, at Final second `t`: how far its sweep has
 * reached across each box, as a share of its width, and its opacity. It sweeps in over `sweep` with no
 * fade-in, and fades out before its end over `ease`, or over half its span when that is shorter, so a
 * brief one still shows; one ending before its sweep finishes fades from where the sweep reached as
 * the fade began.
 */
function highlightAt({ sweep, ease }, from, until, t) {
  const fade = Math.min(ease, (until - from) / 2), fading = fade > 0 ? until - fade : until;
  return {
    opacity: fade > 0 ? clamp((until - t) / fade) : 1,
    reached: sweep > 0 ? clamp((Math.min(t, fading) - from) / sweep) : 1,
  };
}

/** A blur or cover, whole at once. */
const whole = () => ({ opacity: 1, reached: 1 });

/** A spotlight, easing in after its start and out before its end over `ease`. */
const eased = ({ ease }, from, until, t) => ({ opacity: ease > 0 ? clamp(Math.min((t - from) / ease, (until - t) / ease)) : 1, reached: 1 });

/**
 * Each effect: the parameters it `takes`, its `defaults`, how Render draws it, and how it shows over
 * its span. `drawn` is `hide` for a blur or cover, which replaces the page where it sits, `tint` for a
 * highlight, which tints the page over those, and `light` for a spotlight, which dims everything
 * around it in a pass of its own. `at(params, from, until, t)` gives its `opacity` and the share of
 * its boxes' widths it has `reached` at Final second `t` of its span from `from` to `until`.
 *
 * The parameters: `padding`, `radius` (corner), `blur`, `feather` (how far the light falls off
 * across the region's edge) and `join` (how near boxes a spotlight lights melt into one region) in CSS px; `color` as '#rrggbb'; `dim`, the share of light taken from the
 * rest of the frame; `ease` (a spotlight's fade in and out, a highlight's fade out) and `sweep` (how
 * long a highlight takes to cross its box) in Final seconds; `blend`, how a highlight's color meets the
 * page. A highlight's `color` defaults by its `blend` (HIGHLIGHT_COLORS).
 */
export const MASK_EFFECTS = {
  blur: { takes: ['blur', 'padding', 'radius'], defaults: { blur: 16, padding: 4, radius: 6 }, drawn: 'hide', at: whole },
  cover: { takes: ['color', 'padding', 'radius'], defaults: { color: '#000000', padding: 4, radius: 6 }, drawn: 'hide', at: whole },
  spotlight: { takes: ['dim', 'padding', 'radius', 'feather', 'join', 'ease'], defaults: { dim: 0.6, padding: 8, radius: 10, feather: 16, join: 48, ease: 0.3 }, drawn: 'light', at: eased },
  highlight: { takes: ['color', 'blend', 'sweep', 'ease', 'padding', 'radius'], defaults: { blend: 'multiply', sweep: 0.4, ease: 0.3, padding: 2, radius: 2 }, drawn: 'tint', at: highlightAt },
};

/**
 * The ways a highlight's color meets the page, `multiply` for light pages and `screen` for dark ones,
 * each with the color it takes when it names none: a light selection blue, and a dark one.
 */
export const HIGHLIGHT_COLORS = { multiply: '#b3d7ff', screen: '#264f78' };

/** Names as messages list them, such as "blur, cover or spotlight". */
const listed = names => names.join(', ').replace(/, ([^,]+)$/, ' or $1');

/** The effects, as messages list them. */
export const EFFECT_NAMES = listed(Object.keys(MASK_EFFECTS));

/** What `effect` takes and which of `keys` it does not, as a message says it, such as "takes blur, padding or radius, not color"; null when it takes them all. */
export const unknownParams = (effect, keys) => {
  const { takes } = MASK_EFFECTS[effect], unknown = keys.filter(key => !takes.includes(key));
  return unknown.length ? `takes ${listed(takes)}, not ${unknown.join(', ')}` : null;
};

/** Whether a mask of `effect` hides what it follows, as a blur or cover does, rather than pointing at it. */
export const hides = effect => MASK_EFFECTS[effect]?.drawn === 'hide';

/** Below this many CSS px, a blur leaves body text readable. */
const LEAST_BLUR = 8;

const isColor = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
const isBox = box => box && ['x', 'y', 'width', 'height'].every(key => typeof box[key] === 'number' && Number.isFinite(box[key])) && box.width > 0 && box.height > 0;

const shown = value => typeof value === 'string' ? `'${value}'` : String(value);

/**
 * What is wrong with an effect's parameters (MASK_EFFECTS), each said after the mask's name: a color
 * that is not '#rrggbb', a `blend` other than those of HIGHLIGHT_COLORS, a size or time that is not a
 * number, a `dim` outside 0 to 1, or a blur too weak to hide text. Parameters of other effects are
 * left alone, since the effect never reads them.
 */
export function paramProblems(effect, params) {
  const problems = [];
  for (const key of MASK_EFFECTS[effect]?.takes ?? []) {
    const value = params[key];
    if (value === undefined) continue;
    if (key === 'color') { if (!isColor(value)) problems.push(`has color ${shown(value)}; use '#rrggbb'`); }
    else if (key === 'blend') { if (!Object.hasOwn(HIGHLIGHT_COLORS, value)) problems.push(`has blend ${shown(value)}; use ${listed(Object.keys(HIGHLIGHT_COLORS).map(shown))}`); }
    else if (!Number.isFinite(value)) problems.push(`has ${key} ${shown(value)}; use a number`);
    else if (key === 'dim' && !(value >= 0 && value <= 1)) problems.push(`has dim ${value}; use a share of the light from 0 to 1`);
  }
  const blur = params.blur ?? MASK_EFFECTS.blur.defaults.blur;
  if (effect === 'blur' && Number.isFinite(blur) && !(blur >= LEAST_BLUR)) problems.push(`blurs ${blur} CSS px, too little to hide text; use at least ${LEAST_BLUR}`);
  return problems;
}

/** A mask as messages name it, such as "Mask 2 (blur from 1.20 s)". */
const nameOf = (mask, i) => `Mask ${i} (${mask.effect}${typeof mask.start === 'number' ? ` from ${mask.start.toFixed(2)} s` : ''})`;

/**
 * What stops Render from masking as the Edit asks, each naming its mask: an unknown effect or a
 * parameter its effect does not take, a mask with neither or both of a box and an element the
 * Timeline recorded (`elements`), a box on a Tab the Take does not show (`tabs`, their ids, when
 * given), an empty span, a parameter paramProblems refuses, or a blur or cover over a span where Render
 * lost its element (follow.js: `lost` on a followed element, in Source seconds, with `behind` where its
 * Source lagged the Timeline). A mask Render cannot
 * draw would show what it hides, or point at what the Scenario did not, so any of these stops it; a
 * cover drawn wider than its element in its place would hide more than the Scenario asked.
 */
export function maskProblems(masks = [], elements = [], tabs = null) {
  if (!Array.isArray(masks)) return ['masks must be a list of masks'];
  const byId = new Map(elements.map(element => [element.id, element]));
  return masks.flatMap((mask, i) => {
    if (!Object.hasOwn(MASK_EFFECTS, mask?.effect ?? '')) return [`Mask ${i} has effect '${mask?.effect}'; use ${EFFECT_NAMES}`];
    const name = nameOf(mask, i), problems = [];
    if (mask.element !== undefined && mask.box !== undefined) problems.push(`${name} names both a box and an element; keep one`);
    else if (mask.element !== undefined) {
      const element = byId.get(mask.element), { start = 0, end = Infinity } = mask;
      if (!element) problems.push(`${name} follows element ${mask.element}, which the Timeline does not record`);
      else for (const span of hides(mask.effect) ? element.lost ?? [] : []) {
        if (span.until < start || span.from > end) continue;
        const seconds = `from ${Math.max(span.from, start).toFixed(2)} s to ${Math.min(span.until, end).toFixed(2)} s of the Take`;
        if (span.behind) problems.push(`${name} lost ${element.name} in its Tab's Source ${seconds}: the Source ran ${span.behind.toFixed(2)} s behind the Timeline, too late for the Timeline to say where it shows, as on a machine too busy as it recorded. Record the Take again while the machine is less busy`);
        else problems.push(`${name} lost ${element.name} in its Tab's Source ${seconds}: it moved while no frame showed it as it looked when it held still, and a blur or cover is never drawn wider than its element. Let the element hold still while it changes, such as typing before or after a scroll`);
      }
    }
    else if (!isBox(mask.box)) problems.push(`${name} needs a box { x, y, width, height } in CSS pixels, or the element a Scenario masked`);
    else if (tabs && !tabs.includes(mask.tab ?? 0)) problems.push(`${name} is on Tab ${mask.tab}, which the Take does not show; its Tabs are ${tabs.join(', ')}`);
    const { effect, box, element, start = 0, end = Infinity, tab, ...params } = mask, unknown = unknownParams(effect, Object.keys(params));
    if (unknown) problems.push(`${name} ${unknown}`);
    if (!(typeof start === 'number' && typeof end === 'number' && end > start)) problems.push(`${name} needs a start before its end, in seconds`);
    return [...problems, ...paramProblems(mask.effect, mask).map(problem => `${name} ${problem}`)];
  });
}

const padded = ({ x, y, width, height }, p) => ({ x: x - p, y: y - p, width: width + 2 * p, height: height + 2 * p });
const rectOf = ([x, y, width, height]) => ({ x, y, width, height });

/** The index of the last sample at or before Source time `s`, or the first: a box holds until the next one, and back to the start. */
export function heldAt(boxes, s) {
  let low = 0, high = boxes.length - 1, found = 0;
  while (low <= high) { const mid = (low + high) >> 1; if (boxes[mid][0] <= s) { found = mid; low = mid + 1; } else high = mid - 1; }
  return found;
}

/**
 * Whether an entry of a sample of boxes is one match of a passage, a list of its line boxes, rather
 * than the box of one element the locator matched. A box is [x, y, width, height], followed by the same
 * four of the region that clips it, such as a list that scrolls, where one does; or, as the probe sends
 * it, { x, y, width, height, clip }.
 */
export const isPassageMatch = entry => Array.isArray(entry) && typeof entry[0] === 'object';

/**
 * The boxes of a sample, in the groups a highlight sweeps one after another: each match of a passage,
 * its line boxes in reading order, and each element the locator matched, its box alone.
 */
const groupsOf = sample => sample.slice(1).map(entry => isPassageMatch(entry) ? entry : [entry]);

/**
 * An element's boxes at Source time `s`, as groups of rects (groupsOf): those it held then. A sample
 * `[t, ...boxes]` lists each element the locator matched as its box, and each match of a
 * passage as a list of such boxes, its lines; one with neither means none showed.
 */
function elementBoxesAt(element, s) {
  const { boxes } = element;
  return boxes?.length ? groupsOf(boxes[heldAt(boxes, s)]).map(group => group.map(rectOf)) : [];
}

/**
 * What mask `mask` of the Edit covers at Source time `s`, padded as it is drawn, in its Tab's CSS
 * pixels: the groups of rects of `element`, the Timeline's element it follows, there (groupsOf), or its
 * fixed `box`.
 */
export function maskGroupsAt(mask, element, s) {
  const padding = mask.padding ?? MASK_EFFECTS[mask.effect].defaults.padding;
  const groups = element ? elementBoxesAt(element, s) : mask.box ? [[mask.box]] : [];
  return groups.map(group => group.map(rect => padded(rect, padding)));
}

/** A group of boxes swept a `reached` share of their widths together, one after another: the part of each it has crossed, leaving out those it has not reached. */
function swept(group, reached) {
  let left = reached * group.reduce((sum, r) => sum + r.width, 0);
  return group.map(r => { const width = Math.min(r.width, Math.max(0, left)); left -= r.width; return { ...r, width }; }).filter(r => r.width > 0);
}

/**
 * The masks through the Final: `at(t)` lists those showing at Final time `t`, each with its index in
 * `masks`, its Tab, its effect, how it is `drawn` (MASK_EFFECTS) and its parameters, a highlight's
 * `color` by its `blend` unless it names one, its `opacity` and its `rects`, padded, in its Tab's CSS
 * pixels, where its element's boxes are at that moment: Render gives a mask that follows an element
 * the boxes it found the element at in each Source frame (follow.js). Its rects are the part it has
 * reached (a highlight's sweep), from their left edges, leaving out a box it has not reached yet: the line boxes of one match of a
 * passage one after another, each by its share of their widths, and the rest together. `spans` gives
 * each mask's `effect` and the Final span it lasts, `start` to `end`. `map` is the Take's time map
 * (time-map.js).
 */
export function maskTrack(masks = [], elements = [], map) {
  const byId = new Map(elements.map(element => [element.id, element]));
  const placed = masks.map((mask, index) => {
    const { effect, box, element: id, start = 0, end = Infinity, tab = 0, ...rest } = mask;
    const { defaults, drawn } = MASK_EFFECTS[effect], params = { ...defaults, ...rest }, element = byId.get(id);
    if (params.blend) params.color ??= HIGHLIGHT_COLORS[params.blend];
    const groups = element ? s => elementBoxesAt(element, s) : () => [[box]];
    return { index, tab: element ? element.tab : tab, effect, drawn, params, from: map.outputAt(start), until: end === Infinity ? map.duration : map.outputAt(end), groups };
  });
  return {
    spans: placed.map(({ effect, from, until }) => ({ effect, start: from, end: until })),
    at(t) {
      const s = map.sourceAt(t);
      return placed.filter(mask => t >= mask.from && t < mask.until).map(({ index, tab, effect, drawn, params, groups, from, until }) => {
        const { opacity, reached } = MASK_EFFECTS[effect].at(params, from, until, t);
        const rects = groups(s).flatMap(group => swept(group.map(r => padded(r, params.padding)), reached));
        return { index, tab, effect, drawn, opacity, rects, ...params };
      }).filter(mask => mask.rects.length);
    },
  };
}

/**
 * At most `n` of `items` (each `{ rect, ... }`), the rest merged: past `n`, they become one item, the
 * first of them with a rect around them all, so a box that does not fit one pass is hidden more widely, never shown.
 */
export function mergedPast(items, n) {
  if (items.length <= n) return items;
  const rest = items.slice(n - 1);
  return [...items.slice(0, n - 1), { ...rest[0], rect: around(rest.map(({ rect }) => rect)) }];
}

/** The smallest rect around `rects`. */
function around(rects) {
  const left = Math.min(...rects.map(r => r.x)), top = Math.min(...rects.map(r => r.y));
  const right = Math.max(...rects.map(r => r.x + r.width)), bottom = Math.max(...rects.map(r => r.y + r.height));
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/**
 * A mask's passage as the Timeline records it, beside its element's locator: a string as it is, a
 * RegExp as { regexp, flags }, since JSON keeps no RegExp.
 */
export const passageToJson = text => text instanceof RegExp ? { regexp: text.source, flags: text.flags } : text;

/** A passage the Timeline records (passageToJson) as messages name it, such as '144 FPS' or /\S+@\S+/. */
const passageName = text => typeof text === 'string' ? `'${text}'` : `/${text.regexp}/${text.flags}`;

/**
 * Final seconds a spotlight or highlight must show for the viewer to find and read what it points at:
 * a spotlight spends its first and last `ease` fading, a highlight its first `sweep` crossing its box
 * (directing.md, Waiting and emphasis).
 */
export const BRIEF_MASK = 1.25;

/** The Mask effects that point at something for the viewer to read, which must show long enough (BRIEF_MASK). */
const POINTS = new Set(['highlight', 'spotlight']);

/**
 * Warnings for masks that drew nothing: each that follows an element its locator never matched on the
 * page during its span, or a passage never found in it, which usually means a locator or passage that
 * misses, or a span before it shows; for each blur or cover that began when its element already
 * showed, as render.json says of it in `rendered` (`alreadyShown`), which the Final shows uncovered
 * before; and for each spotlight or highlight the Final drew on fewer than BRIEF_MASK seconds of frames,
 * from the first and last frame render.json says it was drawn on (`frames`) at the Final's `fps`.
 */
export function maskWarnings(masks = [], elements = [], rendered = [], fps) {
  const byId = new Map(elements.map(element => [element.id, element]));
  return masks.flatMap((mask, i) => {
    const element = byId.get(mask.element), frames = rendered[i]?.frames;
    const followed = element && (element.text === undefined ? element.name : `${passageName(element.text)} in ${element.name}`);
    const shown = frames && fps ? (frames[1] - frames[0] + 1) / fps : Infinity;
    const brief = POINTS.has(mask.effect) && shown < BRIEF_MASK
      ? [`${nameOf(mask, i)} on ${followed ?? 'its box'} showed for only ${shown.toFixed(2)} s from ${(frames[0] / fps).toFixed(2)} s (Final), less than the ${BRIEF_MASK.toFixed(2)} s a viewer needs to find and read what it points at: hold it longer before its end(), past the next word, and outside d.fastForward (directing.md, Waiting and emphasis)`] : [];
    if (!element) return brief;
    const { start = 0, end = Infinity } = mask, { boxes } = element;
    const seen = boxes.length && (boxes[heldAt(boxes, start)].length > 1 || boxes.some(([t, ...shown]) => t > start && t < end && shown.length));
    if (seen) return hides(mask.effect) && start > 0 && rendered[i]?.alreadyShown
      ? [`${nameOf(mask, i)} began when ${followed} already showed, so the Final shows it uncovered before ${start.toFixed(2)} s of the Take: call d.mask before the step that shows it and record again, or start the Mask earlier in edit.json`] : brief;
    return [element.text === undefined
      ? `${nameOf(mask, i)} found no ${followed} on the page during its span, so it drew nothing; check the locator, or when the element shows`
      : `${nameOf(mask, i)} found no ${followed} on the page during its span, so it drew nothing; check the passage and the locator, or when the passage shows`];
  });
}
