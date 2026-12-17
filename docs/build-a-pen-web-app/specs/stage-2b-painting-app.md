---
description: >-
  The spec for stage 2B of the agent-build exercise - the full painting app,
  built on the engine from 2A. Every brush, the brush settings panel, the color
  picker, the full layers panel, import and expor
---

# Stage 2B: painting app

**Folder:** `stage-2b/` · **Starts from:** your own `stage-2a-done` tag · **Ends with:** the tag `stage-2b-done` · **Overview:** [Stage 2](stage-2-painter.md) · **Repository layout:** [Stage specs](./)

## What it is for

The painting app itself, on the engine 2A built and proved. **The workflow it must support, start to finish:** import a sketch, lower its opacity, lock that layer, ink on a new layer above it, erase and fix mistakes, hide the sketch, and export the ink as a PNG with a transparent background.

Use 2A's engine from `shared/`; do not copy it into `stage-2b/`. If 2B needs the engine to change, change it in `shared/`, say so in the 2B comment, and rerun 2A's checks.

## Read first

In this order:

1. [4. Brushes and tools](../painter/4-brushes-and-tools.md), all of it.
2. [Painting app UI](../../painting-app-ui/): [View management](../../painting-app-ui/view-management.md), [Layer management](../../painting-app-ui/layer-management.md) and [Color picker](../../painting-app-ui/colour-picker.md).
3. [Editing a curve](../../processing-pen-data/pressure-curves/editing-a-curve.md), for the curve editor.
4. [Performance](../performance.md), again: the Pencil leaning hard at the largest size is the worst case of the whole app.
5. [The app shell](../../painting-app-ui/app-shell.md), again: the shortcut registry, and what 2B adds to each region.

## The screen

