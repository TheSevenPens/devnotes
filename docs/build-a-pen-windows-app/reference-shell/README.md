---
description: >-
  The Avalonia shell - the painting app's window built to the shell spec in C#
  on .NET 11 and Avalonia 12, around a small demo app that keeps the contract;
  with a gallery of every control and the spec's
---

# The Avalonia shell

> Draft 1, December 2026. Built to [the shell spec](../../painting-app-ui/shell-spec/) and [its contract](../../painting-app-ui/shell-spec/contract.md), part for part like [the web shell](../../build-a-pen-web-app/reference-shell/); plan in [devnotes #117](https://github.com/TheSevenPens/devnotes/issues/117).

This is the second ready-made **shell**: the painting app's window built exactly to the spec, for the Windows track. It has:

* the menu bar, tab strip, the two docks and the status bar;
* menus, the brush settings flyout, dialogs and canvas notices;
* the keys, both themes, and the settings store.

An agent building the Windows app starts from it and builds what is behind it. Behind it here is a **demo app**, just enough to keep the contract so the shell can be tried and checked. It is not an example of how to build the painting app: for that, read [the Windows track](../).

## Words used on this page

* **Headless**: Avalonia's test platform, which runs a window with no screen. The tests open the shell in it, press keys, tap and drag with a simulated mouse, and read the pixels Skia drew.
* **Surface**: anything that opens over the window and closes again: a menu, the brush settings flyout, a dialog.
* **Fault**: a rule broken on purpose, to show that a check notices.

## The files

| File                                                        | What it is                                                                                                                                                                                                                                                                                                                         |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/PenShell/`                                             | The shell, as a library. It has no Windows-only code, so its tests run on any machine; an app targets `net11.0-windows` and references it                                                                                                                                                                                          |
| `src/PenShell/Spec.cs`                                      | Reads the spec's three files, built into the library from `painting-app-ui/shell-spec/`: the sizes and colors, the commands and keys, the icons. Nothing here is a copy of them                                                                                                                                                    |
| `src/PenShell/Contract.cs`                                  | The contract in C#: `IShellApp` (what the shell asks of the app), `IShell` (what the app tells the shell), `ICanvasHost`, the snapshot                                                                                                                                                                                             |
| `src/PenShell/ShellView.cs`                                 | The window's regions, the surfaces, the menus, the commands the shell runs itself, the keys, notices, dialogs, the file picker, the canvas host                                                                                                                                                                                    |
| `src/PenShell/ShellView.Docks.cs`                           | The docks, the status bar, the brush settings flyout, the color flyout, and drawing the app's snapshot into them                                                                                                                                                                                                                   |
| `src/PenShell/ShellView.Mac.cs`                             | What the Mac run settled, brought in ([What the Mac run changed](../../painting-app-ui/shell-spec/mac-run-changes.md)): docks the artist resizes, the dynamics popup and its curve, the blend menu on a layer row                                                                                                                  |
| `src/PenShell/Controls.cs`, `ColorPanel.cs`, `LayerList.cs` | The controls, each knowing nothing of the app: icon button, section, setting row, check and choice rows, segmented switch, the color picker (hue ring and triangle), the layer list                                                                                                                                                |
| `src/PenShell/Theme.cs`                                     | One brush per color in `tokens.json`, whose colors change with the theme; the controls' styles; the icons                                                                                                                                                                                                                          |
| `src/PenShell.Demo/`                                        | The demo app and a program that opens it in a window                                                                                                                                                                                                                                                                               |
| `src/PenShell.Conformance/`                                 | The checks C1 to C17, K3 and K4 (`Checks.Ids`), for this shell with any app behind it: `Opened.Open(() => new MyApp())`, then `Checks.Run(opened, "C1")` and so on. An app's own test project references it                                                                                                                        |
| `src/PenShell.Bench/`                                       | [The benchmark](../../painting-app-ui/shell-spec/benchmark.md): the replay of the spec's recorded strokes into the canvas host, and the runner that plays the fixed workloads, measures them and writes the result file. The spec's `benchmark.json` and recordings are built in. An app references it ([below](./#the-benchmark)) |
| `src/PenShell.Gallery/`                                     | Every control alone ([Galleries](../../painting-app-ui/shell-spec/#galleries))                                                                                                                                                                                                                                                     |
| `tests/PenShell.Tests/`                                     | The checks run with the demo app, the faults, the gallery checks, what an artist does end to end, and screenshots                                                                                                                                                                                                                  |

## Running it

With the [.NET 11 SDK](https://dotnet.microsoft.com/download):

```
cd docs/build-a-pen-windows-app/reference-shell
dotnet run --project src/PenShell.Demo -- --stage 2B --theme dark
dotnet run -c Release --project src/PenShell.Demo -- --bench --out bench-result.json
dotnet run --project src/PenShell.Gallery
dotnet test
```

`dotnet test` takes about two and a half minutes. It writes screenshots of the shell and the gallery to `tests/PenShell.Tests/bin/Debug/net11.0/screens/`.

## Using it for an app

1. Reference `PenShell` from the app's project.
2. Write the app as a class that implements `IShellApp`: `Snapshot`, `IsEnabled`, `Run`, `SetValue`, `Thumbnail`, `AttachCanvas`, `KeyHeld`, and optionally `Submenu`, `Notes` and `BrushSettingsPanel` (the app's own part of the brush settings flyout, such as a pressure curve and a stroke preview; `BrushSettingsClosed` is called when it goes). `DemoApp.cs` shows each in the smallest form.
3. Put `new ShellView(app, new ShellOptions { Stage = "2B", Prefs = new Prefs(Prefs.DefaultPath("MyApp")) })` in the window. The shell calls `app.AttachCanvas(host, shell)` once. Add the app's canvas control to `host.Surface`, and keep `shell` to call `Changed`, `Notice`, `Error`, `Ask` and `PickFile`.
4. Paint only on contacts the host owns: `if (!host.Owns(e)) return;` at the top of the canvas's `OnPointerPressed`. That is how a tap that closes a menu never paints.
5. Run the checks on your app: reference `PenShell.Conformance` from your test project, whose Avalonia application uses Skia and the headless platform with `UseHeadlessDrawing = false` (see `tests/PenShell.Tests/TestApp.cs`), and run `Checks.Run(Opened.Open(() => new MyApp(), stage, theme), id)` for each id in `Checks.Ids`.
6. Measure its speed with [the benchmark](./#the-benchmark), not a harness of your own.
7. Change nothing in `PenShell` to make the app fit. If the shell is wrong for the app, that is a bug in the shell or the spec: report it on #117.

## The benchmark

[The benchmark](../../painting-app-ui/shell-spec/benchmark.md) is supplied with the shell, as on the web: the same recorded strokes, the same workloads, the same definitions of a late frame, app work and pen-up cost, the same proof that each stroke committed once, and the same result file (`pen-bench-result/1`). `PenShell.Bench` is its Avalonia runner.

**What your app adds,** both optional (without them the result says _not reported_):

* `Revision` in the snapshot: the number of history steps ever added, up by exactly one per step, never down, unchanged by undo and redo.
* `shell.FrameWork(ms)` once per frame your app draws, with the time its own frame code took. `DemoApp.cs` times its canvas's `Render` and reports it.

**In a real window,** which is where speed is measured: give your app a `--bench` switch, as `src/PenShell.Demo/Program.cs` does. It calls `Bench.RunAsync` with a function that opens a fresh window, with your app behind the shell, for each workload, writes the result with `Bench.Write`, and exits with 0 when every trial passed, 1 when one failed and 2 when the benchmark could not run. Run it in a Release build, without the debugger: `--gate` for the speed gate's five trials, `--workloads fast,sustained` for some only. Commit every result file in `bench-results/`.

**In the headless tests,** the same runner checks itself: `tests/PenShell.Tests/BenchTests.cs` puts back five faults and shows each is caught (a stroke that commits nothing, one that commits twice, a stall inside the app's frame work, a stall outside it, and focus lost mid-stroke). Headless, pass `Tick = () => AvaloniaHeadlessPlatform.ForceRenderTimerTick()`: the headless platform draws a frame only when told to, and the runner ticks it from a thread of its own, as a real render timer does. **Headless timing is the test machine's CPU and that tick, not a display: it checks the logic, and is never a speed result.**

**Where the replay enters.** It raises Avalonia pen pointer events (a `Pointer` of type `Pen`, with pressure, tilt and twist) on the element under the point, routed as Avalonia routes them, so the canvas host decides which contacts it owns and your app's own pointer handlers receive them. That is what the web replay does with script-made events. It skips everything below those events: Windows, the pen driver, Wintab, WinPenKit and Avalonia's own input manager (whose raw input entry point is private). Those are tested once, in final qualification, with injected pointer input ([Testing](../5-testing.md#pen-input-without-a-person)).

## How it is built, where Avalonia needed care

* **Surfaces are drawn in a layer over the whole window, not as Avalonia popups.**
  * They always open inside the window, as the spec asks.
  * While one is open, a transparent layer under it catches any tap outside it. The tap closes the surface, and the canvas never sees any part of that contact (check C8).
  * A tap on another menu title opens that menu instead.
* **The shell's buttons have a plain template of their own** (a border and its content). The Fluent theme's button styles reach into any template's `PART_ContentPresenter`, and painted disabled menu items grey. With the shell's template they cannot.
* **The Fluent slider is sized through its own resources** (`SliderHorizontalHeight`, the thumb's size, the track's height), set from the tokens. Its default thumb and its header row do not fit a 28-unit row.
* **The zoom level is a button that opens a shell menu**, not a `ComboBox`. The `ComboBox`'s fixed drop-down column cut "72.2%" in a 64-unit field.
* **Number fields are checked by measuring the widest value with the field's own font**, with its padding and border, because a fixed-width `TextBox` scrolls its text instead of growing.
* **Keys are read in the tunnelling phase at the window**, before any control: Tab and Space are commands, and a focused button would otherwise take Space as a click. In a text field, keys are left to the field. Printed symbols (`?`, `[`, `+`) are matched by the symbol typed, with Shift ignored, since Shift is how `?` and `+` are typed.
* **Fluent's slider reserves 15 above and 15 below its thumb** (`SliderPreContentMargin`, `SliderPostContentMargin`). Squeezed into a 24-unit control, that put the track 9 below the row's middle and cut the bottom off the thumb, while the control itself still fit its row ([devnotes #159](https://github.com/TheSevenPens/devnotes/issues/159)). The theme now splits what the thumb leaves evenly above and below it, and check C16 measures the thumb itself, not the control.
* **Dock widths are grid columns the shell sets itself.** A 7-unit border over each dock's inner edge takes the drag; the widths go to the settings store as `shell.dock.left` and `shell.dock.right`, and are fitted to the window on every resize (both shrink toward 240 in proportion, the canvas keeps 320). Avalonia's `GridSplitter` was not used: it cannot keep the canvas's minimum while sharing the shrink between two docks.
* **The dynamics popup stays with the brush settings flyout.** Opening a surface closes the others, except a submenu; the dynamics popup is the second exception, so it can sit beside the flyout it came from. Another DYN replaces it.
* **The brush settings flyout rebuilds its rows only when the set of rows or the category changes**, and updates them in place otherwise, so a drag on one of its sliders is never cut short by the app's `Changed("settings")`.
* **The wheel follows the color picker page exactly:** red at 10 o'clock, a triangle that does not turn, the zone chosen where the pen lands, clamped to the nearest edge; hex takes `#rgb` too. The first version had red at noon and a turning triangle, and took six digits only; C1 to C15 could not see it, so K3 and K4 now run with the shell's checks.

## The checks

`dotnet test` runs, in the headless platform with Skia drawing:

| Tests                            | What they do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ConformanceTests.AllPass`       | All the checks, C1 to C17, K3 and K4, at stages 2A, 2B, 3C, 4B and 5B, in the dark and light themes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `ConformanceTests.FaultIsCaught` | Twenty faults, each breaking one rule on purpose, each caught by its own check                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `GalleryTests`                   | Every control, at widths of 210, 240, 260, 320 and 380 units, in both themes, with usual data, data at its limits, and none: nothing drawn past its box, and no number cut. One more test shows that this check catches a control that is too wide                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `BehaviourTests`                 | End to end: painting and undo, a hidden layer refusing paint with a notice, the eraser key tapped and held, Space panning, renaming from the layer menu, the brush panel's controls staying across tool changes, a disabled command giving its reason, the theme kept and shown in the menu. One test makes sure each check has something to look at, since a check that finds nothing passes                                                                                                                                                                                                                                                                           |
| `MacUiTests`                     | Each change from the Mac run, end to end: dragging and double-clicking the dock edges (limits, kept widths, a narrow window, Hide panels), the gear and Paint / erase below the rows, the flyout's categories with the preview pinned, smoothing's mode and amount, DYN and the dynamics popup (dragging both dots, Reset, Dynamics off, from the dock and from the flyout), the swatches' color flyout and reset, the dock wheel growing with the dock, the paper swatch on one tap, the blend menu's preview, cancel and choice, the percentage to the opacity field, indents and a drop into a group, and the pen's eraser shown as current. Screenshots `mac-*.png` |
| `BenchTests`                     | [The benchmark](./#the-benchmark) with the demo app: the fast stroke reaches the app as pen input and each stroke commits once; then five faults put back (a stroke that commits nothing, one that commits twice, a 40 ms stall inside the app's frame work every 20 frames, a 40 ms stall outside it three times a second, focus lost mid-stroke), each caught by the check that guards against it. One more runs every workload when `PEN_BENCH_OUT` names a result file                                                                                                                                                                                              |

Results, December 2026, .NET 11.0.101, Avalonia 12.1.2, headless on Linux: **all 55 tests pass**. After the Mac run's changes (16 December 2026, .NET 10.0.116 with `net10.0` set for the run, Avalonia 12.1.2, headless on Linux): **70 of 71 pass**; `BenchTests.AStallInsideTheAppsWorkIsPutOnTheApp` attributes one late frame of four to "below the app" in this container, and fails the same way on `main` without these changes (6 of 6 runs), so it is the container's timing, not the change. All fifteen faults are caught, each by its own check. `statusPushes` is also caught by C1, as on the web.

**Not covered headless:** display scales other than 100%, real pen input, the benchmark's timing (headless, it checks the runner, not speed), and the Win32 window itself (its borders, its own menus, WGL or ANGLE). The layout is in DIPs, so a scale changes only how it is drawn. Check those on Seven's PC, at its own scale: open the demo, draw, and look ([Testing](../5-testing.md)).

## What the gallery and the screenshots found

* **The color wheel was 200 units wide in any box.** At 210, narrower than the dock, it was cut. It now takes the room it has, up to 200, as a square.
* **The Fluent theme painted the shell's disabled menu items** with its own grey background, and drew its focus frame around them. The shell's template now sets that background itself.
* **The zoom field cut its value** (above).

## Known limits

* **The demo app** has one document. Commands it does not implement are shown, disabled with the reason "Not in this demo app".
* **The demo paints** round dabs of the brush's size, with no pressure.
* **The demo copies a whole layer** to its bitmap after each change. That is fine at 1000 × 750 and exactly what [Frames and speed](../3-frames-and-speed.md#upload-only-what-changed) says not to do in the real app.
* **The checks run headless only.** A run on Windows, with the real window and a pen, is still to do.
