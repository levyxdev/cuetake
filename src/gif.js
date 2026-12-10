/**
 * Writes a Loop as an animated GIF that repeats forever, frame by frame, with gifenc (MIT, no dependencies),
 * in the render page, which maps the package's name to its ES module bundle, as Bun resolves it for the tests.
 *
 * A GIF holds at most 256 colors a frame and has no codec of its own between frames, so it is kept small the
 * way a hand-made one is: each frame writes only the pixels that changed since they were last written, in a
 * palette of their own, and leaves the rest transparent, showing the frame before; a frame that changes
 * nothing makes the one before last longer instead. A pixel counts as changed once its color differs by more
 * than a codec's noise from the color it had when last written, so a page that holds still costs nothing,
 * and slow changes are written once they add up.
 */
import { GIFEncoder, applyPalette, quantize } from 'gifenc';

// The most a color channel may move, out of 255, before a pixel is written again.
const NOISE = 3;
// Each frame's palette: up to 255 colors for its changed pixels, and the last index for the pixels it leaves.
const COLORS = 255, TRANSPARENT = 255;

/**
 * A GIF `width` × `height` at `fps` (at most 50, since a GIF holds a frame whole hundredths of a second and
 * browsers slow one held less than 2): `add(rgba)` each frame in turn, then `finish()` for the file's bytes.
 */
export function gifWriter({ width, height, fps }) {
  const pixels = width * height, written = new Uint8Array(pixels * 3), changed = new Uint32Array(pixels), encoder = GIFEncoder();
  // Frame n starts this many hundredths of a second in, rounded once, so the delays never drift from `fps`.
  const startOf = n => Math.round(n * 100 / fps);
  let added = 0, pending = null;
  const flush = until => {
    if (!pending) return;
    const { index, palette, first } = pending;
    encoder.writeFrame(index, width, height, { palette, delay: (until - pending.start) * 10, dispose: 1, ...(!first && { transparent: true, transparentIndex: TRANSPARENT }) });
    pending = null;
  };
  return {
    add(rgba) {
      let count = 0;
      for (let p = 0; p < pixels; p++) {
        const o = p * 4, w = p * 3;
        if (added && Math.abs(rgba[o] - written[w]) <= NOISE && Math.abs(rgba[o + 1] - written[w + 1]) <= NOISE && Math.abs(rgba[o + 2] - written[w + 2]) <= NOISE) continue;
        changed[count++] = p;
      }
      if (count) {
        flush(startOf(added));
        // The changed pixels alone choose the palette, so what moves gets every color.
        const shown = new Uint8Array(count * 4);
        for (let i = 0; i < count; i++) {
          const o = changed[i] * 4, w = changed[i] * 3, s = i * 4;
          shown[s] = written[w] = rgba[o];
          shown[s + 1] = written[w + 1] = rgba[o + 1];
          shown[s + 2] = written[w + 2] = rgba[o + 2];
          shown[s + 3] = 255;
        }
        const palette = quantize(shown, COLORS), colors = applyPalette(shown, palette);
        const index = new Uint8Array(pixels).fill(TRANSPARENT);
        for (let i = 0; i < count; i++) index[changed[i]] = colors[i];
        while (palette.length < 256) palette.push([0, 0, 0]);
        pending = { index, palette, first: !added, start: startOf(added) };
      }
      added++;
    },
    finish() {
      flush(startOf(added));
      encoder.finish();
      return encoder.bytes();
    },
  };
}
