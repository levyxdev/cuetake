// The opening of showcase.mjs on its own: a Take that opens wide without the Cursor, the Cursor fading in,
// and a hover that reveals a tooltip, framed at zoom 2 while a spotlight lights the tooltip and the button
// that opened it. About 7 s. Check the frames around each beat:
// - #120, #129: the Cursor is gone from the first frame and fades in at its rest spot at "show"; the
//   camera stays wide until the hover.
// - #128: where the Cursor sits while the camera holds on the tooltip, and that it fades out as the
//   spotlight fades in and back as it ends.
// - #126: the camera holds on the tooltip as the spotlight fades in, lighting the button and the tooltip,
//   not the card around them, and the two end together.
// Same Orbit fixture and Look as showcase.mjs, which this borrows.
import { config as showcase } from './showcase.mjs';
export { prepare } from './showcase.mjs';

export const config = { ...showcase, name: 'showcase-cursor-spotlight' };

function around(boxes, pad = 12) {
  const x = Math.min(...boxes.map(b => b.x)) - pad, y = Math.min(...boxes.map(b => b.y)) - pad;
  const right = Math.max(...boxes.map(b => b.x + b.width)) + pad, bottom = Math.max(...boxes.map(b => b.y + b.height)) + pad;
  return { x, y, width: right - x, height: bottom - y };
}

export async function run(d) {
  const page = d.page;
  // Hide: the page alone, wide, then show: the Cursor comes in.
  await d.hideCursor();
  await d.at(1.5);
  await d.showCursor();
  await d.wait(500);

  // Hover and spotlight: the tooltip opens beside the pointer; a shot at zoom 2 keeps the card around it in
  // view while a spotlight lights the tooltip and its button, and the two end together.
  const info = page.getByRole('button', { name: 'About cycle time' });
  await d.hover(info);
  const tip = page.locator('#cycle .tip');
  await page.waitForFunction(() => getComputedStyle(document.querySelector('#cycle .tip')).opacity === '1');
  const tipShot = await d.focus(around([await page.locator('#cycle').boundingBox(), await tip.boundingBox()]), { zoom: 2 });
  const lit = await d.mask(info.or(tip), { effect: 'spotlight' });
  await d.wait(2500);
  lit.end();
  tipShot.end();
  await d.wait(800);
}
