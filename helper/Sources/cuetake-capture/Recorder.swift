import AppKit
import ApplicationServices
import AVFoundation
import CoreImage
import ScreenCaptureKit

/**
 * What `record` reads first: the Apps, the frame rate, where the Source and poster go, and whether the
 * user agreed to record an App they already run as it is (`useRunning`).
 */
struct Request: Decodable {
  struct App: Decodable { let path: String; let args: [String]? }
  let apps: [App]
  let useRunning: Bool?
  let fps: Int
  let source: String
  let poster: String
}

/** What `record` reads once the Apps run: where the Desktop lies in the usable area, in points from its top-left corner. */
struct Placement: Decodable {
  struct Rect: Decodable { let x: Double; let y: Double; let width: Double; let height: Double }
  let desktop: Rect
}

/**
 * `cuetake-capture record`: starts the Apps, then lays out their Desktop where the Node CLI places it,
 * then records it between `start` and `stop`, each a JSON line on stdin. Replies, one JSON line each:
 *   {"launched": {...}} the Apps run and the first App's first window was made to fill the usable area,
 *                       the screen less the menu bar and the Dock; the CLI answers {"desktop": {x, y,
 *                       width, height}} in points of that area (Placement), or closes stdin to give up
 *   {"ready": {...}}    the first App's first window fills the Desktop as far as it can; nothing records yet;
 *                       `sound` says whether this macOS lets the helper record the Apps' Sound
 *   {"started": {...}}  the first frame is written; `epochMs` is its wall-clock time
 *   {"stopped": {...}}  the Source is complete; `frames`, `windows`, the Sound's format (`audio`, null before
 *                       macOS 14.2, with `audioError` when the Apps' Sound could not be recorded) and what the
 *                       Observer saw are the sidecar
 *   {"error": {...}}    then the helper exits
 * Once ready, a line with an `id` is a request of the Director's (Controller), answered with
 * {"id", "reply"} or, when it cannot be done, {"id", "failed": message}; `{"windowsSoFar": {}}` asks
 * for the windows over time so far, as the sidecar's `windows`, so the Director sees the Dialogs that showed.
 * Closing stdin ends the Source and quits the Apps, as `stop` does.
 */
final class Recorder: NSObject, SCStreamOutput, SCStreamDelegate {
  static func main() {
    let recorder = Recorder()
    Task { @MainActor in await recorder.run() }
    NSApplication.shared.run()
  }

  private var request: Request!
  /** The Take's Apps, in the request's order, once started, and their names. */
  private var running: [NSRunningApplication] = []
  private var names: [String] = []
  /** The Apps the user started, by index: never quit, and their windows' frames, to put back after the Take. */
  private var users: Set<Int> = []
  private var putBack: [(AXUIElement, CGRect)] = []
  private var desktop = CGRect.zero
  /** The sharpest display's usable area, in global points, its name, and the first App's first window, once launched. */
  private var usable = CGRect.zero
  private var displayName = ""
  private var first: AXUIElement?
  private var bundles: [Bundle?] = []
  private var scale = 2.0
  private var stream: SCStream?
  private var writer: AVAssetWriter?
  private var input: AVAssetWriterInput?
  private var adaptor: AVAssetWriterInputPixelBufferAdaptor?
  private var tracker: WindowTracker?
  private let frames = DispatchQueue(label: "cuetake.frames")
  // Read and written on the frames queue.
  private var firstTime: CMTime?
  private var latest: CVPixelBuffer?
  private var times: [[Double]] = []
  private var dropped = 0
  private var startedAt: CheckedContinuation<Double, Never>?
  private var failure: String?
  private var stopping = false
  /** Other apps' windows the capture leaves out, and whether a newer list is being fetched or wanted. */
  private var excluded: Set<UInt32> = []
  private var refreshing = false, refreshAgain = false
  private var display: SCDisplay?
  private var controller: Controller?
  private var observer: Observer?
  /** The Apps' Sound (AppSound), recorded into the Source from macOS 14.2 on. */
  private var sound: AnyObject?

  private let commands = commandLines()

