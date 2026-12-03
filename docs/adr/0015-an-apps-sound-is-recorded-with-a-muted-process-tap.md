# An App's Sound is recorded with a muted Core Audio process tap

A demo of a desktop App that speaks or plays media needs its Sound as much as a web demo does, so the helper records it with a Core Audio process tap, muted while it is tapped, beside the ScreenCaptureKit stream that records the picture. The tap lists every process whose responsible process is one of the Take's Apps, so it records what the App played and nothing else, and the speakers stay quiet as they do for a web Take. The Sound is written into the Desktop's Source, and everything after Capture is ADR 0014's, unchanged: `d.unmute()` and `d.mute()`, `sound.heard`, the rules and Render's mix. This amends ADR 0014, which left the Sound of Apps out, and ADR 0009, whose Source held only the picture. The measurements are in [docs/research/app-sound.md](../research/app-sound.md) (issue #68).

## Considered options

- **ScreenCaptureKit audio on the stream that records the picture.** It needs nothing new and shares the picture's stream. Rejected: it cannot keep the App off the speakers, so every Take of an App that speaks would play aloud. It also filters audio by whole App, and how the `excludingWindows` filter the helper uses (ADR 0009) treats audio is undocumented; a filter that includes the Apps instead draws macOS's sharing capsule on their windows.
- **A tap of the App's process tree.** Rejected: launchd, not the App, starts the WebKit GPU process that plays a `WKWebView`'s Sound, so a tree misses it. Responsibility catches it, and leaves out services every app shares.
- **A global tap that excludes every other process.** Rejected: an App started mid-Take, the user's music or a notification would be recorded unless excluded in time.
- **A new grant, requested by a command such as `cuetake allow-sound`.** Rejected after measuring: on macOS 27.2.1 the Screen Recording grant of the responsible process covers process taps, and a Take of Apps needs that grant already.

## Consequences

- A process that starts playing mid-Take, as Chromium and Electron start an audio helper on first playback, gets a tap of its own, added to the running aggregate device. Changing an existing tap's processes is refused (`kAudioDevicePermissionsError`).
- The tap's buffers and ScreenCaptureKit's frames share the host clock. Measured, an App's Sound lands about 6 ms after its picture, within one frame, so the 60 ms Render takes off a Tab's Sound (ADR 0014) does not apply to the Desktop's Source; each Source says how late its Sound is.
- A denied tap gives silence, not an error, and macOS may show a pop-up. `doctor` keeps checking only Screen Recording; `verify`'s warning about a nearly silent heard span is what catches a tap that heard nothing.
- Process taps need macOS 14.2. On 14.0 and 14.1 a Take of Apps records the picture alone, with a warning, and `d.unmute()` fails the Take. Whether Screen Recording covers taps on 14.2 to 14.3 was not measured.
- Sound an App asks a shared service to play, such as spoken text from `speechsynthesisd`, is not recorded, nor is the microphone.
- That the speakers stay quiet was checked by ear; no test can check it.
