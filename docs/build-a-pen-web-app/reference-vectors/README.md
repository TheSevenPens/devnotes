# Vectors reference

Vector strokes, the vector eraser and the editing tools, checked against the claims on [Part 5](../vectors/README.md), pages 17 to 19.

| File | What it is |
| --- | --- |
| `src/bezier.js` | Cubic Béziers: evaluating, de Casteljau cutting, arc length by adaptive Gauss–Legendre quadrature, flattening |
| `src/stroke.js` | The stroke model; positions along a stroke; cutting out a piece exactly; dab distances, with spacing that follows the dab's size; drawing with seeded dabs and clipped ends; engine 2's recorded marks, kept by address through cuts; the data file, checked on opening |
| `src/fit.js` | Fitting pen points with cubic Béziers on pen-up (Schneider's method), with corners, pressure, the three guards, and staircase input from a zoomed-out view |
| `src/erase.js` | The vector eraser: whole line, up to intersection, touched part only; exact crossings and ends resting on lines; flush clips on trimmed ends and square ends on touched-part gaps; scope; working from the strokes at pen-down; a session that works only on what changes |
| `src/marks.js` | Engine 2, from the Mac run: recording the brush's marks along the pen's path, giving anchors their addresses, turning an engine 1 stroke into engine 2, and laying marks again only on edited segments |
| `src/edit.js` | Shapes, moving an anchor and line width (relaying only their segments), Connect (chosen ends and dragging, every mark kept), Simplify (smooth stays smooth, closed stays closed), filling up to the vector path |
| `test.mjs` | Checks VS1–VS16, VE1–VE17, ED1–ED8 |
| `check-faults.mjs` | Puts 45 known mistakes back one at a time; each must fail its check (VE3 and VE16 have none) |
| `fixtures/engine1.json` | A vector layer saved by engine 1, with the picture it drew. Never changed: VS12 checks that later versions draw it the same |
| `make-fixture.mjs` | How that file was made, once. It refuses to overwrite it |
| `generate-images.mjs` | Draws the images on pages 18 and 19 (uses the documents reference's PNG encoder) |

```
node test.mjs
node check-faults.mjs
node generate-images.mjs
```

It is not an app. Do not copy it into an app built from the guide; use its checks as a list of what to test.
