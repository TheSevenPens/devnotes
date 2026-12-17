---
description: >-
  Part 4, page 14. Several documents open at once, in tabs - what belongs to a
  document and what to the app, the new document dialog in pixels, switching,
  closing, unsaved changes tracked against the un
---

# 14. Documents and tabs

> **Read alongside this page:** [2. Layers, eraser and undo](../painter/2-layers-and-undo.md), because unsaved changes are tracked through the undo history, and [The app shell](../../painting-app-ui/app-shell.md) for where the tabs go.

Until now the app has had one document, made when the page loads. Artists work with several. The most common reason is not several paintings at once but **a reference image**: a photo, a pose, a color study, open in its own tab beside the painting, to look at and pick colors from. Krita, Clip Studio Paint and Photoshop all show open documents as **tabs** above the canvas, and that is what this page builds.

## What belongs to a document, and what to the app

Get this split right first; most of the rest follows from it.

| Each document has its own                                | The app has one of each, shared by all documents  |
| -------------------------------------------------------- | ------------------------------------------------- |
| Layers and their pixels, masks, adjustments; size; paper | Tools, brushes and their settings, the brush size |
| The **view**: zoom, pan, rotation, mirroring             | The colors (foreground, background, recent)       |
| The **undo history**                                     | The panels, their sizes and which are folded      |
| The selection (and what _reselect_ brings back)          | Shortcuts                                         |
| The file it came from or was saved to, and its name      | The clipboard                                     |
| Whether it has unsaved changes                           | Preferences                                       |

Switching tabs keeps the brush in the artist's hand, at its size and color, as in every desktop app: they pick a color from the reference tab, switch back, and paint with it. And switching back to a document shows it exactly as it was left: the same zoom, pan and angle, the same layer selected (check DC3).

## Making a new document

**File → New…** opens a dialog:

```
┌ New document ─────────────────────────────────────────┐
│ Name        [ Untitled 2                         ]    │
│ Preset      [ Screen 1920 × 1080              ▾ ]     │
│ Width       [ 1920 ] px     ⇄                         │
│ Height      [ 1080 ] px                               │
│ Background  (•) White  ( ) Transparent  ( ) Color ■  │
│                                                       │
│ One layer: 7.9 MB · memory in use: 312 MB of 2048 MB  │
│                                   [ Cancel ] [Create] │
└───────────────────────────────────────────────────────┘
```

* **Pixels only.** No DPI, no centimetres, no print size: the app paints pixels, and a size in pixels is the one fact that matters. A preset such as _A4, 300 dpi_ is simply its pixel size, 2480 × 3508, with the name telling artists where the numbers came from. Physical sizes can come with printing, if that is ever added.
* **Presets** that artists use: the screen sizes (1920 × 1080, 2560 × 1440, 3840 × 2160), square (2048 × 2048, 4096 × 4096), common paper sizes at 300 dpi (A4, A5, US Letter), and _the size of the clipboard image_ when there is one. The last-used size is remembered.
* **⇄ swaps** width and height (portrait and landscape).
* **Background:** white paper, transparent, or a color: the document's paper from 2B, which the file format keeps (page 15).
* **Limits, checked before anything is made** (check DC6): whole numbers, 1 to 16384 pixels on each side, and enough memory left (below). Say what is wrong in the dialog, next to the field, and keep Create disabled; do not make the document and then fail.

A new document opens in a new tab, to the right of the current one, and comes to the front, fitted to the window.

## Tabs

A strip between the menu bar and the canvas, one tab per document:

```
 [ Portrait.ora • ×] [ pose-ref.png ×] [ Untitled 3 ×]  [+]
```

* **The name** is the file's name, or _Untitled N_ for a document never saved. A **•** marks unsaved changes. The window's title (`document.title`) shows the front document's name and mark too, so the browser's tab says which painting this is.
* **Click** a tab to bring it to the front. **×** closes it (below). **+** is _File → New…_.
* **Too many tabs to fit:** the strip scrolls sideways, and a **▾** at its end lists every open document by name.
* **Not while painting:** a pen on the canvas, or a transform not yet applied, belongs to the front document. Commands that switch or close documents wait until the stroke has ended, and ask about an unapplied transform (apply or cancel) before switching.

The tab strip is part of the [app shell](../../painting-app-ui/app-shell.md) from the start, showing the one document's name, so adding documents changes no layout.

### Opening a file that is already open

Opening a file that already has a tab brings that tab to the front instead of opening a second copy (check DC4); two copies of one file, saved separately, would overwrite each other's work. In the browser, compare file handles with `FileSystemFileHandle.isSameEntry()`, not by name: two different folders can each hold a `sketch.ora`. Files opened without a handle (from the file picker fallback, page 16) cannot be compared, and open as new documents.

## Unsaved changes

A document has unsaved changes when **what is on screen differs from what is in its file**. Track that through the undo history, not with a flag that any change sets:

* Remember the **history position** at which the file was saved. The document is unsaved whenever the history is anywhere else.
* So **undoing back to the saved position makes it saved again** (check DC1). Artists rely on this: paint a stroke, think better of it, undo, and close without being asked to save.
* If the artist undoes past the saved position and then does something new, the undone steps, including the saved position, are gone: the document now matches no position in the history and stays unsaved, whatever is undone or redone, until it is saved again (DC1).
* **Saving takes time** (page 16), and the artist can keep painting while a big file is written. Note the history position when the save **starts**, since that is the state being written, and mark that position saved when it finishes. Marking the position the history has reached by then would call strokes saved that are not in the file (check DC2).
* A new, empty document has nothing to lose: it is not unsaved until something is done to it.

