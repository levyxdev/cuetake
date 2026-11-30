# A Look sizes the viewport before Capture

How large the page shows in a Final depends on the viewport it was captured at: the window is fitted inside the frame's padding by the viewport's proportions, and the viewport's width decides the page's layout and how large its text is. The Source cannot be reshaped after Capture, so a vertical Final cannot reuse the 16:9 one's 1440×900 viewport. A Look therefore names the viewport, width and height in CSS pixels, and `record --look` captures at it; the padding stays the least margin around the window. Without `--look`, the default styling's 1440×900 applies. A Scenario that names its own `viewport` keeps it. A Take of Apps is the exception: its Desktop is the display's whole usable area, the screen without the menu bar and the Dock, since an App is shown as it runs full screen, and the window is fitted into the Final by those proportions. When a Take records one App whose first window cannot grow to fill that area, such as a fixed-size window, the Desktop shrinks to that window, so the Final frames it instead of a corner of the screen. A Take of several Apps keeps the whole area: the Scenario arranges their windows and the camera moves between them.

## Considered options

- **The Look names a page width, and `record` derives the height that fills the padded space exactly.** Rejected: the user chooses the window's proportions, 16:10 for a desktop page and 4:3 for a vertical Final, rather than the margins around it.
- **The Scenario author picks the viewport for each Look.** Rejected: the viewport belongs with the frame it was chosen for, and every agent would repeat that choice in every Scenario.
- **Render scales or crops the page to fill the frame.** Rejected: scaling distorts the page, and cropping hides part of it. Neither changes the page's layout, which depends on the viewport width.

## Consequences

- Capture now reads one Render choice. Render still reads only the Source, the Timeline, the Edit and the Narration (ADRs 0002, 0006).
- Applying a Look with another viewport to a recorded Take does not reshape its page. The window is fitted again and the Background shows around it, so a different viewport means recording again.
