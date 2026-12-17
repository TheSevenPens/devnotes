---
description: >-
  Pressure curves set by a few numbers - endpoints with a bend, a range whose
  ends move both ways, and an S-curve - with their maths, worked values and
  editors.
---

# Simple curves

These curves are set by a few numbers, each with a direct meaning, so they are quick to build, easy to explain to an artist, and easy to test. Each section gives the idea, the maths, worked values and what the editor shows. Read [Pressure curves](./) first for the words _input_, _output_ and _straight curve_.

## The bend

Two of these curves share one way of bending a straight line: raise the input to a power.

```
bent = t ^ (4 ^ -bend)          t from 0 to 1, bend from -1 to 1
```

* **bend 0:** the power is 1, so the line stays straight.
* **bend above 0** (up to +1, power 0.25): light pressure gives more output. Artists call this **soft**: the brush responds quickly to a light touch.
* **bend below 0** (down to −1, power 4): light pressure gives less. Called **firm** or hard: the brush needs more pressure before it responds much.

At t = 0.5: bend +0.5 gives 0.71, bend −0.5 gives 0.25. The ends never move: 0 stays 0 and 1 stays 1, whatever the bend.

WebPressureExplorer also bends with a power, on a different scale: its "Curve Amount" runs from −0.9 to 0.9 and gives powers from 10 down to 0.1. Codex's Pen Studio uses 2^(−bend/50) with bend from −100 to 100, which is exactly this curve with its bend multiplied by 100. Any scale works; what matters is that 0 is straight, positive is soft, and the artist sees the result.

## Endpoints and a bend

**The curve most apps need.** Three settings, matching the three things artists most often change:

| Setting | On the plot                  | What it does                                         |
| ------- | ---------------------------- | ---------------------------------------------------- |
| `low`   | The bottom node, moved right | Input at or below it gives 0: a **dead zone**        |
| `high`  | The top node, moved left     | Input at or above it gives 1: **full output sooner** |
| `bend`  | A slider                     | Soft or firm in between                              |

```js
function endpoints(p, { low, high, bend }) {
  if (!(p > low)) return 0;           // the dead zone (also catches p = 0)
  if (p >= high) return 1;
  const t = (p - low) / (high - low);  // stretch low..high to 0..1
  return Math.pow(t, Math.pow(4, -bend));
}
```

**Worked values**, with `low` 10%, `high` 80%, no bend: 5% gives 0; 10% gives 0; 45% gives 50% (half way between 10% and 80%); 80% and above give 100%.

**The nodes move left and right only.** Moving the bottom node up would mean "even the lightest touch gives some output", and the top node down "never full": those are what a brush's minimum size and maximum size are for. If an app does want them on the curve, use the range curve below.

**Keep the nodes apart.** The editor stops one node a small gap from the other (1% in the reference), so `low` is always below `high`. If code sets them equal anyway, the function above still gives an answer: 0 at or below that point, 1 above it.

![The endpoints editor: the bottom node at 10%, the top at 80%, bent slightly soft.](../../.gitbook/assets/editor-endpoints.png)

The [Part 2 painter](../../build-a-pen-web-app/painter/3-pressure-and-smoothing.md#the-pressure-curve) uses exactly this curve.

## A range with free ends

The same idea, with each end free to move in **both** directions. WebPressureExplorer calls it "extended".

| Setting           | Meaning                                                                                                   |
| ----------------- | --------------------------------------------------------------------------------------------------------- |
| `inLow`, `inHigh` | The input range the curve works across                                                                    |
| `outLow`          | The output at `inLow`. Above 0, even the lightest touch inside the range gives some output: a **minimum** |
| `outHigh`         | The output at `inHigh`. Below 1, the output is **capped**                                                 |
| `bend`            | As above, across the range                                                                                |
| `below`           | What input below `inLow` gives: `clamp` (the bottom value, `outLow`) or `cut` (0: no ink)                 |
| `soften`          | 0 to 0.5: round off the two corners over this fraction of the range                                       |

```
t      = (p - inLow) / (inHigh - inLow), kept between 0 and 1
output = outLow + (outHigh - outLow) × bent(t)
```

**Clamp or cut.** With `outLow` above 0, a pen pressing more lightly than `inLow` raises a question: draw at the minimum, or draw nothing? `clamp` draws at the minimum, so every touch leaves at least a thin line. `cut` draws nothing, so the curve has a dead zone **and** a minimum: no ink until `inLow`, then a jump straight to `outLow`. Both are reasonable; say which, and test both (check C3).

**Softened corners.** Where the curve meets its flat parts (at `inLow` and at `inHigh`), its slope changes suddenly. An artist pressing through that point feels the response change abruptly. `soften` replaces the first and last part of the range with a short curve that starts flat at the end value and joins the main curve at the same slope (a cubic Hermite curve). With `soften` 0.2, the slope still jumps by only 0.03 where the softened part meets the curve, against 1.6 at an unsoftened corner, and the curve still passes through both end values exactly (C3).

![The range editor: both nodes moved in both directions, cut below the range, corners softened.](../../.gitbook/assets/editor-range.png)

## An S-curve

A **sigmoid** is an S-shape: gentle at both ends, quick in the middle. It suits artists who want fine control of very light lines and of heavy pressure, with the middle of the range doing most of the work.

The usual S-curve, the logistic function `1 / (1 + e^(−k(t − 0.5)))`, never quite reaches 0 or 1. So rescale it to pass exactly through the two end points:

```
g(t)   = 1 / (1 + exp(-steepness × (t - 0.5)))
u      = (g(t) - g(0)) / (g(1) - g(0))          now exactly 0 at t = 0 and 1 at t = 1
output = outLow + (outHigh - outLow) × u
```

`steepness` 0 is a straight line (handled as a special case, since the formula divides by zero there); 6 to 10 is a clear S. Without the rescaling, the curve misses its own end points, which C4 catches. The curve is symmetric: the output at 30% and at 70% add up to the full range.

![The S-curve editor.](../../.gitbook/assets/editor-sigmoid.png)

## Checks

[Checks](checks.md) lists the expected values. For these curves: C1 (a straight curve changes nothing), C2 (endpoints and bend), C3 (range, clamp or cut, softened corners) and C4 (S-curve).
