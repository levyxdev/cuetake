import AppKit
import AVFoundation
import SimulatorBridge

/** What `simulator` reads first: the booted device, the Xcode that runs it, the frame rate, and where the Source and poster go. */
private struct SimulatorRequest: Decodable { let device: String; let developer: String; let fps: Int; let source: String; let poster: String }
/** What `simulator` reads once the App was launched: its process on the device. */
private struct LaunchedApp: Decodable { struct App: Decodable { let bundle: String; let pid: Int32 }; let app: App }

/**
 * `cuetake-capture simulator`: records the screen of a booted device of the iOS Simulator between `start`
 * and `stop`, each a JSON line on stdin (ADR 0026). The Node CLI boots the device and launches the App
 * (src/simulator.js); no window of the Simulator's is needed, nor any grant. Replies, one JSON line each:
 *   {"launched": {}}    the device is reached and took a first touch that presses nothing, so it goes on
 *                       taking this helper's touches; the CLI launches the App and answers {"app": {bundle, pid}}
 *   {"ready": {...}}    the App is in front, `name` its name there; `desktop` is its screen in points, `scale` the pixels to each, `pixels` the Source's size
 *   {"started": {...}}  the first frame is written; `epochMs` is its wall-clock time
 *   {"stopped": {...}}  the Source is complete; its `duration`, `frames`, `dropped` and `size` are the sidecar
 *   {"error": {...}}    then the helper exits
 * Once ready, a line with an `id` is a request of the Director's (Phone), answered as `record` answers one.
 */
final class SimulatorRecorder {
  static func main() {
    let recorder = SimulatorRecorder()
    Task { @MainActor in await recorder.run() }
    NSApplication.shared.run()
  }

  private var request: SimulatorRequest!
  private var bridge: SimulatorBridge!
  private var phone: Phone?
  private var writer: AVAssetWriter?
  private var input: AVAssetWriterInput?
  private var adaptor: AVAssetWriterInputPixelBufferAdaptor?
  /** The Source's size: the screen's, with a side of an odd number of pixels, which H.264 cannot hold, one longer. */
  private var width = 0, height = 0
  private var scale = 1.0
  private let frames = DispatchQueue(label: "cuetake.simulator.frames", qos: .userInteractive)
  // Read and written on the frames queue.
  private var zero: Double?
  private var last = 0.0
  private var latest: CVPixelBuffer?
  private var times: [[Double]] = []
  private var dropped = 0

  @MainActor private func run() async {
    var lines = commandLines().makeAsyncIterator()
    guard let first = await lines.next(), let request = try? JSONDecoder().decode(SimulatorRequest.self, from: Data(first.utf8)) else { fail("request", "cuetake-capture simulator expects a request line") }
    self.request = request
    do {
      bridge = try SimulatorBridge(udid: request.device, developer: request.developer)
      let phone = Phone(bridge)
      self.phone = phone
      try await phone.claimInput()
      emit(["launched": [:] as [String: Any]])
      guard let line = await lines.next(), let launched = try? JSONDecoder().decode(LaunchedApp.self, from: Data(line.utf8)) else { throw Refusal("app", "No App was launched on the Simulator's device") }
      emit(["ready": try await meet(launched.app)])
      while let line = await lines.next() {
        guard let message = (try? JSONSerialization.jsonObject(with: Data(line.utf8))) as? [String: Any] else { continue }
        if let id = message["id"] as? Int {
          do { emit(["id": id, "reply": try await phone.handle(message)]) }
          catch { emit(["id": id, "failed": (error as? Refusal)?.message ?? "\(error)"]) }
        }
        else if message["start"] != nil { emit(["started": ["epochMs": try start()]]) }
        else if message["stop"] != nil { emit(["stopped": try await stop()]); break }
      }
      exit(0)
    } catch { fail((error as? Refusal)?.code ?? "simulator", (error as? Refusal)?.message ?? error.localizedDescription) }
  }

