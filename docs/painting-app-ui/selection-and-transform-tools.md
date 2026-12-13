---
description: How selection and transform tools are laid out and used with a pen - tool options, mode buttons that work without a keyboard, marching ants, the transform box and its handles at any zoom, and the warning before pixels are cut off at the canvas edge.
---

# Selection and transform tools

[Selections](../build-a-pen-web-app/painter-depth/11-selections.md) and [transforms](../build-a-pen-web-app/painter-depth/12-transforms.md) explain how the pixels work. This page is about the tools an artist touches, and what changes when that artist holds a pen instead of a mouse.

## The selection tools

Painting apps group them the same way: **shape tools** (rectangle, ellipse), **freehand** (lasso, polygon), and **by colour** (magic wand). Each shows its options in a bar while it is chosen:

```
[▭][◯][ ⌇ lasso ][⬠ polygon][✦ wand]  Mode: (New)(Add)(Subtract)(Intersect)  ☑ Anti-alias  Feather [ 0 ] px
                                                    wand only: Tolerance [ 32 ]  ☑ Contiguous  Sample: (Layer)(All)
```

* **Mode buttons, not only modifier keys.** Desktop apps use Shift to add and Alt to subtract. Many tablet users draw with no keyboard in reach, and a pen has no Shift key. Show the four modes as buttons; let keys override while held.
* **Lasso with a pen:** the outline follows the pen while it touches; lifting closes it. A small pause or wobble at the end should not add a spike: close straight to the start.
* **Polygon with a pen:** each tap adds a corner; tapping the first corner, or a double tap, closes it. Show the next edge following the pen while hovering.
* **Select all, none, invert, grow, shrink, feather** in a menu, with the usual shortcuts.

## Marching ants

Show the selection as a dashed outline, animated, on the overlay canvas, never on the document. Compute the outline when the selection changes; each frame only moves the dashes ([Showing the selection](../build-a-pen-web-app/painter-depth/11-selections.md#showing-the-selection)). Keep them visible while painting, and let the artist hide them (Ctrl+H in Photoshop) without deselecting.

## The transform box

```
          ○  ← rotate handle, outside the box
  ■───────■───────■
  │               │
  ■   drag inside  ■      [ Nearest ▾ ]  X [  ] Y [  ]  W [ 100% ] H [ 100% ]  Angle [ 0° ]  ⇋ ⇅   (Apply) (Cancel)
  │    to move    │
  ■───────■───────■
```

* **Handles sized for a pen**, in screen pixels, at every zoom: a pen is precise, but a handle a few device pixels wide on a high-DPI screen is hard to hit while hovering. Make the hit area larger than the drawn handle.
* **Rotate with a handle outside the box**, or by dragging just outside a corner; show the angle while turning; snap to 15° with a modifier (and a button).
* **Proportions:** some apps keep proportions by default when a corner is dragged (Photoshop has since 2019), others stretch freely unless a modifier is held. Choose one, show it, and offer a toggle.
* **Numbers you can type** for position, size and angle, for exact work.
* **Apply and Cancel as buttons** as well as Enter and Escape: again, no keyboard needed.
* **A tap outside the box** with the pen: apps differ (apply, or do nothing). Whatever it does, it must never paint: the pen-tap rule from [Closing a panel with the pen](README.md#closing-a-panel-with-the-pen) applies.

## Before cutting pixels off

If applying would cut off pixels outside the canvas (layers have fixed edges here; see [The canvas edge](../build-a-pen-web-app/painter-depth/12-transforms.md#the-canvas-edge)), say so in the transform bar before Apply, with how much: "12% of the selection is outside the canvas and will be cut off". An artist who wants to keep it can move it back or cancel.

## The fill bucket's options

```
[🪣]  Sample: (Layer)(All layers)  Tolerance [ 16 ]  Close gaps [ 4 ] px  Expand [ 1 ] px  ☑ Anti-alias
```

Defaults that suit flats under lineart: sample all layers, a small tolerance, a few pixels of gap closing (on by default: without it, one small break in a line floods the picture) and one of expand ([Fill](../build-a-pen-web-app/painter-depth/13-fill.md)).
