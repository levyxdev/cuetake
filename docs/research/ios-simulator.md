# Research: capturing and touching an iOS App in the Simulator

How can CueTake record an App in the iOS Simulator with a clean picture, exact times and exact boxes? Measured on 2026-12-24 and 25 on an Apple M4 with macOS 27.3, Xcode 27.2 and iOS 27.2, on an iPhone of 1206×2622 pixels (402×874 points) unless said otherwise. The probe was a small App that draws each frame's own target time as a strip of 32 black and white cells, and the time of each touch as another, so a recording can be compared with the App's clock. The Simulator runs on the Mac's own clock.

## The picture

| Way | Frames a second | Size | Time of a frame | Sharpness in motion (luma PSNR, median of 4 or 5 frames) |
| --- | --- | --- | --- | --- |
| Framebuffer, read by the helper | 59.3 to 60.4 | native | in hand 4 to 5 ms after the App's target time (p95 6 to 8 ms) | the reference |
| `simctl io recordVideo`, H.264 | 60, alone; 207 to 242 frames in 4 s with a second device running | native | within about 4 ms, once the start of the file is known | 39.2 dB at about 24 Mb/s |
| `simctl io recordVideo`, HEVC | not measured | native | not measured | 37.5 dB at about 9.6 Mb/s |
| `devicectl … screen-record` | 60 | native | 5 ms early to 16 ms late; the file starts 7 to 23 ms before the tool says | 41.0 dB at about 20 Mb/s |
| The window, in Device Hub | not measured | does not fit: the display is 1864 pixels high | | |

**Color.** The framebuffer's values are sRGB's, the same as in `simctl io screenshot`. When its frames named that color space, the H.264 encoder turned them into BT.709's, and a gray of 127 was read back as 113. Named BT.709, as the file is, their values stay: white is stored as 235 and a gray of 127 as 125, as the matrix gives.

## Touches, keys and elements

- A touch through SimulatorKit's `IndigoHIDMessageForMouseNSEvent` carried a time within 1 ms of its sending, compared once by eye with the App's log. The App handled it 1 to 17 ms later, and the picture showed it 4 to 43 ms after it was sent. iOS rounds positions to a third of a point.
- A drag sent less than 16 ms after the last touch is refused, so the helper waits.
- The Accessibility tree gave the probe's button as exactly 100, 400, 200×50, as laid out. A read of three elements took about 20 ms, the first one after a start 210 to 260 ms, so the helper asks once before Capture.
- `devicectl` has no command for touches.

**The input service.** Touches got lost on some boots. When `dtuhidd`, Xcode 27's input service on the device, becomes active, the device removes the older touch screen, and nothing tried brought it back before the next boot: not ending the service, not unloading it, not resetting its state. With one touch sent right after boot, before the service started, touches went on working while it ran and after it ended. That it takes over only a touch screen never used is what this shows; it was not read from Apple's code.

**The keyboard.** With `setHardwareKeyboardEnabled:NO`, the device shows its own keyboard and still takes hardware keys. Then:

- Shift let go of once stays held at times, until it is let go of again. Twice worked on each device tried.
- Meta+A selects nothing; Meta+ArrowDown, then Shift+Meta+ArrowUp, selects all.
- Autocorrect rewrote words as they were typed ("Trip to" became "Try to"). Launched with `-KeyboardAutocorrection NO` and its like, the field held each printable character tried exactly.
- The first time a field gets focus after a launch, the App stands still, from a third of a second to about a second here.

## A whole Take

In a Take of the probe, drawn with a plate Look at the device's size, the Marks' boxes lay on the button's and field's edges, and each touch showed in the Final within one frame of the time the report gives its press. A Take on an iPhone 16, 1179 pixels wide, had its last column repeated to 1180, since H.264 holds only even sizes, and its boxes were as exact. In the system's own Settings, a Mark lay on its text, with swipes and a tap before it. Accessibility told of a screen of Settings before it was drawn, by about a second the first time it opened.
