---
description: >-
  Build the pen painting app of the web guide as a native macOS app - Swift,
  AppKit and Metal, built with Swift Package Manager - reading the guide's
  platform-neutral pages as they are. A first draft, w
---

# Build a pen Mac app

> **Draft 0, December 2026.** Written before any agent has built from it, and before anything on it was measured on a Mac. Every statement is marked **known** (Apple's documentation, or the dev notes' own pages) or **reported** (developers' reports, not yet checked here). The [probe](probe.md) measures the reported ones on Seven's Mac; what it finds will rewrite this page.

[Build a pen web app](../build-a-pen-web-app/) teaches how to build a painting app, layer by layer. [Build a pen Windows app](../build-a-pen-windows-app/) builds the same app natively on Windows. This track does the same on macOS.

It has two purposes:

1. **To test the dev notes.** The Mac is the dev notes' second native platform, and the first with a language (Swift) and a user interface framework (AppKit) that no earlier track used. Every place where the guide quietly assumed the browser, Windows, C# or Avalonia should show up here as a place where the agent had to guess.
2. **To learn about speed.** Apple silicon shares one memory between the CPU and the GPU, and macOS has its own way of timing frames. Both may change what the fastest way to draw is.

## The stack

| Part           | Choice                                                                                                                            | Why                                                                                                                                                                                                                                                                                 |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Minimum system | **macOS 27.2** on **Apple silicon, M4 Pro or newer**                                                                              | Seven's decision: no compatibility with older systems or Intel Macs. Any API in macOS 27.2 may be used, and the app may assume the M4 Pro's GPU features. Set the package's platform to `.macOS("27.2")`                                                                            |
| Language       | **Swift**, the version that comes with the installed Xcode                                                                        | Apple's own language for Mac apps                                                                                                                                                                                                                                                   |
| User interface | **AppKit**                                                                                                                        | The Mac's native desktop framework, and the one serious drawing apps use. Its mouse events carry the pen's pressure, tilt and rotation; it does the Mac's real menus, panels and windows. **Not SwiftUI:** it has no pen pressure or tilt, and less control over drawing and timing |
| Drawing        | The document on the CPU, exactly as the core pages say; shown through **Metal**, on the GPU, in a view backed by a `CAMetalLayer` | Painting must be exact and testable; showing it must be fast. Metal is the Mac's GPU interface, as Direct3D is on Windows                                                                                                                                                           |
| Building       | **Swift Package Manager** (`swift build`, `swift test`), not an Xcode project                                                     | Everything builds and tests from the command line, and the package is plain text an agent can read and change                                                                                                                                                                       |
| Shaders        | Compiled **while the app runs**, from source text in the app (`MTLDevice.makeLibrary(source:options:)`)                           | Precompiled shader files (`.metal`) need Xcode's Metal Toolchain, which is a separate download even when Xcode is installed (`xcodebuild -downloadComponent metalToolchain`). Compiling at run time needs nothing more. **Known** (Apple's documentation)                           |

**There is no pen library.** On Windows, WinPenKit gives the app pen input with the traps already handled. Nothing like it exists here yet. The pen comes straight from AppKit's events, and the [probe](probe.md) finds out what they really deliver. If the Mac's pen input turns out to need as much care as Windows', the probe's input code is where a Mac pen library would start.

## The Mac's pen input, as far as it is known

