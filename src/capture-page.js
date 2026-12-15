/**
 * Runs inside Chromium, in the recorder page (see tab-capture.js). Records each Tab it is given into its
 * Source: the tab's frames go through a WebCodecs encoder chosen for this machine (firstEncoder) and its
 * Sound through Opus, into an MP4 that Mediabunny writes in positioned chunks, each downloaded to Node as
 * it is written (sourceDownloads).
 *
 * Times: a Source starts at its first frame. A frame carries a timestamp on a clock of its own, so a frame
 * is placed by its distance from the first, and the first is tied to the epoch by the frame that reached
 * this page soonest after its capture (its least `lagMs`). The Sound carries timestamps on this page's own
 * clock, which its time origin ties to the epoch, so it is placed by when it was played, once the frames
 * have settled where the Source starts.
 */
import * as MB from '/mediabunny.js';
import { firstEncoder } from '/encoders.js';

/**
 * Encoders in the order Capture takes them: hardware H.264, which Chromium encodes only below 4096×2304;
 * hardware HEVC beyond; and software VP9 where the machine has no hardware encoder for the size. Each
 * keeps a constant quality where it offers a quantizer, and a bitrate generous enough for text where not.
 */
const ENCODERS = [
  { codec: 'avc', hardwareAcceleration: 'prefer-hardware', quantizer: 16 },
  { codec: 'avc', hardwareAcceleration: 'prefer-hardware', bitsPerPixel: 0.15 },
  { codec: 'hevc', hardwareAcceleration: 'prefer-hardware', quantizer: 18 },
  { codec: 'hevc', hardwareAcceleration: 'prefer-hardware', bitsPerPixel: 0.1 },
  { codec: 'vp9', hardwareAcceleration: 'prefer-software', quantizer: 20 },
  { codec: 'vp9', hardwareAcceleration: 'prefer-software', bitsPerPixel: 0.1 },
];
/**
 * Frames waiting for the encoder beyond which a new frame is dropped rather than queued: an encoder that
 * cannot keep up would otherwise hold ever more frames, and the capture runs out of buffers to paint into.
 */
const MAX_QUEUE = 8;
/**
 * Frames waiting for the encoder from which a new frame counts as arriving while it is behind. On an
 * Apple M4 an encoder that kept up had none waiting for nearly every frame, on a page that changed every
 * frame or every third; one that fell behind had this many or more for most frames of the second. It then
 * holds the tab's buffers, so the tab skips frames before any reach the page, which `droppedFrames` cannot
 * count.
 */
const BEHIND_QUEUE = 2;
/** A key frame at least this often, in Source milliseconds, so a Source can be read from anywhere. */
const KEY_EVERY_MS = 2000;
/**
 * Where the Source starts on the epoch settles after this many frames, or this long after the first,
 * whichever comes first: the Sound waits for it, and later frames no longer move it.
 */
const SETTLE_FRAMES = 30, SETTLE_MS = 1000;

const captures = new Map();
const stage = name => { window.__cuetakeCaptureStage = name; };

/**
 * Hands Mediabunny's positioned chunks of the Source `key` to Node as they are written, each as a download
 * named `cuetake-source-<key>-<index>-<byte offset>.bin`, which the browser saves to disk itself and Node
 * writes into the Source (tab-capture.js). On an Apple M4, posting them from the page cost the tab about a
 * quarter of its frames at resolution scale 2, and holding them until the Tab stopped ran out of Blob
 * storage near 500 MB, about a minute of a page that moves; a download costs neither. `sent` counts them.
 */
function sourceDownloads(key) {
  let sent = 0;
  return {
    writable: new WritableStream({
      write({ data, position }) {
        const link = document.createElement('a');
        link.href = URL.createObjectURL(new Blob([data], { type: 'application/octet-stream' }));
        link.download = `cuetake-source-${key}-${sent++}-${position}.bin`;
        link.click();
      },
    }),
    sent: () => sent,
  };
}

/**
 * Starts recording the tab whose title Chromium picks (tab-capture.js), at `width`×`height` and `fps`.
 * Resolves once its first frame is encoded, with `startedAtMs`, where the Source starts on the epoch as
 * far as the frames so far tell.
 */
