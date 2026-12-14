---
description: A checklist for reviewing a pen-aware web app, led by the mistakes people and agents make most often. Written for AI agents; usable by people.
---

# Evaluation checklist

Use this page to review an existing pen-aware web app, or to check your own before calling it done. The rest of this guide explains how to **build**; this page says what to **check**, how, and what passing looks like.

**If you are an agent reviewing an app:** work through the steps in order. Report each item as pass, fail or not applicable, with evidence: a file and line, a command you ran and its output, or "needs a real pen". Say what you ran and what you only read. Do not recommend features the app does not need (step 1).

Target browser: Chromium (Chrome, Edge). Behavior in Firefox and Safari is out of scope unless the app's owner asks; see [known issues](README.md#target-browser-chromium).

## Step 1: what is the app for?

Decide this before anything else, and write it down in one sentence. Then apply only the items tagged for that kind of app:

| Tag | Applies to |
| --- | --- |
| **All** | Every pen-aware page, including diagnostic and test pages |
| **Draw** | Any page that draws strokes from pen input |
| **Paint** | Painting apps and reusable drawing foundations: brush engine, layers, stroke opacity, recordings |

A diagnostic page that shows what a tablet reports needs correct sizing, correct input handling and honest readouts. It does not need a brush engine, layers or recordings, and recommending them is a review mistake. Small, cheap improvements that fit the app's purpose are welcome; say how small. See [If you are building a test page](README.md#if-you-are-building-a-test-page-not-a-drawing-app).

## Step 2: the common mistakes

These are the mistakes found again and again in real pen apps, including this guide's own reference before review. Check every applicable one, even if the rest of the review is brief.

