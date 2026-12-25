# An iOS App is recorded from the Simulator's own screen

A Scenario can name an iOS App and a device of Xcode's Simulator (`app: { path, simulator }`). `src/simulator.js` boots the device and starts the App with `simctl`. The Swift helper then reads the device's framebuffer, sends it touches and keys, and reads its elements, through the private frameworks Xcode itself uses: CoreSimulator, SimulatorKit and AccessibilityPlatformTranslation. Every private call is in one file, `helper/Sources/SimulatorBridge`. The output is a Source and a Timeline as ADR 0002 defines them, and the Director, the Edit and Render are those of ADR 0009.

A Film needs a clean full-frame picture, the exact time of each press and the exact box of an element. Reading the device directly gives all three: its own pixels without a window around them, a time on the Mac's own clock for each frame and touch, and boxes in the device's points. The measurements are in [docs/research/ios-simulator.md](../research/ios-simulator.md).

## Considered options

- **`simctl io recordVideo`** or **`devicectl device capture screen-record`.** Both give native pixels at 60 frames a second, and are public. Rejected: the time their file starts at is told only roughly (up to 23 ms late, a frame and a half), and their bit rate is not ours to choose. They also leave input and elements unsolved, for which there is no public command.
- **ScreenCaptureKit on the Simulator's window**, as for macOS Apps. Rejected: Xcode 27 shows devices in Device Hub, with its chrome, and a phone's 2,622 pixels of height do not fit on a laptop's screen, so the picture would be scaled down.
- **XCUITest for input and elements.** Rejected: it needs a test runner built for each user and tells neither when a touch went down nor lets a finger follow a path.
- **Touching the Simulator's window with the real pointer.** Rejected: it needs the window on the screen and takes the Mac from the user, and its boxes are those of the window, not the device.
- **Tools that already do this, such as idb.** Rejected: one more thing to install, and they call the same private frameworks.

## Consequences

- Private frameworks change with Xcode. The helper looks each up as it runs and names the Xcode it needs when one is missing; it is verified with Xcode 27.2, and an older one is refused, since it makes touches another way. A new major Xcode has to be checked before users move to it.
- No window, pointer or macOS grant is needed, so the Mac stays free during the Take. `doctor` reports `simulator.ok` apart from `apps.ok`, and nobody without Xcode sees a failing check that concerns them.
- Xcode 27's own input service (`dtuhidd`) takes the touch screen away from the helper for good once it starts, unless the helper has used it since the device booted. So the helper touches the device, pressing nothing, before the App starts, and marks the device. A device the service reached first is refused, with the user asked to shut it down; one that CueTake boots, it boots again.
- CueTake boots a device that is shut down, and shuts it down after the Take. It never closes an App the user runs there, nor restarts a device they booted.
- The device shows its own keyboard, and still takes keys as from a US one, so other characters cannot be typed. The App is launched with autocorrect, capitals and curled quotes off, by arguments that hold for that launch only.
- One App fills the screen, held upright. The Timeline has no `windows`, so Render draws the Source as it draws a page's. The Cursor is the `dot`, a finger. `d.swipe` moves what the screen shows, as `d.scroll` does elsewhere.
- Sound, Masks, `d.scroll` to an element, a device on its side and one with two screens are left out until a demo needs them; those the Director is asked for say so.
- For Android, the shape of the Scenario, the finger, `d.swipe`, the Marks and everything after Capture carry over. A device behind `adb` and the emulator would need its own capture, input and tree in place of the SimulatorBridge, answering the same requests of the Director's.