  @MainActor private func run() async {
    var lines = commands.makeAsyncIterator()
    guard let first = await lines.next(), let request = try? JSONDecoder().decode(Request.self, from: Data(first.utf8)) else { fail("request", "cuetake-capture record expects a request line") }
    self.request = request
    guard CGPreflightScreenCaptureAccess() else { fail("screen-recording", "The app CueTake runs in has no Screen Recording grant; run cuetake doctor, which names it") }
    guard AXIsProcessTrusted() else { fail("accessibility", "The app CueTake runs in has no Accessibility grant; run cuetake doctor, which names it") }
    guard CGPreflightListenEventAccess() else { fail("input-monitoring", "The app CueTake runs in has no Input Monitoring grant, which tells the Director's input from a person's; run cuetake doctor, which names it") }
    do {
      emit(["launched": try await launch()])
      guard let line = await lines.next(), let placement = try? JSONDecoder().decode(Placement.self, from: Data(line.utf8)) else {
        throw Refusal("desktop", "No Desktop was placed after the Apps started")
      }
      emit(["ready": try await lay(placement.desktop)])
      while let line = await lines.next() {
        guard let message = (try? JSONSerialization.jsonObject(with: Data(line.utf8))) as? [String: Any] else { continue }
        if let id = message["id"] as? Int {
          if message["windowsSoFar"] != nil { emit(["id": id, "reply": tracker?.track(settled: false) ?? []]); continue }
          do { emit(["id": id, "reply": try controller!.handle(message)]) }
          catch { emit(["id": id, "failed": (error as? Refusal)?.message ?? "\(error)"]) }
        }
        else if message["start"] != nil { emit(["started": ["epochMs": try await start()]]) }
        else if message["stop"] != nil { break }
      }
      emit(["stopped": try await stop()])
      exit(0)
    } catch {
      let refusal = error as? Refusal
      await quitApp()
      fail(refusal?.code ?? "capture", failure ?? refusal?.message ?? "\(error)")
    }
  }

  // MARK: Launch

  /**
   * Starts the Apps, waits for each one's first standard window, and tries to make the first App's fill
   * the usable area of the sharpest display; the others stay where they put theirs. Returns that area's
   * size and the window's frame in it, from which the CLI places the Desktop (`desktopFor`). An App the
   * user already runs stops the Take unless they agreed to record it as it is (`useRunning`): then it is
   * used as it runs, never quit, and its windows are put back when the Take ends.
   */
  @MainActor private func launch() async throws -> [String: Any] {
    guard !request.apps.isEmpty else { throw Refusal("app", "The request names no App") }
    let urls = try request.apps.map { try appURL($0.path) }
    bundles = urls.map { Bundle(url: $0) }
    names = zip(urls, bundles).map { url, bundle in (bundle?.object(forInfoDictionaryKey: "CFBundleName") as? String) ?? url.deletingPathExtension().lastPathComponent }
    let ids = zip(urls, bundles).map { url, bundle in bundle?.bundleIdentifier ?? url.standardizedFileURL.path }
    if let twice = ids.enumerated().first(where: { ids.firstIndex(of: $0.element) != $0.offset }) {
      throw Refusal("app", "\(names[twice.offset]) is named twice in config.app; name each App once")
    }
    let theirs = bundles.map { bundle in bundle?.bundleIdentifier.flatMap { NSRunningApplication.runningApplications(withBundleIdentifier: $0).first { !$0.isTerminated } } }
    let busy = zip(theirs, names).filter { $0.0 != nil }.map(\.1)
    if !busy.isEmpty && request.useRunning != true {
      let one = busy.count == 1, listed = one ? "\(busy[0]) is" : busy.dropLast().joined(separator: ", ") + " and \(busy.last!) are"
      let it = one ? "it" : "them", its = one ? "its" : "their"
      throw Refusal("running", "\(listed) running. Ask the user whether to record \(it) as \(one ? "it is" : "they are"): \(its) windows and data show in the Take, which does not start afresh; CueTake leaves \(it) running and puts \(its) windows back. On yes, record again with --use-running; otherwise ask the user to quit \(it). Never quit \(it) for them.")
    }
    let screen = NSScreen.screens.enumerated().max { $0.element.backingScaleFactor < $1.element.backingScaleFactor || ($0.element.backingScaleFactor == $1.element.backingScaleFactor && $0.offset > $1.offset) }!.element
    scale = Double(screen.backingScaleFactor)
    displayName = screen.localizedName
    // The usable area in global points, whole ones: AppKit's frames count from the primary display's bottom-left.
    let primaryHeight = NSScreen.screens[0].frame.height, visible = screen.visibleFrame
    usable = CGRect(x: visible.minX.rounded(.up), y: (primaryHeight - visible.maxY).rounded(.up), width: visible.width.rounded(.down), height: visible.height.rounded(.down))

    var first: AXUIElement?
    for (i, url) in urls.enumerated() {
      let configuration = NSWorkspace.OpenConfiguration()
      configuration.arguments = request.apps[i].args ?? []
      configuration.activates = true
      configuration.addsToRecentItems = false
      configuration.promptsUserIfNeeded = false
      let app: NSRunningApplication
      if let mine = theirs[i] {
        app = mine
        users.insert(i)
        app.unhide()
      } else { app = try await NSWorkspace.shared.openApplication(at: url, configuration: configuration) }
      running.append(app)
      let window = try await standardWindow(of: app, named: names[i])
      if i == 0 { first = window }
      if theirs[i] != nil { putBack += AX.windows(AXUIElementCreateApplication(app.processIdentifier)).compactMap { w in AX.frame(w).map { (w, $0) } } }
    }
    self.first = first
    AX.setFrame(first!, usable)
    // A window that cannot grow as asked keeps its size; let it settle before reading where it ended.
    try await Task.sleep(nanoseconds: 500_000_000)
    let frame = AX.frame(first!) ?? usable
    return ["display": displayName, "usable": ["width": usable.width, "height": usable.height], "window": rect(frame.offsetBy(dx: -usable.minX, dy: -usable.minY))]
  }

