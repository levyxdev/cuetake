# CueTake

[![skills.sh](https://skills.sh/b/levyxdev/cuetake)](https://skills.sh/levyxdev/cuetake) [![npm](https://img.shields.io/npm/v/cuetake)](https://www.npmjs.com/package/cuetake)

**Script the flow. Keep the take.**

Built entirely for AI agents, CueTake turns browser interactions into sharp product demo videos with a precise cursor and continuous camera moves. Give an agent a scenario, then capture, render, and verify the result locally.

https://github.com/user-attachments/assets/a4a56ac4-2ef4-476c-b9d7-de8142f98984

- Retina tab capture at 30 or 60 fps and a 2× pixel scale, headless by default.
- An automatic camera in the style of Screen Studio: it arrives just before each click, field and drag, follows the cursor on a spring, and ends on the wide shot.
- The page framed in a browser or macOS window over fluted glass lit in the product's brand color, at any output size; backgrounds, chrome, cursors and click effects are shaders or drawing code the agent can write.
- A Rehearsal before every Take: the agent walks the flow step by step in the browser that will record it, and each step that works becomes the script.
- A Cursor drawn at Render time in the shape the page asks for, pressing on each click, so a Take can be restyled without recording again.
- Keyboard shortcuts shown as keycaps, so a demo of a command palette or an editor teaches the keys it presses.
- Styling chosen in conversation: a Preview draws candidate Looks side by side in about a second, and a Look can be saved for later Takes.
- Rendering in Chromium with WebGL and WebCodecs: no FFmpeg, 4K60 by default. Only a Film needs FFmpeg and HyperFrames.
- A separate folder for every Take: Source, Timeline, Edit, Final MP4, and verification.
- Films that promote a product, not only demos: the agent mixes the product's own page as code with real footage recorded as Plates, where `d.mark` tells where an element is to the pixel and the frame, animates them, and cuts on the beat in [HyperFrames](https://hyperframes.heygen.com). `cuetake film` finds music whose license allows it, measures how it suits the story, finds the beat, shapes the music to the story, mixes it with the voice and the effects at the loudness of social media, and lays the Film out in sheets and strips, so an agent that cannot watch it can still check it.
- A Loop beside the Final when asked: a short, muted GIF for a README or MP4 for a page, whose end meets its start.

## For AI agents

If a user hands you this repository to set up CueTake:

1. Install the skill with `npx skills add levyxdev/cuetake`. In Claude Code you can instead run `/plugin marketplace add levyxdev/cuetake`, then `/plugin install cuetake`. The skill loads only when you call it, with `/cuetake` in Claude Code, `$cuetake` in Codex or `@cuetake` in ChatGPT, so it stays out of sessions that do not record demos.
2. The skill's `scripts/cuetake` runs the pinned [`cuetake`](https://www.npmjs.com/package/cuetake) package with `npx`, so nothing else needs installing besides Node. To run a source checkout instead, export `CUETAKE_BIN="node /absolute/path/to/cuetake/src/cli.js"`.
3. Follow the skill's [setup guide](skills/cuetake/setup.md): run `scripts/cuetake doctor`, and install Node or the browser only after the user agrees to the option they pick.
4. [Rehearse](skills/cuetake/rehearsing.md) a Scenario of the user's product step by step in the browser that will record it, with the [scenario API](skills/cuetake/scenarios.md), then record it and read the verification report it prints.

## Run from source

Requirements: Bun for development (users run the CLI on Node 20.10+) and the Chromium build CueTake's Playwright drives. Verified on macOS, headless and headed.

```sh
bun install --frozen-lockfile
bun run doctor
# Only if doctor reports Chromium missing (about 150 MB):
bun src/cli.js install-browser

bun src/cli.js record examples/showcase.mjs --out ./recordings/first-take
```

The example opens `https://example.com` only for a stable HTTPS origin, then answers each of its pages with Orbit, a made-up SaaS, so it works without a network or a local application server. In about 45 seconds it does one task there as a user would: it creates a project in a dialog, adds tasks, gets an AI estimate, drags a task to In progress, and renames the workspace in Settings. Its header comment says what the camera should do in each beat. For your own product, write a scenario using the [scenario API](skills/cuetake/scenarios.md).

Playwright is a local package dependency. Browser binaries use Playwright's normal OS cache. CueTake does not install global packages or start your application server.

## Commands

```sh
bun src/cli.js doctor
bun src/cli.js install-browser
bun src/cli.js uninstall --dry-run
bun src/cli.js rehearse ./my-scenario.mjs
bun src/cli.js step ./my-scenario.mjs "await d.click(ref('e12'))"
bun src/cli.js record ./my-scenario.mjs --out ./recordings/my-take [--headed]
bun src/cli.js render ./recordings/my-take
bun src/cli.js verify ./recordings/my-take
bun src/cli.js frame ./recordings/my-take 2.5
bun src/cli.js login product-demo https://your-app.example/login
```

`rehearse` plays a scenario without recording and holds its page open; `step` tries one action there and writes it into the scenario when it works ([ADR 0023](docs/adr/0023-a-scenario-is-rehearsed-in-the-browser-that-records-it.md)). `record` completes capture → render → verification and refuses an existing output folder. `render` uses the saved Source, Timeline and Edit; it replaces the final video only after encoding succeeds. Copy a Take folder to keep several edits.

A successful command is a technical check, not an editorial approval. Watch the result before publishing.

## How it works

Playwright drives an isolated Chromium tab. A recorder page of its own captures that tab at device-pixel resolution using `getDisplayMedia`, so the capture outlives navigations and reloads; WebCodecs encodes the source as it records, in hardware H.264 or HEVC where the machine has an encoder for its size and in VP9 where not ([ADR 0016](docs/adr/0016-a-tabs-source-is-encoded-by-what-the-machine-offers.md)). A probe in every document and frame of the page records the pointer path, clicks, drags, typing and shortcuts into the Timeline. Render then composes the camera path in a headless Chromium page with WebGL and encodes H.264 with WebCodecs; see [ADR 0001](docs/adr/0001-render-in-browser-with-webgl-and-webcodecs.md).

Source capture is variable frame rate. Static scenes may drop to approximately one captured frame per second, and busy scenes can drop frames. A 60 fps output does not imply 60 unique source frames every second. Each take keeps the source's frames, the frames its encoder dropped, and the output metadata. No motion interpolation is used. Without a GPU, Chromium rasterizes and encodes on the CPU, so a busy page at resolution scale 2 can get only a few frames per second: `record` then defaults to scale 1, and `verify` warns when the page got too few animation frames during Capture.

## Current scope

The supported workflow is a browser demo, including SPA interactions, full page navigations, form posts that redirect, and reloads: the Source and the Timeline run on through each, and the Timeline notes each page load. The built-in browser chrome's address bar follows the page to each host it navigates to. A page the demo opens in a new tab or popup is recorded as its own Tab and shown in the Final. On macOS a Take can record one or several desktop Apps instead of a page ([Apps](skills/cuetake/apps.md)), or an iOS App in Xcode's Simulator. Each page's or App's Sound is recorded, and the Final plays it only where the Scenario unmutes it ([Sound](skills/cuetake/scenarios.md#sound)); a Narration voiced by a separate speech tool is mixed in at Render, with Subtitles ([narration](skills/cuetake/narration.md)). Input inside iframes, cross-origin and nested ones included, is followed like input on the page; an iframe that is rotated, skewed or 3D-transformed is placed as if it were only scaled, and verification warns. Headless Chromium renders the generic `monospace` family as Courier rather than Menlo; record with `--headed` when a page relies on it. Browser automation and captured data stay local; the visited website still receives normal browser requests.

The bundled [agent skill](skills/cuetake/SKILL.md) teaches planning and operation; site-specific scenarios stay in your application project. See [distribution](docs/distribution.md) and [login](skills/cuetake/authentication.md).

## Development

```sh
bun test tests/pipeline.test.js
# With Playwright Chromium installed:
bun test tests/browser.test.js
```

`pipeline.test.js` covers configuration and camera math; `browser.test.js` covers the probe, Auth profiles, and Render geometry, the Cursor's shape, press and fade, and sparks at a 2× capture scale. No build step is required. Do not commit recordings, browser profiles, credentials, or product-specific scenarios into this generic tool repository.
