---
description: >-
  Draft. The spec for stage 3A of the agent-build exercise - compositing - blend
  modes, groups, clipping, layer masks and adjustment layers in the painting
  app, with the live stroke right on every kind
---

# Stage 3A: compositing

> **Draft.** Its guide pages are written ([Part 3](../painter-depth/), pages 5 to 7). Review them, and this spec, before briefing an agent.

**Folder:** `stage-3a/` · **Starts from:** your own `stage-2b-done` tag · **Ends with:** `stage-3a-done` · **Overview:** [Stage 3](stage-3-painter-depth.md)

## What it is for

Layers that combine in the ways artists use every day: shading on a multiply layer clipped to the flat colors, highlights on a screen layer, a mask to hide part of a layer without erasing it, a group to keep a character's parts together and fade them at once, an adjustment to shift the colors of everything below. The app is 2B's, extended; the engine work is in compositing them fast and exactly.

**The workflow it must support:** on the inked drawing from 2B, add a layer of flat colors under the ink; add a multiply layer clipped to the flats and paint shadows that stay inside them; add a screen layer for light; put the color layers in a group and lower its opacity; add a mask to the group and paint out part of it; add a hue/saturation adjustment above the group; export.

## Read first

1. [Part 3 overview](../painter-depth/).
2. [5. Blend modes and color](../painter-depth/5-blend-modes-and-colour.md).
3. [6. Groups, clipping and masks in the engine](../painter-depth/6-groups-clipping-and-masks.md).
4. [7. Adjustment layers](../painter-depth/7-adjustment-layers.md).
5. [Layer management](../../painting-app-ui/layer-management.md), again, for the panel.

## The screen

2B's screen, in the same shell ([The app shell](../../painting-app-ui/app-shell.md)), with a new **Layer** menu (New layer, New group, Add mask, New adjustment ▸, Clip to layer below, Delete) and these additions to the Layers section:

```
┌ LAYERS ──────────────────────────────── [+] [📁] [◐] [⧉] [🗑] ┐
│ ≡ 👁 🔒 ▢  [thumb]          Ink                 Normal   100% │
│ ≡ 👁        ◑ Hue/Sat (adjustment)              Normal   100% │
│ ≡ 👁 🔒 ▢  ▾ 📁 Colors  [mask]   isolated      Normal    80% │
│ ≡ 👁 🔒 ▢    ↳ [thumb]  Light                    Screen  100% │  ← clipped
│ ≡ 👁 🔒 ▢    ↳ [thumb]  Shadow                 Multiply   70% │  ← clipped
│ ≡ 👁 🔒 ▢      [thumb]  Flats                    Normal  100% │
│ ≡ 👁 🔒 ▢  [thumb]          Sketch               Normal   30% │
│ ≡ 👁     ■  Paper                                             │
└───────────────────────────────────────────────────────────────┘
  Blend [Multiply ▾]   Opacity [=====•---] 70%   [ Clip to layer below ]
  Painting on: ( Layer ) ( Mask )
```

## Every element

