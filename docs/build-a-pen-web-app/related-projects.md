---
description: Other pen-aware web drawing apps and libraries worth reading, with notes on how Klecks draws a stroke.
---

# Other pen-aware web apps

| Project | What it is | Source |
| --- | --- | --- |
| [Kleki](https://kleki.com) / [Klecks](https://github.com/bitbof/klecks) | A raster painting app in the browser, with pressure, layers, blend modes and a stabilizer. Klecks is the open-source release of Kleki. | Open, MIT |
| [perfect-freehand](https://github.com/steveruizok/perfect-freehand) | A library that turns pressure samples into the outline of a smooth, variable-width stroke, drawn as one filled polygon rather than as dabs | Open |
| [tldraw](https://github.com/tldraw/tldraw) | A whiteboard by the author of perfect-freehand. Its [draw shape](https://tldraw.dev/sdk-features/draw-shape) builds a stroke outline with a freehand algorithm: width follows pen pressure, or speed for a mouse | Open; check its licence before reuse |
| [Excalidraw](https://github.com/excalidraw/excalidraw) | A whiteboard whose freehand tool uses perfect-freehand (a dependency of `@excalidraw/excalidraw` 0.18.1) | Open, MIT |
| [Photopea](https://www.photopea.com) | A browser image editor with pen pressure | Closed |
| [Concept Brute](https://github.com/seelnon/concept-brute) | A browser painting app on WebGL2, with a separate simulation for each medium (oil, sumi-e ink, watercolor, dry media) and pigment mixing. See [Concept Brute](../misc/concept-brute.md) | Source on GitHub, but no licence file: read it, do not copy it |
| Moko | An Electron painting app (WebGPU) with native helpers that recover lost pen samples and add WinTab. See [How Moko handles pen input](../misc/moko-pen-input.md) and [Moko's brush engine](../misc/moko-brush-engine.md) | Closed; read from its shipped code |

[HTML pointer events](../misc/html-pointer-events.md) lists smaller examples and test tools.

tldraw's documentation describes how it decides a pointer is a pen: a pen pointer type with non-zero pressure, or any pressure strictly between 0 and 0.5 or between 0.5 and 1, since a mouse reports exactly 0.5 while a button is down. That is useful where `pointerType` cannot be trusted.

## Two ways to draw a stroke

These projects split into two approaches:

* **Dabs** (Klecks, this guide's reference). Stamp a shape repeatedly along the path. Brush textures, soft edges and per-dab effects come naturally. Cost grows with stroke length and brush size.
* **Outline** (perfect-freehand, Excalidraw, tldraw). Compute the stroke's outline from the samples and their pressures, then fill it once. Strokes stay vector and smooth, and are cheap to redraw at any zoom. Textured or soft brushes are harder.

For a painting app, dabs. For notes, diagrams and handwriting, the outline approach is often the better fit.

## Kleki and Klecks

Notes from reading Klecks's pen brush (`src/app/script/klecks/brushes/pen-brush.ts`) and its curve code (`src/app/script/bb/math/line.ts`). Not run or measured here.

* **Dabs along a curve, not a polyline.** Each new sample adds a cubic Bézier segment between the previous two samples. The tangent at a sample points from the sample before it to the sample after it, and the control handles are a quarter of the segment length. So the curve runs one sample behind the pen: a segment is drawn only when the next sample shows which way the path turns.
* **Distance spacing, carried across segments.** Dabs are placed along each curve segment at a distance set by the dab size and a spacing setting, starting from the distance left over from the previous segment, as in this guide's [brush engine](5-brush-engine.md). Spacing is blended between the previous and current size along the segment.
* **Pressure interpolated along the curve**, from the previous sample's pressure to the current one, by position on the segment.
* **Size and opacity from pressure.** Size scales linearly with pressure; opacity, when pressure controls it, scales with pressure squared.
* **Canvas 2D.** A round dab is `arc` and `fill` on the layer's canvas context, with `globalAlpha` for opacity. Other brush tips are images drawn with `drawImage`, from pre-scaled 128, 64 and 32 pixel copies.
* **Changed tiles are tracked** per dab, for undo and for updating only what changed.
* **Coalesced events are read** in its pointer listener (`src/app/script/bb/input/pointer-listener.ts`).
* **Display scale.** The viewport watches `devicePixelRatio`, and switches the canvas to `image-rendering: pixelated` only when the ratio is a whole number.

Where Klecks differs from this guide's reference: it smooths with Bézier segments where the reference draws straight between samples; it draws with canvas 2D where the reference rasterizes in JavaScript; and it draws onto the layer directly with per-dab alpha, where the reference uses a separate stroke layer. Whether Klecks's opacity builds up where dabs overlap was not checked.
