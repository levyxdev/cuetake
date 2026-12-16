// Whether the camera moves only when it must, and then in one smooth move: once it has zoomed in on an area,
// small moves of the Cursor within what it shows move nothing, and the camera heads elsewhere only for a
// target the View does not show. About 60 s on the Overview and the Board. Check the frames around each beat:
// - Search: typing "v2.5" zooms in from wide on the search field, one move, no slide to the side as it lands.
// - Invite, then Search again: the button beside the field and back, both in the View: the camera holds still.
// - Long query: typing a long query over the last, the caret running right across the field: the camera holds.
// - Idle: the Cursor drifts a few dozen CSS px around the field and rests: the camera holds, no sway back and forth.
// - Retype: typing "v2" over the query in the field that kept focus: the camera holds.
// - Cycle time: a hover on the "?" below and to the right, its tooltip opening down: the tooltip shows whole,
//   the camera moving once if it must, never creeping after the Cursor.
// - In review, then Generate weekly report: small text, then a large button out of the View to the right: one
//   pan at one zoom, no zoom in and back out between them.
// - Account, Profile: far down the sidebar: back wide, then in on the card; the menu opens beside it within
//   that zoom, and the click on Profile moves nothing.
// - Activity: a scroll down to the list, seen wide; a click on a row, one zoom in from wide; a scroll inside the
//   list, wide again; a click on its last row, one zoom in. No pan or zoom while the page or the list moves.
// - Board, drag: the click on Board seen whole, zoomed, the camera easing out as the Board replaces the page and
//   resting wide; then a card dragged from Backlog to Done, framed with the whole board, still from the grab to the
//   release.
// - Right click: the card's menu, then Duplicate in it, close together: the camera holds.
// - The end: the camera heads back wide and stays wide.
// At every beat where the camera holds, it must hold exactly; where it moves, one ease in and one ease out.
// Same Orbit fixture and Look as showcase.mjs, which this borrows.
import { config as showcase, prepare } from './showcase.mjs';

export { prepare };
export const config = { ...showcase, name: 'showcase-camera-smooth' };

export async function run(d) {
  const page = d.page;
  await d.mask(page.locator('.email'));
  await d.at(1.5);

  // Zoom in from wide, then small moves within the View.
  const search = page.getByLabel('Search releases');
  await d.type(search, 'v2.5');
  await d.wait(600);
  await d.click(page.getByRole('button', { name: 'Invite' }));
  await d.wait(300);
  await d.type(search, 'v2.5 release notes for every project', { replace: true });
  await d.wait(500);

  // The Cursor drifts around the field and rests.
  const field = await search.boundingBox();
  const x = field.x + field.width * 0.6, y = field.y + field.height / 2;
  for (const [dx, dy] of [[40, 18], [-30, 26], [55, -6], [10, 30]]) {
    await d.move(x + dx, y + dy, 450);
    await d.wait(250);
  }
  await d.type(search, 'v2', { replace: true });
  await d.wait(500);

  // A hover whose tooltip opens toward the View's edge.
  await d.hover(page.getByRole('button', { name: 'About cycle time' }));
  await page.waitForFunction(() => getComputedStyle(document.querySelector('#cycle .tip')).opacity === '1');
  await d.wait(1200);

  // Small text, then a large button out of the View.
  await d.click(page.locator('#releases .pill').first());
  await d.wait(300);
  await d.click(page.getByRole('button', { name: 'Generate weekly report' }));
  await d.wait(600);

  // A far target, and a menu beside it.
  await d.click(page.getByRole('button', { name: 'Account' }));
  await page.getByRole('menu').filter({ hasText: 'Sign out' }).waitFor();
  await d.wait(500);
  await d.click(page.getByRole('menuitem', { name: 'Profile' }));
  await d.wait(800);

  // A scroll, then clicks in a list that scrolls inside the page.
  await d.scroll(page.locator('#log'), { block: 'center' });
  await d.wait(300);
  await d.click(page.locator('#log > div').nth(2));
  await d.wait(400);
  await d.scroll(page.locator('#oldest'), { block: 'end' });
  await d.click(page.locator('#oldest'));
  await d.wait(800);

  // The Board: a long drag, then a context menu and its item close together.
  await d.click(page.getByRole('link', { name: 'Board' }));
  await page.locator('#board').waitFor();
  await d.wait(900);
  const card = await page.locator('.card', { hasText: 'Onboarding emails' }).boundingBox();
  const done = await page.locator('.col[data-col=done]').boundingBox();
  await d.drag({ x: card.x + card.width / 2, y: card.y + card.height / 2 }, { x: done.x + done.width / 2, y: done.y + 260 });
  await d.wait(800);
  await d.click(page.locator('.card', { hasText: 'Pricing page' }), { button: 'right' });
  await page.locator('#menu').waitFor();
  await d.wait(300);
  await d.click(page.getByRole('menuitem', { name: 'Duplicate' }));
  await d.wait(1000);

  // Nothing more to follow.
  await d.wait(3500);
  return { moved: await page.locator('.col[data-col=done] .card', { hasText: 'Onboarding emails' }).count(), copied: await page.locator('#copy').count() };
}
