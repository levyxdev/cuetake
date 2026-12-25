import { execFile } from 'node:child_process';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { openHelper, treeFrom } from './app-capture.js';

/**
 * Capture of an iOS App in Xcode's Simulator (ADR 0026): this module boots a device and starts the App with
 * `simctl`, and the helper (helper/, `cuetake-capture simulator`) records the device's own screen and sends
 * it touches and keys. No window of the Simulator's is needed, the Mac's pointer stays free, and macOS asks
 * for no grant.
 */

const run = promisify(execFile);
/** The oldest Xcode whose Simulator the helper knows how to drive. */
const XCODE = 27;
const NEEDS = `Recording an iOS App needs Xcode ${XCODE} or newer, with an iOS Simulator`;
// Xcode's own input service on a device. Once it starts it takes the touch screen away for good from whatever
// drives it as the helper does, unless the helper has used it since the device booted (ADR 0026).
const inputService = () => `user/${process.getuid()}/com.apple.coredevice.dtuhidd`;
/** Set in a device's environment, which lasts until it shuts down, once the helper has used its touch screen. */
const CLAIMED = 'CUETAKE_TOUCH';

/**
 * What an App is launched with, before its own arguments, for its fields to hold what the Scenario types:
 * iOS would correct words, start them with a capital and curl quotes. It holds for this launch alone, and
 * changes no setting of the device's.
 */
const TYPED_AS_IS = ['KeyboardAutocorrection', 'KeyboardAutocapitalization', 'KeyboardPeriodShortcut', 'SmartQuotesEnabled', 'SmartDashesEnabled'].flatMap(key => [`-${key}`, 'NO']);

async function simctl(...args) {
  try { return (await run('xcrun', ['simctl', ...args], { maxBuffer: 64 * 1024 * 1024 })).stdout.trim(); }
  catch (error) { throw new Error(`simctl ${args[0]} failed: ${(error.stderr || error.message).trim()}`, { cause: error }); }
}

/** The Xcode in use: its `developer` directory and `version`, or null without one, as with the Command Line Tools alone. */
export async function xcode() {
  try {
    const developer = (await run('xcode-select', ['-p'])).stdout.trim();
    const { stdout } = await run('plutil', ['-extract', 'CFBundleShortVersionString', 'raw', join(dirname(developer), 'version.plist')]);
    return { developer, version: stdout.trim() };
  } catch { return null; }
}

/** What stops this Mac from recording an iOS App, as `found` (xcode) tells, or null. */
export const xcodeProblem = found => !found ? `${NEEDS}; xcode-select names none. Install Xcode, or point xcode-select at it, with the user's agreement`
  : parseInt(found.version, 10) < XCODE ? `${NEEDS}; this Mac uses Xcode ${found.version}` : null;

/** The doctor's check for a Take of an iOS App, which nothing else needs. */
export async function simulatorCheck() {
  const found = await xcode(), problem = xcodeProblem(found);
  return { name: 'simulator', for: 'iOS Apps', ok: !problem, ...(found && { version: found.version }), ...(problem && { fix: `${problem}. Only a Take of an iOS App needs it.` }) };
}

/**
 * The device `wanted` names, by name in any case or by UDID, among `listed`, what `simctl list -j devices
 * available` prints: { udid, name, booted, system }. Of several with that name, one that is booted, else
 * the one with the newest iOS.
 */
export function deviceNamed(wanted, listed) {
  const system = runtime => runtime.split('.').at(-1).replace(/^iOS-(\d+)-(\d+).*$/, 'iOS $1.$2');
  const all = Object.entries(listed.devices).filter(([runtime]) => /\.iOS-/.test(runtime))
    .flatMap(([runtime, devices]) => devices.map(({ udid, name, state }) => ({ udid, name, booted: state === 'Booted', system: system(runtime) })));
  const named = all.filter(device => device.udid === wanted.toUpperCase() || device.name.toLowerCase() === wanted.toLowerCase());
  if (!named.length) throw new Error(`The Simulator has no device '${wanted}'; it has ${[...new Set(all.map(device => device.name))].join(', ') || 'none'}. Add one in Xcode or with xcrun simctl create`);
  return named.toSorted((a, b) => b.booted - a.booted || b.system.localeCompare(a.system, 'en', { numeric: true }))[0];
}

async function findDevice(wanted) {
  const found = await xcode(), problem = xcodeProblem(found);
  if (problem) throw new Error(problem);
  return { ...found, device: deviceNamed(wanted, JSON.parse(await simctl('list', '-j', 'devices', 'available'))) };
}

