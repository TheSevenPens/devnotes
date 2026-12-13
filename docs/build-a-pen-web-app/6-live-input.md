---
description: Layer 6. Pointer events from a real pen, connected last. Coalesced events, pointer capture, gestures to switch off, and recording live strokes.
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
canvas.addEventListener('contextmenu', e => e.preventDefault());
```

* **`touch-action: none`** stops the browser from treating pen and touch as panning, zooming or scrolling. Without it, the browser may hold back or cancel moves while it decides.
* **Pointer capture** (`setPointerCapture` on `pointerdown`) keeps moves coming when the pen leaves the canvas mid-stroke. It throws for script-made events, which have no active pointer; catch the error, or a replay through the DOM loses its first sample. This happened in the reference's own test.
* **`contextmenu`**: a pen barrel button, or press-and-hold on some systems, opens a context menu. On Windows, see also [Windows pen behaviors](../pen-input-on-windows/windows-pen-behaviors/README.md) for the shell's own feedback and gestures.

## Which pointers to accept

`isPrimary` does not keep a palm out. It is decided separately for each pointer type, so a pen and a touch can both be primary at the same time. Filter by type instead, and lock onto one pointer for the length of a stroke. The reference's policy:

* **Pen and mouse start strokes; touch does not.** Touch is ignored completely, including for the brush preview, so a resting palm or finger does nothing. The mouse draws only with the left button. Pass `{ accept: { touch: true } }` to the app to change this.
* **One stroke at a time.** From `pointerdown` until the stroke ends, events from every other pointer are ignored. They cannot add points, end the stroke or move the preview.

## Cancellation and lost capture

The browser sends `pointercancel` when it takes a pointer away, for example to start a gesture. The reference **discards the stroke in progress**: its ink was only on the stroke layer and is cleared, and the cancel event adds no position (its coordinates are not a place the pen drew). Keeping the ink instead is also a reasonable choice; pick one and test it.

`lostpointercapture` normally follows `pointerup`. If it arrives while a stroke is still active, capture was taken away without an up event, and the reference treats it as a cancel. Without that, input can stay stuck in the drawing state, and the next `pointerdown` is ignored.

## Coalesced events

The browser fires at most about one `pointermove` per display frame, and a pen reports faster than that. The other reports are kept as coalesced events:

```js
function onMove(e) {
  let list = e.getCoalescedEvents?.() ?? [];
  if (list.length === 0) list = [e];        // no support, or a script-made event
  for (const ev of list) queue.push(sampleFrom(ev));
}
```

Reading only the `pointermove` event itself drops most of the pen's samples. Fast strokes then turn into long straight segments.

`getPredictedEvents()` returns where the browser expects the pen to go. Use those only for the overlay (for example, drawing the outline ahead), never for paint.

Chromium also has `pointerrawupdate`, fired for every report without waiting for a frame. It needs a secure context. The reference does not use it.

## Values

| Property | Notes |
| --- | --- |
| `clientX`, `clientY` | CSS pixels, often fractional. Map with layer 3; never round. In Chromium on Windows these are screen positions, not digitizer positions: the fraction comes from display scaling. See [What the fractions are](3-display.md#what-the-fractions-are-and-are-not). |
| `pressure` | 0 to 1. A mouse reports 0.5 while a button is down and 0 otherwise. A hovering pen reports 0. |
| `tiltX`, `tiltY` | −90 to 90 degrees. Newer browsers also offer `altitudeAngle` and `azimuthAngle`. |
| `twist` | 0 to 359 degrees of barrel rotation, for pens that report it. **Chromium on Windows before version 157 reports only 0 to 179**; see [the twist bug](#known-chromium-bug-twist-on-windows-before-157). |
| `buttons` | Bit 1 is the tip or left button, bit 2 the barrel button, bit 32 the eraser |
| `pointerType` | `pen`, `mouse` or `touch` |
| `timeStamp` | Milliseconds, high resolution in most browsers. Coalesced events carry their own. |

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

Event handlers only queue samples. A `requestAnimationFrame` loop drains the queue into the brush engine, updates the overlay, composites the dirty rectangle and presents it. Drawing inside handlers does the same work several times per frame and delays the next events.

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

## Checks

| Id | Check | Catches |
| --- | --- | --- |
| I1 | 110 script-made pointer events arrive as 110 samples at the document positions they were aimed at | Lost first sample; mapping errors; rounding |
| I2 | Those samples drawn live, and the same samples replayed straight into the engine, give identical pixels | Anything in the live path that changes the stroke |
| I3 | The canvas has `touch-action: none` | Browser gestures taking the pen |
| I4 | A touch stroke and a right-button mouse press produce no samples and no ink | Touch or a palm starting strokes; `isPrimary` used as palm rejection |
| I5 | During a pen stroke, a touch and a second pen produce no samples; the stroke gets exactly its own 52 samples and ends with its own `pointerup` | Other pointers adding to or ending a stroke |
| I6 | `pointercancel` clears the ink of the stroke in progress, adds no position, and the next stroke draws normally | Cancelled strokes committed; state left stuck |
| I7 | `lostpointercapture` mid-stroke does the same; after a normal `pointerup` it does nothing | Input stuck in the drawing state |

## What only a real pen can test

Coalesced events, real timing, pressure and tilt ranges, the eraser, hover, palm rejection with a real hand (I4 and I5 test the policy, not the hardware), when the browser actually sends `pointercancel`, and how a particular browser, operating system and driver behave together. Draw, save the stroke, and if it shows something new, add it to the recordings.
