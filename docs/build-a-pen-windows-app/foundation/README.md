# The foundation libraries

The parts of [the foundation](../foundation.md) that need no pen and no screen, as plain .NET libraries with their tests. They target `net10.0`, use no Avalonia and no Windows APIs, and build and test on any machine, so a `net11.0` app references them as they are.

```
dotnet test Pen.Foundation.slnx
```

| Project | What it is |
| --- | --- |
| `src/Pen.Document` | The document model: layer pixels and masks (sparse, copy-on-write tiles), the layer tree and its layer contract, undo history, open documents and tabs, the exact reference compositor, selection geometry, and vector strokes with their spatial index |
| `src/Pen.Strokes` | The path between pen reports ([From pen samples to a good stroke](../../processing-pen-data/pen-data-to-strokes.md)): `StrokeCurve` and `CurveFeeder` (freehand curve reconstruction, the same points as the web reference painter's `curve.js`), `InkSpacing` and `DabWalker` (dabs by distance with the leftover carried, ink spacing, pressing harder in place) |
| `src/Pen.OpenRaster` | The file format ([page 15](../../build-a-pen-web-app/documents/15-the-file-format.md)) and saving ([Files and autosave](../4-files-and-autosave.md)): zip, PNG, `stack.xml`, reading and writing, the vector layer codec, atomic saves, autosave and recovery |
| `tests/Pen.Document.Tests` | Edges and partial tiles, copy-on-write, the layer contract, history, DC1–DC6, selections against the web selections reference, vector data and drawing against the vectors reference (VS12), the stroke index |
| `tests/Pen.OpenRaster.Tests` | OR1–OR10, SV1–SV5, WF1–WF5, stage 4B's combined tests, compatibility with the web reference's files, and vector layers in the file |
| `tests/Pen.Strokes.Tests` | CR1–CR3, PS1, PS2, spacing that does not depend on how the path is cut, and the web reference painter's curve point for point (fixture from `tools/web-fixtures/make-curve-fixture.mjs`) |
| `tests/Pen.OpenRaster.CrashHelper` | A process the WF5 test starts and kills in the middle of a snapshot |
| `tools/web-fixtures` | Writes the compatibility files with the web reference: `node tools/web-fixtures/make-fixtures.mjs` |

**These are supplied code** ([Changing reference code](../../how-to-use-these-notes.md#changing-reference-code)): use them as they are; a change goes in its own commit, with a line in `FOUNDATION-CHANGES.md` and the tests still passing. The pixel and mask storage, the undo storage and the compositor are a *tested baseline*: a run may replace them behind the same interfaces, and reports why.

## What a run uses, by stage

| Stage | Use | The agent still builds |
| --- | --- | --- |
| 0–2B | `TiledPixels` for layers and undo snapshots, `UndoHistory` with `PixelsCommand`, `Workspace` with one document; from 2A, `CurveFeeder` and `InkSpacing` as tested helpers (a run may write its own and pass the same checks) | The sample pipeline, dabs and stamping, rendering, the frame loop |
| 3A | `LayerDocument`, `GroupLayer`, `AdjustmentLayer`, masks, clipping flags, `LayerCommands`; `ReferenceCompositor` as the oracle its own compositor is tested against | The fast compositor, its caches, live-stroke preview |
| 3C | `Mask` as the selection's storage (`OpenDocument.Selection`), `MaskCommand`, `Selections` (shapes, lasso, combine, feather, grow, magic wand, marching-ants outline), `Affine` | Selection tools and their on-canvas handles, fill, the transform tool and its resampling |
| 4A | `Workspace`, `OpenDocument` (view, history, selection, unsaved state), the memory budget | The tabs and dialogs |
| 4B | `DocumentFiles` (Save, Save as, Open, recovery), `Autosaver` with `AutosaveInstance`, `OraWriter`, `OraReader` | The menus, the recovery dialog, progress in the status bar |
| 5A–5B | `VectorStroke`, `VectorData` (the data file), `VectorDrawing` (engine 1's dabs, as the oracle), `VectorMarks` (engine 2: recording the brush's marks, making engine 1 strokes engine 2, laying marks again on edited segments), `VectorLayer`, `VectorLayerCodec`, `StrokeIndex` | Fitting pen input to curves, the vector eraser, the editing tools themselves, live drawing and its speed |

## The document model (`Pen.Document`)

**Pixels.** A layer's pixels are an `IPixelSource`: premultiplied 8-bit RGBA, read by rows. That is all the file library and the compositor oracle read, so an engine may keep pixels however it likes (its own tiles, a GPU texture read back) and hand over an adapter. `TiledPixels` is the baseline: 64 × 64 tiles, allocated when first painted, shared copy-on-write with snapshots. `Clone()` costs one array of references, so a snapshot at pen-down is the undo record and a snapshot at the start of a save is what is saved. Reads and writes past any edge are clipped, never a crash.

**Masks.** `Mask` is the same for 8-bit grey with a fill value: layer masks, group masks, adjustment masks and selections all use it.

**The layer contract.** `LayerNode` holds what every layer has: name, opacity, visibility, blend mode, lock, clipping, mask, and attributes of the file's namespace that this version does not know (kept and written back). The kinds:

* `RasterLayer`: pixels, and alpha lock.
* `GroupLayer`: children, bottom first; isolated or pass-through. The child list keeps each node's parent and refuses cycles.
* `AdjustmentLayer`: an `Adjustment` (`invert`, `hsl`, `levels`, or a later kind, kept as it was read).
* `ContentLayer`: **any layer whose truth is not pixels**, such as vector strokes, a signed distance field or text. It gives a `TypeName` (the file's `pw:type`), a `Picture` the engine renders (what compositing and other apps see), and a `ContentVersion`. With an `IContentLayerCodec` registered in the file library, it is saved and read with its own data. Nothing else in the tree, the history, the compositor or the file format changes for a new kind.
* `ForeignLayer`: a `ContentLayer` of a kind this version does not know, read from a newer file. It is shown locked, and written back byte for byte.

`LayerDocument` is the content: size, paper and the root group. `Snapshot()` gives an unchanging copy, cheap because of copy-on-write, that can be saved or rendered on another thread while painting goes on.

**History.** `UndoHistory` holds `IUndoable` steps. A position is named by the step that leads to it, not by how deep it is, so the unsaved mark follows the history exactly (DC1). Saving happens in two halves (`BeginSave`, `FinishSave`), so a stroke painted during a save leaves the document unsaved (DC2). Transactions make several steps one, nest, and cancel by undoing. A budget, in bytes and steps, evicts the oldest steps. `PixelsCommand` and `MaskCommand` keep before and after snapshots, and cost only the tiles they changed.

**Documents.** `Workspace` holds the open documents in tab order, one in front, under one memory budget. New tabs open to the right. Closing the front tab brings forward the one to its right, or else its left. A file that is already open comes forward instead of opening twice. Nothing switches during a stroke or an unapplied transform. `OpenDocument` keeps its own content, history, view, selection, file path and unsaved state.

**The compositor oracle.** `ReferenceCompositor` is a port of the web compositing reference, operation for operation, with the same float and double steps. It gives the web reference's picture exactly (checked on the compatibility files). It is slow on purpose and is not the app's compositor. Use it to test yours, within the tolerance the stage allows, and as the file library's default renderer for `mergedimage.png`.

**Selections.** A selection is a `Mask` (0 to 255 per pixel). `Selections` makes and changes them, ported from the web selections reference and checked against it: rectangles with fractional edges (exact area), ellipses, polygons and lassos with either fill rule (4 × 4 supersampled), add, subtract and intersect, invert, feather, grow and shrink, flood fill and the magic wand (contiguous or not), and `Outline`, the loops along pixel edges for marching ants. `Affine` is the transform tool's matrix: move, scale, turn and flip about a pivot, exact for quarter turns, with `Then` and `Invert`.

**Vector strokes.** `VectorStroke` is an immutable record of cubic Bézier anchors with pressure and dab distance, as the web vectors reference saves them. Positions along it, lengths, `Measure` and `Polyline` are ported from there. `VectorData` is the layer's data file: the same key order and number format as the web, so the same strokes give the same bytes. A newer format throws `NotSupportedException`. `VectorDrawing` is engine 1: dabs at fixed distances with randomness from the seed and dab number only, drawn to an alpha buffer. It draws the vectors reference's engine 1 file to within one level in 255 (VS12). An app with a faster renderer tests against it. **Engine 2** strokes carry `Marks`: the dabs the brush put down while the pen was down, each at its dab distance ([page 17](../../build-a-pen-web-app/vectors/17-vector-layers.md#recording-the-marks-engine-2), from the Mac run). `VectorMarks.Record` gives the app's fitted anchors their addresses along the pen's path and records the marks; `Materialize` turns an engine 1 stroke into engine 2 with the same dabs; `Relay` lays marks again only on the segments an edit changed. Each matches the web reference to 1e-9 (fixture `marks.json`). `VectorData` writes `marks` only for engine 2 strokes, so engine 1 files keep their bytes, and checks every number when it reads. `VectorLayer` is a `ContentLayer` holding an immutable stroke list. `StrokeIndex` is a grid over segments that answers which segments may be under a box, an eraser path or a point, and which stroke is nearest. It is updated per stroke.

## The file format (`Pen.OpenRaster`)

`OraWriter.Write(snapshot, stream, options)` and `OraReader.Read(bytes, options)` are a port of the web documents reference (`ora.js`). Each file is valid OpenRaster, with the app's own namespace for everything OpenRaster lacks and a fallback for each. `mergedimage.png` is the picture as the app shows it. Unknown layer types are kept byte for byte. A damaged file is refused with a message, never opened in part. Its PNG and zip code are written by hand, so pixels round-trip exactly and the bytes come out the same every time.

* **The same files as the web app.** A document built here writes the web reference's `stack.xml` character for character, with the same pictures. A file the web reference wrote reads to the same tree, pixels, warnings and rendered picture. Opened and saved unchanged, it gives back the same bytes.
* **Only what changed.** Pass the same `OraWriteCache` to every save of a document. Layers, masks and fallbacks whose version has not changed are not encoded again, and a file opened with the cache keeps its bytes when saved.
* **A faster compositor** plugs in as `IPictureRenderer` (the whole picture, and a group's own coverage for clipping fallbacks).
* **New layer kinds** plug in as `IContentLayerCodec`: it writes its own files and attributes, and must be deterministic. If its data is from a later version, it throws `NotSupportedException` and the layer is kept as a foreign layer, locked and unchanged.
* **Vector layers** use `VectorLayerCodec`: `pw:type="vector"`, the strokes in `data/vector-N.json` named by `pw:data`, the layer's picture in `src`. Register it with `new ContentCodecs().Add(new VectorLayerCodec())` in `OraReadOptions`, `OraWriteOptions` or `DocumentFiles`.

`DocumentFiles` puts it together for an open document. `SaveAsync` takes the snapshot at once, then encodes and writes on the thread pool through `AtomicFile`: a temporary file in the same folder, flushed to the disk, then `File.Replace`. It runs one save at a time per document, marks the document saved at the step where the save began, refuses to replace a file changed elsewhere unless told to, and removes the autosave snapshot. `OpenAsync` reads a file, or brings it forward if it is already open. `OpenRecovered` opens autosave snapshots as unsaved, under their old names and paths.

`Autosaver` is the web reference's autosave: it writes at a pause, never during a stroke, and at least once a minute. A new snapshot is written before the old one is deleted, and it handles both save races. `AutosaveInstance` keeps snapshots in `%LOCALAPPDATA%\<app>\Autosave\<instance>\` with a held lock file. A folder whose lock can be opened belongs to an instance that is gone, and its snapshots are offered back.

## Not here yet

Vector fitting, the vector eraser's cutting and the editing operations are still the agent's (stage 5's pages and the vectors reference); `VectorMarks.Relay` is the part of every edit that keeps the ink right. A vector layer's coloured picture is drawn by the app: `VectorDrawing` gives coverage only. The other foundation work, in [devnotes #164](https://github.com/TheSevenPens/devnotes/issues/164), adds the shell, pen input, the acceptance and benchmark runners, and the stand-in brush to this solution.
