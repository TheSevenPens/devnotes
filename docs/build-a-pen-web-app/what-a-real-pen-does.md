---
description: What pointer events a real pen actually sends, measured, so you know what to expect before deciding something is broken.
---

# What a real pen does

The Pointer Events specification says what a browser *may* send. A real pen, driver and operating system send a narrower and stranger set. This page records what was measured, so that someone testing an app knows what to expect, and does not chase behaviour that is normal.

Add to it whenever a new pen, driver, browser or operating system is tested. Each entry says what was used.

## Wacom PTH-660 with OpenTabletDriver, Chrome on Windows

Measured by hand on 12 December 2026, using the [readout page](0-is-pen-data-arriving.md), the [drawing reference](reference/index.html) and [WebTabletTesterBasic](https://github.com/TheSevenPens/WebTabletTesterBasic):

* **Tablet:** Wacom PTH-660 (Intuos Pro medium), with a pen that has two barrel buttons and an eraser end.
* **Driver:** [OpenTabletDriver](https://opentabletdriver.net/), **not Wacom's driver**, with its Windows Ink plugin. Both barrel buttons are set to the default action, so what they do is left to Windows and the app.
* **Browser:** Chrome on Windows.

Everything below is what this setup does. With Wacom's own driver the buttons may behave differently; that has not been measured yet.

### Buttons

| What the pen is doing | `buttons` | Notes |
| --- | --- | --- |
| Hovering | **0** | |
| Hovering, pressing either barrel button | **0** | The page is told **nothing**: no change in `buttons`, no `pointerdown`. Windows treats the press itself and shows a ring (below) |
| Tip touching | **1** | |
| Barrel button held while hovering, then the tip touches | **2** | Not 3: the tip bit is missing, but pressure is above 0. This is why contact must be decided by pressure for pens ([Contact](6-live-input.md#contact-is-not-pointerdown-and-pointerup)) |
| Tip touching first, then a barrel button pressed | **1** | The barrel press is **not reported** while the tip is down. The stroke carries on uninterrupted |
| Either barrel button | **2** | The two buttons give the same value, so a page cannot tell them apart. Both are on OpenTabletDriver's default action here |
| Eraser end touching | **32** | Pressure varies, so this eraser is pressure-sensitive. Pressing the barrel buttons while erasing does not interrupt the stroke |

What follows for an app:

* **Do not build features on the barrel button.** With this setup a page sees it only when it was held before the tip touched, and cannot tell which of the two buttons it was. A barrel press while hovering, or during a stroke, never reaches the page.
* **Do not start or end a stroke on `pointerdown` and `pointerup`.** Contact with the barrel held arrives as `buttons` 2. An app that requires the tip bit draws nothing in that case; this was a real bug in WebTabletTesterBasic.
* **Over the canvas, neither barrel button opened a context menu**, in the drawing reference or in WebTabletTesterBasic. Both suppress `contextmenu` on the canvas.
* **Other setups differ.** The specification allows a barrel press in mid-air to send `pointerdown` with pressure 0, and some pens and drivers do. Handle both: deciding contact per sample does.

### The cursor

* **While hovering**, the page's own CSS cursor is shown: a crosshair in the drawing reference (`cursor: crosshair`), the normal arrow in a page that sets none.
* **While the tip touches**, Windows hides the cursor completely, and shows it again when the pen lifts. The page cannot change that. A page that wants to show where the pen is must draw its own marker; the readout page does ([its pen marker](0-is-pen-data-arriving.md#the-page-draws-its-own-pen-marker)), and in a drawing app the stroke itself does.

### The ring when a barrel button is pressed

Pressing either barrel button while hovering makes Windows draw a small ring under the pen, beneath the page's cursor. It appears in every page and app; it is not drawn by the browser or the page.

It is Windows' barrel-button feedback ([The circle that appears when a pen button is pressed](../pen-input-on-windows/windows-pen-behaviors/disable-press-and-hold-right-click/README.md#the-circle-that-appears-when-a-pen-button-is-pressed)). A native app can turn it off for its own window. **A web page cannot**: the switch belongs to the window, which is the browser's. Nobody wants it in a drawing app, but it is outside the page's control. Whether a Windows setting or a driver setting removes it has not been checked.

### What still works

With all of the above, these behave correctly in the drawing reference and (after its fix) in WebTabletTesterBasic, with this setup:

* Hovering with a barrel button held draws nothing.
* Touching down with either barrel button held draws.
* Pressing a barrel button during a stroke does not interrupt it.
* The eraser end is detected and its pressure varies.
