---
description: Notes on the parts of a painting app around the pen - moving around the picture, managing layers, choosing colors - each grounded in tested code.
---

# Painting app UI

The [pen web app guide](../build-a-pen-web-app/README.md) builds the core of a painting app: pen input, a sharp canvas, brushes, layers, undo. A real painting app also needs the controls around it, and artists bring strong expectations from the apps they already use. These pages describe what those controls do and how they behave, so that an app (or an AI agent building one) does not have to invent them.

| Page | What it covers | Tested by |
| --- | --- | --- |
| [View management](view-management.md) | Zoom steps through 100%, fit and 1:1, rotation steps and reset, mirroring, keeping the picture put, showing the view's state | The [painter reference](../build-a-pen-web-app/reference-painter/README.md), checks V10–V13 |
| [Layer management](layer-management.md) | Identity, visibility, locks, alpha lock, opacity, blend modes, the paper, adjustment layers, groups, the panel | A [layer stack model](layer-stack-reference/README.md), checks LM1–LM11 |
| [The app shell](app-shell.md) | The window's layout, built once and filled in stage by stage: menu bar, tab strip, a left dock for tools and color, the canvas, a right dock for layers, status bar with the view controls; icon buttons; light and dark themes; the shortcut registry; the brush and eraser keys (tap or hold); rules that keep the canvas still | The shell and shortcut checks in the [stage specs](../build-a-pen-web-app/specs/README.md) |
| [The shell spec](shell-spec/README.md) | The shell exactly: every region's size, every menu and command with its key, every panel's contents, the surfaces, the themes' colors, and the [contract](shell-spec/contract.md) between a ready-made shell and the app behind it | The [web shell](../build-a-pen-web-app/reference-shell/README.md) and the [Avalonia shell](../build-a-pen-windows-app/reference-shell/README.md), checks C1–C15 |
| [Brush settings](brush-settings.md) | Laying out many brush settings: two levels, categories, a preview always visible, dynamics beside the setting they drive; what Krita, Clip Studio Paint and Procreate do | The checks on [Brush dynamics](../build-a-pen-web-app/painter-depth/9-dynamics-tips-and-textures.md#checks) |
| [Selection and transform tools](selection-and-transform-tools.md) | Selection tools and their options, mode buttons for pen users, marching ants, the transform box, the cut-off warning, the fill bucket's options | The checks on [Selections](../build-a-pen-web-app/painter-depth/11-selections.md#checks), [Transforms](../build-a-pen-web-app/painter-depth/12-transforms.md#checks) and [Fill](../build-a-pen-web-app/painter-depth/13-fill.md#checks) |
| [Color picker](colour-picker.md) | Layouts artists know, color models, keeping the hue at grey, working with a pen, the hue ring and triangle, foreground and background, favorites, the eyedropper | A [color picker reference](colour-picker-reference/README.md), checks K1–K9 |

[Pressure curves](../processing-pen-data/pressure-curves/README.md), including how artists edit them, are in *Processing pen data*.

## Closing a panel with the pen

Panels that open over the canvas (brush settings, a color picker, a menu) usually close when the artist taps outside them. With a mouse, a click outside is a press and a release in the same place. With a pen, a tap almost always moves a little between touching and lifting, and those moves arrive while the pen is touching the **canvas**. If the panel closes on `pointerdown` and the canvas starts a stroke on the next contact sample, the tap that closed the panel also paints a short mark, and adds an undo step.

So when a pointer's touch closes a panel, that pointer must not paint until it lifts: remember its `pointerId` and ignore its samples until its `pointerup` or `pointercancel`. Check it with a script-made tap outside an open panel that drags 3 pixels before lifting: the panel closes, no pixel changes, and no undo step is added.

None of these has been tried with a real pen yet.
