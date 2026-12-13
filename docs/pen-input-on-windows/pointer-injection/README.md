---
description: Producing pen input from code instead of from a tablet, through WM_POINTER and through Wintab.
---

# Pointer injection

Pointer injection means producing pen input from code. A program creates the points: position, pressure, tilt, buttons and contact state. The application under test receives them through the same API it uses for a real pen, and cannot easily tell them apart from a tablet.

## Why inject pen input

* **Automated tests.** A test can draw a known stroke and check what the application did with it. No person and no tablet are needed.
* **Testing web pages in a real browser.** Script-made events in a page are untrusted and skip the operating system. Injected input reaches the browser as a pen's would. See [Testing with real input](../../build-a-pen-web-app/testing-with-real-input.md), which also covers the macOS equivalent.
* **Repeatable bug reports.** A stroke that shows a problem can be recorded once and played back as often as needed, on any machine.
* **Investigating Windows itself.** Several pages here used injection to find out what Windows does with pen input, for example [How we found the hover cursor](../windows-pen-behaviors/windows-ink-hover-cursor/how-we-found-it.md).

## Two APIs, two methods

Windows has two pen paths, and injection works differently on each.

| | WM\_POINTER | Wintab |
| --- | --- | --- |
| Who delivers the input | Windows | The tablet driver's `wintab32.dll`, loaded into the application's process |
| Injection API | Yes: `CreateSyntheticPointerDevice` and `InjectSyntheticPointerInput` (Windows 10 1809 and later) | None |
| How to inject | Call the API from any process | Put your own `wintab32.dll` where the application loads it, and have it return your packets |
| Scope | Every application on the desktop | Only the application that loaded your DLL |
| Page | [Injecting WM\_POINTER input](wm-pointer.md) | [Injecting Wintab input](wintab.md) |

WM\_POINTER injection goes into Windows, so it also reaches the framework APIs built on WM\_POINTER: WPF stylus events, WinUI 3, Avalonia and WinForms. It does not reach Wintab. Injected pointer input never passes through the tablet driver, so an application reading Wintab sees nothing. This is why every Wintab path in this site's sample apps is marked as needing a person with a real pen (see [Stage 8: Verifying the pipeline](../pipeline/8-verifying.md)). The Wintab page describes the way around that.

## What injection cannot tell you

Injected input tests the application. It does not test the hardware or the driver.

* **Timing.** Injected events carry timestamps made by the injection path, not by a tablet. Measuring timestamp resolution or report rate with injected input measures the injector. See [Stage 3: Timing](../pipeline/3-timing.md).
* **Value resolution.** WM\_POINTER injection takes pressure as a whole number from 0 to 1024. A test that checks pressure precision against a tablet reporting 8192 levels cannot pass through this path.
* **Driver behavior.** How a particular driver scales positions, which DPI it assumes, and how it orders overlapping Wintab contexts all stay untested.
* **Things Windows does only for real devices.** At least one difference has been seen: the barrel-button circle did not appear for an injected pen (see [Disable press-and-hold right-click](../windows-pen-behaviors/disable-press-and-hold-right-click/README.md#the-circle-that-appears-when-a-pen-button-is-pressed)). There may be others.

Use injection to catch regressions in your own code. Confirm anything about hardware with a real pen.
