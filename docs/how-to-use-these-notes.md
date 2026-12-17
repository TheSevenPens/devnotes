---
description: >-
  Three ways an agent can use the dev notes - learn from them, adapt the
  finished app into something else, or keep most of it and rebuild one part -
  with what to read, what to take as it is, what may ch
---

# How to use these notes

The dev notes hold three things: **the pedagogy** (the pages, which explain why as well as what), **the reference code** (the reference apps, the shells, WinPenKit, [the foundation](build-a-pen-windows-app/foundation.md)), and **the checks** (each stage's tests, [basic drawing acceptance](build-a-pen-windows-app/basic-drawing-acceptance.md), [the benchmark](painting-app-ui/shell-spec/benchmark.md)). How much of each you use depends on what your person asked for. There are three paths.

| Path                          | Your person wants                                                                           | The pages                | The reference code        | The checks                          |
| ----------------------------- | ------------------------------------------------------------------------------------------- | ------------------------ | ------------------------- | ----------------------------------- |
| **1. Learn**                  | To understand the field, a lesson or curriculum, or an app built from first principles      | Everything you need      | To look at, not to copy   | To prove what you built             |
| **2. Adapt**                  | Something else built from the finished app: a whiteboard, a note-taking app, a diagram tool | Where you change things  | Taken whole, then changed | Kept, and extended to the new app   |
| **3. Extend or re-architect** | The same app, with one part rebuilt or added: a new CPU, a new pen API, a new kind of layer | For the part you rebuild | Kept, except that part    | The guardrails for the rebuilt part |

Paths 2 and 3 can run in sequence: someone adapting the app into a whiteboard may find that one part of the foundation has to be rebuilt, and switch to path 3 for that part.

## Path 1: learn

**The notes are the product.** Use this path to teach your person (an overview, a lesson plan, a curriculum, slides, a small demo), or to build an app from the text alone, the way the agent runs on the [stage specs](build-a-pen-web-app/specs/) do.

* **Read:** the [Vision](vision.md), then the map on the [front page](./#a-map-of-the-dev-notes), in order, to the depth asked for.
* **Take as it is:** nothing. Pen recordings and test fixtures may be copied.
* **Change:** everything is yours to write.
* **Log:** where the text was missing something, or you had to read reference code to settle a question, report it on [the dev notes' issues](https://github.com/TheSevenPens/devnotes/issues). Those gaps are how the pages improve.

This path is slower than the other two. It is the right one when your person wants to learn, or when the point is to test whether the pages teach well enough on their own.

## Path 2: adapt

**Start from the whole built app and turn it into something else.** A painting app already solves pen input, the view, documents, undo, files and fast drawing. A whiteboard, a note-taking app or a diagram tool needs most of that, and gets it for free.

* **Read:** [Architecture: three layers](build-a-pen-web-app/architecture.md) first. It says which parts know about painting and which do not. Then the pages for the parts you change.
*   **Take as it is:** the general-purpose parts:

    | Usually kept                                                                             | Usually changed                                                                |
    | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
    | Pen input and its selection and diagnostics (WinPenKit on Windows); recording and replay | The tools and what a stroke does with them                                     |
    | The view: zoom, pan, rotation, the pen under the tip                                     | The brushes and the brush settings panel                                       |
    | Documents and tabs; undo storage; atomic writes, autosave and recovery                   | The layer types and the layers panel                                           |
    | Tiled surfaces; the frame loop; the benchmark and acceptance runners                     | The shell's docks and their panels; the file format's content (not its saving) |
    | Commands, the shortcut registry, modifiers held by sources                               | The look                                                                       |
* **Change:** anything, by the rules under [Changing reference code](how-to-use-these-notes.md#changing-reference-code) below.
* **Log:** each change to a supplied part, as below; and, in your review, which parts carried over unchanged and which had to change. That tells the next person how general the app really is.

## Path 3: extend or re-architect

**Keep most of what is built, and rebuild or add one part.** Examples:

* **A new platform under the same app:** Windows on ARM64, where some low-level code (input timing, graphics paths, memory layout) may have to be written again.
* **A new pen API or framework:** a different input stack under the same engine.
* **A new kind of content:** a signed distance field layer beside the raster and vector layers.
* **A faster engine:** a run that rebuilds the foundation in search of more speed (a _foundation run_, on [the foundation page](build-a-pen-windows-app/foundation.md#the-guide-still-teaches-the-foundation)).
* **Read:** the pages for the part you rebuild, as in path 1. This is where the pedagogy matters: the reference code shows one answer, and the pages explain the problem well enough for you to find another.
* **Take as it is:** everything except that part.
* **Change:** that part, behind its interface, and anything else only by the rules below.
* **Log:** as below, plus the before and after numbers on the same workloads for anything rebuilt for speed.

The checks are what keeps path 3 honest. The rebuilt part passes the same tests as the part it replaces, and the whole app passes basic drawing acceptance and the benchmark again.

**Path 3 needs real boundaries.** A part can only be rebuilt alone if the rest of the app reaches it through an interface, not through its internals. A distance field layer only slots in if the layer tree, compositing, undo and the file format work with _a layer that follows a contract_, not with a fixed list of raster and vector. When you find a place where the boundary is missing, adding it is part of the work: say so in your review, so it is added upstream.

## Changing reference code

You may change the supplied code. You may have found a bug, or the platform you run on may need something the reference did not. What matters is that the change can be found, judged and brought back.

1. **Start from a version.** Supplied code comes in at a tagged version, in its own folder (for the Windows foundation, `foundation/`). Record the version.
2. **Keep changes apart.** Each change to supplied code goes in its own commit, touching only that code, never mixed with app changes.
3. **Log each change** in `FOUNDATION-CHANGES.md` (or, for other supplied code, a section of your review): what changed, why, the test that shows the problem, and for a speed change the before and after numbers.
4. **Keep the tests.** The supplied tests still pass after your change. You may add tests, and fix a test that is wrong (with the reason in the log). Do not weaken or remove one.
5. **The judging tools stay as they are.** [Basic drawing acceptance](build-a-pen-windows-app/basic-drawing-acceptance.md) and [the benchmark](painting-app-ui/shell-spec/benchmark.md) runners are how runs are compared. If one is wrong, fix it and log it like any other change, but the run is also judged with the unchanged version.

**After the work,** every logged change is sorted into one of three:

| The change is                                                          | It goes                                                                                                |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| **A fix**                                                              | Back into the reference code, for everyone                                                             |
| **A platform difference** (ARM64, another OS version, another pen API) | Back behind a platform check if it is small; otherwise kept as a named variant beside the main version |
| **An experiment**                                                      | Stays in the work's own repository, with the log pointing to it                                        |

Nothing is lost: the work's repository is kept, and the log links every change to its commit.

## Telling a run which path it is on

A brief or a person's request should say which path, and for path 3 which part. When it does not, choose from what was asked: _"teach me"_ or _"build it from the notes"_ is path 1; _"make me a whiteboard"_ is path 2; _"it needs to run on ARM"_ or _"add a new kind of layer"_ is path 3. Say which you chose.
