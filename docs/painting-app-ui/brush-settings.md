---
description: How painting apps lay out a brush's many settings without overwhelming the artist - categories, a preview that is always visible, and a dynamics editor that ties pen inputs to settings - with what Krita, Clip Studio Paint and Procreate show.
---

# Brush settings

A brush in a full painting app has dozens of settings: size and opacity, spacing, the tip, texture, smudging, the stabiliser, and for each of several, which pen inputs drive it and through what curve ([Brush dynamics, tips and textures](../build-a-pen-web-app/painter-depth/9-dynamics-tips-and-textures.md)). Shown all at once, they are a wall of sliders. This page is about how apps organise them, so an app built from the guide does not have to invent that.

The descriptions of other apps below are from their recent versions and are simplified; open the apps to see the detail.

## What apps do

| App | Where the settings are | How dynamics are set |
| --- | --- | --- |
| **Procreate** | *Brush Studio*: a list of categories down one side (stroke path, stabilisation, taper, shape, grain, rendering, wet mixing, colour dynamics, dynamics, pencil, properties and others), the chosen category's settings in the middle, and a drawing pad to try the brush beside them | In a few categories (dynamics, pencil): a slider per setting for how much pressure or tilt changes it, with a pressure curve set once for the whole app |
| **Krita** | The brush editor: the brush engine at the top, a list of options down one side (tip, size, opacity, spacing, rotation, scatter, texture and many more, each with a tick box), the chosen option in the middle, and a scratchpad to test strokes | Each option has its own list of inputs (Krita calls them *sensors*: pressure, tilt, speed, rotation, fade, random and others), each with a tick box and its own curve, and a way to combine them |
| **Clip Studio Paint** | The *sub tool detail* window: categories down one side, settings to the right, a stroke preview at the top. The most used settings also sit in a smaller tool property panel | A small button beside a setting opens a pop-up: tick pressure, tilt, speed or random, and edit the pressure curve there |

## What to take from them

* **Two levels.** Size, opacity and the brush itself in a small panel always on screen; everything else in a full editor opened on demand. 2B's spec already does this (the brush panel, and *Brush settings…*).
* **Categories down one side**, the chosen one's settings beside them. Show a category only if it applies to the brush: grain for the pencil, wet mixing for a blender.
* **A preview that is always visible** while editing, drawn with the real engine ([The brush preview](../build-a-pen-web-app/painter/4-brushes-and-tools.md#the-brush-preview)), and somewhere to try strokes with the pen without touching the picture.
* **Dynamics next to the setting they change.** Beside each setting that an input can drive, a small control that shows whether something drives it; open it to choose inputs and edit each one's curve. Artists look for "make opacity follow pressure" under opacity, not in a separate dynamics page.
* **One curve editor for everything**: the same square editor from [Pressure curves](../processing-pen-data/pressure-curves/editing-a-curve.md), used for the global pressure curve and for each pairing.
* **Reset per setting and per brush**, because experimenting is the point.

## A layout for the guide's app

```
┌ ROUND PEN: SETTINGS ─────────────────────────────── ✕ ┐
│ ┌─────────────────────────────────────────────────┐  │
│ │ preview: a recorded stroke, light to heavy        │  │
│ └─────────────────────────────────────────────────┘  │
│ ┌──────────────┐  Size      [=====•----] 24   [◐]    │  ← [◐] lit: an input drives it
│ │▸ Shape        │  Opacity   [=========•] 100% [◐]    │
│ │  Tip          │  Flow      [=========•] 100% [ ]    │
│ │  Texture      │  Spacing   [==•-------] 10%         │
│ │  Stroke       │                                     │
│ │  Smudge       │  ┌ Size is driven by ────────────┐  │
│ │  Stabiliser   │  │ ☑ Pressure   [curve editor]   │  │
│ │  Symmetry     │  │ ☐ Tilt amount                 │  │
│ └──────────────┘  │ ☐ Speed       ☐ Random         │  │
│                   └───────────────────────────────┘  │
└──────────────────────────────────────────────────────┘
```

This is one way, not the only one. Whatever the layout, the checks are the same as on page 9: the setting changes by the curve, for the input chosen, and the preview shows it.
