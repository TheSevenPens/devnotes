# Reference implementation

The working app for [Build a pen web app](../README.md). Plain ES modules, no build step, no dependencies.

* **Run it:** serve this folder over HTTP (for example `python -m http.server`) and open `index.html`. ES modules do not load from `file://`.
* **Self-test in the page:** `index.html?selftest`.
* **Self-test headless at several display scales:** `node run-selftest.mjs` (needs Node and Playwright with Chromium). See [Verifying](../7-verifying.md).
* **Query options:** `offset=0.37` moves the canvas by a fraction of a CSS pixel; `estimate` uses the fallback canvas sizing.

| Folder | Contents |
| --- | --- |
| `src/` | One module per layer, plus `app.js` (wiring) and `selftest.js` |
| `strokes/` | Recordings to replay; see [Recorded strokes](../4-recordings.md) |
