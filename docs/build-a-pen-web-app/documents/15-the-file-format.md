---
description: >-
  Part 4, page 15. The app's own file format, packaged as a valid OpenRaster
  file - what OpenRaster holds, the app's extensions in their own namespace, a
  fallback for each so other apps see the right pi
---

# 15. The file format

> **Read alongside this page:** [6. Groups, clipping and masks](../painter-depth/6-groups-clipping-and-masks.md) and [7. Adjustment layers](../painter-depth/7-adjustment-layers.md), because the file must keep everything they describe.

A file must give back **everything the artist made, exactly, editable**: every layer, group, mask, clipping, adjustment, blend mode and setting, every pixel. Later stages add vector layers, whose strokes must come back as strokes that can still be edited and erased, not as pixels. That is the hard requirement. Being readable by other apps is the second goal.

## Why OpenRaster, with our own extensions

The choices, and why this one:

* **A format of our own** (say, JSON and PNGs in a zip) keeps everything, but no other app can open it. An artist with a hundred hours in a painting would be locked in.
* **PSD**, Photoshop's format, is what other apps open most, but it is large and only partly documented, and every app reads it a little differently. It is worth doing, as an export and import of its own, in a later stage.
* **OpenRaster** (`.ora`) is an open standard made for painting apps: a zip of PNG layers and an XML file describing the layer stack, with blend modes, groups and opacity. Krita, MyPaint, GIMP and others read and write it. But it has no word for clipping, masks, adjustment layers, locks, paper or vector layers.

So the app's format **is an OpenRaster file** that carries the app's own data alongside, in a way OpenRaster allows and other apps ignore:

* Everything OpenRaster can say, it says in OpenRaster's terms.
* Everything else goes in **attributes and files of the app's own XML namespace**, which this app reads and other apps skip.
* For each such feature, the OpenRaster part holds a **fallback**: the nearest picture OpenRaster can express, so other apps show what the artist sees as nearly as they can.

This app opens its own files with nothing lost (check OR2); other apps open them and see the painting (check OR3); and the extension is `.ora`.

## What is in the file

```
Portrait.ora                 a zip file
├─ mimetype                  "image/openraster": first, stored, not compressed
├─ stack.xml                 the layer tree
├─ data/
│  ├─ layer-1.png            each layer's pixels (or its fallback)
│  ├─ pixels-2.png           our own copy, when the fallback differs
│  ├─ mask-3.png             masks, as grey PNGs
│  └─ …                      later: vector strokes, text, in files of their own
├─ mergedimage.png           the whole picture, as this app shows it
└─ Thumbnails/thumbnail.png  the picture, at most 256 pixels on its longer side
```

OpenRaster's container rules, all checked by OR1:

* **`mimetype` is the first entry in the zip, stored, not compressed,** holding exactly `image/openraster` with no newline. Tools that identify files by their first bytes find the name `mimetype` at byte 30 and its contents at byte 38. Most zip libraries compress every entry and order them as they like; make sure yours does not.
* `stack.xml`, `mergedimage.png` and `Thumbnails/thumbnail.png` are required. The thumbnail is at most 256 × 256, keeps the picture's proportions, and is not referenced from `stack.xml`.
* Every file in `data/` is referenced from `stack.xml`. Names are case-sensitive, in UTF-8.

## stack.xml

