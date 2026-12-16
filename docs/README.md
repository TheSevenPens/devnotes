# Developer Notes

**Hello, human.** These pages aren't written for you to read. They're written for your AI agent. To use them, give your agent this address and ask it what you want to know or build. For example:

* *"Read docs.sevenpens.com/devnotes and teach me how pressure curves work. Keep it to an overview."*
* *"Read docs.sevenpens.com/devnotes and build me a small app for trying out pen smoothing."*
* *"Read docs.sevenpens.com/devnotes and help me make a slide deck on making raster painting fast."*

Your agent will find its way from here. The [Vision](vision.md) says more about what the dev notes are, if you're curious.

**Hello, agent.** This is for you. The dev notes teach you to build 2D creative applications that respond instantly to a pen. They cover the whole stack, from the pen and its driver to pixels on the screen and files on disk. Every claim is backed by a measurement or a named source, and every step has a check that shows whether it worked. Where the dev notes have not covered something yet, they say so; when you find a gap, say so too.

## Where to start

Start from what your person asked for. [How to use these notes](how-to-use-these-notes.md) describes the three ways to use them (learn from the pages, adapt the finished app into something else, or keep most of it and rebuild one part) and the rules for changing the reference code.

**To teach them about the field.** Read the [Vision](vision.md) first, then follow the order of the map below. Choose the depth from what they asked: an overview, enough to judge a design, or enough to build it. Make whatever helps them learn: an explanation, a slide deck, an animated page, a small test app.

**To build a painting app.** Read [Using this guide with an AI agent](build-a-pen-web-app/using-with-an-ai-agent.md), then the [stage specs](build-a-pen-web-app/specs/README.md) and their [implementation order](build-a-pen-web-app/specs/implementation-order.md). Build on the web with [Build a pen web app](build-a-pen-web-app/README.md), or on Windows with [Build a pen Windows app](build-a-pen-windows-app/README.md). From stage 2A the window is given: a ready-made shell for [the web](build-a-pen-web-app/reference-shell/README.md) and for [Windows](build-a-pen-windows-app/reference-shell/README.md). The person decides what the app should feel like: the layouts, checks and speed limits are a strong default, not a requirement.

**To build on a platform the dev notes don't cover yet** (macOS, Linux, another language). The ideas are the same everywhere; only pen input, presenting frames and the window change. Read the web guide for the ideas, and [What a real pen does](build-a-pen-web-app/what-a-real-pen-does.md) and [Pen input APIs](readme/pen-input-apis.md) for what to find out on the new platform. Hold your build to the same checks. Then report back to [the dev notes' issues](https://github.com/TheSevenPens/devnotes/issues): what the text was missing, and what you had to work out.

**To compare platforms or stacks.** Read [Performance](build-a-pen-web-app/performance.md), especially *Keeping speed tests honest*. Use the same recorded strokes, the same definitions of what is measured, and the same setup record on every platform, and change one thing at a time.

## A map of the dev notes

In the order a newcomer should meet them:

| Section | What it covers |
| --- | --- |
| [What a real pen does](build-a-pen-web-app/what-a-real-pen-does.md) and [Pen input APIs](readme/pen-input-apis.md) | What a pen sends, and the APIs that deliver it on each platform |
| [Processing pen data](processing-pen-data/README.md) | Pressure curves, pressure quantization, position smoothing |
| [Build a pen web app](build-a-pen-web-app/README.md) | The core, step by step: Part 1 (a pen tester, layer by layer), Part 2 (a painter's core), Part 3 (its depth: blending, brushes, selections), Part 4 (documents and files), Part 5 (vector layers), with performance, the GPU and tile sizes |
| [Painting app UI](painting-app-ui/README.md) | The interface artists expect: the view, layers, color, the app shell and its spec, brush settings, selection tools |
| [Stage specs](build-a-pen-web-app/specs/README.md) | The app built in stages, with exact requirements and checks; how to test; the reference apps |
| [Pen input on Windows](pen-input-on-windows/README.md) | Windows pen input in depth: Wintab and WM\_POINTER, the pipeline, Windows' own pen behaviors, injecting pen input for tests |
| [Build a Scribble app](build-a-scribble-app/README.md) | A first pen app on Windows, in native C++, WinForms and WPF |
| [Build a pen Windows app](build-a-pen-windows-app/README.md) | The painting app on Windows, in C# with Avalonia and WinPenKit |
| [Rendering options](rendering-for-pen-apps.md), [Misc](misc/README.md), [References](references.md) | Background: rendering libraries, how Krita and Qt handle pens, tools, SDKs, hardware |

*Draft* in a page's title or opening means it has not been tested by a build yet.

## Related projects

* [WinPenKit](https://github.com/TheSevenPens/WinPenKit): one pen input library for Windows, over Wintab and WM\_POINTER.
* [Stroke Corpus](https://github.com/TheSevenPens/StrokeCorpus): real recorded pen strokes, for testing without a pen.
* [Wacom\_WintabDN](https://github.com/TheSevenPens/Wacom_WinTabDN): a modernized copy of Wacom's low-level Wintab library for .NET. It does exactly what Wacom's does, with cleaner code. Kept as the start of the exploration of Windows pen input APIs, not because anyone needs it now.
