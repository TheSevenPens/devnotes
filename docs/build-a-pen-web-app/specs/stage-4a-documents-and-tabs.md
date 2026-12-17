---
description: >-
  Draft. The spec for stage 4A of the agent-build exercise - documents and tabs
  - new documents sized in pixels, several open in tabs with their own view and
  history, unsaved changes tracked through the
---

# Stage 4A: documents and tabs

> **Draft.** Its guide page is written ([Part 4](../documents/), page 14). Review it, and this spec, before briefing an agent.

**Folder:** `stage-4a/` · **Starts from:** your own `stage-3c-done` tag · **Ends with:** `stage-4a-done` · **Overview:** [Stage 4](stage-4-documents.md)

## What it is for

An artist paints with a reference open beside the painting: a photo of a pose, a color study, an earlier version. 4A lets them open both, switch between them with the brush still in hand, pick colors from one and paint with them in the other, and copy part of one into the other. Nothing is saved to disk yet (4B). The app has kept several documents since 2A ([Documents from stage 2A](implementation-order.md#documents-from-stage-2a)), but showed only one: 4A adds what puts them on screen, the tab strip, the new-document dialog, closing, and the memory budget, and finishes tracking whether each has changes to lose.

**The workflow it must support:** make a new 2480 × 3508 document (the A4 preset); open a photo as a second document; pick a color from the photo; switch back and paint with it; select part of the photo, copy, switch, paste it as a new layer and move it; undo in each document independently; close the photo (not asked: no changes); try to close the painting (asked, Cancel keeps it).

## Read first

1. [Part 4 overview](../documents/).
2. [14. Documents and tabs](../documents/14-documents-and-tabs.md).
3. [The app shell](../../painting-app-ui/app-shell.md), for the tab strip and the `File` menu.
4. [2. Layers, eraser and undo](../painter/2-layers-and-undo.md), again, for undo and its memory budget.

## The screen

3C's screen, in the same shell, with the **tab strip** filled in and new `File` items:

```
┌────────────────────────────────────────────────────────────────────────────┐
│ File   Edit   Layer   Select   View   Help                                  │
├────────────────────────────────────────────────────────────────────────────┤
│ [ Portrait • ×] [ pose-ref.jpg ×]  [+]                                   ▾ │  tab strip
├──────────────────────────────────────────────────────┬─────────────────────┤
│                                                      │ ▾ TOOLS             │
│                 Drawing canvas                       │ …                   │
│                (the front document)                  │                     │
├──────────────────────────────────────────────────────┴─────────────────────┤
│ 67% · 0° · Round 16 px · Layer 2 · memory 310 MB     │ Fit 100% − [67% ▾] + │
└────────────────────────────────────────────────────────────────────────────┘
```

## Every element

| Element                                  | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| File → New… (and **+** on the tab strip) | The new document dialog of [page 14](../documents/14-documents-and-tabs.md#making-a-new-document): name, preset, width and height in pixels, swap, background (white, transparent, a color), the memory a layer will take and what is left. Create is disabled, with the reason beside the field, for sizes that are not whole numbers from 1 to 16384, or do not fit in memory. The new document opens in a tab to the right of the front one, fitted |
| File → Open image…                       | Opens a PNG, JPEG or WebP as a new document of its size, one layer, with no file (so Save asks where), and no unsaved changes until it is edited (so closing an untouched reference does not ask). Also by dropping an image on the canvas. (Dropping on the Layers panel imports it as a layer, as in 3A)                                                                                                                                             |
| Tab                                      | The document's name; **•** when it has unsaved changes; **×** closes it. Click to bring it to the front. The window title shows the front document's name and mark                                                                                                                                                                                                                                                                                     |
| ▾ at the end of the strip                | Lists every open document; shown when the tabs do not fit (the strip scrolls)                                                                                                                                                                                                                                                                                                                                                                          |
| File → Close                             | Closes the front document; asks first if it has unsaved changes ([page 14](../documents/14-documents-and-tabs.md#closing)): _Save_ is greyed out until 4B, with a note saying so; _Don't save_; _Cancel_                                                                                                                                                                                                                                               |
| Empty window                             | When no document is open: _New…_ and _Open image…_ buttons. Tools that need a document are disabled                                                                                                                                                                                                                                                                                                                                                    |
| View → Next document, Previous document  | Keys only where the browser lets them through ([page 14](../documents/14-documents-and-tabs.md#keys))                                                                                                                                                                                                                                                                                                                                                  |
| Copy, paste between documents            | The clipboard from 3C is the app's, not a document's: copy in one, paste in another as a new layer, at the same position, as a floating selection to move                                                                                                                                                                                                                                                                                              |
| Eyedropper                               | Picks from the front document; the color it picks is the app's, so it is there in every tab                                                                                                                                                                                                                                                                                                                                                            |
| Status bar                               | _Memory_: layers and undo of all open documents, against one budget. It replaces the _undo_ figure the status bar had since 2A                                                                                                                                                                                                                                                                                                                         |

Everything from earlier stages works in every document, independently: layers, history, view, selection, transforms, the brush cache. The tools, brushes, their settings, colors and panels are the app's, the same in every tab.

## Rules

* **Each document keeps its own** layers, view, history, selection and unsaved state; **the app** keeps tools, brushes, colors, panels and shortcuts ([the table](../documents/14-documents-and-tabs.md#what-belongs-to-a-document-and-what-to-the-app)). Switching shows a document exactly as it was left.
* **Unsaved changes follow the history:** undoing back to the saved position (for now: to when it was made or opened) clears the •. View changes do not set it. **Mark the saved position by the history step itself, not by how many steps deep it is:** undo two steps and make a new edit, and the document is unsaved, though the history is as deep as when it was saved.
* **Nothing switches documents during a stroke** or an unapplied transform.
* **One memory budget** for all documents. Before making or opening a document, check it fits; never leave a half-made one.
* Documents behind the front one drop their cached pictures, and rebuild them when they come forward.

## Left out

Saving and opening the app's files (4B); resizing the canvas; dragging tabs to reorder them or into windows of their own; showing two documents side by side; documents in several browser tabs sharing anything.

## Known limitations

As well as [stage 4's](stage-4-documents.md#known-limitations):

* **Nothing can be saved yet,** except by Export as a flat PNG (from 2B). Closing the browser tab loses everything, with only the browser's own warning (`beforeunload`).
* Some document keys (Ctrl+N, Ctrl+W, Ctrl+Tab) belong to the browser in a normal tab, and work only from the menus and the tab strip.

## How it is checked

1. **The guide's checks** for page 14 (DC1–DC6), in the app's own terms: unsaved state through undo and redo, including after undoing past the saved point and branching; each document's own view and history; closing and which tab comes forward; size and memory limits in the dialog. Fault proofs. **Every earlier part's checks again,** run in a second document as well as the first, with a third open behind.
2. **Tests that combine features:**
   * **The workflow** above, start to finish, with pixel checks after each step.
   * **Independence:** with two documents of different sizes, a stroke, a fill, a selection, a transform and five undos in one change no pixel, setting or history in the other; switching back restores zoom, pan, rotation and mirroring exactly.
   * **Commands follow the front document:** with the panels already built, make a second document of an odd size (1001 × 777) and switch to it. Change a layer's opacity, Select All, paste and undo: each acts on the second document, and the first is unchanged. A command that kept a reference to the first document edits the wrong tab without any error, so build the panels first, then switch.
   * **Out of the way and back:** in the same workflow, hide the panels (canvas only) and bring them back, and close the last tab: the window shows its empty state, and every shortcut works again after a new document is made.
   * **The brush is the app's:** change brush, size and color in one document, switch: the same in the other.
   * **Memory:** with a small budget set for the test, a new document that would not fit is refused with the reason, and nothing is made; closing a document frees its memory (the figure goes down).
   * **Keys:** each document command from the menu and the tab strip; which shortcuts reach the page in this browser, recorded in the app's notes.
3. **Speed:** switching between two 4000 × 3000 documents of ten layers shows the other document within a quarter of a second; the first stroke after switching is as fast as any.
4. **The page starts** every way it is opened; the launcher's links work.
5. **The review comment** for 4A, as the brief asks.
6. **A real pen, at the end of the run:** the workflow above, with the pen only (the tab strip, the dialog, the eyedropper across documents).
