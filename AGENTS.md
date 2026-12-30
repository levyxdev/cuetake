# CueTake development

CueTake records product demos of web pages and desktop Apps for AI agents, and the footage of promo Films, which the skill builds in HyperFrames (ADR 0024). Use the vocabulary in `GLOSSARY.md`, respect the decisions in `docs/adr/`, and read `skills/cuetake/scenarios.md` before changing the Scenario API.

**CueTake gives an agent abilities; the agent decides what to do with them.** This principle leads the whole project (ADR 0027): the CLI, its messages, the skill and its guides are written for an agent that directs, not for a person who operates.

- An ability is described by what it does, what it is good at, what it costs and where it stops working. Which abilities to combine, in what order, and how the result looks stay open.
- What has worked is offered with its reason, so the agent can tell when it does not apply. "Must", "never" and "only" are for what breaks: a rule of the API, a render that fails, private data shown.
- The user is written for in two places, installing and removing CueTake (`setup.md`). Elsewhere the agent has the user's request and decides from it; a guide names the user only where a person's own hands or consent are needed: a login, a human check, an App of theirs that is running.

- Use Bun for development and keep `bun.lock` in sync. Users run the CLI on Node, so runtime code uses Node APIs only (`node:*` modules, no `Bun.*`).
- Never keep backward compatibility: write each change as if the code had always been that way.
- The CLI is the only interface; the skill drives it. Capture produces the Source and Timeline; Render reads only Source, Timeline, Edit and the Narration (ADRs 0002, 0006).
- Install scripts download nothing. The browser is installed only by `cuetake install-browser`, after the user agrees.
- Keep timing and coordinate spaces explicit: Scenario boxes and the Timeline use CSS pixels; the Source uses device pixels; output dimensions are independent.
- Check git status first. Keep product-specific Scenarios, Takes, Films and Auth profiles outside this repository. `origin` is the public repository, `levyxdev/cuetake`.
- `main` is what users install, since the skill is installed from it, so it changes only in a release, run with `/release` when the user asks. Work lands on `dev`, committed directly or through a branch and a PR against `dev`. Every branch and worktree starts from `origin/dev`; one cut from `main` is reset to `origin/dev` before any work. Once a change is done and verified, commit it without asking. A commit that finishes an issue says `Closes #N`, otherwise `Part of #N`; the issue then swaps its triage label for `on-dev` (`docs/agents/triage-labels.md`).
- Run CueTake from this checkout, `bun src/cli.js <command>`, so a Take records the code as it is here. The skill's `scripts/cuetake` runs the released version unless `CUETAKE_BIN="bun <this checkout>/src/cli.js"` is set.
- While iterating, run only the tests you touch, `bun test <file> -t <name>`; a whole test file takes minutes. Before committing a pipeline or Render change, run `bun test tests/pipeline.test.js` once. For Capture or Render changes, verify by recording a short Scenario you write for the change, as `docs/agents/verifying-takes.md` says.
- To show the user a Final or other video: in a cloud session, send them the file; on their machine, give its path.
- Push each commit on `dev` (or its branch) to `origin` as soon as it is made. Publish packages, create releases, or start a website server only when the user asks.

## Agent skills

### Reference projects

Before improving how Films or demos are made, or when stuck on it, read `docs/references.md`: the open-source projects cloned in `references/`, what each is worth reading for, and the open questions to bring to them.

### Videos of the user's own products

When the user asks here for a Film, demo or sample of one of their products, read `docs/agents/sample-films.md` first: it finds the product, its project's rules and skills, and what was said of it before.

### Issue tracker

Issues and specs live in GitHub Issues for `levyxdev/cuetake`, managed with the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default vocabulary: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
