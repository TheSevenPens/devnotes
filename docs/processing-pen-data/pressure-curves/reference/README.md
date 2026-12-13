# Pressure curves reference

The working code behind the [pressure curve pages](../README.md). Plain ES modules, no build step, no dependencies. It reuses two modules from the [pen web app guide's reference](../../../build-a-pen-web-app/reference/README.md) for its pen test pad: canvas sizing (`display.js`) and live pen input (`input.js`).

* **Run it:** serve the `docs` folder over HTTP (for example `python -m http.server` in `docs`) and open `processing-pen-data/pressure-curves/reference/index.html`.
* **Self-test in the page:** `index.html?selftest`.
* **Headless, at several display scales:** `node run-selftest.mjs` (Node and Playwright with Chromium).
* **Confirm the checks can fail:** `node check-faults.mjs` puts 18 known mistakes back one at a time.
* **Images on the pages:** `node generate-images.mjs`.

| File | Contents |
| --- | --- |
| `src/curves.js` | Every curve type, the bend, monotone cubic slopes, keeping Bezier handles well behaved, the inverse, presets |
| `src/editor.js` | The square curve editor: dragging, adding and removing nodes, handles, keyboard |
| `src/stroke.js` | Drawing a recorded stroke with a curve, for the before-and-after previews |
| `src/selftest.js` | The checks C1–C10 and E1–E7 |
| `strokes/smooth-pressure-change.json` | One stroke from [Stroke Corpus](https://github.com/TheSevenPens/StrokeCorpus) (CC BY 4.0, TheSevenPens), with its source and the changes made to it |

Not yet used with a real pen.
