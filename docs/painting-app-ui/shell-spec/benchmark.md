---
description: >-
  The supplied benchmark for apps behind the shell - fixed recorded strokes,
  replay into the canvas host, fixed definitions of what is measured, proof that
  each stroke did its work, and one JSON result
---

# The benchmark

> Part of [the shell spec](./). Draft 1, December 2026. From [devnotes #129](https://github.com/TheSevenPens/devnotes/issues/129) and the measurement plan on [#117](https://github.com/TheSevenPens/devnotes/issues/117).

Until now, every agent built its own speed harness. Each one counted differently, so two runs could not be compared, and each run spent part of its time on tooling. This page defines one benchmark for every app behind the shell, on every platform. It is supplied with the shell, like the shell itself. An agent runs it; it does not build it.

It has three parts:

* **Recorded strokes:** a fixed, versioned set ([strokes/](strokes/)).
* **A replay** that plays them into the shell's canvas host, as a live pen would.
* **A runner** that plays the fixed workloads, measures them as defined below, judges them against the limits, and writes **one JSON result file**.

The workloads, the recordings and the limits are data, in [benchmark.json](benchmark.json), read by every platform's runner. This page explains them.

| Platform           | Replay                                                                                    | Runner                                                                                                                                                                                                 |
| ------------------ | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Web                | [`src/replay.js`](../../build-a-pen-web-app/reference-shell/src/replay.js)                | [`bench.mjs`](../../build-a-pen-web-app/reference-shell/bench.mjs), with [`src/bench.js`](../../build-a-pen-web-app/reference-shell/src/bench.js) inside the page                                      |
| Windows (Avalonia) | [`Replay.cs`](../../build-a-pen-windows-app/reference-shell/src/PenShell.Bench/Replay.cs) | [`Bench.cs`](../../build-a-pen-windows-app/reference-shell/src/PenShell.Bench/Bench.cs), run from the app's own `--bench` switch ([how](../../build-a-pen-windows-app/reference-shell/#the-benchmark)) |

## Where the replay enters

**The replay plays recorded pen events into the shell's canvas host.** The app behind the shell receives exactly the events a live pen gives it, so it needs no change to be benchmarked. This is deterministic, runs anywhere (headless included), and needs no window in front.

What it does not test is the operating system's input path: the driver, the window system and the browser or framework turning a pen into events. That path is tested once, in [final qualification](../../build-a-pen-web-app/specs/implementation-order.md#final-qualification), with real system-level input: trusted DevTools Protocol input on the web, injected pointer input on Windows. Those are not part of this benchmark.

## The recordings

The set is in [strokes/](strokes/), in [Stroke Corpus's format](https://github.com/TheSevenPens/StrokeCorpus/blob/main/FORMAT.md). Three are real recordings from Stroke Corpus, copied unchanged; two are the guide's synthetic strokes, written in the same format so the replay reads every recording one way.

| Name          | File                | What it is                                                                                                                                                            |
| ------------- | ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `fast`        | `fast-stroke.json`  | The fast stroke of [Performance](../../build-a-pen-web-app/performance.md) (PF5): a long diagonal sweep in 0.5 s, 180 readings a second in bursts of three. Synthetic |
| `figureEight` | `figure-eight.json` | PF8's figure 8: traced twice in 4 s, 240 readings a second. Synthetic                                                                                                 |
| `slowLight`   | `...172050.json`    | Stroke Corpus, _Low pressure strokes_ (Wacom PTK-870): slow strokes at light pressure                                                                                 |
| `loops`       | `...172455.json`    | Stroke Corpus, _Four loops_: four hand-drawn loops of about 1.5 to 1.8 s                                                                                              |
| `long`        | `...171943.json`    | Stroke Corpus, _Smooth pressure change_: a 6.7 s stroke with pressure changing smoothly                                                                               |

The recordings have a version (`recordingsVersion` in benchmark.json). Results from different versions are not compared.

### How the replay reads a recording

1. **Readings.** Only each chosen stroke's contact readings (`readings`) are played. Their time is the host clock, `arrived`, in microseconds from the stroke's first reading (`at` where a file has no `arrived`).
2. **Bursts stay bursts.** Readings that arrived together, with the same time, are sent together, in one task. That is how a real driver delivers them.
3. **Pressure** is the raw value divided by `device.fullScalePressure`, clamped to 0 to 1.
4. **Tilt** comes from `lean` (degrees from vertical) and `azimuth` (the compass bearing the pen leans towards: 0 is up the screen, 90 is right). The pen's direction is (sin lean · sin azimuth, −sin lean · cos azimuth, cos lean); tiltX and tiltY are its angles in the x–z and y–z planes, and the altitude and azimuth follow from the same vector. **Twist** is copied, in degrees, 0 to 359.
5. **Placement.** The bounding box of all the strokes in the workload is scaled by one factor, so the shape is kept, to fit the canvas host inset by 10% on every side, and centered. A recording in tablet space (digitizer counts) is first scaled per axis by its millimeters a count.
6. **Events.** Pen events, with a pointer id (31) that no real device uses:
   * a **hover** at the first point for 100 ms, a reading every 1/120 s, with no contact, so the app sees a pen in range before it lands;
   * **down** at the first reading, **moves** for the rest, **up** at the last reading's position;
   * during contact, every event goes to the element that received the down (as if captured); hovering events go to the element under the point;
   * a gap of 150 ms after each stroke.
7. **Speed.** At the recording's own timing. (Each platform's replay may also offer "as fast as possible", for tests; the benchmark never uses it.)

On the web these are script-made events (`isTrusted` is false). The browser does not coalesce them, so `getCoalescedEvents()` returns nothing: an app must also read the event itself, as [Layer 6](../../build-a-pen-web-app/6-live-input.md) says.

In Avalonia they are pen pointer events (a `Pointer` of type `Pen`) raised on the element and routed as Avalonia routes them, tunneling and bubbling. During contact they go to the element the pointer is captured to, or else to the one that received the down. `GetIntermediatePoints` returns the event's own point. Avalonia's own input manager is not involved: its raw input entry point is private API.

## The workloads

Each runs on a fresh window: nothing carried over from the one before. Each starts with the view and brush it names, then **one untimed warm-up stroke** (the fast stroke): the first stroke into newly made memory is slow once ([Performance, PF2](../../build-a-pen-web-app/performance.md)). The warm-up is reported, but not judged. Every judged part keeps its first frame interval.

| Id            | What                                                              | Recording             | Brush                    | Size        | View |
| ------------- | ----------------------------------------------------------------- | --------------------- | ------------------------ | ----------- | ---- |
| `fast`        | The fast stroke, three times                                      | `fast`                | current                  | default     | Fit  |
| `slowLight`   | A slow, light stroke                                              | `slowLight`, stroke 1 | current                  | default     | Fit  |
| `loops`       | Four hand-drawn loops                                             | `loops`, all four     | current                  | default     | Fit  |
| `largestFit`  | Every brush at its largest size (PF8)                             | `figureEight`         | each brush in turn       | its maximum | Fit  |
| `largest200`  | The same at 200%                                                  | `figureEight`         | each brush in turn       | its maximum | 200% |
| `afterSwitch` | The first stroke after switching brush, then after switching back | `fast`                | another brush, then back | default     | Fit  |
| `sustained`   | A sustained minute: 10 s drawing, 10 s hovering, three times      | `long`, stroke 4      | current                  | default     | Fit  |

**How the runner sets them up,** through the contract only:

* **View:** Fit is the command `view.fit`; 200% is `setValue('view.zoom', 2, 'end')`.
* **Brush:** `setValue('brush.current', id, 'end')`, for each brush in the snapshot's `brushes`. The largest size is the `max` of the snapshot's setting whose path is `brush.size`, set with `setValue('brush.size', max, 'end')`.
* **Brush switch:** `setValue('brush.current', ...)` to the first brush that is not the current one and does not erase; the stroke starts at once, with no frame waited. The first 15 frame intervals after the switch are reported on their own.
* **The sustained minute:** in each 10 s of drawing, the long stroke plays from its start, again and again; when the 10 s are up, the stroke in progress lifts at the next reading. In each 10 s of hovering, the same path plays with no contact.

## What is measured

Every number is defined once, here, so results from different apps and platforms mean the same thing.

* **Frame interval:** the time between one frame and the next, as the platform's own frame callback reports it (`requestAnimationFrame` on the web; `TopLevel.RequestAnimationFrame` in Avalonia). **The first interval of each part is kept.** Frame times and the app's work must be on one clock, to tell which work fell in which frame. The web's frame time and `performance.now()` are. Avalonia's callback argument is not on the `Stopwatch` clock the app's work is timed with, so there a frame's time is when its callback ran, read from `Stopwatch`.
* **Monitor rate:** what the operating system reports for the display the window is on. Recorded, not used for judging.
* **Idle callback period:** measured, not assumed: the median interval of 90 idle frames, **measured again before each workload**. Many pen displays run at 120 Hz or more. This is the cadence of the frame callback, not proof of when frames reached the screen.
* **Late frame:** an interval longer than **1.5 idle callback periods** of that workload.
* **When the two disagree.** If the idle callback period is more than 10% longer than the monitor's period, the trial records it as a **cadence warning** and the summary shows it beside the result. A trial can pass its late-frame rule and still carry the warning. In the second Windows run the idle callbacks ran at about 33 Hz on a monitor reporting 59 Hz: every one of 240 segments had a gap over 25 ms, and the runner, judging against 33 Hz, counted no late frames ([devnotes #148](https://github.com/TheSevenPens/devnotes/issues/148#issuecomment-7751630917)). A warning is not a pass: say what was found before calling the stage fast.
* **App work:** the time the app's own code spends on a frame, which only the app can measure. It reports it to the shell ([the contract](contract.md#what-the-app-tells-the-shell)). A frame's work is the work that **started** inside its interval.
* **Cause of a late frame:** **the app** if the app's work in that frame was longer than one idle callback period; **below the app** if it was not (the time went to the framework, the browser, the compositor or the GPU); **unknown** if the app reports no work.
* **Each second's mean work:** the mean of the app's work over each second of a part, judged against the idle callback period.
* **Pen-up cost:** the app's work in the first frame that starts after the pen lifts. If the app reports no work, the interval of the frame that contains the lift.
* **Statistics:** median, 95th percentile (p95) and maximum of the intervals and of the work; the 99th percentile only where a part has 600 frames or more (otherwise it rests on too few).
* **Memory:** where the platform shows it, before and after each trial, with what it covers (on the web, Chromium's JS heap only).

### Proof of work, for every stroke

A stroke that does nothing is fast. So each stroke must show it did its work, or its time does not count:

| Check                      | Means                                                    | How                                                                                                    |
| -------------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| **Stayed active**          | Every reading was sent, and the stroke was not cancelled | No `pointercancel` (or cancel) for it                                                                  |
| **Ended on pen-up**        | No history step was added before the pen lifted          | `revision` at the lift equals `revision` before the stroke                                             |
| **Committed exactly once** | The stroke added one history step, not none and not two  | `revision` after the lift (waiting up to 500 ms, then six more frames) is one more than before         |
| **Kept focus**             | The window kept focus and stayed visible                 | No blur or hidden-window event between the down and the lift (in Avalonia, the window's `Deactivated`) |

`revision` is the snapshot's count of history steps ever added ([the contract](contract.md#the-snapshot)). A history's length is no proof: once old steps are dropped to stay within the memory budget, it stays the same.

A stroke that lost focus was rightly cancelled, but it is **not a timing result**: the trial reports it and fails. Hovering must add no history step.

## Judging a trial

A trial is one run of a workload. It **passes** when, in every judged part:

* every stroke passes its proof of work, and hovering added nothing;
* there is **no late frame**;
* no second's mean app work is longer than one idle callback period;
* every pen-up cost is under **150 ms**.

**How many trials** ([Implementation order and testing](../../build-a-pen-web-app/specs/implementation-order.md#which-checks-to-run-when)):

* **At the end of each stage:** one trial of every workload.
* **The speed gate** (the end of stage 0 and of 2A, after any change to how frames are drawn or presented, and in final qualification): **five trials in a row** of every workload, every one passing.

Never raise a limit, and never run again until a run happens to pass. Keep every result file, the failed ones included.

## The result file

One JSON file per run, the same shape on every platform (`"schema": "pen-bench-result/1"`). _December 2026:_ the `refresh` and `idleCallback` fields below follow the new per-workload definition; the web and Avalonia runners still write the old single `refresh` (`hz`, `periodMs`) until they are updated, which will make this `pen-bench-result/2`. Commit it with the run, in `bench-results/`, named by stage and date.

```
{
  "schema": "pen-bench-result/1",
  "tool": { "name", "version" }, "benchmarkVersion", "recordingsVersion",
  "startedAt", "endedAt",
  "app": { "url" or "project", "stage" },
  "trialsAsked": 1 or 5,
  "setup": {
    "os": { "name", "version" },
    "framework": { "name", "version", "headless" },         // browser, or Avalonia and .NET
    "graphics": { "backend", "vendor", "driver" },           // WGL, ANGLE, Vulkan, Metal, software...
    "gpuKind": "integrated" | "dedicated" | "software" | "not reported: ...",
    "refresh": { "monitorHz", "monitorPeriodMs", "source" },  // what the OS reports
    "displayScale", "window": { "width", "height" },
    "power",                                                 // plan or battery, where seen
    "buildType",                                             // Release, Debug, as served
    "inputPath",                                             // how the replay entered
    "presentation"                                           // what the tool can and cannot see
  },
  "workloads": [{
    "id", "label", "recording", "passed",
    "idleCallback": { "periodMs", "lateLimitMs", "intervals": [...], "cadenceWarning" },  // measured before this workload
    "trials": [{
      "trial", "passed", "failures": [...],
      "revisionReported", "appWorkReported", "heap",
      "segments": [{                                          // one per brush, or per part
        "label", "warmUp", "brush", "size", "seconds", "frames",
        "intervals": { "median", "p95", "p99", "max" },
        "firstIntervals": [...],                              // afterSwitch only
        "late": { "count", "frames": [{ "at", "ms", "appWorkMs", "cause" }] },
        "appWork": { "reported", "median", "p95", "max", "secondMeans": [...] },
        "strokes": [{ "stroke", "readingsSent", "penUpMs", "proof": { "active", "endedOnPenUp", "revisionStep", "keptFocus" }, "problems": [...] }],
        "hovers": [{ "seconds", "revisionStep" }],
        "passed", "failures": [...]
      }]
    }]
  }],
  "passed"
}
```

**Write "not reported" rather than guess.** Where the platform or the app cannot see something, the field says so in words, and the summary keeps it apart from a measured zero. On the web:

* a page cannot see the GPU driver, whether the GPU is integrated or dedicated, the power plan, or when a frame reaches the screen (only when it was requested);
* in a browser with no GPU (headless Chromium usually renders on the CPU, with SwiftShader or llvmpipe), the `gpuKind` says _software_, and the results are **not hardware results**.

## What the app adds

Two small additions to [the contract](contract.md), both optional. An app that leaves them out still runs; the runner reports _not reported_ and cannot prove commits or say why a frame was late.

* **`revision` in the snapshot:** a whole number that goes up by exactly one each time a step is added to the history. Undo and redo add none.
* **The app's own work per frame**, reported to the shell after each frame it draws: `shell.frameWork(ms)` on the web, `IShell.FrameWork(double ms)` in Avalonia.

## Proving the runner can fail

A check that cannot fail proves nothing. Each runner ships with faults put back on purpose, each of which must fail the check that guards against it: into the reference painting app on the web (`node bench.mjs --faults`), into the demo app in Avalonia (`dotnet test --filter BenchTests`, headless):

| Fault                                                                               | Must be caught by                               |
| ----------------------------------------------------------------------------------- | ----------------------------------------------- |
| A stroke that paints but adds no history step                                       | Committed exactly once: "added 0 history steps" |
| A stroke that adds two history steps                                                | Committed exactly once: "added 2 history steps" |
| The app stalls 40 ms every 20 frames, inside its work                               | Late frames, each caused by **the app**         |
| Something else stalls the thread 40 ms three times a second, outside the app's work | Late frames, each caused by **below the app**   |
| The window loses focus half-way through a stroke                                    | Kept focus: "not a timing result"               |
