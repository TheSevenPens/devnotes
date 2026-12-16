# Painter reference

The working app for [Part 2: a painter's core](../painter/README.md). Plain ES modules, no build step, no dependencies. It reuses two modules from the [drawing reference](../reference/README.md): canvas sizing and coordinate mapping (`display.js`, Layer 3) and live pen input (`input.js`, Layer 6).

* **Run it:** serve the `build-a-pen-web-app` folder over HTTP (for example `python -m http.server` in that folder) and open `reference-painter/index.html`. It needs the folder above it, because it imports the drawing reference's modules.
* **Document size:** 4000 × 3000 by default; `?doc=1200x900` for another.
* **Self-test in the page:** `index.html?selftest&doc=1200x900`. It includes the smoothing chapter's checks SF1 to SF8 ([Pressure and smoothing](../painter/3-pressure-and-smoothing.md#checks)).
* **Self-test headless at several display scales:** `node run-selftest.mjs` (needs Node and Playwright with Chromium). It also screenshots the page and checks that, at 100%, a 300 × 200 picture covers exactly 300 × 200 device pixels (V9).
* **Trusted pen input:** `node run-pen-cdp.mjs` draws through a zoomed, rotated, flipped view with Chrome DevTools Protocol pen events, which use pointer capture and coalesced events like a real pen.
* **Confirm the checks can fail:** `node check-faults.mjs` puts 64 known mistakes back one at a time and expects the matching check to fail.
* **The worst case for speed (PF8):** `node run-stress.mjs [scales]` draws with every brush at its largest size on 4000 × 3000 and reports each second's frame work ([Big brushes](../performance.md#big-brushes-the-worst-case-is-the-largest-size)).
* **Target browser:** Chromium (Chrome, Edge).

| File | Contents |
| --- | --- |
| `src/view.js` | Pan, zoom, rotate and flip; screen ↔ document mapping; filtering choice; tilt direction through the view |
| `src/document.js` | Layers (8-bit), the stroke mask, compositing, the real eraser, tile bookkeeping, undo and redo |
| `src/pressure.js` | Pressure curve; smoothing as [Smoothing: what the artist feels](../../processing-pen-data/smoothing-what-the-artist-feels.md#how-it-is-built) builds it: position None, Basic or Pulled string, pressure None or Basic, each with an amount from 0 to 100, timed in milliseconds with bursts spread; the catch-up at the end of a stroke |
| `src/curve.js` | [Freehand curve reconstruction](../../processing-pen-data/curve-reconstruction.md): the curve between the pipeline's points, on with every smoothing mode (checks CR1 to CR3, PS3) |
| `src/brushes.js` | Round, airbrush, pencil and eraser brushes, each with its own settings, pressure curve and smoothing; taper and minimum width; ink spacing for round brushes and the fast middle fill (PS1, PS2, PS4) |
| `src/app.js` | Wiring: input → view → smoothing → curve → brush → document → screen; tools; export ([From pen samples to a good stroke](../../processing-pen-data/pen-data-to-strokes.md)) |
| `src/selftest.js` | The checks |
| `strokes/` | One recording from [Stroke Corpus](https://github.com/TheSevenPens/StrokeCorpus), *Four loops* (Wacom PTK-870), copied unchanged from the shell spec's [strokes](../../painting-app-ui/shell-spec/strokes/README.md), for check SF1. Stroke Corpus is by TheSevenPens, under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |

Controls: Space + drag pans, Alt + click picks a color, `[` and `]` change the size, the mouse wheel zooms about the cursor, Ctrl+Z undoes, Ctrl+Shift+Z or Ctrl+Y redoes. The pen's eraser end uses the Eraser brush while it touches; "Erase with this brush" makes the chosen brush remove paint. The pressure curve is edited by dragging its two nodes in the square plot; each brush keeps its own, and its own smoothing. The status panel shows the last stroke's lag: live while drawing, then its average and largest.

## Used by the reference painting app

This engine is the one behind the [reference painting app](../reference-app/README.md). For it, the document gained `duplicateLayer`, `moveLayer` (a new kind of undo step), and `locked` and `alphaLocked` on each layer; alpha lock is applied both to the live stroke and on commit. The self-test and the fault proofs above still pass.
