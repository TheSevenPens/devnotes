---
description: >-
  The reference painting app - the guide's painter engine behind the ready-made
  web shell, joined by the shell's contract; stages 2A and 2B as a finished
  build should look from outside, for comparing wh
---

# The reference painting app

> Draft 1, December 2026. Step 3 of [devnotes #117](https://github.com/TheSevenPens/devnotes/issues/117): a known-good build to compare with.

This is the painting app of stages 2A and 2B, built the way a run is now asked to build it:

* **the window** is the ready-made [web shell](../reference-shell/);
* **the engine** is the guide's own [painter reference](../reference-painter/): the view, layers and tile undo, the pressure pipeline with each brush's smoothing, and the Round, Airbrush, Pencil and Eraser brushes;
* **one file joins them:** `src/app.js`, which implements [the contract](../../painting-app-ui/shell-spec/contract.md) in about 250 lines.

It exists so that an agent who is stuck, or a reviewer, can see one complete, working answer and compare it with their own. Read it as one way to join an engine to the shell, not the only one. Agents in a run still build their own engine from the guide's text. The brief lets them look here only after an hour stuck on one problem, and asks them to say so in that step's comment: what they were stuck on, what they looked at, and what the guide should have said. Those comments point at the guide's gaps. A run asked to build as quickly as possible may instead be told, in its brief, to use this app as an accelerator from the start; it then says which parts came from here.

## Running it

Serve the `docs/` folder (the shell reads the spec from `painting-app-ui/`), then open `/build-a-pen-web-app/reference-app/`:

| Address                       | Shows                                                                                     |
| ----------------------------- | ----------------------------------------------------------------------------------------- |
| `?stage=2B` (the default)     | The full painting app                                                                     |
| `?stage=2A`                   | The same app in stage 2A's window: plain controls, every brush setting in the brush panel |
| `?theme=light`, `?theme=dark` | Either theme (the default follows the system)                                             |
| `?doc=1200x900`               | A smaller document than 4000 × 3000                                                       |

## What joins what

| The shell asks             | The app answers from                                                                                                                                          |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `snapshot()`               | The engine's document (layers top first, each with a stable id), its view, the current brush's settings, the color, and a status line                         |
| `isEnabled(id)`            | The command's `when` condition (`canUndo`, `canDeleteLayer`, …), with the reason in words                                                                     |
| `run(id)`                  | The engine's own calls: `doc.undo`, `addLayer`, `duplicateLayer`, `fit`, `zoomStep`, `rotateBy`, `selectBrush`…                                               |
| `setValue(path, v, phase)` | The engine's settings. A layer opacity drag becomes one undo step: the value from before the drag is kept at `begin` and given to `setLayerProperty` at `end` |
| `keyHeld`                  | Space pans and Alt picks, through the engine's held keys. E tapped switches and stays; held, or drawn with, it returns afterwards                             |
| `thumbnail(id)`            | The layer's pixels, sampled down and un-premultiplied                                                                                                         |
| `attachCanvas(host)`       | The engine's view and overlay canvases, in the host                                                                                                           |

Four things in the join are worth noticing:

* **Paint only on contacts the host owns.** The engine decides contact sample by sample, as [Layer 6](../6-live-input.md) teaches. So stopping a contact's `pointerdown` is not enough: a move with the pen down would start a stroke anyway. The app also stops the moves of a contact that started outside the canvas, or that it refused, until the contact lifts.
* **Refuse paint on a hidden or locked layer, and say why.** The app checks before the engine sees the contact, and shows a canvas notice that names the layer.
* **Tell the shell only what changed.** The engine calls `onChange` every frame. The app keeps a short signature (view, color, undo depth, current layer, brush) and calls `shell.changed` only when the signature differs. The lag readout changes on almost every frame while drawing, so it has a signature of its own, and redraws only the status bar.
* **A setting with a dot belongs to a group the brush keeps together:** `curve.low`, `smoothing.mode`, `pressureSmoothing.amount`. A change gives the brush a new group object, so two brushes can never end up sharing one.

## Smoothing

The app follows [Smoothing: what the artist feels](../../processing-pen-data/smoothing-what-the-artist-feels.md), version 2. In that chapter's words:

* **Smoothing** is a choice of **None**, **Basic** or **Pulled string**, with an **Amount** from 0 to 100 under it. Basic is a moving average timed in milliseconds, so it smooths the same way at any report rate; a pulled string draws only once the pen has pulled a string of 0.5 × Amount screen pixels taut, and is shown over the picture while drawing.
* **Pressure smoothing** is separate: **None** or **Basic**, with its own Amount. The shell's rows have no groups and fit about nine characters of label, so these two rows are _P. smooth_ and _P. amount_.
* **Each brush keeps its own** four values. The defaults follow each brush's job: Pencil (sketching) Basic 15, Round (inking) Basic 50, Airbrush and Eraser Basic 10; pressure smoothing Basic 30 on all four ([Smoothing belongs to the brush](../painter/3-pressure-and-smoothing.md#smoothing-belongs-to-the-brush)).
* **The catch-up is always on,** with no setting: when the pen lifts, the line is drawn on to the last sample with pressure above 0.
* **The status bar shows the lag,** in screen pixels: live while the pen touches (with the pen's speed), then the stroke's average and largest, kept after the pen lifts.

The engine's self-test runs the chapter's checks SF1 to SF8, each with its faults put back ([Pressure and smoothing](../painter/3-pressure-and-smoothing.md#checks)). The rows and the readout are checked here, by R16 and R17.

This is a painting app, not a smoothing test bench: it zooms and starts at Fit. For comparing settings, set the view to 100% (one document pixel per screen pixel); the document's size is first in the status bar, and the paper can be hidden and recolored, as the chapter's [test bench rules](../../processing-pen-data/smoothing-what-the-artist-feels.md#a-smoothing-test-bench) ask.

## What the engine gained

The painter reference had no duplicate, move, lock or alpha lock, and 2B needs all four. They were added to `reference-painter/src/document.js`, each as one undo step:

* `duplicateLayer`;
* `moveLayer`, a new kind of undo step;
* `locked` and `alphaLocked` on each layer.

With alpha lock on, a stroke recolors existing paint and adds none. The live stroke shows that on screen, exactly as the commit stores it. The painter's own 45 self-test checks, at display scales 1 and 2.25, and its 59 fault proofs pass.

## Checks

* **The shell's checks:** `node ../reference-shell/conformance.mjs --page /build-a-pen-web-app/reference-app/`, and again with `--stage 2A`. All fifteen pass in both themes at display scales 1, 1.5 and 2.
* **The app's own:** `node run-checks.mjs [--shots DIR]`, with a mouse as the pen. All seventeen pass:

| Check  | What it tests                                                                                                                                                       |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1–R3  | A stroke paints the current layer as one undo step, shows in the layer's thumbnail, and undo removes it exactly                                                     |
| R4, R5 | A hidden layer, and a locked one, refuse paint, add no undo step, and say why                                                                                       |
| R6     | With alpha lock, paint recolors where there is paint and adds none elsewhere                                                                                        |
| R7–R10 | Duplicate copies pixel for pixel; move; undo of both; rename is one undo step                                                                                       |
| R11    | E tapped, tapped again, and held while drawing                                                                                                                      |
| R12    | The transparent export of a stroke on a 50% layer is half transparent                                                                                               |
| R13    | At 2A every brush setting is a row in the brush panel                                                                                                               |
| R14    | The paper hides to a checkerboard, and double-clicking its swatch changes its color                                                                                 |
| R15    | Anti-aliasing None, chosen in the brush panel, paints only whole pixels                                                                                             |
| R16    | Smoothing is per brush: None, Basic or Pulled string with an Amount, and pressure smoothing, as rows in the brush panel; switching brushes brings each brush's back |
| R17    | The status bar shows the lag while drawing, and keeps the stroke's average and largest after the pen lifts                                                          |

**Running the shell's checks on this app found a shell bug.** After a tap that closed a menu, the web shell swallowed the next click for one turn of the event loop, including a click made in code. A test, or an app, that opened a menu straight after was ignored. The shell now swallows only the real click that ends the used-up contact.

## The benchmark

The app reports what [the benchmark](../../painting-app-ui/shell-spec/benchmark.md) needs: `revision` in the snapshot (from the engine's history, which counts every step it adds), and `shell.frameWork(ms)` around the engine's frame. Run it from the shell's folder: `node ../reference-shell/bench.mjs --stage 2B`.

[bench-results/](bench-results/) holds one run at 2A and one at 2B, from December 15, 2026, in headless Chromium **with no GPU** (software rendering, llvmpipe), at display scale 1, on the full 4000 × 3000 document. They are not hardware results: they show the runner working on a real app, not how fast the app is on a real machine. At 2B:

| Workload      | Result   | What it showed                                                                                       |
| ------------- | -------- | ---------------------------------------------------------------------------------------------------- |
| `fast`        | pass     | Interval p95 16.8 ms, no late frame, app work p95 13.7 ms; every stroke committed once               |
| `slowLight`   | pass     | No late frame, app work p95 12.5 ms                                                                  |
| `loops`       | pass     | No late frame, app work p95 12.8 ms; four strokes, four commits                                      |
| `largestFit`  | **fail** | 20 late frames, almost all caused by the app; pen-up up to 202 ms with the 500 px Pencil (limit 150) |
| `largest200`  | pass     | No late frame, app work p95 up to 10.3 ms                                                            |
| `afterSwitch` | pass     | No late frame in the first 15 intervals after the switch                                             |
| `sustained`   | **fail** | 3 late frames of 33 ms in a minute: 2 caused by the app, 1 below it; hovering committed nothing      |

At 2A the same pattern, with one late frame in `loops` as well. On the CPU, a 500 px brush over the whole document at Fit costs more than a frame. Whether it does on a real GPU is for a run on real hardware.

## Not yet here

These are against the 2B spec. Each is shown disabled with the reason, or listed in Help → Notes:

* brush hardness;
* the brush preview and the square curve editor in the settings flyout;
* the unsaved-changes warning;
* a run with a real pen. The engine's own real-pen test is in [Part 2](../painter/4-brushes-and-tools.md#real-pen-test-required).
