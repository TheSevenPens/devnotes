---
description: Running every layer's checks, in the page and headless at several display scales, and telling real failures from test-environment artifacts.
---

# Verifying

**Code:** [reference/src/selftest.js](reference/src/selftest.js) · [reference/run-selftest.mjs](reference/run-selftest.mjs) · [reference/check-faults.mjs](reference/check-faults.mjs)

All of this runs in Chromium, the guide's [target browser](README.md#target-browser-chromium).

## The page starts the way it is opened

Before any other check, confirm the page actually starts in each way it will be opened ([Layer 0](0-is-pen-data-arriving.md#before-anything-else-the-page-and-how-it-is-opened)). A page can work from disk and fail over a development server, or the reverse, and a test runner that always opens it one way never sees the other. Run these at one display scale, at every stage; the full set of scales can run separately.

| Id | Check | Evidence |
| --- | --- | --- |
| E1 | From disk, if the page supports it | In a fresh browser context, within a time limit, a control or readout that only the app's scripts fill in has its value |
| E2 | From the development server you actually use, with its normal reload or injection settings | The same, through that server; record the server, its version and the URL. A plain static server is not a substitute: it leaves the source alone |
| E3 | The same behaviour both ways | The same assertions in each: at Layer 0, a pen event changes a readout; once drawing exists, ink appears at a known point |
| E4 | Diagnostics when they differ | Uncaught errors, failed requests and failed responses. Compare the raw HTTP response with the file on disk, including its end and its length: a reload script may change it legitimately, but the page must still reach `</html>` |

Also check the source, not the parsed page, for the explicit document tags: the browser fills in missing `head` and `body` elements, so `document.body` existing proves nothing about what was written.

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
| Scales 1, 1.25, 1.5, 1.75, 2, 3 | 39/39 at every scale |
| Scales 1.25 and 1.5, canvas offset 0.37 CSS px | 39/39 |
| Fallback sizing, scales 1, 1.5 and 2 | 39/39 |

Each run starts a fresh page at its scale. None of them changes the scale of a page that is already open.

## Speed

Correctness checks do not catch an app that is correct but slow. [Performance](performance.md) sets a budget (app work per frame, dropped frames, pen-to-pixel delay) and explains how to measure it at each layer, in a visible Chrome rather than headless.

## Trusted pen input

```
node run-pen-cdp.mjs
```

Drives the reference with trusted pen events from the Chrome DevTools Protocol: pointer capture, barrel-held contact, a resting mouse, pressure. Six checks, T1–T6; see [Testing with real input](testing-with-real-input.md).

## Confirming the checks can fail

```
node check-faults.mjs
```

For each of 21 known faults, this copies the reference to a temporary folder, puts the fault in, runs the self-test at scale 1, and expects the named check to fail. Last run, every fault was caught:

| Fault put back | Check expected to fail | Checks that failed |
| --- | --- | --- |
| Mapping ignores the canvas's top offset, in both directions | D3 | D3 |
| Document not grown when the canvas grows | D5 | D5 |
| Timestamps rounded on save | R1 | R1 |
| Pressure not interpolated between samples | B3 | B3 |
| A long input gap stamps an extra, larger dab | B4 | B4 |
| Stroke blend adds dabs instead of keeping the maximum | B9 | B9 |
| Airbrush rate ignored | B10 | B10 |
| Wash adds dabs source-over, ignoring each dab's ceiling | B11 | B11 |
| Dabs spaced three diameters apart | B6 | C3, D5, B2, B3, B6, B7, B8, B9, I6, I7, I8, I12 |
| Touch accepted | I4 | I4 |
| Any accepted pointer can take over during a stroke | I5 | I5 |
| Hovering locks ownership | I12 | I12 |
| Eraser bit ignored | I13 | I13 |
| A cancelled stroke is committed | I6 | I6, I7 |
| Lost pointer capture not handled | I7 | I7, I8, I9, I11, I12 |
| No pen pressure fallback for contact | I8 | I8 |
| The release sample always drawn | I9 | I9 |
| Clear does not cancel the stroke in progress | I10 | I10 |
| `pointerleave` not handled | I11 | I11 |
| Predicted points painted as samples | I14 | I14 |
| The predicted path left on the overlay after the stroke | I14 | I14 |

The D3 fault shows why the corners were added: with the offset dropped from both directions, the round trip alone still passed.

## Emulated display scales give false failures

The first headless runs used Playwright's `deviceScaleFactor` to set the scale. At every scale above 1, D1 and D4 failed: the canvas came out at its CSS size, and every screen pixel was grey. The code was not at fault. Under that emulation, Chromium reported the `device-pixel-content-box` in CSS pixels while drawing the page at the emulated scale.

Launching Chromium with `--force-device-scale-factor=<scale>` gives a real device scale, and the same code passes. `run-selftest.mjs` does this.

So: if a display check fails only under an emulated scale, test at a real one before changing code. And the earlier failure is useful in its own right: it shows D1 and D4 can fail.

## Other things the test runs found

* **The first real-pen test failed while every check passed.** With a Wacom tablet and OpenTabletDriver in Chrome on Windows, the reference drew nothing with the pen and drew fine with the mouse. The input locked ownership to whichever pointer hovered first; the mouse had been over the canvas, and Windows sends no `pointerleave` for it when the pen takes over. Fixed, and check I12 added. This is the reason the guide asks for a real pen at the end: simulated events only test what someone thought to simulate.

* **The first version of R1 checked four fields.** Rounding of `timeUs` passed unnoticed. R1 now compares every field, with values chosen to expose rounding. (Found in review, [issue #39](https://github.com/TheSevenPens/devnotes/issues/39).)

* **`setPointerCapture` throws for script-made events.** The first run lost the first sample of every replayed stroke (I1: 109 of 110 samples). Fixed in [input.js](reference/src/input.js) by catching the error.
* **Memory at scale 3.** The test page crashed at scale 3 when the tests allocated extra full-size layers, and when the screenshot was decoded in the same page. The tests now use small layers, and the runner decodes screenshots in Node.
* **Rasterizer error near 45°.** S3's first threshold, 0.02 px, failed at 0.066 px. That is the coverage approximation, not a step; the threshold is now 0.1 px. See [Surface](1-surface.md#checks).
* **Reading a canvas back can change it by 1/255, with nothing redrawn.** In a visible Chrome 159 with a graphics card, the Gemini build for [devnotes #88](https://github.com/TheSevenPens/devnotes/issues/88) read its pressure graph's canvas twice with `getImageData`, with no drawing in between, and anti-aliased pixels differed by 1/255. The first read made Chrome move the canvas from the graphics card to ordinary memory, and the two draw anti-aliased edges very slightly differently. So a check that something on a canvas *stayed the same* needs two parts: count the app's own draws (they must not change), and compare pixels with a tolerance of 1/255. Exact pixel checks are still right for pixels the app writes itself with `putImageData`, which are not anti-aliased; this guide's layer checks read the app's own arrays, which never move.
* **A menu that is "open" but cannot be seen.** In the Gemini build for [devnotes #95](https://github.com/TheSevenPens/devnotes/issues/95), setting `overflow-x: auto` on the top toolbar also clipped vertically, so its drop-down menus opened (the checks saw the `open` class) inside a box too short to show them, and clicking did nothing. Check what a person can reach, not what the code thinks: for every menu item and pop-up, after opening it, `document.elementFromPoint(x, y)` at the item's centre must return the item. Put pop-ups and menus in `position: fixed`, placed from the button's `getBoundingClientRect()` and kept inside the window, so no scrolling container can clip them.
* **Shortcuts swallowed by the wrong elements.** Shortcuts must be ignored while the artist is typing, but only then. Treating every focused `<input>` as typing makes a slider or a checkbox, just touched, swallow `[`, `]` and letter shortcuts. Ignore shortcuts only for text-entry inputs (`text`, `number`, `search`, `email`, `url`, `password`), `textarea` and `select`. And when a dialog closes (Escape included), move focus out of it: a hidden search box that still has focus swallows the next shortcut. A check: change a slider, then press `]`; close a dialog with Escape from its text box, then press `E`.
* **Timing checks that pass on a fast machine with the fault still in.** Two speed checks did not fail when their fault was put back, on a fast graphics card: adding `willReadFrequently` (PF3), and redrawing the whole view (PF7). The slow path was simply fast there. A check that only compares times proves nothing on such a machine. Check the structure instead, and report the times alongside: `getContextAttributes().willReadFrequently === false`, how many pixels were redrawn, which tiles were touched ([Performance](performance.md#check-the-structure-and-report-the-time)).

## What the checks do not cover

* Firefox and Safari. They are not targets; see the known issues in the [README](README.md#target-browser-chromium). The page runs there by hand (`index.html?selftest`), but results are not tracked.
* A display-scale change in an open page. Every run uses a fresh page per scale.
* A real pen. That is what the [real-pen acceptance test](6-live-input.md#real-pen-acceptance-test-required) is for, and it is required.
* Whether a stroke looks good. The checks show the stroke is where the data says it is, at the width the data says, for the inputs they use. Whether that is a nice stroke is for a person.

## Adding checks

Put each new check in the group for the layer it tests, and keep the groups in build order. Give it an id, a name that states what must be true, and a detail string with the measured numbers, so a failure can be read without opening the code. Then break the code on purpose and confirm the check fails.

## Ways to make checks stronger

[How painting apps test themselves](how-painting-apps-test-themselves.md) explains the methods the guide's checks borrow from Krita, Skia, Inkscape, MyPaint, tldraw and others: answers put back in, both sides of every threshold, tiny moves, what must disappear, races made to happen every time, files kept for good. Before adding a check, also:

* **Make it fail on a no-op.** Replace the code under test with one that does nothing, and confirm the check fails. A fill check that only looks for leaks passes on a fill that fills nothing.
* **Record what it skipped.** If a comparison is skipped (a missing reference image, an unsupported axis, a browser without a feature), report it as skipped, not passed.
* **Keep the failing input.** The smallest input that fails, the seed, the version, the expected value and a link to the issue, so the failure can be run again by someone else.
* **Treat an unexpected pass as news.** A check marked as a known failure that starts passing means something changed; review it before moving on.
