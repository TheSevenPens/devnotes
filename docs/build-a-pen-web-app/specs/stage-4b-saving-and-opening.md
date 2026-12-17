---
description: >-
  Draft. The spec for stage 4B of the agent-build exercise - saving and opening
  - the app's own format packaged as OpenRaster with extensions and fallbacks,
  Save and Save as with file handles and withou
---

# Stage 4B: saving and opening

> **Draft.** Its guide pages are written ([Part 4](../documents/), pages 15 and 16). Review them, and this spec, before briefing an agent.

**Folder:** `stage-4b/` · **Starts from:** your own `stage-4a-done` tag · **Ends with:** `stage-4b-done` · **Overview:** [Stage 4](stage-4-documents.md)

## What it is for

Work that survives. An artist saves a painting, closes the browser, comes back the next day and finds every layer, group, mask, clipping, adjustment, blend mode and lock as they left them. They open the same file in Krita and see the painting. And when the browser crashes in the middle of a session, the app offers back what it was doing.

**The workflow it must support:** paint 3A's shading workflow (groups, clipping, a mask, an adjustment); Save as `shading.ora`; paint one more stroke (•); Save (no dialog; the • goes); close the tab and reopen the app; Open recent → `shading.ora`: identical, pixel for pixel; paint; kill the browser tab without saving; reopen: recovery offers the unsaved work, which comes back with its last stroke.

## Read first

1. [15. The file format](../documents/15-the-file-format.md).
2. [16. Saving, opening and autosave](../documents/16-saving-opening-and-autosave.md).
3. [14. Documents and tabs](../documents/14-documents-and-tabs.md), again, for unsaved changes.

## The screen

4A's screen. The `File` menu now reads: _New… · Open… · Open recent ▸ · Save · Save as… · Export PNG… · Close_, with the shortcuts beside them. A status-bar message shows saving progress. The recovery dialog of [page 16](../documents/16-saving-opening-and-autosave.md#recovery) appears at startup when there is anything to recover.

## Every element

| Element         | What it does                                                                                                                                                                                                                          |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Save            | Writes the front document to its file with no dialog; for a document with no file, Save as. With file handles: writes in place through `createWritable()`. Without: a download (and the app's notes say every save is a new download) |
| Save as…        | Asks for a name and place; the document becomes that file, its tab takes the name                                                                                                                                                     |
| Open…           | `.ora` files (this app's and other apps'), and images (PNG, JPEG, WebP) as in 4A. A file already open brings its tab forward. Errors are shown and nothing opens; warnings are listed and the document opens                          |
| Open recent ▸   | The last ten files, with thumbnails, where file handles exist. Hidden where they do not                                                                                                                                               |
| Saving progress | _Saving shading.ora… 60%_ in the status bar; the tab's • stays until the save has finished; the pen keeps painting meanwhile                                                                                                          |
| Close's _Save_  | Now works: saves, and closes only if the save succeeded                                                                                                                                                                               |
| Recovery dialog | At startup, if snapshots exist from an app instance no longer running: each document with its thumbnail, name and time; recover selected, or discard all (confirmed)                                                                  |
| Help → Storage  | How much browser storage autosave uses and has, whether it is persistent, and _Ask to keep storage_ (`navigator.storage.persist()`)                                                                                                   |
| Leaving         | With unsaved documents, closing or reloading the page asks (`beforeunload`)                                                                                                                                                           |

## Rules

* **The format is** [**page 15**](../documents/15-the-file-format.md)**'s:** valid OpenRaster, with the app's own namespace for everything OpenRaster lacks, a fallback for each, `mergedimage.png` exactly as the app shows the picture, unknown layer types and attributes in the app's namespace kept byte for byte, deterministic bytes. Every feature built in stages 2 and 3 is saved; list them in the notes, and check each.
* **Saved means written:** the document is marked saved only when the file is closed successfully, at the history position where the save began.
* **Saving never freezes painting:** encoding in a worker, and only layers that changed since the last save or snapshot.
* **Autosave is not saving:** snapshots in the browser's storage, after a pause or once a minute, never mid-stroke, written under a new key before the old is deleted; they never mark a document saved, and are deleted when it is saved or closed without saving.
* **Damaged files are refused,** never opened in part.
* **A file changed by someone else is not overwritten without asking.** Before replacing a file, check that it has not changed since it was opened or last saved (its modification time); if it has, ask.

## Left out

PSD; files from other apps' own formats (`.kra`, `.clip`, `.procreate`); color profiles; saving several documents at once; version history beyond undo; cloud storage.

## Known limitations

As well as [stage 4's](stage-4-documents.md#known-limitations):

* Layers outside the canvas are cut off when opening other apps' files, with a warning.
* What other apps show of these files is a fallback ([page 15](../documents/15-the-file-format.md#the-apps-extensions)).

## How it is checked

1. **The guide's checks** for pages 15 and 16 (OR1–OR10, SV1–SV5), on the app's real files and storage, and page 14's again now that saving exists. Fault proofs. **Every earlier part's checks again.**
2. **Tests that combine features:**
   * **Everything round-trips:** a document using every feature from stages 2 and 3 (every blend mode, both kinds of group, clipping to a layer and to a group, masks on a layer, a group and an adjustment, each adjustment kind, hidden layers, locks, alpha lock, an empty layer, a layer painted only near one corner, transparent paper and colored paper) is saved and opened: the same tree, settings and pixels, and the same picture. Saving it again gives the same bytes.
   * **Other apps' view:** the saved file read with the app's extensions ignored gives clipped and masked layers within 1/255 of the app's picture; `mergedimage.png` matches exactly.
   * **Other apps' files:** hand-made OpenRaster files (top-first order, offsets including negative, a pass-through group, a blend mode the app lacks, a grey PNG) open as page 15 says, with the warnings.
   * **A later version's layer:** a file with a layer of an unknown `pw:type` and its own data files opens with the layer locked; renaming it, painting on another layer and saving keeps its data byte for byte. The same file with that layer's picture changed by another app opens with both: the layer unchanged, and the other app's picture as a hidden pixel layer above it (OR9).
   * **Saving while painting:** a stroke drawn during a slow save (slowed on purpose for the test) is not in the file, and the document is still unsaved after it. Undo that stroke: the document is saved again, because it is back at the step where the save began.
   * **Only what changed:** saving after painting one layer of a ten-layer document encodes one layer (count it).
   * **Crashes:** the page is closed by the test in the middle of a snapshot; on reopening, the previous snapshot is offered and opens. The page is closed in the middle of a Save that replaces an existing file: the file on disk is either the old one or the new one, never a mix, and a painted pixel read from it is right. On Windows, kill the process for real, from a separate test process.
   * **Changed elsewhere:** change the saved file on disk from the test, then Save: the app asks before replacing it. Storage made full on purpose: the snapshot fails, the old one is kept, the artist is told once.
   * **Without file handles:** with `showSaveFilePicker` removed for the test, Save downloads a file identical to the one written with handles.
3. **Speed:** saving a 4000 × 3000 document of ten layers does not stop a stroke drawn meanwhile (frame times during the save, as in PF5); saving it again after one stroke takes a fraction of the first save's time.
4. **Other apps, once, by hand or with their command lines if installed:** a saved file opens in Krita (or GIMP, or MyPaint) showing the layers; report what it shows and what it does not. If none is available, say so.
5. **The page starts** every way it is opened; the launcher's links work.
6. **The review comment** for 4B, and the review of stage 4 as a whole.
7. **A real pen, at the end of the run:** the workflow above, with a real file, a real browser restart and a real killed tab.
