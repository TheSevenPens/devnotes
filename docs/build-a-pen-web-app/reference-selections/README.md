# Selections reference

Selections, transforms and the fill bucket, checked against the claims on [Part 3](../painter-depth/README.md), pages 11 to 13. Layers are 8 bits per channel, premultiplied, as in Part 2.

| File | What it is |
| --- | --- |
| `src/selection.js` | Selections as masks: rectangle, ellipse, polygon (lasso) with both fill rules, combining, invert, feather, grow and shrink; the scanline flood fill; the magic wand; painting through a selection |
| `src/transform.js` | Lift, float and apply; transforms about a pivot, exact for quarter turns; nearest, bilinear and bicubic resampling of premultiplied pixels; the cut-off warning |
| `src/fill.js` | The fill bucket: tolerance, gap closing, expand, staying inside a selection |
| `test.mjs` | Checks SE1–SE5, TR1–TR5, FL1–FL5 |
| `check-faults.mjs` | Puts 14 known mistakes back one at a time; each must fail its check (TR3 has none: see page 12) |
| `images.html`, `generate-images.mjs` | Draws the images on pages 11 to 13 with this code (needs Playwright) |

```
node test.mjs
node check-faults.mjs
```

It is not an app. Do not copy it into an app built from the guide; use its checks as a list of what to test.
