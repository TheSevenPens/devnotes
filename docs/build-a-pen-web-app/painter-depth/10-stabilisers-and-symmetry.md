---
description: >-
  Part 3, page 10. A stabiliser that holds lines steady by letting the brush
  follow the pen on a string, how it differs from smoothing, the catch-up at the
  end; and symmetry, mirroring and turning every
---

# 10. Stabilisers and symmetry

> **Read alongside this page:** [3. Pressure and smoothing](../painter/3-pressure-and-smoothing.md) from Part 2 (smoothing and its catch-up, which the stabiliser is compared with) and [9. Brush dynamics, tips and textures](9-dynamics-tips-and-textures.md) (tips, which symmetry must mirror correctly).

Two features artists use for clean linework. A **stabiliser** holds a line steady, so a long curve comes out smooth even from a shaky hand. **Symmetry** repeats every stroke, mirrored or turned, so a face or a mandala is drawn once and appears complete.

## The stabiliser

Part 2's **smoothing** averages recent samples: each brush position is part last position, part new sample. It reduces wobble by a fraction, and the brush lags the pen by a short time.

A **stabiliser** works differently, and much more strongly. Picture the brush pulled behind the pen on a string of a set length:

* While the pen is closer to the brush than the string's length, the string is slack and **the brush does not move at all**.
* Once the pen is further away, the brush is pulled straight towards it until it is exactly the string's length behind.

Wobbles smaller than the string never reach the brush, so lines come out very steady; the price is that the brush is always a string's length behind the pen. Photoshop calls this _pulled string mode_, Krita's stabiliser has a similar _delay_ distance, and the Lazy Nezumi tool calls it a _rope_. Other apps' "stabilisation" settings are often a stronger form of smoothing instead; try them before assuming.

![The pen's path, wobbling, in thin red; the brush's path with a 20-pixel string, in thick dark: smooth, following the line of the wobble without the wobble.](../../.gitbook/assets/stabiliser.png)

**Measure the string in screen pixels.** It is about the hand, like speed on page 9: the same string should feel the same at any zoom. Convert the brush positions to the document afterwards.

**The end of the stroke.** When the pen lifts, the brush is still a string's length behind it. Two choices, and apps offer both:

* **Catch up:** pull the brush the rest of the way to where the pen lifted, so the line ends where the pen did. Like Part 2's catch-up for smoothing.
* **Stop where the brush is:** the line ends short of the pen, which some artists prefer, because the last bit of a stroke is often the shakiest.

Make it a setting, and say which is the default. Check ST1 draws a line with 3 pixels of wobble through a 20-pixel string and finds the brush within 1 pixel of the line; check ST2 confirms the lag while drawing (20 pixels) and where the line ends with and without catch-up.

**Pressure** comes along with the brush: each brush point takes the pressure of the pen sample that pulled it. Smoothing and a stabiliser can be used together: smooth the samples, then pull the brush with them.

## Symmetry

With symmetry on, every dab is repeated:

| Mode               | Each copy                                          |
| ------------------ | -------------------------------------------------- |
| Mirror left–right  | Reflected across a vertical line                   |
| Mirror top–bottom  | Reflected across a horizontal line                 |
| Both               | Three copies: each reflection, and both            |
| Radial, _n_ copies | Turned by 360°/_n_, 2 × 360°/_n_ … around a centre |

![One stroke of a lopsided wedge tip, mirrored left to right across a dashed line, and repeated six times around a centre.](../../.gitbook/assets/symmetry.png)

The axes and centre are **document positions**, shown on the canvas, and they turn and flip with the view like the picture. Things to get right:

