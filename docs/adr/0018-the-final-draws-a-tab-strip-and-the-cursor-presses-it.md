# The Final draws a tab strip, and the Cursor presses a tab to switch

A Take that switches between tabs of the window showed nothing of it: `d.switchTo(page)` cut from one page to the other under a chrome with only an address bar, so the viewer could not tell why the page changed (#121). A Take that ever shows a second Tab the size of the viewport therefore draws a strip of tabs in the window's chrome, from its first frame, in the bar's one row where the address field was: the tab the window shows holds the address field, and each other tab its page's title, each with its favicon, as Capture recorded them over time. `d.switchTo` to a tab of the window plays as a person's switch: the Cursor glides to that tab in the strip and presses it, with the press, click effect and click sound of any click, and the window shows the tab as the button comes up. A Take of Apps already switches this way, by clicking a window's title bar (ADR 0009).

The strip is drawn by Render, not recorded: Capture records each Tab without a tab strip (ADR 0008), and the browser's pointer cannot reach a chrome the page never had. So the Director spends the time a glide to the tab takes, glides its own path there, aimed at where the built-in chrome draws the tab, and writes the switch into the Timeline with that glide's start, its press and its release. Render reads where the Edit's chrome draws the tab, moves the glide onto it, and draws the press there. The chrome is agent-written code (ADR 0005), so it tells Render where it drew each tab: its `draw` gets the tabs and returns their boxes. The chrome is `height` tall with tabs or without.

## Considered options

- **Keep the cut, with no strip.** Rejected: a page changing for no visible reason is the switch the viewer cannot follow, and it reads as a glitch.
- **Record a real tab strip,** with the Tabs as tabs of one headed window. Rejected: tab capture records only the page, a tab strip shrinks each tab below the viewport (ADR 0008), and the pointer still could not press it.
- **A strip above the address bar,** as Chrome draws it. Rejected: it made the chrome 38 CSS px taller, 82 in all, which shrinks the page in the Final of every Take that opens a tab, and the address bar repeated what the tab in front already says.
- **Show the strip only once a second tab opens.** Rejected: the address field would turn into a tab in the middle of the Take for no reason the viewer saw. Drawn from the first frame, the strip holds the first tab alone until the second opens.
- **Draw a strip for popup windows too.** Rejected: a popup is a window of its own over its opener, as a browser shows it; a Take with only popups, or one Tab, draws no strip, as before.
- **An API to close a Tab.** Rejected: `switchTo` covers the demos asked for; a Tab the page closes itself, such as a popup after Authorize, leaves the strip as it closes.

## Consequences

- The Final shows a strip of tabs the page never had, and the Cursor presses it, which a reader of the Timeline will not find in the page's own input: a `switch` event, not a `click`, holds it.
- A chrome that draws its tabs elsewhere than the built-in one, or draws none, still gets the Director's timing. Render bends the glide onto the tab it drew and back onto the recorded path as the pointer reaches the page again, so the Cursor never jumps; where a chrome draws no tab, as with `chrome: false`, the Cursor presses where the built-in chrome would have drawn it, above the page.
- Where the built-in chrome cannot fit every tab, it cuts off the tabs past the row's ends and keeps the one in front whole; the tab a switch heads for is marked `next` from the glide's start, so the row scrolls it into view as the Cursor heads there, and the Director aims where it will be.
- The camera is wide `response` before the glide, as before a scroll, so the strip shows as the Cursor reaches it, and the Director waits for that as it does before a scroll.
- Favicons travel in the Timeline as data URLs, each once, so Render still reads only the Take (ADR 0002). Capture reads each with the page's own fetch, or, where the page may not, from Node with the page's cookies; one larger than 256 KiB, or that is no image, shows as none.
