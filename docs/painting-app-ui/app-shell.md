---
description: The layout of a painting app's window - menu bar, canvas, a sidebar of collapsible sections, a status bar with the view controls - built once, from the first painter stage, and filled in stage by stage; with a shortcut registry, the brush and eraser keys artists expect, and rules that keep the canvas from moving.
---

# The app shell

The **shell** is the layout of the whole window: where the menus, the tools, the panels and the view controls live. It matters more than any single control, for two reasons:

* **Artists know where things are.** Painting apps on the desktop share a layout, and an app that follows it is usable at once.
* **An agent builds what the layout shows.** In the Gemini build for [devnotes #95](https://github.com/TheSevenPens/devnotes/issues/95), each stage added its controls wherever there was room. By the end of stage 3 the top toolbar held file actions, undo, view controls, seven tools, selection drop-downs and a second strip of options below it: crowded, clipping its own menus, with related controls in three places. Rearranging it around the standard shell fixed all of that, but was a rewrite. Laid out from the start, each stage only adds to regions that already exist.

So **build the shell in the first painter stage (2A)**, with menus that start nearly empty, and fill it in.

## The layout

```
┌────────────────────────────────────────────────────────────────────────────┐
│ File   Edit   Layer   Select   View   Help                                  │  menu bar
├────────────────────────────────────────────────────────────────────────────┤
│ [ Portrait • ×] [ pose-ref.jpg ×]  [+]                                   ▾ │  tab strip
├──────────────────────────────────────────────────────┬─────────────────────┤
│                                                      │ ▾ TOOLS             │
│                                                      │ [✎][⬚][▧][◉][⤢]     │
│                                                      ├─────────────────────┤
│                                                      │ ▾ TOOL OPTIONS      │
│                                                      │ (changes with the   │
│                 Drawing canvas                       │  tool: brush, select│
│            (view canvas + overlay canvas)            │  fill, eyedropper,  │
│                                                      │  transform)         │
│                                                      ├─────────────────────┤
│                                                      │ ▾ COLOUR            │
│                                                      ├─────────────────────┤
│                                                      │ ▾ LAYERS  [+][📁]…  │
│                                                      │ (takes the height   │
│                                                      │  the others leave)  │
├──────────────────────────────────────────────────────┴─────────────────────┤
│ 67% · 0° · Round 16 px · Layer 2 · undo 12 MB   │ Fit 100% − [67% ▾] + ⟲ 0° ⟳ ⇋ ⇅ │  status bar
└────────────────────────────────────────────────────────────────────────────┘
```

| Region | What goes there |
| --- | --- |
| **Menu bar** | `File`, `Edit`, `Layer`, `Select`, `View`, `Help`. Every command lives in a menu, with its shortcut shown beside it, even if it also has a button. Menus may start with one or two items; later stages add to them |
| **Tab strip** | One tab per open document: its name, a **•** for unsaved changes, **×** to close; **+** for a new document ([Documents and tabs](../build-a-pen-web-app/documents/14-documents-and-tabs.md#tabs)). From 2A, with the one document; it holds still when documents are added in stage 4 |
| **Canvas** | As large as possible. Nothing else changes its size or position, except the window and *hide the panels* (Tab) |
| **Sidebar** | Collapsible sections, each with a header that folds it: **Tools**, **Tool options** (whose contents change with the tool), **Colour**, **Layers**. Layers takes whatever height the others leave, so folding them gives it room. When a tool needs its options visible (Transform's Apply and Cancel), its section opens itself |
| **Status bar** | Left: what the artist is working with (zoom, angle, brush and size, current layer, undo memory). Right: the view controls (Fit, 100%, zoom out, the zoom menu, zoom in, rotation, mirroring), where artists look for them |

### Filling it in, stage by stage

| Stage | Adds |
| --- | --- |
| **2A** | The whole shell, with one tab, *Untitled*. Menus: `Edit` (Undo, Redo), `View` (Fit, 100%, zoom, rotate, mirror), `Help` (*Notes and known limitations*). Tools: Brush, Eraser. Tool options: the brush settings, as plain controls. Colour: a plain colour field. Layers: the plain list. Status bar with the view controls |
| **2B** | `File` (Import, Export). `Edit` gains Clear (Backspace). `Help` gains *Keyboard shortcuts* (from the shortcut registry, below). Tools gain the Eyedropper as a tool of its own, usable with the pen. Tool options become the real brush panel and *Brush settings…*; Colour becomes the colour picker; Layers the full panel |
| **3A** | `Layer` menu (new layer, group, mask, adjustment, clip, merge). Layers becomes the tree, with the blend menu |
| **3B** | Smudge and Blender in the brush list; *Brush settings…* gains dynamics, tips, textures, stabiliser and symmetry, inside the same Tool options |
| **3C** | `Select` menu (all, none, reselect, invert, grow, shrink, feather, hide selection). Tools gain Select (remembering the last of rectangle, ellipse, lasso, polygon, magic wand), Fill and Transform, each with its options in the same Tool options section |
| **4A** | Tabs for several documents. `File` gains New…, Open image… and Close; `View` gains Next and Previous document. The status bar's memory figure covers every open document |
| **4B** | `File` gains Open…, Open recent, Save, Save as…; saving progress in the status bar; `Help` gains Storage |
| **5A** | `Layer` gains New vector layer, Reference, Rasterize. `View` gains Show vector paths. The Eraser's options gain Mode and Scope on vector layers |
| **5B** | Tools gain Shape, Object and Control point (and Connect); the Fill bucket's options gain Fill up to vector path |

No stage moves a region. If a stage seems to need a new one, that is a finding worth reporting.

## Rules that keep the canvas still

The pen lands where the artist aims only if the canvas stays put.

* **Switching tools never moves the canvas.** A tool options bar that appears only for some tools shifts the canvas by its height every time; the Gemini build's trusted-input check missed its target by 36 pixels for exactly this reason. Tool options belong in the sidebar section, or in a strip of fixed height that is always there.
* **Menus and pop-ups float above everything**, in `position: fixed`, placed from their button's `getBoundingClientRect()` and kept inside the window. Inside a scrolling container they get clipped, and a menu that opens out of sight looks like a dead button ([Verifying](../build-a-pen-web-app/7-verifying.md#other-things-the-test-runs-found)).
* **Folding a sidebar section** changes only the sidebar.

## Icons

Use simple inline SVG icons drawn with `currentColor`, so they follow the theme and look the same on every system. Avoid emoji: they look different on each operating system, and some mislead. A water drop means blur, water or smudge in painting apps; the Gemini build used one for the eyedropper. Give every icon button a text label in its tooltip, with its shortcut.

## The shortcut registry

From 2B, define **every command once**, in one place, and let the menus, the buttons and the keyboard all read from it:

| Field | What it is |
| --- | --- |
| `id` | A stable name, such as `view.fit` |
| `category`, `label` | For the menus and the shortcut list |
| `keys` | One or more shortcuts |
| `when` | When the command applies (a transform in progress, a selection present) |
| `run` | What it does; and `onKeyUp`, for keys held down (Space to pan, E held for the eraser) |

What it gives, at once:

* **Shortcuts shown in menus and tooltips cannot drift** from what the keys do: both read the same definition.
* **Clashes are found at startup**: two commands with the same key in overlapping conditions. Make that a check.
* **Help → Keyboard shortcuts** lists them all, searchable, from the registry. Read-only for now; the same registry is what letting artists change shortcuts would build on, later.

The registry belongs to the interaction model, not to the shell ([Architecture](../build-a-pen-web-app/architecture.md)): the shell only maps keys to commands, so a second user interface, such as the [tablet app](../build-a-pen-web-app/specs/tablet-app-13.md), maps its buttons to the same commands. Keys that are held (Space, Alt, E held) hold a **modifier** in the interaction model, from the source "that key", rather than being read as keyboard state.

Shortcuts are ignored while the artist is typing, and only then: in text-entry inputs, `textarea` and `select`, not in sliders, checkboxes or buttons ([Verifying](../build-a-pen-web-app/7-verifying.md#other-things-the-test-runs-found)).

## Keys artists expect

The usual defaults; keep them unless there is a reason not to.

| Key | What it does | Stage |
| --- | --- | --- |
| `[` and `]` | Smaller and larger brush, **in proportion**: each press changes the size by about 10 to 15%, at least 1 pixel, so a 3-pixel brush steps finely and a 300-pixel brush quickly. Multiply going up and divide going down (`round(s × 1.12)`, `round(s / 1.12)`), so `]` then `[` comes back where it started; adding 12% and then subtracting 12% drifts (20 → 22 → 19) | 2A |
| `B` | The brush (the last painting brush used, not the eraser) | 2A |
| `E` | The eraser: **tap** to switch to it (tap again, or `B`, to switch back); **hold** to use it only while the key is down, then go back to the brush that was in use | 2A |
| Space + drag | Pan | 2A |
| Ctrl+Z; Ctrl+Shift+Z or Ctrl+Y | Undo; redo | 2A |
| Ctrl+0, Ctrl+1, Ctrl+plus, Ctrl+minus | Fit, 100%, zoom in, zoom out ([View management](view-management.md)) | 2A |
| `I`, or hold Alt | The eyedropper (Alt: only while held, while painting) | 2B |
| Backspace or Delete | Clear the current layer, inside the selection if there is one | 2B |
| Tab | Hide the panels | 2B |
| Ctrl+A, Ctrl+D, Ctrl+Shift+D, Ctrl+Shift+I | Select all, deselect, reselect, invert selection | 3C |
| Ctrl+T | Transform | 3C |
| Ctrl+X, Ctrl+C, Ctrl+V | Cut, copy, paste as a new layer | 3C |
| Ctrl+N, Ctrl+W; Ctrl+Tab, Ctrl+Shift+Tab | New document, close; next and previous document. **A browser tab keeps these for itself** ([Keys](../build-a-pen-web-app/documents/14-documents-and-tabs.md#keys)): give them menu items and buttons too | 4A |
| Ctrl+O; Ctrl+S, Ctrl+Shift+S | Open; save, save as | 4B |

### Tap or hold

Clip Studio Paint, among others, treats a tool key two ways, and artists rely on it:

* **Tap** (pressed and released quickly, nothing drawn meanwhile): switch to that tool and stay.
* **Hold** (held for longer, or a stroke drawn while it is down): use the tool only while the key is held; on release, go back to the tool from before.

Decide the threshold (about a quarter of a second works) and write it down. With the registry, this is the command's `run` on key-down and `onKeyUp` on release. Check it with script-made keys: a quick tap of `E` leaves the Eraser chosen; holding `E`, drawing a stroke and releasing erases with that stroke and leaves the previous brush chosen; `B` after a tap of `E` brings back the brush, with its own settings.
