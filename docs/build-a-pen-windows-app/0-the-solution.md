---
description: >-
  How the Windows app's repository and .NET solution are laid out - the three
  layers of the guide's architecture as separate projects, which may reference
  which, the stage apps, and a test that keeps th
---

# The solution

> **Read first:** [Architecture: three layers](../build-a-pen-web-app/architecture.md). This page turns its three layers into .NET projects.

The web track lays out one folder per stage and a `shared/` folder for code more than one stage uses ([Stage specs](../build-a-pen-web-app/specs/#the-repository)). The Windows track does the same with **projects** in one .NET **solution** (a `.slnx` file listing the projects, which Visual Studio and `dotnet build` both read).

## The three layers as projects

The guide's architecture has three layers: the **document model** (what is saved), the **interaction model** (tools, commands, the current state), and the **presentation** (windows, controls, keys, the screen). In .NET the boundary between layers can be made physical: each layer is its own project, and a project can only use what it references. A mistake that would be a quiet import in JavaScript becomes a build error.

| Project                                   | Layer                  | References                                     | Holds                                                                                                                                                                                                       |
| ----------------------------------------- | ---------------------- | ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Pen.Core`                                | 1, document model      | nothing but .NET                               | Pixel buffers, dabs, the brush engine, pressure and smoothing, the layer stack, tiles and undo, compositing, selections, the file format, vector strokes. The guide's Parts 1 to 5, minus input and display |
| `Pen.Interaction`                         | 2, interaction model   | `Pen.Core`                                     | Commands and the shortcut registry's command list, tools, modifiers held by sources, the current state, the view's maths (pan, zoom, rotate, mirror)                                                        |
| `Pen.Replay`                              | below the presentation | `Pen.Core`, WinPenKit                          | Reading recordings and pen samples into the core's sample type, so recordings and live input take the same path                                                                                             |
| `Pen.App.Stage1`, `Pen.App.Stage2A`, …    | 3, presentation        | all of the above, Avalonia, WinPenKit.Avalonia | One Avalonia app per stage: its window, its controls, its keys, the WinPenKit session, the surface                                                                                                          |
| `Pen.Core.Tests`, `Pen.Interaction.Tests` |                        | the project they test, a test framework        | The guide's checks, by ID ([Testing](5-testing.md))                                                                                                                                                         |
| `Pen.App.Tests`                           |                        | the app projects, `Avalonia.Headless`          | Checks that need the interface: commands, menus, the shell holding still                                                                                                                                    |

**The rule: nothing below the presentation references Avalonia or WinPenKit's UI packages.** `Pen.Core` and `Pen.Interaction` must build and run their tests on a machine with no window and no pen. This is the guide's architecture rule 5 ("nothing below the top layer touches the platform"), and it is what lets the [tablet app](../build-a-pen-web-app/specs/tablet-app-13.md) idea, or a second platform, reuse them. PenDynamicsPaint, Seven's earlier Avalonia painting app, enforces it with a test (`FrameworkIndependenceTests`) that fails if a core type mentions a framework type, and checks that it looked at enough types to mean anything. Do the same: one test that loads `Pen.Core` and `Pen.Interaction` and fails if they reference any assembly whose name starts with `Avalonia` or `WinPenKit` (check AR2 of the architecture page, for .NET).

**Not the clock either.** The core never reads `DateTime.Now` or `Stopwatch`: time comes in with each pen sample, as a number of microseconds. Then replaying a recording is exactly as drawing it.

## The sample type

WinPenKit delivers `PenPoint`: desktop position in physical pixels, raw pressure from 0 to the session's `MaxPressure`, tilt, twist, buttons, cursor type and a timestamp. The core does not take `PenPoint`. It takes its own sample, in **document coordinates**, with pressure from 0 to 1, a time in microseconds and a phase (down, move, up, hover, cancel), the same fields the web guide's samples have ([Layer 4](../build-a-pen-web-app/4-recordings.md)). The presentation converts one into the other ([Live input](2-live-input.md#from-desktop-pixels-to-the-document)), and `Pen.Replay` converts recordings into the same sample. Then the brush engine has one input, and every check that replays a recording tests the same code a pen does.

## The repository

```
README.md                what this is, how to build and run it, how to run the checks
Pen.slnx                 the solution
src/
  Pen.Core/
  Pen.Interaction/
  Pen.Replay/
  Pen.App.Stage1/        each stage's app, continuing from the previous stage's code
  Pen.App.Stage2A/
  ...
tests/
  Pen.Core.Tests/
  Pen.Interaction.Tests/
  Pen.App.Tests/
  recordings/            Stroke Corpus files and the app's own recordings
tools/
  run-checks.ps1         builds everything, runs every test project and every app's --selftest
                         and --replay, and writes one report
external/
  WinPenKit/             WinPenKit as a git submodule, at a pinned commit
LAUNCHER.md              the launcher: every stage built so far (below)
```

**WinPenKit comes in as a git submodule**, referenced by project (`<ProjectReference>`), at a commit the README names. Do not copy its source into `src/`, and do not change it: if WinPenKit needs a change, say so in the stage's report, as a finding.

**Each stage is its own app project**, so earlier stages stay runnable and their checks keep passing, as on the web. A stage starts as a copy of the previous stage's app project, and moves anything a second stage needs into `Pen.Core` or `Pen.Interaction`, never into another app project.

**The launcher** is `LAUNCHER.md`: the same table the web track's launcher page holds (each stage, its status, its known limitations, its checks report, its tag, the brief, the spec, and the devnotes commit the agent worked from), plus how to start each stage's app (`dotnet run --project src/Pen.App.Stage2B`). A markdown file is enough here: there is no web page to open.

## Packages that work together

Templates can fail before the first line of the app runs. In the first Windows run, the default xUnit template (xUnit v2) and `Avalonia.Headless.XUnit` 12.1.2 brought in two different definitions of the same test attribute, and the test project would not build. This set builds and runs, as used in that run ([devnotes #115](https://github.com/TheSevenPens/devnotes/issues/115)), which targeted .NET 10 with the .NET 11 SDK. New implementations target **.NET 11** (`net11.0-windows`), as below; the smoke test (below) is the first check that the set still works there, and a package that needs a newer version for .NET 11 is a finding for the report. Put the shared parts in a `Directory.Build.props` at the repository's root:

```xml
<Project>
  <PropertyGroup>
    <TargetFramework>net11.0-windows</TargetFramework>
    <Nullable>enable</Nullable>
    <ImplicitUsings>enable</ImplicitUsings>
    <AvaloniaVersion>12.1.2</AvaloniaVersion>   <!-- the version WinPenKit builds against -->
  </PropertyGroup>
  <ItemGroup Condition="$(MSBuildProjectName.EndsWith('.Tests'))">
    <PackageReference Include="Microsoft.NET.Test.Sdk" Version="17.14.1" />
    <PackageReference Include="xunit.v3" Version="3.2.2" />
    <PackageReference Include="xunit.runner.visualstudio" Version="3.1.5" PrivateAssets="all" />
  </ItemGroup>
</Project>
```

* **Each app** references `Avalonia.Win32`, `Avalonia.Skia`, `Avalonia.HarfBuzz` (text shaping) and `Avalonia.Themes.Fluent`, all at `$(AvaloniaVersion)`, and starts with `.UseWin32().UseSkia().UseHarfBuzz()`.
* **`Pen.App.Tests`** adds `Avalonia.Headless.XUnit` at the same version: xUnit **v3**, not the template's v2.
* **The theme at desktop density.** Avalonia's Fluent theme is sized for touch by default: tall controls and large text, which made the first Windows build's docks too big. Use its compact density: `Styles.Add(new FluentTheme { DensityStyle = DensityStyle.Compact })`. The sizes to aim for are in [Stages and the brief](stages.md#layout).
* **A smoke test first:** before any app code, one test that opens a headless window and closes it, and one app that opens a real window and exits 0. If those fail, nothing after them means anything.

## Building and running

* `dotnet build Pen.slnx -c Release` builds everything. The checks run against Release builds, as an artist would use them.
* Each app accepts `--selftest` and `--replay [recording]`, prints one line per check and exits with 0 only if all of them pass ([Testing](5-testing.md#the-apps-self-test-and-replay)). WinPenKit's Scribble apps do the same; follow their output format.
* `tools/run-checks.ps1` runs it all and exits non-zero on any failure, so an agent (or a person) can trust one exit code.

## Checks

| Check | What it tests                                                                                                                                         |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| WA1   | `Pen.Core` and `Pen.Interaction` reference no Avalonia or WinPenKit assembly, and the check really inspected their types (more than a stated minimum) |
| WA2   | The core reads no clock: a scan of `Pen.Core` for `DateTime.Now`, `DateTime.UtcNow`, `Stopwatch` and `Environment.TickCount` finds none               |
| WA3   | A recording replayed through `Pen.Replay` and drawn by the core gives the same pixels as the same samples fed by hand                                 |
