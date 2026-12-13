---
description: Layer 3. A canvas that shows the document at one device pixel per pixel, at any display scale, and maps pointer positions to document pixels without losing the fraction.
---

# Layer 3: Display and coordinates

**Code:** [reference/src/display.js](reference/src/display.js)

## Three scales between the pen and a pixel

A position reported by the browser is in CSS pixels. Between CSS pixels and the physical screen sit:

* the operating system's display scale (for example 150% on Windows),
* the browser's zoom level,
* `devicePixelRatio`, which is the product of both, and often not a whole number (1.25, 1.5, 1.75, 2.625).

A canvas has two sizes: its CSS size (how big it is on the page) and its backing-store size (`canvas.width` and `canvas.height`, in pixels). If the backing store does not have exactly as many pixels as the canvas covers on screen, the browser scales it, and every line comes out blurred or blocky. These are the "Soft" and "Blocky" symptoms in [Diagnosing a bad stroke](../build-a-scribble-app/diagnosing-a-bad-stroke.md).

## Sizing the backing store

Multiplying the CSS size by `devicePixelRatio` is not reliable. A canvas whose CSS box starts at a fractional position covers a number of device pixels that depends on that position, and the product can be off by one.

Ask the browser instead. `ResizeObserver` can report the `device-pixel-content-box`: the exact number of device pixels the canvas covers.

```js
const observer = new ResizeObserver(([entry]) => {
  const box = entry.devicePixelContentBoxSize?.[0];
  const w = box ? box.inlineSize : Math.round(entry.contentRect.width * devicePixelRatio);
  const h = box ? box.blockSize : Math.round(entry.contentRect.height * devicePixelRatio);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; /* repaint */ }
});
try { observer.observe(canvas, { box: 'device-pixel-content-box' }); }
catch { observer.observe(canvas); }   // browsers without it
```

**The observer reports asynchronously.** It is called after the browser lays the page out, not when you call `observe`, so right after the page loads the canvas still has its default size (300 × 150). Anything that checks the size, such as a self-test, must wait for the first report, or a frame or two, before measuring.

Observing `device-pixel-content-box` also catches a change of `devicePixelRatio` (the window moving to a monitor with a different scale, or the user zooming), because the number of device pixels changes even when the CSS size does not. Observing the plain content box, as the fallback below does, does not: the CSS size stays the same, so the observer is not called. Setting `canvas.width` clears the canvas, so repaint after it.

