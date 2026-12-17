---
description: >-
  Part 2 of the guide. Turns the drawing base from Part 1 into the core of a
  real painting app - a view you can pan, zoom, rotate and flip, layers with a
  real eraser and undo, pressure curves and smooth
---

# Part 2: a painter's core

[Part 1](../) built a sound base: a pen whose data is checked, pixels you own, layers, a sharp canvas at any display scale, a brush engine and live input. It drew at one document pixel per device pixel, and the picture was exactly the size of the window.

A painting app needs more than that, and each addition breaks an assumption Part 1 could make. This part adds them in order, each with its own checks, the same way.

**Read Part 1 first and build it first.** Part 2 uses its ideas throughout and does not repeat them. Each page starts with what to read alongside it, including the [Painting app UI](../../painting-app-ui/) and [Pressure curves](../../processing-pen-data/pressure-curves/) pages, which hold rules Part 2 relies on. Before each page, read the Part 1 pages it builds on, and check the things in the last column before moving on:

| Before building                   | Read together                                                                                                                                                       | Check before moving on                                                                                                                  |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| The view: pan, zoom, rotate, tilt | [Display and coordinates](../3-display.md), then [1. The view](1-view.md)                                                                                           | At a 225% display scale, 100% is exact on screen and the pen lands under the tip; turned 90°, a tilted pencil mark points the right way |
| Layers, erasing and undo          | [Surface](../1-surface.md), [Layers and compositing](../2-layers.md), then [2. Layers, eraser and undo](2-layers-and-undo.md)                                       | Erasing shows the colored layer below; undo gives back the exact pixels                                                                 |
| Pressure, smoothing and taper     | [Live pen input](../6-live-input.md), [Brush engine](../5-brush-engine.md), then [3. Pressure and smoothing](3-pressure-and-smoothing.md)                           | Pressing lightly into the dead zone and out again leaves a gap, not a joining line; smoothed strokes end where the pen lifted           |
| Brush spacing, opacity and flow   | [Brush engine](../5-brush-engine.md), then [4. Brushes and tools](4-brushes-and-tools.md)                                                                           | A faint round stroke keeps its opacity where it crosses itself; the airbrush builds up while the pen holds still                        |
| Replay and timing                 | [Recorded strokes](../4-recordings.md), [Time is not used, except by the airbrush](../5-brush-engine.md#time-is-not-used-except-by-the-airbrush)                    | Replaying the same samples at a different speed gives the same paint; a live airbrush held still keeps building up                      |
| All the way through               | [Verifying](../7-verifying.md), [Performance](../performance.md), [Testing with real input](../testing-with-real-input.md), [Evaluation checklist](../checklist.md) | Know which checks apply before you start; report script-made, recorded and real-pen results separately                                  |

## What changes, and why it is hard

| Page                                                     | What it adds                                                                                                                                      | The assumption it breaks                                                                                                       |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| [1. The view](1-view.md)                                 | Pan, zoom, rotate and flip; exact 100%; how the picture is resampled on screen                                                                    | "A pen position is a document position." Now every position, and the pen's tilt, has to go through the view.                   |
| [2. Layers, eraser and undo](2-layers-and-undo.md)       | A document of an artist's size (4000 × 3000), several layers with opacity, an eraser that removes paint, undo and redo                            | "Memory is not a problem." A float layer that size is 192 MB, and undo that copies layers runs out of memory fast.             |
| [3. Pressure and smoothing](3-pressure-and-smoothing.md) | A pressure curve with a dead zone and a cap, pressure smoothing, position smoothing, the catch-up at the end of a stroke, taper and minimum width | "The brush draws what the pen sends." Now samples are processed first, and the processing must not lose the end of the stroke. |
| [4. Brushes and tools](4-brushes-and-tools.md)           | A round brush, an airbrush that builds up while the pen is still, a tilt pencil with grain; eyedropper, shortcuts, PNG export                     | "Ink comes from pen events." The airbrush needs ink with no events at all.                                                     |

## The reference app and its checks

The [painter reference](../reference-painter/) implements every page. Its self-test has 44 checks that run in the page, one that checks the real screen (V9, from a screenshot), and a separate run with trusted pen input:

| Checks                                     | Page                                                                                                                                                                                                 |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| V1–V13                                     | [The view](1-view.md#checks)                                                                                                                                                                         |
| L1–L7                                      | [Layers, eraser and undo](2-layers-and-undo.md#checks)                                                                                                                                               |
| Q1–Q6, and the smoothing chapter's SF1–SF8 | [Pressure and smoothing](3-pressure-and-smoothing.md#checks)                                                                                                                                         |
| T1–T6                                      | [Brushes and tools](4-brushes-and-tools.md#checks)                                                                                                                                                   |
| LP1, AA1, AA2                              | The paper hidden to a checkerboard ([The paper](../../painting-app-ui/layer-management.md#the-paper)); anti-aliasing None and its levels ([Brushes and tools](4-brushes-and-tools.md#anti-aliasing)) |
| PF6, PF7                                   | Speed, reported on the pages they belong to; what is checked is what was redrawn and marked for redisplay, and the times are reported                                                                |
| PF8                                        | Every brush at its largest size, run separately with `run-stress.mjs` ([Big brushes](../performance.md#big-brushes-the-worst-case-is-the-largest-size))                                              |

All of them pass in headless Chromium at display scales 1, 1.25, 1.5, 2, 2.25 and 3. `check-faults.mjs` puts 40 known mistakes back one at a time, and each makes its check fail. **None of this has been tried with a real pen yet.** Part 1's first real-pen test failed while every check passed, so Part 2 is not finished until a person has painted with it; see [the real-pen test](4-brushes-and-tools.md#real-pen-test-required).

**Do not copy the reference.** As in Part 1, the reference exists so the claims on these pages are checked against running code. Build your own, and use the reference's checks as a list of what to test.

## What is left for later

Each of these is deliberately not in Part 2. [Part 3](../painter-depth/) takes up blend modes, groups, clipping, masks and adjustment layers, and will take up smudge and selections; the rest are tracked in the [roadmap](https://github.com/TheSevenPens/devnotes/issues/72):

* **Storing layers as tiles**, and measuring whether it pays off. Part 2 uses tiles only for bookkeeping (which parts a stroke touched).
* A smudge brush, layer blend modes, selections you can move and transform, a fill bucket.
* Letting the user map pen buttons, a layered file format, autosave, predicted points, brush presets, cursor options.
* **Touch.** The painter, like Part 1, ignores touch. Touch gestures (two-finger pan, zoom and rotate) are a later topic: see [devnotes #71](https://github.com/TheSevenPens/devnotes/issues/71).
