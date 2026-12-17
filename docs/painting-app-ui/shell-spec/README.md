---
description: >-
  The precise specification of a painting app's user interface, shared by every
  framework - the window's regions and their sizes, every menu and command, what
  each dock holds in what order, the surfaces
---

# The shell spec

> **Draft 1, December 2026.** Step 1 of [devnotes #117](https://github.com/TheSevenPens/devnotes/issues/117). It turns [The app shell](../app-shell.md) and the stage specs into numbers, lists and rules exact enough that two people, or two agents, in two frameworks build the same thing. Where this page and the stage specs disagree on how something **looks or where it is**, this page wins; on what it **does**, the stage spec wins.

## Why there is a spec

The guide is about the hard parts of a painting app: pen input, the display, brushes, undo, performance. Agents kept spending much of their time on the user interface instead, and each built it differently. The first Windows build ([devnotes #115](https://github.com/TheSevenPens/devnotes/issues/115)) worked, but its controls were far larger than a desktop painting app's, because the wireframes said where things go and not how big they are, and the framework's defaults were made for touch.

So the interface is now specified exactly, once, for every framework, and built **for** the agents: each framework gets a ready-made **shell** built to this page ([the web shell](../../build-a-pen-web-app/reference-shell/) and [the Avalonia shell](../../build-a-pen-windows-app/reference-shell/) so far). An agent builds what is behind it.

## Words used on this page

| Word         | Meaning                                                                                                                                             |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Shell**    | Everything in the window except the picture: menus, docks, controls, the status bar, the surfaces that open. Built once per framework, to this page |
| **App**      | Everything behind the shell: pen input, the canvas and what it shows, the document, brushes, undo, files. Built by the agent                        |
| **Contract** | The written list of what the shell asks of the app and what the app may ask of the shell ([contract.md](contract.md)). The only way the two talk    |
| **Region**   | One of the six fixed areas of the window (below)                                                                                                    |
| **Dock**     | A region at the side of the canvas, holding **sections**                                                                                            |
| **Section**  | A titled, foldable group of controls in a dock                                                                                                      |
| **Command**  | Something the artist can make happen, with an id, a label and perhaps keys: one row of [commands.json](commands.json)                               |
| **Surface**  | Something that opens over the window and closes again: a menu, a popover, a flyout panel, a dialog                                                  |
| **Unit**     | A device-independent pixel: a CSS pixel on the web, a DIP in Avalonia and WinUI. Every size on this page is in units at 100% display scale          |
| **Token**    | A named size or color in [tokens.json](tokens.json). Shells read sizes and colors from the tokens, never from their own constants                   |

## The three files every shell reads

* [**tokens.json**](tokens.json): every size, text size, color (dark and light) and icon name.
* [**commands.json**](commands.json): every command, with its menu, place in the menu, keys, the stage that adds it, and the condition that enables it.
* [**icons.json**](icons.json): one path per icon, on a 24-unit grid, drawn as a 1.8-unit line in the text color, so the icons look the same in every shell.

A shell loads them as they are. A change to the interface is a change to these files first, then to each shell; the conformance checks (below) compare every shell with the files.

**The benchmark** has its own spec page and files, supplied with every shell: [The benchmark](benchmark.md), with its workloads and limits in [benchmark.json](benchmark.json) and its recorded strokes in [strokes/](strokes/). Apps add two small things to the contract for it: `revision` in the snapshot, and `frameWork(ms)` after each frame.

## The window

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ File  Edit  Layer  Select  View  Help                                    28  │ menu bar
├──────────────────────────────────────────────────────────────────────────────┤
│ [ Untitled • × ] [+]                                                     30  │ tab strip
├──────────────────┬──────────────────────────────────────┬────────────────────┤
│ left dock   240  │                                      │ right dock    240  │
│ ▾ TOOLS          │                                      │ ▾ LAYERS  [+][⧉][🗑]│
│ ▾ BRUSH OPTIONS  │             the canvas               │ blend · clip       │
│ ▾ COLOR          │      (the app's; the shell only      │ opacity            │
│                  │       gives it the space)            │ layer rows         │
│                  │                                      │                    │
│                  │                                      │ Painting on (3A)   │
├──────────────────┴──────────────────────────────────────┴────────────────────┤
│ zoom · angle · brush · layer · memory          progress │ view controls  28  │ status bar
└──────────────────────────────────────────────────────────────────────────────┘
```

| Region     | Size (units)                                    | Holds                                                                     |
| ---------- | ----------------------------------------------- | ------------------------------------------------------------------------- |
| Menu bar   | full width × 28                                 | The menus, in the order of `menus` in commands.json                       |
| Tab strip  | full width × 30                                 | One tab per open document; **+** (from 4A)                                |
| Left dock  | 240 × the rest (the artist can widen it to 480) | Sections: Tools, Tool options, Color                                      |
| Canvas     | everything left                                 | The app's drawing surface (the canvas host, below)                        |
| Right dock | 240 × the rest (the artist can widen it to 480) | Section: Layers, with the dock's whole height                             |
| Status bar | full width × 28                                 | Left: what the artist works with. Then progress. Right: the view controls |

**Measured at the reference window, 1240 × 800 units of client area** (the inside of the window, without borders the operating system draws), with no saved preferences, every default section open and the default text size, the canvas is at least **744 × 700**. Each dock and bar is exactly its size, ±1. Borders between regions are 1 unit, in the `border` color.

**The canvas never moves or changes size** except when the window does, panels are hidden (Tab), or the artist drags a dock's edge. Folding a section, switching tools, opening a surface, a notice, a longer status line or a new layer row change nothing outside their own region.

**Smaller windows, down to 960 × 600:** the docks keep their widths and scroll vertically on their own; the menu bar, tab strip and status bar keep their heights; nothing is cut off sideways; the canvas takes what is left. Larger text (the platform's text-size setting): the same, with rows growing to fit their text.

**Resizing the docks** (from 2A; the Mac run's, after Seven's Cintiq session). Each dock's inner edge is a drag handle 7 wide, with a short grip line in the middle and a left-right cursor. Dragging it widens the dock from 240 up to 480; double-clicking it puts the dock back to 240. Each dock's width is kept between sessions. The canvas always keeps at least 320 (`regions.canvasWhileResizing`): when the window is too narrow for both widths, the docks shrink together toward 240, in proportion to how much each was widened, and grow back when the window widens. Hidden panels (Tab) come back at their widths. Wider docks let the setting rows' sliders, the color wheel and the blend mode names grow; nothing else in them changes.

### Stage 1 is different

The stage 1 pen tester is a diagnostic page, not a painting app, and keeps its own layout, measured at **960 × 680**: one toolbar 40 high (the input source, the brush and Clear, on one line), a right panel at most 264 wide holding every readout and the pressure chart without scrolling, and the canvas at least 696 × 640. It uses the same tokens.

### What each stage shows

There is **one** shell. A stage shows what its commands and sections need, and nothing moves when the next stage adds more:

* a **command** appears from the `stage` given in commands.json;
* a **menu** appears when it has at least one command at the current stage (so 2A has File, with only Quit, then Edit, Layer, View and Help);
* a **section** and each **control** in it appear from the stage the inventories below give.

## Menus and commands

The full command list is [commands.json](commands.json). The menus it gives, with the stage that adds each item:

| Menu   | Items, in order (a rule marks each separator)                                                                                                                                                                                                                                                                                                                                                                                                                |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| File   | New… (Ctrl+N) \[4A] · Open… (Ctrl+O) \[4B] · Open image… \[4A] · Open recent \[4B] ── Save (Ctrl+S) \[4B] · Save as… (Ctrl+Shift+S) \[4B] ── Import layer… \[2B] · Export PNG on paper… \[2B] · Export PNG with transparency… \[2B] ── Close (Ctrl+W) \[4A] ── Quit (Ctrl+Q) \[2A]                                                                                                                                                                           |
| Edit   | Undo (Ctrl+Z) \[2A] · Redo (Ctrl+Shift+Z, Ctrl+Y) \[2A] ── Cut (Ctrl+X) \[3C] · Copy (Ctrl+C) \[3C] · Paste as new layer (Ctrl+V) \[3C] ── Clear (Backspace, Delete) \[2B] · Transform (Ctrl+T) \[3C]                                                                                                                                                                                                                                                        |
| Layer  | New layer \[2A] · New vector layer \[5A] · New group \[3A] · New adjustment layer \[3A] ── Duplicate \[2B] · Rename… \[2B] · Delete \[2A] ── Merge down (Ctrl+E) \[3A] ── Clip to layer below \[3A] · Alpha lock \[2B] · Hide or show \[2A] · Lock or unlock \[2B] · Isolated group \[3A] · Reference layer \[5A] ── Add layer mask \[3A] · Disable or enable mask \[3A] · Apply mask \[3A] · Wrap in new group \[3A] · Rasterize \[5A] ── Clear layer \[2B] |
| Select | All (Ctrl+A) \[3C] · None (Ctrl+D) \[3C] · Reselect (Ctrl+Shift+D) \[3C] · Invert (Ctrl+Shift+I) \[3C] ── Grow… \[3C] · Shrink… \[3C] · Feather… \[3C] ── Hide selection outline \[3C]                                                                                                                                                                                                                                                                       |
| View   | Fit (Ctrl+0) \[2A] · 100% (Ctrl+1) \[2A] · Zoom in (Ctrl+=, Ctrl+Plus) \[2A] · Zoom out (Ctrl+-) \[2A] ── Rotate left (4) \[2A] · Rotate right (6) \[2A] · Reset rotation (5) \[2A] ── Mirror left–right (M) \[2A] · Mirror top–bottom \[2A] · Show vector paths \[5A] ── Hide panels (Tab) \[2B] · Next document (Ctrl+Tab) \[4A] · Previous document (Ctrl+Shift+Tab) \[4A] ── Theme: System \[2A] · Theme: Light \[2A] · Theme: Dark \[2A]                |
| Help   | Keyboard shortcuts (?) \[2B] · Notes and known limitations \[2A] · Storage \[4B]                                                                                                                                                                                                                                                                                                                                                                             |

| Command                        | Keys            | Stage |
| ------------------------------ | --------------- | ----- |
| Brush                          | B               | 2A    |
| Eraser                         | E (tap or hold) | 2A    |
| Eyedropper                     | I               | 2B    |
| Eyedropper while held          | Alt (held)      | 2B    |
| Select                         | S               | 3C    |
| Fill                           | G               | 3C    |
| Move and transform             | V               | 3C    |
| Shape                          | U               | 5B    |
| Object                         | O               | 5B    |
| Control point                  | P               | 5B    |
| Pan while held                 | Space (held)    | 2A    |
| Smaller brush                  | \[              | 2A    |
| Larger brush                   | ]               | 2A    |
| Brush settings…                | (button only)   | 2B    |
| Swap foreground and background | X               | 2B    |

**Rules for every menu:**

* Items in the order of the file, in groups by `group`, with a separator between groups.
* Each item shows its first shortcut, right-aligned, in the `textMuted` color, written the platform's way (Ctrl+Shift+Z on Windows and Linux, ⇧⌘Z on macOS).
* **Toggles and choices show a check** when on (the theme in use, Mirror left–right while mirrored).
* **Disabled items stay in the menu**, greyed, with the reason in their tooltip ("Nothing to undo"). The app gives the reason through the contract.
* **Submenus** open to the side on hover, a tap or the right arrow key.
* Item height 26; minimum menu width 200; padding 4 above and below the list; the menu's corners `radius`, its border `border`, a shadow.
* Keyboard: the arrow keys move, Enter runs, Escape closes one level, the access letter of a menu's name opens it with Alt (Windows and Linux).
* A menu **floats above everything and stays inside the window**: it opens below its menu name, or above if there is no room, and moves left if it would leave the window.

**Rules for every command:**

* **Defined once,** in commands.json, and run from anywhere by its id: a menu item, a button, a key, the layer menu, a script in a test.
* **No two commands share a key** where both could be enabled at once. A shell checks this at startup and reports a clash as a failure (C9).
* **Keys are ignored while the artist is typing** in a text field, and only then: not in sliders, check boxes or buttons.
* **Keys that work held** (`held`: Space, Alt) work only while down. The Eraser (`hold`) works two ways: a **tap** (shorter than 250 ms with nothing drawn) switches to it and stays; a **hold** uses it only while the key is down, then goes back.
* **A disabled command does nothing** from any source, and says why if it came from a key ("Nothing to undo", as a canvas notice).
* **Help → Keyboard shortcuts** lists every command at the current stage, grouped by menu, searchable, from the file.

## The left dock

Three sections, in this order. Each section: a header 28 high (the title in `sectionHeader` text, a fold triangle before it, header buttons at its right), then its contents, with `dockPadding` at the sides and `sectionGap` between sections. Folding hides the contents; the header stays.

### Tools

| Order | Control            | Stage | Notes                                                                |
| ----- | ------------------ | ----- | -------------------------------------------------------------------- |
| 1     | Brush              | 2A    | Icon button, 28 × 28, icon 16. Tooltip "Brush (B)"                   |
| 2     | Eraser             | 2A    | "Eraser (E)"                                                         |
| 3     | Eyedropper         | 2B    | "Eyedropper (I)"                                                     |
| 4     | Select             | 3C    | Remembers the last of rectangle, ellipse, lasso, polygon, magic wand |
| 5     | Fill               | 3C    |                                                                      |
| 6     | Move and transform | 3C    |                                                                      |
| 7     | Shape              | 5B    |                                                                      |
| 8     | Object             | 5B    |                                                                      |
| 9     | Control point      | 5B    |                                                                      |

A row of icon buttons with `gap` between them, wrapping to a second row when needed (7 fit in a row in 240 units). The current tool has the `selected` background and an `accent` border; the space for that border is always reserved, so selecting never moves anything.

### Tool options

The title says what the options are for: **Brush options** for the brush and eraser, **Select options**, **Fill options** and so on. Its contents change with the tool; its height may change, which is why it sits above Color and never pushes the canvas.

**Brush options (2A, then 2B):**

| Order  | Control                                      | Stage                      | Notes                                                                                                                                                                                                                                                                                                |
| ------ | -------------------------------------------- | -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| header | Brush settings (gear)                        | 2B                         | A small icon button (24, the `settings` icon) at the right of the header; opens the brush settings flyout. The Mac run's: the text link took room the header needs                                                                                                                                   |
| 1      | The brushes: Round, Airbrush, Pencil, Eraser | 2B                         | Icon buttons, as the tools. 3B adds Smudge and Blender                                                                                                                                                                                                                                               |
| 2…     | The **promoted settings**                    | 2A (fixed) / 2B (promoted) | One setting row each (below). 2A shows the fixed list from the 2A spec; 2B shows each brush's promoted set: size and opacity by default, and _Spray while held still_ for the Airbrush                                                                                                               |
| last   | Paint / erase                                | 2B                         | A two-part switch, 28 high, icons, **at the panel's right edge, below the promoted settings**. Its icons are the brush icons' size, so directly under them at the left it reads as more brushes; at the right, after the settings, it reads as an option of the current brush. Hidden for the Eraser |

**A setting row** is 28 high: the label (text `body`, `textMuted`, at the left, 64 wide), a slider filling the middle, and an editable number field 48 wide at the right, with the value's unit if it has one. The number is always visible and editable; test it with the widest value, sign included. A check box setting is the label and the box; a choice setting is the label and a drop-down 24 high.

**A setting a sensor can drive** (from 3B, when the app gives the setting `dynamics`) ends in a **DYN** button, 48 × 24, after the unit: _DYN_ with a plain border when no sensor drives it, _DYN ✓_ highlighted when one does, with the tooltip "Size dynamics · Pressure". The label narrows to 52 so the slider keeps its room. The button opens the [dynamics popup](./#dynamics). Pinning a setting to the dock pins its DYN too.

**A mode and an amount** (`modeAmount`, smoothing) share one row: the label, a drop-down 66 wide with the modes (_Off_, _Basic_, _Pull_), then the slider and number as in any row. _Off_ keeps the amount for later. A mode may have its own range and unit: Pulled string shows the same amount as a length in screen pixels, 0 to 50 in half-pixel steps.

**Keep the rows when the tool changes.** Most brushes share settings (Size, Opacity). When the tool or brush changes, give the rows already shown the new brush's values and ranges, and build rows only for settings that were not shown before. Do not rebuild the panel on every switch: in the Windows track's first run, rebuilding ten controls on each switch made the first stroke after it late in every trial ([devnotes #115](https://github.com/TheSevenPens/devnotes/issues/115)). Check C13 tests it.

### Dynamics

The dynamics popup (from 3B) edits how a sensor drives one brush characteristic. It opens from a DYN button, in the dock or in the brush settings flyout, beside the flyout if it is open (else beside the left dock), level with the button. 280 wide, corners 10:

1. The title names the **characteristic first**: _Size dynamics_. A close button at the right.
2. **Sensor**: a drop-down: _Dynamics off_, Pressure, Tilt amount, Tilt direction, Twist, Speed, Random (the app gives the list). Each brush remembers one sensor per characteristic.
3. **The curve**, 190 square, input across and output up, on a 4 × 4 grid. Two dots sit **on the curve**: the bottom one is the low threshold (below it the output is 0), the top one where the output reaches full strength. Each drags sideways only; a press in the lower half takes the bottom dot, in the upper half the top one.
4. **Bend**, a setting row, −100 to 100%, shapes the curve between the dots.
5. **Reset**: the full range and a straight response.
6. Rows the app adds for this characteristic only, such as **Minimum size** (a pixel floor for nonzero diameters, taper included) under Size.

Another DYN button switches the popup to its characteristic. Escape, the close button or a tap outside closes it. Nothing in it adds a history step.

### Color

| Order | Control                                         | Stage                                                                                                                                                                                                                                                                      | Notes                                                                                                                                                                                         |
| ----- | ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | Foreground and background swatches, swap, reset | 2A: one plain color field; 2B: the swatches 38 × 32, the background's offset 26 right and 22 down under the foreground's; swap (X, a small icon button) above the background's corner; a small black-and-white button below the foreground's that resets to black on white | **A tap on either swatch opens the color flyout** for that color (below). The Mac run's: one wheel always in the dock could only edit the foreground                                          |
| 2     | Hex field                                       | 2B                                                                                                                                                                                                                                                                         | 100 wide, at the panel's right edge, level with the swatches                                                                                                                                  |
| 3     | Hue ring and triangle                           | 2B                                                                                                                                                                                                                                                                         | `dockDiameter` (128) across at the dock's 240, centred, growing with the dock (64% of the room the full wheel's margins leave); 200 in the color flyout ([Color picker](../colour-picker.md)) |
| 4     | R, G, B                                         | 2B                                                                                                                                                                                                                                                                         | Three number fields on **one row**                                                                                                                                                            |
| 5     | Favorites                                       | 2B                                                                                                                                                                                                                                                                         | 8 swatches of 24, on one row, with `gap` between; a small label _Favorites_ above. Shared by the dock and every color flyout                                                                  |

**The color flyout** (2B) edits one color: the foreground, the background or the paper. It opens beside what was tapped, 300 wide, with the color's name as its title, its swatch and hex, the full wheel, R, G, B and the favorites.

## The right dock: Layers

| Order  | Control                                   | Stage              | Notes                                                                                                                 |
| ------ | ----------------------------------------- | ------------------ | --------------------------------------------------------------------------------------------------------------------- |
| header | New layer (+), Duplicate (⧉), Delete (🗑) | 2A (+, 🗑), 2B (⧉) | Icon buttons 24 × 24 in the header. From 3A, + has a small menu arrow: layer, group, adjustment; 5A adds vector layer |
| 1      | Blend mode, Clip                          | 3A                 | A drop-down filling the row, and a Clip toggle 24 high                                                                |
| 2      | Opacity                                   | 2A                 | A setting row, for the selected layer                                                                                 |
| 3      | The layer rows                            | 2A                 | Top of the stack first. Scrolls on its own if longer than the dock                                                    |
| 4      | Painting on: Layer, Mask                  | 3A                 | A two-part switch, at the bottom of the dock                                                                          |

**A layer row** is 40 high, the full width of the list:

| Part                                          | Size                                                                  | Stage                 |
| --------------------------------------------- | --------------------------------------------------------------------- | --------------------- |
| Grip (drag to reorder)                        | 12 wide                                                               | 2B                    |
| Visibility                                    | 20 × 20 icon toggle                                                   | 2A                    |
| Lock                                          | 20 × 20                                                               | 2B                    |
| Alpha lock                                    | 20 × 20                                                               | 2B                    |
| Thumbnail                                     | 40 × 30, the checkerboard under transparent pixels                    | 2B                    |
| Mask thumbnail                                | 30 × 30, beside the layer's                                           | 3A                    |
| Name, and below it the blend mode and opacity | the rest; the name in `body`, the second line in `small`, `textMuted` | 2A (name and opacity) |

**From 3A the second line is two small buttons.** The blend mode, in the `accent` color, opens the blend menu: hovering a mode previews it on the canvas, choosing it keeps it (one history step), and closing the menu without a choice puts the old mode back. In a 240 dock it shows a short form (N, M, CB, SL…); when the dock is wide enough it shows the full name. The percentage selects the layer and puts the cursor in the Opacity field. An isolated group shows its blend mode; a pass-through group shows _Pass_.

Groups add a fold triangle and indent their children by 16 units a level, for the first **three** levels; deeper levels stay at the third. Clipped layers are indented with a marker; markers (Reference, vector) sit after the name.

**Moving layers by dragging** (from 2B): the grip, the thumbnail or the name, once the pen has moved 4 units (a tap still selects). Over the top or bottom quarter of a row, a thin line shows where the layer will go, and it is reordered there. Over the middle half of a **group's** row, the whole row lights up: the layer goes **into** that group, as its top child, and the group unfolds. _Move out of group_ is in the layer menu. Seven found group membership unclear until the Mac run drew the two drops differently. The selected row has the `selected` background and an `accent` border, with the border's space always reserved. The paper is the last row: its visibility, a swatch and _Paper_. **Tapping the swatch opens the paper color flyout:** the color flyout for the paper, beside the swatch; its changes go to `setValue('paper.color', hex)`. Hidden, the app shows the transparency checkerboard inside the document's edges.

**The layer menu** opens on a right-click, the pen's barrel button, or a long press of 500 ms on a row. It selects the row first. Its items are the Layer commands that apply to one layer, in commands.json's order and groups, from _Duplicate_ on ([Layer management](../layer-management.md#the-layer-menu)).

## The status bar

| Order  | Part                                                                                      | Stage              | Notes                                                                                                                                                                                                                                                                                                                                                                            |
| ------ | ----------------------------------------------------------------------------------------- | ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Left   | **Document size**, then zoom · angle · mirrored · brush and size · current layer · memory | 2A                 | One line of `small` text, `textMuted`, fields separated by ·. The **document's exact size comes first**, as `4000 × 3000 px`, from the snapshot's `documentSize`, so it is always there: without it, a picture that looks wrong (pixelated edges, for example) has no visible explanation. The rest the app supplies. Never wraps; cut with an ellipsis at the right if too long |
| Middle | Progress                                                                                  | 4B                 | _Saving shading.ora… 60%_, with a bar 80 wide; absent when nothing runs                                                                                                                                                                                                                                                                                                          |
| Right  | Fit · 100% · − · zoom menu · + · ⟲ · angle field · ⟳ · ⇋ · ⇅                              | 2A (zoom menu: 2B) | Buttons 24 high; the zoom menu a drop-down 64 wide with the levels 25, 33, 50, 67, 100, 150, 200, 300, 400, 800%; the angle field 48 wide; double-clicking it resets to 0°                                                                                                                                                                                                       |

## Surfaces that open

| Surface            | Opens                                                                                  | Where                                                                                                                      | Closes on                                        | Stage |
| ------------------ | -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ | ----- |
| **Menu**           | A menu name, a ▾ button, right-click                                                   | Below its opener, inside the window                                                                                        | Escape, a choice, a tap outside                  | 2A    |
| **Popover**        | A small control: the zoom menu, the + menu                                             | Beside its opener                                                                                                          | The same                                         | 2B    |
| **Flyout panel**   | The gear (brush settings), a color swatch (the color flyout), an adjustment's settings | Beside the left dock (or beside the swatch), over the canvas's edge, 300 wide, as tall as needed up to the canvas's height | ✕, Escape, a tap outside                         | 2B    |
| **Dynamics popup** | A DYN button                                                                           | Beside the brush settings flyout if open, else beside the left dock; 280 wide                                              | ✕, Escape, a tap outside, another DYN (switches) | 3B    |
| **Dialog, modal**  | Keyboard shortcuts, notes, a new document, a question                                  | Centred over the window, the rest dimmed and blocked                                                                       | Its buttons, Escape (as Cancel)                  | 2A    |
| **Tooltip**        | Hover for 500 ms over anything with one                                                | Below the pointer, inside the window                                                                                       | Moving away, any input                           | 2A    |

Rules for every surface:

* **It floats above everything** and is placed and kept inside the window by the shell, never clipped by a dock.
* **A tap outside closes it and is used up by closing it.** No part of that contact, even if the pen drags before it lifts, reaches the canvas ([Closing a panel with the pen](../#closing-a-panel-with-the-pen)).
* **Opening and closing it changes nothing in the document**, the layer, the view or the brush.
* **Focus:** opening moves keyboard focus into it (the first control, or the dialog's default button); closing returns it to the control that opened it.
* **One at a time,** except a tooltip, a menu opened from inside a flyout, and the dynamics popup beside the brush settings flyout. Opening another closes the first.

**The brush settings flyout** (2B), as the Mac run settled it after Seven's sessions: the title (_Round settings_) and close at the top; the app's panel (a stroke preview) under it; then the **categories**, as buttons two to a row (the last alone across both columns if it is odd), and the current one highlighted; then the rows of that category, which alone scroll. The title, the preview and the categories never scroll away. The categories come from the settings' `group`, in the order they first appear; the Mac run's are **Basics** (size, opacity and the brush's own: hardness, flow, strength…), **Stroke** (spacing, scatter, taper), **Tip & texture**, **Smoothing** (position and pressure, each a mode and an amount) and **Symmetry**. A category with no settings for the current brush is not shown. The one chosen stays chosen. Each row starts with its eye (show it in the dock). Without groups, the rows are one list, as before.

## Telling the artist things

| Kind              | When                                                                            | Where and how                                                                                                                           | Stage |
| ----------------- | ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| **Canvas notice** | A refused action ("Sketch is locked"), a disabled command run from a key        | A short line in a rounded box over the top of the canvas, centred, for 3 seconds or until the next input; may name a layer to highlight | 2A    |
| **Status line**   | Always: what the artist works with                                              | The status bar's left part                                                                                                              | 2A    |
| **Progress**      | Work longer than half a second (saving)                                         | The status bar's middle part                                                                                                            | 4B    |
| **Error**         | Something failed that the artist must know (a file did not open, a save failed) | A modal dialog: what happened, in words the artist knows, and one _OK_                                                                  | 2B    |
| **Question**      | Unsaved changes, a destructive action                                           | A modal dialog with the choices as buttons, the safe one as the default                                                                 | 4A    |

No other kind. In particular, no pop-up for success, and nothing that steals focus while the pen is down.

## Themes and settings

* **Themes:** _System_, _Light_ and _Dark_, from the View menu (2A). The token colors give both; _System_ follows the operating system and changes with it while the app is open. The theme never changes the picture, only the interface and the area around the canvas.
* **Density:** the sizes on this page are the density. A framework whose controls are sized for touch by default is set to its compact density first (Avalonia: `FluentTheme { DensityStyle = DensityStyle.Compact }`), then sized to the tokens.
* **Preferences:** the theme, each section's folded state, each brush's promoted settings and the favorites are kept between sessions, through the contract's settings store. A damaged or unknown record falls back to the defaults. The window's size and position are kept by the shell.

## The canvas host

The shell gives the app one region, the canvas, and stays out of it:

* It hands the app a surface the exact size of the region, and tells it the size in units and in device pixels, and the display scale, at start and after every change ([contract.md](contract.md#the-canvas-host)).
* It **never** draws over the canvas, except surfaces that open and the canvas notice; never captures the pen on the canvas; never changes the canvas's size or position except as the window section says.
* Pen input on the canvas is the app's; the shell does not read it. Where a framework delivers input to the whole window, the contract says how contacts are owned ([Live input](../../build-a-pen-windows-app/2-live-input.md#starting-a-session) on Windows).

## Galleries

Every control the shell builds has a **gallery**: a page or window showing that control alone, with

* its width adjustable (210, 260, 320 and 380 units, and free);
* the theme switchable;
* its disabled state;
* sample data at its limits (the longest name, the widest number, an empty list);
* a live **event log** of everything the control reports.

Each control's checks run in its gallery first, outside the app.

## Conformance checks

Every shell is measured against this page by the same checks, at the reference window, in both themes, with no saved preferences. Each must be shown to fail when its fault is put back.

| Check | What it measures                                                                                                                                                                                                                                                     |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C1    | Region sizes: menu bar 28, tab strip 30, status bar 28, docks 240, each ±1; the canvas at least 744 × 700                                                                                                                                                            |
| C2    | Every command of the current stage with a menu is in its menu, in the file's order and groups, with its first shortcut shown; no other items                                                                                                                         |
| C3    | Every icon button has a tooltip with its label and shortcut, and the same text as its accessible name                                                                                                                                                                |
| C4    | Control sizes: section headers 28, setting rows 28, layer rows 40, icon buttons 28 (24 in the Layers header and status bar), menu items 26, each ±1                                                                                                                  |
| C5    | Every setting row shows its number field, and the widest value fits without clipping                                                                                                                                                                                 |
| C6    | The canvas does not move or resize when: switching tools, folding and unfolding every section, opening and closing every surface, adding ten layers, showing a notice, and putting a very long text in the status line                                               |
| C7    | Every surface opens inside the window, from every opener, including openers near the window's edges                                                                                                                                                                  |
| C8    | A tap outside a surface closes it and reaches nothing behind it                                                                                                                                                                                                      |
| C9    | No two commands share a key while both could be enabled                                                                                                                                                                                                              |
| C10   | The theme switch changes every token color and nothing in the canvas region                                                                                                                                                                                          |
| C11   | At the minimum window (960 × 600), every control can be reached by scrolling its dock, and nothing is cut off sideways                                                                                                                                               |
| C12   | Keys are ignored in text fields and work in sliders and buttons                                                                                                                                                                                                      |
| C13   | Switching tools and brushes, and changing a setting with the keys, updates the brush panel's controls in place: the same controls stay, with new values and ranges. Only a different set of settings builds new ones                                                 |
| C14   | The status bar starts with the document's exact size, `W × H px`, equal to the snapshot's `documentSize`                                                                                                                                                             |
| C15   | Paint / erase ends at the brush panel's right edge                                                                                                                                                                                                                   |
| C16   | Every slider's thumb is drawn whole inside the slider, with its middle on the slider's and on its row's number field, ±1 ([devnotes #159](https://github.com/TheSevenPens/devnotes/issues/159): a control can fit its row while its own template cuts the thumb off) |
| C17   | The app's part of the brush settings flyout ([the contract](contract.md), `brushSettingsPanel`) is inside the flyout; a drag on it neither closes the flyout nor adds a history step; it goes when the flyout closes. Passes when the app has none                   |

**The color panel's checks are the shell's too.** The shell draws the color panel, so the [color picker's](../colour-picker.md#checks) K3 (hex) and K4 (the wheel) are run with the shell's conformance checks, not left to the app. The second Windows run found the Avalonia shell failing both while C1 to C15 passed ([devnotes #148](https://github.com/TheSevenPens/devnotes/issues/148)).

C16, C17, K3 and K4 run in the Avalonia shell's `PenShell.Conformance` from December 2026; the web shell's `conformance.mjs` runs C1 to C15 for now.

## Platform conventions

The spec describes one shell, and most of it holds on every platform. Where a platform has a firm convention of its own for **where** a command lives or **which key** runs it, the platform's convention wins, and the command, its label and its stage stay as the spec gives them. People use an app on a platform the way that platform has taught them.

**macOS:**

* **The menu bar** is the Mac's, at the top of the screen, not a row in the window. The window has no menu row, and C1's menu bar height does not apply: the canvas gets the 28 points.
* **The app menu** comes first, named after the app, and holds **Quit** (⌘Q) and, when the app has them, About and Settings. File, Edit, Layer, Select, View and Help follow it, as commands.json orders them. **Help** keeps the Mac's search field, which macOS adds itself.
* **Keys:** Ctrl becomes ⌘ (Command) in every shortcut, so Ctrl+Z is ⌘Z and Ctrl+Shift+Z is ⇧⌘Z. Keys with no Ctrl stay as they are.
* **Close:** ⌘W closes the current document, as Close does on other platforms with Ctrl+W.

**Windows and Linux:** the spec as written.

**The web:** the spec as written, with the browser's reserved keys noted in [per framework](./#per-framework).

A conformance check that measures something a convention moved (C1's menu bar, say) is reported as _moved by the platform's convention_, not as a failure.

## Per framework

| Framework                                                                           | Notes                                                                                                                                                                                                                                                                                                                                                                                   |
| ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Web** (the first shell)                                                           | Units are CSS pixels. Tokens become CSS custom properties; surfaces use `position: fixed`; browser keys that cannot be taken (Ctrl+N, Ctrl+W, Ctrl+Tab in a normal tab) still have their menu items and buttons                                                                                                                                                                         |
| **Avalonia** ([the Avalonia shell](../../build-a-pen-windows-app/reference-shell/)) | Units are DIPs. Fluent theme at compact density, with its slider sizes set from the tokens. The shell's own buttons use a plain template of their own, so the Fluent theme's button styles cannot paint over them. Surfaces are drawn in a layer over the whole window, not as popups: they stay inside the window, and a transparent layer under them catches the tap that closes them |
| **AppKit** (macOS)                                                                  | Units are points. The menus are the Mac's own `NSMenu`, in the menu bar ([platform conventions](./#platform-conventions)). Docks, tabs and the status bar are AppKit views sized from the tokens; surfaces are views over the window's content, not separate windows. No shell is supplied yet: the first Mac run builds one ([the Mac track](../../build-a-pen-mac-app/))              |
| **WinUI 3**                                                                         | Units are DIPs. The default control styles are larger than the tokens: set the sizes through resources ([devnotes #117](https://github.com/TheSevenPens/devnotes/issues/117))                                                                                                                                                                                                           |
| **GPUI and others**                                                                 | Units are the framework's logical pixels. The spec is the same; how to meet it goes here when a shell is built                                                                                                                                                                                                                                                                          |
