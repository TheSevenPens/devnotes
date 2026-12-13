---
description: Three brushes that each test something different (a hard round brush, an airbrush that builds up while the pen is still, a tilt pencil with paper grain), the basic tools (colour, eyedropper, shortcuts, PNG export), and the real-pen test that ends Part 2.
---

# 4. Brushes and tools

Part 1's brush engine had one brush with options. The painter has three, chosen because each one tests a different part of the app. Getting all three right means the engine, the view and the input are right; a fourth brush adds little.

## Three brushes

| Brush | What it does | What it tests |
| --- | --- | --- |
| **Round** | Hard, anti-aliased round dabs; size follows pressure | The baseline: spacing, the curve, taper, minimum width ([page 3](3-pressure-and-smoothing.md)) |
| **Airbrush** | Large soft dabs that build up, including while the pen is still | Ink without pen events: a clock |
| **Pencil** | Small elliptical dabs shaped by tilt, with a paper grain | Tilt through the view ([page 1](1-view.md#tilt-and-rotation-through-the-view)), and texture fixed to the document |

All three use Part 1's dab placement: dabs spaced by distance, with the leftover distance carried from one sample to the next ([Layer 5](../5-brush-engine.md)). They write into the stroke mask ([page 2](2-layers-and-undo.md#the-stroke-is-a-mask-not-a-layer)).

### The airbrush needs a clock

A real airbrush keeps spraying while you hold it still, so paint builds up. In a web page that is harder than it sounds: **a pen that holds still sends no events** in Chrome, even if its pressure changes ([A still pen sends nothing](../6-live-input.md#a-still-pen-sends-nothing)). An airbrush that adds dabs only when samples arrive stops building up the moment the pen stops moving.

So the airbrush runs on a clock. Every animation frame, the app tells the brush the current time; the brush adds one dab per 1/rate seconds (60 a second in the reference) at the pen's last position and pressure. If the page stalls, it adds at most ten dabs to catch up, so a long stall does not dump a blob. Each dab adds a small amount (the **flow**, 4% in the reference) on top of the coverage already there, so coverage builds towards full.

This is the one deliberate use of time in the brushes, and it is tested with a clock the test controls: check T1 runs the brush for 0.1 s and 0.6 s of simulated time with no samples and expects the coverage at the centre to more than double. **Advance a simulated clock in frame-sized steps** (T1 uses 16 ms), the way a browser would. One jump straight to 600 ms hits the ten-dab catch-up limit, as a real stall would, and adds only ten dabs.

A replay does not need this clock: its samples carry their own timestamps ([Time is not used, except by the airbrush](../5-brush-engine.md#time-is-not-used-except-by-the-airbrush)).

### The pencil: tilt and grain

The pencil stamps ellipses. How far the pen leans (altitude) sets how long the ellipse is, up to three times its width; which way it leans (azimuth), **turned into the document by the view**, sets its direction. An upright pen gives a round dab. The edges are anti-aliased with the formula from [Elliptical dabs](../5-brush-engine.md#elliptical-dabs-tilt-and-rotation-brushes).

**Grain** is a fixed pattern of light and dark, one value per document pixel, multiplied into each dab's coverage. It is computed from the document position only, so it stays put when the view is panned, zoomed or rotated, the way paper texture would. A grain computed from screen positions slides under the picture when the view moves.

Check T2 tests the ellipse (stretched along the tilt, round when upright); V8 on [page 1](1-view.md#checks) tests the tilt through a rotated view.

**Whether a brush uses tilt at all is a decision** ([Elliptical dabs](../5-brush-engine.md#elliptical-dabs-tilt-and-rotation-brushes)): many artists turn tilt off for control. The reference gives the pencil tilt and the other two brushes none.

## Each brush keeps its own settings

Size, opacity, minimum width, taper and the **pressure curve** ([Editing the curve](3-pressure-and-smoothing.md#editing-the-curve)) belong to each brush. Switching brushes brings that brush's settings back, both on screen and in what it paints. Flow and spray rate belong only to the airbrush, and grain only to the pencil; show only the controls that apply to the chosen brush. Colour and the view are shared by all brushes. In the reference, smoothing is shared too; giving each brush its own is an equally good choice, as long as it is written down. These settings are preferences: Undo does not touch them.

## Three ways to erase

Artists erase in different ways, and a painting app usually offers all three:

| How | What it is for | What happens |
| --- | --- | --- |
| **The Eraser brush** | Switching to "an eraser", whatever brush was in use | A brush of its own, with its own size and curve. Changing them leaves the paint brushes alone |
| **Erase with this brush** (a toggle) | Removing paint with the same texture and response as a paint brush, such as a grainy pencil eraser | The chosen brush keeps its shape, grain and curve, and removes paint instead of adding it |
| **The pen's eraser end** | Turning the pen over | While it touches, the Eraser brush is used. The chosen brush and the toggle are unchanged, and the next stroke with the tip paints as before |

All three remove paint from the active layer ([A real eraser](2-layers-and-undo.md#a-real-eraser)), and each erasing stroke is one undo step. Always show whether the next stroke will paint or erase. The last row is this reference's choice for the eraser end; [Part 1](../6-live-input.md#tip-or-eraser) explains why every app has to decide it on purpose. Check T5 tests that the eraser end erases and leaves the chosen brush as it was.

## Tools

* **Colour.** A colour input. The reference keeps colour as three numbers 0..1.
* **Eyedropper.** Hold Alt and touch the canvas with the pen (or click with a mouse): the colour of the composite under the pen becomes the brush colour, and nothing is painted. Read the colour from the document's own layer data (composite one pixel), not from the screen canvas, which would mean reading a canvas back (see [Performance](../performance.md#traps)) and would give a resampled colour when zoomed out. Check T3.
* **What a contact does is decided when it starts.** Space held: pan. Alt held: pick a colour. Otherwise: paint or erase. Releasing the key mid-stroke does not change it.
* **Shortcuts.** Space + drag to pan, Alt to pick a colour, `[` and `]` for brush size, the wheel to zoom about the cursor, Ctrl+Z to undo, Ctrl+Shift+Z or Ctrl+Y to redo. Prevent the browser's default for Space (it scrolls) and Alt (it can focus the menu bar). Ignore key presses while a text field has focus.
* **PNG export.** The off-screen document canvas already holds the composite at full size ([page 1](1-view.md#drawing-the-view)), so export is `canvas.toBlob(..., 'image/png')`, after bringing it up to date. Check T4 decodes the PNG and checks its size and a pixel. The reference exports on the paper colour; exporting with transparency would composite without the paper.

## Speed

Part 2 adds two speed checks to [Performance](../performance.md):

| Check | Measures | Reference, headless Chromium without a graphics card |
| --- | --- | --- |
| PF6 | Compositing a 256 × 256 region of three layers; committing a long diagonal stroke on 2048 × 2048 | 2.9 to 3.4 ms; 6 to 13 ms |
| PF7 | Redrawing a small dirty region of the view against the whole view, each with one read-back to force the drawing to finish | 0.71 ms against 2.30 ms at a 2.25 display scale. These include a read-back each, which an app never does while drawing, so report them apart from the frame timings in the performance log, not as part of them |

These are reported with loose limits, because the test machine has no graphics card. Measure your own app as [Performance](../performance.md) describes, on real hardware, at a high display scale and on a large document.

## Checks

| Check | What it tests | Catches |
| --- | --- | --- |
| T1 | The airbrush builds up over 0.6 s of simulated time with no samples | An airbrush that only paints when events arrive |
| T2 | The pencil dab is stretched along the tilt (by more than 1.6×) and round when the pen is upright | A pencil that ignores how far the pen leans |
| T3 | Alt + pen contact picks the exact colour of the composite and paints nothing | No eyedropper, or one that paints too |
| T4 | The exported PNG is the document's size and holds the document's pixels | Exporting the view, or a stale document canvas |
| T5 | Round set to 10% to 80% and Pencil left straight: 5%, 45% and 80% pressure give Round widths of 0, 16 and 32 pixels (size 32), Pencil's curve is unchanged and Pencil still paints at 5%, and the eraser end erases without changing the chosen brush | One curve shared by all brushes; the eraser end switching brushes for good |
| T6 | The curve editor's plot is square within one device pixel; the top node drags to 70%; the bottom node dragged past it stops 1% short; no ink and no undo step | A stretched plot; nodes that cross; an editor that paints |

## Real-pen test (required)

Like Part 1, Part 2 is not done until a person has used it with a real pen. The automated checks use script-made events and simulated time. Ask the person to do these, and report each as pass or fail with what they saw:

| Step | Do | Pass |
| --- | --- | --- |
| RP1 | Draw at 100%, then zoom in with the wheel over a line | The point under the cursor stays put; at 200% and 400% the pixels are crisp squares |
| RP2 | Rotate the view about 30° and flip it, then draw | The line appears exactly under the pen tip, in every view |
| RP3 | With the pencil, lean the pen to the right, draw; rotate the view 90° and draw again leaning right | On screen both marks are stretched the same way relative to the pen |
| RP4 | Set position smoothing high and draw quick strokes | Lines are steadier, lag behind, and still end where the pen lifted |
| RP5 | Set a dead zone of about 0.1 and touch very lightly | No ink until the pen presses a little |
| RP6 | Hold the airbrush still on the canvas for two seconds | Paint keeps building up while the pen does not move |
| RP7 | Paint on two layers, then erase on the top one with the eraser end | The lower layer shows through, not white |
| RP8 | Draw ten strokes, undo all of them, redo all of them | Each undo removes exactly one stroke; redo puts them back |
| RP9 | On a 4000 × 3000 document at a high display scale, draw long fast strokes, zoomed out and zoomed in | No visible lag or stutter, and no pause when the pen lifts |
| RP10 | Export a PNG and open it | It is the full document, at full size |
