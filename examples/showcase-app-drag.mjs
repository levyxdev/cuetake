// A drag in an App built on Chromium, as an Electron App is, on its own (#142): Orbit's board, in the
// Chromium CueTake drives, started as a desktop App, a card dragged from Backlog to In progress. The card
// follows the pointer and catches hits as it goes, as a card a library such as dnd-kit moves does, and the
// page moves it into the other column at the drop. About 10 s, macOS only. Chrome for Testing must not be
// running. Check:
// - the drag's camera framing the board, both columns and the card where it is picked up and where it
//   lands in view with a margin, from the moment the Cursor sets off until the release is seen whole;
// - the drag in the Timeline with the board's box, in Desktop points.
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';

const column = (name, left, cards) => `<ul aria-label="${name}" style="left:${left}px"><h2>${name}</h2>${cards.map(card => `<li>${card}</li>`).join('')}</ul>`;
const board = `<!doctype html><meta charset="utf-8"><title>Orbit</title><style>
  * { box-sizing: border-box } body { margin: 0; font: 15px/1.5 system-ui; color: #0f172a; background: white }
  header { padding: 18px 24px; font-weight: 700; border-bottom: 1px solid #e2e8f0 }
  section { position: absolute; left: 40px; top: 80px; width: 740px; height: 360px }
  ul { position: absolute; top: 0; width: 230px; height: 360px; margin: 0; padding: 12px; list-style: none; border-radius: 12px; background: #eef0f6 }
  h2 { margin: 0 0 10px; font-size: 13px; color: #475569 }
  li { height: 64px; margin-bottom: 10px; padding: 10px 12px; border-radius: 10px; background: white; box-shadow: 0 1px 2px #0f172a22; user-select: none }
</style><header>Orbit board</header><section aria-label="Board">
  ${column('Backlog', 0, ['Onboarding emails', 'Pricing page'])}${column('In progress', 255, ['SSO for teams'])}${column('Done', 510, ['Dark mode'])}
</section><script>
  let grab = null;
  // The card's column comes in front while it is carried, so the card passes over the others.
  addEventListener('pointerdown', e => { const card = e.target.closest('li'); if (card) { grab = { card, x: e.clientX, y: e.clientY }; card.parentElement.style.zIndex = 1; } });
  addEventListener('pointermove', e => { if (grab) grab.card.style.transform = \`translate(\${e.clientX - grab.x}px, \${e.clientY - grab.y}px)\`; });
  addEventListener('pointerup', e => {
    if (!grab) return;
    const { card } = grab, list = [...document.querySelectorAll('ul')].find(ul => { const r = ul.getBoundingClientRect(); return e.clientX >= r.left && e.clientX <= r.right; });
    grab = null; card.style.transform = ''; card.parentElement.style.zIndex = ''; list?.append(card);
  });
</script>`;

export const config = {
  name: 'showcase-app-drag',
  app: {
    path: chromium.executablePath().replace(/\/Contents\/.*/, ''),
    args: [`--user-data-dir=${join(tmpdir(), 'cuetake-showcase-app')}`, '--no-first-run', '--no-default-browser-check', '--use-mock-keychain', '--force-renderer-accessibility', `--app=data:text/html,${encodeURIComponent(board)}`],
  },
  viewport: { width: 1000, height: 640 },
};

export async function prepare(page) {
  await page.getByText('Onboarding emails').waitFor();
}

export async function run(d) {
  await d.wait(800);
  // Chrome for Testing's window chrome lies over the page's top, 88 points of it; the card's middle and In progress's.
  const top = 88;
  await d.drag({ x: 40 + 12 + 115, y: top + 80 + 12 + 30 + 32 }, { x: 40 + 255 + 115, y: top + 80 + 200 });
  // Fixed points miss when Chrome for Testing's chrome changes height: the card must be in In progress.
  const moved = await d.page.getByRole('list', { name: 'In progress' }).getByText('Onboarding emails').isVisible();
  if (!moved) throw new Error('The card did not move to In progress');
  await d.wait(2000);
  return { moved };
}
