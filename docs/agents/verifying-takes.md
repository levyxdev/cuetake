# Verifying a Capture or Render change

Tests cannot tell whether a camera eases, a click is seen whole or a Mask stays on its element: a recording can. Verify each Capture or Render change this way once it and its review fixes are done, before committing. Run every command from this checkout (`bun src/cli.js`).

1. Run `bun test tests/browser.test.js` once, and let it finish before recording: both load the CPU, and a loaded machine makes the browser fall behind.
2. For a change to a page's Take, record `examples/showcase.mjs`, a silent tour on an offline Orbit fixture: `bun src/cli.js record examples/showcase.mjs`. Its header lists what the tour shows, and a comment before each beat says what that beat should show. When the tour lacks what the change needs, add a beat to it, or to the fixture, with such a comment, and commit it with the change.
3. For a change to scrolling in an App, record `examples/claude-scroll.mjs` with `--use-running`, after asking the user, since it acts on the Claude they run. For any other change to Apps, record a Take of an App that exercises it, outside this repository, as the skill's Apps section says.
4. Check the Take with `bun src/cli.js frame <take> <seconds>`: the frames around each beat the change touches, the Final's frame metadata in `render.json`, and the Cursor's position. To check the Start and End cards, add them to the Take's Edit as `showcase.mjs`'s header says, and render again. Done when every beat the change touches shows what its comment says.

## Sound of Apps

For a change to the Sound of Apps, also record a real Take of an App that plays Sound after a click, such as Playwright's Chromium started by the Take as an App on a page that plays a tone on click. Let it run a few minutes, then compare where the Final's audio starts against its frames, at the start and at the end.

Start the App through LaunchServices, as the Take does, and never from the shell: macOS never checks a process tap of a process that shares the helper's responsible process, which hides a missing grant.

Whether the speakers stay quiet during the Take needs a person's ears: ask the user to listen while it records.
