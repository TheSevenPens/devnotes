---
description: Process each pen sample before the brush sees it - a pressure curve with a dead zone and a cap, separate pressure and position smoothing, a catch-up so smoothed strokes still end where the pen lifted, and taper with a minimum width.
---

# 3. Pressure and smoothing

> **Read alongside this page:** [Live pen input](../6-live-input.md) and [Brush engine](../5-brush-engine.md) from Part 1, which this page builds on, and [Pressure curves](../../processing-pen-data/pressure-curves/README.md) for the curve shapes and [Editing a curve](../../processing-pen-data/pressure-curves/editing-a-curve.md) for the editor artists expect.

In Part 1 the brush drew what the pen sent: the position as it arrived, and the pressure through a fixed curve. Real painting apps let the artist shape both, because pens and hands are not perfect:

* An **EMR pen** (the kind in Wacom and most drawing tablets) needs a lot of force to reach full pressure, more than many people want to use. So artists bend the curve, or make full pressure come sooner.
* At very light pressure, pressure **wobbles**. Part of that is the hardware, and part is that no hand can hold about one gram of force steady. A line meant to be thin and even comes out beaded.
* Hands shake, and lines drawn slowly or at arm's length wander. Artists use **smoothing** (also called stabilizing) to steady them.

This page adds a small pipeline between the pen and the brush.

## The pipeline, and why its order matters

Each pen sample, in document pixels, goes through:

1. **Pressure smoothing** on the raw pressure.
2. **The pressure curve**, on the smoothed pressure.
3. **Position smoothing**, separately, with its own strength.

Then the brush draws the result. Smoothing pressure **before** the curve matters when the curve has a dead zone (below). A light pen wobbling around the edge of the dead zone otherwise flickers in and out of ink; smoothed first, it gives a steady result.

Pressure and position are smoothed **separately, with separate settings**. Artists often want a steady line without sluggish pressure, or steady pressure without a lagging line. Krita has both: its "Weighted" and "Stabilizer" smoothing modes each have a "Smooth Pressure" or "Stabilize Sensors" option.

## The pressure curve

A pressure curve maps the pen's pressure (input, 0 to 1) to the pressure the brush uses (output, 0 to 1). The reference's curve has three settings, matching the three controls an artist sees on a curve graph:

* **The lower-left point, moved right (`low`):** input below it gives 0. This is a **dead zone**: the pen has to press a little before anything happens, which stops light, accidental contact from leaving marks.
* **The upper-right point, moved left (`high`):** input above it gives 1, so full output comes sooner. This is for pens whose maximum force is very high.
* **The bend (`bend`, −1 to 1):** between the two points, the input is stretched to 0..1 and bent. 0 is a straight line; above 0 bends it upwards (softer: light pressure gives more); below 0 bends it down (firmer).

```js
function applyCurve(p, { low = 0, high = 1, bend = 0 }) {
  if (!(p > low)) return 0;            // the dead zone, and p = 0
  if (p >= high) return 1;
  const t = (p - low) / (high - low);
  return Math.pow(t, Math.pow(4, -bend));   // bend 1: t^0.25, bend -1: t^4
}
```

