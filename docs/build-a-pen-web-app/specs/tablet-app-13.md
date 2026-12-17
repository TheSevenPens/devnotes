---
description: >-
  Draft. The spec for the tablet app - a second, separate web app on the same
  core as the stage 5 painting app, designed for a 13-inch pen and touch display
  (Wacom Movink 13), where the pen draws, touch
---

# The tablet app, 13-inch (draft)

> **Draft.** Read with [Architecture](../architecture.md). Review both before briefing an agent.

**Folder:** `tablet-13/` · **Starts from:** your own app at `stage-5b-done` (or later) · **Ends with:** `tablet-13-done`

## What it is for

Two things:

* **A painting app made for a small pen display held like a sketchbook.** The pen draws, the left hand's fingers work the controls, and there is no keyboard. Procreate on an iPad is the model artists know; this is that idea on Windows, on a pen display.
* **Proof that the app's user interface is separate from what it does.** The tablet app is a **separate app**, not a mode of the existing one: a new presentation layer on the same document and interaction layers ([Architecture](../architecture.md)). Everything it has to change in the shared code is recorded. That record is the answer to "are they separate enough?"

A version for large displays (22 to 27 inches, the left hand on controls along the left edge while the right hand draws) comes after this one.

## The device

The **Wacom Movink 13** (DTH135):

* a 13.3-inch OLED pen display, 1920 × 1080, with ten-finger touch and a switch that turns touch on and off;
* the Wacom Pro Pen 3, with three side switches;
* used with Windows and Chrome, landscape.

At Windows' usual 150% scaling, the page is 1280 × 720 CSS pixels, and one CSS pixel is about 0.23 mm. Build for that, and check at 100%, 125% and 200% too.

**Touch and pen at the same time.** Holding a button with a finger while the pen draws needs both to work at once. Windows has a setting to ignore touch while the pen is in use, and pen drivers can do the same. Test it on the device first, and say in the app's notes which settings it needs.

## Read first

1. [Architecture](../architecture.md): the three layers, and the rules.
2. [The app shell](../../painting-app-ui/app-shell.md): what the desktop app has, which this one replaces.
3. [View management](../../painting-app-ui/view-management.md), for the gestures.
4. Microsoft's [guidelines for touch targets](https://learn.microsoft.com/en-us/windows/apps/design/input/guidelines-for-targeting): 7.5 mm square.

## The rules that make it an experiment

* **Its own folder and its own page, `tablet-13/`,** with its own presentation code. It shares nothing with the desktop app's presentation.
* **The document and interaction layers are used as they are.** The tablet app may **add** to their public interface (a command the desktop never needed, an event), but may not change how anything inside them works. Every addition or change it needs is a **separation finding**, logged with what, why, and whether the desktop app should have had it from the start.
* **If something cannot be done without changing the inside of the shared layers,** do it, log it as a **separation failure**, and say what in the architecture let it happen.

## The screen

Landscape, 1280 × 720 CSS pixels at 150%:

```
┌───┬──────────────────────────────────────────────────────────────┬──────────────┐
│ ▲ │                                                              │ [✎][▧][◉][⬚] │  tools, brushes, layers, color
│ █ │                                                              └──────────────┘
│ █ │  size                                                                         
│ ▼ │                                                                               
│───│                                                                               
│ ▲ │                            canvas                                             
│ █ │  opacity                (the whole screen)                                    
│ ▼ │                                                                               
│───│                                                                               
│ ◉ │  eyedropper (hold)                                                            
│ ⌫ │  eraser (hold)                                                                
│───│                                                                               
│ ↶ │  undo                                                                         
│ ↷ │  redo                                                                         
└───┴──────────────────────────────────────────────────────────────────────────────┘
```

| Element                                | What it does                                                                                                                                                                                                                                                 |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Left rail**                          | Under the left hand: brush size and opacity as tall sliders, dragged with a finger; _hold_ buttons for the eyedropper and the eraser, active only while a finger stays on them; undo and redo. A setting puts the rail on the right, for left-handed artists |
| **Top-right buttons**                  | Tools, brushes, layers, color. Each opens a pop-over beside its button, over the canvas; tapping outside closes it. Nothing moves the canvas                                                                                                                 |
| **Canvas**                             | The whole screen. **Touch never draws.** Two fingers pan, pinch to zoom, and twist to rotate; a two-finger tap is undo and a three-finger tap is redo (the conventions iPad painting apps use). The pen always draws, even with fingers on the screen        |
| **Pen side switches**                  | Mapped to modifiers (eyedropper, eraser, pan), as sources holding them ([rule 3](../architecture.md#the-rules)), configurable                                                                                                                                |
| **Brushes pop-over**                   | The brush library as large tiles with stroke previews                                                                                                                                                                                                        |
| **Layers pop-over**                    | The layer list with large rows: visibility, opacity, blend mode, add, delete, reorder by dragging                                                                                                                                                            |
| **Color pop-over**                     | The color picker ([Color picker](../../painting-app-ui/colour-picker.md)) at touch size, favorites                                                                                                                                                           |
| **Menu** (`≡`, in the top-right group) | New, open, save, export, settings                                                                                                                                                                                                                            |

**Sizes in millimetres.** Every touch target is at least 7.5 mm square (Microsoft's figure), with more space around undo and anything destructive. The browser gives CSS pixels, not millimetres: compute the size from the display's physical size, a setting defaulting to the Movink 13's (13.3 inches, 1920 × 1080), with `devicePixelRatio`. A CSS pixel is a different number of millimetres on every display.

**What it includes:** drawing with every brush from stages 2 and 3; the eraser and eyedropper; color; size and opacity; layers (with blend modes, groups, clipping and masks as far as touch allows); undo and redo; vector layers and the vector eraser; documents and files. **Left out for now:** selections and transforms (their handles need their own touch design), vector editing tools, brush settings beyond size, opacity and the library.

## How it is checked

1. **Separation:**
   * **The same work, two user interfaces:** a scripted session through the desktop app and through the tablet app (with its own layout and zoom) gives the identical document, as in check [AR1](../architecture.md#checks), with real brushes and layers.
   * **No platform below the top:** check AR2 on the shared code, unchanged by the tablet app.
   * **The separation findings,** each with what, why and where.
2. **Touch and pen:**
   * **Touch never draws:** touch events on the canvas, one finger and several, leave the document unchanged; two-finger gestures change only the view.
   * **Hold while drawing:** with DevTools Protocol touch and pen events at once, a finger on _hold eyedropper_ while the pen taps picks a color; lifting the finger returns to the brush; the eraser likewise.
   * **Everything by touch:** every command the tablet app offers is reachable with touch and the pen alone, with no keyboard.
   * **Sizes:** every touch target is at least 7.5 mm square at 100%, 125%, 150% and 200% scaling, on the Movink 13's physical size.
   * **Nothing moves the canvas:** opening and closing every pop-over leaves the canvas where it was.
3. **Speed:** drawing is as fast as in the desktop app; panning and zooming with two fingers keeps the frame rate.
4. **The review:** what the tablet app showed about the architecture, the guide's pages on it, and touch design.
5. **On the device, at the end:** Seven, on the Movink 13, with the pen and fingers.
