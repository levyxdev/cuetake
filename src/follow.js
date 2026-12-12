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
 * normalized cross-correlation with the template, over the part of it inside the frame. Where the
 * element itself changes as it moves, such as a field typed into as it scrolls, its surroundings are
 * matched instead: a ring of the frame around it, which moves with it.
 */
import { heldAt, isPassageMatch } from './masks.js';

/**
 * How far a Source can be from the Timeline, in seconds: it shows a change the Timeline notes from
 * `lead` before to `lag` after. A Tab's Source shows it 50 to 75 ms after, and Capture finds an element
 * the page replaced within a tenth of a second. An App's Source showed it up to 276 ms before, while
 * Chromium's Accessibility caught up (docs/research/source-lag.md).
 */
export const DRIFT = { page: { lead: 0.15, lag: 0.15 }, apps: { lead: 0.4, lag: 0.1 } };

/** The score from which a place shows the element. */
const MATCH = 0.9;
/** The score from which a place found on a coarse pass is refined. */
const SEED = 0.7;
/** Seconds past the drift either way whose Timeline boxes also say where to look. */
const SPREAD = 0.1;
/** Seconds a moving element is carried along its motion past its last match, as it leaves or enters the frame. */
const COAST = 0.3;
/** Pixels a template samples, at most, on a coarse pass and on a fine one. */
const SAMPLED = { coarse: 1500, fine: 6000 };
/** A template's least side, in pixels, and the least spread of its grays that tells it from a flat region. */
const LEAST_SIDE = 4, LEAST_SPREAD = 2;
/** How far around an element its surroundings reach, such as the rest of its row, in pixels: its height, within these. */
const AROUND = { least: 8, most: 40 };

/** Each piece of a Timeline sample: an element the locator matched, or one line of a passage match, keyed by its place in the sample. */
const piecesOf = sample => sample.slice(1).flatMap((entry, i) => isPassageMatch(entry)
  ? entry.map((box, j) => ({ key: `${i}.${j}`, group: i, box: [box.x ?? box[0], box.y ?? box[1], box.width ?? box[2], box.height ?? box[3]] }))
  : [{ key: `${i}`, group: i, box: entry }]);

const sameBox = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 0.5);

/**
 * The template of `box` in `image`, or of the ring `around` pixels wide around it: the part inside the
 * frame, its pixels, which of them it scores (`use`, all where null) and how far it sits from the
 * corner of what it covers, or null where too little of it shows. A flat one, such as an empty field,
 * cannot be told from its surroundings: it is marked `flat`.
 */
function cut(image, [bx, by, bw, bh], s, around = 0) {
  const left = Math.round(bx) - around, top = Math.round(by) - around;
  const x0 = Math.max(0, left), y0 = Math.max(0, top);
  const x1 = Math.min(image.width, Math.round(bx + bw) + around), y1 = Math.min(image.height, Math.round(by + bh) + around);
  const w = x1 - x0, h = y1 - y0;
  if (w < LEAST_SIDE || h < LEAST_SIDE) return null;
  const px = new Uint8Array(w * h), use = around ? new Uint8Array(w * h) : null;
  let n = 0, sum = 0, squares = 0;
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
    const X = x0 + c, Y = y0 + r, v = image.data[Y * image.stride + X];
    px[r * w + c] = v;
    if (use) {
      if (X >= Math.round(bx) && X < Math.round(bx + bw) && Y >= Math.round(by) && Y < Math.round(by + bh)) continue;
      use[r * w + c] = 1;
    }
    n++; sum += v; squares += v * v;
  }
  if (!n) return null;
  const spread = Math.sqrt(Math.max(0, squares / n - (sum / n) ** 2));
  const step = sampled => Math.max(1, Math.ceil(Math.sqrt(n / sampled)));
  return { s, w, h, px, use, around, ox: x0 - left, oy: y0 - top, bw, bh, area: n, flat: spread < LEAST_SPREAD, coarse: step(SAMPLED.coarse), fine: step(SAMPLED.fine) };
}

