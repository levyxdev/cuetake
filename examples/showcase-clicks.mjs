// The click pace of showcase.mjs on its own (#139, ADR 0019): the Cursor and the camera set off together and
// come to rest together, then the press; and nothing takes the camera from a click, nor the window from it,
// until its spring-back has ended. About 30 s. Check the frames around each click:
// - Board: a same-document route from the sidebar, zoomed; the camera still at the press, the Board
//   drawn under the zoom as the page routes, the camera easing out once the Cursor has sprung back.
// - Drag: the camera held wide after the route until it may head in, then the grab of the card with the
//   camera still, the card carried, and the release seen whole, the camera framing the whole board (#142),
//   the card in view with a margin where it is picked up and where it lands.
// - Settings: a full page load from the sidebar, zoomed; the click seen whole before the slow load.
// - Workspace name: typing clicks the field once the camera has come to rest on it.
// - Switch, theme, Dark: three clicks in one zoom, the camera panning to each, Cursor and camera at rest
//   together at each press; the theme's menu opens beside it within that zoom, whole.
// - Read the docs: the press and release seen zoomed, the new Tab fading in only once the Cursor has sprung
//   back.
// - Connect GitHub, Authorize: the popup scaling in only once the Cursor has sprung back, the camera easing
//   out as it does until the whole popup, its chrome included, shows, and resting there; then it zooms in
//   on Authorize, and the click is seen whole before the popup closes and the camera heads back wide.
// At each press the camera is at rest and the Cursor on the target.
// Same Orbit fixture and Look as showcase.mjs, which this borrows.
import { config as showcase, prepare } from './showcase.mjs';

export { prepare };
export const config = { ...showcase, name: 'showcase-clicks' };

export async function run(d) {
  const page = d.page;
  await d.mask(page.locator('.email'));
  await d.wait(200);

  // Board: a route without a reload, from a link the camera zooms into.
  await d.click(page.getByRole('link', { name: 'Board' }));
  await page.locator('#board').waitFor();
  await d.wait(900);

  // Drag: a card from Backlog to In progress.
  const card = await page.locator('.card', { hasText: 'Onboarding emails' }).boundingBox();
  const doing = await page.locator('.col[data-col=doing]').boundingBox();
  await d.drag({ x: card.x + card.width / 2, y: card.y + card.height / 2 }, { x: doing.x + doing.width / 2, y: doing.y + 300 });
  if (await page.locator('.col[data-col=doing] .card', { hasText: 'Onboarding emails' }).count() !== 1) throw new Error('The card did not move to In progress');
  await d.wait(1000);

  // Settings: a full page load, whose server is slow.
  await d.click(page.getByRole('link', { name: 'Settings' }));
  const heading = page.getByRole('heading', { name: 'Workspace settings' });
  await d.fastForward(() => heading.waitFor());
  await d.wait(600);

  // Settings' fields: typing, a switch, then a menu and its option in one zoom.
  await d.type(page.getByLabel('Workspace name'), 'Orbit Studio', { replace: true });
  await d.click(page.getByRole('switch', { name: 'Weekly digest' }));
  await d.click(page.locator('#theme'));
  await d.click(page.getByRole('option', { name: 'Dark' }));
  await d.wait(600);

  // Docs: a new Tab, which fades in once the click is seen whole.
  const docsOpened = page.waitForEvent('popup');
  await d.click(page.getByRole('link', { name: 'Read the docs' }));
  const docs = await docsOpened;
  await docs.locator('#keys').waitFor();
  await d.wait(1200);
  await d.switchTo(page);
  await d.wait(500);

  // Popup: it scales in once the click is seen whole, authorizes, and closes itself.
  const popupOpened = page.waitForEvent('popup');
  await d.click(page.getByRole('button', { name: 'Connect GitHub' }));
  const popup = await popupOpened;
  await popup.getByRole('button', { name: 'Authorize' }).waitFor();
  await d.wait(700);
  const closed = popup.waitForEvent('close');
  await d.click(popup.getByRole('button', { name: 'Authorize' }));
  await closed;
  const gh = page.locator('#gh');
  await gh.waitFor();
  await d.focus(gh, { for: 2 });
  await d.wait(2500);
  return { github: (await gh.textContent()).trim() };
}
