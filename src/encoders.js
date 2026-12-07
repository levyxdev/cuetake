/**
 * Choosing a WebCodecs video encoder, shared by Capture's recorder page (capture-page.js) and Render's
 * page (render-page.js). It runs in the browser and imports nothing.
 */

/** The smallest level of a codec whose largest picture (`maxFrame`) and rate (`maxRate`, per second) fit, in its own units. */
const levelFor = (levels, frame, rate) => (levels.find(([, maxFrame, maxRate]) => frame <= maxFrame && rate <= maxRate) ?? levels.at(-1))[0];

/**
 * What each codec needs, by Mediabunny's name for it: its codec string at the smallest level that fits,
 * the config fields of its own, and the largest picture Chromium encodes, in pixels. Chromium takes H.264
 * below 4096×2304 only; at that size it accepts the config and fails on the first frames.
 */
const CODECS = {
  avc: {
    string(width, height, fps) {
      const frame = Math.ceil(width / 16) * Math.ceil(height / 16);
      const level = levelFor([[42, 8704, 522240], [50, 22080, 589824], [51, 36864, 983040], [52, 36864, 2073600], [60, 139264, 4177920], [61, 139264, 8355840], [62, 139264, 16711680]], frame, frame * fps);
      return `avc1.6400${level.toString(16).toUpperCase().padStart(2, '0')}`;
    },
    config: { avc: { format: 'avc' } },
    maxPixels: 4096 * 2304 - 1,
  },
  hevc: {
    string(width, height, fps) {
      const frame = width * height;
      const level = levelFor([[120, 2228224, 66846720], [123, 2228224, 133693440], [150, 8912896, 267386880], [153, 8912896, 534773760], [156, 8912896, 1069547520], [180, 35651584, 1069547520], [183, 35651584, 2139095040], [186, 35651584, 4278190080]], frame, frame * fps);
      return `hvc1.1.6.L${level}.B0`;
    },
    config: { hevc: { format: 'hevc' } },
    maxPixels: Infinity,
  },
  vp9: {
    string(width, height, fps) {
      const frame = width * height;
      const level = levelFor([[31, 983040, 36864000], [40, 2228224, 83558400], [41, 2228224, 160432128], [50, 8912896, 311951360], [51, 8912896, 588251136], [52, 8912896, 1176502272], [60, 35651584, 1176502272], [61, 35651584, 2353004544], [62, 35651584, 4706009088]], frame, frame * fps);
      return `vp09.00.${level}.08`;
    },
    config: {},
    maxPixels: Infinity,
  },
};

/**
 * The first of `choices` an encoder in this browser takes for `width`×`height` at `fps`. A choice names a
 * `codec` (avc, hevc, vp9), its `hardwareAcceleration`, and either a `quantizer`, for constant quality, or
 * `bitsPerPixel`, a variable bitrate in bits per pixel per frame. Returns the VideoEncoder `config`, the
 * codec's `name`, the `encodeOptions` to pass with each frame and the `rateControl` it uses; null when no
 * encoder takes any.
 */
export async function firstEncoder(choices, { width, height, fps, latencyMode }) {
  for (const { codec, hardwareAcceleration, quantizer, bitsPerPixel } of choices) {
    const { string, config: own, maxPixels } = CODECS[codec];
    if (width * height > maxPixels) continue;
    const config = {
      codec: string(width, height, fps), width, height, framerate: fps, latencyMode, hardwareAcceleration, ...own,
      ...(quantizer === undefined ? { bitrateMode: 'variable', bitrate: Math.round(width * height * fps * bitsPerPixel) } : { bitrateMode: 'quantizer' }),
    };
    if ((await VideoEncoder.isConfigSupported(config).catch(() => ({ supported: false }))).supported) {
      return {
        config, name: codec, encodeOptions: quantizer === undefined ? {} : { [codec]: { quantizer } },
        rateControl: quantizer === undefined ? `variable ${config.bitrate} bps` : `quantizer ${quantizer}`,
      };
    }
  }
  return null;
}