  /** Waits for the App to come in front, and measures its screen. */
  @MainActor private func meet(_ app: LaunchedApp.App) async throws -> [String: Any] {
    guard let phone else { throw Refusal("simulator", "No device") }
    var frame = CGRect.zero, name = ""
    for _ in 0..<300 {
      if let front = bridge.frontApp(), bridge.process(of: front) == app.pid { frame = front.accessibilityFrame(); name = front.accessibilityLabel() ?? app.bundle }
      if frame.width > 0 { break }
      try await Task.sleep(nanoseconds: 100_000_000)
    }
    guard frame.width > 0 else { throw Refusal("app", "\(app.bundle) did not come in front on the Simulator's device within 30 s; launch it there yourself to see why, then record again") }
    let screen = bridge.screen
    scale = Double(screen.height) / frame.height
    guard abs(Double(screen.width) / frame.width - scale) < 0.02 else { throw Refusal("app", "\(app.bundle) does not fill the screen upright, \(Int(frame.width))×\(Int(frame.height)) points: CueTake records an iPhone or iPad held upright") }
    width = screen.width + screen.width % 2
    height = screen.height + screen.height % 2
    phone.screen = frame.size
    // The points the Source covers: the screen's, and what an odd side was made longer by.
    let desktop = CGRect(x: 0, y: 0, width: Double(width) / scale, height: Double(height) / scale)
    phone.desktop = desktop.size
    // The first questions hold an App up for a quarter of a second, which would show in the Take.
    try phone.warm()
    return ["name": name, "desktop": rect(desktop), "scale": scale, "pixels": ["width": width, "height": height]]
  }

  // MARK: Capture

  private static func now() -> Double { CMTimeGetSeconds(CMClockGetTime(CMClockGetHostTimeClock())) }
  private static func time(_ seconds: Double) -> CMTime { CMTime(seconds: seconds, preferredTimescale: 1_000_000) }

  /** Starts recording with the screen as it is; returns the wall-clock time of that first frame, in ms since the epoch. */
  @MainActor private func start() throws -> Double {
    let writer = try AVAssetWriter(outputURL: URL(fileURLWithPath: request.source), fileType: .mp4)
    let input = AVAssetWriterInput(mediaType: .video, outputSettings: sourceSettings(width: width, height: height, fps: request.fps))
    input.expectsMediaDataInRealTime = true
    let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: [
      kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA, kCVPixelBufferWidthKey as String: width, kCVPixelBufferHeightKey as String: height,
      kCVPixelBufferIOSurfacePropertiesKey as String: [:] as [String: Any],
    ])
    guard writer.canAdd(input) else { throw Refusal("capture", "The H.264 encoder cannot take \(width)×\(height)") }
    writer.add(input)
    guard writer.startWriting() else { throw Refusal("capture", "The Source cannot be written: \(writer.error?.localizedDescription ?? "unknown")") }
    (self.writer, self.input, self.adaptor) = (writer, input, adaptor)
    let zero = SimulatorRecorder.now(), epochMs = Date().timeIntervalSince1970 * 1000
    writer.startSession(atSourceTime: SimulatorRecorder.time(zero))
    // The device says nothing while its screen holds still, so the first frame is what it shows now.
    let first = copy()
    frames.sync {
      self.zero = zero
      if let first { append(first, at: zero) }
    }
    bridge.onChange { [weak self] in
      guard let self else { return }
      // The time first: copying the screen takes a millisecond or two. It is copied here, before the device draws its next frame over it.
      let at = SimulatorRecorder.now(), pixels = self.copy()
      self.frames.async { if let pixels { self.append(pixels, at: at) } else { self.dropped += 1 } }
    }
    return epochMs
  }

  /** The screen as it is now, in a buffer of the Source's size, the last column and row repeated where that is one longer. */
  private func copy() -> CVPixelBuffer? {
    var made: CVPixelBuffer?
    guard let pool = adaptor?.pixelBufferPool, CVPixelBufferPoolCreatePixelBuffer(nil, pool, &made) == kCVReturnSuccess, let pixels = made else { return nil }
    let screen = bridge.screen
    screen.lock(options: .readOnly, seed: nil)
    CVPixelBufferLockBaseAddress(pixels, [])
    defer { CVPixelBufferUnlockBaseAddress(pixels, []); screen.unlock(options: .readOnly, seed: nil) }
    guard let to = CVPixelBufferGetBaseAddress(pixels) else { return nil }
    let from = screen.baseAddress, bytes = CVPixelBufferGetBytesPerRow(pixels), columns = min(screen.width, width)
    for y in 0..<height {
      let row = to + y * bytes
      memcpy(row, from + min(y, screen.height - 1) * screen.bytesPerRow, columns * 4)
      if columns < width { memcpy(row + columns * 4, row + (columns - 1) * 4, 4) }
    }
    // Its values are sRGB's, and everything that shows a video takes its values as those. Named sRGB here, the encoder
    // would turn them into BT.709's, which darkens the middle grays by up to 14 of 255.
    for (key, value) in [(kCVImageBufferColorPrimariesKey, kCVImageBufferColorPrimaries_ITU_R_709_2), (kCVImageBufferTransferFunctionKey, kCVImageBufferTransferFunction_ITU_R_709_2),
      (kCVImageBufferYCbCrMatrixKey, kCVImageBufferYCbCrMatrix_ITU_R_709_2)] { CVBufferSetAttachment(pixels, key, value, .shouldPropagate) }
    return pixels
  }

  /** Writes a frame, on the frames queue; at 30 frames a second, only every other of the device's 60. */
  private func append(_ pixels: CVPixelBuffer, at: Double) {
    guard let zero, let input, let adaptor else { return }
    guard times.isEmpty || at - last > 0.6 / Double(request.fps) else { latest = pixels; return }
    guard input.isReadyForMoreMediaData, adaptor.append(pixels, withPresentationTime: SimulatorRecorder.time(at)) else { dropped += 1; return }
    last = at
    latest = pixels
    times.append([((at - zero) * 1_000_000).rounded() / 1_000_000, scale])
  }

  /** Finishes the Source at this moment, writes the poster and returns the sidecar. */
  @MainActor private func stop() async throws -> [String: Any] {
    let end = SimulatorRecorder.now()
    let (zero, latest, times, dropped) = frames.sync { () -> (Double?, CVPixelBuffer?, [[Double]], Int) in
      defer { self.zero = nil }
      return (self.zero, self.latest, self.times, self.dropped)
    }
    guard let zero, let writer, let input, !times.isEmpty else { throw Refusal("capture", "Capture recorded no frame of the Simulator's screen; record again") }
    input.markAsFinished()
    // The Source lasts until `stop`, holding its last frame, as long as the Take.
    writer.endSession(atSourceTime: SimulatorRecorder.time(end))
    await writer.finishWriting()
    if writer.status != .completed { throw Refusal("capture", "The Source was not written: \(writer.error?.localizedDescription ?? "unknown")") }
    if let latest { writePoster(latest, to: request.poster) }
    return ["duration": ((end - zero) * 1000).rounded() / 1000, "frames": times, "dropped": dropped, "size": ["width": width, "height": height]]
  }
}

