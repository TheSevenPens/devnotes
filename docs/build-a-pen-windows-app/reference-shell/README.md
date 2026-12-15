---
description: The Avalonia shell - the painting app's window built to the shell spec in C# on .NET 11 and Avalonia 12, around a small demo app that keeps the contract; with a gallery of every control and the spec's conformance checks C1 to C13 as headless xUnit tests, with faults to show each check catches what it should.
---

# The Avalonia shell

> Draft 1, December 2026. Built to [the shell spec](../../painting-app-ui/shell-spec/README.md) and [its contract](../../painting-app-ui/shell-spec/contract.md), part for part like [the web shell](../../build-a-pen-web-app/reference-shell/README.md); plan in [devnotes #117](https://github.com/TheSevenPens/devnotes/issues/117).

This is the second ready-made **shell**: the painting app's window built exactly to the spec, for the Windows track. It has:
* the menu bar, tab strip, the two docks and the status bar;
* menus, the brush settings flyout, dialogs and canvas notices;
* the keys, both themes, and the settings store.

An agent building the Windows app starts from it and builds what is behind it. Behind it here is a **demo app**, just enough to keep the contract so the shell can be tried and checked. It is not an example of how to build the painting app: for that, read [the Windows track](../README.md).

## Words used on this page

* **Headless**: Avalonia's test platform, which runs a window with no screen. The tests open the shell in it, press keys, tap and drag with a simulated mouse, and read the pixels Skia drew.
* **Surface**: anything that opens over the window and closes again: a menu, the brush settings flyout, a dialog.
* **Fault**: a rule broken on purpose, to show that a check notices.

## The files

| File | What it is |
| --- | --- |
| `src/PenShell/` | The shell, as a library. It has no Windows-only code, so its tests run on any machine; an app targets `net11.0-windows` and references it |
| `src/PenShell/Spec.cs` | Reads the spec's three files, built into the library from `painting-app-ui/shell-spec/`: the sizes and colors, the commands and keys, the icons. Nothing here is a copy of them |
| `src/PenShell/Contract.cs` | The contract in C#: `IShellApp` (what the shell asks of the app), `IShell` (what the app tells the shell), `ICanvasHost`, the snapshot |
| `src/PenShell/ShellView.cs` | The window's regions, the surfaces, the menus, the commands the shell runs itself, the keys, notices, dialogs, the file picker, the canvas host |
| `src/PenShell/ShellView.Docks.cs` | The docks, the status bar, the brush settings flyout, and drawing the app's snapshot into them |
| `src/PenShell/Controls.cs`, `ColorPanel.cs`, `LayerList.cs` | The controls, each knowing nothing of the app: icon button, section, setting row, check and choice rows, segmented switch, the color picker (hue ring and triangle), the layer list |
| `src/PenShell/Theme.cs` | One brush per color in `tokens.json`, whose colors change with the theme; the controls' styles; the icons |
| `src/PenShell.Demo/` | The demo app and a program that opens it in a window |
| `src/PenShell.Conformance/` | The checks C1 to C13, for this shell with any app behind it: `Opened.Open(() => new MyApp())`, then `Checks.Run(opened, "C1")` and so on. An app's own test project references it |
| `src/PenShell.Gallery/` | Every control alone ([Galleries](../../painting-app-ui/shell-spec/README.md#galleries)) |
| `tests/PenShell.Tests/` | The checks run with the demo app, the faults, the gallery checks, what an artist does end to end, and screenshots |

## Running it

With the [.NET 11 SDK](https://dotnet.microsoft.com/download):

```
cd docs/build-a-pen-windows-app/reference-shell
dotnet run --project src/PenShell.Demo -- --stage 2B --theme dark
dotnet run --project src/PenShell.Gallery
dotnet test
```

`dotnet test` takes about two minutes. It writes screenshots of the shell and the gallery to `tests/PenShell.Tests/bin/Debug/net11.0/screens/`.

## Using it for an app

1. Reference `PenShell` from the app's project.
2. Write the app as a class that implements `IShellApp`: `Snapshot`, `IsEnabled`, `Run`, `SetValue`, `Thumbnail`, `AttachCanvas`, `KeyHeld`, and optionally `Submenu` and `Notes`. `DemoApp.cs` shows each in the smallest form.
3. Put `new ShellView(app, new ShellOptions { Stage = "2B", Prefs = new Prefs(Prefs.DefaultPath("MyApp")) })` in the window. The shell calls `app.AttachCanvas(host, shell)` once. Add the app's canvas control to `host.Surface`, and keep `shell` to call `Changed`, `Notice`, `Error`, `Ask` and `PickFile`.
4. Paint only on contacts the host owns: `if (!host.Owns(e)) return;` at the top of the canvas's `OnPointerPressed`. That is how a tap that closes a menu never paints.
5. Run the checks on your app: reference `PenShell.Conformance` from your test project, whose Avalonia application uses Skia and the headless platform with `UseHeadlessDrawing = false` (see `tests/PenShell.Tests/TestApp.cs`), and run `Checks.Run(Opened.Open(() => new MyApp(), stage, theme), id)` for each id in `Checks.Ids`.
6. Change nothing in `PenShell` to make the app fit. If the shell is wrong for the app, that is a bug in the shell or the spec: report it on #117.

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

## The checks

`dotnet test` runs, in the headless platform with Skia drawing:

| Tests | What they do |
| --- | --- |
| `ConformanceTests.AllPass` | All thirteen checks, C1 to C13, at stages 2A, 2B, 3C, 4B and 5B, in the dark and light themes |
| `ConformanceTests.FaultIsCaught` | Thirteen faults, each breaking one rule on purpose, each caught by its own check |
| `GalleryTests` | Every control, at widths of 210, 240, 260, 320 and 380 units, in both themes, with usual data, data at its limits, and none: nothing drawn past its box, and no number cut. One more test shows that this check catches a control that is too wide |
| `BehaviourTests` | End to end: painting and undo, a hidden layer refusing paint with a notice, the eraser key tapped and held, Space panning, renaming from the layer menu, the brush panel's controls staying across tool changes, a disabled command giving its reason, the theme kept and shown in the menu. One test makes sure each check has something to look at, since a check that finds nothing passes |

Results, December 2026, .NET 11.0.101, Avalonia 12.1.2, headless on Linux: **all 44 tests pass**. All thirteen faults are caught, each by its own check. `statusPushes` is also caught by C1, as on the web.

**Not covered headless:** display scales other than 100%, real pen input, and the Win32 window itself (its borders, its own menus, WGL or ANGLE). The layout is in DIPs, so a scale changes only how it is drawn. Check those on Seven's PC, at its own scale: open the demo, draw, and look ([Testing](../5-testing.md)).

## What the gallery and the screenshots found

* **The color wheel was 200 units wide in any box.** At 210, narrower than the dock, it was cut. It now takes the room it has, up to 200, as a square.
* **The Fluent theme painted the shell's disabled menu items** with its own grey background, and drew its focus frame around them. The shell's template now sets that background itself.
* **The zoom field cut its value** (above).

## Known limits

* **The demo app** has one document. Commands it does not implement are shown, disabled with the reason "Not in this demo app".
* **The demo paints** round dabs of the brush's size, with no pressure.
* **The demo copies a whole layer** to its bitmap after each change. That is fine at 1000 × 750 and exactly what [Frames and speed](../3-frames-and-speed.md#upload-only-what-changed) says not to do in the real app.
* **The checks run headless only.** A run on Windows, with the real window and a pen, is still to do.