Safari did not support `device-pixel-content-box` when this was written; that was not re-checked. The reference falls back to the multiplied estimate. In Chromium, forcing the fallback still passed every check at every scale tested, including with the canvas at a 0.37 and 0.5 CSS pixel offset. Each of those runs started a fresh page at its scale, so they say nothing about a scale change in a page that is already open, and that is where the fallback falls short (see the Chromium target note in the [README](README.md#target-browser-chromium)). This is recorded, not fixed: the guide targets Chromium. Listening for a `devicePixelRatio` change with `matchMedia('(resolution: …dppx)')` and re-measuring would be the fix if Safari ever matters.

## When the canvas changes size

The document is created at the canvas's first backing-store size. After that, the reference follows one policy:

* **The document grows to cover the canvas, and never shrinks.** When the canvas gets bigger, every layer is enlarged. Newly exposed space is empty paper and can be drawn on.
* **Existing pixels keep their document coordinates**, anchored at the top left. Shrinking the window hides part of the document; growing it again shows it.
* **After a display-scale change, existing work keeps its pixel size.** One document pixel is one device pixel, so on a monitor with a higher scale the same drawing looks smaller. Keeping its physical size would need a view transform (zoom), which the reference does not have.

Without a policy, the canvas grows while the document does not: pointer positions in the new area map to coordinates outside the document, and anything drawn there is lost. Check D5 enlarges the canvas after start-up, draws in the new area, and checks the ink reaches both the document and the screen.

## Presenting

`putImageData` copies pixels to the canvas without any scaling, smoothing or colour transform. With the backing store sized as above, one document pixel lands on one device pixel.

**Speed.** How you create the canvas's drawing context decides how fast presenting is. Do **not** pass `willReadFrequently: true`, even though this layer's own checks (D2, D5) read pixels back with `getImageData` and Chrome's console then suggests it: on a canvas that is shown, it makes every update send the whole canvas to the graphics card ([Performance](performance.md#traps)). The reference uses `getContext('2d', { alpha: false })`, since the paper is opaque; `desynchronized: true` can also cut a frame of delay. To avoid allocating a new buffer every frame, keep one scratch `ImageData` (for example 512 × 512) and present the changed region with the seven-argument form, `ctx.putImageData(image, x, y, 0, 0, w, h)`; this is tidier but was not measured as a cost. Check the speed of this layer with PF3 ([Checks for each layer](performance.md#checks-for-each-layer)).

## Mapping pointer positions

Pointer event coordinates (`clientX`, `clientY`) are CSS pixels relative to the viewport, and they are often fractional. Convert them with the canvas's current box, every time:

```js
const r = canvas.getBoundingClientRect();
const x = (e.clientX - r.left) * (canvas.width / r.width);
const y = (e.clientY - r.top) * (canvas.height / r.height);
```

Going the other way, from a document position to a viewport position (to place script-made events at known points, or to put a DOM element over a canvas point), invert it:

```js
const r = canvas.getBoundingClientRect();
const clientX = r.left + x * (r.width / canvas.width);
const clientY = r.top + y * (r.height / canvas.height);
```

### What the fractions are, and are not

**Pen positions in a web page are screen coordinates, not digitizer coordinates.** A tablet's digitizer resolves positions far more finely than the screen (on the order of 100 to 200 lines per millimetre), and a WM\_POINTER application on Windows can read that precision through `ptHimetricLocationRaw` (see [Stage 4](../pen-input-on-windows/pipeline/4-device-to-desktop.md)). In Chromium on Windows, pointer events did not carry it: positions were whole device pixels. They show fractions in CSS pixels because CSS pixels are device pixels divided by the display scale. At 175%, device pixel 701 is 400.571… CSS pixels. The fraction comes from that division, not from the pen. [Stage 5](../pen-input-on-windows/pipeline/5-desktop-to-canvas.md) describes the same effect in native frameworks.

So do not read fractional `clientX` values as sub-pixel pen precision, and do not build features (smoothing thresholds, jitter detection, "precision" claims) on the assumption that they are. Document coordinates can still be fractional: the canvas can start at a fractional device position, and a zoom or pan transform scales positions. Keep every fraction; rounding in CSS pixels moves points by up to half a CSS pixel, which is more than one device pixel at high scales. Just do not claim more hardware resolution than the screen grid.

This was observed on Windows. macOS and other systems have not been checked.

Use the ratio `canvas.width / r.width`, not `devicePixelRatio`. The ratio is what the canvas actually has; `devicePixelRatio` is what it should have. If they differ, the ratio still maps correctly and D1 reports the size problem separately. Do not cache the rectangle across scrolls, resizes or zoom changes. Do not round the result.

## Checks

| Id | Check | Catches |
| --- | --- | --- |
| D1 | The backing store is within one pixel of the CSS size × `devicePixelRatio` | Backing store sized in CSS pixels; not resized after a scale change |
| D2 | A one-pixel checkerboard drawn into the layers and presented reads back from the canvas unchanged | Present path converting, offsetting or smoothing |
| D3 | The canvas box's top-left and bottom-right corners map to document (0, 0) and (width, height), and a document → client → document round trip is exact to 1e-6 px | Mapping that rounds, uses the wrong ratio, or ignores the canvas offset. A round trip alone passes when both directions share a mistake; the corners do not. |
| D4 | On screen, the same checkerboard is intact: every device pixel inside the canvas is pure black or white and differs from its neighbours | The browser scaling the canvas. Only this check sees what reaches the screen. |
| D5 | After the canvas is enlarged, the document is at least as large, and a stroke in the newly exposed area reaches the document and the screen | No resize policy; ink lost outside the original document |

D4 needs a screenshot at the real device scale, so it runs in [run-selftest.mjs](reference/run-selftest.mjs), not in the page. It checks 4.5 million screen pixels at scale 3.

## Things that go wrong

* **Backing store in CSS pixels.** Everything is blurred at scales above 1. D1 and D4 fail.
* **Mapping with `devicePixelRatio` and a cached rectangle.** Correct until the user scrolls or zooms, then offset.
* **Rounding `clientX`.** At scales above 1, rounding a CSS-pixel position moves it by up to half a CSS pixel, which is more than a device pixel, and makes slow strokes faceted.
* **Treating fractional positions as digitizer precision.** See [What the fractions are](#what-the-fractions-are-and-are-not).
* **Testing at only one scale.** Most mistakes here are invisible at scale 1. Run the checks at 1, 1.25, 1.5, 1.75, 2 and 3.
* **Trusting emulated scales.** See [Verifying](7-verifying.md#emulated-display-scales-give-false-failures): under Playwright's emulated scale, Chromium reported the device-pixel box in CSS pixels.