/**
 * What the Director asks of an App in the Simulator, answered as Controller answers for macOS Apps, in
 * points of the device's screen: its elements by role and name, and touches and keys. The App in front, or
 * a system alert over it, is the one window, filling the screen. There is one finger, so a move while it is
 * up only moves the Cursor.
 */
@MainActor final class Phone {
  private let bridge: SimulatorBridge
  /** The screen in points, and what the Source covers of them (SimulatorRecorder.meet). */
  var screen = CGSize(width: 1, height: 1), desktop = CGSize(width: 1, height: 1)
  /** Elements by ref, for the whole Take; `known` finds an element's ref again by what the device names it, so it has one ref. */
  private var elements: [Int: NSAccessibilityElement] = [:]
  private var known: [String: Int] = [:]
  /** The ref of what holds each element, as the last walk that met it found. */
  private var parents: [Int: Int] = [:]
  private var pressed = false

  init(_ bridge: SimulatorBridge) { self.bridge = bridge }

  func handle(_ message: [String: Any]) async throws -> Any {
    if message["windows"] != nil { return [try window()] }
    // One window that never changes, as `record` tells its windows.
    if message["windowsSoFar"] != nil { return [["t": 0, "shown": [["id": 1, "app": 0, "layer": 0, "x": 0, "y": 0, "width": Double(desktop.width), "height": Double(desktop.height), "radius": 0] as [String: Any]]] as [String: Any]] }
    if let find = message["find"] as? [String: Any] { return try self.find(find) }
    if let read = message["read"] as? [String: Any] { return try self.read(element(read["ref"])) }
    if let text = message["textOf"] as? [String: Any] { return ["text": try element(text["ref"]).accessibilityValue() as? String ?? "", "visible": NSNull()] }
    if let text = message["textBounds"] as? [String: Any] {
      let element = try element(text["ref"])
      return (text["ranges"] as? [[String: Any]] ?? []).map { range -> Any in
        let box = element.accessibilityFrame(for: NSRange(location: range["location"] as? Int ?? 0, length: range["length"] as? Int ?? 0))
        return box.width > 0 && box.height > 0 ? rect(box) : NSNull()
      }
    }
    // Neither the size of a text nor what scrolls is told by the device.
    if message["fontSize"] != nil { return ["size": NSNull()] }
    if message["containers"] != nil { return [] as [Any] }
    if let held = message["ancestors"] as? [String: Any], let ref = held["ref"] as? Int { return try ancestors(ref).map { ["ref": $0, "role": role(try element($0)), "frame": rect(try element($0).accessibilityFrame())] as [String: Any] } }
    if let ends = message["holding"] as? [String: Any] { return try holding(ends) }
    if message["focused"] != nil { return try focused() }
    if let move = message["move"] as? [String: Any] { if pressed { try await touch(.move, move) }; return [:] as [String: Any] }
    if let down = message["down"] as? [String: Any] {
      let at = point(down)
      guard at.x >= 0, at.y >= 0, at.x < screen.width, at.y < screen.height else { return ["nothing": true] }
      try await touch(.down, down)
      pressed = true
      return [:] as [String: Any]
    }
    if let up = message["up"] as? [String: Any] { pressed = false; try await touch(.up, up); return [:] as [String: Any] }
    if let key = message["key"] as? [String: Any] { try await self.key(key); return [:] as [String: Any] }
    if let text = message["text"] as? String { try await type(text); return [:] as [String: Any] }
    throw Refusal("request", "An App in the Simulator does not answer \(message.keys.filter { $0 != "id" }.sorted().joined(separator: ", "))")
  }

