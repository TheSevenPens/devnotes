---
description: Draft. The spec for stage 3B of the agent-build exercise - brushes that move paint - smudge and color mixing, brush dynamics, brush tips and textures, a stabiliser and symmetry.
---

# Stage 3B: brushes that move paint

> **Draft.** Its guide pages are written ([Part 3](../painter-depth/README.md), pages 8 to 10). Review them, and this spec, before briefing an agent.

**Folder:** `stage-3b/` · **Starts from:** your own `stage-3a-done` tag · **Ends with:** `stage-3b-done` · **Overview:** [Stage 3](stage-3-painter-depth.md)

## What it is for

So far every brush only adds paint (or removes it). Painters also push it around: blending two colors where they meet, dragging a stroke's edge, softening a shadow. And they expect a brush to respond to more than pressure, to take its shape from a tip image, and to hold a line steady. This part makes the brushes a painter's brushes, and it is the most pen-heavy part of stage 3: pressure, tilt, twist and speed all start to matter at once.

**The workflow it must support:** block in two colors side by side with a textured brush whose size follows pressure and whose angle follows the pen's tilt; blend the edge between them with a smudge brush, lightly then firmly; ink a long smooth curve with the stabiliser on; draw a symmetric shape with mirror symmetry on, through a rotated view.

## Read first

1. [8. Smudge and mixing](../painter-depth/8-smudge-and-mixing.md).
2. [9. Brush dynamics, tips and textures](../painter-depth/9-dynamics-tips-and-textures.md).
3. [10. Stabilisers and symmetry](../painter-depth/10-stabilisers-and-symmetry.md).
4. [Brush settings](../../painting-app-ui/brush-settings.md), for the panel.
5. [Performance](../performance.md#big-brushes-the-worst-case-is-the-largest-size), again: smudge at its largest size is a new worst case.

## Every element

### New brushes

| Brush | What it does |
| --- | --- |
| **Smudge** | Picks up color under the dab and carries it along the stroke, dragging paint. Settings: strength (how much it picks up), length (how long it carries it), sample the current layer or all visible layers. Pressure controls strength by default |
| **Blender** | A smudge brush that also adds a little of the current color, like a wet brush. Settings: as Smudge, plus how much color it adds |

### Brush settings, for every brush

| Setting | What it does |
| --- | --- |
| **Dynamics** | A list of pairings, each an *input* driving a *setting* through its own curve. Inputs: pressure, tilt amount, tilt direction, twist, speed, random. Settings: size, opacity, flow, angle, scatter, and for smudge brushes, strength. Edit a pairing's curve with 2B's square curve editor. Each brush keeps its own pairings |
| **Tip** | Round (as now), or one of a set of greyscale tip images (at least a flat chisel, a bristle and a textured round). The tip's angle comes from the dynamics: fixed, the stroke's direction, or the pen's tilt direction |
| **Texture** | A pattern fixed to the document, with a strength and a scale. Replaces the pencil's grain setting, which becomes this texture on the pencil |
| **Spacing** | As now, but shown, because tip images need different spacing |

### Stroke settings, shared by all brushes

| Setting | What it does |
| --- | --- |
| **Stabiliser** | Off, or a distance in screen pixels: the brush follows the pen only once the pen is that far ahead, as if pulled on a string. Separate from smoothing, which stays. A "catch up at the end" switch: when on, the stroke finishes at the pen-up point |
| **Symmetry** | Off; mirror left-right; mirror top-bottom; both; radial with 2 to 12 copies. The axis or centre is shown on the canvas and can be dragged. Symmetry is in document space, so it turns and flips with the view |

The brush settings panel and its preview from 2B show all of these, laid out as the guide's *Brush settings* page describes, inside the shell's Tool options section; Smudge and Blender join the brush list there ([The app shell](../../painting-app-ui/app-shell.md)).

## Rules

* **Smudge brushes read the layer's own pixels**, never a canvas, and the live smudge stroke looks as it will when committed.
* **Every dynamic is visible in the preview** before painting.
* **Tilt and twist go through the view**, as in Part 2, for the tip angle and for each symmetric copy.
* **Speed is measured in screen pixels per second** (it is about the hand, so it must not change with the zoom), smoothed, from sample timestamps, not from the frame rate.
* All of it works on every layer kind from 3A (smudging on a clipped layer, on a mask).

## Left out

Watercolor and wet-edge simulation, paint thickness (impasto), dual brushes, color dynamics (hue jitter), brush presets saved between visits, importing tip images, perspective rulers.

## Known limitations

As well as stage 3's [known limitations](stage-3-painter-depth.md#known-limitations):

* Smudge can sample every layer, but puts paint only on the current one: brushes that move paint on several layers at once are for a later stage.
* Brush settings are not saved between visits, and you cannot import your own tip images.
* No selections yet (3C): a smudge brush can drag paint anywhere on the layer.

## How it is checked

1. **The guide's checks** for Part 3 pages 8 to 10 (SM1–SM5, DY1–DY5, TP1, ST1–ST2, SY1–SY2), at six display scales, script-made and trusted input; fault proofs; **every earlier part's checks again**.
2. **Tests that combine features:**
   * **Smudge only mixes:** smudging across a red and a blue area at any strength produces only colors on the way between them (in sRGB), never outside; strength 0 changes nothing; the color moves in the stroke's direction.
   * **Sampling:** with "current layer", smudging over paint on another layer picks up nothing; with "all layers", it picks it up and puts it on the current layer.
   * **Dynamics:** for each input, a recorded stroke with that input changing and everything else fixed changes only the setting it drives, by the amount its curve says.
   * **Tilt through the view:** a chisel tip set to follow tilt makes the same mark, relative to the pen, in a view rotated 90° and flipped.
   * **Stabiliser:** a jittery recorded line comes out within one pixel of its average path, lags by the set distance while drawing, and reaches the pen-up point only with catch-up on.
   * **The preview shows it:** the brush preview's stroke varies pressure, tilt, twist and the time between samples, so every dynamic shows in it; for Smudge and Blender it crosses a boundary between two colors, so the mixing shows.
   * **One brush after another:** Smudge, then Blender, then Airbrush, along the same recorded path. The layer matches the same three strokes replayed on a fresh copy of it, pixel for pixel. Caches kept from one stroke must not leak into the next.
   * **Symmetry:** each copy of a stroke is the exact mirror or rotation of the original, pixel for pixel, including a tilted pencil's ellipses.
3. **Speed:** PF8 again, with Smudge and Blender at their largest size and a large textured tip, over two colors meeting in the stroke's path and on an empty layer; and a stroke with symmetry at 12 copies. Show that each timed stroke committed exactly once ([keeping speed tests honest](../performance.md#keeping-speed-tests-honest)).
4. **The page starts** every way it is opened; the launcher's links work.
5. **The review comment** for 3B.
6. **A real pen, at the end of the run:** the workflow above; smudging lightly and firmly; tilt and twist on a chisel tip (on a pen that reports twist); the stabiliser on a long curve.
