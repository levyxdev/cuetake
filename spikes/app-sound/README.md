# Prototype: recording an App's Sound with a muted Core Audio process tap

Throwaway spikes behind [docs/research/app-sound.md](https://github.com/levyxdev/cuetake/blob/dev/docs/research/app-sound.md) and ADR 0015 (issues #68, #70). They answered one question: can CueTake record only what an App plays, keep it off the speakers, and keep it in step with ScreenCaptureKit's frames? Yes. The verdict and the numbers are in the research note; this branch keeps the code as a primary source and is never merged.

## Files

- `probe.swift`: `probe list` prints every audio process object with its pid, responsible pid, whether it is playing, and its bundle id. `probe tap <seconds> <out.f32> <pid>` taps every process whose pid or responsible pid is `<pid>`, muted while tapped, writes interleaved stereo float samples to `<out.f32>` and each buffer's host time to `<out.f32>.times`, and follows processes that start later by adding a tap of their own to the aggregate device (changing the first tap's processes fails with `'!hog'`). `WAIT=1` waits for the first such process before creating the tap; `PRIVATE=0` makes the taps public.
- `app.swift` with `ProbeApp-Info.plist`: a test App, built into `ProbeApp.app` and started with `open -n` so it is its own responsible process. `tone <wav>` plays a file; `webview <delay>` plays a Web Audio tone in a `WKWebView`; `flash <wav>` turns its window white and plays the file every 2 s.
- `sck.swift`: records the test App's window with ScreenCaptureKit at 60 fps and prints the host time of each frame that turns white.
- `preflight.swift`: prints the responsible process and the `TCCAccessPreflight` result for AudioCapture and ScreenCapture.
- `onset.py`, `span.py`, `lag.py`: the first loud sample, the length of the tone, and the lag and drift of clicks against flashes (`lag.py <out.f32> <sck output>`). Run with `python3 -I`.

## Build

```bash
swiftc -O probe.swift -o probe && swiftc -O sck.swift -o sck && swiftc -O preflight.swift -o preflight
mkdir -p ProbeApp.app/Contents/MacOS && cp ProbeApp-Info.plist ProbeApp.app/Contents/Info.plist
swiftc -O app.swift -o ProbeApp.app/Contents/MacOS/ProbeApp && codesign -s - --force ProbeApp.app
```

A tap of a process with the same responsible process as the probe is not checked by macOS, so start the App under test with `open`, never from the probe's shell.
