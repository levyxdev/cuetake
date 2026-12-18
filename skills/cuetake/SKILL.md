---
name: cuetake
description: "Record product demo videos of web pages and macOS Apps with the CueTake CLI: writing and directing Scenarios, login, voice-over Narration and Subtitles, previewing and saving styling (Looks), and writing backgrounds, window chrome, cursors and click effects as shaders or drawing code."
disable-model-invocation: true
---

# CueTake agent operating manual

CueTake is a local execution engine for AI agents. You direct the story; CueTake captures the browser, or a desktop App on macOS, and renders the finished take. Run every command through `scripts/cuetake` in this skill's folder; it launches the pinned CueTake version with `npx`. Read [scenarios.md](scenarios.md) and [directing.md](directing.md) when writing a scenario, [takes.md](takes.md) when finding a file in a recorded Take or changing one, [narration.md](narration.md) when a demo needs a voice or subtitles, [styling.md](styling.md) when changing how a Final looks, [authentication.md](authentication.md) when a page needs login, and [setup.md](setup.md) when Node or `npx` is missing, `doctor` reports a failed check, the user asks how to install CueTake or where its files live, or wants it removed.

## Workflow

1. Agree a Brief: who the demo is for, where it will be shown, and the Outcomes it proves, in order. Interview the user for it with [briefing.md](briefing.md) when the Outcome is unclear, the story proves more than one Outcome, the demo is voiced, the user names where it will be shown, or the user asks to be asked first. Otherwise infer it from the request and state it in one sentence (Outcomes, audience, length) before writing the Scenario, then go on unless the user corrects it. Inspect the actual page with the available browser tool, or the App with `cuetake tree` ([scenarios.md](scenarios.md), Apps); use real locators and measured coordinates.
2. Run `doctor`. If it fails, follow [setup.md](setup.md): nothing installs without the user's agreement. This does not start the application's dev server.
3. Run `home` once: it prints the Home, where this skill keeps Scenarios, Takes and Looks. Write a trusted `.mjs` scenario in its `scenarios/` folder, unless the user names another place. `prepare(page)` loads examples/assets before capture. `run(d)` performs the demo, paced and framed as [directing.md](directing.md) describes, and returns evidence of the demonstrated changes. Never embed credentials or copied browser state in a scenario. When the page shows a real account's data (emails, names, amounts, keys), mask it with `d.mask` before the Director first waits ([scenarios.md](scenarios.md), Masks).
4. Run `record` with the scenario path. It makes the Take in the Home's `takes/` folder; pass `--out <new-take-directory>` only when the user names a place. It captures, renders and verifies in the foreground, then prints the verification report; a failure exits non-zero. Capture lasts as long as the scenario and Render adds its own time, so run it in the background when your shell would time out.
5. Read the verification report and the application evidence. A `warnings` entry means the browser or its encoder fell behind during Capture and the page in the Final jumps, that the browser sent frames sized unlike the Source, a CueTake bug to report, that input inside an iframe could not be placed exactly, that a Mask found no element or passage, or that a span of Sound is nearly silent or louder or quieter than the Lines; follow its fix and record again, or tell the user when it says nothing more can be done. When the Take shows a real account, view a frame with `frame <take> <seconds>` at each moment its data is on screen and confirm the Masks cover it; add a fixed Mask to `edit.json` and render again rather than recording again ([takes.md](takes.md)). The report's `deadTime` lists every span the Final could fast-forward, found from the Timeline and the Edit ([directing.md](directing.md), Waiting and emphasis): suggest those spans to the user, as listed. Deliver the absolute final path, and each Loop file's path and size when the Take has a Loop ([takes.md](takes.md)), and relevant limitations. Technical verification is not editorial approval or authorization to publish.
6. Stop there: the user watches the Final, and changes come from their notes. Each round costs a Capture and a Render, and a Take changed before the user saw it may lose what they liked. What you would change yourself, such as the report's Dead time or a camera that frames the wrong thing, goes to the user as suggestions, each with its time in the Final, not into the Take. When the user reports a problem, view the frames around it with `frame` before changing anything. For each note, say which kind of change it is: camera, fast-forward, Masks, Sound spans and styling, the Cursor's looks included, change `edit.json` and need only `render` ([takes.md](takes.md)); only what happens on the page or App, when it happens, or how the cursor moves needs `record` again. Before recording again, list each change against the note that asked for it.

Cursor, click effect, click sound, camera and output all live in the Edit, so restyling never requires recording again ([takes.md](takes.md)). How the cursor moves is decided at Capture: when the user finds it too fast, too slow or wants it to feel different, change `director.speed` or `director.seed` in the Scenario config and record again ([scenarios.md](scenarios.md)).

Defaults: CSS viewport 1440×900 unless a Look names another (a Take of Apps records a Look's viewport as its Desktop, in points, else the screen's usable area, or the window of an App that cannot fill either), 2× capture resolution, 60 fps target, and a 3840×2160 Final (where `doctor` finds Chromium drawing without a GPU, any output the Scenario does not name comes down to 1080 pixels on its short side, such as 1920×1080, which `record` reports under `output`) with the page in a light browser window over fluted glass lit in the page's brand color, a soft shadow, a 24 px white arrow that takes the shape the page asks for and presses on each click, keycaps at the top right for each Shortcut, white over a light page and dark over a dark one, no Title, and an automatic camera that zooms in on each action and ends wide, with no Start card before it or End card after it. For a vertical feed, `look: 'vertical'` in the Scenario config makes a 1800×3900 Final instead, full screen on a phone, or `look: 'vertical-3x4'` a 2160×2880 one the feed shows whole: the page, or an App's Desktop, captured at 1280×960, the Scenario's `title` above the window, Subtitles and keycaps below it ([styling.md](styling.md)).

