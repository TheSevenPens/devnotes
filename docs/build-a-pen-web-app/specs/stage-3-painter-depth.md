---
description: >-
  Draft. Stage 3 of the agent-build exercise - the depth a painting app needs
  beyond the basics, in three parts - 3A compositing, 3B brushes that move
  paint, 3C selections and transforms - and the guide
---

# Stage 3: a painter's depth (draft)

> **Draft.** All the guide pages this stage depends on are written ([Part 3](../painter-depth/), pages 5 to 13, and the _Painting app UI_ pages), with tested references. Review them, and these specs, before briefing an agent.

**Starts from:** your own `stage-2b-done` tag · **Guide:** Part 3 (to be written), on top of Parts 1 and 2

## What it is for

Stage 2 built a painting app an artist could sketch and ink in. It is still missing things every artist expects from Krita, Clip Studio Paint or Procreate: layers that combine in more ways than "normal, at an opacity", brushes that push and mix paint instead of only adding it, and a way to select part of the picture and move it. Stage 3 adds them, in three parts:

| Part   | Spec                                                               | What gets built                                                                                                                                                    |
| ------ | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **3A** | [Compositing](stage-3a-compositing.md)                             | Blend modes, groups, clipping, layer masks and adjustment layers, in the real engine, at the full document size, with the live stroke right on every kind of layer |
| **3B** | [Brushes that move paint](stage-3b-brushes-that-move-paint.md)     | Smudge and color mixing, brush dynamics (pressure, tilt and speed driving several settings), brush tips and textures, a stabiliser, symmetry                       |
| **3C** | [Selections and transforms](stage-3c-selections-and-transforms.md) | Selecting with the pen, painting inside a selection, moving, scaling and rotating, the fill bucket                                                                 |

Each part has its own folder (`stage-3a/`, `stage-3b/`, `stage-3c/`), checks, review comment and tag (`stage-3a-done` and so on), like 2A and 2B. Unlike 2A and 2B, which split engine from interface, these split by topic, so each part has both.

## The order, and why

The parts are separate, but not independent. Build them in order:

* **3B needs 3A's answers.** A smudge brush picks up color from the picture. Which picture: the current layer, or everything visible? And when two colors mix, do they mix in sRGB, as stored, or in linear light? Both are decided in 3A.
* **3C reuses 3A's masks.** A selection is a greyscale mask over the document, the same kind of thing as a layer mask, and painting inside a selection is the same problem as painting through a mask. 3A builds that mask once, in `shared/mask/`; 3C uses it.
* **3C changes what 3B built.** Once there are selections, every brush, the eraser and the fill bucket must stay inside them. 3C reruns 3B's checks.

As always, no person takes part during the run: each part is tagged when its automated checks pass, and the real-pen tests for every part are run at the end.

## Shared code added

| Folder                  | Holds                                                                                                    | Built in |
| ----------------------- | -------------------------------------------------------------------------------------------------------- | -------- |
| `shared/mask/`          | A document-sized greyscale mask with tile bookkeeping and undo, painted with the same brushes as a layer | 3A       |
| `shared/compositing/`   | Blend modes, the layer tree, cached projections                                                          | 3A       |
| `shared/brush/` (grows) | Pickup and mixing, dynamics, tips, stabiliser, symmetry                                                  | 3B       |
| `shared/selection/`     | Selection shapes to masks, combining them, flood fill                                                    | 3C       |
| `shared/transform/`     | Moving, scaling and rotating pixels, with resampling                                                     | 3C       |

## Left out of all three parts

Text and vector layers, animation, filters other than the adjustment layers in 3A, perspective and mesh warps, liquify, layer effects (drop shadow, stroke), brush presets saved between visits, saving and opening layered files, layers without fixed edges, brushes that work on several layers at once, touch. All of these are candidates for later stages.

## Known limitations

After stage 3 the app still falls short of a desktop painting app in these ways. Each part's spec lists its own; the launcher and each app's notes show them, so an artist trying it knows what is missing and that it is planned.

* **Pixels moved off the canvas are lost when the transform is applied** (above). Layers have fixed edges.
* **Work cannot be saved and reopened.** Export makes a flat PNG; layers, masks and history are lost when the tab closes.
* **Touch does nothing.** No two-finger pan, zoom or rotate.
* **Brushes act on one layer at a time.**

## Decisions

Settled with Seven on 13 December 2026:

