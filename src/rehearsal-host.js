import fs from 'node:fs/promises';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { basename, dirname, extname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { beginRehearsal, cleanup, getRecordingPage, startRecording } from './recorder.js';
import { atScenario, openScenario, pastChecks, rehearsedLines } from './pipeline.js';
import { createDirector } from './director.js';
import { withDefaults } from './edit.js';
import { firstLines, settledTree, treeChange } from './page-tree.js';
import { MARKER, dropSession, refsIn, withLocators, withRun, withStep, writeSession } from './rehearsal.js';

/**
 * The process that holds a Rehearsal's page open between commands (rehearsal.js starts it and talks to
 * it). It opens the Scenario in the browser, viewport and login `record` would use, plays its `prepare`
 * and `run`, and then runs one step at a time on the page as they left it, whether `run` finished or failed.
 */

/** How long a wait of the Scenario, or of a step, may take on the page unless it names its own timeout: `record` allows Playwright's 30 s. */
const TIMEOUT_MS = 10_000;
/** A Rehearsal without a command for this long closes. */
const IDLE_MS = 30 * 60_000;
/** Lines of a tree, and of what a step removed from it, printed at most. */
const TREE_LINES = 150, REMOVED_LINES = 15;
/** Lines of an error printed at most: Playwright's lists every try. */
const ERROR_LINES = 14;

const { path, dir, options } = JSON.parse(process.argv[2]);
const treePath = join(dir, 'tree.txt'), picturePath = join(dir, 'page.png');
const DONE = Symbol('done');

let tabs = null, director = null, tree = '', opening = true, checkedAt = null, stopped = null, steps = 0, running = null;
// What the Scenario started and never awaited can fail at any time; it fails the step it surfaces in, not this process.
const rejected = [];
process.on('unhandledRejection', error => { rejected.push(error); });
const surfaced = () => { const [error] = rejected.splice(0); if (error) throw error; };

const plain = error => String(error?.message ?? error).replace(/\u001b\[[0-9;]*m/g, '').trimEnd();
/** What an error of the page or the Scenario says, cut to ERROR_LINES. */
const messageOf = error => {
  const lines = plain(error).split('\n');
  return lines.length > ERROR_LINES ? [...lines.slice(0, ERROR_LINES), '…'].join('\n') : lines.join('\n');
};

/** Reads the page in front into tree.txt and page.png; returns the lines that name it and them. */
async function look() {
  const { page, id } = tabs.front;
  tree = await settledTree(page);
  await fs.writeFile(treePath, `${tree}\n`, { mode: 0o600 });
  await page.screenshot({ path: picturePath, scale: 'css', timeout: 10_000 }).catch(() => {});
  return `page: ${await page.title().catch(() => '')} ${page.url()}${id ? ` (Tab ${id})` : ''}\ntree: ${treePath}\nscreenshot: ${picturePath}`;
}
const wholeTree = () => firstLines(tree.split('\n'), TREE_LINES, treePath).join('\n');

/** Opens the Scenario from its start page and plays it. A failure of `prepare` or `run` leaves the page as it is, with `stopped` saying why. */
async function open(note) {
  const { scenario, config, authState } = await openScenario(path, options);
  if (config.app) throw new Error('A Rehearsal walks a web page. For an App, list its elements with cuetake tree <app>');
  if (typeof scenario.run !== 'function') await fs.writeFile(path, withRun(await fs.readFile(path, 'utf8')));
  const voiced = options.narration ? await rehearsedLines(options.narration) : null;
  let evidence;
  await pastChecks(config, { authState, headed: options.headed, note, again: 'the Rehearsal then starts again from the start page' }, async ({ authState, headed, onCheck }) => {
    stopped = null;
    const { sessionId } = await startRecording(config.url, {
      ...config.viewport, ...config.capture, outputDir: dir, deferCapture: true, storageState: authState, headed,
      onCheck: url => { if (opening) onCheck(url); else checkedAt = url; },
    });
    const page = getRecordingPage(sessionId);
    try { await scenario.prepare?.(page); } catch (error) { stopped = atScenario(error, path); }
    page.context().setDefaultTimeout(TIMEOUT_MS);
    page.context().setDefaultNavigationTimeout(30_000);
    tabs = await beginRehearsal(sessionId);
    const edit = withDefaults({ camera: config.camera, tabs: config.tabs, frame: config.frame, output: config.output });
    director = createDirector(tabs, { startedAt: Date.now(), fps: config.capture.fps, voiced, ...config.director, edit, rehearsal: true }, { focus: [], wide: [], said: [], forwarded: [], pointer: [], elements: [], masks: [] });
    if (stopped || typeof scenario.run !== 'function') return;
    try { evidence = await scenario.run(director); surfaced(); } catch (error) { stopped = atScenario(error, path); }
  });
  opening = false;
  const where = await look();
  if (stopped) throw new Error(`${messageOf(stopped)}\n\nThe page is held where the Scenario stopped. Find what works there with cuetake step, correct the Scenario, and rehearse again.\n${where}\n\n${wholeTree()}`);
  return [
    typeof scenario.run === 'function' ? `The Scenario ran to its end.${evidence === undefined ? '' : ` It returned ${JSON.stringify(evidence)}`}` : `The Scenario has no steps yet: cuetake step adds each one that works to ${path}.`,
    'The page is held for cuetake step.', where, '', wholeTree(),
  ].join('\n');
}

/** `code` with each `ref('e12')` as the locator Playwright finds best for that element, refused unless it matches that element alone. */
async function located(code) {
  const { page } = tabs.front, locators = new Map();
  for (const ref of refsIn(code)) {
    const element = page.locator(`aria-ref=${ref}`), locator = await element.normalize().catch(() => null);
    if (!locator) throw new Error(`The page in front has no element ${ref} now; list its elements with cuetake tree ${path}`);
    const matches = await locator.count();
    if (matches !== 1) throw new Error(`No locator picks out ${ref} alone: ${locator} matches ${matches} elements. Name the element with a locator of your own`);
    locators.set(ref, `d.page.${locator}`);
  }
  return withLocators(code, locators);
}

/**
 * The step's `code` as a function of the Director, in the Scenario's own module scope, so it reaches the
 * Scenario's imports and helpers as it will once it is part of `run`. It resolves to DONE unless the code returns.
 */
async function compiled(code) {
  const file = join(dirname(path), `.${basename(path, extname(path))}.step-${process.pid}-${++steps}.mjs`);
  await fs.writeFile(file, `${await fs.readFile(path, 'utf8')}\nexport const cuetakeStep = async (d, cuetakeDone) => {\n${code}\n;return cuetakeDone;\n};\n`);
  try { return (await import(pathToFileURL(file).href)).cuetakeStep; }
  catch (error) { throw new Error(`The step does not load as part of the Scenario: ${messageOf(error)}`); }
  finally { await fs.rm(file, { force: true }); }
}

/** The Director, noting in `pending` each call that acts or waits until it settles, by name. */
const awaited = pending => new Proxy(director, {
  get(target, name) {
    const call = target[name];
    // A Line is started without awaiting it, so that the actions run while it is said.
    if (typeof call !== 'function' || name === 'say') return call;
    return (...args) => {
      const result = call(...args);
      if (typeof result?.then !== 'function') return result;
      const entry = { name, result };
      pending.add(entry);
      result.then(() => pending.delete(entry), () => pending.delete(entry));
      return result;
    };
  },
});

/** Runs one step on the held page and, unless `tried`, adds it to the Scenario when it worked. */
async function step({ code, tried }) {
  const before = tree, from = { tab: tabs.front.id, url: tabs.front.page.url() }, pending = new Set();
  let value, error = null;
  checkedAt = null;
  rejected.length = 0;
  const ran = await located(code.trim()), run = await compiled(ran);
  try {
    value = await run(awaited(pending), DONE);
    // A settled call leaves `pending` a moment after the step's own await returns.
    await new Promise(setImmediate);
    if (pending.size) {
      const left = [...pending];
      await Promise.allSettled(left.map(({ result }) => result));
      throw new Error(`The step did not await ${left.map(({ name }) => `d.${String(name)}`).join(', ')}; add await, so the next step starts once it is done`);
    }
    surfaced();
  } catch (thrown) { error = thrown; }
  const where = await look(), { added, removed: gone } = treeChange(before, tree);
  // All that another page or Tab no longer shows says nothing about the step.
  const removed = from.tab === tabs.front.id && from.url === tabs.front.page.url() ? gone : [];
  const change = [
    ...(added.length || removed.length ? ['', 'changed:'] : ['', 'changed: nothing in the tree']),
    ...firstLines(added, TREE_LINES, treePath).map(line => `+ ${line}`), ...removed.slice(0, REMOVED_LINES).map(line => `- ${line}`),
    ...(removed.length > REMOVED_LINES ? [`- … ${removed.length - REMOVED_LINES} more lines gone`] : []),
  ].join('\n');
  if (checkedAt) error = new Error(`${new URL(checkedAt).host} holds the page behind a human check (Cloudflare). Run cuetake rehearse again: it opens a window for the user to pass it`);
  if (error) throw new Error(`${messageOf(error)}\n\nThe step was not added. What it did before it failed stays on the page.\n${where}\n${change}`);
  return [await kept(ran, { tried, value }), where, change].join('\n');
}

/** Adds the step that ran as `code` to the Scenario, where it may be, and says so. */
async function kept(code, { tried, value }) {
  if (value !== DONE) return `returned: ${JSON.stringify(value) ?? 'undefined'}\nA step that returns only reads, so it was not added.`;
  if (tried) return `worked, and not added:\n${code}`;
  if (stopped) return `worked, and not added, since the Scenario stopped before its end; correct it there with:\n${code}`;
  const next = withStep(await fs.readFile(path, 'utf8'), code);
  if (next === null) return `worked, and not added: ${path} has no line "${MARKER}" to add it above. Put that line in run, or add the step yourself:\n${code}`;
  await fs.writeFile(path, next);
  return `added to ${path}:\n${code}`;
}

const token = randomBytes(24).toString('hex');
let idle;
async function close() {
  clearTimeout(idle);
  await dropSession(dir);
  await cleanup().catch(() => {});
  process.exit();
}
const stayOpen = () => { clearTimeout(idle); idle = setTimeout(close, IDLE_MS); };

const notes = [];
let hear = note => notes.push(note);
const commands = {
  opened: () => opened,
  async tree() { const where = await look(); return `${where}\n\n${wholeTree()}`; },
  step,
};
const server = createServer(async (request, response) => {
  if (request.headers.authorization !== `Bearer ${token}`) { response.writeHead(403).end(); return; }
  let body = '';
  for await (const chunk of request) body += chunk;
  const name = request.url.slice(1), say = message => response.write(`${JSON.stringify(message)}\n`);
  if (name === 'close') { say({ text: '' }); response.end(close); return; }
  clearTimeout(idle);
  if (name === 'opened') { hear = note => say({ note }); for (const note of notes.splice(0)) hear(note); }
  try {
    if (!Object.hasOwn(commands, name)) throw new Error(`A Rehearsal has no command ${name}`);
    if (name !== 'opened') await opened.catch(() => {});
    if (name !== 'opened' && !tabs) throw new Error('The Rehearsal never opened its page; start it again with cuetake rehearse');
    if (name === 'step' && running) throw new Error(`The step before is still running, since ${Math.round((Date.now() - running) / 1000)} s; send this one once it is done`);
    if (name === 'step') running = Date.now();
    try { say({ text: await commands[name](JSON.parse(body || '{}')) }); } finally { if (name === 'step') running = null; }
  } catch (error) { say({ error: plain(error) }); }
  response.end();
  // A page that never opened holds nothing.
  if (!tabs) close(); else stayOpen();
});

const opened = open(note => hear(note));
opened.catch(() => {});
server.listen(0, '127.0.0.1', async () => {
  await writeSession(dir, { port: server.address().port, token });
  process.send('ready');
});
