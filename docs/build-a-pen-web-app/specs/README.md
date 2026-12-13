---
description: The specs for the agent-build exercises - what each stage must deliver, how the repository is laid out, how stages build on each other, and how each build records what it was made from.
---

# Stage specs

The guide teaches **how** to build a pen app and **why**. A spec says **exactly what one exercise must deliver**: the screens, every control and what it does, what is deliberately left out, and how the result is checked.

They are written for the agent-build tests (an AI agent given a brief and the guide), and work just as well for a person. They exist for two reasons:

* **The agent's time should go into the pen work, not into designing a UI.** Without a spec, every agent invents its own layout, and reviews get spent on layout and taste instead of on pen input, rendering and speed.
* **Builds should be comparable.** Two agents given the same spec can be judged against the same list.

| Spec | What gets built | Purpose |
| --- | --- | --- |
| [Stage 1: pen tester](stage-1-pen-tester.md) | A page that shows whether a pen works, and what it sends | Prove the pen kernel: input, contact, mapping and rendering, fast and reliable |
| [Stage 2: painter](stage-2-painter.md) | The core of a small painting app | Use a real app to find what the guide is missing. Its feature list is large on purpose |

A brief (a GitHub issue) gives the background, links one spec, and says how the work will be judged. The spec is the requirement. If the brief and the spec disagree, ask.

## How the stages build on each other

**Each stage continues from the agent's own previous stage.** Stage 2 starts from the agent's stage 1 code, at the commit that passed the real-pen test, and adds to it. The brief names that commit's tag. The rules:

* Reuse only **your own** earlier code, never another agent's and never the guide's reference apps.
* If you find a bug in an earlier stage, fix it openly: say what it was in that stage's comment, and rerun that stage's checks.
* Now and then, when Part 1 of the guide has changed a lot, a brief asks for a **fresh run** from nothing instead. It will say so.

## The repository

One repository per agent, used for every stage, laid out the same way:

```
index.html             the launcher: lists every stage built so far (never an app)
stage-1/
  index.html           the stage 1 app
  ...                  its tests and its checks report
stage-2/
  index.html           the stage 2 app
  ...
shared/                code used by more than one stage (see below)
test/                  the test harness: self-test runner, trusted pen input, speed timing
README.md              what this is, how to run it, how to run the checks
```

**Tag the end of each stage** (`stage-1-done`, `stage-2-done`) at the commit the real-pen test was run on.

### The launcher

`index.html` at the top lists, for each stage built so far:

* its number and name, and a link to the app;
* its status: automated checks passed or not; real-pen test passed, failed or pending;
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
| `shared/replay/` | Loading Stroke Corpus and other recordings, replaying them | [Layer 4](../4-recordings.md) |

Two rules make this work:

* **Shared modules hold no UI.** No DOM controls, no layout. They can be tested without a page.
* **A stage folder holds only that stage's UI and the wiring** between shared modules.

A change made for stage 2 that breaks stage 1 then shows up when stage 1's checks run again, which they must at the end of every stage.

### Every page

* An explicit document skeleton: doctype and both tags of `html`, `head` and `body` ([Before anything else](../0-is-pen-data-arriving.md#before-anything-else-the-page-and-how-it-is-opened)).
* Checks that the page starts every way it is opened, including through the development server you use and GitHub Pages ([E1–E4](../7-verifying.md#the-page-starts-the-way-it-is-opened)).
* Target browser: Chrome (Chromium) on Windows and macOS.

## Reporting

For each stage, one comment on the brief's issue: what was built, what was checked and how, the speed numbers, and feedback on the guide. Then a final comment. Report script-made, trusted (DevTools Protocol), injected, recorded and real-pen results separately; say which is which.
