---
description: A document of an artist's size with several layers, layer opacity, an eraser that really removes paint, and undo and redo whose memory follows the size of each change.
---

# 2. Layers, eraser and undo

> **Read alongside this page:** [Surface](../1-surface.md) and [Layers and compositing](../2-layers.md) from Part 1, which this page builds on, and [Layer management](../../painting-app-ui/layer-management.md) for the layers panel an artist uses: reordering, locks, alpha lock, importing an image and exporting with transparency.

Part 1's layers were internal: paper, paint, the stroke in progress and an overlay, all the size of the window. A painting app has **user layers**: the artist adds them, paints on one at a time, changes their opacity, hides them and erases from them. It also has a document much larger than the window, and undo.

The hard part is not any one feature. It is memory.

## How big is a document?

A layer is one value per channel per pixel. Part 1 stored four 32-bit floats per pixel (16 bytes), which kept compositing exact and simple. At an artist's size that does not scale:

| Document | One float layer (16 bytes a pixel) | One 8-bit layer (4 bytes a pixel) |
| --- | --- | --- |
| 1920 × 1080 (a screen) | 33 MB | 8 MB |
| 4000 × 3000 | 192 MB | 48 MB |
| 4000 × 4000 | 256 MB | 64 MB |

A browser tab can usually use a few gigabytes at most, and undo needs memory too. So **the painter stores layers in 8 bits per channel**: a `Uint8ClampedArray`, premultiplied RGBA (as in Part 1, color already multiplied by alpha). Krita's default is 8 bits per channel as well.

**The cost of 8 bits** is precision. Premultiplied color at very low alpha keeps very few color levels: a pixel at alpha 4/255 can only hold red values 0 to 4. Paint that is built up from many faint layers of color can come out slightly off. For a first painting app this is a fair trade; higher precision (16-bit layers) is a later decision.

## The stroke is a mask, not a layer

