# A Look sizes the viewport before Capture

How large the page shows in a Final depends on the viewport it was captured at: the window is fitted inside the frame's padding by the viewport's proportions, and the viewport's width decides the page's layout and how large its text is. The Source cannot be reshaped after Capture, so a vertical Final cannot reuse the 16:9 one's 1440×900 viewport. A Look therefore names the viewport, width and height in CSS pixels, and `record` captures at the viewport of the Look it records with, the one `--look` names or else the one the Scenario's `look` names; the padding stays the least margin around the window. Without a Look, the default styling's 1440×900 applies. A Scenario that names its own `viewport` keeps it. A Take of Apps takes the Look's viewport too, as the size of its Desktop in points, since the same frame needs the same proportions whatever the window shows. The Desktop must lie on the display's usable area, the screen without the menu bar and the Dock, so when the Look's viewport does not fit there, the Desktop is the largest size in whole points with the same proportions that does, such as 1200×900 for 1280×960 on a screen about 900 points high; a Scenario's own viewport that does not fit is refused, since the author chose that size. Without a Look's viewport or the Scenario's, the Desktop is the whole usable area, as the App runs full screen, and the window is fitted into the Final by those proportions. When a Take records one App whose first window cannot grow to fill the Desktop, such as a fixed-size window, the Desktop shrinks to that window, so the Final frames it instead of a corner of the screen. A Take of several Apps keeps the whole Desktop: the Scenario arranges their windows and the camera moves between them.

This decision first left a Look's viewport to pages, and only the Scenario's own viewport set an App's Desktop. A vertical Take of a resizable App (Script Editor) then recorded the screen's whole usable area, and across the width of the vertical Final its content was a thin band, so a Look's viewport now sizes an App's Desktop as well.

The Look first came only from `record --look`. A Scenario written for `vertical`, its focus boxes measured on a 1280×960 page, was then recorded once without the flag, at 1440×900 in a 16:9 Final, and the Take was thrown away. So a Scenario names the Look it records with as `look`, and `--look` still replaces it for one Take.

## Considered options

- **The Look names a page width, and `record` derives the height that fills the padded space exactly.** Rejected: the user chooses the window's proportions, 16:10 for a desktop page and 4:3 for a vertical Final, rather than the margins around it.
- **The Scenario author picks the viewport for each Look.** Rejected: the viewport belongs with the frame it was chosen for, and every agent would repeat that choice in every Scenario.
- **A Look's viewport is for pages only, and an App's Desktop is the usable area unless the Scenario names a viewport.** Tried first and replaced: every App Scenario would have to repeat the size the Look was chosen for, and one recorded without it is a thin band in a vertical Final.
- **Render scales or crops the page to fill the frame.** Rejected: scaling distorts the page, and cropping hides part of it. Neither changes the page's layout, which depends on the viewport width.

## Consequences

- Capture now reads one Render choice. Render still reads only the Source, the Timeline, the Edit and the Narration (ADRs 0002, 0006).
- Applying a Look with another viewport to a recorded Take does not reshape its page. The window is fitted again and the Background shows around it, so a different viewport means recording again.
