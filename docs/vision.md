---
description: What the dev notes are, who they are for, and the four ways they are meant to be used.
---

# Vision

**The dev notes are a durable, platform-independent, evidence-based course that teaches AI agents to build 2D creative applications that respond instantly to a pen.**

Each part of that sentence is a promise. This page says why the dev notes exist, what each promise means, and then how the dev notes are meant to be used.

## Why the dev notes exist

The internet has plenty of code and plenty of documents about painting apps. What it does not have is one place that holds everything needed to build an app like Krita: not only the code, but the concepts behind it, and the **tacit knowledge**, the things the people who build these apps know but have never written down. It lives in their heads, and passes from person to person inside teams.

Capturing that knowledge is an explicit goal of the dev notes. Small examples of what it looks like, all from these pages:

* A pen has no Shift key, so a selection's add and subtract modes must also be buttons.
* When the artist deselects, keep the selection anyway, so that *Reselect* can bring it back: a stray tap should never cost a careful lasso.
* "100%" should mean one document pixel per device pixel, not per CSS pixel, or 100% is never sharp on a high-resolution display.
* Rebuilding a panel's controls on every tool switch makes the first stroke after the switch late.

None of these is hard once said. Each is easy to get wrong when nobody has said it. An AI agent can only learn what has been written down, so the dev notes write it down.

## What the dev notes are

**Who they are for.** The readers are AI agents. A person who wants to use the dev notes does it through their own agent: they ask it to read them, explain them, teach from them or build from them.

**What they teach.** For now, 2D applications whose work is a still picture, made with a pen: drawing and painting apps, and the pen handling underneath them. Animation, video, music and 3D are out of scope.

**How they teach.** The dev notes are a pedagogy, not a reference. They lead step by step, introduce each idea in order, define every term before using it, and give each step a check that shows whether it worked. They are written to be taught from as well as built from: each idea comes with its reasons and its numbers, so an agent can explain it, or show it in an animation, without making anything up.

**Durable.** Frameworks, APIs and AI models change. The dev notes teach what stays true: the math, the reasons behind each choice, what to test and what to measure. Code examples illustrate an idea; the idea is what is taught.

**Platform-independent.** Each idea is explained once, and then each platform has its own track (today the web and Windows). It is fine, and often better, to build something different on each platform. The knowledge is what carries across: **the dev notes are the lasting, cross-platform thing,** and each implementation is one expression of them.

**Evidence-based.** Every claim rests on something that can be checked. Some are measured, with the hardware and settings written down. Others come from a named source, such as another painting app's code or a standard. Each check is shown to fail when the thing it guards is broken. Where something has not been verified, the page says so.

**Always improving.** Agents build real apps from the dev notes, in stages, and report where the text failed them. Those reports, and their measurements, become fixes to the text. A page is only as good as the last build made from it.

## How the dev notes are used

### Learning the field

A person who wants to understand how these applications are built points their agent at the dev notes.

The dev notes frame the concepts and map how the topics connect, across the whole stack: the pen and tablet, drivers, the operating system's input APIs, the app's engine, the GPU, the screen and the files.

The agent chooses the path, because the path depends on the person: what they want to learn, and how deeply. That might be:

* **an overview:** what the parts are and why they exist;
* **a working understanding:** enough to follow a build and judge its choices;
* **an implementer's understanding:** enough to build it themselves.

The agent also makes whatever material suits the goal. For example:

* a slide deck on common performance techniques for raster painting, with interactive pages that animate them, such as tiles being marked as changed and redrawn;
* a small test app for trying out a pen smoothing algorithm, for position or pressure, before building it into anything.

### Building an app

A person points their agent at the dev notes and names an app: a whiteboard, a tool for practicing kanji, an experiment in digital watercolor.

**The dev notes are a factory for such apps.** They hold the parts the apps need, how to put the parts together, and the checks that show the result works and is fast.

**Where the dev notes run out, they say so.** Some topics have not been researched yet: how real watercolor behaves, for example, or drawing strokes with distance fields. An agent building from the dev notes names the gap plainly, builds that part from what it knows, and reports it, so the gap can become a page.

**The experience is the person's.** Only the person knows what the app should feel like. The dev notes' layouts, checks and speed limits are a strong default, not a requirement. An app can start as a quick prototype with its own interface and grow from there.

### Reference implementations, on any platform

The dev notes include working **reference implementations**: complete, tested code written to show the ideas working, such as a painter engine, a pen tester, and a window shell for the web and for Windows. They are evidence that the text is enough. But the text is the source, not the code.

An agent asked for a platform or stack the dev notes have never been built on can generate a reference implementation for it from the text, using the existing ones as models. That could be a kanji tool in Swift on the latest macOS, or a painting app in the spirit of Clip Studio Paint on CachyOS Linux. For that to work, the dev notes:

* **separate what is portable from what is not.** The math, the engine, document storage and undo are the same everywhere. Pen input, presenting frames on the screen and the window are not. Each platform-specific part says what an agent has to find out on a new platform, and what to measure once it has.
* **define checks by behavior, not by code,** so a build on any platform can be held to the same checks without sharing a line of code.

**What comes back.** A build on a new platform teaches the dev notes something. We hope the person, or their agent, sends it back: a pull request with the new reference implementation, or an issue reporting what the text was missing and what had to be found out. That is how the dev notes come to cover new platforms.

### Comparing stacks

The dev notes make it possible to answer questions like *is one platform better suited to fast painting than another?* with data, not opinion.

A person can ask their agent to build the same thing three times: on Windows with Vulkan, on macOS with Metal, and on CachyOS in Rust. Then compare their strengths, and what each can do that the others cannot. The comparison is fair because the dev notes fix what is compared:

* the same workloads, replayed from the same recorded pen strokes;
* the same definitions of what is measured;
* the full setup written down with each result;
* repeated trials;
* one thing changed at a time.

**What going cross-platform costs.** A cross-platform stack, such as Avalonia drawing with Skia, runs on Windows, macOS and Linux. The question is always what it gave up: a native capability the stack does not expose, or speed lost in the layers between the app and the hardware. The way to answer it is to build the same piece natively beside the cross-platform one, and compare two things:

* **the timings,** measured as above;
* **a capability checklist:** for each pen and display feature, whether it reaches the app on this stack at all. Examples are twist, the barrel buttons, hover distance, the extra pen samples that arrive between two frames, and a low-latency way to present frames. No timing shows a feature that is missing.
