// How the camera frames on its own (#141): shots and a click on Orbit's Overview, mid-page and in the
// corners of the page, under the default Look, where the View at zoom 1, the whole Final, is larger than
// the page. About 13 s. Check the frames where the camera rests on each beat:
// - Releases: the shot on the Releases panel comes `padding` (36 CSS px) from the Final's top and bottom
//   edges, its tighter side, not about 90 px as when the camera framed against the page.
// - Logo: the shot on the logo in the page's top left corner shows no Background: the window's left edge
//   lies on the Final's, and its chrome, whole, along the Final's top.
// - Deploys: the click on the last figure, 40 CSS px from the page's right edge, keeps the window's right
//   edge on the Final's, the figure right of the Final's middle.
// - Ada: the shot on the account card in the page's bottom left keeps the window's bottom and left edges on
//   the Final's.
// Each shot highlights the words it frames.
// Same Orbit fixture and Look as showcase.mjs, which this borrows.
import { config as showcase } from './showcase.mjs';
export { prepare } from './showcase.mjs';

export const config = { ...showcase, name: 'showcase-framing' };

export async function run(d) {
  const page = d.page;
  await d.mask(page.locator('.email'));
  await d.at(1);

  // Releases: a shot framed whole, with its padding.
  const releases = page.locator('.grid .panel').first();
  await d.focus(releases, { for: 2.5 });
  const releasesMark = await d.mask(releases, { effect: 'highlight', text: 'Releases' });
  await d.wait(2500);
  releasesMark.end();

  // Logo: a shot in the page's top left corner, on the dark sidebar.
  await d.focus(page.locator('.logo'), { for: 2 });
  const logoMark = await d.mask(page.locator('.logo'), { effect: 'highlight', blend: 'screen', text: 'Orbit' });
  await d.wait(2000);
  logoMark.end();

  // Deploys: a click near the page's right edge.
  await d.click(page.locator('.stat').last());
  await d.wait(1500);

  // Ada: a shot in the page's bottom left corner, on the dark sidebar.
  await d.focus(page.locator('.me'), { for: 2 });
  const accountMark = await d.mask(page.locator('.me'), { effect: 'highlight', blend: 'screen', text: 'Ada Lovelace' });
  await d.wait(2000);
  accountMark.end();
  // The camera heads back wide `endWide` before the Take ends: end after it, so the shot lasts.
  await d.wait(1500);
}
