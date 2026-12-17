---
description: >-
  Three brushes that each test something different (a hard round brush, an
  airbrush that can build up while the pen is still, a tilt pencil with paper
  grain), the basic tools (color, eyedropper, shortcu
---

# 4. Brushes and tools

> **Read alongside this page:** [Brush engine](../5-brush-engine.md) from Part 1, which this page builds on; [Performance](../performance.md), especially [Big brushes](../performance.md#big-brushes-the-worst-case-is-the-largest-size); and [Color picker](../../painting-app-ui/colour-picker.md) for the color controls.

Part 1's brush engine had one brush with options. The painter has three, chosen because each one tests a different part of the app. Getting all three right means the engine, the view and the input are right; a fourth brush adds little.

## Three brushes

| Brush        | What it does                                                          | What it tests                                                                                                     |
| ------------ | --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| **Round**    | Hard, anti-aliased round dabs; size follows pressure                  | The baseline: spacing, the curve, taper, minimum width ([page 3](3-pressure-and-smoothing.md))                    |
| **Airbrush** | Large soft dabs that build up; optionally also while the pen is still | Ink without pen events: a clock                                                                                   |
| **Pencil**   | Small elliptical dabs shaped by tilt, with a paper grain              | Tilt through the view ([page 1](1-view.md#tilt-and-rotation-through-the-view)), and texture fixed to the document |

All three use Part 1's dab placement: dabs spaced by distance, with the leftover distance carried from one sample to the next ([Layer 5](../5-brush-engine.md)). They write into the stroke mask ([page 2](2-layers-and-undo.md#the-stroke-is-a-mask-not-a-layer)).

### The airbrush needs a clock

**Two ways to behave, and a default.** Most painting apps' airbrush paints only as it moves, like any other brush, just softly and building up; that is what artists expect, so it is the default. A real airbrush keeps spraying while you hold it still, and some artists want that too: offer it as a setting, **Spray while held still**, off by default.

When it is on, paint builds up while the pen is still. In a web page that is harder than it sounds: **a pen that holds still sends no events** in Chrome, even if its pressure changes ([A still pen sends nothing](../6-live-input.md#a-still-pen-sends-nothing)). An airbrush that adds dabs only when samples arrive stops building up the moment the pen stops moving.

So the airbrush runs on a clock. Every animation frame, the app tells the brush the current time; the brush adds one dab per 1/rate seconds (60 a second in the reference) at the pen's last position and pressure. If the page stalls, it adds at most ten dabs to catch up, so a long stall does not dump a blob. Each dab adds a small amount (the **flow**, 4% in the reference) on top of the coverage already there, so coverage builds towards full.

This is the one deliberate use of time in the brushes, and it is tested with a clock the test controls: check T1 runs the brush for 0.1 s and 0.6 s of simulated time with no samples and expects the coverage at the centre to more than double. **Advance a simulated clock in frame-sized steps** (T1 uses 16 ms), the way a browser would. One jump straight to 600 ms hits the ten-dab catch-up limit, as a real stall would, and adds only ten dabs.

A replay does not need this clock: its samples carry their own timestamps ([Time is not used, except by the airbrush](../5-brush-engine.md#time-is-not-used-except-by-the-airbrush)).

### The pencil: tilt and grain

The pencil stamps ellipses. How far the pen leans (altitude) sets how long the ellipse is, up to three times its width; which way it leans (azimuth), **turned into the document by the view**, sets its direction. An upright pen gives a round dab. The edges are anti-aliased with the formula from [Elliptical dabs](../5-brush-engine.md#elliptical-dabs-tilt-and-rotation-brushes).

**Grain** is a fixed pattern of light and dark, one value per document pixel, multiplied into each dab's coverage. It is computed from the document position only, so it stays put when the view is panned, zoomed or rotated, the way paper texture would. A grain computed from screen positions slides under the picture when the view moves.

Check T2 tests the ellipse (stretched along the tilt, round when upright); V8 on [page 1](1-view.md#checks) tests the tilt through a rotated view.

**The pencil is the slowest brush at its largest size.** Leaning hard, a 300-pixel pencil dab is 900 pixels long, and a fast stroke places about ten a frame. Dab code that is fine at the default size of a few pixels can then take 50 ms a frame; in the Gemini build it made the Pencil lag after two or three seconds with a real pen. Write the dab and grain code for that size from the start ([Big brushes](../performance.md#big-brushes-the-worst-case-is-the-largest-size)): only the pixels inside the ellipse, no square root except on its soft edge, and the grain from a table, not computed per pixel.

**Whether a brush uses tilt at all is a decision** ([Elliptical dabs](../5-brush-engine.md#elliptical-dabs-tilt-and-rotation-brushes)): many artists turn tilt off for control. The reference gives the pencil tilt and the other two brushes none.

## Each brush keeps its own settings

Size, opacity, minimum width, taper, the **pressure curve** ([Editing the curve](3-pressure-and-smoothing.md#editing-the-curve)) and **smoothing**, for position and for pressure ([Smoothing belongs to the brush](3-pressure-and-smoothing.md#smoothing-belongs-to-the-brush)), belong to each brush. Switching brushes brings that brush's settings back, both on screen and in what it paints. Flow, spray rate and _spray while held still_ belong only to the airbrush, and grain only to the pencil; show only the controls that apply to the chosen brush. Color and the view are shared by all brushes. These settings are preferences: Undo does not touch them.

## Hardness

Round brushes in painting apps have a **hardness** setting, from a crisp edge to a soft one. Choose how the edge falls off, but keep two things fixed, so a brush does not change size or strength as the artist softens it:

* **The centre keeps full coverage.** A soft brush at full pressure and full opacity still paints fully opaque in its middle.
* **The nominal size stays the size.** The soft edge falls off inside the brush's diameter, not outside it: the outline shows where paint ends.

One way: coverage 1 out to `hardness × radius`, then a smooth fall (for example a smooth step) to 0 at the radius, with hardness 1 giving the hard one-pixel edge of the round brush. A check: at hardness 0.2, the centre pixel is at least 245 of 255, and nothing is painted beyond the radius plus one pixel.

## Anti-aliasing

**Anti-aliasing** softens the edge of a stroke: pixels the brush only partly covers get partial paint, so the edge looks smooth instead of stair-stepped. Artists also need to turn it **off**. With it off, every pixel is painted fully or not at all: a 1 px brush places one exact pixel, which pixel art needs and which testing needs (a check of an exact color is only possible on a whole pixel).

Clip Studio Paint has four levels, _None_, _Weak_, _Middle_ and _Strong_, on its pens and brushes ([its manual](https://help.clip-studio.com/en-us/manual_en/810_subtools/A.htm)); some of its tools, such as fill and gradient, only switch it on or off. Its manual does not say how wide each level's edge is, so this guide defines its own:

| Level                | The soft edge                                                      | In the reference |
| -------------------- | ------------------------------------------------------------------ | ---------------- |
| None                 | None: a pixel is covered if its centre is inside the circle        | width 0          |
| Weak                 | Half a pixel                                                       | width 0.5        |
| Medium (the default) | One pixel: the reference's round brush before this setting existed | width 1          |
| Strong               | Two pixels                                                         | width 2          |

The edge is centred on the circle's edge, so the brush keeps its size at every level. **Anti-aliasing is not hardness:** hardness (above) is a soft falloff _inside_ the brush, for an airbrushed look; anti-aliasing is only how the very edge meets the pixel grid. A hard brush with anti-aliasing at None is the sharpest edge there is.

For small dabs, Medium can be done exactly: [Small dabs: coverage by area](../5-brush-engine.md#small-dabs-coverage-by-area) gives each pixel the true share of the disc. The stage 1 reference does this below 16 px (B13); the painter reference still uses the one-pixel ramp.

It belongs to each brush, and applies to the round brush and the eraser. The pencil keeps its own grainy edge, and the airbrush is soft by nature.

**Checks:** AA1, a 1 px dab on a pixel's centre at None sets exactly that pixel, and a 7 px dab sets only whole pixels; AA2, the number of partly covered pixels at the edge of a 20 px dab is 0 at None and grows from Weak to Medium to Strong.

## The brush preview

A small strip in the brush settings that shows what the brush does across light to heavy pressure. It answers the artist's question "what will this setting do?" without painting on the picture. Two rules:

* **Draw it with the real engine.** Feed a recorded stroke ([Stroke Corpus](../4-recordings.md), for example one with a smooth pressure change) through the same pressure pipeline and brush code as live strokes, into a small canvas of its own. A preview drawn by separate code drifts from what the brush really does.
* **Never touch the document.** No layer, no undo step, no redisplay of the picture. Redraw it when a setting changes, not on every frame.

Keep it readable: a preview for a 300-pixel brush can scale the size down (and say so), and an eraser's preview needs something under it to erase, such as a tinted strip.

## Three ways to erase

Artists erase in different ways, and a painting app usually offers all three:

| How                                  | What it is for                                                                                     | What happens                                                                                                                                 |
| ------------------------------------ | -------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| **The Eraser brush**                 | Switching to "an eraser", whatever brush was in use                                                | A brush of its own, with its own size and curve. Changing them leaves the paint brushes alone                                                |
| **Erase with this brush** (a toggle) | Removing paint with the same texture and response as a paint brush, such as a grainy pencil eraser | The chosen brush keeps its shape, grain and curve, and removes paint instead of adding it                                                    |
| **The pen's eraser end**             | Turning the pen over                                                                               | While it touches, the Eraser brush is used. The chosen brush and the toggle are unchanged, and the next stroke with the tip paints as before |

All three remove paint from the active layer ([A real eraser](2-layers-and-undo.md#a-real-eraser)), and each erasing stroke is one undo step. Always show whether the next stroke will paint or erase. The last row is this reference's choice for the eraser end; [Part 1](../6-live-input.md#tip-or-eraser) explains why every app has to decide it on purpose. Check T5 tests that the eraser end erases and leaves the chosen brush as it was.

## Tools

* **Color.** A color input. The reference keeps color as three numbers 0..1.
* **Eyedropper.** Hold Alt and touch the canvas with the pen (or click with a mouse): the color of the composite under the pen becomes the brush color, and nothing is painted. Read the color from the document's own layer data (composite one pixel), not from the screen canvas, which would mean reading a canvas back (see [Performance](../performance.md#traps)) and would give a resampled color when zoomed out. Check T3.
* **What a contact does is decided when it starts.** Space held: pan. Alt held: pick a color. Otherwise: paint or erase. Releasing the key mid-stroke does not change it.
* **Shortcuts.** Space + drag to pan, Alt to pick a color, `[` and `]` for brush size, the wheel to zoom about the cursor, Ctrl+Z to undo, Ctrl+Shift+Z or Ctrl+Y to redo. Prevent the browser's default for Space (it scrolls) and Alt (it can focus the menu bar). Ignore key presses while a text field has focus.
* **PNG export.** The off-screen document canvas already holds the composite at full size ([page 1](1-view.md#drawing-the-view)), so export is `canvas.toBlob(..., 'image/png')`, after bringing it up to date. Check T4 decodes the PNG and checks its size and a pixel. The reference exports on the paper color; exporting with transparency would composite without the paper.

## Speed

Part 2 adds two speed checks to [Performance](../performance.md):

| Check | Measures                                                                                                                                                                              | Reference, headless Chromium without a graphics card                                                                                                                                                                                                                                                                            |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PF6   | Compositing a 256 × 256 region of three layers; committing a long diagonal stroke on 2048 × 2048                                                                                      | 2.9 to 3.4 ms; 6 to 13 ms                                                                                                                                                                                                                                                                                                       |
| PF7   | That a small change of paint redraws only its own part of the view, and a change of view redraws all of it; with the times of each, with one read-back to force the drawing to finish | The rectangle redrawn is checked, not the times: with a graphics card, the read-back can cost more than the drawing, and the whole view came out faster on an RTX 3060 ([Check the structure](../performance.md#check-the-structure-and-report-the-time)). Report the times apart from the frame timings in the performance log |
| PF8   | Every brush at its largest size on 4000 × 3000, fast, for 4 seconds; the pencil leaning 65°; a long end taper; the airbrush held still                                                | `reference-painter/run-stress.mjs`; see [Big brushes](../performance.md#big-brushes-the-worst-case-is-the-largest-size)                                                                                                                                                                                                         |

PF6 also checks that committing marks nothing for redisplay. The times are reported with loose limits, because the test machine has no graphics card. Measure your own app as [Performance](../performance.md) describes, on real hardware, at a high display scale and on a large document, and at the **largest** brush size as well as the default.

## Checks

| Check | What it tests                                                                                                                                                                                                                                         | Catches                                                                    |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| T1    | By default the airbrush adds nothing while held still; with _spray while held still_ on, it builds up over 0.6 s of simulated time with no samples                                                                                                    | Spraying by default; an airbrush that only paints when events arrive       |
| T2    | The pencil dab is stretched along the tilt (by more than 1.6×) and round when the pen is upright                                                                                                                                                      | A pencil that ignores how far the pen leans                                |
| T3    | Alt + pen contact picks the exact color of the composite and paints nothing                                                                                                                                                                           | No eyedropper, or one that paints too                                      |
| T4    | The exported PNG is the document's size and holds the document's pixels                                                                                                                                                                               | Exporting the view, or a stale document canvas                             |
| T5    | Round set to 10% to 80% and Pencil left straight: 5%, 45% and 80% pressure give Round widths of 0, 16 and 32 pixels (size 32), Pencil's curve is unchanged and Pencil still paints at 5%, and the eraser end erases without changing the chosen brush | One curve shared by all brushes; the eraser end switching brushes for good |
| T6    | The curve editor's plot is square within one device pixel; the top node drags to 70%; the bottom node dragged past it stops 1% short; no ink and no undo step                                                                                         | A stretched plot; nodes that cross; an editor that paints                  |

## Real-pen test (required)

Like Part 1, Part 2 is not done until a person has used it with a real pen. The automated checks use script-made events and simulated time. Ask the person to do these, and report each as pass or fail with what they saw:

| Step | Do                                                                                                                                                                                   | Pass                                                                                                                                |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| RP1  | Draw at 100%, then zoom in with the wheel over a line                                                                                                                                | The point under the cursor stays put; at 200% and 400% the pixels are crisp squares                                                 |
| RP2  | Rotate the view about 30° and flip it, then draw                                                                                                                                     | The line appears exactly under the pen tip, in every view                                                                           |
| RP3  | With the pencil, lean the pen to the right, draw; rotate the view 90° and draw again leaning right                                                                                   | On screen both marks are stretched the same way relative to the pen                                                                 |
| RP4  | Set the brush's Smoothing to Basic at a high Amount and draw quick strokes; then try Pulled string                                                                                   | Lines are steadier, lag behind, and still end where the pen lifted; the string is drawn while drawing, and a tap still leaves a dot |
| RP5  | Set a dead zone of about 0.1 and touch very lightly                                                                                                                                  | No ink until the pen presses a little                                                                                               |
| RP6  | Hold the airbrush still on the canvas for two seconds, first as it starts, then with _spray while held still_ on                                                                     | Nothing more builds up by default; with the setting on, paint keeps building up while the pen does not move                         |
| RP7  | Paint on two layers, then erase on the top one with the eraser end                                                                                                                   | The lower layer shows through, not white                                                                                            |
| RP8  | Draw ten strokes, undo all of them, redo all of them                                                                                                                                 | Each undo removes exactly one stroke; redo puts them back                                                                           |
| RP9  | On a 4000 × 3000 document at a high display scale, draw long fast strokes, zoomed out and zoomed in, with each brush at its default size and at its largest, the pencil leaning hard | No visible lag or stutter, even after several seconds of drawing, and no pause when the pen lifts                                   |
| RP10 | Export a PNG and open it                                                                                                                                                             | It is the full document, at full size                                                                                               |
