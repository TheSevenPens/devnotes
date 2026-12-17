---
description: >-
  Part 3, page 11. Selections as masks - shapes and lassos turned into
  anti-aliased masks, the two fill rules for a lasso that crosses itself,
  combining, feathering, growing, the magic wand - and every
---

# 11. Selections

> **Read alongside this page:** [6. Groups, clipping and masks](6-groups-clipping-and-masks.md#masks), because a selection is the same kind of thing as a layer mask, and [Selection and transform tools](../../painting-app-ui/selection-and-transform-tools.md) for how the tools are laid out and used with a pen.

A **selection** marks part of the picture to work on: only there can paint go, and only that part moves when transformed. Artists select constantly: to recolor one area, to fix a face that came out too big, to paint shadows that stay inside a shape.

## A selection is a mask

Store a selection the way page 6 stores a layer mask: one value per document pixel, **1 inside, 0 outside, and in between at soft edges**. Not a list of shapes. Once a shape has become a mask:

* **Every tool that changes pixels multiplies what it does by it.** A brush's coverage, the eraser's, the fill's, clearing: each is multiplied by the selection before it touches the layer, so nothing outside changes and a half-selected edge pixel changes halfway (check SE4). It is one multiplication in one place in the brush engine, not a special case in every tool.
* **Combining, softening and inverting** are simple operations on numbers (below), whatever shapes made the selection.

## Turning shapes into masks

Each tool draws a shape; the shape becomes a mask by asking, for each pixel, **how much of it is inside**.

* **A rectangle** covers each pixel by an exact area: a pixel half inside is 0.5 (check SE1).
* **Everything else** (ellipses, lassos, polygons) is easiest by **supersampling**: test several points inside each pixel (the reference uses a 4 × 4 grid of 16) and take the fraction inside. That gives anti-aliased edges for any shape, including a wobbly freehand lasso. Turning anti-aliasing off (some tools offer it, for pixel art) tests one point per pixel.

### A lasso that crosses itself

A lasso is a polygon with many points: the path the pen took, closed when it lifts. Pens wander, and a lasso often crosses itself, or goes round an area twice. Which parts are "inside" then depends on the **fill rule**:

![A five-pointed star drawn as one line: with the non-zero rule all of it is selected; with even-odd, the middle is a hole.](../../.gitbook/assets/lasso-rules.png)

* **Non-zero:** a point is inside if the outline winds around it at all. Everything the lasso encloses is selected, however it got there. To compute it, follow a line from the point to the right: each edge of the outline it crosses going upwards adds 1, each going downwards subtracts 1; the point is inside if the total is not 0.
* **Even-odd:** a point is inside if a line from it to the edge crosses the outline an odd number of times. Where the lasso crosses itself, holes appear, and **going round an area twice deselects it**.

The second is surprising when it happens with a pen: an artist who circles a shape twice to be sure gets nothing, and a lasso that loops over itself leaves holes nobody drew. **Use non-zero for lassos** (check SE2). Some apps offer even-odd as well; it is rarely what an artist means with a freehand lasso, so this guide does not recommend offering it.

## Combining selections

A new shape can **replace** the selection, or be combined with it. With `a` the selection there is and `b` the new shape, pixel by pixel:

| Mode      | Value           | Usual modifier |
| --------- | --------------- | -------------- |
| Replace   | `b`             | none           |
| Add       | `max(a, b)`     | Shift          |
| Subtract  | `min(a, 1 − b)` | Alt (Option)   |
| Intersect | `min(a, b)`     | Shift + Alt    |

**Invert** is `1 − a`; **select all** is 1 everywhere, **none** is 0. **Reselect** brings back the last selection after _none_: keep the mask when the artist deselects, because a stray tap that deselects should never cost a careful lasso. Every app with selections needs it (Ctrl+Shift+D in Photoshop and others). Check SE3 combines two overlapping squares and checks each area. A pen has no Shift key: the modes must also be buttons ([Selection and transform tools](../../painting-app-ui/selection-and-transform-tools.md)).

## Softening, growing and shrinking

* **Feather** softens the edge over a distance: blur the mask. A Gaussian blur looks best; **three box blurs in a row** are very close to one, and each pass costs the same whatever the radius, using a running sum along each row and column. Feathering keeps the total selected area and leaves the middle fully selected (check SE3).
* **Grow** and **shrink** by _n_ pixels: each pixel takes the largest (or smallest) value within _n_ pixels of it. Grow is also how the fill bucket reaches under lineart (page 13).

## The magic wand

The **magic wand** selects pixels like the one tapped. Two settings, both expected by artists:

* **Tolerance:** how different a pixel can be and still match. The reference compares each channel, alpha included, of the stored (premultiplied) pixels, and a pixel matches if none differs by more than the tolerance (0 to 255).
* **Contiguous or not:** only the area **connected** to the tapped pixel, or **every** matching pixel on the layer.

And a third: sample **the current layer** or **all visible layers**, as for the fill bucket. Check SE5 has two separate red squares and a pink one: contiguous from one red selects 36 pixels, not contiguous 72, and a wider tolerance 108, taking the pink too.

The connected area is found by a **flood fill**: the same one the fill bucket uses (page 13), so the magic wand costs little once the bucket exists.

## Showing the selection

The usual display is **marching ants**: a dashed outline, animated so it is visible on any color. Draw it on the overlay canvas ([Layer 2](../2-layers.md#the-overlay)), never on the document:

* Find the outline **once, when the selection changes**, not every frame. The simplest way follows pixel edges: wherever a pixel inside the selection (value 0.5 or more) is next to one outside, that edge is part of the outline. Join neighbouring edges into longer runs, so a rectangle comes out as four segments. (A grid method such as _marching squares_ gives smoother diagonals, at more work.)
* Each frame, only shift the dash pattern. Then the ants cost almost nothing while the artist paints inside the selection.
* Transform the outline through the view, like everything else on the overlay.

## Checks

From the [selections reference](../reference-selections/):

| Check | What it tests                                                                                            | Catches                                            |
| ----- | -------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| SE1   | A rectangle and an ellipse cover the areas their geometry says, with partly covered edge pixels          | Edges that are all or nothing                      |
| SE2   | A self-crossing star and a square circled twice are selected under non-zero, holes under even-odd        | The wrong fill rule for a lasso                    |
| SE3   | Add, subtract and intersect give the right areas; invert; feathering keeps the area and the middle       | Mistakes in combining; an invert that does nothing |
| SE4   | Painting through a selection changes nothing outside, everything inside, and half of a half-covered edge | Tools that ignore the selection                    |
| SE5   | The magic wand's contiguous setting and tolerance                                                        | Contiguous ignored                                 |

## Things that go wrong

* **Selections kept as shapes,** tested by every tool with its own geometry: slow, and each tool gets edges slightly differently. Turn shapes into a mask once.
* **Hard-edged selections** where anti-aliasing was expected: every recolor leaves a jagged edge.
* **A lasso that deselects when circled twice.** Even-odd, where non-zero was expected.
* **Mode modifiers only on the keyboard.** A pen user without a keyboard cannot add to a selection.
* **Marching ants recomputed every frame.** Their cost lands on every stroke painted inside the selection.
