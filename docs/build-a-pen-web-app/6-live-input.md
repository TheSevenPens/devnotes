---
description: Layer 6. Pointer events from a real pen, connected last. Contact, ownership, coalesced events, cancellation, and the required real-pen acceptance test.
---

# Layer 6: Live pen input

**Code:** [reference/src/input.js](reference/src/input.js)

By now the surface, layers, display, mapping and brush engine have passed their checks. This layer only has to turn pointer events into the same samples the recordings contain. Passing checks narrow the search; they do not prove the lower layers right for every input. So when a live stroke looks wrong, save it and replay it next: if the replay looks right, look here first; if the replay looks wrong too, the problem is below this layer, or shared by both paths.

## Events to handle

```js
canvas.style.touchAction = 'none';
canvas.addEventListener('pointerdown', onDown);
canvas.addEventListener('pointermove', onMove);
canvas.addEventListener('pointerup', onUp);
canvas.addEventListener('pointercancel', onCancel);
canvas.addEventListener('lostpointercapture', onCancel);
canvas.addEventListener('pointerleave', onLeave);
canvas.addEventListener('contextmenu', e => e.preventDefault());
```

* **`touch-action: none`** stops the browser from treating pen and touch as panning, zooming or scrolling. Without it, the browser may hold back or cancel moves while it decides.
* **Pointer capture** (`setPointerCapture` on `pointerdown`) keeps moves coming when the pen leaves the canvas mid-stroke. It throws for script-made events, which have no active pointer; catch the error, or a replay through the DOM loses its first sample. This happened in the reference's own test.
* **`contextmenu`**: a pen barrel button, or press-and-hold on some systems, opens a context menu. On Windows, see also [Windows pen behaviors](../pen-input-on-windows/windows-pen-behaviors/README.md) for the shell's own feedback and gestures.

## Which pointers to accept

`isPrimary` does not keep a palm out. It is decided separately for each pointer type, so a pen and a touch can both be primary at the same time. Filter by type instead, and let one pointer own the input. The reference's policy:

* **Pen and mouse are accepted; touch is not.** Touch is ignored completely, including for the brush preview, so a resting palm or finger does nothing. Pass `{ accept: { touch: true } }` to the app to change this.
* **One pointer owns the input while drawing.** Once a pointer is in contact, it owns the input until its stroke ends; events from every other pointer are ignored meanwhile. They cannot start, add to or end the stroke, or move the preview. While nothing is drawing, any accepted pointer may hover and move the preview.
* **Do not lock ownership on hover.** The first version of the reference did, and with a real pen in Chrome on Windows the pen drew nothing: the mouse had been resting over the canvas, kept ownership, and Windows sends no `pointerleave` for the mouse when a pen takes over the cursor. Check I12 reproduces this. The simulated-event checks had all passed.

## Contact is not pointerdown and pointerup

