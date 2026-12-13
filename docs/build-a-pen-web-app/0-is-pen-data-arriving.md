---
description: Layer 0. Before drawing anything, confirm the browser is delivering pen data, with a page that only shows readouts and a log.
---

# Layer 0: Is pen data arriving?

**Code:** [reference-readout/index.html](reference-readout/index.html)

Before building a surface, a canvas or a brush, confirm that the browser is delivering pen data at all, and what that data looks like on this machine. Even the drawing reference in this guide is not a minimal test: it renders strokes, replays recordings and applies a pressure curve, so when nothing appears on its canvas, the cause could be in any of those. A page that draws nothing and only reports can fail in only one way.

This page also answers questions every later layer depends on: is the pen reported as a pen, does pressure vary, is hover reported, does the pen report tilt, rotation, a barrel button or an eraser, and how often do samples arrive.

## The reference readout page

[reference-readout/index.html](reference-readout/index.html) is one HTML file with no canvas, no modules and no dependencies. **Open it straight from disk** (double-click it); unlike the drawing reference, it needs no web server.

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
| Touch the surface and draw | buttons **1** (tip), pressure above 0 | Pressure stays at exactly **0.5** while touching: mouse input, not pen input |
| Press lightly, then harder | "Pressure varies", with many distinct values | Only two values: the pen's pressure is not reaching the browser |
| Tilt the pen | tiltX and tiltY change | No change: the pen or driver may not report tilt. Some pens do not |
| Press the barrel button while hovering | Nothing at all (buttons stay **0**), or buttons **2**, or even buttons **1**, with pressure **0** | All are normal: it depends on what the driver maps the button to. With Wacom's driver a button set to click or double-click reports **1**, the tip's bit, in the air ([What a real pen does](what-a-real-pen-does.md#wacom-ptk-470-with-wacoms-driver)). A Wacom tablet with OpenTabletDriver in Chrome on Windows sends nothing, and Windows draws a small ring under the pen instead ([What a real pen does](what-a-real-pen-does.md)). Other setups send the `pointerdown`, which is why a drawing app must not start a stroke on `pointerdown` alone ([Contact](6-live-input.md#contact-is-not-pointerdown-and-pointerup)) |
| Hold the barrel button and touch | Pressure above 0. Buttons may be **2** without the tip bit | That is the case measured with a Wacom tablet in Chromium, with OpenTabletDriver here, and in WebTabletTester's notes. Note what your pen reports |
| Touch first, then press the barrel button | Buttons may stay **1** | With a Wacom tablet and OpenTabletDriver in Chrome on Windows the press is not reported at all while the tip is down |
| Turn the pen over and use the eraser | buttons **32** | No eraser on this pen, or the driver maps it differently |
| Rotate the pen around its axis, if it reports rotation | `twist` changes | On Windows, Chromium before 157 reports 0 to 179 twice per turn ([twist bug](6-live-input.md#known-chromium-bug-twist-on-windows-before-157)); the page warns about it |
| Draw quickly | "most coalesced in one move" above 0 | 0: the browser is not grouping samples, or the app would see every sample as a separate event. Either way, note it |

For what one real pen, driver and browser actually send, and what is normal, see [What a real pen does](what-a-real-pen-does.md).

Two readouts are easy to misread:

* **Samples received per second** is the browser's delivery rate. It depends on the browser, on how busy the page is, and on coalescing, as well as on the tablet. It is not the tablet's report rate.
* **Fractional positions** come from display scaling, not from extra pen precision. See [What the fractions are](3-display.md#what-the-fractions-are-and-are-not).

When the pen is reported as a pen, pressure varies, and contact and hover both show up, go on to [Layer 1](1-surface.md). Keep the report: it tells you what this pen and machine actually deliver.

## Checks

`index.html?selftest` dispatches script-made pen and mouse events and checks the readouts. As everywhere in this guide, script-made events test the page, not the pen; the table above is the real test.

| Id | Check |
| --- | --- |
| Z1 | Pointer events reach the readout and the log |
| Z2 | A pen is recognized, with varying pressure, hover and contact counted |
| Z3 | Tilt, twist and the barrel button are reported |
| Z4 | Fractional positions are labelled as display scaling |
| Z5 | Mouse-only input is reported as "no pen events" |
| Z6 | The page's own pen marker: a ring on hover, a dot on touch, red for the eraser, gone on leave |

All six pass in headless Chromium, with the page opened from `file://`.
