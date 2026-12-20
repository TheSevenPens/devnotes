---
description: >-
  Part 3, page 9. Brush dynamics - any pen input (pressure, tilt, twist, speed,
  random) driving any brush setting through its own curve, several inputs
  combined on one setting - brush tips that are imag
---

# 9. Brush dynamics, tips and textures

> **Read alongside this page:** [Pressure curves](../../processing-pen-data/pressure-curves/) (every pairing here has one), [1. The view](../painter/1-view.md#tilt-and-rotation-through-the-view) from Part 2 (tilt and twist through the view), and [4. Brushes and tools](../painter/4-brushes-and-tools.md) (the pencil's grain, which a texture generalises).

Part 2's brushes each used the pen in one fixed way: size follows pressure; the pencil stretches with tilt. Painting apps let the artist decide: opacity from pressure, angle from tilt, size from speed, a little randomness in scatter. This page describes that system, and two things that go with it: **tips** (a dab shaped by an image, not a circle) and **textures** (a pattern fixed to the paper).

## Dynamics: inputs, settings and curves

The idea, used in one form or another by Krita, Clip Studio Paint and Procreate: a brush has a list of **pairings**, each one an **input** from the pen driving a **setting** of the brush through its own **curve**.

**Inputs**, each a number from 0 to 1 measured for every dab:

| Input          | What it is                                                                                                                                                   |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Pressure       | As sent, after Part 2's pressure smoothing                                                                                                                   |
| Tilt amount    | 0 with the pen upright, 1 lying flat: `1 − altitude / 90°`                                                                                                   |
| Tilt direction | The direction the pen leans, turned into the document by the view ([page 1](../painter/1-view.md#tilt-and-rotation-through-the-view)), 0 to 1 for 0° to 360° |
| Twist          | The barrel's rotation, turned by the view the same way, 0 to 1 for 0° to 360°. Only some pens report it                                                      |
| Speed          | How fast the hand moves (below), 0 to 1 up to a set top speed                                                                                                |
| Random         | A new number for every dab, from a seeded generator (below)                                                                                                  |

**Settings** an input can drive: size, opacity, flow, angle, scatter, and for smudge brushes, strength. For size, opacity, flow and strength, the setting is multiplied by `curve(input)`. For angle, `curve(input)` × 360° is added to the brush's own angle. For scatter, the dab moves sideways by up to the scatter amount.

**The curve** is Part 2's curve, with a dead zone, a point where output is full, and a bend, edited in the same square editor. Each pairing has its own. Check DY1 drives size from pressure with a curve from 10% to 80%, as Part 2's T5 did, and opacity from tilt amount, and confirms each pairing changes only its own setting, by its curve.

### Two inputs on one setting

A brush often wants two inputs on the same setting: size from pressure _and_ tilt, or opacity from pressure _and_ speed. **Combine their curves first, then apply the result once.** Applying each pairing to the base setting in turn lets the last one silently win, and the first input does nothing.

| Combine                | Result for 0.5 and 0.5 | Use                                                                           |
| ---------------------- | ---------------------- | ----------------------------------------------------------------------------- |
| Multiply (the default) | 0.25                   | Each input can only take away: full size needs full pressure _and_ a flat pen |
| Max                    | 0.5                    | The strongest input wins                                                      |
| Min                    | 0.5                    | The weakest input wins                                                        |
| Add (capped at 1)      | 1                      | Either input alone can reach full                                             |

These are Krita's options, with multiply its default too (Krita also offers _difference_). Check DY5 puts pressure 0.5 and tilt amount 0.5 on a size of 32 and gets 8 multiplied, 16 with max and 32 with add.

![Two strokes: a round tip whose size follows pressure, thin to thick to thin; and a flat chisel tip whose angle follows the pen's tilt direction, so the stroke is thick where it runs across the chisel and thin where it runs along it.](../../.gitbook/assets/dynamics.png)

### Speed

Speed is the one input the pen does not send. Work it out from the samples: the distance between two samples divided by the time between their timestamps, smoothed with a moving average ([page 3](../painter/3-pressure-and-smoothing.md#smoothing-the-exponential-moving-average)), because sample-to-sample speed is noisy.

* **Use the samples' timestamps**, not the frame rate. A browser delivers samples in bursts (coalesced events, [Layer 6](../6-live-input.md)); speed must come out the same however they were grouped (check DY2).
* **Measure in screen pixels**, not document pixels. Speed is about the hand. Zoomed in to 400%, the same hand movement covers a quarter of the document pixels; measured in the document, a speed-driven brush would change character every time the artist zooms.

### Random, and replays

A random input (for scatter, or a jittered angle) must come from a **seeded** generator, started from the same seed for each stroke, so a recorded stroke replayed through the brush gives the same paint every time ([Layer 4](../4-recordings.md)). `Math.random()` makes every replay different, and checks that compare replays useless (check DY4).

## Tips

A **tip** is a small greyscale image stamped instead of a circle: a flat chisel for calligraphy, a bristle pattern, a rough charcoal shape. For each dab it is scaled to the dab's size and turned to the dab's angle.

* **Sample backwards.** For each pixel the dab covers, work out where in the tip image it comes from (undo the turn and the scale), and read the tip there with bilinear filtering. Drawing the tip forwards, pixel by pixel into the layer, leaves gaps when it is turned or enlarged.
* **The angle can come from three places:** fixed, the stroke's direction (the tip follows the line, like a ribbon), or the pen's tilt direction (the tip turns as the hand does, like a real chisel). A tip that follows the stroke's direction needs a small deadzone at the start and through stops, or a tap spins it and jitter turns it; on a sharp reversal, snap to the new direction rather than sweeping through every angle between ([Concept Brute](../misc/concept-brute.md#stabilizers) does both). Tilt direction must go through the view first: in a canvas turned 90° and mirrored, a chisel following tilt must still point the way the pen leans **on screen** (check DY3).
* **Filter by size on screen.** A tip shrunk well below its own size reads one texel in many for each pixel, so fine grain breaks into specks and holes that change from dab to dab. Keep a **mip chain** for each tip (each level half the size of the one before, made by averaging 2 × 2 texels), and read the level that matches how many texels fall in one pixel: `log2(tip width / dab width)`, blending the two nearest levels. At full size or larger nothing changes. Moko's dab shader does this, with the comment "Minifying a sampled tip at level zero aliases its fine grain into holes" ([Moko's brush engine](../../misc/moko-brush-engine.md#tips)). Check TP1 stamps a grainy tip at 1/8 of its size: from the mip level it is an even half; from level 0 it breaks into specks.
* **Spacing** depends on the tip. Part 2 spaced round dabs a fraction of their width apart; a long thin tip, or one with gaps, may need closer spacing to look continuous. Show spacing as a setting.

## Textures

A **texture** is a pattern fixed to the document: canvas weave, paper grain. Part 2's pencil grain was one. Each dab's coverage is multiplied by the texture at the document position, so:

* the texture stays put when the view is panned, zoomed or turned, as paper would;
* it does not turn with the dab or the tip;
* a light stroke catches only the texture's high points, and a heavy one fills it in, if the texture is applied to the coverage _before_ pressure scales it, or with a threshold. Apps differ in how they do this; choose and write it down.

Compute textures into a table once, as Part 2's pencil grain is, and look them up per pixel ([Big brushes](../performance.md#big-brushes-the-worst-case-is-the-largest-size)).

## Checks

From the [brushes reference](../reference-brushes/):

| Check | What it tests                                                                                                                                                                                               | Catches                                                       |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| DY1   | Each pairing changes only its own setting, by its curve: sizes 0, 16 and 32; opacities 0, 0.25 and 0.5                                                                                                      | A pairing that replaces the setting instead of scaling it     |
| DY2   | Speed is 1000 px/s for 10 px every 10 ms, however the samples were grouped                                                                                                                                  | Speed timed by frames                                         |
| DY3   | A chisel following tilt points the way the pen leans on screen, in a plain view and in one turned 90° and mirrored                                                                                          | Tilt direction not turned by the view                         |
| DY4   | The random input repeats when a stroke is replayed                                                                                                                                                          | `Math.random()`                                               |
| DY5   | Pressure 0.5 and tilt 0.5 on size 32: 8 multiplied, 16 with max, 32 with add                                                                                                                                | Pairings on one setting applied in turn, so the last one wins |
| TP1   | A one-texel grain tip at 1/8 size: from its mip level, coverage inside the dab averages about 0.5 with little spread; from level 0, it scatters between specks and gaps; at full size the two are identical | Tips always read at full resolution                           |

## Things that go wrong

* **Speed in document pixels.** The brush feels different at every zoom.
* **Speed from frame times.** It jumps with every burst of coalesced samples.
* **Unseeded randomness.** Replays and tests stop being repeatable.
* **Two pairings on one setting, applied in turn.** Only the last one has any effect.
* **A small tip read at full resolution.** Grain turns into flickering specks.
* **A tip drawn forwards.** Gaps and moiré when it is turned or enlarged.
* **A tip angle from tilt that ignores the view.** It points the wrong way once the canvas is turned.
* **Too many settings shown at once.** See how apps organise them in [Brush settings](../../painting-app-ui/brush-settings.md).
