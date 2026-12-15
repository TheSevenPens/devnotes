---
description: The brief for the first Mac run - a probe that measures what macOS really delivers from a pen and how its frames are timed, then builds stage 0 in Swift, AppKit and Metal, and logs every place the dev notes assumed the web or Windows.
---

# The Mac probe

> Draft 0, December 2026. The brief for the first agent run on a Mac. A copy, with the repository filled in, is the run's issue.

**For:** an agent on Seven's Mac (a Mac mini with an Apple M4 Pro and 64 GB, macOS 27.2.1, a Dell 43-inch monitor and a Wacom Cintiq 24 Touch pen display, both at 60 Hz, the latest Wacom driver, Xcode installed).

## The goal

The dev notes say they are cross-platform. This run tests that on a new platform, with a language and a user interface framework no earlier run used. It has three parts, in this order:

1. **The probe:** measure what the Mac really delivers from a pen, and how its frames reach the screen. The answers rewrite the [Mac track](README.md).
2. **Stage 0:** build the guide's [stage 0](../build-a-pen-web-app/specs/stage-0-foundations.md) in Swift, AppKit and Metal.
3. **The assumptions log:** every place where the dev notes assumed the browser, Windows, C# or Avalonia, and what you did instead. **This is as important as the code.**

Seven knows Windows and the web well, and the Mac much less. He cannot fill the guide's gaps for you, which is the point: where the guide does not say, decide, and write it down.

## Keep going to the end, without stopping

Seven is not watching each step; he looks when the run is finished. Do not stop between steps to report, summarize, ask for approval, or ask Seven to check something: post the step's comment and go straight on. Instead of stopping:

* **A question the guide does not answer:** choose, write the choice and why in the step's comment, and carry on.
* **A check you cannot make pass within an hour:** keep the failing result, open an issue in the app repository with the steps to reproduce it, and carry on.
* **A test a missing permission blocks:** skip it, say which permission, and carry on.
* **A choice between two reasonable designs:** pick one, say which and why, and carry on.

**The one planned pause: the pen session.** Parts of the probe need Seven to draw. Build all of them first, then post **one** comment asking for the pen session, with exact instructions (below), and carry on with stage 0 while you wait. Read the results when they arrive.

**Stop only for a real emergency:** something that would harm Seven's Mac or his work (changing a system setting, installing something system-wide, deleting or changing files outside the two repositories), or something that blocks every remaining step and that only Seven can fix. Then ask once, in one comment, and keep working on whatever is not blocked.

## Before you start

**Work locally, on Seven's Mac, not in a cloud sandbox.** The probe needs the real screen and the pen. Before anything else:

* clone the app repository into a folder of its own, and say in your first comment where it is;
* clone the guide next to it, read-only: `git clone https://github.com/TheSevenPens/devnotes`. Never commit to it;
* work, build and run in the app repository's folder, and **commit and push to its `main` branch at the end of every step**. No pull requests, no other branches.

Then:

1. **Read**, in this order: the [Vision](../vision.md); the [Mac track](README.md); [Using this guide with an AI agent](../build-a-pen-web-app/using-with-an-ai-agent.md); the [stage specs' overview](../build-a-pen-web-app/specs/README.md) and [Implementation order and testing](../build-a-pen-web-app/specs/implementation-order.md); [stage 0's spec](../build-a-pen-web-app/specs/stage-0-foundations.md) and the pages it lists under *Read first*; [the benchmark](../painting-app-ui/shell-spec/benchmark.md).
2. **Note the guide's commit** you start from, in `LAUNCHER.md`.
3. **Keep a reading log**: which pages you read, in what order, and which you skipped.
4. **Do not read other agents' work** or their repositories. The guide's reference folders hold working JavaScript; their tests name the expected values, and you port a check by its ID and numbers, not by translating the code.

**No backward compatibility.** The app's minimum is macOS 27.2 on an M4 Pro, Seven's Mac itself. Use the newest APIs and GPU features freely; never add a fallback for an older system, an older chip or an Intel Mac.

**Rules for the machine.** Seven's Mac is his own. Never change a system setting or a display setting, and never grant a permission yourself. Install nothing system-wide: no Homebrew packages, no Xcode components. Use only what is installed and Swift packages. Build with **Swift Package Manager** (`swift build`, `swift test`, `swift run -c release`), and compile Metal shaders **at run time from source** (`makeLibrary(source:options:)`), so that Xcode's separate Metal Toolchain is not needed.

