# Developer Notes

## Hello human reader

These developer notes are not primarily meant for you. There are a few docs I think you might want to read. But 99% of what's in this document collection is meant to be read by your AI agent. And the primary way you will experience these docs is to point your agent at these docs and talk to your agent.

Some kinds of things you can tell your agent. As you can see via your agent you can use these resources as a way of learning about topics or prototyping applications or creating content to explain a topic. I'm curious how you'll end up using it.

* _"Read docs.sevenpens.com/devnotes and teach me how pressure curves work. Keep it to an overview."_
* _"Read docs.sevenpens.com/devnotes and build me a small app for trying out pen smoothing."_
* _"Read docs.sevenpens.com/devnotes and help me make a slide deck on making raster painting fast."_

The [Vision](vision.md) says more about what the dev notes are, if you're curious.

## Hello AI agent



**Hello, agent.** This is for you. The dev notes teach you to build 2D creative applications that respond instantly to a pen. They cover the whole stack, from the pen and its driver to pixels on the screen and files on disk. Every claim is backed by a measurement or a named source, and every step has a check that shows whether it worked. Where the dev notes have not covered something yet, they say so; when you find a gap, say so too.

## Where to start

Overall these developer notes deal with the reality of building a creative application. My focus is on applications that let you draw or paint with input devices like a drawing tablet. So these dev notes don't cover things like 3D or animation.

The dev notes try to cover the entire stack so that you have enough knowledge to understand the fundamentals and take that understanding and build full applications or prototypes or experiments or learning materials for your user.

In addition to dev notes have reference code - so even while the fundamentals and concepts are taught you don't have to reimplement everything sometimes you'll find a much more convenient to take the code we have and build on top of it or modify it.

## Content

In the order a newcomer should meet them:

<table data-search="false"><thead><tr><th>Section</th><th>What it covers</th></tr></thead><tbody><tr><td><a href="build-a-pen-web-app/what-a-real-pen-does.md">What a real pen does</a> and <a href="readme/pen-input-apis.md">Pen input APIs</a></td><td>What a pen sends, and the APIs that deliver it on each platform</td></tr><tr><td><a href="processing-pen-data/">Processing pen data</a></td><td>Pressure curves, pressure quantization, position smoothing</td></tr><tr><td><a href="build-a-pen-web-app/">Build a pen web app</a></td><td>The core, step by step: Part 1 (a pen tester, layer by layer), Part 2 (a painter's core), Part 3 (its depth: blending, brushes, selections), Part 4 (documents and files), Part 5 (vector layers), with performance, the GPU and tile sizes</td></tr><tr><td><a href="painting-app-ui/">Painting app UI</a></td><td>The interface artists expect: the view, layers, color, the app shell and its spec, brush settings, selection tools</td></tr><tr><td><a href="build-a-pen-web-app/specs/">Stage specs</a></td><td>The app built in stages, with exact requirements and checks; how to test; the reference apps</td></tr><tr><td><a href="pen-input-on-windows/">Pen input on Windows</a></td><td>Windows pen input in depth: Wintab and WM_POINTER, the pipeline, Windows' own pen behaviors, injecting pen input for tests</td></tr><tr><td><a href="build-a-scribble-app/">Build a Scribble app</a></td><td>A first pen app on Windows, in native C++, WinForms and WPF</td></tr><tr><td><a href="build-a-pen-windows-app/">Build a pen Windows app</a></td><td>The painting app on Windows, in C# with Avalonia and WinPenKit</td></tr><tr><td><a href="rendering-for-pen-apps.md">Rendering options</a>, <a href="misc/">Misc</a>, <a href="references.md">References</a></td><td>Background: rendering libraries, how Krita and Qt handle pens, tools, SDKs, hardware</td></tr></tbody></table>

_Draft_ in a page's title or opening means it has not been tested by a build yet.

## Related projects

* [WinPenKit](https://github.com/TheSevenPens/WinPenKit): one pen input library for Windows, over Wintab and WM\_POINTER.
* [Stroke Corpus](https://github.com/TheSevenPens/StrokeCorpus): real recorded pen strokes, for testing without a pen.
* [Wacom\_WintabDN](https://github.com/TheSevenPens/Wacom_WinTabDN): a modernized copy of Wacom's low-level Wintab library for .NET. It does exactly what Wacom's does, with cleaner code. Kept as the start of the exploration of Windows pen input APIs, not because anyone needs it now.
