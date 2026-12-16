/**
 * Masks follow their element by the Source's own pixels (ADR 0017). Shared by Node and the render page.
 *
 * The Timeline notes where each masked element is, but the Source can show it somewhere else for a
 * moment. A Tab's Source shows a change tens of milliseconds after the page made it. An App's Source can
 * show it a few tenths of a second before Accessibility reports it, and an App's Timeline can hold only
 * the ends of a scroll. So Render looks for each element in the Source frames themselves and puts its
 * Masks where a frame shows it. The Timeline only says where to look, and what the element looks like:
 * its pixels where the Timeline holds it still, a template.
 *
 * A frame is the Tab's picture in gray, one byte per CSS pixel, blurred by a 3×3 box so a half-pixel
 * shift of text barely changes it: `{ data, width, height, stride }`. A place is scored by zero-mean
 * normalized cross-correlation with the template, over the part of it that shows: inside the frame and
 * what clips the element, such as a list that scrolls. Each piece is put at one place: the one that shows
 * it best or, of several that show it as well, as copies of it do, the nearest to where it should be by
 * its motion. Two pieces the Timeline puts at two places never share one, so each copy a locator matches
 * is masked.
 */
import { heldAt, isPassageMatch } from './masks.js';

/**
 * How far a Source can be from the Timeline, in seconds: it shows a change the Timeline notes from
 * `lead` before to `lag` after. A Tab's Source shows it 50 to 75 ms after, and Capture finds an element
 * the page replaced within a tenth of a second. An App's Source showed it up to 276 ms before, while
 * Chromium's Accessibility caught up (docs/research/source-lag.md).
 */
export const DRIFT = { page: { lead: 0.15, lag: 0.15 }, apps: { lead: 0.4, lag: 0.1 } };

/**
 * The score from which a place can show the element. In recorded Takes an element scored 0.968 or more on
 * each frame that showed it whole, as it scrolled too, and the email most like it in its list 0.89.
 */
const MATCH = 0.95;
/**
 * The score from which a place shows the element wherever it is, so the search looks no further: CLEAR
 * above what the place most like it scored in the frame it was learned from, and no more than SURE.
 */
const SURE = 0.99, CLEAR = 0.03;
/** How much lower than the best a place can score and show the element as well. */
const ALIKE = 0.01;
/** The score from which a place found on a coarse pass is refined. */
const SEED = 0.7;
/** How far off its motion a piece can be at the next frame, in pixels, apart from a change of its speed: less than rows are apart. */
const OFF = 4;
/** Seconds past the drift either way whose Timeline boxes also say where to look. */
const SPREAD = 0.1;
/** Pixels a piece is from a place, and further, that it is not there: the Timeline moved it, or the frame shows it elsewhere. */
const MOVED = 2;
/** Seconds behind the Timeline a Source is looked at for showing a piece where the Timeline had it: one further behind is taken to be that far. */
const BEHIND = 1;
/** Seconds a moving element is carried along its motion past its last match, as it leaves or enters the frame. */
const COAST = 0.3;
/** Seconds before the Timeline first notes a piece whose frames are searched for it: Accessibility can note a passage after it shows. */
const BACK = 2;
/** Seconds more a frame waits for a piece that has not held still yet, to learn what it looks like. */
const LEARN = 1;
/** Seconds of the same picture that show nothing is moving, and the pixels a blinking caret may change in it. */
const REST = 0.1, CARET = 40;
/** Pixels a template samples, at most, on a coarse pass and on a fine one. */
const SAMPLED = { coarse: 1500, fine: 6000 };
/** The least side a template has and a piece shows with, in pixels, and the least spread of a template's grays that tells it from a flat region. */
const LEAST_SIDE = 4, LEAST_SPREAD = 2;

/**
 * Each piece of a Timeline sample: an element the locator matched, or one line of a passage match, keyed
 * by its place in the sample, with its box and the region that clips it, null where nothing does.
 */
const piecesOf = sample => sample.slice(1).flatMap((entry, i) => (isPassageMatch(entry) ? entry : [entry]).map((box, j) => {
  const [x, y, width, height, ...clip] = Array.isArray(box) ? box : [box.x, box.y, box.width, box.height];
  return { key: isPassageMatch(entry) ? `${i}.${j}` : `${i}`, group: i, box: [x, y, width, height], clip: clip.length ? clip : null };
}));

/** Each piece of `boxes` as the Timeline first notes it, `t` seconds into the Take. */
function firstOf(boxes = []) {
  const first = new Map();
  for (const sample of boxes) for (const piece of piecesOf(sample)) if (!first.has(piece.key)) first.set(piece.key, { ...piece, t: sample[0] });
  return [...first.values()];
}

