# Sound is recorded with every Source and heard only where the Edit says

A demo of a product that speaks or plays media needs the viewer to hear it, so Capture records each Tab's Sound with its Source, in every Take, and the Final plays it only in the spans the Scenario marks with `d.unmute()` and `d.mute()`, copied into the Edit as `sound.heard`. Recording it always, but keeping it silent by default, lets a span be added, moved or removed in the Edit without recording again, as with Masks and hidden Cursor spans, and leaves every existing Take rendering as before. This amends ADR 0002, under which Capture's outputs held only the page's pixels: a Source now carries its Tab's Sound, and the boundary it draws is unchanged.

## Considered options

- **An opt-in switch in the Scenario's config to record Sound.** Rejected: a Take recorded without it could never be given Sound later, and forgetting it costs a recording. Recording Sound costs about 0.2 s once per Tab as its capture starts, and a silent track is small.
- **Sound heard throughout the Final, with the Edit muting spans.** Rejected: a page's alert sounds, background music or autoplaying video would reach the Final unasked, and Sound would sit under every Line.
- **Ducking Sound under Lines.** Rejected: speech over speech is hard to follow, and ducking adds a mix the agent has to tune. A span of Sound may not overlap a Line, which Lines already may not do with each other (ADR 0006).
- **Speeding Sound up in a Fast-forward, or muting it there.** Rejected for the same reason as for Lines (ADR 0007): sped-up sound is wrong, and a span that falls silent mid-way misleads. A span may not overlap a Fast-forward.
- **`--autoplay-policy=no-user-gesture-required`, so a page that plays on load is recorded.** Rejected: every page would then autoplay as no real visitor's does. A Scenario's clicks and evaluates count as gestures, so Sound a demo starts is recorded.

## Consequences

- Playwright starts headless Chromium with `--mute-audio`, under which tab capture records silence, so Capture drops that flag and asks for `suppressLocalAudioPlayback`. Measured on a Mac with Chromium 153, a Tab then records its Sound while nothing plays from the speakers, headless and headed alike; headed Capture, which played the page aloud before, is now quiet.
- Capture turns off echo cancellation, noise suppression and automatic gain, which tab capture applies by default and which cut a test tone to a third of its level, distorted.
- A Tab's Sound reaches its Source 11–22 ms after the page played it, measured on a Mac, now that Capture places it by its own timestamps (#89); through MediaRecorder it was 53–86 ms (#69). The Source keeps it as recorded; Render plays it 10 ms earlier, below the floor, so it is never early by more than a few milliseconds. An `<audio>` element adds about 50 ms of its own to start, which a visitor waits for too, so that stays.
- Every Tab's Sound is recorded, a Tab behind included, and a span plays the Sound of every Tab mixed, as a person at the computer would hear it.
- The Final's audio stays one mono track: Lines and Sound are mixed together, each span of Sound fading in and out over 50 ms. One `sound.volume` sets its level; CueTake does not match its loudness to the Lines, and `verify` reports the difference.
- `verify` warns about a span of `heard` that is nearly silent, as when its Sound was blocked or never started.
- Subtitles show only the Narration, never Sound.
- Sound of a desktop App is not recorded yet. ScreenCaptureKit filters audio by whole App, and how it treats the audio of a filter that excludes windows is undocumented; recording only the Take's Apps needs another filter or a Core Audio process tap, measured on a Mac.
