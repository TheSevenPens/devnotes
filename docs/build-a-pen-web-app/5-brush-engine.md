---
description: Layer 5. Turning pen samples into dabs, spaced by distance, tested only with recordings and synthetic strokes.
---

# Layer 5: Brush engine

**Code:** [reference/src/brush.js](reference/src/brush.js)

The brush engine takes samples (position, pressure) and produces paint. At this layer it is driven only by layer 4: `playStroke(samples)` draws a whole recording with no clock and no DOM. Nothing here knows about pointer events.

## Dabs, spaced by distance

The engine stamps round dabs along the path. The distance between dabs is a fraction of the dab diameter (`spacing`, 0.15 by default), with a floor of half a pixel so tiny dabs cannot stall it.

The distance left over at the end of one input segment is **carried into the next**. That gives the property worth having: where the dabs land does not depend on how the input was split into events. One 100-pixel segment and a hundred 1-pixel segments put dabs in the same places. [Rendering options for paint apps](../rendering-for-pen-apps.md) explains this property, called segmentation invariance, and how Krita implements it.

Drawing one line per event instead gives sparse, angular ink when the pen moves fast, and a stroke that looks different depending on the event rate.

## Pressure

Diameter is `size × (minSizeFraction + (1 − minSizeFraction) × curve(pressure))`. Pressure is interpolated linearly between samples, so dabs between two samples get in-between sizes. `minSizeFraction` (0.1) keeps a stroke visible at very light pressure. `curve` maps pressure through a response curve; the reference offers linear, soft (`p^0.6`) and firm (`p^1.8`).

Replaying the same recording through each curve is how to see what a pressure curve does to a real stroke, without a person drawing it three times.

## Time is not used

The engine ignores `timeUs`. Spacing is by distance; pressure is interpolated by distance. This makes it immune to the slow second point and to uneven event timing. If you add something that uses time (velocity-based width, a smoothing filter with a time constant, an airbrush that deposits per millisecond), check B4 against recordings with uneven timing before trusting it.

## Where a stroke ends

`end(s)` draws the release sample only if its pressure is above 0. A pen's release is normally reported with pressure 0 at the position where contact was lost, which is not a point it drew; drawing to it paints a tail. See [Live pen input](6-live-input.md#where-a-stroke-ends). `playStroke` applies the same rule to a recording's last sample.

## Smoothing

The reference draws straight between samples, with no smoothing. Klecks, for comparison, draws dabs along a cubic Bézier through the samples, one sample behind the pen (see [Other pen-aware web apps](related-projects.md#kleki-and-klecks)). If you add smoothing, put it between layer 4 and the engine, as a function from samples to samples, so it can be tested on its own. A filter that works per sample (an exponential moving average, for example) gives different results for different sample streams, so feed it every coalesced sample, and the same samples in every view that uses it. [Position smoothing](../processing-pen-data/position-smoothing.md) compares the techniques.

## Checks

| Id | Check | Catches |
| --- | --- | --- |
| B1 | One 100 px segment and one hundred 1 px segments give the same dabs | Spacing state reset per event |
| B2 | Constant pressure on a straight line gives exactly even dab gaps | Spacing measured from the wrong point; carried distance lost |
| B3 | On a pressure ramp, every dab's diameter equals the diameter computed independently from the ramp's pressure at that dab's position | Pressure not interpolated between samples; wrong size formula |
| B4 | A stroke whose second sample is 30 ms late renders pixel-for-pixel the same as the same path with even 5 ms timing | Time leaking into the engine: a blob, a gap or a hook at the start |
| B5 | Noisy pressure near zero never shrinks a dab below the minimum size | Strokes that break up at light pressure |
| B6 | In the rendered hardware recording, the pixels at least half covered form one connected region containing every dab's centre | A stroke that breaks up on real data |

B1, B2 and B3 are exact (to 1e-9 px). They are possible only because the input is synthetic and its ideal output is known: B3 computes the expected diameter from the ramp's formula, not from the engine. B4 and B6 look at rendered pixels rather than the dab list, so they test what is drawn.

Each of B3, B4 and B6 has been confirmed to fail when the fault it targets is put back; see [Verifying](7-verifying.md#confirming-the-checks-can-fail).

## Things that go wrong

* **Resetting the spacing accumulator at each event.** B1 fails. Fast strokes get dabs at every event and none between.
* **Spacing from the new sample's pressure instead of the last dab's.** Spacing jumps when pressure changes quickly. The reference uses the pressure at the last dab.
* **No dab at pen-down.** A tap leaves nothing. The reference stamps a dab on `begin`.
* **Opacity per dab.** Overlapping dabs darken the stroke. See [Layers](2-layers.md#the-stroke-layer-and-opacity).
