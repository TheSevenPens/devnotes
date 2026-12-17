---
description: >-
  The contract between a painting app's ready-made shell and the app an agent
  builds behind it - what the shell asks the app (commands, their state, a
  snapshot of what to show, thumbnails), what the app
---

# The contract between the shell and the app

> Part of [the shell spec](./). Draft 1, December 2026.

The shell and the app talk only through this contract. The shell knows nothing about pixels, layers' contents, pens or files; the app knows nothing about menus, docks or controls. So the shell can be built once per framework, and an agent's app plugs into it. The names below are the web shell's (JavaScript); each framework spells them its own way (C# methods and events in Avalonia and WinUI) but keeps their meaning.

## The idea in one paragraph

The app holds the truth. The shell **asks** the app for a **snapshot** (a plain object describing everything the shell shows: the documents, the layers, the brush, the color, the view, the status line) and draws the docks from it. When the artist does something, the shell **runs a command** by its id, with arguments. When the app's state changes for any reason, it **tells** the shell which parts changed, and the shell asks for a new snapshot. Nothing else crosses the line.

## What the shell asks of the app

| Call                                | Returns                             | Meaning                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ----------------------------------- | ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `snapshot()`                        | the snapshot (below)                | Everything the shell shows, now. Cheap: called after every change the app reports                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `isEnabled(commandId, args?)`       | `{ enabled, reason?, checked? }`    | Whether a command can run now, and if not, the reason in the artist's words ("Nothing to undo"). For a `toggle` command, `checked` says whether it is on (Mirror left–right, Hide or show). Called when a menu opens and when the snapshot changes                                                                                                                                                                                                                                                                                        |
| `run(commandId, args?)`             | nothing, or a promise               | Do it. The shell has already checked `isEnabled`. Every command in [commands.json](commands.json) goes through here, from every source                                                                                                                                                                                                                                                                                                                                                                                                    |
| `setValue(path, value, phase)`      | nothing                             | A control changed a value: `path` names it (`brush.size`, `layer.opacity`, `color.fg`), `phase` is `begin`, `change` or `end`. One drag is `begin`, any number of `change`, one `end`: the app makes it **one undo step**                                                                                                                                                                                                                                                                                                                 |
| `thumbnail(layerId, width, height)` | an RGBA image of that size, or null | A layer's thumbnail, made from the layer's own pixels. Asked for only after the app reports the layer changed, never during a stroke                                                                                                                                                                                                                                                                                                                                                                                                      |
| `attachCanvas(host, shell)`         | nothing                             | Once, at start: the canvas host (below), and the shell's side of the contract                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `keyHeld(commandId, down)`          | nothing                             | For `held` and `hold` keys: down and up. The tap-or-hold decision for the Eraser is the app's, since only it knows whether a stroke was drawn                                                                                                                                                                                                                                                                                                                                                                                             |
| `submenu(commandId)`                | `[{ label, run }]`                  | The items of a `submenu` command, such as Open recent. Asked for when the submenu opens                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `notes()`                           | text                                | The app's notes and known limitations, shown by Help ▸ Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `brushSettingsPanel()`              | a control, or null                  | Optional. The app's own part of the brush settings flyout, below the setting rows: a pressure curve with handles, a stroke preview on a small canvas of its own. Asked for each time the flyout opens. Contacts on it belong to the flyout: they never paint and never close it, and nothing done in it changes the document or its history. The shell removes it when the flyout closes, then calls `brushSettingsClosed()` (check C17). In the Avalonia shell, `BrushSettingsPanel` and `BrushSettingsClosed`; not yet in the web shell |

## Commands the shell runs itself

A few commands are about the shell, not the document, so the shell runs them without calling `run`: the three themes, Hide panels, Keyboard shortcuts, Notes (it shows the text from `notes()`), Brush settings (it opens the flyout), Quit (it asks first if any document in the snapshot is `dirty`, then closes the app; a web page cannot close a tab it did not open, so the web shell says so) and Rename layer (it starts the rename in the layer row; the new name comes back through `setValue('layer.name', { id, name })`). The app still answers `isEnabled` for them, so Rename can be disabled when there is no layer. The web shell tells the app which they are with `shell.handles(commandId)`.

## The values controls set

`setValue` paths the web shell sends, besides each brush setting's own `path`:

