---
description: Layer 5. Turning pen samples into dabs, spaced by distance, tested only with recordings and synthetic strokes.
---

# Layer 5: Brush engine

**Code:** [reference/src/brush.js](reference/src/brush.js)

The brush engine takes samples (position, pressure) and produces paint. At this layer it is driven only by layer 4: `playStroke(samples)` draws a whole recording with no clock and no DOM. Nothing here knows about pointer events.

## Where dabs go: four approaches

The pen reports positions; the engine decides where to stamp dabs. There are four common answers, and each fixes a problem with the one before. The reference implements all four (`placement` and `airbrushRateHz` options) so they can be compared with the same recording.

| Approach | How it works | Problem it has | Check |
| --- | --- | --- | --- |
| **1. A dab on every sample** (`placement: 'every-sample'`) | Stamp at each reported position | A pen held still keeps reporting the same position, so dabs pile up there; with build-up (flow) the spot darkens the longer the pen rests. Fast moves leave gaps between samples. Output depends on the event rate | B7 |
| **2. A dab on every new position** (`'new-position'`) | Skip a sample at the same position as the last dab | Fixes the pile-up on a still pen. Still leaves gaps on fast moves: at 20 px between samples, dabs are 20 px apart | B7 |
| **3. Dabs spaced by distance** (`'distance'`, the default) | Walk along the path and stamp every `spacing × diameter`, interpolating position and pressure between samples, carrying the leftover distance into the next segment | Neither problem: holding still adds nothing, fast moves are filled in, and the result does not depend on how input was split into events. This is what Krita does by default | B1, B2, B7 |
| **4. Dabs spaced by time** (`airbrushRateHz`, added to 3) | Also stamp at a fixed rate, by the samples' timestamps, at the position interpolated for that moment, even when the pen is still | Not a problem but a different tool: an airbrush. Holding still builds paint up on purpose, so it only makes sense with flow (below). Krita offers it as an "airbrush" option | B10 |

The rest of this page describes approach 3, which the reference uses unless told otherwise.

## The path between reports

The introductory reference demonstrates spacing on straight segments. In the painter, [reconstruct the freehand curve](../processing-pen-data/curve-reconstruction.md) before walking it by distance, even at zero stabilization. Spacing invariance applies when splitting the same path. Changing the samples used to infer a curve can change the path itself.

## Dabs, spaced by distance

The engine stamps round dabs along the path. The distance between dabs is a fraction of the dab diameter (`spacing`, 0.15 by default), with a floor of half a pixel so tiny dabs cannot stall it.

**The spacing comes from the last dab, not the new sample.** The distance to the next dab is `spacing × diameter`, using the diameter of the dab just placed (from the pressure at that dab), not of the sample just received. Using the new sample's pressure makes the spacing jump whenever pressure changes quickly, and B1 and B3 fail.

The distance left over at the end of one input segment is **carried into the next**. That gives the property worth having: where the dabs land does not depend on how the input was split into events. One 100-pixel segment and a hundred 1-pixel segments put dabs in the same places. [Rendering options for paint apps](../rendering-for-pen-apps.md) explains this property, called segmentation invariance, and how Krita implements it.

Drawing one line per event instead gives sparse, angular ink when the pen moves fast, and a stroke that looks different depending on the event rate.

### Auto spacing

A fixed fraction is wrong at both ends of the size range. A 2 px dab at 15% is stamped every 0.3 px (every half pixel, with the floor): hundreds of dabs to draw a short line that would look the same with far fewer. A 400 px soft dab at 15% is stamped every 60 px, so only six or seven dabs cover any point, and on a soft brush the overlaps can show as a faint ripple along the edge.

Krita's **auto spacing** spaces dabs by the square root of the diameter instead: `k × √diameter` pixels (`calcAutoSpacing` in `kis_paintop_utils.h`; below 1 px, `k × diameter`). Its fallback brush uses k = 0.8, and so does the reference (`spacing: 'auto'`, `autoSpacingK`). Dabs per 100 px of stroke:

| Diameter | Fixed 15% | Auto, k = 0.8 |
| --- | --- | --- |
| 2 px | 200 (the half-pixel floor) | 88 |
| 4 px | 167 | 63 |
| 12 px | 56 | 36 |
| 40 px | 17 | 20 |
| 100 px | 7 | 13 |
| 400 px | 2 | 6 |

