---
description: >-
  Part 3 of the guide. The depth a painting app needs beyond Part 2 -
  compositing (blend modes, groups, clipping, masks, adjustments), brushes that
  move paint (smudge, dynamics, tips, stabiliser, symmet
---

# Part 3: a painter's depth

[Part 2](../painter/) built the core of a painting app: a view, layers, a real eraser, undo, pressure curves and three brushes. Artists coming from Krita, Clip Studio Paint, Photoshop or Procreate expect more: layers that combine in more ways than "normal, at an opacity", brushes that push and mix paint, and selections they can move. Part 3 adds them, in three groups, matching the three parts of [stage 3](../specs/stage-3-painter-depth.md).

**Read Parts 1 and 2 first.** Part 3 uses their ideas throughout: premultiplied color, the stroke mask, tiles, undo, the view. Each page starts with what to read alongside it.

| Page                                                                          | What it adds                                                                                                                                 | Stage |
| ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| [5. Blend modes and color](5-blend-modes-and-colour.md)                       | Every blend mode, with worked values; how they work with 8-bit premultiplied layers; sRGB and linear light                                   | 3A    |
| [6. Groups, clipping and masks in the engine](6-groups-clipping-and-masks.md) | Isolated and pass-through groups, clipping, masks; the live stroke right on every kind of layer; caching the picture below the painted layer | 3A    |
| [7. Adjustment layers](7-adjustment-layers.md)                                | Invert, hue/saturation/lightness and levels; what "below" means; what they cost                                                              | 3A    |
| [8. Smudge and mixing](8-smudge-and-mixing.md)                                | Brushes that move paint: carry, put down, pick up; strength and length; sampling one layer or all; why they work on the layer directly       | 3B    |
| [9. Brush dynamics, tips and textures](9-dynamics-tips-and-textures.md)       | Any pen input driving any setting through a curve; speed and randomness done right; image tips; textures fixed to the document               | 3B    |
| [10. Stabilisers and symmetry](10-stabilisers-and-symmetry.md)                | The string stabiliser against smoothing; mirrored and radial copies of every dab                                                             | 3B    |
| [11. Selections](11-selections.md)                                            | Selections as masks; shapes and lassos, the two fill rules; combining, feathering; the magic wand; marching ants                             | 3C    |
| [12. Transforms](12-transforms.md)                                            | Lift, float, apply; previews from the original; nearest, bilinear, bicubic; exact quarter turns; the canvas edge                             | 3C    |
| [13. Fill](13-fill.md)                                                        | The fill bucket for flats: reference layers, tolerance, gap closing, expand, no recursion                                                    | 3C    |

How apps lay out many brush settings is in [Brush settings](../../painting-app-ui/brush-settings.md); the selection, transform and fill tools are in [Selection and transform tools](../../painting-app-ui/selection-and-transform-tools.md).

## The references and their checks

The [compositing reference](../reference-compositing/) implements pages 5 to 7: an engine for a layer tree at 8 bits per channel, premultiplied, with every blend mode, both kinds of group, clipping, masks, adjustments, the stroke in progress and the cache. It runs in Node, with no browser:

| Checks  | Page                                                                   |
| ------- | ---------------------------------------------------------------------- |
| BM1–BM5 | [5. Blend modes and color](5-blend-modes-and-colour.md#checks)         |
| GM1–GM6 | [6. Groups, clipping and masks](6-groups-clipping-and-masks.md#checks) |
| AJ1–AJ3 | [7. Adjustment layers](7-adjustment-layers.md#checks)                  |

`node test.mjs` runs all 14; `node check-faults.mjs` puts 17 known mistakes back one at a time, and each makes its check fail.

The [brushes reference](../reference-brushes/) implements pages 8 to 10: smudge and blender brushes, dynamics, tips and textures, the stabiliser and symmetry.

| Checks           | Page                                                                           |
| ---------------- | ------------------------------------------------------------------------------ |
| SM1–SM6          | [8. Smudge and mixing](8-smudge-and-mixing.md#checks)                          |
| DY1–DY5, TP1     | [9. Brush dynamics, tips and textures](9-dynamics-tips-and-textures.md#checks) |
| ST1–ST2, SY1–SY2 | [10. Stabilisers and symmetry](10-stabilisers-and-symmetry.md#checks)          |

`node test.mjs` runs all 15; `node check-faults.mjs` puts 16 known mistakes back, and each makes its check fail.

The [selections reference](../reference-selections/) implements pages 11 to 13: selections as masks, the magic wand, transforms with resampling, and the fill bucket.

| Checks  | Page                                      |
| ------- | ----------------------------------------- |
| SE1–SE5 | [11. Selections](11-selections.md#checks) |
| TR1–TR5 | [12. Transforms](12-transforms.md#checks) |
| FL1–FL5 | [13. Fill](13-fill.md#checks)             |

`node test.mjs` runs all 15; `node check-faults.mjs` puts 14 known mistakes back, and each makes its check fail. The images on all these pages are drawn by the references themselves (`node generate-images.mjs` in each).

**The references are engines, not an app.** They have no panels and no screen. They are not yet part of the [painter reference](../reference-painter/); building them in, at full size with the painter's tiles and speed checks, is what stages 3A, 3B and 3C ask an agent to do. **Nothing here has been tried with a real pen.**

**Do not copy the references.** As in Parts 1 and 2, they exist so the claims on these pages are checked against running code. Build your own, and use their checks as a list of what to test.
