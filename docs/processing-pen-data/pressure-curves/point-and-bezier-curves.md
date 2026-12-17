---
description: >-
  Pressure curves the artist shapes freely - control points joined by straight
  lines or a smooth monotone curve, and Bezier curves with handles - including
  how to evaluate them and keep them from going
---

# Point and Bezier curves

The [simple curves](simple-curves.md) cover most needs with a few numbers. When an artist wants a shape they cannot make, such as gentle at first, then a quick rise, then flat well before full pressure, the curve has to be drawn by hand. Two ways are common:

* **Points:** the artist places points; the curve passes through them.
* **Bezier:** each point also has handles that pull the curve into shape, as in a vector drawing program.

Both need two things the simple curves get for free: a rule for finding the output at any input, and a way to stop the curve from going backwards.

## Points

A list of points, each an (input, output) pair, sorted by input. The curve passes through every point.

**Before the first point and after the last, the curve is flat** at that point's output. This is how a dead zone is made with points: put the first point at (10%, 0), and everything below 10% gives 0. The Krita artist David Revoy describes exactly this: a curve that "is starting a bit after the entry point on the lower bottom left corner" ignores light pressure ([Calibrating stylus pressure on Krita](https://www.davidrevoy.com/article182/calibrating-wacom-stylus-pressure-on-krita)).

### Straight lines between points

The simplest join: find the two points the input falls between, and go in a straight line from one to the other.

```js
// pts sorted by x; p between pts[i].x and pts[i+1].x
const t = (p - pts[i].x) / (pts[i + 1].x - pts[i].x);
return pts[i].y + (pts[i + 1].y - pts[i].y) * t;
```

Easy to build and to predict, and the corners are visible on the plot. The corners can be felt too: the response changes suddenly as pressure passes a point.

### A smooth curve through the points, without overshoot

A smooth curve through points is usually a cubic per gap, with a slope chosen at each point. The obvious slope, the average of the two neighbouring straight lines, has a problem: between two points at the same height, the curve can bulge above them. On a pressure curve, a bulge means pressing harder gives _less_ output for a moment.

The **monotone cubic** (Fritsch and Carlson, 1980) chooses the slopes so that never happens:

1. Work out the straight-line slope `d` of each gap.
2. At each point, start from the average of the two neighbouring `d`. If they have different signs, or either is 0 (a peak, a valley or a flat part), use 0 instead.
3. For each gap, if its two end slopes are too steep compared with the gap's own `d` (the sum of the squares of their ratios to `d` is above 9), scale both down to fit.

The result passes through every point, is smooth, and between two points never goes above the higher or below the lower. Check C5 puts two points at the same height (60%) and confirms the curve between them stays at exactly 60%; the fault test, with plain averaged slopes, bulges above it.

![A points curve with four points, joined smoothly. The first point is at 10%, making a dead zone.](../../.gitbook/assets/editor-points.png)

## Bezier curves

A Bezier curve is the curve of vector drawing programs. Each point (an **anchor**) has up to two **handles**: one pulling the curve as it arrives, one as it leaves. Between two anchors the curve is a cubic Bezier, built from four points: the first anchor, its outgoing handle, the next anchor's incoming handle, and the next anchor.

```
B(t) = (1-t)³·A + 3(1-t)²t·H1 + 3(1-t)t²·H2 + t³·B        t from 0 to 1
```

Both the input (x) and the output (y) are worked out from `t`.

### Finding the output for an input

That is the catch: a Bezier curve is drawn by `t`, not by input. To know the output at an input `p`, first find the `t` whose x is `p`, then take that `t`'s y. The usual way is **bisection**: try `t` = 0.5; if its x is less than `p`, the answer is in the upper half, else the lower; repeat. Forty steps give a `t` accurate to about 10⁻¹².

```js
let lo = 0, hi = 1;
for (let k = 0; k < 40; k++) {
  const mid = (lo + hi) / 2;
  if (bezierX(mid) < p) lo = mid; else hi = mid;
}
return bezierY((lo + hi) / 2);
```

Bisection only works if x **only ever increases** with `t`. Otherwise one input has several points on the curve, and the curve has no single answer.

### Keeping x going forwards

The rule: **keep each handle's input (x) between the two anchors of its segment.** The outgoing handle of an anchor stays between that anchor and the next; the incoming handle between the previous anchor and this one.

That is enough. The slope of x along a cubic Bezier segment is a quadratic whose three coefficients are proportional to `c0 − a`, `c1 − c0` and `b − c1` (with `a` and `b` the anchors' x and `c0`, `c1` the handles' x). With both handles between the anchors, the first and last are never negative, and the middle one, even when the handles cross, is never negative enough to pull the quadratic below zero. Check C6 builds 300 random curves with handles kept this way and finds x never goes back; the fault test, which lets a handle pass the next anchor, fails it.

WebPressureExplorer keeps handles the same way.

### Keeping the output from going down

Keeping x forwards does not stop the **output** from going down. Two causes:

* an anchor lower than the one before it;
* a handle higher than the next anchor or lower than the previous one, which makes the curve overshoot and come back.

The fix mirrors the one for x: **never decreasing** keeps each anchor at least as high as the one before, and each handle's output between its segment's two anchors. By the same argument as for x, the output then never goes down. Check C6 confirms it on the same 300 random curves. The reference turns this on by default; an app that wants falling curves can let the artist turn it off.

### Handles that move together

When an artist drags one handle of an anchor, what should the other do?

* **Mirrored:** the other moves to the opposite side, the same distance away, so the curve passes smoothly through the anchor. The usual default.
* **Broken (independent):** it stays put, which allows a sharp corner at the anchor.

WebPressureExplorer has both, per anchor. The reference has one switch for the whole curve.

**Dragging an anchor carries its handles with it**, so the curve keeps its shape around the anchor.

### Adding and removing anchors

* **Adding:** where the artist clicks. Krita adds a point when the curve is clicked between two points ([David Revoy](https://www.davidrevoy.com/article182/calibrating-wacom-stylus-pressure-on-krita)); Procreate adds a node when the graph is tapped ([Procreate](https://help.procreate.com/articles/tIdR13-apple-pencil-pressure-and-smoothing)). The reference adds the anchor on the curve at the clicked input, with short handles along the curve's slope there, so adding an anchor does not change the curve until it is dragged.
* **Removing:** drag it off the plot (Krita's way), double-click it, or press Delete. Keep at least two anchors.

### Presets

A few named starting shapes save artists from building common curves by hand. The reference's: **Linear** (straight), **Soft**, **Firm**, **S-curve**, **Dead zone** and **Light touch** (full output from 75%). WebPressureExplorer's list is similar. Adobe Fresco offers "standard settings as presets" next to editable nodes ([Adobe](https://helpx.adobe.com/si/fresco/using/pressure-curve.html)).

![A Bezier curve with three anchors and their handles.](../../.gitbook/assets/editor-bezier.png)

## The inverse

Sometimes the question runs backwards: which input gave this output? For example, to mark the pen's position on the plot when smoothing was applied after the curve. For a curve that never goes down, bisection answers it the same way as above. Where the curve is flat (a dead zone, or full output), many inputs give the same output and there is no single answer: this bisection returns the lowest of them. An output the curve never reaches, or a curve that is flat all the way, has no answer at all, and the reference returns nothing rather than invent one. Check C7 tests the parts of three curves that rise.

## Checks

C5 (points, straight and smooth), C6 (Bezier: evaluation, handles kept in their segment, never decreasing), C7 (the inverse). See [Checks](checks.md).
