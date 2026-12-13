---
description: A layer-by-layer guide to building a pen-aware drawing web app, written so that a person or an AI agent can follow it and check each layer before building the next.
---

# Build a pen web app

This section explains how to build a web page that people draw on with a pen: pressure, tilt, a brush engine, layers, and a canvas that stays sharp at any display scale. It is not a painting program. It is the base that many pen projects need, built so that each part can be reused on its own.

It is written for two readers: a person, and an AI agent working for that person. **If you are an agent, read this page in full, then work through the layers in order.** Do not skip ahead to live pen input.

## The rule: build bottom-up, and prove each layer before adding the next

A stroke that looks wrong can be wrong for many reasons. A line that steps by one pixel can come from the rasterizer, from compositing, from a canvas scaled by the browser, from coordinate mapping, from the brush engine, or from the pen data itself. Debugging all of these at once goes in circles.

So the app is built in layers, in this order, and each layer has checks that must pass before the next layer is started:

| Layer | Page | What it adds | Checks |
| --- | --- | --- | --- |
| 1 | [Surface](1-surface.md) | An off-screen pixel buffer you own, and code that draws into it exactly | S1–S4 |
| 2 | [Layers and compositing](2-layers.md) | Paint, stroke-in-progress and overlay layers, combined into one image | C1–C4 |
| 3 | [Display and coordinates](3-display.md) | A canvas that shows the image at one device pixel per pixel, and maps pointer positions to it | D1–D4 |
| 4 | [Recorded strokes](4-recordings.md) | Pen data from files: real recordings and synthetic test strokes | R1–R2 |
| 5 | [Brush engine](5-brush-engine.md) | Turning samples into dabs, driven only by recordings | B1–B6 |
| 6 | [Live pen input](6-live-input.md) | Pointer events from a real pen, last of all | I1–I3 |

[Verifying](7-verifying.md) covers the self-test that runs all of these checks, how to run it headless at several display scales, and how to tell a real failure from a test-environment artifact.

**Live pen input comes last on purpose.** Agents tend to connect the pen early, because it feels like the core of the app. Then every problem has to be debugged with a person drawing, and hand-drawn strokes are never the same twice. Recorded pen data is the same every time, needs no person, and can hold the strange things real tablets do. By the time the pen is connected, everything below it has been proven, so any new problem is in the input layer.

## When a check fails

Fix the lowest failing layer first. A failure in a higher layer is often caused by one below it. If layers 1 to 3 pass and a stroke still looks stepped, the cause is in layers 4 to 6.

When adding a check of your own, confirm it can fail: break the thing it checks and watch it go red. A check that cannot fail proves nothing. [Diagnosing a bad stroke](../build-a-scribble-app/diagnosing-a-bad-stroke.md) has examples of measurements that looked like evidence and could not detect the fault.

## The reference implementation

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
| [src/selftest.js](reference/src/selftest.js), [run-selftest.mjs](reference/run-selftest.mjs) | All the checks |

Use it in whichever way suits the project. Copy one layer, copy all of them, or only use the checks against your own code. Serve the folder over HTTP (ES modules do not load from `file://`), open `index.html`, and draw. Open `index.html?selftest` to run the checks in the page.

All 23 checks pass in headless Chromium at display scales 1, 1.25, 1.5, 1.75, 2 and 3, with the canvas on and off the CSS pixel grid. The live pen path has been tested with script-made pointer events, not with a real pen. Firefox and Safari have not been tested.

## Design choices in the reference

These are choices, not requirements. Each page says what changes if you choose differently.

* **The brush rasterizes in JavaScript**, into a `Float32Array`, not with canvas 2D drawing calls. Canvas 2D antialiasing differs between browsers and GPUs, so its output cannot be compared against exact expected pixels. JavaScript arithmetic gives the same result everywhere, which makes layer 1 and layer 5 checks exact. The cost is speed: fine for a brush up to a few dozen pixels across, slow for very large brushes. See [Surface](1-surface.md).
* **One document pixel is one device pixel.** The document is created at the canvas's device-pixel size and shown at 1:1. Zoom and pan are left as an extension. See [Display](3-display.md).
* **Dabs are spaced by distance, never by time.** See [Brush engine](5-brush-engine.md).
* **Nothing is drawn in an event handler.** Input is queued and drawn once per animation frame.

## What no check can tell you

* Whether a stroke feels right in the hand. That needs a person.
* How a particular tablet and driver behave. Recordings show what one tablet did once. Keep collecting them.
* Latency from pen to screen. The checks measure correctness, not speed.

## Related

* [Other pen-aware web apps](related-projects.md): Kleki (Klecks), tldraw, perfect-freehand, Excalidraw and Photopea, with notes on how Klecks draws.
* [Build a Scribble app](../build-a-scribble-app/README.md): the same approach for native Windows apps.
* [Rendering options for paint apps](../rendering-for-pen-apps.md): segments versus dabs, and Krita's spacing loop.
* [Processing pen data](../processing-pen-data/README.md): smoothing and pressure quantization, which sit between layers 4 and 5.
