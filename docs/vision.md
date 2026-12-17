# Vision

**The dev notes are a durable, platform-independent, evidence-based course that teaches AI agents to build 2D creative applications that respond instantly to a pen.**

## AI as the medium

I believe that people just don't read anymore. I don't blame them because there is a lot to read. Things are complex and there are many ways people need to approach a topic not all of which could be served by a single set of documentation. For example a document that teaches you how an algorithm works in the form of actual code might be very different from someone who needs to create a presentation there is no overview of a topic.

I believe most of interactions with building tech will be mediated through AI agents. This AI first approach is the basis for all the content in the dev notes and how it should be used

## One place

There is a lot of content out there in the form of blogs or GitHub repos or running applications that deal with the topics there are covered by these developer notes.

What I have found is missing is 1 resource that can lead through all of them starting from a place of 0 knowledge and going to an actual implementation that works reliably that implements best practices and that is very performant. It's my goal that developer notes meets all those goals.

## Tacit knowledge

Another thing that I'm trying to address is the fact that so much of the thinking and learning exists really nowhere but as tacit knowledge. These notes try to take that tacit knowledge and make sure it isn't lost.

Capturing that knowledge is an explicit goal of the dev notes. Small examples of what it looks like, all from these pages:

* A pen has no Shift key, so a selection's add and subtract modes must also be buttons.
* When the artist deselects, keep the selection anyway, so that _Reselect_ can bring it back: a stray tap should never cost a careful lasso.
* "100%" should mean one document pixel per device pixel, not per CSS pixel, or 100% is never sharp on a high-resolution display.&#x20;
* EMR pens may have different report rates on different tablets or environments

There are a million such things that have to be handled and that are easy to get wrong and then you might not realize until you're well deep into an implementation. And it is important to have these things written down because unless these learnings are persistent an agent will be unable to help a user deal with them.

## How the dev notes can be used

### Learning

A person who wants to understand how these applications are built points their agent at the dev notes.

The dev notes frame the concepts and map how the topics connect, across the whole stack: the pen and tablet, drivers, the operating system's input APIs, the app's engine, the GPU, the screen and the files.

The agent chooses the path, because the path depends on the person: what they want to learn, and how deeply. That might be:

* **an overview:** what the parts are and why they exist;
* **a working understanding:** enough to follow a build and judge its choices;
* **an implementer's understanding:** enough to build it themselves.

The agent also makes whatever material suits the goal. For example:

* a slide deck on common performance techniques for raster painting, with interactive pages that animate them, such as tiles being marked as changed and redrawn;
* a small test app for trying out a pen smoothing algorithm, for position or pressure, before building it into anything.

### Building

A person points their agent at the dev notes and names an app: a whiteboard, a tool for practicing kanji, an experiment in digital watercolor.

**The dev notes are a factory for such apps.** They hold the parts the apps need, how to put the parts together, and the checks that show the result works and is fast.

**Where the dev notes run out, they say so.** Some topics have not been researched yet: how real watercolor behaves, for example, or drawing strokes with distance fields. An agent building from the dev notes names the gap plainly, builds that part from what it knows, and reports it, so the gap can become a page.

**The experience is the person's.** Only the person knows what the app should feel like. The dev notes' layouts, checks and speed limits are a strong default, not a requirement. An app can start as a quick prototype with its own interface and grow from there.

### Reference implementations

The dev notes include working **reference implementations**: complete, tested code written to show the ideas working, such as a painter engine, a pen tester, and a window shell for the web and for Windows. They are evidence that the text is enough. But the text is the source, not the code.

An agent asked for a platform or stack the dev notes have never been built on can generate a reference implementation for it from the text, using the existing ones as models. That could be a kanji tool in Swift on the latest macOS, or a painting app in the spirit of Clip Studio Paint on CachyOS Linux. For that to work, the dev notes:

* **separate what is portable from what is not.** The math, the engine, document storage and undo are the same everywhere. Pen input, presenting frames on the screen and the window are not. Each platform-specific part says what an agent has to find out on a new platform, and what to measure once it has.
* **define checks by behavior, not by code,** so a build on any platform can be held to the same checks without sharing a line of code.

**What comes back.** A build on a new platform teaches the dev notes something. We hope the person, or their agent, sends it back: a pull request with the new reference implementation, or an issue reporting what the text was missing and what had to be found out. That is how the dev notes come to cover new platforms.

### Comparing

The dev notes make it possible to answer questions like _is one platform better suited to fast painting than another?_ with data, not opinion.

A person can ask their agent to build the same thing three times: on Windows with Vulkan, on macOS with Metal, and on CachyOS in Rust. Then compare their strengths, and what each can do that the others cannot. The comparison is fair because the dev notes fix what is compared:

* the same workloads, replayed from the same recorded pen strokes;
* the same definitions of what is measured;
* the full setup written down with each result;
* repeated trials;
* one thing changed at a time.

**What going cross-platform costs.** A cross-platform stack, such as Avalonia drawing with Skia, runs on Windows, macOS and Linux. The question is always what it gave up: a native capability the stack does not expose, or speed lost in the layers between the app and the hardware. The way to answer it is to build the same piece natively beside the cross-platform one, and compare two things:

* **the timings,** measured as above;
* **a capability checklist:** for each pen and display feature, whether it reaches the app on this stack at all. Examples are twist, the barrel buttons, hover distance, the extra pen samples that arrive between two frames, and a low-latency way to present frames. No timing shows a feature that is missing.
