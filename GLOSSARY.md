# CueTake

CueTake records product demos of web pages and desktop Apps for AI agents: an agent writes a Scenario, CueTake captures a Take and renders its Final video. An agent also builds a Film from such Takes.

## Language

### Recording

**Brief**:
What a demo is to show, as the agent settled it from the request: who it is for, where it will be shown, and the Outcomes it proves, in order.
_Avoid_: requirements, spec, plan

**Outcome**:
A change in the page or App that the viewer should remember, such as an invite sent; a Take proves one or more Outcomes, in order.
_Avoid_: goal, feature

**Scenario**:
A trusted script describing one demo: the start page or App, the Look it is recorded with, the timed interactions, and the evidence that the demonstrated changes happened.
_Avoid_: script, flow file, recipe

**Director**:
What a Scenario's `run` is handed to act on the page or App like a person: it moves the cursor, clicks, types, drags and scrolls at a human pace, and marks camera targets and Lines.
_Avoid_: driver, bot, automation

**Target**:
A box over a span that the viewer must see, either to read, zoomed until its text reads, or whole: what the Director clicked or typed into, what a drag grabbed and where it landed, a menu an action opened, what an action changed beside it or, far from it, where the page announced it, a Shot, a Dialog, or a page that changed whole. The camera plans its Views from the Targets, not from the kinds of events that brought them.
_Avoid_: zoom target, focus target, attention item

**Shot**:
A span the Scenario points the camera at with `d.focus`: the camera is on its box from the moment it is called until the shot ends, something else takes the camera, or its Tab closes or stops showing. The clicks, typing and drags the camera follows on its own are Targets too, but not Shots, and the wide shot, the camera at zoom 1, is not one either.
_Avoid_: focus target, manual zoom

**Dialog**:
Something an action brings up over the page or App that the viewer must take in whole: a modal dialog, a sheet, or a Tab that opens as a popup window. A menu, list or tooltip that opens beside what was pressed is not one.
_Avoid_: modal, popup, overlay

**Hold**:
A span the Scenario chose to keep the Take on what shows, with `d.wait` or `d.at`. It is deliberate, so it is never Dead time, even while the page goes on loading.
_Avoid_: pause, delay, sleep

**App**:
An installed desktop application, or an iOS one on a device of the Simulator, that a Scenario starts instead of opening a start page.
_Avoid_: client, program, binary

**Desktop**:
The part of the screen a Take of Apps shows: the windows of the Apps it records, where they are and in their order, with nothing else on the screen; for an iOS App, its device's whole screen.
_Avoid_: screen, display, stage

**Take**:
One recording attempt and everything it produces, kept together in its own folder.
_Avoid_: recording, run, project

**Tab**:
One page or Desktop a Take shows: the start page, or one the demo opened, as a new tab or a popup window; a Take of Apps shows a single Tab, its Desktop. One Tab is in front at each moment. A Take that ever shows a new tab beside its first draws a strip of tabs in the window's chrome throughout, in place of its address field, each tab its page's title and favicon; the Cursor presses a tab to switch.
_Avoid_: page, window, popup

**Rehearsal**:
A Scenario played without recording in the browser that would record it, on a page then held open so the next steps can be tried on it, one at a time; a step that works is written into the Scenario.
_Avoid_: dry run, test run, exploration

**Capture**:
The phase that drives the page or App through a Scenario and produces the Source and the Timeline.
_Avoid_: recording phase

**Source**:
The unedited picture of one Tab produced by Capture, in device pixels, with its Sound; a Take has one Source per Tab.
_Avoid_: raw video, recording

**Sound**:
What a page or App played aloud during Capture, recorded with the Source of its Tab. An App's Sound includes what the processes working for it played, but not what a service shared by every app or another app played for it, nor the microphone. The Final plays it only where the Edit lets it be heard.
_Avoid_: page audio, app audio, system audio

