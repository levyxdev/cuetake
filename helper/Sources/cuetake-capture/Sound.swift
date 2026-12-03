import AudioToolbox
import AVFoundation
import CoreAudio

/** Whether this macOS has Core Audio process taps, which record an App's Sound (ADR 0015). */
let soundRecordable = ProcessInfo.processInfo.isOperatingSystemAtLeast(OperatingSystemVersion(majorVersion: 14, minorVersion: 2, patchVersion: 0))

/** This macOS's version, as people name it, such as 14.1 or 27.2.1. */
var macOSVersion: String {
  let v = ProcessInfo.processInfo.operatingSystemVersion
  return "\(v.majorVersion).\(v.minorVersion)" + (v.patchVersion > 0 ? ".\(v.patchVersion)" : "")
}

/** The device the Apps play to, unless they choose another. */
private func defaultOutputDevice() -> AudioObjectID {
  property(AudioObjectID(kAudioObjectSystemObject), kAudioHardwarePropertyDefaultOutputDevice, AudioObjectID(kAudioObjectUnknown))
}

/** The default output device's sample rate in Hz, which the aggregate device and so the taps' buffers take; 48 kHz when unknown. */
func outputSampleRate() -> Double {
  let rate: Float64 = property(defaultOutputDevice(), kAudioDevicePropertyNominalSampleRate, 0)
  return rate > 0 ? rate : 48_000
}

/** A plain-data property of a Core Audio object, or `fallback` when it cannot be read. */
private func property<T>(_ object: AudioObjectID, _ selector: AudioObjectPropertySelector, _ fallback: T) -> T {
  var address = address(selector)
  var value = fallback, size = UInt32(MemoryLayout<T>.size)
  let status = withUnsafeMutablePointer(to: &value) { AudioObjectGetPropertyData(object, &address, 0, nil, &size, $0) }
  return status == noErr ? value : fallback
}

