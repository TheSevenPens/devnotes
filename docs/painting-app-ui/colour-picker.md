---
description: Building a colour picker for a painting app - the layouts artists know, colour models and why HSV value is not brightness, keeping the hue at grey, working with a pen, foreground and background, recent colours and the eyedropper - with a tested reference.
---

# Colour picker

A painting app needs a way to choose colours that artists can use quickly, by pen, without thinking. Agents building painting apps tend to reach for the browser's own `<input type="color">`. It works, but its look and behaviour belong to the browser and differ between browsers, it usually opens a separate popup rather than staying in the panel, and it has none of the things artists rely on: a colour history, foreground and background colours, an eyedropper that works with the canvas. Painting apps build their own. This page covers what goes into one, with a [tested reference](colour-picker-reference/README.md).

## The layouts artists know

| App | Picker layouts |
| --- | --- |
| **Procreate** | *Disc* (a hue ring around a saturation disc, the default), *Classic* (a square and hue, saturation and brightness sliders), *Harmony*, *Value* (sliders, numbers and hex), *Palettes* ([Procreate](https://help.procreate.com/procreate/handbook/colors/colors-interface)) |
| **Krita** | The Advanced Color Selector, with triangle and wheel shapes in several colour models (HSV, HSL, HSI, HSY'), plus shade selectors ([Krita](https://docs.krita.org/en/reference_manual/dockers/advanced_color_selector.html)) |

The common core is the **classic** layout: a square for saturation and brightness, and a strip (or a ring around it) for hue. Saturation runs across the square, brightness up it; the hue strip picks which colour the square shows. It is easy to build, easy to learn, and what the reference implements. Add numbers and a hex field for exact values.

## Colour models, briefly

* **RGB** (red, green, blue, each 0 to 255 in 8-bit colour) is what is painted and stored.
* **HSV** (hue, saturation, value) is what the picker shows. Hue is the colour around the wheel (0° red, 120° green, 240° blue); saturation is how far from grey; value is how far from black.
* **HSV's value is not brightness to the eye.** Pure yellow and pure blue both have value 100%, but yellow looks far lighter. A **perceptual** model fixes that: in OKLCH (Björn Ottosson's Oklab, 2020) yellow's lightness is 96.8% and blue's 45.2% (check K9). Pickers built on perceptual models make steps that look even; HSV is still the usual starting point because it is simple and every artist knows it. A useful middle way is to show the perceptual lightness as a number next to an HSV picker, as the reference does.
* **sRGB** is the colour space a canvas uses by default. Wide-gamut displays can show colours outside it; using them means choosing a different canvas colour space, which is beyond this page.

## Keep the hue when the colour is grey

**The classic bug.** Greys (saturation 0) and black (value 0) have no hue. If the picker stores only RGB and works out HSV from it every time, then the moment the artist drags to grey, the hue is lost: dragging back out of grey jumps to red (hue 0) instead of the colour they had.

**The fix: the picker keeps HSV as its own state** and only reports RGB. When a colour comes from outside (the eyedropper, a recent colour, a typed hex value) and it is a grey, keep the current hue. Check K2 drags saturation to 0 and back, then picks a grey, and expects the hue unchanged; the fault test, which re-derives HSV from RGB, loses it.

## Working with a pen

The picker is a control, not the canvas, so it follows the control rules rather than the drawing rules:

* **Capture the pointer while dragging,** and **clamp** to the edges, so dragging past the edge of the square gives full saturation or value rather than nonsense, and lifting the pen outside ends the drag cleanly (check K4).
* **A pen, a mouse or a finger can all use it.** The drawing canvas ignores touch ([devnotes #71](https://github.com/TheSevenPens/devnotes/issues/71)); a control does not need to.
* **Never paint** while picking (K4).
* **Make the square square** and big enough for a pen: the reference's is about 210 CSS pixels.
* **Typing hex:** accept `#rgb` and `#rrggbb`, with or without `#`; reject anything else **without changing the colour**, so a half-typed value never paints with garbage (K3).

## Around the picker

* **Foreground and background colours,** shown as two overlapping swatches, with a swap (X in many apps, and in the reference). Procreate shows primary and secondary colours side by side. Swapping must exchange them exactly (K7).
* **Recent colours.** Procreate keeps the last ten used ([Procreate](https://help.procreate.com/procreate/handbook/colors/colors-interface)); Krita's history "remember[s] which colors you've drawn on canvas with" ([Krita](https://docs.krita.org/en/reference_manual/dockers/advanced_color_selector.html)). The important detail is in Krita's wording: a colour joins the history **when it is used to paint**, not every time the picker moves. Otherwise one drag across the square fills the history with colours nobody used. Newest first, no duplicates (using a colour again moves it to the front), a fixed limit (8 in the reference). Checks K5 and K6.
* **The eyedropper:** Alt + pen contact (or click) picks the colour under the pen and paints nothing (K8). In a painting app, read the colour from the document's own layer data, composited, not from the screen canvas ([Tools](../build-a-pen-web-app/painter/4-brushes-and-tools.md#tools)); the reference reads its one canvas because, in that small page, the canvas is the document.
* **What is painted is what was shown.** A single dab's centre must be exactly the picked colour (K6). One thing found while building the reference: where many anti-aliased canvas circles overlap, as in a stroke drawn with canvas 2D arcs, the colour came out 1/255 off in one channel at some display scales. A painting app that composites its own pixels ([Part 1](../build-a-pen-web-app/1-surface.md)) avoids that.

## Checks

| Check | What it tests |
| --- | --- |
| K1 | 5,832 colours survive RGB → HSV → RGB exactly |
| K2 | The hue is kept through grey: saturation to 0 and back, and picking a grey |
| K3 | Hex: `#rgb` and `#rrggbb` accepted; half-typed values rejected without changing the colour |
| K4 | Dragging in the square: saturation across, value up, clamped past the edges, nothing painted; the square is square |
| K5 | Recent colours: newest first, no duplicates, at most 8 |
| K6 | A colour joins recent colours when a stroke uses it, not while the picker moves; a dab is exactly the colour shown |
| K7 | Swap exchanges foreground and background exactly, and back |
| K8 | Alt + pen contact picks the exact colour under the pen and paints nothing |
| K9 | HSV value is not lightness: OKLCH puts yellow far above blue |

All pass at display scales 1, 1.25, 1.5, 2, 2.25 and 3 in headless Chromium, and each of 8 known mistakes put back fails its check (`check-faults.mjs`). Not yet used with a real pen.
