---
description: How to keep fast freehand strokes round on every platform, even with stabilization off. Includes a sparse circle test for raster and vector brushes.
---

# Freehand curve reconstruction

Draw a fast circle with a thin, opaque round brush. If the paint is continuous but the circle has flat sides, look at the path **between** pen samples. At twice the hand speed, the pen travels twice as far between reports at a fixed rate. More dabs along a straight chord still give a straight chord.

**Every platform should reconstruct freehand curves in the shared painting engine, starting in Stage 2A.** Keep this on with stabilization set to None or zero. Use the same path for pixel painting, freehand erasing and vector ink. Preserve explicit straight lines, geometric shapes and existing saved marks.

| What the artist sees | First thing to check |
| --- | --- |
| A polygon where a fast arc should be | Fit a curve through the samples before spacing dabs. |
| Gaps or scallops along an otherwise good path | Check the brush's [dab spacing](../build-a-pen-web-app/5-brush-engine.md#dabs-spaced-by-distance). |
| A slow diagonal wobbles | Inspect coordinate precision, then [position smoothing](position-smoothing.md). |
| A smooth stroke changes on lift, editing or reopening | Compare the live path, fitted center line, recorded dabs and replay. |

## What we learned from Moko and Krita

On the same Cintiq, fast strokes looked segmented in the Mac painter and much smoother in Moko. Our painter already spaced dabs by distance. It walked straight from each filtered position to the next. The useful discovery was where Moko put the curve calculation.

