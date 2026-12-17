---
description: >-
  Files and autosave for the Windows track - the same OpenRaster format written
  with .NET's zip and zlib classes, Save by writing a temporary file and
  replacing, file paths in place of browser file hand
---

# Files and autosave

> **Replaces** the browser parts of [16. Saving, opening and autosave](../build-a-pen-web-app/documents/16-saving-opening-and-autosave.md). **Keep from it, unchanged:** Save and Save as, Export, saved meaning written, only encoding what changed, one save at a time, autosave not being saving, when to take a snapshot, a new snapshot before the old is deleted, the two races, the recovery dialog. [15. The file format](../build-a-pen-web-app/documents/15-the-file-format.md) applies as it stands: the same `.ora` files, byte for byte, so a painting saved by the web app opens in the Windows app and back.

## Writing the format in .NET

* **The zip:** `System.IO.Compression.ZipArchive`. Write `mimetype` first with `CompressionLevel.NoCompression`. **Set every entry's `LastWriteTime` to one fixed date**, or the file changes at every save (OR7). Then check OR1 on the bytes: that `mimetype` is stored, first, with no extra field, and at offset 38 its content. If `ZipArchive` ever writes something OR1 refuses, write the zip yourself; the format is simple, and the documents reference's `zip.js` is about 70 lines.
* **The PNGs: write your own encoder and decoder,** with `System.IO.Compression.ZLibStream` for the compression and a CRC-32 (`System.IO.Hashing.Crc32`, or 20 lines of your own). Do not save through Avalonia's `Bitmap.Save` or `System.Drawing`: they convert premultiplied pixels to straight color with their own rounding, and OR10 asks for an exact round trip (page 15's [Exact pixels](../build-a-pen-web-app/documents/15-the-file-format.md#exact-pixels)). The encoder needs only 8-bit RGBA, no interlacing; the decoder must also read what other apps write (palette, grey, 16-bit, interlaced) or refuse it with a message.
* **XML:** `System.Xml` (`XmlWriter` with fixed settings: no BOM, `\n` line endings, attributes in a fixed order) and `XmlReader`.

## Save, Save as and Open

**The document keeps its file's full path**: that is the Windows form of the browser's file handle. Save writes to it with no dialog. There are no permissions to ask for again.

**Dialogs:** `TopLevel.StorageProvider.SaveFilePickerAsync` and `OpenFilePickerAsync`, with `.ora` and image file types. Take the path with `TryGetLocalPath()`. A picked file with no local path (rare; a file from a cloud provider that is not downloaded) is refused with a message.

**Writing a file so a failure never damages it:**

1. Write the whole file to a temporary file **in the same folder** (`~Portrait.ora.tmp`), so the last step is a rename on one disk.
2. `FileStream.Flush(flushToDisk: true)`, then close it.
3. Replace: if the target exists, `File.Replace(temp, target, null)`, which keeps the target's attributes and permissions; if not, `File.Move(temp, target)`.
4. Only now mark the document saved, at the history position where the save began ([page 14](../build-a-pen-web-app/documents/14-documents-and-tabs.md)).

On any failure (the disk is full, the file is read-only, another program has it open, the folder has gone), delete the temporary file, say what happened in words the artist understands ("Portrait.ora is open in another program"), and leave the document unsaved. A temporary file left by a crash is deleted at the next save to that folder.

**Saving without stopping the artist.** Take the copies of the changed layers on the UI thread at the start of the save, as the web page says, then encode and write on the thread pool (`Task.Run`). One save at a time per document: a `SemaphoreSlim(1)` per document, and a second Ctrl+S during a save waits, then saves again only if there is something new. Report progress to the status bar through the dispatcher.

**Opening:** Open…, plain images opening with no file, errors before the document opens, a file already open bringing its tab forward: all as on the web. Also:

* **Drag and drop** of files from Explorer: Avalonia's `DragDrop` with the files format.
* **A file named on the command line** opens at start, so `Pen.App.exe Portrait.ora` works. Registering the app as the handler for `.ora` needs an installer, and is left out.
* **Two copies of the app** can run, like two browser tabs. A file open in one is not known to the other; opening it in both is allowed, and the last to save wins. Say so in the notes.

**Recent documents:** the last ten paths, with thumbnails, in `%APPDATA%\<app name>\recent.json`. A path that no longer exists is shown greyed with "not found" and removed when chosen. There are no handles to lose, so the menu is never hidden.

## Autosave and recovery

**Where:** `%LOCALAPPDATA%\<app name>\Autosave\` (from `Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData)`). Not in the document's folder, and not in roaming app data, which may be copied between machines.

**Writing safely:** the web page's scheme, with files. Each snapshot is a new file (`<document id>-<number>.ora`), written, flushed to disk and closed. Then the document's **pointer** (`<document id>.json`: the snapshot's name, the document's name and path, the time) is written to a temporary file and moved over the old pointer with `File.Move(tmp, pointer, overwrite: true)`. Then the old snapshot is deleted. Killed at any point, the pointer names a whole snapshot. The two races apply unchanged, and the held-write test of SV5 works the same way: give autosave a store whose write waits on a `TaskCompletionSource` the test controls.

**Which instance a snapshot belongs to.** The web app uses Web Locks; Windows gives the same thing with files. Each running instance creates `Autosave\<instance id>\` and holds `instance.lock` in it open with `FileShare.None` for as long as it runs. Windows closes the file the moment the process ends, however it ends. At startup, for every other instance folder, try to open its lock file: if that fails with a sharing violation, that instance is still running and its snapshots are not offered; if it succeeds, it is gone, and its snapshots are offered for recovery (then its folder is deleted once they are recovered or discarded). No waiting for replies, and no stale locks after a crash.

**Recovery** is the web page's dialog. Recovered documents open unsaved, under their old names, with their old paths, so Save writes back to where they came from.

## Leaving with unsaved work

* **Closing the window:** in `Window.Closing`, if any document is unsaved, set `e.Cancel = true`, ask (Save all, Don't save, Cancel, with the list of documents) and close again from code if the answer allows it. A failed save keeps the window open.
* **Windows shutting down or signing out:** the application lifetime's `ShutdownRequested`. Take a snapshot of every unsaved document straight away; Windows may not wait for a question.
* **Minimising or switching away** is a good moment for a snapshot too, as `visibilitychange` is on the web.

## Checks

SV1 to SV5, OR1 to OR10 and DC1 to DC6 port by ID ([Testing](5-testing.md#the-core-checks-ported-by-id)): they test the core and the store, with a store in memory and a fake clock. Then, with the real file system, in a temporary folder:

| Check | What it tests                                                                                                                                                                                                                                                                                                               | Catches                                                                         |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| WF1   | A save that fails after writing half the temporary file (the test's stream throws) leaves the old file byte for byte, no temporary file, and the document unsaved                                                                                                                                                           | Writing over the file in place; a temporary file left behind                    |
| WF2   | Saving to a read-only file, and to a file another stream holds open without sharing, shows a message and leaves the document unsaved                                                                                                                                                                                        | Crashing on an `IOException`; marking it saved anyway                           |
| WF3   | A file written by the web reference opens with the same pixels, and saving it unchanged gives the same bytes (OR7 across the two apps)                                                                                                                                                                                      | A .NET zip or PNG detail that differs                                           |
| WF4   | Two instances: each holds its lock; one's live snapshots are not offered by the other; after one is killed, the other (or a new one) offers its snapshots                                                                                                                                                                   | Offering a running instance's work; stale locks after a crash                   |
| WF5   | **Crash in the middle of a snapshot**: the test starts the app as a process with its own autosave folder and a test switch that holds the second snapshot's write; paints; waits for the hold; kills the process tree (`Process.Kill(entireProcessTree: true)`); starts it again; recovery offers the first snapshot, whole | Overwriting the snapshot in place; a pointer moved before its file was complete |
| WF6   | Closing with unsaved work asks; Cancel and a failed save keep the window open; Don't save removes the snapshot                                                                                                                                                                                                              | Losing work on close; snapshots of discarded work offered back                  |

The crash test kills the process because closing it would ask about unsaved work, as the web page found with `beforeunload`. Opening the saved files in Krita and GIMP (OR3, OR4) is done by Seven at the end.

## Things that go wrong

* **Writing straight over the artist's file**, so a full disk or a crash leaves half a painting.
* **The temporary file in `%TEMP%`**, so the final move crosses disks, is a copy, and is not atomic.
* **Saving PNGs through a graphics library**, so pixels drift at every save.
* **`ZipArchive`'s default times**, so every save is a different file.
* **A named mutex or a process list** to find dead instances, which a reused process id or a crash can fool; the lock file cannot be.
* **Catching only `UnauthorizedAccessException`**, when a file open in another program throws `IOException`.