It is natural to start a stroke on `pointerdown` and end it on `pointerup`. For a pen that is wrong, because of how [chorded buttons](https://www.w3.org/TR/pointerevents/#chorded-button-interactions) work: `pointerdown` means the pointer's *first button* went down, and `pointerup` means its *last* one came up. The pen tip is only one of those buttons.

* **Barrel button while hovering.** Pressing the barrel button with the pen in the air can fire `pointerdown` with pressure 0. (A Wacom tablet with OpenTabletDriver in Chrome on Windows sends nothing at all; see [What a real pen does](what-a-real-pen-does.md).) An app that starts a stroke there draws without the pen touching anything. (The reference did this until the review in [devnotes #41](https://github.com/TheSevenPens/devnotes/issues/41).)
* **Touching with the barrel already held.** The tip touching is then just a `pointermove`: no new `pointerdown`. An app that only starts strokes on `pointerdown` draws nothing.
* **Tip bit missing.** With a Wacom pen in Chromium, contact with the barrel held was measured as `buttons = 2` (barrel only) with pressure above 0: the tip bit was not set. It was measured again with a Wacom PTH-660 and OpenTabletDriver ([What a real pen does](what-a-real-pen-does.md)), and is documented in [WebTabletTester](https://github.com/TheSevenPens/WebTabletTester/blob/2bd8a1b5af5358b0bf849e90de802c0fbe4bd4ca/src/lib/pointer_input.ts#L6-L16).
* **Lift and touch again with the barrel held.** No `pointerup` or `pointerdown` in between.
* **A barrel button mapped to click.** Wacom's driver can map a barrel button to click or double-click. Pressed while hovering, it reports `buttons` 1, the tip's bit, with pressure 1, and the reference draws in the air. So do Kleki and Magma. See [What a real pen does](what-a-real-pen-does.md#drawing-in-the-air).

So decide contact **on every sample**, including each coalesced sample in order, and start, end and restart strokes when it changes:

```js
function inContact(ev) {
  if (ev.pointerType === 'pen') return (ev.buttons & 1) || (ev.buttons & 32) || ev.pressure > 0;
  return (ev.buttons & 1) !== 0;   // mouse: left button; pressure is 0.5 whenever any button is down
}
```

The pressure fallback is for pens only. A mouse reports pressure 0.5 whenever any button is down, so for a mouse pressure says nothing about contact.

### A button pressed during a stroke

What should happen when a barrel button is pressed, or released, while the pen is touching? It is a choice, but the usual answer, and the one this guide recommends, is **keep drawing**: the stroke continues until the pen lifts. People press barrel buttons by accident mid-stroke all the time, because the button sits under a finger, and nobody wants the line cut short. Some pens even cut the stroke in hardware when a button is pressed, and users hate it; an app should not add the same problem.

The contact rule above already does this: a barrel press adds bit 2, and the tip bit or pressure is still there. The mistake is an extra rule that ends the stroke whenever `buttons` changes. Kleki, for example, ends a stroke on any change in `buttons` during contact. If an app does want a button press to end or change the stroke, make that a stated decision, not a side effect.

### A barrel button mapped to click draws in the air

A driver can turn a barrel button into a click. Wacom's driver does this when a barrel button is set to click or double-click. Pressing it with the pen in the air then sends `buttons` 1, the tip's bit, **and pressure 1**, full pressure, while the pen is not touching anything ([What a real pen does](what-a-real-pen-does.md#drawing-in-the-air)).

A page cannot tell that from the tip pressed hard on the surface. Requiring pressure does not help, because the pressure is there. So **every pen web app draws in the air in this case**: the reference does, and so do Kleki and Magma. It is the driver doing what it was set to do.

What an app can do is tell its users: if a barrel button is set to click or double-click in the tablet driver, pressing it while hovering draws. Setting the button to right-click, or to something the app does not receive, avoids it.

**Hover height cannot help either.** Some native APIs report how high the pen is above the surface: Wintab's `pkZ`, and RealTimeStylus when the device reports it. A native app could use that to tell a click in the air from real contact. Pointer Events have no hover height at all, so a web page cannot. (`WM_POINTER` does not report it either; see [Barrel pressure and Z](../pen-input-on-windows/pipeline/6-values.md#barrel-pressure-and-z).) `width` and `height` on a pointer event are the size of the contact area, not the distance from the surface.

## Where a stroke ends

When the tip lifts, the last event usually has pressure 0 and a position that is where the pointer was when contact was lost, not a point it drew. Drawing to that position paints a tail beyond the last real contact. The reference **ends the stroke at the last sample that had pressure**: a release sample is drawn only if its pressure is above 0. [WebTabletTester](https://github.com/TheSevenPens/WebTabletTester/blob/2bd8a1b5af5358b0bf849e90de802c0fbe4bd4ca/src/lib/stroke_engine.ts#L77-L98) does the same and has a regression test for it. If you smooth positions, flush the smoother to that last contact point, not to the release position.

A mouse has no pressure to go by; its release position is normally where the last move was, so the same rule does no harm.

## Cancellation and lost capture

The browser sends `pointercancel` when it takes a pointer away, for example to start a gesture. The reference **discards the stroke in progress**: its ink was only on the stroke layer and is cleared, and the cancel event adds no position (its coordinates are not a place the pen drew). Keeping the ink instead is also a reasonable choice; pick one and test it.

`lostpointercapture` normally follows `pointerup`. If it arrives while a stroke is still active, capture was taken away without an up event, and the reference treats it as a cancel. Without that, input can stay stuck in the drawing state, and the next `pointerdown` is ignored.

Chromium can also lose a `pointerup`, for example when the pen lifts outside the window while the page is busy. Concept Brute watches `mouseup`, and moves with no buttons down, as a backstop that ends a stroke still open ([Concept Brute](../misc/concept-brute.md#events)).

Cancellation is not a release: never draw to a cancel or capture-loss position, and never feed it to a smoother.

## Clear, and leaving the canvas

* **Clear during a stroke** must abandon that stroke, or the stroke's remaining moves and its release commit it again after the clear. The reference's `clear()` drops queued samples and cancels the open stroke; later moves of that stroke draw nothing.

  **Watch the interaction with per-sample contact.** Clear cancels the *brush* stroke, but the pen is still touching. If clear also resets the input's state, the very next move is a touching sample with no stroke open, and per-sample contact starts a new stroke: the clear appears not to work. The reference avoids this because clear does not touch the input layer: the input still holds the pen as drawing, so later moves are plain moves ('m'), which the cancelled brush ignores, and a new stroke ('d') can only start after contact ends. If your design resets input state on clear, remember the pointer that was drawing and ignore it until it lifts, including samples already queued for the next frame.
* **Leaving the canvas while hovering** removes the brush preview and ends ownership. A stroke in progress is unaffected: with pointer capture, it keeps receiving moves outside the canvas.

## A still pen sends nothing

A native Windows app reading the pen keeps receiving reports while the pen rests on the surface, around 200 a second, even when nothing moves. **A web page does not.** In Chrome 159 on Windows, a pen pressed down and held still produced no events at all, and changing only the pressure, without moving, did not produce any either: events came again only when the pen moved to a new position. (Measured by hand on 12 December 2026, with Windows' built-in pen support and no vendor driver. The Pointer Events specification says a change of pressure alone should fire `pointermove`; this setup did not.)

What follows for an app:

* **Do not expect a sample per time interval.** Anything that should happen while the pen is still must run on its own timer: an airbrush that keeps spraying ([Time is not used, except by the airbrush](5-brush-engine.md#time-is-not-used-except-by-the-airbrush)), a pressure graph that keeps scrolling, a "pen idle" indicator.
* **Pressing harder in one spot shows nothing until the pen moves.** A pressure readout, graph or brush that responds to pressure alone will look stuck while the pen is still. That is the input, not a bug in the app.
* **Received samples per second drops to zero** while the pen is still. It measures delivery, not the tablet.
* **A pressure graph should plot recent samples, not the clock.** A graph that scrolls with time flatlines while the pen is still and scrolls the stroke away just as the user stops to look at it. Plotting the last few hundred samples, and holding still when none arrive, keeps the stroke on screen.

## Coalesced events

A pen often reports faster than the browser fires `pointermove`. In Chromium, moves are commonly aligned to display frames, about one per frame. Do not rely on that rate; rely on the coalesced events. The reports in between are kept with each `pointermove`:

```js
function onMove(e) {
  let list = e.getCoalescedEvents?.() ?? [];
  if (list.length === 0) list = [e];        // no support, or a script-made event
  for (const ev of list) queue.push(sampleFrom(ev));
}
```

**`getCoalescedEvents` exists only on secure pages.** In Chromium that means pages served over `https`, from `localhost` or `127.0.0.1`, or opened from disk (`file://`). On a page that is not secure, such as `about:blank` or one loaded from a `data:` URL, the method is missing. The `?.()` above then falls back to the event itself, so nothing fails, but every move gives one sample instead of all of them. Test pages are where this bites: a test that loads its page from a `data:` URL silently tests the fallback, not the real thing.

Reading only the `pointermove` event itself drops most of the pen's samples. Fast strokes then turn into long straight segments, and anything that works per sample changes its result: an exponential moving average over the outer events only is a different filter from the same average over every coalesced sample. If two views of one app process input differently, they are not comparing the same thing.

**Paint every sample, even when a frame is slow.** It is tempting to keep only some of a frame's samples when the queue grows. Concept Brute does this: at most 24 samples a frame for its stamp brushes and 6 for its paint simulations ([Concept Brute](../misc/concept-brute.md#painting-per-frame-and-what-it-drops)). The stroke's shape then depends on how long frames take. Make the per-sample work cheaper instead.

**Received rate is not polling rate.** The number of samples a page receives per second is the browser's delivery rate, which depends on the browser, main-thread load and coalescing as well as on the tablet. Do not report it as the tablet's report rate.

`getPredictedEvents()` returns where the browser expects the pen to go. Use those only for the overlay (for example, drawing the outline ahead), never for paint, and remove them when the stroke ends or is cancelled: a prediction must not outlive its stroke. Test it with predictions that are deliberately **wrong**, far off the line: a prediction close to the real path can be painted by mistake and still look right (check I14, after Chromium's own tests of predicted events, devnotes #107). Script-made events can carry both lists: pass `coalescedEvents` and `predictedEvents` (arrays of `PointerEvent`s) when constructing the event, in a secure context (`https:` or `localhost`).

Chromium also has `pointerrawupdate`, fired for every report without waiting for a frame. It needs a secure context. The reference does not use it. Moko, an Electron painting app, uses it for pens where latency matters and keeps `pointermove` for the mouse ([How Moko handles pen input](../misc/moko-pen-input.md#the-page-pointer-events)).

**Coalesced events do not recover everything on Windows.** Samples Windows packs into one pointer message, or merges while the browser's UI thread is busy, never reach the page at all. A browser page cannot get them back; an Electron app can, with native code, as Moko does.

## Values

| Property | Notes |
| --- | --- |
| `clientX`, `clientY` | CSS pixels, often fractional. Map with layer 3; never round. In Chromium on Windows these are screen positions, not digitizer positions: the fraction comes from display scaling. See [What the fractions are](3-display.md#what-the-fractions-are-and-are-not). |
| `pressure` | 0 to 1. A mouse reports 0.5 while a button is down and 0 otherwise. A hovering pen reports 0. **Not as fine as the tablet:** see [Pressure levels](#pressure-levels). |
| `tiltX`, `tiltY` | −90 to 90 **degrees**. Newer browsers also offer `altitudeAngle` and `azimuthAngle`, in **radians**: altitude π/2 upright and 0 flat; azimuth 0 toward +X, clockwise, π/2 toward +Y. See [Layer 0](0-is-pen-data-arriving.md#what-the-browser-sends-the-basics). |
| `twist` | 0 to 359 degrees of barrel rotation, for pens that report it. **Chromium on Windows before version 157 reports only 0 to 179**; see [the twist bug](#known-chromium-bug-twist-on-windows-before-157). |
| `buttons` | Bits added together: 1 tip or left, 2 barrel or right, 4 middle, 8 back, 16 forward, 32 eraser |
| `pointerType` | `pen`, `mouse` or `touch` |
| `timeStamp` | Milliseconds, high resolution in most browsers. Coalesced events carry their own. |

### Pressure levels

Tablets sense thousands of pressure levels, commonly 8192. A web page gets fewer.

Measured on 12 December 2026 with the page below.

* **Windows:** browsers receive pen input through `WM_POINTER`, whose pressure is a whole number from 0 to 1024. Chromium divides it by 1024 ([pen_event_processor.cc](https://chromium.googlesource.com/chromium/src.git/+/f9c550d54b09ac3acee08b876568eb9b6442ec5b/ui/views/win/pen_event_processor.cc), at an older revision). So a page sees at most **1025 values**, in steps of 1/1024, whatever the tablet senses. The value arrives as a fraction, so the page never sees the whole number. Measured: steps of exactly 1/1024 in Chrome, with Wacom's driver and with OpenTabletDriver. Wintab carries the full resolution, but browsers do not use Wintab. An Electron app can: Moko reads Wintab in a helper process and matches its packets to Chromium's events by time ([How Moko handles pen input](../misc/moko-pen-input.md#wintab-in-an-electron-app)).
* **macOS, Chrome and Firefox:** steps of **1/255**, so at most **256 values**, a quarter of what Windows gives. Measured with Wacom's driver. Two browser engines giving the same steps suggests the reduction happens in macOS or the driver rather than in either browser; that has not been confirmed.
* **macOS, Safari:** **no pen pressure at all.** Safari reported the tablet pen as `pointerType` **mouse**, with pressure **0.5** while pressing and 0 otherwise: the stand-in value for a device without pressure. Kleki in Safari showed the same single level, so it is not just this page. It may work in other setups or with special handling; that has not been confirmed, and is being investigated separately.
* **Other systems and browsers:** not measured.

To measure it on a machine, use [How many pressure levels arrive?](reference-pressure/index.html): sweep the pressure slowly, and it reports how many distinct values arrived and the finest grid they lie on.

Do not build anything that depends on finer pressure than 1/1024 if the app has to work on Windows, or finer than 1/255 on macOS.

### Known Chromium bug: twist on Windows before 157

On Windows, Chromium took the pen's barrel rotation modulo 180 before reporting it as `twist`. Rotating the pen a full turn gave 0 to 179, then 0 to 179 again: the second half-turn repeated the first, so half the angles could never be reported, and 10° and 190° were indistinguishable.

The cause was one line in `ui/views/win/pen_event_processor.cc`, which applied `% 180` to `POINTER_PEN_INFO.rotation` (already 0 to 359), probably copied from the touch path, where a contact ellipse's orientation really does repeat every 180°.

* **Fixed by:** [Fix PointerEvent.twist range on Windows](https://chromium-review.googlesource.com/c/chromium/src/+/8471367) (commit `7a14b8633d16`, landed 1 October 2026, position 1709620). The commit links no bug report.
* **First version with the fix:** Chrome 157 (157.0.8084.0 Canary; 157.0.8103.14 Stable), per [Chromium Dash](https://chromiumdash.appspot.com/commit/7a14b8633d16b931a2c7644fb5359b9f79b8f38d).
* **Who sees the bug:** any Chromium-based browser on Windows built before that commit: Chrome before 157, and Edge and other Chromium browsers on an older engine.
* **What to do:** if your app uses `twist`, check the browser's major version (`navigator.userAgentData` or the user agent string) and treat `twist` from older Windows Chromium as ambiguous by 180°, or ignore it there. A rotation readout that sweeps 0 to 179 twice per turn is this bug, not the pen.
* **Other platforms:** the macOS code path used `% 360` and was not affected. Not checked on Linux.

Found while testing barrel rotation with a pen that reports it; the source was traced in Chromium's code.

## Drawing once per frame

Event handlers only queue samples. A `requestAnimationFrame` loop drains the queue into the brush engine, updates the overlay, composites the dirty rectangle and presents it.

This is a scheduling choice with a tradeoff, not a rule. Every sample still has to be processed somewhere. Processing each sample in the handler and deferring only compositing and presentation to the next frame is also sound; [WebTabletTester](https://github.com/TheSevenPens/WebTabletTester/blob/2bd8a1b5af5358b0bf849e90de802c0fbe4bd4ca/src/lib/canvas_controller.ts#L37-L47) does that. What costs time is presenting, compositing or updating DOM readouts more than once per frame. For a small test page, drawing directly in the handler can be fine: measure before adding a queue.

**Speed.** Waiting for the next frame adds up to a frame of delay before the ink appears. The Gemini build drew the ink and the outline straight after each input (with `queueMicrotask`) and kept readouts and graphs to once per frame, which cut the delay without extra work per frame. Whichever you choose, check it with PF5 and the per-layer log ([Performance](performance.md)), and measure dropped frames from `requestAnimationFrame`, not from your ink draws. Drawing straight after each input is only safe while each draw is small. In Part 2, with a large document and big brushes, it is not: draw once per frame there ([Part 2: draw once per frame](performance.md#part-2-draw-once-per-frame)).

## Tip or eraser

The eraser end of a pen is not a separate pointer type: it is still `pointerType` **"pen"**. It is told apart by its button:

| | Tip | Eraser end |
| --- | --- | --- |
| `pointerType` | `pen` | `pen` |
| `buttons` while touching | includes 1 | includes **32** |
| `button` on `pointerdown` / `pointerup` | 0 | **5** |

```js
const isEraser = ev => ev.pointerType === 'pen' && (ev.buttons & 32) !== 0;
```

Decide it when the stroke starts. With a Wacom tablet and OpenTabletDriver in Chrome on Windows, the eraser reported pressure like the tip, and pressing a barrel button while erasing did not end or interrupt the stroke. What the eraser reports while hovering, before it touches, can differ between drivers; check it with the [readout page](0-is-pen-data-arriving.md), which shows "tip" or "eraser" for each event.

**Decide what the eraser does, on purpose.** There are three reasonable choices: erase; draw like the tip; or ignore the eraser. Any of them is fine if it was chosen and written down. What goes wrong is not deciding: an app that checks only `pointerType` draws with the eraser as if it were the tip without anyone choosing that, and an app that starts strokes only for `buttons` 1, 2 or 4 does nothing at all when the pen is turned over (Kleki behaves this way). This gets missed because many people who write pen apps never hold a pen with an eraser end: Apple Pencil has none, and neither does a mouse. If you are one of them, test with a pen that has one, or at least decide from the table above.

**A real eraser needs layers.** Erasing means removing paint so that what is underneath shows through: the paper, or the layers below. On a single flattened canvas, the only option is painting over with the background color, which is a fake eraser that breaks as soon as the background is not plain. In this guide's layer stack it could be done properly, by compositing the eraser stroke onto the paint layer with destination-out instead of source-over, so the paper below shows.

**The reference does not erase.** It draws eraser strokes in **red** instead of the ink color. That keeps the app simple and makes detection visible: if the eraser end draws black, detection has failed. Check I13 tests it.

## Showing the pen's values

The reference shows a readout bar under its controls: pointer type, whether the pen is touching or hovering, pressure, tilt, twist, buttons, position and received samples per second. When a stroke looks wrong, this is the first place to look: it tells you at a glance whether the problem is the input or the drawing. Two details matter:

* **Update it once per frame**, from the same queue that feeds the brush, not from each event. Writing to the DOM for every sample costs more than the drawing.
* **Give it a fixed height.** A bar that grows when its text wraps resizes the canvas below it, and every resize reallocates and repaints.

For a page that shows only readouts, with nothing drawn, see [Layer 0](0-is-pen-data-arriving.md).

## Recording live strokes

Every live stroke is kept in the layer 4 format, so a stroke that shows a problem can be saved and turned into a test. The reference's "Save last stroke" button downloads it, with the user agent and `devicePixelRatio` in the comments.

## Testing this layer without a pen

Script-made `PointerEvent`s, dispatched at the client positions of known document points, test the event handling and the mapping together:

```js
const c = display.docToClient(x, y);
canvas.dispatchEvent(new PointerEvent('pointermove', {
  bubbles: true, pointerId: 7, pointerType: 'pen', isPrimary: true,
  clientX: c.x, clientY: c.y, pressure: 0.5, buttons: 1 }));
```

Three things differ from a real pen: there are no coalesced events (hence the fallback above), pointer capture throws, and `timeStamp` is when the script made the event, not the recording's time. In Chromium the fractional `clientX` and `clientY` survived exactly (I1 measured zero error).

Trusted pen input, with working pointer capture, can be sent through the Chrome DevTools Protocol; `reference/run-pen-cdp.mjs` does this (T1–T6). Operating-system injection goes one level deeper, on Windows and on macOS. See [Testing with real input](testing-with-real-input.md).

## Checks

| Id | Check | Catches |
| --- | --- | --- |
| I1 | 110 script-made pointer events arrive as 110 samples at the document positions they were aimed at | Lost first sample; mapping errors; rounding |
| I2 | Those samples drawn live, and the same samples replayed straight into the engine, give identical pixels | Anything in the live path that changes the stroke |
| I3 | The canvas has `touch-action: none` | Browser gestures taking the pen |
| I4 | A touch stroke produces no samples at all, and a right-button mouse press starts no stroke | Touch or a palm starting strokes; `isPrimary` used as palm rejection |
| I5 | During a pen stroke, a touch and a second pen produce no samples; the stroke gets exactly its own 52 samples and ends with its own `pointerup` | Other pointers adding to or ending a stroke |
| I6 | `pointercancel` clears the ink of the stroke in progress, adds no position, and the next stroke draws normally | Cancelled strokes committed; state left stuck |
| I7 | `lostpointercapture` mid-stroke does the same; after a normal `pointerup` it does nothing | Input stuck in the drawing state |
| I8 | With the barrel button held throughout one `pointerdown`/`pointerup` pair: no ink while hovering, ink while touching (tip bit absent, pressure > 0), no ink after lifting, ink again on touching again | Strokes tied to pointerdown/pointerup; tip bit required; no restart within a pointer |
| I9 | Contact up to x = 40, then a zero-pressure release reported at x = 100: no ink beyond the last contact | A tail painted to the release position |
| I10 | Clear in the middle of a stroke, then more moves and a release: no ink | The abandoned stroke committed after Clear |
| I11 | The brush preview appears while hovering and is gone after `pointerleave` | Preview left on screen after the pen leaves |
| I12 | A mouse hovers over the canvas, then a pen arrives and draws, with no `pointerleave` for the mouse: the pen draws | Ownership locked by a hovering pointer, so the pen is ignored |
| I13 | A stroke with the eraser bit (buttons 32, button 5) is drawn red; a tip stroke is drawn in the ink color | Eraser treated as the tip |
| I14 | One pointermove carrying four coalesced points and two predictions far off the line: the same samples and pixels as the four sent one by one; the predictions show ahead on the overlay, and are gone after lifting or a cancel | Predicted points painted; a prediction left on screen after the stroke |

### Three small test cases

I8, I9 and the coalesced-events rule are the easiest to get subtly wrong, and a check that only asks "did it draw?" passes all three broken versions. These cases, from the Codex build for [devnotes #73](https://github.com/TheSevenPens/devnotes/issues/73), give exact input and say where ink must be **and where it must not be**. They work with any renderer.

Start each on blank paper, with one pen, an opaque round brush a **fixed** 4 CSS pixels wide (its width must not follow pressure: at pressure 0.25 a 4-pixel brush that follows pressure is 1 pixel wide, and at a display scale of 1 it can fall between the pixels you read), no smoothing, and positions relative to the drawing area. Check the ink only, not the preview, by reading the device pixel that contains each point. Cases 1 and 2 are at y = 50. Each row is: event, x, `buttons`, `pressure`.

**1. The barrel held across two contacts (I8).**

```text
down   10   2   0
move   30   2   0.5
move   50   2   0.5
move   70   2   0
move   90   2   0.5
move  110   2   0.5
move  120   2   0
up    120   0   0
```

Expect two strokes: ink at x = 40 and x = 100; none at 10, 70 or 120. The first mark shows pressure can mean contact without the tip bit; the gap and the second mark show a lift and a new stroke inside one `pointerdown`/`pointerup` pair.

**2. A flick with a distant release (I9).**

```text
down   20   1   0.5
move   40   1   0.5
up    100   0   0
```

Expect ink at 40; none at 70 or 100. Then, on blank paper, repeat with the release's pressure changed to 0.25: now expect ink at 70 and 100 too, because a release with pressure above 0 is still a contact ([Where a stroke ends](#where-a-stroke-ends)). The pair tells apart "always draw the release", "never draw it" and the right rule.

**3. A corner inside one move (coalesced events).** Start contact at (20, 20). Send one `pointermove` ending at (80, 80) whose coalesced samples are, in order, (20, 80) and (80, 80). All contact samples have `buttons` 1 and pressure 0.5. Release at (80, 80) with `buttons` 0 and pressure 0.

Expect an L: ink at (20, 50) and (50, 80); none at (50, 50). Drawing only the outer event gives a diagonal instead. Script-made events have no coalesced samples, so for this case replace `getCoalescedEvents` on the test event (or pass the samples through a test double) to supply the two readings.

## Real-pen acceptance test (required)

**Layer 6 is not done until a person has run this with a real pen.** The automated checks use script-made events, and they only test what someone thought to simulate. The first time the reference met a real pen, every check passed and the pen drew nothing: a mouse resting over the canvas had kept control of the input, a sequence no check had tried (see I12). Five minutes with a pen would have found it.

**Results so far** (Wacom PTH-660 (Intuos Pro medium) with OpenTabletDriver, Chrome on Windows, 12 December 2026): drawing works (after the fix for I12); P4 and P5 pass, with both barrel buttons: hovering with a barrel button held draws nothing, and touching with it held draws. P11 passes: the eraser end draws red, its width follows pressure (so the eraser is pressure-sensitive on this pen), and pressing the barrel buttons while erasing does not interrupt the stroke. Pressing a barrel button during a tip stroke does not interrupt it either. P8 passes as far as a page can: no context menu, but Windows shows its barrel ring under the pen, which a page cannot prevent. What the buttons report at each step is in [What a real pen does](what-a-real-pen-does.md). The other steps have not been run yet.

An agent cannot run this test. When layer 6 is built, an agent should stop, ask the person to run it, and record the results. Do not report the app as working until it has passed.

Use the browser and display the app is meant for, and write down: tablet and pen model, driver and version, operating system, browser and version, and display scale.

| # | Do this | Expect |
| --- | --- | --- |
| P1 | Rest the mouse over the canvas. Leave it there, pick up the pen, and draw | The pen draws |
| P2 | Draw slow and fast strokes, curves and straight lines | Continuous ink, no gaps, no faceting, on the pen tip |
| P3 | Hover without touching, then move off the canvas | The outline follows the pen with no ink, then disappears |
| P4 | Hold the barrel button and move while hovering | No ink |
| P5 | Keep holding the barrel button and touch down; lift and touch again, still holding it | Ink while touching, none while lifted, a new stroke on each touch |
| P6 | Make quick flicks | The stroke ends where the tip left the surface, with no tail |
| P7 | Draw with very light pressure, then press harder along a stroke | A thin unbroken line; width follows pressure smoothly |
| P8 | Press the barrel button over the canvas | No context menu. On Windows a small ring may appear under the pen: Windows draws it and a page cannot stop it ([What a real pen does](what-a-real-pen-does.md)) |
| P9 | Draw off the edge of the canvas and back | The stroke continues |
| P10 | Rest a palm or finger on a touch screen while drawing, if you have one | No effect on the stroke |
| P11 | Use the eraser end, if the pen has one | The stroke is drawn **red**, and the readout bar shows "eraser" (buttons 32) |
| P12 | Rotate the pen while drawing, if it reports barrel rotation | `twist` covers 0 to 359 (0 to 179 twice per turn on Windows Chromium before 157) |
| P13 | Move the window to a monitor with a different scale, or zoom the page | Still sharp; the pen still lands under the tip |
| P14 | Save the last stroke and replay it | The replay looks like the live stroke |

Any failure is a bug in the app or a gap in the guide. Save the stroke that shows it, add it to the recordings, and add an automated check that reproduces it before fixing it, as I12 was.

## What only a real pen can test

Coalesced events, real timing, pressure and tilt ranges, the eraser, hover, palm rejection with a real hand (I4 and I5 test the policy, not the hardware), when the browser actually sends `pointercancel`, and how a particular browser, operating system and driver behave together. Draw, save the stroke, and if it shows something new, add it to the recordings.
