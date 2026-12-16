// The keyboard beats of showcase.mjs on their own: typing filters a table, typing over the query, then ⌘K
// opens a command palette and Enter in it routes to the Board without a reload; then the Board turns dark
// and Escape is pressed over it. About 13 s. Check:
// - #130: ⌘K pops up at the top right with its name, Commands, and Enter in the palette's query shows ↩ as
//   the Board replaces the page; at ⌘K the camera does not zoom back onto the search field.
// - Keycaps are white with dark type over the light page, and esc is dark with white type over the dark
//   Board; render.json gives each show's backdrop, above 0.5 for the first two and below it for esc.
// - #117: the second `type` types over the field without clicking it again.
// Same Orbit fixture and Look as showcase.mjs, which this borrows.
import { config as showcase } from './showcase.mjs';
export { prepare } from './showcase.mjs';

export const config = { ...showcase, name: 'showcase-keys' };

export async function run(d) {
  const page = d.page;
  await d.mask(page.locator('.email'));
  await d.wait(800);

  // Type, then type over: the search filters the releases, then narrows them again.
  const q = page.getByLabel('Search releases');
  await d.type(q, 'v2.5');
  await d.wait(1000);
  await d.type(q, 'v2.4', { replace: true });
  const rows = await page.locator('#releases tr:not([hidden])').count();
  if (rows !== 2) throw new Error(`The search for v2.4 shows ${rows} rows`);
  await d.wait(1200);

  // Palette: a Shortcut opens it, a query picks Board, Enter routes there.
  await d.press('Meta+K', { name: 'Commands' });
  const cmd = page.getByRole('textbox', { name: 'Command' });
  await cmd.waitFor();
  await d.type(cmd, 'board');
  await d.wait(500);
  await d.press('Enter');
  await page.locator('#board').waitFor();
  await d.wait(1800);

  // Dark: the Board turns dark, then a key pressed over it.
  await page.evaluate(() => { document.documentElement.style.filter = 'invert(1) hue-rotate(180deg)'; });
  await d.wait(600);
  await d.press('Escape');
  await d.wait(1800);
  return { releasesShown: rows, path: new URL(page.url()).pathname };
}
