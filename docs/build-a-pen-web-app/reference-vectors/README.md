# Vectors reference

Vector strokes, the vector eraser and the editing tools, checked against the claims on [Part 5](../vectors/README.md), pages 17 to 19.

| File | What it is |
| --- | --- |
| `src/bezier.js` | Cubic Béziers: evaluating, de Casteljau cutting, arc length by adaptive Gauss–Legendre quadrature, flattening |
| `src/stroke.js` | The stroke model; positions along a stroke; cutting out a piece exactly; dab distances, with spacing that follows the dab's size; drawing with seeded dabs and clipped ends; the data file |
| `src/fit.js` | Fitting pen points with cubic Béziers on pen-up (Schneider's method), with corners, pressure, the three guards, and staircase input from a zoomed-out view |
| `src/erase.js` | The vector eraser: whole line, up to intersection, touched part only; exact crossings and ends resting on lines; flush clips on trimmed ends; scope; working from the strokes at pen-down; a session that works only on what changes |
| `src/edit.js` | Shapes, moving an anchor, Connect (chosen ends and gesture), Simplify, filling up to the vector path |
| `test.mjs` | Checks VS1–VS12, VE1–VE16, ED1–ED5 |
| `check-faults.mjs` | Puts 35 known mistakes back one at a time; each must fail its check (VE3 and VE16 have none) |
| `fixtures/engine1.json` | A vector layer saved by engine 1, with the picture it drew. Never changed: VS12 checks that later versions draw it the same |
| `make-fixture.mjs` | How that file was made, once. It refuses to overwrite it |
| `generate-images.mjs` | Draws the images on pages 18 and 19 (uses the documents reference's PNG encoder) |

```
node test.mjs
node check-faults.mjs
node generate-images.mjs
```

It is not an app. Do not copy it into an app built from the guide; use its checks as a list of what to test.
