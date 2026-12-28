---
name: cuetake
description: "Record product demo videos of web pages, macOS Apps and iOS Apps in the Simulator with the CueTake CLI, and make promo Films from real footage, animation, music and cuts: writing and directing Scenarios, login, voice-over Narration and Subtitles, previewing and saving styling (Looks), and writing backgrounds, window chrome, cursors and click effects as shaders or drawing code."
disable-model-invocation: true
---

# CueTake agent operating manual

You direct the story; CueTake captures a browser page, a desktop App on macOS or an iOS App in Xcode's Simulator, and renders the finished Take. When the user wants a promo, trailer, launch video, or anything with animation, music or cuts, make a Film: follow [film.md](film.md), which comes back here to record its footage. Run every command as `scripts/cuetake <command>` from this skill's folder; `scripts/cuetake --help` lists the commands and their flags.

| Read | When |
| --- | --- |
| [film.md](film.md) | making a Film, or animating or cutting footage; it says when to read [film-picture.md](film-picture.md), [film-footage.md](film-footage.md) and [film-sound.md](film-sound.md) |
| [scenarios.md](scenarios.md) and [directing.md](directing.md) | writing a Scenario |
| [rehearsing.md](rehearsing.md) | writing or repairing a Scenario of a web page, or a Take failed |
| [apps.md](apps.md) | the Scenario records a desktop App, or an iOS App in the Simulator |
| [briefing.md](briefing.md) | interviewing the user for a Brief |
| [authentication.md](authentication.md) | the page needs login |
| [narration.md](narration.md) | the demo needs a voice or Subtitles |
| [takes.md](takes.md) | finding a file in a Take, or changing a Take without recording again |
| [styling.md](styling.md) | changing how a Final looks, or the user asks what styles they have |
| [setup.md](setup.md) | Node or `npx` is missing, `doctor` reports a failed check, or the user asks how to install or remove CueTake or where its files live |

## Workflow

1. **Brief.** Agree who the demo is for, where it will be shown, and the Outcomes it proves, in order. Interview the user ([briefing.md](briefing.md)) when the Outcome is unclear, the story proves several Outcomes, the demo is voiced, the user names where it will be shown, or the user asks to be asked first. Otherwise state the Brief in one sentence (Outcomes, audience, length) and go on unless the user corrects it.
2. **Inspect.** Look at the real page with your browser tool, or at the App with `tree <app>` or `tree --simulator <device>`, to know what the story can show.
3. **Set up.** Run `doctor`; on a failed check follow [setup.md](setup.md), where nothing installs without the user's agreement. Run `home` once: it prints the Home, which holds Scenarios, Takes, Looks and Films. Starting the application's dev server is your job, not `doctor`'s.
4. **Rehearse the Scenario into being** ([rehearsing.md](rehearsing.md)), as a `.mjs` file in the Home's `scenarios/` folder, unless the user names another place: `rehearse` holds its page open, and `step` runs one action at a time there and writes each that works into the file. Done when `rehearse` plays the whole file to its end. Write a Scenario of an App from its `tree`. Credentials and copied browser state stay out of it ([authentication.md](authentication.md)). When the page shows a real account's data (emails, names, amounts, keys), mask it with `d.mask` before the first wait or action.
5. **Record** the rehearsed file with `record <scenario.mjs>`. It captures, renders and verifies in the foreground, prints the verification report, and exits non-zero on failure; rehearse again before the next try. It lasts as long as the Scenario plus the Render, so run it in the background when your shell would time out. The Take goes in the Home's `takes/` folder; pass `--out` only when the user names a place.
6. **Read the report.**
   - Each entry in `warnings` names its fix: follow it and record again, or tell the user when it says nothing more can be done.
   - `deadTime` lists spans the Final could fast-forward. Suggest them to the user, as listed ([directing.md](directing.md), Waiting and emphasis).
   - When the Take shows a real account, view a frame with `frame <take> <seconds>` at each moment its data is on screen and confirm the Masks cover it. Close a gap with a fixed Mask in `edit.json` and `render` ([takes.md](takes.md)).
   - Deliver the Final's absolute path, each Loop file's path and size, and any limitations. Verification is technical: it is neither editorial approval nor permission to publish.
7. **Stop: the user watches the Final.** Changes come from their notes. A Take changed before the user saw it may lose what they liked, so what you would change yourself goes to them as suggestions, each with its time in the Final.
   - When the user reports a problem, view the frames around it with `frame` before changing anything.
   - For each note, say which kind of change it is. Camera, fast-forwards, Masks, Sound spans and all styling live in `edit.json` and need only `render` ([takes.md](takes.md)). What happens on the page or App, when it happens, and how the Cursor moves need `record` again.
   - Before recording again, list each change against the note that asked for it.

Without other instructions a Take records a 1440×900 page at 2× and 60 fps, and renders a 3840×2160 Final: the page in a light browser window over a background lit in the page's brand color, with an automatic camera that zooms in on each action and ends wide. For a vertical social feed, name `look: 'vertical'` in the Scenario config ([styling.md](styling.md), Looks).

## Human check

A page behind a Cloudflare check ("Just a moment...", "Verify you are human") is still recorded. Capture stops at the check and opens the page in a window for the user to pass; then it records the Take again from the start in that window, so the check never reaches the Final.

- Run `record` in the background. When it prints that a host holds the page behind a human check, tell the user to pass it in the window that opened and to leave the window alone afterwards.
- The user passes the check, never you.
- If the user closes the window, or the host asks again, `record` fails and names the host: ask the user how to go on.

## Looks from someone else

A Look runs its code during Preview and Render. Before using one you did not write in this conversation, read each file `look list` names for it and tell the user in a sentence what it draws. Ask first if the code sends page pixels anywhere or loads anything remote.
