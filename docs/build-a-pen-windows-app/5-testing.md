---
description: >-
  Testing for the Windows track - the web references' checks ported to xUnit by
  ID, faults put back to prove the checks can fail, the app's --selftest and
  --replay, Avalonia.Headless UI tests, pen input
---

# Testing

> **Replaces** the browser parts of [Verifying](../build-a-pen-web-app/7-verifying.md) and [Testing with real input](../build-a-pen-web-app/testing-with-real-input.md). **Keep from them:** a check is a claim with evidence; every check must be shown to fail when its fault is put back; report what was run, where and at what scale; and [Ways to make checks stronger](../build-a-pen-web-app/7-verifying.md#ways-to-make-checks-stronger) and [How painting apps test themselves](../build-a-pen-web-app/how-painting-apps-test-themselves.md), which are about the checks, not the browser.

The agent works on Seven's Windows PC, at his desktop. That decides most of this page: tests can open real windows and read the real screen, but they share the machine with a person, so they must not take it over, and they must never change its settings.

## What runs where

| Kind                                                    | Where                                                                                                                                                                                                                          | Needs                                  | Runs                                                                                                  |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| The core's checks                                       | `Pen.Core.Tests`, `Pen.Interaction.Tests` (xUnit)                                                                                                                                                                              | Nothing: no window, no pen             | Every build                                                                                           |
| Faults put back                                         | The same tests, built with faults switched on                                                                                                                                                                                  | Nothing                                | Every stage, before it is done                                                                        |
| UI checks                                               | `Pen.App.Tests` with `Avalonia.Headless`                                                                                                                                                                                       | No real window                         | Every build                                                                                           |
| The app's self-test                                     | `Pen.App.StageN.exe --selftest`                                                                                                                                                                                                | A real window, visible, on the desktop | Every stage, while Seven is not drawing                                                               |
| Replay                                                  | `--replay recording`                                                                                                                                                                                                           | A real window                          | Every stage                                                                                           |
| Speed                                                   | `--bench`: [the benchmark](../painting-app-ui/shell-spec/benchmark.md)'s runner, supplied with [the shell](reference-shell/#the-benchmark), which replays its recorded strokes into the canvas host and writes one result file | A real window, Release build           | One trial at the end of each stage; five for the speed gate                                           |
| Injected pen                                            | The self-test, through `InjectSyntheticPointerInput`                                                                                                                                                                           | A real window, in front                | Every stage, while Seven is not using the mouse                                                       |
| [Basic drawing acceptance](basic-drawing-acceptance.md) | The ordinary Release executable, no flags, mouse and injected pen through Windows                                                                                                                                              | A real window, in front                | From the first drawable stage, before every speed trial, and on the final build                       |
| Real pen                                                | Seven, with a checklist                                                                                                                                                                                                        | A tablet                               | At the end of each stage; the first physical stroke on the default API before a stage is called ready |

`tools/run-checks.ps1` runs the first five rows (and the sixth with `-Inject`) and writes one report.

## Three levels

Checks are run by what changed ([Implementation order](../build-a-pen-web-app/specs/implementation-order.md#which-checks-to-run-when)). In the second Windows run, 175 of 289 minutes went to checks and qualification, most of it to full benchmark repeats. Make every stage and workload runnable on its own, at three levels:

| Level     | About        | When                                    | What                                                                                                                |
| --------- | ------------ | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| **Quick** | 15 to 30 s   | After ordinary changes                  | The tests for what changed, and BD1 of [basic drawing acceptance](basic-drawing-acceptance.md)                      |
| **Stage** | 2 to 5 min   | At milestones and at the end of a stage | The stage's checks, all of basic drawing acceptance, and one short speed trial of the stage's workloads             |
| **Full**  | 40 to 50 min | The speed gate and final qualification  | Everything, as [Final qualification](../build-a-pen-web-app/specs/implementation-order.md#final-qualification) says |

Run short diagnostics (sustained drawing, hover, idle) before committing to the full level. **A result can be reused** only when the code, the dependencies and the environment it covers are unchanged; record those with each result. When it is not clear whether a change touched them, run again. The limits are the same at every level.

**Name checks by area and ID** in the report's index: `surface/C1` and `shell/C1` are different checks.

## The core checks, ported by ID

Each web reference has checks that are the specification of its part of the core. Most are in the reference's `test.mjs`; the stage 1 app's are in `reference/src/selftest.js` and the painter's in `reference-painter/src/selftest.js`. [Reference apps](../build-a-pen-web-app/reference-apps.md) lists each reference and where its checks are. Port them to xUnit, **one test per check, named by its ID** (`[Fact(DisplayName = "VE13 oval × bar: two crossings, none at the seam")]`), with the same inputs and the same limits. The web page that states each claim is the explanation; the test does not need to repeat it.

* **Keep the fixtures.** Copy the references' fixture files (`engine1.json` and the others) and the Stroke Corpus files they use into `tests/`, unchanged, and load them from there. A fixture is a promise that old files still open and still draw the same.
* **Same numbers, not "close enough".** Where a web check compares bytes, compare bytes. Where it has a tolerance, use that tolerance. If a .NET result differs from the web reference's by more, that is a finding: report it, do not widen the limit.
* **The web reference as an oracle.** Where a reference can print its result for an input (pixels of a dab, a fitted curve, an encoded file), generate those outputs once with Node, store them in `tests/golden/`, and compare. This catches the places where C# and JavaScript arithmetic differ: integer division, rounding of `.5`, `Math.round` against `Math.Round` (which rounds `.5` to even by default), float against double.
* **Scale as a parameter.** Checks that involve the display (V1 to V8 of [The surface and the display](1-surface-and-display.md)) are `[Theory]` tests over **the Windows track's scales: 1, 1.25, 1.5, 1.75, 2, 2.25 and 3**. This is the one list, for every page and stage of the track: it adds 2.25 (a common laptop setting, and the scale of the first Windows run's machine) to the web guide's six. Report arithmetic tests at these scales separately from real-window results, which run only at the machine's own scale.
* **Account for every ID.** Start from [the check manifest](checks/), which lists every ID with its page, its reference test and its faults. Keep a table, in the repository, with one row per check ID: the test that checks it, the assertion, the scales it runs at, the fault that must make it fail, and, if it does not apply on Windows, why. A count of test methods proves nothing, because one method can check several IDs; the table is what shows that every ID is covered once.

### Putting faults back

The web references prove their checks with `check-faults.mjs`: each known mistake is put back, one at a time, and its check must fail. Do the same:

* A `Faults` class in each core project, with one named switch per fault, compiled only in a `Faults` build configuration (`#if FAULTS`), so it cannot reach a real build.
* `run-checks.ps1 -Faults` builds that configuration and runs the tests once per fault with `PEN_FAULT=<name>` set, and lists, for each fault, the checks that failed. **A fault that no check catches is a failure of the stage.**
* Port the references' faults by name, then add one for every bug found while building. The report lists how many faults were put back and how many were caught.

## The app's self-test and replay

Each stage's app has two switches. Both print one line per check (`PASS L1.surface-physical ...` or `FAIL ...`, the format of WinPenKit's Scribble self-test), write a JSON report beside the executable, and exit with **0** when everything passed, **1** when a check failed, and **2** when the checks could not run (no display, the window could not be brought to the front).

* **`--selftest`** opens the app's real window, waits until it is shown and settled (two screen captures that agree), runs the stage's checks against the real window, and closes. It includes the WinPenKit-style checks: `L0.dpi-awareness`, `L0.window-placement`, `L0.gesture-query`, `L0.scale`, `L1.surface-physical`, `L1.surface-alignment`, `L1.presentation-1to1` and `L1.presentation-sampling` (using `PresentationProbe` from `WinPenKit.Diagnostics`), and the L2 and L3 recording and conversion checks.
* **`--replay <file>`** feeds a recording (Stroke Corpus, or WinPenKit's `StrokeRecorder` format) through the app's real conversion, contact logic and frame loop, at its recorded timing, then saves the canvas as a PNG and compares it with the core drawing the same samples directly (WA3, I2). Without a file, it replays the stage's own set from `tests/recordings`.

**Reading the screen.** Screen checks capture the window's area from the screen, so the window must be visible, not covered, and fully on one monitor. Bring it to the front, check that it is the foreground window, and report 2 (not a failure) if something else covers it. Wait for Windows to finish animating the window open before capturing.

## UI checks without a window

`Avalonia.Headless` with its xUnit integration (`[AvaloniaFact]`) runs the app's windows without a screen. Use it for what does not depend on real pixels or a real pen:

* every menu item and shortcut runs its command, and is disabled when it should be;
* the docks and toolbars stay where they are when panels open, close and change size ("the shell holding still");
* themes switch, settings are remembered, dialogs open and cancel;
* tooltips and accessible names exist on every icon-only button ([App shell](../painting-app-ui/app-shell.md)).

Headless rendering can capture frames with Skia, which is useful for layout checks, but it is not the real screen: 1:1 display checks run in `--selftest`.

## Pen input without a person

Three ways, in the order to use them:

1. **Replay.** The main way: exact, repeatable, any input API's data, no window focus needed for the core, and the same in every run. Recordings come from Stroke Corpus, from WinPenKit's `StrokeRecorder`, and from the app itself (record a stroke that showed a bug, keep it as a test). Replay does not test the session: draining, `OnActivated`, the capture region.
2. **Injection** through `CreateSyntheticPointerDevice` and `InjectSyntheticPointerInput` ([Injecting WM\_POINTER input](../pen-input-on-windows/pointer-injection/wm-pointer.md)). It reaches the **Avalonia Pointer** session as a real pen would, so it tests that path from Windows to the document. Its limits:
   * it does **not** reach Wintab;
   * pressure is 0 to 1024;
   * the timestamps are the injector's, so timing measured with injected input measures the injector;
   * it goes to whatever window is under the point. Before injecting, the test brings the app to the front and checks it is the foreground window; it checks again before each stroke and stops, reporting 2, if another window came forward. **It never injects while Seven might be using the PC without saying so first**: the self-test asks for `--inject` explicitly, and prints a line before it starts.
3. **A replacement `wintab32.dll`** (an emulator) placed next to the app can feed Wintab packets ([Injecting Wintab input](../pen-input-on-windows/pointer-injection/wintab.md)). Optional; for a test machine; not required of the agent.

## Display scales

The web track runs its checks at six emulated scales; this track uses seven (above). On Windows the scale belongs to the monitor and is the person's setting, so:

* **Never change the display settings** (scale, resolution, orientation, which monitor is main), from a test or by hand. Not even "and put it back afterwards": a test that fails halfway leaves Seven's desktop changed.
* **Unit-test the arithmetic at all seven scales:** the mapping, the view, sizing to device pixels, rounding, tilt through the view. This is where scale bugs live, and it needs no screen.
* **Run the screen checks at the scale the machine has,** and say which in the report.
* **Other scales** are checked by Seven at the end of a stage, or by moving the window to a second monitor with a different scale if there is one: the self-test then also checks that the app follows `ScalingChanged` ([The surface and the display](1-surface-and-display.md)): WS2 to WS5 pass again on the second monitor.

## What only a real pen shows

Seven does these at the end of each stage, from a checklist the agent writes in the stage's report:

* Wintab: the full pressure range, tilt, the three barrel buttons, the eraser end;
* the first stroke after switching to another app and back (`OnActivated`);
* no press-and-hold ring, barrel circle or wave over the canvas; the layer menu still opens by long press in the docks;
* a stroke started on the canvas that leaves it, and comes back;
* hover outline, and its removal when the pen leaves;
* how it feels: lag, smoothing, pressure.

## The report

One report per stage, in the stage's folder, as on the web: the machine, Windows version, display scale and refresh rate, the input API, the build configuration, each kind of check with its count, the faults put back and caught, what was not run and why, and the real-pen checklist. Paste the summary into the stage's GitHub issue.

## Things that go wrong

* **A test that changes the display scale** and leaves it changed.
* **Injecting into whatever window is in front**, so a stroke lands in Seven's email.
* **Screen checks that fail because the window was covered**, reported as failures of the app.
* **Checks ported with wider limits** to make them pass.
* **Faults left switched on in a real build**, because they were plain `if`s instead of a build configuration.
* **Only the Avalonia Pointer path tested**, because injection reaches it, while Wintab, the default, gets nothing but replay.
* **Every part passing, the app not drawing.** Replay, injection, unit tests and speed trials each test a part. Only [basic drawing acceptance](basic-drawing-acceptance.md) launches the ordinary app and draws.
* **A probe that searches the whole window.** `PresentationProbe` looks for its markers across the whole window, so another control in a similar color (the color wheel, in the second run) changes the count. Give it the canvas's rectangle, reject an ambiguous count, and keep random-color patches out of the marker frame.
* **Diagnostics written outside the app's folder.** A failing probe can write its capture to the process's temp folder: set both `TMP` and `TEMP` to a folder beside the executable before probing.
