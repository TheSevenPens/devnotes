# Brushes reference

Brushes that move paint, brush dynamics, tips, textures, a stabiliser and symmetry, checked against the claims on [Part 3](../painter-depth/README.md), pages 8 to 10. Layers are 8 bits per channel, premultiplied, as in Part 2.

| File | What it is |
| --- | --- |
| `src/smudge.js` | Smudge and blender brushes: carry, put down, pick up; sampling the layer or all layers |
| `src/dynamics.js` | Inputs (pressure, tilt, twist, speed, random), pairings with curves, several pairings on one setting combined, speed from timestamps, a seeded generator |
| `src/tips.js` | Tip images sampled backwards with bilinear filtering, from a mip level matched to the dab's size; a texture fixed to the document |
| `src/stabiliser.js` | The string ("pulled string") stabiliser, with catch-up |
| `src/symmetry.js` | Mirrored and radial copies of a dab, with tilt, twist and tip flipped |
| `test.mjs` | Checks SM1–SM5, DY1–DY5, TP1, ST1–ST2, SY1–SY2 |
| `check-faults.mjs` | Puts 16 known mistakes back one at a time; each must fail its check |
| `images.html`, `generate-images.mjs` | Draws the images on pages 8 to 10 with this code (needs Playwright) |

```
node test.mjs
node check-faults.mjs
```

It is not an app, and its dabs are simple. Do not copy it into an app built from the guide; use its checks as a list of what to test.
