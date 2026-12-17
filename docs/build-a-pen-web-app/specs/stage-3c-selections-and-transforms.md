---
description: >-
  Draft. The spec for stage 3C of the agent-build exercise - selections and
  transforms - selecting with the pen, painting inside a selection, moving,
  scaling and rotating, the magic wand and the fill bu
---

# Stage 3C: selections and transforms

> **Draft.** Its guide pages are written ([Part 3](../painter-depth/), pages 11 to 13). Review them, and this spec, before briefing an agent.

**Folder:** `stage-3c/` · **Starts from:** your own `stage-3b-done` tag · **Ends with:** `stage-3c-done` · **Overview:** [Stage 3](stage-3-painter-depth.md)

## What it is for

Artists constantly fix proportions after the fact: select a head that came out too big and scale it down, move an arm, flip a face to check it. And they fill flat colors under lineart with a bucket. This part adds selecting, transforming and filling, on top of 3A's masks: a selection is a mask over the document, and every tool that changes pixels respects it.

**The workflow it must support:** on the inked drawing, lasso the head with the pen, scale it to 90% and rotate it a little, apply; flip the whole layer to check the drawing, flip it back; with the magic wand, select the inside of a shape on the ink layer; on a layer under the ink, fill the selection with flat color, with gap closing so a small break in the line does not leak; paint shadows that stay inside the selection.

## Read first

1. [11. Selections](../painter-depth/11-selections.md).
2. [12. Transforms](../painter-depth/12-transforms.md).
3. [13. Fill](../painter-depth/13-fill.md).
4. [Selection and transform tools](../../painting-app-ui/selection-and-transform-tools.md), for the tools and the transform box.

## Every element

In the shell ([The app shell](../../painting-app-ui/app-shell.md)): a new **Select** menu; **Select**, **Fill** and **Transform** join the Tools section, Select remembering which of its shapes was used last; each tool's options appear in the Tool options section, which never changes the canvas's position.

### Selection tools

| Tool               | What it does                                                                                                                                                                                                                                      |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rectangle, ellipse | Drag to select. A modifier keeps it square or round, another draws from the centre                                                                                                                                                                |
| Lasso              | Draw the outline with the pen; lifting closes it. A self-crossing outline, or one drawn twice round, selects everything it encloses (the non-zero rule)                                                                                           |
| Polygon            | Tap corners; tap the first point (or double-tap) to close                                                                                                                                                                                         |
| Magic wand         | Tap to select pixels of similar color. Settings: tolerance; **contiguous** (only the area connected to where you tapped) or not (every matching pixel on the layer); sample the current layer or all layers                                       |
| Mode               | New, add, subtract, intersect: as buttons on the tool bar, **and** as keyboard modifiers. A pen has no Shift key: the buttons must work alone                                                                                                     |
| Options            | Anti-aliased edges on or off; feather (a soft edge of N pixels)                                                                                                                                                                                   |
| Select menu        | All (Ctrl+A), none (Ctrl+D), **reselect** (Ctrl+Shift+D: brings back the last selection after _none_, so a stray deselect never loses a careful lasso), invert (Ctrl+Shift+I), grow and shrink by N pixels, feather, hide the selection's outline |

The selection is shown as "marching ants" on the overlay. Drawing them never touches the document canvas and never slows a stroke.

### With a selection

* **Every brush, the eraser, clear and fill change only pixels inside it**, and partly at soft or anti-aliased edges. On masks too.
* **Cut, copy and paste** within the app: paste makes a new layer above the current one, at the same place.

### Transform