The same ready-made shell as 2A, at stage 2B ([the shell spec](../../painting-app-ui/shell-spec/#what-each-stage-shows)), filled in by your app: the File menu, the Eyedropper as a tool, the real brush panel, the color picker and the full layers panel, each in the region 2A made for it.

```
┌─────────────────────────────────────────────────────────────────────────────────────┐
│ File   Edit   View   Help                                                            │
├──────────────────────────┬─────────────────────────────────────┬────────────────────┤
│ ▾ TOOLS                  │                                     │ ▾ LAYERS [+][⧉][🗑] │
│ [✎][◉]  (icons)          │                                     │ ≡ 👁 🔒 ▣ Ink  100% │
│ ▾ BRUSH OPTIONS Settings…│                                     │ ≡ 👁 🔒 ▣ Sketch 40%│
│ [●][∴][✎][⌫]  (icons)    │         Drawing canvas              │ Opacity [====•--]  │
│ [paint|erase]            │   largest area, ready to draw       │   Paper            │
│ Size     [====•---] 16   │                                     │                    │
│ Opacity  [=======•] 100% │                                     │                    │
│ ▾ COLOR                  │                                     │                    │
│ hue ring and triangle    │                                     │                    │
│ R G B, hex, favorites    │                                     │                    │
├──────────────────────────┴─────────────────────────────────────┴────────────────────┤
│ 67% · 0° · Round 16 px · Layer "Ink" · 4000 × 3000 │ Fit 100% − [67% ▾] + ⟲ [0°] ⟳ ⇋ ⇅ │
└─────────────────────────────────────────────────────────────────────────────────────┘
```

The **Brush settings** panel starts closed and opens beside the left dock, over the edge of the canvas:

```
┌───────────────────────────┐
│ ROUND: SETTINGS        ✕  │
│ ┌───────────────────────┐ │
│ │ preview stroke, light │ │   a recorded stroke, light to heavy,
│ │ to heavy pressure     │ │   drawn with this brush's real engine
│ └───────────────────────┘ │
│ Pressure curve            │
│ ┌──────────────┐          │   square plot, two draggable nodes:
│ │           ●  │          │   bottom one = dead zone,
│ │        ╱     │          │   top one = where output is full
│ │     ╱        │          │
│ │  ●           │          │
│ └──────────────┘          │
│ Bend [-----•----]  Reset  │
│ Smoothing, Amount;        │
│ pressure smoothing, Amount│
│ Taper, minimum width      │
│ Hardness (Round, Eraser)  │
│ Flow, rate, spray when    │
│ still (Airbrush only)     │
│ Grain (Pencil only)       │
└───────────────────────────┘
```

Colors, fonts, icons and spacing are up to you. The placement, the controls and their behaviour are not.

## Every element

### Menus and status bar

| Element                     | Where                    | What it does                                                                                                                                                                                                                                                                                                                                        |
| --------------------------- | ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Import                      | File                     | Adds a PNG or JPEG as a **new layer** above the current one, in one undo step. Keeps PNG transparency, converted to premultiplied alpha ([Importing an image](../../painting-app-ui/layer-management.md#importing-an-image)). Placement: centred, at its own size; an image larger than the document is scaled down to fit, keeping its proportions |
| Export ▸                    | File                     | **PNG on paper** (opaque, as seen) and **PNG with transparency** (paper left out; paint deliberately painted white stays opaque white). Full document size                                                                                                                                                                                          |
| Undo, Redo                  | Edit                     | One step each. Ctrl+Z, and Ctrl+Shift+Z or Ctrl+Y                                                                                                                                                                                                                                                                                                   |
| Clear                       | Edit                     | Clears the current layer, in one undo step. Backspace or Delete                                                                                                                                                                                                                                                                                     |
| View items                  | View, and the status bar | As in 2A, plus the **zoom menu** in the status bar: fixed levels (for example 25, 33, 50, 67, 100, 150, 200, 300, 400, 800%) that always include exactly 100%. Double-clicking the angle resets it to 0°                                                                                                                                            |
| Keyboard shortcuts          | Help                     | Lists every command and its keys, searchable, from the shortcut registry (below). `?` opens it                                                                                                                                                                                                                                                      |
| Notes and known limitations | Help                     | As in 2A, updated for 2B                                                                                                                                                                                                                                                                                                                            |

### The shortcut registry

Every command is defined once, in the shell spec's [`commands.json`](../../painting-app-ui/shell-spec/commands.json), with its id, label, keys, and when it applies; the shell's menus, tooltips and keys all read from it, and your app says whether each can run now and does it (`isEnabled` and `run` in [the contract](../../painting-app-ui/shell-spec/contract.md)). Clashing keys are found at startup (check C9). Shortcuts are ignored only while a text-entry field has focus (C12). Run C1 to C15 again with your 2B app behind the shell.

### Tools

| Element    | What it does                                                                                                                                                                                                  |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Brush      | The brushes, below. `B`; `E` taps or holds the Eraser, as in 2A                                                                                                                                               |
| Eyedropper | A tool of its own, usable with the pen alone: tap or drag on the canvas to pick a color from the composite. `I`. **Alt + pen contact** does the same while the key is held, from any tool, and paints nothing |

### Drawing canvas

The largest area, ready for a first stroke the moment the page opens. Everything from Part 1 and Part 2 applies: the pen paints exactly under its tip in every view, tilt turns with the view, 100% is exact, zoomed-in pixels are crisp squares.

* **Space + drag** pans.
* `[` and `]` change the current brush's size in proportion, as in 2A.
* **Tab** hides and shows every panel, leaving the canvas only. The document point at the centre of the view stays where it is. While a text field has focus, Tab moves focus as normal.
* A stroke on a **hidden or locked layer** does nothing, and says why in a short message next to the canvas, highlighting the layer. Never paint into a layer the artist cannot see.
* Touch does nothing (see _Left out_).
* Ink is drawn once per frame, as in 2A.

### Tool options: the brush panel

| Element                         | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Round, Airbrush, Pencil, Eraser | **Icon buttons**, each with its name and shortcut in a tooltip and as its accessible name ([Icons](../../painting-app-ui/app-shell.md#icons)). Choose the brush. Each keeps **its own** size, opacity, curve, smoothing, taper, minimum width and its own special settings; switching brings them back, on screen and in what it paints ([Each brush keeps its own settings](../painter/4-brushes-and-tools.md#each-brush-keeps-its-own-settings)) |
| Paint / erase                   | A two-button switch, with icons. "Erase with this brush": the chosen brush removes paint with its own shape and texture. Not shown for the Eraser, which always erases ([Three ways to erase](../painter/4-brushes-and-tools.md#three-ways-to-erase))                                                                                                                                                                                              |
| Promoted settings               | The settings the artist has chosen to keep at hand, each a copy of the control in _Brush settings_: by default **Size** (slider **and a number you can type**) and **Opacity**, and for the Airbrush _Spray while held still_. Each brush has its own set, kept as a preference ([Promoting settings to the brush panel](../../painting-app-ui/brush-settings.md#promoting-settings-to-the-brush-panel))                                           |
| Opacity                         | **Brush opacity**. A stroke at 20% stays at 20% where it crosses itself; a second stroke over it gives 36% (0.2 + 0.8 × 0.2). It is not airbrush flow, and not layer opacity                                                                                                                                                                                                                                                                       |
| Settings…                       | A link in the section's header. Opens the settings panel for the current brush                                                                                                                                                                                                                                                                                                                                                                     |

**Color**, in its own section: foreground and background, a hue ring with a saturation and value triangle (Clip Studio Paint's layout), R, G and B numbers, a hex field, and a row of **8 favorites** that the artist fills, rearranges and clears, kept between sessions; painting never changes them ([Color picker](../../painting-app-ui/colour-picker.md)).

The **pen's eraser end** uses the Eraser brush while it touches, then everything is as before. Always show what the next stroke will do: the brush's name, size and color, and clearly whether it paints or erases.

### Brush settings panel

Opens on demand and starts closed; closing it (✕, Escape, or a click or pen tap outside it) never paints, even if the pen drags a little before it lifts ([Closing a panel with the pen](../../painting-app-ui/#closing-a-panel-with-the-pen)). Opening or closing it does not change the document, the layer, the view or the brush.

| Element                            | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The eye beside each setting        | Shows or hides that setting in the brush panel. On for size and opacity by default                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Preview                            | One standard light-to-heavy stroke from a Stroke Corpus recording, drawn with this brush's real engine (the same code as live strokes) into its own small canvas. Updates as settings change. Never touches the document or undo ([The brush preview](../painter/4-brushes-and-tools.md#the-brush-preview))                                                                                                                                                                                                                                                   |
| Pressure curve                     | A **square** plot (equal input and output scales, square within one device pixel at any display scale). The bottom node is **dragged** left and right to set the dead zone; the top node to set where output is full. Nodes stay in order. Dragging never paints ([Editing the curve](../painter/3-pressure-and-smoothing.md#editing-the-curve))                                                                                                                                                                                                              |
| Bend, Reset                        | A slider for the curve's middle; Reset makes this brush's curve straight again                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Smoothing                          | Per brush. **Smoothing:** None, Basic or Pulled string, with an **Amount** from 0 to 100; **pressure smoothing**, separately: None or Basic, with its own Amount. No catch-up setting: the catch-up is always on. The words and the scale are in [The controls](../../processing-pen-data/smoothing-what-the-artist-feels.md#the-controls) and [How it is built](../../processing-pen-data/smoothing-what-the-artist-feels.md#how-it-is-built); building it is in [Pressure and smoothing](../painter/3-pressure-and-smoothing.md#three-modes-and-one-amount) |
| Taper, minimum width               | As in Part 2                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Anti-aliasing                      | Round and Eraser: _None_, _Weak_, _Medium_ (the default) or _Strong_. _None_ paints whole pixels only, so a 1 px brush places one exact pixel ([Anti-aliasing](../painter/4-brushes-and-tools.md#anti-aliasing)). Shown in the brush panel by default                                                                                                                                                                                                                                                                                                         |
| Hardness                           | Round and Eraser: from a hard edge to a soft one. A softer edge keeps the centre's full coverage and the brush's nominal size ([Hardness](../painter/4-brushes-and-tools.md#hardness))                                                                                                                                                                                                                                                                                                                                                                        |
| Flow, rate, spray while held still | Airbrush only. _Spray while held still_ is off by default: the airbrush paints as it moves, as artists expect; on, it builds up while the pen is still ([The airbrush needs a clock](../painter/4-brushes-and-tools.md#the-airbrush-needs-a-clock))                                                                                                                                                                                                                                                                                                           |
| Grain                              | Pencil only                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

Show only the settings that apply to the current brush. **There is no live pressure-over-time graph** in this app; that is a diagnostic, and it belongs in stage 1.

### Layers panel

Topmost layer first. Three layers to start with ("Layer 1" to "Layer 3"), the middle one selected.

| Element                | What it does                                                                                                                                                                                                                                                                                                                                      |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Row                    | Grip (≡), visibility (👁), lock (🔒), alpha lock (▣), a **thumbnail**, the name, the opacity. Click to select                                                                                                                                                                                                                                     |
| Drag the grip          | **Reorder.** One drag is one undo step. The layer keeps its identity: undo and redo of earlier strokes still apply to that layer wherever it now sits                                                                                                                                                                                             |
| Double-click the name  | **Rename.** Enter accepts, Escape cancels. Typing does not trigger shortcuts                                                                                                                                                                                                                                                                      |
| +                      | New empty layer above the current one                                                                                                                                                                                                                                                                                                             |
| ⧉                      | **Duplicate** the current layer above it. Painting on the copy leaves the original unchanged                                                                                                                                                                                                                                                      |
| 🗑                     | Delete the current layer (one undo step restores it exactly)                                                                                                                                                                                                                                                                                      |
| Clear (menu or button) | Makes the current layer transparent; one undo step                                                                                                                                                                                                                                                                                                |
| Visibility             | Hidden layers are not drawn and not exported; their pixels are kept                                                                                                                                                                                                                                                                               |
| Lock                   | Painting, erasing and clearing do nothing on a locked layer, add no undo step, and say why. Visibility and unlocking still work                                                                                                                                                                                                                   |
| Alpha lock             | Paint changes color only where the layer already has paint, keeping every pixel's alpha, including soft edges                                                                                                                                                                                                                                     |
| Opacity                | Slider and number. One drag is one undo step                                                                                                                                                                                                                                                                                                      |
| Paper                  | The last row: its visibility and its color. **Hidden, the checkerboard shows** inside the document's edges, never the grey around it. **Double-clicking its swatch** opens a color picker for the paper ([The paper](../../painting-app-ui/layer-management.md#the-paper)). Exporting _on paper_ uses the paper even while it is hidden on screen |
| Thumbnails             | Update after painting, erasing, clearing, undo, duplicate and import, for the layers that changed only, and without slowing the stroke                                                                                                                                                                                                            |
| Right-click a layer    | **The layer menu:** Rename…, Duplicate, Hide or Show, Lock or Unlock, Alpha Lock, Clear Layer, Delete. The layer under the pen is selected first. Later stages add to it ([The layer menu](../../painting-app-ui/layer-management.md#the-layer-menu))                                                                                             |

Brush settings, which settings are promoted, the view, the favorites, the theme and which panel is open are **preferences**, not edits: Undo does not touch them.

### Leaving the page

If the document has changes, ask the browser to warn before leaving. A PNG cannot bring back layers or undo history; say so where export is offered.

## Left out on purpose

See [Stage 2](stage-2-painter.md#left-out-of-both-parts).

## Where the guide does not help yet

The guide gives the rules for these, but no worked design: you design them, within the rule.

* **Importing an image as a layer.** Convert to premultiplied alpha on the way in ([Importing an image](../../painting-app-ui/layer-management.md#importing-an-image)).
* **Brush hardness.** A softer edge keeps the centre's full coverage and the brush's nominal size ([Hardness](../painter/4-brushes-and-tools.md#hardness)).
* **The brush preview.** The real engine, never the document ([The brush preview](../painter/4-brushes-and-tools.md#the-brush-preview)).
* **The unsaved-changes warning.**

Locks, alpha lock, reordering with stable layer identity, thumbnails, transparent export, favorites and hiding the UI are covered by the _Painting app UI_ pages, but only by small tested models, not a full painting app. Build them anyway. In the 2B comment, say what you had to work out yourself and what you chose. That is how the guide's gaps are found.

## Known limitations

Stage 2's [known limitations](stage-2-painter.md#known-limitations) all apply: no saving; no blend modes, groups or masks (3A); brushes that only add or remove paint (3B); no selections, transforms or fill (3C); no touch. Show them in the app's notes and on the launcher.

## How it is checked

1. **The guide's checks** for what 2B adds: T1 to T6, K1 to K9, and the layer-management behaviour (locks, alpha lock, reorder, duplicate, transparent export) as tests of your own, at display scales 1, 1.25, 1.5, 2, 2.25 and 3, with script-made events and trusted DevTools Protocol input. For each important check, show it fails when the thing it guards is broken. **Rerun 2A's checks and stage 1's** too.
2. **Tests that combine features**, each written and passed:
   * **Sketch to ink:** import a sketch, lower its opacity, lock it, ink above it, hide it, export with transparency. Decode the PNG: empty pixels transparent, partly painted pixels partly transparent, deliberately painted white opaque white. Import a PNG with soft, semi-transparent edges too: no dark or light fringe.
   * **History across edits:** paint on A, duplicate it, move the copy below A, erase on the copy. Undo and redo each step; compare pixels, layer order, selection and thumbnails each time. The original stays intact.
   * **Brush independence:** set Round's curve to 10% and 80% with no bend; change Pencil's; return to Round. At 5%, 45% and 80% pressure, a 32-pixel Round brush paints 0, 16 and 32 pixels wide. Check the pixels, not only the controls.
   * **Workflow without a pen tester:** sketch with Pencil, tune its curve, switch to Round to ink, erase with Pencil in erase mode, switch to the Eraser, return to Pencil: its size, curve and painting are unchanged, and the layer underneath is intact after each step.
   * **Shortcuts and menus:** the registry reports no clashes, and a deliberately clashing pair is caught; every menu item and pop-up item is the element at its own centre once opened; after changing a slider, `]` still resizes the brush; after closing _Keyboard shortcuts_ with Escape from its search box, `E` still switches to the Eraser; Backspace clears the current layer in one undo step.
   * **Promoted settings:** turn on the eye for Hardness on Round and off for Opacity; the brush panel shows Size and Hardness. Change Hardness in either place: the other shows the same value, and the paint changes. Switch to Pencil and back: Round's set is as you left it. Reload: it still is.
   * **Themes:** export a document with the dark theme, the light theme and System: the files are identical byte for byte, and so is the eyedropper's color.
   * **The layer menu:** right-click a layer that is not selected: it becomes selected, and _Delete_ deletes that layer, in one undo step.
   * **Closing a panel with the pen:** open Brush settings, then close it by tapping outside it with a small drag. Nothing is painted and no undo step is added ([Closing a panel with the pen](../../painting-app-ui/#closing-a-panel-with-the-pen)).
3. **The** [**evaluation checklist**](../checklist.md), all of it.
4. **Speed**, in the [performance log](../performance.md), on the 4000 × 3000 document at a 2.25 display scale: the fast stroke at Fit and at 200% for each brush; once more with thumbnails turned off, to measure their cost; with a large imported layer present; and **PF8** for every brush at its largest size, with the Pencil both upright and leaning 65°, plus a long end taper and the Airbrush held still with _spray while held still_ on. Report each second of PF8 separately, and the pen-up frame on its own.
5. **The page starts** from disk if your page can, through the development server, and on GitHub Pages (E1 to E4), and the launcher's links work.
6. **A real pen, at the end of the run:** a person runs Part 2's [real-pen test](../painter/4-brushes-and-tools.md#real-pen-test-required) (RP1 to RP10) on 2B, the sketch-to-ink workflow, the eraser end, and every brush at its largest size. Then 2A's and stage 1's real-pen tests. Tag `stage-2b-done` when the automated checks pass, and show the real-pen status as pending on the launcher until the person has run them.

Log the time spent building and the time spent verifying separately for each group of features. Finding out which features are cheap for an agent to add is part of the point.
