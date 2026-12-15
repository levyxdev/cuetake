// What the camera does when a click brings something up over the page. A modal dialog or a popup window
// draws the camera back until the whole of it shows, and only then zooms in on what is used in it; a menu
// that opens beside the click stays within the zoom. About 45 s. Check the frames around each beat:
// - New project: the click on the button seen whole, zoomed. As the dialog shows, the camera eases back
//   until the whole dialog fits with its padding, about zoom 1.6 for its 480×365 CSS px, not out to zoom 1,
//   and rests there while the viewer takes it in.
// - Project name: typing zooms in on the field from that framing.
// - Template: its menu opens under the button and the camera stays zoomed, the menu in view; Kanban picked.
// - Create project: the click seen whole; the dialog closes and Active projects reads 13.
// - ⌘K: the command palette, a dialog that a Shortcut opens, framed whole like the dialog a click opens,
//   then typing "board" zoomed on its field; Enter routes to the Board, the camera wide for it.
// - Settings: a full page load from the sidebar, kept wide.
// - Theme: its menu opens beside the button within the zoom, which stays; Dark picked.
// - Connect GitHub: the click seen whole, zoomed. As the popup window scales in, the camera eases back until
//   the whole popup, its chrome included, fits, and rests there; then it zooms in on Authorize.
// - Authorize: the click seen whole before the popup closes itself; "Connected as ada" shows.
// Same Orbit fixture and Look as showcase.mjs, which this borrows.
import { config as showcase, prepare } from './showcase.mjs';

export { prepare };
export const config = { ...showcase, name: 'showcase-dialogs' };

export async function run(d) {
  const page = d.page;
  await d.mask(page.locator('.email'));
  await d.at(1.5);

  // A modal dialog over the Overview, with a menu of its own.
  await d.click(page.getByRole('button', { name: 'New project' }));
  const dialog = page.getByRole('dialog', { name: 'New project' });
  await dialog.waitFor();
  await d.wait(1500);
  await d.type(dialog.getByLabel('Project name'), 'Mobile app', { replace: true });
  await d.wait(400);
  await d.click(dialog.locator('#np-template'));
  await d.click(dialog.getByRole('option', { name: 'Kanban' }));
  await d.wait(400);
  await d.click(dialog.getByRole('button', { name: 'Create project' }));
  await dialog.waitFor({ state: 'hidden' });
  const projects = (await page.locator('#projects').textContent()).trim();
  if (projects !== '13') throw new Error(`Active projects reads ${projects}`);
  await d.wait(2500);

  // A dialog a Shortcut opens.
  await d.press('Meta+K', { name: 'Commands' });
  const palette = page.getByRole('dialog', { name: 'Command palette' });
  await palette.waitFor();
  await d.wait(1200);
  await d.type(palette.getByLabel('Command'), 'board');
  await d.wait(500);
  await d.press('Enter');
  await page.locator('#board').waitFor();
  await d.wait(1200);

  // Settings, whose menu opens beside the click.
  await d.click(page.getByRole('link', { name: 'Settings' }), { focus: false });
  await d.fastForward(() => page.getByRole('heading', { name: 'Workspace settings' }).waitFor());
  await d.wait(600);
  await d.click(page.locator('#theme'));
  await d.click(page.getByRole('option', { name: 'Dark' }));
  await d.wait(1500);

  // A popup window, which closes itself once authorized.
  const popupOpened = page.waitForEvent('popup');
  await d.click(page.getByRole('button', { name: 'Connect GitHub' }));
  const popup = await popupOpened;
  await popup.getByRole('button', { name: 'Authorize' }).waitFor();
  await d.wait(1500);
  const closed = popup.waitForEvent('close');
  await d.click(popup.getByRole('button', { name: 'Authorize' }));
  await closed;
  const gh = page.locator('#gh');
  await gh.waitFor();
  await d.wait(2500);
  return { projects, github: (await gh.textContent()).trim() };
}
