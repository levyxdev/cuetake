# Masks are built-in effects, drawn with the page in its own CSS pixels

A Mask hides private data or points the viewer at the change being shown, so it has to stay on its element whatever the camera, the Tabs and the motion blur do. It sits in the page's own CSS pixels under the camera, and a Mask the Scenario names follows its element's box as Capture recorded it in the Timeline. Blur and cover are drawn as part of the page itself: where they sit, the page shader puts a blurred or solid picture in place of the page. A highlight, which marks a few words as a selection a hand just made, is drawn by the page shader too, over blur and cover: it multiplies or screens the page by its color, so the text under it keeps its color. Spotlights are drawn after the last window, every one showing in a single pass: the windows, their chrome and the Background dim together, and each spotlight lights its own region, so two showing at once do not dim each other. The four effects are built in, and Render refuses a Mask it cannot draw. This amends ADR 0005, under which everything drawn besides the page is agent-written and unvalidated: a Mask is drawn by CueTake and validated.

## Considered options

- **Agent-written mask shaders, like the Background (ADR 0005).** Rejected: a weak blur or a shader that draws nothing would show what the Mask hides, and only a Final someone watches would reveal it. A Mask's job is to hide something, so CueTake keeps it to effects that are known to hide, and enforces a minimum blur.
- **Masks in output pixels, drawn over the Final.** Rejected: they would slide off their element whenever the camera zooms or pans, and could not follow an element as the page scrolls.
- **Drawing blur and cover as a layer over the page.** Rejected: while a Tab fades in or a popup window animates, the page under the layer is partly transparent, so the private page would show through a partly transparent mask.

## Consequences

- Blur and cover cover a little more while their element moves: every box it had from 0.2 s before each moment to 0.25 s after. Tab capture shows a change tens of milliseconds after the page makes it, so the Source can still show the element where it was after its box has moved; and Capture finds an element the page replaced elsewhere only when the Director next matches its locator, ten times a second. A spotlight and a highlight follow only the current box, so a band does not smear while the page scrolls.
- A highlight is part of the page: it touches only the page, never the window chrome or the Background, and fades with its Tab. Drawn over blur and cover, it tints what they hide without showing it. It shares the page pass's boxes with them; past that budget, boxes are merged with blur and cover first, so a merged box hides more widely rather than tints what should be hidden.
- A blur or cover the Scenario makes before the Director first waits or acts covers the Take from its first frame.
