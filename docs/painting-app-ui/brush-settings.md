---
description: >-
  How painting apps lay out a brush's many settings without overwhelming the
  artist - categories, a preview that is always visible, a dynamics editor that
  ties pen inputs to settings, and settings the a
---

# Brush settings

A brush in a full painting app has dozens of settings: size and opacity, spacing, the tip, texture, smudging, the stabiliser, and for each of several, which pen inputs drive it and through what curve ([Brush dynamics, tips and textures](../build-a-pen-web-app/painter-depth/9-dynamics-tips-and-textures.md)). Shown all at once, they are a wall of sliders. This page is about how apps organise them, so an app built from the guide does not have to invent that.

The descriptions of other apps below are from their recent versions and are simplified; open the apps to see the detail.

## What apps do

| App                   | Where the settings are                                                                                                                                                                                                                                                             | How dynamics are set                                                                                                                                                                             |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Procreate**         | _Brush Studio_: a list of categories down one side (stroke path, stabilisation, taper, shape, grain, rendering, wet mixing, color dynamics, dynamics, pencil, properties and others), the chosen category's settings in the middle, and a drawing pad to try the brush beside them | In a few categories (dynamics, pencil): a slider per setting for how much pressure or tilt changes it, with a pressure curve set once for the whole app                                          |
| **Krita**             | The brush editor: the brush engine at the top, a list of options down one side (tip, size, opacity, spacing, rotation, scatter, texture and many more, each with a tick box), the chosen option in the middle, and a scratchpad to test strokes                                    | Each option has its own list of inputs (Krita calls them _sensors_: pressure, tilt, speed, rotation, fade, random and others), each with a tick box and its own curve, and a way to combine them |
| **Clip Studio Paint** | The _sub tool detail_ window: categories down one side, settings to the right, a stroke preview at the top. The most used settings also sit in a smaller tool property panel                                                                                                       | A small button beside a setting opens a pop-up: tick pressure, tilt, speed or random, and edit the pressure curve there                                                                          |

## What to take from them

* **Two levels.** Size, opacity and the brush itself in a small panel always on screen; everything else in a full editor opened on demand. 2B's spec already does this (the brush panel, and _Brush settings…_).
* **Categories down one side**, the chosen one's settings beside them. Show a category only if it applies to the brush: grain for the pencil, wet mixing for a blender.
* **A preview that is always visible** while editing, drawn with the real engine ([The brush preview](../build-a-pen-web-app/painter/4-brushes-and-tools.md#the-brush-preview)), and somewhere to try strokes with the pen without touching the picture.
* **The artist chooses what is in the small panel.** In Clip Studio Paint, each setting in the sub tool detail window has an eye; turning it on shows that setting in the tool property panel too. It is a light way to customise the interface: no layout editor, just "I want this one close at hand". The guide's app does the same (below).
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

## Promoting settings to the brush panel

The guide's app follows Clip Studio Paint here (Seven's choice in the stage 5 UI session, devnotes #105: "a lightweight way for the user to customize the UI").

* **Every setting in&#x20;**_**Brush settings…**_**&#x20;has an eye** beside it. Turning it on puts a copy of that control in the **Brush options** panel, under the brush buttons; turning it off removes it. Both copies change the same setting, so they always agree.
* **Per brush, and kept.** Each brush has its own set: the airbrush might show _Spray while held still_, the pencil only size. The sets are a preference, saved between sessions, and a damaged or unknown record falls back to the defaults.
* **Defaults:** size and opacity for every brush, and _Spray while held still_ for the airbrush. So an app that never touches the eyes looks like the two-level layout above.
* **Open the full editor from the panel's header** (a _Settings…_ link beside the _Brush options_ title), so it costs no row of its own.
* **Any kind of control can be promoted:** sliders, tick boxes, choices and button rows (a tip, a texture). Settings shared by every brush, such as the stabiliser and symmetry, can be promoted too; the promotion itself is still per brush.

```
▾ BRUSH OPTIONS                         Settings…
 [round][air][pencil][eraser][smudge][blender]   ← brushes, as icons
 [paint|erase]                      ← paint or erase with this tip
 Size      [===•------]  16          ← promoted (eye on)
 Opacity   [=========•] 100          ← promoted (eye on)
```