/** How well the template's place at (x, y) in `image` shows it, -1 to 1, scoring every `step`th pixel; -1 where less than half of it is inside the frame, or the frame is flat there. */
function score(image, T, x, y, step) {
  const { data, width, height, stride } = image;
  let n = 0, total = 0, sa = 0, saa = 0, sb = 0, sbb = 0, sab = 0;
  for (let r = 0; r < T.h; r += step) {
    const Y = y + r, row = Y * stride, inRow = Y >= 0 && Y < height;
    for (let c = 0; c < T.w; c += step) {
      const i = r * T.w + c;
      if (T.use && !T.use[i]) continue;
      total++;
      if (!inRow || x + c < 0 || x + c >= width) continue;
      const a = data[row + x + c], b = T.px[i];
      n++; sa += a; saa += a * a; sb += b; sbb += b * b; sab += a * b;
    }
  }
  if (!n || n * 2 < total) return -1;
  const va = saa - sa * sa / n, vb = sbb - sb * sb / n;
  return va >= n && vb >= n ? (sab - sa * sb / n) / Math.sqrt(va * vb) : -1;
}

/** The best place near (x, y), whose score is `fit`, climbing to the neighbour that scores higher until none does. */
function climb(image, T, x, y, fit) {
  for (let moved = true, i = 0; moved && i < 40; i++) {
    moved = false;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
      const t = score(image, T, x + dx, y + dy, T.fine);
      if (t > fit) { x += dx; y += dy; fit = t; moved = true; }
    }
  }
  return { x, y, fit };
}

/** Whether template places `a` and `b` overlap by more than half the template. */
const overlapping = (T, a, b) => Math.max(0, T.w - Math.abs(a.x - b.x)) * Math.max(0, T.h - Math.abs(a.y - b.y)) * 2 > T.w * T.h;

/**
 * Where `image` shows the template: every place scoring MATCH or more that no better one overlaps by
 * more than half, best first. `places` are scored as they are, `lines` ({ x } or { y }) at every
 * pixel across the frame on a coarse pass; each place that scores SEED or more climbs to its best.
 */
function find(image, T, places, lines) {
  const seeds = [], seed = (x, y) => { const fit = score(image, T, x, y, T.coarse); if (fit >= SEED) seeds.push({ x, y, fit }); };
  for (const { x, y } of places) seed(x, y);
  for (const line of lines) {
    const along = line.x === undefined ? 'x' : 'y', end = along === 'x' ? image.width : image.height, size = along === 'x' ? T.w : T.h;
    for (let v = -Math.floor(size / 2); v < end - size / 2; v++) seed(along === 'x' ? v : line.x, along === 'x' ? line.y : v);
  }
  // Seeds close to a better one climb to the same place: only the best of each cluster climbs.
  seeds.sort((a, b) => b.fit - a.fit);
  const climbing = seeds.filter((place, i) => !seeds.slice(0, i).some(other => Math.abs(other.x - place.x) < T.w / 4 && Math.abs(other.y - place.y) < T.h / 4));
  const found = climbing.map(place => climb(image, T, place.x, place.y, score(image, T, place.x, place.y, T.fine))).filter(place => place.fit >= MATCH).sort((a, b) => b.fit - a.fit);
  return found.filter((place, i) => !found.slice(0, i).some(other => overlapping(T, place, other)));
}

/** The places on the straight path from `a` to `b`, every pixel. */
function path(a, b) {
  const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y)), places = [];
  for (let i = 1; i < steps; i++) places.push({ x: Math.round(a.x + (b.x - a.x) * i / steps), y: Math.round(a.y + (b.y - a.y) * i / steps) });
  return places;
}

/** Where template `T` puts the element at its place (x, y), as [x, y, width, height]. */
const placed = (T, { x, y }) => [x - T.ox + T.around, y - T.oy + T.around, T.bw, T.bh];

/**
 * Where `image` shows template `T` of a piece the Timeline gives at `at` (pieces of the samples around
 * then). Where it was `last` is checked first, and kept while it still shows there and the Timeline holds
 * it still. Otherwise the search scores those places, each Timeline place and the path between
 * consecutive ones; then, where none shows it, every place along either axis through them, as a scroll
 * moves it.
 */
