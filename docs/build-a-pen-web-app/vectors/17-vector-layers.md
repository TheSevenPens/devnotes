---
description: >-
  Part 5, page 17. Vector layers as Clip Studio Paint does them - strokes kept
  as centre lines with the pen's pressure, fitted with cubic Béziers on pen-up,
  cut exactly, drawn by the same brush engine a
---

# 17. Vector layers

> **Read alongside this page:** [5. The brush engine](../5-brush-engine.md) and [9. Brush dynamics, tips and textures](../painter-depth/9-dynamics-tips-and-textures.md), because vector strokes are drawn by the same brush engine; and [15. The file format](../documents/15-the-file-format.md#layer-types-to-come-vector-layers-text), for how they are saved.

On a pixel layer, a stroke becomes pixels the moment it is drawn. On a **vector layer**, it stays a stroke: a line with the pen's pressure along it, which the app draws whenever it is needed. Inkers use vector layers in Clip Studio Paint for four things a pixel layer cannot do:

* **The vector eraser** ([page 18](18-vector-erasers.md)): erase a whole line with one touch, or a line back to where it crosses another, cleanly, with no stray pixels left.
* **Editing lines after drawing them** ([page 19](19-editing-vector-strokes.md)): move a point, thin a line's end, join two lines into one.
* **Resizing without loss:** a vector line scaled up is drawn again at the new size, not stretched.
* **Filling up to the lines** from a layer below, without halos or leaks.

## Two kinds of vector layer

Apps draw vector layers in one of two ways, and both are right for their purpose:

* **At the document's resolution**, as Clip Studio Paint does. The strokes are drawn into the layer's pixels, the size of the document, like any pixel layer; zoomed in to 400%, they look as blocky as everything else. Vector strokes stay sharp when they are **scaled or transformed**, because they are drawn again, but not when the **view** is zoomed. This suits an app whose result is a picture made of pixels: a vector layer blends, masks and clips exactly like the layers around it, and what is on screen is what will be exported.
* **At the screen's resolution**, as Illustrator and Fresco's vector brushes do: the strokes are drawn again for every zoom, sharp at any magnification. This suits an app whose result is shapes, for printing or display at any size, but it does not sit well with pixel layers, masks and blend modes, which only exist at the document's resolution.

**This app draws vector layers at the document's resolution** (decided with Seven, 13 December 2026), because it is a painting app. Everything else in Parts 2 to 4 then works on vector layers unchanged: opacity, blend modes, clipping, masks, groups, the cache below the painted layer, the export.

## A stroke

A vector stroke is kept as:

| Part                        | What it is                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Anchors**                 | Points the line passes through, in document pixels, each with two **handles**: the line leaves an anchor towards its _out_ handle and arrives at the next from that one's _in_ handle. Between two anchors the line is a **cubic Bézier** curve, defined by the two anchors and the two handles between them. An anchor marked **corner** has independent handles, so the line can turn sharply there; otherwise the handles line up and the line is smooth |
| **Pressure** at each anchor | Between anchors, it changes evenly along the curve's parameter `t` (below)                                                                                                                                                                                                                                                                                                                                                                                  |
| **Closed**                  | The last anchor joins the first: a shape                                                                                                                                                                                                                                                                                                                                                                                                                    |
| **The brush**               | Size, color, opacity and the brush's own settings, copied into the stroke, so it draws the same way even after the artist changes their brush                                                                                                                                                                                                                                                                                                               |
| **Seed**                    | The number every random choice for this stroke starts from (below)                                                                                                                                                                                                                                                                                                                                                                                          |
| **Engine**                  | The version of the drawing rules that drew it (below)                                                                                                                                                                                                                                                                                                                                                                                                       |
| **Marks** (engine 2)        | The dabs the brush put down while the pen was down, each with its dab distance: position (scatter included), size, opacity, and whatever else the brush varies per dab ([below](17-vector-layers.md#recording-the-marks-engine-2))                                                                                                                                                                                                                          |

**A position along a stroke** is a number `s` from 0 to the number of segments: `s = 2.5` is halfway (in `t`) along the third segment. Every operation on strokes (cutting, erasing, connecting) works in `s`.

Gemini's research ([#97](https://github.com/TheSevenPens/devnotes/issues/97)) suggests more per-point data, as Clip Studio Paint keeps: tilt, speed, and a width and opacity the artist can change afterwards. Add them as the brush needs them, the same way as pressure: a value at each anchor, changing evenly between.

### Why cubic Béziers

They are what every vector tool and file format uses; they bend smoothly; a few of them fit a long freehand line; and, most important here, **a cubic can be cut in two exactly** (below). Shapes are cubics too: a rectangle is four straight segments with corners, an ellipse four curved ones ([page 19](19-editing-vector-strokes.md#shapes-are-strokes)), so every tool works on shapes and freehand lines alike.

## Drawing a stroke

**A vector stroke is drawn by the brush engine**, as dabs, exactly as a pixel stroke is: the same tips, dynamics, textures and spacing ([page 9](../painter-depth/9-dynamics-tips-and-textures.md)). The layer keeps a picture of its strokes in its own pixels, in tiles, and is composited like any other layer. When a stroke changes, clear the tiles its dabs touched, before and after the change, and draw again, in order, every stroke whose bounding box meets those tiles (the order matters: later strokes go over earlier ones). Keep each stroke's bounding box, and each segment's, so finding them is quick.

### Where the dabs go, so nothing shimmers

A brush puts a dab every so many pixels along the line, and textured and scattered brushes make a random choice for each dab. If either changes when the stroke is edited, the line's grain **shimmers**: every dab moves a little, and the scatter is shuffled. Artists notice at once. Two rules prevent it:

* **Each anchor records its dab distance** `d`: the distance along the stroke at that anchor, measured once, when the stroke is made, and never changed by editing. Dabs sit at fixed dab distances, `k × spacing`, and each segment spreads the dab distances from its anchor's `d` to the next anchor's `d` evenly along its real length.
  * Cutting a segment gives the new anchor the dab distance the grid had there, so **the pieces keep exactly the dabs they had** (check VS3).
  * Moving an anchor changes only its two segments, and **nothing else moves**: only those two segments are drawn again (check VS4). Measuring the distances again from the start of the stroke would slide every dab after the edit. But do not simply stretch those two segments' dabs: drag an anchor far and a segment three times as long gets the same dabs three times as far apart, which shows as gaps (the Mac run's first version did exactly this, and so did engine 1 here). Lay them again along the new length instead ([below](17-vector-layers.md#editing-lays-marks-again-only-where-the-line-changed)).
  * A closed shape's last segment runs to a total rounded up to a whole number of dabs, so the count wraps cleanly where the loop closes. A piece cut out across that point carries on counting: the anchors after it get their `d` plus that total, and the random choices (next rule) use the dab's number modulo the loop's count, so every dab keeps its scatter. (Gemini's build instead kept a second distance on the anchor where the loop starts; either works, provided no dab moves.)
* **Every random choice comes from the stroke's seed and the dab's number `k`**, through a hash, never from a random generator that runs on from one dab to the next, and never from `Math.random()`. Dab 37 of a stroke always gets the same scatter, whatever happened to the rest of the stroke, and after saving and opening (check VS5).

Two details decide whether "exactly" really is exact (Gemini's build was 0.4 pixels out on curved strokes until it got both right, devnotes #103):

* **Measure a segment's length accurately.** Adding up 16 straight chords along a curve gives a little less than its length, and a different "little less" for each half of a cut segment, so the dabs of the pieces land in slightly different places. Use Gauss–Legendre quadrature (16 points), and make it **adaptive**: halve the piece until its two halves add up to the whole to within 1e-10. On an ordinary curve the first test passes. On a curve that slows down sharply, near a cusp (which a fitted handle can make), one fixed quadrature is off by up to 1%, two pixels on a 190 px curve, so dabs bunch there and the halves no longer agree (check VS11; the reference had this until devnotes #106). Find the point at a given distance with Newton's method on that integral, and keep each stroke's segment lengths rather than measuring them again for every search.
* **Give a cut's new anchor its dab distance by length, not by `t`**: `d = d0 + (d1 − d0) × (length up to the cut) / (segment length)`. The curve's parameter `t` does not run evenly along a curve with uneven handles.
* And a dab exactly at a cut belongs to one piece only: count each segment's dabs from its start up to, but not including, its end.

### Dabs that follow their size

A pixel brush puts dabs every `spacing × diameter`, so a light, thin part of a stroke gets small dabs close together ([Part 1, page 5](../5-brush-engine.md)). A vector stroke must look the same, but its dabs must also stay at fixed dab distances. The two pull against each other: a single spacing worked out from the full-pressure size keeps the dabs fixed, but leaves small dabs far apart in light, tapered parts, a string of **beads**. Gemini's build did exactly that: smooth while drawing, beaded the moment the pen lifted (devnotes #103). The way to have both:

* **A fixed grid that halves where it must.** Level 0 is the dabs at `k × base`, with `base = spacing × full diameter`. Level 1 adds the midpoints between them, level 2 the midpoints between those, and so on, to six levels.
* **A midpoint is used when the brush there wants a smaller step than its level's parent step:** `spacing × diameter(at that point) < base / 2^(L − 1)`. Whether a dab exists depends only on its own dab distance and the pressure there, so cutting, which keeps both, keeps every dab (checks VS3 and VS7).
* **Each dab's random choices** come from its position on the finest grid (`d` divided by `base / 64`, an integer).
* **More dabs would build up more opacity.** Give each dab `1 − (1 − opacity)^(step / base)`, so a stretch of small, close dabs is no darker than one of large dabs (for a brush that builds a stroke mask first and applies opacity once, as Part 2's does, this is not needed).

The reference draws a 56-pixel brush at 0.1 pressure with no step more than 0.16 of the dab's diameter and a solid centre line (VS7).

### Tapers and other things measured from the ends

A taper, and anything else that depends on how far a dab is from the stroke's ends, is measured in dab distances **of the original stroke**: keep the original start and end dab distances with the stroke, and carry them to every piece. A piece cut out of the middle then keeps the full width it had at the cut, instead of starting a new taper there.

### The engine version

The brush engine will improve. If it changes how a dab is drawn, old vector strokes would silently draw differently from how the artist left them. So each stroke records the **engine version** that drew it, and the app keeps the old rules for old versions, or offers to update them, saying so. A stroke from a newer engine than the app has is **not drawn with the wrong rules**: show the layer's saved picture instead, locked, as page 15 does for unknown layer types (check VS5).

## Recording the marks (engine 2)

Everything above keeps only the anchors, and lays the dabs out again from them every time the stroke is drawn: **engine 1**. The Mac run ([codex-macpendemo-1](https://github.com/TheSevenPens/codex-macpendemo-1), stages 5A and 5B, December 2026) did it the other way round, and on the Cintiq it was the better result. **Engine 2 records the marks:**

* **While the pen is down, the brush lays its dabs along the reconstructed path** ([Curve reconstruction](../../processing-pen-data/curve-reconstruction.md)), exactly as it would on a pixel layer, and the vector layer **keeps them**: each dab's position (with its scatter), size and opacity, and whatever else the brush varies per dab (angle, roundness, flow, a texture offset). The Mac run keeps nine numbers per mark; the reference keeps five (`d, x, y, r, a`).
* **When the pen lifts, fit anchors for editing.** They no longer decide where the ink is; the marks do. So a vector stroke is the pixel stroke, dab for dab, and the swap at pen-up changes nothing at all, whatever the fitting tolerance (check VS13; CR4 in [Curve reconstruction](../../processing-pen-data/curve-reconstruction.md#checks-for-every-platform)). Every brush dynamic is kept as the pen made it, without having to recompute it from a seed and a dab number.
* **Each mark keeps its dab distance,** the same address the anchors carry: the distance along the pen's path. Each anchor's dab distance is the distance along that path to where the anchor sits, so the marks between two anchors belong to the segment between them.
* **Cutting keeps the marks inside each piece,** by their addresses: the pieces draw exactly what was there (check VS16).

The cost is space: a mark is five to nine numbers, so a long, thin stroke stores thousands. The Mac run fitted 4000 samples in about 1 ms and restyled 500 strokes in 35 to 55 ms, so time is not the issue; files are larger. Strokes from engine 1 still open and draw by engine 1's rules (check VS12); an engine 1 reader refuses an engine 2 stroke rather than drawing it from its anchors (VS5).

### Editing lays marks again only where the line changed

An edit **keeps every mark of every segment it did not change, bit for bit**, and lays marks again only on the segments it changed (checks VS14, VS15):

* **By arc length along the new curve,** from the start of each changed run, at the brush's own spacing for each new mark's size. A stretched segment gets more marks, a shrunk one fewer: no gaps, no clumps.
* **Each new mark's values come from the old marks either side of its address:** size and opacity interpolated between them, so a taper stays a taper.
* **Its size is scaled by new pressure ÷ old pressure there,** so _Line width_ at an anchor ([page 19](19-editing-vector-strokes.md#control-points)) thickens or thins the ink, tapering to nothing at the neighbouring anchors.
* **A scattered brush reuses the scatter offset** of the nearer old mark (measured from the old centre line), so the line keeps its texture.
* **An engine 1 stroke is made engine 2 first,** with exactly the dabs it had, so an edit can relay its own segments (and so stretched engine 1 strokes no longer bead, check VS14).

The relaid marks are an estimate: the app cannot know what the brush would have done along a line the pen never drew. Say so in the app's notes, as the Mac run does.

## Drawing on a vector layer

While the pen is down, draw the stroke exactly as on a pixel layer: Part 2's smoothing and the stabiliser, into the stroke-in-progress, with the cache below. **When the pen lifts, fit the stroke** (below) and keep the fitted anchors **with the marks the brush made** (engine 2): the picture does not change at all. With engine 1, draw the fitted stroke in its place instead; the two differ by at most the fitting tolerance, and with half a pixel artists do not see the swap.

### Fitting the pen's points

The pen sends hundreds of points per stroke. Keeping them all would make every later operation slow, and give the artist hundreds of anchors to edit. Instead, **fit** a few cubic Béziers that pass within a tolerance of every point. The usual method is Philip Schneider's (_Graphics Gems_, 1990):

1. **Find the corners first.** Where the line turns sharply (more than about 70° within a few pixels), cut it there, and fit each side alone, so the corner stays a corner instead of being rounded off (check VS1). Mark the anchor there as a corner.
2. **Fit one cubic to a run of points** by least squares, with the directions at its two ends fixed and each point's place on the curve guessed from the distances between points.
3. **Too far from some point?** Improve the guesses of where each point falls on the curve (a few steps of Newton's method) and fit again.
4. **Still too far, or the pressure does not fit?** Split the run at the worst point, and fit each half, meeting smoothly there.

Treat **pressure like position**: if the pressure, changing evenly between two anchors, is more than a small tolerance (0.05) from the pen's, add an anchor there. Otherwise a quick press in the middle of a long, straight line is lost, because the line's shape does not need an anchor there. With 0.5 pixels and 0.05 of pressure, the reference fits 181 pen points of a half-circle, a corner and a straight run with 6 anchors (VS1).

**A tap is a dot.** A pen that goes down and up without moving, or whose samples are all in one place, makes a stroke of two anchors at the same point, drawn as **one dab** at the firmest pressure of the tap. Not an error, and not a stroke with no dabs (check VS8). No samples at all make no stroke.

Corners: a sharp turn is found over a stretch of several points, so it shows up at several points in a row; keep only the sharpest of each run, or one corner becomes five.

### Three guards the textbook leaves out

Step 2 solves a pair of equations for the two handle lengths. On real pen input it can go badly wrong, and in Gemini's build it did: a slow, shallow curve grew handles thousands of pixels long, and the stroke shot straight lines across the whole canvas, while still passing through every one of the pen's points (devnotes #103). Three guards, each simple:

1. **Three points or fewer: do not solve.** Put each handle a third of the way along the chord.
2. **Judge "the equations cannot be solved" relative to their size**, not against a tiny fixed number: when `det < 0.001 × c00 × c11`, use a third of the chord. On a straight or shallow run, the two end directions are nearly opposite, the determinant is nearly zero, and floating-point noise slips past any fixed threshold.
3. **Cap the handles by the run's own length** (along its points): each at most 0.85 of it, both together at most 1.3. A cubic stays inside the shape its four points enclose, so with short handles it cannot swing far from the points it fits.

### Real pen input is a staircase when zoomed out

Pointer positions often arrive in whole CSS pixels. Zoomed out to fit a 4000-pixel document on a screen, one CSS pixel is 2 or 3 document pixels, and a slow, shallow curve arrives as a **staircase** of 2- or 3-pixel steps. Fitted to half a pixel, the fitter chases every step: Gemini's build turned one shallow curve into 150 anchors, and the reference, before this section was written, into up to 84 per 100 pixels. Tests with exact, fractional positions never show it. So, with the step size `quantum = 1 / zoom` (document pixels per CSS pixel) when zoomed out:

* **Smooth out the staircase first**, between corners only: replace each point by the average of the points within 1.5 steps of it along the line, keeping the ends where they are.
* **Fit to `max(0.5, 0.85 × quantum)` pixels**: a step on a diagonal is up to 0.71 of a step from the true line.
* **Take end directions over at least three steps**, not from the next point, which is one stair.
* **Look for corners over at least three steps**, for the same reason.

The reference fits 300 such strokes, at 1 to 3.5 document pixels per step, with at most 4 segments per 100 pixels (VS6).

**Check fits both ways round.** "Every pen point is within half a pixel of the curve" is true of a curve that loops a thousand pixels away between two points. Also check that the curve stays near the pen's path (sample the curve, measure each sample's distance to the polyline through the points), that no handle is longer than its segment, and that the fitted length is not much more than the pen's (VS6 checks all three).

## Showing the paths

Clip Studio Paint can show each vector stroke's **path**, its centre line, as a thin line drawn over the ink, in a color that stands out from it (orange-red by default, and the artist can change it). Zoomed in far enough, it also shows the **anchors** as small squares. Artists use it all the time on vector layers: it shows where a stroke really begins and ends, which is what the vector eraser goes by (the round end of thick ink reaches well past the end of the path); it shows whether two lines really cross or only touch with their ink ([page 18](18-vector-erasers.md#centre-lines-cross-not-ink)); and it shows where the anchors are before editing them ([page 19](19-editing-vector-strokes.md)).

![A thick black stroke in Clip Studio Paint, with its path shown as a thin orange line along its middle, stopping well inside the round ends of the ink.](../../.gitbook/assets/csp-path-display.png)

_Clip Studio Paint, with the path display on (screenshot by Seven)._

In this app:

* **It is an overlay, not part of the picture.** Draw it on the overlay ([Part 1, page 2](../2-layers.md#the-overlay)), never into the layer: it is not exported, not saved in `mergedimage.png`, and the eyedropper and fill never see it.
* **It is drawn at the screen's resolution,** even though the ink is drawn at the document's: one CSS pixel wide, crisp at any zoom, so it stays readable over blocky zoomed-in ink.
* **Draw it from the curves themselves.** A view transform (pan, zoom, rotate, mirror) turns a cubic Bézier into a cubic Bézier, so transform each anchor and handle to the screen and draw with the canvas's `bezierCurveTo()`: the path is smooth at every zoom. (Clip Studio Paint's looks slightly faceted, as if drawn through points; a smooth one is better.) Keep each stroke's path as a `Path2D` in document coordinates, and draw them all with the view's transform and a line width of one CSS pixel divided by the zoom.
* **Anchors as squares** (about 5 CSS pixels), drawn when they are far enough apart on screen to tell apart, about 12 CSS pixels on average for the strokes in view, and always while the control point tool is active. A corner anchor can be drawn hollow, so corners are visible.
* **Which strokes:** those on the current vector layer by default; an option shows every visible vector layer's. This is what Clip Studio Paint does (confirmed by Seven, 13 December 2026).
* **Controls:** _View → Show vector paths_ (on or off, remembered), and the path color in the app's settings. Pick a default that stands out from black ink and white paper; the artist changes it for other ink colors.
* **While the pen is down**, the stroke in progress has no path yet; its path appears when it is fitted, at pen-up. During an eraser swipe, show the paths of the result so far.
* **Speed:** draw only strokes whose bounding boxes are in view, and redraw the overlay only when the view, the strokes or the setting change, not every frame. A page of 2000 strokes must not slow panning.

## Cutting a stroke exactly

The vector eraser cuts strokes, and Connect and the control-point tools insert anchors. Each must leave **exactly the same line**. A cubic is cut at `t` by **de Casteljau's construction**: take the points `t` of the way along each side of the control polygon, then along the lines between those, and once more; the last point is on the curve, and the points along the way are the two halves' control points. The two halves are the original curve, piece for piece, to the last digit (check VS2). The new anchor where they meet gets the pressure and the dab distance the original had there.

```
cut(p0, p1, p2, p3, t):
  a = lerp(p0, p1, t);  b = lerp(p1, p2, t);  c = lerp(p2, p3, t)
  d = lerp(a, b, t);    e = lerp(b, c, t)
  m = lerp(d, e, t)                      // on the curve
  return [p0, a, d, m], [m, e, c, p3]
```

## Saving

A vector layer is written as page 15 describes: a `<layer>` with `pw:type="vector"`, its strokes in a file named by `pw:data`, and its picture, drawn by the app, in `src`, so other apps show the lines. The data file is JSON, with a format number, and every field of every stroke, anchors' dab distances included, in a fixed order, so the same strokes always give the same bytes. JavaScript numbers survive JSON exactly. On opening, the strokes are the truth and the picture is drawn again from them; the saved picture is only for other apps, and for strokes from a newer engine.

Write `pw:src-crc`, the CRC of the picture as written, as for any layer with data of its own ([page 15](../documents/15-the-file-format.md#a-fallback-that-is-out-of-date)). If it no longer matches on opening, another app has painted on the picture: **keep both**, the vector layer with its strokes, and above it, hidden, the other app's picture as a pixel layer, and tell the artist. The strokes are the artist's lines and the painting is the artist's work; neither is thrown away.

Keep a document saved by each engine version **for good**, as test data, with the picture it drew, and check that every later version opens it and draws the same picture (check VS12). Inkscape does this with one file per release. Without it, a change to how strokes draw goes unnoticed until an artist opens an old file.

## Checks

From the [vectors reference](../reference-vectors/):

| Check | What it tests                                                                                                                                                                                                     | Catches                                                                    |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| VS1   | 181 pen points fit with a few anchors, within 0.5 px and 0.05 pressure, the corner kept sharp                                                                                                                     | Rounded corners; lost pressure                                             |
| VS2   | Both halves of a cut lie on the original; the cut keeps the pressure                                                                                                                                              | Cutting that moves the line                                                |
| VS3   | A scattered stroke cut into three draws exactly as before                                                                                                                                                         | Pieces whose dabs shift                                                    |
| VS4   | Moving an anchor changes pixels only around its two segments                                                                                                                                                      | Edits that redraw, and shift, the whole stroke                             |
| VS5   | The same stroke draws the same every time and after saving; the seed decides the scatter; a newer engine's stroke is refused                                                                                      | Randomness that runs on; strokes drawn with the wrong rules                |
| VS6   | 300 zoomed-out staircase strokes fit with few anchors, staying near the pen's path both ways round; even fitted naively, no handle runs away                                                                      | No staircase smoothing; least squares without guards                       |
| VS7   | A 56 px brush at 0.1 pressure: no beads, a solid centre line, and a cut in the thin part changes nothing                                                                                                          | One spacing for the whole stroke                                           |
| VS8   | Odd pen input: a tap makes one dab; a still pen, repeated samples, doubling back, a cusp and zero pressure give finite numbers, dabs, few anchors, the same every time                                            | A tap that throws or draws nothing; NaN from zero-length tangents          |
| VS9   | 150 seeded random operations (cuts, every eraser mode, Connect, reverse, Simplify) on strokes from 0.1 to 2000 px: nothing throws, no number is NaN, no input changes, every kind of operation is tried           | Crashes; edits that change their input (undo then holds the edited stroke) |
| VS10  | Positions before the start or after the end of an open stroke give the end; on a closed stroke, one lap on or back gives the same point                                                                           | Positions running off the curve                                            |
| VS11  | Arc length within 1e-6 of a brute-force sum on a cusp and near-cusps; halves and pieces add up to the whole to 1e-9                                                                                               | Fixed quadrature where a curve slows sharply                               |
| VS12  | A layer saved by engine 1, kept unchanged as test data (`fixtures/engine1.json`), still draws the same picture, to one level in 255                                                                               | Changes to how old strokes draw                                            |
| VS13  | Recorded marks: a 0.5 px and a 3 px fit of the same pen path draw the same picture, the brush's own marks; anchors carry addresses in order; saving keeps every byte; a tap is one mark                           | A vector layer that draws from its anchors, so the line moves at pen-up    |
| VS14  | Dragging an anchor 70 px: every mark outside its two segments kept exactly; inside, the marks lie on the new line at the brush's spacing, scatter kept; an engine 1 stroke stretched the same way no longer beads | Stretched dabs with gaps; edits that relay the whole stroke                |
| VS15  | Line width at an anchor scales its marks by new / old pressure, tapering to its neighbours, and nothing else                                                                                                      | Width edits that change nothing, or everything                             |
| VS16  | Each piece of a cut recorded stroke holds exactly its own marks, unchanged; the eraser's pieces too; saved and opened the same                                                                                    | Pieces that carry, or lose, marks                                          |

The path display is checked in the app, not by the reference: see [stage 5A](../specs/stage-5a-vector-layers-and-erasers.md#how-it-is-checked).

## Things that go wrong

* **Keeping every pen point.** Slow to erase and edit, and impossible to edit by hand.
* **Fitting tested only on exact, fractional points.** Real input zoomed out is a staircase; test with it.
* **A fitter without guards,** which throws lines across the canvas on a slow, shallow curve while every check of "points near the curve" passes.
* **One dab spacing from the full-pressure size,** so light pressure and tapers turn to beads when the pen lifts.
* **Lengths by adding up chords, or new dab distances by `t`,** so pieces shift by fractions of a pixel; or **one fixed quadrature**, wrong by up to 1% near a cusp.
* **A tap that throws, or draws nothing.**
* **Rounding corners off** by fitting through them.
* **Dabs counted from the start of the stroke**, or random numbers drawn in sequence: every edit makes the line shimmer.
* **A second renderer for vector layers** that differs from the brush engine: vector and pixel strokes from the same brush should look the same.
* **Drawing the live stroke one way and the fitted stroke another**, so the line jumps when the pen lifts. Recording the marks (engine 2) removes the jump entirely.
* **Stretching a segment's dabs** when an anchor moves, instead of laying them again along the new length: gaps.
* **Relaying the whole stroke** after a local edit: every dab of a scattered line shimmers.
* **Redrawing the whole layer** for every change on a page of a thousand strokes.
