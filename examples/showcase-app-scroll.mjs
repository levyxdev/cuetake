// Scrolling in an App built on Chromium, as an Electron App is, on its own: Orbit's inbox, a bar over two
// panes that each scroll, in the Chromium CueTake drives, started as a desktop App. About 20 s, macOS only.
// Chrome for Testing must not be running. Check:
// - #135: each scroll goes straight to its element, down, up and to a button without text of its own, and
//   leaves it a tenth of the pane from its top (the channel at the middle); the Cursor lies over the pane
//   that scrolls, the channels' in the last beat, until it fades at rest, and the other pane stays still.
// - the evidence the Take keeps: the box of each element once it shows.
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';

const people = ['Lea', 'Omar', 'Kenji', 'Maria', 'Rosa'];
const messages = Array.from({ length: 80 }, (_, i) => `<li><b>${people[i % 5]}</b><p>Update ${i} on the Orbit launch</p><button>Reply to ${i}</button></li>`).join('');
const channels = Array.from({ length: 60 }, (_, i) => `<li>team-${i}</li>`).join('');
const inbox = `<!doctype html><meta charset="utf-8"><title>Orbit</title><style>
  * { box-sizing: border-box } html, body { height: 100%; margin: 0; overflow: hidden } ul { margin: 0; padding: 12px; list-style: none }
  body { display: flex; flex-direction: column; font: 15px/1.5 system-ui; color: #0f172a; background: white }
  header { padding: 18px 24px; font-weight: 700; border-bottom: 1px solid #e2e8f0 } main { flex: 1; display: flex; min-height: 0 }
  nav { width: 240px; overflow-y: auto; background: #0f172a; color: #cbd5e1 } nav li { padding: 8px 12px }
  section { flex: 1; overflow-y: auto } section li { padding: 14px 12px; border-bottom: 1px solid #e2e8f0 } p { margin: 2px 0 8px }
</style><header>Orbit inbox</header><main><nav aria-label="Channels"><ul>${channels}</ul></nav><section aria-label="Messages"><ul>${messages}</ul></section></main>`;

export const config = {
  name: 'showcase-app-scroll',
  app: {
    path: chromium.executablePath().replace(/\/Contents\/.*/, ''),
    args: [`--user-data-dir=${join(tmpdir(), 'cuetake-showcase-app')}`, '--no-first-run', '--no-default-browser-check', '--use-mock-keychain', '--force-renderer-accessibility', `--app=data:text/html,${encodeURIComponent(inbox)}`],
  },
  viewport: { width: 1200, height: 800 },
};

export async function prepare(page) {
  await page.getByText('Update 0 on').waitFor();
}

export async function run(d) {
  const page = d.page, boxes = {};
  await d.wait(800);
  // Down to a message below the fold, then back up to one above it.
  boxes.down = await d.scroll(page.getByText('Update 55 on'));
  await d.wait(800);
  boxes.up = await d.scroll(page.getByText('Update 8 on'));
  await d.wait(800);
  // A button, which Chromium places only once it shows.
  boxes.button = await d.scroll(page.getByRole('button', { name: 'Reply to 30' }));
  await d.wait(800);
  // The other pane, with the Cursor over it.
  boxes.channel = await d.scroll(page.getByText('team-45'), { block: 'center' });
  await d.wait(2000);
  return boxes;
}
