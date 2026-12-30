# The product's page in a Film, as code or as a picture

## The page as code

The product's own markup and styles in your composition, where every heading, button, icon and card is an element GSAP can move. It mixes with a Plate: a button that is code can lie over its recorded self, take the press, and fly off. Three places to take it from:

- **The project's source**, when you have it: import or render its components, compile its stylesheet, copy its SVG. Its states are there to be set.
- **A live page**, as it stands after your clicks. `rehearse` holds the page open, and `step --try '<code>'` runs any Playwright code on it as `d.page` without adding to the Scenario, so a page can be brought to a state and saved, state after state, or its elements photographed; where the clicks are to be a [Plate](film-plates.md) too, write them in the Scenario and save from its `prepare`:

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
- Cut it down in the page's DOM, before it is saved: closed menus, long lists and embedded data are often most of a page, and cutting them out of the saved text later breaks its nesting.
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
