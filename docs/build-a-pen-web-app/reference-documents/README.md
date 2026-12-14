# Documents reference

Several open documents, the app's file format and autosave, checked against the claims on [Part 4](../documents/README.md), pages 14 to 16. It builds on the [compositing reference](../reference-compositing/README.md): a document here is that reference's layer tree, and the checks compare pictures with its renderer.

| File | What it is |
| --- | --- |
| `src/documents.js` | Open documents and tabs: what belongs to each document, unsaved changes tracked against the history, saving in two halves, opening a file that is already open, closing, the size and memory checks for a new document |
| `src/ora.js` | The file format: OpenRaster with the app's own extensions and fallbacks; writing (deterministic, with a cache so only changed layers are encoded again) and reading (this app's files, other apps' files, layer types from a later version, damaged files) |
| `src/zip.js` | A small zip writer and reader with what OpenRaster needs: `mimetype` first and stored, fixed dates, checked CRCs |
| `src/png.js` | 8-bit PNG encoding and decoding (RGBA and grey), and exact conversion between premultiplied and straight alpha |
| `src/xml.js` | Just enough XML for `stack.xml`, with namespaces |
| `src/autosave.js` | Autosave to the browser's storage: when to take a snapshot, writing it safely, recovering it |
| `test.mjs` | Checks DC1–DC6, OR1–OR10, SV1–SV5 |
| `check-faults.mjs` | Puts 23 known mistakes back one at a time; each must fail its check |

```
node test.mjs
node check-faults.mjs
```

It runs in Node with no packages. In a browser, `CompressionStream` and `DecompressionStream` replace Node's `zlib` (in `zip.js` and `png.js`); everything else is the same.

It is not an app. Do not copy it into an app built from the guide; use its checks as a list of what to test.
