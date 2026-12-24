---
description: >-
  How Moko, an Electron painting app, models and paints brushes, read from its
  shipped code and default brush pack. A Photoshop-style dab engine with
  Photoshop and Clip Studio import, mip-filtered tips,
---

# Moko's brush engine

Moko is a painting app by Marc Brunet (Cubebrush), built on Electron. Its pen input is in [How Moko handles pen input](moko-pen-input.md), and how it stores the canvas and draws dabs on the GPU is in [Moko's GPU canvas](moko-gpu-canvas.md#brush-dabs). This page is about the brush itself: what a brush is made of, and the kinds of paint it can simulate.

> **Read from version 1.0.0** on 15 December 2026, the day after its release, **and checked against the Windows build of 1.0.1** on 24 December. [What the update changed](moko-brush-engine.md#what-the-update-changed) lists the differences. **Take another pass at a later version.** In 1.0.0 the Mac build's brush code was byte-identical to the Windows build's ([Moko's GPU canvas](moko-gpu-canvas.md#macos)); the 1.0.1 Mac build has not been compared.
>
> **How sure each part is.** Three sources, each marked: **brush pack** (the default brushes' settings, a plain JSON file), **shader** (WGSL source, which ships readable inside the minified bundle, comments included), and **minified** (the page's JavaScript, which could be read wrong in small ways). The original review was static. The later Mac comparison includes Seven’s visual observation. We have no instrumented Moko stroke measurements.

## In short

* **A dab engine with Photoshop's brush model.** The settings follow Photoshop's brush panel almost one for one, which lets Moko import Photoshop and Clip Studio brushes.
* **Flow and opacity are separate,** as two GPU buffers per stroke ([Moko's GPU canvas](moko-gpu-canvas.md#brush-dabs)): the model in [Opacity, flow and build-up](../build-a-pen-web-app/5-brush-engine.md#opacity-flow-and-build-up).
* **Image tips are mip-filtered** by the dab's size on screen, so a textured tip shrunk small does not break into holes.
* **Paint simulations sit on top of the dabs:** smudge, a mixer with pigment mixing, watercolor, and "natural" oil brushes with per-bristle paint and height.

## What the update changed

The excerpts of the dab, mixing and bristle shaders we had kept from 1.0.0 are all still there, unchanged apart from layout and minified names. The changes are in the defaults and around the engine:

* **Pigment mixing is now the default for smudge and mixer brushes.** All 20 of them in the default pack use it. In 1.0.0, 13 did; the others mixed as plain color. Other modes can still be chosen. **Brush pack.**
* **One pressure curve can drive every brush,** in place of each brush's own ([pressure](moko-pen-input.md#pressure)). **Minified.**
* **Watercolor keeps spreading after the pen lifts,** according to the release notes. The pack's setting for it (`settle`, 1.2 seconds on all seven watercolor brushes) and the code that runs it were already in 1.0.0, so what changed there was not found. The loop updates one painted area at a time, at most about 30 times a second, and stops early when the next stroke starts. **Brush pack, minified.**
* **The default pack** still has 77 brushes in nine groups. Nine brushes and one group were renamed; apart from color mixing, no brush's paint settings changed. **Brush pack.**
* **Imports,** from the release notes: some Clip Studio brushes that came in upside down are now upright, and Photoshop brush files can be up to 2 GB.

## Freehand curves

**Mac 1.0.0, minified; the 1.0.1 Windows build has the same functions, precision and step cap.** The shipped JavaScript contains a separate curve step even with the stabilizer at zero. Follow `feedCurvePoint`, `stampCurve`, `walkTo` and `flushCurve` in the main renderer bundle. The first three points allow the first span to be drawn. Four points then supply the neighbors for each interior span. The final span is flushed on release.

The curve evaluator uses the cubic Hermite basis with distance-aware, limited derivatives. It can take a straight path across an isolated gap. It subdivides according to the bend and view scale, with a 0.12 px precision parameter and a cap of 128 steps. The distance walker receives intermediate positions, pressure and pen data. Leftover distance carries forward to the next piece.

This explains how a brush with zero stabilization can still draw smooth fast arcs. See [Freehand curve reconstruction](../processing-pen-data/curve-reconstruction.md) for the implementation we tested, the differences from Krita and the sparse circle test.

## What a brush is made of

**Brush pack.** The default pack (`mb-foundations`, a 10 MB zip) is a manifest plus one image per tip: 77 brushes in nine groups, such as Pencil Wands, Ink Quills, Watercolor Potions and Beast Bristles. Each brush has about 60 settings:

| Group          | Settings                                                                                                                                                                                         |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Tip            | `tip` (59 of the 77 use an image, `sampled`; 8 are `round`; others `chalk`, `dots`, `splatter`, `bristle`), hardness, roundness, angle, flip, follow direction, tilt scale                       |
| Spacing        | `spacing` as a percentage of the tip; most defaults are 1 to 10%                                                                                                                                 |
| Dynamics       | size, angle, roundness, opacity, flow, scatter and count, each with a `control` (pressure, direction, fade, off), a `jitter` and a `minimum`                                                     |
| Transfer       | opacity, flow, build-up, wet edges                                                                                                                                                               |
| Color dynamics | foreground/background, hue, saturation and brightness jitter, purity, per tip or per stroke                                                                                                      |
| Texture        | a pattern, scale, brightness, contrast, blend, depth with its own pressure and tilt curves, per tip or per stroke, and a `coverageModel` (`csp`, Clip Studio's way of applying texture, on most) |
| Dual brush     | a second tip with its own size, spacing, scatter, count and blend                                                                                                                                |
| Pressure curve | five points; 72 of the brushes use a straight line                                                                                                                                               |
| Stabilizer     | `smooth` mode, with an amount; 0 on 71 of the brushes                                                                                                                                            |
| Paint modules  | `smudge`, `mixer`, `watercolor`, `natural`, `relief`, `pose`, `taper`, `correction` (below)                                                                                                      |

Every pressure-driven setting has a minimum, as Photoshop's do: a Pixie pencil's size goes from 29% to 100% of its size with pressure.

**Minified.** Moko imports Photoshop brushes (`.abr`, in a worker of its own) and Clip Studio brushes, with a screen that offers to bring brushes over from Photoshop or Clip Studio Paint. Keeping Photoshop's model, rather than inventing one, is what makes those imports possible.

## Tips

**Shader.**

* **Mip-filtered tips.** The shader works out how many tip texels fall in one screen pixel and samples the matching mip level. The comment gives the reason: "Minifying a sampled tip at level zero aliases its fine grain into holes."
* **A Photoshop-matching shrink.** An optional `photoshopTipShrink` filter shrinks a tip the way Photoshop does, instead of using mips.
* **Nozzles.** Tips can come from an atlas of several images (_nozzles_), used in sequence; atlas tiles keep level 0, so a neighboring image cannot bleed in through a smaller mip.
* **Tips can carry color.** A tip with `tipColor` other than `mask` paints the tip image's own colors.

## Paint simulations

These change the dab from "stamp a color" to "move paint".

* **Smudge** (8 default brushes). A strength, finger painting, and whether to sample all layers, with dynamics for wetness and mix. **Brush pack, shader.**
* **Mixer** (12). The brush carries paint: `wet`, `load` and `mix`, auto clean and auto load, and a `colorMixing` setting. **Pigment mixing** uses a **Mixbox** lookup table, loaded as a 3D texture labelled "Moko Mixbox LUT", so blue and yellow make green rather than grey. Since 1.0.1 every default smudge and mixer brush uses it. **Brush pack, minified.**
* **Watercolor** (7). Water, pigment, spread, edge, granulation, roughness, staining, paper wetness, drying, settle, charge, pull and glaze. **Brush pack;** the shader has watercolor grain and mixing functions.
* **Natural** (7, all `oil`). Mix, load, drag, viscosity, bristles, length, dryness and stretch. **Shader:** each bristle has its own paint load at the stroke's start, drifts along the stroke on two slow waves, and releases and runs dry at its own rate; fast strokes stretch the waves. The paint leaves height, which later strokes rework. The shader comments read like a design log: "Marc preferred r6's bristle variation, so the r6 model is back".
* **Paper.** A 5.6 MB canvas heightmap ships with the app, with paper settings for scale, depth and contact, and the shaders have paper-height functions. Which paint types react to it was not traced. **Minified, shader.**

## Compared with these notes

* [The brush engine](../build-a-pen-web-app/5-brush-engine.md) places dabs by distance and separates opacity from flow. Moko does the same, at much denser spacing (1 to 10% of the tip, against the guide's 15%). That density only works because opacity is a cap. Moko's cap rises toward each dab's own opacity, the _wash_ model the guide now describes and checks (B11).
* [Dynamics, tips and textures](../build-a-pen-web-app/painter-depth/9-dynamics-tips-and-textures.md): Moko's dynamics are Photoshop's (control, jitter, minimum per setting). It also has **mip-filtered image tips**, which the chapter now covers (check TP1), following Moko.
* Moko draws **small round dabs by exact area** (`roundPixelArea`), which [the brush engine](../build-a-pen-web-app/5-brush-engine.md#small-dabs-coverage-by-area) now does too (check B13).
* [Smudge and mixing](../build-a-pen-web-app/painter-depth/8-smudge-and-mixing.md) now describes smearing and dulling. Moko's smudge is a smear: each dab samples the patch the previous dab left, swept along the direction of travel. The guide mixes in RGB. Moko adds **pigment mixing** through Mixbox, and a brush that carries and runs out of paint.
* [Smoothing: what the artist feels](../processing-pen-data/smoothing-what-the-artist-feels.md): almost every default Moko brush has its stabilizer at 0.

## What it teaches

1. **Copy a model artists already know.** Photoshop's brush model costs nothing to learn for most artists, and makes brush import possible.
2. **Keep flow and opacity apart in the engine,** not only in the interface, so dense spacing and build-up do not darken a stroke.
3. **Filter tips by screen size.** An image tip shrunk without mips loses its grain.
4. **Natural media is a model of paint, not of stamps:** per-bristle load and drying, pigment mixing, wetness and height.

## Sources

The default brush manifest and excerpts of the brush shaders are kept in the project's working files, not in this repository, since they are Moko's.
