---
description: Running every layer's checks, in the page and headless at several display scales, and telling real failures from test-environment artifacts.
---

# Verifying

**Code:** [reference/src/selftest.js](reference/src/selftest.js) · [reference/run-selftest.mjs](reference/run-selftest.mjs)

## In the page

Open `index.html?selftest`. The checks run in layer order and the results appear in the corner of the page, in `window.__selftest`, and on one console line starting `SELFTEST `. An agent driving a browser can read either.

The self-test draws a checkerboard over the whole canvas and clears the paint layer, so it is for a test page, not for an app with work in it.

## Headless, at several display scales

```
cd reference
node run-selftest.mjs                      # scales 1,1.25,1.5,1.75,2,3
node run-selftest.mjs 1.5,2 offset=0.37    # chosen scales; canvas moved 0.37 CSS px
node run-selftest.mjs 1.5 estimate         # use the fallback sizing (no device-pixel-content-box)
```

It needs Node and Playwright with Chromium. It serves the folder over HTTP, opens the page once per scale, screenshots the checkerboard for D4, and exits non-zero if any check fails at any scale.

Last run, Chromium headless:

| Run | Result |
| --- | --- |
| Scales 1, 1.25, 1.5, 1.75, 2, 3 | 23/23 at every scale |
| Scales 1.25 and 1.5, canvas offset 0.37 CSS px | 23/23 |
| Fallback sizing, scales 1 to 2, offsets 0, 0.37 and 0.5 | 23/23 |

## Emulated display scales give false failures

The first headless runs used Playwright's `deviceScaleFactor` to set the scale. At every scale above 1, D1 and D4 failed: the canvas came out at its CSS size, and every screen pixel was grey. The code was not at fault. Under that emulation, Chromium reported the `device-pixel-content-box` in CSS pixels while drawing the page at the emulated scale.

Launching Chromium with `--force-device-scale-factor=<scale>` gives a real device scale, and the same code passes. `run-selftest.mjs` does this.

So: if a display check fails only under an emulated scale, test at a real one before changing code. And the earlier failure is useful in its own right: it shows D1 and D4 can fail.

## Other things the test runs found

* **`setPointerCapture` throws for script-made events.** The first run lost the first sample of every replayed stroke (I1: 109 of 110 samples). Fixed in [input.js](reference/src/input.js) by catching the error.
* **Memory at scale 3.** The test page crashed at scale 3 when the tests allocated extra full-size layers, and when the screenshot was decoded in the same page. The tests now use small layers, and the runner decodes screenshots in Node.
* **Rasterizer error near 45°.** S3's first threshold, 0.02 px, failed at 0.066 px. That is the coverage approximation, not a step; the threshold is now 0.1 px. See [Surface](1-surface.md#checks).

## What the checks do not cover

* Firefox and Safari. Run the page there by hand: open `index.html?selftest`.
* A real pen. See [Live pen input](6-live-input.md#what-only-a-real-pen-can-test).
* Whether a stroke looks good. The checks prove the stroke is where the data says it is, at the width the data says. Whether that is a nice stroke is for a person.

## Adding checks

Put each new check in the group for the layer it tests, and keep the groups in build order. Give it an id, a name that states what must be true, and a detail string with the measured numbers, so a failure can be read without opening the code. Then break the code on purpose and confirm the check fails.
