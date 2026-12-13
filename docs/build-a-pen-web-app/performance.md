---
description: How fast a pen app must be, how to measure it at every layer, and the traps that make a correct app feel sluggish.
---

# Performance: a budget, checked at every layer

An app can pass every check in this guide and still feel bad: the ink trails the pen, and it looks as if the tablet is at fault. Nothing in the earlier layers catches this, because they check that the output is *correct*, not that it arrives *in time*. This page adds the missing check.

## What a budget is

A screen refreshes about 60 times a second, so a new picture is due every **16.7 milliseconds**. That time is a **frame**. If the page has not finished its work when a frame is due, the screen shows the old picture again: a **dropped frame**. A few dropped frames while drawing are enough to make a stroke feel sticky.

The browser needs part of each frame for itself: putting the page together and getting it to the screen. So the app gets only a share. A **budget** is that share, decided in advance and then checked like any other test:

| Measure | What it is | A sensible budget |
| --- | --- | --- |
| **App work per frame** | Time the page's own code spends per frame: handling input, placing dabs, compositing, copying pixels to the canvas, updating readouts | About 4 ms, leaving the rest of the frame to the browser |
| **Dropped frames** | Frames where nothing new reached the screen while the pen was moving | None during an ordinary stroke |
| **Pen to pixel** | Time from the pen event to its ink being on screen | One to two frames (about 17 to 33 ms) |

The numbers are starting points, not rules. What matters is that there *are* numbers, so a change that makes the app slower fails a check instead of being noticed weeks later as a feeling.

## Measure at every layer, from Layer 3 on

Once there is a canvas on screen ([Layer 3](3-display.md)), every layer can make the app slower. Check the budget at the end of each layer, with the same stroke each time (a recording from [Layer 4](4-recordings.md) once it exists). A slowdown then shows up in the layer that caused it.

