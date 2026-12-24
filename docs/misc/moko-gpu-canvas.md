---
description: >-
  How Moko, an Electron painting app, keeps and paints its canvas on the GPU
  with WebGPU, read from its shipped code. Tile size and format, exact 8-bit
  values on a 16-bit float GPU, brush dabs, GPU memo
---

# Moko's GPU canvas

Moko is a painting app by Marc Brunet (Cubebrush), built on Electron. Its pen input is described in [How Moko handles pen input](moko-pen-input.md). This page is about the other half: how it stores and paints the canvas on the GPU, and how it decides how much GPU memory to use. It is the counterpoint to [Using the GPU](../build-a-pen-web-app/using-the-gpu.md), which keeps the guide's documents on the CPU for now.

> **Read from version 1.0.0** (Windows x64, Electron 43.8.7) on 15 December 2026, **and checked against 1.0.1** (Windows x64, same Electron) on 24 December. Tiles, formats and the dab shader are unchanged; the differences are in [GPU memory](moko-gpu-canvas.md#gpu-memory-and-undo-budgets) and are marked 1.0.1. What differs on a Mac is under [macOS](moko-gpu-canvas.md#macos), and is still from 1.0.0. **Take another pass at a later version.**
>
> **How sure each part is.** Main-process files ship as readable source with comments; statements from them are marked **code**. The page's code ships as a minified bundle; statements from it are marked **minified**, and could be off in small ways. Nothing here is **measured** except the values marked so under macOS; the only timings are Moko's own, quoted from its code comments.

## In short

* Brushes, layer compositing and the view all run on **WebGPU**. A CPU renderer takes over when WebGPU is missing or fails, and some brush types still paint on the CPU.
* Tiles are **512 × 512 with a 4-pixel border and 4 mip levels**, in 16-bit floats (or 8-bit for 8-bit documents).
* Documents are **8-bit or 16-bit**, never 32-bit. 32-bit floats are used only while a stroke is being painted.
* 8-bit values survive the trip through 16-bit floats **exactly**.
* The GPU memory budget comes from **the graphics card's own memory**, read from the Windows registry.

## Setting up WebGPU

**Minified.** Moko asks for the adapter with `powerPreference: "high-performance"`, and for the device with the optional features `timestamp-query` and `float32-blendable` when the adapter has them, the adapter's largest `maxTextureArrayLayers`, and buffers up to 512 MiB. The canvas is configured opaque, in sRGB, or in Display P3 when the document has a color space other than sRGB. If any step fails it logs "WebGPU initialization failed; using CPU rendering" and carries on with a CPU renderer. The 1.0.1 bundle creates about 54 shader modules: 76 fragment, 40 vertex and 16 compute entry points (1.0.0 had 73 fragment entry points).

**Code** (`gpu-preference.cjs`). Chromium on Windows ignores WebGPU's `powerPreference`: WebGPU uses the GPU that Chromium's GPU process runs on. So Moko starts Chromium with `--force-high-performance-gpu`, and shows a one-time notice if it still paints on an integrated GPU while a faster one is present. On a 2019 MacBook Pro with Intel and Radeon graphics, without the switch the window was drawn on Intel while WebGPU painted on the Radeon: 33.7 ms a frame against 16.7 ms with it.

**Code** (`graphics-compat.cjs`). A Preferences setting adds Chromium switches at the next start: Safe adds `disable-gpu-rasterization` and `disable-direct-composition`; Software adds `disable-gpu`. Since 1.0.1, Windows PCs with 4 GB of RAM or less also start with `enable-dawn-features=disable_resource_suballocation`, which gives each WebGPU resource its own allocation instead of a slice of a larger block. The code does not say why; presumably so that freed memory goes back sooner.

## Tiles

**Minified.**

| What                          | Value                                  |
| ----------------------------- | -------------------------------------- |
| Tile                          | 512 × 512 pixels                       |
| Border on each side           | 4 pixels, so each texture is 520 × 520 |
| Mip levels                    | 4 (520, 260, 130, 65)                  |
| Format, 16-bit documents      | `rgba16float`, 8 bytes a pixel         |
| Format, 8-bit documents       | `rgba8unorm`, 4 bytes a pixel          |
| One 16-bit tile with its mips | about 2.9 MB                           |

The border costs about 3% more texels. Brush shaders find the tile that owns a pixel with `floor(x / 512)` and read it 4 pixels in, the same rule as the CPU code. For zoomed-out views the renderer also keeps a pyramid of smaller copies and an overview, each with its own memory budget.

Compare [Choosing tile sizes](../build-a-pen-web-app/tile-sizes.md), which recommends 64 for tracking changes and undo and 256 for display. Moko's GPU tile is bigger than either; how it tracks changed regions inside a tile was not found.

## Color depth and exact 8-bit values

**Minified.** A document is 8-bit (`rgba8unorm`) or 16-bit (`rgba16float`). While a stroke is painted, its coverage and color buffers are 32-bit floats when the GPU has `float32-blendable`, and 16-bit floats otherwise.

Pixels are premultiplied. When an 8-bit tile goes to the GPU as 16-bit floats, a WGSL function computes, with whole numbers only, the 16-bit float nearest to value/255 (and another the one nearest to color × alpha / 65025). Coming back, a value that is exactly one of those 256 floats returns its original 8-bit value; anything else is rounded to nearest, or dithered with a per-pixel hashed threshold, depending on a policy setting, and the color is clamped to the alpha. The same conversion is written in JavaScript, with a 65,536-entry table, so the CPU and GPU paths give the same bytes. Pixels a brush did not touch come back unchanged.

## Brush dabs

**Minified.**

* Dabs are drawn as instanced quads into per-tile stroke buffers.
* Each stroke has two one-channel coverage buffers: **flow**, drawn with source-over, and **cap**, drawn with max. Coverage is the smaller of the two (or `1 − 2^−flow` for a build-up mode). This is the usual flow-and-opacity model: flow builds up within a stroke, opacity caps it.
* A third buffer holds color, for brushes whose color changes from dab to dab.
* A compose pass paints the color, by that coverage, over **the tile as it was before the stroke**, into the layer's tile texture.
* The same shader handles dual brushes, textures, wet edges, alpha lock, hue jitter and 26 blend modes.
* What a brush is made of, and its paint simulations, are in [Moko's brush engine](moko-brush-engine.md).
* Ribbon brushes, brush preview thumbnails, and any stroke after a GPU error are painted on the CPU.
* A tile painted on the GPU is read back to the CPU later, asynchronously, by workers.

## GPU memory and undo budgets

**Code** (`gpu-memory.cjs`, `resource-budget.cjs`). Electron's main process reads each display adapter's memory from the Windows registry (`HardwareInformation.qwMemorySize`, which unlike WMI's `AdapterRAM` is not capped at 4 GiB) and matches it to the WebGPU adapter by PCI vendor. It turns that, and the system's free memory, into a set of budgets the page asks for on startup and again every 30 seconds while idle.

**Dedicated GPUs** (NVIDIA, AMD): the cache budget is a third of the card's memory, at most 6 GiB. A soft ceiling sits above it, leaving the larger of 1.5 GiB and a quarter of the card for other programs, plus 1.5 GiB for Chromium's GPU process. The budget is split: tiles 50%, the zoomed-out pyramid 20%, coarse levels and overview 20%, the GPU copy of recent undo pixels 10%.

| Card   | Budget   | Ceiling |
| ------ | -------- | ------- |
| 24 GiB | 6 GiB    | 9.5 GiB (NVIDIA), 8 GiB (AMD) |
| 12 GiB | 4 GiB    | 6 GiB   |
| 8 GiB  | 2.67 GiB | 4.5 GiB |
| 4 GiB  | 0.75 GiB | 1 GiB   |

These are the results of running 1.0.1's own budget function. **NVIDIA cards above 20 GiB get a higher ceiling,** about 40% of the card (12.7 GiB on a 32 GiB card), unless the PC has two NVIDIA cards with different memory sizes. Our 1.0.0 reading had 8 GiB for every 24 GiB card.

**On cards of 11.5 GiB or more the tile budget is a minimum, not a limit.** Layer tiles may also use whatever is free under the ceiling, up to 31/32 of it. Smaller cards keep to the tile share. **(code, and minified for the use of it.)**

**Integrated and unknown GPUs** (Intel, Apple): no ceiling. The budgets come out of system memory: all caches together take the smallest of an eighth of RAM, 40% of free RAM and about 5.6 GiB. The GPU caches are then sized from a fixed scale of 4 GiB (or the cache total, if smaller), not split 50/20/20/10 as above: tiles get 16% of the scale, recent undo pixels 18%, the zoomed-out pyramid half the tiles' share, and coarse levels and overview half the tiles' share (at least 256 MiB) plus 640 MiB. So the GPU total is about two thirds of the scale, not the whole of it.

**Minified.** Moko counts every texture and buffer it creates. Four times a second, if the count is over the ceiling, it frees the GPU copy of undo pixels first, then spare textures and cached views outside the screen. If that is not enough, 1.0.1 works out how far the tiles, the zoomed-out pyramid and the coarse levels must shrink to fit, and cuts them in one go, down to a sixteenth of their budgets at most. (1.0.0 shrank every tile budget together, by at least 10% a step.) When usage falls below three quarters of the ceiling, each budget grows back by a quarter a step.

**Code** (`history-scratch.cjs`). Undo pixels live in RAM and spill to a scratch file when RAM runs short, in blocks of up to 4 MiB, stopping 512 MiB before the disk is full. A floor tied to installed memory keeps 4 GB machines from refusing strokes; one large edit's undo is about 50 MB for a 2880 × 1620 layer. Since 1.0.1 History keeps 100 steps by default, not 1,000, "to save memory and disk space" (release notes); the setting still goes up to 1,000.

**Code.** Every ArrayBuffer in a Chromium page, its workers included, lives in one pool of at most 16 GiB on 64-bit desktop, whatever the installed RAM; past it the page crashes. Moko keeps its caches to 35% of that.

An older NVIDIA-only budget (`gpu-budget.cjs`, from `nvidia-smi`) is still offered by the main process, but the page never asks for it.

## macOS

> **Version 1.0.0.** The 1.0.1 Mac build has not been read, so the matching hashes below are 1.0.0's.

Read from the Mac build of 1.0.0, with values from its log on an M4 Pro Mac mini (64 GB, macOS 27.2.1) with two 60 Hz displays.

**The same renderer.** The brush bundle has no platform checks, so tiles, formats and dabs are as described above. **Measured:** it is the same build, too. The Mac app's `sourceRevision` (387df808) and the hashes of its brush pack (`brushPack-*.js`, c2e8513f) and main bundle (`main-*.js`, 22108518) match the Windows install.

**The adapter. Measured.** WebGPU reports vendor `apple`, architecture `metal-3`. Both optional features, `timestamp-query` and `float32-blendable`, are present, so strokes use 32-bit float buffers. Moko's device has `maxTextureDimension2D` 8192, `maxTextureArrayLayers` 2048 and 512 MiB buffers.

**GPU memory. Code.** Moko treats an Apple GPU as sharing system memory: no ceiling, and budgets from RAM. Running its budget function for 64 GB gives the same result whenever 14 GiB or more is free (the function in the 1.0.1 Windows build gives the same numbers for an Apple GPU):

| Budget                                    | Size    |
| ----------------------------------------- | ------- |
| All caches                                | 5.6 GiB |
| GPU caches together                       | 2.6 GiB |
| of which tiles                            | 655 MiB |
| of which the zoomed-out pyramid           | 328 MiB |
| of which coarse levels and overview       | 968 MiB |
| of which recent undo pixels               | 737 MiB |
| Undo kept in RAM before it spills to disk | 918 MiB |

The GPU rows follow the rules under [GPU memory and undo budgets](moko-gpu-canvas.md#gpu-memory-and-undo-budgets) for integrated GPUs, with the 4 GiB scale: 16% of it for tiles, 18% for undo pixels, half the tiles for the pyramid, and half the tiles plus 640 MiB for the coarse levels. They do not grow with RAM, so a 64 GB Mac gets about the same GPU budget as an 8 GiB graphics card on Windows (2.67 GiB). Free memory is counted as free, inactive and purgeable pages, read from `vm_stat` when Electron's libuv is older than 1.52, because older versions report only unused pages.

**Frame pacing. Code and measured.** The pacing for a second monitor is Windows only. Here both displays run at 60 Hz, and the log shows a median frame of 16.7 ms. A display with a different rate, or a 120 Hz MacBook, was not tested.

**Graphics compatibility. Code.** The same switches are used. Safe's `disable-direct-composition` concerns a Windows feature, so on a Mac only `disable-gpu-rasterization` should matter. The high-performance GPU switch is also on, and has nothing to choose on a Mac with one GPU.

**Color. Minified, and code.** The canvas is tagged sRGB or Display P3, and nothing in Moko reads the display's own profile; converting to it is left to Chromium and macOS. Proof profiles come from the system and user `ColorSync/Profiles` folders, and only CMYK printer profiles are listed.

## Device loss

**Minified.** A lost device or an uncaught GPU error starts a recovery: painting pauses, tiles are brought back to the CPU, a new device is created, the view is uploaded again, and painting resumes. **Code** (`gpu-process-restart.cjs`): the main process can also restart Chromium's GPU process, once per recovery. It refuses after two recent losses of that process, crashes included; one loss is forgiven every six minutes. (Checked in 1.0.1.)

## What it means for these notes

* [Using the GPU](../build-a-pen-web-app/using-the-gpu.md) keeps the documents on the CPU and recommends trying compositing on the GPU first. Moko is a shipping app that moved everything, brushes included, and still kept a CPU fallback.
* Its exact 8-bit conversion is a way to keep byte-for-byte checks with a GPU in the loop.
* Its memory budgets are a worked answer to a question the guide has not had to ask yet: how much GPU memory an app may take.
