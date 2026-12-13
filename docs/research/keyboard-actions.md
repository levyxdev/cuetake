# Research: showing keyboard actions so a viewer notices them

This answers [issue #130](https://github.com/levyxdev/cuetake/issues/130): how should a Final show keyboard actions, such as the ⌘K that opens a command palette and the Enter that picks from it, so a viewer notices them?

Researched on 2026-12-12 against `dev` at a2ab080. Nothing was recorded for it. Claims about CueTake cite its files. Claims about other tools cite their documentation or source code. Claims about attention cite the guideline or the paper. Each point in the Proposal says whether it rests on evidence or is inference.

## Verdict

- **The Enter in `showcase` is not a Shortcut at all, so `keycaps.singleKeys: true` would not have shown it.** The palette's query field had focus, and a key pressed in a text field without Control, Alt or Meta is typing (`src/shortcuts.js`, line 31). Capture records no Shortcut for it. The issue's premise is half right: single keys outside a field are hidden by default, but Enter in a field is never recorded.
- **Every tool that shows keys hides single keys by default, except the plain visualizers.** KeyCastr, Keyviz, Tella and Screen Studio show only combinations with a modifier unless asked. Screenkey, carnac and VS Code's screencast mode show every key. ScreenFlow's modifier mode also shows function keys and arrows. The stated reasons are typing and privacy (Tella), and noise while writing (Screen Studio). CueTake already knows when a field has focus, and it never shows typed text, so neither reason covers a key pressed outside a field, or Enter and Escape inside one.
- **Most tools put the keys at the bottom center, CueTake at the bottom right.** Keyviz, JetBrains' Presentation Assistant and Screenkey default to the bottom middle. VS Code draws a full-width band 20% up from the bottom. Only KeyCastr (bottom left) uses a corner. Viewers' gaze clusters at the center of a frame and on moving parts. A corner is far from both.
- **Size is not where CueTake falls short.** Its keycaps are 34 px type on a 65 px cap, about 6% of the frame's height. That is in the range of the others (Keyviz 32 px, carnac 40 px, VS Code 56 px, Screenkey's band 12% of the screen).
- **Duration matters less than onset.** Tools keep keys from 0.8 s (VS Code) to 5 s (Keyviz, carnac); CueTake keeps them 1.5 s. Research on noticing finds that people who notice an unexpected object do so soon after it appears, and that doubling or tripling how long it shows barely changes that. Abrupt onsets and the onset of motion capture attention. So a stronger entrance near the gaze helps more than a longer stay.
- **No tool's camera reacts to a key press.** Screen Studio creates zooms from clicks only. CueTake's camera does react: any key, a Shortcut included, frames the element that had focus before the press, not what the Shortcut opened.
- **The tools that explain best say what the key did.** VS Code's screencast mode and JetBrains' Presentation Assistant show the command's name beside its keys, on by default. Camtasia and Arcade use callouts the author writes. Learning research finds that such cues help viewers.
- **So CueTake should:** record Enter, Escape and Tab in a field as Shortcuts; show single keys by default; move the keycaps to the bottom center with a stronger entrance and a press on each cap; keep them up until the change they caused has shown; stop zooming on the old focus for a Shortcut; let a Shortcut carry a name; and tell the agent to say or frame what a key opened. See the Proposal.

## What CueTake does today

**Which keys become Shortcuts.** The probe sends every keydown with whether a text field had focus (`src/probe.js`, lines 92-96). `shortcutKeys` drops repeats and bare modifiers. It also drops any key pressed in a text field without Control, Alt or Meta (`src/shortcuts.js`, line 31). A text field is an enabled `textarea`, a contenteditable element, or an `input` of a text-like type (`src/probe.js`, `textField`, lines 214-217). Takes of Apps use the same rule, with Accessibility roles for fields (`src/app-director.js`, lines 196-199).

- So **Enter, Escape and Tab in a field are never Shortcuts**, whatever the Edit says. `showcase` presses Enter in the palette's query field (`examples/showcase.mjs`, line 385; `examples/showcase-keys.mjs`, line 30), so it never reached the Timeline as a Shortcut.
- A key outside a field, such as Escape on a page, is a Shortcut with one key. Render shows it only with `keycaps.singleKeys` (`src/shortcuts.js`, line 64; `skills/cuetake/styling.md`, line 38).

