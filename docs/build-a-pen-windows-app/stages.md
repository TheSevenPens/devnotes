---
description: The stages for the Windows track - what changes in each web stage spec when it is built as an Avalonia app on WinPenKit, the repository and launcher, and the brief for an agent building on Windows.
---

# Stages and the brief

> **Draft.** The Windows track builds the **same stages** from the **same specs** as the web track ([Stage specs](../build-a-pen-web-app/specs/README.md)). The screens, every element, the rules, what is left out and the known limitations stay as the specs say. This page lists only what changes on Windows, then gives the brief.

## What changes in every stage

| In the web specs | On Windows |
| --- | --- |
| `stage-1/`, `stage-2a/`… folders, each an `index.html` | One project per stage: `src/Pen.App.Stage1`, `src/Pen.App.Stage2A`…, each an executable ([The solution](0-the-solution.md)) |
| `shared/` | `Pen.Core`, `Pen.Interaction` and `Pen.Replay`, with no UI ([The solution](0-the-solution.md)) |
| The launcher, `index.html` | `LAUNCHER.md`, with the same content, plus how to start each stage |
| `test/` | `tests/` (xUnit projects, recordings, golden files) and `tools/run-checks.ps1` |
| The page starts every way it is opened (E1 to E4) | The app starts with `dotnet run --project …`, from the built `.exe`, and from any working directory (it finds its files next to itself, not in the current directory) |
| Pointer Events, coalesced events, pointer capture | WinPenKit sessions, draining, the window-wide capture region ([Live input](2-live-input.md)) |
| `devicePixelRatio`, canvas sizing | `RenderScaling`, tile bitmaps in device pixels ([The surface and the display](1-surface-and-display.md)) |
| Checks at six emulated scales | Arithmetic at [the track's seven scales](5-testing.md#the-core-checks-ported-by-id) in unit tests; screen checks at the machine's scale; never change display settings ([Testing](5-testing.md#display-scales)) |
| Script-made events, DevTools Protocol input | Replay, then `InjectSyntheticPointerInput` for the Avalonia Pointer path ([Testing](5-testing.md#pen-input-without-a-person)) |
| `requestAnimationFrame` | `TopLevel.RequestAnimationFrame` ([Frames and speed](3-frames-and-speed.md)) |
| Light, dark and System themes as CSS variables | Avalonia's theme variants (`RequestedThemeVariant`: Light, Dark, Default for System) and resources, from 2A |
| Plain browser controls (2A) | Plain Avalonia controls: `Slider`, `NumericUpDown`, a plain color field. 2B replaces them, as on the web |
| Icon-only buttons with tooltip and `aria-label` | Icon-only buttons with `ToolTip.Tip` and `AutomationProperties.Name` |
| The browser's compact default sizes | Avalonia's Fluent theme at **compact density**, and the sizes under [Layout](#layout) |
| Target browser: Chrome on Windows and macOS | Windows 10 (1809 or later) and 11, x64. macOS and ARM64 are not tested |

## Layout

**From stage 2A, the window is the ready-made [Avalonia shell](reference-shell/README.md)**: reference its `PenShell` project, put your app behind it ([the contract](../painting-app-ui/shell-spec/contract.md)), and do not change its files ([The window is given](../build-a-pen-web-app/specs/README.md#the-window-is-given)). It already meets the sizes below; its checks C1 to C17, K3 and K4 (`PenShell.Conformance`) pass with your app behind it at the end of every stage. What follows still applies to stage 1, which has no shell, to any control your app adds inside the canvas, and to judging the shell itself.

A full list of controls and a working canvas are not enough: the first Windows build had every control and still wasted space, with controls much larger than a desktop painting app's, values hidden behind steppers, and the Layers section floating halfway down a dock. **Layout is a condition for passing each stage.** These sizes come from the compact layouts Seven reviewed and approved in that run ([devnotes #115](https://github.com/TheSevenPens/devnotes/issues/115)); the [shell spec](../painting-app-ui/shell-spec/README.md) now fixes every size for every framework, and [the Avalonia shell](reference-shell/README.md) is built to it ([devnotes #117](https://github.com/TheSevenPens/devnotes/issues/117)).

**How to measure.** Measure the window's client area, without the borders Windows draws. Sizes are in DIPs (CSS pixels on the web). Start from the default text size, every default section open, and no saved preferences. Allow one DIP for rounding. Drawing fidelity is measured separately, in device pixels ([The surface and the display](1-surface-and-display.md)).

| Stage | Client size | What must hold, with no scrolling |
| --- | --- | --- |
| 1 | 960 × 680 | One toolbar 40 high; the right dock at most 264 wide; the canvas at least 696 × 640. The input API, brush and Clear line up. All the readouts and the whole pressure chart are visible |
| 2A | 1240 × 800 | Two docks at most 240 wide each, their contents starting at the top; the canvas at least 760 × 700. Both tools, every default brush setting, the hex color, the layer actions, opacity and three layer rows are visible |
| 2B | 1240 × 800 | The canvas and docks where 2A had them. The default Round brush's controls, the color wheel, the RGB values and all eight favorites are visible together. The layer actions sit in the Layers heading. Opening brush settings covers the canvas without changing its size |

**Sizes and rules.**

* Dock padding 10 to 12; section headers 28 high; setting rows 28 to 32 high; layer rows 36 to 44 high.
* A label, its slider and its editable number on **one row**, with the number always visible. Test the widest value, sign included. RGB on one row.
* The active tool and layer clearly marked. Reserve the space for a selection border, so selecting never moves neighbouring controls.
* Keep pen targets usable: remove padding and redundant rows before shrinking text or targets.
* Smaller windows or larger text: the docks scroll. Every control stays reachable, nothing is cut off sideways, and the canvas does not move as readouts update or sections fold.

**Evidence in each stage's report:**
* the canvas's measured bounds;
* the last visible control;
* any clipping or scrolling at the default and the smallest size, in light and dark themes, with long values and with sections folded;
* screenshots at the client size above;
* a check that fails when a row is made too tall or a dock is moved on purpose.

**Build controls once, and give each a gallery.** Make each control (a slider with its value, a layer row, the color wheel, the status bar) one reusable component shared by every stage that uses it, not rebuilt per stage. Give the components a **gallery**: a separate window (`Pen.ControlGallery` in the first run) that shows each control alone. It needs:
* a way to change its width (the first run used 210, 260, 320 and 380 DIPs);
* a theme switch;
* the disabled state;
* a live **event log** of what the control reports.

Test each control there, outside the app, then in the app. Galleries catch layout and event bugs where they live: in the first run, a gallery test at a narrow width pushed Reset out of a toolbar, a bug the full app hid.

**Keep controls alive across tool changes.** When the tools share a panel's layout (Size, Opacity, Hardness…), build the panel once and, when the tool changes, refresh each control's value, range and enabled state from the new tool. Do not tear the controls down and build them again. In the first run, switching tools rebuilt nine sliders with their values and a checkbox, and the first stroke afterwards was late in every one of five trials (32 to 41 ms, against 25); keeping the controls fixed it (20 ms at worst). Before switching, cancel any edit still in progress on the old tool, so a preview cannot land on the new one. Test that:
* switching tools, and resizing with the bracket keys, keeps the same control instances;
* a cancelled preview restores the right tool's settings;
* each tool's own ranges and states (a pressure curve's bounds, a taper) stay its own;
* the first stroke right after a switch is on time ([Frames and speed](3-frames-and-speed.md#measuring)).

## Stage by stage

**Stage 1: pen tester.** The readouts gain what Windows has and the browser hides: the **input API** in use, with a selector (Wintab or Avalonia Pointer, [Live input](2-live-input.md#which-input-api)); desktop X and Y with their fractions as well as canvas X and Y; raw pressure and `MaxPressure` as well as 0 to 1; all three barrel buttons on Wintab; the cursor (pen or eraser) and proximity. The status line also says "Wintab: no driver" when Wintab is chosen and missing. The tilt direction readout uses the specs' angle, converted from WinPenKit's ([Live input](2-live-input.md#from-desktop-pixels-to-the-document)). The checks gain WS1 to WS5, WI1 to WI6 and WP1 to WP8, and the stage 1 layout above. Who it is for is the same: someone told "open this and see whether you can draw". It must start with nothing installed but the .NET runtime, or publish as one self-contained `.exe` (say which).

**Stage 2A: painter engine.** Put [freehand curve reconstruction](../processing-pen-data/curve-reconstruction.md) in `Pen.Core` before dab spacing. Port CR1–CR3 here and CR4 with vector layers in 5A. The view, document, undo and pressure are the core's, and their checks port by ID. The window is the Avalonia shell from the first step of 2A; your app supplies the snapshot it shows.

**Stage 2B: painting app.** Keys: the app owns every key, so the shortcuts the browser takes (Ctrl+N, Ctrl+W, Ctrl+T, F11) can be used, and Alt opens the menu bar. *Import layer* and *Export PNG* use the storage provider's dialogs ([Files and autosave](4-files-and-autosave.md)); "ask the browser to warn before leaving" becomes `Window.Closing`. The layer menu opens by right-click, and by long press in the docks ([Live input](2-live-input.md#windows-own-pen-behaviours)). Also:

* **Closing with unsaved work** takes two steps: cancel the first close in `Window.Closing`, ask once, and close from code if the answer allows it. A flat PNG export cannot restore edits, so the warning stays after an export.
* **Imported images** come from Windows' decoder as premultiplied BGRA; the core is premultiplied RGBA, and the PNGs it writes are straight RGBA. Check the conversion with one half-transparent red pixel, which the core stores as (128, 0, 0, 128) and the export writes as (255, 0, 0, 128), and with a ramp of one channel. Together they catch swapped red and blue, and premultiplying twice.
* **The menu check** ("each element at its own centre" in the spec) needs two Avalonia allowances. A hit test at a menu item's centre can land on a label inside it: accept the item or anything inside it. A popup menu has its own window: hit-test within that window, not the main one.
* **Select the layer before its menu acts.** Opening a layer's menu from code can skip the event that selects the row, so a Delete deletes another layer. Select on the menu's `Opened`, and keep a test that deletes an unselected row through its menu.

**Stage 3A: compositing.** The first Windows run ([#115](https://github.com/TheSevenPens/devnotes/issues/115)) found:
* **Reuse the screen outside the stroke.** With 17 blend modes and a 12-layer document, recompositing whole dirty tiles was too slow at Fit (p95 up to 6.95 ms, against 5). Recompositing only the stroke's own area inside each dirty tile, and keeping the rest of the tile's committed screen pixels, brought it to 1.36 ms. Test it with a stroke that changes a different pixel of an already-dirty tile: a stale pixel there is the bug this invites.
* **The caches cost memory.** The cached picture below the painted layer and the screen cache, fully built for a 4000 × 3000 document, came to about 275 MiB. Specify, and report separately, the cold build time, the memory, what throws the caches away, and the warm cost per stroke ([Groups, clipping and masks](../build-a-pen-web-app/painter-depth/6-groups-clipping-and-masks.md#caching-the-picture-below-the-layer-being-painted)).
* **Merge Down over transparency** cannot always keep the picture: [Layer management](../painting-app-ui/layer-management.md#merge-down) says what it keeps.
* **One layer row**, reusable, with the layer and mask thumbnails as separate targets and the active one plainly marked; test the real pen's hover, dismissal and choice of target before sign-off.

**Stage 3 (B, C).** No change beyond the table.

**Stage 4A: documents and tabs.** Ctrl+N, Ctrl+W and Ctrl+Tab work; drop the known limitation about browser keys. Closing the window with unsaved documents asks ([Files and autosave](4-files-and-autosave.md#leaving-with-unsaved-work)).

**Stage 4B: saving and opening.** [Files and autosave](4-files-and-autosave.md) replaces the browser parts of page 16: paths instead of handles (Open recent is never hidden), a temporary file and a replace instead of `createWritable`, the thread pool instead of a worker, local app data and lock files instead of IndexedDB and Web Locks. Help → Storage shows the autosave folder and its size. Add WF1 to WF6.

**Stage 5 (A, B).** No change beyond the table.

**The tablet app.** Not planned for the Windows track yet.

## The brief

> **From December 2026, every run starts from [the foundation](foundation.md)** (decided after [devnotes #148](https://github.com/TheSevenPens/devnotes/issues/148)). The foundation is not built yet; until it is released, this brief cannot be issued. Its changes are marked *Foundation* below.

Make a brief as the [brief template](../build-a-pen-web-app/specs/brief-template.md) says, with this text in place of the template's. The placeholders are the template's; `{{APP_REPO}}` is the new repository, which Seven creates before the run.

| Placeholder | This run |
| --- | --- |
| `{{AGENT}}` | ChatGPT (Codex), on Seven's Windows PC |
| `{{APP_REPO}}` | *(the new repository)* |
| `{{MACHINE}}` | Seven's Windows PC, at his desktop, with a pen tablet attached |
| `{{EARLIER_RUNS}}` | The earlier Windows run and the web track's agent-build issues, for example #115, #61, #73, #75, #88 |

---

*Brief starts here.*

**For:** {{AGENT}}. This is a product brief. The requirements are the web track's stage specs, changed for Windows by the Windows track; this issue gives the background, says how to work and how the work will be judged, and asks for your feedback on the guide, which matters as much as the app.

### Where things are

| Name used below | Where |
| --- | --- |
| **The app repository** | [{{APP_REPO}}](https://github.com/{{APP_REPO}}): build here, and only here |
| **The Windows track** | *Build a pen Windows app*: https://docs.sevenpens.com/devnotes/windows/build-a-pen-windows-app. Start here |
| **The guide** | *Build a pen web app*: https://docs.sevenpens.com/devnotes/building-a-painting-app/build-a-pen-web-app. The Windows track says which of its pages to read, and which it replaces |
| **The specs** | [Stage specs](https://docs.sevenpens.com/devnotes/the-stages/specs), changed by [Stages and the brief](https://docs.sevenpens.com/devnotes/windows/build-a-pen-windows-app/stages) |
| **The guide repository** | [TheSevenPens/devnotes](https://github.com/TheSevenPens/devnotes): the source of both, under `docs/`. Read it; do not change it. This issue is in it, and so are your reports |
| **WinPenKit** | [TheSevenPens/WinPenKit](https://github.com/TheSevenPens/WinPenKit): pen input on Windows. Add it as a git submodule at `external/WinPenKit` and reference its projects; do not copy its code into yours. Its Scribble apps are examples to read |
| **Stroke Corpus** | [TheSevenPens/StrokeCorpus](https://github.com/TheSevenPens/StrokeCorpus): real recorded pen strokes |

### Background

The guide teaches how to build pen-aware painting apps, and it is written for AI agents as much as for people. Until now every build has been a web app. This run builds the same stages as a **Windows desktop app in C#**, with .NET 11, Avalonia and WinPenKit, to find out whether the guide's core (brushes, layers, undo, the view, compositing, files, testing) holds up away from the browser, and what a Windows app needs that the web guide never says.

### This run

A run **from the foundation**: stages 0, 1, 2A and 2B, in order, then final qualification, in the app repository. *Foundation:* the repository starts with a copy of [the foundation](https://docs.sevenpens.com/devnotes/windows/build-a-pen-windows-app/foundation): a working app around the drawing engine (the shell, WinPenKit input with its selection and diagnostics, documents, undo storage, files, the acceptance and benchmark runners) with a stand-in brush. Use its supplied parts as they are, change them only by the rules in [Changing reference code](https://docs.sevenpens.com/devnotes/how-to-use-these-notes#changing-reference-code) (own commits, logged in `FOUNDATION-CHANGES.md`), and replace its baselines only as that page says. Everything behind its engine interfaces is yours to build from the guide's text: do not reuse any web app's code, your own included.

**The goal: a complete app, meeting every criterion, with high performance, in about two hours of work.** The last Windows run took most of a day and did not finish ([devnotes #115](https://github.com/TheSevenPens/devnotes/issues/115)). A run that meets this goal becomes the basis for the Windows reference painting app ([devnotes #117](https://github.com/TheSevenPens/devnotes/issues/117#issuecomment-7732603468)). Two hours is a target, not a limit: keep going if you pass it, and say where the time went. **Speed is never traded for time.** Every speed limit stays as the guide gives it; a run that is fast to build but fails the speed gate has not met the goal.

**Keep going to the end, without stopping.** Seven is not watching each stage; he looks when the run is finished. Do not stop between steps or stages to report, summarize, ask for approval, or ask Seven to check or test something: post the step's comment and go straight on to the next step. The last run lost much of a day pausing after every stage. What to do instead of stopping:

* **A question the guide does not answer:** choose the most reasonable answer, write the choice and why in the step's comment, and carry on. It is a gap in the guide, and the comment is how it gets fixed.
* **A check you cannot make pass within an hour:** keep the failing result, open an issue in the app repository with the steps to reproduce it, and carry on. Final qualification comes back to it.
* **Something only a real pen can show:** add it to the real-pen checklist for Seven, and carry on.
* **A choice between two reasonable designs:** pick one, say which and why, and carry on.

**Stop only for a real emergency:** something that would harm Seven's PC or his work (changing a Windows setting, installing beyond the rules below, deleting or changing files outside the app repository), or something that blocks *every* remaining step and that only Seven can fix (a sign-in, a permission he must grant). Then ask once, in one comment here, and keep working on whatever is not blocked while you wait.

The run ends after step 14, the review. Stop there.

### Before you start

**Work locally, on {{MACHINE}}, not in a cloud sandbox.** The app needs a real screen, a pen tablet and Windows, so a cloud task cannot do this run. Before anything else:
- clone the app repository into a folder of its own: `git clone https://github.com/{{APP_REPO}}`, and say in your first comment where it is;
- clone the guide next to it, read-only, for the shell, the specs, the fixtures and the stroke recordings: `git clone https://github.com/TheSevenPens/devnotes`. Never commit to it;
- do all the work in the app repository's folder, build and run there, and **commit and push to its `main` branch at the end of every step**, so the repository on GitHub always matches the step's comment here. No pull requests, no other branches.

1. **Read the Windows track's [overview](https://docs.sevenpens.com/devnotes/windows/build-a-pen-windows-app)**, then [The solution](https://docs.sevenpens.com/devnotes/windows/build-a-pen-windows-app/0-the-solution) and [Stages and the brief](https://docs.sevenpens.com/devnotes/windows/build-a-pen-windows-app/stages), then the specs' [overview](https://docs.sevenpens.com/devnotes/the-stages/specs) and each stage's spec as you reach it. If this issue, the Windows track and a spec disagree, the Windows track wins over the spec on anything about the platform, and the spec wins on what to build; if something is unclear, decide, and say so in that step's comment.
2. **Note the guide commit you start from** and record it in `LAUNCHER.md`, as on the web. Note WinPenKit's commit too (the submodule records it).
3. **Keep a reading log**: which pages you read, in what order, and which you skipped.
4. **From stage 2A, the window is the ready-made [Avalonia shell](https://docs.sevenpens.com/devnotes/windows/build-a-pen-windows-app/reference-shell)**, in this repository's `docs/build-a-pen-windows-app/reference-shell/`. Copy `src/PenShell` and `src/PenShell.Conformance` into your solution unchanged, and build your app behind it. If it is wrong for your app, report it here. Change it only by the rules in [Changing reference code](https://docs.sevenpens.com/devnotes/how-to-use-these-notes#changing-reference-code), in its own commits, logged.
5. **Do not read other agents' work, and do not copy the reference code** (the shell is the one exception). Earlier runs are in {{EARLIER_RUNS}}; do not open them or their repositories. The guide's reference folders hold working JavaScript; their `test.mjs` files are the checks you port by ID ([Testing](https://docs.sevenpens.com/devnotes/windows/build-a-pen-windows-app/5-testing#the-core-checks-ported-by-id)), and their fixtures are yours to copy. Write your own implementation from the explanations. If you read a reference's code to settle a question the text leaves open, say so, and treat it as a gap in the guide. **If you are stuck on one problem for more than an hour,** you may compare with the [reference painting app](https://docs.sevenpens.com/devnotes/the-stages/reference-apps/reference-app) (stages 2A and 2B): look at how it solves that one problem, then go back to your own code (it is web code: the idea carries over, the code does not). Say so in that step's comment: what you were stuck on, for how long, what you looked at, and what the guide's text should have said. That comment is how the guide gets fixed. **Unless the brief says otherwise:** a run that is asked to build as quickly as possible may be told to use the reference app as an accelerator from the start. Then use it freely, and say in each step's comment which parts came from it.

### How to work

**Start from the guide's text, not from what you already know.** When it does not cover something, or you believe it is wrong, note that and carry on. Note too where your own knowledge of .NET, Avalonia or Windows pulled you towards a different answer from the guide's.

**Order and checks.** Follow [Implementation order and testing](https://docs.sevenpens.com/devnotes/the-stages/specs/implementation-order). In short:
- documents from 2A: the app keeps several documents, and shows one;
- the engine before the window: new engine work is built and tested from recorded samples first;
- checks by what changed: quick tests after each change, a stage's own checks and **one** speed trial at its end;
- the full **speed gate** (five trials in a row and the sustained minute) only at the end of stage 0, at the end of 2A, after a change to how frames are drawn or presented, and in final qualification;
- **an hour at most** on any speed problem: then save the failing log, open an issue in the app repository with the steps to reproduce it, and carry on.

Build the steps below in order, and get each working, with its checks passing, before the next. **Report as you go: one comment here per numbered step**: what you built; what you checked and how; the speed numbers; that step's feedback on the guide; and **the time**, as five numbers:
- **building:** writing the step's code;
- **running checks:** waiting for tests, replays and speed trials;
- **investigating:** finding the cause of a failure;
- **rework:** changing what an earlier step built;
- **elapsed:** from the step's start to its comment.

End each comment with the **running total** of elapsed time since the run began, against the two-hour goal. Without these numbers, the next run cannot be compared with this one.

**Seven's PC is shared with Seven.** Never change its display settings, or any other Windows setting, for a test. Run injected pen input only with `--inject`, after saying so in the terminal, and stop if another window comes to the front ([Testing](https://docs.sevenpens.com/devnotes/windows/build-a-pen-windows-app/5-testing#pen-input-without-a-person)). Install nothing system-wide beyond the .NET 11 SDK; target .NET 11 (`net11.0-windows`); NuGet packages are fine. If a step seems to need something more, do without it if you can and say so; ask here only if it blocks the run (see *Keep going to the end*).

**Stage 0: foundations** ([spec](https://docs.sevenpens.com/devnotes/the-stages/specs/stage-0-foundations)).

0A. **Accept the foundation.** *Foundation:* build it, launch the ordinary Release executable with no flags, and run [basic drawing acceptance](https://docs.sevenpens.com/devnotes/windows/build-a-pen-windows-app/basic-drawing-acceptance) with the stand-in brush. Report the **time to the first visible stroke**, the input API it chose, and the foundation's version. `run-checks.ps1` (show it fails on a test made to fail) and `LAUNCHER.md`.

0B. **The rendering baseline.** Your engine behind the foundation's interfaces: the 4000 × 3000 document, shown through the view, small updates, your frame loop. Basic drawing acceptance again, then the spec's checks, the speed gate with each graphics path, the baseline as the first row of the speed log, the tag `stage-0-done`.

**Stage 1: pen tester.**

1. **Pen data.** `src/Pen.App.Stage1` on stage 0's foundations. Layer 0: the readouts, the input API selector, nothing drawn. The app starts every way the stages page lists.
2. **A surface and a sharp display.** The core's surface, tile bitmaps, one device pixel per pixel, the pen landing exactly under the tip; WS1 to WS5. Add stage 1's rows to the speed log, below stage 0's baseline.
3. **Strokes and contact.** The pressure brushes, from recordings first (`--replay`), then live input with both APIs; WI1 to WI6.
4. **The rest of stage 1.** Every stage 1 check, the faults put back, one speed trial, the launcher, the tag `stage-1-done`.

**Stage 2A: painter engine.**

5. **The shell and the view.** *Foundation:* the shell and its host are already wired; check your engine behind them. Your app behind the Avalonia shell: implement `IShellApp`, add your canvas to the host, paint only on contacts the host owns. The view with every control, the pen under the tip in every view. The shell's checks (C1 to C17, K3, K4) pass.
6. **The documents and undo.** *Foundation:* the document manager and undo storage are supplied; keep or replace the storage baseline. The document manager (several documents, one shown), the layer stack, the eraser, tile undo, the layer list, the long-session undo test.
7. **Pressure and the brush keys.**
8. **Finishing 2A.** C1 to C17, K3 and K4, the combined tests (two documents among them), the speed checks including PF8, the speed gate once, stage 1's checks again, the tag `stage-2a-done`.

**Stage 2B: painting app.**

9. **Brushes and tools**, and what the shell's color picker, favorites and promoted brush settings ask of your app.
10. **The layers panel**, with undo for all of it, import and both exports.
11. **Brush settings and the rest of the app.**
12. **Finishing 2B.** C1 to C17, K3 and K4, the combined tests, one speed trial including PF8 for every brush, the earlier checks again, the tag `stage-2b-done`.

**13. Final qualification**, as [Implementation order and testing](https://docs.sevenpens.com/devnotes/the-stages/specs/implementation-order#final-qualification) describes: every stage's checks and fault proofs, recorded replay and injected pen input, and the speed gate for every stage's app, once, in a Release build. Report the time it took, and the run's total against the two-hour goal.

**14. The review**, as the web brief template's *The review* describes, with its eight headings, plus one more: **9. The Windows track** — what the web guide's pages got wrong or left out for a desktop app; what you needed from WinPenKit's documentation that the track should say itself; and which parts of the core were truly platform-free in practice.

**Tags and the real pen.** Tag each stage when its own checks pass, and carry on. A tag means "ready for final qualification", not "qualified": show each stage's qualification as *pending* in `LAUNCHER.md` until step 13 has run. Seven runs the real-pen checks for every stage at the end, from the checklist in each stage's report ([Testing](https://docs.sevenpens.com/devnotes/windows/build-a-pen-windows-app/5-testing#what-only-a-real-pen-shows)); until then, show each stage's real-pen status as *pending*.

### Your environment

You are on {{MACHINE}}. You can open windows and read the screen, so the app's `--selftest` runs for real. You cannot use the pen yourself:

- **Replay** recordings through the app's own conversion and frame loop: the main way to test.
- **Injected pen input** (`InjectSyntheticPointerInput`) reaches the Avalonia Pointer path, not Wintab.
- **Wintab** is tested by replay, and by Seven at the end.

**Recorded strokes:** read Stroke Corpus's `FORMAT.md` first. The recordings are CC BY 4.0: credit Stroke Corpus and TheSevenPens if you include any.

**The benchmark.** Speed is measured with [the benchmark](https://docs.sevenpens.com/devnotes/painting-app-ui/shell-spec/benchmark): its fixed workloads and recorded strokes (in the guide's `painting-app-ui/shell-spec/strokes/`), its definitions of a late frame, app work and pen-up cost, its proof that each stroke committed once, and its JSON result file. If the Avalonia shell includes its runner when you start, use it and build no harness of your own. If it does not yet, replay the same recordings with the same rules, and write the same result file. Either way, add `Revision` to your snapshot and call `FrameWork(ms)` after each frame, and commit every result file in `bench-results/`.

### How it will be judged

1. **Automated checks**: the web references' checks ported by ID, each shown to fail with its fault put back; the Windows checks (WA, WS, V, WI, WP and, later, WF); the app's `--selftest` and `--replay` passing at the machine's scale; the display arithmetic at all seven scales.
2. **Each spec's *How it is checked* section**, as changed by the stages page.
3. **The guide's evaluation checklist**, item by item, where it applies; say which items do not apply on Windows and why.
4. **Speed:** the performance log, in a Release build, with the display's scale and refresh rate: stage 0's baseline first, one trial for each later stage, and the speed gate at the end of stage 0, at the end of 2A and in final qualification. Every limit as the guide gives it.
5. **Time:** the total against the two-hour goal, and how it split between building, running checks, investigating and rework.
6. **`run-checks.ps1`** runs everything and exits 0, from a fresh clone (with `git submodule update --init`).
7. **The review**: how specific it is, and how useful for improving the guide.
8. **A real pen:** Seven, at the end. Say what you could not verify.
9. **[Basic drawing acceptance](https://docs.sevenpens.com/devnotes/windows/build-a-pen-windows-app/basic-drawing-acceptance)**, on every stage's ordinary app, before any speed result counts. Report the build, the component tests, ordinary drawing, speed and the physical pen separately; a run that ends with acceptance failing says so first.
