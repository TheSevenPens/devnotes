---
description: >-
  Part 3, page 12. Moving, scaling, rotating and flipping pixels - floating the
  selection while it is transformed, previews drawn from the original so quality
  is lost once, resampling (nearest, bilinear
---

# 12. Transforms

> **Read alongside this page:** [11. Selections](11-selections.md) (what is transformed), [1. The view](../painter/1-view.md) from Part 2 (the same kind of matrix, and the same choice between nearest and smooth resampling), and [Selection and transform tools](../../painting-app-ui/selection-and-transform-tools.md) (handles and buttons).

Artists fix proportions after the fact: scale down a head that came out too big, turn an arm, flip a face to check it. A **transform** moves, scales, rotates or flips the selected pixels (or a whole layer's). This page covers how to do it without losing quality or pixels.

## Lift, float, apply

1. **Lift** the selected pixels off the layer into a separate **floating** copy: the copy is the layer times the selection; the layer keeps the layer times `1 − selection`. With premultiplied pixels this splits soft edges cleanly between the two.
2. **Float:** while the artist drags handles, show the floating copy transformed, over the layer with its hole.
3. **Apply:** draw the transformed copy onto the layer, once. One undo step for the whole thing. **Cancel** puts the copy back as it was.

**The selection moves with the pixels.** On Apply, transform the selection mask the same way, so the marching ants still surround what was moved; on Cancel, restore it.

**Draw every preview from the original copy**, with the whole transform so far, not from the last preview. Resampling loses a little sharpness each time; drawn from the original, it is lost **once**, when applied. Scale to 50% and back to 100% before applying, and the pixels come back exactly; apply at 50% and scale the result back up, and they come back blurred (check TR3). For the same reason, keep the transform as numbers (move, scale, angle, flips, about a pivot) and combine them into one matrix for each preview.

## Resampling

A transformed pixel rarely lands exactly on a pixel. **Sample backwards**: for each pixel of the result, work out where it comes from in the original (by the inverse of the transform matrix) and read the original there. Three ways to read between pixels:

![Pixel art turned 30°: nearest is hard-edged and jagged; bilinear is smooth and softer; bicubic is smooth and sharper.](../../.gitbook/assets/resampling.png)

| Method       | What it does                                         | Good for                                       |
| ------------ | ---------------------------------------------------- | ---------------------------------------------- |
| **Nearest**  | The pixel the point falls in                         | Pixel art; whole-pixel moves and quarter turns |
| **Bilinear** | Mixes the four nearest pixels by distance            | General use; a little soft                     |
| **Bicubic**  | Mixes sixteen, with a curve that keeps edges sharper | Photos and painting; can overshoot, so clamp   |

For bicubic, the usual curve is _Catmull-Rom_: a pixel at distance `t` (in pixels, along one axis) from the sampled point gets weight

```
|t| ≤ 1:      1.5|t|³ − 2.5|t|² + 1
1 < |t| < 2: −0.5|t|³ + 2.5|t|² − 4|t| + 2
otherwise:    0
```

Apply it along x and along y, and multiply: sixteen pixels, sixteen weights.

Rules that apply to all three:

* **Resample premultiplied values.** Then a shape's soft edge against transparency keeps its color. Mixing straight color (divided by alpha) mixes in the "color" of transparent pixels, usually black, and leaves a dark fringe round everything transformed (check TR4 turns a red square 30° and finds every edge pixel still pure red).
* **Clamp bicubic.** It can overshoot below 0 or above 1 near hard edges; clamp alpha to 0 to 1, and each color channel to 0 to alpha.
* **Make the exact cases exact.** A move by whole pixels, and a turn by 90°, 180° or 270° about a pixel corner, map pixel centres onto pixel centres. **Put the default pivot on a pixel corner:** the centre of a selection 21 pixels wide is half-way through a pixel, and a quarter turn about it shifts everything half a pixel, blurring with bilinear. Round the centre to the nearest pixel corner. Use exact 0 and ±1 for those turns, not `Math.cos(Math.PI / 2)` (which is 6 × 10⁻¹⁷, not 0), and they come out exactly, with nearest and with bilinear (check TR1 moves and turns four times and compares to the last bit).
* **Shrinking a lot** with bilinear or bicubic skips pixels and can shimmer. For scales below about 50%, average the pixels each result pixel covers (or shrink in halves). The reference does not do this; note it if you rely on it.

Show which method is in use, and let the artist change it: pixel artists need nearest, everyone else smooth.

## Speed

Every preview resamples the whole floating copy. For a large selection that is a lot: the Gemini build resampled an 800 × 600 selection, turned, on the CPU, in about 51 ms a frame, about 20 frames a second while dragging.

**Preview fast, apply exactly.** While a handle is being dragged, draw the floating copy with the canvas's own `drawImage` and a transform: the graphics card does it in a fraction of a millisecond, with its own smoothing. When the drag stops, or on Apply, run the exact resampling described above. The preview then looks very slightly different from the result while moving, which artists do not notice; what is applied is exact. Measure a large selection being dragged, and log it.

## The canvas edge

Layers in this guide have fixed edges: the document's. Pixels transformed past the edge have nowhere to go. Two rules (stage 3's [known limitation](../specs/stage-3c-selections-and-transforms.md#known-limitations)):

* **While floating, nothing is lost.** The floating copy keeps all its pixels; a selection dragged off the canvas and back comes back whole (check TR2).
* **Applying cuts off what is outside**, and the app **warns first**, with how much will be lost: the fraction of the floating copy's paint whose pixels land outside (check TR2 moves a picture half off, expects a warning of about 50%, and finds half the paint kept). Undo restores it.

Artists expect pixels moved off the canvas to be kept, as Krita, Photoshop and Clip Studio Paint do; Procreate cuts them off, and its users lose work without noticing. Keeping them needs layers without fixed edges, stored as tiles anywhere: a later stage.

## The transform box

Show a box with handles round the floating pixels: corners to scale, edges to stretch, a handle outside to rotate, the inside to move. Each handle's position is a document point mapped through the view, so the box stays on the pixels whatever the zoom, turn or mirror. Details for pens are on [Selection and transform tools](../../painting-app-ui/selection-and-transform-tools.md).

## Checks

From the [selections reference](../reference-selections/):

| Check | What it tests                                                                                                            | Catches                                                                       |
| ----- | ------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------- |
| TR1   | A whole-pixel move and four quarter turns give back the original exactly, with nearest and bilinear                      | Off-by-half sampling; inexact quarter turns                                   |
| TR2   | A floating selection dragged off and back loses nothing; applied half off, half is kept, after a warning of about 50%    | No warning before cutting                                                     |
| TR3   | Scaling to 50% and back before applying is exact; applying at 50% and scaling up is not                                  | Previews drawn from the last preview (see below)                              |
| TR4   | A red square turned 30° stays pure red at its soft edges, with bilinear and bicubic                                      | Resampling straight color                                                     |
| TR5   | A flip equals the pixels reversed by index, exactly, in 70 and 71 px boxes, both ways; flipping twice gives the original | A flip one pixel off: flipping twice hides it, because two wrong flips cancel |

TR3 has no fault proof in the reference: the reference has no preview state for a fault to go in, because it always draws from the original. In an app, the fault is drawing each preview from the previous one; test it by previewing at 50% and then 100%, and comparing with the original.

## Things that go wrong

* **Each drag transforms the last result.** The picture blurs a little more with every adjustment.
* **A pivot in the middle of a pixel**, so quarter turns of odd-sized selections blur.
* **Exact resampling on every drag frame** of a large selection: correct, and too slow to drag smoothly.
* **Dark fringes** round transformed shapes: straight color resampled.
* **A 90° turn that is not exact**, from floating-point sine and cosine.
* **Pixels silently cut off** at the canvas edge on apply.
* **Nearest neighbour forced on everyone**, or smoothing forced on pixel artists.
