# Painter reference

The working app for [Part 2: a painter's core](../painter/README.md). Plain ES modules, no build step, no dependencies. It reuses two modules from the [drawing reference](../reference/README.md): canvas sizing and coordinate mapping (`display.js`, Layer 3) and live pen input (`input.js`, Layer 6).

* **Run it:** serve the `build-a-pen-web-app` folder over HTTP (for example `python -m http.server` in that folder) and open `reference-painter/index.html`. It needs the folder above it, because it imports the drawing reference's modules.
* **Document size:** 4000 × 3000 by default; `?doc=1200x900` for another.
* **Self-test in the page:** `index.html?selftest&doc=1200x900`.
* **Self-test headless at several display scales:** `node run-selftest.mjs` (needs Node and Playwright with Chromium). It also screenshots the page and checks that, at 100%, a 300 × 200 picture covers exactly 300 × 200 device pixels (V9).
* **Trusted pen input:** `node run-pen-cdp.mjs` draws through a zoomed, rotated, flipped view with Chrome DevTools Protocol pen events, which use pointer capture and coalesced events like a real pen.
* **Confirm the checks can fail:** `node check-faults.mjs` puts 25 known mistakes back one at a time and expects the matching check to fail.
* **Target browser:** Chromium (Chrome, Edge).

| File | Contents |
| --- | --- |
| `src/view.js` | Pan, zoom, rotate and flip; screen ↔ document mapping; filtering choice; tilt direction through the view |
| `src/document.js` | Layers (8-bit), the stroke mask, compositing, the real eraser, tile bookkeeping, undo and redo |
| `src/pressure.js` | Pressure curve, pressure and position smoothing, the catch-up at the end of a stroke |
| `src/brushes.js` | Round, airbrush and pencil brushes; taper and minimum width |
| `src/app.js` | Wiring: input → view → smoothing → brush → document → screen; tools; export |
| `src/selftest.js` | The checks |

Controls: Space + drag pans, Alt + click picks a colour, `[` and `]` change the size, the mouse wheel zooms about the cursor, Ctrl+Z undoes, Ctrl+Shift+Z or Ctrl+Y redoes. The pen's eraser end erases; the Erase button erases with any input.