function seek(image, T, last, at, still) {
  const mine = last?.T === T ? last : null;
  if (mine && still && score(image, T, mine.x, mine.y, T.fine) >= MATCH) return [mine];
  const corners = at.map(p => ({ x: Math.round(p.box[0]) - T.around + T.ox, y: Math.round(p.box[1]) - T.around + T.oy })), places = [...(mine ? [mine] : []), ...corners];
  for (let i = 1; i < corners.length; i++) places.push(...path(corners[i - 1], corners[i]));
  const found = find(image, T, places, []);
  if (found.length) return found;
  const through = [...new Map([...corners, ...(mine ? [mine] : [])].map(place => [`${place.x},${place.y}`, place])).values()];
  return find(image, T, [], through.flatMap(({ x, y }) => [{ y }, { x }]));
}

/**
 * Follows the masked `elements` of one Tab (the Timeline's, each `{ id, boxes }`) through its Source
 * frames `width` × `height` CSS px, pushed in order with `push(s, image)` at their Source seconds.
 * `drift` is the Take's (DRIFT); `spans` maps each element's id to the Source spans `[from, until]` its
 * Masks show in, and the frame each span starts on is followed, however long before it came. A frame is
 * followed once frames up to `drift.lead + drift.lag` and a little more past it have come, so a template
 * taken a moment later still serves it; it holds on to those frames only.
 *
 * `end()` follows the last frames and gives `elements`, each with `boxes` as the Timeline samples them,
 * one sample per frame followed, every place a frame showed each piece, `best`, only the best of them,
 * and `lost`, the spans `{ from, until }` where a piece moved but no frame showed it, nor what is
 * around it, and nothing carried it: there both hold the Timeline's place for it.
 */
