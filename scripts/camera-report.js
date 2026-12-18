#!/usr/bin/env bun
/**
 * The camera report of the fixed Takes, measured with this checkout's camera, as one table: for a
 * camera change, run it before the change with --save and after it with --against (verifying-takes.md).
 * It measures each Take as verify does (camera-report.js), from its Timeline, Edit and the stage of its
 * last Render, and writes nothing to the Take.
 *
 *   bun scripts/camera-report.js [<take>...] [--save <table.json>] [--against <table.json>]
 *
 * With no <take>, the Takes of the --against table, else the fixed Takes: the latest Take of each name in
 * FIXED, in the Home. A <take> is a Take folder, or a name in the Home's takes/ to take its latest from.
 * Each number that differs from the --against table shows what it was; exits 1 when one got worse.
 */
import fs from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { cameraReport } from '../src/camera-report.js';
import { finalTiming } from '../src/cards.js';
import { withDefaults } from '../src/edit.js';
import { home } from '../src/home.js';
import { closeRenderBrowser, measureLines } from '../src/render.js';

/** The Takes a camera change is measured on. */
const FIXED = ['showcase-dialogs', 'showcase-app-dialogs', 'showcase-tabs', 'showcase'];
/** Each number of the report, and whether higher is worse. */
const COLUMNS = [
  ['outAndIn', report => report.outAndIn, true],
  ['zoomedShare', report => report.zoomedShare, true],
  ['unseen.read', report => report.unseen.read, true],
  ['unseen.whole', report => report.unseen.whole, true],
  ['smallestText', report => report.smallestText, false],
  ['briefShots', report => report.briefShots?.length ?? 0, true],
  ['cutMasks', report => +(report.cutMasks ?? []).reduce((sum, mask) => sum + mask.seconds, 0).toFixed(2), true],
];

const readJson = async path => JSON.parse(await fs.readFile(path, 'utf8'));

/** The Take folder `ref` names: a folder as given, else the latest Take of that name in the Home. */
async function takeOf(ref) {
  if (await fs.stat(join(ref, 'timeline.json')).catch(() => null)) return resolve(ref);
  const folder = join(home(), 'takes', ref);
  const takes = (await fs.readdir(folder).catch(() => [])).filter(name => /^\d{4}-/.test(name)).sort();
  if (!takes.length) throw new Error(`${ref} is neither a Take folder nor a Take name in ${join(home(), 'takes')}`);
  return join(folder, takes.at(-1));
}

/** The camera report of the Take in `dir`, as verify measures it, with the stage its last Render laid out. */
async function reportOf(dir) {
  const project = await readJson(join(dir, 'project.json')), timeline = await readJson(join(dir, 'timeline.json'));
  const edit = withDefaults(await readJson(join(dir, 'edit.json')));
  const rendered = await readJson(join(dir, 'render.json')).catch(() => null);
  if (!rendered?.stage) throw new Error(`${dir} has no render.json with a stage: render it once first`);
  // Lines on a card hold it until they end, so the time map needs each Line's measured duration.
  const narration = edit.narration.lines.length ? await readJson(join(dir, 'narration', 'narration.json')) : null;
  const durations = narration ? await measureLines(narration.lines.map(line => ({ id: line.id, path: join(dir, 'narration', line.audio) }))) : {};
  const lines = edit.narration.lines.filter(line => line.id in durations).map(line => ({ ...line, duration: durations[line.id] }));
  const { map } = finalTiming({ fastForward: edit.fastForward, duration: project.duration, fps: edit.output.fps, startCard: edit.startCard, endCard: edit.endCard, lines });
  return cameraReport(timeline, edit, map, rendered.stage);
}

const { values, positionals } = parseArgs({ allowPositionals: true, options: { save: { type: 'string' }, against: { type: 'string' } } });
// The table to compare with, by Take; with no <take>, its Takes are measured again, so both measure the same ones.
const before = values.against ? await readJson(values.against) : [];
const takes = positionals.length ? await Promise.all(positionals.map(async ref => ({ take: ref, dir: await takeOf(ref) })))
  : before.length ? before.map(({ take, dir }) => ({ take, dir }))
  : await Promise.all(FIXED.map(async ref => ({ take: ref, dir: await takeOf(ref) })));
const rows = [];
try {
  for (const { take, dir } of takes) {
    const report = await reportOf(dir);
    rows.push({ take, dir, numbers: Object.fromEntries(COLUMNS.map(([name, of]) => [name, of(report)])) });
  }
} finally { await closeRenderBrowser(); }

const then = new Map(before.map(row => [row.take, row.numbers]));
/** Whether `now` is worse than `was`, in a column where higher is worse when `higher`; null, no text zoomed on, compares with nothing. */
const worse = (now, was, higher) => typeof now === 'number' && typeof was === 'number' && (higher ? now > was : now < was);
let worsened = 0;
const cells = rows.map(row => [row.take, ...COLUMNS.map(([name, , higher]) => {
  const now = row.numbers[name], was = then.get(row.take)?.[name];
  if (was === undefined || now === was) return String(now);
  if (worse(now, was, higher)) worsened++;
  return `${now} (was ${was})${worse(now, was, higher) ? ' WORSE' : ''}`;
})]);
const table = [['take', ...COLUMNS.map(([name]) => name)], ...cells];
const widths = table[0].map((_, i) => Math.max(...table.map(row => row[i].length)));
for (const row of table) console.log(row.map((cell, i) => cell.padEnd(widths[i])).join('  ').trimEnd());
for (const row of rows) console.log(`${row.take}: ${row.dir}`);
if (values.against) console.log(worsened ? `${worsened} number(s) worse than ${basename(values.against)}` : `nothing worse than ${basename(values.against)}`);
if (values.save) await fs.writeFile(values.save, `${JSON.stringify(rows, null, 2)}\n`);
process.exitCode = worsened ? 1 : 0;