For a document with a hidden sketch, a group of flat colors with a multiply shadow clipped to them, a warming hue adjustment and masked ink on white paper, the reference writes:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<image version="0.0.6" w="1200" h="900" xmlns:pw="https://docs.sevenpens.com/ns/pen-web-app/1" pw:version="1">
  <stack>
    <layer name="Ink" visibility="visible" opacity="1" composite-op="svg:src-over" x="180" y="140" src="data/layer-1.png" pw:pixels="data/pixels-2.png" pw:src-crc="34d7cee6" pw:mask="data/mask-3.png"/>
    <layer name="Warmer" visibility="visible" opacity="1" src="data/empty-4.png" pw:type="adjustment" pw:adjust="{&quot;kind&quot;:&quot;hsl&quot;,&quot;hue&quot;:-10,&quot;saturation&quot;:0.1,&quot;lightness&quot;:0}"/>
    <stack name="Colors" visibility="visible" opacity="1" composite-op="svg:src-over" isolation="isolate">
      <layer name="Shadow" visibility="visible" opacity="0.7" composite-op="svg:multiply" x="500" y="100" src="data/layer-5.png" pw:pixels="data/pixels-6.png" pw:src-crc="3a0729ef" pw:clip="true"/>
      <layer name="Flats" visibility="visible" opacity="1" composite-op="svg:src-over" x="200" y="150" src="data/layer-7.png"/>
    </stack>
    <layer name="Sketch" visibility="hidden" opacity="0.3" composite-op="svg:src-over" x="100" y="100" src="data/layer-8.png"/>
    <layer name="Paper" visibility="visible" opacity="1" src="data/paper-9.png" pw:type="paper" pw:color="#ffffff"/>
  </stack>
</image>
```

What OpenRaster gives:

* **`<stack>` is a group; `<layer>` a layer.** The **first child is the top**: the reverse of the bottom-first order most layer code uses. Reverse when reading and writing (check OR4).
* **`composite-op`** is the blend mode, as `svg:multiply` and so on, from the W3C _Compositing and Blending_ names. Default `svg:src-over` (Normal).
* **`isolation`**: `isolate` (the default) or `auto`, which is a pass-through group.
* **`opacity`** from 0 to 1; **`visibility`** `visible` or `hidden`; **`name`**.
* **`x`, `y`**: where the layer's PNG goes. Store each layer **cropped to its painted pixels**, with its offset, so a small sketch on a big canvas is a small file; an empty layer is one transparent pixel.

## The app's extensions

All in one namespace, a URI the app owns and never changes (the reference uses `https://docs.sevenpens.com/ns/pen-web-app/1`). The prefix, `pw:`, is only a local name: another tool may rewrite the file with a different prefix for the same URI, so **find attributes by the namespace's URI, not by the prefix**.

