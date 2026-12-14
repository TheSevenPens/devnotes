---
description: The Windows track's surface and display - the document in memory on the CPU as the core pages say, shown one device pixel per pixel through an Avalonia control, display scaling and RenderScaling, tiles uploaded to the GPU, the view's transform and resampling, and the checks that catch a blurred or magnified canvas.
---

# Surface and display

> **Replaces** Layer 1's implementation and [Layer 3: Display and coordinates](../build-a-pen-web-app/3-display.md), and the implementation half of Part 2's [The view](../build-a-pen-web-app/painter/1-view.md). **Read first:** [Layer 1: Surface](../build-a-pen-web-app/1-surface.md) and [The view](../build-a-pen-web-app/painter/1-view.md) for the ideas, and the Avalonia section of [Build a Scribble app: framework deltas](../build-a-scribble-app/framework-deltas.md#avalonia).

The web guide's first rule is **own your pixels**: keep the picture in memory you control, at a known size, and show it without anything rescaling it on the way. Nothing about that changes on Windows. What changes is the word for each step.

## Two kinds of pixels on Windows

* A **device pixel** is one dot of the display. The pen's position from WinPenKit is in device pixels of the desktop (it calls them *physical screen pixels*).
* A **device-independent pixel** (DIP) is 1/96 inch at the display's scale setting. Windows lets people enlarge everything to 125%, 150%, 225% and so on; at 150%, one DIP is 1.5 device pixels. Avalonia lays out every control in DIPs, as the browser lays out in CSS pixels.

The ratio is **`TopLevel.RenderScaling`**: device pixels per DIP for the window, the Windows equivalent of `devicePixelRatio`. It can change while the app runs, when the window moves to a monitor with another scale or the person changes the setting, so **read it when you use it**, never once at startup, and react to `TopLevel.ScalingChanged`.

The app must be **per-monitor DPI aware** (Windows calls it Per-Monitor V2). Avalonia makes the process so by itself; check it anyway (check WS1), because everything below assumes it.

## The document: unchanged

The document is the core's: layers of 8-bit premultiplied RGBA in `Pen.Core`, tiles, the stroke mask, compositing on the CPU ([Part 2, page 2](../build-a-pen-web-app/painter/2-layers-and-undo.md)). It knows nothing about the screen. Every check of Parts 1 to 5 runs on it with no window ([Testing](5-testing.md)).

**Why not paint on the GPU?** Painting on the GPU can be fast, but its results are not exact across drivers, and many of the guide's checks require exact bytes (blend modes to the byte, undo restoring pixels exactly, the same file saving to the same bytes). Keep painting and compositing on the CPU, where the checks hold, and use the GPU to **show** the result. Whether a part of painting should move to the GPU is a question for measurement ([devnotes #108](https://github.com/TheSevenPens/devnotes/issues/108)), not for the first build.

## Showing it: one device pixel per pixel

The canvas is a custom Avalonia control (a class derived from `Control`) that fills the space between the docks and draws the composited picture in its `Render` method. Three things must be true, and each has caught a real app:

1. **The picture is held in device pixels, not DIPs.** A bitmap sized from the control's `Bounds` alone has one pixel per DIP, and Avalonia magnifies it to fill the control: at 225% the canvas shows 44% of the display's resolution. This is exactly the fault WinPenKit's `Scribble.Avalonia` shipped with, and the strokes still looked acceptable to a person. Size from `Bounds × RenderScaling`, rounded up.
2. **The bitmap says how many pixels make a DIP.** Avalonia decides how large to draw a bitmap from its pixel count and its declared DPI. Create it with a DPI of `96 × RenderScaling` on both axes, so one bitmap pixel lands on one device pixel:

   ```csharp
   double s = topLevel.RenderScaling;
   var px = new PixelSize((int)Math.Ceiling(Bounds.Width * s), (int)Math.Ceiling(Bounds.Height * s));
   var bmp = new WriteableBitmap(px, new Vector(96 * s, 96 * s), PixelFormat.Bgra8888, AlphaFormat.Premul);
   ```
3. **It lands on whole device pixels.** If the canvas control's top-left corner falls on a fractional device pixel (a dock 285.5 DIPs wide at 125%), every pixel is resampled between two and the picture softens, while sizes and coordinates all still measure correct. Lay out the docks in widths that are whole device pixels at the current scale, or offset the drawing by the fraction.

**Byte order.** The core stores RGBA; Avalonia's fastest format on Windows is BGRA (`Bgra8888`), premultiplied. Swap red and blue when copying a tile out of the core. That is cheap; doing it for the whole document every frame is not.

## Tiles, uploaded when they change

On the web, the document canvas is redrawn into the view canvas each frame, by the graphics card. On Avalonia, the equivalent is to keep the composited picture in **bitmaps** that Avalonia hands to its GPU renderer, and to change only the bitmaps a stroke touched.

* Keep the composited picture as a grid of **tile bitmaps** (256 × 256 document pixels is a good size), each a `WriteableBitmap`. When a region of the document changes, composite it (Part 2) and copy only the tiles it touches into their bitmaps, through `WriteableBitmap.Lock()` (respect the returned `RowBytes`: rows can be padded).
* A changed bitmap has to be sent to the GPU again. One document-sized bitmap (48 MB for 4000 × 3000) would make every dab pay for the whole document. Small tiles make a stroke pay for the few it touches.
* In `Render`, draw the visible tiles with the view's transform (below). Call `InvalidateVisual()` when something changed, once per frame at most ([Frames and speed](3-frames-and-speed.md)).

PenDynamicsPaint, Seven's earlier Avalonia app, drew everything on the CPU with SkiaSharp into one `WriteableBitmap`, refreshed on a 16 ms timer. It worked, and it is the baseline to beat: measure both ways (PF7 and PF8 of [Performance](../build-a-pen-web-app/performance.md)) and keep the faster one that passes the checks.

## The view

The view's maths is the core's: [The view](../build-a-pen-web-app/painter/1-view.md) gives the transform from document to view pixels for a pan, zoom, rotation and mirroring, and its inverse. In this track it lives in `Pen.Interaction`, and works in **device pixels**. The presentation then does two things:

* **Drawing:** push the transform onto the drawing context, converted to DIPs (divide the translation by `RenderScaling`, and draw each tile into a rectangle of `256 / RenderScaling` DIPs per 256 document pixels at 100%). At exactly 100% and a square angle, round the translation to a whole device pixel, as the view page asks, so the picture is copied unchanged (check V4).
* **Resampling:** follow the view page's rule (nearest neighbour when zoomed in or at 100% square, smoothing when zoomed out or turned at an odd angle). In Avalonia it is a property of what is drawn: `RenderOptions.SetBitmapInterpolationMode(this, BitmapInterpolationMode.None)` for nearest neighbour, `BitmapInterpolationMode.HighQuality` for smoothing. Set it each time the zoom crosses a boundary of the rule (check V5).

**The overlay** (the brush outline, the selection's marching ants, the vector paths, a predicted path) is drawn after the tiles, in the same `Render`, in view coordinates, so it never touches the document.

## When the scale or the window changes

* **`ScalingChanged`**: rebuild anything sized in device pixels (the overlay's line widths, cached view sizes) and redraw. The document does not change.
* **Window placement:** a window whose lower edge sits under the taskbar loses every pen point aimed there, silently. Avalonia restores saved positions in DIPs, so a window that fitted at one scale can hang off the screen at another. Clamp the window to its monitor's work area at startup and after every scale change, as the Scribble apps do.
* **Resizing:** the canvas control changes size; the document does not. Keep the document point at the centre of the view where it was ([View management](../painting-app-ui/view-management.md)).

## Checks

The view's checks V1 to V13 apply as they are, with "screen" meaning device pixels. Run V1 to V8 as unit tests of `Pen.Interaction` at each of the six display scales (1, 1.25, 1.5, 2, 2.25 and 3), passing the scale as a number: they need no window. These are added for Windows, after WinPenKit's self-test ([SELF-TEST.md](https://github.com/TheSevenPens/WinPenKit/blob/main/Docs/SELF-TEST.md)), whose check names they keep:

| Check | What it tests | Catches |
| --- | --- | --- |
| WS1 (`L0.dpi-awareness`) | The process is Per-Monitor V2 aware | Coordinates from Windows that do not match the pen's |
| WS2 (`L0.window-placement`) | The window lies inside its monitor's work area, at startup and after a scale change | Pen input silently lost under the taskbar |
| WS3 (`L1.surface-physical`) | The canvas bitmap (or the tile grid's visible area) is `ceil(Bounds × RenderScaling)` device pixels | A canvas in DIPs, magnified |
| WS4 (`L1.surface-alignment`) | The canvas's top-left corner is on a whole device pixel, in both x and y | Everything resampled between pixels |
| WS5 (`L1.presentation-sampling`) | Two marks drawn a known number of document pixels apart, at 100%, appear that many device pixels apart in a screen capture | Any magnification between the bitmap and the screen, including ones no property shows |
| V9, for Windows | A 300 × 200 picture at 100% covers exactly 300 × 200 device pixels in a screen capture, unchanged | Anything that rescales on the way |

WS5 and V9 read the real screen, so they need the window visible and on top, and they must wait until Windows has finished animating the window open (two captures that agree). WinPenKit's `PresentationProbe` does this measurement; the app may use it ([Testing](5-testing.md#the-apps-self-test-and-replay)).

## Things that go wrong

* **A canvas sized from `Bounds`**, magnified by the scale. The strokes look nearly fine; the checks say 44%.
* **A bitmap with the default DPI of 96**, so a correctly sized bitmap is drawn at the wrong size.
* **`RenderScaling` read once**, wrong after the window moves to another monitor.
* **One huge bitmap for the whole document**, re-sent to the GPU for every dab.
* **Painting on the GPU** before the checks that need exact bytes pass on the CPU.