export function follower(elements, { width, height, drift, spans }) {
  const delay = drift.lead + drift.lag + 2 * SPREAD + COAST;
  const states = elements.map(element => ({ element, spans: spans.get(element.id) ?? [], templates: new Map(), passed: 0, rested: new Map(), last: new Map(), frames: [] }));
  const queue = [];
  const within = (state, s) => state.spans.some(([from, until]) => s >= from - delay && s <= until);
  // A still page adds no frame to its Source, so the frame shown as a span starts can come long before it.
  const shown = (state, s, next) => state.spans.some(([from]) => s <= from && !(next <= from));

  /**
   * Learns what each piece looks like where the Timeline holds it still from `drift.lag` before `s` to
   * `drift.lead` after, since frame `s` then shows it there: as it comes to rest, and again whenever it
   * no longer looks as last learned, such as under a hover tint. With it, the ring around it.
   */
  function learn(state, s, image) {
    const { boxes } = state.element;
    // Before the Director first noted the element, a frame may not show it there yet.
    if (!boxes?.length || s - drift.lag < boxes[0][0]) return;
    const from = heldAt(boxes, s - drift.lag), to = heldAt(boxes, s + drift.lead);
    // When each piece last came to rest, from the samples passed so far.
    for (; state.passed < to; state.passed++) {
      const before = new Map(piecesOf(boxes[state.passed]).map(p => [p.key, p.box])), after = new Map(piecesOf(boxes[state.passed + 1]).map(p => [p.key, p.box]));
      for (const key of new Set([...before.keys(), ...after.keys()])) if (!before.has(key) || !after.has(key) || !sameBox(before.get(key), after.get(key))) state.rested.set(key, boxes[state.passed + 1][0]);
    }
    for (const { key, box } of piecesOf(boxes[from])) {
      const rested = state.rested.get(key) ?? -Infinity;
      if (rested > s - drift.lag) continue;
      const last = state.templates.get(key)?.at(-1);
      const T = last && last.s - drift.lag >= rested && !last.flat && score(image, last, Math.round(box[0]) + last.ox, Math.round(box[1]) + last.oy, last.fine) >= MATCH ? null : cut(image, box, s);
      if (!T || (last && last.s - drift.lag >= rested && last.flat && T.flat)) continue;
      if (!state.templates.has(key)) state.templates.set(key, []);
      state.templates.get(key).push({ ...T, ring: cut(image, box, s, Math.round(Math.min(AROUND.most, Math.max(AROUND.least, box[3])))) });
    }
  }

  /**
   * The templates of piece `key` for Source second `s`, of those learned by `delay` past it and nearly
   * as large as the largest of them: the last learned by then, and the first after, so an element that
   * changed as it moved is found as it ends up.
   */
  function templatesOf(state, key, s) {
    const all = (state.templates.get(key) ?? []).filter(T => T.s <= s + delay), largest = Math.max(0, ...all.map(T => T.area)), whole = all.filter(T => T.area >= 0.9 * largest);
    return [...new Set([whole.findLast(T => T.s <= s), whole.find(T => T.s > s)])].filter(Boolean);
  }

  /**
   * Where frame `s` shows each piece of the element the Timeline gives around then. A frame its Source
   * holds until `next`, past the drift, shows a page that did not change meanwhile: there the Timeline,
   * once it has caught up, says where a piece the frame does not show is (`settled`).
   */
  function track(state, s, image, next = Infinity) {
    const { boxes } = state.element;
    if (!boxes?.length) return;
    const from = heldAt(boxes, s - drift.lag - SPREAD), to = heldAt(boxes, s + drift.lead + SPREAD), near = boxes.slice(from, to + 1);
    const seen = new Map();
    near.forEach((sample, i) => { for (const piece of piecesOf(sample)) { if (!seen.has(piece.key)) seen.set(piece.key, []); seen.get(piece.key).push({ ...piece, i }); } });
    const pieces = new Map(), settledAt = next - drift.lag - SPREAD;
    const settled = settledAt >= s + drift.lead + SPREAD ? piecesOf(boxes[heldAt(boxes, settledAt)]) : null;
    for (const [key, at] of seen) {
      const still = at.length === near.length && at.every(p => sameBox(p.box, at[0].box));
      const held = piecesOf(boxes[heldAt(boxes, s)]).find(p => p.key === key)?.box ?? null;
      const piece = { group: at[0].group, at, held, still, settled: settled ? settled.find(p => p.key === key)?.box ?? null : undefined };
      const templates = templatesOf(state, key, s);
      if (!templates.length) { pieces.set(key, { ...piece, rects: null }); continue; }
      if (templates[0].flat) { pieces.set(key, { ...piece, rects: held ? [held] : [] }); continue; }
      if (!state.last.has(key) && at.every(p => outside(p.box, { width, height }))) { pieces.set(key, { ...piece, rects: [] }); continue; }
      // Its own pixels first, then, while it moves, the ring around it.
      const tries = [...templates, ...(still ? [] : templates.map(T => T.ring).filter(T => T && !T.flat))];
      let found = [], T = tries[0];
      for (const each of tries) {
        T = each;
        found = seek(image, T, state.last.get(key), at, still);
        if (found.length) break;
      }
      if (found.length) state.last.set(key, { ...found[0], T }); else state.last.delete(key);
      pieces.set(key, { ...piece, rects: found.map(place => placed(T, place)) });
    }
    state.frames.push({ s, pieces });
  }

  function flush(until) {
    while (queue.length && queue[0].s <= until) {
      const { s, image } = queue.shift(), next = queue[0]?.s;
      for (const state of states) if (within(state, s) || shown(state, s, next)) track(state, s, image, next);
    }
  }

  return {
    push(s, image) {
      for (const state of states) learn(state, s, image);
      queue.push({ s, image });
      flush(s - delay);
    },
    end() {
      flush(Infinity);
      const view = { width, height, stale: drift.lead + drift.lag + 2 * SPREAD };
      return { elements: states.map(state => ({ ...state.element, ...samplesOf(state, view) })) };
    },
  };
}

/**
 * The followed boxes of an element, one Timeline sample per frame followed: `boxes`, every place a frame
 * showed each piece, and `best`, the best place alone. A piece the frame did not show is carried along
 * its motion for up to COAST, where that keeps it among the places the Timeline gives it or takes it out
 * of `view`; put where the Timeline settled on a frame held while the page stood still; held where the
 * Timeline gives it one place around then; or else, while it moves, left at the Timeline's place, in
 * a span of `lost`.
 */
