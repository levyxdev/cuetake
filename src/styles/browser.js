// A browser window's top bar: traffic lights and a centered address field showing the url, under a strip
// of tabs when the Take shows more than one tab of the window. Parameters: dark (a dark bar). Drawn in
// CSS pixels; CueTake clips it to the window's rounded top.
export const height = 44;
// The height the strip of tabs adds above the bar, in a Take that draws one.
export const stripHeight = 38;

const LIGHTS = 80, TAB = 240, TOP = 6, CORNER = 8;

/** Where the strip draws each of `count` tabs in a window `width` CSS px wide: { x, y, width, height } from the chrome's top left. */
export function tabBoxes(width, count) {
  const each = Math.min(TAB, Math.max(0, width - LIGHTS - 12) / Math.max(1, count));
  return Array.from({ length: count }, (_, i) => ({ x: LIGHTS + i * each, y: TOP, width: each, height: stripHeight - TOP }));
}

/** `text` cut with an ellipsis to fit `room` px in the context's font. */
function fitted(ctx, text, room) {
  if (ctx.measureText(text).width <= room) return text;
  let kept = text;
  while (kept && ctx.measureText(`${kept}…`).width > room) kept = kept.slice(0, -1);
  return kept ? `${kept.trimEnd()}…` : '';
}

function lights(ctx, y) {
  ['#ff5f57', '#febc2e', '#28c840'].forEach((light, i) => {
    ctx.beginPath(); ctx.arc(20 + i * 20, y, 6, 0, 2 * Math.PI);
    ctx.fillStyle = light; ctx.fill(); ctx.strokeStyle = '#0000001f'; ctx.lineWidth = 0.5; ctx.stroke();
  });
}

/** Each tab: its favicon, or a plain globe without one, and its title; the tab in front joins the bar below it. */
function strip(ctx, width, tabs, t) {
  ctx.fillStyle = t.strip; ctx.fillRect(0, 0, width, stripHeight);
  lights(ctx, stripHeight / 2);
  const boxes = tabBoxes(width, tabs.length);
  ctx.font = '12px system-ui, -apple-system, sans-serif'; ctx.textBaseline = 'middle';
  tabs.forEach((tab, i) => {
    const { x, y, width: w, height: h } = boxes[i], middle = y + h / 2;
    if (tab.front) {
      ctx.beginPath(); ctx.roundRect(x, y, w, h + 1, [CORNER, CORNER, 0, 0]);
      ctx.fillStyle = t.bar; ctx.fill();
    } else if (!tabs[i + 1]?.front && i < tabs.length - 1) {
      ctx.fillStyle = t.line; ctx.fillRect(x + w - 0.5, y + 8, 1, h - 16);
    }
    if (tab.favicon) ctx.drawImage(tab.favicon, x + 12, middle - 8, 16, 16);
    else {
      ctx.strokeStyle = t.lock; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(x + 20, middle, 6.5, 0, 2 * Math.PI); ctx.moveTo(x + 13.5, middle); ctx.lineTo(x + 26.5, middle);
      ctx.ellipse(x + 20, middle, 2.8, 6.5, 0, 0, 2 * Math.PI); ctx.stroke();
    }
    ctx.fillStyle = tab.front ? t.text : t.lock;
    ctx.fillText(fitted(ctx, tab.title, w - 46), x + 36, middle + 0.5);
  });
  return boxes;
}

export function draw(ctx, { width, height, url, tabs, params }) {
  const t = params.dark
    ? { strip: '#1c1c1f', bar: '#2a2a2e', line: '#111113', field: '#3a3a40', fieldLine: '#4a4a52', text: '#d4d4d8', lock: '#a1a1aa' }
    : { strip: '#dfdfe3', bar: '#f3f3f5', line: '#d4d4d8', field: '#ffffff', fieldLine: '#e4e4e7', text: '#52525b', lock: '#71717a' };
  const top = tabs ? stripHeight : 0, bar = height - top, boxes = tabs ? strip(ctx, width, tabs, t) : undefined;
  ctx.fillStyle = t.bar; ctx.fillRect(0, top, width, bar);
  ctx.fillStyle = t.line; ctx.fillRect(0, height - 1, width, 1);
  if (!tabs) lights(ctx, height / 2);
  // The field narrows in a narrow window, such as a popup's, to stay clear of the lights.
  const w = Math.min(420, width - 160), h = 28, x = (width - w) / 2, y = top + (bar - h) / 2;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, h / 2);
  ctx.fillStyle = t.field; ctx.fill(); ctx.strokeStyle = t.fieldLine; ctx.lineWidth = 0.8; ctx.stroke();
  ctx.font = '13px system-ui, -apple-system, sans-serif'; ctx.textBaseline = 'middle';
  const left = width / 2 - (ctx.measureText(url).width + 16) / 2;
  ctx.fillStyle = t.lock;   // padlock
  ctx.beginPath(); ctx.roundRect(left, y + 13, 9, 7, 1.5); ctx.fill();
  ctx.strokeStyle = t.lock; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.arc(left + 4.5, y + 13, 2.8, Math.PI, 0); ctx.stroke();
  ctx.fillStyle = t.text; ctx.fillText(url, left + 16, y + h / 2 + 0.5);
  // Where each tab is, so CueTake presses the one a switch brings in front.
  return boxes;
}