const sameBox = (a, b) => a === b || (a && b && a.every((v, i) => Math.abs(v - b[i]) < 0.5));
/** Whether the Timeline gives a piece the same place, and the same part of it showing, in two samples. */
const samePiece = (a, b) => sameBox(a.box, b.box) && sameBox(a.clip, b.clip);
/** How far apart the corners of boxes `a` and `b` are. */
const apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** The part of box `a` inside box `b`, with a negative side where they lie apart. */
const within = (a, b) => {
  const x = Math.max(a[0], b[0]), y = Math.max(a[1], b[1]);
  return [x, y, Math.min(a[0] + a[2], b[0] + b[2]) - x, Math.min(a[1] + a[3], b[1] + b[3]) - y];
};
/** Whether a box is too thin to show anything, as what is left of one wholly clipped is. */
const thin = ([, , w, h]) => w < LEAST_SIDE || h < LEAST_SIDE;
const inside = (a, b) => sameBox(within(a, b), a);
/** Box `b` without `dx` px at its left and right and `dy` px at its top and bottom. */
const inset = ([x, y, w, h], dx, dy = dx) => [x + dx, y + dy, w - 2 * dx, h - 2 * dy];
/** Whether `box` lies among the places `at` the Timeline gives its piece around then, or on the way between them, a pixel or two off. */
const among = (box, at) => { const [x, y, w, h] = inset(hull(at.map(p => [p.box[0], p.box[1], 0, 0])), -2); return box[0] >= x && box[1] >= y && box[0] <= x + w && box[1] <= y + h; };
/** A rect around every box in `boxes`. */
function hull(boxes) {
  const left = Math.min(...boxes.map(b => b[0])), top = Math.min(...boxes.map(b => b[1]));
  return [left, top, Math.max(...boxes.map(b => b[0] + b[2])) - left, Math.max(...boxes.map(b => b[1] + b[3])) - top];
}
/** Whether boxes `a` and `b` cover about the same place: their overlap is over half of each. */
const samePlace = (a, b) => { const both = within(a, b); return both[2] > 0 && both[3] > 0 && both[2] * both[3] * 2 > Math.max(a[2] * a[3], b[2] * b[3]); };

/**
 * The template of `box` in `image`: the part that shows in `bounds`, its pixels and how far it sits from
 * the box's corner, or null where too little of it shows. A flat one, such as an empty field, cannot be
 * told from its surroundings: it is marked `flat`.
 */
function cut(image, box, bounds, s) {
  const [left, top, bw, bh] = box.map(Math.round), part = within([left, top, bw, bh], bounds);
  const x0 = Math.ceil(part[0]), y0 = Math.ceil(part[1]), w = Math.floor(part[0] + part[2]) - x0, h = Math.floor(part[1] + part[3]) - y0, n = w * h;
  if (w < LEAST_SIDE || h < LEAST_SIDE) return null;
  const px = new Uint8Array(n);
  let sum = 0, squares = 0;
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
    const v = image.data[(y0 + r) * image.stride + x0 + c];
    px[r * w + c] = v;
    sum += v; squares += v * v;
  }
  const spread = Math.sqrt(Math.max(0, squares / n - (sum / n) ** 2));
  const step = sampled => Math.max(1, Math.ceil(Math.sqrt(n / sampled)));
  return { s, w, h, px, ox: x0 - left, oy: y0 - top, bw: box[2], bh: box[3], area: n, flat: spread < LEAST_SPREAD, coarse: step(SAMPLED.coarse), fine: step(SAMPLED.fine) };
}

/** How well the template's place at (x, y) in `image` shows it, -1 to 1, scoring every `step`th pixel; -1 where less than a quarter of it is inside `bounds`, or the frame is flat there. */
function score(image, bounds, T, x, y, step) {
  const { data, stride } = image, right = bounds[0] + bounds[2], bottom = bounds[1] + bounds[3];
  let n = 0, total = 0, sa = 0, saa = 0, sb = 0, sbb = 0, sab = 0;
  for (let r = 0; r < T.h; r += step) {
    const Y = y + r, row = Y * stride, inRow = Y >= bounds[1] && Y < bottom;
    for (let c = 0; c < T.w; c += step) {
      total++;
      if (!inRow || x + c < bounds[0] || x + c >= right) continue;
      const a = data[row + x + c], b = T.px[r * T.w + c];
      n++; sa += a; saa += a * a; sb += b; sbb += b * b; sab += a * b;
    }
  }
  if (!n || n * 4 < total) return -1;
  const va = saa - sa * sa / n, vb = sbb - sb * sb / n;
  return va >= n && vb >= n ? (sab - sa * sb / n) / Math.sqrt(va * vb) : -1;
}

/** The best place near (x, y), whose score is `fit`, climbing to the neighbour that scores higher until none does. */
function climb(image, bounds, T, x, y, fit) {
  for (let moved = true, i = 0; moved && i < 40; i++) {
    moved = false;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
      const t = score(image, bounds, T, x + dx, y + dy, T.fine);
      if (t > fit) { x += dx; y += dy; fit = t; moved = true; }
    }
  }
  return { x, y, fit };
}

/** Template `T` found at (x, y) with score `fit`, as the place of its element: `{ T, fit, box }`. */
const placed = (T, { x, y, fit }) => ({ T, fit, box: [x - T.ox, y - T.oy, T.bw, T.bh] });

/** The places of `found`, best first, without those a better one covers. */
const distinct = found => found.toSorted((a, b) => b.fit - a.fit).filter((place, i, all) => !all.slice(0, i).some(other => samePlace(place.box, other.box)));

/**
 * Every place where `image` shows the template, scoring `least` or more. `places` are scored as they are,
 * `lines` ({ x } or { y }) at every pixel across the frame on a coarse pass; each place that scores SEED
 * or more climbs to its best.
 */
