// Dialogs in a Take of Apps (#144, ADR 0021): Script Editor runs a `display dialog` that asks for a name, which is
// typed and confirmed, then ⌘S brings up the Save sheet, closed with Escape. About 15 s, macOS only. Script Editor
// must not be running. Check:
// - the dialog window and the Save sheet as `dialog` events in the Timeline, each boxed whole where it settled,
//   from when it showed until it closed, and each window's `dialog` in `windows` naming it a dialog or a sheet;
// - after ⌘R, the camera framing the whole dialog window, resting there `dialogRest` before the typing starts,
//   which never starts before the window shows, though Accessibility gives its field sooner;
// - the Cursor on OK at its press, and after OK, the camera heading back wide;
// - after ⌘S, the sheet over the wide shot: the camera stays wide, and Escape comes only `dialogRest` after
//   the sheet settled, and the camera is still wide after it closes.
const ARGS = ['-NSShowAppCentricOpenPanelInsteadOfUntitledFile', 'NO', '-ApplePersistenceIgnoreState', 'YES'];

export const config = {
  name: 'showcase-app-dialogs',
  app: { path: 'com.apple.ScriptEditor2', args: ARGS },
  viewport: { width: 1200, height: 760 },
};

export async function prepare(page) {
  await page.getByRole('textbox', { name: 'script source' }).waitFor();
}

export async function run(d) {
  await d.wait(600);
  await d.type(d.page.getByRole('textbox', { name: 'script source' }), 'display dialog "Name the release" default answer ""');
  // Runs the script: a dialog window over the editor.
  await d.press('Meta+R');
  await d.type(d.page.getByRole('textbox'), 'Orbit 2.0');
  await d.click(d.page.getByRole('button', { name: 'OK' }));
  // The Save sheet slides out of the editor's window.
  await d.press('Meta+S');
  await d.press('Escape');
  await d.page.getByRole('button', { name: 'Save' }).waitFor({ state: 'hidden' });
  const script = await d.page.getByRole('textbox', { name: 'script source' }).value();
  if (!script.includes('Name the release')) throw new Error(`The script reads "${script}"`);
  await d.wait(2000);
  return { script };
}
