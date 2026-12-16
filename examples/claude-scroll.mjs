// Scrolling in an App built on Chromium, as an Electron App is: the sidebar of Claude's desktop App, the one
// the user runs, recorded as it is. About 15 s, macOS only. Claude must be running: record with
// `bun src/cli.js record examples/claude-scroll.mjs --use-running`; the Take only scrolls, and puts Claude's
// window back where it was when it ends. Its targets are read from the sidebar as the Take starts, so this
// file names none of the user's projects or sessions, though the Final shows them. Check:
// - each scroll goes straight to its element, which Chromium lists flat against the sidebar's edge with no
//   height until it shows: down to the sidebar's last entry, which stops at the list's end, then to one in
//   its middle, centered, then back up to New, a tenth of the sidebar from its top;
// - the Cursor lies over the sidebar while it scrolls, and the conversation beside it stays still;
// - the evidence the Take keeps: the box of each element once it shows, in Desktop points.
export const config = {
  name: 'claude-scroll',
  app: { path: 'com.anthropic.claudefordesktop' },
};

export async function prepare(page) {
  await page.getByRole('group', { name: 'Navigation', exact: true }).waitFor();
}

export async function run(d) {
  const nav = d.page.getByRole('group', { name: 'Navigation', exact: true });
  // The sidebar's container, as `cuetake tree` names it, in case an entry is not in the tree yet.
  const within = nav.getByRole('button', { name: 'Search', exact: true });
  // Its texts in order, top to bottom; an entry the sidebar shows once can be found by its text alone.
  const lines = (await nav.text()).split('\n').map(line => line.trim()).filter(Boolean);
  const once = lines.filter(line => lines.indexOf(line) === lines.lastIndexOf(line));
  if (once.length < 3) throw new Error(`The sidebar shows too few entries to scroll: ${once.length}`);
  const entry = text => nav.getByText(text, { exact: true });
  const boxes = {};
  await d.wait(800);

  boxes.last = await d.scroll(entry(once.at(-1)), { within });
  await d.wait(1200);
  boxes.middle = await d.scroll(entry(once[Math.floor(once.length / 2)]), { block: 'center', within });
  await d.wait(1200);
  boxes.top = await d.scroll(nav.getByRole('button', { name: 'New', exact: true }), { within });
  await d.wait(2000);
  return boxes;
}
