---
description: Part 5 of the guide. Vector layers as in Clip Studio Paint - strokes kept as editable centre lines with the pen's pressure, drawn by the brush engine at the document's resolution; the vector eraser in its three modes; shapes, control points, Connect, Simplify and filling up to the vector path - with a tested reference.
---

# Part 5: vector layers

Inkers use **vector layers** in Clip Studio Paint because a line drawn there stays a line: it can be erased whole, or back to where it crosses another, with nothing left behind; bent, thinned and joined after it is drawn; and filled under without halos. Part 5 builds them the way Clip Studio Paint does, as part of a painting app. It matches [stage 5](../specs/stage-5-vector-layers.md).

**Read Parts 1 to 4 first.** Vector strokes are drawn by Part 1's and Part 3's brush engine, composited by Part 3's layer tree, and saved in Part 4's file format.

| Page | What it adds | Stage |
| --- | --- | --- |
| [17. Vector layers](17-vector-layers.md) | Drawing at the document's resolution, and the other valid choice; the stroke: anchors, handles, pressure, seed, engine version; fitting on pen-up; exact cutting; dabs that never shift; saving | 5A |
| [18. Vector erasers](18-vector-erasers.md) | Whole line, up to intersection, touched part only; centre lines, not ink; loops and shapes; scope; a swipe worked out from the strokes at pen-down; the transparent-colour trap | 5A |
| [19. Editing vector strokes](19-editing-vector-strokes.md) | Shapes as strokes; selecting and restyling; control points and line width; Connect by gesture and by choosing the ends; Simplify; Rasterize; filling up to the vector path | 5B |

## Where it comes from

The design follows Gemini's research into Clip Studio Paint, Krita, Fresco, Illustrator, Affinity and Inkscape ([#97](https://github.com/TheSevenPens/devnotes/issues/97)) and Seven's decisions on it ([#72](https://github.com/TheSevenPens/devnotes/issues/72)). That research came from documentation and from reverse-engineered `.clip` files, not from testing Clip Studio Paint itself: where these pages say "as Clip Studio Paint does", check it there before relying on the detail. Checked by Seven in Clip Studio Paint so far: only centre lines crossing stop *erase up to intersection* ([page 18](18-vector-erasers.md#centre-lines-cross-not-ink)); an end resting on a line stops it too; and Clip Studio Paint bends a trimmed end, which this app deliberately does not copy ([page 18](18-vector-erasers.md#where-a-trimmed-line-ends-and-why-its-end-then-counts)).

## The reference and its checks

The [vectors reference](../reference-vectors/README.md) implements pages 17 to 19. It runs in Node, with no packages:

| Checks | Page |
| --- | --- |
| VS1–VS12 | [17. Vector layers](17-vector-layers.md#checks) |
| VE1–VE16 | [18. Vector erasers](18-vector-erasers.md#checks) |
| ED1–ED5 | [19. Editing vector strokes](19-editing-vector-strokes.md#checks) |

`node test.mjs` runs all 33; `node check-faults.mjs` puts 35 known mistakes back one at a time, and each makes its check fail (VE3 and VE16 test design rules and have none). The images on these pages are drawn by the reference (`node generate-images.mjs`).

**The reference is not an app**: no layers, tiles, screen or pen. Its brush is a plain round dab with scatter; the app's is the full brush engine. **Nothing here has been tried with a real pen.**

**Do not copy the reference.** Build your own, and use its checks as a list of what to test.
