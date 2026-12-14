# Reference implementation

The working app for [Build a pen web app](../README.md). Plain ES modules, no build step, no dependencies.

* **Eraser:** strokes drawn with a pen's eraser end are red. The reference detects the eraser but does not erase; see [Tip or eraser](../6-live-input.md#tip-or-eraser).
* **Readout bar:** under the controls, a bar shows the pen's latest values (type, touching or hovering, pressure, tilt, twist, buttons, position, received samples per second). It updates at most once per frame and has a fixed height, so it never resizes the canvas. For a page that only shows readouts, see [Layer 0](../0-is-pen-data-arriving.md).
* **Run it:** serve this folder over HTTP (for example `python -m http.server`) and open `index.html`. ES modules do not load from `file://`.
* **Self-test in the page:** `index.html?selftest`.
* **Self-test headless at several display scales:** `node run-selftest.mjs` (needs Node and Playwright with Chromium). See [Verifying](../7-verifying.md).
* **Confirm the checks can fail:** `node check-faults.mjs` puts 20 known faults back one at a time and expects the matching check to fail.
* **Target browser:** Chromium (Chrome, Edge). Firefox and Safari are not tested; see the [README](../README.md#target-browser-chromium).
* **Query options:** `offset=0.37` moves the canvas by a fraction of a CSS pixel; `estimate` uses the fallback canvas sizing.

| Folder | Contents |
| --- | --- |
| `src/` | One module per layer, plus `app.js` (wiring) and `selftest.js` |
| `strokes/` | Recordings to replay; see [Recorded strokes](../4-recordings.md) |
