---
description: >-
  Choosing tile sizes in a painting app - a tile does three jobs (tracking what
  changed, keeping undo, showing the picture), each with its own best size; what
  Krita, MyPaint, GEGL and Chromium use; coun
---

# Choosing tile sizes

> Research for [devnotes #117](https://github.com/TheSevenPens/devnotes/issues/117), December 2026. The counts below hold on every machine. The timings are from a cloud container with no GPU, so they show the shape of the trade-off, not its numbers: run [the tile-size page](reference-tiles/) on a real machine to get those.

The guide stores layers and draws the picture in **tiles**, and says 256 × 256 is "a good starting size". The question in #117 was whether 256 is right, or only a habit. The answer: there is no single right size, because a tile does three different jobs, and each job has a different best size.

## Words used on this page

* **Tile**: a square piece of a layer or of the picture, the same size everywhere in the grid. A 4000 × 3000 document in 256-pixel tiles is 16 × 12 tiles.
* **Changed (dirty) tile**: a tile a brush touched since the last frame. Only changed tiles are recomposited, copied and shown again.
* **Undo tile**: a tile's old pixels, kept so a stroke can be undone. A stroke's undo keeps every tile it touched.
* **Display tile**: a piece of the picture held by the graphics layer for drawing: a `WriteableBitmap` in Avalonia, a canvas or texture on the web.
* **Upload**: copying a tile's pixels to the GPU. **Draw call**: asking the GPU to draw one tile on the screen.
* **Waste**: the pixels a tile holds, divided by the pixels the brush really changed in it. A 4-pixel pencil dab changes about 13 pixels; its 256-pixel tile holds 65,536.

## The three jobs

| Job                                                                        | What a small tile costs                                                      | What a big tile costs                                         |
| -------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------- |
| **Tracking what changed** (which parts to recomposite and copy each frame) | More tiles to visit for a big brush                                          | More pixels recomposited around a small dab: waste            |
| **Undo** (keeping a stroke's old pixels)                                   | More tiles to keep track of                                                  | More memory for each stroke: every touched tile is kept whole |
| **Display** (the tiles the graphics layer draws)                           | More draw calls every frame: **every visible tile is drawn, changed or not** | Bigger uploads when a tile changes                            |

The first two jobs prefer small tiles: they are on the CPU, where visiting a tile costs almost nothing beyond its pixels. The third prefers big ones: a draw call has a fixed cost, and the number of visible tiles is the number of draw calls in every frame.

## What other painting apps and engines use

| Program              | Size                                              | For                                                                                                                                                                                                                                                                                                               |
| -------------------- | ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Krita                | 64 × 64                                           | The layers' pixel data, and so undo, which copies tiles on write ([`kis_tile_data_interface.h`](https://github.com/KDE/krita/blob/master/libs/image/tiles3/kis_tile_data_interface.h))                                                                                                                            |
| Krita                | 256 × 256, a setting                              | The OpenGL textures the canvas is drawn from, with a border of overlap for filtering ([`KisConfig::openGLTextureSize`](https://github.com/KDE/krita/blob/master/libs/ui/kis_config.cc))                                                                                                                           |
| MyPaint (libmypaint) | 64 × 64                                           | The brush engine's surface: dabs are drawn tile by tile ([`mypaint-config.h`](https://github.com/mypaint/libmypaint/blob/master/mypaint-config.h))                                                                                                                                                                |
| GEGL (GIMP's engine) | 128 × 128                                         | Image buffers. It was 128 × 64 until 2014, when the developers tried 128 × 128, 128 × 256 and 256 × 128 within a month before settling ([gegl-config.c](https://github.com/GNOME/gegl/blob/master/gegl/gegl-config.c); [the 2014 commits](https://lists.gnome.org/archives/commits-list/2014-June/msg06847.html)) |
| Chromium             | About 256 × 256                                   | Web page tiles drawn on the CPU; drawn on the GPU, tiles are the view's width by a quarter of its height ([How cc works](https://chromium.googlesource.com/chromium/src/+/main/docs/how_cc_works.md))                                                                                                             |
| Gemini's build (#88) | 32, 64 and 256                                    | Tracking changes, undo, and uploads, in that order                                                                                                                                                                                                                                                                |
| Codex's build (#115) | 64, then 256                                      | Display tiles. With 64, frames came late more often than with 256-pixel display tiles that copy in 64-pixel patches                                                                                                                                                                                               |
| Moko (1.0.1)         | 512 × 512, with a 4-pixel border and 4 mip levels | GPU textures for layers, painted and shown on the GPU; 520 × 520 textures in 16-bit floats, about 2.9 MB each. Read from its code, not measured ([Moko's GPU canvas](../misc/moko-gpu-canvas.md#tiles))                                                                                                           |

The two long-lived painting engines agree on **64 for the pixel data**, and Krita draws through **256-pixel textures**. That split is the pattern the measurements below explain.

## Counting: the same on every machine

[The tile-size page](reference-tiles/) draws four strokes with four brush sizes on a 4000 × 3000 document and counts, at each tile size:

* how many tiles each frame changes;
* the waste;
* how much a stroke's undo keeps.

The strokes are:

* a real one, recorded by hand on a Wacom DTH246 (11.5 s);
* PF5's fast diagonal;
* PF8's figure 8;
* small circles, for detail work.

Two of the sixteen rows, at 64 and 256:

| Stroke, brush     | Size | Tiles changed per frame | Waste | Undo for the stroke |
| ----------------- | ---- | ----------------------- | ----- | ------------------- |
| Hand-drawn, 16 px | 64   | 1.6                     | 28×   | 0.8 MB              |
|                   | 256  | 1.2                     | 339×  | 3.0 MB              |
| Figure 8, 300 px  | 64   | 37                      | 1.8×  | 13 MB               |
|                   | 256  | 5.4                     | 4.3×  | 20 MB               |

So:

* **Small brushes waste a lot at 256.** A 16-pixel brush recomposites and copies 339 times the pixels it changed, against 28 times at 64.
* **Big brushes touch many tiles at 64.** A 300-pixel brush changes 37 tiles a frame at 64, against 5 at 256. But each of those tiles is small, and the waste stays under 2×.
* **Undo grows with the tile.** At 256 a stroke keeps 1.2 to 10 times the memory it keeps at 64: the smaller the brush, the bigger the factor.

## Timing: this machine only

The page then times one tile of each size, four ways:

* a CPU copy of its rows;
* Canvas 2D `putImageData`;
* WebGPU `writeTexture`;
* a Canvas 2D `drawImage` of a tile that is already there, which stands in for a draw call.

With those times it prices two things:

* a frame's copies: the changed tiles, uploaded;
* a whole frame of a tiled display: every visible tile drawn, plus the changed ones uploaded. The view is 2000 × 1400 device pixels at 100%, which shows 759 tiles at 64 and 63 at 256.

In the cloud container (headless Chromium, no GPU, WebGPU on SwiftShader):

| What is priced                                              | Cheapest size, for the 16 stroke and brush pairs                                     |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| A frame's copies (CPU copy, `putImageData`, `writeTexture`) | 32 or 64 in every case: 64 for the 300 px brush, 32 for most of the 4 and 16 px ones |
| A whole frame of a tiled display                            | 256 in every case: about 1.6 ms, against 3.7 ms at 64 and 8.8 ms at 32               |

The draw calls dominate the display. With 759 tiles to draw at 64, the frame costs more than twice what it costs at 256, whatever the brush does. Above 256 the uploads take over: a changed 512 tile is four times the pixels of a 256 one.

A real GPU changes the numbers but not the reasoning. A draw call costs more through a real driver than through this CPU emulation, which favours big display tiles even more. An upload costs less per pixel, which lets display tiles grow, as Chromium's do. Run the page on each of Seven's machines to see where they land. Whether the integrated and dedicated GPUs choose differently is one of #117's questions.

**Not every display draws every tile.** The web reference draws changed regions into one view canvas, which the browser then shows as a whole, so only changed tiles cost anything. Avalonia's renderer, as the Windows track uses it, draws each tile bitmap in the canvas's `Render`, every frame; there, the number of visible tiles is a cost in every frame, as Codex found.

## What to do

1. **Use two sizes.** Track changes and keep undo in **64 × 64** tiles. Hold the picture for display in **256 × 256** tiles. Copy each changed 64 tile into the display tile that holds it. This is what Krita does, and what Codex's faster build does.
2. **Make both sizes settings,** with these defaults, so they can be measured rather than argued about.
3. **Upload only the changed part** of a display tile where the API allows it: WebGPU's `writeTexture` and Canvas 2D's `putImageData` both take a sub-rectangle. Avalonia's `WriteableBitmap` uploads the whole bitmap when it changes ([Frames and speed](../build-a-pen-windows-app/3-frames-and-speed.md#upload-only-what-changed)). That is 256 KB for a changed 256 tile, which is fine, and one more reason not to go bigger.
4. **Check the GPU cache holds the visible tiles** on Windows: 4000 × 3000 in 256 tiles is 192 tiles of 256 KB, 48 MB ([the renderer's GPU cache](../build-a-pen-windows-app/3-frames-and-speed.md)).
5. **Measure on the machine.** Run the tile-size page, and in a Windows build time the render thread's drawing with 64 and 256 display tiles. Report the results with the machine, the GPU and its driver, the display scale and the graphics path.

## Running the page

Serve the `build-a-pen-web-app` folder and open `reference-tiles/index.html`, or run `node run-headless.mjs` with Playwright. Press **Run**. It takes about a minute. Then **Copy the Markdown** and post it on #117. `node check-tiles.mjs` checks the counting against cases worked out by hand.
