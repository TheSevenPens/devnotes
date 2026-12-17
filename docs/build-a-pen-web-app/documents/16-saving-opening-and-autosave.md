---
description: >-
  Part 4, page 16. Saving and opening in a browser - Save and Save as with file
  handles, the download fallback, saving without stopping the artist, encoding
  only what changed, opening by picker and by d
---

# 16. Saving, opening and autosave

> **Read alongside this page:** [14. Documents and tabs](14-documents-and-tabs.md) for unsaved changes, and [15. The file format](15-the-file-format.md) for what is written.

## Save and Save as

Artists expect what every desktop app does:

* **Save** (Ctrl+S) writes to the document's file, without asking, if it has one. A new document has none, so Save acts as Save as.
* **Save as…** (Ctrl+Shift+S) asks for a name and place, writes there, and from then on the document is that file: its tab shows the new name.
* **Export** stays separate: it writes a flat PNG (from 2B) and does not change which file the document is, nor mark it saved.

### Where the file goes: file handles

The **File System Access API**'s `showSaveFilePicker()` returns a **file handle**. Keep it with the document: later saves write to it with no dialog, which is what Save means.

```js
const handle = await showSaveFilePicker({
  suggestedName: 'Portrait.ora',
  types: [{ description: 'OpenRaster', accept: { 'image/openraster': ['.ora'] } }],
});
const w = await handle.createWritable();
await w.write(bytes);
await w.close();        // the file on disk changes only now
```

`createWritable()` writes to a temporary file, and the real file is replaced only by `close()`; if anything fails first, call `w.abort()` and the old file is untouched. So a failed save never leaves a half-written painting. **Mark the document saved only after `close()` succeeds** (page 14), and on any failure (the disk is full, permission was withdrawn, the artist cancelled the picker) say so and leave it unsaved (check SV4).

**Check that nobody else changed the file.** Another app, or a sync service, may have replaced the file since the app opened or last saved it. Keep its modification time, from `(await handle.getFile()).lastModified`, after each open and save; before the next Save, read it again, and if it differs, ask before replacing the file.

After the page is reloaded, a stored handle needs permission again: `handle.queryPermission({ mode: 'readwrite' })`, and if that is not `granted`, `requestPermission()`, which must be called from a click or key press. Ask at the first Save, not when the page loads.

**Where it works:** Chromium-based browsers on the desktop (Chrome, Edge, Opera and others). At the time of writing, not Firefox or Safari. Test for `'showSaveFilePicker' in window`.

### Without file handles: download and upload

Where the API is missing, **Save as** becomes a **download**: make a `Blob`, give a temporary `<a download="Portrait.ora">` its object URL, click it. The browser decides where the file goes, often the Downloads folder, and may add `(1)` to the name. There is no handle, so **every Save is a Save as**, and the app should say so in its notes. **Open** uses `<input type="file" accept=".ora,.png,.jpg">`. Both paths must produce and read identical files.

## Saving without stopping the artist

A 4000 × 3000 layer takes about a quarter of a second to encode as PNG on the machine the reference was written on, and a painting can have twenty or more; a save could freeze the page for several seconds. So:

* **Only encode what changed** since the last save (check SV1). Keep, for each document, the encoded PNG of each layer and mask with the layer's revision (bumped by every change to its pixels: strokes, fills, transforms, undo, redo). At the next save, reuse what has not changed. The fallbacks of page 15 depend on more than their own layer: a clipped layer's fallback changes when its base is painted, so its key includes the base's revision. The merged image and thumbnail change with any layer, and are always redone.
* **Encode in a worker.** At the start of a save, copy the changed layers' pixels (the history position of that moment is what the file will hold; page 14), and send them to a `Worker`, transferring the copies. The worker converts to straight alpha, compresses with `CompressionStream`, and returns the PNGs. The page keeps painting meanwhile. With tiled layers (Part 2), copy only the tiles, or share them copy-on-write.
* **Show progress** in the status bar (_Saving Portrait.ora… 60%_), and keep the tab's • until the save has finished.
* **One save at a time** per document. A second Ctrl+S during a save waits for it, and saves again only if there is something new.

### Browser notes for the worker

