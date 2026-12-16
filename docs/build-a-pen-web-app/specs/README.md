---
description: The specs for the agent-build exercises - what each stage must deliver, how the repository is laid out, how stages build on each other, and how each build records what it was made from.
---

# Stage specs

The guide teaches **how** to build a pen app and **why**. A spec says **exactly what one exercise must deliver**: the screens, every control and what it does, what is deliberately left out, and how the result is checked.

They are written for the agent-build tests (an AI agent given a brief and the guide), and work just as well for a person. They exist for two reasons:

* **The agent's time should go into the pen work, not into designing a UI.** Without a spec, every agent invents its own layout, and reviews get spent on layout and taste instead of on pen input, rendering and speed.
* **Builds should be comparable.** Two agents given the same spec can be judged against the same list.

## The window is given

From stage 2A, the app's window is **not** built by the agent. Each platform has a ready-made **shell**, built to [the shell spec](../../painting-app-ui/shell-spec/README.md): the menu bar, tab strip, docks, status bar, menus, flyouts, dialogs, keys and themes. The agent copies it into the repository and builds the app behind it, through [the contract between the shell and the app](../../painting-app-ui/shell-spec/contract.md).

| Platform | Shell | Its checks |
| --- | --- | --- |
| Web | [The web shell](../reference-shell/README.md): copy `src/` (not `demo-app.js` or `gallery.js`) into `shell/src/`, and the spec's three JSON files into `shell/spec/` | `conformance.mjs --root <the repository> --page /stage-2b/ --tokens <the repository>/shell/spec/tokens.json --stage 2B` |
| Windows | [The Avalonia shell](../../build-a-pen-windows-app/reference-shell/README.md): reference `PenShell`, and `PenShell.Conformance` from the tests | `Checks.Run` on the app, for each id in `Checks.Ids` (C1 to C17, K3, K4) |

**The benchmark comes with the shell,** from stage 0 ([The benchmark](../../painting-app-ui/shell-spec/benchmark.md)): fixed recorded strokes, a replay that plays them into the canvas, and a runner that measures every workload the same way and writes one JSON result file. Do not build your own speed harness.

