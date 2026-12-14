---
description: Draft. Stage 4 of the agent-build exercise - documents - in two parts - 4A several documents in tabs, 4B the app's own file format (OpenRaster with extensions), saving, opening and autosave.
---

# Stage 4: documents (4A and 4B)

> **Draft.** Its guide pages are written ([Part 4](../documents/README.md), pages 14 to 16), with a tested reference. Review them, and these specs, before briefing an agent.

**Starts from:** your own `stage-3c-done` tag · **Guide:** Part 4, on top of Parts 1 to 3

## What it is for

After stage 3 the app can make a real painting, and lose it all when the tab closes. Stage 4 makes it somewhere work can live: several documents open at once, a file format that keeps everything, and a safety net when the browser crashes.

| Part | Spec | What gets built |
| --- | --- | --- |
| **4A** | [Documents and tabs](stage-4a-documents-and-tabs.md) | New documents of any size in pixels, several open in tabs, each with its own view and history; unsaved changes tracked through the history; closing; opening images as documents for reference; copying between documents |
| **4B** | [Saving and opening](stage-4b-saving-and-opening.md) | The app's own format, packaged as OpenRaster; Save, Save as, Open, recent documents; autosave and recovery |

Each part has its own folder (`stage-4a/`, `stage-4b/`), checks, review comment and tag, as before.

## The order, and why

**4A first:** saving needs to know which document, which file it belongs to, and whether it has unsaved changes. 4A builds all of that with nothing written to disk yet (Export, from 2B, still works, for the front document). 4B adds the file format and everything that reads and writes it.

## Shared code added

| Folder | Holds | Built in |
| --- | --- | --- |
| `shared/documents/` | Open documents, what belongs to each, unsaved changes, the memory budget across them | 4A |
| `shared/file/` | Zip, PNG, the OpenRaster reader and writer with the app's extensions, the encode cache, the worker that encodes | 4B |
| `shared/autosave/` | Snapshots, their storage, recovery | 4B |

## Decisions

Settled with Seven on 13 December 2026:

| Question | Decision |
| --- | --- |
| How are documents shown? | **Tabs**, above the canvas, as in Krita, Clip Studio Paint and Photoshop. The main reason artists have two documents open is a reference image beside the painting |
| Sizes in pixels, or in centimetres at a DPI? | **Pixels only.** Presets named after paper sizes give their size in pixels at 300 dpi |
| Which file format? | **The app's own, packaged as valid OpenRaster** (`.ora`), with the app's features in its own XML namespace and a fallback for each, so Krita, MyPaint and GIMP open the files and see the painting ([page 15](../documents/15-the-file-format.md)) |
| What must it keep? | **Everything, editable, in this app.** Including, from the vector stage, vector layers whose strokes stay strokes: the format keeps layer types it does not know byte for byte, so even an older version of the app cannot destroy them |
| PSD? | A later stage of its own |

## Left out of both parts

PSD; printing and physical sizes; documents that are not rectangles of pixels (animation, pages, comics panels); resizing the canvas or the image; colour profiles and colour management (files are sRGB, unlabelled); cloud storage and sharing; several windows; touch.

## Known limitations

After stage 4, as well as stage 3's (except "cannot be saved"):

* **Layers still have fixed edges.** Pixels outside the canvas are not saved, and those in other apps' files are cut off when opened (with a warning).
* **Other apps see a fallback,** not everything: adjustment layers appear as empty layers, group masks and clipped groups are ignored, and Add and Exclusion are shown as the nearest OpenRaster modes. `mergedimage.png` is always right. If another app saves the file, the app's own data is usually dropped, and only what the other app shows survives.
* **In Firefox and Safari** (at the time of writing) there are no file handles: Save downloads a new copy each time, and Open recent is not available.
* **Autosave lives in the browser's storage,** which the browser can clear. It is a safety net, not a place to keep work.
* **No PSD.**