  /**
   * Lays out the Desktop at `placed`, in points of the usable area: the first App's first window fills
   * it as far as it can, the first App ends in front, and the Observer and Controller work in its points.
   */
  @MainActor private func lay(_ placed: Placement.Rect) async throws -> [String: Any] {
    desktop = CGRect(x: usable.minX + placed.x, y: usable.minY + placed.y, width: placed.width, height: placed.height)
    guard usable.contains(desktop), desktop.width >= 1, desktop.height >= 1 else { throw Refusal("desktop", "The Desktop placed at \(Int(placed.x)), \(Int(placed.y)), \(Int(placed.width))×\(Int(placed.height)) points lies outside the usable area of \(displayName)") }
    if AX.frame(first!) != desktop { AX.setFrame(first!, desktop) }
    for app in running { AX.exposeContent(AXUIElementCreateApplication(app.processIdentifier)) }
    running[0].activate()
    let observer = Observer(pids: running.map(\.processIdentifier), desktop: desktop, fps: request.fps)
    self.observer = observer
    controller = Controller(apps: running, desktop: desktop, observer: observer)
    try await Task.sleep(nanoseconds: 500_000_000)
    let frame = AX.frame(first!) ?? desktop
    let apps = running.enumerated().map { i, app -> [String: Any] in ["name": names[i], "bundle": bundles[i]?.bundleIdentifier ?? "", "pid": Int(app.processIdentifier), "running": users.contains(i)] }
    return ["apps": apps, "scale": scale, "display": displayName, "desktop": rect(desktop), "window": rect(frame.offsetBy(dx: -desktop.minX, dy: -desktop.minY)),
            "sound": soundRecordable, "macOS": macOSVersion]
  }

  /** The App's first standard window, waited for: an App may show a dialog first, which the Take must not frame. */
  @MainActor private func standardWindow(of app: NSRunningApplication, named name: String) async throws -> AXUIElement {
    let ax = AXUIElementCreateApplication(app.processIdentifier)
    var others = 0
    for _ in 0..<300 {
      let windows = AX.windows(ax)
      if let window = windows.first(where: { AX.value($0, kAXSubroleAttribute) as? String == kAXStandardWindowSubrole }) { return window }
      others = windows.count
      try await Task.sleep(nanoseconds: 100_000_000)
    }
    throw Refusal("window", others > 0
      ? "\(name) showed a dialog and no window within 30 s. Open it yourself, answer the dialog, quit it, then record again; an App given a document in args may not be allowed to open it."
      : "\(name) opened no window within 30 s; open it yourself to see why, quit it, then record again.")
  }

  private func appURL(_ path: String) throws -> URL {
    if path.hasSuffix(".app") || path.contains("/") {
      let url = URL(fileURLWithPath: path)
      guard FileManager.default.fileExists(atPath: url.path) else { throw Refusal("app", "No App at \(path)") }
      return url
    }
    guard let url = NSWorkspace.shared.urlForApplication(withBundleIdentifier: path) else { throw Refusal("app", "No App with the bundle id \(path)") }
    return url
  }

  // MARK: Capture

