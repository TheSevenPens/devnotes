---
description: >-
  How to keep a painting app's user interface separate from what it does - three
  layers (document model, interaction model, presentation), the rules that keep
  them apart (commands, one owner for the sta
---

# Architecture: three layers

A painting app built from this guide can grow a second user interface: a [tablet app](specs/tablet-app-13.md) for a 13-inch pen display, with buttons for the left hand instead of a keyboard. It can also be built a second time on a second platform: Windows, with Avalonia, instead of the web ([#109](https://github.com/TheSevenPens/devnotes/issues/109)). Both are cheap only if what the app _does_ is kept apart from how it _looks_ and where it _runs_. This page says how, and how to check it.

**Read it before stage 2A,** where the app's structure is set, and again before building a second user interface.

## The three layers

| Layer                    | Owns                                                                                                                                                                                                                     | Knows nothing about                                              | In this guide                                                                                                      |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| **1. Document model**    | What is saved: the document's size, layers and their pixels, vector strokes, masks, undo; compositing, brushes as code that puts down marks; reading and writing files                                                   | Tools, screens, keys, touch, the platform                        | Parts 2 to 5, nearly all of it                                                                                     |
| **2. Interaction model** | How the artist works: the chosen tool, brush, color; the view's zoom, pan and rotation; the commands; which modifiers are held; what a pen stroke does with the current tool; the selection mode                         | Keys, touches, layouts, widgets, the platform's events and clock | The shortcut registry ([The app shell](../painting-app-ui/app-shell.md#the-shortcut-registry)), tools, tap-or-hold |
| **3. Presentation**      | What the artist sees and touches: the layout, widgets, menus, panels; turning the platform's events (keys, pointer, touch, WinPenKit) into the interaction model's intents, and screen positions into document positions | How tools behave, what commands do                               | The app shell, every _Painting app UI_ page                                                                        |

Each layer uses only the one below it. A second user interface is a second presentation, on the same two layers below. A second platform is a new presentation, plus whatever of layer 1 the platform does differently: drawing to the screen, saving files.

Layer 1 is the familiar one: this guide's tested code is almost all layer 1, and runs with no screen at all. **Layer 2 is the one that gets lost.** Without it, "what the E key does" and "what a stroke does when the eyedropper is held" end up written inside the desktop window's key handler, and a tablet app has to copy them, and the copies drift.

## The rules

1. **Every action is a command**, with an id, run the same way from a key, a menu item, a button, a gesture or a test. The shortcut registry of [The app shell](../painting-app-ui/app-shell.md#the-shortcut-registry) is the start; the rule is that nothing _does_ anything except by running a command (or, for drawing, by the pen calls below).
2. **The state has one owner: layer 2.** Widgets show the state and ask commands to change it. They never keep a copy: a brush size held by a slider is a brush size the other user interface cannot see (check AR4).
3. **Modifiers are held by sources, not read from the keyboard.** "Eyedropper while held" can be held by Alt, by an on-screen button under the left hand, or by a pen's barrel button. Keep, for each modifier, the set of sources holding it; it is held while the set is not empty. Releasing Alt while a finger still holds the on-screen button leaves the eyedropper on (check AR3). A single flag would release it for both.
4. **Layer 2 works in document coordinates.** Each presentation turns its own screen positions into document positions, with its own layout and the view; layer 2 never sees a screen position. The same stroke, drawn in two user interfaces with different layouts and zooms, makes the same marks (check AR1).
5. **Nothing below the top layer touches the platform.** No DOM, no `window`, no keyboard state, no layout, no clock of its own: time comes in with the input, as it does from a recording. Then layers 1 and 2 run in a test with no screen, replay recordings exactly, and move to another platform unchanged (check AR2).
6. **Tap-or-hold timing, gesture recognition and hit testing belong to the presentation.** A tap of E means "choose the eraser"; a hold means "eraser while held". The presentation decides which it was, and tells layer 2 which intent it is.

### When an undo step fails

An undo step can fail: a tile that will not decompress, storage that has gone. Layer 1 must then leave the document **exactly as it was**, with no half-undone step; say so to the artist; and keep the **older history reachable**, not stuck behind the broken step for ever. Snapshot what the step will touch, run it, and put the snapshot back if it throws. Where the broken step goes is a choice. Excalidraw moves it aside to the redo list, so the next undo reaches the step before it; the reference does the same. The three requirements are not a choice (check AR5).

## What breaks it

* **Tool behaviour in event handlers.** The desktop's key handler decides what a pen stroke does while Alt is down; the tablet app cannot reach that code.
* **State owned by widgets:** the brush size in a slider, the current layer in a list's selection.
* **The keyboard read directly** (`event.altKey`, `e.KeyModifiers`) where a held modifier is meant.
* **Screen coordinates below the top layer,** so a different layout or zoom changes the marks.
* **The clock read inside the engine,** so replay and tests differ from live drawing.
* **Dialogs as code paths:** a "save changes?" flow written inline in a menu handler, which another user interface cannot reuse. Make the flow a command that asks the presentation a question and gets an answer back.

## Checks

From the [architecture reference](reference-architecture/): a tiny document model, an interaction model, and two presentations, desktop (keys, a 300-pixel side panel, 100%) and tablet (a rail of buttons, a 120-pixel rail, 200%).

| Check | What it tests                                                                                                                                      | Catches                                                            |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| AR1   | The same work through the desktop and the tablet presentations gives the identical document and brush                                              | Screen coordinates below the top; tool behaviour in a presentation |
| AR2   | The document and interaction layers' source mentions no DOM, window, keyboard, clock or layout                                                     | The platform leaking down                                          |
| AR3   | A modifier held by a key and a button at once stays held until both let go; a held eraser leaves the chosen tool alone                             | Modifiers as one flag                                              |
| AR4   | A change made in either presentation shows in both                                                                                                 | Widgets keeping their own copy                                     |
| AR5   | An undo step that fails part-way: the document exactly as before, the failure reported, the older history still reachable, and drawing still works | Half-undone steps; an app stuck behind a broken step               |

`node test.mjs` runs all four; `node check-faults.mjs` puts five known mistakes back, and each makes its check fail.

**In your own app,** build the checks the same way:

* **AR2 in JavaScript:** keep layers 1 and 2 in their own folders and scan them, as the reference does, or give them a lint rule that forbids browser globals (ESLint's `no-restricted-globals` and `no-restricted-imports`).
* **AR2 in C#:** put layers 1 and 2 in a project that does not reference Avalonia, so the compiler refuses. PenDynamicsPaint, an earlier Avalonia painting app of Seven's, checks it with reflection instead: its `FrameworkIndependenceTests` fails if any type in its drawing and document namespaces mentions an Avalonia type anywhere in its shape, because "a convention that nothing checks is a convention that lasts until the next hurry".
* **AR1 is the real test of separation:** drive the same scripted session through two presentations. Until a second user interface exists, drive layer 2 directly from a test, with no presentation at all.

## Precedents

Seven's Windows projects already follow this shape, and show where it gets hard:

* **WinPenKit:** a core that delivers pen points in one form, and a small adapter per framework (WinForms, WPF, Avalonia, WinUI 3).
* **StrokeKit:** its drawing core "knows nothing about a windowing framework", draws into surfaces with no display, and Avalonia enters "at exactly one boundary, in the other project, and that boundary is small on purpose".
* **PenDynamicsPaint:** layer 1 is kept free of Avalonia and checked, as above. But in that app keys, undo and tool switching are handled in the main window's key handler: layer 2 is missing, which is the part a tablet app would have had to copy. This page exists to make that layer explicit.

## In the stages

* **2A** builds the shell and the shortcut registry: that is where layer 2 starts. Put layers 1 and 2 under `shared/` from the first stage, presentation code in each stage's own folder, and add AR2 to the checks.
* **Every stage after it** adds its tools and commands to layer 2, not to the shell.
* **The** [**tablet app**](specs/tablet-app-13.md) is a new presentation on the same layers. Anything it has to change below the top layer is recorded as a finding: the measure of how separate they really were.
