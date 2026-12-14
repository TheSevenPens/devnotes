# Vectors reference

Vector strokes, the vector eraser and the editing tools, checked against the claims on [Part 5](../vectors/README.md), pages 17 to 19.

| File | What it is |
| --- | --- |
| `src/bezier.js` | Cubic Béziers: evaluating, de Casteljau cutting, arc length by Gauss–Legendre quadrature, flattening |
| `src/stroke.js` | The stroke model; positions along a stroke; cutting out a piece exactly; dab distances; drawing with seeded dabs; the data file |
| `src/fit.js` | Fitting pen points with cubic Béziers on pen-up (Schneider's method), with corners and pressure |
| `src/erase.js` | The vector eraser: whole line, up to intersection, touched part only; crossings; scope; working from the strokes at pen-down |
| `src/edit.js` | Shapes, moving an anchor, Connect (chosen ends and gesture), Simplify, filling up to the vector path |
| `test.mjs` | Checks VS1–VS5, VE1–VE7, ED1–ED4 |
| `check-faults.mjs` | Puts 15 known mistakes back one at a time; each must fail its check (VE3 has none) |
| `generate-images.mjs` | Draws the images on pages 18 and 19 (uses the documents reference's PNG encoder) |

```
node test.mjs
node check-faults.mjs
node generate-images.mjs
```

It is not an app. Do not copy it into an app built from the guide; use its checks as a list of what to test.
