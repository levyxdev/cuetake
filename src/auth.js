import { chromium } from 'playwright';
import fs from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { userHome } from './home.js';
import { setTimeout as sleep } from 'node:timers/promises';
/** Auth profiles stay per user, in the user Home, whichever Home a skill uses (ADR 0011). */
const root = () => process.env.CUETAKE_AUTH_DIR || join(userHome(), 'auth');
const NAME = /^[a-z0-9][a-z0-9-]{0,63}$/;
function profilePath(profile) {
  if (!NAME.test(profile)) throw new Error('Use a short lowercase profile name, such as product-demo');
  return join(root(), `${profile}.json`);
}
export async function resolveAuthProfile(profile) {
  const path = profilePath(profile);
  await fs.access(path).catch(() => { throw new Error(`Auth profile '${profile}' is missing. Run: cuetake login ${profile} <login-url>`); });
  return path;
}
/** The saved Auth profile files, with any left over from an interrupted save; other files in the folder are not CueTake's. */
export async function authProfileFiles() {
  const dir = root(), names = await fs.readdir(dir).catch(error => { if (error.code === 'ENOENT') return []; throw error; });
  const paths = names.filter(name => { const [profile, ext, ...rest] = name.split('.'); return NAME.test(profile) && ext === 'json' && (rest.length === 0 || (rest.length === 2 && rest[1] === 'tmp')); });
  return { dir, paths: paths.sort().map(name => join(dir, name)) };
}
/** Accepts a browser context or an already-read storage state. */
export async function saveAuthState(source, profile) {
  const path = profilePath(profile);
  await fs.mkdir(root(), { recursive: true, mode: 0o700 });
  const state = typeof source.storageState === 'function' ? await source.storageState({ indexedDB: true }) : source;
  const temporary = `${path}.${randomUUID()}.tmp`;
  try {
    await fs.writeFile(temporary, JSON.stringify(state), { mode: 0o600 });
    await fs.rename(temporary, path);
  } finally { await fs.rm(temporary, { force: true }); }
  return { profile, saved: true, note: 'Auth profile saved locally. Confirm authentication against the target page before recording.' };
}
/**
 * Opens a headed login window on a temporary browser profile and saves its state once the user closes the window.
 * Reading localStorage and IndexedDB opens a page for each origin no page shows, which would flash a window while the
 * user signs in, so only cookies are read then. Chromium writes the rest to the profile, read headless afterwards.
 */
export async function login(url, profile) {
  profilePath(profile);
  if (!/^https?:$/.test(new URL(url).protocol)) throw new Error('Login requires HTTP(S)');
  const dir = await fs.mkdtemp(join(tmpdir(), 'cuetake-login-'));
  try {
    const context = await chromium.launchPersistentContext(dir, { headless: false, channel: 'chromium' });
    const origins = new Set();
    const track = page => page.on('framenavigated', frame => {
      const { protocol, origin } = new URL(frame.url());
      if (frame === page.mainFrame() && /^https?:$/.test(protocol)) origins.add(origin);
    });
    context.pages().forEach(track);
    context.on('page', track);
    const page = context.pages()[0] ?? await context.newPage();
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    console.error('Complete login in the opened browser, then close its window. No recording is active.');
    // Session cookies never reach the profile, and the browser can quit with the window, so keep the latest cookies.
    let cookies = [], open = true;
    const closed = new Promise(resolve => { page.once('close', resolve); context.once('close', resolve); }).then(() => { open = false; });
    while (open) {
      cookies = await context.cookies().catch(() => cookies);
      await Promise.race([closed, sleep(1000)]);
    }
    cookies = await context.cookies().catch(() => cookies);
    await context.close().catch(() => {});
    const reader = await chromium.launchPersistentContext(dir, { headless: true, channel: 'chromium', serviceWorkers: 'block' });
    try {
      const blank = reader.pages()[0] ?? await reader.newPage();
      await blank.route('**/*', route => route.fulfill({ contentType: 'text/html', body: '<html></html>' }));
      for (const origin of origins) await blank.goto(origin);
      const state = await reader.storageState({ indexedDB: true });
      return await saveAuthState({ ...state, cookies }, profile);
    } finally { await reader.close().catch(() => {}); }
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
}
