---
description: How a layer stack behaves as an artist changes it - identity, visibility, locks, alpha lock, opacity and blend modes, the paper, adjustment layers and groups - with an operation table, a panel wireframe and a tested model with known pixels.
---

# Layer management

[Layers, eraser and undo](../build-a-pen-web-app/painter/2-layers-and-undo.md) in the pen web app guide covers how layers are **stored and drawn**: memory, the stroke mask, compositing, a real eraser, undo. This page covers how a layer stack **behaves** as the artist changes it: what each operation does in each state, the panel that controls it, and the richer kinds of layer (adjustment layers, groups) that real painting apps have.

Every rule here is checked by a small [layer stack model](layer-stack-reference/README.md): a plain JavaScript module with no user interface, and 11 checks with pixels worked out by hand. Read it with this page; the rules carry over unchanged to a full-size app.

## Start with an example

The artist paints on a layer called *Ink*, duplicates it, drags the copy below *Ink*, then erases part of the copy.

| After | Stack, top first | Selected | What the artist sees |
| --- | --- | --- | --- |
| Paint on Ink | Ink | Ink | The paint |
| Duplicate | Ink copy, Ink | Ink copy | No change: the copy is identical and on top |
| Drag the copy below | Ink, Ink copy | Ink copy | No change: *Ink* now covers the copy |
| Erase on the copy | Ink, Ink copy | Ink copy | **No change**, because *Ink* is on top and still has its paint. Hide *Ink* to see the erased copy |

Every undo must step back exactly one row, and every redo forward one, restoring the stack order, every pixel and the selection (check LM1).

**Layers need stable identities.** Give every layer an id when it is made, and never reuse or change it. Names change (renaming), and positions change (dragging), so neither can identify a layer. History steps should hold the layer itself, or its id, never "the third layer". A history that records every structural change exactly could look layers up by position and still work, but one structural change left out of the history (or recorded slightly wrong) makes every older step hit the wrong layer. Check LM2 paints on *A*, moves *A* above *B*, then undoes and redoes both; its fault test, where moving is left out of the history, fails it.

## What each operation does

| Operation | Normal layer | Hidden layer | Locked layer | Alpha-locked layer |
| --- | --- | --- | --- | --- |
| Paint | Paints | **Refused**, with a message | **Refused**, with a message | Changes colour only where there is paint; alpha unchanged |
| Erase | Removes paint | Refused | Refused | **Nothing**: erasing would change alpha |
| Clear | Empties the layer | Refused | Refused | Refused (it would change alpha) |
| Rename, reorder, opacity, blend mode | Yes | Yes | Yes (they do not change its pixels) | Yes |
| Show or hide, lock or unlock | Yes | Yes | Yes | Yes |
| Delete | Yes | Yes | Yes (in this model; some apps refuse) | Yes |

* **Refused edits change nothing and add nothing to the history,** and the app says why next to the canvas, highlighting the layer ("Sketch is locked"). The artist should never have to wonder whether the pen stopped working (check LM3).
* **Why refuse painting on a hidden layer?** Because the artist cannot see what they are doing. Some apps allow it; refusing is the safer default.
* **Locks and visibility inherit through groups.** A layer in a locked group is locked; a layer in a hidden group is hidden (LM3, LM5).

## Visibility, lock and alpha lock

* **Visibility** decides whether a layer is drawn and exported. Its pixels are kept.
* **Each layer keeps its own visibility flag,** and what the artist sees is "visible, and every group above it visible". Hiding a group and showing it again brings back only the children that were visible on their own; a child the artist hid stays hidden (LM5).
* **Lock** protects a layer's pixels. It does not stop reordering, renaming or changing opacity, which do not touch pixels.
* **Alpha lock** (Photoshop calls it "lock transparent pixels") allows painting **only where there is already paint**, and keeps every pixel's alpha exactly, including soft edges. It is how artists recolour line art: lock alpha, paint over it with a new colour. Check LM4 recolours pixels at alpha 0, 0.5 and 1 and confirms all three alphas are unchanged and the half-transparent pixel took the new colour.

## Opacity and blend modes