function find(image, bounds, T, places, lines, least = MATCH) {
  const seeds = [], seed = (x, y) => { const fit = score(image, bounds, T, x, y, T.coarse); if (fit >= SEED) seeds.push({ x, y, fit }); };
  for (const { x, y } of places) seed(x, y);
  for (const line of lines) {
    const along = line.x === undefined ? 'x' : 'y', end = along === 'x' ? image.width : image.height, size = along === 'x' ? T.w : T.h;
    for (let v = -Math.floor(size / 2); v < end - size / 2; v++) seed(along === 'x' ? v : line.x, along === 'x' ? line.y : v);
  }
  // Seeds close to a better one climb to the same place: only the best of each cluster climbs.
  seeds.sort((a, b) => b.fit - a.fit);
  const climbing = seeds.filter((place, i) => !seeds.slice(0, i).some(other => Math.abs(other.x - place.x) < T.w / 4 && Math.abs(other.y - place.y) < T.h / 4));
  return climbing.map(({ x, y }) => placed(T, climb(image, bounds, T, x, y, score(image, bounds, T, x, y, T.fine)))).filter(place => place.fit >= least);
}

/** The score from which a place surely shows template `T`, cut at `box` in `image`: CLEAR above any other place there along either axis. */
function sureOf(image, bounds, T, box) {
  const x = Math.round(box[0]) + T.ox, y = Math.round(box[1]) + T.oy;
  const others = find(image, bounds, T, [], [{ x }, { y }], SEED).filter(place => !samePlace(place.box, box));
  return Math.min(SURE, Math.max(MATCH, ...others.map(({ fit }) => fit + CLEAR)));
}

/** The places on the straight path from `a` to `b`, every pixel. */
function path(a, b) {
  const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y)), places = [];
  for (let i = 1; i < steps; i++) places.push({ x: Math.round(a.x + (b.x - a.x) * i / steps), y: Math.round(a.y + (b.y - a.y) * i / steps) });
  return places;
}

/**
 * Where `image` shows a piece, by any of its `templates`, best first. Where the Timeline holds it still,
 * its place there and where it was `last` are enough if one surely shows it. Otherwise the search scores
 * the place it was last, each place the Timeline gives it `at` around then and the path between
 * consecutive ones; then, where none surely shows it or `wide`, every place along either axis through
 * them, as a scroll moves it. Where the piece may be out of view by then, a row like its own can be the
 * best there is: a place that shows it less surely, or less than half of it, then counts only on the way
 * the Timeline gives it, and only within `reach` of where its motion takes it (`expected`) or, where the
 * frame is the last one `repeated`, where it was. One found by a template smaller than the Timeline gives
 * it by then, as before it grew, counts only where the Timeline has it with that size.
 */
function seek(image, piece, wide) {
  const { templates, at, last, still, sharp: bounds, expected, reach, repeated } = piece;
  const spot = (T, box) => ({ x: Math.round(box[0]) + T.ox, y: Math.round(box[1]) + T.oy }), boxes = at.map(p => p.box), from = last ? [...boxes, last.box] : boxes;
  if (still && !wide) for (const box of last ? [boxes[0], last.box] : [boxes[0]]) {
    const found = templates.map(T => { const { x, y } = spot(T, box); return placed(T, { x, y, fit: score(image, bounds, T, x, y, T.fine) }); }).filter(({ T, fit }) => fit >= T.sure);
    if (found.length) return distinct(found);
  }
  const areaOf = ([, , w, h]) => w * h, largest = Math.max(...boxes.map(areaOf));
  const sure = ({ T, fit, box }) => fit >= T.sure && areaOf(within([box[0] + T.ox, box[1] + T.oy, T.w, T.h], bounds)) * 2 >= T.area;
  // Where the Timeline keeps it in view, the frame shows it somewhere, so the best of them is it.
  const leaves = at.some(p => thin(within(p.box, bounds))), moves = last && inside(expected, bounds);
  const likely = place => { const { box } = place; return areaOf(box) >= 0.9 * largest
    ? sure(place) || (last && among(box, at) && ((apart(box, last.box) < 1 && repeated()) || apart(box, expected) <= (moves ? reach : OFF))) || (!leaves && among(box, at))
    : boxes.some(other => apart(box, other) <= 2 && areaOf(box) >= 0.9 * areaOf(other)); };
  const beside = templates.flatMap(T => find(image, bounds, T, [...from.map(box => spot(T, box)), ...boxes.slice(1).flatMap((box, i) => path(spot(T, boxes[i]), spot(T, box)))], [])).filter(likely);
  if (!wide && beside.some(sure)) return distinct(beside);
  const along = templates.flatMap(T => find(image, bounds, T, [], [...new Map(from.map(box => spot(T, box)).map(place => [`${place.x},${place.y}`, place])).values()].flatMap(({ x, y }) => [{ y }, { x }]))).filter(likely);
  return distinct([...beside, ...along]);
}

/**
 * Gives each of `wanted`, pieces with the places `found` for them, its one place, adding it to `given`:
 * the best score first and, among places scoring as well, the one where the piece's motion takes it or,
 * where none is near that, as after a jump, the one the Timeline has it at next, or else the nearest.
 * A place goes to one piece alone, but for pieces the Timeline puts at one place too, such as an element
 * and its wrapper.
 */
