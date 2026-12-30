# What a Film shows of the product

Five ways to bring the product in; [film.md](film.md#what-you-can-make-it-of) tells what each is good at. They mix: a button that is code can lie over its recorded self, take the press, and fly off.

## The page as code

The product's own markup and styles in your composition, where every heading, button, icon and card is an element GSAP can move. Three places to take it from:

- **The project's source**, when you have it: import or render its components, compile its stylesheet, copy its SVG. Best, because its states are there to be set.
- **A live page**, as it stands after your clicks. `rehearse` holds the page open, and `step --try '<code>'` runs any Playwright code on it as `d.page` without adding to the Scenario, so a page can be brought to a state and saved, state after state, or its elements photographed; where the clicks are to be a Plate too, write them in the Scenario and save from its `prepare`:

  ```js
  const html = await page.evaluate(() => {
    document.querySelectorAll('input').forEach(i => i.setAttribute('value', i.value));
    const css = [...document.styleSheets].flatMap(s => { try { return [...s.cssRules].map(r => r.cssText); } catch { return [`/* not readable: ${s.href} */`]; } }).join('\n');
    const body = document.body.cloneNode(true);
    body.querySelectorAll('script, noscript, .menu-never-opened').forEach(e => e.remove());   // and what no shot shows
    return `<base href="${location.href}"><style>${css}</style>${body.innerHTML}`;
  });
  await (await import('node:fs/promises')).writeFile('/absolute/path/page.html', html);
  ```

- **`npx -y hyperframes@<version> capture <url> --skip-vision -o <folder>`** saves a public page's markup, fonts, icons, colors and screenshots in one go. It refuses `localhost` and some sites; `--local-file <page.html>` reads a file.

What to know when it goes in the composition:

- Give the frame its own size after the page's styles, since theirs set `html` and `body` too, and put the images and fonts it names in `film/assets/`, so the Film renders the same later.
- Cut it down there, in the DOM: closed menus, long lists and embedded data are often most of a page, and cutting them out of the saved text later breaks its nesting.
- What a script draws does not come along: a `<canvas>` arrives empty, a menu is closed. Set the state by hand, save the page once per state, or lay a screenshot or a Plate there.
- The page's own CSS transitions run against GSAP on the same property: turn them off with `transition: none`. Its `@keyframes` play along when they repeat a finite number of times.
- Text and numbers in it are now yours to type, so take them from a real run.

## A screenshot

At two to three times the size it is shown, one for each state, moved in the picture. **What the product exports** (an SVG, an image, its data) is sharper still, transparent, and can lie exactly over a Plate.

**A panel alone, on nothing**, to move over a picture of your own: in a Scenario's `prepare`, hide what is not the panel, clear the grounds behind it, and take it at `capture.resolutionScale`, once for each state the shot shows.

```js
const style = await page.addStyleTag({ content: 'html, body { background: none !important } .stage { visibility: hidden }' });
await page.screenshot({ path: '/absolute/path/panel.png', omitBackground: true, clip: { x: 960, y: 60, width: 320, height: 660 } });
await style.evaluate(e => e.remove());
```

## A Plate

One short Scenario per shot, so one shot can be recorded again alone; actions that build on each other on one page stay together. Rehearse and record each as [SKILL.md](SKILL.md) says, with a plate Look, which draws the page and the Cursor alone, filling the Final, with the camera still:

| Look | Page | Final |
| --- | --- | --- |
| `plate` | 1920×1080 | 3840×2160 |
| `plate-vertical` | 540×960 | 1080×1920 |

For another `viewport`, set `output` to twice its size, so the page is not scaled. For a 9:21.5 Film, a phone page is 432×1032, recorded at three times that. For a vertical Film of a product with a phone layout, record that: `viewport: { width: 390, height: 844 }`, `capture.resolutionScale: 3`, an `output` three times the viewport, and `cursor: { draw: 'dot' }` for a finger. An iOS App is recorded in the Simulator ([apps.md](apps.md#an-ios-app-in-the-simulator)), with the `plate` Look and an `output` of the device's own pixels, which `record` reports as `capture.device`; the finger is the default there. A product without a phone layout goes in as a landscape Plate, cropped or moved over in the picture.

**The same data in every Plate** lets one shot pick up where another left. Open the page twice before you record. Where names or numbers differ, fix them in `prepare`: import the same data, or seed `Math.random` before the page loads, in its worker's script too when they are made there (`page.context().route`), and throw when an amount you count on is not there.

**Marks.** `d.mark(name, target)` names a moment, with the box of a locator, or a box `{ x, y, width, height }` in CSS pixels where there is no element. The verification report lists each Mark in the Final's seconds, frames and pixels, and beside `marks` the `actions`, each click, drag, typing and Shortcut the same way. An action's `t` is the press itself, which is what a cut or a sound goes on, and `keys` holds the time of every key typed:

```json
"marks": [{ "name": "stuck", "t": 6.977, "frame": 419, "box": { "x": 172.4, "y": 882.2, "width": 601.4, "height": 400.8 } }]
```

- Mark while the thing holds still, and hold it half a second after: the picture reaches the Source a few frames after the page draws it.
- Where the page moves things that no Mark holds, return their boxes from `run`: what it returns is `evidence` in the Take's `project.json`.
- Mark what animation will leave from or land on, and the moment a result shows, which goes on a beat.
- To see that a cut-out lines up, lay it half transparent over `frame <take> <t>`.

**What a recording lacks.**

- **A native `<select>`** opens a list that belongs to the system and is not in the recording: show the choice by what it changes, or draw the list in the picture.
- **A wait** of the product (an upload, an encoder) is waited for by its result, and cut out in the picture.

**What a recording has too much of.** The product's own tooltips, autocomplete lists, banners and callouts open over what the shot is about, and stay in the Plate. Walk the shot in a Rehearsal and look for them; close them by the page's own buttons and settings, or hide them with a style in `prepare`.

**A second person** in a product people share is real too: in `prepare`, open the invite link in `page.context().browser().newContext()`, and in `run` act there with that page's own `mouse` and `keyboard`, while the viewer watches it arrive on `d.page`.

**Pixels for the pieces.** A piece stays sharp up to about 1.5 times the Final's own pixels: `k` in [film-picture.md](film-picture.md) is at most 1.5 times `output` over `viewport`. Raise both `output` and `capture.resolutionScale` for a closer one, then look at a frame at full size. For one word or digit that fills the frame, record that moment alone in a `viewport` twice as wide, with the `output` and nothing else to match: a phone layout sized by its width comes out twice as large. The product may be what is soft: a canvas can cap its own resolution, and a game's sprites are packed for a phone. In a copy of the product, lift the cap and pack the sprites from the original art, larger; what happens on screen stays the same.

**The product as it is today.** Build it anew before the recordings that go in the Film: one changed screen dates it.

## A game or a canvas

It has no elements. Read positions from the game's own state with `d.page.evaluate`, click a point with `d.click({ x, y })`, and stop a drag on its way with `via`, where a Mark can be made:

```js
await d.drag(grip, home, { via: [{ ...wrongSpot, hold: async () => {
  await d.wait(400);
  await d.mark('stuck', boxOf(await state()));
  await d.wait(500);
} }] });
```

Start each level or state in `prepare`, so a shot opens where it matters. A page may save its old state as it is left, over what you stored: store it, reload, and check that it shows.

**Slow motion, a camera, an exact result.** A game's best second is often a third of a second long. Record it from a copy of the product that you may steer, and every frame is drawn anew, sharp and smooth, where slowing or enlarging the video repeats frames and pixels:

- **Its clock.** In the copy's code, let its loop read a clock of your own, whose rate `run` can set, where it reads `Date.now`, `performance.now` or the time `requestAnimationFrame` hands over. The page's own three stay as they are, since CueTake times the recording by them. A rate of 0.05 as the ball meets the rim, 3 to get past a wait. A busy computer overshoots a stop at a high rate, so come in slowly, and read the moment of the hit from the recorded frames, not from the plan.
- **Its camera and layout.** Move the camera where the product draws, by its own scale and offset, instead of enlarging the Plate. In a tall frame, move the controls and counters into the safe area too, and let its ground go on beneath.
- **Its outcome.** Set the aim or the state just before the press, and let the product compute the rest. What happens is what the product does, though no hand did it on the first try; note it in SPEC.md.

Drive all three from the list of shots in `film.mjs`, in the Film's own seconds, so the voice, the picture and the recording share one clock.
