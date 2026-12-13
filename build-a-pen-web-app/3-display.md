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

The observer also fires when `devicePixelRatio` changes, for example when the window moves to a monitor with a different scale, or the user zooms. Setting `canvas.width` clears the canvas, so repaint after it.

Safari did not support `device-pixel-content-box` when this was written; that was not re-checked. The reference falls back to the multiplied estimate. In Chromium, forcing the fallback still passed every check at every scale tested, including with the canvas at a 0.37 and 0.5 CSS pixel offset. So the fallback's weakness was not reproduced here, and the fallback has not been tested in Safari itself.

## Presenting

`putImageData` copies pixels to the canvas without any scaling, smoothing or colour transform. With the backing store sized as above, one document pixel lands on one device pixel.

## Mapping pointer positions

Pointer event coordinates (`clientX`, `clientY`) are CSS pixels relative to the viewport, and they are fractional. Convert them with the canvas's current box, every time:

```js
const r = canvas.getBoundingClientRect();
const x = (e.clientX - r.left) * (canvas.width / r.width);
const y = (e.clientY - r.top) * (canvas.height / r.height);
```

Use the ratio `canvas.width / r.width`, not `devicePixelRatio`. The ratio is what the canvas actually has; `devicePixelRatio` is what it should have. If they differ, the ratio still maps correctly and D1 reports the size problem separately. Do not cache the rectangle across scrolls, resizes or zoom changes. Do not round the result.

## Checks

| Id | Check | Catches |
| --- | --- | --- |
| D1 | The backing store is within one pixel of the CSS size × `devicePixelRatio` | Backing store sized in CSS pixels; not resized after a scale change |
| D2 | A one-pixel checkerboard drawn into the layers and presented reads back from the canvas unchanged | Present path converting, offsetting or smoothing |
| D3 | Document → client → document round trip is exact to 1e-6 px | Mapping that rounds or uses the wrong ratio |
| D4 | On screen, the same checkerboard is intact: every device pixel inside the canvas is pure black or white and differs from its neighbours | The browser scaling the canvas. Only this check sees what reaches the screen. |

D4 needs a screenshot at the real device scale, so it runs in [run-selftest.mjs](reference/run-selftest.mjs), not in the page. It checks 4.5 million screen pixels at scale 3.

## Things that go wrong

* **Backing store in CSS pixels.** Everything is blurred at scales above 1. D1 and D4 fail.
* **Mapping with `devicePixelRatio` and a cached rectangle.** Correct until the user scrolls or zooms, then offset.
* **Rounding `clientX`.** Pointer events carry fractions; rounding them makes slow strokes faceted.
* **Testing at only one scale.** Most mistakes here are invisible at scale 1. Run the checks at 1, 1.25, 1.5, 1.75, 2 and 3.
* **Trusting emulated scales.** See [Verifying](7-verifying.md#emulated-display-scales-give-false-failures): under Playwright's emulated scale, Chromium reported the device-pixel box in CSS pixels.
