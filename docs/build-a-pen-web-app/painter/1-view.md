---
description: Pan, zoom, rotate and flip a painting, keep pen positions and tilt correct through all of them, make 100% exact, and choose how the picture is resampled on screen.
---

# 1. The view

> **Read alongside this page:** [Display and coordinates](../3-display.md) from Part 1, which this page builds on, and [View management](../../painting-app-ui/view-management.md), which has the controls and checks V10 to V13. An app built from this page alone will be missing them.

In Part 1 the picture filled the window, and one picture pixel was one screen pixel. A painting app lets the artist move the picture around: zoom in to fix detail, zoom out to see the whole, turn the canvas to draw a comfortable curve, and flip it to check proportions. This page adds that, which is called the **view**. It covers the mechanics; [View management](../../painting-app-ui/view-management.md) covers the controls artists expect (zoom steps, fit and 1:1, rotation steps, mirroring both ways).

## Two kinds of pixels

From now on there are two coordinate systems, and every position belongs to one of them:

* **View pixels:** the device pixels of the canvas on screen. (0, 0) is its top-left corner. Pen positions arrive here, after [Layer 3's mapping](../3-display.md) from the browser's CSS pixels.
* **Document pixels:** the pixels of the picture being painted, which has a fixed size such as 4000 × 3000. (0, 0) is its top-left corner. Brushes, layers and undo all work here.

The view is the mapping between them. Getting it wrong is the classic bug of drawing apps: the stroke appears offset from the pen, or in the wrong place once the canvas is rotated, or mirrored the wrong way when it is flipped.

## The mapping

The view has four settings: **zoom** (how many view pixels one document pixel covers), **angle** (rotation), **flip** (mirrored left to right or not) and **pan** (where the document's corner is). A document point becomes a view point in this order:

1. mirror it left to right, if flipped;
2. scale it by the zoom;
3. rotate it by the angle;
4. move it by the pan.

As a formula, with `F` the mirror and `R` the rotation: `view = pan + R(angle) × zoom × F × doc`. The first three steps are a 2 × 2 matrix, which is exactly what canvas 2D's `setTransform(a, b, c, d, e, f)` takes, with the pan as `e, f`. So the same numbers draw the picture and map the pen.

**The order matters.** Mirroring after rotating gives a different picture from mirroring before. Pick one order, write it down, and use it everywhere: for drawing, for mapping the pen, and for the inverse.

**The inverse** takes a view point (where the pen is) back to the document: subtract the pan, then multiply by the inverse of the 2 × 2 matrix. Write it as an exact inverse, not as a second formula worked out separately; check V1 tests that going there and back returns the same point at any zoom, angle and flip. Build the six numbers directly and invert the 2 × 2 matrix, rather than chaining several transform objects: the Codex build for [devnotes #75](https://github.com/TheSevenPens/devnotes/issues/75) found that chained `DOMMatrix` operations missed by 0.00023 pixels with a large pan, and computing the coefficients directly passed a 1e-6 tolerance.

**Map each pen sample when it arrives,** with the view as it is at that moment. If the view changes during a stroke (a keyboard shortcut rotates the canvas), samples already taken keep their document positions.

### A worked example

One pen sample, followed from the browser to the document, with every number. Use it as a test: if your code gives other numbers, find the step where they part.

**The view.** A 4000 × 3000 document at a display scale of 2.25. Zoom 0.25 (25%), turned 90° clockwise, flipped left to right, pan (1000, 1100) in view pixels. Clockwise is a positive angle, because the canvas's y axis points down.

**The six numbers.** With `cos 90° = 0`, `sin 90° = 1`, and −1 for the mirror in x:

| | Formula | Value |
| --- | --- | --- |
| a | cos × zoom × −1 | 0 |
| b | sin × zoom × −1 | −0.25 |
| c | −sin × zoom | −0.25 |
| d | cos × zoom | 0 |
| e, f | the pan | 1000, 1100 |

So `setTransform(0, −0.25, −0.25, 0, 1000, 1100)` draws the document, and a document point (x, y) lands at view point `(a·x + c·y + e, b·x + d·y + f)` = `(1000 − 0.25·y, 1100 − 0.25·x)`.

**The pen sample.** A `pointermove` arrives with `clientX` 440 and `clientY` 260. The canvas's rectangle starts at (40, 60), and its backing store has 2.25 device pixels for each CSS pixel ([Layer 3's mapping](../3-display.md#mapping-pointer-positions)):

1. In CSS pixels from the canvas's corner: (440 − 40, 260 − 60) = (400, 200).
2. In view pixels: (400 × 2.25, 200 × 2.25) = **(900, 450)**.
3. Take off the pan: (900 − 1000, 450 − 1100) = (−100, −650).
4. Undo the 2 × 2 part. Its inverse here swaps and scales: x = −650 ÷ −0.25 = 2600, y = −100 ÷ −0.25 = 400. The pen is at document point **(2600, 400)**.

**Back again.** (1000 − 0.25 × 400, 1100 − 0.25 × 2600) = (900, 450). The general inverse from [above](#the-mapping) gives 399.99999999999983 for y, not 400, so compare with a tolerance (1e-6), never with `===`.

**The corners, as a check.** The document's corner (0, 0) is at view point (1000, 1100), at the bottom right of the picture on screen; (4000, 3000) is at (250, 100), at the top left. A test that maps all four corners catches a wrong sign at once.

**The order, once more.** Mirroring *after* rotating (`R × F` in place of `F × R`) puts the same document point at (1100, 1750), and turns the picture the wrong way. If your numbers come out like that, the mirror is in the wrong place.

**The pen's lean.** A pen leaning to the right on screen (direction 0°) leans towards the document's top: subtract the angle (0° − 90° = −90°), then mirror (180° − (−90°) = 270°, which is −90°). The mirror in x does not change up and down. See [Tilt and rotation through the view](#tilt-and-rotation-through-the-view) below.

**The same mapping everywhere.** Every point the pen gives goes through the inverse, sample by sample: brush dabs, lasso points, the end of a gradient. Everything the app draws over the picture at a document position goes through the forward mapping: transform handles, a symmetry axis, a selection's outline, vector anchors. Keep both in one place, and test with this example.

### Zooming and rotating about the cursor

When the artist zooms with the wheel, the point under the cursor should stay under the cursor. Changing the zoom alone does not do that: it scales about the document's corner, and the picture slides away. The fix is short:

1. Before the change, find the document point under the cursor.
2. Change zoom, angle or flip.
3. Find where that document point is now on screen, and move the pan by the difference.

Use the same three steps for rotating and flipping about the centre of the view. Check V2 tests it.

**Rounding the pan moves the anchor slightly.** When the zoom ends on a whole number (100%, 200%) the pan is then rounded to whole device pixels ([below](#making-100-exact)), and that can move the point under the cursor by up to half a device pixel. That is expected: test zooming about the cursor with a tolerance of half a device pixel when the result is rounded, and exactly otherwise (V2 uses a non-whole zoom).

## What "100%" means

**100% means one document pixel per device pixel,** not per CSS pixel. On a display at 225%, a 300 × 200 picture at 100% covers 300 × 200 device pixels, which is 133 × 89 CSS pixels.

The other choice, one document pixel per CSS pixel, makes 100% look the same physical size on every screen, but on a 225% display every document pixel is spread over 2.25 device pixels and resampled, so 100% is never sharp. Artists use 100% to judge fine detail, so this guide uses device pixels.

### Making 100% exact

Even with the right zoom, the picture can be blurred at 100%. If the pan is 10.5 device pixels, every document pixel lands across two device pixels. Two things prevent this, and **either one is enough** (measured in Chromium, check V4 and the fault test):

* **A whole-number pan.** When the rotation is a whole number of quarter turns and the zoom is a whole number (100%, 200%, ...), round the pan to whole device pixels after every change. Zooming about a cursor at a fractional position is what creates a fractional pan, so round after that too.
* **Nearest-neighbour sampling at 100%** (see the next section). It copies one document pixel to each device pixel even when the pan is fractional; the picture just shifts by less than a pixel.

The reference does both, and so does Kleki (it rounds the translation and turns smoothing off at exactly 100%). With neither, smoothing on a fractional pan blurs the picture at 100%; the fault test for V4 confirms that this fails.

**Check it on the real screen, not only in the canvas.** Reading back the canvas's own pixels shows what the page drew, not what the screen shows: the browser could still be scaling the canvas (if its backing store was sized wrongly; see [Layer 3](../3-display.md)). The reference's runner takes a screenshot in device pixels, finds a 300 × 200 picture framed by a one-pixel border, and checks every pixel inside it (V9). It passes at display scales 1, 1.25, 1.5, 2, 2.25 and 3, with the canvas starting at a fractional device-pixel position (the side panel is 250 CSS pixels, which is 312.5 device pixels at 125%).

## How the picture is resampled on screen

Except at exactly 100% (or 200%, 300%, ... at a square angle), view pixels do not line up with document pixels, and the browser has to work out each view pixel's color from the document pixels near it. That is **resampling**, and there are two kinds to choose from in canvas 2D:

* **Nearest neighbour** (`ctx.imageSmoothingEnabled = false`): each view pixel takes the color of the one document pixel under its centre. Zoomed in, document pixels show as crisp squares, which is what an artist wants to see when fixing detail. Zoomed out, it skips most document pixels, so fine detail flickers and breaks up as you pan ("aliasing").
* **Smoothing** (`imageSmoothingEnabled = true`, with `imageSmoothingQuality = 'high'`): each view pixel blends the document pixels around it. Zoomed out, fine detail averages to the right tone. Zoomed in, the squares blur into each other.

So the choice depends on the zoom. **The reference's rule:**

| View | Resampling | Why |
| --- | --- | --- |
| Zoomed in or at 100%, square angle | Nearest neighbour | Crisp pixel squares; exact at 100% |
| Zoomed out (below 100%) | Smoothing | No aliasing |
| Rotated by another angle, below 200% | Smoothing | Nearest neighbour gives jagged, uneven edges |
| Rotated by another angle, 200% and up | Nearest neighbour | Squares with jagged edges are still readable as pixels; a blur is not |

**This is a decision, not a rule.** Other apps choose differently: Kleki smooths everywhere below 400% except at exactly 100% unrotated, and Krita leaves the choice to a setting (nearest neighbour, bilinear, trilinear or "high quality"). Whatever you choose, write it down and check it. Check V5 tests that at 400% each document pixel is a solid 4 × 4 block, and that at 25% a one-pixel checkerboard comes out grey rather than black and white.

## Tilt and rotation through the view

The pen reports its tilt direction (azimuth) and barrel rotation (twist) **on screen**. A brush that uses them works in the document, so they need the view too:

* **Direction:** subtract the view's angle, then, if the view is flipped, mirror the direction (`π − a`). The zoom does not change a direction.
* **Amount of tilt** (altitude) is unchanged by the view.
* **Twist:** the same as direction, in degrees: subtract the view angle, and negate it if flipped.

Mirroring left to right (`π − a`) and top to bottom (`−a`, [View management](../../painting-app-ui/view-management.md)) are two cases of one formula. With `sx` = −1 if the view is mirrored left to right, otherwise 1, and `sy` the same for top to bottom:

```
a = azimuth − angle
documentAzimuth = atan2(sy × sin(a), sx × cos(a))
documentTwist   = (twist − angle) × (sx × sy)        (negated when exactly one mirror is on)
```

Both mirrors together are a half turn, and the formula gives `a + π`, as it should.

For example, with the view turned 90° clockwise, a pen leaning to the right on screen leans towards the **top** of the document. Without this step, a tilt brush draws its marks at the wrong angle as soon as the canvas is rotated, and mirror-image when it is flipped. Checks V6 (the conversion) and V8 (a tilted pen stroke through a rotated view) test it.

## Drawing the view

Part 1 copied pixels straight to the screen with `putImageData`. That cannot zoom, rotate or flip. The painter uses two canvases:

* **The document canvas**, off screen and the size of the document. When part of the document changes, that part is composited (page 2) and copied in with `putImageData`, through one reused 256 × 256 `ImageData`.
* **The view canvas**, on screen. Each frame that something changed, the document canvas is drawn into it with `drawImage`, after `setTransform` with the view's numbers and the resampling choice above.

`drawImage` with a transform is done by the graphics card in a real browser, so even a 4000 × 3000 document is cheap to draw. Two details keep it that way:

* **Redraw only what changed.** While a stroke is drawn, only a small part of the document changes. Map that rectangle's corners to the view, clip to their bounding box, and redraw only inside it. The whole view is redrawn only when the view itself changes. In headless Chromium without a graphics card, at a 2.25 display scale, redrawing a small region took 0.71 ms and the whole 1687 × 1575 view 2.30 ms (PF7).
* **Do not read either canvas back** in the app, and do not create them with `willReadFrequently` ([Performance](../performance.md#traps)). The eyedropper (page 4) reads the document's own layer data instead.

**When timing canvas drawing, force it to finish.** Canvas 2D calls return before the drawing is done: the browser records them and draws later. The first version of PF7 timed `drawImage` alone and measured 0.00 ms for the whole view. Reading one pixel back (`getImageData(0, 0, 1, 1)`) after each repetition makes the browser finish, so the time includes the work.

**The brush outline goes on a third canvas,** stacked on top of the view (`position: absolute`, `pointer-events: none`). It is drawn in view pixels, with the outline's size multiplied by the zoom, and it is cleared and redrawn on every hover move without touching the view canvas.

## Checks

| Check | What it tests | Catches |
| --- | --- | --- |
| V1 | Screen → document is the exact inverse of document → screen, for four views with zoom, angle and flip | A hand-derived inverse with a wrong term |
| V2 | Zooming, rotating and flipping about a point keep the document point under it in place | Zoom that slides the picture away from the cursor |
| V3 | Colored marks in the document appear on screen where the mapping says, zoomed, rotated and flipped | Drawing with a different transform from the one used for the pen |
| V4 | At 100%, and at 100% turned 90°, all 4096 pixels of a random 64 × 64 patch are copied unchanged | A fractional pan with smoothing on |
| V5 | At 400% each document pixel is a solid block; at 25% a one-pixel checkerboard is grey | Smoothing always on, or always off |
| V6 | Tilt direction turned by the view's rotation and flip | A tilt brush that ignores the view |
| V7 | A pen stroke (script-made events) through a 250%, rotated, flipped view lands on the right document pixels | Pen positions not mapped through the view |
| V8 | A tilted pen stroke through a view turned 90° gives a mark stretched along the document's y axis | Tilt not turned with the view, end to end |
| V9 | On the real screen (a screenshot), a 300 × 200 picture at 100% covers exactly 300 × 200 device pixels, unchanged | Anything between the canvas and the screen that scales it |
| V10–V13 | Zoom steps through 100%, rotation steps, mirroring top to bottom, keeping the centre when panels hide | See [View management](../../painting-app-ui/view-management.md#checks) |

`run-pen-cdp.mjs` repeats V7 with trusted pen input (Chrome DevTools Protocol), which uses pointer capture and coalesced events: the pen leaves the canvas mid-stroke, and the stroke carries on and is committed as one undo step when the pen lifts.

## Things that go wrong

* **The pen draws offset after zooming or rotating.** The pen is mapped with a different transform from the one used to draw, or with only part of it (zoom and pan but not rotation). Use one view object for both (V3, V7).
* **100% is slightly blurred.** A fractional pan with smoothing on, or a backing store sized in CSS pixels (V4, V9, and Part 1's M1).
* **Zooming with the wheel drifts.** The pan is not corrected about the cursor (V2).
* **A tilt brush points the wrong way after rotating or flipping the canvas** (V6, V8).
* **Zoomed-out pictures shimmer while panning.** Nearest neighbour below 100% (V5).
* **The brush outline is the wrong size.** It is drawn in view pixels, so multiply the brush size (document pixels) by the zoom.
