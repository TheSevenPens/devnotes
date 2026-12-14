---
description: Draft. The spec for stage 5A of the agent-build exercise - vector layers and the vector eraser - strokes drawn with every brush and fitted on pen-up, drawn at the document's resolution, the eraser in three modes with scope, reference layers, undo, saving and opening as strokes.
---

# Stage 5A: vector layers and the vector eraser

> **Draft.** Its guide pages are written ([Part 5](../vectors/README.md), pages 17 and 18). Review them, and this spec, before briefing an agent.

**Folder:** `stage-5a/` · **Starts from:** your own `stage-4b-done` tag · **Ends with:** `stage-5a-done` · **Overview:** [Stage 5](stage-5-vector-layers.md)

## What it is for

An inker draws lines on a vector layer with the same brushes as anywhere else, then cleans them up with the vector eraser: overshoots trimmed back to the crossing with one touch, a wrong line removed whole, a gap cut where a line passes behind another. Saved and reopened, the lines are still lines.

**The workflow it must support:** on a sketch layer at 30%, add a vector layer, and turn on the path display; ink a figure with a pressure brush and a textured pencil, crossing lines deliberately at the joints; with *erase up to intersection*, trim every overshoot past a crossing; with *whole line*, remove a stray stroke; with *touched part only*, cut a gap where an arm passes behind the body; undo and redo each swipe; mark the sketch's vector layer as reference and trim against its lines; save, close, reopen: every stroke is a stroke, and erasing still works.

## Read first

1. [Part 5 overview](../vectors/README.md).
2. [17. Vector layers](../vectors/17-vector-layers.md).
3. [18. Vector erasers](../vectors/18-vector-erasers.md).
4. [15. The file format](../documents/15-the-file-format.md#layer-types-to-come-vector-layers-text), again, for how a vector layer is saved.

## The screen

4B's screen, with these additions:

| Element | What it does |
| --- | --- |
| Layer → New vector layer (and a button in the Layers panel) | A vector layer above the current one. Its row shows a vector marker beside its thumbnail. Opacity, blend mode, visibility, locks, clipping, masks, groups and reordering work as for pixel layers |
| View → Show vector paths | The path display of [page 17](../vectors/17-vector-layers.md#showing-the-paths): each stroke's centre line, one CSS pixel wide, over the ink, with anchors as small squares when zoomed in enough. Remembered between visits. The path colour, and *current layer only* or *all vector layers*, in the app's settings |
| Reference (in the layer row's menu) | Marks a layer as a reference layer, shown on its row. Used by the eraser's scope (and in 5B by the fill bucket) |
| Brushes on a vector layer | Every painting brush draws vector strokes. Brushes that cannot (Smudge, Blender: they need the pixels below) are greyed out on a vector layer, saying why |
| Eraser on a vector layer | The vector eraser. Its tool options gain **Mode** (Whole line, Up to intersection, Touched part only) and, for Up to intersection, **Scope** (Current layer, With reference layers, All vector layers). A brush in erase mode, and the pen's eraser end, use the same vector eraser |
| Layer → Rasterize | Turns the vector layer into a pixel layer with the same picture. (Listed here because selections and transforms need it; 5B's object tool transforms strokes directly) |
| Selections and transforms on a vector layer | 3C's transform moves the selected strokes as strokes when every selected stroke is wholly inside the selection; otherwise it asks to rasterize first. Fill on a vector layer: not allowed, saying why |

## Rules

* **Strokes are drawn by the brush engine** at the document's resolution, into the layer's tiles; nothing about compositing changes.
* **The live stroke looks the same as the fitted one:** fitted on pen-up within 0.5 px and 0.05 pressure; corners stay corners.
* **Nothing shifts that the artist did not touch:** cut pieces keep their exact line, dabs and scatter; strokes draw the same after saving and opening.
* **Erasing never adds a stroke.** Touching is by centre line; crossings are centre lines crossing; one swipe is one undo step, worked out from the strokes at pen-down.
* **Saved as `pw:type="vector"`**, with the strokes in the `pw:data` file, the picture in `src` and its `pw:src-crc`, as page 15 describes; the data file byte-for-byte the same for the same strokes. A file whose vector picture another app painted on opens with both: the vector layer, and the other app's picture as a hidden pixel layer above it.

## Left out

Shape tools, selecting strokes, control points, Connect, Simplify, filling up to the vector path (all 5B); highlighting before erasing; sharp-at-any-zoom display.

## Known limitations

As well as [stage 5's](stage-5-vector-layers.md#known-limitations): strokes cannot yet be edited after drawing, except by erasing (5B).

## How it is checked

1. **The guide's checks** for pages 17 and 18 (VS1–VS5, VE1–VE9), at six display scales, with script-made and trusted input; fault proofs. **Every earlier stage's checks again**, including with a vector layer in the document (compositing, export, saving).
2. **Tests that combine features:**
   * **The workflow** above, start to finish, with checks after each step.
   * **Live and fitted:** for strokes from Stroke Corpus recordings, the picture just before pen-up and just after the fit differ by at most what a 0.5 px move of the line explains.
   * **The same brushes:** a stroke from the same recording with the same brush on a pixel layer and on a vector layer gives the same picture (within the fitting tolerance), for each brush.
   * **Nothing shimmers:** a scattered, textured stroke cut into pieces by *touched part only* leaves every remaining pixel exactly as it was.
   * **The path display:** with it on, the export, `mergedimage.png` and the eyedropper are exactly as with it off; the path lies on the stroke's centre line on screen within half a CSS pixel at six zoom levels, rotated and mirrored; anchors appear only when zoomed in enough (or with the control point tool); panning a page of 2000 strokes with it on stays within the frame budget.
   * **Through the view:** erasing with trusted pen input in a rotated, flipped, zoomed view removes the line under the pen.
   * **Saving:** a document with vector layers using every eraser result (trimmed, split, opened shapes) saves and reopens with identical strokes and pixels; read with the extensions ignored, the layer is its picture.
3. **Speed:** inking on a vector layer is as fast as on a pixel layer; fitting at pen-up stays within the pen-up limit of [Performance](../performance.md) (150 ms) for a long stroke; an eraser swipe across a page of 2000 strokes stays within the frame budget.
4. **The page starts** every way it is opened; the launcher's links work.
5. **The review comment** for 5A, as the brief asks.
6. **A real pen, at the end of the run:** the workflow above; Seven compares *up to intersection* with Clip Studio Paint's on the same lines, including a trimmed loop (the app's trimmed end must follow its course, where Clip Studio Paint's bends).
