// The waits of showcase.mjs on their own: a 12 s report fast-forwarded with its badge, then a phrase of it
// highlighted; a click on a link whose server takes 2.5 s, fast-forwarded through the full load; and a
// last hold the Scenario chose. About 10 s of Final from 20 s of recording. Check:
// - #118: the fast-forward covers the whole load to Settings, from the click on.
// - #127: the `deadTime` the recording prints is empty: the ending is a Hold the Scenario chose, never Dead time.
// Same Orbit fixture and Look as showcase.mjs, which this borrows.
import { config as showcase } from './showcase.mjs';
export { prepare } from './showcase.mjs';

export const config = { ...showcase, name: 'showcase-waits' };

export async function run(d) {
  const page = d.page;
  await d.mask(page.locator('.email'));
  await d.wait(800);

  // Report: a long wait, fast-forwarded with its badge, then the phrase that matters, highlighted.
  await d.click(page.getByRole('button', { name: 'Generate weekly report' }));
  const report = page.getByRole('region', { name: 'Report' });
  await d.fastForward(() => report.waitFor(), { rate: 4, badge: true });
  const shot = await d.focus(report);
  await d.wait(600);
  const up = await d.mask(report, { effect: 'highlight', text: 'up 18% week over week' });
  await d.wait(2000);
  up.end();
  shot.end();
  await d.wait(300);

  // Slow load: a full page load to Settings, fast-forwarded from the click.
  await d.click(page.getByRole('link', { name: 'Settings' }), { focus: false });
  await d.fastForward(() => page.getByRole('heading', { name: 'Workspace settings' }).waitFor());
  await d.wait(2000); // the ending, a hold the Scenario chose
}
