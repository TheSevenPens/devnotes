---
description: The template for the GitHub issue that briefs an AI agent to build from the guide. Fill in the table at the top, keep one of the two run paragraphs, and post the rest as the issue.
---

# Brief template

This is the brief given to an AI agent for an agent-build run: one GitHub issue in the devnotes repository, which the agent reads, builds from and reports on. The [stage specs](README.md) are the requirements; the brief says how to work and how the work will be judged.

**To make a brief:**

1. Fill in the table below. Everything that changes from run to run is in it, and nowhere else.
2. In *This run*, keep one of the two paragraphs (fresh, or continuing) and delete the other.
3. Copy everything from the line *Brief starts here* to the end into a new issue. Replace each `{{NAME}}` with its value from the table.
4. **If the run needs a new repository, give Seven the commands to make it,** filled in, with the brief. Agents usually cannot create repositories on Seven's account, and making one by hand is slow. With the [GitHub CLI](https://cli.github.com) signed in:

   ```
   gh repo create {{APP_REPO}} --public --add-readme
   gh api -X POST repos/{{APP_REPO}}/pages -f "source[branch]=main" -f "source[path]=/"
   ```

   The second line turns on GitHub Pages, for a run whose app is a web page; it then serves what is on `main`.

| Placeholder | What it is | Example |
| --- | --- | --- |
| `{{AGENT}}` | The agent and where it runs | Google Gemini, in Antigravity |
| `{{APP_REPO}}` | The repository the agent builds in, `owner/name` | TheSevenPens/antigravity-webpendemo-2 |
| `{{MACHINE}}` | The machine it runs on | Windows, with Chrome |
| `{{EARLIER_RUNS}}` | Issues of earlier runs, which the agent must not read | #61, #73, #75, #88 |
| `{{START_TAG}}` | Continuing runs only: the agent's own tag to start from | stage-2a-done |
| `{{STAGES}}` | Continuing runs only: the stages to build in this run | 2B |
| `{{GOAL}}` | Optional: a time goal for the run, or delete its paragraph | about two hours of work |

The repositories, the guide's site and the recordings are named once, in the brief's first section, and called by those names after that (*the app repository*, *the guide*). To move a brief to another agent's repository, change `{{APP_REPO}}`; nothing else in the text names it.

---

*Brief starts here.*

**For:** {{AGENT}}. This is a product brief. The requirements are the stage specs in the guide; this issue gives the background, says how to work and how the work will be judged, and asks for your feedback on the guide, which matters as much as the app.

## Where things are