* **Layer opacity** scales how much a layer contributes to the picture. It does not change the layer's pixels: a layer at 0% still holds its artwork and can be brought back. It is different from **brush opacity** (how strong one stroke is) and **flow** (how much each dab adds) ([Opacity, flow and build-up](../build-a-pen-web-app/5-brush-engine.md#opacity-flow-and-build-up)).
* **Blend modes** decide how a layer's colour combines with what is below. The W3C Compositing and Blending specification defines them, and browsers implement the same ones for CSS and canvas, so following it keeps an app's results predictable. Two steps:
  1. Blend the colours: `mixed = (1 − αb) × Cs + αb × B(Cb, Cs)`, where `Cb` is the colour below, `Cs` the layer's colour, `αb` the alpha below, and `B` the mode.
  2. Put the result over what is below with ordinary "source over", using the layer's alpha times its opacity.
* **Every mode** a painting app usually has, with worked values, how they work on 8-bit layers, and sRGB against linear light: [Blend modes and colour](../build-a-pen-web-app/painter-depth/5-blend-modes-and-colour.md). Groups, clipping and masks in a full-size engine: [Groups, clipping and masks](../build-a-pen-web-app/painter-depth/6-groups-clipping-and-masks.md).
* **Three modes, with known pixels** (check LM8):

| Mode | B(Cb, Cs) | 50% grey on opaque red | At 50% layer opacity | On a transparent backdrop |
| --- | --- | --- | --- | --- |
| Normal | Cs | (0.5, 0.5, 0.5) | (0.75, 0.25, 0.25) | Grey |
| Multiply | Cb × Cs | (0.5, 0, 0) | (0.75, 0, 0) | Grey |
| Screen | Cb + Cs − Cb × Cs | (1, 0.5, 0.5) | | Grey |

  The last column is why step 1 has the `(1 − αb)` term: on an empty area, a blend mode has nothing to blend with, and the layer simply shows its own colour. Leaving that term out makes a multiply layer turn black wherever nothing is under it; the fault test for LM8 does exactly that.

## The paper

The background "paper" is better as a **colour, not a bitmap**: no memory, nothing to paint on by accident. Show its colour, let the artist hide it, and never let it be painted. It matters for export:

* **Export on paper:** what is on screen.
* **Export with transparency:** the paper is left out. Empty areas are transparent, partly painted areas partly transparent, and **paint the artist made white stays opaque white**, which a "make white transparent" shortcut would wrongly remove (check LM10).

## Importing an image

An imported image becomes a **new layer**, above the current one, in one undo step. Three details:

