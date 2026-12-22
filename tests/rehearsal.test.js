import { test, expect, afterAll } from 'bun:test';
import fs from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { treeChange, firstLines } from '../src/page-tree.js';
import { MARKER, refsIn, withLocators, withRun, withStep } from '../src/rehearsal.js';

const page = `<!doctype html><title>Orbit</title><h1>Projects</h1><button id="new">New project</button>
<ul id="list"><li>Alpha <button>Open</button></li><li>Beta <button>Open</button></li></ul>
<dialog id="d" aria-label="New project"><label>Name <input id="name"></label><button id="create">Create</button></dialog><div role="status" id="status"></div>
<script>
const $ = id => document.getElementById(id);
$('new').onclick = () => $('d').showModal();
$('create').onclick = () => { $('d').close(); $('status').textContent = 'Created ' + $('name').value; };
</script>`;
const server = createServer((request, response) => { response.setHeader('content-type', 'text/html'); response.end(page); });
await new Promise(done => server.listen(0, '127.0.0.1', done));
const dir = await fs.mkdtemp(join(tmpdir(), 'cuetake-rehearsal-test-'));
afterAll(async () => { server.close(); await fs.rm(dir, { recursive: true, force: true }); });

const configOf = name => `export const config = ${JSON.stringify({ name, url: `http://127.0.0.1:${server.address().port}/`, viewport: { width: 800, height: 600 }, capture: { fps: 30, resolutionScale: 1 }, output: { width: 640, height: 480 } })};\n`;
/** Runs the CLI in the tests' folder, `input` on its standard input; resolves with its exit code and output. */
const cuetake = (args, input = '') => new Promise(done => {
  const cli = spawn('node', [join(import.meta.dir, '../src/cli.js'), ...args], { cwd: dir });
  let out = '';
  for (const stream of [cli.stdout, cli.stderr]) stream.on('data', chunk => { out += chunk; });
  cli.on('exit', code => done({ code, out }));
  cli.stdin.end(input);
});
const source = name => fs.readFile(join(dir, name), 'utf8');

test('a step goes above the marker, in a block of its own when it declares something', () => {
  const empty = withRun("export const config = {};\n");
  expect(empty).toBe(`export const config = {};\n\nexport async function run(d) {\n  ${MARKER}\n}\n`);
  const one = withStep(empty, "await d.press('Escape')");
  expect(one).toContain(`{\n  await d.press('Escape');\n  ${MARKER}\n}`);
  const two = withStep(one, 'const menu = d.page.getByRole(\'menu\');\nawait menu.waitFor();');
  expect(two).toContain(`  await d.press('Escape');\n  {\n    const menu = d.page.getByRole('menu');\n    await menu.waitFor();\n  }\n  ${MARKER}`);
});

test('a step keeps the lines of a template literal, and is not placed in a Scenario without the marker', () => {
  expect(withStep(withRun(''), 'await d.type(field, `a\nb`);')).toContain('await d.type(field, `a\nb`);\n');
  expect(withStep('export async function run(d) {}\n', 'await d.wait(1)')).toBeNull();
});

test('refs in a step are read once each and replaced by their locators', () => {
  const code = `await d.click(ref('e3')); await ref("f1e2").waitFor(); await d.hover(ref('e3'));`;
  expect(refsIn(code)).toEqual(['e3', 'f1e2']);
  expect(withLocators(code, new Map([['e3', 'A'], ['f1e2', 'B']]))).toBe('await d.click(A); await B.waitFor(); await d.hover(A);');
});

test('a change of the tree lists what came and went, leaving out focus alone', () => {
  const before = '- button "New" [ref=e1]\n- list:\n  - text: A\n  - text: A', after = '- button "New" [active] [ref=e1]\n- list:\n  - text: A\n  - text: B';
  expect(treeChange(before, after)).toEqual({ added: ['  - text: B'], removed: ['  - text: A'] });
  expect(firstLines(['a', 'b', 'c'], 2, 'tree.txt')).toEqual(['a', 'b', '… 1 more lines; tree.txt holds the whole tree']);
});

