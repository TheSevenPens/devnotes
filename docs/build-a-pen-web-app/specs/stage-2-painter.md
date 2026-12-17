---
description: >-
  Stage 2 of the agent-build exercise, a small painting app, built in two parts
  - 2A, the painter's engine with plain controls, and 2B, the full app on top of
  it. What the finished app is for, and how t
---

# Stage 2: painter

**Starts from:** your own `stage-1-done` tag ([how stages build on each other](./#how-the-stages-build-on-each-other)) · **Guide:** [Part 2](../painter/), on top of Part 1

## What it is for

Stage 1 proved the pen kernel. Stage 2 builds a real painting app on top of it, the kind someone could actually sketch and ink in with a drawing tablet. **Its feature list is deliberately large.** A thin painter would just be stage 1 with more controls, and would find nothing new. The features are chosen because each one exercises something a real painting app needs, and several are **not yet covered by the guide**. Where you have to work something out that the guide does not explain, that is a finding: report it.

The user is someone with a drawing tablet who wants to sketch and paint in the browser, and expects it to behave like the painting apps they know (Krita, Clip Studio Paint, Procreate).

**The workflow the finished app must support, start to finish:** import a sketch, lower its opacity, lock that layer, ink on a new layer above it, erase and fix mistakes, hide the sketch, and export the ink as a PNG with a transparent background.

## Two parts

Stage 2 is built in two parts, one after the other, each with its own folder, checks, report and tag:

| Part   | Spec                                                   | What gets built                                                                                                                                                                                                              | Guide                                                                           |
| ------ | ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| **2A** | [Stage 2A: painter engine](stage-2a-painter-engine.md) | The engine on a 4000 × 3000 document: the view (pan, zoom, rotate, flip, exact 100%), layers with a real eraser, undo that stores tiles, and the pressure pipeline (curve, smoothing, taper). Plain controls: no design work | [Part 2](../painter/), pages 1 to 3, and the Round brush and Eraser from page 4 |
| **2B** | [Stage 2B: painting app](stage-2b-painting-app.md)     | The full app on that engine: every brush, the brush settings panel with its curve editor and preview, the color picker, the full layers panel, import and export, and the workflow above                                     | [Part 2](../painter/) page 4, and [Painting app UI](../../painting-app-ui/)     |

Why two parts:

* **A clean stopping point.** 2A is the hard engine work. Finishing it, with every check passing and its own tag, before any panel is built means the UI is built on something already proven, and a bug in 2B cannot hide in the engine.
* **Separate feedback.** 2A's findings are about the core of Part 2. 2B's are about the _Painting app UI_ pages and the parts this spec leaves to you on purpose. Kept apart, each points at the right pages.

**No one tests with a pen between the parts.** The exercise is that nothing needs a person during a stage. 2A ends when its automated checks pass; 2B starts from its tag straight away. A person runs the real-pen tests for every part at the end of the run (see [Tags and the real-pen tests](./#tags-and-the-real-pen-tests)).

**2B keeps 2A working.** 2A's engine lives in `shared/`, and `stage-2a/` keeps its plain page. At the end of 2B, rerun 2A's checks and stage 1's: a change made for the app that breaks the engine shows up there.

## What carries over from stage 1, and what does not

Stage 1 drew into a float buffer the size of the window. Stage 2 cannot: a float layer at 4000 × 3000 is 192 MB, and three of them with undo would not fit. So:

* **Carries straight over:** `shared/input/` (pointer events, contact, coalesced samples), `shared/display/` (canvas sizing, mapping), `shared/replay/` (recordings) and `shared/brush/` (dab placement and spacing).
* **New beside it:** an 8-bit premultiplied document of several layers, with a separate float mask for the stroke in progress and tiles for bookkeeping ([Layers, eraser and undo](../painter/2-layers-and-undo.md)). Put it in `shared/document/`. Stage 1 keeps its float surface; there is no need to rewrite stage 1 to use the new document.

## Known limitations

What an artist will miss after stage 2, and where it is planned. 2A and 2B each list their own.

* **No saving.** Export makes a flat PNG; layers and history are lost when the tab closes (2B warns before leaving). A later stage.
* **Layers combine only as "normal", at an opacity.** No blend modes, groups, clipping or masks: stage 3A.
* **Brushes only add or remove paint.** No smudge, dynamics beyond pressure, tips or stabiliser: stage 3B.
* **No selections or transforms**, and no fill bucket: stage 3C.
* **Touch does nothing.** A later stage.

## Left out of both parts

Touch (ignored entirely; [devnotes #71](https://github.com/TheSevenPens/devnotes/issues/71)), selections, masks and transforms, layer groups and blend modes other than normal, flood fill, smudge, saving and loading a layered file, autosave, custom brush tips and presets, user mapping of pen buttons, a live pressure graph (that is a diagnostic, and belongs in stage 1).