* **Convert to premultiplied alpha on the way in.** A canvas's `getImageData` (and a decoded PNG) gives **straight** alpha: the colour is stored as if fully opaque, with alpha beside it. A layer store like the guide's is **premultiplied**: the colour is already multiplied by alpha ([Layers, eraser and undo](../build-a-pen-web-app/painter/2-layers-and-undo.md)). Copy straight values into a premultiplied layer and every semi-transparent pixel is too bright, which shows as a light fringe round soft edges; convert the other way wrongly and the fringe is dark. Multiply each colour by `alpha / 255` when importing, and divide by it when exporting with transparency (leaving fully transparent pixels at 0). Check with a PNG whose edges are soft: after import and export with transparency, alpha comes back exactly, and the colour of every pixel at least half opaque comes back within 2 of 255 of the original (8-bit premultiplied colour cannot keep more at low alpha, see [Layers, eraser and undo](../build-a-pen-web-app/painter/2-layers-and-undo.md#how-big-is-a-document)); and placed over a coloured layer, its soft edge shows no light or dark fringe.
* **Decode off screen.** `createImageBitmap(file)`, drawn into an off-screen canvas of the layer's size, then read once. Do not read back a canvas that is shown ([Performance](../build-a-pen-web-app/performance.md#traps)).
* **Place it predictably.** Centred at its own size; scaled down to fit, keeping its proportions, if it is larger than the document. Say what happened if it was scaled.

## Adjustment layers

An **adjustment layer** holds no pixels. It changes everything **below** it: invert, brightness, hue, levels. Moving it up or down the stack changes what it affects; hiding it or setting its strength to 0 restores the picture exactly, because the layers below were never changed. The model has one, *invert*: placed between two layers, it turns the red layer below cyan and leaves the blue layer above it blue (LM9). Note that "below" includes the paper, unless the adjustment is inside a group.

## Groups

A **group** holds layers (and other groups), making the stack a tree.

* **Moving in and out of groups** is reordering into a different parent. A group cannot be moved inside itself or one of its own children (LM11).
* **Collapsing** a group in the panel only hides its rows; it never changes the picture (LM5).
* **Deleting a group deletes its contents.** "Ungroup" is a separate command that keeps the contents. One undo of a delete restores the whole subtree: order, pixels, names, visibility, locks, opacity, blend modes and the selection (LM6).
* **Isolated or pass-through.** This decides what the group's opacity and blend mode mean:
  * **Isolated:** the group's children are composed together first, as a separate picture, and the result is put on the layers below once, with the group's opacity and blend mode. An adjustment inside affects only the group's own content.
  * **Pass-through:** the children go straight onto the layers below, as if the group were not there; the group is just for organising. An adjustment inside affects everything below.

  Where it shows: two overlapping opaque black shapes in a group at 50%, on white paper. Isolated, the overlap is grey 0.5, the same as the rest: the group's 50% applies once. Each child at 50% instead (or pass-through), the overlap is 1 − 0.5 × 0.5 = 75% black, so 0.25 (check LM7). Photoshop's default for groups is pass-through; isolated is what most people expect when they lower a group's opacity. Decide, show it, and let the artist change it.

## The panel

```
┌ LAYERS ──────────────────────────────── [+] [⧉] [▣] [🗑] ┐
│ ≡ 👁 🔒 ▢  [thumb] Ink                   Normal    100%  │  ← selected (highlighted)
│ ≡ 👁 🔓 ▢  ▾ Colours  (group, isolated)  Normal     80%  │
│ ≡ 👁 🔓 ▣      [thumb] Flats             Multiply  100%  │    alpha-locked
│ ≡ ⊘  🔓 ▢      [thumb] Shadows           Multiply   60%  │    hidden
│ ≡ 👁 🔒 ▢  [thumb] Sketch                Normal     35%  │    locked
│ ≡ 👁     ■  Paper                                         │    colour swatch, not paintable
└──────────────────────────────────────────────────────────┘
  Opacity [=======•--] 80%    Blend [Normal ▾]
```

* **Top of the list is the top of the stack.** The selected row is clearly highlighted.
* **Each row:** a grip to drag (≡), visibility, lock, alpha lock, a thumbnail, the name, the blend mode and opacity. Indent group contents, with a triangle to collapse.
* **Dragging:** show where the layer will land (a line between rows, or a highlight on a group to drop inside it); Escape or dropping outside cancels; one finished drag is one undo step.
* **After an operation, select:** the new layer after add or duplicate; the layer that took its place after delete (or none); whatever was selected before, after undo and redo.
* **Thumbnails** update for the layers that changed, after the stroke ends, not during it, so they never slow drawing. Make them from the layer's own pixel array, by sampling it (a 40 × 30 thumbnail needs 1,200 samples), not by drawing the layer through a canvas and reading it back. In the Gemini build for [devnotes #88](https://github.com/TheSevenPens/devnotes/issues/88), thumbnails made that way added under 0.3 ms at pen-up.
* **Names** are edited in place (double-click): Enter accepts, Escape cancels, and typing never triggers a shortcut.
* **Controls are named** for screen readers and keyboard users ("Hide layer Ink", "Lock layer Sketch").

## Checks

| Check | What it tests |
| --- | --- |
| LM1 | The worked example: undo and redo restore the exact stack, pixels and selection at every step |
| LM2 | History follows layers by identity after a move |
| LM3 | Hidden and locked layers (including through a group) refuse paint and clear, say why, add no history |
| LM4 | Alpha lock recolours without changing alpha 0, 0.5 or 1; erasing does nothing |
| LM5 | Group visibility keeps each child's own flag; collapsing changes nothing |
| LM6 | Deleting a nested group and one undo restore everything |
| LM7 | Isolated group opacity applies once (0.5); per child or pass-through gives 0.25 |
| LM8 | Normal, multiply and screen give the pixels in the table; on transparent, the layer's own colour |
| LM9 | An adjustment changes only what is below it; hidden, the picture is restored; inside an isolated group it stays inside |
| LM10 | Transparent export: empty transparent, 40% black 40% opaque, painted white opaque white |
| LM11 | A group cannot be moved inside itself |

Run them with `node test.mjs` in [the model's folder](layer-stack-reference/README.md); `node check-faults.mjs` puts 11 known mistakes back one at a time, and each fails its check. The [painter reference](../build-a-pen-web-app/reference-painter/README.md) implements the parts Part 2 needs (opacity, visibility, add, delete, undo); the stage 2 spec asks agents to build the panel described here.