export async function start({ key, width, height, fps }) {
  stage('getDisplayMedia');
  const stream = await navigator.mediaDevices.getDisplayMedia({
    video: { width: { ideal: width }, height: { ideal: height }, frameRate: { ideal: fps, max: fps } },
    // The Tab's Sound as the page played it, not through the speakers (ADR 0014).
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, suppressLocalAudioPlayback: true },
    selfBrowserSurface: 'exclude',
  });
  const [track] = stream.getVideoTracks(), sound = stream.getAudioTracks()[0];
  // The Sound is read through a twin, so ending the reading leaves the Tab's own track live.
  const soundTwin = sound?.clone();
  const state = {
    stream, track, soundTwin, frames: [], droppedFrames: [], behindFrames: [], wrongSizeFrames: [], lagMs: Infinity, arrivals: 0, startedAtMs: null, waitingSound: [],
    error: null, endedAtMs: null, stopping: false, muxed: Promise.resolve(),
  };
  const fail = error => { state.error ??= error?.message || String(error); };
  try {
    stage('applyConstraints');
    await track.applyConstraints({ width, height, frameRate: fps });
    track.addEventListener('ended', () => { state.endedAtMs ??= Date.now(); });
    state.reader = new MediaStreamTrackProcessor({ track }).readable.getReader();
    stage('first frame');
    const first = await state.reader.read();
    if (first.done) throw new Error('The tab ended before its first frame');
    const size = { width: first.value.displayWidth, height: first.value.displayHeight, fps };
    state.size = { width: size.width, height: size.height };
    stage('choosing an encoder');
    const chosen = await firstEncoder(ENCODERS, { ...size, latencyMode: 'realtime' });
    if (!chosen) { first.value.close(); throw new Error(`No video encoder in this browser records ${size.width}×${size.height} at ${fps} fps`); }

    stage('opening the Source');
    state.downloads = sourceDownloads(key);
    state.output = new MB.Output({ format: new MB.Mp4OutputFormat({ fastStart: false }), target: new MB.StreamTarget(state.downloads.writable, { chunked: true, chunkSize: 8 << 20 }) });
    const video = new MB.EncodedVideoPacketSource(chosen.name);
    state.output.addVideoTrack(video);
    const audio = soundTwin && new MB.EncodedAudioPacketSource('opus');
    if (audio) state.output.addAudioTrack(audio);
    await state.output.start();

    // The first frame's timestamp, in microseconds on the frames' own clock.
    const firstUs = first.value.timestamp;
    // A packet at `seconds` into the Source; one before its start has no place in it, but the decoder
    // configuration it came with goes with the first that does.
    const configs = new Map();
    const mux = (source, chunk, meta, seconds) => {
      if (meta?.decoderConfig && !configs.has(source)) configs.set(source, meta);
      if (seconds < 0) return;
      const placed = MB.EncodedPacket.fromEncodedChunk(chunk).clone({ timestamp: seconds });
      const config = configs.get(source);
      configs.set(source, undefined);
      state.muxed = state.muxed.then(() => source.add(placed, meta?.decoderConfig ? meta : config)).catch(fail);
    };
    // Sound played at `chunk`'s timestamp, in microseconds on this page's clock, once the Source's start has settled.
    const muxSound = (chunk, meta) => {
      if (state.startedAtMs === null) state.waitingSound.push([chunk, meta]);
      else mux(audio, chunk, meta, (performance.timeOrigin + chunk.timestamp / 1000 - state.startedAtMs) / 1000);
    };
    state.settle = () => {
      if (state.startedAtMs !== null) return;
      state.startedAtMs = firstUs / 1000 + state.lagMs;
      for (const [chunk, meta] of state.waitingSound.splice(0)) muxSound(chunk, meta);
    };
    setTimeout(state.settle, SETTLE_MS);
    // The Source holds what the encoder gives back, which is what `frames` counts.
    state.encoder = new VideoEncoder({
      output(chunk, meta) {
        state.frames.push((chunk.timestamp - firstUs) / 1000);
        mux(video, chunk, meta, (chunk.timestamp - firstUs) / 1e6);
      },
      error: fail,
    });
    state.encoder.configure(chosen.config);
    state.chosen = chosen;
    let lastKeyMs = -Infinity;
    const encode = frame => {
      const ms = (frame.timestamp - firstUs) / 1000;
      // The encoder would stretch a frame sized unlike the Source over the whole, so the Source keeps the
      // frame before it; `wrongSizeFrames` notes each, for a warning. A Tab's window has room for its page
      // (recorder.js fitWindow), so Chromium should send none.
      if (frame.displayWidth !== size.width || frame.displayHeight !== size.height) {
        state.wrongSizeFrames.push({ timeMs: ms, width: frame.displayWidth, height: frame.displayHeight });
        frame.close();
        return;
      }
      if (state.startedAtMs === null) {
        state.lagMs = Math.min(state.lagMs, performance.timeOrigin + performance.now() - frame.timestamp / 1000);
        if (++state.arrivals >= SETTLE_FRAMES) state.settle();
      }
      if (state.encoder.encodeQueueSize >= BEHIND_QUEUE) state.behindFrames.push(ms);
      if (state.encoder.encodeQueueSize >= MAX_QUEUE) { state.droppedFrames.push(ms); frame.close(); return; }
      const keyFrame = ms - lastKeyMs >= KEY_EVERY_MS;
      if (keyFrame) lastKeyMs = ms;
      state.encoder.encode(frame, { keyFrame, ...chosen.encodeOptions });
      frame.close();
    };
    encode(first.value);
    // A hardware encoder takes a moment to open; frames sent before would queue up and be dropped.
    stage('encoding the first frame');
    await state.encoder.flush();
    state.reading = (async () => {
      for (;;) {
        const { value, done } = await state.reader.read();
        if (done) return;
        if (state.stopping) { value.close(); return; }
        encode(value);
      }
    })().catch(fail);

    if (audio) {
      state.soundReader = new MediaStreamTrackProcessor({ track: soundTwin }).readable.getReader();
      state.soundEncoder = new AudioEncoder({ output: muxSound, error: fail });
      state.listening = (async () => {
        for (;;) {
          const { value, done } = await state.soundReader.read();
          if (done) return;
          if (state.stopping) { value.close(); return; }
          if (state.soundEncoder.state === 'unconfigured') state.soundEncoder.configure({ codec: 'opus', sampleRate: value.sampleRate, numberOfChannels: value.numberOfChannels, bitrate: 128_000 });
          state.soundEncoder.encode(value);
          value.close();
        }
      })().catch(fail);
    }
    Object.assign(state, { settings: track.getSettings(), audio: sound?.getSettings() ?? null });
    captures.set(key, state);
    stage('recording');
    return { startedAtMs: firstUs / 1000 + state.lagMs, settings: state.settings, audio: state.audio };
  } catch (error) {
    state.stopping = true;
    stream.getTracks().forEach(t => t.stop());
    soundTwin?.stop();
    closeEncoders(state);
    await state.output?.cancel().catch(() => {});
    throw error;
  }
}