| Name used below | Where |
| --- | --- |
| **The app repository** | [{{APP_REPO}}](https://github.com/{{APP_REPO}}): build here, and only here |
| **The guide** | *Build a pen web app*: https://docs.sevenpens.com/devnotes/building-a-painting-app/build-a-pen-web-app |
| **The guide repository** | [TheSevenPens/devnotes](https://github.com/TheSevenPens/devnotes): the guide's source, under `docs/`. Read it; do not change it. This issue is in it, and so are your reports |
| **The specs** | [Stage specs](https://docs.sevenpens.com/devnotes/the-stages/specs) (source: `docs/build-a-pen-web-app/specs/`) |
| **Stroke Corpus** | [TheSevenPens/StrokeCorpus](https://github.com/TheSevenPens/StrokeCorpus): real recorded pen strokes ([browse](https://thesevenpens.github.io/StrokeCorpus/)) |

## Background

The guide teaches how to build pen-aware web apps, and it is written for AI agents as much as for people. Each time an agent builds from it, we learn where it falls short, and fix it. The specs describe three stages, each built on the one before, after a stage 0 that lays their foundations:

- **Stage 0: foundations.** Not an app: pen samples in one format, recorded and replayed through a view, and the full 4000 × 3000 document on screen with a speed baseline, measured before any feature exists.
- **Stage 1: a pen tester.** A page that shows whether a pen works and what it sends. It proves the pen kernel: input, contact, mapping, rendering, speed.
- **Stage 2A: a painter engine.** A 4000 × 3000 document you can pan, zoom, rotate and flip, with layers, a real eraser, undo, and pressure processed the way artists expect. Plain controls.
- **Stage 2B: a painting app.** The full app on that engine. Its feature list is **large on purpose**, to find what the guide is missing. Several features are not explained by the guide yet; building them anyway, and reporting what you had to work out, is part of the job.

## This run

*(Keep one of these two paragraphs.)*

**A fresh run.** You build every stage from nothing, in order, in the app repository, which is empty. This tests the whole guide end to end, as it is now.

**A continuing run.** You build stage(s) {{STAGES}}, starting from your own earlier work at the tag `{{START_TAG}}` in the app repository. Read your earlier stages' comments first. If you find a bug in an earlier stage, fix it openly: say what it was, and rerun that stage's checks.

*(Optional; delete it if the run has no time goal.)* **The goal: a complete app, meeting every criterion, in {{GOAL}}.** It is a target, not a limit: keep going if you pass it, and say where the time went. Speed is never traded for time: every speed limit stays as the guide gives it.

**Keep going to the end, without stopping.** Seven is not watching each stage; he looks when the run is finished. Do not stop between steps or stages to report, summarize, ask for approval, or ask Seven to check or test something: post the step's comment and go straight on to the next step. What to do instead of stopping:

* **A question the guide does not answer:** choose the most reasonable answer, write the choice and why in the step's comment, and carry on. It is a gap in the guide, and the comment is how it gets fixed.
* **A check you cannot make pass within an hour:** keep the failing result, open an issue in the app repository with the steps to reproduce it, and carry on. Final qualification comes back to it.
* **Something only a real pen can show:** add it to the real-pen checklist for Seven, and carry on.
* **A choice between two reasonable designs:** pick one, say which and why, and carry on.

**Stop only for a real emergency:** something that would harm Seven's machine or his work (changing a system setting, deleting or changing files outside the app repository), or something that blocks *every* remaining step and that only Seven can fix (a sign-in, a permission he must grant). Then ask once, in one comment here, and keep working on whatever is not blocked while you wait.

The run ends after step 14, the review. Stop there.

## Before you start

1. **Read the specs' [overview](https://docs.sevenpens.com/devnotes/the-stages/specs)** first: the repository layout, the launcher page, shared code, tags, traceability, and how the stages build on each other. Then the spec for each stage as you reach it. If this issue and a spec disagree, the spec wins; if something is unclear, decide, and say so in that step's comment.
2. **Note the guide commit you start from:** the latest commit on `main` in the guide repository when you begin. Record it on the launcher page, as the spec asks. If the guide changes while you work, say so and which version you used.
3. **Keep a reading log** as you go: which guide pages you read, in what order, which links you followed, and which pages you skipped. The final step asks for it.
4. **Start the window from the ready-made shell; build everything else yourself.** From stage 2A, copy the shell into `shell/` unchanged and build your app behind it, as the specs' [The window is given](https://docs.sevenpens.com/devnotes/the-stages/specs#the-window-is-given) says. Do not change its files; report anything wrong with it.
5. **Do not read other agents' work, and do not copy the reference code.** Earlier runs are in {{EARLIER_RUNS}}, and other issues link to their code; do not open them or their repositories. The guide's folder includes working reference apps (the readout page, the drawing reference, the pressure-levels page, the painter reference, and the pressure-curve, colour-picker and layer-stack references). This run tests whether the guide's *text* is enough: write your own implementation from the explanations. If you read a reference file to settle a question the text leaves open, say so in that step's comment, and treat it as a gap in the guide. **If you are stuck on one problem for more than an hour,** you may compare with the [reference painting app](https://docs.sevenpens.com/devnotes/the-stages/reference-apps/reference-app) (stages 2A and 2B): look at how it solves that one problem, then go back to your own code. Say so in that step's comment: what you were stuck on, for how long, what you looked at, and what the guide's text should have said. That comment is how the guide gets fixed. **Unless the brief says otherwise:** a run that is asked to build as quickly as possible may be told to use the reference app as an accelerator from the start. Then use it freely, and say in each step's comment which parts came from it.

## How to work

**Start from the guide's text, not from what you already know.** Work like a developer who is new to pen input and painting apps: learn from the guide, build from what it says, and see how far it gets you. When it does not cover something, or you believe it is wrong, note that and carry on. Note too where what you already knew pulled you towards a different answer from the guide's.

Build the steps below in order, and get each working, with its checks passing, before the next. In a continuing run, start at the first step of your first stage.

**Report as you go: one comment here per numbered step**, not all at the end: what you built; what you checked and how; the speed numbers; the feedback on the guide from that step (see *Feedback on the guide* below); and the time, as five numbers: **building** (writing the step's code), **running checks** (waiting for tests and speed trials), **investigating** (finding the cause of a failure), **rework** (changing what an earlier step built), and **elapsed** (from the step's start to its comment). End with the running total of elapsed time since the run began. Short is fine. The full review comes in the last step.

### Stage 0: foundations ([spec](https://docs.sevenpens.com/devnotes/the-stages/specs/stage-0-foundations))

0A. **The repository, its checks, and input.** Set up the app repository in the specs' layout: the launcher, `stage-0/`, `shared/`, `test/`, and one command that runs every check; show it fails on a test made to fail. Then the sample format, live input, the mapping through a view, recording, replay and cancel.

0B. **The rendering baseline.** The 4000 × 3000 document in tiles, shown through the view, the stand-in brush, small updates, the frame loop. Run the spec's checks and the speed gate, start the performance log with the baseline, and tag `stage-0-done`.

### Stage 1: pen tester ([spec](https://docs.sevenpens.com/devnotes/the-stages/specs/stage-1-pen-tester))

Read [Using this guide with an AI agent](https://docs.sevenpens.com/devnotes/building-a-painting-app/build-a-pen-web-app/using-with-an-ai-agent) first, then Part 1 a layer at a time, as each step needs it.

1. **Pen data.** Add `stage-1/` to the repository and the launcher. Then Layer 0: readouts only, nothing drawn, on stage 0's sample format. Check the page starts every way it will be opened.
2. **A surface and a sharp display.** Pixels you own, one device pixel per pixel, the pen landing exactly under the tip. Add stage 1's rows to the speed log, below stage 0's baseline.
3. **Strokes and contact.** The pressure brushes, driven by recorded strokes first (stage 0's replay), then live input.
4. **The rest of stage 1.** The outline preview, the tilt and rotation brushes, the eraser color, the pressure graph. Run every stage 1 check, fill in the launcher, and tag `stage-1-done`.

### Stage 2A: painter engine ([spec](https://docs.sevenpens.com/devnotes/the-stages/specs/stage-2-painter/stage-2a-painter-engine))

Read the spec's *Read first* list. The engine goes in `shared/`; the plain page in `stage-2a/`.

5. **The shell and the view.** Copy the ready-made shell into `shell/` and put your app behind it: implement the [contract](https://docs.sevenpens.com/devnotes/building-a-painting-app/painting-app-ui/app-shell/shell-spec/contract) (`snapshot`, `isEnabled`, `run`, `setValue`, `thumbnail`, `attachCanvas`, `keyHeld`), and paint only on contacts the canvas host owns. Run the shell's checks C1 to C15 with your app behind it. Pan, zoom steps through exactly 100%, Fit, rotation steps and reset, mirroring both ways, the pen under the tip in every view.
6. **The documents and undo.** The document manager (several documents, one shown), the 4000 × 3000 layer stack, a real eraser, undo that stores tiles, the layer list, and the long-session undo test.
7. **Pressure and the brush keys.** The curve, both smoothers, the catch-up, taper and minimum width, with the Round brush and the Eraser, each keeping its own settings; `[` and `]` in proportion; `B`, and `E` tapped or held.
8. **Finishing 2A.** The shell's checks C1 to C15, the spec's combined tests (two documents among them), the speed checks including PF8, the speed gate once, stage 1's checks again. Fill in the launcher, and tag `stage-2a-done`.

### Stage 2B: painting app ([spec](https://docs.sevenpens.com/devnotes/the-stages/specs/stage-2-painter/stage-2b-painting-app))

Read the spec's *Read first* list. Use 2A's engine from `shared/`; the app goes in `stage-2b/`.

9. **Brushes and tools.** Airbrush (moving only by default, spraying while held still as an option), Pencil, hardness, erase mode, the eraser end, the eyedropper as a tool, and what the shell's color picker, favorites and promoted brush settings ask of your app. The menus, keys and *Help → Keyboard shortcuts* come with the shell.
10. **The layers panel.** Reorder, rename, duplicate, delete, clear, visibility, lock, alpha lock, opacity, thumbnails, with undo for all of it; import, and both exports.
11. **Brush settings and the rest of the app.** What the shell's brush settings flyout shows for each brush, with the square curve editor and the recorded-stroke preview; the unsaved-changes warning.
12. **Finishing 2B.** The shell's checks C1 to C15, the spec's combined tests, one speed trial including PF8 for every brush, 2A's and stage 1's checks again. Fill in the launcher, and tag `stage-2b-done`.

### 13. Final qualification

Every stage's checks and fault proofs, and the speed gate for every stage, once, as [Implementation order and testing](https://docs.sevenpens.com/devnotes/the-stages/specs/implementation-order#final-qualification) describes. Report the time it took.

### 14. The review

The last step, and a large one: see [The review](#the-review) below. Give it real time: it is worth as much to this project as the app.

**Order and checks.** Follow [Implementation order and testing](https://docs.sevenpens.com/devnotes/the-stages/specs/implementation-order): documents from 2A, the engine before the window, checks by what changed, and an hour at most on a speed problem before you log it and move on.

**At the end of every stage, rerun the earlier stages' checks**, since later stages change shared code.

**Measure speed as you go**, as the guide's *Performance* page describes: from step 2 onwards, at a high display scale (2× to 3×), and from stage 2A on the full 4000 × 3000 document at Fit and at 200%, and with brushes at their largest size. Keep the performance log for each stage.

**Use the supplied benchmark for every speed check.** It comes with the shell ([The benchmark](https://docs.sevenpens.com/devnotes/painting-app-ui/shell-spec/benchmark)): fixed recorded strokes, a replay, and a runner (`node shell/bench.mjs`) that measures every workload the same way. Do not build your own harness. Add `revision` to your snapshot and call `shell.frameWork(ms)` after each frame, so it can prove each stroke committed once and say why a frame was late. Commit every result file in `bench-results/` and link it in the step's comment.

**Tags and the real pen.** Tag each stage when its automated checks pass, and start the next straight away: no person takes part during the run. Seven runs the real-pen tests for every stage at the end. Until then, show each stage's real-pen status as *pending* on the launcher, and do not call any stage done.

## Your environment

You are running on {{MACHINE}}, and you do not need a person to draw test strokes. The guide's *Testing with real input* page describes two ways to make pen input yourself:

- **The Chrome DevTools Protocol:** trusted pen events with pressure, tilt, rotation and buttons, and working pointer capture. Runs headless.
- **OS-level pen injection on Windows** (`InjectSyntheticPointerInput`): pen input handed to Windows, so it reaches Chrome as a real pen's would. It needs Chrome's window on screen, and positions are measured from the virtual screen's corner (see the guide's injection page). Windows only.

A browser-control tool's clicks are mouse input, not pen input: use it for looking at the page, not for testing the pen. The guide's own checks run on Node and Playwright; any harness that drives Chrome through the DevTools Protocol will do (the specs say what a check needs).

**Recorded strokes:** read Stroke Corpus's `FORMAT.md` (or `llms.txt`) first: each file lists its own columns, a missing channel means "not measured", positions and pressure need converting before treating a recording as browser input, and timing comes from `arrived`. The recordings are CC BY 4.0: credit Stroke Corpus and TheSevenPens if you include any.

## Feedback on the guide, in each step

In each step's comment, report what that step showed:

- **False or misleading statements:** what the guide says, what you found, and how you know.
- **Problems the guide did not warn about.**
- **Missing pieces:** where you had to guess, and what you guessed.
- **Where you got lost:** a term you did not know, a page that assumed something, a link you needed and did not have.

Be specific: name the page and section, and quote the text. If something was particularly helpful, say that too.

## The review

When every stage is built, write one final comment: a review of the guide, the specs and this brief. It has two halves, **what it says** (technical) and **how it is written** (teaching), and both matter equally. Use the headings below. Name the page and section for every point, quote the text, and say what you would write instead where you can.

### 1. What helped most

The pages, sections, checks or examples that saved you the most time or prevented a mistake, and why. What should the guide do more of?

### 2. What is wrong or missing (technical)

- Statements that are false or misleading, and the evidence.
- Problems you hit that the guide did not warn about.
- Checks that could not fail, passed for the wrong reason, or tested less than their name says; numbers in the guide that your measurements contradicted.
- Places where pages contradict each other, or the guide contradicts a spec.
- Where the guide says what a reference app does but not what any app must do: the rule, as opposed to one choice.

### 3. Reading it as an agent with no background

Put yourself in the place of an AI agent that knows nothing about pen input or painting apps, and has only the guide.

- **Where would it go wrong?** List the traps, in the order it would meet them, and whether the guide catches each one in time.
- **Where did your own prior knowledge decide something**, rather than the guide? Did it agree with the guide? An agent without that knowledge would have been stuck or wrong there.
- **Where did your prior knowledge pull towards a common shortcut** (for example `<input type="color">`, `isPrimary`, caching `getBoundingClientRect()`, whole-layer undo) that the guide had to talk you out of? Did it, clearly and early enough?
- **What did you have to find outside the guide** (other documentation, the web, a reference file)? Should the guide hold it?
- **What would such an agent need** that is not there: a definition, an example, a diagram, a warning, a check?

### 4. Teaching: how the guide is written

The guide is meant to lead a newcomer step by step. Judge it as teaching, not only as reference:

- **Order.** Are topics introduced in a sensible order? Is anything used before it is explained, or explained long after it was first needed?
- **Terms.** Which terms are used before they are defined, or never defined? Which would baffle a normal reader?
- **Assumed knowledge.** Where does it assume expertise it does not state?
- **Context.** Where does a page start a topic without saying why it matters or how it fits with what came before?
- **Examples.** Where would a concrete example, a number or a picture have made it click? Which existing ones worked?
- **Length and repetition.** What is too long, repeated, or could be cut? What is too short to follow?
- **Navigation.** Did the reading lists and links lead you to what you needed, when you needed it? Include your reading log: the pages you read, in order, and the ones you skipped.
- **Consistency.** Terms, names or check ids used for two different things, or one thing called by two names.

### 5. The stages and steps

- Did the split into stage 1, 2A and 2B suit the work? Was any stage too big, too small, or in the wrong order?
- Would you move any feature to a different stage or step? Where did you want a check before moving on that the spec did not give?
- Which features were cheap for you to build, and which were expensive? Which took the longest to *verify*, and why? Use your time log.

### 6. The specs and this brief

- Anything unclear, contradictory or impossible, in a spec or in this brief.
- Anything that cost a lot of time for little value.
- What the brief should say that it does not, and what it says that it need not.

### 7. Your confidence

Which parts of your app are you least sure of? What would you ask Seven to try first with a real pen, and what do you expect to happen?

### 8. The five changes that would help most

Ranked, across the guide, the specs and this brief. For each: the page and section, the problem, and the change (ideally the text you would write).

## How it will be judged

1. **Automated checks** that you write and run, at display scales 1, 1.25, 1.5, 2, 2.25 and 3, with script-made events and trusted DevTools Protocol input, including a screenshot check that 100% is exact. For each important check, show that it fails when the thing it guards is broken.
2. **Each spec's *How it is checked* section**, including the combined tests, the long-session undo test and PF8.
3. **The guide's evaluation checklist**, item by item.
4. **Speed:** the performance log: stage 0's baseline first, one trial for each later stage, and the speed gate at the end of stage 0, at the end of 2A and in final qualification.
5. **Time:** the total, and how it split between building, running checks, investigating and rework.
6. **The pages start** every way they are opened, and the launcher's links work.
7. **The review** (step 14): how specific it is, and how useful for improving the guide.
8. **A real pen:** Seven runs the real-pen tests for every stage at the end. You cannot run this step. Say what you could not verify.

Report script-made, trusted (DevTools Protocol), injected, recorded and real-pen results separately, and say which is which.

## Deliverables

- The stages in the app repository, in the spec's layout, runnable as static pages and deployable to GitHub Pages; the launcher filled in for each stage, with the traceability and the known limitations the spec asks for; a tag at the end of each stage.
- A README in the app repository: what it is, how to run it, how to run the checks.
- In this issue: one comment per step, and the review.
- Do not change the guide repository.
