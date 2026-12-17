---
description: >-
  Part 5 of the guide. Vector layers as in Clip Studio Paint - strokes kept as
  editable centre lines with the pen's pressure, drawn by the brush engine at
  the document's resolution; the vector eraser in
---

# Part 5: vector layers

Inkers use **vector layers** in Clip Studio Paint because a line drawn there stays a line: it can be erased whole, or back to where it crosses another, with nothing left behind; bent, thinned and joined after it is drawn; and filled under without halos. Part 5 builds them the way Clip Studio Paint does, as part of a painting app. It matches [stage 5](../specs/stage-5-vector-layers.md).

**Read Parts 1 to 4 first.** Vector strokes are drawn by Part 1's and Part 3's brush engine, composited by Part 3's layer tree, and saved in Part 4's file format.

| Page                                                       | What it adds                                                                                                                                                                                                                                                              | Stage |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| [17. Vector layers](17-vector-layers.md)                   | Drawing at the document's resolution, and the other valid choice; the stroke: anchors, handles, pressure, seed, engine version; fitting on pen-up; exact cutting; dabs that never shift; recording the brush's marks and relaying only edited segments (engine 2); saving | 5A    |
| [18. Vector erasers](18-vector-erasers.md)                 | Whole line, up to intersection, touched part only; centre lines, not ink; loops and shapes; scope; a swipe worked out from the strokes at pen-down; the transparent-color trap; square ends on touched-part gaps; the pen's eraser end over any tool                      | 5A    |
| [19. Editing vector strokes](19-editing-vector-strokes.md) | Shapes as strokes; selecting and restyling; control points and line width; Connect by dragging and by choosing the ends, keeping every mark; Simplify that keeps smooth lines smooth; Rasterize; filling up to the vector path                                            | 5B    |

## Where it comes from

The design follows Gemini's research into Clip Studio Paint, Krita, Fresco, Illustrator, Affinity and Inkscape ([#97](https://github.com/TheSevenPens/devnotes/issues/97)) and Seven's decisions on it ([#72](https://github.com/TheSevenPens/devnotes/issues/72)). That research came from documentation and from reverse-engineered `.clip` files, not from testing Clip Studio Paint itself: where these pages say "as Clip Studio Paint does", check it there before relying on the detail. Checked by Seven in Clip Studio Paint so far: only centre lines crossing stop _erase up to intersection_ ([page 18](18-vector-erasers.md#centre-lines-cross-not-ink)); an end resting on a line stops it too; and Clip Studio Paint bends a trimmed end, which this app deliberately does not copy ([page 18](18-vector-erasers.md#where-a-trimmed-line-ends-and-why-its-end-then-counts)).

**The Mac run** ([codex-macpendemo-1](https://github.com/TheSevenPens/codex-macpendemo-1), December 2026), which reached stage 5B and was tried by Seven on the Cintiq, added what these pages call engine 2: the vector layer records the marks the brush made, and edits lay marks again only where the line changed. It also settled how Connect by dragging, Simplify and the touched-part eraser should behave. Its findings are on each page, with checks VS13–VS16, VE17 and ED6–ED8.

## The reference and its checks

The [vectors reference](../reference-vectors/) implements pages 17 to 19. It runs in Node, with no packages:

| Checks   | Page                                                              |
| -------- | ----------------------------------------------------------------- |
| VS1–VS16 | [17. Vector layers](17-vector-layers.md#checks)                   |
| VE1–VE17 | [18. Vector erasers](18-vector-erasers.md#checks)                 |
| ED1–ED8  | [19. Editing vector strokes](19-editing-vector-strokes.md#checks) |

`node test.mjs` runs all 41; `node check-faults.mjs` puts 45 known mistakes back one at a time, and each makes its check fail (VE3 and VE16 test design rules and have none). The images on these pages are drawn by the reference (`node generate-images.mjs`).

**The reference is not an app**: no layers, tiles, screen or pen. Its brush is a plain round dab with scatter; the app's is the full brush engine. **The reference itself has not been tried with a real pen**; the Mac run's version of engine 2, Connect by dragging and Simplify has (on the Cintiq, December 2026).

**Do not copy the reference.** Build your own, and use its checks as a list of what to test.