function samplesOf(state, view) {
  const { frames } = state, keys = new Set(frames.flatMap(frame => [...frame.pieces.keys()]));
  const rectsAt = frames.map(frame => new Map([...frame.pieces].map(([key, piece]) => [key, piece.rects])));
  const lostAt = new Set();
  for (const key of keys) {
    const matched = frames.map((frame, i) => rectsAt[i].get(key)?.length ? i : -1).filter(i => i >= 0);
    frames.forEach(({ pieces }, i) => {
      const piece = pieces.get(key);
      if (!piece || piece.rects?.length) return;
      const carried = piece.rects && carry(frames, rectsAt, key, matched, i, view);
      const among = hull(piece.at.map(p => p.box));
      if (carried && carried.every(rect => !inside(rect, view) || inside(rect, { x: among[0] - 1, y: among[1] - 1, width: among[2] + 2, height: among[3] + 2 }))) { rectsAt[i].set(key, carried); return; }
      // On a frame held while the page stood still, it is where the Timeline settled, or nowhere.
      if (piece.settled !== undefined) { if (piece.settled) rectsAt[i].set(key, [piece.settled]); return; }
      // Where the Timeline gives it one place around then, it stands there, though it comes or goes.
      if (piece.at.every(p => sameBox(p.box, piece.at[0].box))) { rectsAt[i].set(key, [piece.at[0].box]); return; }
      // Nothing shows where every place the Timeline gives it lies outside the frame, or has no size.
      if (!piece.at.some(p => p.box[2] > 0 && p.box[3] > 0 && !outside(p.box, view))) return;
      if (piece.held) rectsAt[i].set(key, [piece.held]);
      lostAt.add(i);
    });
  }
  const lost = [];
  for (const i of [...lostAt].sort((a, b) => a - b)) {
    if (lostAt.has(i - 1)) lost.at(-1).until = frames[i].s; else lost.push({ from: frames[i].s, until: frames[i].s });
  }
  const samples = only => frames.map((frame, i) => {
    const groups = new Map();
    for (const [key, piece] of frame.pieces) {
      const rects = rectsAt[i].get(key) ?? [];
      if (!rects.length) continue;
      if (!groups.has(piece.group)) groups.set(piece.group, { passage: key.includes('.'), first: [], extra: [] });
      const group = groups.get(piece.group);
      group.first.push(rects[0]);
      if (!only) group.extra.push(...rects.slice(1));
    }
    return [frame.s, ...[...groups.values()].flatMap(({ passage, first, extra }) => passage ? [first, ...extra] : [...first, ...extra])];
  });
  return { boxes: samples(false), best: samples(true), lost };
}

/** Whether box [x, y, width, height] lies wholly outside a frame `width` × `height`. */
const outside = ([x, y, w, h], { width, height }) => x + w <= 0 || y + h <= 0 || x >= width || y >= height;

/** Whether box [x, y, width, height] lies wholly inside the region `{ x, y, width, height }`, at 0, 0 where it has none. */
const inside = ([x, y, w, h], { x: left = 0, y: top = 0, width, height }) => x >= left && y >= top && x + w <= left + width && y + h <= top + height;

/** A rect around every box in `boxes`, as [x, y, width, height]. */
function hull(boxes) {
  const left = Math.min(...boxes.map(b => b[0])), top = Math.min(...boxes.map(b => b[1]));
  return [left, top, Math.max(...boxes.map(b => b[0] + b[2])) - left, Math.max(...boxes.map(b => b[1] + b[3])) - top];
}

/**
 * Piece `key` at frame `i`, carried along its motion from the frames that showed it last before, or
 * first after, and somewhere else a moment earlier, or later: within COAST of them, where the motion
 * puts it, and, while the Timeline may still lag behind (`view.stale` seconds), nothing once the motion
 * has taken it wholly out of `view`. Null where neither applies, or it was not moving.
 */
function carry(frames, rectsAt, key, matched, i, view) {
  const s = frames[i].s, at = j => rectsAt[j].get(key)[0];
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
    if (since <= COAST) return [moved(s - frames[b].s)];
    if (since <= COAST + view.stale && outside(moved(Math.sign(s - frames[b].s) * COAST), view)) return [];
  }
  return null;
}