function assign(wanted, given) {
  const away = ({ expected, last, reach, at }, { box }) => { const far = Math.min(apart(box, expected), last ? apart(box, last.box) : Infinity); return far <= reach ? far : apart(box, at.at(-1).box) <= 2 ? reach + 1 : reach + 2 + far; };
  // A place the Timeline does not pass through comes after any it does.
  const off = (piece, place) => away(piece, place) + (among(place.box, piece.at) ? 0 : 1e4);
  const free = (piece, place) => !given.some(other => samePlace(other.place.box, place.box) && !samePlace(other.piece.at.at(-1).box, piece.at.at(-1).box));
  let pairs = wanted.flatMap(piece => piece.found.map(place => ({ piece, place })));
  for (;;) {
    pairs = pairs.filter(({ piece, place }) => !given.some(other => other.piece.key === piece.key) && free(piece, place));
    if (!pairs.length) return;
    const top = Math.max(...pairs.map(({ place }) => place.fit)) - ALIKE;
    given.push(pairs.filter(({ place }) => place.fit >= top).reduce((best, pair) => off(pair.piece, pair.place) < off(best.piece, best.place) ? pair : best));
  }
}

/** Whether frames `a` and `b` show the same picture in `region`, but for a blinking caret. */
function samePicture(a, b, region) {
  const x0 = Math.floor(region[0]), y0 = Math.floor(region[1]), x1 = Math.ceil(region[0] + region[2]), y1 = Math.ceil(region[1] + region[3]);
  let changed = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (Math.abs(a.data[y * a.stride + x] - b.data[y * b.stride + x]) > 16 && ++changed > CARET) return false;
  return true;
}

/**
 * Follows the masked `elements` of one Tab (the Timeline's, each `{ id, boxes }`) through its Source
 * frames `width` × `height` CSS px, pushed in order with `push(s, image)` at their Source seconds, and
 * each frame between that is not followed with `skip(s)`, so a frame pushed is known held until the next.
 * `drift` is the Take's (DRIFT); `spans` maps each element's id to the Source spans `[from, until]` its
 * Masks show in, and the frame each span starts on is followed, however long before it came. A frame is
 * followed once frames up to `drift.lead + drift.lag` and a little more past it have come, so a template
 * taken a moment later still serves it, one that may show a piece not learned yet up to LEARN later, and
 * one up to BACK before the Timeline first notes a piece once that has come; it holds on to those frames
 * only.
 *
 * `end()` follows the last frames and gives `elements`, each with `boxes` as the Timeline samples them,
 * one sample per frame followed with the part of each piece it shows, where it shows it; `lost`, the
 * spans `{ from, until }` where a piece should show but no frame showed it, and nothing carried it: there
 * `boxes` holds the Timeline's place for it; and `alreadyShown`, the starts of the spans whose first
 * frame already shows it.
 */
