---
description: Part 2 of the guide. Turns the drawing base from Part 1 into the core of a real painting app - a view you can pan, zoom, rotate and flip, layers with a real eraser and undo, pressure curves and smoothing, and brushes that test different things.
---

# Part 2: a painter's core

[Part 1](../README.md) built a sound base: a pen whose data is checked, pixels you own, layers, a sharp canvas at any display scale, a brush engine and live input. It drew at one document pixel per device pixel, and the picture was exactly the size of the window.

A painting app needs more than that, and each addition breaks an assumption Part 1 could make. This part adds them in order, each with its own checks, the same way.

**Read Part 1 first and build it first.** Part 2 uses its ideas throughout and does not repeat them: how a pen sample is mapped to pixels (Layer 3), why the stroke is kept apart from the paint (Layer 2), how dabs are spaced (Layer 5), and when a pen is in contact (Layer 6).

## What changes, and why it is hard

| Page | What it adds | The assumption it breaks |
| --- | --- | --- |
| [1. The view](1-view.md) | Pan, zoom, rotate and flip; exact 100%; how the picture is resampled on screen | "A pen position is a document position." Now every position, and the pen's tilt, has to go through the view. |
| [2. Layers, eraser and undo](2-layers-and-undo.md) | A document of an artist's size (4000 × 3000), several layers with opacity, an eraser that removes paint, undo and redo | "Memory is not a problem." A float layer that size is 192 MB, and undo that copies layers runs out of memory fast. |
| [3. Pressure and smoothing](3-pressure-and-smoothing.md) | A pressure curve with a dead zone and a cap, pressure smoothing, position smoothing, the catch-up at the end of a stroke, taper and minimum width | "The brush draws what the pen sends." Now samples are processed first, and the processing must not lose the end of the stroke. |
| [4. Brushes and tools](4-brushes-and-tools.md) | A round brush, an airbrush that builds up while the pen is still, a tilt pencil with grain; eyedropper, shortcuts, PNG export | "Ink comes from pen events." The airbrush needs ink with no events at all. |

## The reference app and its checks

The [painter reference](../reference-painter/README.md) implements every page. Its self-test has 26 checks that run in the page, one that checks the real screen (V9, from a screenshot), and a separate run with trusted pen input:

| Checks | Page |
| --- | --- |
| V1–V9 | [The view](1-view.md#checks) |
| L1–L6 | [Layers, eraser and undo](2-layers-and-undo.md#checks) |
| Q1–Q6 | [Pressure and smoothing](3-pressure-and-smoothing.md#checks) |
| T1–T4 | [Brushes and tools](4-brushes-and-tools.md#checks) |
| PF6, PF7 | Speed, reported on the pages they belong to |

All of them pass in headless Chromium at display scales 1, 1.25, 1.5, 2, 2.25 and 3. `check-faults.mjs` puts 25 known mistakes back one at a time, and each makes its check fail. **None of this has been tried with a real pen yet.** Part 1's first real-pen test failed while every check passed, so Part 2 is not finished until a person has painted with it; see [the real-pen test](4-brushes-and-tools.md#real-pen-test-required).

**Do not copy the reference.** As in Part 1, the reference exists so the claims on these pages are checked against running code. Build your own, and use the reference's checks as a list of what to test.

## What is left for later

Each of these is deliberately not in Part 2. They are tracked in the [roadmap](https://github.com/TheSevenPens/devnotes/issues/72):

* **Storing layers as tiles**, and measuring whether it pays off. Part 2 uses tiles only for bookkeeping (which parts a stroke touched).
* A smudge brush, layer blend modes, selections you can move and transform, a fill bucket.
* Letting the user map pen buttons, a layered file format, autosave, predicted points, brush presets, cursor options.
* **Touch.** The painter, like Part 1, ignores touch. Touch gestures (two-finger pan, zoom and rotate) are a later topic: see [devnotes #71](https://github.com/TheSevenPens/devnotes/issues/71).
