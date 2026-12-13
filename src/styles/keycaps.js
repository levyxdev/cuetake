// Keycaps: one cap per key of a Shortcut, in a row at the top right of the Final, then the Shortcut's name, if it
// has one: `top` below the Final's top edge and `right` from its right edge, or `below` the window's bottom edge
// (null places by `top`); with `align: 'center'`, centered across the Final.
// White caps with dark type over a light Final, dark caps with white type over a dark one: `theme` 'auto' picks
// by `backdrop`, how light the Final is as the Shortcut shows (0 to 1); 'light' or 'dark' fixes one.
// Parameters: symbols (macOS symbols such as ⌘ ⇧ ⌥ ⌃, or words such as Ctrl), fontSize, theme, color (the type) and
// cap (the cap's face) over the theme's, right, top, below, align.
// Drawn in 1080p pixels over the whole Final, outside the camera; `window` is the window's box at zoom 1;
// `count` is how many times the keys were pressed.
const SYMBOLS = {
  Meta: '⌘', Control: '⌃', Alt: '⌥', Shift: '⇧', Enter: '↩', Escape: 'esc', Backspace: '⌫', Delete: '⌦', Tab: '⇥', CapsLock: '⇪',
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', PageUp: '⇞', PageDown: '⇟', Home: '↖', End: '↘', Space: 'space',
};
const WORDS = {
  Meta: 'Cmd', Control: 'Ctrl', Alt: 'Alt', Shift: 'Shift', Enter: 'Enter', Escape: 'Esc', Backspace: 'Backspace', Delete: 'Del', Tab: 'Tab',
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', PageUp: 'PgUp', PageDown: 'PgDn', Space: 'Space',
};
// Each cap has a face and, below it, a lip a shade darker, as a key on a keyboard; the name's cap has no lip.
const THEMES = {
  light: { face: '#fafafa', lip: '#c9cbd1', type: '#1f1f23', nameCap: '#ffffffeb', nameType: '#52525b', shadow: '#00000040' },
  dark: { face: '#2b2b30', lip: '#0e0e11', type: '#ffffff', nameCap: '#1f1f23eb', nameType: '#d4d4d8', shadow: '#00000073' },
};

export function draw(ctx, { width, height, window, keys, name, count, backdrop = 1, params, files }) {
  const { symbols = true, fontSize: size = 34, theme = 'auto', color = null, cap = null, right = 56, top = 56, below = null, align = 'right' } = params;
  const colors = THEMES[theme === 'auto' ? (backdrop >= 0.5 ? 'light' : 'dark') : theme];
  const face = cap ?? colors.face, type = color ?? colors.type;
  const family = files.font ? `"${files.font}"` : '-apple-system, "SF Pro Text", "Helvetica Neue", "DejaVu Sans", system-ui, sans-serif';
  const labels = keys.map(key => (symbols ? SYMBOLS : WORDS)[key] ?? key);
  ctx.font = `600 ${size}px ${family}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const h = size * 1.9, gap = size * 0.3, padding = size * 0.55, lip = size * 0.16, radius = size * 0.3;
  const widths = labels.map(label => Math.max(h, ctx.measureText(label).width + 2 * padding));
  const times = count > 1 ? `×${count}` : '', timesWidth = times ? gap + ctx.measureText(times).width : 0;
  // The name sits on a cap of its own after the keys, in lighter type, so it reads as what they do.
  ctx.font = `500 ${size}px ${family}`;
  const nameWidth = name ? ctx.measureText(name).width + 2 * padding : 0;
  ctx.font = `600 ${size}px ${family}`;
  const total = widths.reduce((sum, w) => sum + w, 0) + gap * (labels.length - 1) + timesWidth + (name ? gap * 1.5 + nameWidth : 0);
  let x = align === 'center' ? (width - total) / 2 : width - right - total;
  const y = below === null ? top : window.y + window.height + below;
  const capAt = (x, w, fill) => {
    ctx.beginPath(); ctx.roundRect(x, y, w, h, radius);
    ctx.shadowColor = colors.shadow; ctx.shadowBlur = size * 0.5; ctx.shadowOffsetY = size * 0.1;
    ctx.fillStyle = fill; ctx.fill();
    ctx.shadowColor = 'transparent';
  };
  // The face above the lip, a hard step between them.
  const keyFill = () => {
    const shade = ctx.createLinearGradient(0, y, 0, y + h), step = (h - lip) / h;
    shade.addColorStop(0, face); shade.addColorStop(step, face); shade.addColorStop(step, colors.lip); shade.addColorStop(1, colors.lip);
    return shade;
  };
  labels.forEach((label, i) => {
    capAt(x, widths[i], keyFill());
    ctx.fillStyle = type; ctx.fillText(label, x + widths[i] / 2, y + (h - lip) / 2);
    x += widths[i] + gap;
  });
  if (times) {
    ctx.textAlign = 'left'; ctx.lineWidth = 6; ctx.strokeStyle = face; ctx.lineJoin = 'round';
    ctx.strokeText(times, x, y + h / 2); ctx.fillStyle = type; ctx.fillText(times, x, y + h / 2);
    x += timesWidth;
  }
  if (name) {
    x += gap * 0.5;
    capAt(x, nameWidth, colors.nameCap);
    ctx.font = `500 ${size}px ${family}`; ctx.textAlign = 'center'; ctx.fillStyle = color ?? colors.nameType;
    ctx.fillText(name, x + nameWidth / 2, y + h / 2);
  }
}
