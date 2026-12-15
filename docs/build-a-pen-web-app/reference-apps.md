---
description: The reference apps for this guide, what each one proves when it works, what it does not prove, and how to open them.
---

# Reference apps

The guide has more than one reference app on purpose. Each app proves one thing, so when something fails you know which part failed. Start with the first, and move on only when it works with your pen.

## Opening them

Open [index.html](index.html) in this folder once, and click an app. With VS Code and Live Server: open the devnotes folder, find `docs/build-a-pen-web-app/index.html`, right-click it, and choose **Open with Live Server**. Without VS Code: run `python -m http.server` in `docs/build-a-pen-web-app` and visit `http://localhost:8000/`.

The readout page also works opened straight from disk. The drawing reference does not, because browsers block JavaScript modules on `file://` pages: it loads, but nothing runs, so the pen draws nothing.

## The apps

| App | Layer | Proves, when it works | Does not prove | Checks |
| --- | --- | --- | --- | --- |
| [Is pen data arriving?](reference-readout/index.html) | 0 | The browser receives pen input from this pen on this machine. The pen is reported as `pen`, pressure varies, hover and contact are reported, and which extras arrive: tilt, twist, barrel buttons, eraser. How many samples arrive per second and per move | Anything about drawing; it has no canvas | Z1–Z6, and the [table on its page](0-is-pen-data-arriving.md#run-it-with-the-pen) with the real pen |
| [How many pressure levels arrive?](reference-pressure/index.html) | Measurement | How finely pressure reaches a page on this machine: how many distinct values arrive, and the finest power-of-two grid they lie on (1/1024 means at most 1025 levels) | How many levels the tablet senses; only what reaches the page | L1–L5, and a slow pressure sweep with the real pen |
| [Drawing reference](reference/index.html) | 1–6 | Pen input becomes correct strokes: a canvas at one device pixel per pixel at any scale, exact coordinate mapping, strokes that follow pressure, are evenly spaced, end where the tip lifted and do not darken where they overlap. Contact is decided per sample: barrel-button hover does not draw, barrel-held contact does, touch is ignored, the eraser is detected (drawn red). Recordings replay, and live strokes can be saved and replayed | A full painting program: there is no real eraser, undo, zoom or file handling. Browsers other than Chromium | 38 automated checks ([Verifying](7-verifying.md)), and the [real-pen acceptance test](6-live-input.md#real-pen-acceptance-test-required) |
| [Painter reference](reference-painter/index.html) | Part 2 | The core of a painting app on a 4000 × 3000 document: pan, zoom, rotate and flip with the pen and its tilt mapped correctly, and an exact 100% on screen; 8-bit layers with opacity, a real eraser, and undo that stores only what changed; a pressure curve with dead zone and cap; smoothing per brush (None, Basic or a pulled string for position, None or Basic for pressure, each with an amount) with a catch-up that is always on; taper and minimum width; round, airbrush and tilt-pencil brushes; eyedropper and PNG export | Anything with a real pen (not yet tried); tiled layer storage, selections, files, touch | 44 automated checks, among them the smoothing chapter's SF1–SF8, V9 on the real screen and a trusted-pen run ([Part 2](painter/README.md#the-reference-app-and-its-checks)), and its [real-pen test](painter/4-brushes-and-tools.md#real-pen-test-required) |
| [The reference painting app](reference-app/README.md) | Stages 2A and 2B | The painting app as a finished stage 2B looks from outside: the painter reference's engine behind the web shell, joined through the contract. Hidden and locked layers refuse paint with a reason; alpha lock, duplicate, move and rename with undo; both exports; each brush's smoothing in the brush panel, and the lag in the status bar | Brush hardness, the flyout's curve editor and preview, the unsaved-changes warning; anything with a real pen | R1–R17 (`run-checks.mjs`), and the shell's C1–C15 at 2A and 2B |
| [GPU benchmarks](reference-gpu/index.html) | Measurement | How long the guide's CPU reference code and the same work done with WebGPU take on this machine: drawing the view, compositing 12 layers, big dabs, uploads and readbacks, recovering a lost device; and that the GPU's pixels match the CPU's | Anything about pen input; speed on any other machine | B1–B6 ([Using the GPU](using-the-gpu.md#the-benchmark-page)), and `run-headless.mjs --faults` |
| [The web shell](reference-shell/README.md) | The window | The painting app's window built exactly to [the shell spec](../painting-app-ui/shell-spec/README.md): menus with their keys, both docks, the status bar, menus, flyouts and dialogs that open inside the window and swallow the tap that closes them, a canvas that never moves, both themes; with a small demo app behind it. A gallery of every control | The painting app itself: the demo app behind it is only enough to keep the contract. Anything with a real pen | C1–C15 with `conformance.mjs --faults` (serve `docs/`, not this folder) |
| [Tile sizes](reference-tiles/index.html) | Measurement | What each tile size touches for four strokes and four brushes (the same everywhere), and what one tile costs to copy, upload and draw on this machine; which size makes the cheapest frame | Anything about pen input; any other machine's timings | `check-tiles.mjs`, and the [page](tile-sizes.md) |

Each app's self-test (`?selftest`) uses script-made events. It proves the app's code does what it should with the input it was given. It cannot prove the app works with a real pen: that is what the real-pen steps are for. The first real-pen test of the drawing reference failed while every automated check passed.

## Status with a real pen

Wacom PTH-660 (Intuos Pro medium) with OpenTabletDriver, Chrome on Windows, December 2026:

* **Drawing reference:** drawing works, both barrel-button steps pass with both barrel buttons, a barrel button opens no context menu, and the eraser draws red and follows pressure. The other steps of the real-pen test have not been run.
* **Painter reference:** not yet tried with a real pen.
* **Readout page:** run with the pen: buttons are 0 while hovering even with a barrel button pressed, 1 with the tip down, 2 when a barrel button was held before touching, and stay 1 when one is pressed after touching. The pen marker shows while touching. Details in [What a real pen does](what-a-real-pen-does.md).

## More apps

Some topics would make the drawing reference too big for its job: a real layered eraser, undo, zoom and pan, brush textures. Those are in the painter reference (Part 2) rather than in the drawing reference. When one is added, it goes in this table and in [index.html](index.html), with what it proves, what it does not, and its checks.
