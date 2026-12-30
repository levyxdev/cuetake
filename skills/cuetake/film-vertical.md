# A Film for a phone's feed

**The feed covers the edges.** Keep what must be read, the claims, names, amounts and the address, within y 290 to 1250 and x 90 to 890 of 1080×1920. In Douyin's taller 9:21.5 frame, 1080×2580, that is about y 420 to 1900 and x 80 to 900, and what stands above y 1200 may run wider, since the buttons start below it. One huge word may run wider anywhere. About five words a line. Give the area as `safe` in the cue list, a box or a list of them where it is wider above than below: the review draws it on the sheets.

**What to record.**

| The product | Record |
| --- | --- |
| Has a phone layout | That: `look: 'plate'`, `viewport: { width: 390, height: 844 }`, `capture.resolutionScale: 3`, an `output` three times the viewport, and `cursor: { draw: 'dot' }` for a finger. To fill 9:21.5, a viewport of 432×1032 |
| Is an iOS App | The Simulator ([apps.md](apps.md#an-ios-app-in-the-simulator)), with `look: 'plate'` and an `output` of the device's own pixels, which `record` reports as `capture.device`. The finger is the default |
| Has neither | A landscape Plate, cropped or moved over; or, for a shot that lives on its width (a table, a line of text, a wide board), `look: 'plate-vertical'`, a 540×960 page in a 1080×1920 Final |

**The picture.**

- Aim the camera at y 800 rather than the middle, and set words above or below what they name, where a landscape frame has them beside it.
- A tall frame sees past the top and bottom of a landscape Plate. Clip the Plate to what the shot is about, over a ground of the page's own color, or go closer.
- A move that runs left to right in landscape often runs bottom to top here.

**Both shapes of one Film** share the story, the clock, the Plates and the mix; the camera and the words are placed for each. Let `film.mjs` build a page per shape from one function, with a value for each where they differ. The second page goes in `film/compositions/`, its assets under `../assets/`, and renders with `-c compositions/vertical.html`. `check` reads `index.html` alone, so look at the second one's sheets with more care. To snapshot it, use a folder that holds the page as `index.html` beside a link to `assets/`, its `../assets/` made `assets/`.
