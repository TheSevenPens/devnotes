# Color picker reference

The working code behind [Color picker](../colour-picker.md). Plain ES modules, no build step. Its drawing canvas uses the [pen web app guide's](../../build-a-pen-web-app/README.md) canvas sizing and pen input modules.

* **Run it:** serve the `docs` folder over HTTP and open `painting-app-ui/colour-picker-reference/index.html`.
* **Self-test:** `index.html?selftest`, or headless at several display scales: `node run-selftest.mjs` (Node and Playwright with Chromium).
* **Confirm the checks can fail:** `node check-faults.mjs` (10 known mistakes).

| File | Contents |
| --- | --- |
| `src/colour.js` | RGB ↔ HSV, hex, OKLCH lightness, favorites (set, clear, swap, save and load) |
| `src/picker.js` | The hue ring and the saturation and value triangle (Clip Studio Paint's layout), dragging, the hex field |
| `src/selftest.js` | Checks K1–K9 |

Not yet used with a real pen.
