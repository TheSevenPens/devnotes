---
description: >-
  Live pen input for the Windows track - WinPenKit sessions in an Avalonia app,
  choosing between Wintab and Avalonia's pointer events, draining once per
  frame, converting desktop pixels to document coor
---

# Live input

> **Replaces** [Layer 0: Is pen data arriving?](../build-a-pen-web-app/0-is-pen-data-arriving.md) and [Layer 6: Live pen input](../build-a-pen-web-app/6-live-input.md). **Read first:** [Pen input on Windows](../pen-input-on-windows/), stages 1 to 6, and WinPenKit's [how to use](https://github.com/TheSevenPens/WinPenKit/blob/main/Docs/HOW_TO_USE.md). Layer 6 is still worth reading for its reasons: contact decided per sample, other pointers ignored, cancelled strokes discarded. Only the mechanism changes.

In the browser, Pointer Events are the one way pen data arrives. On Windows there are several ([Pen input on Windows, stage 1](../pen-input-on-windows/pipeline/1-source.md)), and they differ in what they carry. **WinPenKit** puts them behind one interface, `IPenSession`, which delivers `PenPoint` records: position in desktop device pixels (as `double`, with the fraction), raw pressure, tilt, twist, buttons, the cursor type (pen or eraser) and a timestamp. This track uses it as given, as the web track uses the browser.

## Which input API

In an Avalonia app, `AvaloniaPenApis.GetAvailable()` lists what can be offered:

