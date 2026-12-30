---
name: cuetake
description: "Record product demo videos of web pages, macOS Apps and iOS Apps in the Simulator with the CueTake CLI, and make promo Films from real footage, the product's own page, animation, music and cuts: writing and directing Scenarios, login, voice-over Narration and Subtitles, previewing and saving styling (Looks), and writing backgrounds, window chrome, cursors and click effects as shaders or drawing code."
disable-model-invocation: true
---

# CueTake

CueTake gives you abilities: it plays a Scenario on a web page, a macOS App or an iOS App like a person, records it to the pixel, renders it with a camera, a Cursor and styling, and shapes sound for a Film. What to show, what to combine and how it should look are yours to decide from what the user asked for. These guides tell what each ability does, where it stops, and what has worked before and why; take what serves this video.

Run every command as `scripts/cuetake <command>` from this skill's folder; `scripts/cuetake --help` lists them with their flags.

| Ability | Guide |
| --- | --- |
| A demo: one continuous recording, with an automatic camera | below, then [scenarios.md](scenarios.md) for the calls and [directing.md](directing.md) for story, pacing and camera |
| A Film: a promo, trailer or launch video, with animation, music or cuts | [film.md](film.md), which leads to [film-footage.md](film-footage.md), [film-picture.md](film-picture.md) and [film-sound.md](film-sound.md) |
| Try a Scenario step by step on a live page, or repair one that failed | [rehearsing.md](rehearsing.md) |
| Record a macOS App, or an iOS App in the Simulator | [apps.md](apps.md) |
| Start signed in | [authentication.md](authentication.md) |
| A voice, and Subtitles | [narration.md](narration.md) |
| Change a Take without recording again; make a Loop for a README | [takes.md](takes.md) |
| Style the window, background, Cursor, titles and cards, and save it as a Look | [styling.md](styling.md), and [styling-code.md](styling-code.md) to write your own |
| Install, repair or remove CueTake | [setup.md](setup.md) |

## From a request to a demo

1. **Know the page.** Look at it with your browser tool, or at an App with `tree <app>` or `tree --simulator <device>`, and settle what the viewer should come away with.
2. **`doctor`** tells whether this machine can record; [setup.md](setup.md) has the fix for a failed check. `home` prints the Home, which holds Scenarios, Takes, Looks and Films. The application's dev server is yours to start.
3. **Write the Scenario** in the Home's `scenarios/`. For a page, `rehearse` holds it open and `step` tries one action at a time and writes down each that works, in the same browser that will record: a path found in another browser may meet another login, language or layout.
4. **`record <scenario.mjs>`** captures, renders and verifies, and prints the report. It takes as long as the Scenario plus the Render, so run it in the background when your shell would time out.
5. **Look at what you made.** `frame <take> <seconds>` shows any moment. In the report, each of `warnings` names its fix, and `deadTime` lists the waits a fast-forward could shorten. Camera, fast-forwards, Masks, Sound and styling live in `edit.json` and need only `render`; what happens on the page, and how the Cursor moves, needs `record` again.

Without other instructions a Take records a 1440×900 page at 2× and 60 fps, and renders a 3840×2160 Final: the page in a light browser window over a background lit in the page's brand color, with an automatic camera that zooms in on each action and ends wide. `look: 'vertical'` in the config makes one for a phone's feed.

Hand over the Final's absolute path and what it does not show or could not be checked.

## What a recording can give away or set off

- **Actions are real**, in a Rehearsal and in a Take: a message is sent, a payment is made. Where one would leave a mark on the world that was not asked for, use a test account or answer the request in `prepare`.
- **A real account's data shows** (emails, names, amounts, keys) until `d.mask` covers it, from before the first wait or action. `frame` shows whether it does. Credentials and copied browser state stay out of a Scenario ([authentication.md](authentication.md)).
- **A Look from someone else runs its code** in Preview and Render. `look list` names its files: read them first, for anything that sends page pixels away or loads something remote.
- **A Cloudflare check** ("Just a moment...", "Verify you are human") is for a person to pass. Capture stops at it, opens the page in a window and prints which host holds it: tell the user, and once they have passed it the Take starts again from the beginning in that window, without the check. When they close the window, or the host asks again, `record` fails and names the host.
