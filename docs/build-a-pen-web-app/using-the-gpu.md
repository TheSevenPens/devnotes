---
description: >-
  Should a pen painting app built from this guide use the GPU through WebGPU?
  What the GPU is, where WebGPU runs, which parts of a painting app it can speed
  up and which it makes harder, how Krita, Figm
---

# Using the GPU

> **Draft, waiting for measurements.** The benchmarks below have been checked for correctness, but not yet timed on a real graphics card. The recommendation at the end is provisional until results from real machines are posted on [devnotes #108](https://github.com/TheSevenPens/devnotes/issues/108).

Sooner or later someone building a painting app in the browser asks: _should this use the GPU?_ Fast painting apps on the desktop are said to "use the GPU", and WebGPU now gives a web page the same kind of access. This page explains what that would mean for this guide's app, which parts could get faster, which would get harder, and how to find out with numbers rather than guesses.

**The short answer:** this guide's app already uses the GPU to put the picture on the screen, through Canvas 2D. Moving more onto the GPU can pay off for one thing in particular, compositing many layers with blend modes, and is likely to cost more than it gains for the rest. The documents themselves stay on the CPU in either case.

## What the GPU is

The **CPU** is the processor that runs the page's JavaScript. It does one thing after another, very quickly, on a few cores. The **GPU** (graphics processing unit) is a second processor built to do the _same_ small calculation on a great many values at once: millions of pixels, each worked out on its own. A desktop graphics card has thousands of small cores; the graphics built into a laptop's or phone's processor has fewer, but still many more than the CPU.

Three things about the GPU matter for a painting app:

* **It has its own memory**, or, on laptops and phones with built-in graphics, its own share of the same memory with its own rules. Pixels the CPU has must be **uploaded** before the GPU can use them, and pixels the GPU made must be **read back** before JavaScript can see them. Both take time.
* **It works on its own schedule.** JavaScript sends the GPU a list of work and carries on; the work happens later. Asking for the result means waiting for it.
* **Its arithmetic is not exactly the CPU's.** Below, under [Exact results](using-the-gpu.md#exact-results).

A few terms used below:

| Term               | Meaning                                                                                                                                                                  |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Shader**         | A small program that runs on the GPU, once for each pixel (or each point), all at the same time. WebGPU's shading language is WGSL                                       |
| **Compute shader** | A shader for general calculation, not only drawing: it reads and writes arrays in the GPU's memory. WebGPU has them; WebGL does not                                      |
| **Texture**        | An image in the GPU's memory, which shaders can read with filtering (smooth or nearest)                                                                                  |
| **Buffer**         | A plain array in the GPU's memory                                                                                                                                        |
| **Device**         | The page's connection to the GPU. It can be **lost** (the driver restarts, the laptop switches graphics, the system needs the memory), and everything in it goes with it |

## The four ways a web page draws

|                                         | Where the drawing happens                                                                                                      | What the page controls                                                                  | In this guide                                                                                                                                        |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Canvas 2D**                           | Chrome draws it on the GPU (its Skia library), unless the canvas was made with `willReadFrequently`, which keeps it on the CPU | Shapes, images, transforms; not how pixels are combined beyond the built-in blend modes | Shows the picture: `putImageData` for changed tiles, `drawImage` for the view ([Layer 3](3-display.md), [the painter reference](reference-painter/)) |
| **WebGL 2**                             | On the GPU                                                                                                                     | Shaders that draw; no compute shaders                                                   | Not used                                                                                                                                             |
| **WebGPU**                              | On the GPU                                                                                                                     | Shaders that draw, compute shaders, buffers, explicit uploads and readbacks             | Not used, except on this page's benchmark                                                                                                            |
| **JavaScript, workers and WebAssembly** | On the CPU, on one or more cores                                                                                               | Everything, one pixel at a time                                                         | The documents, layers, brushes, compositing, undo, saving                                                                                            |

So the question is not "CPU or GPU" in general. The view is already drawn by the GPU, and the documents are already on the CPU. The question is whether to move some of the work in between, compositing, brushes, filters, onto the GPU through WebGPU.

That is also why the [`willReadFrequently` trap](performance.md#traps) is so costly: it moves a shown canvas off the GPU, and every frame then uploads the whole canvas again.

## Where WebGPU runs

Checked in December 2026, from the [WebGPU implementation status](https://github.com/gpuweb/gpuweb/wiki/Implementation-Status) (last edited October 2026) and [web.dev](https://web.dev/blog/webgpu-supported-major-browsers):

| Browser                                  | Where it is on by default                                                                                                                                                                                              |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Chrome, Edge and other Chromium browsers | Windows, macOS and ChromeOS since 113; Android 12 and later with most GPUs since 121; Linux with Intel (Gen12 and later) since 144 and NVIDIA on Wayland since 147. Other Linux GPUs and Windows on ARM: behind a flag |
| Firefox                                  | Windows since 141; macOS on Apple silicon since 145 (on all macOS versions since 147). Linux and Android: not yet                                                                                                      |
| Safari                                   | macOS, iOS, iPadOS and visionOS 26                                                                                                                                                                                     |

So most artists on Windows and Mac have it, but not all: an app that needs WebGPU must still work without it.

**Which GPU a page gets.** A page asks for the faster GPU with `requestAdapter({ powerPreference: "high-performance" })`, but Chromium on Windows does not honour it: WebGPU uses the GPU that Chromium's own GPU process runs on. Moko, an Electron painting app, found its strokes lagging on dual-GPU laptops that painted on the integrated GPU, so it starts Chromium with `--force-high-performance-gpu` and tells the artist once if it still ends up on the slower GPU. On a 2019 MacBook Pro with Intel and Radeon graphics, the window was drawn on Intel while WebGPU painted on the Radeon, and every frame crossed between them: 33.7 ms a frame without the switch, 16.7 ms with it (Moko's own measurement, quoted in its code; [Moko's GPU canvas](../misc/moko-gpu-canvas.md)). A web page cannot pass Chromium switches; an Electron app can.

WebGPU needs a **secure context**: a page served over HTTPS or from `localhost`. In Chrome, a page opened from disk (`file://`) counts as one, and WebGPU works there (checked in Chromium 158). What stops this guide's pages opening from disk is JavaScript modules, not WebGPU.

## Where the GPU can help

The GPU wins when the same calculation is done for a great many pixels, independently, and the result stays on the GPU to be shown. It loses when the result has to come back to JavaScript, when each step depends on the one before, or when the work is small enough that sending it costs more than doing it.

* **Drawing the view** (zoom, rotation, mirroring, resampling). The GPU is the right place, and the picture already goes there: Canvas 2D's `drawImage` with a transform is drawn by the GPU in Chrome. WebGPU could add control over the resampling (mipmaps, a chosen filter), but is unlikely to be faster. Benchmark B1 measures both, and checks that at 100% they show the same bytes.
* **Compositing many layers.** Every pixel of every visible layer goes through the blend formula, every time the picture is rebuilt. That is exactly the GPU's kind of work. With 3 layers it hardly matters; with 30, groups, masks and adjustments ([Part 3](painter-depth/)), compositing becomes most of a frame on the CPU, which is why [page 6](painter-depth/6-groups-clipping-and-masks.md#caching-the-picture-below-the-layer-being-painted) caches the picture below the layer being painted. Photopea's own measurement, when it moved blending to WebGL in 2015: a 2048 × 1152 project with 10 layers and 3 layer effects redrawn in 850 ms on the CPU and 55 ms with the GPU ([Photopea 1.3](https://blog.photopea.com/photopea-1-3.html)). Benchmark B2.
* **Big brushes.** A 300-pixel dab covers about 70,000 pixels, and a fast stroke places dozens per frame. Each dab is independent per pixel, so the GPU suits it, but each is also a separate small job, and the result must end up in the document's pixels. Benchmark B3.
* **Filters** (blur, feathering a selection, sharpening). Each output pixel reads many input pixels: a lot of arithmetic, all independent. A natural fit, _for showing the result_.
* **The path display** of vector layers ([Part 5](vectors/)): drawing many curves, smoothly, at any zoom. GPU path renderers such as Vello exist for this, and Figma renders its whole canvas on the GPU.

## Where it will not help, or will hurt

* **Exact results.** This guide's checks compare pixels byte for byte, and its saves are byte-for-byte deterministic ([page 15](documents/15-the-file-format.md#the-same-document-the-same-bytes)). GPU arithmetic can differ in the last bit between vendors, drivers and even browsers; see [below](using-the-gpu.md#exact-results).
* **Reading pixels back.** The eyedropper, saving, undo, the self-test and any check that looks at pixels need them in JavaScript. WebGPU readback is always asynchronous: copy to a buffer, `mapAsync`, wait for the GPU to finish everything before it. It can never be done in the middle of an event handler. Figma called asynchronous readback one of the major changes of its move to WebGPU ([Figma](https://www.figma.com/blog/figma-rendering-powered-by-webgpu/)). Benchmark B4 measures it.
* **Flood fill, and other step-by-step work.** A fill spreads from pixel to neighbouring pixel; each step depends on the last. GPUs can do it (in many passes), but with far more code than the [few lines on the CPU](painter-depth/13-fill.md#without-recursion). pixiv Sketch, which draws with WebGL, kept its bucket fill on the CPU and made it faster with asm.js: 213.8 ms in plain JavaScript, 70.3 ms with asm.js, on a 1180 × 800 area on an M1 Max ([web.dev](https://web.dev/case-studies/pixiv)).
* **Saving.** Encoding PNG and zip is CPU work, and needs the pixels in JavaScript anyway.
* **Memory.** A 4000 × 3000 layer is 48 MB at 8 bits per channel. Kept on both sides, a 30-layer painting needs 1.4 GB on the CPU and as much again on the GPU; laptops with built-in graphics take the GPU's share from the same memory. Compositing in 32-bit floats on the GPU (as this page's benchmark does, to match the reference) needs 16 bytes per pixel for each picture in progress, so it works through the document a region at a time.
* **Lost devices.** When the device is lost, every texture and buffer is gone. The app must notice (`device.lost`), get a new device, and upload everything again, from its own copies. So the CPU copy of every layer must exist anyway. Figma found WebGPU could fail in the middle of a session on Windows, so tests before loading were not enough, and built a fallback that switches to WebGL while the app runs ([Figma](https://www.figma.com/blog/figma-rendering-powered-by-webgpu/)). Benchmark B6 measures a recovery.
* **No WebGPU at all** (Firefox on Linux, older systems, some GPUs blocked by the browser). The app must still work: a second, CPU path for everything moved to the GPU, kept correct and tested.
* **Small work.** Every job sent to the GPU has a fixed cost. A small dab, or a single 256 × 256 tile, may cost more to send than to do on the CPU.

## Exact results

WGSL, WebGPU's shading language, does not fix how a floating-point result is rounded: "either of the neighbouring values is considered valid", division may be off by 2.5 units in the last place, and very small numbers may be flushed to zero ([WebGPU conformance tests, floating point primer](https://kdab.searchfox.org/firefox-main/source/dom/webgpu/tests/cts/checkout/docs/fp_primer.md)). Graphite found that GPU code can use only 32-bit floats: 64-bit floats are slow on consumer GPUs and WebGPU does not offer them ([Graphite, GPU-accelerated raster ops](https://github.com/GraphiteEditor/Graphite/discussions/2658)). Whole-number (integer) arithmetic, on the other hand, is exact everywhere.

What that means in practice, from this page's benchmark (B2): the GPU compositor runs the compositing reference's formulas in 32-bit floats, where the reference uses JavaScript's 64-bit numbers. On the software GPU used to check it, 47 of 4,194,304 values in a 1024 × 1024 composite came out one 8-bit step different from the CPU reference, and none by more. Running it twice on the same device gave identical bytes. Real GPUs from different vendors have not been compared yet.

So there are three ways to live with it:

1. **Keep the GPU for what is shown, and the CPU for what is kept.** What is saved, exported, read by the eyedropper or checked byte for byte comes from the CPU. A one-step difference on screen is invisible.
2. **Check GPU results with a tolerance**, as B2 does: at most one 8-bit step, in at most a tiny fraction of values. A real mistake changes far more, by far more: the benchmark's four known faults change 11% to 65% of values, by up to 121 steps.
3. **Do the arithmetic in whole numbers on the GPU**, where exact results matter. Possible, but it gives up much of the GPU's speed and convenience.
4. **Make the conversion exact, and keep the rest in floats.** Moko stores 8-bit documents' pixels on the GPU as 16-bit floats, and converts with whole-number arithmetic in WGSL: each 8-bit value becomes the 16-bit float nearest to value/255, and a 16-bit float that is exactly one of those 256 values converts back to the same 8-bit value. Pixels a brush did not touch come back unchanged, and the same conversion in JavaScript gives the same bytes, so CPU and GPU paths can be compared byte for byte where no new arithmetic was done ([Moko's GPU canvas](../misc/moko-gpu-canvas.md#color-depth-and-exact-8-bit-values)).

## How others do it

| App                                  | What is on the GPU                                                                                                                                                                                                                                                                                                                                                                                                                                      | What stays on the CPU                                                                                               | Why                                                                                                                                                                                                                                                                                                     |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Krita** (desktop)                  | Showing the canvas: pan, zoom, rotation and the scaling filter, through OpenGL (or Direct3D through ANGLE on Windows) ([Krita display settings](https://docs.krita.org/en/reference_manual/preferences/display_settings.html))                                                                                                                                                                                                                          | Painting, brushes, layers and filters work on the image in the CPU's memory                                         | Brushes and filters are many engines, each with its own code; the display is one fixed job. For big brushes Krita has _Instant Preview_: it paints a smaller copy of the canvas first for feedback while the full-size stroke is worked out ([Instant Preview](https://docs.krita.org/Instant_Preview)) |
| **Photopea** (web)                   | Blending, for all blend modes, layer masks and layer styles, with layer pixels kept in WebGL memory; zoom and selection display ([Photopea 1.3](https://blog.photopea.com/photopea-1-3.html))                                                                                                                                                                                                                                                           | The rest                                                                                                            | Blending many layers was the slow part: 850 ms to 55 ms in its test. GPU acceleration can be switched off                                                                                                                                                                                               |
| **pixiv Sketch** (web)               | Brushes, drawn with WebGL point sprites and shaders, so thickness and shading can follow pressure ([web.dev](https://web.dev/case-studies/pixiv))                                                                                                                                                                                                                                                                                                       | Layer compositing (Canvas 2D, to be moved to WebGL later), bucket fill (asm.js)                                     | Canvas 2D could not draw its brush textures                                                                                                                                                                                                                                                             |
| **Figma** (web)                      | All rendering, moved from WebGL to WebGPU over about a year ([Figma](https://www.figma.com/blog/figma-rendering-powered-by-webgpu/))                                                                                                                                                                                                                                                                                                                    |                                                                                                                     | Compute shaders and clearer error handling. WebGPU alone did not make it faster: some devices improved, others stayed the same. Falls back to WebGL during a session                                                                                                                                    |
| **Graphite** (web, in development)   | Rendering its vector and node-graph output with Vello, a GPU renderer; in October 2026 its web build switched to running Vello on WebGL 2 rather than WebGPU ([pull request 4807](https://github.com/GraphiteEditor/Graphite/pull/4807)). A 2025 project moved per-pixel adjustments (invert, posterize) to GPU shaders, as fragment shaders so they also run on WebGL ([discussion 2658](https://github.com/GraphiteEditor/Graphite/discussions/2658)) | Raster brushes; a CPU path for everything when no GPU is available                                                  | Wide support first: the WebGL path runs where WebGPU does not                                                                                                                                                                                                                                           |
| **Moko** (Electron, Windows and Mac) | Brushes (dabs drawn per tile into stroke textures), layer compositing and the view, all through WebGPU; tiles live as GPU textures, read back to the CPU later ([Moko's GPU canvas](../misc/moko-gpu-canvas.md))                                                                                                                                                                                                                                        | A CPU renderer when WebGPU is missing or fails; CPU dabs for some brush types; undo pixels in RAM, spilling to disk | Read from the code of 1.0.0 and 1.0.1, not measured. The closest shipping example of this guide's web track                                                                                                                                                                                                    |
| **Concept Brute** (web) | Every brush, through WebGL2: pooled 256 px tiles drawn into while a stroke runs, plus the simulations for oil, ink, watercolor and dry media. Shaders compile in the background (`KHR_parallel_shader_compile`) and every tool is warmed up at start ([Concept Brute](../misc/concept-brute.md#architecture)) | The document, as 8-bit Canvas 2D chunks. Changed tiles are read back after each stroke with pixel buffer objects and fences, about 2 ms of work per frame | Read from its source, not measured. The CPU copy keeps saving and undo simple, and the GPU is a cache during the stroke |

The pattern: **show on the GPU, keep the document where its code is simplest to get right**, and move a specific slow job to the GPU when a measurement shows it is the slow part. Nobody went GPU-only, and everyone kept a fallback. Moko moved the most, brushes included, and still kept one.

## Budgeting GPU memory

An app that keeps tiles on the GPU has to decide how much GPU memory it may use, and WebGPU does not say how much there is. Moko works it out in Electron's main process ([Moko's GPU canvas](../misc/moko-gpu-canvas.md#gpu-memory-and-undo-budgets)):

* **Dedicated GPUs** (NVIDIA, AMD): it reads the card's memory from the Windows registry and takes a third of it, at most 6 GiB, as its cache budget, with a soft ceiling that leaves room for other programs and for Chromium's GPU process. A 24 GiB card gets 6 GiB, an 8 GiB card 2.7 GiB, a 4 GiB card 0.75 GiB. On cards of 11.5 GiB or more, layer tiles may go past their budget while there is room under the ceiling.
* **Integrated GPUs** (Intel, Apple, unknown): no card memory to read, so the budget comes out of system RAM, from the same headroom as the CPU's caches.
* **Over the ceiling**, it frees in order: the GPU copy of recent undo pixels, then cached views, then it shrinks its tile and zoomed-out caches just far enough to fit, and grows them back a step at a time when there is room again.

Two limits worth knowing even without a GPU:

* **A Chromium page has at most 16 GiB of ArrayBuffers**, its workers included, on 64-bit desktop, however much RAM the machine has; past it the page crashes (Moko's code comment, citing Chromium's PartitionAlloc). Moko keeps its caches to about a third of that.
* **Undo can spill to disk.** Moko keeps undo pixels in RAM and writes the oldest to a scratch file when RAM runs short, stopping 512 MiB before the disk is full. In a browser, the Origin Private File System is the nearest equivalent.

## Testing GPU code

* **Compare with the CPU version, with a tolerance**, on every check that has a CPU version. This is the main reason to keep the CPU version: it is the oracle (the [testing page](how-painting-apps-test-themselves.md) calls it an independent answer).
* **Prove the comparison can fail.** Put known mistakes into the GPU code (a wrong blend mode, clipping ignored, a mask ignored, a dab half a pixel too small) and check that each is caught, as the guide's other references do. A tolerance wide enough to pass a real mistake is no check.
* **Run it twice on the same device** and expect identical bytes. A difference there is a race in the GPU code (two shader runs writing the same pixel), not rounding.
* **Run it on more than one machine**, with GPUs from different vendors. A headless test machine has no GPU.
* **Headless browsers** have no GPU: Chromium gives none to WebGPU unless started with `--enable-unsafe-webgpu`, and then emulates one on the CPU (SwiftShader). Chromium 158 headless also needs Vulkan flags (`--enable-features=Vulkan --use-vulkan=swiftshader --use-webgpu-adapter=swiftshader`), or it loses the device the first time it shows a WebGPU canvas. That is enough to test correctness. Its times say nothing about a GPU.
* **Lose the device on purpose** (`device.destroy()`) in a test, and check the app recovers and shows the same picture.
* **Time GPU work properly.** `submit()` returns at once; the work has not happened. Time to `queue.onSubmittedWorkDone()` (which includes waiting in the queue), or use timestamp queries for the GPU's own time (Chrome rounds them to 100 µs unless its WebGPU developer features are on).

## The benchmark page

[`reference-gpu/`](reference-gpu/) times the guide's reference code against the same work done with WebGPU, on whatever machine opens it, and checks that the pixels match:

| Id | What                                                                                                                                                                                                                               |
| -- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B1 | Drawing a 4000 × 3000 document into the view at Fit, Fit rotated 30°, 200% rotated 30° and 100%: Canvas 2D `drawImage` against WebGPU, once a frame and several times a frame                                                      |
| B2 | Compositing a 12-layer tree (11 blend modes, a group with a mask, clipping, a layer mask) over a 256 × 256 tile and a 1024 × 1024 region: the compositing reference against a WebGPU port of it; and the whole document on the GPU |
| B3 | One 300-pixel dab, and a stroke of 200                                                                                                                                                                                             |
| B4 | Reading a tile, and a whole layer, back from the GPU                                                                                                                                                                               |
| B5 | Uploading a changed tile, and a whole layer                                                                                                                                                                                        |
| B6 | Losing the device and recovering                                                                                                                                                                                                   |

To run it, serve the `build-a-pen-web-app` folder, open `reference-gpu/index.html`, press **Run all**, and post the Markdown it produces on [#108](https://github.com/TheSevenPens/devnotes/issues/108), with the display scale. Its README explains each measure.

**What is known so far** comes from a headless run on a cloud machine with no GPU (SwiftShader): every check passes, and all four known faults are caught. So the WebGPU code computes what the references compute. It says nothing yet about speed on a real GPU, and nothing here quotes its times as if it did.

One CPU number from that run is still worth knowing: the compositing reference, which is written to be clear rather than fast, took about 38 ms for one 256 × 256 tile of the 12-layer tree and about 0.7 s for 1024 × 1024, on a 2-core cloud CPU. Recompositing every layer for every frame is not an option on the CPU at that speed, with or without a GPU elsewhere; that is what the cache on [page 6](painter-depth/6-groups-clipping-and-masks.md#caching-the-picture-below-the-layer-being-painted) is for.

## Recommendation

Provisional, until the measurements are in:

1. **Now: no WebGPU in the guide's stages.** The documents stay on the CPU, in 8-bit arrays: the checks stay exact, saving stays deterministic, the eyedropper and undo stay simple, and nothing breaks when WebGPU is missing or the device is lost. The view stays on Canvas 2D, which Chrome already draws with the GPU.
2. **The first candidate is compositing for display**, in a deep stack ([Part 3](painter-depth/)): layers mirrored on the GPU as tiles, each changed tile uploaded once per frame, and the visible picture composited there. The CPU compositor stays, for saving, export, the eyedropper, the checks, and machines without WebGPU. Whether it is worth it depends on B2 against B5 on real machines: the GPU's time for the whole visible picture plus the tile uploads, against the CPU's cached path.
3. **Filters, when the guide adds them: the GPU for the preview, the CPU for the result.** The artist sees the blur change live; when they press OK, the CPU works out the pixels that are kept. Krita's Instant Preview is the same idea for brushes.
4. **Brushes stay on the CPU** unless B3 shows a large gap on real GPUs. A dab must end up in the document's pixels; on the GPU that means a readback or a GPU-side document.
5. **If WebGPU goes in, it goes in as an optional part of a stage**, with a CPU path that passes every check by itself, a check that the two agree within a tolerance, the four faults above as proof the check can fail, and a device-loss test.

## Things that go wrong

* **Moving the documents to the GPU** and then needing their pixels in JavaScript everywhere: eyedropper, saving, undo, checks.
* **Timing `submit()`** instead of the work, and finding the GPU "free".
* **Checking GPU pixels byte for byte** against the CPU, and either failing on rounding or loosening the check until it misses real mistakes.
* **Testing only in a headless browser**, whose GPU is emulated on the CPU, and reporting its times.
* **No plan for a lost device**, so the canvas goes blank and stays blank.
* **No fallback**, so the app does not start in Firefox on Linux.
* **Many small jobs**, one per dab or per tile, each costing more to send than to do.