* **Opened straight from disk (`file://`), Chromium refuses to start a worker** from a file (`new Worker('encoder.js')` throws a `SecurityError`). The app must still start and save from `file://` (check E1 of [Verifying](../7-verifying.md)): when `location.protocol === 'file:'`, encode on the page itself, in small steps between frames, or start the worker from a `Blob` URL of its code.
* **There is no `DOMParser` in a worker.** Reading `stack.xml` there needs a small XML reader of your own (the reference's is about 40 lines), which also keeps attribute order fixed for deterministic saves.
* `CompressionStream` and `DecompressionStream` work in workers; mind `deflate` (PNG) and `deflate-raw` (zip) ([page 15](15-the-file-format.md#exact-pixels)).

## Opening

* **File → Open…** (Ctrl+O): `showOpenFilePicker()` where available, which gives a handle so Save writes back to the same file; otherwise the `<input type="file">`. Accept `.ora`, and plain images (PNG, JPEG, WebP), which open as a one-layer document of their size **with no file**: Save asks where, so a reference photo is never overwritten by an `.ora` by accident. Such a document has no unsaved changes until it is edited, so closing an untouched reference photo does not ask.
* **Drag and drop** a file onto the window: a drop on the canvas area opens it as a new document; on the Layers panel, imports it as a layer ([Layer management](../../painting-app-ui/layer-management.md)). In Chromium, `DataTransferItem.getAsFileSystemHandle()` gives a handle for dropped files too.
* **Errors and warnings** from reading (page 15) are shown before the document opens: refused files say why; warnings (pixels cut off, modes not available, a newer version's layers) are listed, and the document opens.
* **A document opened from a file is saved**: nothing to lose yet. Opening a file that is already open brings its tab forward (page 14).
* **Large files:** decode in a worker too, and show progress.

### Recent documents

**File → Open recent** lists the last ten or so documents, with their thumbnails. Store their handles in IndexedDB (handles can be stored there; they cannot go in `localStorage`), with the names. Opening one asks for permission again if needed. Without handles there is nothing to reopen, so the menu is hidden.

## Autosave and recovery

Browsers crash, tabs get killed to free memory, batteries run out, and a reload is one stray key away. **Autosave** keeps a copy of each document that has unsaved changes in the browser's own storage, so at worst a minute's work is lost. It is **not saving**:

* It never touches the artist's file, and never marks the document saved (check SV4). Only Save does that.
* When a document is saved, or closed without saving, its autosaved copy is deleted.

### When to take a snapshot

* **When the artist pauses:** a few seconds (the reference uses 3) with no change.
* **Never during a stroke**, or while a transform is in progress: wait for it to end.
* **At least once a minute** while changes keep coming without a pause (check SV2).
* Encoding is the same as saving, in a worker, reusing the same cache of encoded layers, so a snapshot after one stroke encodes one layer.

### Writing it safely

Where to put it: **IndexedDB** (an object store of `Blob`s or `ArrayBuffer`s), or the **origin private file system** (`navigator.storage.getDirectory()`). Both are private to the app's origin and need no permission.

Write each snapshot **under a new key, then move the document's pointer to it, then delete the old one.** If the tab dies halfway through, the pointer still names the last complete snapshot (check SV3). Overwriting one snapshot in place loses both the old and the new at once if the write is cut off: exactly the moment autosave exists for. If a write fails (most often, storage is full), keep the old snapshot, delete what was half written, and tell the artist once.

**Two races, and how to test them.** Storage writes are asynchronous, so the artist keeps working while a snapshot is being written. The documents reference's first version got both of these wrong while every check passed; testing the race directly found them (devnotes #107):

* **An edit made during the write.** The snapshot holds the document as it was when the write began. A change made while it is being written is not in it, so it must still count as unsaved work afterwards, to be written at the next pause. Clearing "changes pending" when the write finishes loses that edit from autosave until the artist changes something else.
* **Saving or closing during the write.** If the document is saved (or closed without saving) while its snapshot is being written, the write lands afterwards and the next start offers back a document the artist saved, or chose to throw away. Wait for the write in progress before removing the snapshot.

Races like these happen only now and then by themselves, so make them happen every time. In the test, give autosave a store whose write waits for a promise the test controls. Start a snapshot, edit (or save) while it is held, then let it go. Then check the order of the writes and what recovery finds (check SV5). tldraw tests its local storage this way; no timers or sleeps are needed.

Storage can be cleared by the browser when space runs low. Call `navigator.storage.persist()` (the browser may ask the artist, or decide by itself) and show `navigator.storage.estimate()` in Help, so it is clear how much room there is. And say in the app's notes: **autosave is a safety net, not a place to keep work.** Safari, in particular, may clear a site's storage if it is not used for some days.

### Recovery

At startup, look for snapshots. If there are any, before anything else:

```
┌ Recover unsaved work? ──────────────────────────────────┐
│ [thumb] Portrait.ora   – changes from 14:32, 13 Dec     │
│ [thumb] Untitled 2     – from 14:30, 13 Dec             │
│                                                         │
│ [ Discard all ]                     [ Recover selected ]│
└─────────────────────────────────────────────────────────┘
```

Recovered documents open as unsaved, under their old names, with their file handles if they had them (store the handle with the snapshot), so Save writes back to where they came from, after a permission prompt. Discarding asks for confirmation. Recovery must handle **several tabs of the app**: a snapshot belongs to the app instance that wrote it, and another instance that is still running must not offer it. Use the **Web Locks API**: each instance holds a lock named after itself for as long as it runs (`navigator.locks.request('instance:' + id, () => new Promise(() => {}))`), and the browser releases it the moment the tab closes or crashes. At startup, `navigator.locks.query()` lists the instances still alive, with no waiting for replies; offer only snapshots whose instance is not among them. (A `BroadcastChannel` can do it too, but only by asking and waiting for answers that may never come.)

## Leaving with unsaved work

Closing the browser tab or window, or reloading, with unsaved documents: listen for `beforeunload`, call `event.preventDefault()` when any document is unsaved, and the browser asks the artist to confirm. Browsers show their own message, not the app's, and some skip the question if the page has never been interacted with. Autosave is the real protection: take a snapshot on `visibilitychange` to `hidden` as well, which is often the last moment the page gets on a phone or tablet.

## Checks

From the [documents reference](../reference-documents/):

| Check | What it tests                                                                                                                                                                                      | Catches                                                                |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| SV1   | Saving again encodes only what changed: one layer painted, one layer encoded; a clipping base painted, it and the layers clipped to it                                                             | Re-encoding everything at every save; stale fallbacks                  |
| SV2   | Autosave waits for a pause, never during a stroke, and still runs once a minute under constant change                                                                                              | Snapshots mid-stroke; never saving while the artist keeps working      |
| SV3   | A snapshot that fails halfway leaves the previous one whole and recoverable                                                                                                                        | Overwriting a snapshot in place                                        |
| SV4   | Autosave never marks a document saved; a failed save leaves it unsaved; a save that works removes its snapshot                                                                                     | Autosave mistaken for saving                                           |
| SV5   | A save race made to happen every time: an edit made while a snapshot is being written is written at the next pause; a document saved while its snapshot is being written leaves nothing to recover | Edits lost from autosave; saved documents offered back after a restart |

These are tested with a store in memory and a fake clock. In the app, also test with the real storage: fill the quota on purpose, and **crash** the app in the middle of a snapshot. A crash means killing the browser's process, not reloading or navigating away: a page with unsaved work answers those with the `beforeunload` question, which stops an automated test. Gemini's test started Chrome with its own profile folder, stopped the app after the first write of a snapshot, killed Chrome's whole process tree, started Chrome again on the same profile, and checked that recovery offered the previous snapshot ([devnotes #99](https://github.com/TheSevenPens/devnotes/issues/99)). For file handles without a person to click the picker, the **origin private file system** (`navigator.storage.getDirectory()`) gives real `FileSystemFileHandle`s to save to and open from.

## Things that go wrong

* **Save that always asks where**, because the handle was not kept.
* **Marking the document saved when the save starts**, or when the history has moved on (page 14).
* **Freezing the page** for the length of a save.
* **Autosave that marks the document saved**, so closing it no longer asks, and the work exists only in the browser's storage.
* **One autosave slot, overwritten in place.**
* **An edit made during a snapshot's write forgotten,** or a snapshot that lands after the document was saved and is offered back at the next start.
* **Recovery that offers another live tab's work**, which then gets opened twice.
* **Opening a reference photo and pressing Ctrl+S** overwrites it with an `.ora` named `.png`: images open with no file.
