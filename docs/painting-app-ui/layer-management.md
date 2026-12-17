---
description: >-
  How a layer stack behaves as an artist changes it - identity, visibility,
  locks, alpha lock, opacity and blend modes, the paper, adjustment layers and
  groups - with an operation table, a panel wirefra
---

# Layer management

[Layers, eraser and undo](../build-a-pen-web-app/painter/2-layers-and-undo.md) in the pen web app guide covers how layers are **stored and drawn**: memory, the stroke mask, compositing, a real eraser, undo. This page covers how a layer stack **behaves** as the artist changes it: what each operation does in each state, the panel that controls it, and the richer kinds of layer (adjustment layers, groups) that real painting apps have.

Every rule here is checked by a small [layer stack model](layer-stack-reference/): a plain JavaScript module with no user interface, and 11 checks with pixels worked out by hand. Read it with this page; the rules carry over unchanged to a full-size app.

## Start with an example

The artist paints on a layer called _Ink_, duplicates it, drags the copy below _Ink_, then erases part of the copy.

| After               | Stack, top first | Selected | What the artist sees                                                                              |
| ------------------- | ---------------- | -------- | ------------------------------------------------------------------------------------------------- |
| Paint on Ink        | Ink              | Ink      | The paint                                                                                         |
| Duplicate           | Ink copy, Ink    | Ink copy | No change: the copy is identical and on top                                                       |
| Drag the copy below | Ink, Ink copy    | Ink copy | No change: _Ink_ now covers the copy                                                              |
| Erase on the copy   | Ink, Ink copy    | Ink copy | **No change**, because _Ink_ is on top and still has its paint. Hide _Ink_ to see the erased copy |

Every undo must step back exactly one row, and every redo forward one, restoring the stack order, every pixel and the selection (check LM1).

**Layers need stable identities.** Give every layer an id when it is made, and never reuse or change it. Names change (renaming), and positions change (dragging), so neither can identify a layer. History steps should hold the layer itself, or its id, never "the third layer". A history that records every structural change exactly could look layers up by position and still work, but one structural change left out of the history (or recorded slightly wrong) makes every older step hit the wrong layer. Check LM2 paints on _A_, moves _A_ above _B_, then undoes and redoes both; its fault test, where moving is left out of the history, fails it.

## What each operation does

| Operation                            | Normal layer      | Hidden layer                | Locked layer                          | Alpha-locked layer                                       |
| ------------------------------------ | ----------------- | --------------------------- | ------------------------------------- | -------------------------------------------------------- |
| Paint                                | Paints            | **Refused**, with a message | **Refused**, with a message           | Changes color only where there is paint; alpha unchanged |
| Erase                                | Removes paint     | Refused                     | Refused                               | **Nothing**: erasing would change alpha                  |
| Clear                                | Empties the layer | Refused                     | Refused                               | Refused (it would change alpha)                          |
| Rename, reorder, opacity, blend mode | Yes               | Yes                         | Yes (they do not change its pixels)   | Yes                                                      |
| Show or hide, lock or unlock         | Yes               | Yes                         | Yes                                   | Yes                                                      |
| Delete                               | Yes               | Yes                         | Yes (in this model; some apps refuse) | Yes                                                      |

* **Refused edits change nothing and add nothing to the history,** and the app says why next to the canvas, highlighting the layer ("Sketch is locked"). The artist should never have to wonder whether the pen stopped working (check LM3).
* **Why refuse painting on a hidden layer?** Because the artist cannot see what they are doing. Some apps allow it; refusing is the safer default.
* **Locks and visibility inherit through groups.** A layer in a locked group is locked; a layer in a hidden group is hidden (LM3, LM5).

## Visibility, lock and alpha lock

* **Visibility** decides whether a layer is drawn and exported. Its pixels are kept.
* **Each layer keeps its own visibility flag,** and what the artist sees is "visible, and every group above it visible". Hiding a group and showing it again brings back only the children that were visible on their own; a child the artist hid stays hidden (LM5).
* **Lock** protects a layer's pixels. It does not stop reordering, renaming or changing opacity, which do not touch pixels.
* **Alpha lock** (Photoshop calls it "lock transparent pixels") allows painting **only where there is already paint**, and keeps every pixel's alpha exactly, including soft edges. It is how artists recolor line art: lock alpha, paint over it with a new color. Check LM4 recolors pixels at alpha 0, 0.5 and 1 and confirms all three alphas are unchanged and the half-transparent pixel took the new color.

## Opacity and blend modes

