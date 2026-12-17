---
description: >-
  How artists expect to move around a painting - zoom steps that pass through
  100%, fit and 1:1, rotation steps and reset, mirroring the view, keeping the
  picture put when panels change, and showing the
---

# View management

[The view](../build-a-pen-web-app/painter/1-view.md) in the pen web app guide covers the mechanics of moving around a painting: the mapping from screen to picture, exact 100%, resampling, tilt through the view. This page covers the experience: the controls artists expect, the conventions they bring from other apps, and the small details that decide whether moving around feels predictable. Every behaviour described here is implemented and checked in the [painter reference](../build-a-pen-web-app/reference-painter/) (checks V10 to V13, plus V1 to V9 from the view page).

## Zoom

Artists zoom two ways, and an app needs both:

* **Smooth zoom,** with the mouse wheel, a trackpad or a pen gesture, about the point under the cursor. Fine control; any zoom level.
* **Zoom steps,** with buttons or keys, through a fixed ladder of round levels. Predictable: two steps in always gives the same result, and the percentage on screen is a number people recognise.

**The ladder must include exactly 100%,** and stepping from anywhere must land on a rung. Then stepping in from a fitted view (say 59%) goes 67%, 100%, 150%, and an artist can always get back to true pixels with a couple of key presses. The reference's ladder: 3.1, 6.3, 8.3, 12.5, 16.7, 25, 33, 50, 67, **100**, 150, 200, 300, 400, 600, 800, 1200, 1600, 2400, 3200, 6400%. Check V10 steps in from Fit and confirms it passes through exactly 100% and lands only on rungs; the fault test with 125% in place of 100% fails.

**Two jumps everyone expects:**

| Jump                          | What it does                                                                                                                             | Shortcut in the reference |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| **Fit**                       | The whole picture in the window, centred                                                                                                 | Ctrl+0                    |
| **100%** (1:1, actual pixels) | One picture pixel per screen device pixel, about the centre ([What 100% means](../build-a-pen-web-app/painter/1-view.md#what-100-means)) | Ctrl+1                    |

These match Photoshop's "Zoom to fit" (Ctrl+0) and "Zoom to 100%" (Ctrl+1) ([Adobe](https://helpx.adobe.com/photoshop/using/keyboard-shortcuts-web.html)). Ctrl+= and Ctrl+− step in and out; a page that uses them must stop the browser's own page zoom (`preventDefault` on the key event), which the reference does.

In the reference, Fit also resets rotation and mirroring. Clip Studio Paint chooses differently: its "Fit to Screen" keeps rotation and flip, and a separate "Reset Display" resets everything ([Clip Studio](https://help.clip-studio.com/en-us/manual_en/270_canvas/Navigating_the_canvas.htm)). Either is reasonable; decide, and say which.

## Rotation

Artists rotate the canvas to draw curves at a comfortable angle for the hand.

* **Free rotation** (a slider, a drag gesture, or a number) for any angle.
* **Steps:** buttons or keys that turn the view by a fixed amount. The reference uses 15°; Clip Studio Paint uses 5° by default and lets the artist change it ([Clip Studio](https://help.clip-studio.com/en-us/manual_en/270_canvas/Navigating_the_canvas.htm)).
* **Reset to 0°,** one key or click. Krita uses 4 and 6 to rotate and 5 to reset ([Krita](https://docs.krita.org/Navigation)); the reference uses the same keys.
* **About the centre of the view** for buttons and keys, so the picture turns in place; about the cursor for gestures ([Zooming and rotating about the cursor](../build-a-pen-web-app/painter/1-view.md#zooming-and-rotating-about-the-cursor)).
* **Keep the angle tidy.** Store it between −180° and 180°, and work in whole degrees for steps, so 24 steps of 15° bring the view back to exactly where it was and the readout never says 29.999999°. Check V11; its fault test lets the angle grow past 360° and fails.

## Mirroring the view

Flipping the view is one of the most used tools in painting: seeing the picture mirrored makes mistakes in proportion and symmetry jump out.

* **Left to right** is the one artists use constantly (Krita: M, [Krita](https://docs.krita.org/Navigation)). **Top to bottom** is offered by Clip Studio Paint and others, and is worth having.
* **It changes the view only, never the picture.** Clip Studio Paint's manual says it plainly: "This does not transform the actual canvas, only the current view." Export, undo and layers are untouched.
* **Everything else follows the view:** the pen still paints under its tip, and the pen's tilt and rotation are mirrored too ([Tilt and rotation through the view](../build-a-pen-web-app/painter/1-view.md#tilt-and-rotation-through-the-view)). Check V12 tests top-to-bottom mirroring: an exact inverse, marks drawn where the mapping says, tilt mirrored, and a point lower in the picture appearing higher on screen.
* **Show that the view is mirrored,** all the time, where the artist is looking. An artist who flips, keeps painting and forgets will be confused when the picture looks "wrong" later. The reference shows a badge over the canvas ("View mirrored: left to right") whenever either mirror is on, and the status line says so too.

## Panning

* **Space + drag** with the pen or mouse, the convention across painting apps (Krita also pans with the middle mouse button).
* **The wheel** zooms in the reference. Many apps scroll with the wheel and zoom with Ctrl + wheel instead; trackpad users expect two-finger scrolling to pan. Decide which, and be consistent.

## Keep the picture put when the window changes

When a panel is hidden or shown, or the window is resized, the canvas changes size. If the pan is left alone, the picture slides sideways by however much the canvas grew. **Keep the picture point that was at the centre of the view at the centre:** find it before the change, and pan so it is at the new centre afterwards. Check V13 hides the panels (Tab in the reference, "canvas only") and confirms the centre moves by less than one device pixel.

## Show the state

At a glance, without opening anything: the **zoom** percentage, the **angle**, and whether the view is **mirrored**. Show percentages people recognise (67%, not 66.6667%). Make the zoom and angle editable as numbers for artists who want an exact value.

## Checks

| Check | What it tests                                                                                           |
| ----- | ------------------------------------------------------------------------------------------------------- |
| V10   | Zoom steps from Fit pass through exactly 100% and land only on the ladder's rungs                       |
| V11   | Rotation steps land on whole degrees, the angle stays between −180° and 180°, and reset gives 0°        |
| V12   | Mirroring top to bottom: exact inverse, marks where the mapping says, tilt mirrored, really upside down |
| V13   | Hiding the panels keeps the picture's centre where it was                                               |

Run them with the painter reference's self-test ([Part 2](../build-a-pen-web-app/painter/#the-reference-app-and-its-checks)). Each has a fault test in `check-faults.mjs` that fails it.
