# Verifying a Capture or Render change

Tests cannot tell whether a camera eases, a click is seen whole or a Mask stays on its element: a recording can. Verify each Capture or Render change this way once it and its review fixes are done, before committing. Run every command from this checkout (`bun src/cli.js`).

1. Run `bun test tests/browser.test.js` once, and let it finish before recording: both load the CPU, and a loaded machine makes the browser fall behind.
2. Write a short Scenario that exercises the change, as `skills/cuetake/scenarios.md` and `directing.md` say, in a scratch folder outside this repository; it is thrown away once the change is verified. Give it only the beats the change touches, each with what leads into it and what follows when the change is about moving between them, and before each beat a comment saying what it should show; return the change's evidence from `run`. A Take of a page needs no network: import `config` and `prepare` from `examples/showcase.mjs` by absolute path to play on its Orbit fixture, or answer example.com with a fixture of your own as it does. For a Take of Apps, pick the App: prefer one the Take starts and that holds nothing of the user's, such as Playwright's Chromium started as an App (its `.app` from `chromium.executablePath()`, importing `playwright` from this checkout's `node_modules` by absolute path, with its own `--user-data-dir` and an `--app=data:text/html,…` page; Chrome for Testing must not be running), and ask the user before recording an App they run with `--use-running`, since the Take acts on it.
3. Record it into the same scratch folder: `bun src/cli.js record <scenario.mjs> --out <scratch>/<take>`.
4. Check the Take with `bun src/cli.js frame <take> <seconds>`: the frames around each beat, the Final's frame metadata in `render.json`, the Cursor's position, and the evidence `run` returned. To check the Start and End cards, copy `examples/showcase-logo.svg` into the Take as `styles/logo.svg`, add them to its `edit.json`, and render again:

   ```json
   "startCard": { "css": "start-card", "html": "<h1>Orbit</h1><p>A tour of the workspace, recorded with CueTake</p>", "logo": "styles/logo.svg" },
   "endCard": { "css": "end-card", "html": "<h1>Ship with Orbit</h1><code>app.orbit.dev</code><a>Start free</a>", "logo": "styles/logo.svg" }
   ```

   Have a subagent read the frames and report what each beat shows, so the images stay out of your context; give it the Take's path, the seconds to check and each beat's comment.

   Done when every beat shows what its comment says.

## Camera

For a change to the camera, also measure the fixed Takes, the latest of `showcase-dialogs`, `showcase-app-dialogs`, `showcase-tabs` and `showcase` in the user's Home, without recording them. `bun scripts/camera-report.js` prints each one's `camera` report (camera-report.js) as this checkout measures it, writing nothing to the Takes: run it with `--save <scratch>/before.json` before the change, and with `--against <scratch>/before.json` after it, which marks each number that got worse. To see a Final by eye, copy its Take into the scratch folder and `bun src/cli.js render` the copy; the user's Takes are never rendered over. Done when each Final shows what the change is meant to, by eye, and nothing is worse (`outAndIn`, `unseen.read`, `unseen.whole`, `zoomedShare`, `briefShots` and `cutMasks` no higher, `smallestText` no lower), or the user agrees to a number that got worse.

## Sound of Apps

For a change to the Sound of Apps, also record a real Take of an App that plays Sound after a click, such as Playwright's Chromium started by the Take as an App on a page that plays a tone on click. Let it run a few minutes, then compare where the Final's audio starts against its frames, at the start and at the end.

Start the App through LaunchServices, as the Take does, and never from the shell: macOS never checks a process tap of a process that shares the helper's responsible process, which hides a missing grant.

Whether the speakers stay quiet during the Take needs a person's ears: ask the user to listen while it records.
