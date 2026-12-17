---
description: >-
  Part 4 of the guide. Documents - several open at once in tabs, the app's own
  file format packaged as OpenRaster with extensions and fallbacks, saving and
  opening in a browser, autosave and recovery -
---

# Part 4: documents

Until now, the app had one painting, made when the page loads and lost when it closes. Part 4 makes it a place where work lives: several documents open at once, in tabs (most often a painting and a reference image), and a file format that gives back everything exactly. It matches [stage 4](../specs/stage-4-documents.md).

**Read Parts 1 to 3 first.** The file format must keep everything Part 3 built, and unsaved changes are tracked through Part 2's undo.

| Page                                                                  | What it adds                                                                                                                                                                                                                   | Stage |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----- |
| [14. Documents and tabs](14-documents-and-tabs.md)                    | What belongs to a document and what to the app; new documents in pixels; tabs; unsaved changes tracked through the history; closing; memory across documents; the keys a browser keeps                                         | 4A    |
| [15. The file format](15-the-file-format.md)                          | The app's own format, packaged as a valid OpenRaster file: extensions in their own namespace, a fallback for each, layer types to come (vector layers) kept byte for byte; other apps' files; exact alpha; deterministic saves | 4B    |
| [16. Saving, opening and autosave](16-saving-opening-and-autosave.md) | Save and Save as with file handles, and without; saving without stopping the artist; opening; recent documents; autosave and recovery; leaving with unsaved work                                                               | 4B    |

## Why OpenRaster, and what it must keep

Settled with Seven on 13 December 2026: the app's format is **its own, packaged as valid OpenRaster** (`.ora`), so other apps can open its files, with the app's features carried in extensions. The hard requirement is that **this app gets back everything, editable**, including, from a later stage, **vector layers whose strokes stay strokes**. Page 15 shows how the format guarantees that even across versions. PSD is a later stage of its own.

## The reference and its checks

The [documents reference](../reference-documents/) implements pages 14 to 16, on top of the [compositing reference](../reference-compositing/)'s layer tree. It runs in Node, with no packages:

| Checks   | Page                                                                         |
| -------- | ---------------------------------------------------------------------------- |
| DC1–DC6  | [14. Documents and tabs](14-documents-and-tabs.md#checks)                    |
| OR1–OR10 | [15. The file format](15-the-file-format.md#checks)                          |
| SV1–SV5  | [16. Saving, opening and autosave](16-saving-opening-and-autosave.md#checks) |

`node test.mjs` runs all 21; `node check-faults.mjs` puts 23 known mistakes back one at a time, and each makes its check fail.

**The reference is not an app.** It has no tabs on a screen and no file pickers: those are browser features, and the pages describe them; stage 4 asks an agent to build them, with checks in the browser. **Nothing here has been tried with a real pen**, and the files it writes have not yet been opened in Krita, MyPaint or GIMP: doing so is part of stage 4B's checks.

**Do not copy the reference.** Build your own, and use its checks as a list of what to test.