| Question                                  | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Which blend modes?                        | All of them: the twelve separable modes of the W3C _Compositing and Blending_ spec, plus Add, plus the four non-separable ones (Hue, Saturation, Color, Luminosity)                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Blend in sRGB or in linear light?         | sRGB, as stored, which is what most painting apps do by default and what the W3C formulas assume. The guide page explains linear light and shows the difference; the app does not need a switch                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Stay at 8 bits per channel?               | Yes. The guide page explains where 8 bits shows (dark gradients through several blend modes)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| What does smudge sample?                  | The current layer by default, with a "sample all layers" option, as in Krita and Clip Studio Paint. Artists often ask for brushes that move paint on several layers at once; that is for a later stage                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Magic wand?                               | Yes, in 3C, with a tolerance, and a choice between the connected area only (contiguous) and every matching pixel on the layer                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Can moved pixels go outside the document? | **Not yet: a known limitation.** Artists expect pixels moved off the canvas to be kept, as Krita, Photoshop and Clip Studio Paint do; Procreate cuts them off when a transform is committed, and its users lose work without realising. Doing it properly needs layers with no fixed edges, stored as tiles anywhere in space: an engine change under everything 2A and 3A built, planned as its own later stage. In 3C, a selection being transformed **floats**: it can go off the edge and come back as often as you like with nothing lost. Applying the transform clips at the document's edges, and the app says so before it does |

## Guide pages needed

Stage 2 worked because its guide pages existed first, each grounded in code that was checked. Stage 3 needs the same. Proposed, as **Part 3** of the guide, continuing Part 2's numbering, plus additions to _Painting app UI_. Each page gets a reference model with checks, and fault proofs, before it is published.

### For 3A: compositing

_All of these pages are written:_ [_Part 3_](../painter-depth/)_, and the Brush settings and Selection and transform tools pages. The outlines below are kept as the plan they were written from._

**5. Blend modes and color.**

1. What a blend mode is: the formula that combines a layer's color with what is below, before opacity. The W3C formula, `(1 − αb) × Cs + αb × B(Cb, Cs)`, then source-over, from [Layer management](../../painting-app-ui/layer-management.md#opacity-and-blend-modes), now with premultiplied 8-bit layers.
2. The separable modes, grouped by what artists use them for: darkening (multiply, darken, color burn), lightening (screen, lighten, color dodge, add), contrast (overlay, soft light, hard light), comparing (difference, exclusion). A table of known pixels for each.
3. The non-separable modes (hue, saturation, color, luminosity): what "luminosity" means in the W3C spec, and why they cannot be done one channel at a time.
4. sRGB and linear light: what gamma encoding is, why mixing in sRGB darkens the middle of a red-to-green gradient, why most apps do it anyway, and where 8 bits runs out. Pictures of each.
5. Checks: every mode against its table; empty areas show the layer's own color; opacity 0 is the layer hidden.

**6. Groups, clipping and masks in the engine.**

1. The stack becomes a tree. Isolated groups need their own picture of their children, composited first; pass-through groups do not. What that costs, per dirty region.
2. Clipping: a layer shown only where the layer below it has paint. Clipped to a group, or to a layer with a blend mode: what is clipped to what.
3. Layer masks: a greyscale mask that hides part of a layer without deleting it. Painting on the mask with the same brushes, black hides, white shows.
4. **Caching the picture around the active layer.** While painting, only the active layer changes: keep the composite of everything below it and of everything above it, and redraw three things per frame instead of the whole tree. When the cache must be thrown away.
5. The live stroke on any layer: a stroke on a multiply layer, inside a clipped layer, on a mask, or in a pass-through group must look on screen exactly as it will when committed. Part 2's L3, generalised.
6. What the eraser does on a mask, on a clipped layer, and on a layer in a group.
7. Checks: isolation (0.5 against 0.25), clipping, mask painting, the live stroke against the committed one in every case, and that a stroke redraws only the active layer's cached parts.

**7. Adjustment layers.** Invert, hue/saturation/lightness and levels, applied to everything below them (or below them in their group). Why hiding one restores the picture exactly. The cost: an adjustment above the active layer runs every frame. (Could be part of page 6.)

**Painting app UI: Layer management, extended.** Masks and clipping in the panel: the mask thumbnail beside the layer's, choosing whether the brush paints the layer or its mask, the clipping marker, the blend mode menu (grouped, with a live preview as the pointer moves over it), what Alt-click does on a mask in each app.

### For 3B: brushes that move paint

**8. Smudge and mixing.**

1. Adding paint against moving it. How a smudge brush works: pick up color under the dab, carry it, put it down further along, so the brush drags color.
2. The two usual settings: how much it picks up (color rate, or "mixing") and how long it carries it (smudge length). Pressure controls one or both.
3. What it samples: the current layer or every visible layer, and why sampling everything onto one layer is what artists expect when blending.
4. Mixing in sRGB against linear light, again, now inside a brush.
5. Reading pixels per dab: from the layer arrays, never from a canvas; what it costs at large sizes.
6. Checks: strength 0 changes nothing; smudging only mixes the colors present (no new colors outside their range); the color travels in the stroke's direction; sampling the right layer.

