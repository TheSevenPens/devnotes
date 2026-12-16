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

**Measure at high display scales, not only at 1×.** At 1× the Gemini build dropped no frames at all; at 225% it dropped more than half, and at 300% almost all. Higher scales mean more pixels per canvas, so size-related costs only show there. Run every measurement at 1×, at about 2× and at 3×, using a real device scale (`--force-device-scale-factor`, see [Verifying](7-verifying.md)).

### Checks for each layer

These checks put a number on the specific mistakes found so far, at the layer where each one can first appear. They are adapted from the Gemini build's proposal ([its performance issue](https://github.com/TheSevenPens/antigravity-webpendemo/issues/1)); the limits come from one machine and are starting points.

| Id | Layer | What to time | Starting limit | Catches |
| --- | --- | --- | --- | --- |
| PF1 | 1: Surface | 100 round dabs of 50 px, and 100 elliptical dabs about 70 × 20 px | Under 0.1 ms per round dab, 0.25 ms per elliptical dab | Dab code that loops over far more pixels than the dab covers |
| PF2 | 2: Layers | A long diagonal stroke across most of a 2048 × 1536 layer stack, then committing it. **Draw one warm-up stroke first**, untimed | Commit under 4 ms, and nothing marked for redisplay by the commit | Committing the whole bounding box; repainting after a commit that changes nothing on screen |
| PF3 | 3: Display | Presenting a small (64 × 64) changed region, at 1× and at 3×; and `getContextAttributes()` of every canvas that is shown | `willReadFrequently` is `false` on every shown canvas; under 0.5 ms at 3×, and the 3× time less than 2.5 times the 1× time | `willReadFrequently`, or anything else that makes a small update cost as much as the whole canvas |
| PF4 | Overlay | 200 updates of a large rotated outline at 3×, and a hover-only sweep | Under 0.5 ms per update; nothing on the drawing canvas changes while hovering; no dropped frames | Drawing a large outline through the software layers ([The overlay](2-layers.md#the-overlay)) |
| PF5 | 6: Live input | The fast stroke below, at 2× and 3×, with each brush | App work p95 under 5 ms; pen event to end of drawing p95 under 8 ms; no dropped frames with round brushes | Waiting a frame to draw, forced layout, everything together |
| PF8 | Part 2 | Every brush at its **largest** size on the 4000 × 3000 document at Fit, a fast figure 8 for 4 seconds, the pencil also leaning 65°; a long end taper with strong smoothing; the airbrush held still for 3 seconds ([Big brushes](#big-brushes-the-worst-case-is-the-largest-size)) | Each **second's** average frame work under one frame (16.7 ms); the **pen-up frame under 150 ms**; report each second, p95, and the pen-up frame. And, structurally: an end-taper redraw touches only the tiles of the tapered end ([Pen-up](#two-pen-up-costs-that-grow-with-the-stroke)) | Per-pixel maths in dab code, drawing on every event, redrawing a whole stroke at pen-up |
| PF9 | Part 3 | Radial symmetry with 12 copies, a 24 px and a 64 px brush, drawn round the edge of the 4000 × 3000 document at Fit ([Symmetry](#symmetry-many-small-changes-far-apart)) | Each second's average frame work under one frame; structurally, the area recomposited each frame is about the area the copies touched, not the rectangle around all of them | One dirty rectangle around changes far apart |

PF3 compares two scales on purpose: a small update should cost about the same at any scale. If it grows with the size of the whole canvas, the canvas is being sent in full, which is what `willReadFrequently` does. But on a fast graphics card the times alone did not catch it (below), so PF3 also checks the setting itself.

**The warm-up in PF2.** The first stroke into a freshly made buffer is slower than every later one: the operating system hands memory to the page only when it is first written, a page at a time. In the Gemini build for [devnotes #88](https://github.com/TheSevenPens/devnotes/issues/88) that added 4 to 7 ms to the first commit into a new 48 MB float buffer, and PF2 failed for a cost a user pays once. Time the second stroke. If the very first stroke matters, write the buffer once when it is made.

### Check the structure, and report the time

A timing check passes when the slow path happens to be fast on the machine it runs on. On Chrome 159 with an RTX 3060, the Gemini build put `willReadFrequently: true` back and PF3 still measured 0.10 ms with no dropped frames; and redrawing the whole view came out *faster* than redrawing a small region plus the read-back the check used for timing (0.64 ms against 2.25 ms), so the reference's old PF7 would have failed a correct app. On a slower machine, both faults are what made the app sluggish.

So, where a fault has a visible cause, check the cause, and report the time beside it:

| Speed fault | Check this instead of (or as well as) the time |
| --- | --- |
| `willReadFrequently` on a shown canvas | `ctx.getContextAttributes().willReadFrequently === false` |
| Redrawing the whole view for a small change | The rectangle actually redrawn is about the screen size of the change |
| Committing the whole bounding box | The number of tiles touched, against the tiles the stroke covered |
| Repainting after a commit | Nothing is marked for redisplay by the commit |
| Drawing on every event | Draws per frame: at most one |

Keep the times in the speed log: they are what a person feels. But a check that has to pass or fail on any machine should rest on the structure.

The Ids start with PF so they do not clash with the real-pen steps P1 to P14. Report them like the other checks: id, name, pass or fail, and the measured numbers. **The reference does not implement PF1 to PF5 yet**, so unlike the correctness checks, they have not been shown to fail when the fault they target is put back ([Confirming the checks can fail](7-verifying.md#confirming-the-checks-can-fail)). When you implement them, do that: for example, adding `willReadFrequently: true` should fail PF3, and marking the stroke area dirty in the commit should fail PF2.

## Keep a log, one row per layer

Record the same measurements at the end of every layer in one table, kept in the project (for example `perf-log.md`), and add a row each time. Use the **fast stroke** (below) for these rows, so each layer's run takes seconds, not minutes. The table then shows how speed changed as the app grew, and which layer changed it. A single run only says how fast the app is now.

| Layer | Date | App work per frame (median / p95) | Dropped frames | Pen to pixel (median / p95) | Notes |
| --- | --- | --- | --- | --- | --- |
| 3: Display | | | | | |
| 4: Recordings | | | | | |
| 5: Brush engine | | | | | |
| 6: Live input | | | | | |
| End: 10-second run | | median / p95 / p99 | | median / p95 / p99 | |

Rules that keep the rows comparable:

* **Same conditions every time:** the same recorded stroke, the same machine, the same display scale (and ideally a second, higher one), a visible Chrome, and its version. Write them at the top of the log. A row measured differently is not comparable, so start a new log instead.
* **Few measures.** The three above. A table of 50 numbers hides the one that moved. Add a measure only when a problem needs it, and keep it from then on.
* **The right statistics.** For times, record the **median** (the typical frame), the **95th percentile** (p95: the slowest frame in 20, the stutter a person notices) and the **99th percentile** (p99: the slowest in 100, the occasional hitch). Write the **maximum** in the notes but do not judge by it: one garbage-collection pause or a window switch sets it. Leave out the minimum; the best case says nothing about how the app feels. Dropped frames is a count. Percentiles need enough frames: p95 of the fast stroke (about 70 to 120 frames) rests on a few frames, which is enough to catch a problem; p99 of it rests on one frame, so leave p99 out of the per-layer rows. Measure p99 **once, at the end**, with a recorded stroke of **at least 10 seconds** (600 frames), so it rests on the slowest six. Running the 10-second stroke at every layer, scale and brush would take many minutes per layer, and an agent would end up skipping it.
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

**Measure in a real, visible Chrome window, with the graphics card in use.** Headless Chrome, which automated tests usually run, may draw without the graphics card, and the most expensive work in a canvas app often happens there: getting the canvas's pixels to the graphics card and onto the screen. Whether a headless run shows it depends on the setup: the Gemini build's headless runs (Chrome 159) showed the `willReadFrequently` cost clearly, while a run of the same app in Playwright's headless Chromium 158 showed the page's own code under a millisecond per frame and no dropped frames. A visible Chrome at 225% was dropping more than half its frames. Use headless runs to catch problems early, and a visible Chrome for the numbers you log.

What to record:

* **App work per frame:** `performance.now()` around the page's per-frame work.
* **Dropped frames:** the time between successive `requestAnimationFrame` callbacks while a stroke is drawn. Gaps much longer than one frame are drops. **Always measure this in a `requestAnimationFrame` callback, even if the app draws its ink elsewhere** (for example right after each input). The gap between ink draws is the gap between input events, about 5 ms for a fast pen, and says nothing about frames.
* **Pen to pixel:** from the event's `timeStamp` to the frame in which its ink is drawn. Measure it while drawing, not while hovering: Chrome lines up `pointermove` events for a pen that is not touching with the display's refresh, so hover events arrive about one frame late (about 16 ms in the Gemini build), whatever the app does. Judge hover by the app's own work per frame. This measures up to the browser handing the frame over, not to the light leaving the screen; for the last part, use the Performance panel in Chrome's DevTools, which shows what the browser does after the page.

Drive the stroke the same way each time: trusted pen input through the DevTools Protocol, or Windows injection ([Testing with real input](testing-with-real-input.md)), at more than one display scale. Two standard strokes:

* **The fast stroke:** a quick sweep that stresses the app, for the per-layer checks and the per-layer log rows: pen events at about 180 a second, delivered in bursts of three every 16 ms, tracing a large diagonal wave across at least 60% of the canvas's width and height, ending with a zero-pressure lift. A large diagonal gives a huge bounding box, which is what exposed the pen-up stall.

* **The 10-second stroke:** a recorded stroke of at least 10 seconds, replayed the same way, run once at the end for the p99 figures.

Run the fast stroke in three ways: **hover only** (no ink: if this drops frames, the drawing code is not the cause), with a **round brush**, and with the **worst brush** (a large tilted ellipse). Record the **pen-up frame on its own**: a stall on lifting the pen disappears in an average.

A minimal harness, which works whether ink is drawn once per frame or right after input:

```js
const perf = { frames: [], flushes: [] };
let lastRaf = 0;
function onRaf(now) {                       // frame pacing: always from requestAnimationFrame
  if (lastRaf) perf.frames.push(now - lastRaf);
  lastRaf = now;
  requestAnimationFrame(onRaf);
}
requestAnimationFrame(onRaf);

function flushInk(pending) {                // wherever the app draws its ink
  const start = performance.now();
  const oldest = pending[0].timeStamp;      // the event's time, same clock as performance.now()
  drawSamples(pending);                     // the app's own work
  const end = performance.now();
  perf.flushes.push({
    waitMs: Math.max(0, start - oldest),    // time the input waited before drawing started
    workMs: end - start,                    // app work for this flush
    penToDrawnMs: Math.max(0, end - oldest),
    penUp: pending.some(s => s.phase === 'up'),   // keep the pen-up flush visible on its own
  });
}
// After the stroke: dropped frames = perf.frames.filter(ms => ms > 22).length;
// report the median and p95 of workMs and penToDrawnMs, and the pen-up flush separately.
```

**When a measure fails, break it down.** Time each part of the frame separately, so the slow part shows instead of being guessed: the input handlers; the wait from the oldest event to the start of drawing; placing dabs; compositing; copying pixels to the canvas (`putImageData`); the number of pixels copied; the outline; the graph; the readouts. In the Gemini build this split is what showed the dabs and compositing were cheap and `putImageData` was not; without it, the natural guess would have been to rewrite the brush engine, which was never the problem.

## Traps

* **`willReadFrequently` on the canvas you display.** `canvas.getContext('2d', { willReadFrequently: true })` tells Chrome the page will read the canvas's pixels back often. Chrome then keeps the canvas in ordinary memory and draws it without the graphics card, and every frame the changed canvas has to be sent to the graphics card to be shown. It is easy to turn on for a good reason (self-tests that read pixels back) and hard to notice, because the cost is inside the browser. In the Gemini build, at 225% display scale in a visible Chrome, `putImageData` onto such a canvas took 4.5 ms per frame and 40 to 49 of 72 frames were dropped; at 300%, 7.4 ms and 66 of 72. The cost grew with the size of the whole canvas, not with the region drawn: Chrome sent the entire canvas to the graphics card after every update. Removing the option took `putImageData` from 4.45 ms to 0.04 ms and dropped frames to 0. Do not set it on a canvas that is shown. If tests need to read pixels, read them from the app's own buffers (this guide's layers are already arrays), or from a separate canvas used only by the tests.
* **A big job at pen-up.** Committing the stroke by going over its whole bounding box when the pen lifts stalls the frame in which the stroke ends, and a long diagonal stroke has a huge, mostly empty box. In the Gemini build this stalled 36 to 42 ms at 225% and up to 107 ms at 300%, on every lift. Two fixes removed it: track which small tiles (32 × 32 pixels) the stroke touched, and commit only those; and do not mark the committed area for redisplay, because merging the stroke layer into the paint layer does not change what is on screen.
* **Waiting for the next frame.** Drawing new input in the next `requestAnimationFrame`, as this guide's reference does, keeps work to once per frame, but adds up to a frame of delay (Gemini measured 14 to 17 ms of waiting). Two ways to cut it, both used in the Gemini build: draw the ink as soon as the input has been handled (it used `queueMicrotask` after each input event, and kept readouts and graphs to once per frame), and create the canvas with `getContext('2d', { alpha: false, desynchronized: true })`, Chrome's low-latency path, which can skip a frame of queuing. The cost is that ink may be drawn several times per frame when input arrives fast; this is only safe while each draw is small, well under a millisecond. In Part 2 it is not: see [Part 2: draw once per frame](#part-2-draw-once-per-frame). Chrome's `pointerrawupdate` events are a further option, not tried here. If you use `desynchronized: true`: check that Chrome granted it, with `ctx.getContextAttributes().desynchronized` (it can silently be `false`); run D4 again afterwards, so the canvas is still one device pixel per pixel; and look at it with a real pen if another canvas is stacked over it, such as an outline overlay. They can draw out of step: in Gemini's stage 5 build, ink drawn straight away on the `desynchronized` canvas showed erased strokes gone while the overlay, waiting for its frame, still showed their paths, for up to a second or two when work piled up ([Vector erasers](vectors/18-vector-erasers.md#erasing-while-the-pen-moves-only-what-changes)). When two canvases must agree, draw both in the same `requestAnimationFrame`.
* **Recompositing every layer for every frame of a stroke.** With three layers it does not matter; with 30, groups and a large brush, it is the whole frame. Keep the picture below the painted layer and resume from it ([Caching the picture below the layer being painted](painter-depth/6-groups-clipping-and-masks.md#caching-the-picture-below-the-layer-being-painted)).
* **Large overlays.** An outline bigger than the brush, redrawn every frame, costs more than a small circle. See [The overlay](2-layers.md#the-overlay).
* **Measuring layout right after changing the page.** Calling `getBoundingClientRect()` (or reading `offsetWidth` and similar) after writing to the page in the same frame, such as resizing a graph canvas right after updating readout text, makes the browser lay out the page again on the spot, every frame. Size canvases in a `ResizeObserver` instead. Reading the canvas's rectangle in a pointer handler, as [Layer 3](3-display.md#mapping-pointer-positions) requires, is fine: it happens before anything is written.

**Why `willReadFrequently` gets turned on.** Self-tests that read pixels back with `getImageData` make Chrome print a console warning suggesting `willReadFrequently: true`. An agent that tidies up warnings will follow it. The warning is about reading speed, and the price is drawing speed. Leave it off on any canvas that is shown.

## Part 2: draw once per frame

In Part 1 one draw is a few dabs into a window-sized buffer, and drawing straight after each event is cheap. In Part 2 it is not: a 4000 × 3000 document, brushes up to 300 pixels, and one draw (composite, copy to the canvas, draw the view) can take 3 to 12 ms. **In Part 2, collect samples as they arrive, and draw once per `requestAnimationFrame`.** Keep the pen-up draw immediate, so the end of the stroke is never left waiting.

What happens otherwise was found with a real pen in the Gemini build for [devnotes #88](https://github.com/TheSevenPens/devnotes/issues/88). It drew after every pen event, about 200 a second. With the Pencil at its largest size, each draw took longer than the gap between events, so events queued up; the next draw then covered a larger area and took longer still. The stroke felt fine for two or three seconds and then lagged further and further behind the pen. Moving the drawing to once per frame (and fixing the pencil's dab code, below) took it from 14 to 60 frames per second.

## Big brushes: the worst case is the largest size

The cost of a dab grows with its area, and several settings multiply it: brush size, the pencil's stretch when the pen leans (up to 3 times), how fast the pen moves (dabs per frame), and how often the pen reports (about 200 times a second). The worst case is all of them at once: the largest size, leaning hard, moving fast. **Measure that, not the default size** (PF8).

The Gemini build's speed log passed everywhere at the default sizes. With a real pen, the Pencil at 200 pixels became sluggish after a few seconds; Round, Airbrush and Eraser at the same size were fine. Its pencil dab code did, for every pixel of the dab's square, a `Math.hypot` and, for the paper grain, a `Math.sin` and a `Math.cos`: about a million trigonometry calls a frame, 48 to 58 ms of dab placement where a round dab took 1 ms. This guide's own painter reference had the same problem in a milder form (a hash and `Math.hypot` per pixel of the square): 50 ms a frame for the pencil leaning 65° at 300 pixels in headless Chromium.

Habits for any code that runs once per pixel of a dab:

* **Visit only the pixels the dab can cover.** For an ellipse turned at an angle, the square around it is up to three times its area, and the corners are empty. Work out each row's first and last pixel from the ellipse's equation, plus a pixel or two for the soft edge.
* **Decide inside and outside without a square root.** For a round dab, compare the squared distance with the squared inner and outer radii; only the one-pixel ring between them needs `Math.sqrt`. For an ellipse whose edge is softened by `f / |∇f|`, compare `f²` with `|∇f|² / 4` the same way. Never `Math.hypot` in such a loop: it is much slower than `Math.sqrt` of a sum.
* **No `Math.sin`, `Math.cos` or `Math.pow` per pixel.** Anything that depends only on the document position, such as paper grain, goes in a table computed once (for example 512 × 512, repeating seamlessly) and is looked up. Anything that depends only on the dab, such as its angle, is computed once per dab.
* **Step, do not recompute.** Along a row, the turned coordinates change by a constant from one pixel to the next.
* **When compositing layers, skip a layer's pixel when it is empty** (alpha 0) before any multiplication.

None of this changes the picture. In the painter reference, the faster pencil dab gives the same coverage as the slow one to within 2 × 10⁻⁹, checked over 3,000 random dabs. It is 14 times faster for a 300-pixel dab leaning 65° (1.0 ms instead of 14 ms).

### Two pen-up costs that grow with the stroke

* **Redrawing the stroke for an end taper.** The end of a stroke can only be tapered once the pen lifts, and redrawing the whole stroke then costs as much as drawing it did. A 4-second stroke at 300 pixels took a third of a second to redraw in the reference. Only the end changes: clear the tiles the tapered part drew into, and stamp again only the dabs that reach those tiles ([Taper and minimum width](painter/3-pressure-and-smoothing.md#taper-and-minimum-width)). That took the same pen-up frame from 330 ms to 125 to 140 ms, most of which is the next item.
* **Committing a huge stroke.** A figure 8 at 300 pixels covers a third of a 4000 × 3000 document: about 1,000 tiles, 4 million pixels. Merging it into the layer and saving the tiles before and after for undo takes about 0.1 s in the reference on a 2-core machine without a graphics card. It happens once, at pen-up, so it is a pause, not lag. Spreading it over several frames, or doing it in a worker, is left for later.

**The limit: a pen-up frame under 150 ms**, on PF8's strokes. A pause much longer than that is noticed between strokes; most strokes are far smaller and their pen-up is a few milliseconds. The per-second averages do not catch this: a whole-stroke taper redraw passed every one of them in the Gemini build for [devnotes #95](https://github.com/TheSevenPens/devnotes/issues/95), with a 336 ms pen-up frame. So check it, and check the cause too: count the tiles the end-taper redraw clears, and compare with the tiles the tapered end covers.

**Measuring the airbrush held still.** With *spray while held still* on, the airbrush works inside the app's own frame callback, with no pen events. A test that waits for a frame and then times something from outside can run just after the app's callback and measure nothing (0.00 ms). Time the app's own clock function from inside it.

### What the reference measures

`reference-painter/run-stress.mjs` runs PF8 headless. On a 2.1 GHz Xeon with 2 virtual cores and no graphics card, Chromium 158, 4000 × 3000 at Fit, at a 2.25 display scale, average frame work per second of a 4-second figure 8, in ms, as the range over the four seconds (*Before*: one run; *After*: three runs). *Before* is the reference before the changes on this page (for the taper row, before only the end was redrawn); the last row is the frame in which the pen lifts:

| Brush, 300 px | Before | After |
| --- | --- | --- |
| Round | 10 to 11 | 9 to 12 |
| Eraser | 8 to 10 | 7 to 9 |
| Pencil, upright | 19 to 20 | 9 to 12 |
| Pencil, leaning 65° | 49 to 51 | 14 to 18 |
| Pen-up, 300 px end taper | 330 | 125 to 160 |

The pencil leaning 65° is still at or slightly over one frame here, so `run-stress.mjs` reports it as a failure on this machine, and the pen-up frame is close to the 150 ms limit; with a graphics card, the Gemini build measured 109 ms for the same kind of stroke. Of its remaining cost, the dabs take about 4 ms a frame and compositing about 6 ms; the rest is spent inside the browser after the page hands over the large changed area, most likely drawing it without a graphics card. Log the real numbers from a visible Chrome.

## Many dabs a frame: batch them by region

The reference places each dab and writes it into the tiles at once: one dab, all its tiles, then the next dab. When a frame holds many overlapping dabs (a fast stroke, dense spacing, [auto spacing](5-brush-engine.md#auto-spacing) on a big brush), every tile is visited once per dab that touches it, and each visit has its own setup: finding the tile, clipping, saving it for undo, marking it dirty.

The other order is to **queue the frame's dabs, then walk each tile once**, putting down every queued dab that touches it, in the order they were placed. The picture is identical, because each pixel still gets its dabs in the same order. Only the bookkeeping is done once per tile instead of once per dab.

* **Krita** does this on the CPU (`kis_brushop.cpp`). It renders dab masks on worker threads and queues them. It then splits the dirty area into rectangles that do not overlap and blits all the queued dabs into each rectangle, in order, with the rectangles in parallel. How often it does this adapts to how long rendering takes.
* **Moko** gets the same effect on the GPU: it queues dabs and draws each run of them as one instanced draw into the stroke's per-tile targets (`draw(6, count)`: six vertices for a quad, one instance for each dab), not one draw per dab ([Moko's GPU canvas](../misc/moko-gpu-canvas.md)).

With the guide's tiles, the CPU version is a list of dabs for each tile the frame touches. Rectangles that do not overlap can go to workers, because no two of them write the same pixel. Smudge cannot be batched this way, because each smudge dab reads what the dab before it wrote ([Smudge](painter-depth/8-smudge-and-mixing.md#why-it-cannot-use-the-stroke-mask)).

The reference does not batch: PF8 passes without it. Do it when a profile of PF8 shows the per-dab tile bookkeeping, not the pixels, as the cost ([Do not optimize by guessing](#do-not-optimize-by-guessing)). Prove it with a pixel comparison: the same recording, batched and not, must give identical bytes.

## Symmetry: many small changes far apart

Part 2 keeps one rectangle around everything that changed in a frame, and recomposites it. With one brush, that rectangle is about the size of the brush's movement, and nothing is wasted. With symmetry, the copies are far apart, and the rectangle around them is mostly untouched canvas: twelve radial copies of a 24-pixel brush, 1,000 pixels from the centre, make a 2,000 × 2,000 rectangle, 4 million pixels recomposited every frame for a few thousand that changed. The Gemini build measured 185 ms a frame (207 ms with a 64-pixel brush).

**Track changes by tile** ([Choosing tile sizes](tile-sizes.md) says why 64). Mark each 64 × 64 tile a dab touches, recomposite only marked tiles, and merge neighbouring tiles in a row into strips so each copy to the canvas stays large enough to be efficient. The same twelve copies then took 11 to 12 ms a frame (18 to 20 ms at 64 pixels). Part 2's undo already keeps tiles; this uses the same grid for redisplay.

## Keeping speed tests honest

From the test suites of MyPaint, Krita and Skia ([How painting apps test themselves](how-painting-apps-test-themselves.md), devnotes #107):

* **Check the output outside the timing.** A fast result that is wrong is not fast. Run the timed loop, then check the picture it made, separately, so the check does not slow the timing and the timing cannot pass on wrong output.
* **Report the first run separately.** Cold costs (first use of a buffer, a shader compiled, a font loaded) are real but paid once; the warm-up rule for PF2 above is one case.
* **Besides one fixed trace, vary the hard parameters:** brush size, zoom, and a view that is mostly off screen. MyPaint times rendering at several zooms and with most of the picture off screen (`test_1x_lazy_mostly_offscreen_masks`).
* **Use a test clock for order, the real clock only for speed.** Whether a smoothed stroke ends in the right place must not depend on how fast the test machine is; that is what a clock the test advances is for.
* **Write down the browser, device and graphics backend with each result,** and compare runs only under the same conditions. Keep the runs that failed; they are the ones worth reading.

From the Windows track's first run ([devnotes #115](https://github.com/TheSevenPens/devnotes/issues/115)), which apply here too:

* **Five runs in a row, every one passing.** One passing run can hide a stall that comes one time in three. Keep all five results. Together with the sustained minute below, this is the **speed gate**: run it at the end of stage 0 (the baseline) and of 2A, after any change to how frames are drawn or presented, and in [final qualification](specs/implementation-order.md#final-qualification). Every other stage ends with one trial ([Which checks to run, when](specs/implementation-order.md#which-checks-to-run-when)).
* **A sustained minute,** drawing and hovering in turn, ten seconds each: some stalls only appear over time.
* **Time how evenly frames arrive, apart from how long the work takes.** In stage 3A a frame whose work took 1.5 ms still reached the screen 38 ms after the one before. A pass on work time says nothing about smoothness.
* **Keep the first stroke after a tool switch.** Rebuilding a panel's controls on every switch made that stroke late in every trial. Change the controls' values; do not rebuild them.
* **Never raise a limit, or run again until one passes.** A failed run is a finding: trace it.

From the same run's later stages, 3A to 5B:

* **Prove that each timed stroke did its work.** A stroke that does nothing is fast. One early Smudge trial "passed" with almost no work after its first second and a lift of 0.00 ms; it had stopped painting. For every timed stroke, check that it stayed active through all its samples, ended on pen-up, changed tiles, and added **exactly one** step to the history. Count steps with a counter that only goes up, reset at the start of the trial: the history's length stays the same once old steps are dropped, so it cannot show a missing step.
* **Record whether the window kept focus.** If the window loses focus during a stroke, the right result is a cancelled stroke (nothing committed), and a fast one. That is correct behavior, but not a timing result: record it as such, and keep it in the report.
* **Give moving brushes something to move.** Smudging one flat color over itself changes nothing, legitimately, and costs nothing. Time Smudge and Blender over two colors meeting in the stroke's path, and also on an empty layer. Keep the cursor drawn during these strokes, as an artist would see it.
* **Time strokes that follow each other along the same path.** A cache kept from the last stroke is only valid if nothing has changed the tile since. A second brush along the same path shows a stale tile; a single stroke never does.
* **Report the parts of a frame separately:** the work, the time between frames, the time at pen-up, and garbage collection. A long gap after short work points somewhere else than long work does.

## Do not optimize by guessing

In the Gemini build these all measured well under a millisecond per frame at 225%, and were not the problem:

| Part | Average per frame |
| --- | --- |
| Reading the canvas rectangle in each pointer event | 0.06 ms |
| Placing dabs in the software surface (`Float32Array`) | 0.18 to 0.78 ms |
| The outline preview canvas | 0.03 ms |
| The pressure graph | 0.08 to 0.13 ms |
| Readouts, updated once per frame | 0.10 to 0.14 ms |

These were measured with default brush sizes. Dab placement stays cheap only while the dab code is written for big dabs too ([Big brushes](#big-brushes-the-worst-case-is-the-largest-size)).

Keep them as the guide describes. Rewriting the surface for speed would lose the exact checks (S1 to S4, B1 to B13) for nothing, and caching the canvas rectangle would break the coordinate mapping (M2). Measure first, and change what the measurements point at.

Before reaching for the GPU, read [Using the GPU](using-the-gpu.md): the picture already reaches the screen through it, and the rest is better measured first.

## A worked example

The Gemini build ([its performance issue](https://github.com/TheSevenPens/antigravity-webpendemo/issues/1)) measured before and after, at 225% display scale in a visible Chrome with the graphics card, with a fast pen stroke sent through the DevTools Protocol:

| Measure | Before | After |
| --- | --- | --- |
| `putImageData` per frame | 4.45 ms | 0.02 ms |
| Dropped frames | 40 of 72 | 0 of 73 |
| App work per frame (average / p95) | 5.5 / 6.4 ms | 0.31 / 0.9 ms |
| Pen-up frame | Up to 42 ms (a 26 to 30 ms recomposite and upload, plus 10 to 12 ms committing the bounding box) | No recomposite; 1 to 3 ms committing only the touched tiles |
| Pen event to the end of drawing (average / p95) | 22 / 34 ms | 0.75 / 3.1 ms |

What it ruled out was as useful as what it found. Each of these cost well under a millisecond per frame and was not the problem: the pointer handlers, the outline preview canvas, the pressure graph, the readouts, placing dabs, and compositing the changed region.

The last row stops where the page finishes drawing, not where light leaves the screen; the browser and the display add their own time after that. And the "before" figure includes the wait for the next frame, which the fix removed, so the two rows measure slightly different things. A person with a real pen is still the final judge.

## The hardware cursor always leads

The Windows pointer is drawn by the graphics hardware, outside any app, so it moves before any web page can draw. Even a fast app shows its ink a frame or two behind it. Judge an app by whether the ink keeps up smoothly, not by whether it sits exactly under the cursor.
