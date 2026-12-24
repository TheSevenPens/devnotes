---
description: How Moko, an Electron painting app, handles pen and tablet input on Windows and macOS, read from its shipped code. What it repairs in Chromium's pen events, how it adds WinTab, and what that teaches.
---

# How Moko handles pen input

Moko is a painting app by Marc Brunet (Cubebrush). Its GPU canvas and its brushes have pages of their own: [Moko's GPU canvas](moko-gpu-canvas.md) and [Moko's brush engine](moko-brush-engine.md). It is an Electron app: a web page that paints with WebGPU, inside Chromium, with a few native helpers. That makes it the closest shipping example of what these notes' web track builds, and its code works around several problems the notes describe.

> **Read from versions 1.0.0 and 1.0.1.** Moko 1.0.0 (Electron 43.8.7, Chromium 150) was released on 14 December 2026, and read the next day. The Windows build of 1.0.1 (built 23 December 2026, same Electron) was compared with it on 24 December; [What the update changed](#what-the-update-changed) lists the differences. **The [macOS](#macos) section is still 1.0.0:** the 1.0.1 Mac build has not been read. Everything here comes from the installed code, not from running it with a tablet, except where the macOS section says otherwise. Outside that section, "code" means the Windows build. **Take another pass at a later version.**
>
> **How sure each part is.** The main-process files ship as readable source with long comments; statements from them are marked **code**. The page's own code ships as a minified bundle; statements from it are marked **minified**, and could be off in small ways. Only one thing here is **measured**: the pressure steps on macOS.

## In short

* **Moko treats Chromium's pointer events as a lossy view of the pen** and repairs it in three places with native code: samples Windows packs into one pointer message, moves Windows merges while Electron's UI thread is busy, and a pen button Chromium drops.
* **WinTab works in a web-tech app** when a separate process reads it and the page fuses its packets with Chromium's events by time.
* **Electron's main thread is the input thread.** Moko never starts a process or does slow work on it.
* **On macOS none of that exists.** Moko has only Chromium's pointer events there, probably at about half the rate the pen can give (worked out, not measured).
* **Every repair writes a short, private log line,** so a user's tablet problem can be diagnosed from one log file.

## What the update changed

**Almost nothing in the pen path.** The Windows files for WinTab, pen history, pointer history, the side-button relay, helper starting, frame pacing and title-bar dragging are byte-identical to 1.0.0's. **(code)** The page's coalesced events, eraser handling, popup clocks, first-dab pressure, pressure easing, gap filling and history merging are the same code apart from renamed variables. **(minified)** What did change:

* **WinTab pressure reaches more tools:** Lasso Paint, Liquify, the Magic Fill Brush and the Pen tool, according to the release notes. How it does that is under [WinTab](#wintab-in-an-electron-app).
* **One pressure curve for all brushes,** as an option ([Pressure](#pressure)).
* **A failed stroke is taken back more carefully.** When painting fails part-way, for example because the GPU device was lost, the page now restores the tiles of every stroke that has no History entry yet, not only the current one. **(minified)**

## The layers

| Layer | Runs in | What it fixes | On by default |
| --- | --- | --- | --- |
| Pointer events (Windows Ink, macOS) | The page | Baseline pen, mouse and touch input | Yes |
| Pen history (`GetPointerPenInfoHistory`) | Main process, a native add-on (`pen-history.node`) | Pen samples Windows packs into one `WM_POINTERUPDATE` | Yes, when the add-on loads |
| Pointer history (`GetMouseMovePointsEx`) | A helper process | Moves Windows merges while Electron's UI thread is busy | Yes |
| WinTab reader | A helper process, one per driver | Pressure and tilt with Windows Ink off | No: *WinTab (experimental)* in Preferences |
| Side-button relay | Main process | A driver's "Right click" that Chromium drops under Windows Ink | Yes |

Every native piece reaches the page the same way: the main process validates each message, then forwards it over Electron's IPC. The page owns all the merging, so the main window and every floating document window share one input pipeline. **(code)**

## The page: pointer events

* **Coalesced events, queued and painted on the frame.** Each `pointermove` is unpacked with `getCoalescedEvents()`, every sub-sample is queued with its own `timeStamp`, and a per-frame tick paints the queue. **(minified)** This is what [Live input](../build-a-pen-web-app/6-live-input.md#coalesced-events) recommends.
* **`pointerrawupdate` where latency matters.** Drags in some tools, and pen input in floating document windows, listen to `pointerrawupdate` for pens and fall back to `pointermove` for the mouse. **(minified)**
* **Each sample records its precision:** the size of one input step in document units at the current zoom and device pixel ratio, so later stages can tell real movement from rounding. **(minified)**
* **The eraser end is a tip.** Contact is `buttons & 33` (tip bit 1 or eraser bit 32), and an eraser `pointerdown` with `button` 5 is rewritten to `button` 0, so the rest of the app sees an ordinary press. **(minified)**
* **Popup windows have their own clock.** Floating documents are popup windows of the same page, each with its own `performance.timeOrigin`. Moko rewrites every pointer event's `timeStamp` from a popup, and its coalesced and predicted events, onto the main window's clock. **(minified)**

## Recovering samples Chromium loses

Samples are lost in two different places, so Moko has two mechanisms. **(code)**

**Samples packed into one pointer message.** Windows can pack several pen samples into one `WM_POINTERUPDATE`; only `GetPointerPenInfoHistory` returns them all, and Chromium does not call it ([Timing](../pen-input-on-windows/pipeline/3-timing.md#wm_pointer-coalescing)). A small native add-on does. One catch: Electron's `win.hookWindowMessage` sees only the top-level window, but pointer messages go to Chromium's child window, `Chrome_RenderWidgetHostHWND`. The add-on finds those children and forwards their pointer messages to the hook. It returns up to 4,096 history entries per message; the page aligns the native clock with its own by the smallest observed delay, checks sequence numbers, and adds the samples it never received.

**Moves merged while the UI thread is busy.** The source comment states it: "While Electron's browser UI thread (this process's main thread) is busy, Windows merges the mouse and pen moves that queue for Moko's windows, and a stroke drew a straight chord over them." A long-lived helper process polls `GetMouseMovePointsEx` on its own thread and streams the moves during a stroke. The page fills the gaps in its stroke with moves it never received, but only through a screen-to-canvas mapping it has checked: during each stroke it keeps up to 16 observed samples and requires each to appear in the helper's history within about 1 px and 48 ms.

## WinTab in an Electron app

WinTab is opt-in, labelled *WinTab (experimental)*, and the hint tells the user to turn Windows Ink off in the driver. With Ink off Chromium sees the pen as a mouse. Moko keeps those mouse events for position and timing, and takes pressure, tilt, twist and the eraser from WinTab. **(code, and minified for the merging)**

* **WinTab is never loaded into Electron.** A helper process loads `Wintab32.dll`, reads packets with `WTPacketsGet`, and prints them as JSON lines: up to 64 packets of 11 integers each (status, time, serial, cursor, buttons, x, y, pressure, azimuth, altitude, twist). A malformed line stops the reader; a reader that exits is restarted twice before the mode reports failure.
* **Two readers, one per driver:** System32's `Wintab32.dll`, and Huion's own 64-bit copy, which must pass a path pattern, a SHA-256 hash and a signature check before it loads.
* **One context per window.** Some drivers, Huion's among them, feed only the context of the window in front, so each floating window has its own readers. When focus moves, the new window starts reading first and the old one stops 100 ms later.
* **Fusing by time.** For each mouse event, Moko uses the latest packet only if it arrived within 50 ms, then the packet nearest the event's `timeStamp`.
* **Sub-pixel positions.** Moko learns the offset between the two streams and uses WinTab's finer position when it agrees with the mouse event within 0.75 device pixels.
* **No pressure left over from the last stroke (1.0.1).** A mouse press can arrive before its first WinTab packet, when the newest packet still belongs to the previous contact. 1.0.1 remembers when the last contact ended and marks such a sample as stale. Lasso Paint and the other tools that ask for the pen's pressure then see "no reading yet" instead of the old value.
* **Pressure for a tap (1.0.1).** Tools that place points, such as Lasso Paint's polygon, take the firmest packet between press and release, so a short tap still gets a real pressure even if no move event fell inside it.

## The pen side button under Windows Ink

The longest file in this area (38 KB) exists for one bug, measured on Marc's own pen in a trace dated 17 October 2026 **(code)**:

* A pen button set to **Right click** in the Huion driver, with **Windows Ink on**: the OS cursor does not follow a hovering pen over a Moko window, so the click lands at the stale mouse position, and **Chromium drops it: no DOM event at all.**
* With Ink off, the pen is a mouse and Chromium delivers the right press normally.
* All that reaches Moko is a `WM_RBUTTONUP` at the top-level window hook; the matching down goes to Chromium's child window and shows only as a `WM_PARENTNOTIFY`.

Moko places the press at the last pen hover point and offers it to the page, which accepts it only right after pen hover, with no contact or touch. An accepted press is injected as an ordinary right click. The same relay rebuilds Alt plus side-button drag (brush size), and tells a hand press from Windows' press-and-hold click: the click Windows makes has its down and up together, while a hand press is held 45 ms or more.

## Pressure

* **First-dab pressure** (Moko's #1301). When pressure drives size, the press's pressure is compared with the next samples; if the first dab is more than 0.04 above the pen's reading, the lower value is used, so a stroke does not start with a blob. **(minified)**
* **Easing with a fast release.** Pressure is eased part of the way towards each new reading, but when the eased value runs more than 0.04 above the pen it snaps to the pen and follows it exactly while pressure keeps falling. Small jitters are smoothed; lifts stay crisp. **(minified)** Compare [Pressure smoothing is separate](../processing-pen-data/smoothing-what-the-artist-feels.md#pressure-smoothing-is-separate).
* **One curve for all brushes (1.0.1).** *All brushes*, under the pressure graph, replaces each brush's own pressure curve with a shared one. It starts as a copy of the current brush's curve, and turning it off brings the brushes' own curves back. **(minified)**
* **Stabilizers:** *Smooth*, and *Rope* with a rope length, a pulled string. **(minified)**

## macOS

> **Version 1.0.0.** The 1.0.1 Mac build has not been read. The page code for tablets that arrive as a mouse is unchanged in the 1.0.1 Windows build, and in 1.0.0 both platforms shipped the same page code, but nothing below was rechecked on a Mac.

Read on 15 December 2026 from the Mac build of 1.0.0 (Electron 43.8.7, Chromium 150.0.7871.250, the versions the Windows build has), on an M4 Pro Mac mini with macOS 27.2.1 and a Wacom Cintiq 24 Touch.

### No native pen code

**Pointer events are the only pen source on the Mac.** The app holds no native add-on and no helper program of its own: only Electron's helpers and the Squirrel updater. The WinTab readers, both history recoveries and the side-button relay all return early unless the platform is Windows. **(code)** So on the Mac nothing recovers a lost sample, and no `[moko-tablet]` line is written.

### About 60 samples a second

macOS merges mouse and pen moves before an app sees them, unless the app calls `NSEvent.setMouseCoalescingEnabled(false)`. That name does not appear anywhere in Moko's Electron framework or its main executable, so merging stays on. **(code)**

The [Mac probe](../build-a-pen-mac-app/probe.md) measured what that costs, in its own AppKit app on this Cintiq: about 58 events a second with merging on and 115 with it off ([results](https://github.com/TheSevenPens/codex-macpendemo-1/blob/main/probe/results/session.md)). Moko should therefore get about half the samples it could. `getCoalescedEvents()` cannot return the rest, because they are merged before Chromium receives them. This is worked out from the two findings; Moko's own rate was **not measured**.

### Tablets that arrive as a mouse

If a mouse-type press has a pressure other than 0 or 0.5, or any tilt, twist or tangential pressure, Moko treats it as a tablet and keeps those values. **(minified)** tldraw uses a similar test ([Other pen-aware web apps](../build-a-pen-web-app/related-projects.md)).

Chromium's source at this version shows how such an event can happen ([render_widget_host_view_cocoa.mm](https://github.com/chromium/chromium/blob/150.0.7871.250/content/app_shim_remote_cocoa/render_widget_host_view_cocoa.mm), [web_input_event_builders_mac.mm](https://github.com/chromium/chromium/blob/150.0.7871.250/components/input/web_input_event_builders_mac.mm)):

* Each web view remembers one pointer type. Only a tablet **proximity** event sets it to pen or eraser.
* Any ordinary mouse or trackpad event sets it back to mouse.
* A pen move or press carries pressure, tilt and rotation, but **does not change the remembered type.**

So if the view missed the proximity event, or a mouse moved while the pen stayed in range, the pen's events say `pointerType: "mouse"` and still carry real pressure. That this is why Moko added the test is our reading; its code does not say.

The workaround has two limits **(minified)**:

* **The eraser is lost.** Chromium learns about the eraser from the same proximity event, so Moko sets `eraser: false` on this path, and an eraser end would paint.
* **It is decided once, at the press.** A press with exactly 0 or 0.5 pressure and no tilt or twist stays a mouse for the whole stroke.

When the type is right, the eraser works as on Windows: Chromium reports `button` 5 and `buttons` 32, which Moko already handles.

### Pressure steps

Chromium passes `NSEvent.pressure` through unchanged. **(Chromium source)** Moko's log held one pen press, with five pressures: 0.467, 0.486, 0.482, 0.506 and 0.522. All five are multiples of 1/255, to the three decimals logged. **(measured, one press)** That agrees with the roughly 1/255 steps the Mac probe saw in AppKit, so the coarse steps are already there before Chromium.

### Other Mac-only handling

* **A button that drops out mid-stroke.** If a captured pointer reports no buttons during a drag, Moko keeps the stroke going for up to 50 ms before ending it. **(minified)**
* **Control-click** becomes a right click, including its moves and coalesced events. **(minified)**
* **Trackpad.** Two fingers pan; a pinch, or scrolling with Option or Command, zooms. On Windows the wheel zooms. **(minified)**
* **Trackpad rotation.** Chromium gives pages no rotate gesture, so the main process forwards Electron's macOS `rotate-gesture` event. **(code)** The page ignores the first 3 degrees, and a preference turns it off. **(minified)**
* **Picking a color outside the canvas.** The Alt-drag picker starts `moko-color-picker.exe` on every platform, and the Mac app does not contain it, so it should fail with an error message. **(code, not tried)** The color picker's separate *Screen* button uses the browser's `EyeDropper`, which Chromium builds on macOS's `NSColorSampler`.
* **Floating documents** are child windows, which macOS moves with their parent. Moko unlinks them while the main window is dragged and links them again afterwards. **(code)**
* **Shortcuts.** Hide and Minimize move to Control-Command-H and Control-Command-M, because Command-H and Command-M are painting commands. **(code)**

### The app itself

| What | Value |
| --- | --- |
| Bundle | `co.cubebrush.moko`, universal (Intel and Apple silicon), macOS 12 or later |
| Signing | Developer ID, hardened runtime, notarized; not sandboxed, not the App Store |
| Entitlements | `allow-jit` and `allow-unsigned-executable-memory` only |
| Documents | Owns `.moko`; also opens PSD, PSB, PNG, JPEG and TIFF |
| Quick Look | No extension, so no `.moko` previews in Finder |
| Data | `~/Library/Application Support/Mokobrush`, with the log in `logs/app.log` |
| Updates | Squirrel.Mac, whole downloads; only in a copy signed by Cubebrush |

`Info.plist` has camera, microphone, audio capture and Bluetooth messages, but they are generic ("This app needs access to..."), and the page's code never asks for a camera, microphone, Bluetooth, USB or HID device.

### Still open

These need a person with the pen, or a second machine: which `pointerType` the Cintiq gives and how often it is wrong, the eraser end, the side buttons, hover, barrel rotation, touch on the Cintiq, mapping across two displays, an iPad over Sidecar, and which permission prompts appear. They are listed in [issue 167](https://github.com/TheSevenPens/devnotes/issues/167).

## Electron and Chromium settings

**(code)**

* **No process starts on the main thread** (Moko's #925). Node's `spawn` blocks until Windows' `CreateProcess` returns; on one test machine an antivirus held each new helper about 26 s, so the page never loaded. Every helper now starts on a worker thread, and the helpers start before they are needed, never during a stroke.
* **Occlusion detection off.** Chromium's `CalculateNativeWinOcclusion` "misfires on some setups and throttles a visibly-focused window's rAF to ~1fps", so Moko disables it.
* **The fast GPU** (Moko's #846). WebGPU's `powerPreference` is ignored on Windows, so Moko asks Chromium for the high-performance GPU with a command-line switch.
* **Small machines (1.0.1).** On Windows PCs with 4 GB of RAM or less, Moko turns off resource suballocation in Dawn, Chromium's WebGPU layer (`disable_resource_suballocation`).
* **GPU recovery.** After a GPU reset Chromium can block 3D APIs for the page until restart; Moko turns that off so it can create a new WebGPU device.
* **Frame pacing per monitor.** When the window sits on a secondary monitor whose refresh rate differs from the primary's by more than 5 Hz, the page paces frames to the window's own rate.
* **Pen drag on the title bar.** A pen or touch drag on the custom title bar moves the window, because native window dragging does not always work with a pen.

## Diagnostics

Moko is built to explain its own input failures from a user's log, without asking the user to run tools. **(code)**

* The page writes one-line records such as `[moko-tablet] v=4 ...`, `[moko-gapfill] v=1 ...` and `[moko-first-dab] v=1 ...`. The main process copies a line to `app.log` only if it matches a strict pattern for that version.
* The records hold counts, rates, timings, pressures and named reasons (`driver-not-responsive`, `huion-not-fed`), **never stroke positions.**
* Hard caps keep a long session from flooding the log: for example 120 tablet lines per window.
* Every module takes its process starter, timers and clock as parameters, and a development build can replace the WinTab reader with a script that feeds synthetic packets.
* Comments name issue numbers, test machines and dated traces of Marc's own hardware, so a later reader knows why each workaround exists.

## What it teaches

1. **Expect Chromium to lose pen samples in two places** on Windows: inside one pointer message, and while the UI thread is busy. `getCoalescedEvents()` fixes neither; the native history APIs can.
2. **Electron's window hook sees only the top-level window.** Real input messages go to Chromium's child window.
3. **Keep vendor drivers out of the app's process.** A crashing or hanging driver then costs a restart, not the app.
4. **Fuse sources by time, then verify.** Position from one source, pressure from another, matched by timestamp, and a mapping trusted only after it has matched real samples.
5. **The first and last samples need care:** the start-of-stroke pressure spike and a slow release are both visible.
6. **Pen buttons are a weak spot.** Test them on several brands, with Windows Ink on and off.
7. **On macOS, do not trust `pointerType` alone.** A pen can arrive as a mouse with real pressure, and then the eraser cannot be told from the tip.
8. **Build diagnostics into the product:** small, private, rate-limited, with named reasons.

## Sources

The extracted files (14 main-process files, 7 reformatted excerpts of the page bundle, and strings from the two native helpers) are kept in the project's working files, not in this repository, since they are Moko's code.
