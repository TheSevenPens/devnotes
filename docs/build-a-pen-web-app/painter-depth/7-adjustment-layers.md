---
description: >-
  Part 3, page 7. Adjustment layers - invert, hue/saturation/lightness and
  levels - which change the picture below them without touching any pixels,
  where they apply in a tree, and what they cost while
---

# 7. Adjustment layers

> **Read alongside this page:** [6. Groups, clipping and masks](6-groups-clipping-and-masks.md), for the list of operations an adjustment is one step of, and [Layer management](../../painting-app-ui/layer-management.md#adjustment-layers) for how adjustments behave in the panel.

An **adjustment layer** has no pixels. It changes the picture **below** it: shifts its hues, darkens it, raises its contrast. Moving it up or down the stack changes what it affects; hiding it gives back the picture exactly, because nothing below was changed. Artists use them to try color changes on a finished painting without committing to them.

## Three adjustments

A painting app usually has many; these three cover the common ideas, and the rest are built the same way. Each works on the color as it looks (divided by alpha, as blend modes do), and keeps alpha.

| Adjustment                       | Settings                                                 | What it does                                                                                                                                                                  |
| -------------------------------- | -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Invert**                       | None                                                     | Each channel `c` becomes `1 − c`                                                                                                                                              |
| **Hue / saturation / lightness** | Hue shift in degrees; saturation and lightness, −1 to 1  | Convert to HSL; add the shift to the hue; multiply saturation by `1 + saturation`; move lightness towards white (positive) or black (negative) by that fraction; convert back |
| **Levels**                       | In black, in white, gamma, out black, out white (0 to 1) | Stretch the range from _in black_ to _in white_ to fill 0 to 1, apply the gamma (`t^(1/gamma)`: above 1 lightens the middle tones), then fit into _out black_ to _out white_  |

Worked values (check AJ1): invert turns `(0.2, 0.4, 0.6)` into `(0.8, 0.6, 0.4)`. Levels with in black 0.2 and in white 0.8 turn 0.2, 0.5 and 0.8 into 0, 0.5 and 1; with gamma 2, 0.5 becomes `0.5^0.5` = 0.707. A hue shift of 120° turns red into green; saturation −1 turns red into grey 0.5; lightness +0.5 turns dark red `(0.5, 0, 0)` into `(1, 0.25, 0.25)`.

HSL here is the simple model used by most adjustment dialogs, not a perceptual one: a hue shift keeps HSL lightness, which is not how light or dark a color looks (yellow and blue at the same HSL lightness look very different). The [Color picker](../../painting-app-ui/colour-picker.md) page explains the difference.

## Strength: opacity and mask

An adjustment has an opacity and can have a mask (page 6). Together they set its **strength** at each pixel: the result is the unchanged color mixed with the adjusted one by that strength. At strength 0 the picture is exactly as without the adjustment, which is why hiding one, or setting it to 0%, restores the picture to the last bit (check AJ2). A mask painted black where the adjustment should not apply limits it to part of the picture; at 128, it applies half (check AJ3).

## What "below" means

An adjustment changes the picture composited so far, at its place in the tree:

* **At the top level**, that is everything below it, **including the paper**. An invert adjustment at the top of a document turns white paper black.
* **Inside an isolated group**, it is only what is below it in that group: the group's own picture, which starts transparent. The paper and the layers outside the group are not touched until the group is put on them (check AJ2: an invert in a group turns its red layer cyan and leaves the white paper white).
* **Inside a pass-through group**, it is everything below it, as at the top level; the group's opacity and mask scale its strength.

In the list of operations from page 6, an adjustment is one `adjust` operation: change the top picture of the stack, pixel by pixel, over the area being drawn.

## What adjustments cost

An adjustment above the layer being painted runs **every frame** of a stroke, over the whole area the brush touched, because it changes what is below it, which is changing. The cache from page 6 does not help with layers above. A hue/saturation adjustment converts every pixel to HSL and back: cheap for one pixel, noticeable for a 300-pixel brush at 60 frames a second. Measure it (the guide's PF8 run, with an adjustment at the top of the stack), and keep adjustment code free of per-pixel work that could be done once (see [Big brushes](../performance.md#big-brushes-the-worst-case-is-the-largest-size)). Levels, for example, can be a 256-entry table per channel, computed when its settings change.

An adjustment **below** the painted layer costs nothing per frame: it is inside the cache.

## Checks

From the [compositing reference](../reference-compositing/):

| Check | What it tests                                                                                                                                    | Catches                                                           |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------- |
| AJ1   | Invert, levels and hue/saturation/lightness give the worked values                                                                               | Mistakes in the color maths (a hue shift turning the wrong way)   |
| AJ2   | An adjustment changes only what is below it; hidden or at 0 the picture is exactly as without it; in an isolated group it leaves the paper alone | An adjustment applied to the whole picture, or to layers above it |
| AJ3   | A mask of 255 applies the adjustment fully, 128 half                                                                                             | An adjustment's mask ignored                                      |

## Things that go wrong

* **Applying an adjustment to the layers.** Then it cannot be hidden or changed later: it has become a filter.
* **Adjusting the whole picture from inside a group.** In an isolated group, "below" stops at the group.
* **Adjusting premultiplied values.** Invert on premultiplied color gives the wrong color for every partly transparent pixel. Divide by alpha first.
* **Ignoring the cost above the painted layer.** Fine with one adjustment and a small brush; measure with the largest brush.
