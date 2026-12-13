---
description: Expected values for each kind of pressure curve, and the checks the reference runs, so an implementation can be tested without a pen.
---

# Checks

Use these to test a pressure curve implementation. The expected values need no pen and no browser; the editor checks need a page. The [reference](reference/README.md) runs all of them.

## Expected values

| Curve | Settings | Input → output |
| --- | --- | --- |
| Straight | | every input gives itself |
| Endpoints | `low` 10%, `high` 80%, bend 0 | 5% → 0; 10% → 0; 45% → 50%; 80% → 100%; 90% → 100% |
| Endpoints | as above, bend +0.5 / −0.5 | 45% → 70.7% / 25.0% |
| Endpoints | `low` = `high` = 50% | 50% → 0; 51% → 100% |
| Range | in 20%–70%, out 10%–90%, bend 0, clamp | 10% → 10%; 45% → 50%; 95% → 90% |
| Range | as above, cut | 10% → 0; 20% → 10% |
| S-curve | in 10%–90%, out 0–100%, steepness 8 | 10% → 0; 50% → 50%; 90% → 100%; output at 30% + output at 70% = 100% |
| Points, straight | (10%, 0), (40%, 60%), (50%, 60%), (90%, 100%) | 5% → 0; 25% → 30%; 95% → 100%; exactly each point's output at its input |
| Points, smooth | as above | as above at the points; between 40% and 50% never above 60% |
| Bezier | Linear preset | every input gives itself, within 10⁻⁶ |

**With a brush:** a 32-pixel round brush whose width follows the endpoints curve above (10% to 80%) paints 0, 16 and 32 pixels wide at 5%, 45% and 80% pressure.

**On a recorded stroke:** the Stroke Corpus stroke the reference uses peaks at 76.2% pressure. Drawn with a straight curve and a 20-pixel brush, its widest dab is 15.2 pixels; with "full at" moved to 76.2%, 20 pixels.

## The reference's checks

| Check | What it tests | Catches |
| --- | --- | --- |
| C1 | A straight curve gives back its input exactly | A straight curve that is not quite straight |
| C2 | Endpoints: the values above; bend up and down; never decreasing; equal endpoints still give an answer | No dead zone; the bend the wrong way round |
| C3 | Range: output range kept; clamp or cut below; softened corners reach the end values with no sudden change of slope (0.03 against 1.6 unsoftened) | "Cut" ignored; softened corners starting at the wrong value |
| C4 | S-curve: through both ends, symmetric, straight at steepness 0 | The logistic curve used without rescaling |
| C5 | Points: exact at each point, straight between, flat beyond the ends; the smooth version never bulges between two equal points | Smooth curves that overshoot |
| C6 | Bezier: Linear is straight; outputs lie on the drawn curve; with handles kept in their segment, x never goes back on 300 random curves; "never decrease" holds on all of them | Handles allowed past the next anchor; handles not limited in height |
| C7 | The inverse finds an input for each output on the rising parts of three curves | A bisection searching the wrong way |
| C8 | A wobble between 8% and 20% around a 15% dead zone: no ink when smoothed before the curve, a faint line when smoothed after | Getting the order backwards |
| C9 | Stroke width is the curve's output times the full width; a stroke dipping into the dead zone leaves a gap, not a thin line | Dead zones that still draw |
| C10 | The recorded stroke before and after moving "full at" to its heaviest pressure | A preview that ignores the curve |
| E1 | The editor's plot is square within one device pixel | A wide, shallow plot |
| E2 | Endpoint nodes slide left and right only and stop 1% short of each other | Nodes that cross |
| E3 | A click on a points curve adds a point there; points stop at their neighbours; dragging one off the plot removes it; two always remain | Points that pass each other, or cannot be removed |
| E4 | Dragging a Bezier handle reshapes the curve; a mirrored handle dragged to an extreme cannot make the curve go down | Handle drags not kept well behaved |
| E5 | Arrow keys move the selected node 1% (10% with Shift) | No keyboard control |
| E6 | Dragging nodes draws nothing on the pen pad | An editor that paints |
| E7 | A preset gives its shape; Reset makes the curve straight again | Reset that does nothing |

All 17 pass at display scales 1, 1.25, 1.5, 2, 2.25 and 3 in headless Chromium. `check-faults.mjs` puts 18 known mistakes back one at a time, and each makes its check fail (several also trip others: removing the dead zone fails C2, C7 and C8).

**Not yet checked with a real pen.** The editor's dragging and the test pad use the guide's live input code, which has passed a real-pen test in the [pen web app guide](../../build-a-pen-web-app/README.md); this page's own editor has not.

## Running them

* In the page: serve the `docs` folder (the reference imports modules from the pen web app guide), open `processing-pen-data/pressure-curves/reference/index.html?selftest`.
* Headless: `node run-selftest.mjs` in the reference folder (Node and Playwright with Chromium).
* Confirm the checks can fail: `node check-faults.mjs`.
* Regenerate this section's images: `node generate-images.mjs`.
