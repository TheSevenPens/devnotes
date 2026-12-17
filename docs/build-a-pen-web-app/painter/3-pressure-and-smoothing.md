---
description: >-
  Process each pen sample before the brush sees it - a pressure curve with a
  dead zone and a cap, separate pressure and position smoothing (None, Basic or
  a pulled string, timed in milliseconds, set per
---

# 3. Pressure and smoothing

> **Read alongside this page:** [Live pen input](../6-live-input.md) and [Brush engine](../5-brush-engine.md) from Part 1, which this page builds on, [Pressure curves](../../processing-pen-data/pressure-curves/) for the curve shapes and [Editing a curve](../../processing-pen-data/pressure-curves/editing-a-curve.md) for the editor artists expect, and [Smoothing: what the artist feels](../../processing-pen-data/smoothing-what-the-artist-feels.md) for what smoothing is for, its words and its checks. This page builds what that chapter describes.

In Part 1 the brush drew what the pen sent: the position as it arrived, and the pressure through a fixed curve. Real painting apps let the artist shape both, because pens and hands are not perfect:

* An **EMR pen** (the kind in Wacom and most drawing tablets) needs a lot of force to reach full pressure, more than many people want to use. So artists bend the curve, or make full pressure come sooner.
* At very light pressure, pressure **wobbles**. Part of that is the hardware, and part is that no hand can hold about one gram of force steady. A line meant to be thin and even comes out beaded.
* Hands shake, and lines drawn slowly or at arm's length wander. Artists use **smoothing** (also called stabilizing) to steady them.

This page adds a small pipeline between the pen and the brush.

## The pipeline, and why its order matters

Each pen sample, in document pixels, goes through:

1. **Pressure smoothing** on the raw pressure.
2. **The pressure curve**, on the smoothed pressure.
3. **Position smoothing**, separately, with its own setting.
4. [**Freehand curve reconstruction**](../../processing-pen-data/curve-reconstruction.md) through the resulting positions, even with None selected. The path passes through each retained sample. Individual dabs fall at distance intervals along it.

Then the brush draws the result. Smoothing pressure **before** the curve matters when the curve has a dead zone (below). A light pen wobbling around the edge of the dead zone otherwise flickers in and out of ink; smoothed first, it gives a steady result.

Pressure and position are smoothed **separately, with separate settings**. Artists often want a steady line without sluggish pressure, or steady pressure without a lagging line. Krita ties the two together: its pressure smoothing is an option inside its position smoothing modes ("Smooth Pressure" in Weighted, "Stabilize Sensors" in Stabilizer), so steadier pressure costs position lag. Rebelle keeps them as two settings, and so does the reference.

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

More on curves, including other kinds (ranges, S-curves, points, Bezier), how real apps present them and a tested editor: [Pressure curves](../../processing-pen-data/pressure-curves/).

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
smoothed = smoothed + (sample - smoothed) * k      // k from 0 to 1
```

With `k` 1, the sample is used as it is: no smoothing. The smaller `k`, the more slowly the smoothed value follows, and the more the line trails the pen. The first sample of a stroke starts it.

**Per sample, or per millisecond.** The simplest EMA fixes `k` for every sample. Then the smoothing depends on how often the pen reports: at the same `k`, a pen sending 200 samples a second is smoothed over half the time of one sending 100, so the same setting feels different on another tablet. The reference fixes a **time** instead, `tau` (a time constant, in milliseconds), and works out `k` from the time since the last sample:

```js
k = 1 - Math.exp(-dt / tau)      // dt: milliseconds since the last sample
```

A sample 5 ms after the last one moves the line a little; one 10 ms after moves it about twice as far. So the same `tau` smooths the same way at any report rate. This is **Basic** smoothing, as [Smoothing: what the artist feels](../../processing-pen-data/smoothing-what-the-artist-feels.md#how-it-is-built) builds it, and its check SF4 tests it.

A time-based smoother needs good times. Two rules from that chapter:

* **Use when each sample arrived.** In the browser that is the event's `timeStamp` ([Values](../6-live-input.md#values)), which the input layer passes on as `t`, in microseconds from the stroke's first sample. In a [Stroke Corpus](../4-recordings.md) recording it is `arrived`; `at` is a packet counter on some tablets, not a time.
* **Spread bursts.** Samples often arrive in bursts that all carry the same time (Wintab delivers about eight at once). With `dt` 0, `k` is 0, and the smoother would stand still for the whole burst: a staircase. So each burst's samples are spread evenly over the time since the previous burst. The reference does this once per frame, on the samples queued since the last frame (`spreadBursts` in `pressure.js`). A burst at the very start of a stroke has no earlier time to spread over, and is left as it is.

### Three modes and one amount

What the artist sets, for each brush, uses the chapter's words ([The controls](../../processing-pen-data/smoothing-what-the-artist-feels.md#the-controls)): a mode, and an **Amount** from 0 to 100. The reference turns the amount into the mode's own number in one place (`tauMs` and `stringLength` in `pressure.js`), so the artist never sees a time constant or a length:

| Mode              | What it does                                                                                                                      | What the amount sets                                                                 |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| **None**          | The pen's own positions, untouched. A mode of its own, not Basic at 0, so the artist can see at a glance that nothing is smoothed | Nothing                                                                              |
| **Basic**         | The time-based EMA above                                                                                                          | `tau = 160 ms × (amount / 100) ^ 1.6`: amount 15 is 8 ms, 50 is 53 ms, 100 is 160 ms |
| **Pulled string** | The pen drags a weight on a string; the line is drawn where the weight goes                                                       | The string's length `L = 0.5 × amount` screen pixels: 0 to 50                        |

**Pressure smoothing** has two modes, None and Basic, and its own amount: the same EMA on the pressure value, with `tau = 120 ms × (amount / 100) ^ 1.6`.

**The pulled string, step by step.** The weight starts where the pen lands. For each new sample, measure the distance `d` from the weight to the pen:

1. If `d` is no more than `L`, the string is slack: nothing moves and nothing is drawn.
2. Otherwise the string is taut: move the weight towards the pen until it is exactly `L` behind it, and draw from the old weight to the new one. That point takes the smoothed pressure of the sample that pulled it.

Nothing is drawn until the string first goes taut; a tap that never pulls it still leaves a dot, from the catch-up (below). While drawing, the reference shows the string over the picture, on the overlay canvas: a line from the weight to the pen tip, and the circle of slack around the weight. [Stabilisers and symmetry](../painter-depth/10-stabilisers-and-symmetry.md) builds a fuller stabilizer on the same idea.

**Smooth in document pixels, measure the string on screen.** All smoothing works on document positions, after the view mapping, so panning during a stroke does not disturb it. The string's length is set in screen pixels, so it feels the same at every zoom: the reference divides `L` by the zoom when the stroke starts.

### Smoothing belongs to the brush

Both settings, position and pressure, belong to each brush, as its curve does ([Each brush keeps its own settings](4-brushes-and-tools.md#each-brush-keeps-its-own-settings)). The chapter explains why ([Smoothing belongs to the brush](../../processing-pen-data/smoothing-what-the-artist-feels.md#smoothing-belongs-to-the-brush)): smoothing is part of how a brush feels, and a brush for fast strokes needs less than one for slow lines. When a stroke starts, the app gives the pipeline that brush's curve and its two smoothing settings. The reference's defaults follow each brush's job:

| Brush    | Its job                                                   | Position smoothing | Pressure smoothing |
| -------- | --------------------------------------------------------- | ------------------ | ------------------ |
| Pencil   | Sketching and writing: fast corners must stay sharp (SF8) | Basic 15           | Basic 30           |
| Round    | Inking slow, careful lines: slow wobble must go (SF2)     | Basic 50           | Basic 30           |
| Airbrush | Broad, soft, quick strokes; the soft edge hides wobble    | Basic 10           | Basic 30           |
| Eraser   | Quick strokes, where lag only gets in the way             | Basic 10           | Basic 30           |

The chapter gives no default for pressure smoothing. Basic 30 (`tau` 17 ms) steadies light pressure near the dead zone and adds no position lag.

### Showing the lag

**Lag** is how far the drawn line trails the pen. The reference measures it on every sample, in screen pixels: the distance from the pen to where the line is being drawn (the smoothed position, or the weight). It keeps the stroke's average and largest, and the pen's speed over the last 45 ms, so uneven timestamps do not make the speed jump. The [reference painting app](../reference-app/) shows these in its status bar, and keeps the average and largest after the pen lifts, so the catch-up does not reset them before anyone can read them.

## The catch-up at the end of a stroke

Smoothing makes the line trail behind the pen. When the pen lifts, the smoothed line has not yet reached the last place the pen touched, and with strong smoothing the stroke ends visibly short.

The fix is a **catch-up**: when the pen lifts, draw the line straight on to where the pen last was. It is **always on, with no setting**, in every mode, as in Krita, Clip Studio Paint and Rebelle ([The end of the stroke](../../processing-pen-data/smoothing-what-the-artist-feels.md#the-end-of-the-stroke-always-catch-up)). Three details decide where it ends and how it looks:

* **"Where the pen last was" is the last sample with pressure above 0.** A sample with pressure 0 is not part of the stroke: the release sample, where the pen was after it lost contact ([Where a stroke ends](../6-live-input.md#where-a-stroke-ends)), and any sample reported touching with no pressure. The reference's pipeline ignores them, so they cannot pull the line into a stray tail. (A mouse reports no real pressure, so its contact samples count as full pressure.)
* **A sample the pen never sent cannot be recovered.** If the pen lifts between two reports, the line ends at the last report that arrived.
* **The pressure along the catch-up** is the smoothed pressure at the moment the pen lifted.

The catch-up is one straight segment; the brush places dabs along it like any other. Check Q4 tests that a stroke drawn with a long pulled string still has ink at the last contact point, and SF7 that a fast stroke ends within 0.01 pixels of the last sample with pressure, however the pen lifts.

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

**Redraw only the end.** Redrawing the whole stroke at pen-up costs as much as drawing it did: a third of a second for a 4-second stroke at 300 pixels in the reference. Only the last _taper length_ of dabs change size. Clear the tiles those dabs drew into (page 2's tile bookkeeping), and stamp again every dab, from anywhere in the stroke, whose new extent reaches one of those tiles: the body of the stroke can pass through them too. Everywhere else the mask is already right. This only works for a brush that keeps the larger coverage where dabs overlap; the airbrush adds dab on dab, so a dab stamped twice would darken, and it redraws everything.

Check Q5 tests that the start and end are thinner than the middle, that a pressure of 0.01 still gives the minimum width, that a 200-pixel brush with a 150-pixel taper has no gaps at either end (while drawing and after), that the stroke reaches where the pen lifted, and that redrawing only the end gives exactly the pixels of redrawing it all, for a stroke whose end crosses back over its body.

## Checks

| Check | What it tests                                                                                                                                                                                        | Catches                                                                                                                            |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Q1    | The curve: 0 below `low`, 1 above `high`, straight at bend 0, bent up and down, never decreasing                                                                                                     | A dead zone or cap that does nothing; a curve that goes backwards                                                                  |
| Q2    | Pressure smoothing (Basic 50) cuts sample-to-sample wobble in a noisy low-pressure series by more than half; amount 0 changes nothing                                                                | Smoothing that ignores its amount                                                                                                  |
| Q3    | Position smoothing (Basic 50) steadies a jittery line; amount 0 changes nothing                                                                                                                      | The same, for position                                                                                                             |
| Q4    | With a long pulled string, the stroke still has ink at the last contact point                                                                                                                        | No catch-up                                                                                                                        |
| Q5    | Taper thins both ends, with no gaps even for a 200-pixel brush, and reaches where the pen lifted; light pressure never goes below the minimum width; redrawing only the end matches redrawing it all | No minimum width; taper that never applies; tapered ends spaced for the full width; an end redraw that misses the body crossing it |
| Q6    | Pressure inside the dead zone puts down no ink                                                                                                                                                       | A dead zone that still draws at the minimum width                                                                                  |

The smoothing chapter's own checks, **SF1 to SF8** ([Checks an app's code can run](../../processing-pen-data/smoothing-what-the-artist-feels.md#checks-an-apps-code-can-run)), run in the same self-test, with the chapter's tolerances:

| Check | What it tests in the reference                                                                                                                       |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| SF1   | A Stroke Corpus recording (kept in `reference-painter/strokes/`) drawn in None, Basic 0 and Pulled string 0 passes exactly through the pen's samples |
| SF2   | A slow diagonal with a 12 Hz wobble: Basic 50 keeps within 1.0 px of the straight line, and the wobble falls at every step of the amount             |
| SF3   | Basic's lag is speed × `tau` within 5% at 100, 400 and 1200 px/s; a taut string's lag is `L` within 0.5 px at every speed, at zoom 2                 |
| SF4   | A figure eight at 100 Hz, at 200 Hz, and in bursts of eight: the paths stay within 1.0 px                                                            |
| SF5   | Pressure smoothing alone moves no position, and cuts the pressure's variation by 30% or more                                                         |
| SF6   | Two brushes keep their own four smoothing values, and a stroke uses its brush's                                                                      |
| SF7   | The catch-up ends at the last sample with pressure above 0, for three ways of lifting                                                                |
| SF8   | A fast capital A's peak, at the Pencil's default: within 6 px                                                                                        |

**How SF3 measures lag.** Between two samples the pen moves on while the line waits for the next sample, so the gap grows and shrinks within each sample interval. For Basic, the reference measures the lag halfway between samples, which is its average over time. Measured just after each sample instead, it comes out about half a sample interval short: at Basic 20 and 200 samples a second, 19% under speed × `tau`. For the string, the length is what lies between the weight and the pen sample that pulled it, so its lag is measured at the samples.

`check-faults.mjs` puts back each fault in the chapter's _Fails when_ column (Basic at 0 still smoothing, a filter that counts samples instead of milliseconds, unspread bursts, a string in document pixels, a dropped last sample and others) and shows the check fails.

## Things that go wrong

* **Strokes end short of where the pen lifted** with smoothing on: no catch-up (Q4, SF7).
* **A thin stray tail past where the pen lifted:** the catch-up went to a sample with pressure 0 (SF7).
* **A thin line beads or flickers in and out.** Pressure wobble at light pressure, or the curve applied before pressure smoothing next to a dead zone.
* **Light strokes disappear,** or the dead zone draws anyway (Q5, Q6).
* **Smoothing feels different on another tablet.** The smoother counts samples instead of milliseconds (SF4).
* **Basic smoothing draws a staircase** on some tablets: bursts of samples with one time, not spread (SF4).
* **Smoothing that is never quite off.** None must be the pen's own positions, and amount 0 must give `k` 1 (SF1).
* **Smoothing done in view pixels.** Smooth in document pixels, after the view mapping, so panning the view during a stroke does not disturb it. Only the string's length is set in screen pixels, and turned into document pixels when the stroke starts.
