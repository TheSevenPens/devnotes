---
description: >-
  Draft. The spec for stage 5A of the agent-build exercise - vector layers and
  the vector eraser - strokes drawn with every brush, their marks recorded, and
  fitted on pen-up, drawn at the document's res
---

# Stage 5A: vector layers and the vector eraser

> **Draft.** Its guide pages are written ([Part 5](../vectors/), pages 17 and 18). Review them, and this spec, before briefing an agent.

**Folder:** `stage-5a/` · **Starts from:** your own `stage-4b-done` tag · **Ends with:** `stage-5a-done` · **Overview:** [Stage 5](stage-5-vector-layers.md)

## What it is for

An inker draws lines on a vector layer with the same brushes as anywhere else, then cleans them up with the vector eraser: overshoots trimmed back to the crossing with one touch, a wrong line removed whole, a gap cut where a line passes behind another. Saved and reopened, the lines are still lines.

**The workflow it must support:** on a sketch layer at 30%, add a vector layer, and turn on the path display; ink a figure with a pressure brush and a textured pencil, crossing lines deliberately at the joints; with _erase up to intersection_, trim every overshoot past a crossing; with _whole line_, remove a stray stroke; with _touched part only_, cut a gap where an arm passes behind the body; undo and redo each swipe; mark the sketch's vector layer as reference and trim against its lines; save, close, reopen: every stroke is a stroke, and erasing still works.

## Read first

