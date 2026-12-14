# Compositing reference

A compositing engine for a painting app's layer tree, checked against the claims on [Part 3](../painter-depth/README.md), pages 5 to 7. Layers are 8 bits per channel, premultiplied, as in Part 2; the picture is built in 32-bit floats.

| File | What it is |
| --- | --- |
| `src/blend.js` | Every blend mode (the W3C formulas, plus Add); sRGB and linear conversions |
| `src/adjust.js` | Adjustments: invert, hue/saturation/lightness, levels |
| `src/composite.js` | The layer tree, compiled to a list of operations; clipping, masks, the stroke in progress, committing, the cache |
| `test.mjs` | Checks BM1–BM4, GM1–GM6, AJ1–AJ3 |
| `check-faults.mjs` | Puts 16 known mistakes back one at a time; each must fail its check |
| `images.html`, `generate-images.mjs` | Draws the images on the Part 3 pages with this code (needs Playwright) |

Run with Node 18 or later:

```
node test.mjs
node check-faults.mjs
```

It has no interface and no real brushes. See [Part 3](../painter-depth/README.md) for what it is for, and do not copy it into an app built from the guide.