  /** Starts recording; returns the wall-clock time of the first frame, in ms since the epoch. */
  @MainActor private func start() async throws -> Double {
    guard !running.isEmpty else { throw Refusal("capture", "No App of the Take is running; record again") }
    if let gone = running.firstIndex(where: \.isTerminated) { throw Refusal("capture", "\(names[gone]) quit before Capture started; record again") }
    // Every window, off screen too, so one that comes on screen later is already left out.
    let content = try await SCShareableContent.excludingDesktopWindows(false, onScreenWindowsOnly: false)
    guard let display = content.displays.first(where: { $0.frame.intersects(desktop) && $0.frame.contains(CGPoint(x: desktop.midX, y: desktop.midY)) }) else { throw Refusal("capture", "No display holds the Desktop, as when a display was disconnected; record again") }
    let config = SCStreamConfiguration()
    config.sourceRect = desktop.offsetBy(dx: -display.frame.minX, dy: -display.frame.minY)
    config.width = Int(desktop.width * scale)
    config.height = Int(desktop.height * scale)
    config.minimumFrameInterval = CMTime(value: 1, timescale: CMTimeScale(request.fps))
    config.showsCursor = false
    config.captureResolution = .best
    config.pixelFormat = kCVPixelFormatType_32BGRA
    config.colorSpaceName = CGColorSpace.sRGB
    // Clear outside the App's windows, so each window's corners can be read before H.264 drops the alpha.
    // Shadows stay: where a menu or sheet lies over a window, its own shadow shows on it, as on the screen.
    config.backgroundColor = CGColor.clear
    config.queueDepth = 6

    let writer = try AVAssetWriter(outputURL: URL(fileURLWithPath: request.source), fileType: .mp4)
    let input = AVAssetWriterInput(mediaType: .video, outputSettings: sourceSettings(width: config.width, height: config.height, fps: request.fps))
    input.expectsMediaDataInRealTime = true
    guard writer.canAdd(input) else { throw Refusal("capture", "The H.264 encoder cannot take \(config.width)×\(config.height)") }
    writer.add(input)
    let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input)
    // The Apps' Sound is a second track of the same Source (ADR 0015).
    if #available(macOS 14.2, *) {
      let sound = AppSound(pids: running.map(\.processIdentifier))
      guard writer.canAdd(sound.input) else { throw Refusal("capture", "The AAC encoder cannot take the Sound at \(Int(sound.rate)) Hz") }
      writer.add(sound.input)
      self.sound = sound
    }
    guard writer.startWriting() else { throw Refusal("capture", "The Source cannot be written: \(writer.error?.localizedDescription ?? "unknown")") }
    self.writer = writer
    self.input = input
    self.adaptor = adaptor
    tracker = WindowTracker(pids: running.map(\.processIdentifier), desktop: desktop)

    // The display less every other app's window, so the Take's windows show in their real order on the one
    // Source, and no other app's does. Not a filter that includes the Apps: macOS then counts each of their
    // windows as shared and draws its sharing capsule where the traffic lights are, on the screen and in the Source.
    let others = otherWindows(content)
    frames.sync { excluded = Set(others.map(\.windowID)) }
    self.display = display
    let filter = SCContentFilter(display: display, excludingWindows: others)
    let stream = SCStream(filter: filter, configuration: config, delegate: self)
    try stream.addStreamOutput(self, type: .screen, sampleHandlerQueue: frames)
    self.stream = stream
    let first = await withCheckedContinuation { continuation in
      frames.sync { startedAt = continuation }
      Task { do { try await stream.startCapture() } catch { frames.sync { failure = "\(error)"; startedAt?.resume(returning: .nan); startedAt = nil } } }
    }
    if first.isNaN { throw Refusal("capture", failure ?? "Capture did not start") }
    let zero = frames.sync { firstTime! }
    if #available(macOS 14.2, *), let sound = sound as? AppSound { sound.begin(zero: zero) }
    try observer?.begin(zero: CMTimeGetSeconds(zero))
    return first
  }

  func stream(_ stream: SCStream, didOutputSampleBuffer sample: CMSampleBuffer, of type: SCStreamOutputType) {
    guard type == .screen, !stopping, let input, let adaptor, let writer,
          let attachments = CMSampleBufferGetSampleAttachmentsArray(sample, createIfNecessary: false) as? [[SCStreamFrameInfo: Any]],
          let info = attachments.first, let raw = info[.status] as? Int, SCFrameStatus(rawValue: raw) == .complete,
          let pixels = CMSampleBufferGetImageBuffer(sample) else { return }
    let time = CMSampleBufferGetPresentationTimeStamp(sample)
    if firstTime == nil {
      firstTime = time
      writer.startSession(atSourceTime: time)
      // The wall clock at this frame: now, less how long ago the frame was presented.
      let ago = CMTimeGetSeconds(CMClockGetTime(CMClockGetHostTimeClock())) - CMTimeGetSeconds(time)
      startedAt?.resume(returning: (Date().timeIntervalSince1970 - ago) * 1000)
      startedAt = nil
    }
    let t = CMTimeGetSeconds(CMTimeSubtract(time, firstTime!)), frameScale = (info[.scaleFactor] as? Double) ?? scale
    if let others = tracker?.sample(t: t, pixels: pixels, scale: frameScale), !others.isSubset(of: excluded) {
      excluded.formUnion(others)
      refreshFilter()
    }
    // Until the stream leaves out another app's new window, about half a second, the Source holds its last frame.
    if refreshing { return }
    nameColors(of: pixels)
    guard input.isReadyForMoreMediaData, adaptor.append(pixels, withPresentationTime: time) else { dropped += 1; return }
    times.append([(t * 1_000_000).rounded() / 1_000_000, frameScale])
    latest = pixels
  }

  /** The windows of every app outside the Take, and windows of no app. */
  private func otherWindows(_ content: SCShareableContent) -> [SCWindow] {
    let pids = Set(running.map(\.processIdentifier))
    return content.windows.filter { window in window.owningApplication.map { !pids.contains($0.processID) } ?? true }
  }

  /**
   * Leaves out the windows another app opened over the Desktop since Capture started, such as an alert;
   * until the stream takes the new filter, no frame is written. On the frames queue.
   */
  private func refreshFilter() {
    guard !refreshing else { refreshAgain = true; return }
    refreshing = true
    Task { @MainActor [self] in
      while true {
        if let content = try? await SCShareableContent.excludingDesktopWindows(false, onScreenWindowsOnly: false), let display, let stream {
          let others = otherWindows(content)
          try? await stream.updateContentFilter(SCContentFilter(display: display, excludingWindows: others))
          frames.sync { excluded.formUnion(others.map(\.windowID)) }
        }
        guard frames.sync(execute: { () -> Bool in
          let again = refreshAgain && !stopping
          refreshAgain = false
          if !again { refreshing = false }
          return again
        }) else { return }
      }
    }
  }

  func stream(_ stream: SCStream, didStopWithError error: Error) {
    frames.async { [self] in failure = "Capture stopped: \(error.localizedDescription)"; startedAt?.resume(returning: .nan); startedAt = nil }
  }

  // MARK: Stop

  /** Finishes the Source at this moment, writes the poster, quits the Apps and returns the sidecar. */
  @MainActor private func stop() async throws -> [String: Any] {
    let end = CMClockGetTime(CMClockGetHostTimeClock())
    let observed = observer?.end() ?? [:]
    try? await stream?.stopCapture()
    let (first, latest, times, dropped) = frames.sync { stopping = true; return (firstTime, self.latest, self.times, self.dropped) }
    if let failure { throw Refusal("capture", failure) }
    guard let first, let writer, let input else { throw Refusal("capture", "Capture recorded no frame: the App showed nothing on the Desktop; check that it opens a window, then record again") }
    // The Sound's track ends with the picture's, silent where the Apps played nothing.
    var audio: Any = NSNull(), audioError: Any = NSNull()
    if #available(macOS 14.2, *), let sound = sound as? AppSound {
      audioError = sound.end(at: end) ?? NSNull()
      audio = sound.settings
    }
    input.markAsFinished()
    // The Source lasts until `stop`, holding its last frame, as long as the Take.
    writer.endSession(atSourceTime: end)
    await writer.finishWriting()
    if writer.status != .completed { throw Refusal("capture", "The Source was not written: \(writer.error?.localizedDescription ?? "unknown")") }
    if let latest { writePoster(latest, to: request.poster) }
    let windows = tracker?.track() ?? []
    await quitApp()
    return ["duration": (CMTimeGetSeconds(CMTimeSubtract(end, first)) * 1000).rounded() / 1000, "frames": times, "dropped": dropped,
            "size": ["width": Int(desktop.width * scale), "height": Int(desktop.height * scale)], "windows": windows,
            "audio": audio, "audioError": audioError].merging(observed) { a, _ in a }
  }

  /**
   * Quits the Apps this Take started, closing any open menu first, and puts back the windows of those
   * the user started. An App that has not quit within 5 s, as one asking to save the document the
   * Scenario changed or holding a dialog open, is forced to: `record` refuses an App already running,
   * so all it would save is what this Take changed.
   */
  @MainActor private func quitApp() async {
    let live = running.enumerated().filter { !users.contains($0.offset) && !$0.element.isTerminated }.map(\.element)
    defer { for (window, frame) in putBack { AX.setFrame(window, frame) }; putBack = [] }
    guard !running.filter({ !$0.isTerminated }).isEmpty else { return }
    if tracker?.menuOpen() ?? WindowTracker(pids: running.map(\.processIdentifier), desktop: desktop).menuOpen() {
      let source = CGEventSource(stateID: .combinedSessionState)
      for down in [true, false] { CGEvent(keyboardEventSource: source, virtualKey: 53, keyDown: down)?.post(tap: .cgSessionEventTap) }
      try? await Task.sleep(nanoseconds: 300_000_000)
    }
    guard !live.isEmpty else { return }
    live.forEach { $0.terminate() }
    for _ in 0..<50 where live.contains(where: { !$0.isTerminated }) { try? await Task.sleep(nanoseconds: 100_000_000) }
    live.filter { !$0.isTerminated }.forEach { $0.forceTerminate() }
    for _ in 0..<20 where live.contains(where: { !$0.isTerminated }) { try? await Task.sleep(nanoseconds: 100_000_000) }
  }
}

