// Throwaway test App. Modes: tone <wav> | webview <seconds-delay> | flash <count>
import AppKit
import AVFoundation
import WebKit
let args = CommandLine.arguments, mode = args.count > 1 ? args[1] : "tone"
let app = NSApplication.shared; app.setActivationPolicy(.regular)
let win = NSWindow(contentRect: NSRect(x: 200, y: 200, width: 400, height: 300), styleMask: [.titled], backing: .buffered, defer: false)
win.title = "ProbeApp"; win.backgroundColor = .black; win.makeKeyAndOrderFront(nil)
var keep: [Any] = []
func log(_ s: String) { let l = "\(Double(mach_absolute_time()) * hostScale) \(s)\n"; FileHandle.standardError.write(l.data(using: .utf8)!)
  if let h = FileHandle(forWritingAtPath: "/tmp/probeapp.log") ?? { FileManager.default.createFile(atPath: "/tmp/probeapp.log", contents: nil); return FileHandle(forWritingAtPath: "/tmp/probeapp.log") }() { h.seekToEndOfFile(); h.write(l.data(using: .utf8)!) } }
var tb = mach_timebase_info_data_t(); mach_timebase_info(&tb); let hostScale = Double(tb.numer) / Double(tb.denom) / 1e9
log("pid \(getpid()) mode \(mode)")
switch mode {
case "tone":
  let p = try! AVAudioPlayer(contentsOf: URL(fileURLWithPath: args[2])); keep.append(p); p.prepareToPlay()
  DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { p.play(); log("play") }
case "webview":
  let w = WKWebView(frame: win.contentView!.bounds); win.contentView!.addSubview(w); keep.append(w)
  let delay = Double(args[2]) ?? 3
  w.loadHTMLString("<body style=background:#000></body>", baseURL: nil)
  DispatchQueue.main.asyncAfter(deadline: .now() + delay) {
    log("webview start")
    w.evaluateJavaScript("var c=new AudioContext();var o=c.createOscillator();var g=c.createGain();g.gain.value=0.1;o.frequency.value=660;o.connect(g).connect(c.destination);o.start();setTimeout(()=>o.stop(),1500);c.state") { r, e in log("webview js \(String(describing: r)) \(String(describing: e))") }
  }
case "flash":
  let p = try! AVAudioPlayer(contentsOf: URL(fileURLWithPath: args[2])); keep.append(p); p.prepareToPlay()
  var n = 0
  let timer = Timer.scheduledTimer(withTimeInterval: 2, repeats: true) { _ in
    n += 1; win.backgroundColor = .white; win.display(); p.currentTime = 0; p.play(); log("flash \(n)")
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { win.backgroundColor = .black; win.display() }
  }
  keep.append(timer)
default: break
}
app.activate(ignoringOtherApps: true); app.run()