The Gemini build for [devnotes #61](https://github.com/TheSevenPens/devnotes/issues/61) shows why. Every one of its correctness checks passed, at every layer. Speed was only looked at when a person drew with a real pen at the end and found it sluggish. The cause had gone in at its second stage.

## Keep a log, one row per layer

Record the same measurements at the end of every layer in one table, kept in the project (for example `perf-log.md`), and add a row each time. The table then shows how speed changed as the app grew, and which layer changed it. A single run only says how fast the app is now.

| Layer | Date | App work per frame (median / p95 / p99) | Dropped frames | Pen to pixel (median / p95 / p99) | Notes |
| --- | --- | --- | --- | --- | --- |
| 3: Display | | | | | |
| 4: Recordings | | | | | |
| 5: Brush engine | | | | | |
| 6: Live input | | | | | |

Rules that keep the rows comparable:

* **Same conditions every time:** the same recorded stroke, the same machine, the same display scale (and ideally a second, higher one), a visible Chrome, and its version. Write them at the top of the log. A row measured differently is not comparable, so start a new log instead.
* **Few measures.** The three above. A table of 50 numbers hides the one that moved. Add a measure only when a problem needs it, and keep it from then on.
* **The right statistics.** For times, record the **median** (the typical frame), the **95th percentile** (p95: the slowest frame in 20, the stutter a person notices) and the **99th percentile** (p99: the slowest in 100, the occasional hitch). Write the **maximum** in the notes but do not judge by it: one garbage-collection pause or a window switch sets it. Leave out the minimum; the best case says nothing about how the app feels. Dropped frames is a count. Percentiles need enough frames: p99 of a 2-second stroke (120 frames) rests on one frame. Use a recorded stroke of **at least 10 seconds** (600 frames), so p99 rests on the slowest six.
* **Compare each row with the budget and with the row before.** A layer that goes over budget fails, like a broken test. A large jump from the previous row is worth a note even within budget: it says which layer made things slower.
* **Never edit old rows.** If a later fix makes an earlier layer faster, that shows as a better new row.

## What things should cost

A budget says how much time a frame has. These figures say what the usual operations cost, so an agent can tell whether one step is out of line. They are rough scale, not pass or fail: a different machine gives different numbers. What matters is the order of magnitude. If an operation costs ten times what is listed here on a similar machine, something is wrong with it.

Measured with this guide's reference code (`reference/src`) in headless Chromium 158 on a 2.1 GHz Intel Xeon with 2 virtual cores and no graphics card, on 13 December 2026. Sizes are in device pixels. Each figure is the median of repeated runs.

| Operation | Size | Time |
| --- | --- | --- |
| Stamp one round dab (`stampDab`) | 10 px | 0.002 ms |
| | 50 px | 0.024 ms |
| | 150 px | 0.10 ms |
| | 300 px | 0.33 ms |
| Composite the layers over a region (`compose`) | 64 × 64 | 0.08 ms |
| | 128 × 128 | 0.28 ms |
| | 256 × 256 | 1.1 ms |
| Convert a region to 8-bit pixels (`toImageData`) | 64 × 64 | 0.08 ms |
| | 128 × 128 | 0.30 ms |
| | 256 × 256 | 1.1 ms |
| Copy pixels to a canvas (`putImageData`) | 512 × 512 | 0.05 ms |
| | 2400 × 1900 (whole canvas) | 1.0 ms |

What follows:

* **Dabs are cheap.** Even a 300-pixel dab is a third of a millisecond, and a frame usually needs a few dabs. Placing dabs by distance, as Layer 5 does, keeps their number down.
* **The area recomposited each frame is what costs.** Compositing plus conversion costs about 35 nanoseconds per pixel here, so the 4 ms budget covers about 115,000 pixels: a region of about 340 × 340. Recompositing the whole 2400 × 1900 canvas every frame would cost well over 100 ms. Keep the dirty region to what changed.
* **`putImageData` itself was cheap here, and that is misleading.** This machine has no graphics card, so the canvas never has to be sent to one. In a visible Chrome with a graphics card, the cost of getting pixels to the screen is elsewhere, and `willReadFrequently` makes it much worse (see [Traps](#traps)).

Re-measure on your own machine before relying on any figure, and add a row to this page when you measure on another kind of machine.

## How to measure

**Measure in a real, visible Chrome window, with the graphics card in use.** Headless Chrome, which automated tests usually run, draws without the graphics card. The most expensive work in a canvas app often happens there: getting the canvas's pixels to the graphics card and onto the screen. That work happens inside the browser, outside the page's JavaScript, so timing the page's own functions does not see it. In the Gemini build, the page's own code took under a millisecond per frame, measured headless, while a visible Chrome at 225% display scale was dropping more than half its frames.

What to record:

* **App work per frame:** `performance.now()` around the page's per-frame work.
* **Dropped frames:** the time between successive `requestAnimationFrame` callbacks while a stroke is drawn. Gaps much longer than one frame are drops.
* **Pen to pixel:** from the event's `timeStamp` to the frame in which its ink is drawn. This measures up to the browser handing the frame over, not to the light leaving the screen; for the last part, use the Performance panel in Chrome's DevTools, which shows what the browser does after the page.

Drive the stroke the same way each time: trusted pen input through the DevTools Protocol, or Windows injection ([Testing with real input](testing-with-real-input.md)), at more than one display scale. High display scales mean more pixels and show problems first.

## Traps

* **`willReadFrequently` on the canvas you display.** `canvas.getContext('2d', { willReadFrequently: true })` tells Chrome the page will read the canvas's pixels back often. Chrome then keeps the canvas in ordinary memory and draws it without the graphics card, and every frame the changed canvas has to be sent to the graphics card to be shown. It is easy to turn on for a good reason (self-tests that read pixels back) and hard to notice, because the cost is inside the browser. In the Gemini build, at 225% display scale in a visible Chrome, `putImageData` onto such a canvas took 4.5 ms per frame and 40 to 49 of 72 frames were dropped; at 300%, 7.4 ms and 66 of 72. The cost grew with the size of the whole canvas, not with the region drawn: Chrome sent the entire canvas to the graphics card after every update. Removing the option took `putImageData` from 4.45 ms to 0.04 ms and dropped frames to 0. Do not set it on a canvas that is shown. If tests need to read pixels, read them from the app's own buffers (this guide's layers are already arrays), or from a separate canvas used only by the tests.
* **A big job at pen-up.** Committing the stroke by going over its whole bounding box when the pen lifts stalls the frame in which the stroke ends, and a long diagonal stroke has a huge, mostly empty box. In the Gemini build this stalled 36 to 42 ms at 225% and up to 107 ms at 300%, on every lift. Two fixes removed it: track which small tiles (32 × 32 pixels) the stroke touched, and commit only those; and do not mark the committed area for redisplay, because merging the stroke layer into the paint layer does not change what is on screen.
* **Waiting for the next frame.** Drawing new input in the next `requestAnimationFrame`, as this guide's reference does, keeps work to once per frame, but adds up to a frame of delay (Gemini measured 14 to 17 ms of waiting). Two ways to cut it, both used in the Gemini build: draw the ink as soon as the input has been handled (it used `queueMicrotask` after each input event, and kept readouts and graphs to once per frame), and create the canvas with `getContext('2d', { alpha: false, desynchronized: true })`, Chrome's low-latency path, which can skip a frame of queuing. The cost is that ink may be drawn several times per frame when input arrives fast; keep each draw small. Chrome's `pointerrawupdate` events are a further option, not tried here.
* **Large overlays.** An outline bigger than the brush, redrawn every frame, costs more than a small circle. See [The overlay](2-layers.md#the-overlay).

## A worked example

The Gemini build ([its performance issue](https://github.com/TheSevenPens/antigravity-webpendemo/issues/1)) measured before and after, at 225% display scale in a visible Chrome with the graphics card, with a fast pen stroke sent through the DevTools Protocol:

| Measure | Before | After |
| --- | --- | --- |
| `putImageData` per frame | 4.45 ms | 0.02 ms |
| Dropped frames | 40 of 72 | 0 of 73 |
| App work per frame (average / p95) | 5.5 / 6.4 ms | 0.31 / 0.9 ms |
| Pen-up stall | 26 to 42 ms | 0 |
| Pen event to the end of drawing (average / p95) | 22 / 34 ms | 0.75 / 3.1 ms |

What it ruled out was as useful as what it found. Each of these cost well under a millisecond per frame and was not the problem: the pointer handlers, the outline preview canvas, the pressure graph, the readouts, placing dabs, and compositing the changed region.

The last row stops where the page finishes drawing, not where light leaves the screen; the browser and the display add their own time after that. And the "before" figure includes the wait for the next frame, which the fix removed, so the two rows measure slightly different things. A person with a real pen is still the final judge.

## The hardware cursor always leads

The Windows pointer is drawn by the graphics hardware, outside any app, so it moves before any web page can draw. Even a fast app shows its ink a frame or two behind it. Judge an app by whether the ink keeps up smoothly, not by whether it sits exactly under the cursor.
