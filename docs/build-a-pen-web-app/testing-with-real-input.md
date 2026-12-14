---
description: Four ways to feed pen input to a web app under test, from script-made events to a real pen, and what each one can and cannot show.
---

# Testing with real input

Most of the reference's checks dispatch script-made `PointerEvent`s. Those are untrusted, and an untrusted event differs from a real pen in ways that matter:

* **Pointer capture throws.** `setPointerCapture` needs a real active pointer, so a stroke that leaves the canvas cannot be tested.
* **No coalesced or predicted events, unless the test supplies them.** A script-made event's `getCoalescedEvents()` returns an empty list by default. A test can pass `coalescedEvents` and `predictedEvents` (arrays of `PointerEvent`s) when it constructs the event, in a secure context (`https:` or `localhost`), and Chromium then returns them (check I14 does). That tests how the app handles the lists, not what a real pen's browser sends.
* **Nothing below the page is involved.** The browser's input pipeline, the operating system and the driver are all skipped.

There are three ways to get closer to a real pen without a person. Each one goes one level deeper.

| Method | Trusted events, pointer capture | Through the browser's input pipeline | Through the operating system | Through a tablet driver | Eraser | Runs headless |
| --- | --- | --- | --- | --- | --- | --- |
| Script-made `PointerEvent` | No | No | No | No | Yes (any `buttons`) | Yes |
| **Chrome DevTools Protocol** | Yes | Yes | No | No | No | Yes, any OS |
| **OS-level injection** (Windows, macOS) | Yes | Yes | Yes | No | Not in Chrome on Windows so far (arrives as the tip) | No: needs a desktop session |
| Real pen | Yes | Yes | Yes | Yes | Yes | No: needs a person |

