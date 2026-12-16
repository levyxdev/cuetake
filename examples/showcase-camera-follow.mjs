// The camera while it is zoomed in, as in Screen Studio: it follows the Cursor, and it pans with the Cursor
// to the next click when that click is near for the zoom, but heads back wide first when the click is far.
// About 20 s, all on the Overview, the clicks close in time so that none ends the zoom by waiting. Check the
// frames around each beat:
// - Search: typing "v2.5" zooms in on the search field.
// - Cycle time: the Cursor glides about 470 CSS px from the field to the "?" under the same zoom. The camera
//   follows it smoothly the whole way, not only once the Cursor nears the view's edge, and the tooltip it
//   opens shows whole.
// - Invite: a click about 270 CSS px back up, which the view the hover left still shows: the camera holds
//   still at the same zoom while the Cursor goes there and presses.
// - Generate weekly report: about 490 CSS px down and to the right, out of that view: one pan at the same
//   zoom, which brings it well inside the view rather than nudging it in at the edge.
// - Account: the card at the bottom left, about 1000 CSS px from Generate, more than a view away at this
//   zoom. The camera heads back wide as the Cursor sets off, then zooms in on the card, never sweeping
//   across the page zoomed in. The menu that opens above the card shows within that zoom, which stays.
// - The wait: with nothing to follow, the camera heads back wide and stays wide to the end.
// - While the Cursor rests, and while it types, the camera holds still: small moves near the view's center
//   never sway it. Nor does where on a button or field the Cursor lands: from when it lands to the press
//   and the spring-back, the camera does not drift, and zooming in it heads straight for the target.
// Same Orbit fixture and Look as showcase.mjs, which this borrows.
import { config as showcase, prepare } from './showcase.mjs';

export { prepare };
export const config = { ...showcase, name: 'showcase-camera-follow' };

export async function run(d) {
  const page = d.page;
  await d.mask(page.locator('.email'));
  await d.at(1.5);

  // Near targets, one after another: a field, a hover, two buttons.
  await d.type(page.getByLabel('Search releases'), 'v2.5');
  await d.wait(400);
  await d.hover(page.getByRole('button', { name: 'About cycle time' }));
  await page.waitForFunction(() => getComputedStyle(document.querySelector('#cycle .tip')).opacity === '1');
  await d.wait(1200);
  await d.click(page.getByRole('button', { name: 'Invite' }));
  await d.wait(400);
  await d.click(page.getByRole('button', { name: 'Generate weekly report' }));
  await d.wait(400);

  // A far target: across the page from Generate.
  await d.click(page.getByRole('button', { name: 'Account' }));
  await page.getByRole('menu').filter({ hasText: 'Sign out' }).waitFor();
  await d.wait(1500);

  // Nothing more to follow.
  await d.wait(4500);
  return { menu: await page.locator('#account').isVisible() };
}