| Element            | What it does                                                                                                                                                                                    |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Transform (Ctrl+T) | Puts a box with handles round the selection, or round the whole layer's paint if nothing is selected                                                                                            |
| Handles            | Drag inside to move; corners to scale (a modifier or a toggle keeps proportions); a handle outside the box to rotate; flip buttons. Sized for a pen at every display scale and zoom             |
| Numbers            | Position, scale and angle as numbers you can type                                                                                                                                               |
| Resampling         | Nearest, bilinear, bicubic. Nearest by default for exact whole-pixel moves and 90° turns, bilinear otherwise; the choice is shown                                                               |
| Apply, cancel      | Enter or a tap on Apply; Escape or Cancel. While transforming, the preview is drawn from the original pixels each time: quality is lost once, when applied. One undo step                       |
| The selection      | Moves with the pixels: on Apply, the selection is transformed too, so its outline still surrounds what was moved; on Cancel, it is restored                                                     |
| Pivot              | By default the centre of the box, **rounded to a pixel corner**, so quarter turns are exact for odd sizes too ([Resampling](../painter-depth/12-transforms.md#resampling))                      |
| Speed              | Large selections drag smoothly: the preview may be drawn by the graphics card while dragging, with the exact resampling on release and Apply ([Speed](../painter-depth/12-transforms.md#speed)) |

**While transforming, the selection floats.** It can be dragged off the document's edge and back, scaled and rotated, as often as you like, and nothing is lost until you apply. **Applying clips it at the document's edges**: anything outside is gone. If any pixels would be cut off, say so in the transform's bar before Apply (for example "12% of the selection is outside the canvas and will be cut off"). This is a known limitation, below.

### Fill bucket

| Setting       | What it does                                                                                                                                                         |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Reference     | The current layer, or all visible layers (fill under lineart on another layer)                                                                                       |
| Tolerance     | How different a color can be and still be filled                                                                                                                     |
| Expand        | Grow the fill by 0 to 4 pixels, under anti-aliased line edges                                                                                                        |
| Close gaps    | A gap size, **on by default** (a few pixels), or off: gaps in lines up to that size are treated as closed for the fill. Essential for flats under hand-drawn lineart |
| Anti-aliasing | The fill's edge, on or off                                                                                                                                           |

## Rules

* **A selection is a mask** (3A's `shared/mask/`), not a list of shapes: once made, every tool multiplies by it.
* **Flood fills run without recursion** and finish on a 4000 × 3000 document within the guide's limit.
* **A selection limits where a fill writes, not where it spreads.** The fill finds its area on the reference as if there were no selection (closing gaps and expanding), then multiplies what it writes by the selection, as [Fill](../painter-depth/13-fill.md#the-basic-fill) says. So two selected islands joined by an unselected corridor of the same color both fill from one tap, and the corridor does not.
* **Nothing on the layer changes until Apply.** Moving, turning and scaling change the floating copy only; Cancel puts back every pixel.
* **The clipping warning counts every pixel that would be lost,** soft edges included (any floating pixel with alpha above zero that would land outside the canvas), and says how much is cut before Apply.
* **The marching ants run only while an outline is shown.** Their timer stops when the selection is hidden, cleared or replaced by a transform's box, so an idle app does no work.
* **The view's mapping applies to every selection point and handle**: a lasso drawn in a rotated, flipped view selects exactly what was drawn round.

## Left out

Selection by color range, quick-mask mode, saving selections, perspective and mesh transforms, liquify, transforming several layers at once, content-aware anything.

## Known limitations

As well as stage 3's [known limitations](stage-3-painter-depth.md#known-limitations):

* **Pixels moved off the canvas are lost when a transform is applied.** Krita, Photoshop and Clip Studio Paint keep them; artists expect that, and losing them is the complaint most often made about Procreate. Here the selection floats until applied, so nothing is lost while you are still adjusting it, and the app warns before cutting anything off. Keeping them for good needs layers without fixed edges, planned as its own later stage.
* One layer is transformed at a time.

## How it is checked

1. **The guide's checks** for Part 3 pages 11 to 13 (SE1–SE5, TR1–TR5, FL1–FL5), at six display scales, script-made and trusted input; fault proofs; **every earlier part's checks again**, since every brush now respects selections.
2. **Tests that combine features:**
   * **Shapes:** a rectangle, an ellipse and a self-crossing lasso each select exactly the pixels the geometry says, with anti-aliased edges partly selected; add, subtract and intersect give the expected unions.
   * **Inside only:** with a selection, a stroke of every brush (including Smudge), the eraser, clear and fill change no pixel outside it.
   * **Floating, then clipping:** drag a selection half off the canvas and back before applying: every pixel is kept. Drag it half off and apply: the outside half is gone, the warning showed first, and undo restores it.
   * **Exact transforms:** moving by whole pixels and turning by 90° four times (about the nearest pixel corner) give back the original exactly; flipping 70 and 71 px boxes, both ways, reverses the pixel indices exactly (TR5, about the box's exact center); scaling to 50% and back with bilinear stays within a set tolerance; undo restores exactly.
   * **Preview, cancel, again:** turn a selection by 30° and cancel: every pixel is as before. Turn it again, scale it to 80% and apply: the result is the exact resampling of the original, whatever the preview showed. Undo: as before.
   * **Islands:** two selected squares joined by an unselected corridor of the same color, filled from one tap: both squares fill, the corridor does not.
   * **The fill workflow:** a closed shape fills exactly; a shape with a 3-pixel gap leaks without gap closing and does not with it set to 4; with expand 1, no light halo under anti-aliased lines.
   * **Through the view:** a lasso drawn with trusted pen input in a rotated, flipped view selects the area drawn round.
3. **Speed:** a magic wand and a fill on the full 4000 × 3000 document; a large selection's transform, timed in three parts: lifting it when the transform starts, each frame while dragging at Fit, and the exact resampling at the end; marching ants while painting (no extra cost to the stroke), and no timer running with no outline shown.
4. **The page starts** every way it is opened; the launcher's links work.
5. **The review comment** for 3C, and the review of stage 3 as a whole.
6. **A real pen, at the end of the run:** the workflow above; lassoing with the pen; the transform handles with the pen at a high display scale; the mode buttons without a keyboard.
