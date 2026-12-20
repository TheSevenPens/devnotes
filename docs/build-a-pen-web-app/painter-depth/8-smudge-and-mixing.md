---
description: >-
  Part 3, page 8. Brushes that move paint - how a smudge brush picks up, carries
  and puts down color, its two settings, what it samples, why it mixes
  premultiplied values, and why it cannot use Part 2's
---

# 8. Smudge and mixing

> **Read alongside this page:** [2. Layers, eraser and undo](../painter/2-layers-and-undo.md) from Part 2 (the stroke mask, tiles and undo this page departs from), [3. Pressure and smoothing](../painter/3-pressure-and-smoothing.md) (pressure drives the smudge's strength), and [5. Blend modes and color](5-blend-modes-and-colour.md) (sRGB and premultiplied color).

Every brush so far adds paint or removes it. Painters also **move** it: blend two colors where they meet, drag the edge of a stroke, soften a shadow into the light. In a painting app that is a **smudge** brush, and its cousin the **blender**, which moves paint and adds a little of its own color, like a wet brush. This page explains how they work and what makes them different to build.

## What a smudge brush does

A smudge brush carries a small patch of paint, the size of one dab. At each dab, as it moves along the stroke:

1. **It looks at what is under the dab**, before changing anything. Call this `fresh`.
2. **It puts the paint it carries down**, mixed with what is already there.
3. **It picks up** from `fresh`, mixed with what it was carrying.

So paint picked up at one place is put down a little further on, picked up again, and so on: color is dragged along the stroke.

**The order matters.** It is tempting to pick up "what is under the dab now", after step 2, but by then the layer already holds the paint just put down. At full strength that is all carried paint, so the brush keeps carrying it however short its length is: length stops doing anything. Picking up from `fresh`, read before the dab, keeps the two settings independent. The Gemini build for [devnotes #95](https://github.com/TheSevenPens/devnotes/issues/95) found this, and this guide's own reference had it wrong too (check SM2 now catches it).

![Red and blue side by side, smudged from left to right across the boundary: with a short smudge length the red fades out quickly; with a long one it is dragged far into the blue; a blender adds yellow as it goes.](../../.gitbook/assets/smudge.png)

## Its two settings

Every painting app's smudge brush has some form of these two:

| Setting                                                                 | What it means                                                                                                                                                           | In the formula                                            |
| ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| **Strength**                                                            | How much of the carried paint goes down at each dab. Usually driven by pressure: a light touch barely moves paint, a firm one drags it                                  | `layer = layer + (carried − layer) × strength × coverage` |
| **Length** (Krita: _smudge length_; Clip Studio Paint: _color stretch_) | How much of the carried paint the brush keeps from one dab to the next, instead of picking up fresh. Short: the color fades out quickly. Long: it is dragged a long way | `carried = fresh + (carried − fresh) × length`            |

_Coverage_ is the dab's shape: 1 inside, falling to 0 at its soft edge, as for any dab. The picture above shows the same strokes at length 0.3 and 0.9. Check SM2 drags at half strength and measures the red 4, 8 and 12 pixels into the blue: 103, 10 and 0 at length 0.3; 238, 221 and 180 at length 0.9. At length 0 and full strength, the brush only pushes paint about a dab's width: 254, 0 and 0.

These numbers depend on the dab: SM2 uses a hard round dab of radius 3, moved one pixel per dab. A soft dab, or wider spacing, carries paint differently; when comparing with your own brush, use the same dab or expect different numbers.

**At strength 0 a smudge brush changes nothing**, and at any strength it only mixes the colors that are there: smudging red into blue gives colors on the way between red and blue, never green (check SM1). A smudge that invents colors has a mistake in its mixing.

**A blender** is a smudge brush that, when it picks up, also mixes in some of the brush color, opaque. With a little, it tints what it drags; with a lot, it becomes a wet paint brush that blends as it paints (check SM5).

## Smearing and dulling: what the brush carries

The brush above carries a **patch**: a copy of the pixels under the dab, which keeps their detail. Streaks, edges and texture travel along the stroke. That is one of two models, and Krita offers both (`KisSmudgeLengthOptionData`):

* **Smearing** carries the picture itself. Krita's version keeps no separate buffer: each dab copies the area under the _previous_ dab to the new position, at smudge length × opacity, with subpixel positioning turned off so the copy lines up. Moko's smudge works the same way on the GPU: each dab samples the patch the previous dab left, at the previous position, with a few taps spread along the direction of travel (its `sweep`), so a fast stroke smears instead of jumping. The reference's patch is this model, with the patch kept as a buffer. Concept Brute keeps a 64 × 64 carried patch too, with separate rates for picking paint up and laying it down, and an option to mix by a pigment model rather than RGB ([Concept Brute](../misc/concept-brute.md#paint-that-moves)).
* **Dulling** carries **one color**: the average of what is under the dab, weighted by the dab's coverage, put down flat. Edges blur into that average instead of being dragged, and detail is lost at once. It looks like oils pushed with a brush, and it is far cheaper: one color to carry and mix instead of a dab-sized patch.

The reference has both (`mode: 'smear'`, the default, or `'dulling'`); strength, length, sampling and the blender work the same in each. SM6 checks that a dulling dab across a red and blue edge puts down one flat purple, while a smear dab keeps the red and the blue apart.

## Why it cannot use the stroke mask

Part 2's brushes write **coverage** into a separate stroke mask, and the stroke is put into the layer only when the pen lifts. That works because a normal dab does not depend on the dabs before it: the end result is the stroke's coverage, painted once.

A smudge dab does depend on the ones before it: it picks up what the earlier dabs left. So a smudge brush works on **the layer's pixels directly**, dab by dab, as the stroke goes. Two consequences:

* **Undo** must save the tiles the stroke will touch **before** it changes them, at the first dab that reaches each tile, not at the end. (Part 2's undo saved tiles before committing; here the "commit" is every dab.)
* **The live stroke is the committed stroke.** There is nothing to composite at the end, so the "what you see is what you get" rule holds by itself.

## Mix premultiplied values

Mix colors as they are stored: premultiplied, all four channels together. Then:

* **Smudging into a transparent area** drags color and alpha together: red thins out to transparent, staying red (check SM3).
* Mixing **straight** colors instead (color divided by alpha) goes wrong at transparent pixels: they have no color, usually stored as black, and black creeps into the edge of every smudge. Mixing only the color channels and leaving alpha alone is wrong the other way: color appears where the layer is transparent.

Mixing in sRGB or in linear light matters here as much as for blend modes ([page 5](5-blend-modes-and-colour.md#srgb-and-linear-light)): red and green smudged together in sRGB go through a dark brown. This guide mixes in sRGB, as stored, like most apps' defaults.

## What it samples

* **The current layer** (the default here): the brush picks up only from the layer being painted. Smudging on an empty layer above a painting does nothing.
* **All visible layers**: it picks up from the picture as seen, and puts the result on the current layer only. Artists use this to blend a painting on a new layer, so the blending can be undone or erased separately (check SM4).

"All visible layers" needs the composite under the dab. Read it from the compositing engine's picture ([page 6](6-groups-clipping-and-masks.md)), not from the screen canvas: the screen is resampled by the view and reading a canvas back is slow ([Performance](../performance.md#traps)). Artists also ask for brushes that move paint **on several layers at once**; that is a later topic.

## Speed

A smudge dab reads and writes every pixel it covers, and picks up a patch the size of the dab: at 300 pixels that is 90,000 pixels read and written per dab, many times a frame. All of [Big brushes](../performance.md#big-brushes-the-worst-case-is-the-largest-size) applies: visit only the pixels inside the dab, keep the carried patch as a typed array reused between dabs, and measure PF8 with the smudge brush at its largest size.

## Checks

From the [brushes reference](../reference-brushes/):

| Check | What it tests                                                                                                                                   | Catches                                                              |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| SM1   | Strength 0 changes nothing; red smudged into blue gives only colors between them                                                                | Strength ignored; mixing that invents colors                         |
| SM2   | Color moves in the stroke's direction, further with a longer length, and only a dab's width at length 0 whatever the strength                   | Nothing carried from dab to dab; picking up after putting paint down |
| SM3   | Red smudged into transparency thins out, staying pure red                                                                                       | Color moved without its alpha, or mixed as straight color            |
| SM4   | Sampling the current layer picks up nothing from below; sampling all layers does, and paints on the current layer only                          | The sampling choice ignored                                          |
| SM5   | A blender mixes its color in, more further along                                                                                                | The blender's color never mixed                                      |
| SM6   | Dulling: one dab across a red and blue edge puts down one flat color, the average under it (128, 0, 128); smearing keeps the red and blue apart | Dulling carrying the patch after all                                 |

## Things that go wrong

* **A smudge built on the stroke mask.** It cannot see what its own earlier dabs did, so it drags nothing.
* **Picking up after putting down.** Length stops working at high strength.
* **Dark fringes when smudging into transparency.** Straight color is being mixed; mix premultiplied.
* **Undo that saves after the stroke.** The tiles have already changed; save them at the first dab that reaches them.
* **Sampling the screen.** Slow, and resampled by the view; sample the document.