Things that are not part of the picture (zoom, pan, which layer is selected, a folded group) change nothing in the file and do not make a document unsaved, as in Krita and Clip Studio Paint. Changes to the layers' settings (opacity, blend mode, visibility, names) do, and are undo steps.

## Closing

Closing a document with unsaved changes asks first:

```
┌──────────────────────────────────────────────────┐
│ Save changes to "Portrait.ora" before closing?   │
│                                                  │
│      [ Don't save ]       [ Cancel ]  [ Save ]   │
└──────────────────────────────────────────────────┘
```

* **Save** saves (or asks where, for a new document) and closes only if the save worked. A save that fails, or is cancelled in the file picker, leaves the document open (check DC5).
* **Don't save** closes and loses the changes. **Cancel**, Escape, or clicking outside, does nothing.
* Make the safe button the default (Save), and put _Don't save_ apart from it, so a hurried Enter never loses work.
* After closing the front tab, the one to its **right** comes to the front, or to its left if it was the last; closing a tab behind leaves the front one where it is. These are the browser's own rules for its tabs, so they feel familiar.
* **Closing the last document** leaves an empty window with _New…_ and _Open…_ buttons, and the recent documents (page 16). Tools that need a document are disabled.

Closing the browser tab or window, or reloading, with unsaved documents is page 16's.

## Memory across documents

Each document's layers are in memory whether its tab is in front or not, and a browser tab gets a few gigabytes at most ([Part 2, page 2](../painter/2-layers-and-undo.md)). A 4000 × 3000 layer is 48 MB; ten of them in each of three documents is 1.4 GB before undo. So:

* **Keep one budget for the whole app,** not one per document, and show memory in use (the status bar's undo figure becomes _memory: layers + undo_). Undo's own budget is shared too: when it is exceeded, drop the oldest steps of the documents in the background first.
* **Before making or opening a document**, check that it fits: its layers, plus room for its cached picture (check DC6). If it does not, say so, with the numbers, and suggest closing a document. A refused `new Uint8ClampedArray()` throws a `RangeError`; catch it, and report it the same way, rather than leaving a half-made document.
* **Documents not in front** do not need their cached pictures (page 6's cache below the painted layer, and the screen's composite). Drop them when a tab goes to the back, and rebuild them when it comes forward: one full render, a fraction of a second. **Rebuild only the screen's picture.** The cache below the painted layer is for strokes: build it when a stroke starts, as page 6 says, not during the switch. Gemini's build first filled that cache for the whole document on every switch, about 48 MB on a 4000 × 3000 document of ten layers, and a switch took 650 ms; without it, and skipping transparent pixels four at a time, under 210 ms ([devnotes #99](https://github.com/TheSevenPens/devnotes/issues/99)).

## Keys

| Command                    | Key                      | Notes     |
| -------------------------- | ------------------------ | --------- |
| New…                       | Ctrl+N                   | See below |
| Open…                      | Ctrl+O                   |           |
| Save, Save as…             | Ctrl+S, Ctrl+Shift+S     | Page 16   |
| Close                      | Ctrl+W                   | See below |
| Next and previous document | Ctrl+Tab, Ctrl+Shift+Tab | See below |

**A web page cannot have some of these.** In a normal browser tab, the browser keeps Ctrl+N (new window), Ctrl+T, Ctrl+W (close the browser tab) and Ctrl+Tab (switch browser tabs) for itself, and `preventDefault()` does not get them back; an app installed as a Progressive Web App, in its own window, receives more of them. So every one of these commands must also be in the `File` menu and on the tab strip, and the shortcut registry should list them with the keys that actually reach the page in the browser it is in. Ctrl+O and Ctrl+S do reach the page; prevent the browser's own _open_ and _save page_ when the app handles them. Check each with script-made keys **and** by hand, since script-made keys reach the page even when real ones do not.

## Checks

From the [documents reference](../reference-documents/):

| Check | What it tests                                                                                                                        | Catches                                                               |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------- |
| DC1   | Unsaved follows the history: undoing to the saved position is saved; a new step after undoing past it is unsaved until the next save | A flag set by any change; a saved position that survives a new branch |
| DC2   | Painting while a save is written leaves the document unsaved; undoing back to where the save began makes it saved                    | Marking the position reached when the save finishes                   |
| DC3   | Each document keeps its own view and history                                                                                         | One view, or one history, shared by all                               |
| DC4   | Opening a file already open brings its tab forward                                                                                   | Two copies of one file                                                |
| DC5   | Closing asks only when unsaved; Cancel and a failed save keep it open; the tab to the right comes forward                            | Losing work on a failed save; the wrong tab in front                  |
| DC6   | New documents: 1 to 16384 whole pixels a side, within the memory left, with a reason when not                                        | Making a document that cannot fit, then failing                       |

## Things that go wrong

* **One global "dirty" flag** set by any change: undoing back to the saved state still asks to save, and artists learn to click _Don't save_ without reading.
* **Undo's memory budget drops the oldest steps** and the saved position, counted as an index into the history, now points at the wrong step. Shift it with the steps dropped, or count positions from the start of the session.
* **The brush, or the color, belongs to the document**, so switching to the reference tab and back changes the brush.
* **The view is reset when switching tabs,** or shared between them.
* **Switching documents in the middle of a stroke** (a key pressed while the pen is down), leaving half a stroke on one document and the rest on another.
* **Relying on Ctrl+N, Ctrl+W or Ctrl+Tab** in a browser tab.
