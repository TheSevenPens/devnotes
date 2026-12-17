---
description: >-
  Part 3, page 6. Compositing a layer tree in a painting app's engine - isolated
  and pass-through groups, clipping, layer masks - with the live stroke right on
  every kind of layer, and a cache of the pi
---

# 6. Groups, clipping and masks

> **Read alongside this page:** [Layer management](../../painting-app-ui/layer-management.md#groups), which describes how groups, clipping and masks behave for the artist; [5. Blend modes and color](5-blend-modes-and-colour.md), for the formula every layer goes through; and [Performance](../performance.md), because this page is as much about speed as about pixels.

Part 2's document was a flat list of layers, put on the paper one after another. Artists organise layers into **groups**, **clip** layers to the one below so shading stays inside the flat color, and hide parts of a layer with a **mask** instead of erasing them. _Layer management_ describes how those behave; this page is about building them into the engine: getting the pixels right at 4000 × 3000, keeping the stroke in progress right on every kind of layer, and keeping strokes fast when there are many layers.

## Groups: isolated and pass-through

A group holds layers and other groups, so the stack becomes a **tree**. A group has its own opacity, blend mode and mask, and these mean different things depending on one setting:

* **Isolated.** The group's children are composited together first, onto a transparent picture of their own. The result is then put on the picture below **once**, with the group's opacity, blend mode and mask, like a single layer.
* **Pass-through.** The children go straight onto the picture below, as if the group were not there. The group's opacity and mask apply to each child. A pass-through group has no blend mode of its own.

![Two overlapping black squares in a group at 50% opacity on white. Isolated: grey everywhere, the overlap the same as the rest. Pass-through: the overlap darker.](../../.gitbook/assets/isolated-and-pass-through.png)

Where it shows: two overlapping black shapes in a group at 50%. Isolated, the overlap is the same 50% grey as the rest; pass-through, each shape is 50%, and where they overlap the result is 75% black (check GM1). Blend modes inside an isolated group blend only with the group's own content; inside a pass-through group, with everything below.

**Isolated groups cost memory and time:** each needs a picture of its own while it is being composited. The engine below makes one per isolated group per rectangle drawn, not per document.

## Compositing a tree as a list of steps

A tree is naturally composited by a recursive function. This guide does something slightly different, because it makes the cache later on this page simple: it turns the tree into a **flat list of operations** and runs them in order, with a **stack of pictures**:

| Operation | What it does                                                                                             |
| --------- | -------------------------------------------------------------------------------------------------------- |
| `push`    | An isolated group starts: put a new, transparent picture on the stack                                    |
| `layer`   | Composite a layer onto the top picture (page 5's two steps)                                              |
| `adjust`  | Change the top picture (an adjustment layer, page 7)                                                     |
| `pop`     | An isolated group ends: take its picture off the stack and composite it onto the one below, like a layer |

A pass-through group adds no operations of its own: its children's operations carry its opacity and mask with them. Hidden layers and groups add none at all. For a document of paper, a sketch, an isolated group of three color layers, a pass-through group and an ink layer, the list is `layer, push, layer, layer, layer, pop, layer, layer` and the stack never holds more than two pictures.

The list is rebuilt whenever the tree changes (a layer added, moved, hidden, a group switched between isolated and pass-through), which is cheap: it is a walk over the layers, not over the pixels.

## Clipping

A **clipped** layer is shown only where the layer below it has paint. The layer below is its **clipping base**; several layers in a row can clip to the same base. It is how artists shade: flat color on one layer, a multiply layer of shadow clipped to it, and the shadow can be painted freely without going over the edge.

![Flat color; a multiply layer of shadow on top, spilling over; the same shadow clipped to the flats, shown only inside the shape.](../../.gitbook/assets/clipping.png)

How the engine does it: when it composites a clipping base, it keeps the base's alpha (its own alpha times its mask) for the area being drawn. Each clipped layer above it then has its alpha multiplied by that kept alpha before step 2 of page 5. So at a pixel where the base is half transparent, the clipped layer shows at half strength (check GM2). Rules:

* **A hidden base hides the layers clipped to it.** They have nothing to clip to.
* **A group can be a base**, if it is isolated: its finished picture's alpha is the base. A pass-through group has no single picture of its own, so it cannot be a base.
* **A layer that is not clipped ends the run.** Clipped layers above it clip to it instead, if they are marked as clipped.
* **Only a layer or an isolated group can be a base.** An adjustment layer has no pixels, and a pass-through group has no picture of its own, so neither has an alpha to clip to. An adjustment that is not clipped ends the run like a layer; a layer marked clipped directly above it has no base and is not shown. The app should not offer _Clip_ there (grey it out), rather than let the artist make an invisible layer.
* **The base's opacity does not fade the clipped layers** in this reference: only the base's pixels and mask set where they show. Apps differ here. Decide, and say which you chose.

## Masks

A **mask** is a greyscale image attached to a layer, a group or an adjustment: white shows it, black hides it, grey partly. It multiplies the node's alpha in step 2, so it hides without deleting anything. Remove the mask, or paint it white again, and every pixel is back exactly as it was (check GM3). That is why artists prefer masks to erasing when they are not sure.

Store a mask like a layer, at document size, in 8 bits: 255 is fully shown. Then:

* **Painting on a mask** uses the same brushes as painting on a layer, with one difference: the brush paints grey, taken from the current color's lightness, instead of color. Always show whether the brush is painting the layer or its mask.
* **The eraser on a mask hides** (paints black) in this reference: erasing means "less of this layer here", whatever is being painted. This has not been checked against every app, and some let the artist choose; say what yours does.
* **A mask can be disabled** (Shift-click its thumbnail, in most apps): it stays, unchanged, but is not applied, so the artist can compare with and without it. Keep it as a flag on the node, and save it ([page 15](../documents/15-the-file-format.md#the-apps-extensions)).
* **A mask on an isolated group** hides the group's finished picture; on a pass-through group, it applies to each child; on an adjustment, it sets where the adjustment applies (page 7).

## The stroke in progress, on every kind of layer

Part 2's rule still holds: **what the artist sees while painting is what they get when the pen lifts.** Part 2 kept the stroke in a separate coverage mask and composited it into its layer on the fly, so the live picture matched the committed one (check L3). With blend modes, groups, clipping and masks, the stroke must go in at exactly the place in the tree where it will end up:

* **Into the layer's own pixels**, before that layer is blended and before its group is composited, not on top of the finished picture. A stroke drawn on top would look normal while painting and turn into multiply, or vanish outside the clipping base, when the pen lifts.
* **Into the mask**, when painting a mask: the live mask value is the stored one with the stroke applied, used wherever the mask is.
* **Through every alpha lock, clip and group above it**, exactly as when committed.

The way to make this automatic: give the compositing code one function that returns a layer's pixel (and one for a mask's value), and have it apply the stroke in progress when asked about the layer being painted. Committing then calls the same function and stores the result. Check GM4 paints in nine places (a clipping base, a clipped multiply layer, a clipped layer with the eraser, a child of a pass-through group, a group's mask, a layer's mask, an alpha-locked layer, the bottom layer under an adjustment, the top layer) and compares the screen before and after the pen lifts: at most 2 of 255 apart, from rounding to 8 bits on commit.

## Caching the picture below the layer being painted

Every frame of a stroke, the area the brush touched must be composited again. In Part 2 that meant three layers. Now an artist may have 30, with groups, clipped layers and adjustments, and compositing all of them for every changed pixel, every frame, is too slow at large brush sizes.

But while a stroke is painted, only one thing changes: the layer (or mask) being painted. **Everything composited before it is the same every frame.** So:

1. **When the stroke starts**, find the first operation in the list that reads the node being painted: its layer operation, or the operation of anything clipped to it or masked by it. Run the operations before it once, over the whole document, and keep the resulting state: **the whole stack of pictures** (one for each isolated group still open at that point), **and, for each of them, the alpha of its clipping base** if a clip run is open there. Painting a clipped layer inside a group, the operation it resumes from is the clipped layer's own, after its base: without the base's alpha, the resumed layer would clip to nothing.
2. **Each frame**, for the area the brush touched, copy that area out of the kept stack and run only the remaining operations.

Because the operations are a flat list, "the state before operation k" is just the stack after running operations 0 to k − 1. Resuming from it gives **exactly** the same picture as compositing everything (check GM5 compares them value for value, in all nine places).

How much it saves depends on where the layer is. In check GM5's document of nine operations, painting the top layer runs 1 of them per frame; a child of a pass-through group, 3; a layer near the bottom, all 9. Everything **above** the painted layer still runs every frame, because blend modes are not associative: a multiply layer above needs to know what is below it, which is what is changing. (If every layer above were normal, with no adjustments, the layers above could be cached as one picture too; most apps' documents are not like that.)

**When to throw the cache away:** whenever anything before the painted layer changes (another layer edited, the tree changed, a layer below hidden), and at the start of every stroke on a different layer. Building it costs one full composite of the layers below, once, at pen-down. For a large document, build it a tile at a time as the brush reaches each tile, so the first frame does not stall.

**Only the stroke's area, inside a tile.** Change tracking marks whole tiles dirty, but a dab touches only part of a tile. Recomposite only the area the stroke changed, and keep the rest of the tile's screen pixels as they were. In the Windows track's stage 3A, with 17 blend modes on a 12-layer document, this cut the slowest frames at Fit from 6.95 ms to 1.36 ms. It invites one bug: a pixel left stale because the area was worked out wrong. Check it with a second stroke that changes a different part of an already-dirty tile.

**Specify the cache four ways, and measure each:** how long it takes to build cold (at pen-down, or tile by tile), how much memory it takes, what throws it away, and what a stroke costs once it is warm. A count of cache hits alone misses stale pixels, so also test that each of these leaves the screen exactly equal to a full composite: a cancelled stroke, a blend-mode preview, an edit to a mask, and a stroke that repaints a different pixel of a tile the cache already holds.

**Memory.** A kept picture at 4000 × 3000 in 32-bit floats is 192 MB; one per open isolated group on the way down to the painted layer. Keeping it in 8 bits per channel instead (48 MB each) costs at most 1/255 on screen (check GM6), which is what most apps accept. Keep it only for tiles the stroke has reached, if memory is tight.

## The eraser in a tree

Erasing removes paint from the layer being painted, as in Part 2, wherever that layer is: inside a group, clipped, or under an adjustment. On a clipping base, erasing also removes what is clipped to it there, because the base's alpha is what shows them. On a clipped layer, it removes only that layer's paint. On a mask, it hides (above).

## Checks

From the [compositing reference](../reference-compositing/):

| Check | What it tests                                                                                                                              | Catches                                                                            |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------- |
| GM1   | A group at 50%: isolated gives 0.5 at the overlap, pass-through 0.25                                                                       | Groups always treated one way                                                      |
| GM2   | A clipped multiply layer shows only where its base has paint, at the base's alpha; a hidden base hides it; an isolated group can be a base | Clipping that ignores the base, or uses only "has paint or not"                    |
| GM3   | A mask of 0, 128 and 255 shows none, half and all; removing it restores every pixel; the eraser on a mask hides                            | Masks ignored; masks that change the pixels; the eraser revealing                  |
| GM4   | The live stroke is within 2/255 of the committed one, in nine places in the tree                                                           | The stroke drawn on top of the picture, or a mask stroke not shown until committed |
| GM5   | Resuming from the cache gives exactly the full composite, running only the operations from the painted node on                             | A cache that starts one step too late, or misses a clipped or masked dependency    |
| GM6   | A cache kept in 8 bits stays within 1/255                                                                                                  | A cache stored too coarsely                                                        |

## Things that go wrong

* **Drawing the live stroke on top of everything.** It looks right on a normal layer at the top of the stack, and wrong everywhere else: a multiply layer looks normal until the pen lifts, a clipped layer spills over until the pen lifts.
* **Isolated and pass-through confused.** Lowering a group's opacity darkens the overlaps (pass-through) when the artist expected the group to fade as one (isolated). Show which a group is.
* **A clip that uses only "is there paint".** Soft edges of the base then show the clipped layer at full strength.
* **A mask that deletes.** Applying a mask to the pixels as soon as it is painted makes it an eraser with extra steps.
* **Recompositing every layer for every frame of a stroke.** Fine with three layers; with 30 and a large brush, it is the frame budget gone. Cache what is below.
* **A cache that is not thrown away** after a layer below changes: the picture shows the old version until the stroke ends.