/** How a Source is encoded: H.264 at a rate its size and frame rate ask for, without reordering, so each frame keeps its time. */
func sourceSettings(width: Int, height: Int, fps: Int) -> [String: Any] {
  [
    AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: width, AVVideoHeightKey: height,
    AVVideoCompressionPropertiesKey: [
      AVVideoAverageBitRateKey: min(80_000_000, max(8_000_000, width * height * fps / 6)),
      AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel,
      AVVideoExpectedSourceFrameRateKey: fps, AVVideoMaxKeyFrameIntervalKey: fps * 2,
      AVVideoAllowFrameReorderingKey: false,
    ],
    AVVideoColorPropertiesKey: [AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_709_2, AVVideoTransferFunctionKey: AVVideoTransferFunction_ITU_R_709_2, AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_709_2],
  ]
}

/**
 Names the colors of a frame of the Source BT.709, as the Source itself is. Its values are sRGB's, and everything that
 shows a video takes its values as those. Named sRGB, the encoder would turn them into BT.709's, which darkens the
 middle grays by up to 14 of 255.
 */
func nameColors(of pixels: CVPixelBuffer) {
  CVBufferRemoveAttachment(pixels, kCVImageBufferCGColorSpaceKey)
  for (key, value) in [(kCVImageBufferColorPrimariesKey, kCVImageBufferColorPrimaries_ITU_R_709_2), (kCVImageBufferTransferFunctionKey, kCVImageBufferTransferFunction_ITU_R_709_2),
    (kCVImageBufferYCbCrMatrixKey, kCVImageBufferYCbCrMatrix_ITU_R_709_2)] { CVBufferSetAttachment(pixels, key, value, .shouldPropagate) }
}

/** Writes `pixels`, whose values are sRGB's, to `path` as a PNG, for the Take's poster. */
func writePoster(_ pixels: CVPixelBuffer, to path: String) {
  try? CIContext().writePNGRepresentation(of: CIImage(cvPixelBuffer: pixels, options: [.colorSpace: CGColorSpace(name: CGColorSpace.sRGB)!]), to: URL(fileURLWithPath: path), format: .RGBA8, colorSpace: CGColorSpace(name: CGColorSpace.sRGB)!)
}

/** Lines the Node CLI writes to stdin, as they come, until it closes it. */
func commandLines() -> AsyncStream<String> {
  AsyncStream { continuation in
    Thread.detachNewThread {
      while let line = readLine() { continuation.yield(line.trimmingCharacters(in: .whitespaces)) }
      continuation.finish()
    }
  }
}

/** A failure the Node CLI shows as it is. */
struct Refusal: Error {
  let code: String, message: String
  init(_ code: String, _ message: String) { self.code = code; self.message = message }
}

/** A rectangle as JSON takes it. */
func rect(_ r: CGRect) -> [String: Double] { ["x": Double(r.minX), "y": Double(r.minY), "width": Double(r.width), "height": Double(r.height)] }
