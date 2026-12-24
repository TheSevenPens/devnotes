---
description: >-
  How Concept Brute, an open-source browser painting app, takes pen input and
  paints, read from its source. A WebGL2 engine with one simulation per kind of
  paint, compared with Moko and Krita, and what these notes take from it.
---

# Concept Brute: input, brushes and architecture

Concept Brute is a painting app that runs in the browser, written by one painter for their own use and published on GitHub in December 2026 ([seelnon/concept-brute](https://github.com/seelnon/concept-brute), [live build](https://seelnon.github.io/concept-brute/)). It is plain JavaScript, WebGL2 and a small Rust WebAssembly module, with no framework and no runtime dependencies. Its author describes it as "fast, dirty, artistic": one-layer painting with physical paint, not an editor.

It makes a useful third comparison next to [Moko](moko-pen-input.md), a closed Electron app on WebGPU, and Krita, a native app on Qt. All three are dab or simulation engines, but each made different trade-offs on input, color depth and where the document lives.

> **Read from the source at commit `6028fa4`** (19 December 2026), not run with a tablet. Statements are from reading the code. Nothing here is measured. Files are named so each point can be checked.
>
> **The repository has no licence file.** The README says the code and ideas are open, but without a licence the code is not licensed for reuse. These notes describe ideas and behavior. Do not copy its code into the reference app.

## In short

* **Input is plain pointer events, done carefully.** Coalesced events are queued and painted once per frame, much as [Live input](../build-a-pen-web-app/6-live-input.md#coalesced-events) recommends. There are no native helpers. A lot of code recovers from lost `pointerup` events and stray mouse events from the pen.
* **It drops samples on purpose under load.** Each frame paints at most 24 samples for stamp brushes and 6 for the simulated paints, and the queue is capped at 96. Krita and Moko paint every sample they get.
* **The curve between samples is the midpoint quadratic Bézier.** It is smooth and cheap, but it does not pass through the pen's positions. Moko and Krita draw curves that do.
* **One engine per kind of paint.** Oil, sumi-e ink, watercolor, dry media, fluid paint, a sponge and several smudges each have their own GPU simulation with their own state textures. Most of the code is here: the sumi-e engine alone is 500 KB.
* **The document is 8-bit Canvas 2D.** The GPU holds 256-pixel tiles while a stroke is drawn, then copies them back into 512-pixel Canvas 2D chunks. Projects are saved to IndexedDB as **lossy WebP**.

## Architecture

| Part | How it is built | Where to look |
| --- | --- | --- |
| Document | An infinite or fixed canvas of 512 px chunks, each a Canvas 2D canvas per layer. 3 paint layers and 1 image layer. 8-bit RGBA | `src/constants.js`, `src/engine.js` |
| GPU | One WebGL2 context (`powerPreference: 'high-performance'`, no `desynchronized`). Each tool keeps a pool of 256 px tiles and 1024 px work buffers, and draws straight into the chunk's GPU texture while the stroke runs | `src/engine/gpuRenderer.js`, `src/tools/*Gpu.js` |
| Back to the document | At the end of a stroke, changed tiles are read back with pixel buffer objects and fences, a little at a time (about 2 ms per frame), and drawn into Canvas 2D. A later stroke over a pending tile flushes just that tile first | `src/engine/gpuCommitQueue.js` |
| Shaders | Compiled in the background with `KHR_parallel_shader_compile`, one or two programs at a time, and every tool is warmed up at start, so the first stroke does not stall on compilation | `src/engine/shaderCompiler.js`, `src/tools/prewarm.js` |
| CPU-heavy work | Liquify and the CPU fluid paint run in Rust compiled to WebAssembly, with no allocation in the inner loops | `src/wasm/` |
| Undo | 30 actions. Each keeps copies of the 256 px patches a stroke touched, from a pooled set of canvases capped at 64 MB | `src/engine/history.js`, `src/engine/backupPool.js` |
| Saving | IndexedDB, by project. Chunks grouped into sectors of 8 × 8 and stored as WebP at quality 0.95. Writes are batched and flushed when the page is hidden | `src/storage.js`, `src/projectManager.js` |
| Diagnostics | A frame-drop monitor that names the phase of the stroke a slow frame was in (first dab, curve drawing, backup, GPU flush) | `src/perfMonitor.js` |

Two choices stand out against these notes:

* **The canvas of record is the CPU copy, and the GPU is a cache during the stroke.** That is the opposite of Moko, whose tiles live on the GPU and are read back later ([Moko's GPU canvas](moko-gpu-canvas.md)). It keeps saving, undo and the Canvas 2D fallback simple, at the cost of a readback after every stroke. That cost is why the readback queue exists.
* **Saving is lossy.** WebP at quality 0.95 changes pixels each time a chunk is saved again. A painter who reopens and saves many times can lose quality over time. [The file format](../build-a-pen-web-app/documents/15-the-file-format.md#exact-pixels) requires exact pixels, and this is a good example of why.

## Pen input

All of this is in `src/engine.js` (event handlers) and `src/engine/stroke.js` (what a sample does).

### Events

* **`pointermove` on the window, with `getCoalescedEvents()`.** Each coalesced sample is copied (position, pressure, tilt, twist, buttons, `timeStamp`) into a queue, and one `requestAnimationFrame` drains it. Nothing is drawn inside the event handler. On `pointerup` the queue is drained at once so the end of the stroke is not lost.
* **No `pointerrawupdate`, no predicted events.**
* **Fallbacks for lost events.** If Chromium swallows a `pointerup` (released outside the window, or while busy), `mouseup` and `mousemove` with no buttons end the stroke. A `pointermove` with `buttons` 0 also ends an orphaned stroke. Touch events are watched as a backup so no touch pointer stays stuck.
* **Mouse events from the pen are ignored** for a short time after the pen last touched or lifted: 45 ms for a mouse move with no button down, 100 ms with one. The cursor then does not jump to where Windows puts the synthetic mouse.
* **Pen wins over touch.** A pen in contact cancels any pinch gesture and drops touch pointers, which works as simple palm rejection.

### Values

* **Pressure only from `pointerType` `pen`.** Mouse and touch paint at full pressure.
* **The first sample's pressure is not trusted.** At `pointerdown`, pressure 0 or exactly 0.5 is treated as "no pressure yet" and replaced by 0.15. When the second sample arrives, the first point is given that sample's size, opacity and pressure before anything is drawn. The first dab then matches the stroke, not a guess. Moko solves the same problem differently: it can wait for the next few samples and use their pressure for the first dab.
* **Exactly 0.5 is a risky test.** A pen that really reads 0.5 at contact also gets 0.15. tldraw's rule ([Other pen-aware web apps](../build-a-pen-web-app/related-projects.md)) uses 0.5 as the sign of a mouse, which is only safe when `pointerType` cannot be trusted.
* **Pressure is smoothed over time.** An exponential average with a 16 ms time constant, its weight clamped between 0.22 and 0.72, so pressure behaves the same at 60 Hz and 240 Hz. This adds a little lag to pressure and softens tapers. Moko also eases pressure, by 45% of the change per sample, but lets it fall quickly so a lift is not delayed.
* **Speed is smoothed too** (42 ms time constant). Coalesced samples with nearly the same timestamp are given a 4 ms gap, so speed does not spike.
* **No pressure curve.** Each brush has a pressure influence for size and opacity: 0 to 1 blends between no effect and linear, and values above 1 use pressure to that power. The dry media have a **pressure gate**: below it, a stroke catches only the paper's peaks.
* **Tilt is used only by dry media.** Twist is copied but not used. The eraser end of the pen is not handled.
* **Samples closer than 0.1 px are dropped.**

### Painting per frame, and what it drops

`flushStrokeMoveBatch` decides how many of a frame's samples reach the brush:

| Brush | Samples painted per frame |
| --- | --- |
| Stamp brushes (main brush, eraser) | Every *n*th, so that at most 24 are painted, plus the last |
| Oil, fluid, sumi-e, dry media, watercolor, smudge | At most 6, spread evenly, plus the last |
| Liquify | The middle sample and the last |

The queue itself keeps at most 96 samples and drops the oldest after the first. At 60 frames a second, 24 samples a frame is 1,440 a second, so a steady stroke loses nothing. The limits matter when a frame is slow. A 50 ms frame at 300 Hz holds 15 samples, and a simulated paint brush uses 6 of them. That keeps the app responsive, but the stroke's shape then depends on frame time. [Live input](../build-a-pen-web-app/6-live-input.md#coalesced-events) asks for every sample, and Moko and Krita keep them all.

### The curve between samples

For stamp brushes, each sample after the second draws a quadratic Bézier from the midpoint of the previous two samples to the midpoint of the last two, with the middle sample as the control point. Size, opacity and color follow the same curve. The curve is cut into at most 24 straight pieces about 4 px long, and dabs are spaced along those. The half segment left at the end is drawn on release.

This is the classic "midpoint smoothing". It is cheap and always smooth, but **it cuts corners**: the stroke never passes through the pen's positions except the first and last. On a fast, sharp turn the stroke is visibly rounder than the motion. [Freehand curve reconstruction](../processing-pen-data/curve-reconstruction.md) uses curves through the samples, as Moko and Krita do.

### Stabilizers

* **Lazy mouse** (`src/lazyMouse.js`): a string from the cursor to the nib, built as a chain of 14 bones with stiffness, wobble and damping, stepped once per frame. At full stiffness it becomes a straight-line tool, and Shift snaps to 45°. Because it steps once per frame, its feel depends on frame rate.
* **Follow stroke angle** (`src/tools/followAngle.js`): a tip that turns with the stroke ignores the first small movements and holds its angle through small jitter and stops. It snaps instead of sweeping when the stroke reverses. Without these, a tip that follows direction spins on a tap and fans out when scrubbing.

## The brush engine

### The main brush: dabs

`src/engine/stroke.js` spaces dabs along each curve piece by `size × spacing` (default 5%, never less than 0.5 px on the GPU), carrying the remainder to the next piece. There are never more than 384 dabs per piece. Each dab can have jitter in position, size, angle and hue, and speed can change size, opacity, hue and value.

`src/tools/mainBrushGpu.js` draws them, instanced, into an 8-bit stroke buffer. Its default **non-stacking** mode keeps, for each pixel, the highest alpha any dab gave it. Where a stronger dab covers a weaker one, colors are mixed by how much the alpha rose. The stroke is then composited once at the brush opacity. This is these notes' stroke-opacity model ([Opacity, flow and build-up](../build-a-pen-web-app/5-brush-engine.md#opacity-flow-and-build-up)), with color mixing inside the stroke added. An additive mode lets dabs build up instead. Brushes can add relief (a highlight and shadow pass from the tip) and a texture fixed to the canvas.

### Paint that moves

Each of these is a simulation of its own, with state textures beside the color:

| Engine | What it simulates | State it keeps |
| --- | --- | --- |
| Oil and palette knife | Paint that stays put unless pushed (a Bingham plastic). Up to 48 bristle clumps, each with its own color and paint load. Furrows and ridges in a height field. The knife reads the tip as a blade | Paint color, 16-bit height and state, per-clump reservoirs |
| Sumi-e ink | Water on the paper's surface and in its pores, ink that moves, ink that sinks in and ink that has dried, with shallow-water flow | Seven 16-bit float textures per tile |
| Watercolor | Navier-Stokes flow with pressure passes, blooms and edge darkening, sharpened when the stroke ends | Pigment, velocity |
| Dry media | Chalk, charcoal, graphite, pastel, wax. Angular tip sections that wear flat. Light strokes catch the paper's peaks, heavy ones fill the valleys | Paper height |
| Sponge | A 6 × 6 grid of cells that each soak up color and release it under pressure | Cell reservoirs |
| Smudges | A carried patch (64 × 64) picked up from the canvas and laid down along the stroke, with pickup and carry rates. Also dry smudge, water, knife and a Navier-Stokes smear | Carried patch, coverage |

* **Paper is part of the paint.** A procedural canvas surface (height, pores, fibers) is baked once into a texture array, and the oil, ink and dry engines read it.
* **Pigment mixing.** Mixing can be plain RGB, RYB, or a pigment model the code calls "Mixbox-style": its own four-pigment Kubelka-Munk model (white, yellow, magenta, blue over 8 wavelength bands) in JavaScript and GLSL. It is not the Mixbox library Moko uses.
* **Programmable brushes.** A block-based script (`src/tipScriptEngine.js`) can change size, opacity, flow, color and jitter per frame and per dab, from pressure, speed and direction.

## Compared with Moko and Krita

### Input

| | Concept Brute | Moko 1.0.1 | Krita |
| --- | --- | --- | --- |
| Platform | Browser page | Electron (Chromium) with native helpers | Native, through Qt |
| Pen APIs | Pointer events only | Pointer events, plus native recovery of lost Windows samples, and WinTab in a helper process | WinTab or Windows Ink on Windows, through Qt's tablet events |
| Samples painted | Coalesced, decimated per frame under load (24 or 6 per frame) | Coalesced, plus `pointerrawupdate` in some places. No per-frame cap found | Every tablet event Qt delivers |
| First pressure | Replaced by the second sample's | Can wait for the next samples and use theirs | Not checked |
| Pressure response | Influence (linear blend or power), smoothed over time | Five-point curve per brush, or one shared by all brushes, with a minimum. Eased, with a fast fall | Global curve, plus a curve per setting and sensor |
| Tilt and twist | Tilt in dry media only. Twist unused | Read, from pointer events or WinTab | Sensors for tilt, rotation, tangential pressure |
| Eraser end | Not handled | Treated as a tip | Its own tool and preset |
| Between samples | Midpoint quadratic Bézier (does not pass through samples) | Limited cubic Hermite through samples, subdivided by zoom | Cubic Bézier through samples |
| Stabilizers | Lazy-mouse string with physics. Follow-angle deadzone | Smoothing amount, 0 on most brushes | None, Basic, Weighted, Stabilizer |

### Brush engine

| | Concept Brute | Moko 1.0.1 | Krita |
| --- | --- | --- | --- |
| Model | A dab engine plus one simulation per medium | Photoshop's brush model, with paint modules (mixer, watercolor, natural) | Many brush engines (pixel, color smudge, bristle, and others) with shared sensors |
| GPU | WebGL2 for every tool | WebGPU | CPU painting, GPU display |
| Color depth | 8-bit everywhere, 16-bit float only in simulation state | 16-bit float stroke buffers (32-bit where blendable) | 8, 16 and 32-bit per document |
| Opacity and flow | Stroke opacity (maximum alpha) with in-stroke color mixing, or additive | Flow under an opacity ceiling (wash) | Build-up by default, Wash as an option |
| Smudge | A carried patch with pickup and carry rates, plus five other smudges | Smear, with wetness and mix | Smearing or dulling |
| Pigment mixing | RGB, RYB, or its own Kubelka-Munk model | Mixbox lookup table | In the layer's color space |
| Paper | Procedural height, pores and fibers used by the paint | Shipped heightmap | Textures as brush options |
| Settings | A few sliders per brush, plus scripts | About 60 per brush, Photoshop and Clip Studio import | Many per engine |

**In one line each:** Krita is the general engine, every sample kept, CPU painting at any depth. Moko is Photoshop's model done carefully on WebGPU, with native code to rescue input. Concept Brute gives up exactness (dropped samples, corner-cutting curves, 8-bit, lossy saves) for speed and for paint that behaves physically.

## What these notes take from it

**Worth copying as ideas:**

1. **Fix the first dab once the second sample arrives.** Hold the first point until the next sample gives a real pressure, then draw it with that. It removes the blob or speck at the start of a stroke without guessing.
2. **Smooth pressure by time, not by sample.** A weight from `1 − e^(−dt/τ)` makes the filter behave the same at 60 Hz and 240 Hz. This matches the warning in [Coalesced events](../build-a-pen-web-app/6-live-input.md#coalesced-events) that averaging over different samples is a different filter.
3. **Give a follow-direction tip a deadzone and a snap,** so taps do not spin it and scrubbing does not fan it.
4. **Recover from lost `pointerup`.** Watch `mouseup` and button-less moves as a backstop, so a stroke cannot stay stuck on.
5. **Compile shaders in the background and warm every tool at start** with `KHR_parallel_shader_compile` (WebGL) or async pipeline creation (WebGPU).
6. **Read back to the CPU a little at a time** with PBOs and fences, and flush just one tile when a new stroke needs it.
7. **Name the phase of a slow frame.** A monitor that says "the backup took 9 ms" is more useful than a frame-rate number.
8. **Paper as data the paint reads**, and a pressure gate for dry media, are cheap ways to make media feel physical.

**What to avoid:**

1. **Dropping samples when frames are slow.** If a frame is too slow, make the per-sample work cheaper. Do not skip samples: the stroke then depends on frame time.
2. **Midpoint smoothing as the only curve.** It cuts corners. Use a curve through the samples ([Freehand curve reconstruction](../processing-pen-data/curve-reconstruction.md)).
3. **Treating pressure exactly 0.5 as "no pressure" for a pen.**
4. **Lossy WebP for the saved document.**
5. **Stabilizer physics stepped once per display frame.** Step it by time, or the feel changes with the display rate.