**How keycaps look.** The default item is `{ draw: 'keycaps', duration: 1.5, singleKeys: false }` (`src/edit.js`, line 46). The built-in draws 34 px type, 600 weight, on caps 1.9 times that tall, white on a dark translucent cap, 80 px from the right edge and 40 px above the bottom of a 1080p frame (`src/styles/keycaps.js`; `skills/cuetake/styling.md`, line 19). They fade in over 0.12 s while rising 12 px, and fade out over 0.25 s (`src/shortcuts.js`, lines 13-14). A new Shortcut replaces the one showing; the same keys again count up as `×2`. The `vertical` Looks center them below the Subtitles (`skills/cuetake/styling.md`, line 52). No sound plays for a key: `clickSound` plays for presses and drags only (`skills/cuetake/styling.md`, line 37).

**What the camera does with a key.** Every keydown also joins a typing burst, keyed by the box of the element that had focus (`src/probe.js`, lines 472-478). Each burst is a camera target (`src/edit.js`, line 140). The probe listens in the capture phase on the document, so it reads focus before the page's own handler moves it. Two consequences follow from the code; neither was measured in a Final:

- For **⌘K**, the camera frames the element focused before the press. In `showcase-keys` that is the release search the Scenario just typed into, not the palette ⌘K opens. When nothing has focus, the box is the whole `body`, too large to zoom, so the camera stays wide.
- For **Enter** in the palette, the key joins the burst of typing "board" in the same field, so the camera stays on the field. The palette's `go()` calls `history.pushState` (`examples/showcase.mjs`, line 187), a navigation that counts, so the camera eases back wide as the Board replaces the page (`skills/cuetake/directing.md`, line 77). The viewer sees the field, then the palette gone and a new page, with no key drawn.

**What the skill says.** `scenarios.md` describes `press` and Shortcuts (lines 65 and 86). `directing.md` asks for `d.wait(400)` before a decisive action such as a submit (line 28), and nothing about keys otherwise.

## How other tools show keys

Sizes are the tool's own units. "Not documented" means the cited page says nothing about it.