| Path                                                 | Value                                                                                                                                                                                                                                                                                       |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `color.fg`                                           | `"#rrggbb"`                                                                                                                                                                                                                                                                                 |
| `color.bg`                                           | `"#rrggbb"`, from the background color's flyout (tap the background swatch). Reset sends `color.fg` `#000000` and `color.bg` `#ffffff`                                                                                                                                                      |
| `color.favorites`                                    | the 8 favorites, each `"#rrggbb"` or null                                                                                                                                                                                                                                                   |
| `brush.current`                                      | a brush id                                                                                                                                                                                                                                                                                  |
| `brush.paintOrErase`                                 | `paint` or `erase`                                                                                                                                                                                                                                                                          |
| `brush.promoted`                                     | `{ path, on }`: show or hide a setting in the brush panel                                                                                                                                                                                                                                   |
| `layer.current`                                      | a layer id                                                                                                                                                                                                                                                                                  |
| `layer.visible`, `layer.locked`, `layer.alphaLocked` | the id of the layer to toggle (`paper` for the paper's visibility)                                                                                                                                                                                                                          |
| `paper.color`                                        | a hex color, from the paper color flyout (tap the paper's swatch)                                                                                                                                                                                                                           |
| `layer.name`                                         | `{ id, name }`                                                                                                                                                                                                                                                                              |
| `layer.move`                                         | `{ id, target, above }`: put layer `id` just above or below `target`                                                                                                                                                                                                                        |
| `layer.moveInto`                                     | `{ id, group }`: put layer `id` inside `group`, as its top child (a drop on the middle of a group's row)                                                                                                                                                                                    |
| `layer.blend`                                        | `{ id, mode }`, from the blend menu on a layer row: hovering a mode sends it with `change` (a preview, no history step); choosing one sends it with `end` (one step); closing the menu without a choice sends `{ id, mode: null }` with `end`, and the app puts back the mode the layer had |
| `layer.opacity`                                      | 0 to 1, with `begin`, `change` and `end`                                                                                                                                                                                                                                                    |
| `view.zoom`                                          | a fraction, 1 is 100%                                                                                                                                                                                                                                                                       |
| `view.angle`                                         | degrees                                                                                                                                                                                                                                                                                     |
| `document.current`                                   | a document id                                                                                                                                                                                                                                                                               |
| _setting_`.amount`                                   | the amount of a `modeAmount` setting (smoothing), with `begin`, `change` and `end`; the setting's own path takes the mode                                                                                                                                                                   |
| _setting_`.dynamics.sensor`                          | the id of the sensor that drives the setting, or `off`                                                                                                                                                                                                                                      |
| _setting_`.dynamics.low`, `.high`                    | 0 to 1: where the response starts and where it reaches full strength, with `begin`, `change` and `end`                                                                                                                                                                                      |
| _setting_`.dynamics.bend`                            | −1 to 1, the curve between them                                                                                                                                                                                                                                                             |
| _setting_`.dynamics.reset`                           | no value: the full range and a straight response                                                                                                                                                                                                                                            |

A setting's **dynamics** (in the snapshot, below) are a preference of the brush, like its other settings: changing them adds no history step.

## The snapshot

A plain object. Every field is optional, so a stage supplies only what it has; the shell shows a part only if its field is there.

```
{
  stage: "2B",
  documents: [{ id, name, dirty }], currentDocumentId,
  revision: 128,                                        // history steps ever added (below)
  view: { zoom, angle, mirrorX, mirrorY },             // zoom as a fraction: 1 is 100%
  tool: "brush",                                        // a value of the "tool" choice
  brushes: [{ id, name, icon, erases }], currentBrushId, paintOrErase: "paint",
  settings: [{ path, label, kind, value, min, max, step, unit, options, promoted, group, dynamics }],
                                                        // the current brush's settings; kind: slider, check, choice, modeAmount
                                                        // group: the brush settings flyout's category (Basics, Stroke…)
                                                        // dynamics: { sensor, sensors: [{ value, label }], low, high, bend, extra: [settings] }
  color: { fg, bg, favorites: [8 colors or null] },     // "#rrggbb"
  layers: [{ id, kind, name, visible, locked, alphaLocked, opacity, blend,
             clipped, isolated, reference, collapsed, hasMask, depth, changed }],
                                                        // top of the stack first, groups' children after them with depth + 1
  currentLayerId, paintingOn: "layer",
  blendModes: ["Normal", null, "Multiply", …],        // from 3A, in menu order, null for a separator
  penEraser: false,                                     // the pen's eraser end is near: the shell shows the Eraser as current
  paper: { color, visible },
  documentSize: { width: 4000, height: 3000 },
  status: ["24%", "0°", "Round 16 px", "Layer 2", "memory 137 MB"],
  progress: { label, fraction } | null,
  settingsValues: { theme: "system" }                   // values of choice commands, by setting name
}
```

**`modeAmount`** is a mode and an amount on one row, as smoothing is ([Brush settings](../brush-settings.md)): `options` are the modes, `choiceValue` the mode, `value` the amount, and `min`, `max`, `step` and `unit` are for the current mode (Pulled string shows its amount in pixels, for example). The mode is set at the setting's `path`, the amount at `path.amount`.

**`dynamics`** puts a DYN button on the setting's row ([the shell spec](./#dynamics)). `sensor` is the sensor's id, or `off`; the response is 0 below `low`, 1 above `high`, and ((x − low) / (high − low))^(4^−bend) between them. `extra` holds rows that belong in the popup rather than the brush panel, such as _Minimum size_ for Size.

`changed` on a layer is a counter the app increases whenever its pixels change; the shell asks for a new thumbnail when it moves.

**`revision`** is a whole number that goes up by exactly one each time a step is added to the history, in any document. Undo and redo add none, and it never goes down, even when old steps are dropped to stay within the memory budget. [The benchmark](benchmark.md) reads it to prove that a timed stroke added exactly one step: the history's length cannot show that, because it stops growing once steps are dropped. Optional: without it, the benchmark reports commits as not proved.

## What the app tells the shell

| Call                                       | Meaning                                                                                                                                                                                                                                                                                                       |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `changed(parts)`                           | Something changed: `parts` is a list of `documents`, `view`, `tool`, `brush`, `settings`, `color`, `layers`, `status`, `progress`, `commands` (enabled states), or `all`. The shell asks for a snapshot once per frame at most, however many calls arrive                                                     |
| `notice(text, { layerId? })`               | A canvas notice ([Telling the artist things](./#telling-the-artist-things)), highlighting a layer if given                                                                                                                                                                                                    |
| `error(title, text)`                       | An error dialog. Returns when it is dismissed                                                                                                                                                                                                                                                                 |
| `ask(title, text, choices)`                | A question dialog; `choices` are button labels, the first is the default. Returns the chosen label, or null for Escape                                                                                                                                                                                        |
| `openSurface(id)`                          | Open a shell surface the app needs, such as the brush settings flyout                                                                                                                                                                                                                                         |
| `pickFile({ save, types, suggestedName })` | The platform's file dialog. Returns a file reference, or null. The shell owns dialogs; the app owns what is in the file                                                                                                                                                                                       |
| `frameWork(ms)`                            | The app's own work on the frame it has just drawn, in milliseconds, measured by the app around its frame code. Call it once per frame the app draws. [The benchmark](benchmark.md) uses it to tell a late frame the app caused from one caused below it. Optional (`IShell.FrameWork(double ms)` in Avalonia) |

The app never reaches into the shell's controls, and the shell never reaches into the app's state: both go through these calls.

## The canvas host

The host is the canvas region, handed to the app once by `attachCanvas`. It provides:

| Member                    | Meaning                                                                                                                                                                                                    |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| the surface               | The platform's drawing surface of the region (a `<div>` the app fills with its own canvases on the web; a control the app draws into in Avalonia and WinUI)                                                |
| `size`                    | `{ width, height }` in units, `{ deviceWidth, deviceHeight }` in device pixels, and `scale` (device pixels per unit)                                                                                       |
| `onResize(callback)`      | Called after any change to the size or scale, with the new `size`. The app keeps the picture's centre where it was ([View management](../view-management.md#keep-the-picture-put-when-the-window-changes)) |
| `onThemeChange(callback)` | The theme changed; the app redraws the area around the picture with the `canvasSurround` color it is given                                                                                                 |
| `owns(contact)`           | Whether a pen contact belongs to the canvas: true only if it **started** over the canvas while no surface was open. A contact that started elsewhere, or that closed a surface, is never the canvas's      |

What the shell promises about the host:

* It changes the host's size or position only when the window changes or panels are hidden, and always calls `onResize` after.
* It draws nothing over it except surfaces that open and the canvas notice.
* It does not read, capture or cancel pen input on it.

## The settings store

| Call                       | Meaning                                                 |
| -------------------------- | ------------------------------------------------------- |
| `prefs.get(key, fallback)` | A kept preference, or the fallback if absent or damaged |
| `prefs.set(key, value)`    | Keep it (plain JSON values)                             |

The shell keeps its own preferences (the theme, folded sections, the window's size) under keys starting `shell.`; the app keeps its own (each brush's promoted settings, the favorites) under any other key. Kept in `localStorage` on the web, in the user's settings folder on Windows and Linux.

## A minimal app

The smallest thing that satisfies the contract is in the web shell: [`demo-app.js`](../../build-a-pen-web-app/reference-shell/src/demo-app.js), about 250 lines with three layers on plain canvases, round dabs, a simple view and a short undo list. Commands it does not implement are disabled, with the reason "Not in this demo app". It exists to show the seam, and to let the shell's checks run with an app behind it; it is not an example of how to build the app.
