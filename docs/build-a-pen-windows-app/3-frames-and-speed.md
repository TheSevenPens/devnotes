---
description: Frames and speed for the Windows track - one frame loop driven by Avalonia's RequestAnimationFrame, what runs on which thread, uploading only changed tiles, measuring app work and dropped frames in a Release build, allocations and the JIT, and the Performance page's PF checks on Windows.
---

# Frames and speed

> **Replaces** the browser parts of [Performance](../build-a-pen-web-app/performance.md). **Keep from it:** the idea of a budget, measuring at every layer, the fast stroke and the 10-second stroke, the pen-up frame on its own, big brushes as the worst case, symmetry, and "do not optimize by guessing". The PF checks keep their numbers.

## One frame loop

The web app draws in `requestAnimationFrame`. The Avalonia equivalent is **`TopLevel.RequestAnimationFrame`**, which calls back once before the next frame is rendered, with the frame time. Ask for the next one from inside the callback while there is work (a stroke, a hover outline that moved, a save's progress), and stop asking when there is none, so an idle app uses no CPU.

Each frame, in this order:

1. **Drain the pen** ([Live input](2-live-input.md#draining-once-per-frame)) and hand every point to the interaction model.
2. **Let the core place dabs** for the new samples, into the stroke's layer, and collect the dirty tiles.
3. **Composite the dirty tiles** into the display buffer, and **copy them into their tile bitmaps** ([The surface and the display](1-surface-and-display.md)).
4. **Invalidate** the canvas control (`InvalidateVisual()`), and update the overlay and the readouts.

Avalonia then renders: the canvas control's `Render(DrawingContext)` draws the tile bitmaps with the view's transform, on the UI thread, and the compositor shows the result on the render thread.

**Do not use a `DispatcherTimer`** for the loop: it is not in step with the display, so it draws some frames twice and skips others. **Do not draw on every pen point** either: Wintab can deliver 200 or more points a second, and in Part 2 a single dab can cost more than a millisecond ([Part 2: draw once per frame](../build-a-pen-web-app/performance.md#part-2-draw-once-per-frame) applies as it stands).

## Threads

* **The UI thread** does everything in the frame loop. The document model is not thread-safe, and does not need to be: one thread owns it.
* **Wintab's points** arrive on WinPenKit's own thread and wait in its queue until drained. Never touch the document from there.
* **Saving and autosave** encode on the thread pool, from copies taken on the UI thread ([Files and autosave](4-files-and-autosave.md)).
* **Moving paint work off the UI thread** (dabs on a worker thread, the UI thread only uploading tiles) is a later step, taken only if a PF check fails and its breakdown shows the dabs are the cost. It makes cancel, undo and the eyedropper harder, because they must wait for the worker.

## Upload only what changed

An Avalonia `WriteableBitmap` that has changed is drawn from its whole contents: with the GPU renderer, that means uploading all of it again (measure this on the target machine and say what you found in the report; it is the assumption this page is built on). A 4000 × 3000 canvas in one bitmap is 48 MB per frame; in 256 × 256 tiles, a stroke updates a handful. This is the Windows form of the web's `willReadFrequently` trap: the cost is inside the framework, it grows with the whole canvas, not with the region drawn, and the app's own timing does not show it. So:

* **Tile bitmaps**, as [The surface and the display](1-surface-and-display.md) says, and copy only the dirty tiles into them.
* **Hold `Lock()` briefly**: lock, copy the tile's rows, unlock. Never keep a bitmap locked across frames.
* **Check it structurally**, not only by time: count the bytes copied into bitmaps per frame, and test that a small stroke in a corner copies one or two tiles, not the canvas (WP1 below).

## Measuring

Measure in a **Release build, run without the debugger** (`dotnet run -c Release`, or the built `.exe`), in a visible window on Seven's PC. A Debug build, or one with Visual Studio attached, can be several times slower and slow in different places.

What to record, with `Stopwatch.GetTimestamp()`:

* **App work per frame:** around steps 1 to 4 above.
* **Dropped frames:** the time between successive `RequestAnimationFrame` callbacks while a stroke is drawn. Gaps longer than 1.5 frames are drops. Read the display's refresh rate rather than assuming 60 Hz: many tablet displays and pen monitors run at 120 Hz or more, and the budget is one of **their** frames.
* **Render time:** around the canvas's `Render`, separately. If app work is small and frames still drop, look here and at the bitmap uploads.
* **Pen to drawn:** the pen's own clock cannot be compared with `Stopwatch` ([Live input](2-live-input.md#from-desktop-pixels-to-the-document)). Measure instead from when a point was **drained** to the end of the frame that drew it; that leaves out the wait in WinPenKit's queue, which is at most a frame. To see the whole path, from the pen to light on the screen, use outside tools: PresentMon or Windows Performance Analyzer for when frames reach the screen, and a high-speed camera for the rest, as the [Pen input on Windows](../pen-input-on-windows/pipeline/3-timing.md) pages discuss.

When a measure fails, **break it down**, as the web page says: drain, dabs, compositing, bitmap copies (and how many bytes), render, readouts. Guessing which one is slow is how the wrong thing gets rewritten.

## .NET specifics

* **Warm up first.** The first stroke runs code the JIT has not compiled yet, and the first use of a large array allocates it. Draw one untimed warm-up stroke before any timed run, as PF2 already says for the web.
* **No allocations per point or per dab.** A garbage collection in the middle of a stroke is a dropped frame. Use spans and pooled buffers, structs for samples and dabs, no LINQ, closures or `params` arrays on the hot path. Check it (WP2): `GC.GetAllocatedBytesForCurrentThread()` before and after a replayed stroke, after the warm-up, should grow by a few kilobytes at most, not by an amount that grows with the stroke.
* **`unsafe` and `Span<T>`** for the pixel loops, and `System.Numerics.Vector` or `Vector128` where a PF check shows a loop is the cost. Start with plain loops.
* **Server GC, concurrent GC and tiered compilation** settings: leave the defaults unless a measurement says otherwise.

## Checks

The PF checks of [Performance](../build-a-pen-web-app/performance.md#checks-for-each-layer) apply with the same sizes, strokes and limits, driven by **replay** (the stroke fed through the app's frame loop at its recorded timing) rather than by browser input. PF3 becomes "a 64 × 64 change at 100% and at 300% copies one tile's bytes, and costs under 0.5 ms"; the `willReadFrequently` part has no Windows form. Two more:

| Check | What it tests | Catches |
| --- | --- | --- |
| WP1 | A 64 × 64 change in one corner copies at most four tiles into bitmaps, at 100% and 300% scale; a hover sweep copies none | One bitmap for the whole canvas; marking everything dirty |
| WP2 | After a warm-up, replaying the fast stroke with each brush allocates under 64 KB on the UI thread, whatever the stroke's length | Allocations per point or per dab, so garbage collections land mid-stroke |
| WP3 | No `DispatcherTimer` drives drawing, and frames stop being requested when nothing changes (no callbacks for a second of idle) | A timer loop out of step with the display; an idle app that keeps drawing |

Log one row per layer, as the web page asks, with the machine, the display's scale and refresh rate, the input API, and Release or Debug.

## Things that go wrong

* **One `WriteableBitmap` for the whole canvas**, so every dab uploads 48 MB.
* **Drawing on each pen point**, or from a timer.
* **Timing a Debug build**, or the first stroke after starting.
* **Allocating per point**, so the garbage collector stalls strokes at random.
* **Assuming 60 Hz** on a 120 Hz pen display, so the budget is twice what it should be.
