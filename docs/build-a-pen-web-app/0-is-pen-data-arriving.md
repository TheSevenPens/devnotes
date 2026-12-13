---
description: Layer 0. Before drawing anything, confirm the browser is delivering pen data, with a page that only shows readouts and a log.
---

# Layer 0: Is pen data arriving?

**Code:** [reference-readout/index.html](reference-readout/index.html)

Before building a surface, a canvas or a brush, confirm that the browser is delivering pen data at all, and what that data looks like on this machine. Even the drawing reference in this guide is not a minimal test: it renders strokes, replays recordings and applies a pressure curve, so when nothing appears on its canvas, the cause could be in any of those. A page that draws nothing and only reports can fail in only one way.

This page also answers questions every later layer depends on: is the pen reported as a pen, does pressure vary, is hover reported, does the pen report tilt, rotation, a barrel button or an eraser, and how often do samples arrive.

## Before anything else: the page and how it is opened

**Write every page with an explicit document skeleton:** the doctype and both the opening and the closing tags of `html`, `head` and `body`, even though HTML lets you leave some of them out. Development tools read the page's source **before** the browser does, and some look for those tags. VS Code's Live Server, for example, inserts its reload script just before the literal `</body>`. In the Codex build for [devnotes #77](https://github.com/TheSevenPens/devnotes/issues/77), a page without `</body>` worked when opened from disk and broke over Live Server 5.7.10: with no `</body>` to find, the server inserted its script inside an inline SVG, twice, the page arrived cut off, and none of the app's scripts ran. The server still answered with status 200.

```html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Pen app</title>
  <link rel="icon" href="data:,">
</head>
<body>
  <main><!-- the app, including any inline SVG --></main>
  <script type="module" src="app.js"></script>
</body>
</html>
```

The `<link rel="icon" href="data:,">` line says the page has no icon. Without it, Chrome asks the server for `/favicon.ico`, gets "not found", and logs an error in the console, which makes a check that the page starts with no errors (E4) fail for a file the app never needed. Give the page a real icon instead if you have one.

**Decide how the page will be opened, and test each way from the start.** From disk (`file://`), from the development server you actually use (with its reload injection on), and from where it will be published (for example GitHub Pages). Pages that use JavaScript modules cannot be opened from disk at all ([Reference apps](reference-apps.md#opening-them)); say so and drop that way. [Verifying](7-verifying.md#the-page-starts-the-way-it-is-opened) has the checks.

## What the browser sends: the basics

Everything on this page, and in the rest of the guide, comes from **pointer events**. The browser sends one to the page each time a mouse, pen or finger does something: `pointerdown`, `pointermove`, `pointerup`, and a few others covered in [Layer 6](6-live-input.md#events-to-handle). Each event carries:

| Property | What it is |
| --- | --- |
| `pointerType` | `"pen"`, `"mouse"` or `"touch"`. A tablet pen that arrives as `"mouse"` has no pressure |
| `clientX`, `clientY` | Position in CSS pixels from the top-left of the window. Often fractional: that comes from display scaling, not from extra pen precision ([Layer 3](3-display.md#what-the-fractions-are-and-are-not)) |
| `pressure` | 0 to 1. A hovering pen reports 0. A mouse reports 0.5 while any button is down |
| `tiltX`, `tiltY` | How far the pen leans, in **degrees**, −90 to 90: to the right for positive `tiltX`, toward the user for positive `tiltY`. 0 and 0 is upright |
| `altitudeAngle`, `azimuthAngle` | The same lean another way, in **radians**. `altitudeAngle` is the angle from the surface: π/2 upright, 0 lying flat. `azimuthAngle` is the direction of the lean around the vertical: 0 toward the right (+X), increasing clockwise, so π/2 toward the bottom of the screen (+Y). Chromium fills both in from `tiltX` and `tiltY` |
| `twist` | Rotation of the pen around its own axis, in degrees, 0 to 359, for pens that report it |
| `buttons` | Which buttons are down, as bits added together (below) |
| `timeStamp` | When the event happened, in milliseconds |

**`buttons`** is a number made by adding these together:

| Bit | Mouse | Pen |
| --- | --- | --- |
| 1 | left | tip touching |
| 2 | right | barrel button |
| 4 | middle | |
| 8 | back | |
| 16 | forward | |
| 32 | | eraser end touching |

So `buttons` 3 is the tip and the barrel button together, and `buttons & 32` is non-zero when the eraser is touching.

**Touching or hovering.** A pen is touching when the tip bit (1) or the eraser bit (32) is set, **or its pressure is above 0**. The pressure part matters: with the barrel button held, a Wacom pen in Chrome touches with `buttons` 2 and no tip bit. For a mouse, only the left button counts. [Layer 6](6-live-input.md#contact-is-not-pointerdown-and-pointerup) explains why `pointerdown` and `pointerup` are not the same thing as touching.

**Coalesced samples.** A pen reports its position more often than the screen refreshes, and the browser sends at most one `pointermove` per refresh. The readings in between are not lost: `event.getCoalescedEvents()` returns all of them, in order, as an array of events. **Samples received per second** counts those readings (one per coalesced event, or one per `pointermove` without them) over the last second. [Layer 6](6-live-input.md#coalesced-events) covers using them.

**Script-made events.** A page can make its own events with `new PointerEvent('pointermove', { pointerType: 'pen', pressure: 0.5, buttons: 1, clientX: 100, clientY: 100, bubbles: true })` and send them with `element.dispatchEvent(...)`. Self-tests do this. Two things differ from a real pen: `setPointerCapture` throws for them (wrap it in `try`/`catch`), and `getCoalescedEvents()` returns an empty list (fall back to the event itself).

## The reference readout page

[reference-readout/index.html](reference-readout/index.html) is one HTML file with no canvas, no modules and no dependencies. **Open it straight from disk** (double-click it); unlike the drawing reference, it needs no web server. Chromium treats a page opened from disk (`file://`) as a secure page, so `getCoalescedEvents` is available there; it is missing only on pages that are not secure, such as `about:blank` or a page loaded from a `data:` URL.

It shows:

* **Latest event:** every pointer event property: type, `pointerType`, `pointerId`, `buttons` decoded into names, `pressure`, `tangentialPressure`, tilt, altitude and azimuth, `twist`, contact size, position, coalesced sample count and timestamp.
* **What has been seen:** a plain-language summary (pen events arriving or not, pressure varying or not, hover, tilt, rotation, barrel, eraser) and the ranges seen so far.
* **Environment:** browser and version, platform, `devicePixelRatio`, touch points, coalesced-event support.
* **Event log:** the last 300 events, newest first.
* **Copy report:** the summary and environment as text, to paste into an issue.

The dashed area has `touch-action: none` and takes pointer capture on `pointerdown`, so the browser delivers pen input to it rather than scrolling.

### The page draws its own pen marker

On Windows the system cursor disappears the moment the pen touches the surface, and comes back when it lifts. That is Windows, not the page. Without something to look at, you cannot tell where the pen is while pressing.

So the page draws a marker at the pen's position: a blue ring while hovering, a filled dot while touching that grows with pressure, red for the eraser, and nothing once the pen leaves the area. Any pen app should do the same; in a drawing app the brush preview and the stroke itself serve that purpose.

## Run it with the pen

Work through these with the real pen. Each row says what the readouts should show and what it means if they do not.

| Do this | Expect | If not |
| --- | --- | --- |
| Hover over the dashed area without touching | `pointerType` **pen**, pressure **0**, buttons **0**; "Hover reported" | `pointerType` **mouse**: the pen is reaching the browser as a mouse, so there will be no pressure. On Windows this commonly means the tablet driver's Windows Ink option is off. No events at all: the pen is not over the page, or the driver is not running |
| Touch the surface and draw | buttons **1** (tip), pressure above 0 | Pressure stays at exactly **0.5** while touching: pressure is not reaching the page. Check `pointerType`. **mouse**: the pen arrives as a mouse (Safari on macOS does this; on Windows, often Windows Ink switched off). **pen**: the browser sees a pen but gets no pressure from it; 0.5 is the value the Pointer Events standard gives any pointer that has no pressure while a button is down |
| Press lightly, then harder | "Pressure varies", with many distinct values | Only two values: the pen's pressure is not reaching the browser |
| Tilt the pen | tiltX and tiltY change | No change: the pen or driver may not report tilt. Some pens do not |
| Press the barrel button while hovering | Nothing at all (buttons stay **0**), or buttons **2**, or even buttons **1** with pressure **1** | All are normal: it depends on what the driver maps the button to. With Wacom's driver a button set to click or double-click reports **1**, the tip's bit, in the air ([What a real pen does](what-a-real-pen-does.md#wacom-ptk-470-with-wacoms-driver)). A Wacom tablet with OpenTabletDriver in Chrome on Windows sends nothing, and Windows draws a small ring under the pen instead ([What a real pen does](what-a-real-pen-does.md)). Other setups send the `pointerdown`, which is why a drawing app must not start a stroke on `pointerdown` alone ([Contact](6-live-input.md#contact-is-not-pointerdown-and-pointerup)) |
| Hold the barrel button and touch | Pressure above 0. Buttons may be **2** without the tip bit | That is the case measured with a Wacom tablet in Chromium, with OpenTabletDriver here, and in WebTabletTester's notes. Note what your pen reports |
| Touch first, then press the barrel button | Buttons may stay **1** | With a Wacom tablet and OpenTabletDriver in Chrome on Windows the press is not reported at all while the tip is down |
| Turn the pen over and use the eraser | buttons **32** | No eraser on this pen, or the driver maps it differently |
| Rotate the pen around its axis, if it reports rotation | `twist` changes | On Windows, Chromium before 157 reports 0 to 179 twice per turn ([twist bug](6-live-input.md#known-chromium-bug-twist-on-windows-before-157)); the page warns about it |
| Draw quickly | "most coalesced in one move" above 0 | 0: the browser is not grouping samples, or the app would see every sample as a separate event. Either way, note it |

For what one real pen, driver and browser actually send, and what is normal, see [What a real pen does](what-a-real-pen-does.md).

Two readouts are easy to misread:

* **Samples received per second** is the browser's delivery rate. It depends on the browser, on how busy the page is, and on coalescing, as well as on the tablet. It is not the tablet's report rate. It drops to zero while the pen holds still, even if it is touching, because a still pen sends no events ([A still pen sends nothing](6-live-input.md#a-still-pen-sends-nothing)); say "no new samples" then, rather than showing a stale rate.
* **Fractional positions** come from display scaling, not from extra pen precision. See [What the fractions are](3-display.md#what-the-fractions-are-and-are-not).

When the pen is reported as a pen, pressure varies, and contact and hover both show up, go on to [Layer 1](1-surface.md). Keep the report: it tells you what this pen and machine actually deliver.

## Checks

`index.html?selftest` dispatches script-made pen and mouse events and checks the readouts. As described [above](#what-the-browser-sends-the-basics), its `setPointerCapture` call is wrapped in `try`/`catch`, because capture throws for script-made events. As everywhere in this guide, script-made events test the page, not the pen; the table above is the real test.

| Id | Check |
| --- | --- |
| Z1 | Pointer events reach the readout and the log |
| Z2 | A pen is recognized, with varying pressure, hover and contact counted |
| Z3 | Tilt, twist and the barrel button are reported |
| Z4 | Fractional positions are labelled as display scaling |
| Z5 | Mouse-only input is reported as "no pen events" |
| Z6 | The page's own pen marker: a ring on hover, a dot on touch, red for the eraser, gone on leave |

All six pass in headless Chromium, with the page opened from `file://`.
