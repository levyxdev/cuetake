// Fast-forward badge: a small pill at the page's top-right corner, two arrowheads and the span's rate on a gradient.
// Parameters: fontSize, color (arrowheads and rate), background (one color, or two for a gradient from left to right),
// inset (from the page's top and right edges). All in 1080p pixels.
// Drawn over the whole Final, outside the camera, while it fast-forwards; `rate` is the span's rate.
export function draw(ctx, { page, rate, params, files }) {
  const { fontSize: size = 30, color = '#ffffff', background = ['#7c5cff', '#ff5c9a'], inset = 24 } = params;
  const family = files.font ? `"${files.font}"` : '-apple-system, "SF Pro Text", "Helvetica Neue", "DejaVu Sans", system-ui, sans-serif';
  const label = `${+rate.toFixed(2)}×`;
  ctx.font = `700 ${size}px ${family}`;
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  const h = size * 1.7, padding = size * 0.62, arrow = size * 0.42, gap = size * 0.3;
  const w = padding + 2 * arrow + gap + ctx.measureText(label).width + padding;
  const x = page.x + page.width - inset - w, y = page.y + inset, middle = y + h / 2;
  const [from, to = from] = [background].flat();
  const fill = ctx.createLinearGradient(x, y, x + w, y);
  fill.addColorStop(0, from); fill.addColorStop(1, to);
  ctx.save();
  ctx.shadowColor = '#1a103d55'; ctx.shadowBlur = size * 0.6; ctx.shadowOffsetY = size * 0.15;
  ctx.fillStyle = fill;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, h / 2); ctx.fill();
  ctx.restore();
  ctx.fillStyle = color; ctx.strokeStyle = color; ctx.lineJoin = 'round'; ctx.lineWidth = size * 0.08;
  for (const left of [x + padding, x + padding + arrow]) {
    ctx.beginPath(); ctx.moveTo(left, middle - arrow * 0.62); ctx.lineTo(left + arrow * 0.9, middle); ctx.lineTo(left, middle + arrow * 0.62); ctx.closePath();
    ctx.fill(); ctx.stroke();
  }
  ctx.fillText(label, x + padding + 2 * arrow + gap, middle + size * 0.04);
}