**How tablet data arrives (known, Apple's&#x20;**_**Handling Tablet Events**_**).** A tablet driver turns the pen into ordinary mouse events (`mouseDown`, `mouseDragged`, `mouseUp`, `mouseMoved`) that carry an extra _subtype_, `tabletPoint`, and the pen's values: pressure, tilt, rotation and tangential pressure. Two more event types exist:

* **Proximity events** (`tabletProximity`) say when a pen comes into or leaves the tablet's range, and which end of the pen it is (the tip or the eraser).
* **Native tablet point events** (`tabletPoint`) arrive instead of a mouse event in a few cases: between pen-down and the first drag, when only the pressure changes; when a second pen is in use; and when the driver is set not to move the cursor.

So an app reads the pen from all three: the mouse events with the tablet subtype, the native tablet point events, and the proximity events.

**Merged events (reported, not yet measured).** macOS can merge fast mouse events, so an app gets fewer events than the device sends. There is a switch, `NSEvent.isMouseCoalescingEnabled`, to turn the merging off. Developers report that since macOS 26.2 mouse-move events reach an app only once per screen refresh (60 a second on a 60 Hz display, even from a mouse that reports over 400), and one developer found that turning merging off did not restore them. No report says whether pens are affected. If they are, a pen that reports 200 times a second arrives 60 times a second, and every page about smoothing, lag and stroke shape must say so. **The probe measures this first.**

**A blocked main thread loses pen events (reported, by Krita).** Krita's long-running "jaggy lines on the Mac" bug was a call that made the main thread wait for the GPU. While it waited, macOS dropped the pen's events. Never make the main thread wait for the GPU.

**Simulated pen input with pressure may not work (reported, by Apple).** On Windows, the tests inject pen input into the system. On a Mac, posting simulated events needs the Accessibility permission, and Apple's engineers confirmed in 2026 that a simulated pen (a virtual digitizer) reaches apps with its pressure always 0. Real tablet drivers avoid that path. So the Mac's tests replay recorded strokes **inside the app**, through the same path live input takes, as the [benchmark](../painting-app-ui/shell-spec/benchmark.md) already does on the web and in Avalonia. Whether simulated system-level pen events can carry pressure at all is a probe question, not a requirement.

## Displays

**The scale (known).** Each window has a `backingScaleFactor`: 1 on an ordinary display, 2 on a Retina one. There are no other values, unlike Windows' 100%, 125%, 150% and so on. A view's sizes are in _points_; there are `backingScaleFactor` device pixels to a point.

**Scaled modes (known in outline; the details are a probe question).** A Mac can show a display at a "looks like" size that is not the panel's own. It then draws the whole screen at twice the "looks like" size, and shrinks that image to the panel. On such a mode, one of the app's device pixels is not one pixel of the panel, and the test bench's rule of one document pixel to one screen pixel cannot hold exactly. The probe records each display's mode and checks whether a drawn one-pixel pattern reaches the screen unchanged.

**Seven's Mac** (December 2026), which is also the minimum the app supports: a Mac mini with an Apple M4 Pro and 64 GB, macOS 27.2.1, with two displays at 60 Hz:

* a Dell 43-inch monitor;
* a Wacom Cintiq 24 Touch pen display (2025), with the latest Wacom driver.

## Frames

**The frame timer (known).** A view can make its own display link (`NSView.displayLink(target:selector:)`), which calls the app once per refresh of the display the view is on. It replaces the older `CVDisplayLink`, which is deprecated; use the view's.

**Presenting (reported; a probe question).** A `CAMetalLayer` hands the app a _drawable_ to draw into, and the app presents it. How long a presented frame waits before it reaches the screen is not documented. Developers report frames that were finished early still waiting two refreshes. The settings that change it are:

* `maximumDrawableCount` (2 or 3): how many frames can be queued;
* `displaySyncEnabled`: whether presenting waits for the display's refresh;
* `presentsWithTransaction`: whether presenting waits for the window's own drawing. The Zed editor turned it off to reach a steady 120 fps, and kept it only while a window resizes.

Zed also used a **pool of buffers**, so the CPU never writes a buffer the GPU is still reading. The probe times each combination, with the [benchmark](../painting-app-ui/shell-spec/benchmark.md)'s definitions.

**Shared memory (known in outline).** On Apple silicon the CPU and the GPU use the same memory. A Metal texture or buffer made with shared storage can be written by the CPU and read by the GPU with no copy. On Windows, uploading changed tiles to the GPU is a real cost that the track's pages work around. Here it may be nearly free. The probe compares the two ways: shared storage, and the usual copy.

## Permissions

macOS asks the person before an app may do certain things. The Mac track uses three of them. Each is granted once, by Seven, in **System Settings → Privacy & Security**, to the app that runs the agent's commands (the Codex app, or Terminal):

| Permission                          | Needed for                                                                          |
| ----------------------------------- | ----------------------------------------------------------------------------------- |
| **Accessibility**                   | Posting simulated mouse or pen events (the probe's injection test)                  |
| **Screen & System Audio Recording** | Taking a screenshot to check what reached the screen (the probe's one-pixel test)   |
| **Input Monitoring**                | Reading the tablet's raw reports below AppKit (the probe's optional raw-input test) |

An agent never changes these itself, and never changes any other system setting. When one is missing, the test that needs it is skipped and reported, and the run carries on.

## How to read the web guide for this track

As on Windows: **core** pages are read as they are, and their checks apply unchanged. **Web** pages are skipped, and **mixed** pages are read for their ideas, not their code. Where this table says "the Windows page", read it for what the problem is, not for its Windows answer.

| Web guide                                                                             | For this track                                 | Read as well                                                                                                                                       |
| ------------------------------------------------------------------------------------- | ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Using this guide with an AI agent](../build-a-pen-web-app/using-with-an-ai-agent.md) | Core                                           |                                                                                                                                                    |
| [Architecture: three layers](../build-a-pen-web-app/architecture.md)                  | Core                                           | The layers become Swift package targets: a core with no AppKit import, an input layer, and the app                                                 |
| [Layer 0: Is pen data arriving?](../build-a-pen-web-app/0-is-pen-data-arriving.md)    | Mixed: what a sample holds is core             | This page's [pen input](./#the-macs-pen-input-as-far-as-it-is-known)                                                                               |
| [Layer 1: Surface](../build-a-pen-web-app/1-surface.md)                               | Mixed                                          | This page's [displays](./#displays)                                                                                                                |
| [Layer 2: Layers and compositing](../build-a-pen-web-app/2-layers.md)                 | Core                                           |                                                                                                                                                    |
| [Layer 3: Display and coordinates](../build-a-pen-web-app/3-display.md)               | Mixed: the maths is core                       | [Displays](./#displays). AppKit's y axis points **up** inside a view unless the view is _flipped_ (`isFlipped` returns true): flip the canvas view |
| [Layer 4: Recorded strokes](../build-a-pen-web-app/4-recordings.md)                   | Core                                           |                                                                                                                                                    |
| [Layer 5: Brush engine](../build-a-pen-web-app/5-brush-engine.md)                     | Core                                           |                                                                                                                                                    |
| [Layer 6: Live pen input](../build-a-pen-web-app/6-live-input.md)                     | Mixed: the problems are core, the APIs are not | [Pen input](./#the-macs-pen-input-as-far-as-it-is-known)                                                                                           |
| [Performance](../build-a-pen-web-app/performance.md)                                  | Mixed                                          | [Frames](./#frames), and the Windows track's [Frames and speed](../build-a-pen-windows-app/3-frames-and-speed.md) for the problems it names        |
| [Testing with real input](../build-a-pen-web-app/testing-with-real-input.md)          | Mixed                                          | [Pen input](./#the-macs-pen-input-as-far-as-it-is-known): replay inside the app                                                                    |
| [What a real pen does](../build-a-pen-web-app/what-a-real-pen-does.md)                | Core                                           |                                                                                                                                                    |
| Parts 2 to 5 of the guide, and [Painting app UI](../painting-app-ui/)                 | Core                                           | Keys and menus follow the Mac's conventions ([the shell spec](../painting-app-ui/shell-spec/#platform-conventions))                                |

**Painter follow-up.** In Stage 2A, put [freehand curve reconstruction](../processing-pen-data/curve-reconstruction.md) in the Swift core between stabilization and dab spacing. Run CR1–CR3 there and CR4 in Stage 5A. AppKit event delivery and Metal presentation remain independent of curve fitting.

## What comes next

1. [**The probe**](probe.md)**:** an agent answers this page's open questions on Seven's Mac, and builds stage 0 in Swift.
2. **This page, rewritten** from the probe's results, and split into pages like the Windows track's: the solution, surface and display, live input, frames and speed, files, testing, stages.
3. **A full run:** the stages, behind a Mac shell built to the shell spec.
