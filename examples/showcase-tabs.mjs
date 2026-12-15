// The Tabs of showcase.mjs on their own, in a story that ends on its outcome: on Settings, flip a switch,
// open the docs in a new Tab that fades in, scroll to the shortcuts, switch back by pressing Settings' tab
// in the bar to connect GitHub in a popup that scales in and closes itself, and hold on "Connected". About
// 20 s. Check the frames around each switch:
// - #121: the tabs in the bar from the first frame, Settings alone as a pill where the address field was,
//   each tab with Orbit's favicon; once the docs open, the two share the row, the one in front lit white.
//   Each tab shows its title, never the host, its favicon right beside it, the two centered in the tab.
//   On `switchTo`, the Cursor glides to the Settings tab and presses it, with its spark, while the window
//   still shows the docs, which give way to Settings as the press ends; the popup gets no tab.
// - #122: the click on "Read the docs" seen zoomed, press and release, the docs fading in under that zoom
//   with no jump to wide, then the camera easing out; and wide before `switchTo` brings Settings back.
// - #144: as the popup scales in, the camera eases out until the whole popup, its chrome included, shows,
//   and rests there before it zooms in on Authorize; as the popup closes, it heads back wide.
// - #119: the shot on "Connected" once the popup has closed and the camera is wide.
// - As the popup opens, Settings shows as it was in every frame, never Chromium's grey "Debugger paused in
//   another tab" over it while Playwright holds the popup.
// - #124: it ends on the page that shows the outcome.
// - #143: after `switchTo`, Settings shows whole as it changes, the popup's button and "Connected" where
//   the Cursor presses and lands, never stretched or held still; verification.json warns of no frames
//   the browser sent sized unlike the Source, and capture.json's `wrongSizeFrames` are empty.
// Same Orbit fixture and Look as showcase.mjs, which this borrows; it starts on Settings.
import { config as showcase, prepare as openOrbit } from './showcase.mjs';

export const config = { ...showcase, name: 'showcase-tabs' };

export async function prepare(page) {
  await openOrbit(page);
  await page.goto('https://example.com/settings');
  await page.getByRole('heading', { name: 'Workspace settings' }).waitFor();
}

export async function run(d) {
  const settings = d.page;
  await d.mask(settings.locator('.email'));
  await d.wait(800);

  // Switch: a click the camera zooms into, just before the click that opens a Tab.
  await d.click(settings.getByRole('switch', { name: 'Weekly digest' }));
  await d.wait(400);

  // Docs: a new Tab fades in; scroll to the shortcuts.
  const docsOpened = settings.waitForEvent('popup');
  await d.click(settings.getByRole('link', { name: 'Read the docs' }));
  const docs = await docsOpened;
  await docs.locator('#keys').waitFor();
  await d.wait(1000);
  await d.focus(await d.scroll(docs.locator('#keys'), { block: 'start' }), { for: 1.5 });
  await d.wait(1500);

  // Back: the story goes on in Settings, so pressing its tab in the bar brings it in front.
  await d.switchTo(settings);
  await d.wait(500);

  // Popup: it scales in over Settings, authorizes, and closes itself.
  const popupOpened = settings.waitForEvent('popup');
  await d.click(settings.getByRole('button', { name: 'Connect GitHub' }));
  const popup = await popupOpened;
  await popup.getByRole('button', { name: 'Authorize' }).waitFor();
  await d.wait(700);
  const closed = popup.waitForEvent('close');
  await d.click(popup.getByRole('button', { name: 'Authorize' }));
  await closed;

  // Outcome: the connection, held to the end.
  const gh = settings.locator('#gh');
  await gh.waitFor();
  await d.focus(gh, { for: 2 });
  await d.wait(2500);
  return { github: (await gh.textContent()).trim() };
}