function closeEncoders({ encoder, soundEncoder }) {
  for (const each of [encoder, soundEncoder]) if (each && each.state !== 'closed') each.close();
}

/**
 * Stops recording `key`, or reads what it recorded until its tab closed, and finishes its Source. Returns
 * how many `chunks` of it the page downloaded, which Node waits for; when the Source started and stopped
 * on the epoch; its `size` in device pixels; its `frames`, the `droppedFrames` the encoder could not
 * take in time and the `behindFrames` that reached it while it was behind (BEHIND_QUEUE), each in
 * milliseconds from its start; the `wrongSizeFrames` left out for their size, each `{ timeMs, width,
 * height }` in device pixels; the track settings and the encoder.
 */
export async function stop(key) {
  const state = captures.get(key);
  captures.delete(key);
  const stoppedAtMs = state.endedAtMs ?? Date.now();
  state.stopping = true;
  await Promise.all([state.reader.cancel(), state.soundReader?.cancel()].map(done => done?.catch(() => {})));
  await Promise.all([state.reading, state.listening]);
  state.track.stop();
  state.soundTwin?.stop();
  // The Tab's own audio track stays live, so its Sound stays off the speakers until the browser closes.
  (window.__cuetakeQuiet ??= []).push(...state.stream.getAudioTracks());
  try {
    if (state.encoder.state === 'configured') await state.encoder.flush();
    if (state.soundEncoder?.state === 'configured') await state.soundEncoder.flush();
    state.settle();
    await state.muxed;
    if (state.error) throw new Error(state.error);
    await state.output.finalize();
  } catch (error) {
    await state.output.cancel().catch(() => {});
    throw error;
  } finally { closeEncoders(state); }
  const { config, rateControl } = state.chosen;
  return {
    chunks: state.downloads.sent(), startedAtMs: state.startedAtMs, stoppedAtMs, settings: state.settings, audio: state.audio, size: state.size, frames: state.frames, droppedFrames: state.droppedFrames, behindFrames: state.behindFrames, wrongSizeFrames: state.wrongSizeFrames,
    encoder: { codec: config.codec, hardwareAcceleration: config.hardwareAcceleration, rateControl },
  };
}
