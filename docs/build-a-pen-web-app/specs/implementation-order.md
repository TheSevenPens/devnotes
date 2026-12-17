---
description: >-
  The order to build the stages in, what each document owns from stage 2A, which
  checks to run when, the final qualification stage, and when to stop
  investigating a speed problem. For the web and Window
---

# Implementation order and testing

The stage specs say **what** to build and how it is checked. This page says **in what order** to build it, and **when** to run which checks. It applies to the web and the Windows tracks alike.

It comes from the Windows track's run through every stage ([devnotes #115](https://github.com/TheSevenPens/devnotes/issues/115)). That run took most of a day. The features themselves were quick: stages 4A to 5B took about half an hour. The rest went three ways:

* **Running the most expensive checks too often.** The full speed qualification of ten apps took 92 minutes on its own, and parts of it ran again and again while features were still changing.
* **Chasing rare late frames for too long.** One late frame among thousands is slow to reproduce, and its cause is often below the app.
* **Rebuilding the interface after three apps already existed.** The ready-made shell now removes most of this ([The window is given](./#the-window-is-given)).

The run's proposal also had a stage 0 before the pen tester. Its interface part is the shell now; its other parts are [Stage 0](stage-0-foundations.md): input recorded and replayed through a view, and the drawing path measured on a bare document, before any feature can hide where a late frame comes from.

## The order of the stages

| Order | Stage                                                                                                                 | What it adds                                                                                         |
| ----- | --------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| 0     | [Stage 0: foundations](stage-0-foundations.md)                                                                        | Pen samples recorded and replayed through a view; the full document on screen, with a speed baseline |
| 1     | [Stage 1: pen tester](stage-1-pen-tester.md)                                                                          | The whole path from the pen to the screen, in one page                                               |
| 2     | [2A: painter engine](stage-2a-painter-engine.md)                                                                      | The engine, **with documents from the start** (below)                                                |
| 3     | [2B: painting app](stage-2b-painting-app.md)                                                                          | The full painting interface                                                                          |
| 4     | [3A](stage-3a-compositing.md), [3B](stage-3b-brushes-that-move-paint.md), [3C](stage-3c-selections-and-transforms.md) | Compositing, then brushes that move paint, then selections, transforms and fill                      |
| 5     | [4A](stage-4a-documents-and-tabs.md), [4B](stage-4b-saving-and-opening.md)                                            | Several documents on screen, then files, autosave and recovery                                       |
| 6     | [5A](stage-5a-vector-layers-and-erasers.md), [5B](stage-5b-editing-vector-strokes.md)                                 | Vector strokes and erasers, then editing them                                                        |
| 7     | [Final qualification](implementation-order.md#final-qualification)                                                    | The full set of checks, once, for every stage's app                                                  |
| 8     | The real pen                                                                                                          | Seven, with each stage's real-pen checklist                                                          |

A run builds only the stages its brief names. Final qualification always comes last, over the stages that were built.

## Documents from stage 2A

Stage 4A shows several documents at once, in tabs. Until this change, the app first had _one_ document in 2A and was then split into several in 4A. In the Windows run, that split is where commands went wrong: a control built for the first document kept editing it after the switch, with no error.

So **from stage 2A, the app is built for several documents, and shows one.**

* **The app** holds what is shared: the brushes and their settings, the colors, the clipboard, the panels, the keys, and a **document manager** that knows which document is in front.
* **Each document** holds what is its own: its size, its layers, its selection, its history (undo), its view, and which history step was last saved. Page 14 has [the full table](../documents/14-documents-and-tabs.md#what-belongs-to-a-document-and-what-to-the-app).
* **Every command and control acts on the document in front**, looked up when it runs, never kept from when the control was made.

2A shows one document and no tabs. Its tests use two (see [its spec](stage-2a-painter-engine.md#how-it-is-checked)). Stage 4A then only adds what shows them: the tab strip, the new-document dialog, closing, and the memory budget.

**Before 3A, decide how everything will be saved.** Stage 4B writes files, but every feature from 2A on has to be saved by then: layer settings, masks, adjustments, brush settings and later vector strokes. Write down how each will be stored, following [page 15](../documents/15-the-file-format.md), before building 3A. Keep a tiny example document with its expected pixels as a test fixture. The file writer itself can wait for 4B.

## The order inside a stage

**Build the engine before the window.** Each stage's new engine work is built and tested from recorded pen samples first, with no window involved. For 2A, in this order:

1. recorded samples;
2. pressure mapping;
3. spacing the dabs along the stroke;
4. drawing each dab;
5. marking which tiles changed;
6. cancelling and committing a stroke;
7. undo and redo.

Then connect the canvas, then the controls.

**Build each control just before its first use.** The shell gives the window and its standard controls. Controls your app adds (a brush preview, a curve editor, a vector stroke's settings) are built when the stage that first uses them starts, tested on their own, and then used. They are never rebuilt for a later stage.

**Test the math with small fixtures first.** A blend mode, a fill or a vector cut is checked on a few pixels in a unit test before it is checked through the window.

## Which checks to run, when

Checks are run according to what changed. The limits never change; only how often the expensive checks run.

| When                                                                                                      | Run                                                                                                                                                                                                                                                                                                                                                               |
| --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| After any change to the code                                                                              | The unit tests for that code                                                                                                                                                                                                                                                                                                                                      |
| After a change to a control                                                                               | That control's own tests, and its layout in the gallery                                                                                                                                                                                                                                                                                                           |
| When a feature is finished                                                                                | Its workflow test, with pixel and state checks after each step                                                                                                                                                                                                                                                                                                    |
| When a test is added                                                                                      | Put back the fault it guards against, and see it fail                                                                                                                                                                                                                                                                                                             |
| After a change to input or painting                                                                       | A recorded stroke replayed; trusted or injected pen input too if how input is routed or captured changed                                                                                                                                                                                                                                                          |
| From the first stage that draws, after any change to input or rendering, and **before any speed trial**   | **The ordinary app, drawn in:** launch it as a person would, with no test flags, draw through the operating system, and see the ink appear, stay, and the next stroke start. A missing mark, a crash or a hang fails the stage before anything is timed. On Windows this is [Basic drawing acceptance](../../build-a-pen-windows-app/basic-drawing-acceptance.md) |
| **At the end of each stage**                                                                              | The stage's checks from its spec; the earlier stages' checks; **one** speed trial of the stage's own speed checks, in a Release build                                                                                                                                                                                                                             |
| At the end of stage 0 (the baseline) and of 2A, and after any change to how frames are drawn or presented | The **speed gate**: five trials in a row and the sustained minute ([Performance](../performance.md#keeping-speed-tests-honest))                                                                                                                                                                                                                                   |
| A stall that can be reproduced but not explained                                                          | Tracing below the app (scheduling, the compositor, the GPU), separately from the timed runs                                                                                                                                                                                                                                                                       |
| **Final qualification**                                                                                   | Everything, once ([below](implementation-order.md#final-qualification))                                                                                                                                                                                                                                                                                           |

**A stage is tagged done when its own checks pass.** The tag means "ready for final qualification", not "qualified": the launcher shows each stage's qualification as _pending_ until the final stage has run, as it does for the real pen.

## Final qualification

The last stage of every run. It builds nothing new: it runs everything, once, on the finished apps, in a Release build:

* **the ordinary app, drawn in,** first, for every stage's app (above), on the build that will be handed over;
* **every stage's checks**, including every combined test;
* **every fault proof:** each important check, with its fault put back, fails;
* **the speed gate for every stage's app:** five speed trials in a row, each passing, and the sustained minute of drawing and hovering;
* **recorded replay, and trusted or injected pen input,** for every stage.

The rules from [Keeping speed tests honest](../performance.md#keeping-speed-tests-honest) all apply: keep every result, the failures included; never raise a limit, or run again until a run happens to pass; prove each timed stroke committed exactly once. Report the time it took, separately from building.

If something fails, fix it, rerun that stage's checks, and run the gate again for every stage the fix touched. The first failure stays in the report.

## When to stop investigating a speed problem

A rare late frame can take hours to chase. **Give the first investigation of any speed problem an hour.** In that hour:

1. Reproduce it.
2. Separate the parts: input, the app's own work, drawing, and presenting the frame.
3. Fix whatever can be identified.

If the cause is still unknown after the hour, stop. Keep the failing log, open a tracked issue with the steps to reproduce it, and carry on building. Come back to it at final qualification. A later run that passes does not erase the one that failed.

## Keep the time apart

Report, for each stage, four times separately: **building**, **running checks**, **investigating**, and **rework** (changing what was already built). Write down the machine, the display's scale and refresh rate, and which checks ran. Without these, two runs, or two platforms, cannot be compared.