  // MARK: Accessibility

  private func ref(_ element: NSAccessibilityElement) -> Int {
    let identity = bridge.identity(of: element)
    if let ref = known[identity] { elements[ref] = element; return ref }
    let ref = elements.count + 1
    elements[ref] = element
    known[identity] = ref
    return ref
  }

  private func element(_ ref: Any?) throws -> NSAccessibilityElement {
    guard let ref = ref as? Int, let element = elements[ref] else { throw Refusal("request", "No element \(String(describing: ref)); resolve the locator again") }
    return element
  }

  private func front() throws -> NSAccessibilityElement {
    guard let front = bridge.frontApp() else { throw Refusal("app", "No App is in front on the Simulator's device") }
    return front
  }

  private func role(_ element: NSAccessibilityElement) -> String { element.accessibilityRole()?.rawValue ?? "" }

  /** The App in front as its window: it fills the screen. */
  private func window() throws -> [String: Any] {
    let front = try front()
    return ["ref": ref(front), "app": 0, "role": "AXWindow", "subrole": "AXStandardWindow", "title": front.accessibilityLabel() ?? "", "description": "", "label": "", "identifier": "",
            "main": true, "focused": true, "frame": rect(CGRect(origin: .zero, size: desktop))]
  }

  private func summary(_ element: NSAccessibilityElement) -> [String: Any] {
    ["ref": ref(element), "role": role(element), "subrole": orNull(element.accessibilitySubrole()?.rawValue), "title": element.accessibilityTitle() ?? "", "description": element.accessibilityLabel() ?? "",
     "label": "", "identifier": element.accessibilityIdentifier() ?? "", "frame": rect(element.accessibilityFrame())]
  }

  /** Calls `visit` with each element inside `root` and its parent, depth first. */
  private func walk(_ root: NSAccessibilityElement, _ visit: (NSAccessibilityElement, Int) -> Void) {
    var count = 0
    func into(_ element: NSAccessibilityElement, _ depth: Int) {
      let holder = ref(element)
      for child in bridge.children(of: element) where count < 5_000 {
        count += 1
        parents[ref(child)] = holder
        visit(child, holder)
        if depth < 64 { into(child, depth + 1) }
      }
    }
    into(root, 0)
  }

  /** The descendants of `within`, as Controller's find gives them. */
  private func find(_ query: [String: Any]) throws -> [[String: Any]] {
    let roles = (query["roles"] as? [[String: Any]])?.map { ($0["role"] as? String ?? "", $0["subrole"] as? String) }
    let identifier = query["identifier"] as? String, values = query["values"] as? Bool ?? false
    var found: [[String: Any]] = []
    walk(try element(query["within"])) { element, parent in
      if let roles {
        let role = self.role(element)
        guard roles.contains(where: { $0.0 == role && ($0.1 == nil || $0.1 == element.accessibilitySubrole()?.rawValue) }) else { return }
      }
      if let identifier, element.accessibilityIdentifier() != identifier { return }
      var one = summary(element)
      one["parent"] = parent
      if values { one["value"] = json(element.accessibilityValue()) }
      found.append(one)
    }
    return found
  }