While a stroke is being drawn, it must not be merged into the layer yet: its opacity has to be applied once, at the end ([Layer 2](../2-layers.md) and [Opacity, flow and build-up](../5-brush-engine.md#opacity-flow-and-build-up)). Part 1 used a full color layer for that. The painter uses something smaller: a **coverage mask**, one float per pixel from 0 (untouched) to 1 (fully covered).

This works because every dab of a stroke has the same color. The color, the stroke's opacity and whether it erases are stored once per stroke. Dabs only write coverage: a hard brush keeps the larger value (so overlapping dabs do not darken), and the airbrush adds on top (so it builds up). At 4000 × 3000 the mask is 48 MB, a quarter of a float color layer.

## Tiles, for bookkeeping

The document is divided into a grid of **tiles**, 64 × 64 pixels each. The layers are still stored as one array each; the tiles are just a way to say "which parts did this stroke touch?". Each dab records the tiles it covers. Then:

* **committing** the stroke works on those tiles only,
* **clearing the mask** afterwards clears those tiles only,
* **undo** saves copies of those tiles only.

A long diagonal stroke touches a thin band of tiles, not its whole bounding box, which is what made Gemini's first build stall for 36 to 107 ms when the pen lifted ([Performance](../performance.md)). In the reference, committing a stroke along the whole diagonal of a 2048 × 2048, three-layer document took 6 to 13 ms in headless Chromium (PF6).

Storing the layers themselves as tiles (so empty tiles take no memory) is a separate decision, left for later and to be measured rather than assumed.

## Compositing

The picture on screen is the paper, then each visible layer from bottom to top, each at its own opacity:

```
result = paper
for each visible layer, bottom to top:
    take the layer's pixel (premultiplied)
    if this is the active layer and a stroke is in progress:
        painting: put the stroke's color over it, at coverage × stroke opacity
        erasing:  scale the whole pixel down by (1 − coverage × stroke opacity)
    result = pixel × layer opacity + result × (1 − pixel alpha × layer opacity)
```

Two details are easy to get wrong:

* **The stroke goes onto its layer before the layer's opacity.** A stroke on a layer at 50% opacity must look the same while it is drawn and after it is committed. If the live stroke is composited on top of everything instead, it looks darker while drawing and fades when the pen lifts. Check L3 tests that committing changes no pixel on screen by more than rounding.
* **Only recompose what changed.** The painter composites the dirty rectangle (page 1) in 256 × 256 pieces. Three layers over a 256 × 256 region took about 3 ms in headless Chromium (PF6), so the whole of a 4000 × 3000 document (183 such regions) takes about half a second: never recomposite it all during a stroke.

## A real eraser

Painting over with the paper color looks like erasing on a single white layer, and stops working as soon as there is a layer underneath or the paper is not white. A real eraser **removes** paint from the active layer, so whatever is below shows through.

With premultiplied color this is one line: scale all four channels of the pixel by `1 − coverage × opacity`. A fully covered pixel becomes transparent; a half-covered one keeps half its paint. Check L2 tests that erasing the top layer shows the layer below, both while erasing and after.

The pen's eraser end erases, as [Part 1 decided an app should decide](../6-live-input.md#tip-or-eraser). The reference also has an Erase button, which makes every input erase, so a mouse or a pen without an eraser end can erase too.

## Undo and redo

The simplest undo saves a copy of the whole layer before each stroke. At 48 MB a copy, fifty strokes is 2.4 GB. Instead, the painter's undo saves what changed:

* **A painting step** (a stroke, or clearing a layer) saves the touched tiles from **before** the change and from **after** it. Undo copies the "before" tiles back; redo copies the "after" tiles back. Both are exact copies, so undo and redo give the very same pixels (check L4), and the memory follows the size of the change: a 60-pixel stroke costs 64 KB, not 16 MB (check L5).
* **A layer step** (adding or deleting a layer, changing opacity or visibility) saves what is needed to reverse it: the layer object and its position, or the old and new values. Dragging an opacity slider should be **one** step, not one per movement, so the old value is taken when the drag starts and the step is recorded when it ends (check L6).
* **A memory budget.** When undo uses more than its budget (512 MB in the reference), the oldest steps are dropped. Count everything history keeps alive: the tile copies of every step, **a deleted layer's whole buffer** (its undo step is the only thing still holding it), and the redo steps as well as the undo steps. Test the dropping on purpose with a deliberately small budget, or it never runs in a test (check L7).
* **No undo in the middle of a stroke.** The reference ignores undo and redo while the pen is down.

Saving "after" as well as "before" costs twice the memory but keeps redo exact without redrawing anything. A cheaper variant, used by the Codex build for [devnotes #75](https://github.com/TheSevenPens/devnotes/issues/75): keep only the other state, and on undo or redo swap the saved tiles with the layer's current ones. Redrawing the stroke from its samples would be smaller, but every brush, curve and smoothing setting would then have to be stored and replayed exactly.

## Checks

| Check | What it tests | Catches |
| --- | --- | --- |
| L1 | Red at 100% on a layer at 50% opacity, over white paper, gives (255, 128, 128) | Layer opacity ignored or applied twice |
| L2 | Erasing the top layer shows the blue layer below, while erasing and after; the top layer's alpha becomes 0 | An "eraser" that paints the paper color |
| L3 | Committing an airbrush stroke (stroke opacity 0.6, layer opacity 0.7) changes no pixel on screen by more than 2/255 | The live stroke composited differently from the committed one |
| L4 | Undo gives back the exact pixels; redo gives back the exact result | Undo that restores nothing, or restores the wrong tiles |
| L5 | A 60-pixel stroke on a 2048 × 2048 document stores at most a few tiles for undo | Saving the whole layer for every stroke |
| L6 | Layer opacity and adding a layer undo and redo too | Undo that only knows about pixels |
| L7 | 40 strokes under a 300 KB budget: the oldest are dropped, memory stays under the budget, undoing everything kept gives the exact state from before the oldest kept stroke, and redo gives the exact final state; a deleted layer is charged to the budget | Undo that grows without limit, a budget that never drops anything, or dropping that breaks the steps kept |
| PF6 | Composing a 256 × 256 region of three layers, and committing a long diagonal stroke | Slow compositing, or a commit that walks the bounding box |

### A long-session test

The checks above use small documents. To show that undo holds up in a real session, and to compare builds, run the same workload on every build ([devnotes #75](https://github.com/TheSevenPens/devnotes/issues/75)):

1. A 4000 × 3000 document with three visible layers. Replay the same 50 recorded strokes four times (Stroke Corpus works), spread over the picture and including long diagonals, and change a layer's opacity or visibility once between each round, so history holds both kinds of step. That is **203 edits**: 200 strokes and 3 layer changes.
2. Promise a depth, for example **at least the last 50 edits** (a stroke or a layer change each). Save a checkpoint of every layer's pixels and properties after edit 153. After edit 203, undo 50 and compare with that checkpoint; redo 50 and compare with the final state. Both must match exactly.
3. Record the budget, the peak bytes history used, how many steps it kept and how many it dropped. Say what the budget counts: the bytes history itself keeps (tiles, and layers kept alive by deleted-layer steps), not the whole program's memory. Run it again with a budget small enough to force dropping, and check the promised depth still holds.
4. Check the cost of deleting a layer on its own, on a **fresh** document with empty history: delete a full layer and check the budget counts its pixels. On a long history the budget may already be full, and a deletion that wrongly costs nothing can pass unnoticed (it did, in the first Windows run).

## Things that go wrong

* **Running out of memory** on a large document: float layers, a full-color stroke layer, or whole-layer undo copies.
* **The stroke changes color or darkness when the pen lifts.** The live stroke is composited differently from the committed one (L3).
* **The eraser shows white over a lower layer.** It paints the paper color instead of removing paint (L2).
* **A freeze when the pen lifts** after a long stroke: commit and undo walk the bounding box instead of the touched tiles.
* **Undo is a slider's worth of steps.** Each slider movement recorded separately (L6).