## Styling with the user

The user never edits files or runs these commands; they say what they want and you translate it.

1. Turn their words ("calmer", "match our brand", "a bolder title") into two to four candidate Looks. Write each as a small JSON file outside the take, holding only the fields it changes plus a `name` label, for example `{ "name": "dark", "frame": { "chrome": { "draw": "browser-dark" }, "padding": 0.05 } }`, with any shader or drawing code beside it ([styling.md](styling.md)). A saved Look name works too.
2. Run `preview <take> --look <file-or-name>...` and show the user `preview.png`. It puts the current Edit, labeled `current`, beside each candidate, composed by the same compositor as the Final, in seconds. By default it shows the last moment with the camera wide, so the frame is visible; add `--at <seconds>` (seconds of the Final) to see the real Final moment with camera, cursor and click effect.
3. Ask them to pick or comment, then adjust and preview again. Do not render between iterations.
4. When they are happy, run `look apply <file-or-name> <take>` (or edit `edit.json`), then `render`.
5. Ask once whether to save the styling as a Look and what to call it, then run `look save <name> <take>`. It saves in the Home: a project's, which can be committed with the project, when this skill is installed in one; add `--global` only when they want it in every project, which saves it in the user Home. If the name exists, ask before passing `--replace`. Tell them how to reuse it: next time they can just ask for a recording "with <name>", and you name it as the Scenario config's `look`.

When the user asks what styles they have, run `look list`: it shows each Look's scope, a one-line summary and the code files it runs, and marks a Look hidden by one with the same name: a project Look hides a user Look, and both hide the Looks that come with CueTake, such as `vertical` and `vertical-3x4` for a vertical Final for social, which `look rm` refuses to remove. A Look holds all styling (frame, cursor, click effect, click sound, output, camera settings) with the files it names, and, saved from a Take of a page, the viewport it was captured at, so a page recorded with it is laid out the same ([styling.md](styling.md)); never camera targets, Masks, the address bar's url and its changes, the Title's words, each card's words and logo, or the frame rate, which belong to one take. With a Look, from the Scenario's `look` or `record --look`, fields the Scenario config names still win.

A Look you did not write in this conversation, such as one shared with the user, runs its code during Preview and Render. Read each file `look list` names, tell the user in a sentence what it draws, and ask before using it if the code sends page pixels anywhere or loads anything remote.

## Division of responsibility

- Skill: story, pacing, discovery, authorization boundaries, quality judgment, and tool usage.
- Scenario: site-specific selectors, actions and assertions. Store it in the Home's `scenarios/` folder.
- CLI: recording, cursor/click effects, camera math, auth-state loading, output files and verification. Do not duplicate the engine under skill scripts.

## Login

Reuse a named auth profile when the user has authorized that account for the demo. If missing or expired, run `login <profile> <login-url>` in the background; no capture runs in that window. Ask the user to complete password/SSO/2FA and then close the window; the command saves the profile when the window closes. Pass `--auth-profile <profile>` to `record`.

`prepare` must verify an authenticated page anchor before capture. If redirected to sign-in, stop and refresh the profile instead of recording login. Do not read the user's normal Chrome profile, print tokens, or put auth files into output/source control. A stored file proves only that state exists; the application decides whether the session is still valid.

## Human check

A page behind a Cloudflare check ("Just a moment...", "Verify you are human") is recorded, never left out of the demo for it. Capture notices the check, before or while it records, stops, and opens the page in a browser window for the user to pass it; once the page lets them through, it records the Take again from the start in that window, which shows while it records, so nothing of the check reaches the Final. `record` then reports the hosts under `checked`. Run `record` in the background, and when it prints that a host holds the page behind a human check, tell the user to pass it in the window that opened and not to touch the window afterwards. Never pass the check yourself. If the user closes the window, or the host asks again after it was passed, `record` fails, naming the host; ask the user how to go on.

## Commands

`<skill>` is this skill's folder.

```sh
<skill>/scripts/cuetake doctor
<skill>/scripts/cuetake install-browser
<skill>/scripts/cuetake home
<skill>/scripts/cuetake uninstall [--auth] [--looks] [--takes] [--scenarios] [--dry-run]
<skill>/scripts/cuetake record <scenario.mjs> [--out <new-take-directory>] [--auth-profile product-demo] [--look brand] [--narration narration.json] [--headed] [--use-running]
<skill>/scripts/cuetake tree <app>
<skill>/scripts/cuetake narrate import <take-directory> narration.json
<skill>/scripts/cuetake preview <take-directory> [--look brand --look ./ocean.json] [--at 2.5]
<skill>/scripts/cuetake render <take-directory>
<skill>/scripts/cuetake verify <take-directory>
<skill>/scripts/cuetake frame <take-directory> 2.5
<skill>/scripts/cuetake login product-demo https://your-app.example/login
<skill>/scripts/cuetake look list
<skill>/scripts/cuetake look save brand <take-directory> [--global] [--replace]
<skill>/scripts/cuetake look apply brand <take-directory>
<skill>/scripts/cuetake look rm brand [--global]
<skill>/scripts/cuetake styles
```