* **Transform the whole dab, not just its position.** A mirrored copy of a pencil leaning right must lean left: mirroring left–right turns the tilt direction `a` into `π − a`; top–bottom into `−a`; a radial copy adds its turn. Twist is mirrored too (check SY2). This is the same arithmetic as mirroring the view ([page 1](../painter/1-view.md#tilt-and-rotation-through-the-view)).
* **Mirror the tip, do not just turn it.** A reflection is not a rotation: a tip that is heavier on one side, turned instead of mirrored, has its heavy side on the wrong edge. Each mirrored copy must flip the tip image **and** change its angle, and which angle goes with which flip matters (check SY1 stamps a lopsided tip and its mirror, and compares them pixel for pixel). The exact rule is below.
* **Track what changed tile by tile.** Part 2 kept one rectangle around everything that changed in a frame. With symmetry the copies are far apart: twelve radial copies at 1,000 pixels from the centre make that rectangle 2,000 × 2,000 pixels, nearly all untouched, and recompositing it every frame took 185 ms in the Gemini build for [devnotes #95](https://github.com/TheSevenPens/devnotes/issues/95). Marking the 64 × 64 tiles each copy touches, and recompositing only those, took it to 12 ms. See [Performance](../performance.md#symmetry-many-small-changes-far-apart) and its check PF9.

### Mirroring a tip exactly

A tip is stamped by sampling backwards (page 9): for each document pixel at offset `(dx, dy)` from the dab's centre, its place in the tip is

```
u =  dx × cos A + dy × sin A      (along the tip's length)
v = −dx × sin A + dy × cos A      (across its thickness)
```

where `A` is the dab's angle. A **flip** reads the tip mirrored along one of those two axes: `u → −u` or `v → −v`. Mirroring a dab left to right (across a vertical line) can be done in either of two equivalent ways:

| Mirror                | Angle   | Flip                            |
| --------------------- | ------- | ------------------------------- |
| Left–right            | `π − A` | across the thickness (`v → −v`) |
| Left–right            | `−A`    | along the length (`u → −u`)     |
| Top–bottom            | `−A`    | across the thickness (`v → −v`) |
| Top–bottom            | `π − A` | along the length (`u → −u`)     |
| Radial, turned by `θ` | `A + θ` | none                            |

The two rows for each mirror give the same pixels, because turning by `π` is the same as flipping both ways. Mixing them up (`π − A` **with** a flip along the length) flips the tip twice, and the copy comes out turned, not mirrored. The reference uses `π − A` with a flip across the thickness; the Gemini build used `−A` with a flip along the length; both pass SY1.

**A worked example.** A lopsided tip at `(32, 60)` with angle 20°, mirrored across the line `x = 60`: the copy is at `(88, 60)`, with angle 160° and the tip flipped across its thickness, or, the same pixels, angle −20° and flipped along its length.

The pen's **tilt direction** is a direction, not an image, so it has no flip: left–right gives `π − a`, top–bottom `−a`, radial `a + θ`, as above.

* **Pixel-exact copies** need the axis on a pixel edge or a pixel centre: then a mirrored dab covers exactly the mirrored pixels, and a quarter-turn radial copy exactly the turned ones. Elsewhere, copies differ by anti-aliasing, which is fine for painting but makes exact checks impossible.
* **Each copy is a dab like any other**: spaced, smoothed, smudged, clipped and masked the same way. A smudge brush with symmetry picks up separately for each copy.

## Checks

From the [brushes reference](../reference-brushes/):

| Check | What it tests                                                                                      | Catches                                   |
| ----- | -------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| ST1   | A line with 3 px of wobble comes out within 1 px through a 20 px string                            | The string's length ignored               |
| ST2   | The brush lags by the string's length; the line ends at the pen with catch-up, 20 px short without | No catch-up                               |
| SY1   | A mirrored copy of a lopsided tip is its exact mirror image; a radial copy its exact quarter turn  | A mirrored copy turned instead of flipped |
| SY2   | Mirroring turns tilt direction to `π − a` (left–right) or `−a` (top–bottom), and twist to `−twist` | Twist or tilt left unmirrored             |

## Things that go wrong

* **A stabiliser measured in document pixels.** It feels stronger zoomed out and weaker zoomed in.
* **A stabiliser that drops the end of every stroke** with no setting to change it.
* **Symmetric copies with unmirrored tilt.** The mirrored half of a pencil drawing shades the wrong way.
* **Turning a tip instead of mirroring it.** Fine for round and symmetric tips; wrong for every other.
