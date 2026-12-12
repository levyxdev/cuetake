// The Masks of showcase.mjs on their own, made before the Take's first frame: the account's email blurred,
// the live API key covered, and one email among look-alike rows covered. The page scrolls to the API card,
// whose shot zooms in while a passage on the dark card is highlighted; the Activity list scrolls past the
// covered row and back; then the page reloads. About 16 s. Check every frame that shows a masked element:
// - #133: each cover keeps its own size through the scroll and the zoom, and the email stays blurred
//   across the reload.
// - #138: one cover on the right row only, while the look-alike rows scroll past and back.
// Same Orbit fixture and Look as showcase.mjs, which this borrows.
import { config as showcase } from './showcase.mjs';
export { prepare } from './showcase.mjs';

export const config = { ...showcase, name: 'showcase-masks' };

export async function run(d) {
  const page = d.page;
  await d.mask(page.locator('.email'));
  await d.mask(page.locator('.key'), { effect: 'cover', color: '#1e293b' });
  await d.mask(page.locator('.guest'), { effect: 'cover' });
  await d.wait(1000);

  // API card: down the page, zoomed in, the endpoint highlighted on the dark card; the key stays covered.
  await d.scroll(page.locator('#api'), { block: 'center' });
  const api = await d.focus(page.locator('#api'));
  await d.wait(500);
  const endpoint = await d.mask(page.locator('#snippet'), { effect: 'highlight', blend: 'screen', text: 'https://api.orbit.dev/v1/projects' });
  await d.wait(2000);
  endpoint.end();
  api.end();

  // Look-alike rows: the list scrolls the covered row out to its oldest entry, then back to it.
  await d.scroll(page.locator('#oldest'), { block: 'end' });
  await d.wait(1200);
  await d.focus(await d.scroll(page.locator('.guest'), { block: 'center' }), { for: 2 });
  await d.wait(2000);

  // Reload: the page loads again, and its Masks with it.
  await page.reload();
  await page.locator('#hello').waitFor();
  await d.wait(1500);
}