export function follower(elements, { width, height, drift, spans }) {
  const view = [0, 0, width, height], delay = drift.lead + drift.lag + 2 * SPREAD + COAST;
  const states = elements.map(element => ({ element, spans: spans.get(element.id) ?? [], first: firstOf(element.boxes), templates: new Map(), passed: 0, rested: new Map(), last: new Map(), frames: [], alreadyShown: [], moves: movesOf(element.boxes, drift), watched: [], lagging: [] }));
  // The frames yet to follow, and those followed within REST.
  const queue = [];
  let recent = [];
  // A still page adds no frame to its Source, so the frame shown as a span starts, up to the `next`, can come long before it.
  const startsOn = (s, next) => ([from]) => s <= from && !(next <= from);
  const wanted = (state, s, next) => state.spans.some(span => (s >= span[0] - delay && s <= span[1]) || startsOn(s, next)(span));
  /** The pieces the Timeline first notes after Source second `s`, by up to BACK past the `next` frame, while a Mask made by then waits for them. */
  const awaitedIn = (state, s, next) => state.spans.some(span => (s >= span[0] && s <= span[1]) || startsOn(s, next)(span)) ? state.first.filter(({ t }) => t > s && t <= (next ?? Infinity) + BACK) : [];

  /**
   * Learns what each piece looks like from frame `image`, which shows the page as the Timeline has it
   * at some moment from Timeline second `early` to `late`, where the Timeline holds it still all along:
   * as it comes to rest, and again whenever it no longer looks as last learned, such as under a hover
   * tint. A template is dated by the Source second that shows `early` at the latest, `drift.lag` after it.
   */
  function learn(state, image, early, late) {
    const { boxes } = state.element, s = early + drift.lag;
    // Before the Director first noted the element, a frame may not show it there yet.
    if (!boxes?.length || early < boxes[0][0]) return;
    const from = heldAt(boxes, early), to = heldAt(boxes, late);
    // When each piece last came to rest, from the samples passed so far.
    for (; state.passed < to; state.passed++) {
      const before = new Map(piecesOf(boxes[state.passed]).map(p => [p.key, p])), after = new Map(piecesOf(boxes[state.passed + 1]).map(p => [p.key, p]));
      for (const key of new Set([...before.keys(), ...after.keys()])) if (!before.has(key) || !after.has(key) || !samePiece(before.get(key), after.get(key))) state.rested.set(key, boxes[state.passed + 1][0]);
    }
    for (const { key, box, clip } of piecesOf(boxes[from])) {
      const rested = state.rested.get(key) ?? -Infinity, bounds = inset(clip ? within(clip, view) : view, 1);
      if (rested > early) continue;
      const last = state.templates.get(key)?.at(-1);
      const T = last && last.s - drift.lag >= rested && !last.flat && score(image, bounds, last, Math.round(box[0]) + last.ox, Math.round(box[1]) + last.oy, last.fine) >= MATCH ? null : cut(image, box, bounds, s);
      if (!T || (last && last.s - drift.lag >= rested && last.flat && T.flat)) continue;
      if (!state.templates.has(key)) state.templates.set(key, []);
      state.templates.get(key).push({ ...T, sure: T.flat ? SURE : sureOf(image, bounds, T, box) });
    }
  }

  /**
   * The templates of piece `key` for Source second `s`, of those learned by `delay` past it and nearly
   * as large as the largest of them: the last learned by then, and the first after, so an element that
   * changed as it moved is found as it ends up. Where none was, the first learned up to LEARN later.
   */
  function templatesOf(state, key, s) {
    const known = state.templates.get(key) ?? [], all = known.filter(T => T.s <= s + (known[0]?.s > s + delay ? delay + LEARN : delay)), largest = Math.max(0, ...all.map(T => T.area)), whole = all.filter(T => T.area >= 0.9 * largest);
    return [...new Set([whole.findLast(T => T.s <= s), whole.find(T => T.s > s)])].filter(Boolean);
  }

  /**
   * Where a piece was last found, `box` at Source second `s`, after `before`: also when it `came` there and
   * its speed `v` then, [x, y] px a second, kept until it has stayed there for REST.
   */
  function moved(before, box, s) {
    if (!before || s - before.s > COAST) return { s, box, came: s, v: [0, 0] };
    if (apart(box, before.box) < 1) return { ...before, s, v: s - before.came > REST ? [0, 0] : before.v };
    return { s, box, came: s, v: [0, 1].map(i => (box[i] - before.box[i]) / (s - before.came > REST ? s - before.s : s - before.came)) };
  }

  /** Whether the picture in `region` stays as `image`, of frame `s`, shows it for REST before or after. */
  function rests(s, image, region) {
    const later = queue.findIndex(frame => frame.s >= s + REST), after = later < 0 ? queue : queue.slice(0, later);
    const earlier = recent.findLastIndex(frame => frame.s <= s - REST), before = earlier < 0 ? null : recent.slice(earlier);
    return [after, before].some(frames => frames?.every(frame => samePicture(frame.image, image, region)));
  }

  /**
   * Where frame `s` shows each piece of the element the Timeline gives around then. A frame its Source
   * holds until `next`, past the drift, shows a page that did not change meanwhile: there the Timeline,
   * once it has caught up, says where a piece the frame does not show is (`settled`). A piece the Timeline
   * takes into or out of view around then, whole, is `gone` where the frame does not show it while nothing
   * moves: the page or App jumped. One the Timeline has yet to note is `awaited`, and `going` is one it
   * drops by then. `repeated` tells whether the frame is the last one again.
   */
  function track(state, s, image, repeated, next = Infinity) {
    const { boxes } = state.element;
    if (!boxes?.length) return;
    const from = heldAt(boxes, s - drift.lag - SPREAD), to = heldAt(boxes, s + drift.lead + SPREAD), near = boxes.slice(from, to + 1);
    const seen = new Map(), pieces = new Map(), wanted = [], given = [], settledAt = next - drift.lag - SPREAD;
    near.forEach((sample, i) => { for (const piece of piecesOf(sample)) { if (!seen.has(piece.key)) seen.set(piece.key, []); seen.get(piece.key).push({ ...piece, i, t: sample[0] }); } });
    const piecesAt = t => new Map(piecesOf(boxes[heldAt(boxes, t)]).map(p => [p.key, p]));
    const heldNow = piecesAt(s), settled = settledAt >= s + drift.lead + SPREAD ? piecesAt(settledAt) : null;
    const look = (key, at, templates, piece) => {
      const before = state.last.get(key), last = before && s - before.s <= COAST ? before : null, since = last ? s - last.came : 0;
      // Its speed may have changed by half since.
      const expected = last ? last.box.map((v, i) => v + (last.v[i] ?? 0) * since) : at[0].box;
      const full = { ...piece, key, at, templates, last, repeated, expected, reach: OFF + (last ? Math.hypot(...last.v) * since / 2 : 0) };
      wanted.push({ ...full, found: seek(image, full) });
    };
    // A piece the Timeline notes only later may show already: it is looked for as it looks then.
    for (const { key, group, box, clip, t } of awaitedIn(state, s, next)) {
      const templates = seen.has(key) ? [] : templatesOf(state, key, t).filter(T => !T.flat);
      if (templates.length) look(key, [{ box, clip }], templates, { group, ...regionOf([{ box, clip }], view), awaited: true });
    }
    for (const [key, at] of seen) {
      const still = at.length === near.length && at.every(p => samePiece(p, at[0])), first = near[at[0].i][0], coming = first > s;
      const piece = { group: at[0].group, at, ...regionOf(at, view), held: heldNow.get(key)?.box ?? null, still, going: at.at(-1).i < near.length - 1, settled: settled ? settled.get(key)?.box ?? null : undefined };
      const templates = templatesOf(state, key, coming ? first : s);
      if (!templates.length) pieces.set(key, piece);
      else if (templates[0].flat) pieces.set(key, { ...piece, rect: piece.held });
      // Held out of view, it is nowhere, though something like it may show.
      else if (still && thin(within(at[0].box, piece.bounds))) { pieces.set(key, { ...piece, rect: null, gone: true }); state.last.delete(key); }
      else look(key, at, templates, { ...piece, awaited: coming });
    }
    assign(wanted, given);
    // A piece whose places all went to others, as copies of it do, is looked for across the frame.
    const left = wanted.filter(({ key, found }) => found.length && !given.some(({ piece }) => piece.key === key));
    assign(left.map(piece => ({ ...piece, found: seek(image, piece, true) })), given);
    for (const { templates, found, last, repeated, expected, reach, ...piece } of wanted) {
      const place = given.find(other => other.piece.key === piece.key)?.place;
      if (place) state.last.set(piece.key, moved(state.last.get(piece.key), place.box, s));
      pieces.set(piece.key, { ...piece, rect: place?.box ?? null, gone: !place && !piece.still && !piece.awaited && jumps(piece, templates[0]) && rests(s, image, within(hull(piece.at.map(p => p.box)), view)) });
    }
    if (given.length) state.alreadyShown.push(...state.spans.filter(startsOn(s, next)).map(([from]) => from));
    state.frames.push({ s, pieces });
  }

  /** Whether the Timeline takes a piece from out of view to wholly in view around then, or back: not to or from where a part of it shows. */
  function jumps({ at, bounds }, T) {
    const parts = at.map(({ box }) => ({ box, part: within(box, bounds) }));
    return parts.some(({ part }) => thin(part)) && parts.every(({ box, part }) => thin(part) || (sameBox(part, box) && box[2] * box[3] >= 0.9 * T.bw * T.bh));
  }

  function flush(until) {
    // A frame that may show a piece the Timeline has yet to note, or that has not held still yet, waits for what it looks like.
    const known = (state, { key, t }, s) => Math.max(t, s) <= until - (state.templates.has(key) ? 0 : LEARN);
    const ready = ({ s }) => s <= until && states.every(state => !wanted(state, s, queue[1]?.s) || [...state.first.filter(({ t }) => t <= s), ...awaitedIn(state, s, queue[1]?.s)].every(piece => known(state, piece, s)));
    while (queue.length && ready(queue[0])) {
      const { s, image } = queue.shift(), next = queue[0]?.s;
      const previous = recent.at(-1);
      let same;
      const repeated = () => same ??= Boolean(previous) && samePicture(previous.image, image, view);
      for (const state of states) if (wanted(state, s, next)) track(state, s, image, repeated, next);
      recent = [...recent.slice(Math.max(0, recent.findLastIndex(frame => frame.s <= s - REST))), { s, image }];
    }
  }

  /**
   * Watches each piece the Timeline moves from where it held still (movesOf) for frame `image` at Source
   * second `s` to show it move, from the frame its Source held as the Timeline last held it there, `before`,
   * one that shows it there. A Source that shows the place unchanged past `drift.lag` after the Timeline
   * moved it lags the Timeline by as much (laggingFrom).
   */
  function watch(state, s, image, before) {
    const { moves, watched } = state;
    while (moves.length && moves[0].t - drift.lead < s) {
      const move = moves.shift(), T = state.templates.get(move.key)?.findLast(T => T.s <= move.t);
      const bounds = inset(move.clip ? within(move.clip, view) : view, 1), region = within(move.box, bounds);
      if (before && T && !T.flat && !thin(region) && score(before.image, bounds, T, Math.round(move.box[0]) + T.ox, Math.round(move.box[1]) + T.oy, T.fine) >= MATCH) watched.push({ ...move, image: before.image, region });
    }
    state.watched = watched.filter(move => {
      const behind = s - move.t, still = samePicture(move.image, image, move.region);
      if (still ? behind <= BEHIND : behind <= drift.lag) return still;
      state.lagging.push(laggingFrom(state.element.boxes, move.t, behind, drift));
      return false;
    });
  }

  // The last frame pushed, while no other Source frame has come since: the Source holds it.
  let shown = null;
  // The last frame pushed, while no frame was skipped since.
  let last = null;
  /**
   * The Source held frame `shown` until Source second `next`, since a still page adds no frame: it shows
   * the page as it stood from `drift.lead` past it until `drift.lag` before `next`. Where that spans a
   * while, its pieces still all along are learned there too: a piece the Timeline first notes just after
   * the page last drew, or that comes to rest just before it stops, may show at rest on no other frame.
   */
  function heldUntil(next) {
    const early = shown && shown.s + drift.lead + SPREAD, late = next - drift.lag - SPREAD;
    if (shown && late >= early) for (const state of states) learn(state, shown.image, early, late);
    shown = null;
  }

  return {
    push(s, image) {
      const before = shown;
      heldUntil(s);
      for (const state of states) { learn(state, image, s - drift.lag, s + drift.lead); watch(state, s, image, before ?? last); }
      shown = last = { s, image };
      queue.push({ s, image });
      flush(s - delay);
    },
    /** A Source frame at second `s` that is not followed, which ends the hold of the one pushed before. */
    skip(s) { heldUntil(s); last = null; for (const state of states) state.watched = []; },
    end() {
      flush(Infinity);
      // A Tab's Source lags as a whole: where it shows one piece late, it shows each late.
      const lagging = states.flatMap(state => [...state.lagging, ...laggingOf(state, drift)]);
      return { elements: states.map(state => ({ ...state.element, ...samplesOf(state, lagging, drift.lead + drift.lag + 2 * SPREAD), alreadyShown: state.alreadyShown })) };
    },
  };
}

