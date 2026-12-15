---
description: Layer 2. Paint, stroke and overlay layers, composited into one image, and only where something changed.
---

# Layer 2: Layers and compositing

**Code:** [reference/src/layers.js](reference/src/layers.js)

## What to build

Four surfaces of the same size, plus the composite:

| Layer | Holds | Why it is separate |
| --- | --- | --- |
| Background | The paper color | So paint layers can stay transparent |
| Paint | Finished strokes | The artwork |
| Stroke | The stroke being drawn | Lets a stroke have one opacity, however much its dabs overlap. Merged into paint when the pen lifts. |
| Overlay | The brush outline preview, debug marks | Never part of the artwork. Can be cleared at any time without repainting anything. |

The composite is rebuilt from these, bottom to top, source-over. It is rebuilt only inside a **dirty rectangle**: the union of everything that changed since the last frame. Rebuilding the whole image every frame is correct but becomes slow at high display scales.

**Committing a stroke without a stall.** When the pen lifts, the stroke layer is merged into paint. Do not do that by walking the stroke's whole bounding box: a long diagonal stroke has a huge, mostly empty box, and the frame stalls (36 to 107 ms in the Gemini build). Track which small tiles (for example 32 × 32 pixels) the stroke touched, and merge and clear only those. And do **not** mark the merged area dirty: merging the stroke into paint does not change what is on screen, so there is nothing to redisplay. Check it with PF2 ([Checks for each layer](performance.md#checks-for-each-layer)).

**Memory.** Five full-size float layers are large at high display scales (see [Layer 1](1-surface.md#things-that-go-wrong)). Two savings that keep the results identical: a solid paper color needs no buffer of its own, just a color used while compositing; and the composite does not need to be kept, because it can be written straight into the 8-bit pixels for the changed region as it is presented.

## The stroke layer and opacity

Dabs within one stroke overlap heavily: with spacing at 15% of the diameter, each pixel on the stroke's centre line is under six or seven dabs. If each dab is drawn at 50% opacity onto the paint layer, the stroke's centre comes out nearly opaque, and its edges, where fewer dabs overlap, come out lighter.

The reference draws dabs onto the stroke layer with a **max** blend at full opacity: each pixel keeps the highest coverage any dab gave it.

With premultiplied color, "max" is decided by **alpha**, and the winner replaces the **whole pixel**, not each channel on its own. For a dab of color `(r, g, b, a)` covering a pixel by `c`, its alpha there is `sa = a × c`. If `sa` is greater than the pixel's alpha, the pixel becomes `(r × c, g × c, b × c, sa)` (premultiplied: `r`, `g`, `b` already include `a`); otherwise it is left alone. Taking the maximum of each channel separately looks the same in black and white, and gives wrong colors as soon as two dabs differ in color or opacity. When the stroke is composited, its opacity is applied once. A 50% stroke is 50% everywhere. This is what most painting programs call stroke opacity, as opposed to flow.

If you want dab build-up (flow or airbrush), draw dabs with source-over at a low alpha instead. C3 then no longer applies.

Painting apps that offer both flow and opacity keep them apart. Moko, for one, draws each stroke into two one-channel coverage buffers: one with source-over, for flow, and one with max, for opacity. Coverage is the smaller of the two, and the color is applied only when the stroke is composited over the layer as it was before the stroke ([Moko's GPU canvas](../misc/moko-gpu-canvas.md#brush-dabs)). For a one-color stroke at full flow, that gives the same result as the max blend above.

## The overlay

The brush outline preview is drawn on the overlay: a circle at the pen position, sized to what the next dab would be. Clearing it means clearing its bounding box on the overlay and marking that box dirty. Paint is never touched, so the preview cannot leave marks.

**A second option: a separate canvas on top.** The software overlay is exact and easy to test, and it is cheap for a small circle. A large preview costs more: an outline bigger than the brush (such as a tilt or rotation guide) means rasterizing it, recompositing a larger dirty area and copying it to the screen every frame. The alternative is a transparent `<canvas>` placed exactly over the drawing canvas (`position: absolute`, `pointer-events: none`), sized from the same `device-pixel-content-box` and drawn with the browser's 2D drawing, mapped through the same document coordinates. The drawing layers are then never recomposited for the preview. The costs: the preview is drawn by the browser, not by your own arithmetic, so the exact checks do not apply to it; the two canvases must stay the same size and position at every scale and offset; and an overlay layer kept only for tests is code that no longer matches the app. Choose one and test the one you ship. In the Gemini build for [devnotes #61](https://github.com/TheSevenPens/devnotes/issues/61), a stacked canvas drew 200 large rotated ellipses in about 1 ms; the software overlay was not measured against it.

## Checks

| Id | Check | Catches |
| --- | --- | --- |
| C1 | 50% black paint over white paper composites to exactly 50% grey, fully opaque | Wrong compositing formula; premultiplied and straight alpha mixed up |
| C2 | The overlay changes the composite, and clearing it restores the composite exactly and leaves paint untouched | Previews leaking into the artwork |
| C3 | A stroke at 50% opacity, with dabs overlapping many times, is 50% everywhere | Opacity building up inside a stroke |
| C4 | Recomposing only the dirty rectangle gives the same pixels as recomposing everything | Dirty rectangles too small; stale pixels at their edges |

## Things that go wrong

* **Dirty rectangle too small.** A dab's coverage ramp extends half a pixel beyond its radius. Rectangles computed from the radius alone leave a faint ring of stale pixels. The reference pads every bound by one pixel and rounds outward.
* **Clearing the overlay before marking the old rectangle dirty.** The old outline stays on screen. Mark both the old and the new rectangle.