The endpoints move **left and right only**, and `low` stays below `high` (the editor keeps a small gap; if code sets them equal, the reference's `applyCurve` gives 0 at or below that point and 1 above it). Moving them up or down (output never reaching 0, or never reaching 1) is what the minimum width and the brush size are for.

**A curved pressure of 0 draws nothing.** Inside the dead zone there is no ink at all, not even a minimum-width line: that is what a dead zone is for. Check Q6 tests it.

### Editing the curve

More on curves, including other kinds (ranges, S-curves, points, Bezier), how real apps present them and a tested editor: [Pressure curves](../../processing-pen-data/pressure-curves/README.md).


How artists expect to edit a curve:

* **A square plot.** Input across, output up, both on the same scale, so a straight line runs at 45°. A wide, shallow plot makes every curve look flat.
* **Drag the endpoint nodes on the curve itself.** The lower node slides left and right along the bottom (the dead zone), the upper node along the top (where full output starts). Painting apps almost all work this way. Separate "dead zone" and "full at" sliders are a valid design, and useful for typing exact values, but they make the artist translate between a control and a point on the graph, so they should not be the main control.
* **Keep the nodes in order.** Dragging one past the other stops it a small gap away (1% in the reference), so `low` is always less than `high` and the curve is always defined. Make each node easy to grab, capture the pointer while dragging (and catch the error script-made test events cause), and make sure dragging in the editor never paints on the canvas.
* **One control for the bend,** a slider, and a **Reset** that puts this curve back to a straight line.
* **Each brush keeps its own curve,** including the eraser. Switching brushes brings back that brush's curve, both on screen and in what the brush paints. Curve changes are preferences, not edits to the picture: they are not undone by Undo.
* **Mark the latest pressure on the curve,** a dot at (input, output), so the artist sees where their light strokes actually land while tuning.

A **live graph of pressure over time** (raw, smoothed and curved, side by side) is a diagnostic, not a painting control. It belongs in a tester page like the one Part 1 builds, not in a painting app, where it only takes space from the canvas. If you do draw one, plot recent **samples**, not the clock: a still pen sends nothing ([A still pen sends nothing](../6-live-input.md#a-still-pen-sends-nothing)), and a clock-driven graph scrolls the stroke away while it is being looked at.

The reference's editor is checked by T6 ([Brushes and tools](4-brushes-and-tools.md#checks)): the plot is square within one device pixel at every display scale, the nodes move and stay in order, and dragging leaves no ink and no undo step.

## Smoothing: the exponential moving average

The basic smoother is the **exponential moving average** (EMA). It keeps one smoothed value and, for each new sample, moves it part of the way towards the sample:

```js
smoothed = smoothed + (sample - smoothed) * (1 - strength)
```

Strength 0 means no smoothing; strength near 1 means the smoothed value moves slowly. The first sample of a stroke starts it.

**It is applied per sample, not per millisecond.** At the same strength, a pen sending 200 samples a second is smoothed over less time than one sending 100. The alternative is a time-based smoother (strength as a time constant), which behaves the same at any report rate but makes the result depend on timestamps, and timestamps are uneven (see [The slow second point](../4-recordings.md)). This page's reference smooths per sample, so its results depend only on the samples. [Smoothing: what the artist feels](../../processing-pen-data/smoothing-what-the-artist-feels.md#how-it-is-built) recommends the time-based smoother instead, so that the same amount smooths the same way on every tablet. It gives the rules for uneven and bursty timestamps that make that work, and its check SF4 tests it. Both agents in the smoothing pilot chose the time-based smoother on their own.

The reference smooths pressure and position with separate EMAs. Krita's smoothing modes are more elaborate (weighted by distance, or a "stabilizer" that averages the last samples, with a dead zone around the cursor); the EMA is the starting point, and the rest of this page applies to all of them.

## The catch-up at the end of a stroke

Smoothing makes the line trail behind the pen. When the pen lifts, the smoothed line has not yet reached the last place the pen touched, and with strong smoothing the stroke ends visibly short.

The fix is a **catch-up**: when the pen lifts, add points along a straight line from where the smoothed line is to the **last contact sample** (not the release sample, which is where the pen was after it lost contact; see [Where a stroke ends](../6-live-input.md#where-a-stroke-ends)). The pressure for these points stays at the smoothed value. Krita has the same thing ("Finish line" in its stabilizer, "Stroke ending" in weighted smoothing), and its manual notes that the catch-up is always a straight line. Check Q4 tests that a stroke drawn with strength 0.85 still has ink at the last contact point.

## Taper and minimum width

**Taper** narrows the stroke at its ends, the way a brush lifts off paper. **Minimum width** keeps very light strokes from vanishing. Together:

```
diameter = max(minWidth, size × curvedPressure × taper)     (but 0 if curvedPressure is 0)
taper    = smooth step from 0 to 1 over the taper length, from the start
           (and, if tapering the end, from the end too)
```

**The start can be tapered while drawing,** because the distance from the start is known. **The end cannot,** because nobody knows where the end is until the pen lifts. The reference tapers the end by redrawing it when the pen lifts: it keeps every dab of the stroke (position, pressure, distance along the stroke), and stamps them again with the end tapered too. Because the stroke is still in its own mask (page 2) and has not been merged into the layer, this is exact. The artist sees the end of the line thin out when the pen lifts. Other ways exist, such as drawing the last part of the stroke late, which adds delay; choose and write it down.

**Space the dabs for the size they are drawn at, taper included.** Dabs are placed a fraction of the brush's width apart ([Layer 5](../5-brush-engine.md)). A tapered end is much narrower than the brush, so dabs spaced for the full width stand apart like beads where the stroke thins: with a 32-pixel brush and spacing 0.15 they are 4.8 pixels apart, and at the tip each is under 2 pixels wide. Small brushes hide this; big ones show it. So:

* **While drawing**, take the spacing from the last dab's own diameter, start taper included.
* **When redrawing the end**, the recorded dabs were spaced for the full width. Wherever two neighbours are now further apart than the spacing for their new size, add dabs between them, interpolating position, pressure and distance along the stroke.
* **Reach the end.** Dabs are placed by distance, so the last one can fall up to one spacing short of where the pen lifted. Without a taper that gap is inside the dab; with one, the last dabs are tiny, so add one at the pen-up point.

**Redraw only the end.** Redrawing the whole stroke at pen-up costs as much as drawing it did: a third of a second for a 4-second stroke at 300 pixels in the reference. Only the last *taper length* of dabs change size. Clear the tiles those dabs drew into (page 2's tile bookkeeping), and stamp again every dab, from anywhere in the stroke, whose new extent reaches one of those tiles: the body of the stroke can pass through them too. Everywhere else the mask is already right. This only works for a brush that keeps the larger coverage where dabs overlap; the airbrush adds dab on dab, so a dab stamped twice would darken, and it redraws everything.

Check Q5 tests that the start and end are thinner than the middle, that a pressure of 0.01 still gives the minimum width, that a 200-pixel brush with a 150-pixel taper has no gaps at either end (while drawing and after), that the stroke reaches where the pen lifted, and that redrawing only the end gives exactly the pixels of redrawing it all, for a stroke whose end crosses back over its body.

## Checks

| Check | What it tests | Catches |
| --- | --- | --- |
| Q1 | The curve: 0 below `low`, 1 above `high`, straight at bend 0, bent up and down, never decreasing | A dead zone or cap that does nothing; a curve that goes backwards |
| Q2 | Pressure smoothing cuts sample-to-sample wobble in a noisy low-pressure series by more than half; strength 0 changes nothing | Smoothing that ignores its strength |
| Q3 | Position smoothing steadies a jittery line; strength 0 changes nothing | The same, for position |
| Q4 | With strong smoothing, the stroke still has ink at the last contact point | No catch-up |
| Q5 | Taper thins both ends, with no gaps even for a 200-pixel brush, and reaches where the pen lifted; light pressure never goes below the minimum width; redrawing only the end matches redrawing it all | No minimum width; taper that never applies; tapered ends spaced for the full width; an end redraw that misses the body crossing it |
| Q6 | Pressure inside the dead zone puts down no ink | A dead zone that still draws at the minimum width |

## Things that go wrong

* **Strokes end short of where the pen lifted** with smoothing on: no catch-up (Q4).
* **A thin line beads or flickers in and out.** Pressure wobble at light pressure, or the curve applied before pressure smoothing next to a dead zone.
* **Light strokes disappear,** or the dead zone draws anyway (Q5, Q6).
* **Smoothing feels different on another tablet.** Per-sample smoothing depends on the report rate. Expected with this design; a time-based smoother is the alternative.
* **Smoothing done in view pixels.** Smooth in document pixels, after the view mapping, so panning the view during a stroke does not disturb it. (An option to scale the strength with zoom, like Krita's "Scalable distance", is a separate choice.)
