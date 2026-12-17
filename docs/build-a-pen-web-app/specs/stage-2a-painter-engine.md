---
description: >-
  The spec for stage 2A of the agent-build exercise - the painter's engine on a
  4000 x 3000 document, with plain controls. The view, layers with a real
  eraser, undo that stores tiles, and the pressure p
---

# Stage 2A: painter engine

**Folder:** `stage-2a/` · **Starts from:** your own `stage-1-done` tag · **Ends with:** the tag `stage-2a-done` · **Overview:** [Stage 2](stage-2-painter.md) · **Repository layout:** [Stage specs](./)

## What it is for

The engine a painting app stands on, proven before any of the app is built: a 4000 × 3000 document that you can pan, zoom, rotate and flip, with several layers, an eraser that really removes paint, undo that stays exact over a long session, and pressure processed the way artists expect. The controls are deliberately plain. Spend the time on the engine, not on the panel: 2B builds the real interface on top of it.

## Read first

In this order. Each Part 2 page says which Part 1 pages it builds on:

1. [Part 2 overview](../painter/), including its reading table.
2. [1. The view](../painter/1-view.md), then [View management](../../painting-app-ui/view-management.md) for the zoom steps, rotation steps and mirroring top to bottom.
3. [2. Layers, eraser and undo](../painter/2-layers-and-undo.md).
4. [3. Pressure and smoothing](../painter/3-pressure-and-smoothing.md), with [Pressure curves](../../processing-pen-data/pressure-curves/) for the curve itself.
5. From [4. Brushes and tools](../painter/4-brushes-and-tools.md): the round brush, [Each brush keeps its own settings](../painter/4-brushes-and-tools.md#each-brush-keeps-its-own-settings), the eraser in [Three ways to erase](../painter/4-brushes-and-tools.md#three-ways-to-erase), and [Speed](../painter/4-brushes-and-tools.md#speed).
6. [Performance](../performance.md), especially [Big brushes](../performance.md#big-brushes-the-worst-case-is-the-largest-size) and [Once per frame](../performance.md#part-2-draw-once-per-frame).
7. [The app shell](../../painting-app-ui/app-shell.md): the layout you build now and every later stage fills in, and the keys artists expect.
8. [Implementation order and testing](implementation-order.md), especially [Documents from stage 2A](implementation-order.md#documents-from-stage-2a).
9. [Architecture](../architecture.md): the three layers (document model, interaction model, presentation). Put the first two in `shared/` from now on, keep keys and widgets in the presentation, and add check AR2 (no platform below the top layer) to your checks.

## The screen

**The window is given.** Start from the ready-made shell for your platform: the [web shell](../reference-shell/), or on Windows the [Avalonia shell](../../build-a-pen-windows-app/reference-shell/). Copy it into your repository unchanged and build the app **behind** it, through [the contract between the shell and the app](../../painting-app-ui/shell-spec/contract.md). Its sizes, menus, keys, themes and icons come from [the shell spec](../../painting-app-ui/shell-spec/). Where this page and the shell spec differ about the window, the shell spec wins; this page says what the app does. If the shell is wrong for your app, do not patch it: say so in your step's comment, and on [devnotes #117](https://github.com/TheSevenPens/devnotes/issues/117).

What the shell shows, and later stages fill in without moving anything: a menu bar, a tab strip, a **left dock** (tools, tool options, color), the canvas, a **right dock** (layers), and a status bar with the view controls ([The app shell](../../painting-app-ui/app-shell.md)). In 2A the menus are nearly empty, the tab strip shows the one document's name (_Untitled_), and the controls in the docks are plain. Two things are built now because they are expensive to add later: every color the interface uses is a **theme variable**, with light and dark themes and _System_ ([Themes](../../painting-app-ui/app-shell.md#themes)), and tool buttons are **icons**, with their names in tooltips ([Icons](../../painting-app-ui/app-shell.md#icons)).

```
┌─────────────────────────────────────────────────────────────────────────────────────┐
│ Edit   View   Help                                                                   │
├─────────────────────────────────────────────────────────────────────────────────────┤
│ [ Untitled ]                                                                         │
├──────────────────────────┬─────────────────────────────────────┬────────────────────┤
│ ▾ TOOLS  [✎][⌫]          │                                     │ ▾ LAYERS   [+] [🗑] │
│ ▾ TOOL OPTIONS           │                                     │ 👁 Layer 3     100% │
│ Size     [====•---] 16   │                                     │ 👁 Layer 2 ◀   100% │
│ Opacity  [=======•] 100% │         Drawing canvas              │ 👁 Layer 1     100% │
│ Curve low [0] high [100] │   largest area, ready to draw       │ Opacity [=====•]   │
│   bend [0]               │                                     │                    │
│ Smoothing [▾] amount [ ] │                                     │                    │
│ P. smoothing [▾] [ ]     │                                     │                    │
│ Taper [ ] end ☐          │                                     │                    │
│   min width [ ]          │                                     │                    │
│ ▾ COLOR  [■]             │                                     │                    │
├──────────────────────────┴─────────────────────────────────────┴────────────────────┤
│ 67% · 0° · flipped H · Layer 2 · 4000 × 3000 · undo 12.5 MB │ Fit 100% − + ⟲ [0°] ⟳ ⇋ ⇅ │
└─────────────────────────────────────────────────────────────────────────────────────┘
```

The shell draws the controls from your app's snapshot: each tool option is a setting row (label, slider, number), and at 2A the color is a plain swatch with a hex field. 2B switches on the shell's full brush panel and color picker; the window stays as it is.

## Every element

### Menu bar

| Menu | Items in 2A                                                                                                                                                                                                                                                                                                                        |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| File | Quit (Ctrl+Q): asks first if there are unsaved changes. The shell runs it; in a browser tab it says the tab must be closed in the browser                                                                                                                                                                                          |
| Edit | Undo (Ctrl+Z), Redo (Ctrl+Shift+Z or Ctrl+Y)                                                                                                                                                                                                                                                                                       |
| View | Fit (Ctrl+0), 100% (Ctrl+1), Zoom in (Ctrl+plus), Zoom out (Ctrl+minus), Rotate left, Rotate right, Reset rotation, Mirror left–right, Mirror top–bottom; **Theme: System, Light, Dark**, with a check beside the one in use, kept as a preference. System follows the operating system, and changes with it while the app is open |
| Help | _Notes and known limitations_                                                                                                                                                                                                                                                                                                      |

Menus show each item's shortcut, close with Escape or a tap outside (which never paints), and open where they can be seen and tapped ([The app shell](../../painting-app-ui/app-shell.md#rules-that-keep-the-canvas-still)).

### Status bar

Left: zoom, angle, whether the view is mirrored, the current layer, the document size, and the memory undo holds. Right, the view controls:

| Element           | What it does                                                                                                                                                                           |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fit, 100%         | Fit the document in the view; show it at exactly one document pixel per device pixel ([The view](../painter/1-view.md))                                                                |
| −, +              | Step down and up through fixed zoom levels that always pass through exactly 100% ([View management](../../painting-app-ui/view-management.md)); the mouse wheel zooms about the cursor |
| Rotate ⟲ ⟳, angle | Rotate the view in 15° steps about the centre; the angle field takes a number; a reset returns to 0°                                                                                   |
| Mirror ⇋ ⇅        | Mirror the view left to right, top to bottom. The view only: the picture is not changed                                                                                                |

### Tools

| Element       | What it does                                                                                                                                                                                                    |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Brush, Eraser | Choose the round brush or the eraser. Each keeps its own size, opacity, curve, smoothing, taper and minimum width; switching brings them back                                                                   |
| `B`           | The brush                                                                                                                                                                                                       |
| `E`           | **Tap**: switch to the eraser and stay (tap again, or `B`, to go back). **Hold**: the eraser only while the key is down, then back to the brush ([Tap or hold](../../painting-app-ui/app-shell.md#tap-or-hold)) |

### Drawing canvas

The largest area, ready for a first stroke the moment the page opens. Everything from Part 1 and Part 2 applies: the pen paints exactly under its tip in every view, tilt turns with the view, 100% is exact, zoomed-in pixels are crisp squares.

* **Space + drag** pans. `[` and `]` change the current brush's size **in proportion**: about 10 to 15% per press, at least 1 pixel ([Keys artists expect](../../painting-app-ui/app-shell.md#keys-artists-expect)).
* A stroke on a **hidden layer** does nothing and says why in a short message next to the canvas.
* The **pen's eraser end** uses the Eraser brush while it touches; the chosen brush is unchanged for the next stroke.
* A mouse paints at full pressure; touch does nothing.
* **Ink is drawn once per frame.** Collect samples as they arrive and draw them in the next `requestAnimationFrame`, not in the event handler ([why](../performance.md#part-2-draw-once-per-frame)).

### Tool options: the brush

| Element                         | What it does                                                                                                                                                                                                                 |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Size                            | 1 to 300 document pixels. Slider and a number you can type                                                                                                                                                                   |
| Opacity                         | **Brush opacity**. A stroke at 20% stays at 20% where it crosses itself; a second stroke over it gives 36% (0.2 + 0.8 × 0.2)                                                                                                 |
| Curve                           | The pressure curve as three numbers: where output starts (dead zone), where it is full, and the bend ([The pressure curve](../painter/3-pressure-and-smoothing.md#the-pressure-curve)). Per brush                            |
| Smoothing                       | Per brush: Smoothing (None, Basic, Pulled string) with an Amount, and pressure smoothing (None, Basic) with its own Amount ([Three modes and one amount](../painter/3-pressure-and-smoothing.md#three-modes-and-one-amount)) |
| Taper, end taper, minimum width | As in [Taper and minimum width](../painter/3-pressure-and-smoothing.md#taper-and-minimum-width). A tapered end must join up at every size, up to 300 px                                                                      |

### Color

A plain color field, in its own section.

### Layers

Topmost first. A document of **4000 × 3000** with three layers to start with ("Layer 1" to "Layer 3"), the middle one selected, on white paper.

| Element | What it does                                                |
| ------- | ----------------------------------------------------------- |
| Row     | Visibility (👁), the name, the opacity. Click to select     |
| +       | New empty layer above the current one; one undo step        |
| 🗑      | Delete the current layer; one undo step restores it exactly |
| Opacity | Slider for the selected layer. One drag is one undo step    |

### Documents

The app is built for several documents from the start, and shows one ([Documents from stage 2A](implementation-order.md#documents-from-stage-2a)). A **document manager** in `shared/` holds the documents and knows which is in front. Each document has its own size, layers, history, view and saved position; the brushes, colors and panels are the app's. Every command and control acts on the document in front, found when it runs. There are no tabs and no way to make a second document from the interface yet: that is 4A.

## Freehand paths

On every platform, [reconstruct curves](../../processing-pen-data/curve-reconstruction.md) in the shared engine before spacing dabs for Round and the Eraser. This also applies with smoothing off. Preserve straight geometry for explicit line tools. Reuse the path for later freehand brushes and vector capture.

## Left for 2B

The File menu, the shortcut registry and _Help → Keyboard shortcuts_, Backspace to clear, Airbrush, Pencil, the eyedropper, painting or erasing with any brush, hardness, the brush settings panel and its curve editor and preview, the color picker and favorites, reordering, renaming, duplicating, clearing and locking layers, alpha lock, thumbnails, import, export, Tab to hide the panels, the zoom menu, the unsaved-changes warning.

## Known limitations

As well as stage 2's:

* Plain browser controls, and only the Round brush and the Eraser: the real interface and the other brushes come in 2B.
* No locks, reordering, renaming, import or export: 2B.
* Layers are 8 bits per channel: very faint color built up over many strokes can come out slightly off ([Layers, eraser and undo](../painter/2-layers-and-undo.md#how-big-is-a-document)).

## How it is checked

1. **The guide's checks** for what 2A builds: V1 to V13, L1 to L7, Q1 to Q6, and T5 for Round and the Eraser (each brush's own curve; the eraser end leaves the chosen brush alone). At display scales 1, 1.25, 1.5, 2, 2.25 and 3, with script-made events and trusted DevTools Protocol input, plus a screenshot check that 100% is exact (V9). For each important check, show it fails when the thing it guards is broken. **Rerun stage 1's checks** too.
2. **Tests that combine features**, each written and passed:
   * **Freehand curves.** Run [CR1 through CR3](../../processing-pen-data/curve-reconstruction.md#checks-for-every-platform). Bypass reconstruction to prove CR1 detects faceting.
   * **Opacity:** a 20% round stroke crossing itself stays at 20%; a second 20% stroke over it gives 36%, on a layer at 50% opacity, rotated 30° and flipped.
   * **Eraser through the view:** paint on two layers, then erase the top one through a rotated, mirrored view with the eraser end. The lower layer shows through, exactly where the pen was; the brush is Round again afterwards.
   * **History across edits:** paint on a layer, add a layer above, paint on it, change its opacity, hide the lower one, delete the top one. Undo and redo each step; compare pixels, layer order and selection each time.
   * **Brush independence:** set Round's curve to 10% and 80% with no bend, change the Eraser's, return to Round. At 5%, 45% and 80% pressure, a 32-pixel Round brush paints 0, 16 and 32 pixels wide. Check the pixels, not only the controls.
   * **Two documents:** with the panels already built, the test makes a second document of an odd size (1001 × 777) through the document manager, and brings it to the front. Painting, changing a layer's opacity, adding and deleting a layer, and undo each act on the second document; the first is unchanged, pixel for pixel, in its layers and its history. Switching back shows the first exactly as it was, view included.
   * **Brush keys:** `]` five times from 20 px and five times from 100 px grows each by roughly the same proportion (both stay below the 300 px maximum, so the comparison is fair); from 3 px each press adds at least 1 px; from 300 px, `]` stays at 300 and `[` shrinks it; a quick tap of `E` leaves the Eraser chosen and `B` brings back the brush with its own settings; holding `E`, drawing a stroke, then releasing erases with that stroke and leaves the brush chosen.
   * **The shell's checks:** C1 to C15 of [the shell spec](../../painting-app-ui/shell-spec/#conformance-checks) pass with your app behind the shell, in both themes: on the web with the shell's `conformance.mjs --root <your repository> --page /stage-2a/`, on Windows with `PenShell.Conformance` in your test project. They include the canvas holding still, menus inside the window, and a tap that closes a menu never painting.
3. **Undo over a long session:** the [long-session test](../painter/2-layers-and-undo.md#a-long-session-test) at 4000 × 3000, promising at least the last 50 edits, and once more under a budget small enough to force dropping.
4. **The** [**evaluation checklist**](../checklist.md), the items that apply to what 2A builds, including M29 to M35, M37 to M39, M49 and M50.
5. **Speed**, in the [performance log](../performance.md), on the 4000 × 3000 document at a 2.25 display scale: PF6 and PF7, the fast stroke at Fit and at 200% with each brush, and **PF8**, Round and the Eraser at 300 px. Report each second of PF8 separately, and the pen-up frame on its own. 2A is the first painter on the full document, so it also runs the **speed gate** once: five trials in a row and the sustained minute ([Which checks to run, when](implementation-order.md#which-checks-to-run-when)).
6. **The page starts** from disk if your page can (see [Before anything else](../0-is-pen-data-arriving.md#before-anything-else-the-page-and-how-it-is-opened)), through the development server, and on GitHub Pages (E1 to E4), and the launcher's links work.
7. **A real pen, at the end of the run:** RP1, RP2, RP4, RP5, RP7, RP8 and RP9 of Part 2's [real-pen test](../painter/4-brushes-and-tools.md#real-pen-test-required), with the Round brush and the Eraser. A person does this after 2B, not now: tag `stage-2a-done` when the automated checks pass, and show the real-pen status as pending on the launcher.

Log the time spent building and the time spent verifying separately for each group of features.