| Platform | Copy | Run |
| --- | --- | --- |
| Web | `bench.mjs` into `shell/` (its `src/` files come with the shell's), and the spec's `benchmark.json` and `strokes/` into `shell/spec/` | `node shell/bench.mjs --root . --page /stage-2b/ --spec shell/spec/ --stage 2B` (add `--gate` for five trials in a row) |
| Windows | To come: the same benchmark in the Avalonia shell | Until then, the track's own speed checks |

Your app adds two things to the contract for it: `revision` in the snapshot, and `shell.frameWork(ms)` after each frame it draws. Commit each result file in `bench-results/`, and link it in the step's comment: report speed as the result file, not only as prose.

The rules:
* **Do not change the shell's files.** If it is wrong for your app, or a check fails because of the shell, say so in the step's comment and on [devnotes #117](https://github.com/TheSevenPens/devnotes/issues/117). The fix goes into the shell, for everyone.
* **C1 to C15 pass at the end of every stage from 2A,** with your app behind the shell, in both themes. They are part of the stage's checks.
* **The shell is the one piece of the guide's code you use.** The rule below against using reference apps still holds for everything else, with one release: after an hour stuck on one problem, you may compare with the [reference painting app](../reference-app/README.md), and say so in the step's comment (the brief says how). A run whose brief asks for speed may instead be told to use the reference app from the start, as an accelerator.
* **Stage 1 has no shell.** It is a single page with its own small layout, as its spec says.

| Spec | What gets built | Purpose |
| --- | --- | --- |
| [Stage 0: foundations](stage-0-foundations.md) | A test bench: pen samples recorded and replayed through a view, and the full document on screen | Measure the drawing path on a bare document, before any feature exists, as the baseline for every later stage |
| [Stage 1: pen tester](stage-1-pen-tester.md) | A page that shows whether a pen works, and what it sends | Prove the pen kernel: input, contact, mapping and rendering, fast and reliable |
| [Stage 2: painter](stage-2-painter.md), in two parts: | A small painting app | Use a real app to find what the guide is missing. Its feature list is large on purpose |
| ↳ [2A: painter engine](stage-2a-painter-engine.md) | The engine on a 4000 × 3000 document, with plain controls | Prove the view, layers, undo and pressure before any app is built on them |
| ↳ [2B: painting app](stage-2b-painting-app.md) | The full app on that engine | Find what the *Painting app UI* pages and the brush pages are missing |
| [Stage 3: a painter's depth](stage-3-painter-depth.md) (**draft**), in three parts: | Compositing, brushes that move paint, selections | The depth artists expect from Krita, Clip Studio Paint or Procreate |
| ↳ [3A: compositing](stage-3a-compositing.md) | Blend modes, groups, clipping, masks, adjustment layers | |
| ↳ [3B: brushes that move paint](stage-3b-brushes-that-move-paint.md) | Smudge and mixing, dynamics, tips and textures, stabiliser, symmetry | |
| ↳ [3C: selections and transforms](stage-3c-selections-and-transforms.md) | Selecting, painting inside a selection, transforms, fill | |
| [Stage 4: documents](stage-4-documents.md) (**draft**), in two parts: | Several documents, and a file format | Make the app somewhere work can live |
| ↳ [4A: documents and tabs](stage-4a-documents-and-tabs.md) | New documents in pixels, tabs, unsaved changes, reference images | |
| ↳ [4B: saving and opening](stage-4b-saving-and-opening.md) | The app's format as OpenRaster; Save, Open, recent; autosave and recovery | |
| [Stage 5: vector layers](stage-5-vector-layers.md) (**draft**), in two parts: | Vector layers as in Clip Studio Paint | Inking: lines that stay lines |
| ↳ [5A: vector layers and the vector eraser](stage-5a-vector-layers-and-erasers.md) | Vector strokes with every brush, the eraser's three modes, saving as strokes | |
| ↳ [5B: editing vector strokes](stage-5b-editing-vector-strokes.md) | Shapes, object and control point tools, Connect, Simplify, fill up to the vector path | |
| [Final qualification](implementation-order.md#final-qualification) | Nothing new: every stage's checks, fault proofs and speed gate, run once at the end | Prove the whole run, without running the most expensive checks after every stage |
| [The tablet app, 13-inch](tablet-app-13.md) (**draft**) | A second, separate app on the same core, for a 13-inch pen and touch display | Prove the user interface is separate from the core ([Architecture](../architecture.md)) |

A brief (a GitHub issue) gives the background, links the specs, says how the work will be judged, and asks for a review of the guide at the end. Briefs are made from the [brief template](brief-template.md). The spec is the requirement. If the brief and the spec disagree, ask.

## How the stages build on each other

**The order to build them in, and when to run which checks,** is on [Implementation order and testing](implementation-order.md). In short: documents from 2A, each stage's own checks and one speed trial at its end, stage 0 first as the baseline, and the full speed gate at the end of stage 0 and 2A and again in final qualification.

**Each stage continues from the agent's own previous stage.** 2A starts from the agent's stage 1 code at its `stage-1-done` tag, and 2B from 2A's `stage-2a-done`; each adds to what is there. The brief names the tag to start from. The rules:

* Reuse only **your own** earlier code, never another agent's and never the guide's reference apps (the shell is the one exception: [The window is given](#the-window-is-given)).
* If you find a bug in an earlier stage, fix it openly: say what it was in that stage's comment, and rerun that stage's checks.
* Now and then, when Part 1 of the guide has changed a lot, a brief asks for a **fresh run** from nothing instead. It will say so.

## The repository

One repository per agent, used for every stage, laid out the same way:

```
index.html             the launcher: lists every stage built so far (never an app)
stage-1/
  index.html           the stage 1 app
  ...                  its tests and its checks report
stage-2a/
  index.html           the painter engine, with plain controls
  ...
stage-2b/
  index.html           the painting app
  ...
shell/                 the ready-made shell, copied unchanged: shell/src/, and the spec's files in shell/spec/
shared/                code used by more than one stage (see below)
test/                  the test harness: self-test runner, trusted pen input, speed timing
README.md              what this is, how to run it, how to run the checks
```

### Tags and the real-pen tests

**Tag the end of each stage** (`stage-1-done`, `stage-2a-done`, `stage-2b-done`) at the commit where its automated checks all pass, and start the next stage from there straight away.

**No person takes part during a run.** The real-pen tests for every stage are run by a person **at the end**, after the last stage. Until then the launcher shows each stage's real-pen status as *pending*. If the real-pen tests find a problem, fix it on top of the last stage, say which stage it belongs to, rerun every stage's automated checks, and move nothing back: the tags stay where they were, as the record of what each stage first delivered.

### The launcher

`index.html` at the top lists, for each stage built so far:

* its number and name, and a link to the app;
* its status: automated checks passed or not; real-pen test passed, failed or pending;
* its known limitations, from its spec ([below](#known-limitations));
* links to its self-test and its checks report;
* the tag it ended at;
* **where it came from:** the brief it was built from (a link to the issue), its spec, every guide page used (linked), and the **devnotes commit** the agent worked from, with the guide links pointing at that commit. The guide keeps changing; this way the exact text that produced each build can always be found.

Each stage updates the launcher when it finishes, and the checks confirm every link on it works.

### Shared code

Shared code is organised like the guide, so each file maps to a page:

| Folder | Holds | Guide |
| --- | --- | --- |
| `shared/input/` | Pointer events, contact per sample, coalesced samples, capture and cancel | [Layer 6](../6-live-input.md) |
| `shared/display/` | Canvas sizing in device pixels, client ↔ canvas mapping | [Layer 3](../3-display.md) |
| `shared/surface/` | Pixel buffers, dab rasterisation, compositing | [Layers 1 and 2](../1-surface.md) |
| `shared/brush/` | Dab placement, spacing, opacity and flow | [Layer 5](../5-brush-engine.md) |
| `shared/pressure/` | Pressure curves and smoothing | [Pressure and smoothing](../painter/3-pressure-and-smoothing.md) |
| `shared/view/` | Pan, zoom, rotate, flip; screen ↔ document | [The view](../painter/1-view.md) |
| `shared/document/` | The 8-bit layer stack, the stroke mask, tiles, undo | [Layers, eraser and undo](../painter/2-layers-and-undo.md) |
| `shared/color/` | Color conversions (RGB, HSV, OKLCH); no picker | [Color picker](../../painting-app-ui/colour-picker.md) |
| `shared/replay/` | Loading Stroke Corpus and other recordings, replaying them | [Layer 4](../4-recordings.md) |

Two rules make this work:

* **Shared modules hold no UI.** No DOM controls, no layout. They can be tested without a page.
* **A stage folder holds only that stage's UI and the wiring** between shared modules.

A change made for a later stage that breaks an earlier one then shows up when the earlier stage's checks run again, which they must at the end of every stage.

### Known limitations

Every stage builds only part of a painting app, and an artist trying it brings expectations from the apps they use. So **every spec has a section called *Known limitations***: what someone used to Krita, Clip Studio Paint, Photoshop or Procreate will find missing or different at the end of that stage, and which later stage (if any) is planned to deal with it.

The app shows them too: the launcher's entry for each stage lists them, and each stage's page has a short note or *About* panel saying the same. A tester should never have to discover a limitation by losing work.

### Every page

* An explicit document skeleton: doctype and both tags of `html`, `head` and `body` ([Before anything else](../0-is-pen-data-arriving.md#before-anything-else-the-page-and-how-it-is-opened)).
* Checks that the page starts every way it is opened, including through the development server you use and GitHub Pages ([E1–E4](../7-verifying.md#the-page-starts-the-way-it-is-opened)).
* Target browser: Chrome (Chromium) on Windows and macOS.

## Reporting

For each stage (2A and 2B count as stages), one comment on the brief's issue: what was built, what was checked and how, the speed numbers, and feedback on the guide. Then a final comment. Report script-made, trusted (DevTools Protocol), injected, recorded and real-pen results separately; say which is which.

### How the combined tests are written

Each spec lists *tests that combine features*. The Windows track's run through every stage ([devnotes #115](https://github.com/TheSevenPens/devnotes/issues/115)) found the same five weaknesses in such tests, whatever the feature. Write every combined test to avoid them:

* **Find controls by name, not by position.** Two tests took the last slider in the brush panel to be Hardness, and broke when a slider was added below it. Look a setting up by its name or id.
* **Check a sequence, not only the end.** A picture checked once, at the end, cannot show a stale cache or a preview that changed the layer. Where a feature has a preview, check with expected pixels after each step of: preview, cancel, a second edit, undo.
* **Compare every partial redraw with a full one.** When an edit redraws only part of the picture (the tiles a stroke touched, one segment of a vector stroke, the span an eraser cut), redraw the whole layer from scratch afterwards and compare, pixel for pixel. Do it again after undo and after redo. This is called an **oracle**: a slow, simple way to get the right answer, kept only to check the fast one.
* **Check the data and the pixels separately.** Pixels can match while the data is wrong: a vector stroke stored a little off its line, a layer in the right place in the picture but the wrong place in the tree. Check the stroke's points, the tree or the history on their own, then the pixels.
* **Prove the work was done.** A check that something stayed the same passes when nothing happened. Check first that the action took place (a history step added, tiles changed), then what it did. For speed tests, [Performance](../performance.md#keeping-speed-tests-honest) says how.

### Checks in any test harness

The guide's reference checks run on Node and Playwright, but nothing requires them. What a check needs is the browser behaviour underneath, which any harness that drives Chrome through the DevTools Protocol can reach (one Gemini run used .NET and raw DevTools Protocol, with no Node on the machine):

* **Display scales:** launch Chrome with `--force-device-scale-factor` at each scale; emulating a scale inside one launch is not the same.
* **Trusted pen input:** `Input.dispatchMouseEvent` with `pointerType: "pen"`, pressure and tilt, through the DevTools Protocol.
* **Startup (E1 to E4):** open the page every way it is opened, and check the bytes the development server and the static host actually send.
* **Screenshots:** `Page.captureScreenshot` at the device scale, compared pixel for pixel.
* **Fault proofs:** copy the app to a temporary folder, put one known mistake back with a text replacement, run the checks, and expect the named check to fail.