  /** Asks every element of the App in front what a Take asks. */
  func warm() throws { _ = try find(["within": ref(try front()), "values": true]) }

  /** The refs of what holds an element, innermost first. */
  private func ancestors(_ ref: Int) throws -> [Int] { Array(sequence(first: ref) { self.parents[$0] }.dropFirst()) }

  private func json(_ value: Any?) -> Any { (value as? String) ?? (value as? NSNumber) ?? NSNull() }

  private func read(_ element: NSAccessibilityElement) throws -> [String: Any] {
    let value = element.accessibilityValue()
    var texts = [value as? String ?? ""].filter { !$0.isEmpty }
    if texts.isEmpty { walk(element) { child, _ in if self.role(child) == "AXStaticText", let text = child.accessibilityValue() as? String ?? child.accessibilityLabel(), !text.isEmpty { texts.append(text) } } }
    if texts.isEmpty, role(element) == "AXStaticText" { texts = [element.accessibilityLabel() ?? ""] }
    return ["value": json(value), "text": texts.joined(separator: "\n"), "frame": rect(element.accessibilityFrame())]
  }

  private func focused() throws -> [String: Any] {
    var found: NSAccessibilityElement?
    walk(try front()) { element, _ in if found == nil, element.isAccessibilityFocused() { found = element } }
    guard let found else { return ["ref": NSNull(), "role": NSNull(), "subrole": NSNull()] }
    return ["ref": ref(found), "role": role(found), "subrole": orNull(found.accessibilitySubrole()?.rawValue)]
  }

  /** The smallest element holding both ends of a drag, as { frame }, the whole screen where none smaller does. */
  private func holding(_ ends: [String: Any]) throws -> Any {
    let from = point(ends["from"] as? [String: Any] ?? [:]), to = point(ends["to"] as? [String: Any] ?? [:])
    var smallest = CGRect(origin: .zero, size: desktop)
    walk(try front()) { element, _ in
      let frame = element.accessibilityFrame()
      if frame.contains(from), frame.contains(to), frame.width * frame.height < smallest.width * smallest.height { smallest = frame }
    }
    return ["frame": rect(smallest)]
  }

  // MARK: Input

  private func point(_ message: [String: Any]) -> CGPoint { CGPoint(x: message["x"] as? Double ?? 0, y: message["y"] as? Double ?? 0) }

  /**
   * Sends a touch that lifts where nothing was pressed, and a key released that was not held. The device's
   * own input service, once it starts, takes over from any touch screen that was never used: this one now was.
   */
  func claimInput() async throws {
    try await touch(.up, ["x": 0.5, "y": 0.5])
    bridge.key(0xE1, down: false)
    // The device reads it on its own time; nothing says when.
    try await Task.sleep(nanoseconds: 300_000_000)
  }

  /** Sends a touch. The Simulator takes a move only 16 ms after the last touch, so one that comes a little sooner waits. */
  private func touch(_ phase: TouchPhase, _ message: [String: Any]) async throws {
    let at = point(message)
    for _ in 0..<50 {
      if bridge.touch(phase, at: at, size: screen) { return }
      try await Task.sleep(nanoseconds: 1_000_000)
    }
    throw Refusal("input", "The Simulator took no touch")
  }

