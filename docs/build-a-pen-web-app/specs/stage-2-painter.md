---
description: The spec for stage 2 of the agent-build exercise - the core of a small painting app. Its feature list is large on purpose, to find what the guide is missing. Every element, what it does, what is left out, and how it is checked.
---

# Stage 2: painter

**Folder:** `stage-2/` · **Starts from:** your own `stage-1-done` tag ([how stages build on each other](README.md#how-the-stages-build-on-each-other)) · **Guide:** [Part 2](../painter/README.md), on top of Part 1

## What it is for

Stage 1 proved the pen kernel. Stage 2 builds a real painting app on top of it, the kind someone could actually sketch and ink in with a drawing tablet. **Its feature list is deliberately large.** A thin painter would just be stage 1 with more controls, and would find nothing new. The features below are chosen because each one exercises something a real painting app needs, and several are **not yet covered by the guide**. Where you have to work something out that the guide does not explain, that is a finding: report it.

The user is someone with a drawing tablet who wants to sketch and paint in the browser, and expects it to behave like the painting apps they know (Krita, Clip Studio Paint, Procreate).

**The workflow it must support, start to finish:** import a sketch, lower its opacity, lock that layer, ink on a new layer above it, erase and fix mistakes, hide the sketch, and export the ink as a PNG with a transparent background.

## The screen

```
┌──────────────────────────────────────────────────────────────────────────┐
│ Undo Redo │ Import Export ▾ │ Fit 100% − [ 67% ▾] + │ ⟲ [ 0° ] ⟳  ⇋ ⇅  │
├──────────────────────────────────────────────┬───────────────────────────┤
│                                              │ BRUSH                     │
│                                              │ [Round][Air][Pencil][Eraser]
│                                              │ ● Painting  ○ Erasing     │
│                                              │ Size     [====•---] 16    │
│             Drawing canvas                   │ Opacity  [=======•] 100%  │
│       largest area, ready to draw            │ Colour [■] recent ■■■■■   │
│                                              │ [Brush settings…]         │
│                                              ├───────────────────────────┤
│                                              │ LAYERS          [+][⧉][🗑] │
│                                              │ ≡ 👁 🔒 ▣ Ink        100%  │
│                                              │ ≡ 👁 🔒 ▣ Sketch      40%  │
│                                              │ Opacity  [====•---]       │
└──────────────────────────────────────────────┴───────────────────────────┘
  status bar: 67% · 0° · flipped H · Layer "Ink" · document 4000 × 3000
```

The **Brush settings** panel starts closed and opens over the right-hand panel:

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
│ Smoothing: position, pressure
│ Taper, minimum width      │
│ Hardness (Round, Eraser)  │
│ Flow, rate (Airbrush only)│
│ Grain (Pencil only)       │
└───────────────────────────┘
```

Colours, fonts, icons and spacing are up to you. The placement, the controls and their behaviour are not.

## Every element

### Top bar

| Element | What it does |
| --- | --- |
| Undo, Redo | One step each. Also Ctrl+Z, and Ctrl+Shift+Z or Ctrl+Y |
| Import | Adds a PNG or JPEG as a **new layer** above the current one, in one undo step. Keeps PNG transparency. Placement: centred, at its own size; an image larger than the document is scaled down to fit, keeping its proportions |
| Export ▾ | **PNG on paper** (opaque, as seen) and **PNG with transparency** (paper left out; paint deliberately painted white stays opaque white). Full document size |
| Fit, 100% | Fit the document in the view; show it at exactly one document pixel per device pixel ([The view](../painter/1-view.md)) |
| −, zoom presets, + | Step down and up through fixed zoom levels (for example 25, 33, 50, 67, 100, 150, 200, 300, 400, 800%) that always pass through exactly 100%; the menu jumps to one. Ctrl+plus and Ctrl+minus too; the mouse wheel zooms about the cursor |
| Rotate ⟲, angle, ⟳ | Rotate the view in 15° steps; the angle field takes a number; double-click resets to 0° |
| Flip ⇋ ⇅ | Mirror the view left to right, top to bottom. The view only: the picture is not changed |

### Drawing canvas

The largest area, ready for a first stroke the moment the page opens. Everything from Part 1 and Part 2 applies: the pen paints exactly under its tip in every view, tilt turns with the view, 100% is exact, zoomed-in pixels are crisp squares.

* **Space + drag** pans. **Alt + pen contact or click** picks a colour from the composite and paints nothing.
* `[` and `]` change the current brush's size.
* **Tab** hides and shows every panel, leaving the canvas only. The document point at the centre of the view stays where it is. While a text field has focus, Tab moves focus as normal.
* A stroke on a **hidden or locked layer** does nothing, and says why in a short message next to the canvas, highlighting the layer. Never paint into a layer the artist cannot see.
* Touch does nothing (see *Left out*).

### Brush panel

| Element | What it does |
| --- | --- |
| Round, Airbrush, Pencil, Eraser | Choose the brush. Each keeps **its own** size, opacity, curve, smoothing, taper, minimum width and its own special settings; switching brings them back, on screen and in what it paints ([Each brush keeps its own settings](../painter/4-brushes-and-tools.md#each-brush-keeps-its-own-settings)) |
| Painting / Erasing | "Erase with this brush": the chosen brush removes paint with its own shape and texture. Not shown for the Eraser, which always erases ([Three ways to erase](../painter/4-brushes-and-tools.md#three-ways-to-erase)) |
| Size | Slider **and a number you can type** |
| Opacity | **Brush opacity**, slider and number. A stroke at 20% stays at 20% where it crosses itself; a second stroke over it gives 36% (0.2 + 0.8 × 0.2). It is not airbrush flow, and not layer opacity |
| Colour | A colour picker, and a row of **recent colours** (up to 8; picking one again moves it to the front without duplicating it) |
| Brush settings… | Opens the settings panel for the current brush |

The **pen's eraser end** uses the Eraser brush while it touches, then everything is as before. Always show what the next stroke will do: the brush's name, size and colour, and clearly whether it paints or erases.

### Brush settings panel

Opens on demand and starts closed; closing it (✕, Escape, or a click outside it) never paints. Opening or closing it does not change the document, the layer, the view or the brush.

| Element | What it does |
| --- | --- |
| Preview | One standard light-to-heavy stroke from a Stroke Corpus recording, drawn with this brush's real engine (the same code as live strokes) into its own small canvas. Updates as settings change. Never touches the document or undo |
| Pressure curve | A **square** plot (equal input and output scales, square within one device pixel at any display scale). The bottom node is **dragged** left and right to set the dead zone; the top node to set where output is full. Nodes stay in order. Dragging never paints ([Editing the curve](../painter/3-pressure-and-smoothing.md#editing-the-curve)) |
| Bend, Reset | A slider for the curve's middle; Reset makes this brush's curve straight again |
| Smoothing | Position and pressure, separately ([Pressure and smoothing](../painter/3-pressure-and-smoothing.md)) |
| Taper, minimum width | As in Part 2 |
| Hardness | Round and Eraser: from a hard edge to a soft one. A softer edge keeps the centre's coverage and the brush's nominal size |
| Flow, rate | Airbrush only |
| Grain | Pencil only |

Show only the settings that apply to the current brush. **There is no live pressure-over-time graph** in this app; that is a diagnostic, and it belongs in stage 1.

### Layers panel

Topmost layer first. Three layers to start with ("Layer 1" to "Layer 3"), the middle one selected.

| Element | What it does |
| --- | --- |
| Row | Grip (≡), visibility (👁), lock (🔒), alpha lock (▣), a **thumbnail**, the name, the opacity. Click to select |
| Drag the grip | **Reorder.** One drag is one undo step. The layer keeps its identity: undo and redo of earlier strokes still apply to that layer wherever it now sits |
| Double-click the name | **Rename.** Enter accepts, Escape cancels. Typing does not trigger shortcuts |
| + | New empty layer above the current one |
| ⧉ | **Duplicate** the current layer above it. Painting on the copy leaves the original unchanged |
| 🗑 | Delete the current layer (one undo step restores it exactly) |
| Clear (menu or button) | Makes the current layer transparent; one undo step |
| Visibility | Hidden layers are not drawn and not exported; their pixels are kept |
| Lock | Painting, erasing and clearing do nothing on a locked layer, add no undo step, and say why. Visibility and unlocking still work |
| Alpha lock | Paint changes colour only where the layer already has paint, keeping every pixel's alpha, including soft edges |
| Opacity | Slider and number. One drag is one undo step |
| Thumbnails | Update after painting, erasing, clearing, undo, duplicate and import, for the layers that changed only, and without slowing the stroke |

Brush settings, the view, the recent colours and which panel is open are **preferences**, not edits: Undo does not touch them.

### Leaving the page

If the document has changes, ask the browser to warn before leaving. A PNG cannot bring back layers or undo history; say so where export is offered.

## Left out on purpose

Touch (ignored entirely; [devnotes #71](https://github.com/TheSevenPens/devnotes/issues/71)), selections, masks and transforms, layer groups and blend modes other than normal, flood fill, smudge, saving and loading a layered file, autosave, custom brush tips and presets, user mapping of pen buttons, a live pressure graph.

## Where the guide does not help yet

These are in the spec but not yet explained in the guide: importing an image as a layer, brush hardness, the brush preview and the unsaved-changes warning. Locks, alpha lock, reordering with stable layer identity, thumbnails, transparent export, recent colours and hiding the UI are covered by the *Painting app UI* pages, but only by small tested models, not a full painting app. Build them anyway. In each stage comment, say what you had to work out yourself and what you chose. That is how the guide's gaps are found. For the curve editor, read [Pressure curves](../../processing-pen-data/pressure-curves/README.md), especially [Editing a curve](../../processing-pen-data/pressure-curves/editing-a-curve.md). For the view, the layers panel and the colour picker, read [View management](../../painting-app-ui/view-management.md), [Layer management](../../painting-app-ui/layer-management.md) and [Colour picker](../../painting-app-ui/colour-picker.md).

## How it is checked

1. **The guide's checks** for Part 2 that apply (V, L, Q, T), at display scales 1, 1.25, 1.5, 2, 2.25 and 3, with script-made events and trusted DevTools Protocol input, plus a screenshot check that 100% is exact. For each important check, show it fails when the thing it guards is broken. **Rerun stage 1's checks** too.
2. **Tests that combine features**, each written and passed:
   * **Sketch to ink:** import a sketch, lower its opacity, lock it, ink above it, hide it, export with transparency. Decode the PNG: empty pixels transparent, partly painted pixels partly transparent, deliberately painted white opaque white.
   * **History across edits:** paint on A, duplicate it, move the copy below A, erase on the copy. Undo and redo each step; compare pixels, layer order, selection and thumbnails each time. The original stays intact.
   * **Opacity:** a 20% round stroke crossing itself stays at 20%; a second 20% stroke over it gives 36%.
   * **Brush independence:** set Round's curve to 10% and 80% with no bend; change Pencil's; return to Round. At 5%, 45% and 80% pressure, a 32-pixel Round brush paints 0, 16 and 32 pixels wide. Check the pixels, not only the controls.
   * **Workflow without a pen tester:** sketch with Pencil, tune its curve, switch to Round to ink, erase with Pencil in erase mode, switch to the Eraser, return to Pencil: its size, curve and painting are unchanged, and the layer underneath is intact after each step.
3. **Undo over a long session:** the [long-session test](../painter/2-layers-and-undo.md#a-long-session-test), promising at least the last 50 edits, and once more under a budget small enough to force dropping.
4. **The [evaluation checklist](../checklist.md)**, including M29 to M36.
5. **Speed:** the [performance log](../performance.md) on the 4000 × 3000 document at Fit and at 200%, at a 2.25 display scale, for each brush; once more with thumbnails turned off, to measure their cost; and with a large imported layer present.
6. **The page starts** from disk if supported, through the development server, and on GitHub Pages (E1–E4), and the launcher's links work.
7. **A real pen:** a person runs Part 2's [real-pen test](../painter/4-brushes-and-tools.md#real-pen-test-required) (RP1 to RP10), the sketch-to-ink workflow, and the eraser end. The stage is not done until this passes.

Log the time spent building and the time spent verifying separately for each group of features. Finding out which features are cheap for an agent to add is part of the point.