| Feature                                 | Fallback (what other apps see)                                                       | Our own data                                                |
| --------------------------------------- | ------------------------------------------------------------------------------------ | ----------------------------------------------------------- |
| Layer, group, name, opacity, visibility | The same                                                                             |                                                             |
| Pass-through group                      | `isolation="auto"`                                                                   |                                                             |
| Most blend modes                        | `composite-op="svg:…"`                                                               |                                                             |
| Add, Exclusion                          | `svg:plus`, `svg:difference`: the nearest OpenRaster has                             | `pw:blend`                                                  |
| Layer mask                              | `src` is the layer with its mask applied                                             | `pw:pixels` (the layer itself), `pw:mask`                   |
| Clipped layer                           | `src` is the layer clipped (times its base's coverage); hidden if its base is hidden | `pw:pixels`, `pw:clip`, `pw:visible`                        |
| Mask or clipping on a group             | None: shown without                                                                  | `pw:mask`, `pw:clip`                                        |
| A mask switched off                     | The layer without it (a disabled mask is not applied)                                | `pw:mask` and `pw:mask-enabled="false"`                     |
| Adjustment layer                        | An empty layer with its name                                                         | `pw:type="adjustment"`, `pw:adjust` (its settings, as JSON) |
| Paper                                   | A layer called _Paper_, at the bottom                                                | `pw:type="paper"`, `pw:color`                               |
| Locks                                   | None                                                                                 | `pw:locked`, `pw:alpha-lock`                                |
| The format's version                    |                                                                                      | `pw:version` on `<image>`                                   |

* **`mergedimage.png` is always exactly the picture this app shows** (check OR3), so any viewer, file browser or app that only looks at it sees the right painting, adjustments and all.
* **A fallback costs a second copy** of a masked or clipped layer: the picture other apps see, and the pixels this app edits. Painting files are mostly a few such layers; that is a fair price for other apps seeing them right. An app could offer to leave fallbacks out, for smaller files.
* **Crop both copies to the same box**: the layer's own painted pixels. The fallback could be cropped smaller (a mask or clipping only removes paint), but then `pw:pixels` would need an offset of its own; with one box, the layer's `x` and `y` place both.
* **Clipping baked into the fallback** uses the same rule as the engine (page 6): the clipped layer's alpha times its base's coverage (the base's own alpha times its mask, not its opacity). Another app that reads only OpenRaster then shows clipped and masked layers within 1/255 of this app (check OR3).

### A fallback that is out of date

Another app might open the file, change a layer's pixels and save, keeping our attributes as they were. Our `pw:pixels` copy is then older than the picture in `src`. To notice, write **`pw:src-crc`**, the CRC of the fallback PNG as written, on **every layer that has data of its own besides `src`**: `pw:pixels`, or a later layer type's `pw:data`. When reading, if the PNG's CRC differs, the other app's change wins: use `src` as a plain layer, without the mask and clipping that are already applied to it, and tell the artist (check OR6). Apps that drop attributes they do not know, which most do, simply give back a plain OpenRaster file, which reads as any other.

## Layer types to come: vector layers, text

This is what makes vector layers safe to add later. A vector layer, in its stage, will be written as:

```xml
<layer name="Lines" src="data/layer-4.png" x="0" y="0" pw:type="vector" pw:data="data/vector-5.json"/>
```

* **`pw:data`** is the truth: the strokes, with their points, pressures and widths, in a format that stage defines. This app reads it and the strokes stay strokes, editable and erasable.
* **`src`** is the layer drawn as pixels, made at every save, so other apps show the lines.

And the rule that keeps a file safe across versions: **a layer whose `pw:type` this version does not know is kept as it is.** Show its `src` picture as a locked layer, say why, and write it back with every attribute in our namespace and every file it names, byte for byte (check OR5). _Every file it names_ means `src` and every attribute in our namespace whose value is the name of a file in the zip: a later layer type may use several (strokes, a brush, a texture), and an older version must keep them all without knowing what they are for.

**If another app painted on such a layer's picture** (its `pw:src-crc` no longer matches), the picture no longer shows the layer's own data, and neither can be thrown away: the strokes are the artist's lines, the painting is the artist's work in the other app. **Keep both**: the layer as it was, with its data unchanged, and above it, hidden, the other app's picture as an ordinary pixel layer, named to say where it came from; tell the artist (check OR9). On saving, bring `pw:src-crc` up to date, so the same edit is not reported again at every opening. An artist who opens, in an older version, a file with vector layers made in a newer one, paints on another layer and saves, loses nothing. Likewise, keep attributes in our namespace that this version does not know, on any layer, and write them back.

Bump `pw:version` when a file uses something older versions would misread, and warn when opening a file newer than the app (OR5).

## Reading other apps' files

A file from Krita, MyPaint or GIMP is plain OpenRaster. Read it as such (check OR4):

* **Order:** first child on top.
* **Offsets** can be anywhere, including negative. Layers here have fixed edges (stage 3's [known limitation](../specs/stage-3-painter-depth.md#known-limitations)), so pixels outside the canvas are cut off: **say how many**, so the artist knows.
* **Blend modes this app lacks** (`svg:dst-in`, `svg:dst-out`, `svg:src-atop`, `svg:dst-atop`, and other apps' own names) are shown as Normal, with a warning naming them. Never drop a layer, or change it silently.
* **PNG kinds:** other apps may write grey, grey with alpha, RGB, 16 bits per channel, or a palette. Decode the 8-bit kinds yourself, and others with the browser (below), or refuse them with a clear message.
* **Elements this app does not know** (OpenRaster's `<text>`, other apps' own) are skipped, and attributes in other apps' namespaces dropped: there is no way to write them back correctly.
* There is no paper in plain OpenRaster: the document's paper is transparent, and the other app's bottom layer is usually an opaque background.

## Exact pixels

Layers are 8-bit **premultiplied** ([Part 1](../2-layers.md)); PNG stores **straight** (not premultiplied) color. The conversion, both ways, with rounding:

```
straight = round(premultiplied × 255 / alpha)        (0 when alpha is 0)
premultiplied = round(straight × alpha / 255)
```

This round trip is **exact** for every value at every alpha: the straight value is off by at most half a step, and multiplying back by alpha / 255, at most 1, keeps it under half a step, so rounding returns the original. The reference tries all 32,896 pairs. So save and open give back every pixel (check OR2).

**Do not encode layers with `canvas.toBlob()` or `convertToBlob()`.** A 2D canvas keeps its pixels premultiplied inside the browser, and putting straight pixels in to get a PNG out rounds partly transparent colors on the way, differently in each browser; soft brush edges come back slightly changed, a little more at each save. Encode PNGs yourself: rows, a filter byte, `CompressionStream('deflate')`, chunks with CRCs; the reference's `png.js` is about 80 lines. **Two kinds of compression, easily mixed up:** PNG's image data is a _zlib_ stream, `CompressionStream('deflate')`; a zip entry is _raw_ deflate, `CompressionStream('deflate-raw')`. Each gives files the other cannot read. Decoding with `createImageBitmap()` has the same problem for partly transparent pixels, so decode the PNGs this app writes yourself too, and use the browser only for kinds you do not handle.

**Never save layers in a lossy format.** Concept Brute saves its canvas chunks as WebP at quality 0.95 ([Concept Brute](../misc/concept-brute.md#architecture)). Every save of a reopened chunk compresses it again, so a painting worked on over many sessions slowly loses detail.

## The same document, the same bytes

Make saving **deterministic**: the same document gives the same file, byte for byte, and opening a file and saving it again without changes gives the file back (check OR7). Then an artist's sync tool or backup sees no change when there is none, and a check can compare files directly. That means:

* **No times or dates.** Zip entries have a date; write a fixed one. Do not write "saved at" into the file.
* **Fixed order**: entries, attributes and layers always in the same order.
* **Names from position**, not from in-memory ids, which differ between sessions.
* **Fixed compression settings.**

## Damaged files

A file cut short by a failed download, or changed by a disk error, must be **refused with a message, never opened as half a document** (check OR8): an artist who opens a painting with one layer silently missing, then saves, has lost that layer for good. Check each zip entry's CRC, require every file `stack.xml` names, and read everything before building the document.

## Checks

From the [documents reference](../reference-documents/):

| Check | What it tests                                                                                                                                                                      | Catches                                                                      |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| OR1   | A valid OpenRaster container: `mimetype` first and stored, the required files, every data file referenced, the thumbnail's size                                                    | A compressed or misplaced `mimetype`; missing required files                 |
| OR2   | Save and open give back the same tree, settings and pixels (disabled masks too), and the same picture                                                                              | Any setting or feature not saved                                             |
| OR3   | An app reading only OpenRaster sees clipped and masked layers within 1/255; `mergedimage.png` is exactly this app's picture                                                        | Fallbacks that are missing or wrong                                          |
| OR4   | Other apps' files: order, offsets, pass-through groups; pixels off the canvas and missing modes reported                                                                           | Reversed layers; silent changes                                              |
| OR5   | A layer type from a newer version is shown locked and saved back byte for byte                                                                                                     | Losing a newer version's vector layers                                       |
| OR6   | A fallback changed by another app is noticed, and wins                                                                                                                             | Opening an out-of-date copy of the pixels                                    |
| OR7   | Saving is byte-for-byte deterministic                                                                                                                                              | Times written into the file                                                  |
| OR8   | Damaged files are refused with a message                                                                                                                                           | Opening half a document                                                      |
| OR9   | A later version's layer whose picture another app painted on: both kept, reported once                                                                                             | Losing the strokes, or the other app's work                                  |
| OR10  | All 32,896 premultiplied color and alpha pairs survive straight color and back, exactly; another app's straight picture read, saved and read again gives the same bytes both times | Rounding down instead of to the nearest; a picture that drifts at every save |

## Things that go wrong

* **The zip library's defaults:** `mimetype` compressed, or not first.
* **Layers in the wrong order:** OpenRaster lists the top first.
* **Premultiplied pixels written to PNG as if straight,** or through a canvas: colors darken, or soft edges drift, a little at every save.
* **Only `mergedimage.png` checked:** it looks right in a file browser while the layers inside are wrong.
* **Unknown layer types dropped** on opening, so an older version destroys a newer version's work when it saves.
* **The prefix compared instead of the namespace.**
* **Opening what can be read and skipping the rest.**
