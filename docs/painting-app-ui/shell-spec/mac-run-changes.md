---
description: >-
  What the Mac agent run changed in the painting app's interface after Seven
  used it on a Cintiq, how each change compares with the Windows painting app
  and the shell spec before it, and where each one
---

# What the Mac run changed

> December 2026. The Mac agent run ([devnotes #151](https://github.com/TheSevenPens/devnotes/issues/151), repository [codex-macpendemo-1](https://github.com/TheSevenPens/codex-macpendemo-1/tree/dc4dba8) at `dc4dba8`) reached stage 5B and then spent its last hours on the interface, with Seven drawing on a Wacom Cintiq 24 between changes ([PEN-SESSION.md](https://github.com/TheSevenPens/codex-macpendemo-1/blob/dc4dba8/PEN-SESSION.md)). The Windows painting app ([codex-winpendemo-2](https://github.com/TheSevenPens/codex-winpendemo-2), stage 2B) uses [the Avalonia shell](../../build-a-pen-windows-app/reference-shell/) as it was before. This page lists every difference, and where each one goes.

## Words used on this page

* **The Mac app**: the AppKit app in `shell/mac/` of the Mac run, built to this spec and then changed by what Seven found.
* **The Windows app**: the painting app the second Windows run built ([devnotes #148](https://github.com/TheSevenPens/devnotes/issues/148)), behind the Avalonia shell.
* **Shell** and **app**: as in [the shell spec](./#words-used-on-this-page). A change to the shell is made once, here; a change to the app is the next Windows run's work.
* **DYN**: the button on a setting row that opens the setting's **dynamics**: which sensor (pressure, tilt, speed…) drives it, and how.

## The short version

* **In the spec and the Avalonia shell now** ([the pull request](mac-run-changes.md#where-this-lands)): docks the artist resizes, the brush settings flyout grouped by task with its preview pinned, DYN and the dynamics popup, smoothing as a mode and an amount on one row, the new color head with a color flyout for each swatch, the blend mode and opacity on each layer row as buttons, deeper indents and a clear drop into a group, the pen's eraser shown as the current brush, and six icons.
* **The next Windows app run's work** ([devnotes #173](https://github.com/TheSevenPens/devnotes/issues/173)): everything behind those controls (the dynamics themselves, the smoothing modes, the blend preview, moving into groups, the eraser override) and the Mac app's tool behaviour that Seven checked on the Cintiq.
* **Not adopted**: nothing the Mac app changed was rejected. Two Mac details stay Mac-only because they are the platform's (the menu bar, ⌘ keys), as the spec already said.

![The Avalonia shell after these changes: gear in the Brush options header, DYN on Size and Opacity, Paint / erase below them, the new color head and the smaller wheel](../../.gitbook/assets/avalonia-shell-2B-dark.png)

## The window and the docks

|                              | The Mac app                                                                                                              | Before (spec, Windows app) | Now                                                                                                                     |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------ | -------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Dock widths                  | Drag either dock's inner edge from 240 to 480 points; double-click resets; both widths kept; the canvas always keeps 320 | Fixed at 240               | **Shell.** [Resizing the docks](./#the-window). Tokens `leftDock.maxWidth`, `rightDock.maxWidth`, `canvasWhileResizing` |
| What grows with a wider dock | Sliders, the color wheel, blend mode names                                                                               | —                          | **Shell.** The same three                                                                                               |

Seven checked "both panel dividers" on the Cintiq and they passed.

## Brush options

|                         | The Mac app                                                                                                                                                                                           | Before                                              | Now                                                                                   |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Opening brush settings  | A gear at the right of the _Brush options_ header                                                                                                                                                     | A _Settings…_ text link there                       | **Shell.** The `settings` icon, 24                                                    |
| Paint / erase           | Below the pinned settings, at the right                                                                                                                                                               | Under the brush icons, at the right                 | **Shell.** Last in the section                                                        |
| Rows a sensor can drive | End in **DYN**, or **DYN ✓** highlighted when a sensor is assigned                                                                                                                                    | No such button; a pressure curve only in the flyout | **Shell.** [DYN](./#brush-options)                                                    |
| Smoothing               | One row each for **Position** and **Pressure**: a mode (Off, Basic, Pulled string for position) and an amount. Pulled string shows the amount in pixels. The separate document stabilizer was removed | Separate rows for mode and amount, and a stabilizer | **Shell**: the `modeAmount` row. **App**: the modes, Pulled string's catch-up on lift |
| _Edge_                  | Renamed **Anti-aliasing**, in Basics and in the dock                                                                                                                                                  | _Edge_                                              | **App**: the setting's label is the app's                                             |
| Pinned by default       | Size and opacity; Anti-aliasing for Round and Eraser; stationary spray for Airbrush                                                                                                                   | Size and opacity; spray for Airbrush                | **App**                                                                               |

## The brush settings flyout

![The brush settings flyout in the Avalonia shell: the preview pinned at the top, the categories as buttons, the Smoothing rows](../../.gitbook/assets/avalonia-mac-brush-settings-smoothing.png)

|                        | The Mac app                                                                                                                   | Before                                                           | Now                                                                      |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Layout                 | Title, then the stroke preview and the categories, which stay put; only the rows scroll                                       | Title, every row, then the app's panel below them, all scrolling | **Shell.** The app's panel moves to the top                              |
| Categories             | Grouped **by task**: Basics, Stroke, Tip & texture, Smoothing, Symmetry; two to a row; empty ones hidden; the chosen one kept | One list                                                         | **Shell**: a setting's `group`. **App**: which setting is in which group |
| The eye (show in dock) | Before each row                                                                                                               | After each row                                                   | **Shell**                                                                |
| Title                  | _ROUND SETTINGS_, plus _· Preview 50%_ when a big brush is shown smaller                                                      | _Round: settings_                                                | **Shell**: _Round settings_. **App**: the preview's scale note           |
| Hints                  | The dock hint and the curve hint were removed to save room                                                                    | —                                                                | Nothing to remove here                                                   |

## Dynamics

![The dynamics popup for Size: the sensor, the curve with its two dots, Bend, Reset and Minimum size](../../.gitbook/assets/avalonia-mac-dynamics.png)

The Mac app replaced the single pressure curve with a popup per characteristic. The characteristic being adjusted comes first, and the sensor that drives it points to it.

|                       | The Mac app                                                                                                                                                                                                                                  | Before                                               | Now                                                      |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- | -------------------------------------------------------- |
| Where                 | A popup from each DYN button, in the dock and in the flyout, beside the flyout                                                                                                                                                               | A pressure curve in the flyout (the app's own panel) | **Shell.** [Dynamics](./#dynamics)                       |
| What it holds         | _Size dynamics_; Sensor (Dynamics off, Pressure, Tilt amount, Tilt direction, Twist, Speed, Random); the curve with both thresholds as dots **on the curve**, dragged sideways; Bend; Reset; Minimum size for Size only                      | Curve with one handle                                | **Shell**: the popup and its curve. **App**: the sensors |
| Which characteristics | Size, Opacity, Flow, Tip angle, Scatter, Strength                                                                                                                                                                                            | Size by pressure                                     | **App**                                                  |
| Rules                 | Each brush remembers one sensor per characteristic. Speed saturates at 2,000 screen points a second. Scatter uses repeatable random offsets. Minimum size is a floor in pixels for nonzero diameters, taper included, even with dynamics off | —                                                    | **App**                                                  |
| A Twist trap          | A preset with Twist on Size drew nothing at zero rotation. The Mac app now warns of a zero-width stroke and never saves an invisible vector path                                                                                             | —                                                    | **App**                                                  |

## Color

![The left dock widened to 480: the swatches, swap and reset, and a larger wheel](../../.gitbook/assets/avalonia-mac-color-wide-dock.png)

|                 | The Mac app                                                                                                            | Before                                                                | Now                                                           |
| --------------- | ---------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------- |
| Swatches        | Foreground and background 38 × 32, overlapping; swap above; a black-and-white reset below; hex at the right            | 24 × 24, swap, hex beside them                                        | **Shell**                                                     |
| Editing a color | A tap on either swatch (or the paper chip) opens a color flyout with the full wheel, RGB, hex and the shared favorites | The dock wheel edits the foreground only; the paper on a double-click | **Shell**: the color flyout, `color.bg`, the paper on one tap |
| The dock wheel  | Kept, but 36% smaller: 128 at the dock's 240                                                                           | 200                                                                   | **Shell**: `colorWheel.dockDiameter`, growing with the dock   |

## Layers

|                       | The Mac app                                                                                                                                                                        | Before                             | Now                                                                              |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- | -------------------------------------------------------------------------------- |
| Blend mode on the row | A button: **N**, **M**, **CB** in a narrow dock, the full name when wide. Hover a mode to preview it; dismiss to cancel                                                            | Plain text, "Normal · 100%"        | **Shell**: the button, the menu and `layer.blend`. **App**: the preview          |
| Opacity on the row    | A button that focuses the Opacity field                                                                                                                                            | Plain text                         | **Shell**                                                                        |
| Lock and alpha lock   | A padlock, and a checkerboard for alpha lock                                                                                                                                       | A padlock, and a padlock with dots | **Shell**: the Mac's `alphaLock` icon                                            |
| Indents               | 16 a level for the first three levels                                                                                                                                              | 12 a level                         | **Shell**: `treeIndent` 16, `treeIndentLevels` 3                                 |
| Into a group          | Drag a layer's grip, thumbnail or name onto a group: the whole row lights up and the layer becomes its top child; a thin line means reorder. _Move out of group_ in the layer menu | Reorder only, from the grip        | **Shell**: the drop and `layer.moveInto`. **App**: the move, unfolding the group |

Seven found group membership unclear at first, then confirmed the revised drag, the indents, clipping, Multiply and visibility.

## Tools and the pen

These are the app's, not the shell's. The Windows run should match them.

|                                      | The Mac app                                                                                                                                                                                  | Status on the Cintiq                                                                                                             |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| The pen's eraser end                 | Erases with any tool, Fill included. While it is near, the Eraser shows as current and the status line says so; the chosen tool comes back when it leaves. Finish a floating transform first | Passed (retest). **Shell** now shows it, from the snapshot's `penEraser`                                                         |
| Vector path controls                 | Hidden on pixel layers. The _Path color_ drop-down no longer covers Settings                                                                                                                 | Passed                                                                                                                           |
| Smudge and Blender on a vector layer | Disabled, with the reason "Needs pixels to sample. Choose a paint layer."                                                                                                                    | —                                                                                                                                |
| Shape                                | Four icons: line, polyline, rectangle, ellipse; the chosen one stays highlighted; guides and control points clip at the canvas                                                               | Passed. **Shell**: the four icons                                                                                                |
| Simplify                             | Fits cubic curves with shared tangents, keeps sharp turns. Needs a stroke selected                                                                                                           | Passed after selecting a stroke. **Open**: show "Tap a stroke or drag around it to enable Simplify." next to the disabled button |
| Connecting ends                      | _Drag to connect_ (a green ring on the target, the preview snaps to it, a message confirms or explains) and _Tap two ends_. Edit still moves points without joining                          | Drag to connect passed; Tap two ends has automated coverage only                                                                 |
| Edited vector strokes                | Resampled along their new length, so a stretched curve gains dabs and a shortened one loses them                                                                                             | Passed                                                                                                                           |

The vector-editing changes themselves are covered by the vector editing work in this project, not here.

## Not yet in the shell

* **The web shell** ([build-a-pen-web-app/reference-shell](../../build-a-pen-web-app/reference-shell/)) has none of these changes. It reads the same tokens and icons, so the new icons and the 16-unit indent reach it; the rest is still to do.
* **Conformance checks** for the new parts. The Avalonia shell tests each one with its demo app (`MacUiTests`), but an app run's own checks (`PenShell.Conformance`) do not yet: a dock drag that keeps the canvas at 320, a DYN row whose number and button fit at 240, the dynamics popup inside the window beside the flyout, and the blend menu's cancel adding no step are the obvious four (C18 to C21).
* **The tab strip.** The Mac app's has an overflow menu and an empty state with _New…_ and _Open image…_. Worth comparing when a Windows run reaches 4A.

## Where this lands

* **The spec and the Avalonia shell:** this page's pull request changes [the shell spec](./), [the contract](contract.md), `tokens.json`, `icons.json` and [the Avalonia shell](../../build-a-pen-windows-app/reference-shell/), with tests.
* **The Windows painting app:** [devnotes #173](https://github.com/TheSevenPens/devnotes/issues/173), a Codex run on Seven's PC to bring the app behind the shell up to the Mac app, with a real-pen session at the end.
* **The Windows PenTester:** [devnotes #171](https://github.com/TheSevenPens/devnotes/issues/171), from the Mac run's pen tester and guided session.
