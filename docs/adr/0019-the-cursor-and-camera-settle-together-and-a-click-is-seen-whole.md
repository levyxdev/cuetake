# The Cursor and the camera settle together, and a click is seen whole

The camera headed for a click `lead` (0.6 s) before the press, but its springs take about 0.9 s to settle, so the press landed while the camera was still moving: in `examples/showcase-tabs.mjs` it had reached 91–92% of its zoom, moving 300–360 CSS px a second, and the Cursor had landed about 0.2 s before under a blurred frame. What the click brought then cut the press short: a new Tab began to fade in 32 ms after the release, a popup 37 ms after, under the Cursor's spring back and its spark, and a page change in the same Tab sent the camera back wide before it had zoomed in (#139). A viewer could hardly see the click itself.

So, for each click and drag the camera follows, on pages and in Takes of Apps:

- **The Cursor and the camera set off together and come to rest together.** The camera heads for the action as the Cursor sets off for it, which the Timeline notes as the click's or drag's `setOff`. Before it sets off, the Director asks Render's own camera code whether the camera moves for the action, with the Timeline so far. If it does, the Cursor's glide takes as long as the camera takes to come to rest. If the camera already frames it, the glide is a person's, as before. Then come the usual short pause and the press.
- **A click is seen whole.** From the press until the Cursor has sprung back from it, 0.3 s after the release, nothing takes the camera from it: a target that would head in `lead` before it, as something an App focused just after the click, heads in only then. The next action sets off only then. A new Tab and a popup coming in or going show only then; a page change in the same Tab shows as the page makes it, and the camera leaves for it only then. A scroll after the click, or the Final heading back wide, waits for it too.

`lead` stays for every target the Cursor does not glide to: a `d.focus` shot, typing into a field that already has focus, a key. A click that changes the page is seen zoomed by default, as a click that opens a Tab already was (#122); the skill tells the agent to pass `focus: false` for a navigation that does not matter, such as a sidebar link.

## Considered options

- **Head in earlier, with a larger `lead`.** At 0.9–1.0 s the camera is at rest by the press. Rejected: the camera, set off by a fixed time before the press, still had nothing to do with when the Cursor set off, so their moves still did not match.
- **The camera first, then the Cursor.** The camera zooms in and comes to rest, then the Cursor glides in, often from outside the view. The user watched a trial Final and chose the two together: it is tighter, and the eye follows the Cursor while the camera closes in.
- **The Cursor at its own pace, then waiting on the target.** Rejected: the Cursor hovers 0.2–0.5 s on the button for no reason the viewer sees.
- **Keep a click that changes the page wide.** Clean, but the click is small. That was how a click that opened a Tab looked before #122, which the user found too small to follow.
- **Leave as a navigation starts, so a page changes only in the wide shot (#85).** Rejected: the click's spring back and spark played as the camera eased out, and a same-document route changed the page under the zoom anyway, since it is instant.

## Consequences

- A fast page can replace the old one under the zoom for an instant before the camera eases out.
- The Cursor's pace is fixed at Capture, but the camera's comes from the Edit. Changing `camera.response` later leaves the two coming to rest at different moments until the Take is recorded again. ADR 0020 then made each camera move as quick as its size asks, so a short one no longer slows the Cursor.
- Each click takes about 0.15 s longer, a glide the camera moves for takes up to about 0.9 s at the default `response` (as long as the move's size asks, ADR 0020), and the Take waits a little longer after a page change. A Take recorded before keeps its pace until it is recorded again.
- Capture places the hand's next glide without the camera targets still to come. It lays out the Final with the chrome's height as the render page measures it before Capture starts, so the agent's drawing code runs only there. A target added later can still move the camera in the Final, and the Cursor then comes to rest before it.
