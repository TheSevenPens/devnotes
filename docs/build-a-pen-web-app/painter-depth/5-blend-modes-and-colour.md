---
description: >-
  Part 3, page 5. What a blend mode is, the W3C formulas for all of them with
  worked values, how they work with 8-bit premultiplied layers, and why painting
  apps mix colors in sRGB rather than in linear
---

# 5. Blend modes and color

> **Read alongside this page:** [Layer management](../../painting-app-ui/layer-management.md#opacity-and-blend-modes), which introduces blend modes and the two-step rule this page builds on, and [Layers, eraser and undo](../painter/2-layers-and-undo.md) from Part 2, which explains the 8-bit premultiplied layers they work on.

In Part 2 every layer was put on the picture the same way: its color covers what is below, in proportion to its alpha and opacity. That is the **normal** blend mode. Artists use others all the time: a **multiply** layer for shadows, because it darkens whatever is under it without hiding it; a **screen** or **add** layer for light and glow; **overlay** to add contrast and color at once; **color** to tint a greyscale painting. This page explains what a blend mode is, gives the formula for every mode a painting app usually has, and shows how they fit the layers Part 2 built.

## What a blend mode is

Two words first. The **backdrop** is the picture so far: everything below the layer being added. The **source** is the layer being added. Both have a color and an alpha (how opaque they are).

A **blend mode** is a formula `B(Cb, Cs)` that combines the backdrop's color `Cb` with the source's color `Cs`, channel by channel or all three together. Normal is simply `B = Cs`: the source's color. Multiply is `B = Cb × Cs`.

Putting a layer on the picture then takes two steps, as defined by the W3C _Compositing and Blending_ specification, which browsers follow for CSS and canvas too:

```
1. Blend:      mixed  = (1 − αb) × Cs + αb × B(Cb, Cs)
2. Put it over: result = αs × mixed + (1 − αs) × backdrop        (premultiplied)
```

Here `αb` is the backdrop's alpha and `αs` the source's alpha after its layer opacity (and later its mask and clipping, page 6). Step 2 is the same "source over" Part 1 and Part 2 used; only step 1 is new.

**Why step 1 has two terms.** Where the backdrop is empty (`αb` = 0) there is nothing to blend with, and the layer should show its own color: a multiply layer on an empty area is not black. The `(1 − αb) × Cs` term does that. Where the backdrop is half transparent, the result is half blended and half the layer's own color. Leave the first term out and multiply layers go black on empty areas (check BM2).

**Blend modes work on colors as they look**, not premultiplied. Part 2's layers store premultiplied color (color already multiplied by alpha), so divide by alpha first: `Cs = stored color ÷ stored alpha`. Where alpha is 0 there is no color to blend; skip the pixel.

## The modes

![The same layer (an orange band with soft ends, and a grey ramp) in every blend mode, over the same backdrop of hues, light at the top to dark at the bottom.](../../.gitbook/assets/blend-modes.png)

The picture shows one layer in every mode over the same backdrop. The orange band shows each mode with a color; the grey ramp below it shows what each does from black on the left to white on the right, which is often the easiest way to remember a mode.

### Modes that work on each channel separately

These are **separable**: red is blended with red, green with green, blue with blue. All values are 0 to 1. The last two columns are worked examples for one channel, with a backdrop of 0.6 and a source of 0.3 and of 0.8, so you can check your own code against them (check BM1).

| Mode           | B(Cb, Cs)                                                                                                                                                | What artists use it for                                                            | 0.6 and 0.3 | 0.6 and 0.8                                              |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | ----------- | -------------------------------------------------------- |
| Normal         | `Cs`                                                                                                                                                     | Ordinary painting                                                                  | 0.3         | 0.8                                                      |
| **Darkening**  |                                                                                                                                                          |                                                                                    |             |                                                          |
| Multiply       | `Cb × Cs`                                                                                                                                                | Shadows, shading, lineart over color. White changes nothing; black gives black     | 0.18        | 0.48                                                     |
| Darken         | `min(Cb, Cs)`                                                                                                                                            | Keeping the darker of the two                                                      | 0.3         | 0.6                                                      |
| Color burn     | `1 − min(1, (1 − Cb) / Cs)`; 1 if `Cb` is 1; 0 if `Cs` is 0                                                                                              | Strong, saturated darkening                                                        | 0           | 0.5                                                      |
| **Lightening** |                                                                                                                                                          |                                                                                    |             |                                                          |
| Screen         | `Cb + Cs − Cb × Cs`                                                                                                                                      | Light, haze. Black changes nothing; white gives white                              | 0.72        | 0.92                                                     |
| Lighten        | `max(Cb, Cs)`                                                                                                                                            | Keeping the lighter of the two                                                     | 0.6         | 0.8                                                      |
| Color dodge    | `min(1, Cb / (1 − Cs))`; 0 if `Cb` is 0; 1 if `Cs` is 1                                                                                                  | Strong highlights, glows                                                           | 0.857       | 1                                                        |
| Add            | `min(1, Cb + Cs)`                                                                                                                                        | Glow, fire, light sources. Not in the W3C spec; called _Linear dodge_ in Photoshop | 0.9         | 1                                                        |
| **Contrast**   |                                                                                                                                                          |                                                                                    |             |                                                          |
| Overlay        | Hard light with `Cb` and `Cs` swapped                                                                                                                    | Contrast and color at once, keeping the backdrop's lights and darks                | 0.44        | 0.84                                                     |
| Soft light     | `Cb − (1 − 2Cs) × Cb × (1 − Cb)` if `Cs` ≤ 0.5; otherwise `Cb + (2Cs − 1) × (D(Cb) − Cb)`, where `D(x)` is `((16x − 12)x + 4)x` if `x` ≤ 0.25, else `√x` | A gentle overlay                                                                   | 0.504       | 0.705                                                    |
| Hard light     | Multiply by `2Cs` if `Cs` ≤ 0.5; otherwise screen with `2Cs − 1`                                                                                         | Strong contrast, driven by the layer                                               | 0.36        | 0.84                                                     |
| **Comparing**  |                                                                                                                                                          |                                                                                    |             |                                                          |
| Difference     | \`                                                                                                                                                       | Cb − Cs                                                                            | \`          | Checking two versions line up (identical areas go black) |
| Exclusion      | `Cb + Cs − 2 × Cb × Cs`                                                                                                                                  | A softer difference                                                                | 0.54        | 0.44                                                     |

A blend menu shows them in these groups, with a line between groups. Artists find modes by what they do (darken, lighten, contrast), not alphabetically.

### Modes that work on the color as a whole

The last four modes are **non-separable**: they mix properties of the whole color, so the three channels must be handled together. They use three measures, as the W3C spec defines them:

* **Luminosity** (written `Lum`): a simple weighted brightness, `0.3 × R + 0.59 × G + 0.11 × B`. Not a perceptual lightness like OKLCH's ([Color picker](../../painting-app-ui/colour-picker.md)); it is the measure these four modes are defined with, and using another one gives different results.
* **Saturation** (`Sat`): the largest channel minus the smallest. Grey has 0.
* **Hue**: what is left: which channels are high and which low, in what proportion.

And two helpers:

* `SetLum(C, l)` adds the same amount to all three channels so the luminosity becomes `l`, then, if a channel went below 0 or above 1, pulls the color towards grey (keeping `l`) until it fits.
* `SetSat(C, s)` keeps the order of the channels (the hue) and rescales them so the largest minus the smallest is `s`, with the smallest at 0.

In code, following the W3C specification (`C` is a color `[r, g, b]`, 0 to 1):

```
Lum(C)  = 0.3 × C.r + 0.59 × C.g + 0.11 × C.b

ClipColor(C):                       // bring C back inside 0..1, keeping its luminosity
    l = Lum(C); n = min(C.r, C.g, C.b); x = max(C.r, C.g, C.b)
    if n < 0: C = l + (C − l) × l / (l − n)          (each channel)
    if x > 1: C = l + (C − l) × (1 − l) / (x − l)    (each channel)
    return C

SetLum(C, l):  d = l − Lum(C); return ClipColor(C + d)    (d added to each channel)

Sat(C) = max(C.r, C.g, C.b) − min(C.r, C.g, C.b)

SetSat(C, s):                       // give C saturation s, keeping its hue
    sort the channels: lo, mid, hi (the smallest, middle and largest)
    if hi > lo: mid = (mid − lo) × s / (hi − lo); hi = s
    else:       mid = 0; hi = 0
    lo = 0
    return the channels in their original places
```

| Mode       | B(Cb, Cs)                              | Keeps from the backdrop | Takes from the layer | Used for                                                                          |
| ---------- | -------------------------------------- | ----------------------- | -------------------- | --------------------------------------------------------------------------------- |
| Hue        | `SetLum(SetSat(Cs, Sat(Cb)), Lum(Cb))` | Saturation, luminosity  | Hue                  | Changing hue without changing values                                              |
| Saturation | `SetLum(SetSat(Cb, Sat(Cs)), Lum(Cb))` | Hue, luminosity         | Saturation           | Desaturating or boosting areas                                                    |
| Color      | `SetLum(Cs, Lum(Cb))`                  | Luminosity              | Hue and saturation   | **Coloring a greyscale painting**: values from the painting, color from the layer |
| Luminosity | `SetLum(Cb, Lum(Cs))`                  | Hue, saturation         | Luminosity           | Painting values over color                                                        |

**A worked example** (check BM3). Backdrop `(0.2, 0.4, 0.6)`: `Lum` = 0.06 + 0.236 + 0.066 = 0.362, `Sat` = 0.4. Layer `(0.9, 0.1, 0.1)`: `Lum` = 0.34, `Sat` = 0.8.

* **Color:** the layer shifted to the backdrop's luminosity: add 0.362 − 0.34 = 0.022 to each channel: `(0.922, 0.122, 0.122)`.
* **Luminosity:** the backdrop shifted to the layer's: subtract 0.022: `(0.178, 0.378, 0.578)`.
* **Hue:** the layer's channels rescaled to the backdrop's saturation 0.4: `(0.4, 0, 0)`, whose luminosity is 0.12; add 0.242: `(0.642, 0.242, 0.242)`.
* **Saturation:** the backdrop rescaled to the layer's saturation 0.8: `(0, 0.4, 0.8)`, luminosity 0.324; add 0.038: `(0.038, 0.438, 0.838)`.

## sRGB and linear light

The numbers stored in an image are not amounts of light. They are **sRGB** values: **gamma-encoded**, which means stretched so that equal steps in the numbers look like roughly equal steps in brightness to the eye. That spends the 256 levels of 8 bits where the eye can tell them apart. The amount of light a value stands for is roughly the value raised to the power 2.2; the exact formula is in `reference-compositing/src/blend.js` (`toLinear` and `toSrgb`).

Light adds up in **linear** values, not in sRGB ones. So mixing colors as stored is not how light would mix:

![Red mixed into green across a strip: mixed in sRGB as stored, the middle is a dark brown; mixed in linear light, it is a bright yellow.](../../.gitbook/assets/srgb-and-linear.png)

* **In sRGB**, half red and half green is `(0.5, 0.5, 0)`: 128 in 8 bits, a dark olive.
* **In linear light**, it is half the light of each, which encoded back to sRGB is about `(0.74, 0.74, 0)`: 188, a bright yellow, which is what mixing red and green light gives (check BM4 confirms the engine does the first, and that the second would be 188).

**Painting apps blend in sRGB by default**, and so does this guide. The W3C formulas assume it, browsers do it, and artists' expectations come from apps that do it: the darkening of soft edges and multiply layers is part of how their paintings look. Blending in linear light is more physically right (soft brushes and blurs look more like real light, and color mixes do not go muddy), but changes how every mode looks, and needs more than 8 bits, because dark tones get very few levels in linear values. Krita and Photoshop can work in linear light with 16- or 32-bit documents; that is a later topic.

## Where 8 bits shows

Part 2 stores layers in 8 bits per channel, premultiplied, and so does this page. Two consequences:

* **Partly transparent color is coarse.** Premultiplied color at low alpha keeps few levels: at alpha 4 of 255, a channel can only be 0 to 4. Blending divides by alpha first, so a faint pixel's color is known only roughly, and a strong blend mode can make that visible.
* **Halves are not exact.** "50%" is stored as 128 of 255. In check GM2 on the next page, a value worked out by hand as 96 comes out as 95 for this reason. Checks that compare 8-bit results should allow for it, or work it out with 128/255.

Long chains of blend modes over dark gradients can show steps (**banding**). For a first painting app, 8 bits is a fair trade; 16-bit layers are a later decision.

## Checks

The [compositing reference](../reference-compositing/) implements this page. `node test.mjs` runs the checks; `node check-faults.mjs` puts known mistakes back and expects each to fail its check.

| Check | What it tests                                                                                                                                                          | Catches                                                                                               |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| BM1   | Every separable mode gives the table's values                                                                                                                          | A mistyped formula (screen without the product; color dodge dividing by the wrong thing)              |
| BM2   | On an empty backdrop every mode shows the layer's color; over a half-transparent backdrop the `(1 − αb)` term gives 0.24; opacity 0 changes nothing                    | Blending that ignores the backdrop's transparency                                                     |
| BM3   | Hue, saturation, color and luminosity give the worked values                                                                                                           | A luminosity that is a plain average; modes done channel by channel                                   |
| BM4   | 50% red over green gives 128, not 188                                                                                                                                  | Mixing in linear light by accident (or on purpose, without saying so)                                 |
| BM5   | Every pair of bytes: a layer of value v under a mask of o gives round(v × o / 255) for all 65,536 pairs, exact at 0 and 255; the check also shows (x × y) >> 8 failing | Quick byte multiplies that dim full strength (255 × 255 → 254), so paint fades a little on every pass |

## Things that go wrong

* **Multiply layers that go black on empty areas.** The `(1 − αb)` term is missing.
* **Blending premultiplied values.** Multiply on premultiplied color multiplies the alphas in too, and soft edges come out too dark. Divide by alpha first.
* **A different luminosity formula.** `Lum` must be the W3C's weighted sum for these modes to match other apps.
* **Overlay and hard light swapped.** They are the same formula with the arguments the other way round; check against the table.
* **A blend menu in alphabetical order.** Group by what the modes do.
