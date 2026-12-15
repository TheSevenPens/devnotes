---
description: The spec for stage 0 - the foundations under every later stage, built before the pen tester. Pen samples in one format, recorded and replayed through a view, and a rendering baseline on the full 4000 x 3000 document, timed before any painting feature exists.
---

# Stage 0: foundations

**Folder:** `stage-0/` · **Ends with:** the tag `stage-0-done` · **Order:** [Implementation order and testing](implementation-order.md) · **Repository layout:** [Stage specs](README.md)

## What it is for

Nobody uses stage 0 to paint. It builds, and measures, the two foundations every later stage stands on, before any feature is built on top of them:

* **0A, input:** pen samples in one format, mapped into a document through a view, and cancelled. Recorded strokes are played into it by the supplied replay.
* **0B, rendering:** the full 4000 × 3000 document on screen, updated a small region at a time, with a speed baseline.

Why first: in the Windows run ([devnotes #115](https://github.com/TheSevenPens/devnotes/issues/115)), most of a day went on late frames found in apps that already had layers, brushes and panels. With that much in the app, a late frame could come from anywhere. Measured on a bare document, the drawing path's own cost is known, and every later stage can be compared with it.

## Read first

1. [Using this guide with an AI agent](../using-with-an-ai-agent.md).
2. [Layer 0: Is pen data arriving?](../0-is-pen-data-arriving.md), for what a pen sample holds.
3. [Layer 4: Recorded strokes](../4-recordings.md), and Stroke Corpus's `FORMAT.md`.
4. [Layer 3: Display and coordinates](../3-display.md), for mapping the browser's positions to device pixels.
5. [1. The view](../painter/1-view.md), up to and including its [worked example](../painter/1-view.md#a-worked-example).
6. [Performance](../performance.md), especially [Keeping speed tests honest](../performance.md#keeping-speed-tests-honest), and [Tile sizes](../tile-sizes.md).
7. [Testing with real input](../testing-with-real-input.md).

On Windows, the track's [Live input](../../build-a-pen-windows-app/2-live-input.md) and [Frames and speed](../../build-a-pen-windows-app/3-frames-and-speed.md) as well.

## What it builds

### First: the repository and its checks

The repository in the layout the [specs' overview](README.md#the-repository) gives, with the launcher, `shared/` and `test/`. One command runs every check. **Show that it can fail:** add a test made to fail, see the command report it and exit with an error, then remove it.

### 0A: input

* **One sample format** for every pen sample, live or recorded: position, pressure, tilt, twist, buttons, pointer type, and the time it was taken, with the axes the pen does not report marked as missing, not zero.
* **Live input** from the platform's pen path, turned into that format. Stage 1 adds the readouts and, on Windows, the choice of input API.
* **The mapping** from where the pen is on screen to document pixels, through a view with zoom, rotation, mirroring and pan, as [The view](../painter/1-view.md#the-mapping) describes. One function does it, for live and replayed samples alike. There are no controls for the view yet: the tests set it.
* **Replay is supplied, not built.** The shell comes with [the benchmark](../../painting-app-ui/shell-spec/benchmark.md): fixed recorded strokes, a replay that plays them as pen events, and a runner. Your input must accept the replayed events through its normal path: they are ordinary pen pointer events (on the web, script-made, with no coalesced events, so read the event itself too). Copy the shell's `src/` and the spec's files, `benchmark.json` and `strokes/` included, as [The window is given](README.md#the-window-is-given) says, even though the window itself comes only in 2A.
* **Cancel:** a stroke can be cancelled at any sample (the pen leaves, the window loses focus, a test says so); a cancelled stroke commits nothing.

### 0B: rendering

* **The document:** one 4000 × 3000 bitmap, in tiles ([Tile sizes](../tile-sizes.md)), shown through the view at any zoom, angle and mirroring. 100% is exact ([What "100%" means](../painter/1-view.md#what-100-means)).
* **A stand-in brush:** a plain round dab of fixed size and color, stamped along a replayed stroke. It is not a real brush: it exists to make small, realistic changes to the document.
* **Small updates:** each frame copies to the screen only the tiles that changed, and redraws only that part of the view.
* **A frame loop** that draws at most once per frame, as [Part 2: draw once per frame](../performance.md#part-2-draw-once-per-frame) says, with the timing the speed checks need: work, the interval between frames, pen-up, and memory, reported separately.

The page `stage-0/` shows the document, a list of recordings to replay, the view's settings as plain numbers, and the last run's timings. It is a test bench, not an app.

**What the benchmark needs from the test bench.** Stage 0 has no shell, so the page gives the runner a stand-in: `window.shell` from the shell's `src/bench-host.js` (the element pen events go to, and where the app reports its work per frame), and `window.app` with the few parts of [the contract](../../painting-app-ui/shell-spec/contract.md) the runner uses:

* `snapshot()` returning `revision` (one more for each stroke committed), `brushes` (the stand-in brush), `currentBrushId`, and `settings` with one entry whose path is `brush.size`, with its `max`;
* `setValue('brush.current' | 'brush.size' | 'view.zoom', value, 'end')` and `run('view.fit')`;
* `shell.frameWork(ms)` after each frame it draws.

Set `document.documentElement.dataset.ready = '1'` once the page has started.

## Left out on purpose

Everything a user sees as a feature: readouts, pressure processing, real brushes, layers, undo, panels. Stage 1 starts on them.

## How it is checked

1. **The checks fail when they should:** the test made to fail, as above.
2. **Samples:** the fast stroke, replayed, arrives as exactly its 90 readings, in order, in your sample format, with pressure as recorded (within 1/10000). Live input from a pen that reports no twist gives samples with twist marked missing.
3. **Through the view:** the same recording replayed with no transform, and with [the worked example's view](../painter/1-view.md#a-worked-example) (25%, 90°, mirrored, pan 1000, 1100), lands on the same document points within 1e-6. The worked example's own numbers come out exactly as the page gives them.
4. **Live and replayed are the same path:** a test asserts that live input and replay call the same mapping and the same stroke code (on the web, trusted DevTools Protocol pen input; on Windows, injected input).
5. **Cancel:** a stroke cancelled halfway leaves every pixel as before.
6. **Small updates are right:** after each replayed stroke, the screen matches a full redraw of the document through the view, pixel for pixel, at three views including a rotated, mirrored one. A count shows how many tiles each frame copied: only those the stroke touched.
7. **The baseline:** the [speed gate](implementation-order.md#which-checks-to-run-when), run by the supplied runner with the stand-in brush (its largest size 300 px), at a display scale of 2 or more: five trials in a row of every workload ([The benchmark](../../painting-app-ui/shell-spec/benchmark.md#the-workloads)). On the web, from the repository: `node shell/bench.mjs --root . --page /stage-0/ --spec shell/spec/ --stage 0 --scale 2 --gate`. The runner records the setup with the results. On Windows, run it with each graphics path the track names, and with the GPU cache as [Frames and speed](../../build-a-pen-windows-app/3-frames-and-speed.md) sets it.
8. **The report:** commit the runner's result file in `bench-results/`; its numbers go in the performance log as the first row. Every later stage's speed results are read against them: a late frame in a later stage that the baseline did not have came from what that stage added.
