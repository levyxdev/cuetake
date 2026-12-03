// Throwaway probe: tap processes with a Core Audio process tap, muted while tapped; log what arrives.
import Foundation
import CoreAudio
import AudioToolbox

typealias Responsible = @convention(c) (pid_t) -> pid_t
let responsibleFor = unsafeBitCast(dlsym(UnsafeMutableRawPointer(bitPattern: -2), "responsibility_get_pid_responsible_for_pid"), to: Responsible.self)
func t() -> Double { Double(mach_absolute_time()) * hostScale }
var tb = mach_timebase_info_data_t(); mach_timebase_info(&tb)
let hostScale = Double(tb.numer) / Double(tb.denom) / 1e9

func get<T>(_ obj: AudioObjectID, _ sel: AudioObjectPropertySelector, _ def: T) -> T {
  var addr = AudioObjectPropertyAddress(mSelector: sel, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
  var v = def; var size = UInt32(MemoryLayout<T>.size)
  AudioObjectGetPropertyData(obj, &addr, 0, nil, &size, &v); return v
}
func processObjects() -> [AudioObjectID] {
  var addr = AudioObjectPropertyAddress(mSelector: kAudioHardwarePropertyProcessObjectList, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
  var size: UInt32 = 0; AudioObjectGetPropertyDataSize(AudioObjectID(kAudioObjectSystemObject), &addr, 0, nil, &size)
  var ids = [AudioObjectID](repeating: 0, count: Int(size) / 4)
  AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &addr, 0, nil, &size, &ids); return ids
}
func pidOf(_ o: AudioObjectID) -> pid_t { get(o, kAudioProcessPropertyPID, pid_t(-1)) }
func bundleOf(_ o: AudioObjectID) -> String {
  var addr = AudioObjectPropertyAddress(mSelector: kAudioProcessPropertyBundleID, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
  var s: CFString = "" as CFString; var size = UInt32(MemoryLayout<CFString>.size)
  AudioObjectGetPropertyData(o, &addr, 0, nil, &size, &s); return s as String
}
func path(_ pid: pid_t) -> String { var b = [CChar](repeating: 0, count: 4096); proc_pidpath(pid, &b, 4096); return String(cString: b) }

let args = CommandLine.arguments
if args[1] == "list" {
  for o in processObjects() { let p = pidOf(o)
    print(o, p, "resp=\(responsibleFor(p))", "out=\(get(o, kAudioProcessPropertyIsRunningOutput, UInt32(0)))", bundleOf(o), (path(p) as NSString).lastPathComponent) }
  exit(0)
}
// tap <seconds> <outfile> <root pid> : taps every process whose pid or responsible pid is root, following new ones.
let seconds = Double(args[2])!, out = args[3], root = pid_t(args[4])!
func targets() -> [AudioObjectID] { processObjects().filter { let p = pidOf($0); return p == root || responsibleFor(p) == root } }
var current = targets(); let waitFirst = ProcessInfo.processInfo.environment["WAIT"] == "1"; while waitFirst && current.isEmpty { usleep(5000); current = targets() }
print(String(format: "%.3f start targets: %@", t(), current.map { "\(pidOf($0)):\(bundleOf($0))" }.joined(separator: ", ")))
let desc = CATapDescription(stereoMixdownOfProcesses: current)
desc.uuid = UUID(); desc.muteBehavior = .mutedWhenTapped; desc.isPrivate = ProcessInfo.processInfo.environment["PRIVATE"] != "0"; desc.name = "probe"
var tap = AudioObjectID(kAudioObjectUnknown)
var err = AudioHardwareCreateProcessTap(desc, &tap); print("create tap:", err, tap)
var fmt = get(tap, kAudioTapPropertyFormat, AudioStreamBasicDescription())
print("tap format:", fmt.mSampleRate, fmt.mChannelsPerFrame, fmt.mFormatFlags)
let outDev: AudioObjectID = get(AudioObjectID(kAudioObjectSystemObject), kAudioHardwarePropertyDefaultSystemOutputDevice, AudioObjectID(0))
var uidAddr = AudioObjectPropertyAddress(mSelector: kAudioDevicePropertyDeviceUID, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
var uid: CFString = "" as CFString; var usize = UInt32(MemoryLayout<CFString>.size); AudioObjectGetPropertyData(outDev, &uidAddr, 0, nil, &usize, &uid)
let agg: [String: Any] = [kAudioAggregateDeviceNameKey: "probe-agg", kAudioAggregateDeviceUIDKey: UUID().uuidString,
  kAudioAggregateDeviceMainSubDeviceKey: uid as String, kAudioAggregateDeviceIsPrivateKey: true, kAudioAggregateDeviceIsStackedKey: false,
  kAudioAggregateDeviceTapAutoStartKey: true, kAudioAggregateDeviceSubDeviceListKey: [[kAudioSubDeviceUIDKey: uid as String]],
  kAudioAggregateDeviceTapListKey: [[kAudioSubTapDriftCompensationKey: true, kAudioSubTapUIDKey: desc.uuid.uuidString]]]
var aggID = AudioObjectID(kAudioObjectUnknown)
err = AudioHardwareCreateAggregateDevice(agg as CFDictionary, &aggID); print("create aggregate:", err)
FileManager.default.createFile(atPath: out, contents: nil)
let file = FileHandle(forWritingAtPath: out)!, log = FileHandle(forWritingAtPath: out + ".times") ?? { FileManager.default.createFile(atPath: out + ".times", contents: nil); return FileHandle(forWritingAtPath: out + ".times")! }()
let q = DispatchQueue(label: "io")
var proc: AudioDeviceIOProcID?
var peak: Float = 0, first = true, lastCount = 0
err = AudioDeviceCreateIOProcIDWithBlock(&proc, aggID, q) { _, inData, inTime, _, _ in
  let list = UnsafeMutableAudioBufferListPointer(UnsafeMutablePointer(mutating: inData))
  guard let b = list.first, let d = b.mData else { return }
  let n = Int(b.mDataByteSize) / 4, s = d.assumingMemoryBound(to: Float.self)
  if list.count != lastCount { lastCount = list.count; print(String(format: "%.3f buffers now %d", t(), list.count)) }
  for extra in list.dropFirst() { if let e = extra.mData { let x = e.assumingMemoryBound(to: Float.self); for i in 0..<min(n, Int(extra.mDataByteSize) / 4) { s[i] += x[i] } } }
  for i in 0..<n { peak = max(peak, abs(s[i])) }
  if first { first = false; print(String(format: "%.3f first buffer, hostTime %.3f", t(), Double(inTime.pointee.mHostTime) * hostScale)) }
  file.write(Data(bytes: d, count: Int(b.mDataByteSize)))
  log.write("\(Double(inTime.pointee.mHostTime) * hostScale) \(inTime.pointee.mSampleTime) \(n / Int(b.mNumberChannels))\n".data(using: .utf8)!)
}
print("ioproc:", err)
let before = t(); err = AudioDeviceStart(aggID, proc); print(String(format: "start: %d after %.3fs", err, t() - before))
// Follow processes that start using audio during the tap.
var listAddr = AudioObjectPropertyAddress(mSelector: kAudioHardwarePropertyProcessObjectList, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
AudioObjectAddPropertyListenerBlock(AudioObjectID(kAudioObjectSystemObject), &listAddr, DispatchQueue.main) { _, _ in
  let now = targets(); let added = now.filter { !current.contains($0) }
  guard !added.isEmpty else { return }
  current = now; desc.processes = now
  var a = AudioObjectPropertyAddress(mSelector: kAudioTapPropertyDescription, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
  var d: CATapDescription = desc; let e = AudioObjectSetPropertyData(tap, &a, 0, nil, UInt32(MemoryLayout<CATapDescription>.size), &d)
  print(String(format: "%.3f added %@ (set: %d)", t(), added.map { "\(pidOf($0)):\(bundleOf($0))" }.joined(separator: ", "), e))
  if e != 0 {
    let d2 = CATapDescription(stereoMixdownOfProcesses: added); d2.uuid = UUID(); d2.muteBehavior = .mutedWhenTapped; d2.isPrivate = desc.isPrivate
    var tap2 = AudioObjectID(kAudioObjectUnknown); let c = AudioHardwareCreateProcessTap(d2, &tap2)
    var la = AudioObjectPropertyAddress(mSelector: kAudioAggregateDevicePropertyTapList, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
    var list = [desc.uuid.uuidString, d2.uuid.uuidString] as CFArray
    let e2 = AudioObjectSetPropertyData(aggID, &la, 0, nil, UInt32(MemoryLayout<CFArray>.size), &list)
    print(String(format: "%.3f second tap: create %d, add to aggregate %d", t(), c, e2))
  }
}
DispatchQueue.main.asyncAfter(deadline: .now() + seconds) {
  AudioDeviceStop(aggID, proc); AudioDeviceDestroyIOProcID(aggID, proc!); AudioHardwareDestroyAggregateDevice(aggID); AudioHardwareDestroyProcessTap(tap)
  print(String(format: "%.3f stopped, peak %.4f", t(), peak)); exit(0)
}
dispatchMain()