test('a Rehearsal builds a Scenario step by step, adding only the steps that worked, and replays it from the start', async () => {
  await fs.writeFile(join(dir, 'build.mjs'), `${configOf('build')}const status = page => page.getByRole('status');\n`);
  try {
    const opened = await cuetake(['rehearse', 'build.mjs']);
    expect(opened.out).toContain('The Scenario has no steps yet');
    const ref = /button "New project" \[ref=(\w+)\]/.exec(opened.out)[1];
    const clicked = await cuetake(['step', 'build.mjs', `await d.click(ref('${ref}'));`]);
    expect(clicked.out).toContain('+   - dialog "New project"');
    // Two buttons are named Open, the call is not awaited, and a read and a try change nothing in the Scenario.
    const ambiguous = await cuetake(['step', 'build.mjs', "await d.page.getByText('Open').click()"]);
    expect(ambiguous.code).toBe(1);
    expect(ambiguous.out).toContain('strict mode violation');
    expect((await cuetake(['step', 'build.mjs', 'd.wait(300)'])).out).toContain('The step did not await d.wait');
    expect((await cuetake(['step', 'build.mjs', "return await d.page.getByRole('heading').textContent()"])).out).toContain('returned: "Projects"');
    expect((await cuetake(['step', 'build.mjs', '--try', 'await d.wait(1)'])).out).toContain('worked, and not added');
    expect((await cuetake(['step', 'build.mjs', "await d.click(ref('e999'))"])).out).toContain('no element e999');
    // The Scenario's own helper works in a step, read here from standard input.
    const made = await cuetake(['step', 'build.mjs'], `await d.type(d.page.getByRole('textbox', { name: 'Name' }), 'Gamma');
await d.click(d.page.getByRole('button', { name: 'Create' }));
await status(d.page).filter({ hasText: 'Created Gamma' }).waitFor();
`);
    expect(made.code).toBe(0);
    expect(await source('build.mjs')).toEndWith(`export async function run(d) {
  await d.click(d.page.getByRole('button', { name: 'New project' }));
  await d.type(d.page.getByRole('textbox', { name: 'Name' }), 'Gamma');
  await d.click(d.page.getByRole('button', { name: 'Create' }));
  await status(d.page).filter({ hasText: 'Created Gamma' }).waitFor();
  ${MARKER}
}
`);
    const replayed = await cuetake(['rehearse', 'build.mjs']);
    expect(replayed.out).toContain('The Scenario ran to its end.');
    expect(replayed.out).toContain('Created Gamma');
  } finally { await cuetake(['rehearse', 'build.mjs', '--close']); }
  expect((await cuetake(['step', 'build.mjs', 'await d.wait(1)'])).out).toContain('No Rehearsal of build.mjs is open');
  expect((await fs.readdir(dir)).filter(name => name.includes('.step-'))).toEqual([]);
}, 90_000);

test('a Rehearsal holds the page where the Scenario fails, and names the line', async () => {
  const text = `${configOf('stops')}export async function run(d) {
  await d.click(d.page.getByRole('button', { name: 'New project' }));
  throw new Error('The dialog is wrong');
  ${MARKER}
}
`;
  await fs.writeFile(join(dir, 'stops.mjs'), text);
  try {
    const failed = await cuetake(['rehearse', 'stops.mjs']);
    expect(failed.code).toBe(1);
    expect(failed.out).toMatch(/The dialog is wrong \(at .*stops\.mjs:4\)/);
    expect(failed.out).toContain('dialog "New project"');
    // The page still shows the dialog, and a step past the failure is not added: it would run in another order.
    const fixed = await cuetake(['step', 'stops.mjs', "await d.type(d.page.getByRole('textbox'), 'Gamma')"]);
    expect(fixed.out).toContain('worked, and not added, since the Scenario stopped before its end');
    expect(await source('stops.mjs')).toBe(text);
  } finally { await cuetake(['rehearse', 'stops.mjs', '--close']); }
}, 60_000);

test('a Take that fails keeps the page as it was then', async () => {
  await fs.writeFile(join(dir, 'fails.mjs'), `${configOf('fails')}export async function run(d) {
  await d.click(d.page.getByRole('button', { name: 'New project' }));
  throw new Error('The dialog is wrong');
}
`);
  const take = join(dir, 'fails-take'), { code, out } = await cuetake(['record', 'fails.mjs', '--out', take]);
  expect(code).toBe(1);
  expect(out).toContain(join(take, 'failure.png'));
  expect(await fs.readFile(join(take, 'failure.txt'), 'utf8')).toContain('dialog "New project"');
  expect((await fs.stat(join(take, 'failure.png'))).size).toBeGreaterThan(1000);
}, 60_000);
