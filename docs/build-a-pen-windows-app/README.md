---
description: Build the pen painting app of the web guide as a native Windows app - Avalonia, C#, WinPenKit for pen input - reading the guide's platform-neutral pages as they are and these pages in place of its browser-specific ones.
---

# Build a pen Windows app

> **Draft, December 2026.** Written before any agent has built from it. The first build is planned for ChatGPT (Codex, on Windows), through stage 5; what it finds will change these pages.

[Build a pen web app](../build-a-pen-web-app/README.md) teaches how to build a painting app, layer by layer, and checks each layer before the next. About 70% of its words are about painting, not about the browser: the brush engine, layers and undo, blend modes, selections, files, vector layers, the app's interface. Those pages hold on any platform. The rest is about the browser: Pointer Events, `devicePixelRatio`, the canvas, browser storage, the DevTools Protocol ([the audit, devnotes #109](https://github.com/TheSevenPens/devnotes/issues/109)).

This track builds the same app as a **native Windows app**. It does not repeat the guide. It says which pages to read as they are, and replaces the browser-specific ones with Windows pages. The stages, the specs and the checks are the same, so a Windows build and a web build can be compared check by check.

Why do it at all? A native app on a local machine gives the best painting experience: direct access to the pen's full data through Wintab, no browser between the pen and the pixels, and the GPU without a sandbox. And building the same app twice shows which parts of the guide are really general.

## The stack

