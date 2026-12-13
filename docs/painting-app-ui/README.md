---
description: Notes on the parts of a painting app around the pen - moving around the picture, managing layers, choosing colours - each grounded in tested code.
---

# Painting app UI

The [pen web app guide](../build-a-pen-web-app/README.md) builds the core of a painting app: pen input, a sharp canvas, brushes, layers, undo. A real painting app also needs the controls around it, and artists bring strong expectations from the apps they already use. These pages describe what those controls do and how they behave, so that an app (or an AI agent building one) does not have to invent them.

| Page | What it covers | Tested by |
| --- | --- | --- |
| [View management](view-management.md) | Zoom steps through 100%, fit and 1:1, rotation steps and reset, mirroring, keeping the picture put, showing the view's state | The [painter reference](../build-a-pen-web-app/reference-painter/README.md), checks V10–V13 |
| [Layer management](layer-management.md) | Identity, visibility, locks, alpha lock, opacity, blend modes, the paper, adjustment layers, groups, the panel | A [layer stack model](layer-stack-reference/README.md), checks L1–L11 |
| [Colour picker](colour-picker.md) | Layouts artists know, colour models, keeping the hue at grey, working with a pen, foreground and background, recent colours, the eyedropper | A [colour picker reference](colour-picker-reference/README.md), checks K1–K9 |

[Pressure curves](../processing-pen-data/pressure-curves/README.md), including how artists edit them, are in *Processing pen data*.

None of these has been tried with a real pen yet.
