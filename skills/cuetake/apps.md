# Recording an App

For an iPhone or iPad App, go to [An iOS App in the Simulator](#an-ios-app-in-the-simulator).

On macOS a Scenario can record a desktop App instead of a page: it names `app` in place of `url`. Everything in [scenarios.md](scenarios.md) and [directing.md](directing.md) applies, with the differences below. Coordinates and boxes are Desktop points.

```js
export const config = {
  name: 'notes-demo',
  // A bundle id or a .app path; args are the App's command line. These two open an untitled document
  // instead of the Open panel and restore no earlier windows, for this launch only (any Cocoa App).
  app: { path: 'com.apple.TextEdit', args: ['-NSShowAppCentricOpenPanelInsteadOfUntitledFile', 'NO', '-ApplePersistenceIgnoreState', 'YES'] },
};

// Optional: the App's first window, before Capture starts. Only locators work here.
export async function prepare(page) {
  await page.getByRole('textbox').waitFor();
}

export async function run(d) {
  const body = d.page.getByRole('textbox'), bold = d.page.getByRole('checkbox', { name: 'bold' });
  await d.type(body, 'Hello from CueTake.');
  await d.press('Meta+A');
  await d.click(bold);
  await d.wait(1500);
  return { text: await body.value(), bold: await bold.value() };
}
```

## Before recording

- **It takes over the Mac.** The Director moves the real pointer and posts real keys, so nobody can use the Mac until the Take ends; it acts on the real App, with the user's own login and data, and a Take that copies replaces their clipboard. Tell them before it starts.
- **Permissions.** The app CueTake runs in (the terminal, or your host app) needs Screen Recording, Accessibility and Input Monitoring. `doctor` reports them under `apps`; follow its fix, with the user's agreement ([setup.md](setup.md)).
- **An App that is already running** stops `record`, which names it. Run `tree` on it, then ask the user whether to record it as it is, naming each window and document the Scenario will type into, click in or close: `d.page` is then the window in front, not a fresh one.
  - On yes, record with `--use-running`: CueTake records that instance, puts its windows back afterwards and leaves it running. This is also how you record your own host app, such as Claude: type into it, but never send.
  - Otherwise ask the user to quit it. Never quit it for them.
- CueTake quits an App it started when the Take ends, discarding unsaved changes, so the Scenario need not close its documents.

## The Desktop

The Desktop is the region of the screen the Final shows. CueTake starts the App, makes its first window fill the Desktop, and records only the App's own windows, menus and sheets, without the pointer.

| Case | Desktop |
| --- | --- |
| Default | The screen's usable area, without the menu bar and the Dock. |
| The Look names a `viewport` (such as `vertical`'s 1280×960) | That size at the center, or the largest size with its proportions that fits the screen. |
| The first window cannot grow (Calculator) | Shrinks to the window. |
| The config names a `viewport` | That size; `record` stops when it does not fit. Name one only when the App needs that size. |

- Start the App in the state the demo needs through `args`. A sandboxed App, such as TextEdit, refuses a document passed there.
- A Take of an App has no browser chrome unless the Scenario names a `frame.chrome`.
- Menus opened from the menu bar sit outside the Desktop and are not recorded.
- `record` refuses `--auth-profile`, `--headed` and `capture.resolutionScale` for an App: it starts with the login it has and records at its display's scale.
- `verify` warns about a window that leaves the Desktop, a first window that does not fill it, a Desktop recorded at scale 1, and input the Scenario did not make, such as a hand on the trackpad.

## Locators

Run `scripts/cuetake tree <app>` on the running App (bundle id, name or `.app` path). It lists each element's role, name, value and frame with the locator that finds it, and each scrolling container with the locator `d.scroll`'s `within` takes. It only reads, so it may look at the user's own instance. Explore the App with your computer use while writing the Scenario, never to perform it.

| Locator | Finds |
| --- | --- |
| `getByRole(role, { name, exact })` | An ARIA role (`button`, `textbox`, `link`, `checkbox`, `menuitem`, `tab`, `text`, ...) or a raw AX role (`AXPopUpButton`). `name` matches part of the element's title, description or label in any case; the whole of it with `exact: true`; or a RegExp. |
| `getByText(text, { exact })` | The innermost element whose name or value holds the text. Inside a text area that is one element, such as a TextEdit document, it finds the passage itself; there `exact: true` means the same case. |
| `getByTestId(id)` | The element with that `AXIdentifier`. |

- Locators chain to narrow inside one. A locator also offers `value()` (a field's text, a checkbox's 0 or 1), `text()`, `isVisible()` and `waitFor({ state, timeout })`. Playwright's other methods and `expect` throw.
- Reads and actions wait up to 10 s for the element. Several matches fail at once and name them: pick a longer part of the text.
- A passage works with `d.click`, `d.hover`, `d.type` and `d.mask`; it has no `value()` or `text()`.
- Where the App exposes no element, act on a point: `d.click({ x: 600, y: 400 })`.

**Windows.** `d.page` is the window in front, whichever App owns it. `d.app(name)` is one App's front window and `d.app(name).window(title)` another of its windows, by part of its title. `prepare(page)` gets the first window.

## Actions

Actions work as for a page. The differences:

- `ControlOrMeta` is Meta.
- Points and boxes, as in `click`, `drag` and `mark`, are Desktop points.
- A click covered by another app's window fails the Take and names that app; keys are refused while an app outside the Take is in front.
- The camera shows a far result only when you `d.focus` it: an App never announces one ([directing.md](directing.md), Camera).
- **Scrolling.** `d.scroll` scrolls straight to an element in the tree. Many Apps list only the rows that show, so for an element below the fold it searches a container a screenful at a time, and `record` reports each search under `app.searched`.
  - When the window has several containers that scroll, the search fails and lists them: pass the one to search as `within`, such as `d.scroll(d.page.getByText('Privacy & Security', { exact: true }), { within: d.page.getByRole('tree', { name: 'Sidebar' }) })`.
  - When a search finds nothing, the element may not show yet: wait for it, or open what holds it first.
  - When a search looks aimless in the Final, add a `d.scroll` to an element near the target first.
- **Masks** take App locators and `text`, as on a page; fixed boxes in `edit.json` are Desktop points.
- **Sound** needs macOS 14.2 or later. On an older macOS the Take records the picture alone, `record` says so, and `unmute()` fails the Take. It records what the Take's Apps play, not other apps or the microphone.

## Several Apps

`app` may be a list, `[{ path, args }, ...]`, for a demo that copies in one App and pastes into another. The Apps share one Desktop; the first App's first window fills it, and the others open where they like, usually behind it.

```js
const ARGS = ['-NSShowAppCentricOpenPanelInsteadOfUntitledFile', 'NO', '-ApplePersistenceIgnoreState', 'YES'];
export const config = {
  name: 'copy-across',
  app: [{ path: 'com.apple.TextEdit', args: ARGS }, { path: 'com.apple.ScriptEditor2', args: ARGS }],
  viewport: { width: 1200, height: 760 },   // a Desktop of a known size, so the frames below fit it
};
export async function prepare(page, { app }) {
  await page.setFrame({ x: 0, y: 0, width: 760, height: 760 });
  await app('Script Editor').setFrame({ x: 480, y: 90, width: 700, height: 560 });   // its title bar shows right of TextEdit
}
export async function run(d) {
  await d.type(d.app('TextEdit').getByRole('textbox'), 'display dialog (current date) as text');
  await d.press('Meta+A');
  await d.press('Meta+C');
  await d.switchTo(d.app('Script Editor'));
  await d.click(d.app('Script Editor').getByRole('textbox', { name: 'script source' }));
  await d.press('Meta+V');
}
```

- Arrange the windows in `prepare(page, { app })` with `setFrame`; only `prepare` moves windows. Name a `viewport` when you place them by fixed points, since the Desktop's size otherwise depends on the screen.
- `d.switchTo(window)` switches like a person: the Director clicks an empty part of the window's title bar. Leave one uncovered, or it fails.
- A click lands on whichever window lies at that point, so bring an App's window in front with `d.switchTo` before clicking in it.
- `d.press('Meta+Tab')` also switches, without waiting for the other App: hold a moment after it.

## An iOS App in the Simulator

An App with a `simulator` is an iOS App, recorded on that device of Xcode's Simulator: its whole screen, pixel for pixel, with a finger's dot as the Cursor.

```js
export const config = {
  name: 'app-tour',
  // The bundle id of an App installed on the device, or a .app built for the Simulator, which CueTake installs.
  app: { path: './build/Notes.app', args: [], simulator: 'iPhone 17' },   // a device's name or UDID
};
export async function prepare(page) { await page.getByRole('button', { name: 'New note' }).waitFor(); }
export async function run(d) {
  await d.click(d.page.getByRole('button', { name: 'New note' }));
  await d.type(d.page.getByRole('textbox'), 'Buy milk');
  await d.wait(600);
  await d.swipe({ x: 200, y: 650 }, { x: 200, y: 300 });   // the list scrolls up, and on after the finger lifts
  await d.wait(1200);
}
```

- It needs Xcode 27 or newer with an iOS Simulator (`doctor`: `simulator.ok`), and none of the grants above. The Mac stays free, and no window opens.
- CueTake boots the device when it is shut down, and shuts it down after the Take. Booting takes about half a minute, so while you iterate, boot it yourself (`xcrun simctl boot <device>`) and leave it without opening Device Hub: a device Device Hub or another tool has controlled is refused until it boots again.
- An App already running on the device stops `record`; ask the user, as for a macOS App. CueTake launches an App it starts with autocorrect off, so fields hold what you type; one recorded with `--use-running` may correct it.
- Points and boxes are the device's points, such as 402×874 on an iPhone 17. The device's screen sets the size, so the config names no `viewport`.

**Locators.** Boot the device, open the App on it, then run `scripts/cuetake tree --simulator <device>`. It lists the App in front, with a system alert over it when one shows. The keys of the keyboard on the screen are buttons too.

**Actions.** `d.click`, `d.type`, `d.press`, `d.drag`, `d.move`, `d.wait`, `d.mark`, `d.focus` and `d.say` work as for a macOS App.

| To | Use |
| --- | --- |
| scroll, turn a page, open a row's actions, close a sheet | `d.swipe(from, to, { duration })`, from one point to another; the finger lifts as it moves. A shorter `duration` (260 ms by default) sends the list farther. |
| move or reorder a thing | `d.drag(from, to)`, which rests at both ends |

- `d.scroll`, `d.hover`, `d.mask`, `d.switchTo` and `d.unmute` fail and say why: no Sound of the Simulator is recorded.
- `d.type` types only what a US keyboard has, and refuses other characters: have the App start with such a text already there. `d.press` sends keys, but iOS ignores many Shortcuts while its own keyboard shows.
- The first field typed into brings up the keyboard, for up to a second, and its first letters may show a few frames late.
- An element is in the tree before its screen is drawn, and moves while the screen slides in. Before `d.mark`, wait until it holds still, then look at `frame <take> <t>`.
