---
description: >-
  How artists expect to edit a pressure curve - what real painting apps and
  tablet drivers do, and the interactions an editor needs, from dragging nodes
  to showing the effect on a recorded stroke.
---

# Editing a curve

A curve is only useful if the artist can tune it to their hand. This page is about that experience: what editors in real apps look like, what artists expect from them, and the details that make one pleasant or frustrating. It is not a specification for one app's interface; the [stage 2B painting app spec](../../build-a-pen-web-app/specs/stage-2b-painting-app.md) is one.

## What real apps do

| App or driver           | How the curve is edited                                                                                                                                                                                               | Also offers                                         |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| **Krita**               | Nodes on the curve: drag them; click the curve between two nodes to add one; drag a node off the graph to remove it ([David Revoy](https://www.davidrevoy.com/article182/calibrating-wacom-stylus-pressure-on-krita)) | An app-wide curve and per-brush curves              |
| **Procreate**           | Tap the graph to add a node, then move it ([Procreate](https://help.procreate.com/articles/tIdR13-apple-pencil-pressure-and-smoothing))                                                                               | Reset all                                           |
| **Adobe Fresco**        | Nodes on the curve ([Adobe](https://helpx.adobe.com/si/fresco/using/pressure-curve.html))                                                                                                                             | Presets; a panel to sketch in and check the result  |
| **Clip Studio Paint**   | A pressure graph; or draw on the canvas while varying pressure and let it adjust ([Clip Studio](https://help.clip-studio.com/en-us/manual_en/240_brushes/Adjusting_pen_pressure.htm))                                 | "Stronger" and "Lighter" buttons after testing      |
| **Wacom driver**        | Click threshold, sensitivity and max pressure controls, with the resulting curve shown ([Wacom](https://101.wacom.com/UserHelp/en/AdvancedPenEraser_Con_Full.htm))                                                    | A test area to draw in                              |
| **Huion driver**        | A pressure curve whose slope can be changed ([Huion](https://support.huion.com/en/support/solutions/articles/44002457763))                                                                                            | A pressure test box                                 |
| **WebPressureExplorer** | Two end nodes dragged in both directions; Bezier anchors and handles; points added and removed from a menu                                                                                                            | Presets; a canvas to draw on with the curve applied |

Three patterns run through almost all of them:

1. **The curve is edited on the curve.** Nodes that sit on the curve and are dragged. Separate sliders for the dead zone and "full at" (which Codex built first for the Part 2 painter) work, and are handy for typing an exact value, but they make the artist translate between a slider and a point on a graph, and they are not what artists are used to. Make dragging nodes the main control.
2. **There is somewhere to try it.** A test area, a sketch panel, or the canvas itself. Nobody tunes a curve by reading it.
3. **There is a way back.** Presets, reset, or both.

## The plot

* **Square,** with input and output on the same scale. A straight curve then runs at 45°, and the eye reads "softer" and "firmer" correctly. A wide, shallow plot makes every curve look flat (check E1 confirms the reference's plot is square within one device pixel at every display scale).
* **Input across, increasing to the right; output up.** The convention in every app above.
* **A faint diagonal** for reference, so the artist can see at a glance how far from straight the curve is.
* **Quarter lines** help to read values without numbers.
* **The numbers, when wanted:** the selected node's input and output, and a few input → output pairs.

## Nodes

* **Big enough to grab with a pen.** A pen tip on a tablet is less precise than a mouse, especially at a high display scale. The reference draws nodes 14 CSS pixels across and accepts a grab within 12 pixels of the centre.
* **Capture the pointer while dragging,** so a drag that leaves the plot still moves the node and ends when the pen lifts ([Pointer capture](../../build-a-pen-web-app/6-live-input.md#cancellation-and-lost-capture)). Script-made test events cannot be captured; wrap the call so tests can still drag.
* **Constrain while dragging, not afterwards.** End nodes of the endpoints curve slide only left and right; ordered nodes stop a small gap before their neighbours (checks E2, E3); handles stay in their segment; a "never decreasing" curve stays that way during the drag (E4). The curve on screen is always one the app can use.
* **Releasing outside is fine.** It ends the drag where the node is, except where dragging off the plot is the way to remove a point (E3).
* **The keyboard works too.** Tab to the plot, arrow keys to move the selected node by a small step (Shift for a bigger one), Delete to remove a point (E5). This is the precise way to set a value, and it makes the editor usable without a pointer.
* **Dragging never paints.** The editor is next to a canvas, and a pen moving across it must not leave ink anywhere (E6). In an app where the editor opens over the canvas, closing it must not paint either.

## Show the effect on a recorded stroke

A curve is judged by the strokes it makes, so show strokes. The most useful view draws **the same recorded stroke twice**, once with a straight curve and once with the curve being edited, and redraws the second as the artist drags. Because the stroke is recorded, it is the same every time, and the effect of each change is the only thing that varies.

![Before and after: the same recorded stroke with a straight curve, and with a dead zone at 20%. The light start and end of the stroke disappear.](../../.gitbook/assets/before-after-dead-zone-20.png)

![Before and after with a soft bend: the whole stroke thickens, the light parts most.](../../.gitbook/assets/before-after-soft.png)

Use a stroke whose pressure goes from light to heavy and back, so every part of the curve shows. The reference uses one from [Stroke Corpus](https://github.com/TheSevenPens/StrokeCorpus) (credited on [Pressure curves](./#testing-without-a-pen)). The painter spec puts the same idea inside its brush settings panel, drawn with the brush's own engine.

**Also offer a place to draw with the pen,** and mark the pen's current pressure on the plot as a dot (input, output). Artists tune a dead zone by seeing where their light strokes actually land. That dot shows the present moment; a graph of pressure over time is a diagnostic and belongs in a tester, not here ([Editing the curve](../../build-a-pen-web-app/painter/3-pressure-and-smoothing.md#editing-the-curve)).

## Presets and reset

* **Presets** for common shapes. For a Bezier curve, the reference has Linear, Soft, Firm, S-curve, Dead zone and Light touch (check E7). Choosing one replaces the curve; the artist then adjusts it.
* **Reset** puts the current curve back to straight. Keep it separate from resetting anything else.
* **Settings, not edits.** Curve changes are preferences. Undo in a painting app undoes painting, not curve tweaks.

## Whose curve is it?

Say clearly whether the curve belongs to the **app** (every brush) or to **one brush**, and if both exist, that they combine. The [Part 2 painter](../../build-a-pen-web-app/painter/) gives each brush its own curve, and switching brushes brings that brush's curve back, both on the plot and in what it paints. The tablet driver may have its own curve too, applied before any of these ([Curves stack](./#where-the-curve-sits)).

## Checks

E1 to E7 in [Checks](checks.md) test the reference's editor: a square plot, nodes that move only as allowed and stay in order, points added and removed, Bezier handles that keep the curve from going down, arrow keys, nothing painted while editing, and presets and reset.