/**
 * The region that clips a piece in the samples `at` around then, `clip`, null where nothing does, and the
 * part of the frame `view` it can show in, `bounds`, whose pixels are its own in `sharp`. An App's
 * Timeline tells no clip, but Chromium's Accessibility clamps the box of an element scrolled out of view
 * to one pixel at the edge it left by, so there the piece shows only between its boxes.
 */
function regionOf(at, view) {
  const clip = at.every(p => p.clip) ? hull(at.map(p => p.clip)) : at.some(p => thin(p.box)) ? hull(at.map(p => p.box)) : null;
  // The frame's blur mixes the pixels at the region's edge with those outside it.
  const bounds = clip ? within(clip, view) : view;
  return { clip, bounds, sharp: inset(bounds, 1) };
}

/**
 * The followed boxes of an element, one Timeline sample per frame followed: the part of each piece the
 * frame shows. A piece `gone` is nowhere, and so is one the Timeline has yet to note that no frame shows,
 * but for a moment between two that do or as its motion brings it into view. Any other the frame did not
 * show is carried along its motion for up to COAST, where that keeps it among the places the Timeline
 * gives it or takes it out of view, or the Timeline drops it then; put where the Timeline settled on a
 * frame held while the page stood still; held where the Timeline gives it one place around then; or else,
 * while it moves, left at the Timeline's place, in a span of `lost`. A piece that showed for longer than
 * is searched before the Timeline noted it is `lost` before that. So is every frame from where a frame
 * shows its Tab's Source lagging the Timeline past `drift` until it has caught up, in a span of
 * `lagging` (laggingFrom), with `behind`, the seconds it lagged by: there the Timeline says nothing of
 * where it shows. `stale` is how many seconds the Timeline may still lag behind.
 */