| Engine | How it draws between samples | What happens with smoothing off |
| --- | --- | --- |
| [Moko 1.0.0 on Mac](../misc/moko-brush-engine.md#freehand-curves) | A rolling window of up to four positions, limited cubic Hermite tangents and zoom-aware subdivision before dab placement | The freehand curve still runs. |
| [Krita 5.3.2 and 6.0.2](position-smoothing.md#krita-freehand-curves) | Basic and Weighted construct cubic Bézier controls from velocity estimates. The paint operation recursively splits the curve. | None directly joins successive samples with straight lines. Basic is the default. |
| [Concept Brute](../misc/concept-brute.md#the-curve-between-samples) (browser) | A quadratic Bézier from midpoint to midpoint, with each sample as the control point. It does not pass through the samples, so sharp turns are rounded off | The midpoint curve still runs; its lazy-mouse stabilizer is separate. |
| [Our Mac painter](https://github.com/TheSevenPens/codex-macpendemo-1/blob/5afd49f/shared/StrokeCurve.swift) | Chord lengths determine limited Hermite tangents. A curvature bound and zoom determine subdivision. | None keeps the input positions and still reconstructs between them. |

A cubic Hermite segment and a cubic Bézier segment can describe exactly the same curve. For endpoints `B,C` and derivatives `mB,mC` over a unit interval, the Bézier controls are `B + mB/3` and `C - mC/3`. What changes the stroke is how the engine chooses those derivatives. Krita can change the handle lengths when the same positions arrive with different timing. Our curve calculation uses geometry alone. Time-based stabilization and speed-sensitive brushes can still change the result.

## Where it goes

1. Record every real sample in order. Convert positions to document coordinates. Keep raw readings available for replay.
2. Apply the selected stabilizer and pressure processing. With position smoothing off, keep the pen's positions. Compute input velocity from real samples.
3. Reconstruct the path through those positions. Feed short pieces of that path to the existing distance-based dab placer. Carry its remaining distance across every piece, sample and frame. Interpolate pressure and other continuous brush inputs, taking the short way around for angles. Synthetic points must never count as new tablet reports.
4. Paint the same dabs in the live preview and the committed stroke. For vector layers, capture the reconstructed path and brush marks before fitting editable anchors. Keep their original marks on untouched segments. When an edit stretches a segment, space dabs again by distance along the edited curve.

## A portable implementation

The following choices describe the [tested Mac implementation](https://github.com/TheSevenPens/codex-macpendemo-1/blob/5afd49f/shared/Painter.swift). They give other ports a starting point. The timing and tolerances are tunable. The same algorithm is in the web reference painter's [curve.js](../build-a-pen-web-app/reference-painter/src/curve.js) and, in C#, in the Windows foundation's `Pen.Strokes` ([foundation libraries](../build-a-pen-windows-app/foundation/README.md)); both give the same points, and both pass CR1 to CR3. [From pen samples to a good stroke](pen-data-to-strokes.md) shows where the curve sits in the whole path.

* **Start and finish.** Stamp the first contact immediately. With points A, B, C and D in order, draw B to C when D arrives. Retain B, C and D for the next step. Use a one-sided tangent for a missing neighbor. A tap makes one mark and two positions make a line. Flush the pending segment on lift or a short pause (35 ms on the Mac). Cancel discards pending and live work. Keep the lookahead separate from the stabilizer's catch-up to the pen tip.
* **Tangents.** Estimate the derivative at each endpoint from the neighboring chord directions, weighted by their lengths. Limit each axis to prevent overshoot at a reversal. Handle repeated positions before dividing by length and retain stationary pressure changes. The Mac implementation uses a straight segment for an isolated jump longer than six screen pixels and four times both nonzero neighboring distances.
* **Subdivision.** Evaluate the cubic at equal parameter intervals. Use more intervals on bends and at high zoom. For a cubic over 0 to 1, the largest magnitude of its second derivative occurs at an endpoint. This gives a simple bound for the deviation from the short chords.

```text
chord = C - B
u = mB - chord
v = mC - chord
K = 2 * max(length(2*u + v), length(u + 2*v))
tolerance = 0.12 / max(1, zoom)
steps = clamp(ceil(sqrt(K / (8 * tolerance))), 1, 128)
for i = 1 through steps:
    t = i / steps
    point = B + t*chord + t*(1-t)*((1-t)*u - t*v)
    walk to point, using C exactly on the final step
```

The cap bounds work on extreme inputs. The error target can be exceeded at the cap. This tolerance controls the path approximation, independently of the brush's dab spacing. Keep pending state per stroke. A display refresh or the end of a packet batch is no reason to finish a segment.

## Checks for every platform

Run these with synthetic samples before the final pen session. [Swift test cases](https://github.com/TheSevenPens/codex-macpendemo-1/blob/5afd49f/stage-5a/CurveTests.swift) show the circle fixture, precision checks and stroke lifecycle.

| Check | Procedure and expected result |
| --- | --- |
| CR1 · Sparse circle | At 100% zoom, disable stabilization, taper, scatter and speed effects. Use an opaque 3 px Round brush at full pressure. Feed 17 positions at 10 ms intervals, `(130,130) + 100 × (cos(iπ/8), sin(iπ/8))` for i = 0…16. At each dab center measure `abs(distance(center, dab) - 100)`. Require peak error below 65% of the straight-chord midpoint error, `100 × (1 − cos(π/16)) ≈ 1.921 px`. Bypassing reconstruction should fail. |
| CR2 · Geometry | Check a straight line, uneven spacing, a reversal, coincident samples and an isolated jump. Require finite points, exact endpoints and no loop at the reversal. A curved segment should subdivide more finely at 8× zoom until capped. |
| CR3 · Delivery and lifecycle | Replay the same timed samples singly and in batches with identical pauses. Verify immediate contact, pressure changes at rest, a two-point line, pause, lift, cancel and Undo. Check the last segment for truncation or double painting. |
| CR4 · Vector parity from Stage 5A | Replay CR1 on equivalent pixel and vector layers. Compare pixels before and after saving, reopening and repainting the vector marks. Stretch a segment and check that paint stays continuous. |

**Mac result.** The 16-chord circle gave 0.185 px peak radial error at reconstructed dab centers against the 1.921 px analytical chord baseline. Raster and vector pixels matched through save and reopen. Seven also reported a visible improvement on the Cintiq. These measurements describe our painter. We did not benchmark Moko or Krita against this fixture.

**Final pen session.** Draw quick loops, circles and figure eights with a thin Round brush and stabilization off. Repeat on a vector layer. Check slow corners, fast turns and the last few millimeters on lift. Ask separately about pen lag. A geometric error measurement cannot establish how the stroke feels.
