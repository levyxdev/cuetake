import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { desktopFor } from './desktop.js';

/**
 * Capture of a Desktop of macOS Apps and their Sound (ADRs 0009, 0015), through cuetake-capture, the Swift helper shipped in
 * the package (helper/). The helper runs as a child process, uses the grants of the process
 * responsible for CueTake, and talks in JSON lines over stdio; runtime code here stays Node-only.
 */
export const HELPER = fileURLToPath(new URL('../helper/bin/cuetake-capture', import.meta.url));
const MISSING = 'This CueTake has no cuetake-capture helper, so it cannot record Apps. In a source checkout, run bun run build:helper on a Mac.';

/** The helper's path, made executable if packing lost the bit, or null when this CueTake has none. */
async function helper() {
  try {
    const { mode } = await fs.stat(HELPER);
    if (!(mode & 0o111)) await fs.chmod(HELPER, mode | 0o755);
    return HELPER;
  } catch (error) { if (error.code === 'ENOENT') return null; throw error; }
}

/** What the helper prints for `args`, parsed, or an error naming its output. */
function run(path, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(path, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    child.stdout.on('data', chunk => { out += chunk; });
    child.stderr.on('data', chunk => { err += chunk; });
    child.on('error', reject);
    child.on('close', code => {
      try { resolve(JSON.parse(out)); } catch { reject(new Error(`cuetake-capture ${args.join(' ')} exited with ${code}: ${(err || out).trim()}`)); }
    });
  });
}

/** What the helper answers to `args`, or null when this CueTake has none or it refuses. */
export async function askHelper(args) {
  const path = await helper(), answer = path && await run(path, args);
  return answer && !answer.error ? answer : null;
}

/**
 * The doctor checks a Take of Apps needs, each `for: 'Apps'`: the helper, and the Screen Recording,
 * Accessibility and Input Monitoring grants of the app responsible for CueTake, read without prompting;
 * Input Monitoring lets the helper notice input the Director did not make. Each fix names that app.
 */
export async function appChecks() {
  const path = await helper();
  if (!path) return [{ name: 'helper', for: 'Apps', ok: false, fix: MISSING }];
  let granted;
  try { granted = await run(path, ['preflight']); }
  catch (error) { return [{ name: 'helper', for: 'Apps', ok: false, error: error.message, fix: 'Reinstall CueTake; its cuetake-capture helper does not run here.' }]; }
  const { app, path: responsible } = granted.responsible;
  const grant = (name, ok, pane) => ({ name, for: 'Apps', ok, app, ...(ok ? {} : { path: responsible, fix: `Allow ${app} in System Settings > Privacy & Security > ${pane}, then restart it. Ask the user first.` }) });
  return [grant('screen-recording', granted.screenRecording, 'Screen Recording'), grant('accessibility', granted.accessibility, 'Accessibility'), grant('input-monitoring', granted.inputMonitoring, 'Input Monitoring')];
}

/**
 * Starts `apps` ([{ path, args }], in order) on a Desktop the helper's usable area, the first window and
 * the `viewport` ({ width, height } points, or none) decide (`desktopFor`, ADR 0013): the Scenario's,
 * which must fit, or with `fit` a Look's, which the Desktop takes the proportions of where it does not,
 * recording at `fps` into `source` (an MP4) from `start()` on, and writing the last frame to `poster`.
 * Resolves once the first App's first window fills the Desktop as far as it can and every App shows a
 * window, the first App in front, with `ready` (the Apps, as [{ name, bundle, pid, running }], the scale,
 * the Desktop on the screen, in whole global points, the first window in Desktop points, whether this
 * macOS lets the helper record the Apps' Sound, `sound`, and the `macOS` version) and:
 * - `start()`, which records and resolves with the wall-clock ms of the first frame;
 * - `stop()`, which ends the Source, quits the Apps the Take started and resolves with the sidecar: `duration`, `frames`
 *   ([t, scale] per frame), `windows` (the Apps' windows over time), `shapes` (the system cursor's, as
 *   [t, keyword]), `focused` (each element the App focused, { t, box, role, fontSize? }, in points), `changed` (each element
 *   an App created or whose value or size changed, { t, id, settled, box }, its frame once settled, in points), `watched` (the boxes of
 *   each masked element, { id, boxes }), `otherInput` (input the Director did not make, as [t, kind]),
 *   and the format of the Sound the Source holds (`audio`, null when it holds none, with `audioError`
 *   saying why when the helper could not record it);
 * - `request(message)`, which asks the helper to read the Apps' Accessibility trees, arrange their
 *   windows or post input for the Director (app-locators.js, app-director.js), in Desktop points, and
 *   resolves with its reply;
 * - `kill()`, which ends it all, for a failure, and resolves once the helper has quit the Apps the Take
 *   started and exited, so the next Take finds none of them running.
 * The helper forces an App it started that has not quit within 5 s, such as one asking to save what
 * the Scenario changed.
 * An App the user already runs is refused unless `useRunning`, the user's consent to record it as it
 * is: then it is used as it runs (`running` in `ready`), never quit, and its windows are put back.
 * The helper's refusals (a running App, a missing grant) reject with its message.
 */