| API                                               | What it is                                                                 | Carries                                                                                                                                       | Gaps                                                                            |
| ------------------------------------------------- | -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| **Wintab (high-res)**, `InputApi.WintabDigitizer` | The tablet driver's own interface, in tablet units, on a background thread | Sub-pixel positions, the driver's full pressure range, tilt, twist where the pen has it, **three barrel buttons**, a millisecond device clock | Needs a Wintab driver (Wacom's, and many others); **ignores pointer injection** |
| **Wintab**, `InputApi.WintabSystem`               | The same, mapped to screen pixels by the driver                            | As above, positions whole pixels                                                                                                              | Coarser positions                                                               |
| **Avalonia Pointer**, `InputApi.AvaloniaPointer`  | Avalonia's own pointer events, read by `AvaloniaPointerSession`            | Sub-pixel positions (Avalonia 11.3 and later), pressure as 0 to 1024, tilt, **one** barrel flag, the eraser                                   | Works with Windows Ink drivers and injected input; one barrel button only       |

`WM_POINTER` (Windows' raw pointer messages) is not offered: Avalonia consumes pointer messages before an app can see them, so WinPenKit leaves it out for Avalonia.

**The default: Wintab (high-res) when a Wintab driver is present, otherwise Avalonia Pointer.** Wintab carries the most, and painting apps on Windows have used it for decades. Offer the choice in a setting (WinPenKit labels each API for a list: `InputApiExtensions.Label`), remember it, and switch at once when it changes: `Stop()`, `Dispose()`, create the new session, `Start()`. No restart.

**One stroke, one source.** Never run two sessions at once and merge them: the same pen would arrive twice, with different clocks.

## Starting a session

**Who owns a contact.** Read this before the code, because the code follows from it. The pen session receives points over the **whole window**, not only the canvas. Each contact (from touch-down to release or cancel) gets an **owner** when it starts, and keeps it to the end:

* A contact that **starts over the canvas** is a stroke. Every point of it goes to the stroke, even over a dock, until it lifts or is cancelled.
* A contact that **starts over a dock** belongs to the dock's controls. It never becomes a stroke, even if it slides onto the canvas.
* A contact that **closes a panel or menu** (a tap outside it, to dismiss it) is used up by the dismissing. None of its points reach the canvas.

Test the four cases separately: dock to canvas, canvas to dock, a dismissing tap, and a still, held tool (below, under Cancelling).

```csharp
var api = AvaloniaPenApis.GetAvailable().Contains(InputApi.WintabDigitizer)
    ? InputApi.WintabDigitizer : InputApi.AvaloniaPointer;
IPenSession session = api == InputApi.AvaloniaPointer
    ? new AvaloniaPointerSession(window)       // the window, not the canvas: see "Who owns a contact"
    : PenSessionFactory.Create(api);
string? error = session.Start(hwnd);        // the main window's handle
Activated += (_, _) => session.OnActivated();
```

* **`OnActivated` on every activation.** Without it, Wintab loses the first stroke after the person comes back from another app: the driver has moved the app's context down its list. It does nothing on the pointer session, so call it always.
* **Where the pen must be.** Both kinds of session receive over the window: the Avalonia Pointer session by being given the window (an earlier version of this page gave it the canvas, which loses every contact that starts over a dock), and Wintab because `Start(hwnd)` scopes it to the window. **Never scope either to the canvas.** A stroke that starts on the canvas must keep going when the pen strays over a dock, as pointer capture does on the web; a session or capture region the size of the canvas cuts the stroke off at its edge with no "up". Filter only the **start** of a contact by the canvas's bounds, as "Who owns a contact" says.
* **Display changes.** When a monitor is added or removed, or a scale changes, call `session.RefreshMapping()` (it re-reads Wintab's screen rectangle; the other sessions ignore it).
* **An error is a message, not a crash.** If `Start` returns an error (no driver, the context could not be opened), fall back to Avalonia Pointer and say so in the status bar.

## First: is pen data arriving?

Stage 1 starts here, as the web track starts with Layer 0. Before drawing anything, show what arrives: for the latest point, the API, desktop X and Y with their fractions, the canvas position, raw pressure and `MaxPressure`, tilt (both forms), twist, buttons as decoded by `PenButtonTracker` (below), the cursor type, and points per second. When something is wrong later, this readout is where to look first. WinPenKit's TestConsole and Mapping Wizard check the driver itself, outside the app.

## Draining, once per frame

The Wintab sessions collect points on a background thread. **Drain them on the UI thread once per frame** ([Frames and speed](3-frames-and-speed.md)), with the allocation-free overload, and process them in order:

```csharp
Span<PenPoint> buf = stackalloc PenPoint[256];
int n;
while ((n = session.DrainPoints(buf)) > 0)
    for (int i = 0; i < n; i++) Handle(buf[i]);
```

Every point is used. Do not keep only the latest one per frame: the points between frames are the stroke's shape ([Layer 6](../build-a-pen-web-app/6-live-input.md) explains why, for coalesced events).

**The minimum contract with WinPenKit**, all in one place:

* **Lifetime:** create the session, `Start(hwnd)`, drain every frame until a drain returns 0, `Stop()` and `Dispose()` when the window closes or the API is switched.
* **Units:** `DesktopX` and `DesktopY` are desktop device pixels, with a fraction. `Pressure` runs from 0 to the session's `MaxPressure` (read it from the session, never assume 1024 or 8192). `TimestampMicroseconds` is microseconds from an unstated origin (below).
* **Buttons:** feed **every** point to `PenButtonTracker`, the release included, and `Reset()` it whenever the contact is interrupted (cancel, deactivation, API switch).
* **What the backend can't supply:** show it in the readouts as "not reported", never as 0. The Avalonia Pointer session has one barrel button, no proximity and a pressure range of 1,024.

## From desktop pixels to the document

`PenPoint.DesktopX` and `DesktopY` are desktop device pixels with a fraction. The fraction is the point of a hi-res session; lose it and strokes become short straight steps. **Never pass the pen position through an API that takes or returns integers**: Avalonia's `PointToClient(PixelPoint)` and `PointToScreen` return `PixelPoint`, whose members are `int` ([Pen input on Windows, stage 5](../pen-input-on-windows/pipeline/5-desktop-to-canvas.md)). Convert the **canvas origin** through them (it is on a whole pixel), and subtract in `double`:

```csharp
// read at conversion time: the window can move, and the scale can change
PixelPoint w = topLevel.PointToScreen(new Point(0, 0));   // window's client origin, device px
double s = topLevel.RenderScaling;
Point c = canvas.TranslatePoint(new Point(0, 0), topLevel)!.Value; // canvas origin in the window, DIPs
double vx = (pt.DesktopX - w.X) - c.X * s;                // canvas position in device pixels
double vy = (pt.DesktopY - w.Y) - c.Y * s;
var doc = view.ViewToDocument(vx, vy);                     // Pen.Interaction: the view's inverse
```

Then build the core's sample: the document position, pressure as `pt.Pressure / (double)session.MaxPressure`, tilt turned by the view's rotation and mirroring ([The view](../build-a-pen-web-app/painter/1-view.md#tilt-and-rotation-through-the-view)), twist, the eraser flag, and the time from `pt.TimestampMicroseconds`.

**Tilt direction: two conventions.** The stage specs give the tilt direction as an angle **clockwise from pointing right**, on the screen. WinPenKit's `PenPoint.Azimuth` measures from a different zero: it is `atan2(−tan TiltX, tan TiltY)` ([`PenTilt`](https://github.com/TheSevenPens/WinPenKit/blob/main/WinPenKit/PenTilt.cs)), so a pen leaning right reads 270°. Do not show the raw value under the spec's label. Convert, and check four directions and upright:

| Pen leans toward                     | WinPenKit `Azimuth`        | The specs' angle (clockwise from right)          |
| ------------------------------------ | -------------------------- | ------------------------------------------------ |
| Right                                | 270°                       | 0°                                               |
| Down the screen (toward the person)  | 0°                         | 90°                                              |
| Left                                 | 90°                        | 180°                                             |
| Up the screen (away from the person) | 180°                       | 270°                                             |
| Nowhere: upright, within 0.5°        | 0°, meaning "no direction" | No direction: show none, and turn no brush by it |

So the specs' angle is `(Azimuth + 90) mod 360`, except when the pen is upright. Then the view's rotation and mirroring apply, as the view page says. Whether a Wintab driver's own azimuth matches WinPenKit's convention has not been measured against a pen held at a known angle; check it with a real pen when Wintab is first used.

**Time.** `TimestampMicroseconds` has no stated origin: only differences between points of one session mean anything, consecutive points can share a value (a difference of 0 is normal; never divide by it), and a value of 0 everywhere means the backend gave no time. Wintab and Avalonia step in whole milliseconds; WinPenKit's [timestamp measurements](https://github.com/TheSevenPens/WinPenKit/blob/main/Docs/TIMESTAMPS.md) give each backend's resolution. Never compare it with `Stopwatch` or the frame clock. Brush speed (Part 3's dynamics) uses these differences, smoothed over several points.

## Contact, hover, buttons and the eraser

Decide contact **per point**, as on the web: a stroke starts at the first point in contact and ends at the first point out of contact, whatever else is happening.

* **Use `PenButtonTracker`** for the tip, the barrel buttons and the eraser. Feed it every point (`tracker.Update(pt)`), then read `IsTipDown`, `IsBarrelDown(n)` and `IsEraser`. The raw `PenPoint` button properties are obsolete: they apply Wintab's encoding to every point and read false on the pointer session. Call `Reset()` when the session changes.
* **In contact:** the tip is down and pressure is above 0. A point with the tip still reported down but pressure 0 is the release (case I9 on the web: no ink beyond the last point with pressure).
* **Hover:** points out of contact over the canvas move the brush outline. When the pen leaves proximity (`IsInProximity` false on Wintab) or the window, remove the outline (I11).
* **Barrel buttons** are tools or modifiers, held through the interaction model's sources ([Architecture](../build-a-pen-web-app/architecture.md), rule 3): "eyedropper while barrel 1 is held" is a modifier held by the source "barrel 1". Wintab has three; Avalonia Pointer one.
* **The eraser end** (`IsEraser`): the Eraser brush while it touches, as the specs say. On Wintab the eraser is recognised by the cursor number 14, which some tablets number differently; if a tablet's eraser draws ink, say so in the report.

## Cancelling

On the web, `pointercancel` and lost capture cancel a stroke. On Windows, **cancel the stroke in progress** (discard its ink, add nothing to undo, as I6 asks) when:

* the window is deactivated mid-stroke (another window, the Start menu, Alt+Tab);
* the session is stopped or switched;
* no point has arrived for a stroke for longer than a timeout (500 ms is generous) while the last one was in contact: a driver that lost the pen sends no "up". **Except** while a tool that works with the pen held still is active, such as an airbrush that sprays while held: a pen held perfectly still can send no points at all, which looks exactly like a lost release. Exempt that tool from the timeout while the window stays active, and rely on deactivation to cancel. Test a lost release with spray on;
* Clear, New or Close runs during the stroke (I10).

## Windows' own pen behaviours

Windows draws things a painting app does not want, and turns some pen actions into others ([Windows pen behaviors](../pen-input-on-windows/windows-pen-behaviors/)):

* **Press and hold becomes a right-click**, after a ring is drawn; a **circle** appears when a barrel button goes down; a **wave** on pen up. Windows asks each window which of these it wants (`WM_TABLET_QUERYSYSTEMGESTURESTATUS`). Answer it: WinPenKit's `TabletGestures.Default` (0x19) switches all three off, and an Avalonia window answers through `Win32Properties.AddWndProcHookCallback`, as `Scribble.Avalonia` does. The message carries the point, so the answer can differ by place: off over the canvas, and on over the docks if the app relies on press-and-hold for the layer menu. Otherwise give the docks a long press of their own (hold 500 ms without moving opens the menu). The Scribble apps check the answer without a pen (`L0.gesture-query`).
* **The Windows Ink hover cursor** can appear over the canvas ([The Windows Ink hover cursor](../pen-input-on-windows/windows-pen-behaviors/windows-ink-hover-cursor/)). Set the canvas's own cursor, and say in the notes what the person may need to switch off.

## Checks

The web's I1 to I13 apply, with Windows events in place of Pointer Events. Run them three ways, and report each separately:

* **Replayed:** recorded `PenPoint` streams (from WinPenKit's `StrokeRecorder`, or Stroke Corpus converted) fed through the app's own conversion and contact logic. This tests everything but the session.
* **Injected:** synthetic pen input through `InjectSyntheticPointerInput` reaches the Avalonia Pointer session ([Pointer injection](../pen-input-on-windows/pointer-injection/)). It does **not** reach Wintab. A replacement `wintab32.dll` next to the app's `.exe` can feed Wintab packets from a test ([Injecting Wintab input](../pen-input-on-windows/pointer-injection/wintab.md)); that is optional, for a test machine only, and not part of what the agent must build.
* **Real pen:** Wintab, by a person, at the end.

**Selected is not delivered.** Record, for every run of these checks, the selected API and the actual source of the samples. In the second Windows run, ordinary startup on Seven's PC chose Wintab, injection forced Avalonia Pointer, and replay bypassed the session, so nothing showed that the default API delivered a sample, and the pen drew nothing ([devnotes #148](https://github.com/TheSevenPens/devnotes/issues/148#issuecomment-7751585366)).

| Check                                               | What it tests                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | How                                                                                                    |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| I1                                                  | 110 injected pen points arrive as 110 samples at the document positions aimed at, within 0.01 document pixel. Report three positions for each point separately: where the test aimed, where Windows delivered it, and where the app mapped it (see below)                                                                                                                                                                                                                                                                                   | Injected                                                                                               |
| I2                                                  | Those samples drawn live, and replayed straight into the core, give identical pixels                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Injected and replayed                                                                                  |
| I4                                                  | Touch and a right-button mouse press start no stroke                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Injected                                                                                               |
| I5                                                  | During a pen stroke, touch and mouse produce no samples                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Injected                                                                                               |
| I6, I7                                              | A cancel (deactivation, session switch, timeout) discards the stroke and the next stroke draws                                                                                                                                                                                                                                                                                                                                                                                                                                              | Replayed and injected                                                                                  |
| I8                                                  | With the barrel button held, contact still decides each stroke                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Replayed                                                                                               |
| I9                                                  | No ink beyond the last point with pressure                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Replayed                                                                                               |
| I10, I11, I13                                       | As on the web                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Replayed and injected                                                                                  |
| WI1 (`L2.recording-subpixel`, `L3.conversion-snap`) | Recorded points keep their fractions, and converted points do not land on whole device pixels                                                                                                                                                                                                                                                                                                                                                                                                                                               | Replayed                                                                                               |
| WI2 (`L3.conversion-lossless`)                      | The conversion keeps the stroke's shape: the mean turn angle between segments is the same in and out                                                                                                                                                                                                                                                                                                                                                                                                                                        | Replayed                                                                                               |
| WI3 (`L3.origin-tracks-window`)                     | After the window moves by (37, 23) device pixels, points still land on the same document pixels                                                                                                                                                                                                                                                                                                                                                                                                                                             | Replayed, window moved by the test                                                                     |
| WI4                                                 | A stroke that starts on the canvas and crosses a dock keeps all its points; a touch-down over a dock starts no stroke. **Through to the pixels:** the stroke's ink is rasterized, composited and clipped correctly at every edge, on pages of 1, 63, 64 and 65 px, 301 × 205, 1001 × 777 and 4000 × 3000, with dab centers wholly outside the last partial tile, for every brush at its smallest, default and largest size, in transformed views. Include the second Windows run's crash: a 32 px dab at (4023, 1500) on a 4000 × 3000 page | Replayed, and drawn                                                                                    |
| WI5                                                 | Switching API mid-session (Wintab ↔ Avalonia Pointer) leaves no stroke open, and **the next stroke arrives through the newly selected live session** and draws                                                                                                                                                                                                                                                                                                                                                                              | Replayed and injected, with the session switched by the test                                           |
| WI7                                                 | The ordinary app, started with no flags, draws on **the API its settings choose**. The app shows the selected API and the actual source of the last sample; when the selected API sends nothing, it says so on screen and falls back without losing or doubling the first stroke                                                                                                                                                                                                                                                            | [Basic drawing acceptance](basic-drawing-acceptance.md), plus Seven with a real pen on the default API |
| WI6 (`L0.gesture-query`)                            | The window answers the gesture query as designed, over the canvas and over a dock                                                                                                                                                                                                                                                                                                                                                                                                                                                           | No pen: the test sends the message                                                                     |

**Injection rounds positions.** Windows' pointer injection carries positions in its own units (HIMETRIC, hundredths of a millimetre) and rounds them, so an injected point can arrive hundredths of a pixel from where it was aimed, before the app has done anything. In the first Windows run all 110 points arrived, yet some missed I1's 0.01 pixel at arbitrary targets, while the app's own conversion, tested by replay, was exact to 2 × 10⁻¹³ pixel. So:

* Start I1 with arbitrary targets, and publish what they give: that is the rounding of injection plus the app's error.
* Then find targets that injection can represent exactly (a hover sweep over each axis shows which), label them as calibrated, and check those within 0.01 pixel.
* Lift **in place**: the release point at the last contact position, or the release itself moves the stroke's end.
* Before each injected stroke, check that the window under the target point is the app's (`WindowFromPoint`) and that the canvas has not moved.

I3 (`touch-action`) and I12 (a hovering mouse keeping ownership) are browser problems and do not apply. I14 (predicted points) applies only if the app uses predictions; Wintab and Avalonia's pointer events supply none.

## Things that go wrong

* **The pen position through `PointToClient` or `PointToScreen`**, so every point lands on a whole pixel and curves become polygons (WI1, WI2).
* **The canvas origin cached**, wrong once the window moves (WI3).
* **A session given the canvas, or Wintab scoped to it**, so a stroke that leaves the canvas ends without an "up", and a contact that starts over a dock is lost.
* **The raw `Azimuth` shown as the tilt direction**, a quarter-turn away from the specs' angle.
* **A held, still airbrush cancelled** by the lost-release timeout.
* **No `OnActivated`**, so the first stroke after switching back is lost.
* **Only the latest point per frame** kept, so fast strokes lose their curves.
* **Buttons read from `PenPoint.Buttons` directly**, so they work on one backend and silently not on the other.
* **Two sessions at once**, so every point arrives twice.
