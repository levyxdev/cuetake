# Research: how late a Source shows what the Timeline notes

This answers [issue #131](https://github.com/levyxdev/cuetake/issues/131): can a Mask follow its element exactly, frame by frame, without the margin `SLACK` gives it in `src/masks.js`?

Measured on 2026-12-11 on an Apple M4 Mac running macOS 27.2.1 (build 26B131), with the Chromium 1243 build Playwright installs. The test page, its Scenarios and the analysis script live in the session scratchpad and are not committed. Each part below says what was run and what it printed.

## Verdict

**Pages: yes, a Mask could follow its element within a frame.**
- A Tab's Source shows an element's move **52 to 75 ms after** the Timeline notes the new box.
- The Source never shows a move earlier than the Timeline notes it.
- Within one stretch of a Take the delay holds within ±3 ms. Between an idle page and a busy one it shifts by about one frame (69 ms idle, 53 ms busy).

So the margin can shrink from 0.45 s (0.2 s before and 0.25 s after) to a frame or two, on two conditions:
- Render shifts each box by the Take's own measured delay.
- An element the Director sees only later, such as one the page replaced, keeps its own allowance.

**Apps: no. Today's margin is too small, not too large.**
- A Take of Apps notes an element's box from what Accessibility reports.
- On a page shown in Chromium started as an App, the Source showed a move **up to 276 ms before** the Timeline noted it. That is past the 0.2 s that `SLACK.before` allows.
- So a blur or cover can trail its element and leave the new spot uncovered for a few frames.
- This is a privacy bug: [issue #133](https://github.com/levyxdev/cuetake/issues/133).

## Method

The test page paints the epoch time in ms into a strip of 26 black and white cells at its top-left, in every animation frame.

For each frame of the Source, its start epoch plus the frame's presentation time, minus the time painted in it, gives the frame's lag. It is measured from when the page painted to when the Source shows it, with no guess about either clock.

A red block on the page jumps between x 100 and x 700 every 700 ms. The Scenario covers it with a Mask, so the Timeline notes its boxes. The first Source frame that shows the block in its new place, minus the time the Timeline notes that box, is the delay a Mask's margin has to cover.

The page starts moving the block 1.5 s after it loads. At 10 s it turns busy: 6,000 cells change color every frame, and a 40 ms long task runs every 300 ms. The page Take then scrolls to the end and back.

## Pages

A Take recorded with `cuetake record` at 1280×800 CSS px, captured at 2560×1600. All 1,304 frames were decoded. 2 frames read in the middle of a scroll were misread and were left out.

```
phase    frames   frame lag (ms): min   p10   p50   p90   p99   max
idle       571                    4.7  37.5  37.8  38.2  38.3  38.5
busy       454                   13.6  15.0  21.2  21.8  22.4  38.2
scroll     237                   13.5  19.1  21.2  21.8  29.2  38.1
```

How late the Source showed each of the block's 24 moves, after the Timeline noted it:

```
idle:  +69.5 +69.6 +69.4 +74.5 ...      busy:  +52.8 +53.7 +52.5 +52.7
min 52.5  median 69.4  max 74.5
```

About 32 ms of that comes before the page paints: the Timeline notes the box when the page changes it, and the page paints it on the next animation frame. The rest is the frame lag above.

## Apps

The same page, in Chrome for Testing started as an App with `--app=file://…` and `--force-renderer-accessibility`. The Mask follows `getByRole('img', { name: 'block' })`. The Desktop was captured at 3420×2028.

ScreenCaptureKit sends a frame only when the screen changes, so the 18 s Take holds 784 frames. All of them were decoded.

```
phase    frames   frame lag (ms): min   p10   p50   p90   p99   max
idle       345                   40.3  40.6  40.9  41.3  41.9  42.3
busy       283                   29.6  36.6  40.9  41.3 106.6 107.6
```

How late the Source showed each of the block's 25 moves, after the Timeline noted it (negative: before):

```
-75 -41 -8 +26 -108 -58 -8 -125 -91 -58 -8 +25 -156 -275 -241 -158 -276 -258 -159 -258 -274 -143 -257 -274 -159
min -275.7  median -143.0  max +26.0
```

The helper reads each masked element's frame from Accessibility at the capture rate, and Chromium updates its Accessibility tree some time after it paints. The busier the page, the later it updates: from about 0.1 s early in the Take to 0.28 s once 6,000 cells change every frame.

These numbers are for Chromium's web content. A native AppKit view computes its Accessibility frame when asked, so it may be far closer, but that was not measured.

## Proposal

**Superseded by ADR 0017 (#133):** Masks follow their element by the Source's own pixels, with no margin, so neither a measured delay nor a larger margin is used. The proposal below is kept as it was written.

1. **Pages.**
   - Render measures the Take's own delay from the Masks it draws. At each change of a masked element's box, it finds the first Source frame whose pixels change in the new box, and takes the median over the Take.
   - It then covers each box from its Timeline time plus that delay, with one frame (17 ms) either side, instead of `SLACK`.
   - With fewer than a few such changes to measure, it keeps today's margin.
   - The `before` allowance stays only for an element the Director saw late, such as one the page replaced, which Capture notes when it next watches it.
2. **Apps.**
   - The same measurement shows how late Accessibility runs in each Take.
   - Until a Take's own delay is used, raise `before` for Apps past the 0.28 s seen here, so a cover never trails its element.
   - Measure a native App too, such as a small AppKit window that moves a view, before settling the default.
3. **Either way.** `verify` warns when a masked element's measured delay is larger than the margin covers, naming the Mask, as it warns about a Mask that found nothing.
