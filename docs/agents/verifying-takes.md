# Verifying a Capture or Render change

Tests cannot tell whether a camera eases, a click is seen whole or a Mask stays on its element: a recording can. Verify each Capture or Render change this way once it and its review fixes are done, before committing. Run every command from this checkout (`bun src/cli.js`).

1. Run `bun test tests/browser.test.js` once, and let it finish before recording: both load the CPU, and a loaded machine makes the browser fall behind.
2. Pick the `examples/showcase-*.mjs` whose header covers what changed. Each replays a few beats of `examples/showcase.mjs`, a silent tour on an offline Orbit fixture, and its header names the beats to check and what each should show. When none covers the change, write `examples/showcase-<topic>.mjs` and commit it with the change: borrow `showcase.mjs`'s `config` and `prepare` as the others do, take its beats from `showcase.mjs` or add what the change needs to the fixture, and name in its header each beat to check with what it should show.
3. Record it: `bun src/cli.js record examples/showcase-<topic>.mjs`.
4. Check the Take with `bun src/cli.js frame <take> <seconds>`: the frames around each beat the header names, the Final's frame metadata in `render.json`, and the Cursor's position. To check the Start and End cards, add them to the Take's Edit as `showcase.mjs`'s header says, and render again. Done when every beat the header names shows what it says.

## Sound of Apps

For a change to the Sound of Apps, also record a real Take of an App that plays Sound after a click, such as Playwright's Chromium started by the Take as an App on a page that plays a tone on click. Let it run a few minutes, then compare where the Final's audio starts against its frames, at the start and at the end.

Start the App through LaunchServices, as the Take does, and never from the shell: macOS never checks a process tap of a process that shares the helper's responsible process, which hides a missing grant.

Whether the speakers stay quiet during the Take needs a person's ears: ask the user to listen while it records.