/** Whether the device runs the App, as its launchd lists it. */
const runs = async (udid, bundle) => (await simctl('spawn', udid, 'launchctl', 'list')).includes(`UIKitApplication:${bundle}[`);

/** Whether Xcode's input service has started on the device since it booted. */
async function serviceRan(udid) {
  // A device without the service, whose iOS is older than it, has none to start.
  const printed = await simctl('spawn', udid, 'launchctl', 'print', inputService()).catch(() => '');
  return Number(/\bruns = (\d+)/.exec(printed)?.[1] ?? 0) > 0;
}

/** The bundle id of the App `path` names: itself, or that of the .app there. */
async function bundleOf(path) {
  if (!path.includes('/')) return path;
  const read = await run('plutil', ['-extract', 'CFBundleIdentifier', 'raw', join(path, 'Info.plist')]).catch(() => null);
  if (!read) throw new Error(`${path} is no iOS App: it has no Info.plist with a bundle id. Build it for the iOS Simulator`);
  return read.stdout.trim();
}

/**
 * Starts the `app` ({ path, args, simulator }) on its device, recording at `fps` into `source` from
 * `start()` on, as startDesktop (app-capture.js) does an App of macOS, and resolves with the same `ready`,
 * `start`, `stop`, `request` and `kill`: `ready.desktop` is the device's screen in points, `ready.scale` the
 * pixels to a point, and no Sound is recorded. `kill` also closes the App and shuts the device down where
 * this Take started them. An App that already runs there is refused unless `useRunning`, the user's consent.
 */
export async function startSimulator({ app, fps, source, poster, useRunning = false }) {
  const { developer, device } = await findDevice(app.simulator), { udid } = device;
  let helper = null, launched = null;
  const close = async () => {
    await helper?.kill();
    if (launched) await simctl('terminate', udid, launched).catch(() => {});
    if (!device.booted) await simctl('shutdown', udid).catch(() => {});
  };
  const boot = () => simctl('bootstatus', udid, '-b');
  try {
    if (!device.booted) await boot();
    const claimed = device.booted && await simctl('spawn', udid, 'launchctl', 'getenv', CLAIMED) === '1';
    for (let tries = 1; !helper; tries++) {
      helper = await openHelper('simulator', { device: udid, developer, fps, source, poster });
      await helper.launched;
      if (claimed || !await serviceRan(udid)) break;
      // The service came first, so this device loses every touch until it boots again.
      if (device.booted) throw new Error(`${device.name} has been controlled by Xcode's Device Hub or another tool since it booted, and loses CueTake's touches until it boots again. Ask the user to shut it down (xcrun simctl shutdown ${udid}), then record again: CueTake boots it itself`);
      if (tries === 3) throw new Error(`${device.name} lost its touch screen to Xcode's input service each of ${tries} times it booted; quit Device Hub and record again`);
      await helper.kill();
      helper = null;
      await simctl('shutdown', udid);
      await boot();
    }
    await simctl('spawn', udid, 'launchctl', 'setenv', CLAIMED, '1');
    const bundle = await bundleOf(app.path), running = device.booted && await runs(udid, bundle);
    if (running && !useRunning) throw new Error(`${bundle} is running on ${device.name}. Ask the user whether to record it as it is: its data shows in the Take, which does not start afresh; CueTake leaves it running. On yes, record again with --use-running; otherwise ask the user to close it there. Never close it for them.`);
    if (!running && app.path.includes('/')) await simctl('install', udid, app.path);
    const pid = Number(/: (\d+)$/.exec(await simctl('launch', udid, bundle, ...TYPED_AS_IS, ...app.args))?.[1]);
    if (!running) launched = bundle;
    const recorder = await helper.recorder({ app: { bundle, pid } }), { name } = recorder.ready;
    return { ...recorder, kill: close, ready: { ...recorder.ready, sound: false, apps: [{ name, bundle, pid, running }], device: { name: device.name, system: device.system, ...recorder.ready.pixels } } };
  } catch (error) { await close(); throw error; }
}

/** The tree of the App in front on the booted device `wanted` names, for writing a Scenario's locators; it only reads. */
export async function simulatorTree(wanted) {
  const { developer, device } = await findDevice(wanted);
  if (!device.booted) throw new Error(`${device.name} is not booted; boot it (xcrun simctl boot ${device.udid}) and open the App there first`);
  return treeFrom('simulator-tree', device.udid, developer);
}
