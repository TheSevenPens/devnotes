---
description: >-
  The layout of a painting app's window - menu bar, tab strip, a left dock for
  tools, tool options and color, the canvas, a right dock for layers, a status
  bar with the view controls - built once, from
---

# The app shell

The **shell** is the layout of the whole window: where the menus, the tools, the panels and the view controls live. It matters more than any single control, for two reasons:

* **Artists know where things are.** Painting apps on the desktop share a layout, and an app that follows it is usable at once.
* **An agent builds what the layout shows.** In the Gemini build for [devnotes #95](https://github.com/TheSevenPens/devnotes/issues/95), each stage added its controls wherever there was room. By the end of stage 3 the top toolbar held file actions, undo, view controls, seven tools, selection drop-downs and a second strip of options below it: crowded, clipping its own menus, with related controls in three places. Rearranging it around the standard shell fixed all of that, but was a rewrite. Laid out from the start, each stage only adds to regions that already exist.

So **build the shell in the first painter stage (2A)**, with menus that start nearly empty, and fill it in.

> **Now specified exactly.** This page explains the shell and why it is laid out this way. [The shell spec](shell-spec/) fixes every size, menu, command and panel, and [the web shell](../build-a-pen-web-app/reference-shell/) is a ready-made shell built to it, which an agent can start from instead of building its own ([#117](https://github.com/TheSevenPens/devnotes/issues/117)).

## The layout

```
┌──────────────────────────────────────────────────────────────────────────────────┐
│ File   Edit   Layer   Select   View   Help                                        │  menu bar
├──────────────────────────────────────────────────────────────────────────────────┤
│ [ Portrait • ×] [ pose-ref.jpg ×]  [+]                                         ▾ │  tab strip
├────────────────────┬────────────────────────────────────────┬────────────────────┤
│ ▾ TOOLS            │                                        │ ▾ LAYERS [+▾][⧉][🗑]│
│ [✎][⬚][▧][◉][⤢]    │                                        │ [Normal ▾] [↳ Clip] │
│ ▾ BRUSH OPTIONS  ⋯ │                                        │ Opacity [=====•]   │
│ (changes with the  │           Drawing canvas               │ ≡ 👁 Ink            │
│  tool)             │    (view canvas + overlay canvas)      │ ≡ 👁 Flats          │
│ ▾ COLOR            │                                        │ ≡ 👁 Sketch         │
│  hue ring and      │                                        │   Paper            │
│  triangle          │                                        │                    │
│  favorites         │                                        │ Painting on: [L][M]│
├────────────────────┴────────────────────────────────────────┴────────────────────┤
│ 67% · 0° · Round 16 px · Layer 2 · memory 12 MB      │ Fit 100% − [67% ▾] + ⟲ 0° ⟳ ⇋ ⇅ │  status bar
└──────────────────────────────────────────────────────────────────────────────────┘
```

| Region         | What goes there                                                                                                                                                                                                                                                                       |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Menu bar**   | `File`, `Edit`, `Layer`, `Select`, `View`, `Help`. Every command lives in a menu, with its shortcut shown beside it, even if it also has a button. Menus may start with one or two items; later stages add to them                                                                    |
| **Tab strip**  | One tab per open document: its name, a **•** for unsaved changes, **×** to close; **+** for a new document ([Documents and tabs](../build-a-pen-web-app/documents/14-documents-and-tabs.md#tabs)). From 2A, with the one document; it holds still when documents are added in stage 4 |
| **Left dock**  | Collapsible sections, each with a header that folds it: **Tools**, **Tool options** (whose contents change with the tool), **Color**. When a tool needs its options visible (Transform's Apply and Cancel), its section opens itself                                                  |
| **Canvas**     | Between the docks, as large as possible. Nothing else changes its size or position, except the window and _hide the panels_ (Tab)                                                                                                                                                     |
| **Right dock** | **Layers**, with the whole height to itself                                                                                                                                                                                                                                           |
| **Status bar** | Left: what the artist is working with (zoom, angle, brush and size, current layer, memory). Right: the view controls (Fit, 100%, zoom out, the zoom menu, zoom in, rotation, mirroring), where artists look for them                                                                  |

![The Gemini build of stage 5B before the stage 5 UI session: one sidebar on the right holds tools, brush options, the color square and the layers, and has to scroll.](../.gitbook/assets/shell-before-stage-5-ui.png)

![The same app after the session: tools, brush options and the color wheel in a left dock, layers in a right dock, icon-only tool buttons.](../.gitbook/assets/shell-after-stage-5-ui.png)

**Why two docks.** With tools, tool options, color and layers in one sidebar, the sidebar is taller than the window and has to scroll, so a control the artist wants is often out of sight. Splitting them, tools and color on the left and layers on the right, as Clip Studio Paint does, removes the scrolling (Seven, in the stage 5 UI session, devnotes #105). Each dock is a fixed width (the guide's app: about 285 and 295 CSS pixels) and scrolls on its own only if a window is very short.

### Filling it in, stage by stage

| Stage  | Adds                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **2A** | The whole shell, both docks, with one tab, _Untitled_. Menus: `Edit` (Undo, Redo), `View` (Fit, 100%, zoom, rotate, mirror, **Theme: System, Light, Dark**), `Help` (_Notes and known limitations_). Tools: Brush, Eraser, as icon buttons. Tool options: the brush settings, as plain controls. Color: a plain color field. Layers: the plain list. Status bar with the view controls. The UI's colors as theme variables from the start (below)                                                                                                                                                                                                                                                                                                                                                                                   |
| **2B** | `File` (Import, Export). `Edit` gains Clear (Backspace). `Help` gains _Keyboard shortcuts_ (from the shortcut registry, below). Tools gain the Eyedropper as a tool of its own, usable with the pen. Tool options become the real brush panel: the brushes as icon buttons, a paint or erase switch, the **promoted settings** (size and opacity by default), and _Settings…_ in the section header for the full editor, whose settings each have an eye to promote them ([Brush settings](brush-settings.md#promoting-settings-to-the-brush-panel)). Color becomes the picker: the hue ring and triangle, foreground and background, hex, and the **favorites** ([Color picker](colour-picker.md)). Layers becomes the full panel, with the **layer menu** on right-click ([Layer management](layer-management.md#the-layer-menu)) |
| **3A** | `Layer` menu (new layer, group, mask, adjustment, clip, **Merge Down**, Ctrl+E). Layers becomes the tree, with the blend menu and clip above the list and _Painting on: Layer, Mask_ below it; the layer menu gains clip, masks, Wrap in New Group and Merge Down                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| **3B** | Smudge and Blender in the brush list; _Brush settings…_ gains dynamics, tips, textures, stabiliser and symmetry, inside the same Tool options                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| **3C** | `Select` menu (all, none, reselect, invert, grow, shrink, feather, hide selection). Tools gain Select (remembering the last of rectangle, ellipse, lasso, polygon, magic wand), Fill and Transform, each with its options in the same Tool options section                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| **4A** | Tabs for several documents. `File` gains New…, Open image… and Close; `View` gains Next and Previous document. The status bar's memory figure covers every open document                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| **4B** | `File` gains Open…, Open recent, Save, Save as…; saving progress in the status bar; `Help` gains Storage                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| **5A** | `Layer` gains New vector layer, Reference, Rasterize (and the layer menu with them). `View` gains Show vector paths. The Eraser's options gain Mode and Scope on vector layers                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| **5B** | Tools gain Shape, Object and Control point (and Connect); the Fill bucket's options gain Fill up to vector path                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |

No stage moves a region. If a stage seems to need a new one, that is a finding worth reporting.

## Rules that keep the canvas still

The pen lands where the artist aims only if the canvas stays put.

* **Switching tools never moves the canvas.** A tool options bar that appears only for some tools shifts the canvas by its height every time; the Gemini build's trusted-input check missed its target by 36 pixels for exactly this reason. Tool options belong in their section of the left dock, or in a strip of fixed height that is always there.
* **Menus and pop-ups float above everything**, in `position: fixed`, placed from their button's `getBoundingClientRect()` and kept inside the window. Inside a scrolling container they get clipped, and a menu that opens out of sight looks like a dead button ([Verifying](../build-a-pen-web-app/7-verifying.md#other-things-the-test-runs-found)).
* **Folding a section** changes only its dock.

## Icons

**Tool and brush buttons are icons only**, with no text under them: a row of icons takes far less room than labelled buttons, and it is how Clip Studio Paint does it (Seven, devnotes #105). Use simple inline SVG icons drawn with `currentColor`, so they follow the theme and look the same on every system. Avoid emoji: they look different on each operating system, and some mislead. A water drop means blur, water or smudge in painting apps; the Gemini build used one for the eyedropper. Give every icon button a text label in its tooltip, with its shortcut, and the same text as its accessible name (`aria-label`), since there is no visible label to read. Make the buttons at least 28 CSS pixels high, with the icon about 16, so a pen can hit them.

## Themes

Offer **light and dark**, and **System**, which follows the operating system and changes with it while the app is open (`prefers-color-scheme`). Put them in `View`, with a check beside the one in use, and keep the choice as a preference.

**Build it in 2A, not later.** Theming an app after the fact means finding every hard-coded color in it. From the first stage, define every color the interface uses (panels, borders, text, the accent, hover and selected states, warnings, menus' shadows) as a CSS custom property on `:root`, and give the light theme its own values under `:root[data-theme="light"]`. Then a theme is one attribute.

![The light theme of the same app.](../.gitbook/assets/shell-light-theme.png)

**The theme never changes the picture.** Document pixels, the paper, exports and the eyedropper read the document, not the screen around it; only the interface and the empty area around the canvas change. Check it: export with each theme and compare the files byte for byte.

## The shortcut registry

From 2B, define **every command once**, in one place, and let the menus, the buttons and the keyboard all read from it:

| Field               | What it is                                                                            |
| ------------------- | ------------------------------------------------------------------------------------- |
| `id`                | A stable name, such as `view.fit`                                                     |
| `category`, `label` | For the menus and the shortcut list                                                   |
| `keys`              | One or more shortcuts                                                                 |
| `when`              | When the command applies (a transform in progress, a selection present)               |
| `run`               | What it does; and `onKeyUp`, for keys held down (Space to pan, E held for the eraser) |

What it gives, at once:

* **Shortcuts shown in menus and tooltips cannot drift** from what the keys do: both read the same definition.
* **Clashes are found at startup**: two commands with the same key in overlapping conditions. Make that a check.
* **Help → Keyboard shortcuts** lists them all, searchable, from the registry. Read-only for now; the same registry is what letting artists change shortcuts would build on, later.

The registry belongs to the interaction model, not to the shell ([Architecture](../build-a-pen-web-app/architecture.md)): the shell only maps keys to commands, so a second user interface, such as the [tablet app](../build-a-pen-web-app/specs/tablet-app-13.md), maps its buttons to the same commands. Keys that are held (Space, Alt, E held) hold a **modifier** in the interaction model, from the source "that key", rather than being read as keyboard state.

Shortcuts are ignored while the artist is typing, and only then: in text-entry inputs, `textarea` and `select`, not in sliders, checkboxes or buttons ([Verifying](../build-a-pen-web-app/7-verifying.md#other-things-the-test-runs-found)).

## Keys artists expect

The usual defaults; keep them unless there is a reason not to.

| Key                                        | What it does                                                                                                                                                                                                                                                                                                                                                         | Stage |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| `[` and `]`                                | Smaller and larger brush, **in proportion**: each press changes the size by about 10 to 15%, at least 1 pixel, so a 3-pixel brush steps finely and a 300-pixel brush quickly. Multiply going up and divide going down (`round(s × 1.12)`, `round(s / 1.12)`), so `]` then `[` comes back where it started; adding 12% and then subtracting 12% drifts (20 → 22 → 19) | 2A    |
| `B`                                        | The brush (the last painting brush used, not the eraser)                                                                                                                                                                                                                                                                                                             | 2A    |
| `E`                                        | The eraser: **tap** to switch to it (tap again, or `B`, to switch back); **hold** to use it only while the key is down, then go back to the brush that was in use                                                                                                                                                                                                    | 2A    |
| Space + drag                               | Pan                                                                                                                                                                                                                                                                                                                                                                  | 2A    |
| Ctrl+Z; Ctrl+Shift+Z or Ctrl+Y             | Undo; redo                                                                                                                                                                                                                                                                                                                                                           | 2A    |
| Ctrl+0, Ctrl+1, Ctrl+plus, Ctrl+minus      | Fit, 100%, zoom in, zoom out ([View management](view-management.md))                                                                                                                                                                                                                                                                                                 | 2A    |
| `I`, or hold Alt                           | The eyedropper (Alt: only while held, while painting)                                                                                                                                                                                                                                                                                                                | 2B    |
| Backspace or Delete                        | Clear the current layer, inside the selection if there is one                                                                                                                                                                                                                                                                                                        | 2B    |
| Tab                                        | Hide the panels                                                                                                                                                                                                                                                                                                                                                      | 2B    |
| Ctrl+E                                     | Merge down                                                                                                                                                                                                                                                                                                                                                           | 3A    |
| Ctrl+A, Ctrl+D, Ctrl+Shift+D, Ctrl+Shift+I | Select all, deselect, reselect, invert selection                                                                                                                                                                                                                                                                                                                     | 3C    |
| Ctrl+T                                     | Transform                                                                                                                                                                                                                                                                                                                                                            | 3C    |
| Ctrl+X, Ctrl+C, Ctrl+V                     | Cut, copy, paste as a new layer                                                                                                                                                                                                                                                                                                                                      | 3C    |
| Ctrl+N, Ctrl+W; Ctrl+Tab, Ctrl+Shift+Tab   | New document, close; next and previous document. **A browser tab keeps these for itself** ([Keys](../build-a-pen-web-app/documents/14-documents-and-tabs.md#keys)): give them menu items and buttons too                                                                                                                                                             | 4A    |
| Ctrl+O; Ctrl+S, Ctrl+Shift+S               | Open; save, save as                                                                                                                                                                                                                                                                                                                                                  | 4B    |

### Tap or hold

Clip Studio Paint, among others, treats a tool key two ways, and artists rely on it:

* **Tap** (pressed and released quickly, nothing drawn meanwhile): switch to that tool and stay.
* **Hold** (held for longer, or a stroke drawn while it is down): use the tool only while the key is held; on release, go back to the tool from before.

Decide the threshold (about a quarter of a second works) and write it down. With the registry, this is the command's `run` on key-down and `onKeyUp` on release. Check it with script-made keys: a quick tap of `E` leaves the Eraser chosen; holding `E`, drawing a stroke and releasing erases with that stroke and leaves the previous brush chosen; `B` after a tap of `E` brings back the brush, with its own settings.
