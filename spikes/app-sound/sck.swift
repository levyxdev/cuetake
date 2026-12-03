// Records a window with ScreenCaptureKit and logs the host time of each frame whose centre turns bright.
import ScreenCaptureKit
import AppKit
let nsapp = NSApplication.shared
import CoreMedia
let pid = pid_t(CommandLine.arguments[1])!, seconds = Double(CommandLine.arguments[2])!
final class Out: NSObject, SCStreamOutput {
  var bright = false
  func stream(_ s: SCStream, didOutputSampleBuffer b: CMSampleBuffer, of type: SCStreamOutputType) {
    guard type == .screen, let px = CMSampleBufferGetImageBuffer(b) else { return }
    CVPixelBufferLockBaseAddress(px, .readOnly); defer { CVPixelBufferUnlockBaseAddress(px, .readOnly) }
    let w = CVPixelBufferGetWidth(px), h = CVPixelBufferGetHeight(px), row = CVPixelBufferGetBytesPerRow(px)
    let v = CVPixelBufferGetBaseAddress(px)!.load(fromByteOffset: (h / 2) * row + (w / 2) * 4, as: UInt8.self)
    let now = v > 128
    if now && !bright { print(String(format: "frame-onset %.4f", CMTimeGetSeconds(CMSampleBufferGetPresentationTimeStamp(b)))); fflush(stdout) }
    bright = now
  }
}
let out = Out()
Task {
  let content = try await SCShareableContent.excludingDesktopWindows(false, onScreenWindowsOnly: true)
  guard let w = content.windows.first(where: { $0.owningApplication?.processID == pid && $0.title == "ProbeApp" }) else { print("no window"); exit(1) }
  let c = SCStreamConfiguration(); c.width = 400; c.height = 300; c.minimumFrameInterval = CMTime(value: 1, timescale: 60); c.pixelFormat = kCVPixelFormatType_32BGRA
  let s = SCStream(filter: SCContentFilter(desktopIndependentWindow: w), configuration: c, delegate: nil)
  try s.addStreamOutput(out, type: .screen, sampleHandlerQueue: DispatchQueue(label: "f"))
  try await s.startCapture()
  try await Task.sleep(nanoseconds: UInt64(seconds * 1e9)); try await s.stopCapture(); exit(0)
}
dispatchMain()
