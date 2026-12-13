---
description: Draft. The spec for stage 3C of the agent-build exercise - selections and transforms - selecting with the pen, painting inside a selection, moving, scaling and rotating, the magic wand and the fill bucket.
---

# Stage 3C: selections and transforms

> **Draft, not ready for a run.** It depends on guide pages 11 to 13 of Part 3, which are not written yet ([Stage 3](stage-3-painter-depth.md#guide-pages-needed)).

**Folder:** `stage-3c/` · **Starts from:** your own `stage-3b-done` tag · **Ends with:** `stage-3c-done` · **Overview:** [Stage 3](stage-3-painter-depth.md)

## What it is for

Artists constantly fix proportions after the fact: select a head that came out too big and scale it down, move an arm, flip a face to check it. And they fill flat colours under lineart with a bucket. This part adds selecting, transforming and filling, on top of 3A's masks: a selection is a mask over the document, and every tool that changes pixels respects it.

**The workflow it must support:** on the inked drawing, lasso the head with the pen, scale it to 90% and rotate it a little, apply; flip the whole layer to check the drawing, flip it back; with the magic wand, select the inside of a shape on the ink layer; on a layer under the ink, fill the selection with flat colour, with gap closing so a small break in the line does not leak; paint shadows that stay inside the selection.

## Every element

### Selection tools

| Tool | What it does |
| --- | --- |
| Rectangle, ellipse | Drag to select. A modifier keeps it square or round, another draws from the centre |
| Lasso | Draw the outline with the pen; lifting closes it. A self-crossing outline is filled as the guide page says |
| Polygon | Tap corners; tap the first point (or double-tap) to close |
| Magic wand | Tap to select the connected area of similar colour, with a tolerance, from the current layer or all layers |
| Mode | New, add, subtract, intersect: as buttons on the tool bar, **and** as keyboard modifiers. A pen has no Shift key: the buttons must work alone |
| Options | Anti-aliased edges on or off; feather (a soft edge of N pixels) |
| Select menu | All, none, invert, grow and shrink by N pixels |

The selection is shown as "marching ants" on the overlay. Drawing them never touches the document canvas and never slows a stroke.

### With a selection

* **Every brush, the eraser, clear and fill change only pixels inside it**, and partly at soft or anti-aliased edges. On masks too.
* **Cut, copy and paste** within the app: paste makes a new layer above the current one, at the same place.

### Transform

| Element | What it does |
| --- | --- |
| Transform (Ctrl+T) | Puts a box with handles round the selection, or round the whole layer's paint if nothing is selected |
| Handles | Drag inside to move; corners to scale (a modifier or a toggle keeps proportions); a handle outside the box to rotate; flip buttons. Sized for a pen at every display scale and zoom |
| Numbers | Position, scale and angle as numbers you can type |
| Resampling | Nearest, bilinear, bicubic. Nearest by default for exact whole-pixel moves and 90° turns, bilinear otherwise; the choice is shown |
| Apply, cancel | Enter or a tap on Apply; Escape or Cancel. While transforming, the preview is drawn from the original pixels each time: quality is lost once, when applied. One undo step |

Moved pixels are clipped at the document's edges when applied. Say so.

### Fill bucket

| Setting | What it does |
| --- | --- |
| Reference | The current layer, or all visible layers (fill under lineart on another layer) |
| Tolerance | How different a colour can be and still be filled |
| Expand | Grow the fill by 0 to 4 pixels, under anti-aliased line edges |
| Close gaps | Off, or a gap size: gaps in lines up to that size are treated as closed for the fill |
| Anti-aliasing | The fill's edge, on or off |

## Rules

* **A selection is a mask** (3A's `shared/mask/`), not a list of shapes: once made, every tool multiplies by it.
* **Flood fills run without recursion** and finish on a 4000 × 3000 document within the guide's limit.
* **The view's mapping applies to every selection point and handle**: a lasso drawn in a rotated, flipped view selects exactly what was drawn round.

## Left out

Selection by colour range, quick-mask mode, saving selections, perspective and mesh transforms, liquify, transforming several layers at once, content-aware anything.

## How it is checked

1. **The guide's checks** for Part 3 pages 11 to 13, at six display scales, script-made and trusted input; fault proofs; **every earlier part's checks again**, since every brush now respects selections.
2. **Tests that combine features:**
   * **Shapes:** a rectangle, an ellipse and a self-crossing lasso each select exactly the pixels the geometry says, with anti-aliased edges partly selected; add, subtract and intersect give the expected unions.
   * **Inside only:** with a selection, a stroke of every brush (including Smudge), the eraser, clear and fill change no pixel outside it.
   * **Exact transforms:** moving by whole pixels and turning by 90° four times give back the original exactly; scaling to 50% and back with bilinear stays within a set tolerance; undo restores exactly.
   * **The fill workflow:** a closed shape fills exactly; a shape with a 3-pixel gap leaks without gap closing and does not with it set to 4; with expand 1, no light halo under anti-aliased lines.
   * **Through the view:** a lasso drawn with trusted pen input in a rotated, flipped view selects the area drawn round.
3. **Speed:** a magic wand and a fill on the full 4000 × 3000 document; dragging a large selection's transform preview at Fit; marching ants while painting (no extra cost to the stroke).
4. **The page starts** every way it is opened; the launcher's links work.
5. **The review comment** for 3C, and the review of stage 3 as a whole.
6. **A real pen, at the end of the run:** the workflow above; lassoing with the pen; the transform handles with the pen at a high display scale; the mode buttons without a keyboard.