| Element                        | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Blend menu                     | For the selected layer or isolated group (greyed out, saying why, for a pass-through group or an adjustment, which have no blend mode of their own): Normal; Multiply, Darken, Color burn; Screen, Lighten, Color dodge, Add; Overlay, Soft light, Hard light; Difference, Exclusion; Hue, Saturation, Color, Luminosity. Grouped like this, with a separator between groups. Hovering a mode with the pen or mouse previews it; leaving the menu without choosing restores the old one. Choosing is one undo step                                             |
| New group (📁)                 | A group containing the selected layer. Dragging layers in and out of groups, as in [Layer management](../../painting-app-ui/layer-management.md#groups)                                                                                                                                                                                                                                                                                                                                                                                                        |
| Group: isolated / pass-through | A setting on each group, shown on its row. New groups are isolated                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Clip to layer below            | The layer shows only where the layer (or isolated group) below it has paint. Clipped layers are indented with a marker. Several layers can clip to the same base. Greyed out when the node below cannot be a base: an adjustment or a pass-through group ([Clipping](../painter-depth/6-groups-clipping-and-masks.md#clipping))                                                                                                                                                                                                                                |
| Add mask (◐)                   | A mask on the selected layer or group, white (showing everything). Its thumbnail beside the layer's. Click the mask thumbnail to paint on the mask, the layer thumbnail to paint on the layer; always show which. Disable (Shift-click), delete, and apply (merge into the layer) from the row's menu                                                                                                                                                                                                                                                          |
| Painting on a mask             | Every brush paints in grey, from the current color's lightness: black hides, white shows, grey partly. Apps disagree on what the eraser does on a mask (reveal or hide): follow the guide page, and say in the app which it does                                                                                                                                                                                                                                                                                                                               |
| New adjustment (◑)             | Invert, Hue/saturation/lightness, Levels. An adjustment layer has no pixels; its settings open in a panel; changing them previews live and is one undo step when done                                                                                                                                                                                                                                                                                                                                                                                          |
| Eyedropper                     | Picks from the composite (what you see) by default; an option picks from the current layer only                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Merge Down (Ctrl+E)            | In the `Layer` menu and the layer menu. Puts the selected layer into the one below, with its opacity, blend mode, mask and clipping, in one undo step (exactly as it shows, except where the layer below is not opaque under a blend mode: [Merge Down](../../painting-app-ui/layer-management.md#merge-down)); an adjustment onto a layer applies it to that layer's pixels. Refused, with the reason, for a group, nothing below, a group or adjustment below, a hidden or locked layer ([Merge Down](../../painting-app-ui/layer-management.md#merge-down)) |
| The layer menu                 | Gains Clip to Layer Below, Isolated Group (for a group), Add Layer Mask or Edit, Disable, Enable and Apply Mask, Wrap in New Group, and Merge Down                                                                                                                                                                                                                                                                                                                                                                                                             |
| Clear (Backspace)              | On a layer, makes it transparent; on a mask (when painting on the mask), resets it to white, showing everything. One undo step either way                                                                                                                                                                                                                                                                                                                                                                                                                      |

Everything else from 2B keeps working, on every kind of layer: locks, alpha lock, visibility, opacity, reorder, duplicate (a duplicated group duplicates its contents and mask), delete, undo, thumbnails, transparent export.

## Rules

* **What you see while painting is what you get.** The live stroke on any layer (blended, clipped, masked, in an isolated or pass-through group, under an adjustment) looks on screen exactly as it will after the pen lifts, within 2/255.
* **Strokes stay as fast as in 2B** on a document of 12 layers with two groups, a mask and an adjustment above the active layer, at Fit and at 200%.
* **Colors are blended in sRGB, as stored, with 8-bit layers.** Say so in the app's notes.
* Hidden layers, groups, masks and adjustments change nothing on screen or in the export.

## Left out

Layer effects, more adjustment kinds, blending in linear light, 16-bit layers, vector masks, "blend if" ranges, knockout groups.

## Known limitations

As well as stage 3's [known limitations](stage-3-painter-depth.md#known-limitations):

* Blending is in sRGB at 8 bits per channel, with no linear-light option: dark gradients through several blend modes can show steps.
* Three adjustment kinds only.
* Brushes still only add or remove paint (3B), and there are no selections (3C).

## How it is checked

1. **The guide's checks** for Part 3 pages 5 to 7 (BM1–BM5, GM1–GM6, AJ1–AJ3), at six display scales, with script-made and trusted input; fault proofs for each important check; **2B's, 2A's and stage 1's checks again**.
2. **Tests that combine features:**
   * **Merge Down keeps the picture:** for a layer with each blend mode, at 60% opacity, with a mask, and clipped, merged onto an opaque layer: the picture is the same pixel for pixel, and one undo restores both layers exactly. The same with both layers inside a pass-through group at 50% opacity. Onto a half-transparent layer over a colored background: the result is the two layers on their own, as [Merge Down](../../painting-app-ui/layer-management.md#merge-down) defines it, and the notice says the look changed. Each refusal (a group, a locked layer, a hidden one, nothing below) changes nothing and says why.
   * **Every mode, every way:** for each blend mode, a known color over a known background gives the guide's table value; over transparency it gives the layer's own color; the same in an isolated group, and in a pass-through group over a colored layer.
   * **Live against committed:** a stroke on each of: a multiply layer, a clipped layer, a mask, a layer in each kind of group, a layer under an adjustment. The screen before and after the pen lifts differs by at most 2/255.
   * **The shading workflow** above, start to finish, with pixel checks after each step and undo back to the start.
   * **Preview, cancel, again:** with a pen hovering over the blend menu, preview Multiply, then dismiss the menu: every pixel is as before. Choose Screen, then undo: as before again. Paint on a mask, undo, then paint a different pixel in the same tile: the screen matches a picture composited from scratch (see [how the combined tests are written](./#how-the-combined-tests-are-written)).
   * **Masks are not erasing:** paint out half a layer with its mask, then delete the mask: every pixel comes back exactly.
3. **Speed:** the performance log for a stroke on the 12-layer document, with a structural check of how many layers are composited per frame while painting (the cache's point), and PF8. Report the cache's cold build time, its memory and its warm cost per stroke separately; and check that a second stroke in an already-dirty tile, a cancelled stroke, and a stroke on a mask each leave no stale pixel.
4. **The page starts** every way it is opened; the launcher's links work.
5. **The review comment** for 3A, as the brief asks.
6. **A real pen, at the end of the run:** the shading workflow, painting on a mask, and the blend menu's preview with a pen hovering.