function samplesOf({ frames, spans }, lagging, stale) {
  const keys = new Set(frames.flatMap(frame => [...frame.pieces.keys()]));
  const rectAt = frames.map(frame => new Map([...frame.pieces].map(([key, piece]) => [key, piece.rect ?? null])));
  const lostAt = new Set(), behindAt = new Map();
  frames.forEach(({ s }, i) => {
    for (const { from, until, behind } of lagging) if (s >= from && s <= until) { lostAt.add(i); behindAt.set(i, Math.max(behind, behindAt.get(i) ?? 0)); }
  });
  for (const key of keys) {
    const matched = frames.map((frame, i) => rectAt[i].get(key) ? i : -1).filter(i => i >= 0);
    frames.forEach(({ pieces }, i) => {
      const piece = pieces.get(key);
      if (!piece || piece.gone) return;
      if (piece.rect) {
        // The first frame searched for it shows it: so may those before, which were not.
        if (piece.awaited && i && !frames[i - 1].pieces.has(key)) for (let j = i - 1; j >= 0 && !frames[j].pieces.has(key) && spans.some(([from, until]) => frames[j + 1].s > from && frames[j].s <= until); j--) lostAt.add(j);
        return;
      }
      const place = box => rectAt[i].set(key, box);
      // Carried along its motion, where it was learned: to null once that took it out of view, and no
      // further than the Timeline has it while that keeps it in view.
      const leaves = piece.going || piece.awaited || piece.at.some(p => thin(within(p.box, piece.bounds)));
      const carried = piece.rect === null ? kept(carry(frames, rectAt, key, matched, i, piece.bounds, stale), leaves ? null : piece.at) : undefined;
      if (piece.awaited) {
        const before = matched.findLast(j => j < i), after = matched.find(j => j > i);
        if (after === undefined) return;
        if (before !== undefined && frames[after].s - frames[before].s <= COAST) return place(rectAt[before].get(key));
        // It comes in over an edge, moving as it is first found.
        const moving = matched.some(j => j > after && frames[j].s - frames[after].s <= REST && !sameBox(rectAt[j].get(key), rectAt[after].get(key)));
        if (!carried || !moving) return;
        const first = rectAt[after].get(key), [dx, dy] = [0, 1].map(k => Math.abs(first[k] - carried[k]));
        return inside(carried, inset(piece.bounds, dx, dy)) ? undefined : place(carried);
      }
      const [x, y, w, h] = hull(piece.at.map(p => p.box));
      if (carried === null || (carried && (piece.going || !inside(carried, piece.bounds) || inside(carried, [x - 1, y - 1, w + 2, h + 2])))) return place(carried);
      // On a frame held while the page stood still, it is where the Timeline settled, or nowhere.
      if (piece.settled !== undefined) return place(piece.settled);
      // Where the Timeline gives it one place around then, it stands there, though it goes.
      if (piece.at.every(p => sameBox(p.box, piece.at[0].box))) return place(piece.at[0].box);
      // Nothing shows where every place the Timeline gives it is out of view.
      if (piece.at.every(p => thin(within(p.box, piece.bounds)))) return;
      place(piece.held);
      lostAt.add(i);
    });
  }
  const lost = [];
  for (const i of [...lostAt].sort((a, b) => a - b)) {
    // A span its Source lagged in is told apart, for its own reason.
    if (lostAt.has(i - 1) && behindAt.has(i - 1) === behindAt.has(i)) lost.at(-1).until = frames[i].s;
    else lost.push({ from: frames[i].s, until: frames[i].s });
    if (behindAt.has(i)) lost.at(-1).behind = Math.max(behindAt.get(i), lost.at(-1).behind ?? 0);
  }
  const boxes = frames.map((frame, i) => {
    const entries = new Map();
    for (const [key, { group, at, clip, bounds }] of frame.pieces) {
      const rect = rectAt[i].get(key), part = rect && within(rect, bounds);
      // At the edge of what clips it, too little of it to read would leave a bar there, padded past the edge.
      if (!part || (clip ? thin(part) : part[2] < 1 || part[3] < 1)) continue;
      // What clips it can move with it, so the one that holds is that of its nearest place.
      const region = clip && (at.reduce((best, p) => apart(p.box, rect) < apart(best.box, rect) ? p : best).clip ?? clip), shows = region ? within(rect, region) : rect;
      // A passage match keeps its lines in one entry, as the Timeline gives it.
      if (!key.includes('.')) entries.set(group, shows);
      else if (entries.has(group)) entries.get(group).push(shows);
      else entries.set(group, [shows]);
    }
    return [frame.s, ...entries.values()];
  });
  return { boxes, lost };
}

