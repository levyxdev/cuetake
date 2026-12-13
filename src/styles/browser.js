// A browser window's top bar: traffic lights and a centered address field showing the url, or, when the Take
// shows more than one tab of the window, the tabs in its place, in one row, each its favicon and title
// centered, the tab in front lit as the field. Parameters: dark (a dark bar). Drawn in CSS pixels; CueTake
// clips it to the window's rounded top.
export const height = 44;

const LIGHTS = 80, RIGHT = 12, GAP = 6, TOP = 7, FIELD = 480, FIELD_HEIGHT = 28, FRONT_MIN = 260, TAB_MIN = 110, CORNER = 8;

/** The address field alone in the bar: centered, up to FIELD px, narrower in a narrow window, such as a popup's, to stay clear of the lights. */
function lone(width) {
  const w = Math.min(FIELD, width - 160);
  return { x: (width - w) / 2, y: (height - FIELD_HEIGHT) / 2, width: w, height: FIELD_HEIGHT };
}

/**
 * Each of `count` tabs, the one at `front` in front, in a bar `width` CSS px wide, and the row they show in,
 * from `left` to `right`. One tab sits where the address field alone would. Several share the row evenly,
 * the tab in front at least FRONT_MIN px and the others at least TAB_MIN; where they cannot all fit, the
 * row is scrolled just enough to show the tab in front whole, and the tabs past its ends are cut off. The
 * tab at `next`, which a switch heads for, scrolls on from there into view, `k` of the way.
 */
function rowOf(width, count, front, next = -1, k = 1) {
  if (count === 1) return { boxes: [lone(width)], left: 0, right: width };
  const left = LIGHTS, right = width - RIGHT, room = Math.max(0, right - left - GAP * (count - 1));
  const first = Math.min(Math.max(room / count, FRONT_MIN), room), rest = Math.max(TAB_MIN, (room - first) / (count - 1));
  let x = left;
  const boxes = Array.from({ length: count }, (_, i) => {
    const box = { x, y: TOP, width: i === front ? first : rest, height: height - 2 * TOP };
    x += box.width + GAP;
    return box;
  });
  const shown = boxes[front], held = Math.max(0, Math.min(shown.x + shown.width - right, shown.x - left));
  const aimed = boxes[next], shift = aimed ? held + (Math.min(Math.max(held, aimed.x + aimed.width - right), aimed.x - left) - held) * k : held;
  return { boxes: boxes.map(box => ({ ...box, x: box.x - shift })), left, right };
}

/** The part of each box inside the row, a tab cut off wholly as no width at the row's end. */
const visible = ({ boxes, left, right }) => boxes.map(box => {
  const x = Math.min(Math.max(box.x, left), right), end = Math.max(Math.min(box.x + box.width, right), left);
  return { ...box, x, width: end - x };
});

/**
 * Where the bar shows each of `count` tabs in a window `width` CSS px wide, the tab at `front` in front,
 * scrolled to show the tab at `next` as a switch to it presses it: { x, y, width, height } from the bar's
 * top left, the part of each tab the row shows.
 */
export const tabBoxes = (width, count, front, next) => visible(rowOf(width, count, front, next));

/** `text` cut with an ellipsis to fit `room` px in the context's font. */
function fitted(ctx, text, room) {
  if (ctx.measureText(text).width <= room) return text;
  let kept = text;
  while (kept && ctx.measureText(`${kept}…`).width > room) kept = kept.slice(0, -1);
  return kept ? `${kept.trimEnd()}…` : '';
}

function lights(ctx) {
  ['#ff5f57', '#febc2e', '#28c840'].forEach((light, i) => {
    ctx.beginPath(); ctx.arc(20 + i * 20, height / 2, 6, 0, 2 * Math.PI);
    ctx.fillStyle = light; ctx.fill(); ctx.strokeStyle = '#0000001f'; ctx.lineWidth = 0.5; ctx.stroke();
  });
}

/** The address field's rounded box, lit as the bar's front: the address field, or the tab in front. */
function lit(ctx, { x, y, width: w, height: h }, t, radius = h / 2) {
  ctx.beginPath(); ctx.roundRect(x, y, w, h, radius);
  ctx.fillStyle = t.field; ctx.fill(); ctx.strokeStyle = t.fieldLine; ctx.lineWidth = 0.8; ctx.stroke();
}

