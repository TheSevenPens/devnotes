---
description: Part 3 of the guide. The depth a painting app needs beyond Part 2 - so far, compositing - blend modes, groups, clipping, masks and adjustment layers - with a tested reference. Brushes that move paint, and selections, follow.
---

# Part 3: a painter's depth

[Part 2](../painter/README.md) built the core of a painting app: a view, layers, a real eraser, undo, pressure curves and three brushes. Artists coming from Krita, Clip Studio Paint, Photoshop or Procreate expect more: layers that combine in more ways than "normal, at an opacity", brushes that push and mix paint, and selections they can move. Part 3 adds them, in three groups, matching the three parts of [stage 3](../specs/stage-3-painter-depth.md).

**Read Parts 1 and 2 first.** Part 3 uses their ideas throughout: premultiplied colour, the stroke mask, tiles, undo, the view. Each page starts with what to read alongside it.

| Page | What it adds | Stage |
| --- | --- | --- |
| [5. Blend modes and colour](5-blend-modes-and-colour.md) | Every blend mode, with worked values; how they work with 8-bit premultiplied layers; sRGB and linear light | 3A |
| [6. Groups, clipping and masks in the engine](6-groups-clipping-and-masks.md) | Isolated and pass-through groups, clipping, masks; the live stroke right on every kind of layer; caching the picture below the painted layer | 3A |
| [7. Adjustment layers](7-adjustment-layers.md) | Invert, hue/saturation/lightness and levels; what "below" means; what they cost | 3A |
| 8 to 10 (to come) | Smudge and mixing; brush dynamics, tips and textures; stabilisers and symmetry | 3B |
| 11 to 13 (to come) | Selections; transforms; fill | 3C |

The pages for 3B and 3C are outlined in the [stage 3 overview](../specs/stage-3-painter-depth.md#guide-pages-needed).

## The reference and its checks

The [compositing reference](../reference-compositing/README.md) implements pages 5 to 7: an engine for a layer tree at 8 bits per channel, premultiplied, with every blend mode, both kinds of group, clipping, masks, adjustments, the stroke in progress and the cache. It runs in Node, with no browser:

| Checks | Page |
| --- | --- |
| BM1–BM4 | [5. Blend modes and colour](5-blend-modes-and-colour.md#checks) |
| GM1–GM6 | [6. Groups, clipping and masks](6-groups-clipping-and-masks.md#checks) |
| AJ1–AJ3 | [7. Adjustment layers](7-adjustment-layers.md#checks) |

`node test.mjs` runs all 13; `node check-faults.mjs` puts 15 known mistakes back one at a time, and each makes its check fail. The images on these pages are drawn by the reference itself (`node generate-images.mjs`).

**The reference is an engine, not an app.** It has no panel, no brushes beyond a round dab for its checks, and no screen. It is not yet part of the [painter reference](../reference-painter/README.md); building it in, at full size with the painter's tiles and speed checks, is what stage 3A asks an agent to do. **Nothing here has been tried with a real pen.**

**Do not copy the reference.** As in Parts 1 and 2, it exists so the claims on these pages are checked against running code. Build your own, and use its checks as a list of what to test.