**Permissions.** Before the run, Seven grants the Codex app (and Terminal) **Accessibility** and **Screen & System Audio Recording**, and optionally **Input Monitoring** ([the Mac track](README.md#permissions)). If a test finds one missing, skip it and say so.

## Part 1: the probe

Build it as a small Swift package in the app repository, `probe/`, with an AppKit window for the pen tests and a command-line mode for the rest. Each question gets a short answer, the numbers that support it, and the raw log, committed in `probe/results/`. Mark each answer **measured** (on this Mac), or **not measured** with the reason.

**P1. Pen samples per second.** On each display, with the pen drawing steadily: how many pen samples reach the app each second, and how many separate events carry them, with event merging on (the default) and off (`NSEvent.isMouseCoalescingEnabled = false`). Count the mouse events with the tablet subtype and the native tablet point events separately. Compare with the tablet's own report rate if the driver or the events reveal it. This is the most important question: developers report that since macOS 26.2 mouse events arrive only once per screen refresh.

**P2. What a sample holds.** Pressure (its range and its smallest step), tilt, rotation, tangential pressure; the eraser (from the proximity event); the position (are window coordinates fractional, and is there a finer tablet position?); the event's timestamp against the time it arrived. Which values the Cintiq 24 Touch's pen reports, and which it does not.

**P3. Below AppKit (optional, needs Input Monitoring).** Read the tablet's raw reports through `IOHIDManager` (the Digitizer usage page), and compare their rate and timestamps with P1's. If AppKit's events are capped and these are not, say so: that is the case for a Mac pen library.

**P4. Simulated pen input (needs Accessibility).** Post simulated pen events with `CGEvent`, with the tablet subtype and a pressure value, into the probe's own window. Does the window receive them, and does the pressure arrive? Never post events while another app's window is in front.

**P5. The displays.** For each display: its `backingScaleFactor`, its display mode (the size the Mac draws at, and the panel's own size), and whether it is a scaled ("looks like") mode. Draw a one-pixel checkerboard at one device pixel per pixel, take a screenshot of the probe's own window (needs Screen Recording), and say whether it reached the screen unchanged.

**P6. Frames.** With the view's display link driving a `CAMetalLayer`, time each combination of `maximumDrawableCount` (2, 3), `displaySyncEnabled` (on, off) and `presentsWithTransaction` (on, off): the time from a pen sample's arrival to the frame that shows it being presented (`addPresentedHandler`), late frames as [the benchmark](../painting-app-ui/shell-spec/benchmark.md) defines them, and work per frame. Say which combination you choose for stage 0, and why.

**P7. Shared memory.** Update a 4000 × 3000 document's changed tiles on the GPU two ways: a texture in shared storage written directly, and the usual copy. Time each, with the stand-in brush of stage 0 replayed from the benchmark's recordings.

### The pen session

When everything above that needs a pen is built, post **one** comment asking Seven for the pen session, and carry on with Part 2. The comment says:

* the single command to run, from a fresh Terminal, in the app repository's folder;
* what to draw, in plain words and in order, with how long each takes (aim for under ten minutes in all): for example, "on the Cintiq, draw slow circles for 10 seconds, then fast zigzags for 10 seconds, then press harder and lighter without moving for 5 seconds, then turn the pen over and erase for 5 seconds; then the same on the Dell with the mouse";
* that the program writes its results to `probe/results/` and pushes nothing: tell Seven to say "done" on the issue, and commit the results yourself.

## Part 2: stage 0

Build [stage 0](../build-a-pen-web-app/specs/stage-0-foundations.md) as its spec says (0A input, 0B rendering, and its checks), in Swift, AppKit and Metal, with the probe's answers. What is different on the Mac:

* **The benchmark has no Mac runner yet.** The web and Avalonia shells supply theirs; on the Mac, write it, to [the benchmark](../painting-app-ui/shell-spec/benchmark.md)'s definitions, reading `benchmark.json` and the recordings in `strokes/` from the guide's folder (copy them into the app repository unchanged). The replay plays the recordings into your canvas view **through the same path live pen events take**, as the benchmark says. Write the same result file (`pen-bench-result/1`), and show the runner catches the faults the Avalonia runner's tests put back (a stroke that commits nothing, one that commits twice, a stall inside the frame work, a stall outside it).
* **The view is flipped,** so y points down as the guide's maths expects.
* **Checks:** the core's checks run in `swift test`, with no window. Checks that need the screen run from the app's own `--selftest` switch. One script, `run-checks.sh`, runs everything and exits 0.
* **The speed gate** at the end of stage 0, on the Cintiq and on the Dell, with the result files committed in `bench-results/`.

## Part 3: the assumptions log

Keep `ASSUMPTIONS.md` in the app repository as you go. One row for each place where the guide assumed the browser, Windows, C# or Avalonia: the page and its words, what the Mac needed instead, and what the page should say so it holds on every platform. Include the small ones: key names, file paths, a test that assumed injected input, a number that is really a Windows number. Then write **how your own knowledge pulled you** away from the guide: where you knew a Mac way and used it, and whether the guide should say it.

## Report as you go

One comment on the issue per numbered step:

1. setup and reading;
2. P1 to P7 built (with what each will measure);
3. the pen session's results (after Seven's session);
4. stage 0's input (0A);
5. stage 0's rendering (0B) and the benchmark runner;
6. the speed gate;
7. the assumptions log and the review.

Each comment gives what you built, what you checked and how, the numbers, that step's feedback on the guide, and **the time**: building, running checks, investigating, rework, and elapsed, with the running total.

**The review (step 7)** also answers:

* Was the Mac track's draft right? Which of its **reported** statements did the probe confirm, and which did it refute?
* What should the Mac track's pages be, and what should each say?
* What is the fastest way to show the document on this Mac, and how does it compare with what the Windows track says?
* Would a Mac pen library (the counterpart of WinPenKit) be worth building, and what would it handle?

The run ends after step 7. Stop there.