/** The address field alone, and in it a padlock and `url`, centered. */
function field(ctx, box, url, t) {
  lit(ctx, box, t);
  ctx.font = '13px system-ui, -apple-system, sans-serif'; ctx.textBaseline = 'middle';
  const left = box.x + box.width / 2 - (ctx.measureText(url).width + 16) / 2, middle = box.y + box.height / 2;
  ctx.fillStyle = t.lock;   // padlock
  ctx.beginPath(); ctx.roundRect(left, middle - 1, 9, 7, 1.5); ctx.fill();
  ctx.strokeStyle = t.lock; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.arc(left + 4.5, middle - 1, 2.8, Math.PI, 0); ctx.stroke();
  ctx.fillStyle = t.text; ctx.fillText(url, left + 16, middle + 0.5);
}

/** A tab's favicon, or a plain globe without one, 16 px at `x`, centered on `middle`. */
function icon(ctx, favicon, x, middle, t) {
  if (favicon) { ctx.drawImage(favicon, x, middle - 8, 16, 16); return; }
  ctx.strokeStyle = t.lock; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.arc(x + 8, middle, 6.5, 0, 2 * Math.PI); ctx.moveTo(x + 1.5, middle); ctx.lineTo(x + 14.5, middle);
  ctx.ellipse(x + 8, middle, 2.8, 6.5, 0, 0, 2 * Math.PI); ctx.stroke();
}

/**
 * A tab's favicon and `title` side by side, 8 px apart, centered in its box, the title cut to fit: darker
 * and larger in the tab in front.
 */
function label(ctx, box, favicon, title, t, front) {
  ctx.font = `${front ? 13 : 12}px system-ui, -apple-system, sans-serif`; ctx.textBaseline = 'middle';
  const text = fitted(ctx, title, box.width - 48), wide = 16 + (text ? 8 + ctx.measureText(text).width : 0);
  const x = box.x + (box.width - wide) / 2, middle = box.y + box.height / 2;
  icon(ctx, favicon, x, middle, t);
  ctx.fillStyle = front ? t.text : t.lock; ctx.fillText(text, x + 24, middle + 0.5);
}

/**
 * Each tab with its favicon and title: the tab in front lit as the address field, a pill when alone, the
 * row scrolled toward the tab a switch heads for. Returns the part of each tab the row shows.
 */
function row(ctx, width, tabs, t) {
  const next = tabs.findIndex(tab => tab.next !== undefined);
  const laid = rowOf(width, tabs.length, tabs.findIndex(tab => tab.front), next, tabs[next]?.next);
  ctx.save(); ctx.beginPath(); ctx.rect(laid.left, 0, laid.right - laid.left, height); ctx.clip();
  tabs.forEach((tab, i) => {
    const box = laid.boxes[i];
    if (tab.front) lit(ctx, box, t, tabs.length === 1 ? box.height / 2 : CORNER);
    else { ctx.beginPath(); ctx.roundRect(box.x, box.y, box.width, box.height, CORNER); ctx.fillStyle = t.tab; ctx.fill(); }
    label(ctx, box, tab.favicon, tab.title, t, tab.front);
  });
  ctx.restore();
  return visible(laid);
}

export function draw(ctx, { width, url, tabs, params }) {
  const t = params.dark
    ? { bar: '#2a2a2e', tab: '#1f1f23', line: '#111113', field: '#3a3a40', fieldLine: '#4a4a52', text: '#d4d4d8', lock: '#a1a1aa' }
    : { bar: '#f3f3f5', tab: '#dcdce0', line: '#d4d4d8', field: '#ffffff', fieldLine: '#e4e4e7', text: '#52525b', lock: '#71717a' };
  ctx.fillStyle = t.bar; ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = t.line; ctx.fillRect(0, height - 1, width, 1);
  lights(ctx);
  // Where each tab is, so CueTake presses the one a switch brings in front.
  if (tabs) return row(ctx, width, tabs, t);
  field(ctx, lone(width), url, t);
}
