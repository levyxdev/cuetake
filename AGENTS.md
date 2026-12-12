# CueTake development

CueTake records product demos of web pages and desktop Apps for AI agents. Use the vocabulary in `GLOSSARY.md`, respect the decisions in `docs/adr/`, and read `skills/cuetake/scenarios.md` before changing the Scenario API.

- Use Bun for development and keep `bun.lock` in sync. Users run the CLI on Node, so runtime code uses Node APIs only (`node:*` modules, no `Bun.*`).
- Never keep backward compatibility: write each change as if the code had always been that way.
- The CLI is the only interface; the skill drives it. Capture produces the Source and Timeline; Render reads only Source, Timeline, Edit and the Narration (ADRs 0002, 0006).
- Install scripts download nothing. The browser is installed only by `cuetake install-browser`, after the user agrees.
- Keep timing and coordinate spaces explicit: Scenario boxes and the Timeline use CSS pixels; the Source uses device pixels; output dimensions are independent.
- Check git status first. Keep product-specific Scenarios, Takes and Auth profiles outside this repository. `origin` is the public repository, `levyxdev/cuetake`.
- `main` is what users install, since the skill is installed from it, so it changes only in a release, run with `/release` when the user asks. Work lands on `dev`, committed directly or through a branch and a PR against `dev`. A commit that finishes an issue says `Closes #N`, otherwise `Part of #N`; the issue then swaps its triage label for `on-dev` (`docs/agents/triage-labels.md`).
- Run `bun test tests/pipeline.test.js` for pipeline and Render changes. For Capture or Render changes, after review fixes run `bun test tests/browser.test.js` once and, when it has finished (both load the CPU), record the `examples/showcase-*.mjs` whose header covers what changed: each replays a few beats of `examples/showcase.mjs`, a silent tour on an offline Orbit fixture, and its header names the beats to check. When none covers the change, write one that does and commit it with the change: a new `examples/showcase-<topic>.mjs` borrowing `showcase.mjs`'s `config` and `prepare` as the others do, taking its beats from `showcase.mjs` or adding to the fixture what the change needs, its header naming the beats to check. Check the frames around each beat its header names, the Final's frame metadata and the cursor position; for the cards, add them to its Edit as `showcase.mjs`'s header says. For a change to the Sound of Apps, also record a real Take of an App that plays Sound after a click, such as Playwright's Chromium started by the Take as an App on a page that plays a tone on click; once it runs a few minutes, compare where the Final's audio starts against its frames, at the start and at the end. Start the App through LaunchServices, as the Take does, never from the shell: a process tap of a process sharing the helper's responsible process is never checked, which hides a missing grant. Whether the speakers stay quiet is checked by ear.
- To show the user a Final or other video: in a cloud session, send them the file; on their machine, give its path.
- Push each commit on `dev` (or its branch) to `origin` as soon as it is made. Publish packages, create releases, or start a website server only when requested.

## Agent skills

### Issue tracker

Issues and specs live in GitHub Issues for `levyxdev/cuetake`, managed with the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default vocabulary: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
