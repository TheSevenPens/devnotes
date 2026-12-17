---
description: >-
  Part 3, page 13. The fill bucket - a flood fill on the current layer or all
  layers, tolerance, closing small gaps in lineart, expanding under anti-aliased
  edges, staying inside a selection, and fillin
---

# 13. Fill

> **Read alongside this page:** [11. Selections](11-selections.md) (the magic wand uses the same flood fill, and fills stay inside selections) and [5. Blend modes and color](5-blend-modes-and-colour.md#where-8-bits-shows) (comparing 8-bit premultiplied pixels).

The **fill bucket** fills the area around a tapped point with color. Artists use it mostly for **flats**: base colors under lineart, filled region by region before shading. That use decides what a bucket must do well, and it is more than "fill the connected area".

## The basic fill

1. **Find the area:** every pixel connected to the tapped one that matches it, within a **tolerance** (how different a pixel can be and still be filled; the same comparison as the magic wand, page 11).
2. **Fill it** with the color, on the current layer, through the selection if there is one (check FL4).

**The selection limits the writing, not the finding.** Step 1 ignores the selection: the area spreads wherever the reference matches. Step 2 multiplies what is written by the selection. So with two selected islands joined by an unselected corridor of the same color, one tap fills both islands and leaves the corridor. The other choice, letting the selection stop the spread, is also reasonable; this guide picks one so that tests can say which, and the reference does this.

**Which picture to look at** matters for flats: the lineart is usually on its own layer, and the color goes on a layer under it. So the area is found on a **reference**: the current layer, or **all visible layers**. With all visible layers, the bucket finds the regions the lineart encloses, and fills them on the flats layer.

### Without recursion

The textbook flood fill calls itself for each neighbour. Over a large area that is millions of nested calls, and the browser's call stack runs out. Use a **scanline fill with its own stack**: fill a whole row segment at a time, and push only one starting point for each run of fillable pixels in the rows above and below. The reference fills an entire 4000 × 3000 document this way in about a third of a second, in Node on a modest machine (check FL4).

## Lineart is not clean

A fill that works on a test shape fails on real drawings in two ways, shown here on a ring of soft-edged lineart:

![A ring of lineart. With a 3-pixel gap the fill leaks out and fills everything; with gap closing it stays inside. Without expanding, a pale halo of unfilled pixels lies inside the line; expanding by one pixel removes it.](../../.gitbook/assets/fill.png)

### Gaps

Hand-drawn lines have small breaks, and a fill leaks through them and floods the whole picture. **Gap closing** treats breaks up to a set size as closed. It is not an extra: for filling flats under real lineart it is essential, so turn it on by default, with a small gap size the artist can change. It works like this:

1. Thicken every line (everything that is not fillable) by half the gap size.
2. Flood fill inside the thickened lines: the gap is now closed.
3. Grow the result back by the same amount, onto fillable pixels only, so the fill reaches the real lines again.

A ring with a 3-pixel gap leaks without it, and stays inside with gap closing at 4 (check FL2). The fill reaches a pixel or two into the gap itself; that is expected, and usually hidden by the line. Clip Studio Paint has a _close gap_ setting, and other apps have similar ones; it is one of the first things artists look for in a bucket.

### Halos

Anti-aliased lines have soft edges: pixels partly covered by the line, in between the line's color and the paper's. They do not match the paper within a small tolerance, so they are not filled, and a thin pale **halo** stays between the fill and the line (check FL3 counts 68 such pixels inside the test ring).

**Expand** grows the fill by a pixel or two after it is found, under the line's soft edge, so the fill meets the solid part of the line. **Include the diagonal neighbours** in the first pixel of growth: along a curved line, many soft edge pixels touch the fill only at a corner, and growing to the four side neighbours only leaves a broken halo along every diagonal (the Gemini build found 88 such pixels on the test ring). For larger amounts, growing to everything within a circle of the radius, as page 11's _grow_ does, is right. With the color on a layer under the lineart, the line covers the overlap, and the halo is gone. Raising the tolerance instead fills some of those pixels but also leaks into other areas; expanding is the better tool.

## Speed

A fill runs once per tap, but on the whole document. Gap closing and expanding are **grow** operations (page 11) over the filled area; for large gap sizes, grow with a distance transform or repeated small steps, not a large circle per pixel. With gap closing on by default, **skip it when there are no lines**: if no pixel differs from the tapped one, there are no gaps to close, and a fill of an empty document should not pay for thickening lines that are not there. Measure a fill of a nearly empty 4000 × 3000 document, the slowest case: it should finish well under a second, and show a busy state if it might not.

## Checks

From the [selections reference](../reference-selections/):

| Check | What it tests                                                                                                                                   | Catches                                          |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| FL1   | A closed ring fills its inside and nothing outside                                                                                              | Tolerance ignored                                |
| FL2   | A ring with a 3 px gap leaks without gap closing, not with it at 4                                                                              | No gap closing                                   |
| FL3   | Without expanding, the line's soft edge leaves a halo; expanding by 1 removes it                                                                | Expand ignored                                   |
| FL4   | The fill stays inside a selection; a whole 4000 × 3000 document fills without recursion                                                         | Fills that ignore the selection; recursive fills |
| FL5   | The same ring and tap moved by 63, 64 and 127 px and back towards the corner, with gap closing and expanding on: the same mask, pixel for pixel | Work done tile by tile that stops at tile edges  |

## Things that go wrong

* **A recursive flood fill.** Works on test images, crashes on a real document.
* **Filling the lineart layer** when the artist meant the flats layer: sample all layers, fill the current one.
* **No gap closing.** One small break floods the picture, and the artist has to undo and repair the line.
* **A pale halo round every flat.** Expand.
* **Tolerance compared on straight color** at transparent pixels, which have no real color: compare premultiplied values, alpha included.