**Timeline**:
Every interaction observed during Capture (pointer path, presses and releases, the cursor shape the page asked for or macOS showed, typing, Shortcuts, focus targets, each element an App focused, the font size of what each click, typing, drag and App focus landed on, where each Line was said and any of its words the Scenario waited for after the voice said it, the Marks, the Fast-forwards the Scenario marked, its Holds, where it hid the Cursor, where it let Sound be heard, each navigation of a page, from a page load or reload to a same-document one such as a `pushState` or a fragment jump, which Tab is in front, each Tab's title and favicon as its page changed them, each switch to a tab of the strip with the time the Cursor's glide to it took, when the Cursor set off for each click and drag and when it came to rest there, where and when each hover and move came to rest and when it set off (a `glide` event), each Dialog with its box once settled, its Tab and when it showed and closed (a `dialog` event), each menu a click opened beside it (a `menu` event), what each click, drag, typing and Shortcut changed on a page or in an App once it settled, with its box, its Tab, when the action it followed was and whether the page announced it, in a live region or floating over it as a toast (a `change` event), the boxes of each element a Mask follows and the line boxes of each passage it follows), timed from the start of Capture and positioned in the CSS pixels of the Tab it happened in.
_Avoid_: event log, camera events

**Shortcut**:
A key or combination pressed outside a text field, or in one with Control, Alt or Meta held, or Enter in a field of one line or Escape in any, which the Final shows as keycaps, with the name the Scenario gave it; typing into a field is not one, since the page already shows it, nor is the Select All that typing over a field's text begins with.
_Avoid_: hotkey, keystroke, key event

**Home**:
Where CueTake keeps Scenarios, Takes, Looks and Films: a project's own, when the skill that ran is installed in that project, otherwise the user's, shared by every project.
_Avoid_: workspace, data dir, storage

**Auth profile**:
A saved, named login state that a Take of a web page can start from, so login never happens on camera. A Take of an App starts with the login the App already has.
_Avoid_: session, cookies, login state

### Rendering

**Edit**:
The editable choices that turn a Source and Timeline into a Final: camera, cursor, click effects and click sounds, the Shortcuts shown and their keycaps, frame styling, how Tabs switch and where popup windows sit, Fast-forwards, Masks, where the Cursor is hidden, Line timing, where Sound is heard and how loud, Subtitles, the Title, the Start card, the End card, the span of the Loop, and output, together with the shader, drawing-code and image files those choices name, kept in the Take.
_Avoid_: camera edit, render config, project settings

**Fast-forward**:
A span of a Take the viewer need not sit through, that the Final plays faster at its rate: a wait the Scenario marked, or a span written into the Edit.
_Avoid_: speed-up, timelapse, idle skip

**Dead time**:
A span of the Final where nothing happens that the Scenario chose: no Line is said, no Sound is heard, the Cursor and the camera are still, no scroll the Scenario made turns the wheel, nothing the Scenario pointed the camera, a spotlight or a highlight at shows, and it is no Hold. It is the Take waiting on the page or App, such as for a load; CueTake finds it so the agent can make it a Fast-forward.
_Avoid_: idle span, gap, pause

**Mask**:
A region of one Tab's page, hidden or pointed at for a span of a Take: blurred past reading, covered with a solid color, spotlit, with the rest of the frame dimmed, or highlighted, tinted as a selection marks words while the Cursor stays. It follows an element the Scenario named, or the words of a passage inside one, one box per line they cover, or sits at a fixed box.
_Avoid_: redaction, blur box

**Background**:
What fills the Final around the window: a list of image and shader layers, each drawn over the one before. It stays still while the camera moves the window over it.
_Avoid_: backdrop, wallpaper, gradient

**View**:
What the camera shows at a moment: at zoom 1, the wide shot, the whole Final, or the window's box under a Look that zooms inside it; zoomed N times, a part of that 1/N as wide and as tall, kept to the window wherever the window can fill it. A Target is framed against the View, not against the page.
_Avoid_: crop, visible area

