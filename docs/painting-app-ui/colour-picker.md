---
description: >-
  Building a color picker for a painting app - the layouts artists know, color
  models and why HSV value is not brightness, keeping the hue at grey, working
  with a pen, foreground and background, favorit
---

# Color picker

A painting app needs a way to choose colors that artists can use quickly, by pen, without thinking. Agents building painting apps tend to reach for the browser's own `<input type="color">`. It works, but its look and behaviour belong to the browser and differ between browsers, it usually opens a separate popup rather than staying in the panel, and it has none of the things artists rely on: favorite colors, foreground and background colors, an eyedropper that works with the canvas. Painting apps build their own. This page covers what goes into one, with a [tested reference](colour-picker-reference/).

## The layouts artists know

| App                   | Picker layouts                                                                                                                                                                                                                                                             |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Procreate**         | _Disc_ (a hue ring around a saturation disc, the default), _Classic_ (a square and hue, saturation and brightness sliders), _Harmony_, _Value_ (sliders, numbers and hex), _Palettes_ ([Procreate](https://help.procreate.com/procreate/handbook/colors/colors-interface)) |
| **Krita**             | The Advanced Color Selector, with triangle and wheel shapes in several color models (HSV, HSL, HSI, HSY'), plus shade selectors ([Krita](https://docs.krita.org/en/reference_manual/dockers/advanced_color_selector.html))                                                 |
| **Clip Studio Paint** | The Color Wheel: a hue ring with a saturation and brightness triangle inside it                                                                                                                                                                                            |

Two layouts cover most of what artists know:

* **Classic:** a square for saturation and brightness, and a strip for hue. Saturation runs across the square, brightness up it.
* **Ring and triangle:** hue round a ring; inside it, a triangle whose corners are the pure hue, white and black. It takes less room than a square and a strip side by side, and is what artists coming from Clip Studio Paint expect.

**The guide's app uses the ring and triangle**, laid out as Clip Studio Paint does (Seven's choice, December 2026, after the stage 5 UI session in devnotes #105), and so does the reference. Add numbers and a hex field for exact values.

![The reference's hue ring and triangle, with three favorites filled.](../.gitbook/assets/color-wheel-and-favorites.png)

### The ring and triangle, exactly

* **The ring:** hue goes round it clockwise, with red at 10 o'clock, yellow at 12 and blue at 6. On screen, where y points down, the angle of hue _h_ is _h_ − 150°, measured from 3 o'clock.
* **The triangle does not turn** with the hue: its right corner is the pure hue (saturation 1, value 1), its top-left corner white (saturation 0, value 1), its bottom-left corner black (value 0). A triangle that turns is another valid design, but then the point under a resting pen moves whenever the hue changes.
* **From saturation&#x20;**_**s**_**&#x20;and value&#x20;**_**v**_**&#x20;to a point:** with _C_, _W_ and _K_ the three corners, the point is _v·s_·_C_ + _v_·(1 − _s_)·_W_ + (1 − _v_)·_K_. Going back, work out the point's barycentric weights (one for each corner, adding up to 1): _v_ is the sum of the hue's and white's weights, and _s_ is the hue's weight divided by _v_. At black (_v_ = 0) any saturation gives the same color; keep the one there was.
* **Size:** the reference's wheel is 228 CSS pixels across, which keeps the triangle big enough for a pen.

## Color models, briefly

* **RGB** (red, green, blue, each 0 to 255 in 8-bit color) is what is painted and stored.
* **HSV** (hue, saturation, value) is what the picker shows. Hue is the color around the wheel (0° red, 120° green, 240° blue); saturation is how far from grey; value is how far from black.
* **HSV's value is not brightness to the eye.** Pure yellow and pure blue both have value 100%, but yellow looks far lighter. A **perceptual** model fixes that: in OKLCH (Björn Ottosson's Oklab, 2020) yellow's lightness is 96.8% and blue's 45.2% (check K9). Pickers built on perceptual models make steps that look even; HSV is still the usual starting point because it is simple and every artist knows it. A useful middle way is to show the perceptual lightness as a number next to an HSV picker, as the reference does.
* **sRGB** is the color space a canvas uses by default. Wide-gamut displays can show colors outside it; using them means choosing a different canvas color space, which is beyond this page.

## Keep the hue when the color is grey

**The classic bug.** Greys (saturation 0) and black (value 0) have no hue. If the picker stores only RGB and works out HSV from it every time, then the moment the artist drags to grey, the hue is lost: dragging back out of grey jumps to red (hue 0) instead of the color they had.

**The fix: the picker keeps HSV as its own state** and only reports RGB. When a color comes from outside (the eyedropper, a favorite, a typed hex value) and it is a grey, keep the current hue. Check K2 drags saturation to 0 and back, then picks a grey, and expects the hue unchanged; the fault test, which re-derives HSV from RGB, loses it.

## Working with a pen

The picker is a control, not the canvas, so it follows the control rules rather than the drawing rules:

* **Capture the pointer while dragging,** and **clamp** to the edges: dragging past the triangle's edge gives the nearest point on it rather than nonsense, and lifting the pen outside ends the drag cleanly (check K4).
* **Where the pen lands decides the whole drag.** Landing on the ring changes only the hue until the pen lifts, even if the pen strays over the triangle; landing in the triangle changes only saturation and value, even far outside the wheel (K4). Deciding again at every move makes a quick hue drag that cuts across the middle suddenly change the saturation.
* **A pen, a mouse or a finger can all use it.** The drawing canvas ignores touch ([devnotes #71](https://github.com/TheSevenPens/devnotes/issues/71)); a control does not need to.
* **Never paint** while picking (K4).
* **Make the wheel round** (a square canvas) and big enough for a pen.
* **Typing hex:** accept `#rgb` and `#rrggbb`, with or without `#`; reject anything else **without changing the color**, so a half-typed value never paints with garbage (K3).

## Around the picker

* **Foreground and background colors,** shown as two overlapping swatches, with a swap (X in many apps, and in the reference). Procreate shows primary and secondary colors side by side. Swapping must exchange them exactly (K7).
*   **Favorites.** A row of slots (8 in the guide's app) that the artist fills: a tap on an empty slot saves the current color there, a tap on a filled one picks it, dragging one slot onto another swaps them, and a menu (right-click: the pen's barrel button, or press and hold under Windows Ink) replaces or clears a slot. **Painting never changes them:** they are the artist's palette, not a history. They are a preference, kept between sessions; a damaged record gives empty slots, not an error. Checks K5 and K6.

    Earlier versions of the guide asked instead for _recent colors_, filled automatically with each color used for a stroke, as Procreate and Krita's history do. Seven replaced them with favorites in the stage 5 UI session. A row that the artist arranges stays where the artist put it; a history row moves under the pen after every stroke.
* **The eyedropper:** Alt + pen contact (or click) picks the color under the pen and paints nothing (K8). In a painting app, read the color from the document's own layer data, composited, not from the screen canvas ([Tools](../build-a-pen-web-app/painter/4-brushes-and-tools.md#tools)); the reference reads its one canvas because, in that small page, the canvas is the document.
* **What is painted is what was shown.** A single dab's centre must be exactly the picked color (K6). One thing found while building the reference: where many anti-aliased canvas circles overlap, as in a stroke drawn with canvas 2D arcs, the color came out 1/255 off in one channel at some display scales. A painting app that composites its own pixels ([Part 1](../build-a-pen-web-app/1-surface.md)) avoids that.

## Checks

| Check | What it tests                                                                                                                                                                                                                                              |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| K1    | 5,832 colors survive RGB → HSV → RGB exactly                                                                                                                                                                                                               |
| K2    | The hue is kept through grey: saturation to 0 and back, and picking a grey                                                                                                                                                                                 |
| K3    | Hex: `#rgb` and `#rrggbb` accepted; half-typed values rejected without changing the color                                                                                                                                                                  |
| K4    | The wheel: on the ring, hue only (red at 10 o'clock, yellow at 12, blue at 6); white, the pure hue and black at the triangle's corners; clamped past its edges; the zone where the pen lands holds for the whole drag; nothing painted; the wheel is round |
| K5    | Favorites: a tap saves to an empty slot and picks from a filled one; dragging swaps; the menu clears; kept between sessions; a damaged record gives empty slots                                                                                            |
| K6    | Painting and moving the picker never change the favorites; a dab is exactly the color shown                                                                                                                                                                |
| K7    | Swap exchanges foreground and background exactly, and back                                                                                                                                                                                                 |
| K8    | Alt + pen contact picks the exact color under the pen and paints nothing                                                                                                                                                                                   |
| K9    | HSV value is not lightness: OKLCH puts yellow far above blue                                                                                                                                                                                               |

All pass at display scales 1, 1.25, 1.5, 2, 2.25 and 3 in headless Chromium, and each of 8 known mistakes put back fails its check (`check-faults.mjs`). Not yet used with a real pen.