| # | Tag | Mistake | Symptom | How to check | Pass |
| --- | --- | --- | --- | --- | --- |
| M0 | All | Never confirmed that pen data arrives, or what it looks like | Hours spent debugging drawing code when the pen was reaching the browser as a mouse, or without pressure | Open the [readout page](0-is-pen-data-arriving.md) with the pen | `pointerType` pen, pressure varying, hover and contact reported ([Layer 0](0-is-pen-data-arriving.md)) |
| M1 | All | Canvas backing store sized in CSS pixels, or not resized | Blurred or blocky lines at display scales above 1 | Read the sizing code; at a scale above 1, compare `canvas.width` with the CSS width × `devicePixelRatio` | The canvas keeps its CSS size on the page, and its backing store (`canvas.width`, `canvas.height`) is that size × `devicePixelRatio`, from `device-pixel-content-box` where available; updated when the window or the display scale changes ([D1, D4](3-display.md#checks)) |
| M2 | All | Mapping pointer positions with `devicePixelRatio` and a cached rectangle | Strokes offset from the pen after scrolling, zooming or resizing | Read the mapping code | Uses the canvas's current `getBoundingClientRect()` and `canvas.width / rect.width` on every event ([D3](3-display.md#checks)) |
| M3 | All | Rounding `clientX`, `clientY` or mapped positions | Faceted slow diagonal strokes | Search for `Math.round`, `Math.floor`, `\| 0` on positions | No rounding before drawing ([Display](3-display.md#things-that-go-wrong)) |
| M4 | All | Treating fractional coordinates as digitizer precision | Claims of sub-pixel pen accuracy; thresholds tuned to noise that is really display scaling | Read comments, labels and docs about precision | Fractions described as display scaling; no claim of finer-than-screen resolution ([What the fractions are](3-display.md#what-the-fractions-are-and-are-not)) |
| M5 | Draw | Reading only the outer `pointermove` | Fast strokes become long straight segments; per-sample filters give different results | Look for `getCoalescedEvents()` with a fallback to the event itself | Every coalesced sample used, in order ([Coalesced events](6-live-input.md#coalesced-events)) |
| M6 | All | `isPrimary` used as palm rejection | A finger or palm starts a stroke or moves the preview | Read the pointer filter; with a touch screen, touch first, then draw | Pointer types filtered explicitly; one owner while drawing, and no ownership locked by hovering (a resting mouse must not block a pen) ([I4, I5, I12](6-live-input.md#checks)) |
| M7 | All | Contact taken from `pointerdown`/`pointerup` | Drawing while hovering with the barrel button pressed; no drawing when the tip touches with the barrel already held; no restart after lifting with the barrel held | Read the contact logic; with a pen, press the barrel in the air and move, then touch with it held | Contact decided per sample: tip or eraser bit, or pressure > 0 for pens only ([Contact](6-live-input.md#contact-is-not-pointerdown-and-pointerup), [I8](6-live-input.md#checks)) |
| M8 | Draw | Painting to the release position | A thin tail past where the pen left the surface | Read the end-of-stroke code; draw quick flicks | Release sample drawn only if it has pressure; smoothing flushed to the last contact ([Where a stroke ends](6-live-input.md#where-a-stroke-ends), [I9](6-live-input.md#checks)) |
| M9 | Draw | Painting to the cancel or capture-loss position, or using one handler for up, cancel, leave and lost capture | A segment to a stray point when a gesture or system dialog takes the pointer | Read the handlers wired to `pointercancel`, `lostpointercapture`, `pointerleave` | Cancel and capture loss add no position ([I6, I7](6-live-input.md#checks)) |
| M10 | All | No handling of `pointercancel` or unexpected `lostpointercapture` | Input stuck mid-stroke; the next stroke ignored | Look for both handlers | Both end the stroke and release ownership ([Cancellation](6-live-input.md#cancellation-and-lost-capture)) |
| M11 | Draw | Clear does not abandon the stroke in progress | Clear mid-stroke, then the stroke reappears on release | Read `clear()` | Clear cancels the open stroke and drops queued input ([I10](6-live-input.md#checks)) |
| M12 | Draw | Brush preview left behind | A ring or cursor stays where the pen left the canvas | Look for `pointerleave` handling | Preview removed on leave ([I11](6-live-input.md#checks)) |
| M13 | All | Context menu not suppressed on the canvas | A menu interrupts barrel-button use | Look for a `contextmenu` handler | `preventDefault()` on the canvas |
| M14 | All | No `touch-action: none` on the canvas | The browser pans or zooms instead of delivering moves; strokes cancelled | Check the canvas's computed style | `touch-action: none` ([I3](6-live-input.md#checks)) |
| M15 | All | Received sample rate reported as the tablet's report rate | Wrong conclusions about the hardware | Read the readout's label and how it is computed | Labelled as received positions per second; browser and main-thread effects mentioned |
| M16 | All | `twist` trusted on Windows Chromium before 157 | Rotation readout sweeps 0 to 179 twice per turn | Check whether `twist` is used and the browser version | Older versions detected or noted ([Twist bug](6-live-input.md#known-chromium-bug-twist-on-windows-before-157)) |
| M16b | All | No decision about the eraser end | Turning the pen over does nothing at all, or draws like the tip without anyone having chosen that | Read the code for `buttons & 32` or `button === 5`; turn the pen over and draw | The app does what its owner chose, and the choice is written down: erase, draw like the tip, or ignore the eraser ([Tip or eraser](6-live-input.md#tip-or-eraser), [I13](6-live-input.md#checks)) |
| M16c | Draw | A stroke ended or broken when a barrel button is pressed or released during contact, without that being chosen | A line cut short when the hand presses a barrel button by accident | Read the stroke-end logic for comparisons of `buttons`; draw a long stroke and press a barrel button partway through | The stroke continues until the pen lifts, unless the app has chosen otherwise and says so ([A button pressed during a stroke](6-live-input.md#a-button-pressed-during-a-stroke)) |
| M17 | Draw | Opacity building up where dabs or segments overlap, by accident | Stroke darker in the middle and where samples are dense; light pressure rendering near opaque; mistaken for a pressure-curve effect | Draw one stroke at 30% opacity, and one at light pressure if pressure controls opacity; measure the centre | Stroke opacity applied once, or build-up chosen and labelled as flow ([Opacity, flow and build-up](5-brush-engine.md#opacity-flow-and-build-up), [B8, B9](5-brush-engine.md#checks)) |
| M18 | Draw | A dab on every sample, or spacing reset at each event | Dabs piling up while the pen rests; gaps on fast strokes; output depends on the event rate | Hold the pen still, then move fast; feed one path as 1 and as 100 segments | Distance spacing with carry ([Where dabs go](5-brush-engine.md#where-dabs-go-four-approaches), [B1, B7](5-brush-engine.md#checks)) |
| M19 | Draw | Time used in the brush without meaning to (velocity width, time smoothing, timestamp interpolation) | A blob or hook at the start of strokes, from the late second sample | Render a stroke with a 30 ms first gap and the same path with even timing | Identical pixels, unless time is used on purpose (an airbrush) and tested ([B4, B10](5-brush-engine.md#checks)) |
| M20 | Draw | Two views or modes processing input differently | Two "comparisons" of the same input that disagree | Check each view gets the same samples and pointer policy | Same sample stream and ownership everywhere |
| M21 | Paint | Recordings written with rounding | Replays look quantized; timestamps lost | Save and load a stroke with fractional values | Every field identical ([R1](4-recordings.md#checks)) |
| M22 | Draw | Document not grown with the canvas (fixed-size documents excepted when intended) | Nothing drawn in newly exposed space after enlarging the window | Enlarge the window, draw in the new area | Ink appears, or the fixed document is a stated design ([D5](3-display.md#checks)) |
| M23 | All | Display checks run under Playwright's emulated `deviceScaleFactor` | False blur failures in tests | Read the test runner | Real device scale via `--force-device-scale-factor` ([Verifying](7-verifying.md#emulated-display-scales-give-false-failures)) |
| M24 | All | Checks that cannot fail, or whose names claim more than they assert | Green tests over broken behavior | For each important check, put the fault back | The check fails ([Confirming the checks can fail](7-verifying.md#confirming-the-checks-can-fail)) |
| M25 | All | `willReadFrequently: true` on a canvas that is shown | Ink trails the pen; frames drop at high display scales, while the page's own code looks fast | Search for `willReadFrequently` | Not set on any displayed canvas; tests read the app's own buffers ([Performance](performance.md#traps)) |
| M26 | All | No speed budget, or speed only measured at the end | Sluggish drawing found by a person with a pen, after everything passed | Look for frame-time, dropped-frame and pen-to-pixel checks | A budget checked at each layer from Layer 3, in a visible Chrome with the graphics card ([Performance](performance.md)) |
| M27 | Draw | Committing the stroke by its whole bounding box at pen-up, or repainting after the commit | A freeze each time the pen lifts after a long or diagonal stroke | Time the pen-up frame on its own after a long diagonal stroke | Only the touched area is committed, nothing is repainted for it, and the pen-up frame stays within budget ([Performance](performance.md#traps)) |
| M28 | All | Reading layout (`getBoundingClientRect`, `offsetWidth`) right after writing to the page, every frame | Steady extra cost per frame; dropped frames with a busy sidebar | Look for size reads in per-frame rendering code | Canvases sized in a `ResizeObserver`; layout read only before writes ([Performance](performance.md#traps)) |
| M29 | Paint | The pen mapped with a different transform from the one used to draw the view, or with part of it | Strokes offset from the pen once the view is zoomed, rotated or flipped | Read the mapping and drawing code; draw in a rotated, flipped view | One view object does both, with an exact inverse ([The view](painter/1-view.md), V1, V3, V7) |
| M30 | Paint | 100% defined in CSS pixels, or a fractional pan with smoothing on | 100% never quite sharp on a high-DPI screen | At 100%, compare a screenshot in device pixels with the document | One document pixel per device pixel, unchanged ([Making 100% exact](painter/1-view.md#making-100-exact), V4, V9) |
| M31 | Paint | Tilt or twist used without turning it through the view | A tilt brush points the wrong way after rotating or flipping the canvas | Rotate the view 90°, lean the pen and draw | Direction turned by the view's rotation and flip ([Tilt and rotation through the view](painter/1-view.md#tilt-and-rotation-through-the-view), V6, V8) |
| M32 | Paint | An "eraser" that paints the paper colour | White shows over a lower layer when erasing | Erase on a top layer above a coloured layer | Paint removed, lower layer shows ([A real eraser](painter/2-layers-and-undo.md#a-real-eraser), L2) |
| M33 | Paint | The live stroke composited differently from the committed one (for example on top of all layers, ignoring its layer's opacity) | The stroke changes darkness when the pen lifts | Draw on a layer at 50% opacity and watch the pen-up | No visible change at pen-up ([Compositing](painter/2-layers-and-undo.md#compositing), L3) |
| M34 | Paint | Undo that copies whole layers | Memory runs out after some strokes on a large document | Read the undo code; watch memory over 50 strokes | Only touched regions saved ([Undo and redo](painter/2-layers-and-undo.md#undo-and-redo), L5) |
| M35 | Draw | Smoothing with no catch-up when the pen lifts | Smoothed strokes end short of where the pen lifted | Strong smoothing, quick strokes | Stroke reaches the last contact point ([The catch-up](painter/3-pressure-and-smoothing.md#the-catch-up-at-the-end-of-a-stroke), Q4) |
| M36 | Paint | An airbrush that only adds paint when pen events arrive | Holding the pen still stops the build-up | Hold the airbrush still | Builds up on a clock ([The airbrush needs a clock](painter/4-brushes-and-tools.md#the-airbrush-needs-a-clock), T1) |
| M37 | Paint | Speed measured only at default brush sizes; per-pixel `Math.hypot`, `Math.sin` or `Math.cos` in dab code | A big or tilted brush lags after a few seconds of drawing, while every logged run passed | Every brush at its largest size, the pencil leaning hard, 4 seconds fast, on the full document; read the dab loops | Each second's average frame work within one frame ([Big brushes](performance.md#big-brushes-the-worst-case-is-the-largest-size), PF8) |
| M38 | Paint | Drawing after every pen event on a large document | Drawing falls further behind the pen the longer the stroke | Count draws per frame during a fast stroke | At most one per frame, plus the pen-up ([Part 2: draw once per frame](performance.md#part-2-draw-once-per-frame)) |
| M39 | Paint | Tapered ends drawn with dabs spaced for the full width | Beaded, broken stroke tips with big brushes | Draw a 200-pixel stroke with a long taper | Unbroken to where the pen lifted ([Taper and minimum width](painter/3-pressure-and-smoothing.md#taper-and-minimum-width), Q5) |
| M40 | Paint | The stroke in progress drawn on top of the finished picture | A stroke on a multiply, clipped or masked layer changes when the pen lifts | Paint on each kind of layer and compare the screen before and after lifting | Within 2/255 everywhere ([The stroke in progress](painter-depth/6-groups-clipping-and-masks.md#the-stroke-in-progress-on-every-kind-of-layer), GM4) |
| M41 | Paint | Blend modes applied to premultiplied colour, or without the `(1 − αb)` term | Dark soft edges; multiply layers black over empty areas | Multiply a colour over transparency and over a soft edge | The layer's own colour on empty areas ([What a blend mode is](painter-depth/5-blend-modes-and-colour.md#what-a-blend-mode-is), BM2) |
| M42 | Paint | Every layer recomposited for every frame of a stroke | Strokes slow down as layers are added | Time a stroke on a 12-layer document with groups | Only what is at and above the painted layer runs per frame ([Caching](painter-depth/6-groups-clipping-and-masks.md#caching-the-picture-below-the-layer-being-painted), GM5) |
| M43 | Paint | A smudge brush built on the stroke mask, or mixing straight colour | Smudging drags nothing, or leaves dark fringes in transparent areas | Smudge red into blue, and red into transparency | Colour travels; transparency stays pure red ([Smudge and mixing](painter-depth/8-smudge-and-mixing.md), SM2, SM3) |
| M44 | Paint | Speed measured in document pixels, or from frame times; randomness from `Math.random()` | A speed-driven brush changes with zoom or jumps with bursts of samples; replays differ | Draw the same stroke zoomed in and out; replay a recording twice | Same speed and same paint each time ([Speed](painter-depth/9-dynamics-tips-and-textures.md#speed), DY2, DY4) |
| M45 | Paint | Symmetric copies turned instead of mirrored, or with unmirrored tilt | The mirrored half shades the wrong way, or a lopsided tip is on the wrong side | Mirror a stroke of a tilted pencil and of a lopsided tip | Exact mirror images ([Symmetry](painter-depth/10-stabilisers-and-symmetry.md#symmetry), SY1, SY2) |
| M46 | Paint | Tools that ignore the selection, or a lasso that deselects when circled twice | Paint outside the selection; an empty selection after a careful lasso | Paint, erase, fill and smudge with a selection; circle an area twice with the lasso | Nothing outside changes; the area is selected ([Selections](painter-depth/11-selections.md), SE2, SE4) |
| M47 | Paint | Transform previews drawn from the last preview; straight colour resampled; pixels cut off silently | Transformed shapes blur with each drag, get dark fringes, or lose parts at the canvas edge | Scale down and back up before applying; turn a soft shape; drag a selection half off and apply | Exact when undone in the preview; pure colour at edges; a warning before cutting ([Transforms](painter-depth/12-transforms.md), TR2–TR4) |
| M48 | Paint | A recursive flood fill, with no gap closing or expand | Crashes on large areas; floods the picture through small gaps; pale halos round flats | Fill a large empty document; fill lineart with a small break | No crash; the fill stays inside; no halo ([Fill](painter-depth/13-fill.md), FL2–FL4) |
| M49 | Shell | Controls added wherever there is room; tool options that appear and disappear; menus inside scrolling containers | A crowded toolbar; the canvas jumps when the tool changes; menus that open out of sight | Switch every tool, open every menu, fold every section | The canvas never moves; every menu item is the element at its own centre ([The app shell](../painting-app-ui/app-shell.md)) |
| M50 | Shell | Shortcuts handled ad hoc; every focused input treated as typing | Clashing keys; labels that disagree with keys; `[` and letters dead after touching a slider or closing a dialog | Read the shortcut list; change a slider, then press `]`; close a dialog with Escape, then press `E` | One registry, no clashes, keys work after sliders and dialogs ([The shortcut registry](../painting-app-ui/app-shell.md#the-shortcut-registry)) |
| M51 | Paint | One dirty rectangle around everything changed in a frame | Radial symmetry or other far-apart changes slow drawing to a crawl | Draw with 12 radial copies near the document's edge | Only the touched tiles recomposited (PF9, [Symmetry](performance.md#symmetry-many-small-changes-far-apart)) |
| M52 | Paint | One "unsaved" flag set by any change, cleared when a save finishes | Asks to save after undoing back to the saved state; calls strokes saved that were drawn during the save | Save, paint, undo; save a big document and paint while it writes | Unsaved follows the history position where the save began ([Unsaved changes](documents/14-documents-and-tabs.md#unsaved-changes), DC1, DC2) |
| M53 | Paint | Layers saved through `canvas.toBlob()`, or only the features of the day saved; unknown data dropped on opening | Soft edges drift a little at each save; a feature lost when the file is reopened; an older version destroys a newer one's layers | Save and open a document using every feature, twice; compare pixels and bytes | Same tree, pixels and bytes; unknown layer types kept ([The file format](documents/15-the-file-format.md), OR2, OR5, OR7) |
| M54 | Paint | Autosave written over itself in place, or treated as saving | A crash during a snapshot loses both; closing no longer asks, and the work lives only in browser storage | Kill the page during a snapshot; close after an autosave | The previous snapshot recovers; closing still asks ([Autosave](documents/16-saving-opening-and-autosave.md#autosave-and-recovery), SV3, SV4) |
| M55 | Paint | Vector strokes whose dabs are counted from the stroke's start, or whose randomness runs on; erasing with transparent strokes; crossings found in what the swipe already cut | Lines shimmer when cut or edited; invisible strokes block other tools; whole lines vanish mid-swipe | Cut a scattered vector stroke; in one swipe, erase a line and then the line it crossed | Pieces draw exactly as before; the swipe works from the strokes at pen-down ([Vector layers](vectors/17-vector-layers.md), [Vector erasers](vectors/18-vector-erasers.md), VS3, VE6) |
| M56 | Paint | Vector strokes fitted without guards or without allowing for zoomed-out staircase input; one dab spacing from the full-pressure size; a swipe recomputed and redrawn at every sample | Lines shooting across the canvas; hundreds of anchors; beads at light pressure; erasing that stalls for seconds | Draw a slow, shallow curve zoomed out; a big brush at light pressure; rub a thick stroke with the vector eraser | A few anchors and no stray ink; no beads; one redraw per span erased ([Vector layers](vectors/17-vector-layers.md), [Vector erasers](vectors/18-vector-erasers.md), VS6, VS7, VE11) |
| M57 | Paint | Vector crossings found only in tidy cases: overlapping lines counted as crossing, a crossing counted twice at a seam, arc length from one fixed quadrature, a tap treated as an error | A line traced over another is cut at random places; a shape crossed at its seam splits oddly; dabs bunch near tight turns; tapping the pen crashes or draws nothing | Copy a line onto itself and erase across it *up to intersection*; erase a line crossing an ellipse at its widest point; tap the pen | Both copies go whole; the ellipse is cut cleanly; a tap makes a dot ([Vector erasers](vectors/18-vector-erasers.md#lines-that-run-along-each-other-do-not-cross), [Vector layers](vectors/17-vector-layers.md), VE12, VE13, VS8, VS11) |
| M58 | Paint | Autosave that clears "changes pending" when a write finishes, or a snapshot written after the document was saved | An edit made during a snapshot is never autosaved; a saved document is offered back after a restart | Hold a snapshot's write open, edit or save meanwhile, then let it finish | The edit is written at the next pause; a saved document leaves nothing to recover ([Saving, opening and autosave](documents/16-saving-opening-and-autosave.md#writing-it-safely), SV5) |
| M59 | Paint | Predicted points used as paint, or left on screen; an undo that throws part-way | Ink where the pen never went; a ghost of the predicted path after lifting; a half-undone document | Send a move whose predicted points are far off the line, then lift or cancel; make an undo step throw | Only real points painted, nothing left after the stroke; the document unchanged and older history reachable ([Live pen input](6-live-input.md), [Architecture](architecture.md#when-an-undo-step-fails), I14, AR5) |

## Step 3: by layer

Once the common mistakes are covered, go through the remaining items that apply. Each points to the page that explains it.

### Surface and rendering (Draw, Paint)

* Positions stay floating point all the way to the rasterizer ([Surface](1-surface.md)).
* Pixel centres are at +0.5; a half-pixel offset splits coverage ([S2](1-surface.md#checks)).
* Lines at all angles, including near 45°, show no one-pixel steps ([S3](1-surface.md#checks)).
* Compositing uses premultiplied alpha consistently, or converts once ([C1](2-layers.md#checks)).
* Only dirty regions are recomposed, and dirty rectangles cover antialiased edges ([C4](2-layers.md#checks)).

### Display (All)

* The canvas is crisp at display scales 1, 1.25, 1.5, 1.75, 2 and 3, tested at real scales ([D4](3-display.md#checks)).
* The canvas's corners map to document corners ([D3](3-display.md#checks)).
* A display-scale change in an open page is handled, or noted as a known gap (Safari fallback).

### Input (All)

* Pointer types accepted are stated; the mouse draws with the left button only.
* Hover samples drive only the preview; predicted events never reach paint.
* Pointer capture is set on contact, with the error caught for script-made events.
* Work per frame is bounded. DOM readouts, logs and graphs: at most once per frame. Ink and the brush outline: either once per frame, or straight after each input when each draw is small (under about 0.5 ms), which cuts delay. Either way, measured with PF5 ([Drawing once per frame](6-live-input.md#drawing-once-per-frame), [Performance](performance.md)).

### Brush (Draw, Paint)

* Pressure is interpolated between samples, and the diameter matches the curve at each dab ([B3](5-brush-engine.md#checks)).
* Very light pressure never breaks the stroke ([B5](5-brush-engine.md#checks)).
* A real hardware recording renders as one connected stroke ([B6](5-brush-engine.md#checks)).

### Recordings (Paint; optional for Draw)

* Live strokes can be saved in a replayable format, with device, browser and scale in the metadata ([Recorded strokes](4-recordings.md)).
* Live input and replay of the same samples draw the same pixels ([I2](6-live-input.md#checks)).
* Recordings exist for the known tablet quirks: slow second sample, low-pressure noise, release tails, barrel-held contact.

## Step 4: report

Post or return:

1. **What the app is for**, and which tags applied.
2. **Results**: each applicable item as pass, fail or not applicable, with evidence.
3. **Problems**, most serious first. For each: the item number, where it is (file and line), why it matters for this app's purpose, and the size of the fix (small, medium, large).
4. **What you could not check**: usually anything needing a real pen, a real display-scale change, or another browser. For a real pen, point the owner to the [real-pen acceptance test](6-live-input.md#real-pen-acceptance-test-required) and say which steps matter most for this app. Do not report the app as working on simulated input alone.

If something in the app is right and this guide is wrong or missing it, say so too. This checklist was built from findings like that ([devnotes #39](https://github.com/TheSevenPens/devnotes/issues/39), [#41](https://github.com/TheSevenPens/devnotes/issues/41)).