1. [Part 5 overview](../vectors/).
2. [17. Vector layers](../vectors/17-vector-layers.md).
3. [18. Vector erasers](../vectors/18-vector-erasers.md).
4. [15. The file format](../documents/15-the-file-format.md#layer-types-to-come-vector-layers-text), again, for how a vector layer is saved.

## The screen

4B's screen, with these additions:

| Element                                                     | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Layer → New vector layer (and a button in the Layers panel) | A vector layer above the current one. Its row shows a vector marker beside its thumbnail. Opacity, blend mode, visibility, locks, clipping, masks, groups and reordering work as for pixel layers                                                                                                                                                                                                                                                                                                                                                                               |
| View → Show vector paths                                    | The path display of [page 17](../vectors/17-vector-layers.md#showing-the-paths): each stroke's centre line, one CSS pixel wide, over the ink, with anchors as small squares when zoomed in enough. Remembered between visits. The path color, and _current layer only_ or _all vector layers_, in the app's settings                                                                                                                                                                                                                                                            |
| Reference (in the layer menu)                               | Marks a layer as a reference layer, shown on its row. Used by the eraser's scope (and in 5B by the fill bucket)                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Brushes on a vector layer                                   | Every painting brush draws vector strokes. Brushes that cannot (Smudge, Blender: they need the pixels below) are greyed out on a vector layer, saying why                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Eraser on a vector layer                                    | The vector eraser. Its tool options gain **Mode** (Whole line, Up to intersection, Touched part only) and, for Up to intersection, **Scope** (Current layer, With reference layers, All vector layers). A brush in erase mode, and the pen's eraser end, use the same vector eraser. The eraser end takes over from **any** tool (Fill, selection, shape, eyedropper) while it is near the screen, shown by Eraser highlighted in the tools, and the chosen tool comes back when the pen is turned round ([page 18](../vectors/18-vector-erasers.md#rules-for-all-three-modes)) |
| Layer → Rasterize (also in the layer menu)                  | Turns the vector layer into a pixel layer with the same picture. (Listed here because selections and transforms need it; 5B's object tool transforms strokes directly)                                                                                                                                                                                                                                                                                                                                                                                                          |
| Merge Down, with vector layers                              | A vector layer at Normal, full opacity, unclipped and without a mask, merged onto a vector layer: its strokes join the lower layer's and stay editable. Any other merge onto a vector layer rasterizes it first, and says so ([Merge Down](../../painting-app-ui/layer-management.md#merge-down))                                                                                                                                                                                                                                                                               |
| Selections and transforms on a vector layer                 | 3C's transform moves the selected strokes as strokes when every selected stroke is wholly inside the selection; otherwise it asks to rasterize first. With no selection, it moves every stroke on the layer, as strokes. Fill on a vector layer: not allowed, saying why                                                                                                                                                                                                                                                                                                        |

## Rules

* **Use the same reconstructed freehand path as pixel layers.** Capture its marks before fitting editable anchors. Run [CR4](../../processing-pen-data/curve-reconstruction.md#checks-for-every-platform) for raster and vector parity.
* **Record the marks (engine 2).** The vector stroke keeps the brush's marks, each at its dab distance, and draws them; the anchors fitted at pen-up are for editing and do not move the ink ([page 17](../vectors/17-vector-layers.md#recording-the-marks-engine-2)). Cutting keeps each piece's own marks. Files from engine 1 still draw by engine 1's rules.
* **Strokes are drawn by the brush engine** at the document's resolution, into the layer's tiles; nothing about compositing changes.
* **The live stroke looks the same as the fitted one:** fitted on pen-up within 0.5 px and 0.05 pressure; corners stay corners.
* **Nothing shifts that the artist did not touch:** cut pieces keep their exact line, dabs and scatter; strokes draw the same after saving and opening.
* **Erasing never adds a stroke.** Touching is by centre line; crossings are centre lines crossing; one swipe is one undo step, worked out from the strokes at pen-down.
* **Gaps cut by&#x20;**_**touched part only**_**&#x20;are square-ended,** so the ink gap is the eraser's width even on a line thicker than the eraser ([page 18](../vectors/18-vector-erasers.md#touched-part-only)).
* **Saved as `pw:type="vector"`**, with the strokes in the `pw:data` file, the picture in `src` and its `pw:src-crc`, as page 15 describes; the data file byte-for-byte the same for the same strokes. A file whose vector picture another app painted on opens with both: the vector layer, and the other app's picture as a hidden pixel layer above it.

## Left out

Shape tools, selecting strokes, control points, Connect, Simplify, filling up to the vector path (all 5B); highlighting before erasing; sharp-at-any-zoom display.

## Known limitations

As well as [stage 5's](stage-5-vector-layers.md#known-limitations): strokes cannot yet be edited after drawing, except by erasing (5B).

## How it is checked

1. **The guide's checks** for pages 17 and 18 (VS1–VS16, VE1–VE17), at six display scales, with script-made and trusted input; fault proofs. **Every earlier stage's checks again**, including with a vector layer in the document (compositing, export, saving).
2. **Tests that combine features:**
   * **The workflow** above, start to finish, with checks after each step.
   * **Live and fitted:** for strokes from Stroke Corpus recordings, the picture just before pen-up and just after the fit are identical, pixel for pixel: the vector layer draws the marks the brush made (engine 2). For engine 1 strokes still in old files, they may differ by at most what a 0.5 px move of the line explains.
   * **The same brushes:** a stroke from the same recording with the same brush on a pixel layer and on a vector layer gives the same picture (within the fitting tolerance), for each brush.
   * **The strokes, then the pixels:** after a swipe in each eraser mode, check the surviving strokes as data first: how many pieces, and that every point of each lies on the original's line, with the cut ends where the eraser crossed (within 0.5 px). Then check the pixels.
   * **Against a full repaint:** after each swipe, and after undo and redo, the layer matches a repaint of all its strokes from scratch, pixel for pixel, at two opacities.
   * **Nothing shimmers:** a scattered, textured stroke cut into pieces by _touched part only_ leaves every remaining pixel exactly as it was.
   * **The path display:** with it on, the export, `mergedimage.png` and the eyedropper are exactly as with it off; the path lies on the stroke's centre line on screen within half a CSS pixel at six zoom levels, rotated and mirrored; anchors appear only when zoomed in enough (or with the control point tool); panning a page of 2000 strokes with it on stays within the frame budget.
   * **Real input, zoomed out:** slow, shallow curves drawn with trusted pen input at Fit on a 4000 × 3000 document (so each CSS pixel is 2 to 3 document pixels) fit with a few anchors, and leave no ink outside a corridor round the pen's path.
   * **Light pressure, big brush:** a 50 to 60 px brush at 0.1 to 0.2 pressure, and tapered ends, look the same before and after the pen lifts: no beads.
   * **A tap and a traced line:** a tap with the pen makes a dot; a line drawn over a copy of itself (copy and paste in place) does not stop _up to intersection_ along its length: swiping across the pair removes both.
   * **A gap in a thick line:** _touched part only_ with a 10 px eraser across a 30 px line leaves an ink gap 10 px wide, square-ended.
   * **The eraser end over other tools:** with Fill, a selection tool, a shape tool and the eyedropper chosen in turn, the pen's eraser end erases, shows Eraser highlighted, and gives the chosen tool back afterwards.
   * **Thick meets thin:** a 150 px line trimmed where it crosses a 15 px line (as two strokes, and as one stroke crossing itself) leaves no ink past the thin line.
   * **Ink and paths together:** with the path display on, a fast eraser swipe across a thick stroke, with trusted input sending coalesced events, shows the ink and the path disappear in the same frame.
   * **Through the view:** erasing with trusted pen input in a rotated, flipped, zoomed view removes the line under the pen.
   * **Saving:** a document with vector layers using every eraser result (trimmed, split, opened shapes) saves and reopens with identical strokes and pixels; read with the extensions ignored, the layer is its picture.
3. **Speed:** inking on a vector layer is as fast as on a pixel layer (recording marks costs almost nothing: the Mac run fitted 4000 samples in about 1 ms at pen-up); fitting at pen-up stays within the pen-up limit of [Performance](../performance.md) (150 ms) for a long stroke; an eraser swipe across a page of 2000 strokes, **and a swipe of 120 samples across one thick 150 to 200 px stroke**, stay within the frame budget. Report the median and 95th-percentile frame times after the first frame (the first pays one-off costs), and count redraws: a swipe that rubs out one span redraws its stroke once, and pen-up redraws nothing. Say in the app's notes which work happens during the swipe (the preview) and which at pen-up (the cut and the repaint), and time both.
4. **The page starts** every way it is opened; the launcher's links work.
5. **The review comment** for 5A, as the brief asks.
6. **A real pen, at the end of the run:** the workflow above; Seven compares _up to intersection_ with Clip Studio Paint's on the same lines, including a trimmed loop (the app's trimmed end must follow its course, where Clip Studio Paint's bends), and _touched part only_ on a thick line with Clip Studio Paint's _Erase touched area_ (square ends or round). Every eraser check runs with each pen's eraser end too, and is skipped, saying so, for a pen without one.
