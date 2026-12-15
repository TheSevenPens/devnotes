---
description: What pointer events a real pen actually sends, measured, so you know what to expect before deciding something is broken.
---

# What a real pen does

The Pointer Events specification says what a browser *may* send. A real pen, driver and operating system send a narrower and stranger set. This page records what was measured, so that someone testing an app knows what to expect, and does not chase behaviour that is normal.

Add to it whenever a new pen, driver, browser or operating system is tested. Each entry says what was used.

## In short

The barrel buttons are where setups differ most, because **the driver decides what a barrel button is**. The page only sees what the driver turned it into.

| Barrel button set to | Seen while hovering | Contact with it held | Windows ring |
| --- | --- | --- | --- |
| OpenTabletDriver, default action | nothing (`buttons` 0) | `buttons` 2, pressure above 0 | yes |
| Wacom driver, **right-click** (the lower button's default) | `buttons` 2 | draws | yes |
| Wacom driver, **double-click** (the upper button's default) | `buttons` **1**, pressure **1** | draws | no |
| Wacom driver, **click** | `buttons` **1**, pressure **1**, and apps **draw in the air** | draws | no |

A Huion pen button set to **Right click**, with Windows Ink on, is worse: Chromium drops it, and the page sees **no event at all**. With Ink off the right press arrives normally. (Reported from a trace in Moko's code, October 2026, not measured here; [How Moko handles pen input](../misc/moko-pen-input.md#the-pen-side-button-under-windows-ink).)

A button set to click or double-click arrives as the tip's bit (1) with full pressure (1) while the pen is in the air, so a page cannot tell it from the tip. The drawing reference, Kleki and Magma all treat that as contact and draw while hovering. See [the Wacom driver section](#wacom-ptk-470-with-wacoms-driver).

## Wacom PTH-660 with OpenTabletDriver, Chrome on Windows

Measured by hand on 12 December 2026, using the [readout page](0-is-pen-data-arriving.md), the [drawing reference](reference/index.html) and [WebTabletTesterBasic](https://github.com/TheSevenPens/WebTabletTesterBasic):

* **Tablet:** Wacom PTH-660 (Intuos Pro medium), with a pen that has two barrel buttons and an eraser end.
* **Driver:** [OpenTabletDriver](https://opentabletdriver.net/), **not Wacom's driver**, with its Windows Ink plugin. Both barrel buttons are set to the default action, so what they do is left to Windows and the app.
* **Browser:** Chrome on Windows.

Everything below is what this setup does. Wacom's own driver behaves differently; see [the next section](#wacom-ptk-470-with-wacoms-driver).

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

* **Do not build features on the barrel button.** With this setup a page sees it only when it was held before the tip touched, and cannot tell which of the two buttons it was. A barrel press while hovering, or during a stroke, never reaches the page. With Wacom's driver the button becomes whatever it is mapped to, including a left click ([below](#wacom-ptk-470-with-wacoms-driver)), so an app cannot rely on what it sends either.
* **Do not start or end a stroke on `pointerdown` and `pointerup`.** Contact with the barrel held arrives as `buttons` 2. An app that requires the tip bit draws nothing in that case; this was a real bug in WebTabletTesterBasic.
* **Over the canvas, neither barrel button opened a context menu**, in the drawing reference or in WebTabletTesterBasic. Both suppress `contextmenu` on the canvas.
* **Other setups differ.** The specification allows a barrel press in mid-air to send `pointerdown` with pressure 0, and some pens and drivers do. Handle both: deciding contact per sample does.

### The cursor

* **While hovering**, the page's own CSS cursor is shown: a crosshair in the drawing reference (`cursor: crosshair`), the normal arrow in a page that sets none.
* **While the tip touches**, Windows hides the cursor completely, and shows it again when the pen lifts. The page cannot change that. A page that wants to show where the pen is must draw its own marker; the readout page does ([its pen marker](0-is-pen-data-arriving.md#the-page-draws-its-own-pen-marker)), and in a drawing app the stroke itself does.

### The ring when a barrel button is pressed

Pressing either barrel button while hovering makes Windows draw a small ring under the pen, beneath the page's cursor. It appears in every page and app; it is not drawn by the browser or the page.

It is Windows' barrel-button feedback ([The circle that appears when a pen button is pressed](../pen-input-on-windows/windows-pen-behaviors/disable-press-and-hold-right-click/README.md#the-circle-that-appears-when-a-pen-button-is-pressed)). A native app can turn it off for its own window. **A web page cannot**: the switch belongs to the window, which is the browser's. Nobody wants it in a drawing app, but it is outside the page's control. With Wacom's driver the ring appeared only when the button was mapped to right-click, not to click or double-click ([below](#the-ring-depends-on-the-mapping)). Why Windows draws it, and whether it can be turned off another way, is still to be investigated.

### What still works

With all of the above, these behave correctly in the drawing reference and (after its fix) in WebTabletTesterBasic, with this setup:

* Hovering with a barrel button held draws nothing.
* Touching down with either barrel button held draws.
* Pressing a barrel button during a stroke does not interrupt it.
* The eraser end is detected and its pressure varies.

## Wacom PTK-470 with Wacom's driver

Measured by hand on 12 December 2026 on a second machine, with the [readout page](0-is-pen-data-arriving.md), the [drawing reference](reference/index.html), [Kleki](https://kleki.com) and Magma:

* **Tablet:** Wacom PTK-470 (Intuos Pro, 2025, small), with a **Pro Pen 2**.
* **Driver:** Wacom's own driver, Windows.
* **Barrel buttons by default:** lower button **right-click**, upper button **double-click**. One test changed the lower button to **click**.

### Buttons

| What the pen is doing | `buttons` | Notes |
| --- | --- | --- |
| Hovering | **0** | |
| Tip touching | **1** | |
| Hovering, pressing the lower button (right-click) | **2** | Reported while hovering, unlike OpenTabletDriver |
| Hovering, pressing the upper button (double-click) | **1** | The tip's bit, with the pen in the air, and pressure **1** |
| Lower button held while hovering, then the tip touches | draws | |
| Upper button held while hovering, then the tip touches | draws | |
| Hovering, pressing the lower button set to **click** | **1** | Pressure **1**. The drawing reference **draws while the pen is in the air** |

Not measured on this setup: pressing a barrel button during a stroke, and the eraser.

### Drawing in the air

With a barrel button mapped to click, the driver sends a left click while the pen hovers, and the browser reports `buttons` 1, the same bit as the tip. And the pressure goes straight to **1**, full pressure, while the pen is in the air (seen on the readout page and in WebTabletTesterBasic). So the page cannot tell it from the tip pressed hard on the surface, and requiring pressure does not help.

It is not just the reference. **Kleki and Magma also draw in the air**, with the button set to click and with it set to double-click. So it is how pen web apps generally behave with this mapping, and it is the driver doing what it was told: the button is a click.

An app cannot prevent it. It can tell its users: a barrel button set to click or double-click draws when pressed in the air. See [Layer 6](6-live-input.md#a-barrel-button-mapped-to-click-draws-in-the-air).

### The ring depends on the mapping

With Wacom's driver, in Kleki and Magma:

* lower button set to **right-click**: the Windows ring appears;
* set to **click** or **double-click**: no ring.

So the ring comes with a right-click from the pen, not with the barrel button as such. OpenTabletDriver's default action produced the ring too, which fits if it also reaches Windows as a right-click; that has not been checked. Why Windows draws the ring, and whether it can be turned off in some other way, is still to be investigated.

## Pressure levels, Windows and macOS

Measured on 12 December 2026 with [How many pressure levels arrive?](reference-pressure/index.html), sweeping the pressure slowly until the count stopped growing.

| System | Driver | Browser | Smallest step | Levels a page can get |
| --- | --- | --- | --- | --- |
| Windows (Wacom PTH-660) | OpenTabletDriver, Windows Ink plugin | Chrome | 1/1024 | 1025 |
| Windows (Wacom PTK-470, Pro Pen 2) | Wacom | Chrome | 1/1024 | 1025 |
| macOS | Wacom | Chrome | **1/255** | **256** |
| macOS | Wacom | Safari | none: reported as a **mouse**, pressure 0.5 | **1** |
| macOS | Wacom | Firefox | **1/255** | **256** |

Kleki in Safari also got only 0.5, so Safari's result is not specific to this page. See [Pressure levels](6-live-input.md#pressure-levels).

## Windows built-in pen support, Chrome

Measured by hand on 12 December 2026, with Windows' own pen support (no Wacom driver and no OpenTabletDriver), in Chrome 159.0.8154.58 (64-bit) on Windows, while trying the app Gemini built for [devnotes #61](https://github.com/TheSevenPens/devnotes/issues/61). The tablet was a Wacom; rotation was tried with a **Wacom Art Pen**.

* **A still pen sends nothing.** Pressing down and holding still, or changing only the pressure, produced no events; they resumed only when the pen moved. A native app gets reports the whole time. See [A still pen sends nothing](6-live-input.md#a-still-pen-sends-nothing).
* **Hover is reported**, so an app can show the pen is hovering, not touching.
* **Pressure, tilt direction and tilt amount** all worked in the app's brushes.
* **Barrel rotation with the Art Pen turned smoothly through a full turn**, with no jump at 180°. This is the real-pen confirmation that the twist bug is fixed in current Chrome ([the twist bug](6-live-input.md#known-chromium-bug-twist-on-windows-before-157)).

