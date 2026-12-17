---
description: >-
  The Windows foundation - a working, tested app around the drawing engine that
  every agent run starts from, so the run spends its time on stroke quality,
  latency and rendering. What is supplied unchang
---

# The foundation

> **Draft, December 2026. Not built yet.** Decided by Seven on 16 December 2026, after the second Windows run ([devnotes #148](https://github.com/TheSevenPens/devnotes/issues/148)): **every Windows agent run starts from this foundation**, not from an empty repository. This page says what the foundation holds and how it is built. [Building the foundation](foundation.md#building-the-foundation) is the next step.

## Why

The second Windows run built stages 0 to 2B and passed 259 automated cases, 108 fault proofs and 140 speed trials. On the first hands-on try, the pen drew nothing and the mouse crashed the app ([#148, step 13](https://github.com/TheSevenPens/devnotes/issues/148#issuecomment-7751585366)). Two lessons came out of it:

* **Most of the time went to plumbing and checks,** not to painting. About 175 of 289 minutes were checks and qualification runs, and much of the rest was the window, the shell, input selection, settings and files, which every run rebuilds the same way.
* **The plumbing is where the app broke.** No check launched the ordinary app and drew: replay skipped live input, injection forced one input API, and the default API on Seven's PC was never shown to draw. The crash was in clipping a dab to the last partial tile.

**The Mac run points the same way.** The Mac run ([#151](https://github.com/TheSevenPens/devnotes/issues/151), [codex-macpendemo-1](https://github.com/TheSevenPens/codex-macpendemo-1)) went from stage 0 to 5B on the same day, so it is worth knowing why. Its brief stopped after stage 0 (14:32); stages 1 to 5B (15:04 to 18:45) came from Seven continuing the session, a stage at a time. It ran no speed gate after stage 0 and tagged no stages, and its stage 0 gate failed on the Dell (33/35). Seven tested with the pen between stages, so a stroke that didn't draw was found within minutes, not after hours of checks. AppKit gave it one pen path (tablet-type mouse events), where Windows has two and injected input reaches only one. After 2B it took 9 to 29 minutes a stage. The lesson for a foundation run: prove drawing with a real pen early, and run the expensive gates at the end, once.

So the parts every app needs, and that are easy to get subtly wrong, are now written once, tested once, accepted with a real pen once, and given to every run. The run's time goes to what the guide is really about: how a stroke is turned into pixels, how fast, and how it feels.

## The guide still teaches the foundation

Supplying the foundation does not retire the pages that teach it. [The solution](0-the-solution.md), [The surface and the display](1-surface-and-display.md), [Live input](2-live-input.md), [Frames and speed](3-frames-and-speed.md), [Files and autosave](4-files-and-autosave.md) and [Testing](5-testing.md) remain **how to build a foundation and how to measure it**. The foundation is one tested result of following them, not a replacement for them.

So there are two kinds of run:

* **An app run** starts from the foundation and builds the drawing engine on it. This is the default, and what [the brief](stages.md#the-brief) describes.
* **A foundation run** rebuilds the foundation itself, from these pages, for a reason worth measuring: a new architecture (an ARM-based Windows PC, say), a new framework version, or a new design that may be faster. It is held to the same bar as the foundation it would replace: the same interfaces, [basic drawing acceptance](basic-drawing-acceptance.md), the foundation's own tests, the benchmark with the stand-in brush, and Seven's real-pen sign-off. It reports what changed, and the before and after numbers on the same machine.

A run can do both: build the app on the supplied foundation, then rebuild the foundation in a separate session in search of more speed, and compare the two with the app on top.

## What is supplied, and what the agent builds

| Role                                  | What belongs here                                                                                                                                                                                                                                                                                                                                                                                                     | The rule                                                                                                                                                                                                                                                                                                                                                            |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Supplied, changed only with a log** | The solution and build scripts; [the Avalonia shell](reference-shell/); WinPenKit device access, input API selection, diagnostics and fallback; settings and commands; documents and tabs; the file codec, atomic writes, autosave and recovery; geometry and color utilities; the [basic drawing acceptance](basic-drawing-acceptance.md) runner; [the benchmark](../painting-app-ui/shell-spec/benchmark.md) runner | Use it as it is. A run may change it, to fix a bug or to fit its platform, by the rules in [Changing reference code](../how-to-use-these-notes.md#changing-reference-code): its own commits, a log entry, the tests still passing. The acceptance and benchmark runners are how runs are compared: a run that changes one is also judged with the unchanged version |
| **Tested baseline, replaceable**      | Sparse tiled surfaces with clipped tile iteration and memory accounting; selection and mask storage; tile snapshots; undo storage with budget eviction; spatial indexes                                                                                                                                                                                                                                               | Use it, or replace it. A replacement passes the same tests, and the run reports why the baseline fell short and the before and after latency, throughput and memory on the same workloads                                                                                                                                                                           |
| **The agent's own work**              | Sample processing, pressure and smoothing, interpolation and dab placement, rasterization, live preview and the pen-up commit, smudge, compositing, invalidation and caching, CPU or GPU, frame scheduling and presentation, vector fitting and localized redraw                                                                                                                                                      | Built from the guide's text, as before. This is what a run is measured on                                                                                                                                                                                                                                                                                           |

The line is drawn so that **every decision that changes stroke quality, latency or rendering speed stays with the agent.** The foundation may show one way to do these (its stand-in brush and its frame loop), but a run is free to change them, and is expected to.

## What the foundation does on its own

Launched as an ordinary Release executable, with no flags, the foundation is a minimal working painting app:

* the shell's window, with an empty document of the default size;
* pen and mouse input through WinPenKit, on the API the settings choose, with the **active API and live diagnostics visible** (samples per second, last pressure, the actual source of the last sample), switching without a restart, and a warning when the chosen API sends nothing;
* a **stand-in round brush**: fixed spacing, pressure to size, no smoothing. It is there to prove the plumbing, not to be good;
* tiled presentation through the view, with clipping, dirty regions and a frame loop;
* undo and redo of strokes, several documents with one shown, Save and Open in the guide's file format;
* `--selftest`, `--replay`, `--bench` and `--inject`, as [Testing](5-testing.md) describes, and the basic drawing acceptance runner.

It passes [basic drawing acceptance](basic-drawing-acceptance.md) BD1 to BD12 with the mouse and with injected pen input, and **Seven has drawn with a real pen on it, on the default API**, before it is released to a run.

## The interfaces

_Proposed; settled when the foundation is built._ The agent's engine plugs in at four points. Each is a C# interface in `Pen.Foundation`, with the stand-in as its first implementation:

| Interface           | The foundation gives it                                                                                                               | It gives back                                  |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| `IStrokeEngine`     | Samples in document coordinates, in order, with time, pressure, tilt, twist, buttons and the source API; stroke begin, end and cancel | Dirty rectangles, in document pixels           |
| `IDocumentRenderer` | The document, the view, the dirty rectangles, the frame callback                                                                      | The frame, and its work time (`FrameWork(ms)`) |
| `ISurfaceStore`     | Tile requests, snapshots for undo and saving                                                                                          | Tiles, by the baseline's rules or the agent's  |
| `IBrushSettings`    | The shell's brush panel and favorites                                                                                                 | The settings rows each brush shows             |

The foundation's own code never reaches past these interfaces into the engine, so a run can replace everything behind them.

## What a run looks like now

The [stage brief](stages.md#the-brief) changes in three ways:

1. **Step 0 is accepting the foundation, not building it.** Clone, build, launch the Release executable, run basic drawing acceptance, and record the time to the first visible stroke. Then replace the stand-in brush with the stage's brush engine.
2. **Stages build on the engine side of the interfaces.** Stage 1's tester, 2A's painter engine and 2B's brushes are the agent's work as before; the window, the documents, the files and the plumbing are not rebuilt.
3. **Basic drawing acceptance runs before any speed gate,** at each stage, after any change to input or rendering, and on the final build.

The specs, the checks, the speed limits and the review do not change. Runs from before the foundation (#115, #148) are not comparable with runs after it on total time; they are on stroke quality and speed.

## Building the foundation

The foundation is built once, as a project of its own, then accepted, then frozen at a version that runs cite.

**Where it lives:** in this repository, `docs/build-a-pen-windows-app/foundation/`, beside [the reference shell](reference-shell/), with its own solution, tests and `README.md`. A run copies it into its app repository unchanged, as it does the shell, and records its version.

**What is already there:** the parts that need no pen and no screen, as plain .NET libraries with their tests: [the foundation libraries](foundation/). They hold the document model (layer pixels and masks, the layer tree and its layer contract, undo history, documents and tabs, and an exact compositor to test against) and the file format with atomic saves, autosave and recovery. A run does not stop at stage 2B for want of these: files, layers and documents for stages 3 to 5 are supplied from the start.

**Where it starts from:** the second Windows run's app ([codex-winpendemo-2](https://github.com/TheSevenPens/codex-winpendemo-2), at the commit that fixed the edge crash), which already integrates the shell, WinPenKit, documents, tile history and the benchmark host. Its engine is removed and replaced by the stand-in brush, behind the interfaces above.

**What it must show before it is released:**

1. **Basic drawing acceptance,** BD1 to BD12, passing with the mouse and with injected pen input, on the ordinary Release executable.
2. **The edge cases that broke the last run,** as tests: a dab centered outside the page in the last partial tile (the 4000 × 3000 crash, a 32 px dab at (4023, 1500)), and pages of 1 px, 63, 64 and 65 px, 301 × 205, 1001 × 777 and 4000 × 3000, with dabs at every edge and corner.
3. **Input selection:** each API, chosen at startup and switched live, delivers a first stroke with pressure; silence on the chosen API is reported on screen and falls back without losing or doubling the first stroke.
4. **The benchmark,** with the stand-in brush, recording the monitor rate and the measured callback period for each workload ([What is measured](../painting-app-ui/shell-spec/benchmark.md#what-is-measured)).
5. **Seven, with a real pen,** on the default API and on the other: a first stroke, a light stroke, the eraser, the barrel buttons, switching away and back. The cause of the second run's missing pen stroke must be found and fixed here, not passed on.

**Its tests are the foundation's.** A run does not have to re-prove the foundation; it runs basic drawing acceptance on its own build, which includes the foundation.

## Open questions

* **Platforms.** The first foundation is Windows 10 and 11 on x64, like the track. ARM64 Windows is the first likely foundation run.
* **The time goal.** The second run's review proposed, from a foundation: 5 minutes to the first visible stroke, 15 to stage 1, 30 to 2A, 50 to 2B, 65 through acceptance, and 110 to 120 through full qualification. These are targets for the first foundation run to test, not limits.
