import Foundation
typealias Preflight = @convention(c) (CFString, CFDictionary?) -> Int32
typealias Responsible = @convention(c) (pid_t) -> pid_t
let tcc = dlopen("/System/Library/PrivateFrameworks/TCC.framework/Versions/A/TCC", RTLD_NOW)
let pre = unsafeBitCast(dlsym(tcc, "TCCAccessPreflight"), to: Preflight.self)
let resp = unsafeBitCast(dlsym(UnsafeMutableRawPointer(bitPattern: -2), "responsibility_get_pid_responsible_for_pid"), to: Responsible.self)
var buf = [CChar](repeating: 0, count: 4096)
let r = resp(getpid()); proc_pidpath(r, &buf, 4096)
print("responsible:", r, String(cString: buf))
print("AudioCapture preflight:", pre("kTCCServiceAudioCapture" as CFString, nil), "(0 granted, 1 denied, other unknown)")
print("ScreenCapture preflight:", pre("kTCCServiceScreenCapture" as CFString, nil))
