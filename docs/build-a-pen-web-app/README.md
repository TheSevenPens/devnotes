---
description: A layer-by-layer guide to building a pen-aware drawing web app, written so that a person or an AI agent can follow it and check each layer before building the next.
---

# Build a pen web app

This section explains how to build a web page that people draw on with a pen: pressure, tilt, a brush engine, layers, and a canvas that stays sharp at any display scale. It is not a painting program. It is the base that many pen projects need, built so that each part can be reused on its own.

It is written for two readers: a person, and an AI agent working for that person. **If you are an agent, read this page in full, then work through the layers in order.** Do not skip ahead to live pen input.

**If you are the person** and want an agent to build something with this guide, start with [Using this guide with an AI agent](using-with-an-ai-agent.md): what to give it, what to tell it, and what you still have to do yourself.

## Target browser: Chromium

**This guide and its reference code target Chromium-based browsers: Chrome and Edge.** Every check is run in Chromium, and every claim about browser behavior is about Chromium unless it says otherwise.

Firefox and Safari are not targets for now. They have not been tested, and differences found in them are recorded below as known issues rather than fixed. Browser differences can take over a project like this one; keeping to one engine keeps the work on the pen app. An agent following this guide should not add workarounds for other browsers unless the person asks for them.

Known issues that apply in Chromium too:

