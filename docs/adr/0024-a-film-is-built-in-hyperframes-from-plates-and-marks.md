# A Film is built in HyperFrames from Plates and Marks

CueTake records one continuous operation. Shown on social media, that is accurate and flat: it has no hook, no animation, no music and no cuts. A promo Film needs all four, so the skill now makes Films (`skills/cuetake/film.md`), and splits the work in two. CueTake records the real footage as Plates and tells where things are in them (`d.mark`, `src/marks.js`). HyperFrames draws the animation and cuts it together; its sound is made by the CLI (ADR 0025).

What CueTake adds to a Film is precision. It drives the page, so it knows which pixel an element is on in which frame, and a cut-out can leave a real button from exactly there. A Mark is noted in Source seconds and CSS pixels like everything else in the Timeline, and the verification report moves it through the time map, the window and the camera, so it holds for a Final with any Look.

The flow was tried on a real game first: a 27-second vertical Film from five Plates of a WebGL puzzle, with its characters stepping out of the footage. That Film decided what went into CueTake: the plate Looks, Marks, clicks on a point, and drags that stop on their way.

## Considered options

- **An editor and animation engine of CueTake's own.** Rejected: timelines of many clips, seekable animation, audio mixing and checks are HyperFrames' whole work, under Apache-2.0. Render stays what composes one Take (ADR 0002).
- **HyperFrames as a dependency.** Rejected: it needs a newer Node and FFmpeg, which a demo does not. The agent runs it with `npx`, at a version the Film names, and installs what is missing only after the user agrees.
- **A command that assembles a Film.** Rejected: each Film is its own code. A command would fix one shape for all of them, and the agent writes the composition anyway.
- **Redrawing the product's interface as animation**, as many promo tools do. Rejected: the viewer should see the real product, and a redrawn one goes stale and can show what the product does not do. ADR 0027 leaves this to the agent.

## Consequences

- Recording a demo works as before, without HyperFrames or FFmpeg.
- A shot is a Scenario of its own, so one can be recorded again without touching the others.
- The picture reaches the Source a few frames after the page draws it, so a Mark is exact only for something that holds still.
- HyperFrames changes on its own schedule. The skill teaches only what every Film needs and points to `hyperframes docs` for the rest.
