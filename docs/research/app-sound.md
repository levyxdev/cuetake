# Research: recording the Sound of desktop Apps

Answers the questions in [issue #68](https://github.com/levyxdev/cuetake/issues/68). Researched and measured on 2026-12-02 and 2026-12-03 on an Apple-silicon MacBook Air running macOS 27.2.1 (build 26B131), Swift 6.4 and the Chromium 1243 build Playwright installs. Documentation claims cite their source. Spikes give what they ran and the output they printed. The spike programs (`probe.swift`, `app.swift`, `sck.swift`) and their recordings live in the session scratchpad and are not committed.

## Verdict

**Record an App's Sound with a Core Audio process tap, muted while it is tapped. It needs no grant beyond the Screen Recording grant that Takes of Apps already need.** The tap records only the processes it lists. Muting keeps the speakers quiet, which is checked by ear and passes. Its buffers carry host times on the same clock as ScreenCaptureKit's frames. Over two minutes, the Sound landed 6 ms after the picture (median), with no drift beyond the measurement's noise. Every process macOS counts as working for the App can be found through its responsible process, the WebKit GPU process of a `WKWebView` included. A process that starts using audio mid-Take, as Chromium's audio helper does, needs a tap of its own, added to the running aggregate device. Changing an existing tap's process list is refused.

**ScreenCaptureKit audio is rejected.** It cannot keep the App off the speakers ([`SCStreamConfiguration`](https://developer.apple.com/documentation/screencapturekit/scstreamconfiguration): the only audio switches are `capturesAudio`, `sampleRate`, `channelCount`, `excludesCurrentProcessAudio` and the microphone ones). It also filters audio by whole App, and how a filter built with `excludingWindows` treats audio is not documented.

---

## 1. Which grant does a process tap need?

**Answer: on macOS 27.2.1, the Screen Recording grant of the responsible process is enough. Without it, a tap of another App records silence, and macOS shows a pop-up.**

- Documented: a tap needs `NSAudioCaptureUsageDescription` in the app's Info.plist, and the prompt appears the first time an aggregate device with a tap starts ([Capturing system audio with Core Audio taps](https://developer.apple.com/documentation/coreaudio/capturing-system-audio-with-core-audio-taps)). The TCC service is `kTCCServiceAudioCapture`, shown in System Settings as "System Audio Recording Only", under "Screen & System Audio Recording" ([Apple support](https://support.apple.com/en-us/guide/mac-help/mchld6aa7d23/15.0/mac/15.0); [AudioCap's use of it](https://github.com/insidegui/AudioCap)). Reports from other projects say a Screen Recording grant does not cover it ([electron#49607](https://github.com/electron/electron/issues/49607), [diarize#3](https://github.com/elien666/diarize/pull/3)). Those reports involve apps whose grants are separate, and they are not what this spike measured.
- **Spike: the grants of this session's responsible process.** The probe reads the responsible process through `responsibility_get_pid_responsible_for_pid`, and the grants through the private `TCCAccessPreflight` (0 granted, 1 denied, 2 not determined):
  ```
  responsible: 10727 /Users/…/Library/Application Support/Claude/claude-code/2.1.334/…/claude.app/Contents/MacOS/claude
  AudioCapture preflight: 2 (0 granted, 1 denied, other unknown)
  ScreenCapture preflight: 0
  ```
  The responsible process is Claude Code (`com.anthropic.claude-code`), not Claude.app. Its Info.plist declares the microphone, Apple Events and local network, but not `NSAudioCaptureUsageDescription`.
- **Spike: tap a test App launched through LaunchServices** (`open -n ProbeApp.app`, so the App is its own responsible process), from this session:
  ```
  start targets: 84672:dev.cuetake.probeapp
  create tap: 0 115
  first buffer, hostTime 368105.824
  stopped, peak 0.0707
  ```
  The tone's level arrived (0.1 mono, panned to stereo at −3 dB). No prompt appeared, and the AudioCapture preflight still read 2 afterwards.
- **Spike: the same tap, run from a host with neither grant.** The probe ran inside its own `.app`, started with `open`, so it was its own responsible process:
  ```
  responsible: 85764 …/scratchpad/tap/preflight
  AudioCapture preflight: 2 (0 granted, 1 denied, other unknown)
  ScreenCapture preflight: 2
  368592.530 start targets: 85753:dev.cuetake.probeapp
  create tap: 0 117
  create aggregate: 0
  start: 0 after 0.000s
  368603.987 stopped, peak 0.0000
  ```
  Every call succeeded and the recording was all zeros. macOS opened a pop-up, left unanswered, and the 5 s tap stopped after 11.5 s, as if the pop-up held it up.
- Conclusion: on macOS 27.2.1 the "Screen & System Audio Recording" grant covers process taps; "System Audio Recording Only" exists for apps that do not record the screen. A denied tap fails silently. Not measured: macOS 14.2 to 14.3, before the audio list existed.
- Taps tapping a process with the same responsible process as the tapping one are not checked at all: `afplay` started from this session's shell recorded at full level before any of the above was known. Tests of this must start the App through LaunchServices.

## 2. Which processes play an App's Sound?

**Answer: the processes whose responsible process is the App. That includes ones launchd starts for it, and excludes services every app shares.**

- **Spike: a `WKWebView` playing Web Audio in the test App** (pid 84743):
  ```
  113 84748 resp=84743 out=1 com.apple.WebKit.GPU com.apple.WebKit.GPU
  84748 resp=84743   (com.apple.WebKit.GPU,  parent launchd)
  84750 resp=84743   (com.apple.WebKit.WebContent)
  84752 resp=84743   (com.apple.WebKit.Networking)
  ```
  The Sound comes from the GPU process, whose parent is launchd and whose responsible process is the App. A Networking process of another app (pid 82045) is responsible to that app instead.
- **Spike: Chromium.** The audio comes from `com.google.chrome.for.testing.helper`, responsible to the browser's main process, and that helper has no audio process object until the page first plays:
  ```
  before:   (no process object responsible to 84890)
  after:    113 84920 resp=84890 out=1 com.google.chrome.for.testing.helper
  ```
  Electron apps are built the same way, so their audio also comes from a helper that appears late.
- A tap lists process objects, not process trees ([`CATapDescription`](https://developer.apple.com/documentation/coreaudio/catapdescription)). Each is found through `kAudioHardwarePropertyProcessObjectList` and its `kAudioProcessPropertyPID`. A listener on that list notices a new one.

## 3. Can a tap follow a process that starts mid-Take?

**Answer: yes, with a second tap added to the running aggregate device. Changing the first tap's process list is refused.**

- **Spike: set `kAudioTapPropertyDescription` with the new process added**, private and public tap alike: the call returns `'!hog'` (`kAudioDevicePermissionsError`), and the recording stays silent.
- **Spike: create a tap for the new process and set the aggregate device's `kAudioAggregateDevicePropertyTapList` to both taps.** Chromium's helper appeared when the page started a 1.5 s tone:
  ```
  368244.346 added 85180:com.google.chrome.for.testing.helper (set: 560492391)
  368244.349 second tap: create 0, add to aggregate 0
  368244.561 buffers now 2
  heard 1.499s of tone
  ```
  Each tap brings its own buffer into the IOProc, so the IOProc mixes them.

## 4. Does the Sound stay in step with the picture?

**Answer: yes. Both clocks are the host clock. The Sound lands 6 ms after the picture (median), within one frame, with no drift beyond the measurement's noise.**

- The tap's IOProc gives each buffer an `AudioTimeStamp` whose `mHostTime` is on the host clock, which is also the clock of ScreenCaptureKit's presentation times.
- **Spike: the test App turns its window white and plays a 50 ms click together, every 2 s, for two minutes.** `sck.swift` records the window at 60 fps and notes each frame that turns white. The probe taps the App and notes each click's first loud sample:
  ```
  67 flashes, 64 clicks, 0 gaps in buffer host times
  lag audio-after-picture ms: min -10.6 median 5.8 max 14.2
  drift 1.53 ms per minute over 126 s; first 3 [-10.6, 8.5, 6.2] last 3 [13.1, 7.3, 9.6]
  ```
  The spread fits one frame at 60 fps (16.7 ms). The 1.5 ms per minute slope is within that noise; a ten-minute Take would need measuring before relying on it. The web's `SOUND_LAG` of 60 ms (ADR 0014) does not apply to Apps.
- A tap's IOProc starts delivering once a tapped process plays. After that, its buffers had no gaps in host time, through silence included.

## 5. Does muting keep the speakers quiet?

**Answer: yes, by ear.** The test App played an 8 s, 0.1-amplitude 440 Hz tone at output volume 31 (not muted) through the MacBook Air's speakers. The tap used `muteBehavior = .mutedWhenTapped` and existed 0.9 s before playback started:
```
start targets: 86048:dev.cuetake.probeapp      (368814.231)
play                                            (368815.104)
onset host 368817.1262  peak-after 0.0707
heard 7.999s of tone
```
The user, at the Mac, heard nothing. As with tab capture, this cannot be checked automatically.

## Not measured

- macOS 14.2 to 14.3, and whether a Screen Recording grant covers taps there. Before 14.2, taps do not exist.
- Terminal.app as the responsible process. It lacks `NSAudioCaptureUsageDescription`, but under section 1 its Screen Recording grant should be what counts.
- Drift over Takes longer than two minutes.
- Sound an App asks a shared service to play, such as `speechsynthesisd`. Under the glossary's Sound it is out of scope, and a tap of the App's processes would not include it.
