---
description: The spec for stage 1 of the agent-build exercise - a pen tester page that shows whether a pen works and what it sends. Every element, what it does, what is left out, and how it is checked.
---

# Stage 1: pen tester

**Folder:** `stage-1/` · **Starts from:** your own `stage-0-done` tag, whose sample format, recordings, replay and frame loop it uses · **Guide:** [Part 1](../README.md), Layers 0 to 6 · **Repository layout:** [Stage specs](README.md)

## What it is for

People with drawing tablets often ask why their pen won't draw, or why pressure or tilt doesn't work, in Krita, Clip Studio Paint or another app. The first thing to tell them is: open this page and see whether you can draw there. It installs nothing, takes ten seconds, and separates "the pen or driver is broken" from "that one app is the problem".

The user is someone with a tablet, often not technical, who was sent a link. They open it, draw, look, and report what they saw. Most use Windows, some macOS.

## The screen

```
┌──────────────────────────────────────────────────────────────────────┐
│ Pen tester     Brush: [Width ▾]   [Clear]                 status line │
├───────────────────────────────────────────────┬──────────────────────┤
│                                               │ READOUTS             │
│                                               │ Pointer type   pen   │
│                                               │ X, Y     412.3 288.7 │
│                                               │ Pressure      0.4521 │
│               Drawing area                    │ Tilt X, Y    12  -30 │
│       (most of the window; draw here)         │ Azimuth, alt  …   …  │
│                                               │ Twist          225°  │
│                                               │ Buttons  1 (tip)     │
│                                               │ Eraser        no     │
│                                               │ Samples/s      178   │
│                                               ├──────────────────────┤
│                                               │ PRESSURE (recent)    │
│                                               │ ╭─╮  ╭──╮            │
│                                               │ ╯ ╰──╯  ╰─           │
└───────────────────────────────────────────────┴──────────────────────┘
```

Colors, fonts, spacing and icons are up to you. The placement and the controls are not.

## Every element

### Top bar

| Element | What it does |
| --- | --- |
| Title | "Pen tester" (or the repository's chosen name) |
| Brush selector | Chooses one of the five brushes below. Default: Width |
| Clear | Empties the drawing area. Clearing in the middle of a stroke ends that stroke without committing it ([Clear, and leaving the canvas](../6-live-input.md#clear-and-leaving-the-canvas)) |
| Status line | One line: "Pen detected", "Mouse: no pressure", "Touch ignored", "No input yet" or "No new samples" (pen still). Says plainly when nothing is arriving |

### Drawing area

Most of the window. Its size must not change while drawing: if the readouts panel can scroll, reserve its scrollbar's space (`scrollbar-gutter: stable`), so a scrollbar appearing does not shrink the canvas. Sharp at any display scale; the pen draws exactly under its tip, with no lag a person notices. A mouse draws at fixed width. Touch does not draw ([Which pointers to accept](../6-live-input.md#which-pointers-to-accept)).

Strokes start and end by contact per sample ([Contact](../6-live-input.md#contact-is-not-pointerdown-and-pointerup)). A tap leaves a mark. A stroke ends at the last contact, with no line beyond it. A barrel button pressed mid-stroke does not interrupt it.

**Brushes**, one at a time:

| Brush | What it does |
| --- | --- |
| Width (default) | Round, width follows pressure |
| Opacity | Round, fixed width, opacity follows pressure. At one steady pressure the stroke is evenly faint along its length, including where it crosses itself |
| Tilt direction | Ellipse whose long axis points the way the pen leans |
| Tilt amount | Ellipse pointing the way the pen leans, longer the further it tips |
| Rotation | Ellipse turned only by barrel rotation (twist); tilt has no effect. When no rotation has arrived, say so (most pens do not report it) |

For the three elliptical brushes, a **larger outline** of the ellipse follows the pen while hovering and drawing, so its response is visible. It is a guide, not ink: it never becomes part of the drawing and must not slow drawing down.

**Eraser end:** strokes made with it are drawn in a distinct color (red). It does not need to erase.

### Readouts panel

Live values, updating while hovering as well as drawing:

| Readout | Shows |
| --- | --- |
| Pointer type | pen, mouse or touch |
| X, Y | Position, with its fractional part ([Layer 0](../0-is-pen-data-arriving.md)) |
| Pressure | 0 to 1, four decimals |
| Tilt X, Y | Degrees |
| Azimuth, altitude | The same tilt the other way it can be expressed, in degrees: azimuth 0° to 360°, measured from pointing right and turning clockwise on screen; altitude 0° (lying flat) to 90° (upright). The browser gives both in radians (`azimuthAngle`, `altitudeAngle`) |
| Twist | Degrees, and whether any non-zero value has arrived |
| Buttons | The number and which bits it means (tip, barrel, eraser) |
| Eraser | Yes or no |
| Samples per second | Delivered samples over the last second; "no new samples" while the pen is still ([A still pen sends nothing](../6-live-input.md#a-still-pen-sends-nothing)) |

Numbers must be honest: do not present a browser value as a hardware property (the guide's [Layer 0](../0-is-pen-data-arriving.md) covers the traps).

### Pressure graph

A small live graph of recent pressure, plotted by **sample**, not by the clock, holding still while no samples arrive. A healthy pen gives a smooth curve; a flat 0.5, coarse steps or jitter show at a glance. This is a diagnostic, and it belongs in this stage. (The painter in stage 2 does not have one.)

## Left out on purpose

Layers, undo, zoom and pan, saving or loading files, color pickers, settings panels, accounts. Keep it a tester.

## Known limitations

* It is a tester, not a drawing app: no layers, undo, zoom, saving or colors.
* The eraser end draws in red; it does not erase.
* Touch does nothing.
* Chrome (Chromium) on Windows and macOS only; other browsers may show different values.

## How it is checked

1. **Automated checks**, written and run by the builder: the guide's Layer 0 to 6 checks that apply, script-made events and trusted DevTools Protocol input, at display scales 1, 1.25, 1.5, 2, 2.25 and 3. For each important check, show it fails when the thing it guards is broken.
2. **The guide's [evaluation checklist](../checklist.md)**, item by item.
3. **Speed:** the [performance log](../performance.md) from Layer 3 on.
4. **The page starts** through the development server and on GitHub Pages, and from disk if it can (E1–E4). Chrome will not load JavaScript modules (`<script type="module">`) from a page opened from disk; a page that uses them cannot start from disk, and that is fine. Say which you chose. See [Before anything else](../0-is-pen-data-arriving.md#before-anything-else-the-page-and-how-it-is-opened).
5. **A real pen:** a person runs the [real-pen acceptance test](../6-live-input.md#real-pen-acceptance-test-required), plus the five brushes, the eraser color and the graph. The stage is not done until this passes.