* **Layer opacity** scales how much a layer contributes to the picture. It does not change the layer's pixels: a layer at 0% still holds its artwork and can be brought back. It is different from **brush opacity** (how strong one stroke is) and **flow** (how much each dab adds) ([Opacity, flow and build-up](../build-a-pen-web-app/5-brush-engine.md#opacity-flow-and-build-up)).
* **Blend modes** decide how a layer's color combines with what is below. The W3C Compositing and Blending specification defines them, and browsers implement the same ones for CSS and canvas, so following it keeps an app's results predictable. Two steps:
  1. Blend the colors: `mixed = (1 − αb) × Cs + αb × B(Cb, Cs)`, where `Cb` is the color below, `Cs` the layer's color, `αb` the alpha below, and `B` the mode.
  2. Put the result over what is below with ordinary "source over", using the layer's alpha times its opacity.
* **Every mode** a painting app usually has, with worked values, how they work on 8-bit layers, and sRGB against linear light: [Blend modes and color](../build-a-pen-web-app/painter-depth/5-blend-modes-and-colour.md). Groups, clipping and masks in a full-size engine: [Groups, clipping and masks](../build-a-pen-web-app/painter-depth/6-groups-clipping-and-masks.md).
* **Three modes, with known pixels** (check LM8):

| Mode     | B(Cb, Cs)         | 50% grey on opaque red | At 50% layer opacity | On a transparent backdrop |
| -------- | ----------------- | ---------------------- | -------------------- | ------------------------- |
| Normal   | Cs                | (0.5, 0.5, 0.5)        | (0.75, 0.25, 0.25)   | Grey                      |
| Multiply | Cb × Cs           | (0.5, 0, 0)            | (0.75, 0, 0)         | Grey                      |
| Screen   | Cb + Cs − Cb × Cs | (1, 0.5, 0.5)          |                      | Grey                      |

The last column is why step 1 has the `(1 − αb)` term: on an empty area, a blend mode has nothing to blend with, and the layer simply shows its own color. Leaving that term out makes a multiply layer turn black wherever nothing is under it; the fault test for LM8 does exactly that.

## The paper

The background "paper" is better as a **color, not a bitmap**: no memory, nothing to paint on by accident. Show its color, let the artist hide it and change its color, and never let it be painted.

**Hidden, the paper shows the transparency checkerboard,** inside the document's edges: squares of white and light grey (8 × 8 document pixels in the reference). Never the plain grey around the document: then the document seems to vanish, and transparent pixels cannot be told from the area outside it.

**Its color can be changed,** by double-clicking its swatch in the layer list, as in Clip Studio Paint, which opens a color picker. This is a working tool as much as an artistic one:

* **A loud paper finds missed pixels.** After a fill, a paper of bright fuchsia makes every pixel the fill missed stand out. On white they are nearly invisible.
* **A dark paper shows light strokes,** and strokes whose edges fade into white.

The paper's color is part of the document, saved with it; changing it is not an undo step (it changes no paint). It matters for export:

* **Export on paper:** what is on screen.
* **Export with transparency:** the paper is left out. Empty areas are transparent, partly painted areas partly transparent, and **paint the artist made white stays opaque white**, which a "make white transparent" shortcut would wrongly remove (check LM10).

## Importing an image

An imported image becomes a **new layer**, above the current one, in one undo step. Three details:

* **Convert to premultiplied alpha on the way in.** A canvas's `getImageData` (and a decoded PNG) gives **straight** alpha: the color is stored as if fully opaque, with alpha beside it. A layer store like the guide's is **premultiplied**: the color is already multiplied by alpha ([Layers, eraser and undo](../build-a-pen-web-app/painter/2-layers-and-undo.md)). Copy straight values into a premultiplied layer and every semi-transparent pixel is too bright, which shows as a light fringe round soft edges; convert the other way wrongly and the fringe is dark. Multiply each color by `alpha / 255` when importing, and divide by it when exporting with transparency (leaving fully transparent pixels at 0). Check with a PNG whose edges are soft: after import and export with transparency, alpha comes back exactly, and the color of every pixel at least half opaque comes back within 2 of 255 of the original (8-bit premultiplied color cannot keep more at low alpha, see [Layers, eraser and undo](../build-a-pen-web-app/painter/2-layers-and-undo.md#how-big-is-a-document)); and placed over a colored layer, its soft edge shows no light or dark fringe.
* **Decode off screen.** `createImageBitmap(file)`, drawn into an off-screen canvas of the layer's size, then read once. Do not read back a canvas that is shown ([Performance](../build-a-pen-web-app/performance.md#traps)).
* **Place it predictably.** Centred at its own size; scaled down to fit, keeping its proportions, if it is larger than the document. Say what happened if it was scaled.

## Adjustment layers

An **adjustment layer** holds no pixels. It changes everything **below** it: invert, brightness, hue, levels. Moving it up or down the stack changes what it affects; hiding it or setting its strength to 0 restores the picture exactly, because the layers below were never changed. The model has one, _invert_: placed between two layers, it turns the red layer below cyan and leaves the blue layer above it blue (LM9). Note that "below" includes the paper, unless the adjustment is inside a group.

## Groups

A **group** holds layers (and other groups), making the stack a tree.

* **Moving in and out of groups** is reordering into a different parent. A group cannot be moved inside itself or one of its own children (LM11).
* **Collapsing** a group in the panel only hides its rows; it never changes the picture (LM5).
* **Deleting a group deletes its contents.** "Ungroup" is a separate command that keeps the contents. One undo of a delete restores the whole subtree: order, pixels, names, visibility, locks, opacity, blend modes and the selection (LM6).
*   **Isolated or pass-through.** This decides what the group's opacity and blend mode mean:

    * **Isolated:** the group's children are composed together first, as a separate picture, and the result is put on the layers below once, with the group's opacity and blend mode. An adjustment inside affects only the group's own content.
    * **Pass-through:** the children go straight onto the layers below, as if the group were not there; the group is just for organising. An adjustment inside affects everything below.

    Where it shows: two overlapping opaque black shapes in a group at 50%, on white paper. Isolated, the overlap is grey 0.5, the same as the rest: the group's 50% applies once. Each child at 50% instead (or pass-through), the overlap is 1 − 0.5 × 0.5 = 75% black, so 0.25 (check LM7). Photoshop's default for groups is pass-through; isolated is what most people expect when they lower a group's opacity. Decide, show it, and let the artist change it.

## The panel

```
┌ LAYERS ───────────────────────────── [+▾] [⧉] [Clr] [🗑] ┐
│ [Normal          ▾]  [↳ Clip]                              │  ← blend mode and clip, for the selected layer
│ Opacity [=========•-] 80                                   │  ← its opacity
│ ≡ 👁 🔒 ▢  [thumb] Ink                   Normal    100%    │  ← selected (highlighted)
│ ≡ 👁 🔓 ▢  ▾ Colors  (group, isolated)   Normal     80%    │
│ ≡ 👁 🔓 ▣      [thumb] Flats             Multiply  100%    │    alpha-locked
│ ≡ ⊘  🔓 ▢      [thumb] Shadows           Multiply   60%    │    hidden
│ ≡ 👁 🔒 ▢  [thumb] Sketch                Normal     35%    │    locked
│ ≡ 👁     ■  Paper                                           │    color swatch, not paintable
│                                                            │
│ Painting on: [Layer] [Mask]                                │  ← at the bottom, from 3A
└────────────────────────────────────────────────────────────┘
```

The blend mode, clip and opacity of the selected layer sit **above** the list, so they stay in the same place however long the list grows; _Painting on_ (layer or mask) sits at the bottom. In the guide's app the Layers panel has the whole right-hand dock to itself ([The app shell](app-shell.md#the-layout)), so the list has room.

* **Top of the list is the top of the stack.** The selected row is clearly highlighted.
* **Each row:** a grip to drag (≡), visibility, lock, alpha lock, a thumbnail, the name, the blend mode and opacity. Indent group contents, with a triangle to collapse.
* **Dragging:** show where the layer will land (a line between rows, or a highlight on a group to drop inside it); Escape or dropping outside cancels; one finished drag is one undo step.
* **After an operation, select:** the new layer after add or duplicate; the layer that took its place after delete (or none); whatever was selected before, after undo and redo.
* **Thumbnails** update for the layers that changed, after the stroke ends, not during it, so they never slow drawing. Make them from the layer's own pixel array, by sampling it (a 40 × 30 thumbnail needs 1,200 samples), not by drawing the layer through a canvas and reading it back. In the Gemini build for [devnotes #88](https://github.com/TheSevenPens/devnotes/issues/88), thumbnails made that way added under 0.3 ms at pen-up.
* **Names** are edited in place (double-click): Enter accepts, Escape cancels, and typing never triggers a shortcut.
* **Controls are named** for screen readers and keyboard users ("Hide layer Ink", "Lock layer Sketch").

## The layer menu

**Right-click a layer** (the pen's barrel button, or press and hold under Windows Ink) for a menu of what can be done to it. The layer under the pen becomes the selected layer first, so the menu always acts on the layer it was opened on, and the panel shows which. Every item is also in the `Layer` menu or on a button: the menu is a shortcut, not the only way. Items that do not apply are left out or shown disabled with the reason in the tooltip.

| Group            | Items                                                                                     | From stage                         |
| ---------------- | ----------------------------------------------------------------------------------------- | ---------------------------------- |
| The layer itself | Rename…, Duplicate, **Merge Down** (Ctrl+E)                                               | 2B (Merge Down: 3A)                |
| Flags            | Clip to Layer Below, Alpha Lock, Hide or Show, Lock or Unlock; Isolated Group for a group | 2B (clip: 3A); Reference Layer: 5A |
| Masks and kinds  | Add Layer Mask, or Edit, Disable or Enable, Apply Mask; Wrap in New Group                 | 3A; Rasterize Vector Layer: 5A     |
| Destructive      | Clear Layer (Delete), Delete                                                              | 2B                                 |

![The layer menu in the Gemini build, opened by right-clicking the top layer.](../.gitbook/assets/layer-menu.png)

Rename edits the name in place, as double-clicking does (Enter accepts, Escape cancels). The menu floats above everything and stays inside the window ([The app shell](app-shell.md#rules-that-keep-the-canvas-still)).

### Merge Down

_Merge Down_ puts the selected layer into the one below it, as one undo step, and the layer below stays selected. What it does depends on the two layers:

* **A paint layer, or a vector layer onto a paint layer:** the upper layer is composited onto the lower exactly as it shows on screen, with its opacity, blend mode, mask and clipping, then removed. The result must look exactly as before the merge.
* **A vector layer onto a vector layer,** when the upper one is at Normal, full opacity, unclipped and without a mask: its strokes are added to the lower layer's strokes, and stay editable. Otherwise the lower layer is rasterized first, then the upper composited onto it.
* **An adjustment layer onto a paint layer:** the adjustment is applied to that layer's pixels.

**When the picture cannot be kept exactly.** A layer's blend mode mixes it with **everything** below it, not only with the layer it merges into. Merged, it can mix only with that one layer. So where the lower layer is not fully opaque, a blend mode that depends on the backdrop (every mode but Normal) gives a different color after the merge. A Multiply layer over a half-transparent lower layer was also darkening the paper; merged, it can darken only the lower layer's own paint. No merge can keep that, because the paper is in neither layer.

So Merge Down is defined as the two layers on their own:

1. Take the lower layer's pixels, with its own opacity and mask applied.
2. Composite the upper layer onto them, with its opacity, blend mode, mask and clipping, as if the two were alone in an isolated group.
3. The result replaces the lower layer, at 100% opacity, with no mask, keeping the lower layer's blend mode.

That is exactly what the screen showed whenever the lower layer is at Normal, and is fully opaque wherever the upper layer has paint in a mode other than Normal. In other cases the picture can change. Merge anyway, as other painting apps do, and say so next to the canvas: "Merged. It looks different, because Multiply now mixes only with Flats, not with the layers below it." Test both kinds: opaque swatches, which must match pixel for pixel; and a half-transparent lower layer over a colored background, which must give the two-layer result above and show the notice. Include an upper layer in a pass-through group with lowered opacity among the examples.

It is **refused, with the reason shown next to the canvas**, when: the selected node is a group; there is nothing below it in its group; the node below is a group or an adjustment; either layer is hidden; either is locked (directly or through a group); or either is a vector layer from a newer engine. A refused merge changes nothing and adds nothing to the history. Check that a merged picture is pixel for pixel what was shown before (where the rule above says it can be), that one undo restores both layers exactly, and that each refusal names its reason.

## Checks

| Check | What it tests                                                                                                          |
| ----- | ---------------------------------------------------------------------------------------------------------------------- |
| LM1   | The worked example: undo and redo restore the exact stack, pixels and selection at every step                          |
| LM2   | History follows layers by identity after a move                                                                        |
| LM3   | Hidden and locked layers (including through a group) refuse paint and clear, say why, add no history                   |
| LM4   | Alpha lock recolors without changing alpha 0, 0.5 or 1; erasing does nothing                                           |
| LM5   | Group visibility keeps each child's own flag; collapsing changes nothing                                               |
| LM6   | Deleting a nested group and one undo restore everything                                                                |
| LM7   | Isolated group opacity applies once (0.5); per child or pass-through gives 0.25                                        |
| LM8   | Normal, multiply and screen give the pixels in the table; on transparent, the layer's own color                        |
| LM9   | An adjustment changes only what is below it; hidden, the picture is restored; inside an isolated group it stays inside |
| LM10  | Transparent export: empty transparent, 40% black 40% opaque, painted white opaque white                                |
| LM11  | A group cannot be moved inside itself                                                                                  |

Run them with `node test.mjs` in [the model's folder](layer-stack-reference/); `node check-faults.mjs` puts 11 known mistakes back one at a time, and each fails its check. The [painter reference](../build-a-pen-web-app/reference-painter/) implements the parts Part 2 needs (opacity, visibility, add, delete, undo); the stage 2 spec asks agents to build the panel described here.