  /** The key a USB keyboard sends for each macOS key code the Director presses (src/mac-keys.js), and for each modifier. */
  private static let usages: [Int: UInt32] = [
    0: 4, 11: 5, 8: 6, 2: 7, 14: 8, 3: 9, 5: 10, 4: 11, 34: 12, 38: 13, 40: 14, 37: 15, 46: 16, 45: 17, 31: 18, 35: 19, 12: 20, 15: 21, 1: 22, 17: 23, 32: 24, 9: 25, 13: 26, 7: 27, 16: 28, 6: 29,
    18: 30, 19: 31, 20: 32, 21: 33, 23: 34, 22: 35, 26: 36, 28: 37, 25: 38, 29: 39,
    36: 40, 53: 41, 51: 42, 48: 43, 49: 44, 27: 45, 24: 46, 33: 47, 30: 48, 42: 49, 41: 51, 39: 52, 50: 53, 43: 54, 47: 55, 44: 56,
    122: 58, 120: 59, 99: 60, 118: 61, 96: 62, 97: 63, 98: 64, 100: 65, 101: 66, 109: 67, 103: 68, 111: 69,
    115: 74, 116: 75, 117: 76, 119: 77, 121: 78, 124: 79, 123: 80, 125: 81, 126: 82,
  ]
  /** How long a typed key is held, in nanoseconds. */
  private static let keyHeld: UInt64 = 15_000_000
  private static let modifiers: [String: UInt32] = ["control": 0xE0, "shift": 0xE1, "option": 0xE2, "command": 0xE3]
  /** The characters of a US keyboard, unshifted and shifted, from usage 4 on in the order of its usages; a space where a usage types none. */
  private static let characters: [Character: (usage: UInt32, shift: Bool)] = {
    var keys: [Character: (usage: UInt32, shift: Bool)] = [:]
    for (row, shift) in [("abcdefghijklmnopqrstuvwxyz1234567890     -=[]\\ ;'`,./", false), ("ABCDEFGHIJKLMNOPQRSTUVWXYZ!@#$%^&*()     _+{}| :\"~<>?", true)] {
      for (i, character) in row.enumerated() where character != " " { keys[character] = (UInt32(4 + i), shift) }
    }
    keys[" "] = (44, false)
    return keys
  }()

  /** Lets go of modifiers, last first. Twice: at times the device goes on holding one let go of once, and a second release does nothing else. */
  private func release(_ held: [UInt32]) async throws {
    for _ in 0..<2 {
      held.reversed().forEach { bridge.key($0, down: false) }
      if !held.isEmpty { try await Task.sleep(nanoseconds: Phone.keyHeld) }
    }
  }

  private func key(_ message: [String: Any]) async throws {
    guard let usage = Phone.usages[message["keyCode"] as? Int ?? -1] else { throw Refusal("input", "The Simulator's keyboard has no such key") }
    let down = message["down"] as? Bool ?? true, held = (message["modifiers"] as? [String] ?? []).compactMap { Phone.modifiers[$0] }
    if down { held.forEach { bridge.key($0, down: true) } }
    bridge.key(usage, down: down)
    if !down { try await release(held) }
  }

  private func type(_ text: String) async throws {
    for character in text {
      guard let (usage, shift) = Phone.characters[character] else { throw Refusal("input", "The Simulator's keyboard is a US one and cannot type '\(character)'; type what is on it, or have the App start with the text already there") }
      if shift { bridge.key(0xE1, down: true) }
      bridge.key(usage, down: true)
      try await Task.sleep(nanoseconds: Phone.keyHeld)
      bridge.key(usage, down: false)
      if shift { try await release([0xE1]) }
    }
  }

  // MARK: Tree

  /** The App in front as `printTree` lists a macOS App. */
  func tree() throws -> [String: Any] {
    var count = 0
    func node(_ element: NSAccessibilityElement, _ depth: Int) -> [String: Any] {
      count += 1
      var out = summary(element)
      if let value = element.accessibilityValue() as? String { out["value"] = String(value.prefix(80)) } else if let value = element.accessibilityValue() as? NSNumber { out["value"] = value }
      out["children"] = depth < 64 ? bridge.children(of: element).compactMap { count < 5_000 ? node($0, depth + 1) : nil } : []
      return out
    }
    let front = try front()
    screen = front.accessibilityFrame().size
    desktop = screen
    let name = front.accessibilityLabel() ?? ""
    return ["app": name, "bundle": "", "windows": [try window().merging(["children": bridge.children(of: front).map { node($0, 1) }]) { a, _ in a }], "truncated": count >= 5_000]
  }
}

/** `cuetake-capture simulator-tree <device> <developer>`: prints the tree of the App in front on a booted device, as `tree` prints a macOS App's. It only reads. */
@MainActor func printSimulatorTree(_ device: String, _ developer: String) -> Never {
  do {
    let bridge = try SimulatorBridge(udid: device, developer: developer), phone = Phone(bridge)
    // The first question after an App starts may find no App in front yet.
    for _ in 0..<30 where bridge.frontApp() == nil { Thread.sleep(forTimeInterval: 0.1) }
    emit(try phone.tree())
    exit(0)
  } catch { fail((error as? Refusal)?.code ?? "simulator", (error as? Refusal)?.message ?? error.localizedDescription) }
}
