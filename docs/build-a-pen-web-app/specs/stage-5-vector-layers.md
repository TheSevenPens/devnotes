---
description: >-
  Draft. Stage 5 of the agent-build exercise - vector layers as in Clip Studio
  Paint - in two parts - 5A vector layers, strokes and the vector eraser; 5B
  shapes, editing, Connect and filling up to the v
---

# Stage 5: vector layers (draft)

> **Draft.** Its guide pages are written ([Part 5](../vectors/), pages 17 to 19), with a tested reference. Review them, and these specs, before briefing an agent.

**Starts from:** your own `stage-4b-done` tag · **Guide:** Part 5, on top of Parts 1 to 4

## What it is for

Inking. Clip Studio Paint's vector layers are why many comic and manga artists use it: lines that stay lines, erased whole or back to a crossing with one touch, bent and joined after drawing, and filled under without halos. Stage 5 adds them to the app, alongside its pixel layers.

| Part   | Spec                                                                         | What gets built                                                                                                                                                       |
| ------ | ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **5A** | [Vector layers and the vector eraser](stage-5a-vector-layers-and-erasers.md) | The vector layer; freehand strokes with every brush, fitted on pen-up; the vector eraser in its three modes, with scope; reference layers; undo; saving and opening   |
| **5B** | [Editing vector strokes](stage-5b-editing-vector-strokes.md)                 | Shape tools; the object tool; the control point tool with line width; Connect by gesture and by choosing the ends; Simplify; Rasterize; filling up to the vector path |

## The order, and why

**5A is complete on its own:** inking and erasing the Clip Studio Paint way, saved and reopened as strokes. 5B adds the tools that change strokes after drawing, every one of which relies on 5A's exact cutting and fixed dab distances.

## Decisions

Settled with Seven on 13 December 2026 ([#72](https://github.com/TheSevenPens/devnotes/issues/72)), from Gemini's research ([#97](https://github.com/TheSevenPens/devnotes/issues/97)):

| Question                                            | Decision                                                                                                                                                                                                                                                                                                                |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sharp at any zoom, or at the document's resolution? | **The document's resolution**, as Clip Studio Paint does: right for an app that makes pixel pictures, and consistent with masks and blend modes. Sharp at any zoom, as Illustrator does, is equally valid for an app that makes shapes; the guide says both                                                             |
| Which lines stop _erase up to intersection_?        | Three choices: the current layer (default), with reference layers, or every visible vector layer                                                                                                                                                                                                                        |
| A swipe that cuts lines and then meets them again?  | Worked out from **the strokes at pen-down**, documented with a picture                                                                                                                                                                                                                                                  |
| Highlight what the eraser would remove, on hover?   | **Not at first**: as Clip Studio Paint, nothing before the pen touches. Highlighting is equally valid and a candidate for later                                                                                                                                                                                         |
| Which editing tools first?                          | Object select, move, restyle; control points (move, add, delete, corner, width); Simplify; **Connect, both by gesture and by choosing the two ends** (essential: the gesture picks wrong ends in dense linework). Pinch and Redraw later                                                                                |
| Showing the paths?                                  | Clip Studio Paint's path display: each stroke's centre line over the ink, in a color the artist can change; anchors as squares once they are about 12 screen pixels apart (and always with the control point tool); **the current layer's paths only, with an option for all vector layers**, as Clip Studio Paint does |
| Converting layers?                                  | **Rasterize** (vector to pixels) now. Tracing pixels into vectors much later, if at all                                                                                                                                                                                                                                 |

## Left out of both parts

Pinch, Redraw and other line-reshaping tools; tracing pixels into vectors; vector text; gradients and fills as vector objects; sharp-at-any-zoom display; highlighting before erasing; vector masks; SVG import and export; PSD; touch.

## Known limitations

After stage 5, as well as stage 4's:

* **Vector layers are drawn at the document's resolution**: zoomed in, they are as blocky as pixel layers. Scaling them redraws them sharply.
* **Other apps see a vector layer as a picture.** Its strokes come back only in this app (and versions of it that know vector layers keep them; older versions keep them unchanged, locked).
* **A line that ends on another by eye does not stop&#x20;**_**erase up to intersection**_ unless its centre line crosses, or its end is within half a pixel of the other's centre line (as trimmed ends are): as in Clip Studio Paint.
* **No highlight before erasing.**
* **The brush engine's version is recorded on each stroke;** a stroke from a newer engine than the app's is shown as a picture, locked.