The two cross at about 28 px. Below that, auto spacing stamps fewer dabs, and small brushes get cheaper. Above it, auto spacing stamps more, so big brushes get smoother and more expensive: measure PF8 with it on ([Performance](performance.md#big-brushes-the-worst-case-is-the-largest-size)). Auto spacing changes how far apart the dabs are, nothing else: the spacing still comes from the last dab, and B1 and B2 still hold. B12 checks it.

## Pressure

Diameter is `size × (minSizeFraction + (1 − minSizeFraction) × curve(pressure))`. Pressure is interpolated linearly between samples, so dabs between two samples get in-between sizes. `minSizeFraction` (0.1) keeps a stroke visible at very light pressure. `curve` maps pressure through a response curve; the reference offers linear, soft (`p^0.6`) and firm (`p^1.8`).

Replaying the same recording through each curve is how to see what a pressure curve does to a real stroke, without a person drawing it three times.

## Elliptical dabs: tilt and rotation brushes

**First decide whether a brush should use tilt or rotation at all.** Each one adds degrees of freedom the artist has to control: tilt adds how far the pen leans (altitude) and which way (azimuth), and rotation adds the turn of the barrel. Holding those steady, or changing them on purpose, is hard, and it makes width harder to control. Many artists whose pens support tilt (almost every pen on an EMR drawing tablet does) turn tilt off in their brush settings for that reason. Whether tilt helps depends on the brush and the person's drawing style, so a painting app should make it a setting for each brush rather than always on or always off. Rotation is the same kind of choice, and rarer: at the time of writing (December 2026) the only pen in production that reports barrel rotation is the Wacom Art Pen 2. How much of this an app needs depends on what it is for. A note-taking app gains from pressure, which makes handwriting more expressive, but would never use barrel rotation. Leaving tilt and rotation out entirely, as Kleki does, is a valid decision for a simple app; the point is to make it.

The reference only stamps round dabs. A brush that shows tilt or barrel rotation stamps ellipses, and that raises three things a round brush never meets.

* **Which angle turns the ellipse.** For a tilt brush, use `azimuthAngle`: in radians, 0 pointing right (+X) and increasing clockwise, so π/2 points down (+Y). That is the same direction as canvas 2D `rotate()`, so it can be used directly. How far the pen leans comes from `altitudeAngle`: π/2 upright, 0 flat. For a rotation brush, use `twist`, which is in **degrees** (0 to 359): convert it, and do not mix in tilt. The units and directions are in [Layer 0](0-is-pen-data-arriving.md#what-the-browser-sends-the-basics).
* **Spacing.** Spacing a round dab by its diameter works in every direction. An ellipse is wide one way and narrow the other, so spacing it by its long axis leaves gaps whenever the stroke runs across the long axis: the stroke breaks into separate ovals. The safe rule is to space by the **short axis**. The exact rule is the ellipse's width along the direction of travel, which gives fewer dabs when the stroke runs along the long axis.
* **Smooth edges.** The round-dab rule measures distance from the centre. For an ellipse, the obvious formula, `1 − (u²/rx² + v²/ry²)` in the ellipse's own rotated coordinates `u` and `v`, gives edges that are sharp across the short axis and smeared along the long one. Divide the implicit function by the length of its gradient instead, which approximates distance from the edge and gives a one-pixel soft edge all the way round:

  ```js
  const f = (u * u) / (rx * rx) + (v * v) / (ry * ry) - 1;          // < 0 inside
  const g = Math.hypot((2 * u) / (rx * rx), (2 * v) / (ry * ry));   // gradient length
  const coverage = Math.min(1, Math.max(0, 0.5 - f / g));
  ```
  At the centre `g` is 0; treat that pixel as fully covered.
* **Interpolating the angle between samples.** Angles wrap around. Going from 350° to 10° is a 20° turn, but averaging the numbers sweeps 340° the long way round. Interpolate along the shorter arc. On Windows Chromium before 157, `twist` also jumps from 179 to 0 ([the twist bug](6-live-input.md#known-chromium-bug-twist-on-windows-before-157)).

## Small dabs: coverage by area

A round dab's edge coverage here is a 1-pixel ramp: `clamp(r + 0.5 − distance)`, measured from the pixel's centre. For a big dab that is very close to the true share of each pixel the disc covers. For a small one it is not. A 1 px dab centred on a pixel covers that pixel fully, while the true area is π/4, about 0.785. As the dab moves by a fraction of a pixel, the ramp's total ink swings between about 1.0 and 1.15. A thin stroke is a row of such dabs, so its weight wavers along its length, and it shimmers when it is drawn slowly.

Moko draws round dabs below about 12 px with the **exact area** of the disc inside each pixel (`roundPixelArea` in its WGSL), an integral with a closed form, and blends into its texture path between 12 and 16 px. The reference does the same (`pixelArea` in `surface.js`, blended into the ramp between `SMALL_DAB.from` and `.to`). The ink a dab puts down is then exactly πr² wherever it lands (B13):

| Diameter | True area | Ramp, at four sub-pixel offsets |
| --- | --- | --- |
| 1 px | 0.785 | 1.000 to 1.147 |
| 2 px | 3.142 | 3.231 to 3.504 |
| 6 px | 28.27 | 28.40 to 28.66 |

The cost is a few `atan2` calls for each edge pixel of a small dab, which is nothing next to the dab's own work. It is the same idea as Part 2's [anti-aliasing](painter/4-brushes-and-tools.md#anti-aliasing) at Medium, done exactly.

## Time is not used, except by the airbrush

With the airbrush off (the default), the engine ignores `timeUs`. Spacing is by distance; pressure is interpolated by distance. This makes it immune to the slow second point and to uneven event timing (B4).

The airbrush is the deliberate exception: it uses sample timestamps, not the wall clock, so a recording replays the same way every time. Its dabs do not reset the distance spacing. Note what it does with the slow second sample: a 30 ms gap after pen-down at 100 Hz adds three dabs at the start of the stroke, which is correct for an airbrush (the pen was there for 30 ms) and would be a blob for anything else. Anything else that uses time (velocity-based width, a smoothing filter with a time constant) should be checked against recordings with uneven timing before it is trusted.

**Live input needs a second clock.** A replay has a timestamp for every moment the pen was there, so the samples alone drive the airbrush, and playback speed cannot change the result (B10). A live pen that holds still sends **no samples at all** ([A still pen sends nothing](6-live-input.md#a-still-pen-sends-nothing)), so an airbrush driven only by samples stops building up the moment the pen stops moving. Live, the spray also has to advance between samples, on each animation frame, at the last known position and pressure, with a limit on how much it catches up after a stall. Count each moment once: when a new sample arrives, the frame clock and the sample must not both add dabs for the same interval. Part 2 does this: [The airbrush needs a clock](painter/4-brushes-and-tools.md#the-airbrush-needs-a-clock), checked by T1. An app can pass B10 and fail T1 (it replays correctly but stops spraying live), or the reverse; test both, and check that spraying stops on release and on cancel.

## Opacity, flow and build-up

Dabs overlap heavily. With spacing at 15% of the diameter, a point on the stroke's centre line is under six or seven dabs; at 10%, about ten. What happens where they overlap is a choice, and it decides what "opacity" means:

* **Do nothing special: every dab is painted over the last (flow).** Each dab adds its alpha on top: two at 50% give 75%, three give 87.5%. A stroke at 30% comes out nearly opaque in the middle: under *n* dabs the centre reaches 1 − 0.7ⁿ, so about 0.92 at the default 15% spacing and 0.97 at 10% (B8 uses 10%), and denser stroke parts come out darker than sparse ones, so the result depends on dab spacing and on how many samples land close together. Painting programs call this **flow**, and use it on purpose for build-up and airbrush effects (`blend: 'flow'`).
* **Paint the stroke into its own buffer, keeping the maximum, and apply opacity once (stroke opacity).** Each pixel of the stroke layer keeps the highest alpha any dab gave it, and the whole stroke is composited onto the paint at its opacity when it is drawn. A stroke at 30% is 30% everywhere, and a stroke that crosses itself does not darken. Separate strokes still build up on each other, as paint does. This is the reference's default (`blend: 'stroke'`), using the stroke layer from [Layers](2-layers.md#the-stroke-layer-and-opacity).

**When pressure controls opacity** (`opacityFromPressure`), each dab's alpha comes from the pressure curve at that point:

* With flow, a light section still darkens wherever dabs are dense, so pressure loses much of its meaning: 0.2 pressure can render close to opaque.
* With stroke opacity, each pixel shows the heaviest pressure that touched it within the stroke. A light stroke crossing itself stays light (B9 measures 0.2); where a heavy part overlaps a light part, the heavy one wins, which is what artists usually expect. A second stroke over the first builds up (0.2 then 0.2 gives 0.36).

**A third model: approach a ceiling (wash).** Krita calls it *Wash* painting mode and computes it with its *alpha darken* blend; Moko does the same on the GPU with a second buffer, its opacity envelope ([Moko's brush engine](../misc/moko-brush-engine.md)). Each dab moves the stroke's alpha toward that dab's own alpha, its **ceiling**, by `coverage × flow`, and never past it:

```js
if (cap > a) a = a + (cap - a) * coverage * flow;   // a pixel above this dab's ceiling is left alone
```

* **With one ceiling for the whole stroke, wash gives the same result as flow.** Applying the stroke's opacity once at the end, as the reference does for both, already caps a flow stroke. The difference appears when the ceiling changes from dab to dab.
* **With pressure on opacity, pressure sets the ceiling and flow sets the rate.** A light part of the stroke climbs toward its own light opacity however many times it is gone over, and stops there; a heavy part is left alone when a light part crosses it. Flow cannot do this (light pressure builds up to near opaque) and stroke opacity cannot either (it ignores flow). This is the soft, controllable build-up artists use for shading (`blend: 'wash'`, check B11).
* **Krita's default is Build-up, not Wash**: dabs go straight into the layer, as flow does here. The reference defaults to stroke opacity, so a reader comparing the two apps should expect different results from the same settings.

Painting programs such as Photoshop and Krita expose both as separate controls (Moko keeps them as two GPU buffers per stroke; see [Moko's brush engine](../misc/moko-brush-engine.md)): **opacity** caps the stroke, **flow** sets each dab's contribution. For a tool that compares pressure curves, use stroke opacity, or label clearly which one is active: otherwise differences between views can come from dab density rather than from pressure.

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
| B7 | A pen held still for 100 samples, then moved in 20 px steps: every-sample stamps 100 dabs on the still point; new-position stamps 1 but leaves 20 px gaps; distance stamps 1 and leaves no gap larger than the spacing | The placement ladder, measured |
| B8 | The same dense stroke at 30%, with spacing 0.1 (10%): as flow its centre builds up past 0.95; as stroke opacity it is exactly 0.3 | Opacity building up inside a stroke when it should not |
| B9 | Pressure-to-opacity at pressure 0.2, stroke opacity: a stroke crossing itself stays at 0.2; a second stroke over it gives 0.36 | Overlaps inside a stroke darkening; separate strokes not building up |
| B10 | Airbrush at 100 Hz, pen still for 500 ms, flow 0.2: 51 dabs and alpha above 0.99; with the rate at 0, one dab at 0.2 | Airbrush not depositing, or depositing when off |
| B12 | Auto spacing at k = 0.8: a 4 px brush stamps every 1.6 px and a 100 px brush every 8 px, evenly; one 200 px segment and two hundred 1 px segments give the same dabs | Auto spacing that is a fixed fraction after all, or that resets per event |
| B13 | A round dab of 1, 2, 3 and 6 px puts down exactly πr² of ink, at four sub-pixel positions | Small dabs drawn with the ramp: too much ink, and a different amount at each position |
| B11 | Pressure-to-opacity at 0.2, flow 0.3, a stroke that goes over itself eight times: as wash the centre is below 0.2 after one pass and exactly 0.2 after eight; as flow it passes 0.9. In wash, light passes over a heavy first pass leave it unchanged | Wash building past each dab's ceiling, or lowering a heavier part |

B1, B2 and B3 are exact (to 1e-9 px). They are possible only because the input is synthetic and its ideal output is known: B3 computes the expected diameter from the ramp's formula, not from the engine. B4 and B6 look at rendered pixels rather than the dab list, so they test what is drawn.

Each of B3, B4, B6, B9, B10, B11, B12 and B13 has been confirmed to fail when the fault it targets is put back; see [Verifying](7-verifying.md#confirming-the-checks-can-fail).

## Things that go wrong

* **Resetting the spacing accumulator at each event.** B1 fails. Fast strokes get dabs at every event and none between.
* **Spacing from the new sample's pressure instead of the last dab's.** Spacing jumps when pressure changes quickly. See [Dabs, spaced by distance](#dabs-spaced-by-distance).
* **No dab at pen-down.** A tap leaves nothing. The reference stamps a dab on `begin`.
* **Opacity per dab.** Overlapping dabs darken the stroke. See [Layers](2-layers.md#the-stroke-layer-and-opacity).