**Title**:
The words a Take shows above the window throughout it, such as the demo's name, rising into place as the Take starts, after any Start card, and leaving with the Take for an End card, styled and animated by the Look.
_Avoid_: heading, headline, caption

**Start card**:
The card a Final opens on before its Take starts, such as a logo, a headline and what the demo shows, with its words from the Edit and its styling from the Look.
_Avoid_: intro, title card, opening slide

**End card**:
The card a Final closes on after its Take ends, such as a logo, an address and a call to action, coming in as the Take leaves, with its words from the Edit and its styling and animation from the Look.
_Avoid_: outro, end screen, closing slide

**Cursor**:
The pointer Render draws over the page or Desktop, following the Timeline's pointer path, in the shape the page or macOS showed once it settled, so passing over links and text keeps the shape before, pressed while a button is held; for an iOS App it is a finger's dot. It is gone where the Scenario hid it, while a spotlight shows, and as the Final heads back to the wide shot at its end, and it fades while a field is typed into, returning as the pointer next moves, unless the Edit's `cursor.hideWhileTyping` is off.
_Avoid_: mouse, pointer sprite

**Look**:
A named, reusable set of the Edit choices that do not depend on one Take (frame styling, how Tabs switch, cursor, click effects and click sounds, keycap styling, Subtitle, Title, Start card and End card styling, output size and quality, camera behavior), with the files they name, that a new or existing Take can adopt, together with the viewport a new Take is captured at, a page's or the size of an App's Desktop. A Look comes with CueTake or is saved in a Home; one in a project's Home hides one with the same name in the user's, which hides one that comes with CueTake.
_Avoid_: style, theme, preset

**Preview**:
A still picture of a Take composed exactly as Render would compose it, one tile per Look being compared, made without producing a Final.
_Avoid_: thumbnail, mockup, frame

**Render**:
The phase that composes the Final from the Source, the Timeline and the Edit.
_Avoid_: convert, export, encode

**Final**:
The finished video a Take delivers.
_Avoid_: output, export, result

**Loop**:
A short, muted video of a Take whose end meets its start, written beside its Final, for pages that autoplay it.
_Avoid_: GIF, clip, teaser

### Films

**Film**:
A promo video of a product, built outside CueTake in HyperFrames from whatever serves it: the product's own page as code, Plates, screenshots, drawing, animation, music and sound effects.
_Avoid_: promo, trailer, edit, montage

**Plate**:
A Take recorded as footage for a Film: its Final is the page and the Cursor alone, filling the frame, with the camera still.
_Avoid_: clip, B-roll, raw footage

**Mark**:
A moment the Scenario named with `d.mark`, with the box of what showed there when it gave one. The verification report tells it in the Final's seconds and pixels, so that a Film's animation leaves from exactly there.
_Avoid_: cue, keyframe, anchor

**Cue list**:
The file a Film's code writes beside its picture: its duration, its beat, its Seams, what its music does, and when each Line of its Narration starts and each sound effect meets the picture, in seconds.
_Avoid_: soundtrack, timeline, audio script

**Seam**:
A moment where one shot of a Film gives way to the next.
_Avoid_: transition, cut, splice

### Narration

**Narration**:
The spoken commentary of a Take: Lines in one language, written by the agent and voiced outside CueTake.
_Avoid_: voiceover, script, audio

**Line**:
One stretch of speech in a Narration, with its text, its audio and the time it starts.
_Avoid_: cue, segment, utterance

**Phrase**:
A run of a Line's text, marked by the agent, that a Subtitle row never splits; a Line's Phrases join to its text exactly.
_Avoid_: chunk, word group, segment

**Subtitles**:
The text of a Narration shown in time with its Lines, written as subtitle files and optionally drawn into the Final.
_Avoid_: captions
