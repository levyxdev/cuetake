// How the camera frames on its own (#141): shots and a click on Orbit's Overview, mid-page and in the
// corners of the page, under the default Look, where the View at zoom 1, the whole Final, is larger than
// the page. About 12 s. Check the frames where the camera rests on each beat:
// - Releases: the shot on the Releases panel comes `padding` (36 CSS px) from the Final's edges along its
//   tighter side, filling about nine tenths of the Final's width, not three quarters.
// - Logo: the shot on the logo in the page's top left corner shows no Background: the window's left edge
//   lies on the Final's, and its chrome, whole, along the Final's top.
// - New project: the click at the page's top right keeps the window's right edge on the Final's.
// - Ada: the shot on the account card in the page's bottom left keeps the window's bottom and left edges on
//   the Final's.
// Same Orbit fixture and Look as showcase.mjs, which this borrows.
import { config as showcase } from './showcase.mjs';
export { prepare } from './showcase.mjs';

export const config = { ...showcase, name: 'showcase-framing' };

export async function run(d) {
  const page = d.page;
  await d.at(1);

  // Releases: a shot framed whole, with its padding.
  await d.focus(page.locator('.grid .panel').first(), { for: 2.5 });
  await d.wait(2500);

  // Logo: a shot in the page's top left corner.
  await d.focus(page.locator('.logo'), { for: 2 });
  await d.wait(2000);

  // New project: a click at the page's top right.
  await d.click(page.getByRole('button', { name: 'New project' }));
  await d.wait(1500);

  // Ada: a shot in the page's bottom left corner.
  await d.focus(page.locator('.me'), { for: 2 });
  await d.wait(2000);
}
