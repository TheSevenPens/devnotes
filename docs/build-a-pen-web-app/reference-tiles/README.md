# Tile sizes

The page behind [Choosing tile sizes](../tile-sizes.md). It counts what each tile size (32, 64, 128, 256, 512) touches when four strokes are drawn with four brush sizes on a 4000 × 3000 document. Then it times one tile of each size on this machine, and prices a frame at each size.

| File | What it does |
| --- | --- |
| `src/tiles.js` | The strokes, the dabs along them, and the counting: tiles changed per frame, waste, undo bytes, draws per frame. The same on every machine; runs in Node too |
| `src/timing.js` | One tile's cost at each size: a CPU copy of its rows, Canvas 2D `putImageData`, WebGPU `writeTexture`, Canvas 2D `drawImage`. This machine's numbers only |
| `src/app.js`, `index.html` | The page: runs both, and writes the results as Markdown to post on [devnotes #117](https://github.com/TheSevenPens/devnotes/issues/117) |
| `run-headless.mjs` | The page in headless Chromium (Playwright). There, WebGPU is SwiftShader, on the CPU |
| `check-tiles.mjs` | Checks the counting against cases worked out by hand |

The hand-drawn stroke is `../reference/strokes/wmpointer-hardware-stroke.csv`, so serve the `build-a-pen-web-app` folder.
