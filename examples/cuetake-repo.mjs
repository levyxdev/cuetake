// A real Take of CueTake's own repository page, recorded after each Capture or Render change (AGENTS.md):
// the automatic camera on a click, d.focus shots on what it reveals, scrolls both ways, the Cursor hidden
// and shown, and a Loop whose end meets its start. It ends where it began, at the top of the page with
// nothing open, so the page loops too. Add a Start card and an End card to its edit.json and render again
// to check the Final opens and closes on them while the Loop does not.
//
// Outcomes: what CueTake is (About), how to get it (the clone URL), and what it promises (the README).
export const config = {
  name: 'cuetake-repo',
  url: 'https://github.com/levyxdev/cuetake',
  viewport: { width: 1280, height: 800 },
  output: { width: 1920, height: 1080 },
  // A README-sized GIF of the whole Take, and the MP4 at its defaults.
  loop: { gif: { width: 640, fps: 20 } },
};

const ABOUT = 'Let AI agents record polished browser demo videos';
const CLONE_URL = 'https://github.com/levyxdev/cuetake.git';
const TAGLINE = 'Script the flow. Keep the take.';

/** The one match the viewer sees: GitHub repeats parts of the page for its narrow layout, hidden here. */
const shown = locator => locator.filter({ visible: true }).first();

/** The box around several boxes, with `pad` CSS px on every side. */
function around(boxes, pad = 12) {
  const x = Math.min(...boxes.map(b => b.x)) - pad, y = Math.min(...boxes.map(b => b.y)) - pad;
  const right = Math.max(...boxes.map(b => b.x + b.width)) + pad, bottom = Math.max(...boxes.map(b => b.y + b.height)) + pad;
  return { x, y, width: right - x, height: bottom - y };
}

export async function prepare(page) {
  // Everything the story needs is loaded before Capture: the sidebar, the Code button and the README.
  await shown(page.getByText(ABOUT)).waitFor();
  await shown(page.getByRole('button', { name: /^Code/ })).waitFor();
  await shown(page.getByText(TAGLINE)).waitFor({ state: 'attached' });
  // The file list fills in its last commits after the page loads; the Loop's first frame must show them, as its last does.
  await page.waitForFunction(() => ![...document.querySelectorAll('.Skeleton')].some(element => element.offsetParent));
  await page.evaluate(() => scrollTo(0, 0));
}

export async function run(d) {
  const page = d.page;
  // The page alone at first: the Cursor would rest by the About text the viewer reads. Hidden at the
  // start, it also fades out as the Loop ends.
  await d.hideCursor();
  await d.at(1.5); // the repository, wide

  // Beat 1: what CueTake is. The About text sits beside the page's actions, so frame it and let it be read.
  const about = shown(page.getByText(ABOUT));
  await d.focus(await about.boundingBox(), { for: 4 });
  await d.wait(4000);
  await d.showCursor();

  // Beat 2: how to get it. The Code button opens the clone panel: the camera zooms in on the click and,
  // once it is done, heads to the panel.
  await d.click(shown(page.getByRole('button', { name: /^Code/ })));
  const clone = shown(page.locator(`input[value="${CLONE_URL}"]`));
  await clone.waitFor();
  if ((await clone.inputValue()) !== CLONE_URL) throw new Error(`The clone panel shows ${await clone.inputValue()}`);
  const panel = around([await shown(page.getByText('Clone', { exact: true })).boundingBox(), await clone.boundingBox(), await shown(page.getByText('Download ZIP')).boundingBox()]);
  await d.focus(panel, { for: 2.5 });
  await d.wait(2500);
  await d.press('Escape', { focus: false }); // closing it is incidental: the camera stays wide
  await clone.waitFor({ state: 'hidden' });
  // Escape leaves the Code button focused, ringed, as it was not when the Take began.
  await page.evaluate(() => document.activeElement?.blur());
  await d.wait(400);

  // Beat 3: what it promises. Down to the README's opening, framed once the page stops.
  const tagline = shown(page.getByText(TAGLINE));
  await d.scroll(tagline);
  const intro = shown(page.getByText('Built entirely for AI agents'));
  const promise = await d.focus(around([await tagline.boundingBox(), await intro.boundingBox()]));
  const said = (await intro.textContent()).trim();
  if (!said.includes('product demo videos')) throw new Error(`The README opens with "${said.slice(0, 80)}"`);
  await d.wait(3500);
  promise.end();

  // Back to the top, as the viewer found it, so the Loop's last frame flows into its first.
  await d.scroll(shown(page.locator('header')), { block: 'start' });
  const top = await page.evaluate(() => scrollY);
  if (top !== 0) throw new Error(`The page ends ${top} px down; the Loop would jump`);
  await d.wait(2000); // the ending, wide
  return { about: (await about.textContent()).trim(), clone: CLONE_URL, readme: said.slice(0, 80), scrollY: top };
}
