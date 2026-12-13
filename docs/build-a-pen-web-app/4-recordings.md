---
description: Layer 4. Pen data from files. The recording format, the quirks of real tablets worth recording, and synthetic strokes for tests.
---

# Layer 4: Recorded strokes

**Code:** [reference/src/recording.js](reference/src/recording.js) · **Recordings:** [reference/strokes/](reference/strokes/)

The brush engine is built and tested against recorded pen data, not live input. A recording is the same every time, needs no person, runs in a headless browser, and can keep the strange things real tablets do so that they are tested on every run.

## The format

CSV, one sample per row. Lines starting with `#` are comments. A comment of the form `# Key: value` is metadata. An example:

```
# Recorded 2026-12-12T23:10:00Z in Mozilla/5.0 ...
# devicePixelRatio: 1.5
# MaxPressure: 1
x,y,pressure,timeUs,tiltX,tiltY,twist,buttons,phase,pointerType
619,350,0.0234375,0,0,0,0,1,d,pen
620,350,0.04296875,8000.000000953674,3,-2,0,1,m,pen
```

| Column | Meaning |
| --- | --- |
| `x`, `y` | Document pixels, written at full precision. Never rounded. |
| `pressure` | Raw value; divide by `MaxPressure` (default 1) |
| `timeUs` | Microseconds since the first sample, with any fraction kept |
| `tiltX`, `tiltY`, `twist` | Degrees, as in Pointer Events |
| `buttons` | The `buttons` bitmask. 32 is the eraser end. |
| `phase` | `d` down, `m` move, `u` up, `h` hover |
| `pointerType` | `pen`, `mouse` or `touch`. Optional. |

Only `x`, `y`, `pressure` and `timeUs` are required. Without `phase`, the first row is the pen going down and the last is the pen lifting.

The first four columns match [WinPenKit](https://github.com/TheSevenPens/WinPenKit)'s recordings (`desktopX,desktopY,pressure,timeUs` with a `MaxPressure` line), so WinPenKit's hardware recordings load unchanged. Their positions are in desktop pixels; the loader moves them so the stroke starts near the document's origin.

**Write every number with full precision.** A recorder that rounds its output makes every input look quantized. JavaScript's default number-to-string conversion round-trips exactly; check R1 confirms it.

## What the reference ships

| File | Source | Isolates |
| --- | --- | --- |
| `reference-curve.csv` | WinPenKit, synthetic | A slow, gentle curve with no noise. Any faceting in the output came from your code. |
| `wmpointer-hardware-stroke.csv` | WinPenKit, drawn by hand on a Wacom DTH246 through WM\_POINTER | 2070 real samples at about 180 Hz, pressure up to 0.29 |
| `slow-second-point.csv` | Synthetic | A 30 ms gap after pen-down, then 5 ms gaps |
| `low-pressure-noise.csv` | Synthetic | Pressure around 0.03, jittering by ±0.025 |

The two synthetic quirk strokes stand in for real recordings. Replace them with real ones that show the effect, and keep the synthetic ones as well: they isolate one property each.

## Quirks worth recording

Collect strokes that show each of these, from as many tablets as possible. Each becomes a regression test.

* **The slow second point.** After the first sample at pen-down, the second sample takes noticeably longer to arrive than the gaps after it. Tablets send data this way, and operating systems and browsers can add to it while they decide whether a touch is a tap, a pan or a press-and-hold. An engine that uses time (velocity-based width, time-based smoothing, interpolation by timestamp) draws a blob, a gap or a hook at the start of the stroke. The WinPenKit WM\_POINTER recording above does not show it (its first gap is 5.0 ms against a median of 5.0 ms), so this needs a recording from a device and path that does.
* **Noise near the initial activation force.** At very light pressure, just above the force the pen needs to register at all, pressure readings jump around. Strokes come out bumpy and beaded. The [drawing tablet notes](https://docs.sevenpens.com/drawtab/) cover why.
* **Pressure at pen-down and pen-up.** Some paths report 0 on the first or last sample, or report the lift with the previous sample's pressure.
* **Stroke-end tails.** Positions that hook or drift as the pen lifts.
* **Hover between strokes**, for the brush outline.
* **The eraser end** (`buttons` includes 32).
* **Strokes across a display-scale change**, recorded at more than one `devicePixelRatio`.

## Making recordings

Layer 6 records every live stroke in this format; the reference's "Save last stroke" button downloads it. Recording comes with the live pen, at the end. Until then, use the shipped recordings and synthetic strokes.

## Synthetic strokes

`synthetic` in [recording.js](reference/src/recording.js) generates strokes that isolate one property: a straight line at any angle with even spacing, a pressure ramp from 0 to 1 and back, the slow second point, and low-pressure noise from a fixed seed. Synthetic strokes are what make exact checks possible: B1 and B2 need a stroke whose ideal output is known.

## Checks

| Id | Check | Catches |
| --- | --- | --- |
| R1 | A stroke saved and loaded again is identical in every field: position, pressure, fractional time, tilt, twist, buttons, phase and pointer type, using values that would expose rounding or defaults | Rounding on write (the first version rounded `timeUs` and R1 did not notice, because it checked only four fields); columns lost |
| R2 | A WinPenKit hardware recording loads, with pressure normalized to 0..1 | Format drift; `MaxPressure` ignored |
