# GPU benchmarks

Times the guide's CPU reference code against the same work done with WebGPU, on whatever machine opens the page, and checks that the GPU's pixels match the CPU's. It backs the guide page [Using the GPU](../using-the-gpu.md).

| File | What it is |
| --- | --- |
| `index.html` | The page: run all the benchmarks or one, then copy the results as Markdown or save them as JSON |
| `src/bench.js` | The benchmarks B1 to B6, the timing, the comparisons and the report |
| `src/gpu.js` | The WebGPU code: the compositor (the compositing reference's operation list, one compute dispatch per operation), the dab shader (the compositing reference's `dab()`), the view renderer (the painter reference's view transform, with mipmaps), and GPU timing with timestamp queries |
| `src/scene.js` | The test material, the same on every machine: a 4000 × 3000 picture, a 12-layer document for compositing, a stroke path |
| `run-headless.mjs` | Runs the page in headless Chromium (needs Playwright) and prints the results; `--faults` puts four known mistakes into the GPU code and checks that each is caught |

## The benchmarks

| Id | What | CPU side | GPU side |
| --- | --- | --- | --- |
| B1 | Drawing a 4000 × 3000 document into the view: at Fit, at Fit rotated 30°, at 200% rotated 30°, at 100%; once a frame, and several times a frame to find how much room is left | Canvas 2D `drawImage` with the view transform, as the [painter reference](../reference-painter/README.md) does (Chrome draws this with the GPU too) | A textured quad, with mipmaps for zooming out |
| B2 | Compositing the 12-layer tree (11 blend modes including two non-separable ones, an isolated group with a mask, a clipped layer, a layer mask) over a 256 × 256 tile, a 1024 × 1024 region and the whole document | The [compositing reference](../reference-compositing/README.md)'s `render()` | One compute dispatch per compiled operation, the same formulas in 32-bit floats |
| B3 | One hard round dab 300 pixels across, and a stroke of 200 of them | The compositing reference's `dab()` | One compute dispatch per dab |
| B4 | Reading a 256 × 256 tile and a whole layer back from the GPU | Canvas 2D `getImageData`, for comparison | `copyTextureToBuffer` and `mapAsync` |
| B5 | Uploading a changed 256 × 256 tile and a whole layer | Canvas 2D `putImageData`, for comparison | `writeTexture` |
| B6 | Losing the GPU device, getting a new one and uploading the picture again | | |

Times are reported as the median and the 95th percentile, in milliseconds. **Wall** time runs from starting the work to the result being usable; for the GPU that includes waiting in the queue. Where the browser offers timestamp queries, the GPU's own time is in the notes; Chrome rounds it to 100 µs unless its WebGPU developer features are turned on.

## The checks

| Check | What it tests |
| --- | --- |
| B1 | At 100%, WebGPU shows exactly the bytes Canvas 2D shows. At other zooms the two resample differently, and the page reports how far apart they are (as information, not a pass or fail) |
| B2 | The GPU composite matches the CPU reference: at most one 8-bit step apart, in at most 0.01% of values; and two GPU runs give identical bytes |
| B3 | The GPU's dab coverage is within 0.001 of the CPU's |
| B6 | A new device can be had after losing one |

`node run-headless.mjs --faults` puts back a wrong blend mode, ignored clipping, an ignored mask and a dab half a pixel too small, one at a time; each makes its comparison fail. All four are caught.

## Running it

Serve the `build-a-pen-web-app` folder (Live Server, or `python -m http.server` there) and open `reference-gpu/index.html`. It imports the reference code as modules, which browsers block from `file://`. Press **Run all** and leave the window visible and in front for a few minutes. Then **Copy Markdown** and post it on [devnotes #108](https://github.com/TheSevenPens/devnotes/issues/108).

Options in the address: `?quick` (fewer repetitions), `?w=` and `?h=` (the view document's size), `?cw=` and `?ch=` (the compositing document's size: the full 4000 × 3000 needs about 600 MB for the layers on the GPU, and as much again in JavaScript).

```
node run-headless.mjs            # quick run, compositing at 2000 x 1500
node run-headless.mjs --faults   # each known fault must be caught
```

**Headless runs check correctness, not speed.** Headless Chromium has no GPU: with `--enable-unsafe-webgpu` and the Vulkan flags in `run-headless.mjs` it uses SwiftShader, a GPU emulated on the CPU. Without those flags it reports no adapter at all, or (Chromium 158) loses the device as soon as it presents to a WebGPU canvas. In this container (2 cores, Chromium 158, SwiftShader): every check passes, the composite differs from the CPU reference in 47 of 4,194,304 values by one step, and all four faults are caught. Its times are not a GPU's and are not reported anywhere as such.