export async function startDesktop({ apps, viewport, fit = false, fps, source, poster, useRunning = false }) {
  const helper = await openHelper('record', { apps: apps.map(app => ({ path: app.path, args: app.args ?? [] })), fps, source, poster, useRunning });
  try {
    const { usable, window, display } = await helper.launched;
    // A Desktop that cannot be placed closes stdin, so the helper quits the Apps it started before the Take fails.
    let desktop;
    try { desktop = desktopFor({ usable, apps: apps.length, window, viewport, fit, display }); }
    catch (error) { await helper.kill(); throw error; }
    return await helper.recorder({ desktop });
  } catch (error) { helper.end(); throw error; }
}

/**
 * Starts the helper's `command`, `record` or `simulator`, which speak the same way, with its `request`:
 * - `launched`, a promise of its first answer;
 * - `recorder(answer)`, which sends the CLI's `answer` to that and resolves, once the helper is ready, with
 *   `ready` and the `start`, `stop`, `request` and `kill` startDesktop returns;
 * - `kill()`, which closes its stdin and resolves once it has exited, and `end()`, which ends it at once.
 */
export async function openHelper(command, request) {
  const path = await helper();
  if (!path) throw new Error(MISSING);
  const child = spawn(path, [command], { stdio: ['pipe', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', chunk => { stderr = (stderr + chunk).slice(-4000); });
  const waiting = [], requests = new Map();
  let ended = null, next = 0;
  const settle = (key, value) => { const i = waiting.findIndex(w => w.key === key); if (i >= 0) waiting.splice(i, 1)[0].resolve(value); };
  const failed = message => {
    ended = new Error(message);
    for (const w of [...waiting.splice(0), ...requests.values()]) w.reject(ended);
    requests.clear();
  };
  createInterface({ input: child.stdout }).on('line', line => {
    let message;
    try { message = JSON.parse(line); } catch { return; }
    if (message.error) failed(message.error.message);
    else if (requests.has(message.id)) {
      const { resolve, reject } = requests.get(message.id);
      requests.delete(message.id);
      if ('failed' in message) reject(new Error(message.failed)); else resolve(message.reply);
    }
    else for (const key of ['launched', 'ready', 'started', 'stopped']) if (message[key]) settle(key, message[key]);
  });
  child.on('error', error => failed(error.message));
  child.on('close', code => failed(`cuetake-capture stopped (exit ${code})${stderr.trim() ? `: ${stderr.trim()}` : ''}`));
  // A helper that is gone closes its stdin; what it said, or its exit, is the error to show.
  child.stdin.on('error', () => {});
  const reply = key => new Promise((resolve, reject) => { if (ended) reject(ended); else waiting.push({ key, resolve, reject }); });
  const send = message => child.stdin.write(JSON.stringify(message) + '\n');
  const closed = new Promise(resolve => child.on('close', resolve));
  const kill = async () => { if (child.exitCode === null) child.stdin.end(); await closed; };
  const launched = reply('launched'), ready = reply('ready');
  for (const promise of [launched, ready]) promise.catch(() => {});
  send(request);
  return {
    launched, kill, end: () => child.kill(),
    async recorder(answer) {
      send(answer);
      return {
        ready: await ready, kill,
        async start() { const started = reply('started'); send({ start: true }); return (await started).epochMs; },
        async stop() { const stopped = reply('stopped'); send({ stop: true }); return stopped; },
        async request(message) {
          try {
            if (ended) throw ended;
            const id = ++next;
            return await new Promise((resolve, reject) => { requests.set(id, { resolve, reject }); send({ id, ...message }); });
          } catch (error) {
            // A fresh error, made here after the await, carries the Scenario's call on its stack, which the helper's reply cannot.
            throw new Error(error.message, { cause: error });
          }
        },
      };
    },
  };
}

/**
 * The Accessibility tree of a running App (`app`: its bundle id, name or .app path), as the helper lists
 * it, for writing a Scenario's locators. It only reads, so it may look at an App the user started.
 */
export const appTree = app => treeFrom('tree', app);

/** The tree the helper prints for `args`, or its refusal as an error. */
export async function treeFrom(...args) {
  const path = await helper();
  if (!path) throw new Error(MISSING);
  const tree = await run(path, args);
  if (tree.error) throw new Error(tree.error.message);
  return tree;
}
