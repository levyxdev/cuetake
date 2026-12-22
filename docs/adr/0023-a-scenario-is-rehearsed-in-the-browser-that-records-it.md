# A Scenario is rehearsed in the browser that records it

`cuetake rehearse` plays a Scenario without recording, in the browser, viewport and login `record` uses, and holds the page open afterwards, at the end of `run` or where it failed. `cuetake step` runs one step on that page and, when it worked, writes it into the Scenario. A Scenario is recorded once a Rehearsal has played all of it from the start page.

Before this, the agent looked at the page in a browser of its own, wrote the whole Scenario from what it remembered, and ran it for the first time in `record`. Of 137 Takes on one Mac, 23 failed: 13 of those on an element that was missing, ambiguous or out of view, and one Scenario failed five times running on the same scroll. The other browser had another login, viewport and page state, a failure said nothing about what the page showed, and each try started again from the first second.

- **A process holds the page.** The CLI runs one command at a time, so a process of its own keeps the browser between commands, answers on the loopback interface with a token only the user can read, and closes after 30 minutes without a command, or when the Scenario is recorded.
- **The Scenario file is the only script.** Steps are Director code, run in the file's own module scope and written into it as they ran. There is no second format to translate, and pacing, shots and Lines go into the same file.
- **Elements are named by ref, and written as locators.** The tree gives each element a ref. CueTake turns it into the locator Playwright finds best and refuses one that matches more than that element, so what the Scenario holds is what ran.
- **The Director is the real one, only faster.** It moves, checks and scrolls with the same code, so a covered button or a scroll that moves nothing fails in a Rehearsal too. It never waits for the camera, and it cuts long Holds.

## Considered options

- **An agent's own browser tool, with a checklist.** Rejected: this is what failed. The path must be walked where it will be recorded.
- **`playwright-cli` or another recorder of steps.** Rejected: it opens a browser of its own, without CueTake's viewport, Auth profiles, human check or Director, and writes Playwright calls that the Director would then have to repeat.
- **Record while the agent explores, and cut the failures out.** Rejected: an agent thinks for seconds between actions, and a page moves on meanwhile, so the cuts would show.
- **Skip a failing step in `record` and go on.** Rejected: every later step then acts on a page the story never reached.

## Consequences

- The actions happen for real in each Rehearsal and again in the Take. The skill has the agent agree with the user on those that send, pay or delete.
- A page that behaves differently on each visit, or a service that is slow that day, can still fail a Take that was rehearsed.
- Apps are not rehearsed: the Director moves the real pointer there, so the Mac could not be used between steps. `cuetake tree` lists an App's elements.
- A Take that fails keeps a screenshot and the tree of its last page.