**9. Brush dynamics, tips and textures.**

1. Dynamics: any input (pressure, tilt amount, tilt direction, twist, speed, random) driving any setting (size, opacity, flow, angle, scatter), each pairing with its own curve, reusing the curve editor from [Pressure curves](../../processing-pen-data/pressure-curves/).
2. Speed as an input: measured from positions and timestamps, smoothed, in document pixels per second; why it depends on the view.
3. Brush tips: a greyscale image stamped instead of a circle, turned by the stroke's direction or the pen's tilt (through the view, as in Part 2), resampled when scaled.
4. Textures: a pattern fixed to the document, as the pencil's grain was, applied per dab or per stroke, and the difference it makes.
5. Checks: each input and setting pairing changes the pixels the curve says; tip angle follows the tilt through a rotated, flipped view; texture stays put when the view moves.

**10. Stabilisers and symmetry.**

1. The stabiliser against Part 2's smoothing: smoothing averages samples; a stabiliser (a "lazy" rope) lets the brush follow the pen only once the pen is a set distance away, giving very steady lines at the cost of lag. The catch-up when the pen lifts, or not.
2. Symmetry: mirror across a line, or repeat around a centre (radial). Each copy of a dab turned and mirrored, tilt and twist too.
3. Checks: a jittery line comes out steady and lags by the rope length; a symmetric stroke's copies are exact mirrors, pixel for pixel.

**Painting app UI: a new page, Brush settings.** How painting apps lay out many settings without overwhelming: the dynamics editor (an input, a setting and a curve), tip and texture pickers, previews. Grounded in what Krita, Clip Studio Paint and Procreate show.

### For 3C: selections and transforms

**11. Selections.**

1. A selection is a mask: 0 outside, 1 inside, partial at soft edges. Everything that changes pixels multiplies by it.
2. Shapes: rectangle, ellipse, lasso (freehand, drawn with the pen) and polygon. Turning a lasso into a mask: the even-odd and non-zero fill rules, and which one artists expect when a lasso crosses itself.
3. Combining: add, subtract, intersect. Anti-aliased edges, feathering, select all, none and invert.
4. The magic wand: a flood fill from a point, with a tolerance, on the current layer or the whole picture.
5. Showing it: "marching ants" on the overlay, cheap to draw and never touching the document.
6. Checks: shapes cover exactly the areas the geometry says; self-crossing lassos; painting, erasing and clearing never change a pixel outside the selection, and soft edges change partly.

**12. Transforms.**

1. Moving, scaling, rotating and flipping a selection or a layer. Preview while dragging; apply once at the end, so quality is lost once, not once per step.
2. Resampling: nearest, bilinear, bicubic; what each does to hard edges and to pixel art; why rotating by 90° should be exact.
3. Handles that work with a pen: sizes, where the rotate handle goes, what a tap outside does.
4. Checks: a move by whole pixels is exact; rotating four times by 90° gives the original; scaling up and down with bilinear stays close; undo restores exactly.

**13. Fill.**

1. The fill bucket: a flood fill on the current layer or the whole picture, with a tolerance.
2. What makes fills usable for lineart: filling under anti-aliased edges (expanding the fill by a pixel or two), and closing gaps, so a small break in a line does not let the fill leak.
3. Speed: a flood fill over a 4000 × 3000 document, without recursion.
4. Checks: a closed shape fills exactly; a 3-pixel gap leaks without gap closing and does not with it; no halo under anti-aliased lines with expansion; the fill stays inside a selection.

**Painting app UI: a new page, Selection and transform tools.** The tool bar and options, using modifiers with a pen (a pen has no Shift key: on-screen modifier buttons), and the transform box.

### Changes to existing pages

* [Performance](../performance.md): caching around the active layer, adjustment layers above it, smudge reading pixels, a flood fill on a large document; a PF check for each.
* [Evaluation checklist](../checklist.md): items for the mistakes these pages warn about.
* [Part 2](../painter/): a pointer onward to Part 3.
* Check ids: _Layer management_'s checks are LM1 to LM11, so they no longer clash with Part 2's L1 to L7. Part 3's pages use BM, GM and AJ.

## How it is checked

The same as stage 2, part by part: the guide's checks for each part at six display scales with script-made and trusted input, combined tests, fault proofs, the checklist, speed (including PF8 with the new brushes), the startup checks, every earlier part's checks again, and, at the end of the run, real-pen tests written for each part.
