# Painter reference

The working app for [Part 2: a painter's core](../painter/README.md). Plain ES modules, no build step, no dependencies. It reuses two modules from the [drawing reference](../reference/README.md): canvas sizing and coordinate mapping (`display.js`, Layer 3) and live pen input (`input.js`, Layer 6).

* **Run it:** serve the `build-a-pen-web-app` folder over HTTP (for example `python -m http.server` in that folder) and open `reference-painter/index.html`. It needs the folder above it, because it imports the drawing reference's modules.
* **Document size:** 4000 × 3000 by default; `?doc=1200x900` for another.
* **Self-test in the page:** `index.html?selftest&doc=1200x900`.
* **Self-test headless at several display scales:** `node run-selftest.mjs` (needs Node and Playwright with Chromium). It also screenshots the page and checks that, at 100%, a 300 × 200 picture covers exactly 300 × 200 device pixels (V9).
* **Trusted pen input:** `node run-pen-cdp.mjs` draws through a zoomed, rotated, flipped view with Chrome DevTools Protocol pen events, which use pointer capture and coalesced events like a real pen.
* **Confirm the checks can fail:** `node check-faults.mjs` puts 40 known mistakes back one at a time and expects the matching check to fail.
* **The worst case for speed (PF8):** `node run-stress.mjs [scales]` draws with every brush at its largest size on 4000 × 3000 and reports each second's frame work ([Big brushes](../performance.md#big-brushes-the-worst-case-is-the-largest-size)).
* **Target browser:** Chromium (Chrome, Edge).

| File | Contents |
| --- | --- |
| `src/view.js` | Pan, zoom, rotate and flip; screen ↔ document mapping; filtering choice; tilt direction through the view |
| `src/document.js` | Layers (8-bit), the stroke mask, compositing, the real eraser, tile bookkeeping, undo and redo |
| `src/pressure.js` | Pressure curve, pressure and position smoothing, the catch-up at the end of a stroke |
| `src/brushes.js` | Round, airbrush, pencil and eraser brushes, each with its own settings and pressure curve; taper and minimum width |
| `src/app.js` | Wiring: input → view → smoothing → brush → document → screen; tools; export |
| `src/selftest.js` | The checks |

Controls: Space + drag pans, Alt + click picks a color, `[` and `]` change the size, the mouse wheel zooms about the cursor, Ctrl+Z undoes, Ctrl+Shift+Z or Ctrl+Y redoes. The pen's eraser end uses the Eraser brush while it touches; "Erase with this brush" makes the chosen brush remove paint. The pressure curve is edited by dragging its two nodes in the square plot; each brush keeps its own.

## Used by the reference painting app

This engine is the one behind the [reference painting app](../reference-app/README.md). For it, the document gained `duplicateLayer`, `moveLayer` (a new kind of undo step), and `locked` and `alphaLocked` on each layer; alpha lock is applied both to the live stroke and on commit. The self-test and the fault proofs above still pass.