* **`twist` (barrel rotation) on Windows before Chrome 157** is reported as 0 to 179, repeating, instead of 0 to 359. See [Live pen input](6-live-input.md#known-chromium-bug-twist-on-windows-before-157).
* **Windows draws a ring when a barrel button is pressed**, and hides the cursor while the pen touches, in every browser. A page cannot prevent either. See [What a real pen does](what-a-real-pen-does.md).
* **Pressure is coarse.** A page gets steps of 1/1024 on Windows, and 1/255 in Chrome and Firefox on macOS. See [Pressure levels](6-live-input.md#pressure-levels).

Known issues outside Chromium:

* **Safari: canvas sizing after a display-scale change.** Safari has no `device-pixel-content-box`, so the reference falls back to the CSS size × `devicePixelRatio`. That fallback is computed when the canvas's CSS size changes. A change of display scale alone (moving the window to another monitor, or zooming) does not change the CSS size, so an open page keeps its old backing size and is drawn slightly blurred until the canvas is resized. See [Display](3-display.md#sizing-the-backing-store). Not fixed, and not tested in Safari itself.
* **Safari on macOS: no pen pressure.** It reports a tablet pen as a mouse, with pressure 0.5 while pressed. See [Pressure levels](6-live-input.md#pressure-levels).
* **Firefox and Safari: everything else is untested.** Pointer event support, coalesced events, pressure and tilt all differ between engines and versions.

## The rule: build bottom-up, and check each layer before adding the next

A stroke that looks wrong can be wrong for many reasons. A line that steps by one pixel can come from the rasterizer, from compositing, from a canvas scaled by the browser, from coordinate mapping, from the brush engine, or from the pen data itself. Debugging all of these at once goes in circles.

So the app is built in layers, in this order, and each layer has checks that must pass before the next layer is started. Layer 0 comes before any drawing: it confirms the pen's data is reaching the browser at all.

| Layer | Page | What it adds | Checks | Speed check |
| --- | --- | --- | --- | --- |
| 0 | [Is pen data arriving?](0-is-pen-data-arriving.md) | A page with no canvas that only shows what the pen sends: readouts and a log | Z1–Z6, and the pen itself | |
| 1 | [Surface](1-surface.md) | An off-screen pixel buffer you own, and code that draws into it exactly | S1–S4 | PF1 |
| 2 | [Layers and compositing](2-layers.md) | Paint, stroke-in-progress and overlay layers, combined into one image | C1–C4 | PF2 |
| 3 | [Display and coordinates](3-display.md) | A canvas that shows the image at one device pixel per pixel, and maps pointer positions to it | D1–D5 | PF3, and start the [performance log](performance.md#keep-a-log-one-row-per-layer) |
| 4 | [Recorded strokes](4-recordings.md) | Pen data from files: real recordings and synthetic test strokes | R1–R2 | log row |
| 5 | [Brush engine](5-brush-engine.md) | Turning samples into dabs, driven only by recordings | B1–B13 | log row |
| 6 | [Live pen input](6-live-input.md) | Pointer events from a real pen, last of all | I1–I14 | PF4, PF5, log row, and the 10-second run |

**After Layer 6: [Part 2, a painter's core](painter/README.md)** adds what a painting app needs on top: a view you can pan, zoom, rotate and flip, layers with a real eraser and undo, pressure curves and smoothing, and brushes that test different things. **[Part 3, a painter's depth](painter-depth/README.md)** adds compositing, brushes that move paint, and selections and transforms. **[Part 4, documents](documents/README.md)** adds several documents in tabs, a file format that keeps everything (OpenRaster with the app's own extensions), saving, opening and autosave. **[Architecture](architecture.md)** says how to keep what the app does apart from how it looks, so it can have a second user interface or a second platform. **[Part 5, vector layers](vectors/README.md)** adds vector layers as Clip Studio Paint has them: strokes that stay editable, the vector eraser, and the tools that edit lines after drawing.

[Stage specs](specs/README.md) say exactly what each agent-build exercise must deliver, with screens, controls and checks, and how the repository is laid out.

[Evaluation checklist](checklist.md) is for reviewing an existing pen app, led by the mistakes people make most often.

[Performance](performance.md) sets a speed budget and the PF checks. A correct app can still feel sluggish: check speed at every layer from Layer 3, at high display scales, not only at the end.

[Verifying](7-verifying.md) covers the self-test that runs all of these checks, how to run it headless at several display scales, and how to tell a real failure from a test-environment artifact. [How painting apps test themselves](how-painting-apps-test-themselves.md) covers ways to make checks catch more, learned from the tests of Krita, Skia, Inkscape, MyPaint and others.

**Live pen input comes last on purpose.** Agents tend to connect the pen early, because it feels like the core of the app. Then every problem has to be debugged with a person drawing, and hand-drawn strokes are never the same twice. Recorded pen data is the same every time, needs no person, and can hold the strange things real tablets do. By the time the pen is connected, everything below it has passed its checks. That narrows the search, but does not rule the lower layers out: they can still fail on inputs the checks never tried. When a live stroke looks wrong, save it and replay it. If the replay looks wrong too, the problem is below the input layer.

**And it is not finished until it has been tested with a real pen.** Every automated check here uses script-made events. They cannot replace one person drawing with one real pen for five minutes: the first real-pen test of the reference failed while all 36 checks passed. Layer 6 ends with a [real-pen acceptance test](6-live-input.md#real-pen-acceptance-test-required). An agent building this app must stop there and ask the person to run it.

## If you are building a test page, not a drawing app

Not every pen-aware page needs all six layers. A diagnostic page that shows what a tablet reports, or a tool that compares pressure curves, can draw directly with canvas 2D. Use this table to decide what applies:

| Need | Diagnostic or test page | Drawing app | Reusable painting foundation |
| --- | --- | --- | --- |
| Confirm pen data arrives (layer 0) | Yes | Yes | Yes |
| Canvas sized in device pixels, exact coordinate mapping (layer 3) | Yes | Yes | Yes |
| Input ownership, contact per sample, cancel and release handling (layer 6) | Yes | Yes | Yes |
| Honest readouts: received rate, screen-coordinate fractions, `twist` on old Chromium | Yes | If shown | If shown |
| Coalesced events | Yes, if it measures or draws strokes | Yes | Yes |
| Own pixel buffer and exact rasterization (layer 1) | No: canvas 2D is fine | Optional | Yes |
| Layers and compositing (layer 2) | No | When needed (preview, stroke opacity) | Yes |
| Recordings and replay (layer 4) | Optional | Recommended | Yes |
| Distance-spaced brush engine (layer 5) | No | Yes | Yes |

The kind of page is not always enough to decide. A diagnostic page can still need a faint line that stays evenly faint where it crosses itself, which is Layer 2 and Layer 5 work. So also ask these questions of the brief or spec, and follow every branch that applies. They are for whoever builds the page to answer from the requirements, not questions to put to the person.

| Does the brief require... | If yes | If no |
| --- | --- | --- |
| Marks that stay after the pen leaves? | Layers 1 to 3 (surface, coordinates), 5 (strokes) and 6 (contact), and the checklist's Draw items | A readout or a moving marker: Layer 0, Layer 3's mapping and Layer 6's contact rules are enough |
| A faint line that stays equally faint where it crosses itself? | Layer 2, [The stroke layer and opacity](2-layers.md#the-stroke-layer-and-opacity), and Layer 5, [Opacity, flow and build-up](5-brush-engine.md#opacity-flow-and-build-up), with B9 | If ink is opaque, skip that machinery. If build-up is wanted, specify it and test it |
| Anything about touch? | Decide what touch may do (draw, move the preview, interrupt the pen): [Which pointers to accept](6-live-input.md#which-pointers-to-accept) | Apply the pointer policy (ignore touch) without a touch readout |
| Recorded input for testing? | Layer 4 in the test harness. Decide separately whether the person can save or replay strokes | Leave recording out of the product unless it is asked for |

For example, the pen tester built in [devnotes #73](https://github.com/TheSevenPens/devnotes/issues/73) needed All and Draw: its 20% opacity stroke had to stay at 20% where it crossed itself (and reach 36% where a second stroke crossed it: 0.2 + 0.8 × 0.2), so it tracked each stroke's own coverage, without any user-facing layers. Stroke Corpus belonged in its tests, with no save or load button.

The build order still holds for whatever you do build: get the canvas and mapping right before trusting what you draw, and the input layer last. The [evaluation checklist](checklist.md) marks which items apply to which kind of page.

## Correct but unfinished: what each layer should look like

Building in layers means that, part way through, the app is supposed to be incomplete. Something missing can look like a bug, and an agent may start building later layers just to make an early check look finished. So, at the end of each layer:

| At the end of | Should work now | Missing on purpose (not a bug) | Comes with |
| --- | --- | --- | --- |
| Layer 0 | Readouts change with the pen: type, pressure, tilt, buttons, hover | No ink at all | Layers 1 to 3 |
| Layers 1 and 2 | Dabs stamped into your own buffer match the expected pixels in the checks | Nothing on screen yet | Layer 3 |
| Layer 3 | The canvas is sharp at any display scale, and a test mark lands where the mapping says | No strokes; no pen | Layers 4 to 6 |
| Layer 4 | A recording loads and its samples are listed or drawn as points | No brush: points, not strokes | Layer 5 |
| Layer 5 | Recordings draw as evenly spaced strokes whose width follows pressure | The live pen draws nothing | Layer 6 |
| Layer 6 | The live pen draws, and the real-pen test passes | Zoom, layers the user can see, undo | Part 2 |

**The same observation can pass at one checkpoint and fail at the next.** Take pressure. After Layer 0, a pressure readout that changes is a pass. If, while building Layer 5, you first draw strokes at a fixed width, a line that stays equally wide while the readout changes is still a pass: pressure is not connected to width yet. Once Layer 5 connects them, the same unchanging width is a failure, and the place to look is the step that turns a sample's pressure into a dab's size. If the readout itself never changed, go back to Layer 0 first.

## When a check fails

Fix the lowest failing layer first. A failure in a higher layer is often caused by one below it. If layers 1 to 3 pass and a stroke still looks stepped, start looking in layers 4 to 6. That is where to look first, not a guarantee: passing checks show the lower layers work for the cases they test, not for every case.

When adding a check of your own, confirm it can fail: break the thing it checks and watch it go red. A check that cannot fail proves nothing. [Diagnosing a bad stroke](../build-a-scribble-app/diagnosing-a-bad-stroke.md) has examples of measurements that looked like evidence and could not detect the fault.

## The reference implementation

There are two reference apps: the Layer 0 readout page and the drawing reference. [Reference apps](reference-apps.md) says what each proves and does not prove. [Testing with real input](testing-with-real-input.md) covers trusted pen input from the DevTools Protocol and OS-level injection on Windows and macOS. [What a real pen does](what-a-real-pen-does.md) records what a real pen actually sends, so you know what is normal before deciding something is broken. To open them, serve this folder (Live Server, or `python -m http.server`) and open [index.html](index.html): it lists the apps and links to each.

[reference/](reference/README.md) is a working app that follows this guide. It has no build step and no dependencies: plain ES modules and one HTML page.

| File | Layer |
| --- | --- |
| [src/surface.js](reference/src/surface.js) | 1 |
| [src/layers.js](reference/src/layers.js) | 2 |
| [src/display.js](reference/src/display.js) | 3 |
| [src/recording.js](reference/src/recording.js), [strokes/](reference/strokes/) | 4 |
| [src/brush.js](reference/src/brush.js) | 5 |
| [src/input.js](reference/src/input.js) | 6 |
| [src/app.js](reference/src/app.js), [index.html](reference/index.html) | Wiring and a small toolbar |
| [src/selftest.js](reference/src/selftest.js), [run-selftest.mjs](reference/run-selftest.mjs), [check-faults.mjs](reference/check-faults.mjs) | All the checks, and the proof that they can fail |
| [reference-readout/index.html](reference-readout/index.html) | Layer 0: the readout page. A separate single file that opens straight from disk |

Use it in whichever way suits the project. Copy one layer, copy all of them, or only use the checks against your own code. Serve the folder over HTTP (ES modules do not load from `file://`), open `index.html`, and draw. Open `index.html?selftest` to run the checks in the page.

All 42 checks pass in headless Chromium at display scales 1, 1.25, 1.5, 1.75, 2 and 3, with the canvas on and off the CSS pixel grid. [check-faults.mjs](reference/check-faults.mjs) puts 23 known faults back into the code one at a time and confirms the matching check fails for each. The live pen path is tested with script-made pointer events, and parts of the real-pen acceptance test have been run with a Wacom PTH-660 and OpenTabletDriver in Chrome on Windows: drawing works, both barrel-button steps (P4, P5) pass with both barrel buttons, and the eraser step (P11) passes: eraser strokes draw red and follow pressure. The other steps have not been run yet.

## Design choices in the reference

These are choices, not requirements. Each page says what changes if you choose differently.

* **The brush rasterizes in JavaScript**, into a `Float32Array`, not with canvas 2D drawing calls. Canvas 2D antialiasing differs between browsers and GPUs, so its output cannot be compared against exact expected pixels. JavaScript arithmetic gives the same result everywhere, which makes layer 1 and layer 5 checks exact. The cost is speed: fine for a brush up to a few dozen pixels across, slow for very large brushes. See [Surface](1-surface.md).
* **One document pixel is one device pixel.** The document is created at the canvas's device-pixel size and shown at 1:1. When the canvas grows, the document grows with it; it never shrinks. Zoom and pan are left as an extension. See [Display](3-display.md#when-the-canvas-changes-size).
* **Dabs are spaced by distance; time is used only by the optional airbrush.** See [Brush engine](5-brush-engine.md#where-dabs-go-four-approaches).
* **Stroke opacity, not flow, by default.** Dabs inside a stroke do not build up; flow is an option. See [Opacity, flow and build-up](5-brush-engine.md#opacity-flow-and-build-up).
* **Input is queued, and the reference draws it once per animation frame.** That keeps the work per frame bounded, but adds up to a frame of delay; drawing right after the input is handled cuts it. See [Performance](performance.md#traps).

## What no check can tell you

* Whether a stroke feels right in the hand. That needs a person.
* How a particular tablet and driver behave. Recordings show what one tablet did once. Keep collecting them.
* Latency from pen to screen. The layer checks measure correctness, not speed; [Performance](performance.md) adds a speed budget and checks, but only a person with a pen can judge how it feels.

## Related

* [Other pen-aware web apps](related-projects.md): Kleki (Klecks), tldraw, perfect-freehand, Excalidraw and Photopea, with notes on how Klecks draws.
* [Build a Scribble app](../build-a-scribble-app/README.md): the same approach for native Windows apps.
* [Build a pen Windows app](../build-a-pen-windows-app/README.md) (draft): this guide's painting app built as a Windows desktop app in C#, with Avalonia and WinPenKit; which pages carry over and what replaces the rest.
* [Rendering options for paint apps](../rendering-for-pen-apps.md): segments versus dabs, and Krita's spacing loop.
* [Processing pen data](../processing-pen-data/README.md): smoothing and pressure quantization, which sit between layers 4 and 5.
