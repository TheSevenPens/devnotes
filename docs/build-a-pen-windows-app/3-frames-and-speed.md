---
description: >-
  Frames and speed for the Windows track - one frame loop driven by Avalonia's
  RequestAnimationFrame, what runs on which thread, uploading only changed
  tiles, measuring app work and dropped frames in a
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

**Two exceptions to "stop asking when there is no work":**

* **Replay.** A recording knows when each point is due. Ask for the next frame only once the next point is due, not on every callback: in the first Windows run, asking on every callback ran the loop 297,171 times while replaying an 11.5-second recording, and waiting for the next due point brought it to 718. The recording's clock decides when points become available; the frame callback draws whatever is ready.
* **A tool that works while held still**, such as an airbrush that sprays while held. Keep asking for frames, and **redraw the canvas on every frame while the tool is active**, even when no new paint landed. In the first Windows run, frames that drew nothing were the ones that came late: redrawing between spray deposits cut late frames on that test from 23 to 1 in about 1,200. Stop when the pen lifts, and check that the app goes idle again.

Avalonia then renders: the canvas control's `Render(DrawingContext)` draws the tile bitmaps with the view's transform, on the UI thread, and the compositor shows the result on the render thread.

**Do not use a `DispatcherTimer`** for the loop: it is not in step with the display, so it draws some frames twice and skips others. **Do not draw on every pen point** either: Wintab can deliver 200 or more points a second, and in Part 2 a single dab can cost more than a millisecond ([Part 2: draw once per frame](../build-a-pen-web-app/performance.md#part-2-draw-once-per-frame) applies as it stands).

## How frames reach the screen: the graphics path

Avalonia draws with the Skia library, which speaks **OpenGL**, a standard way for a program to tell a GPU what to draw. Windows' own graphics system is **Direct3D**, so on Windows Avalonia has two ways across:

* **ANGLE**, a translation layer from Google (Chrome uses it), turns each OpenGL call into Direct3D. It behaves the same on most GPUs, and it is Avalonia's usual choice on Windows.
* **WGL** ("Windows GL") connects OpenGL straight to the GPU maker's own OpenGL driver. When that driver is good, skipping the translation can be faster and steadier.

Which one an app uses is a startup setting:

```csharp
AppBuilder.Configure<App>().UseWin32().UseSkia()
    .With(new Win32PlatformOptions {
        RenderingMode = [Win32RenderingMode.Wgl, Win32RenderingMode.AngleEgl, Win32RenderingMode.Software],
    });
```

The list is an order of preference: the first that works is used, so the app still starts where WGL fails.

**Measure both, early, on the target machine, and choose by how evenly frames arrive, not only by how fast the work is.** In the first Windows run (RTX 3060, 225%, [devnotes #115](https://github.com/TheSevenPens/devnotes/issues/115)), with the same stage 1 workloads:

| Five Release runs each       |    ANGLE | WGL first |
| ---------------------------- | -------: | --------: |
| Runs passing every check     |   0 of 5 |    5 of 5 |
| Late frames across all modes |       30 |         2 |
| Longest gap between frames   | 33.14 ms |  28.16 ms |

In the painters, late frames fell from 262 to 7 (2A) and from 1,673 to 799 (2B). That is one GPU and one driver; integrated GPUs often have weaker OpenGL drivers. Do not prescribe WGL everywhere: keep ANGLE and software in the list as fallbacks, offer a switch to compare (the run used `--renderer=angle`), and record which path was used with every measurement.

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

## The renderer's GPU cache

Avalonia draws through Skia, and Skia keeps what it has uploaded to the GPU (textures, mainly) in a **resource cache** with a size limit. Anything that does not fit is thrown out and uploaded again the next time it is drawn. In Avalonia 12.1.2 the limit was about 28 MiB; one 4000 × 3000 canvas in 32-bit pixels is 46 MiB before any reduced copies. So a painting app's canvas does not fit by default, and the tiles are uploaded over and over, inside the renderer, where the app's own timing does not see it.

In the first Windows run ([devnotes #115](https://github.com/TheSevenPens/devnotes/issues/115)), raising the limit to 128 MiB cut the median time the render thread spent on the canvas's drawing commands from 10.20 ms to 0.31 ms in stage 2A, and from 3.65 ms to 0.06 ms in 2B. The sustained minute then had no late frame in any stage, where it had had several. The limit is set when the app starts:

```csharp
AppBuilder.Configure<App>()
    .UsePlatformDetect()
    .With(new SkiaOptions { MaxGpuResourceSizeBytes = 128L * 1024 * 1024 })
```

**Work the number out; do not copy it.** 128 MiB was right for that document on that card (an RTX 3060 with 12 GB). Add up what is drawn each frame:

* the tiles visible at the largest view the app allows;
* the reduced copy used at Fit ([The surface and the display](1-surface-and-display.md)), and any filtering levels;
* the window's own surfaces: the docks, the overlay, the menus.

Then set the limit a little above the sum. Say the sum and the limit in the report. A larger cache uses more of the GPU's memory, which matters on a laptop's integrated GPU that shares the system's memory: test there too when one is available.

**Check it** (WP8): time the canvas's drawing commands on the render thread, separately from the UI thread's work, while hovering and while painting, at Fit and at 200%. If they cost milliseconds while the app's own work costs microseconds, the cache is the first suspect.

## Measuring

**Keep three questions apart, and measure each on its own.** This was the strongest finding of the first Windows run: the answer to one repeatedly failed to predict the next.

1. **Did the intended sample arrive?** Count and positions of the points delivered, against the points sent or recorded ([Live input](2-live-input.md#checks)).
2. **Was the right pixel computed, and how long did it take?** The app's own work per frame, and the pixels it produced.
3. **When did the artist see it?** How evenly frames reached the screen, and how late.

A frame whose work took 3 ms can still reach the screen late. In that run the canvas finished drawing in under 4 ms, frame after frame, while the next frame callback still came 30 ms later. A pass on question 2 says nothing about question 3.

**The benchmark measures this for you.** The Avalonia shell comes with [the benchmark](../painting-app-ui/shell-spec/benchmark.md)'s runner (`PenShell.Bench`, [how to use it](reference-shell/#the-benchmark)): fixed recorded strokes replayed into your app, the work, intervals, late frames and pen-up cost below measured one way, each stroke proved to have committed once, and one result file. Report its result file; do not build a harness of your own. What follows says what it measures and why, and what to trace when it fails.

Measure in a **Release build, run without the debugger** (`dotnet run -c Release`, or the built `.exe`), in a visible window on Seven's PC. A Debug build, or one with Visual Studio attached, can be several times slower and slow in different places.

What to record, with `Stopwatch.GetTimestamp()`:

* **App work per frame:** around steps 1 to 4 above.
* **Late frames:** the time between successive `RequestAnimationFrame` callbacks while a stroke is drawn, or the pen hovers. A gap longer than 1.5 idle callback periods is a late frame, as [the benchmark](../painting-app-ui/shell-spec/benchmark.md#what-is-measured) defines it: measure the idle callback period before each workload rather than assuming 60 Hz (many tablet displays and pen monitors run at 120 Hz or more, and the budget is one of **their** frames), record the monitor's reported rate beside it, and flag a disagreement. Report, separately: the work time, the number of callbacks, the elapsed time, the number of late frames, the longest gap, and each late gap's length. Keep the **first** interval of each test: it is often the late one, and dropping it as "warm-up" hides a real stall.
* **Render time:** around the canvas's `Render`, separately. If app work is small and frames still drop, look here and at the bitmap uploads.
* **Pen to drawn:** the pen's own clock cannot be compared with `Stopwatch` ([Live input](2-live-input.md#from-desktop-pixels-to-the-document)). Measure instead from when a point was **drained** to the end of the frame that drew it; that leaves out the wait in WinPenKit's queue, which is at most a frame. To see the whole path, from the pen to light on the screen, use outside tools: PresentMon or Windows Performance Analyzer for when frames reach the screen, and a high-speed camera for the rest, as the [Pen input on Windows](../pen-input-on-windows/pipeline/3-timing.md) pages discuss.

**Repeat, and keep the failures.** One passing run can hide an intermittent late frame. In the speed gate, run each speed test **five times in a row** in Release, require every run to pass, and keep every result, the failed runs included.

**The speed gate.** It runs at the end of stage 0 (the baseline) and of stage 2A, again after any change to how frames are drawn or presented, and for every stage's app in [final qualification](../build-a-pen-web-app/specs/implementation-order.md#final-qualification). Every other stage ends with one Release trial of its own speed checks ([Which checks to run, when](../build-a-pen-web-app/specs/implementation-order.md#which-checks-to-run-when)). The gate is:

* five speed trials in a row (WP4), each within the limits, the first interval of each test included;
* the sustained minute (WP5): drawing and hovering in turn, ten seconds each, with zero late frames, every stroke completed, and a clean last lift;
* the same limits as before. Never raise a limit, or run again until a run happens to pass. If the gate fails, keep the failure, then trace the input, the drawing, the scheduling and the presenting separately (below) to find the cause.

Run the gate **without tracing**, since tracing changes the timing. Report, per brush and zoom, the number of late intervals, the longest gap, and the work and lift times, with the graphics path, the GPU and its driver, the refresh rate and the display scale. The gate is not the end: a person still draws with a real pen ([Testing](5-testing.md)) before the stage is called done. A pause that someone feels with the pen reopens the question, whatever the gate said.

**Test the workloads that hide problems:**

* a **sustained minute**, alternating drawing and hovering, with every brush;
* **every brush at its largest size** (PF8), at **Fit and at 200%** separately: in the first run, a big imported picture at Fit was late on 98 frames of 99 while 200% was nearly clean;
* **a tool held still** (the airbrush that sprays while held), where nothing new is drawn for a while;
* the **first stroke right after switching tools**: in the first run it was late in every trial, because the switch rebuilt the panel's ten controls (see [Stages](stages.md#layout));
* each **lift**, with the history count and focus changes logged, so a missing stroke can be told apart from a late one.

**Tracing, when the cause is below the app.** If the work is fast and frames still come late, the delay is in scheduling, the compositor or presentation, and no timer inside the app can see it. Windows' event tracing (ETW, recorded with Windows Performance Recorder and read in Windows Performance Analyzer) can line the app's frame callbacks up with thread scheduling, the desktop compositor's timing and the GPU's present events. Record the raw callback timestamps, the process and UI thread ids and the clock frequency, so the two logs can be matched. Keep tracing runs apart from the pass-or-fail runs, and do not take a present event as the moment light leaves the screen: it is when a frame was handed over, not when it was seen.

When a measure fails, **break it down**, as the web page says: drain, dabs, compositing, bitmap copies (and how many bytes), render, readouts. Guessing which one is slow is how the wrong thing gets rewritten.

## .NET specifics

* **Warm up first.** The first stroke runs code the JIT has not compiled yet, and the first use of a large array allocates it. Draw one untimed warm-up stroke before any timed run, as PF2 already says for the web.
* **No allocations per point or per dab.** A garbage collection in the middle of a stroke is a dropped frame. Use spans and pooled buffers, structs for samples and dabs, no LINQ, closures or `params` arrays on the hot path. Check it (WP2): `GC.GetAllocatedBytesForCurrentThread()` before and after a replayed stroke, after the warm-up, should grow by a few kilobytes at most, not by an amount that grows with the stroke.
* **`unsafe` and `Span<T>`** for the pixel loops, and `System.Numerics.Vector` or `Vector128` where a PF check shows a loop is the cost. Start with plain loops.
* **Server GC, concurrent GC and tiered compilation** settings: leave the defaults unless a measurement says otherwise.

## Checks

The PF checks of [Performance](../build-a-pen-web-app/performance.md#checks-for-each-layer) apply with the same sizes, strokes and limits, driven by **replay** (the stroke fed through the app's frame loop at its recorded timing) rather than by browser input. PF3 becomes "a 64 × 64 change at 100% and at 300% copies one tile's bytes, and costs under 0.5 ms"; the `willReadFrequently` part has no Windows form. Two more:

| Check | What it tests                                                                                                                                                                              | Catches                                                                   |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------- |
| WP1   | A 64 × 64 change in one corner copies at most four tiles into bitmaps, at 100% and 300% scale; a hover sweep copies none                                                                   | One bitmap for the whole canvas; marking everything dirty                 |
| WP2   | After a warm-up, replaying the fast stroke with each brush allocates under 64 KB on the UI thread, whatever the stroke's length                                                            | Allocations per point or per dab, so garbage collections land mid-stroke  |
| WP3   | No `DispatcherTimer` drives drawing, and frames stop being requested when nothing changes (no callbacks for a second of idle)                                                              | A timer loop out of step with the display; an idle app that keeps drawing |
| WP4   | Five Release runs in a row each pass the speed checks, with no late frame while hovering or drawing with any brush; the results of all five are kept                                       | An intermittent late frame hidden by one lucky run                        |
| WP5   | A sustained minute of alternating drawing and hovering, with every brush, has no late frame, and every stroke drawn is in the history                                                      | Late frames that only appear over time; strokes lost under load           |
| WP6   | A tool held still for two seconds keeps frames arriving on time, and the app goes idle after the pen lifts                                                                                 | A held airbrush that stalls the display; a loop that never stops          |
| WP7   | The report names the graphics path in use (WGL, ANGLE or software), and the speed checks have been run on both WGL and ANGLE at least once on the machine                                  | A path chosen by default and never compared                               |
| WP8   | The report gives the renderer's GPU cache limit and the sum it was worked out from; the render thread's time for the canvas, while hovering and painting at Fit and at 200%, is under 1 ms | A canvas larger than the cache, uploaded again every frame                |

Log one row per layer, as the web page asks, with the machine, the GPU, the display's scale and refresh rate, the graphics path, the input API and driver, and Release or Debug.

## Things that go wrong

* **One `WriteableBitmap` for the whole canvas**, so every dab uploads 48 MB.
* **Drawing on each pen point**, or from a timer.
* **Timing a Debug build**, or the first stroke after starting.
* **Allocating per point**, so the garbage collector stalls strokes at random.
* **Assuming 60 Hz** on a 120 Hz pen display, so the budget is twice what it should be.
* **Passing on work time alone**, while frames reach the screen late.
* **One run**, which hides an intermittent stall.
* **Asking for a frame on every callback during replay**, so the loop runs hundreds of times more than it draws.
* **Never comparing graphics paths**, so a fixable stall looks like the app's fault.
* **Leaving the GPU cache at its default**, smaller than the canvas.
* **Rebuilding a panel's controls when the tool changes**, so the first stroke after every switch is late.
