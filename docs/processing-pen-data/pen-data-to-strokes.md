---
description: >-
  The whole path from pen reports to dabs on the canvas, in order, as the Mac
  painter does it - every report read, bursts timed, pressure smoothed and
  curved, position smoothed, the curve reconstructed
---

# From pen samples to a good stroke

Seven tested the Mac painter on a Cintiq 24 with three Wacom pens and said it was the first of our painters where fast and slow strokes both looked right. That painter was built on the Mac in December 2026 ([codex-macpendemo-1](https://github.com/TheSevenPens/codex-macpendemo-1), devnotes #151). Most of it follows pages this guide already had. A few steps were new, and they made the difference. This page puts the whole path in one place, in the order the data flows, and says which steps matter most.

**What made the difference.** The Mac painter uses the same smoothing as the web reference painter, with the same defaults: Basic 50 for the inking brush, pressure smoothing Basic 30. Three things were new:

1. **It reads every report.** With AppKit's event merging on, the Cintiq delivered 58 events a second. With merging off, it delivered 116 to 210, depending on the pen.
2. **It draws a curve between reports.** Before, it walked straight from one report to the next, and a fast circle had flat sides. The curve runs even with smoothing off. See [Freehand curve reconstruction](curve-reconstruction.md).
3. **It spaces ink dabs to the brush's size.** At a fixed fraction of the diameter, a big brush's edge beads. Spacing by `√(0.2 × diameter)` keeps every edge equally smooth.

The rest of the path matters too. Get any of it wrong and the stroke shows it.

## The path, in order

```
  pen reports ─▶ 1 read every one ─▶ 2 time them ─▶ 3 map to the document
              ─▶ 4 keep contacts ─▶ 5 pressure: smooth, then curve
              ─▶ 6 position: smooth ─▶ 7 curve between points
              ─▶ 8 space dabs by distance ─▶ 9 size each dab ─▶ 10 stamp it
  pen lifts   ─▶ 11 catch up, finish the curve, taper the end
```

Steps 5 and 6 are [the sample pipeline](../build-a-pen-web-app/painter/3-pressure-and-smoothing.md). Step 7 is the curve. Steps 8 to 11 are [the brush](../build-a-pen-web-app/5-brush-engine.md). Keep them as separate pieces with these boundaries. The checks below test each piece on its own, and a fault in one is easy to find.

### 1. Read every report

A painting app needs every position the pen reports, not one per screen refresh.

* **Mac:** set `NSEvent.isMouseCoalescingEnabled = false` while drawing. Pen drags arrive as mouse events with the tablet subtype, and every scored sample in the Mac probe arrived that way. Handle `tabletPoint` events too, and proximity events for the eraser end.
* **Web:** read `getCoalescedEvents()` on each `pointermove` ([Live input](../build-a-pen-web-app/6-live-input.md)).
* **Windows:** Wintab delivers packets. Pointer input delivers a history with each message ([Pen input on Windows](../pen-input-on-windows/)).

**Measured on the Mac** (macOS 27.2.1, Cintiq 24, [probe results](https://github.com/TheSevenPens/codex-macpendemo-1/blob/dc4dba8/probe/results/comparison.md)):

| Pen       | Merging on     | Merging off     |
| --------- | -------------- | --------------- |
| Art Pen   | 58.06 events/s | 116.38 events/s |
| Pro Pen 2 | 58.69 events/s | 170.50 events/s |
| Pro Pen 3 | 59.00 events/s | 210.28 events/s |

Don't put a fixed limit on samples per frame. In one round, the most common batch per frame was two reports for the Art Pen and four for the Pro Pen 3.

Reading every report matters even more once the curve is on. The curve draws a segment only when the report after it arrives, so it adds one report's delay. That is 5 to 9 ms at the rates above, and 17 ms if only one report arrives per frame.

### 2. Time them

Give each report the time it arrived, in milliseconds. Reports often arrive in bursts with the same time. If they all keep that time, time-based smoothing sees `dt = 0` and freezes for the whole burst. Spread each burst evenly over the time since the previous burst (`spreadBursts` in [pressure.js](../build-a-pen-web-app/reference-painter/src/pressure.js), and the same function in the Mac's [Input.swift](https://github.com/TheSevenPens/codex-macpendemo-1/blob/dc4dba8/shared/Input.swift)). The last report of a burst keeps its own time, so nothing drifts.

### 3. Map to the document

Turn each position into document pixels through the view: pan, zoom, rotation and mirroring. Keep the fractions, because positions are fractional on every platform we've measured. On the Mac, use a flipped view so y points down, and multiply by the backing scale yourself: in a flipped view, `convertToBacking` gave a negative y. See [the view](../build-a-pen-web-app/painter/1-view.md).

### 4. Keep only contacts

A report with pressure 0 is not part of the stroke. This includes the position some pens report as they lift, and it would pull a stray tail. A mouse has no pressure, so draw it at full pressure (1). The web reports 0.5 for any mouse button, and that doesn't mean "half".

### 5. Pressure: smooth it, then curve it

Smooth the raw pressure first, with time-based Basic smoothing. Then apply the [pressure curve](pressure-curves/): low (dead zone), high (saturation) and bend. In this order, a pen that wobbles around the dead zone gives steady ink instead of flickering on and off.

```
k = 1 − exp(−dt / τ)        τ = 120 ms × (amount / 100)^1.6
pressure = pressure + (raw − pressure) × k
curved = 0                              if pressure ≤ low
       = 1                              if pressure ≥ high
       = ((pressure − low)/(high − low))^(4^−bend)   otherwise
```

Each brush keeps its own curve and its own smoothing. The Mac painter and the web painter both default to pressure smoothing Basic 30, which is τ ≈ 17 ms. It steadies light pressure without adding any position lag.

**Measured on the Mac:** the Cintiq's pressure ranged from 0.27 to 1 in the session, with steps of about 1/255. See [Pressure quantization](pressure-quantization.md) for what coarse steps do.

### 6. Position: smooth it

Use None, Basic or Pulled string, with one Amount from 0 to 100 ([Smoothing: what the artist feels](smoothing-what-the-artist-feels.md)). Basic uses the same formula as pressure smoothing, with τ = 160 ms at amount 100. Pulled string keeps the line L = 0.5 × amount screen pixels behind the pen, and nothing moves while the string is slack.

The Mac painter's last UI change merged the stabilizer and the smoothing controls into one: a mode and an Amount under a **Position** heading, and the same under **Pressure**. A separate document-wide "string" stabilizer had duplicated Pulled string, and it was removed.

### 7. Draw a curve between the points

This is the step most painters leave out. [Freehand curve reconstruction](curve-reconstruction.md) has the method and its checks. In short:

* Fit a cubic Hermite segment from B to C once D arrives. Each end's slope comes from the neighbouring chords, weighted by length and limited per axis so a reversal never overshoots.
* Cut the segment into enough straight pieces to stay within 0.12 screen pixels of the curve, more at high zoom, at most 128.
* Draw the first contact at once. Draw the waiting segment after a 35 ms pause, at once after a 100 ms gap, and on lift.
* Give the points in between interpolated pressure, tilt and time. Take the short way around for angles. Mark these points as synthetic, because they are not reports. Speed, lag and sample counts must ignore them.
* Keep a single jump that is far longer than both of its neighbours straight. It is a tracking glitch, not a curve.

**Measured:** on a 16-chord circle of radius 100 px, the dab centres strayed 0.185 px with the curve and 1.921 px without it, in both the Mac painter and the web reference painter (CR1).

### 8. Space dabs by distance

Walk the path and put a dab every _interval_ pixels. Carry the leftover distance from one piece to the next, across reports and frames, so the same path gives the same dabs however it was cut up ([Layer 5](../build-a-pen-web-app/5-brush-engine.md#dabs-spaced-by-distance)). Take the interval from the size of the last dab, so a stroke that thins keeps its dabs joined.

**Ink spacing.** Overlapping discs of diameter `d`, spaced `s` apart, leave scallops along the edge about `s² / (4d)` deep. At a fixed fraction of `d`, that depth grows with the brush. For a hard round brush, the Mac painter uses:

```
interval = max(0.35, min(0.06 × d, √(0.2 × d)))
```

Above about 56 px, `√(0.2d)` holds the scallop at 0.05 px for every size. Below that, 6% of `d` is closer still. Measured in the web reference painter on a 300 px line, the edge varied by 0.050 px with ink spacing (130 dabs) and by 0.701 px at a fixed 10% (34 dabs) (PS1). Ink spacing stamps more dabs on big brushes, so the stamp has to be cheap (step 10). Textured, scattered and spray brushes keep their own spacing, because their gaps are the look. On the Mac, setting Spacing by hand turns automatic ink spacing off. [Krita's auto spacing](../build-a-pen-web-app/5-brush-engine.md) uses the same square-root rule with `k = 0.8`, which is a 0.16 px scallop.

**Pressing harder without moving the pen** grows the dot. When a report has the same position and more pressure, stamp a dab there. With less pressure, do nothing, because the bigger dab already covers it (PS2).

### 9. Size each dab

```
d = size × curved pressure            (or size × the Size dynamic's output)
d = max(minimum, d)                   when d > 0; 0 means no dab
taper: t = clamp(min(along, total − along) / taper, 0, 1)
       d = max(minimum, max(min(1, d), d × t²(3 − 2t)))
```

* **Dynamics.** Each setting that can vary (size, opacity, flow, angle, scatter) is driven by one _sensor_: pressure, tilt, bearing, twist, speed or random. Each sensor has its own low, high and bend, using the same curve as pressure. On the Mac, each characteristic in Brush Settings has a small popup that shows the sensor pointing at it, with the thresholds editable on the curve. Measure speed from real reports only, in screen pixels per second, with a 25 ms time constant.
* **Watch for zero width.** A preset that drives Size from twist draws nothing when the pen reports no rotation, and most pens don't. The Mac painter warns: "Twist gave zero width. Size DYN → Pressure." Check every sensor a preset uses for a value the pen may never send.
* **Taper** uses smoothstep, never goes below one pixel, and never goes below the minimum. The end can only be tapered once the pen lifts (step 11).

### 10. Stamp it

Stamp coverage into the stroke's own mask, keeping the larger value. Composite the mask into the layer at the stroke's opacity. Coverage at distance `r` from the centre of a round dab of radius `R` is `clamp((R − r) / aa + 0.5)`, with an anti-aliasing width `aa` of 0, 0.5, 1 or 2 pixels. For opaque round dabs, fill each row's fully covered middle in one operation, and compute coverage only on the soft fringe at each end of the row. The Mac painter does this. The web reference painter also visits only the pixels the circle can reach, and remembers, for each row, a span the stroke has already covered, so a new dab fills only what is new. With ink spacing, a 500 px brush's dabs overlap by 98%. In the web painter, a 3,000 px stroke with a 500 px Round took 41 ms of stamping at a fixed 10% before these changes (79 dabs), and 43 ms with ink spacing after them (392 dabs). Check that the fast path gives exactly the pixel-by-pixel result at every anti-aliasing width (PS4). Small dabs need [exact-area coverage](../build-a-pen-web-app/5-brush-engine.md) or thin lines flicker as they move.

### 11. The lift

1. **Catch up.** Smoothing trails the pen. Draw on to the last report with pressure, through the curve.
2. **Finish the curve.** Draw the waiting segment with a one-sided slope.
3. **Taper the end** if the brush asks for it. Clear only the tiles the last `taper` pixels touched, and stamp again only the dabs that reach those tiles. Redrawing the whole stroke made the lift of a long 300 px stroke take a third of a second.
4. **Commit what is on screen.** The Mac painter reuses the live stroke's tiles on lift instead of recompositing them. Its lift took about 1.2 ms on a 4,000-sample stroke.

A cancel (the pen leaves proximity mid-stroke, or Escape) discards the stroke, the pending curve and the live tiles.

## Everything uses the same path

Run live drawing, the committed stroke, `--replay` of a recording, the benchmark and vector capture through this one path. A difference between the live line and the result after lift, saving or replay means two paths have drifted apart. On a vector layer, capture the reconstructed path and its dabs (step 7 onward). When an edit stretches a segment, space its dabs again along the new curve and keep the original dabs on segments the edit didn't touch ([Freehand curve reconstruction, CR4](curve-reconstruction.md#checks-for-every-platform)).

## The reference code

| Step    | Web reference painter                                                                                                                                 | Mac painter (commit dc4dba8)                                                                               |
| ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| 1, 3, 4 | [app.js](../build-a-pen-web-app/reference-painter/src/app.js), [view.js](../build-a-pen-web-app/reference-painter/src/view.js)                        | `stage-2a/Canvas.swift` (`input`, `route`), `stage-2a/main.swift` (merging off)                            |
| 2, 5, 6 | [pressure.js](../build-a-pen-web-app/reference-painter/src/pressure.js) (`spreadBursts`, `SamplePipeline`)                                            | `shared/Input.swift` (`spreadBursts`), `shared/Painter.swift` (`PaintStroke.receive`)                      |
| 7       | [curve.js](../build-a-pen-web-app/reference-painter/src/curve.js) (`StrokeCurve`, `CurveFeeder`)                                                      | `shared/StrokeCurve.swift`                                                                                 |
| 8, 9    | [brushes.js](../build-a-pen-web-app/reference-painter/src/brushes.js) (`dabInterval`, `BrushEngine.add`, `diameter`)                                  | `shared/vectors/Spacing.swift` (`dabInterval`), `shared/Painter.swift` (`append`), `shared/Dynamics.swift` |
| 10      | [brushes.js](../build-a-pen-web-app/reference-painter/src/brushes.js) (`stampRound`)                                                                  | `shared/Painter.swift` (`stamp`)                                                                           |
| 11      | [app.js](../build-a-pen-web-app/reference-painter/src/app.js) (pen up), [brushes.js](../build-a-pen-web-app/reference-painter/src/brushes.js) (`end`) | `shared/Painter.swift` (`finish`, `commit`)                                                                |

In the web painter, `#draw` hands each point from the pipeline to the curve, and `#paint` hands the curve's points to the brush. Each frame also calls `curve.idle()` for the 35 ms pause. In C#, the Windows foundation has the same pieces in `Pen.Strokes` (`StrokeCurve`, `CurveFeeder`, `InkSpacing`), with the same checks.

## Checks

Every piece has checks that run without a pen. The web painter runs them in its self-test (`node run-selftest.mjs`), and `check-faults.mjs` puts each fault back to show its check fails.

| Check      | What it proves                                                                                                                                                             | The fault it catches                                                           |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| SF1 to SF8 | Smoothing: off means off, lag is speed × τ, the stroke reaches the pen on lift, the same at 100 and 200 Hz and in bursts ([Smoothing](smoothing-what-the-artist-feels.md)) | Smoothing per event instead of per time, a missing catch-up, bursts not spread |
| CR1 to CR3 | The curve: a sparse circle stays round, geometry edge cases, pause and lift ([Freehand curve reconstruction](curve-reconstruction.md))                                     | Straight chords, overshoot at a reversal, a segment drawn twice or never       |
| PS1        | A 300 px round line's edge varies by under 0.25 px; a fixed 10% spacing fails                                                                                              | Ink spacing ignored                                                            |
| PS2        | Pressing harder in place grows the dot; easing off adds nothing                                                                                                            | Pressure at rest ignored                                                       |
| PS4        | A round dab's fast middle fill matches the pixel-by-pixel result exactly, at all four anti-aliasing widths                                                                 | A fast path one pixel off at the boundary                                      |
| PS3        | Through the whole app, with pen events: halfway between the samples of a 16-chord circle, the ink is within 1.25 px of the circle (measured 0.14 px)                       | The app skipping the curve, even if the curve's own tests pass                 |

## How to judge it with a pen

Synthetic checks prove the geometry. Only a person with a pen can say whether a stroke feels right. On the pen display, with a thin Round brush:

1. Smoothing None. Draw quick loops, circles and figure eights. They should be round, with no flat sides.
2. Draw slow wobbly lines and sharp corners. Corners should stay sharp, and slow lines should look like your hand.
3. Press harder and lighter in place. The dot should grow, and lighter pressure shouldn't shrink it.
4. Draw with a 300 px Round. The edge should be smooth, not beaded.
5. Lift quickly at the end of a fast stroke. The line should reach where the pen left, with no hook and no gap.
6. Repeat on a vector layer, then save, reopen and stretch a stroke.
7. Ask separately about lag. A geometric measurement can't tell you how the stroke feels.