/**
 * Where a Source lags the Timeline past `drift`, as frames show while the follower finds a piece: where
 * the Timeline last had it more than `drift.lag` before, up to BEHIND, and nowhere it has it within the
 * drift (laggingFrom).
 */
function laggingOf({ element: { boxes = [] }, frames }, drift) {
  const near = (box, rect) => Boolean(box) && apart(box, rect) < MOVED;
  const until = k => boxes[k + 1]?.[0] ?? Infinity, lagging = [];
  for (const { s, pieces } of frames) for (const [key, { rect }] of pieces) {
    if (!rect || !boxes.length || boxes[0][0] > s) continue;
    const boxAt = k => piecesOf(boxes[k]).find(piece => piece.key === key)?.box;
    let held = heldAt(boxes, s + drift.lead);
    for (const from = heldAt(boxes, s - drift.lag); held >= from && !near(boxAt(held), rect); held--);
    if (held >= heldAt(boxes, s - drift.lag)) continue;
    while (held >= 0 && until(held) >= s - BEHIND && !near(boxAt(held), rect)) held--;
    if (held >= 0 && until(held) >= s - BEHIND) lagging.push(laggingFrom(boxes, until(held), s - until(held), drift));
  }
  return lagging;
}

/**
 * The Source seconds in which a Source that shows a move the Timeline notes at second `t` `behind`
 * seconds later shows each piece wherever it was then: from `drift.lag` after the move until the Timeline
 * has held its pieces still for as long, and SPREAD past it.
 */
function laggingFrom(boxes, t, behind, drift) {
  const until = k => boxes[k + 1]?.[0] ?? Infinity;
  const rest = boxes.findIndex((sample, k) => sample[0] >= t && until(k) - sample[0] >= behind);
  return { from: t + drift.lag, until: (rest < 0 ? Infinity : boxes[rest][0]) + behind + SPREAD, behind };
}

/**
 * Each move of a piece the Timeline makes from where it held still long enough that a Source within
 * `drift` shows it there before: `{ key, box, clip, t }`, `t` when the Timeline first has it MOVED pixels
 * away, in order.
 */
function movesOf(boxes = [], { lead, lag }) {
  const moves = [], held = new Map();
  for (const sample of boxes) {
    const pieces = new Map(piecesOf(sample).map(piece => [piece.key, piece]));
    for (const key of held.keys()) if (!pieces.has(key)) held.delete(key);
    for (const [key, { box, clip }] of pieces) {
      const still = held.get(key);
      if (still && apart(box, still.box) < MOVED) continue;
      if (still && sample[0] - still.t >= lead + lag) moves.push({ key, box: still.box, clip: still.clip, t: sample[0] });
      held.set(key, { box, clip, t: sample[0] });
    }
  }
  return moves.sort((a, b) => a.t - b.t);
}

/** Box `carried`, moved back among the places `at` the Timeline gives it, where it has some. */
function kept(carried, at) {
  if (!at || carried === undefined) return carried;
  if (!carried) return undefined;
  const clamp = k => { const all = at.map(p => p.box[k]); return Math.min(Math.max(...all), Math.max(Math.min(...all), carried[k])); };
  return [clamp(0), clamp(1), carried[2], carried[3]];
}

/**
 * Piece `key` at frame `i`, carried along its motion from the frames that showed it last before, or
 * first after, and somewhere else a moment earlier, or later: within COAST of them, where the motion
 * puts it, and, while the Timeline may still lag behind by `stale` seconds, null once the motion has
 * taken it wholly out of `bounds`. Undefined where neither applies, or it was not moving.
 */
function carry(frames, rectAt, key, matched, i, bounds, stale) {
  const s = frames[i].s, at = j => rectAt[j].get(key);
  // The frame that showed it nearest before, or after, and the one nearest that showed it elsewhere: a Source
  // can repeat a frame as it moves.
  const pair = (near, others) => { const b = near[0], a = b === undefined ? undefined : others.find(j => Math.abs(frames[j].s - frames[b].s) <= COAST && (at(j)[0] !== at(b)[0] || at(j)[1] !== at(b)[1])); return [a, b]; };
  const earlier = matched.filter(j => j < i).reverse(), later = matched.filter(j => j > i);
  for (const [a, b] of [pair(earlier, earlier.slice(1)), pair(later, later.slice(1))]) {
    if (a === undefined || b === undefined) continue;
    const ra = at(a), rb = at(b), dt = frames[b].s - frames[a].s, since = Math.abs(s - frames[b].s);
    const vx = (rb[0] - ra[0]) / dt, vy = (rb[1] - ra[1]) / dt;
    if (!vx && !vy) continue;
    const moved = t => [rb[0] + vx * t, rb[1] + vy * t, rb[2], rb[3]];
    if (since <= COAST) return moved(s - frames[b].s);
    if (since <= COAST + stale && thin(within(moved(Math.sign(s - frames[b].s) * COAST), bounds))) return null;
  }
  return undefined;
}