| Part | Choice | Why |
| --- | --- | --- |
| Language and runtime | **C#** on **.NET 11** (`net11.0-windows`), with its SDK | The current release, released November 2026 (a standard-term release, supported for two years). Every new implementation uses it. WinPenKit itself targets .NET 10, which an app on .NET 11 references without change |
| User interface | **[Avalonia](https://avaloniaui.net/)**, the version WinPenKit builds against (12.1.2 in December 2026) | A modern, open-source UI framework that draws its own controls with Skia, on the GPU. Chosen over WinUI 3 (decided in devnotes #72) |
| Pen input | **[WinPenKit](https://github.com/TheSevenPens/WinPenKit)** and **WinPenKit.Avalonia** | Wintab and Windows pointer input behind one interface, with the traps already handled. It is to this track what Pointer Events are to the web track: given, not rebuilt |
| Drawing | The document on the CPU, exactly as the core pages say; shown through Avalonia's Skia renderer on the GPU | Painting must be exact and testable; showing it must be fast ([Surface and display](1-surface-and-display.md)) |

**Not used:** StrokeKit (Seven's stroke library on top of WinPenKit) and PenDynamicsPaint (Seven's earlier Avalonia painting app). Both are good, and both are cited in these pages as worked examples, but the exercise tests whether the guide's text is enough, so the app is written from the pages, not from that code.

**From December 2026, agent runs start from [the foundation](foundation.md)**: a working app around the drawing engine, so a run spends its time on strokes, latency and rendering. Every stage must also pass [basic drawing acceptance](basic-drawing-acceptance.md): the ordinary app, launched with no flags, and drawn in.

## Before this track: two existing guides

* **[Pen input on Windows](../pen-input-on-windows/README.md)** explains the whole path from the tablet to an app's coordinates, in eight stages: the input APIs (Wintab and `WM_POINTER`), delivery, timing, the mapping from device units to desktop pixels to the canvas, the values, and how to verify it. Read stages 1 to 6 before [Live input](2-live-input.md).
* **[Build a Scribble app](../build-a-scribble-app/README.md)** builds a small pen drawing app on WinPenKit, with self-tests, in several frameworks. Its [framework deltas](../build-a-scribble-app/framework-deltas.md#avalonia) page has the Avalonia section, and its traps are the ones this track's stage 1 must avoid.

## How to read the web guide for this track

Read every page in the web guide's order, and use this table for each one. **Core** pages are read as they are: their checks apply unchanged. **Web** pages are skipped, and the Windows page beside them is read instead. **Mixed** pages are read for their ideas, and the Windows page for their implementation.

| Web guide | For this track | Read instead, or as well |
| --- | --- | --- |
| [Using this guide with an AI agent](../build-a-pen-web-app/using-with-an-ai-agent.md) | Core | |
| [Architecture: three layers](../build-a-pen-web-app/architecture.md) | Core | [The solution](0-the-solution.md), for how the layers become projects |
| [Layer 0: Is pen data arriving?](../build-a-pen-web-app/0-is-pen-data-arriving.md) | Web | [Live input](2-live-input.md#first-is-pen-data-arriving) |
| [Layer 1: Surface](../build-a-pen-web-app/1-surface.md) | Mixed | [Surface and display](1-surface-and-display.md) |
| [Layer 2: Layers and compositing](../build-a-pen-web-app/2-layers.md) | Core | |
| [Layer 3: Display and coordinates](../build-a-pen-web-app/3-display.md) | Web | [Surface and display](1-surface-and-display.md) |
| [Layer 4: Recorded strokes](../build-a-pen-web-app/4-recordings.md) | Core | WinPenKit's `StrokeRecorder` and `StrokeReplay` write and read its own recordings ([Testing](5-testing.md)) |
| [Layer 5: Brush engine](../build-a-pen-web-app/5-brush-engine.md) | Core | |
| [Layer 6: Live pen input](../build-a-pen-web-app/6-live-input.md) | Web | [Live input](2-live-input.md) |
| [Verifying](../build-a-pen-web-app/7-verifying.md) | Mixed | [Testing](5-testing.md) |
| [How painting apps test themselves](../build-a-pen-web-app/how-painting-apps-test-themselves.md) | Core | |
| Part 2: [The view](../build-a-pen-web-app/painter/1-view.md) | Mixed: the maths is core | [Surface and display](1-surface-and-display.md#the-view) |
| Part 2: layers and undo, pressure and smoothing, brushes and tools | Core | Memory: a native app is not limited to a browser tab's few gigabytes, but the budgets still hold |
| Parts 3 and 5 (pages 5 to 13, 17 to 19) | Core | |
| Part 4: [Documents and tabs](../build-a-pen-web-app/documents/14-documents-and-tabs.md) | Core, except the browser's reserved keys | On Windows, Ctrl+N, Ctrl+W and Ctrl+Tab belong to the app |
| Part 4: [The file format](../build-a-pen-web-app/documents/15-the-file-format.md) | Core | Use .NET's `ZipArchive` and `System.IO.Compression` rather than writing a zip writer; keep the page's rules (mimetype first and stored, exact bytes) |
| Part 4: [Saving, opening and autosave](../build-a-pen-web-app/documents/16-saving-opening-and-autosave.md) | Mixed | [Files and autosave](4-files-and-autosave.md) |
| [Performance](../build-a-pen-web-app/performance.md) | Mixed | [Frames and speed](3-frames-and-speed.md) |
| [Testing with real input](../build-a-pen-web-app/testing-with-real-input.md) | Mixed | [Testing](5-testing.md#pen-input-without-a-person) |
| [What a real pen does](../build-a-pen-web-app/what-a-real-pen-does.md) | Core | |
| [Evaluation checklist](../build-a-pen-web-app/checklist.md) | Mixed: skip the browser items | |
| [Painting app UI](../painting-app-ui/README.md), all pages | Core | Where a page mentions a browser control or key, use the Avalonia equivalent |

The **references** (the guide's tested reference code, in JavaScript) stay useful: their checks name the expected values. Port a check by its ID and its numbers, not by translating the code ([Testing](5-testing.md#the-core-checks-ported-by-id)).

## The pages

| Page | Replaces | What it covers |
| --- | --- | --- |
| [The solution](0-the-solution.md) | The web specs' repository layout | Projects, the three layers as assemblies, what may reference what |
| [Surface and display](1-surface-and-display.md) | Layers 1 and 3, the view's implementation | The document in memory; showing it one device pixel per pixel through Avalonia; display scaling; the view |
| [Live input](2-live-input.md) | Layers 0 and 6 | WinPenKit sessions, choosing an API, from desktop pixels to the document, contact and buttons, the eraser, Windows' own pen behaviours |
| [Frames and speed](3-frames-and-speed.md) | The web half of Performance | Drawing once per frame, the render thread, the GPU, measuring |
| [Files and autosave](4-files-and-autosave.md) | Page 16's browser half | Dialogs, writing files safely, autosave and recovery, two copies of the app |
| [Testing](5-testing.md) | Verifying's harness, Testing with real input | The core's checks as unit tests, the app's self-test and replay, headless UI tests, injected input and its limits, display scales |
| [The stages on Windows](stages.md) | | What changes in each stage's spec, and the brief |
| [The Avalonia shell](reference-shell/README.md) | | A ready-made window built to [the shell spec](../painting-app-ui/shell-spec/README.md): menus, docks, status bar, surfaces, keys and themes, with its conformance checks as tests. An app is built behind it |
