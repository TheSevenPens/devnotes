---
description: Part 3, page 10. A stabiliser that holds lines steady by letting the brush follow the pen on a string, how it differs from smoothing, the catch-up at the end; and symmetry, mirroring and turning every dab, including its tilt, twist and tip.
---

# 10. Stabilisers and symmetry

> **Read alongside this page:** [3. Pressure and smoothing](../painter/3-pressure-and-smoothing.md) from Part 2 (smoothing and its catch-up, which the stabiliser is compared with) and [9. Brush dynamics, tips and textures](9-dynamics-tips-and-textures.md) (tips, which symmetry must mirror correctly).

Two features artists use for clean linework. A **stabiliser** holds a line steady, so a long curve comes out smooth even from a shaky hand. **Symmetry** repeats every stroke, mirrored or turned, so a face or a mandala is drawn once and appears complete.

## The stabiliser

Part 2's **smoothing** averages recent samples: each brush position is part last position, part new sample. It reduces wobble by a fraction, and the brush lags the pen by a short time.

A **stabiliser** works differently, and much more strongly. Picture the brush pulled behind the pen on a string of a set length:

* While the pen is closer to the brush than the string's length, the string is slack and **the brush does not move at all**.
* Once the pen is further away, the brush is pulled straight towards it until it is exactly the string's length behind.

Wobbles smaller than the string never reach the brush, so lines come out very steady; the price is that the brush is always a string's length behind the pen. Photoshop calls this *pulled string mode*, Krita's stabiliser has a similar *delay* distance, and the Lazy Nezumi tool calls it a *rope*. Other apps' "stabilisation" settings are often a stronger form of smoothing instead; try them before assuming.

![The pen's path, wobbling, in thin red; the brush's path with a 20-pixel string, in thick dark: smooth, following the line of the wobble without the wobble.](images/stabiliser.png)

**Measure the string in screen pixels.** It is about the hand, like speed on page 9: the same string should feel the same at any zoom. Convert the brush positions to the document afterwards.

**The end of the stroke.** When the pen lifts, the brush is still a string's length behind it. Two choices, and apps offer both:

* **Catch up:** pull the brush the rest of the way to where the pen lifted, so the line ends where the pen did. Like Part 2's catch-up for smoothing.
* **Stop where the brush is:** the line ends short of the pen, which some artists prefer, because the last bit of a stroke is often the shakiest.

Make it a setting, and say which is the default. Check ST1 draws a line with 3 pixels of wobble through a 20-pixel string and finds the brush within 1 pixel of the line; check ST2 confirms the lag while drawing (20 pixels) and where the line ends with and without catch-up.

**Pressure** comes along with the brush: each brush point takes the pressure of the pen sample that pulled it. Smoothing and a stabiliser can be used together: smooth the samples, then pull the brush with them.

## Symmetry

With symmetry on, every dab is repeated:

| Mode | Each copy |
| --- | --- |
| Mirror left–right | Reflected across a vertical line |
| Mirror top–bottom | Reflected across a horizontal line |
| Both | Three copies: each reflection, and both |
| Radial, *n* copies | Turned by 360°/*n*, 2 × 360°/*n* … around a centre |

![One stroke of a lopsided wedge tip, mirrored left to right across a dashed line, and repeated six times around a centre.](images/symmetry.png)

The axes and centre are **document positions**, shown on the canvas, and they turn and flip with the view like the picture. Things to get right:

* **Transform the whole dab, not just its position.** A mirrored copy of a pencil leaning right must lean left: mirroring left–right turns the tilt direction `a` into `π − a`; top–bottom into `−a`; a radial copy adds its turn. Twist is mirrored too (check SY2). This is the same arithmetic as mirroring the view ([page 1](../painter/1-view.md#tilt-and-rotation-through-the-view)).
* **Mirror the tip, do not just turn it.** A reflection is not a rotation: a tip that is heavier on one side, turned instead of mirrored, has its heavy side on the wrong edge. Each mirrored copy flips the tip across its own axis, as well as changing its angle (check SY1 stamps a lopsided tip and its mirror, and compares them pixel for pixel).
* **Pixel-exact copies** need the axis on a pixel edge or a pixel centre: then a mirrored dab covers exactly the mirrored pixels, and a quarter-turn radial copy exactly the turned ones. Elsewhere, copies differ by anti-aliasing, which is fine for painting but makes exact checks impossible.
* **Each copy is a dab like any other**: spaced, smoothed, smudged, clipped and masked the same way. A smudge brush with symmetry picks up separately for each copy.

## Checks

From the [brushes reference](../reference-brushes/README.md):

| Check | What it tests | Catches |
| --- | --- | --- |
| ST1 | A line with 3 px of wobble comes out within 1 px through a 20 px string | The string's length ignored |
| ST2 | The brush lags by the string's length; the line ends at the pen with catch-up, 20 px short without | No catch-up |
| SY1 | A mirrored copy of a lopsided tip is its exact mirror image; a radial copy its exact quarter turn | A mirrored copy turned instead of flipped |
| SY2 | Mirroring turns tilt direction to `π − a` (left–right) or `−a` (top–bottom), and twist to `−twist` | Twist or tilt left unmirrored |

## Things that go wrong

* **A stabiliser measured in document pixels.** It feels stronger zoomed out and weaker zoomed in.
* **A stabiliser that drops the end of every stroke** with no setting to change it.
* **Symmetric copies with unmirrored tilt.** The mirrored half of a pencil drawing shades the wrong way.
* **Turning a tip instead of mirroring it.** Fine for round and symmetric tips; wrong for every other.
