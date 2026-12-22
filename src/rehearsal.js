import fs from 'node:fs/promises';
import { closeSync, openSync, realpathSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * A Rehearsal walks a Scenario in the browser `record` uses, without recording (ADR 0023). A process of
 * its own (rehearsal-host.js) holds the page open between commands; this module starts it, talks to it
 * and writes the steps that worked into the Scenario.
 */

/** The line of a Scenario above which `step` adds each step that worked. */
export const MARKER = '// cuetake step adds here';
const MARKER_LINE = /^([ \t]*)\/\/ cuetake step adds here[ \t]*$/m;

/** The Scenario's `source` with a `run` for `step` to fill. */
export const withRun = source => `${source.trimEnd()}\n\nexport async function run(d) {\n  ${MARKER}\n}\n`;

/** Whether a step's code declares something, which only the rest of that step can then use. */
const declares = code => /^\s*(?:const|let|var|class|function|async\s+function)\b/m.test(code);

/**
 * The Scenario's `source` with a step's `code` above its marker, as it ran: in a block of its own when it
 * declares something, so two steps may use one name. Null when the Scenario has no marker.
 */
export function withStep(source, code) {
  const marker = MARKER_LINE.exec(source);
  if (!marker) return null;
  const text = code.trim(), closed = /[;}]$/.test(text) ? text : `${text};`;
  const lines = declares(text) ? ['{', ...closed.split('\n').map(line => `  ${line}`), '}'] : closed.split('\n');
  // Indenting a template literal would change its text.
  const step = code.includes('`') && lines.length > 1 ? (declares(text) ? `{\n${closed}\n}` : closed) : lines.map(line => marker[1] + line).join('\n');
  return `${source.slice(0, marker.index)}${step}\n${source.slice(marker.index)}`;
}

const REF = /\bref\(\s*(['"`])([^'"`]+)\1\s*\)/g;
/** The element refs a step's `code` names with `ref('e12')`, each once. */
export const refsIn = code => [...new Set([...code.matchAll(REF)].map(match => match[2]))];
/** The step's `code` with each `ref('e12')` replaced by the code of its locator, from `locators` by ref. */
export const withLocators = (code, locators) => code.replace(REF, (_, quote, ref) => locators.get(ref));

const realPath = path => { try { return realpathSync(path); } catch { return resolve(path); } };

/**
 * The folder of the Rehearsal of the Scenario at `scenarioPath`: its session, log, tree and screenshot. It
 * sits in the system's temporary folder, readable by this user alone, since the page may show private data.
 */
export async function rehearsalDir(scenarioPath) {
  const path = realPath(scenarioPath), uid = process.getuid?.();
  const root = join(tmpdir(), `cuetake-rehearsals${uid === undefined ? '' : `-${uid}`}`);
  await fs.mkdir(root, { recursive: true, mode: 0o700 });
  const { uid: owner, mode } = await fs.lstat(root);
  if (uid !== undefined && (owner !== uid || mode & 0o077)) throw new Error(`${root} is open to other users; remove it and run the command again`);
  const dir = join(root, `${basename(path, extname(path))}-${createHash('sha256').update(path).digest('hex').slice(0, 10)}`);
  await fs.mkdir(dir, { recursive: true, mode: 0o700 });
  return dir;
}

const sessionPath = dir => join(dir, 'session.json');
const readSession = dir => fs.readFile(sessionPath(dir), 'utf8').then(JSON.parse, () => null);
export const writeSession = (dir, session) => fs.writeFile(sessionPath(dir), JSON.stringify(session), { mode: 0o600 });
export const dropSession = dir => fs.rm(sessionPath(dir), { force: true });

/**
 * Sends `command` with `body` to the Rehearsal's process and resolves with the text it answers, or rejects
 * with the error it answers. It answers lines of JSON, `{ note }` as it goes, handed to `onNote`, then one
 * `{ text }` or `{ error }`. A step may take minutes, so nothing here times out.
 */
function ask({ port, token }, command, body, onNote) {
  return new Promise((done, fail) => {
    const sent = request({ host: '127.0.0.1', port, method: 'POST', path: `/${command}`, headers: { authorization: `Bearer ${token}` } }, response => {
      let rest = '', answer = null;
      response.setEncoding('utf8');
      response.on('data', chunk => {
        const lines = (rest + chunk).split('\n');
        rest = lines.pop();
        for (const line of lines.filter(Boolean)) { const said = JSON.parse(line); if (said.note) onNote(said.note); else answer = said; }
      });
      response.on('error', fail);
      response.on('close', () => {
        if (!answer) fail(new Error('The Rehearsal ended before it answered; start it again with cuetake rehearse'));
        else if (answer.error !== undefined) fail(new Error(answer.error));
        else done(answer.text);
      });
    });
    sent.on('error', fail);
    sent.end(JSON.stringify(body));
  });
}

const toStderr = note => process.stderr.write(`${note}\n`);

/** Sends `command` to the open Rehearsal of the Scenario; rejects, naming how to start one, when none is open. */
export async function askRehearsal(scenarioPath, command, body = {}, onNote = toStderr) {
  const dir = await rehearsalDir(scenarioPath), session = await readSession(dir);
  const none = () => new Error(`No Rehearsal of ${scenarioPath} is open; start one with cuetake rehearse ${scenarioPath}`);
  if (!session) throw none();
  return ask(session, command, body, onNote).catch(async error => {
    if (error.code !== 'ECONNREFUSED') throw error;
    await dropSession(dir);
    throw none();
  });
}

/** Closes the Rehearsal of the Scenario; resolves false when none is open. */
export async function closeRehearsal(scenarioPath) {
  if (!await readSession(await rehearsalDir(scenarioPath))) return false;
  return askRehearsal(scenarioPath, 'close').then(() => true, () => false);
}

/**
 * Starts a Rehearsal of the Scenario from its start page, closing one already open, and resolves with
 * what its process answers once it has played the Scenario's `run`, to its end or to where it stopped.
 * The process goes on holding the page after this one exits.
 */
export async function rehearse(scenarioPath, options = {}, onNote = toStderr) {
  const path = resolve(scenarioPath);
  await fs.access(path).catch(() => { throw new Error(`There is no Scenario at ${path}; write one with its config first`); });
  await closeRehearsal(path);
  const dir = await rehearsalDir(path), logPath = join(dir, 'log.txt'), log = openSync(logPath, 'w', 0o600);
  const host = spawn(process.execPath, [fileURLToPath(new URL('./rehearsal-host.js', import.meta.url)), JSON.stringify({ path, dir, options })], {
    detached: true, windowsHide: true, cwd: dirname(path), stdio: ['ignore', log, log, 'ipc'],
  });
  closeSync(log);
  try {
    await new Promise((ready, fail) => {
      host.once('message', ready);
      host.once('error', fail);
      host.once('exit', async () => fail(new Error(`The Rehearsal could not start: ${(await fs.readFile(logPath, 'utf8').catch(() => '')).trim().slice(-2000)}`)));
    });
  } finally { if (host.connected) host.disconnect(); host.unref(); }
  return askRehearsal(path, 'opened', {}, onNote);
}
