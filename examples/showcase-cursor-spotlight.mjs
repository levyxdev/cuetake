// The opening of showcase.mjs on its own: a Take that opens without the Cursor, a timed focus shot, the
// Cursor fading in, a hover that reveals a tooltip framed at zoom 2, then a spotlight on the figure it
// explains. About 12 s. Check the frames around each beat:
// - #120, #129: the Cursor is gone from the first frame and fades in at its rest spot at "show".
// - #128: where the Cursor sits while the camera holds on the tooltip.
// - #126: what the camera does as the spotlight fades in after the tooltip's shot.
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
  // Hide: the page alone at first.
  await d.hideCursor();
  await d.at(1.5);

  // Focus: a timed shot on the greeting and the figures, then show: the Cursor comes in.
  await d.focus(around([await page.locator('#hello').boundingBox(), await page.locator('.stats').boundingBox()]), { for: 3 });
  await d.wait(3000);
  await d.showCursor();
  await d.wait(500);

  // Hover: the tooltip opens beside the pointer; a shot at zoom 2 keeps the card around it in view.
  await d.hover(page.getByRole('button', { name: 'About cycle time' }));
  await page.waitForFunction(() => getComputedStyle(document.querySelector('#cycle .tip')).opacity === '1');
  await d.focus(around([await page.locator('#cycle').boundingBox(), await page.locator('#cycle .tip').boundingBox()]), { for: 2.5, zoom: 2 });
  await d.wait(2500);

  // Spotlight: the figure the tooltip explains.
  const cycle = await d.mask(page.locator('#cycle'), { effect: 'spotlight' });
  await d.wait(2200);
  cycle.end();
  await d.wait(800);
}
