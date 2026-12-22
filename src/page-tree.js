import { setTimeout as sleep } from 'node:timers/promises';

/** Milliseconds between two readings of a page's tree that must match before it counts as settled, and the longest wait for that. */
const SETTLE_MS = 250, SETTLE_MAX_MS = 3000;

/** The page's accessibility tree as text, iframes included, each element with a `[ref=…]` that lasts as long as the element (Playwright's snapshot for agents). */
export const pageTree = page => page.ariaSnapshot({ mode: 'ai', timeout: 10_000 });

/** The tree once the page has loaded and two readings in a row match, or as it is after SETTLE_MAX_MS, for a page that never holds still. */
export async function settledTree(page) {
  await page.waitForLoadState('load', { timeout: 10_000 }).catch(() => {});
  const deadline = Date.now() + SETTLE_MAX_MS;
  for (let last = null; ;) {
    // A navigation under way can end a reading; the next one reads the new page.
    const tree = await pageTree(page).catch(error => { if (Date.now() > deadline) throw error; return null; });
    if (tree !== null && (tree === last || Date.now() > deadline)) return tree;
    last = tree;
    await sleep(SETTLE_MS);
  }
}

// Focus moves with nearly every action, so it alone does not make a line new.
const lineKey = line => line.trim().replace(' [active]', '');

/** The lines of `after` that `before` does not hold, and those of `before` that `after` no longer holds, each in the order of its tree. */
export function treeChange(before, after) {
  const only = (lines, others) => {
    const left = new Map();
    for (const line of others) left.set(lineKey(line), (left.get(lineKey(line)) ?? 0) + 1);
    return lines.filter(line => {
      const n = left.get(lineKey(line)) ?? 0;
      if (n) left.set(lineKey(line), n - 1);
      return !n;
    });
  };
  const a = before.split('\n').filter(Boolean), b = after.split('\n').filter(Boolean);
  return { added: only(b, a), removed: only(a, b) };
}

/** The first `max` of `lines`, and a last line saying how many more there are and that `path` holds them all. */
export const firstLines = (lines, max, path) => lines.length <= max ? lines : [...lines.slice(0, max), `… ${lines.length - max} more lines; ${path} holds the whole tree`];
