---
description: Layer 1. An off-screen pixel buffer that your code owns, and drawing operations with exact, checkable results.
---

# Layer 1: Surface

The surface is where pixels live. Everything else draws into it or reads from it. It has no connection to the screen or to the pen yet.

**Code:** [reference/src/surface.js](reference/src/surface.js)

## What to build

* A buffer of a fixed integer width and height.
* A pixel convention, written down. In the reference, pixel (i, j) covers the square from (i, j) to (i+1, j+1), and its centre is (i+0.5, j+0.5). Positions are floating point throughout. Nothing rounds a position to a whole pixel.
* A colour convention. The reference stores premultiplied RGBA as floats from 0 to 1. Premultiplied colour makes compositing one multiply-add per channel, and floats avoid the rounding that builds up when many translucent dabs overlap in 8 bits.
* A few drawing operations: fill a rectangle, draw a round-ended line, stamp a round dab, and composite another surface onto this one.
* Conversion of a region to 8-bit straight-alpha RGBA, which is what `ImageData` holds.

## Why own the pixels

Canvas 2D can do all of this. The reason not to use it here is testing. Canvas 2D's antialiasing is not specified exactly, and it differs between browsers, operating systems and GPUs. A check like "this pixel should be 50% covered" cannot be written against it.

The reference does its own coverage arithmetic in JavaScript. Coverage at a pixel is computed from the distance between the pixel centre and the shape: a one-pixel ramp, `clamp(halfWidth + 0.5 − distance, 0, 1)`. That rule is for round shapes: dabs, and lines with round ends. Every pixel is shaded by its own distance, so the drawing code never has to step along a line or switch direction at 45° the way older line-drawing methods do.

Rectangles use a different rule, because a distance ramp would round their corners: **coverage is the area of the pixel square that the rectangle overlaps.** For pixel column `px` that is `min(px + 1, x + w) − max(px, x)`, clamped at 0, and likewise for rows; coverage is the product of the two. A rectangle starting half a pixel into a column covers half of it, which is what S2 checks.

Both rules give the same numbers in every browser, so checks can compare exact values.

If you need canvas 2D or WebGL for speed or for brush textures, keep the checks that do not depend on exact antialiasing (S3 and S4 below are tolerance-based), and replace S1 and S2 with checks on regions far from edges.

## Speed

A dab should cost little: well under a tenth of a millisecond for a 50-pixel dab. Loop only over the pixels the dab can reach (its bounding box), and skip the square root for pixels that are clearly outside or fully inside it. Check it with PF1 ([Checks for each layer](performance.md#checks-for-each-layer)).

## Checks

| Id | Check | Catches |
| --- | --- | --- |
| S1 | A rectangle on whole pixels covers exactly its pixels, and none outside | Off-by-one in bounds; positions rounded at the wrong place |
| S2 | A rectangle offset by half a pixel splits coverage 50/50 between two pixels | Fractions discarded |
| S3 | Lines at 12 angles (0° to 315°, including 44°, 45° and 46°) stay on the ideal path | One-pixel steps; drift; mistakes for steep lines. The check measures a line's centre along columns for shallow lines and along rows for steep ones, so it switches axis near 45°; a step-by-step line drawer would have to as well, but the distance rule above does not |
| S4 | A dab's total coverage is within 1% of πr² | Wrong radius convention (diameter versus radius), wrong ramp |

**How S3 works.** For each column the line crosses (each row, for steep lines), the check computes the coverage-weighted centre across the line and compares it with the true line at that column. A one-pixel step anywhere moves that centre by half a pixel or more. The reference passes with a largest error of 0.066 px, near 45°. That error is a property of the one-pixel coverage ramp, which is an approximation of true area coverage, and it varies smoothly. The threshold is 0.1 px: well above the approximation, well below any step.

This is the check that answers "is that one-pixel jump in my line coming from the rasterizer?" before any other layer exists.

## Things that go wrong

* **Drawing at integer positions.** `Math.round(x)` anywhere in a drawing path makes slow diagonal strokes faceted. See the "Faceted" symptom in [Diagnosing a bad stroke](../build-a-scribble-app/diagnosing-a-bad-stroke.md).
* **Pixel corners versus pixel centres.** Code that treats (i, j) as the centre of pixel (i, j) draws everything half a pixel off. S2 catches this.
* **Straight alpha during compositing.** Compositing straight-alpha colours with the premultiplied formula darkens edges. Convert once, at the display boundary.
* **Memory.** Four float RGBA layers at 2700 × 1700 device pixels (a 900 × 566 CSS-pixel canvas at scale 3) take about 300 MB. Use 8-bit or 16-bit layers, or allocate the stroke layer only for the stroke's bounding box, if that matters. The headless test page crashed at scale 3 until the tests stopped allocating extra full-size layers.