/** Where a global property of a Core Audio object is read or written. */
private func address(_ selector: AudioObjectPropertySelector) -> AudioObjectPropertyAddress {
  AudioObjectPropertyAddress(mSelector: selector, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
}

/**
 * Records the Sound of the Take's Apps into the Desktop's Source, as an audio track beside the picture
 * (ADR 0015). Core Audio process taps hear every process working for an App, the App itself or one it
 * is responsible for, such as a web view's GPU process or an Electron App's helper, and nothing else;
 * each tap is muted while tapped, so the speakers stay quiet. The taps sit in one private aggregate
 * device on the default output device, read by one IOProc that mixes their buffers. A process that
 * starts playing later gets a tap of its own, added to the running device, since Core Audio refuses to
 * change an existing tap's processes.
 *
 * Each buffer is placed by its host time against the Source's first frame, on the same clock, so no
 * correction is applied. Silence fills the track before the first buffer, where none arrive, and to the
 * end of the Take, so it is as long as the picture; while none arrive it keeps the track at most `behind`
 * seconds behind the host clock, so the writer, which interleaves the tracks, never waits on it.
 */
@available(macOS 14.2, *)
final class AppSound: @unchecked Sendable {
  /** Seconds starting the aggregate device may take: one a killed helper left behind has been seen to hang. */
  private static let startTimeout = 3.0
  /** How far behind the host clock the track is kept with silence while no buffer arrives, in seconds. */
  private static let behind = 0.3

  let input: AVAssetWriterInput
  let rate: Double
  private let apps: Set<pid_t>
  private let format: CMAudioFormatDescription
  private let control = DispatchQueue(label: "cuetake.sound")
  private let io = DispatchQueue(label: "cuetake.sound.io")
  // On the control queue.
  private var tapped: Set<AudioObjectID> = []
  private var taps: [(id: AudioObjectID, uuid: UUID)] = []
  private var device = AudioObjectID(kAudioObjectUnknown)
  private var proc: AudioDeviceIOProcID?
  private var hung = false
  /** How many of the device's input buffers are the output device's own, such as an audio interface's microphone, before the taps'. */
  private var ownInputs = 0
  private var listener: AudioObjectPropertyListenerBlock?
  // On the io queue; `ownInputs` is set before the device starts.
  private var zero = CMTime.invalid
  private var written: Int64 = 0
  private var finished = false
  private var timer: DispatchSourceTimer?
  private var failure: String?

  /** Whether `pid` works for one of the Take's Apps: it is one, or one is responsible for it. */
  private func worksForApp(_ pid: pid_t) -> Bool { apps.contains(pid) || apps.contains(responsible(for: pid)) }

  /**
   * An audio track for `pids`' Sound, in AAC, to add to the Source's writer before it starts writing:
   * stereo at the default output device's rate, which the taps' buffers take.
   */
  init(pids: [pid_t]) {
    apps = Set(pids)
    rate = outputSampleRate()
    var description = AudioStreamBasicDescription(mSampleRate: rate, mFormatID: kAudioFormatLinearPCM, mFormatFlags: kAudioFormatFlagIsFloat | kAudioFormatFlagIsPacked,
                                                  mBytesPerPacket: 8, mFramesPerPacket: 1, mBytesPerFrame: 8, mChannelsPerFrame: 2, mBitsPerChannel: 32, mReserved: 0)
    var made: CMAudioFormatDescription?
    CMAudioFormatDescriptionCreate(allocator: nil, asbd: &description, layoutSize: 0, layout: nil, magicCookieSize: 0, magicCookie: nil, extensions: nil, formatDescriptionOut: &made)
    format = made!
    // AAC takes 44.1 or 48 kHz; the writer converts another rate.
    input = AVAssetWriterInput(mediaType: .audio, outputSettings: [
      AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: rate == 44_100 ? 44_100 : 48_000, AVNumberOfChannelsKey: 2, AVEncoderBitRateKey: 192_000,
    ])
    input.expectsMediaDataInRealTime = true
  }

  /** The Sound's format, as capture.json notes it. */
  var settings: [String: Any] { ["codec": "aac", "sampleRate": input.outputSettings?[AVSampleRateKey] as? Int ?? 48_000, "channelCount": 2] }

  /** Starts listening, from `first`, the host time of the Source's first frame: taps what already plays for an App, and what starts to. */
  func begin(zero first: CMTime) {
    io.sync {
      zero = first
      let timer = DispatchSource.makeTimerSource(queue: io)
      timer.schedule(deadline: .now(), repeating: .milliseconds(100))
      timer.setEventHandler { [weak self] in self?.keepUp() }
      timer.resume()
      self.timer = timer
    }
    control.sync {
      let listener: AudioObjectPropertyListenerBlock = { [weak self] _, _ in self?.follow() }
      var list = address(kAudioHardwarePropertyProcessObjectList)
      AudioObjectAddPropertyListenerBlock(AudioObjectID(kAudioObjectSystemObject), &list, control, listener)
      self.listener = listener
      follow()
    }
  }

  /**
   * Stops recording at `end`, a host time: destroys the taps and the device, so an App that keeps playing
   * is heard again, and fills the track with silence to `end`. Returns why the Sound could not be
   * recorded, if it could not.
   */
  func end(at end: CMTime) -> String? {
    control.sync {
      if let listener {
        var list = address(kAudioHardwarePropertyProcessObjectList)
        AudioObjectRemovePropertyListenerBlock(AudioObjectID(kAudioObjectSystemObject), &list, control, listener)
        self.listener = nil
      }
      // A hung device is left alone: stopping it may hang too, and the taps go when the helper exits.
      if !hung {
        if device != kAudioObjectUnknown, let proc {
          AudioDeviceStop(device, proc)
          AudioDeviceDestroyIOProcID(device, proc)
        }
        if device != kAudioObjectUnknown { AudioHardwareDestroyAggregateDevice(device) }
        for tap in taps { AudioHardwareDestroyProcessTap(tap.id) }
      }
      device = AudioObjectID(kAudioObjectUnknown); proc = nil; taps = []
    }
    return io.sync {
      timer?.cancel(); timer = nil
      if zero.isValid { silence(until: frames(at: end), waiting: true) }
      finished = true
      input.markAsFinished()
      return failure
    }
  }

  // MARK: Following the Apps' processes (control queue)

  /** Taps each process working for an App that has no tap yet: the first ones start the device, later ones join it. */
  private func follow() {
    guard listener != nil, !hung, !failed else { return }
    let fresh = processObjects().filter { !tapped.contains($0) && worksForApp(property($0, kAudioProcessPropertyPID, pid_t(-1))) }
    guard !fresh.isEmpty else { return }
    tapped.formUnion(fresh)
    let description = CATapDescription(stereoMixdownOfProcesses: fresh)
    description.uuid = UUID()
    description.muteBehavior = .mutedWhenTapped
    description.isPrivate = true
    description.name = "CueTake"
    var tap = AudioObjectID(kAudioObjectUnknown)
    let created = AudioHardwareCreateProcessTap(description, &tap)
    guard created == noErr else { return fail("Core Audio refused a tap of the App's processes (\(created))") }
    taps.append((tap, description.uuid))
    if device == kAudioObjectUnknown { start(with: description.uuid) }
    else {
      var list = address(kAudioAggregateDevicePropertyTapList)
      var uuids = taps.map(\.uuid.uuidString) as CFArray
      let added = withUnsafePointer(to: &uuids) { AudioObjectSetPropertyData(device, &list, 0, nil, UInt32(MemoryLayout<CFArray>.size), $0) }
      if added != noErr { fail("Core Audio refused to add a tap for a process the App started (\(added))") }
    }
  }

  /** Creates the private aggregate device with the first tap on the default output device, and starts reading it. */
  private func start(with uuid: UUID) {
    let output = defaultOutputDevice()
    var uid: CFString = "" as CFString
    var uidAddress = address(kAudioDevicePropertyDeviceUID), size = UInt32(MemoryLayout<CFString>.size)
    guard output != kAudioObjectUnknown, withUnsafeMutablePointer(to: &uid, { AudioObjectGetPropertyData(output, &uidAddress, 0, nil, &size, $0) }) == noErr else { return fail("this Mac has no default output device") }
    let aggregate: [String: Any] = [
      kAudioAggregateDeviceNameKey: "CueTake", kAudioAggregateDeviceUIDKey: "dev.cuetake.sound.\(UUID().uuidString)",
      kAudioAggregateDeviceMainSubDeviceKey: uid as String, kAudioAggregateDeviceIsPrivateKey: true, kAudioAggregateDeviceIsStackedKey: false,
      kAudioAggregateDeviceTapAutoStartKey: true, kAudioAggregateDeviceSubDeviceListKey: [[kAudioSubDeviceUIDKey: uid as String]],
      kAudioAggregateDeviceTapListKey: [[kAudioSubTapDriftCompensationKey: true, kAudioSubTapUIDKey: uuid.uuidString]],
    ]
    let created = AudioHardwareCreateAggregateDevice(aggregate as CFDictionary, &device)
    guard created == noErr else { device = AudioObjectID(kAudioObjectUnknown); return fail("Core Audio refused the device that reads the taps (\(created))") }
    // The aggregate device lists its sub-device's input streams before its taps'.
    var inputs = AudioObjectPropertyAddress(mSelector: kAudioDevicePropertyStreams, mScope: kAudioObjectPropertyScopeInput, mElement: kAudioObjectPropertyElementMain)
    var streams: UInt32 = 0
    AudioObjectGetPropertyDataSize(output, &inputs, 0, nil, &streams)
    let own = Int(streams) / MemoryLayout<AudioStreamID>.size
    io.sync { ownInputs = own }
    let deviceRate: Float64 = property(device, kAudioDevicePropertyNominalSampleRate, rate)
    guard deviceRate == rate else { return fail("the output device's sample rate changed from \(Int(rate)) to \(Int(deviceRate)) Hz during the Take") }
    let made = AudioDeviceCreateIOProcIDWithBlock(&proc, device, io) { [weak self] _, input, time, _, _ in self?.heard(input, at: time.pointee) }
    guard made == noErr, let proc else { return fail("Core Audio refused to read the taps (\(made))") }
    // AudioDeviceStart has been seen to hang on a device a killed helper left behind, so it runs aside, under a timeout.
    let done = DispatchSemaphore(value: 0)
    // Read only after the start signals, so never while the thread may still write it.
    var started: OSStatus = noErr
    let device = device
    Thread.detachNewThread { started = AudioDeviceStart(device, proc); done.signal() }
    if done.wait(timeout: .now() + Self.startTimeout) == .timedOut {
      hung = true
      return fail("Core Audio did not start reading the taps within \(Int(Self.startTimeout)) s; restart the Mac if it happens again")
    }
    if started != noErr { fail("Core Audio did not start reading the taps (\(started))") }
  }

  /** Every audio process object: each process that has used Core Audio. */
  private func processObjects() -> [AudioObjectID] {
    var list = address(kAudioHardwarePropertyProcessObjectList), size: UInt32 = 0
    guard AudioObjectGetPropertyDataSize(AudioObjectID(kAudioObjectSystemObject), &list, 0, nil, &size) == noErr else { return [] }
    var ids = [AudioObjectID](repeating: 0, count: Int(size) / MemoryLayout<AudioObjectID>.size)
    guard AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &list, 0, nil, &size, &ids) == noErr else { return [] }
    return ids
  }

  /** Notes why the Sound could not be recorded, keeping the first reason; from the control queue. */
  private func fail(_ message: String) { io.sync { failure = failure ?? message } }
  /** Whether the Sound could not be recorded; from the control queue. */
  private var failed: Bool { io.sync { failure != nil } }

  // MARK: Writing the track (io queue)

  /** The track's frame at host time `time`. */
  private func frames(at time: CMTime) -> Int64 { Int64((CMTimeGetSeconds(CMTimeSubtract(time, zero)) * rate).rounded()) }

  /** Mixes the taps' buffers, each interleaved stereo float, and writes them where their host time places them. */
  private func heard(_ list: UnsafePointer<AudioBufferList>, at time: AudioTimeStamp) {
    guard !finished, zero.isValid, time.mFlags.contains(.hostTimeValid) else { return }
    let buffers = UnsafeMutableAudioBufferListPointer(UnsafeMutablePointer(mutating: list)).dropFirst(ownInputs)
    guard let count = buffers.lazy.map({ Int($0.mDataByteSize) / 4 / max(1, Int($0.mNumberChannels)) }).max(), count > 0 else { return }
    var mix = [Float](repeating: 0, count: count * 2)
    for buffer in buffers {
      guard let data = buffer.mData?.assumingMemoryBound(to: Float.self) else { continue }
      let channels = max(1, Int(buffer.mNumberChannels)), frames = min(count, Int(buffer.mDataByteSize) / 4 / channels)
      for i in 0..<frames {
        mix[2 * i] += data[i * channels]
        mix[2 * i + 1] += data[i * channels + min(1, channels - 1)]
      }
    }
    // A buffer within 10 ms of where the track ends continues it, so the host time's jitter adds no gap or cut;
    // one further on comes after silence, and the part of one that starts earlier, already filled, is left out.
    let gap = frames(at: CMClockMakeHostTimeFromSystemUnits(time.mHostTime)) - written, tolerance = Int64(rate / 100)
    if gap > tolerance && !silence(until: written + gap, waiting: false) { return }
    let skip = gap < -tolerance ? Int(min(Int64(count), -gap)) : 0
    guard skip < count else { return }
    append(Array(mix[(2 * skip)...]), frames: count - skip)
  }

  /** Keeps the track no more than `behind` seconds behind the host clock with silence, while no buffer arrives. */
  private func keepUp() {
    guard !finished, zero.isValid else { return }
    silence(until: frames(at: CMClockGetTime(CMClockGetHostTimeClock())) - Int64(Self.behind * rate), waiting: false)
  }

  /** Writes silence up to frame `end`, a second at a time; `waiting` waits for the writer, as when the Take ends. False when the writer could not take it all. */
  @discardableResult private func silence(until end: Int64, waiting: Bool) -> Bool {
    while written < end {
      let frames = Int(min(end - written, Int64(rate)))
      if !append([Float](repeating: 0, count: frames * 2), frames: frames, waiting: waiting) { return false }
    }
    return true
  }

  /** Appends `frames` interleaved stereo frames at the track's end; false when the writer could not take them. */
  @discardableResult private func append(_ samples: [Float], frames: Int, waiting: Bool = false) -> Bool {
    if waiting { for _ in 0..<100 where !input.isReadyForMoreMediaData { Thread.sleep(forTimeInterval: 0.01) } }
    guard input.isReadyForMoreMediaData else { return false }
    var block: CMBlockBuffer?
    let bytes = samples.count * 4
    guard CMBlockBufferCreateWithMemoryBlock(allocator: nil, memoryBlock: nil, blockLength: bytes, blockAllocator: nil, customBlockSource: nil, offsetToData: 0, dataLength: bytes, flags: kCMBlockBufferAssureMemoryNowFlag, blockBufferOut: &block) == noErr, let block else { return false }
    _ = samples.withUnsafeBytes { CMBlockBufferReplaceDataBytes(with: $0.baseAddress!, blockBuffer: block, offsetIntoDestination: 0, dataLength: bytes) }
    var sample: CMSampleBuffer?
    let time = CMTimeAdd(zero, CMTime(value: written, timescale: CMTimeScale(rate)))
    guard CMAudioSampleBufferCreateReadyWithPacketDescriptions(allocator: nil, dataBuffer: block, formatDescription: format, sampleCount: frames, presentationTimeStamp: time, packetDescriptions: nil, sampleBufferOut: &sample) == noErr, let sample else { return false }
    guard input.append(sample) else { failure = failure ?? "the Source's writer refused the Sound"; finished = true; return false }
    written += Int64(frames)
    return true
  }
}