| Tool | Position (default) | Size (default) | Stays (default) | Entrance and exit | Camera reacts | Single keys (default) | Source |
| --- | --- | --- | --- | --- | --- | --- | --- |
| CueTake | Bottom right, 80 px from the right, 40 px from the bottom of 1080p | 34 px type, 65 px caps | 1.5 s after the last press | Fade in 0.12 s, rise 12 px; fade out 0.25 s | Frames the element focused before the press | Hidden outside a field; never recorded in a field | `src/edit.js`, `src/styles/keycaps.js`, `src/shortcuts.js` |
| KeyCastr (Default) | Bottom left of the main screen, 10 pt in, as wide as the screen | 16 pt system font, about 30 pt bezel | 2 s, then fades | Appears at once; linear fade out 0.2 s | No camera | Hidden: Command and Control combinations only | [KCDefaultVisualizer.m](https://github.com/keycastr/keycastr/blob/main/keycastr/KCDefaultVisualizer.m), [KCKeycastrEvent.m](https://github.com/keycastr/keycastr/blob/main/keycastr/KCKeycastrEvent.m) |
| KeyCastr (Svelte) | Bottom left, 200×100 pt | 48 pt key, modifiers in a row above | Until the modifiers change | None | No camera | All keys (`svelte.displayAll`) | [SvelteVisualizer.m](https://github.com/keycastr/keycastr/blob/main/keycastr/SvelteVisualizer.m) |
| Screenkey | Bottom: a full-width band ending 90% down the screen | Band 12% of the screen's height ("medium") | 2.5 s after the last key | Shows and hides at once | No camera | All keys (`mods_only: False`); Return as ⏎ | [screenkey.py](https://gitlab.com/screenkey/screenkey/-/blob/master/Screenkey/screenkey.py), [labelmanager.py](https://gitlab.com/screenkey/screenkey/-/blob/master/Screenkey/labelmanager.py) |
| carnac | Not set in its defaults file | 40 px type | Fades after 5 s | Not checked | No camera | All keys (`DetectShortcutsOnly`, `ShowOnlyModifiers` false) | [PopupSettings.cs](https://github.com/Code52/carnac/blob/master/src/Carnac.Logic/Models/PopupSettings.cs) |
| Keyviz | Bottom center, 100 px margins | 32 px text | 5 s after the last activity | Fade, 0.25 s; also zoom, float, slide | No camera | Hidden: combinations starting with a modifier, Shift included | [key_style.ts](https://github.com/mulaRahul/keyviz/blob/main/src/stores/key_style.ts), [key_event.ts](https://github.com/mulaRahul/keyviz/blob/main/src/stores/key_event.ts), [event.ts](https://github.com/mulaRahul/keyviz/blob/main/src/types/event.ts) |
| VS Code screencast mode | Full-width band, 20% up from the bottom, centered | 56 px type | 0.8 s (500 to 5000 ms) | Fade out 0.3 s | No camera | All keys; also the command's name | [developerActions.ts](https://github.com/microsoft/vscode/blob/main/src/vs/workbench/browser/actions/developerActions.ts), [actions.css](https://github.com/microsoft/vscode/blob/main/src/vs/workbench/browser/actions/media/actions.css) |
| JetBrains Presentation Assistant | Bottom center | Medium | 4 s | Not documented | No camera | Shows actions invoked, with the action's name | [PresentationAssistant.kt](https://github.com/jetbrains/intellij-community/blob/ff95ee9966f18709fd0b4669e20839c884815a3a/platform/platform-impl/presentation-assistant/src/com/intellij/platform/ide/impl/presentationAssistant/PresentationAssistant.kt), [settings](https://github.com/jetbrains/intellij-community/blob/ff95ee9966f18709fd0b4669e20839c884815a3a/platform/platform-impl/presentation-assistant/src/com/intellij/platform/ide/impl/presentationAssistant/PresentationAssistantSettings.kt), [docs](https://www.jetbrains.com/help/idea/presentation-assistant.html) |
| Screen Studio | Not documented | Slider; default not documented | Not documented | Not documented | Zooms come from clicks only | Off unless "Show single key shortcuts" is on; skips keys pressed close together | [Shortcuts](https://screen.studio/guide/shortcuts), [Zooms](https://screen.studio/guide/adding-editing-zooms) |
| Tella | Left, center or right, 0 to 100% from the top; default not documented | Slider; default not documented | 0.3 to 10 s; default not documented | In and Out animations; default not documented | Not documented | Hidden: "Shortcuts" (a modifier, not Shift alone) is the default | [Show keystrokes](https://www.tella.com/help/editing/show-keystrokes), [changelog](https://www.tella.com/changelog) |
| ScreenFlow | Not documented | Not documented | Not documented | Not documented | Not documented | Two switches: all keys, or modifiers with function and arrow keys | [Screen Recording Properties](https://www.telestream.net/telestream-support/screen-flow/help/Editing.06.22.html) |
| Camtasia | Placed by the author as a callout | Set by the author | Set by the author | Set by the author | Not documented | The author picks the keys | [Annotations](https://www.techsmith.com/learn/tutorials/camtasia/annotations/), [Camtasia 2019 Help](https://www.techsmith.com/learn/wp-content/uploads/2022/01/Camtasia-2019-Help.pdf) |
| CleanShot X | Not documented | Not documented | Not documented | Animates repeated presses | Not documented | Shortcuts or all keys | [Screen Recording](https://cleanshot.com/screen-recording), [changelog 4.2.2](https://cleanshot.com/changelog) |
| Arcade | No key overlay documented | n/a | n/a | n/a | Pan and zoom are authored | Typing is captured as video | [Record](https://docs.arcade.software/kb/interactive-demo/build/interactive-demo/record), [Video](https://docs.arcade.software/kb/interactive-demo/build/interactive-demo/edit/video) |
| Loom | No key overlay documented | n/a | n/a | n/a | n/a | n/a | [Highlight your mouse clicks](https://support.atlassian.com/loom/docs/highlight-your-mouse-clicks/) |

Notes on the table:

- **KeyCastr** registers `default.commandKeysOnly: YES`, `default.fadeDelay: 2.0`, `default.fadeDuration: 0.2` and `default.fontSize: 16.0`. It shows a keystroke only if it `isCommand`, which means Control or Command is held. So by default it hides Shift and Option combinations too, not only single keys ([KCDefaultVisualizer.m](https://github.com/keycastr/keycastr/blob/main/keycastr/KCDefaultVisualizer.m), [KCKeycastrEvent.m](https://github.com/keycastr/keycastr/blob/main/keycastr/KCKeycastrEvent.m)). The window starts at the screen's origin, which in AppKit is the bottom left.
- **Screenkey** sets `timeout: 2.5`, `position: 'bottom'`, `font_size: 'medium'`, `opacity: 0.8` and `mods_only: False`. Medium makes the window 12% of the monitor's height; small 8%, large 24%. Its timer hides the window at once, with no fade ([screenkey.py](https://gitlab.com/screenkey/screenkey/-/blob/master/Screenkey/screenkey.py), `update_geometry` and `on_timeout_main`).
- **VS Code** defaults to `screencastMode.fontSize` 56, `screencastMode.verticalOffset` 20 and `screencastMode.keyboardOverlayTimeout` 800, with `showKeys`, `showKeybindings` and `showCommands` on. The band is 50% black, full width, with text centered, and fades out over 0.3 s. A modifier, Escape, Backspace or an arrow starts a new line of keys ([developerActions.ts](https://github.com/microsoft/vscode/blob/main/src/vs/workbench/browser/actions/developerActions.ts); [actions.css](https://github.com/microsoft/vscode/blob/main/src/vs/workbench/browser/actions/media/actions.css)).
- **JetBrains** sets `popupSize` medium, `popupDuration` 4000 ms, and bottom-center alignment. It "displays their names and shortcuts in a popup. This helps your audience understand what you are doing" ([docs](https://www.jetbrains.com/help/idea/presentation-assistant.html)).
- **Tella** calls "Shortcuts only" "the privacy-safe choice". In its Words mode, "Return, an arrow key or a shortcut ends the word", and "keys you press on their own, still show as keycaps" ([Show keystrokes](https://www.tella.com/help/editing/show-keystrokes)).
- **Screen Studio** ignores "keystrokes near to each other" so it does not show them "while you are writing" ([Shortcuts](https://screen.studio/guide/shortcuts)). "By default, all zooms are created automatically based on your clicks" ([Zooms](https://screen.studio/guide/adding-editing-zooms)).
- **Camtasia** Recorder "automatically records … keyboard shortcut data to generate keystroke callouts in Camtasia Editor" ([Camtasia 2019 Help](https://www.techsmith.com/learn/wp-content/uploads/2022/01/Camtasia-2019-Help.pdf)). The callouts are annotations the author edits ([Annotations](https://www.techsmith.com/learn/tutorials/camtasia/annotations/)).
- **Arcade** makes a screenshot and hotspot of each click, and captures scrolling, typing and dragging as video ([Record](https://docs.arcade.software/kb/interactive-demo/build/interactive-demo/record)). Its hotspots and callouts are placed by the author ([Hotspots, Callouts, & Spotlights](https://docs.arcade.software/kb/interactive-demo/build/interactive-demo/edit/hotspots-callouts-and-spotlights)).
- **Loom** documents only a setting to highlight mouse clicks ([Highlight your mouse clicks](https://support.atlassian.com/loom/docs/highlight-your-mouse-clicks/)); its keyboard page lists shortcuts for controlling Loom, not an overlay ([Use Loom's keyboard shortcuts](https://support.atlassian.com/loom/docs/use-looms-keyboard-shortcuts/)).
- **macOS** has no keystroke overlay for recordings that Apple documents. The nearest is the Keyboard Viewer, an on-screen keyboard ([Apple](https://support.apple.com/guide/mac-help/use-the-keyboard-viewer-on-mac-mchlp1015/mac)).
- Not researched: OBS plugins, and command palettes as such. No tool documents special handling of a command palette.

## Attention and reading

**Where viewers look.**

- Gaze in free viewing of video is biased toward the center of the screen ([Tseng et al. 2009, J. Vision](https://doi.org/10.1167/9.7.4); [Tatler 2007, J. Vision](https://doi.org/10.1167/7.14.4)).
- In dynamic scenes, the gaze of many viewers clusters on points of high motion, called attentional synchrony ([Smith & Mital 2013, J. Vision](https://doi.org/10.1167/13.8.16)). Flicker and motion contrast predict where saccades go ([Carmi & Itti 2006, Vision Research](https://doi.org/10.1016/j.visres.2006.08.019)).
- Letters far from where one looks are hard to recognize when other shapes are near them: crowding. Only a central "uncrowded window" can be read ([Pelli & Tillman 2008, Nature Neuroscience](https://doi.org/10.1038/nn.2187); [Pelli et al. 2007, J. Vision](https://doi.org/10.1167/7.2.20)).

**What captures attention.**

- An abrupt onset captures attention involuntarily ([Remington, Johnston & Yantis 1992](https://doi.org/10.3758/bf03212254); [Jonides & Yantis 1988](https://doi.org/10.3758/bf03208805)).
- Motion per se does not, but the onset of motion does ([Abrams & Christ 2003, Psychological Science](https://doi.org/10.1111/1467-9280.01458); [Smith & Abrams 2018](https://doi.org/10.3758/s13414-018-1548-1)).
- People attending to one thing often miss a fully visible, unexpected event ([Simons & Chabris 1999, Perception](https://doi.org/10.1068/p281059)). Those who notice it do so soon after it appears. Doubling or tripling how long it is visible barely changes how many notice ([Wood & Simons 2019, R. Soc. Open Sci.](https://doi.org/10.1098/rsos.191333)).

**How long text needs.**

- The BBC asks for about 0.3 s per word, from a rate of 160 to 180 words per minute, and more time "when there is a lot happening in the picture" ([BBC Subtitle Guidelines](https://www.bbc.co.uk/accessibility/forproducts/guides/subtitles/), 4.1 and 4.3.4). A label for an effect should not come before the effect: "Wait until the bang actually happens" (5.5).
- Netflix sets a minimum of 5/6 s and a maximum of 7 s per subtitle ([General Requirements](https://partnerhelp.netflixstudios.com/hc/en-us/articles/215758617-Timed-Text-Style-Guide-General-Requirements)), and at most 20 characters per second for adult English ([English (USA)](https://partnerhelp.netflixstudios.com/hc/en-us/articles/217350977-English-USA-Timed-Text-Style-Guide)).
- "⌘ K" is two symbols, under a word. By these rules 1.5 s is ample to read it, once it is looked at.

**Cues help learning.** A meta-analysis of 32 studies found that cues in multimedia material improve retention (d = 0.27) and transfer (d = 0.34), and lower reported load ([Xie et al. 2017, PLOS ONE](https://doi.org/10.1371/journal.pone.0183884)).

What this means for the two misses (inference): when ⌘K is pressed, the viewer looks at the page near the camera's center and at what changes, the palette appearing over a dimmed page. The keycaps appear about 17° away in a 16:9 Final viewed at a 30° width, in the crowded periphery, with a small 12 px rise. They compete with the palette's own onset and lose. Staying longer would not fix this; appearing nearer the gaze, with a stronger onset, could.

## Single keys that change what is shown

**Evidence.**

- Plain visualizers show single keys: Screenkey, carnac, VS Code, KeyCastr's Svelte. Recorders with a "shortcuts" mode hide them by default: KeyCastr, Keyviz, Tella, Screen Studio (table above).
- The reason given for hiding is typing: privacy (Tella) and noise while writing (Screen Studio). ScreenFlow's narrower mode keeps function and arrow keys, which do not type.
- VS Code and JetBrains go further and name the command a key ran. Their point is the effect, not the key.
- ADR 0018 already settled a like case for Tabs. A switch that "cut from one page to the other" left the viewer unable to "tell why the page changed", so the Final now draws the cause ([ADR 0018](../adr/0018-the-final-draws-a-tab-strip-and-the-cursor-presses-it.md)).

**Inference.**

- A key pressed outside a text field types nothing. It is always a command, single or not. The privacy and noise reasons do not apply to it.
- In a text field, Enter, Escape and Tab act rather than type: they submit, close or move focus. The page shows their result but not their cause, like the Tab switch before ADR 0018.
- Printing keys and editing keys in a field (letters, Backspace, arrows) are typing. The page shows them. They should stay hidden.
- Whether a key "changed something visible" could be judged from the Timeline, for example by a `navigate` or `front` event soon after it. But a palette closing, a dialog opening or a row being selected leaves no such event. A rule by key and focus is simpler and covers those cases.

## Proposal

Each item can become its own issue, or one issue with these parts. The defaults change outright, as AGENTS.md asks.

1. **Record Enter, Escape and Tab in a text field as Shortcuts.** *Evidence:* `showcase`'s Enter was dropped by `src/shortcuts.js` line 31; ScreenFlow and Tella treat Return and navigation keys apart from typing. *Inference:* these keys act. Change `shortcutKeys` so a field drops only printing and editing keys. Apply the same rule in Takes of Apps (`src/app-director.js`). Update GLOSSARY.md's **Shortcut** ("a key or combination pressed outside a text field, or with Control, Alt or Meta held inside one") and `scenarios.md`'s Shortcuts paragraph.
2. **Show single keys by default: `keycaps.singleKeys: true`.** *Evidence:* CueTake never shows typed text, and the tools' reasons for hiding single keys are typing. *Inference:* with item 1, every single key left is a command. `false` still hides them. Keep the count (`×3`) for repeats, such as arrows through a list.
3. **Place keycaps at the bottom center, above one Subtitle row.** *Evidence:* Keyviz, JetBrains and Screenkey default to the bottom middle and VS Code centers its band; gaze is biased to the center and peripheral letters are crowded. *Inference:* default `align: "center"` and raise `bottom` from 40 to about 140 1080p px in 16:9, so a showing Subtitle never covers them. Measure that number against the Subtitles' `fontSize` 56 and `bottom` 40 before settling it. The `vertical` Looks already center them. *Later decided otherwise:* recorded, the bottom center covered the zoomed page's content, such as a palette's rows, so the keycaps went to the top right, white over a light Final and dark over a dark one.
4. **Keep the size.** *Evidence:* 34 px type is within the tools' 32 to 56 px. *Inference:* no change; revisit only if item 3 still leaves them unnoticed.
5. **Make the entrance an onset the eye catches, and draw each press.** *Evidence:* abrupt onsets and motion onsets capture attention; noticing happens soon after onset or not at all; Keyviz and Tella offer zoom and slide entrances; CleanShot animates repeated presses. *Inference:* in the built-in drawing, scale the keycaps in from about 0.85 with a short settle over about 0.18 s instead of the 12 px rise, and press each cap down for a frame or two as its key goes down, modifiers first, as the Cursor presses on a click. This needs the drawing to receive how far into its show it is, which `draw` lacks today (`skills/cuetake/styling.md`, line 87). Do not flash or pulse while it stays.
6. **Keep keycaps until the change they caused has shown.** *Evidence:* longer display barely raises noticing, but BBC timing gives more time when the picture is busy. *Inference:* keep `duration` 1.5 s, but extend a show to end no sooner than 1 s after a `navigate` commit or `front` event that follows its press within `duration`. The viewer who turns to the new page and wonders why can then still find the cause.
7. **Stop zooming on the old focus for a Shortcut.** *Evidence:* no other tool's camera reacts to keys; CueTake's frames the element focused before the press (`src/probe.js`, lines 92-96 and 472-478). *Inference:* a key that is a Shortcut neither starts nor joins a typing burst, so it adds no camera target. Keys typed into a field keep theirs. What the Shortcut opened gets the camera through the next action, such as `d.type` into the palette, or a `d.focus`.
8. **Let a Shortcut carry a name.** *Evidence:* VS Code and JetBrains show the command's name by default; Camtasia and Arcade use authored callouts; cues improve learning. *Inference:* `d.press('Meta+K', { name: 'Search' })` notes the name with the Shortcut; the Edit's `shortcuts` entry holds it as `name`, editable without recording again; the built-in draws it after the keys, as VS Code does. Read `skills/cuetake/scenarios.md` before adding the option, as AGENTS.md asks.
9. **Optionally, a key sound.** *Evidence:* weak; the BBC notes that viewers with some hearing use sound to direct their eyes to subtitles (5.1). *Inference:* play `clickSound`'s tap at a Shortcut's press, as for a click. Decide by ear in a real Final.
10. **Skill guidance in `directing.md` and `scenarios.md`.** *Inference, from the evidence above:*
    - A key that opens or changes something is a beat of its own. Hold after it, as before a decisive action, so the keycaps and what opened show together.
    - With a Narration, say the key in the Line that covers it ("Press Command-K to search"), timed to the press, not before it (BBC 5.5).
    - When the keyboard is not the point, click the palette's item instead of pressing Enter. The Cursor then shows the cause.
    - `verify` could warn when a navigation follows a key press that shows no keycaps, naming the time, as it warns about a Mask that found nothing.

To check the change, record `examples/showcase-keys.mjs` before and after, and look at the frames around ⌘K and Enter: where the keycaps sit against the palette, whether Enter shows, and what the camera frames.

## Not found or not checked

- Screen Studio's default position, duration and animation, and Tella's default size, position and linger, are not in their docs.
- carnac's default placement is not set in its settings file; its fade animation was not read.
- ScreenFlow's and CleanShot X's placement, size and timing are not on the pages cited.
- No source measures how long keycaps need to be noticed. The numbers in the Proposal are inference, to be checked by eye in a Final.