Use all of them for what each is good at. The real-pen test ([Layer 6](6-live-input.md#real-pen-acceptance-test-required)) is still required: only it shows what a particular pen and driver send ([What a real pen does](what-a-real-pen-does.md)).

**A test only catches bugs in the layers it passes through.** The barrel rotation bug is the example. Chrome on Windows before version 157 reported `twist` as 0 to 179, twice per turn ([the twist bug](6-live-input.md#known-chromium-bug-twist-on-windows-before-157)). The bug was in Chrome's conversion of the pen data it gets from Windows. Script-made events and the DevTools Protocol both enter the browser after that conversion, so they hand the page whatever rotation the test chose, and a test of rotation passes even on a Chrome that has the bug. Only input that comes through Windows, injected or from a real pen that reports rotation, can show it. When the Gemini build for [devnotes #61](https://github.com/TheSevenPens/devnotes/issues/61) tested its rotation brush with script-made events and the DevTools Protocol, every check passed, and those checks could not have seen the bug either way. It then injected pen input through Windows, the one path that could: a `twist` of 225° arrived intact, which confirms the fix in Chrome 159. So when a check passes, ask which layers its input went through.

**Trusted is not the same as realistic.** A test also only catches the bugs its *input* can provoke. In stage 5, every check passed, with script-made and DevTools Protocol input at six display scales, and Seven's first minutes with a real pen found four bugs ([devnotes #103](https://github.com/TheSevenPens/devnotes/issues/103)). The test strokes had been too tidy, in four ways a real pen is not:

* **Positions in whole CSS pixels.** Zoomed out on a large document, each step of the pen is several document pixels, a staircase; tests used exact, fractional positions ([Vector layers](vectors/17-vector-layers.md#real-pen-input-is-a-staircase-when-zoomed-out)).
* **Slow, shallow, light strokes.** Tests drew quick, confident curves at medium pressure; artists also draw slowly, nearly straight, and lightly, with big brushes.
* **Many samples close together.** A pen sends about 200 samples a second, in coalesced bursts; tests sent a few widely spaced ones, so work done per sample looked cheap.
* **Unlike neighbours.** Tests used strokes of the same width; real lines are thick against thin.

So, besides recordings from Stroke Corpus, make test strokes the way a pen would: round positions to the CSS pixels of the view they are drawn in, draw slowly and at light pressure as well as fast, send samples at pen rates in coalesced events, and mix sizes. And go to a real pen early, not only at the end.

**Save enough to replay the failure.** When a real pen shows a problem, save, for each event: its type, pointer id, pointer type and buttons, every axis (pressure, tilt, twist, tangential pressure), the timestamp, the coalesced points inside it and, separately, the predicted ones. Also save the view (zoom, rotation, scroll) and the display scale. Write down which axes the pen does not report, rather than leaving zeros that look like data. Keep the short hardware recording that failed next to the smallest scripted case that reproduces it.

**Every bug a real pen finds becomes a check.** Give it an id and a name that says what broke, and keep the pen input that showed it, **at full precision**, as test data. JSON written from JavaScript numbers is exact. A log or CSV rounded to two decimals is not, and a rounded case may not fail any more: Skia stores such cases as exact float bits, and Paper.js's crossing tests say "the exact values matter here" (devnotes #106). Keep recorded strokes for good, as perfect-freehand keeps its `hey`, `waves`, `corners` and `scribble`.

The apps closest to the guide's vector layers, OpenToonz and Tahoma2D, have no automated tests at all: volunteers try each build by hand (devnotes #106). That is not a model to copy, but it shows that in this kind of software, testing with a pen is the test that matters, and the checks are there to keep what the pen found from coming back.

## Chrome DevTools Protocol

[`Input.dispatchMouseEvent`](https://chromedevtools.github.io/devtools-protocol/tot/Input/#method-dispatchMouseEvent) with `pointerType: "pen"` sends input into the browser as if it came from a pen. The page receives trusted pen events, and pointer capture works.

```js
// Playwright: a CDP session for the page.
const cdp = await page.context().newCDPSession(page);
const pen = (type, x, y, o = {}) =>
  cdp.send('Input.dispatchMouseEvent', { type, x, y, pointerType: 'pen', ...o });

await pen('mouseMoved', 100, 100);                                   // hover
await pen('mousePressed', 100, 100, { button: 'left', buttons: 1, clickCount: 1, force: 0.5, tiltX: 20, tiltY: -10, twist: 90 });
await pen('mouseMoved', 200, 100, { button: 'left', buttons: 1, force: 0.8 });
await pen('mouseReleased', 200, 100, { button: 'left', buttons: 0, clickCount: 1 });
```

Measured in headless Chromium 158:

| Sent | The page sees |
| --- | --- |
| `pointerType: "pen"` | `pointerType` **pen**, `isTrusted` **true** |
| `force` | `pressure` |
| `tiltX`, `tiltY`, `twist` | the same values |
| `button: "left"`, `buttons: 1` | the tip: `buttons` 1 |
| `button: "right"`, `buttons: 2` | the barrel: `buttons` 2, `button` 2. With `force` above 0 this imitates the Wacom case of contact with no tip bit |
| `setPointerCapture` in `pointerdown` | works; `gotpointercapture` and `lostpointercapture` fire, and moves outside the element arrive |

Limits:

* **No eraser.** `button` only names left, middle, right, back and forward, so `buttons` 32 cannot be sent. (`"back"` gives `buttons` 8.)
* **Only what you send.** No operating system or driver is involved, so none of their behaviour appears: no hidden cursor, no Windows barrel ring, no missing tip bit unless you send it that way.
* **`getCoalescedEvents` exists only in secure contexts.** `http://localhost`, `127.0.0.1` and pages opened from disk (`file://`) count; `about:blank` and data URLs do not, and there the method is missing.

### The reference's test

[reference/run-pen-cdp.mjs](reference/run-pen-cdp.mjs) drives the drawing reference this way and checks the ink. It is the automated version of several real-pen steps.

```
cd reference
node run-pen-cdp.mjs          # scales 1 and 2
node run-pen-cdp.mjs 1,1.5,2
```

| Id | Check | Real-pen step |
| --- | --- | --- |
| T1 | Trusted pen events draw a stroke from its first sample | P2 |
| T2 | Higher pressure draws a wider stroke | P7 |
| T3 | Barrel held: no ink while hovering, ink once pressure arrives | P4, P5 |
| T4 | Pointer capture: a stroke that leaves over the toolbar reaches the canvas edge and continues when it comes back | P9 |
| T5 | With a mouse resting over the canvas, the pen draws | P1 |
| T6 | Barrel held: lifting draws nothing, touching again starts a new stroke | P5 |

Last run, headless Chromium 158: 6/6 at scales 1, 1.5 and 2. Each was also run with a fault put back, and failed:

| Fault | Checks that failed |
| --- | --- |
| No pointer capture | T4 |
| Pen contact from the tip bit only, without the pressure fallback | T3, T6 |
| Ownership locked by a hovering pointer | T5, T6 |

T4 has to look at the canvas edge. Without capture, the moves over the toolbar never arrive, and the app joins the exit point to the re-entry point with a straight line, so there is ink after the return either way. The first version of T4 checked only that, and passed with capture removed.

## OS-level injection

Injection hands pen input to the operating system, which passes it to the browser exactly as it would a tablet's. This tests the browser's handling of real operating-system pen input, which the DevTools Protocol skips. It needs a desktop session with the browser window on screen, so it does not run in an ordinary headless CI job.

### Windows

`CreateSyntheticPointerDevice` and `InjectSyntheticPointerInput` inject `WM_POINTER` pen input, with pressure, tilt, rotation, the barrel button and the eraser. Chrome on Windows reads pen input from `WM_POINTER`, so it should see injected input as a pen. See [Injecting WM\_POINTER input](../pen-input-on-windows/pointer-injection/wm-pointer.md), with samples in C and Zig.

**Tried against Chrome 159** by the Gemini build for [devnotes #61](https://github.com/TheSevenPens/devnotes/issues/61) (details in [Against Chrome](../pen-input-on-windows/pointer-injection/wm-pointer.md#against-chrome)):

* Every call must set **`POINTER_FLAG_PRIMARY`**. Without it, injection reports success and Chrome receives nothing.
* **Positions are measured from the virtual screen's corner**, not the primary monitor's. With a monitor above or left of the primary, subtract `SM_XVIRTUALSCREEN` and `SM_YVIRTUALSCREEN` first, or every stroke lands in the wrong place. The Codex build for [devnotes #73](https://github.com/TheSevenPens/devnotes/issues/73) found its strokes 314 physical pixels too high until it did ([The virtual screen](../pen-input-on-windows/pointer-injection/wm-pointer.md#where-0-0-is-the-virtual-screen)).
* With it, Chrome delivers trusted pen events with pressure (on the 1/1024 grid), tilt, `twist` and coalesced samples. A `twist` of 225° arrived intact, confirming the twist fix through the real Windows path.
* The eraser flags arrived as the tip (`buttons` 1), not as the eraser (`buttons` 32).

Windows' barrel-button circle did not appear for an injected pen either (in an Avalonia window), so injected and real input are not identical.

### macOS

There is an equivalent. A program posts Core Graphics mouse events marked as tablet events:

* a **tablet proximity** event (`kCGEventTabletProximity`) when the pen comes into range, whose pointer type says **pen** or **eraser**;
* mouse events whose subtype is **tablet point** (`kCGMouseEventSubtype` set to `kCGEventMouseSubtypeTabletPoint`), carrying pressure, tilt, rotation and buttons in the tablet fields (`kCGTabletEventPointPressure` and the others);
* all posted with `CGEventPost` to `kCGHIDEventTap`.

This is how [OpenTabletDriver](https://github.com/OpenTabletDriver/OpenTabletDriver) produces pen input on macOS ([MacOSVirtualMouse.cs](https://github.com/OpenTabletDriver/OpenTabletDriver/blob/0.6.x/OpenTabletDriver.Desktop/Interop/Input/MacOSVirtualMouse.cs)), and apps that support pressure-sensitive tablets accept it. Chrome on macOS builds pen events from tablet-point events, taking pressure, tilt, rotation and barrel pressure from them ([web_input_event_builders_mac.mm](https://chromium.googlesource.com/chromium/src.git/+/HEAD/components/input/web_input_event_builders_mac.mm)).

The posting program needs the Accessibility permission. Not yet tried against Chrome, and whether Chrome on macOS reports the eraser (`buttons` 32) from the proximity event has not been checked.
