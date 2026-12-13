---
description: Creating a synthetic pen with CreateSyntheticPointerDevice and drawing with InjectSyntheticPointerInput.
---

# Injecting WM\_POINTER input

Windows 10 version 1809 added an API for creating a synthetic pen. Input injected through it is delivered as WM\_POINTER messages to whichever window is under the injected position, as with a real pen. It also reaches the framework pen APIs built on WM\_POINTER.

## The three calls

```c
HSYNTHETICPOINTERDEVICE CreateSyntheticPointerDevice(
    POINTER_INPUT_TYPE    pointerType,  // PT_PEN or PT_TOUCH
    ULONG                 maxCount,     // must be 1 for PT_PEN
    POINTER_FEEDBACK_MODE mode);

BOOL InjectSyntheticPointerInput(
    HSYNTHETICPOINTERDEVICE  device,
    const POINTER_TYPE_INFO *pointerInfo,
    UINT32                   count);    // must be 1 for PT_PEN

void DestroySyntheticPointerDevice(HSYNTHETICPOINTERDEVICE device);
```

All three are in `user32.dll` and declared in `winuser.h`. A synthetic pen device has exactly one contact, so both counts are 1.

`mode` controls the visual feedback Windows draws for the injected pen:

| Value | Name | Microsoft's description |
| --- | --- | --- |
| 1 | `POINTER_FEEDBACK_DEFAULT` | Feedback may be suppressed by the user's pen and touch settings |
| 2 | `POINTER_FEEDBACK_INDIRECT` | Feedback overrides the user's pen and touch settings |
| 3 | `POINTER_FEEDBACK_NONE` | Feedback is disabled |

Use `POINTER_FEEDBACK_NONE` for tests, so that ripples and rings do not appear in screenshots.

## What one injected point holds

Each call passes one `POINTER_TYPE_INFO` with `type = PT_PEN`. Its `penInfo` member is a `POINTER_PEN_INFO`:

| Field | Range (from Microsoft's documentation) |
| --- | --- |
| `pointerInfo.ptPixelLocation` | Pixels, relative to the top left of the virtual screen |
| `pointerInfo.pointerFlags` | The contact state; see below |
| `penMask` | Which of the following fields are valid |
| `pressure` | 0 to 1024 |
| `rotation` | 0 to 359 degrees, clockwise |
| `tiltX` | -90 to +90 degrees, positive to the right |
| `tiltY` | -90 to +90 degrees, positive toward the user |
| `penFlags` | Barrel button, eraser, inverted |

Position is a whole pixel. Pressure is a whole number. Injected input cannot carry the sub-pixel positions or the finer pressure steps a real tablet reports.

### Where (0, 0) is: the virtual screen

Windows has two ways to say where a point is on the desktop, and `ptPixelLocation` uses the less familiar one.

* **Screen coordinates** put (0, 0) at the top-left corner of the **primary** monitor. A monitor placed above or to the left of the primary has negative coordinates. This is what `GetCursorPos` and `ClientToScreen` give.
* **The virtual screen** is the rectangle that contains every monitor. Its top-left corner, in screen coordinates, is `(GetSystemMetrics(SM_XVIRTUALSCREEN), GetSystemMetrics(SM_YVIRTUALSCREEN))` (the two constants are 76 and 77). `ptPixelLocation` is measured from that corner.

On a single monitor, or when no monitor is above or left of the primary, the corner is (0, 0) and the two agree. Otherwise, convert before injecting:

```c
// x, y: physical-pixel screen coordinates, for example from ClientToScreen
int vx = x - GetSystemMetrics(SM_XVIRTUALSCREEN);
int vy = y - GetSystemMetrics(SM_YVIRTUALSCREEN);
```

```
  virtual screen corner (0, -314) in screen coordinates
  ┌───────────────────────────┐
  │ second monitor, above     │
  ├───────────────┬───────────┘
  │ primary       │   screen (0, 0) is here, at the primary's corner
  │   ● pen       │   inject at (x - 0, y - (-314)) = (x, y + 314)
  └───────────────┘
```

**Measured** by an AI agent (Codex, building the pen tester for [devnotes #73](https://github.com/TheSevenPens/devnotes/issues/73)) with Chrome 159 at 225% display scale on a machine whose virtual screen corner was (0, −314): injecting screen coordinates unchanged put the stroke 314 physical pixels too high (client y 151.67 instead of about 291 in CSS pixels; 314 / 2.25 = 139.6). Subtracting the corner put it at 291.22, where it belonged.

## Drawing a stroke

A stroke is a sequence of calls. The contact state is in `pointerFlags`. **Every call also sets `POINTER_FLAG_PRIMARY`** (`0x2000`): a single pen is the primary pointer, and without the flag Chrome ignores the input (see [Against Chrome](#against-chrome)).

| Step | Flags (each also `\| POINTER_FLAG_PRIMARY`) |
| --- | --- |
| Hover | `POINTER_FLAG_INRANGE \| POINTER_FLAG_UPDATE` |
| Pen down | `POINTER_FLAG_INRANGE \| POINTER_FLAG_INCONTACT \| POINTER_FLAG_DOWN` |
| Move while down | `POINTER_FLAG_INRANGE \| POINTER_FLAG_INCONTACT \| POINTER_FLAG_UPDATE` |
| Pen up, still hovering | `POINTER_FLAG_INRANGE \| POINTER_FLAG_UP` |
| Leave | `POINTER_FLAG_UPDATE` (no `INRANGE`) |

## Sample code

Both samples draw the same stroke: 300 pixels to the right, with pressure rising and falling and the pen leaning further right as it goes. Each is a complete program. Open a drawing application, put its canvas under (500, 400) on the primary monitor, and run the sample.

### C

[code/inject_pen.c](code/inject_pen.c)

```c
// inject_pen.c: draw one stroke with a synthetic pen.
// Build (MSVC):  cl inject_pen.c user32.lib
// Build (Zig):   zig cc -target x86_64-windows-gnu inject_pen.c -luser32 -o inject_pen.exe
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <stdio.h>

static void InjectPen(HSYNTHETICPOINTERDEVICE pen, int x, int y,
                      POINTER_FLAGS flags, UINT32 pressure, INT32 tiltX)
{
    POINTER_TYPE_INFO info = {0};
    info.type = PT_PEN;
    info.penInfo.pointerInfo.pointerType = PT_PEN;
    info.penInfo.pointerInfo.ptPixelLocation.x = x;
    info.penInfo.pointerInfo.ptPixelLocation.y = y;
    info.penInfo.pointerInfo.pointerFlags = flags;
    info.penInfo.penMask = PEN_MASK_PRESSURE | PEN_MASK_TILT_X;
    info.penInfo.pressure = pressure;   // 0..1024
    info.penInfo.tiltX = tiltX;         // -90..90
    if (!InjectSyntheticPointerInput(pen, &info, 1))
        printf("InjectSyntheticPointerInput failed: %lu\n", GetLastError());
}

int main(void)
{
    // Positions are physical pixels, so opt out of DPI virtualization.
    SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);

    HSYNTHETICPOINTERDEVICE pen =
        CreateSyntheticPointerDevice(PT_PEN, 1, POINTER_FEEDBACK_NONE);
    if (!pen) {
        printf("CreateSyntheticPointerDevice failed: %lu\n", GetLastError());
        return 1;
    }

    const POINTER_FLAGS HOVER = POINTER_FLAG_PRIMARY | POINTER_FLAG_INRANGE | POINTER_FLAG_UPDATE;
    const POINTER_FLAGS DOWN  = POINTER_FLAG_PRIMARY | POINTER_FLAG_INRANGE | POINTER_FLAG_INCONTACT | POINTER_FLAG_DOWN;
    const POINTER_FLAGS MOVE  = POINTER_FLAG_PRIMARY | POINTER_FLAG_INRANGE | POINTER_FLAG_INCONTACT | POINTER_FLAG_UPDATE;
    const POINTER_FLAGS UP    = POINTER_FLAG_PRIMARY | POINTER_FLAG_INRANGE | POINTER_FLAG_UP;
    const POINTER_FLAGS LEAVE = POINTER_FLAG_PRIMARY | POINTER_FLAG_UPDATE;

    int x0 = 500, y0 = 400;
    InjectPen(pen, x0, y0, HOVER, 0, 0);
    Sleep(20);
    InjectPen(pen, x0, y0, DOWN, 50, 0);
    for (int i = 1; i <= 100; i++) {
        // Pressure rises then falls; the pen leans right as it goes.
        UINT32 pressure = (UINT32)(50 + 900 * (i <= 50 ? i : 100 - i) / 50);
        InjectPen(pen, x0 + i * 3, y0, MOVE, pressure, i / 4);
        Sleep(5);
    }
    InjectPen(pen, x0 + 300, y0, UP, 0, 0);
    Sleep(20);
    InjectPen(pen, x0 + 300, y0, LEAVE, 0, 0);

    DestroySyntheticPointerDevice(pen);
    return 0;
}
```

### Zig

[code/inject_pen.zig](code/inject_pen.zig). The Zig standard library does not declare the pointer injection API, so the sample declares the structures and functions itself. The `comptime` block checks the structure sizes against the values the Windows SDK headers give, for both 64-bit and 32-bit builds.

```zig
// inject_pen.zig: draw one stroke with a synthetic pen.
// Build: zig build-exe -target x86_64-windows inject_pen.zig -luser32 -lkernel32
// Written against Zig 0.17. The Win32 declarations are written out here
// rather than taken from std, because std.os.windows does not cover them.
const std = @import("std");

const HANDLE = ?*anyopaque;

const POINT = extern struct { x: i32, y: i32 };
const RECT = extern struct { left: i32, top: i32, right: i32, bottom: i32 };

const PT_PEN: u32 = 3;
const POINTER_FEEDBACK_NONE: u32 = 3;

const POINTER_FLAG_INRANGE: u32 = 0x0000_0002;
const POINTER_FLAG_INCONTACT: u32 = 0x0000_0004;
const POINTER_FLAG_DOWN: u32 = 0x0001_0000;
const POINTER_FLAG_UPDATE: u32 = 0x0002_0000;
const POINTER_FLAG_UP: u32 = 0x0004_0000;
const POINTER_FLAG_PRIMARY: u32 = 0x0000_2000;

const PEN_MASK_PRESSURE: u32 = 0x1;
const PEN_MASK_TILT_X: u32 = 0x4;

const POINTER_INFO = extern struct {
    pointerType: u32,
    pointerId: u32 = 0,
    frameId: u32 = 0,
    pointerFlags: u32,
    sourceDevice: HANDLE = null,
    hwndTarget: HANDLE = null,
    ptPixelLocation: POINT,
    ptHimetricLocation: POINT = .{ .x = 0, .y = 0 },
    ptPixelLocationRaw: POINT = .{ .x = 0, .y = 0 },
    ptHimetricLocationRaw: POINT = .{ .x = 0, .y = 0 },
    dwTime: u32 = 0,
    historyCount: u32 = 0,
    InputData: i32 = 0,
    dwKeyStates: u32 = 0,
    PerformanceCount: u64 = 0,
    ButtonChangeType: u32 = 0,
};

const POINTER_PEN_INFO = extern struct {
    pointerInfo: POINTER_INFO,
    penFlags: u32 = 0,
    penMask: u32 = 0,
    pressure: u32 = 0, // 0..1024
    rotation: u32 = 0, // 0..359
    tiltX: i32 = 0, // -90..90
    tiltY: i32 = 0, // -90..90
};

const POINTER_TOUCH_INFO = extern struct {
    pointerInfo: POINTER_INFO,
    touchFlags: u32,
    touchMask: u32,
    rcContact: RECT,
    rcContactRaw: RECT,
    orientation: u32,
    pressure: u32,
};

// The union is sized by its larger member, the touch info.
const POINTER_TYPE_INFO = extern struct {
    type: u32,
    info: extern union {
        touchInfo: POINTER_TOUCH_INFO,
        penInfo: POINTER_PEN_INFO,
    },
};

comptime {
    // Sizes from the Windows SDK headers: x64, then x86.
    const x64 = @sizeOf(usize) == 8;
    std.debug.assert(@sizeOf(POINTER_INFO) == if (x64) 96 else 88);
    std.debug.assert(@sizeOf(POINTER_PEN_INFO) == if (x64) 120 else 112);
    std.debug.assert(@sizeOf(POINTER_TYPE_INFO) == if (x64) 152 else 144);
}

extern "user32" fn CreateSyntheticPointerDevice(pointerType: u32, maxCount: u32, mode: u32) callconv(.winapi) HANDLE;
extern "user32" fn InjectSyntheticPointerInput(device: HANDLE, pointerInfo: [*]const POINTER_TYPE_INFO, count: u32) callconv(.winapi) i32;
extern "user32" fn DestroySyntheticPointerDevice(device: HANDLE) callconv(.winapi) void;
extern "user32" fn SetProcessDpiAwarenessContext(value: isize) callconv(.winapi) i32;
extern "kernel32" fn Sleep(ms: u32) callconv(.winapi) void;
extern "kernel32" fn GetLastError() callconv(.winapi) u32;

const DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2: isize = -4;

fn injectPen(pen: HANDLE, x: i32, y: i32, flags: u32, pressure: u32, tilt_x: i32) void {
    const info = [1]POINTER_TYPE_INFO{.{
        .type = PT_PEN,
        .info = .{ .penInfo = .{
            .pointerInfo = .{
                .pointerType = PT_PEN,
                .pointerFlags = flags,
                .ptPixelLocation = .{ .x = x, .y = y },
            },
            .penMask = PEN_MASK_PRESSURE | PEN_MASK_TILT_X,
            .pressure = pressure,
            .tiltX = tilt_x,
        } },
    }};
    if (InjectSyntheticPointerInput(pen, &info, 1) == 0)
        std.debug.print("InjectSyntheticPointerInput failed: {d}\n", .{GetLastError()});
}

pub fn main() u8 {
    // Positions are physical pixels, so opt out of DPI virtualization.
    _ = SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);

    const pen = CreateSyntheticPointerDevice(PT_PEN, 1, POINTER_FEEDBACK_NONE);
    if (pen == null) {
        std.debug.print("CreateSyntheticPointerDevice failed: {d}\n", .{GetLastError()});
        return 1;
    }
    defer DestroySyntheticPointerDevice(pen);

    const hover = POINTER_FLAG_PRIMARY | POINTER_FLAG_INRANGE | POINTER_FLAG_UPDATE;
    const down = POINTER_FLAG_PRIMARY | POINTER_FLAG_INRANGE | POINTER_FLAG_INCONTACT | POINTER_FLAG_DOWN;
    const move = POINTER_FLAG_PRIMARY | POINTER_FLAG_INRANGE | POINTER_FLAG_INCONTACT | POINTER_FLAG_UPDATE;
    const up = POINTER_FLAG_PRIMARY | POINTER_FLAG_INRANGE | POINTER_FLAG_UP;
    const leave = POINTER_FLAG_PRIMARY | POINTER_FLAG_UPDATE;

    const x0: i32 = 500;
    const y0: i32 = 400;
    injectPen(pen, x0, y0, hover, 0, 0);
    Sleep(20);
    injectPen(pen, x0, y0, down, 50, 0);
    var i: i32 = 1;
    while (i <= 100) : (i += 1) {
        // Pressure rises then falls; the pen leans right as it goes.
        const ramp: i32 = if (i <= 50) i else 100 - i;
        const pressure: u32 = @intCast(50 + @divTrunc(900 * ramp, 50));
        injectPen(pen, x0 + i * 3, y0, move, pressure, @divTrunc(i, 4));
        Sleep(5);
    }
    injectPen(pen, x0 + 300, y0, up, 0, 0);
    Sleep(20);
    injectPen(pen, x0 + 300, y0, leave, 0, 0);
    return 0;
}
```

The `Sleep` between points spaces the input out in time, as a pen moving at a steady speed would. Without it, points can arrive faster than the application reads them, and WM\_POINTER then delivers them as coalesced batches (see [Stage 3: Timing](../pipeline/3-timing.md)). Whether that happens with these samples has not been measured.

## Things to know

* **Coordinates are physical pixels, measured from the virtual screen's corner** ([above](#where-0-0-is-the-virtual-screen)). Make the injecting process per-monitor DPI aware. Otherwise the positions you pass and the pixels Windows uses may differ by the display scale.
* **The window under the point gets the input.** Injection does not target a window. Bring the window under test to the front, and check it is fully on screen before injecting.
* **Timestamps come from the injection path.** On this site's test machines, injected input made WM\_POINTER and WinUI look like 1 ms clocks, which they are not on hardware. See [Stage 3: Timing](../pipeline/3-timing.md).
* **Wintab sees none of it.** See [Injecting Wintab input](wintab.md).
* **One known difference from a real pen.** The barrel-button circle did not appear for an injected pen. See [Disable press-and-hold right-click](../windows-pen-behaviors/disable-press-and-hold-right-click/README.md#the-circle-that-appears-when-a-pen-button-is-pressed).

## Against Chrome

First tried by an AI agent (Gemini, building the pen tester for [devnotes #61](https://github.com/TheSevenPens/devnotes/issues/61)) on 12 December 2026, injecting into a visible window of Chrome 159 on Windows at 225% display scale:

* **Without `POINTER_FLAG_PRIMARY`, Chrome received nothing.** `InjectSyntheticPointerInput` returned success over Chrome's window, and the page got no pointer events at all. This page's samples did not set the flag then; they do now.
* **With it, Chrome delivered real pen events:** `pointerType` pen, trusted, pressure on the 1/1024 grid, tilt as sent, coalesced samples (up to 3 per move), and `twist` 225°, which confirms the twist fix in Chrome 157 and later through the real Windows path ([the twist bug](../../build-a-pen-web-app/6-live-input.md#known-chromium-bug-twist-on-windows-before-157)).
* **The eraser did not arrive as the eraser.** With `PEN_FLAG_ERASER | PEN_FLAG_INVERTED` in `penFlags`, with or without `POINTER_FLAG_FIRSTBUTTON`, Chrome reported `buttons` 1, as if the tip were touching, never `buttons` 32 (pressure was 0.5 in Gemini's run; a second agent, Codex, saw the same `buttons` 1 with pressure 0.6328125). How to inject an eraser that Chrome recognises is not known yet.
* **Coordinates must be converted** when a monitor sits above or left of the primary: see [The virtual screen](#where-0-0-is-the-virtual-screen). Codex's first strokes landed 314 physical pixels too high until it did.

These come from the agent's report, not from a run on this site's machines.

## Where this site uses it

* The sample apps' `--selftest` and `--replay` modes drive WM\_POINTER and framework sessions with injected strokes. See [Stage 8: Verifying the pipeline](../pipeline/8-verifying.md).
* The hover-cursor investigation made a synthetic pen hover to capture the cursor. See [How we found it](../windows-pen-behaviors/windows-ink-hover-cursor/how-we-found-it.md).

## What has been checked

| Claim | Status |
| --- | --- |
| Signatures, count limits, feedback modes, `POINTER_PEN_INFO` ranges, Windows 10 1809 minimum | Microsoft's documentation |
| Injected input reaches WM\_POINTER, WinUI 3 and Avalonia sessions | Used by the sample apps' self-tests |
| Injected timestamps do not match hardware | Measured; see [Stage 3](../pipeline/3-timing.md) |
| Injected input does not reach Wintab | Seen in every Wintab self-test attempt |
| The flag sequence in the table | Common practice; not checked against every framework |
| Chrome needs `POINTER_FLAG_PRIMARY`; with it, pen, pressure, tilt, twist and coalesced samples arrive; the eraser flags arrive as the tip | Reported by an AI agent with Chrome 159 (see [Against Chrome](#against-chrome)) |
| Both samples compile for x86 and x86_64 Windows (Zig 0.17.1; the C with `zig cc`, using the MinGW headers) | Checked |
| Structure sizes in the Zig sample match the SDK headers (96, 120, 152 bytes on x64; 88, 112, 144 on x86) | Checked against the MinGW headers |
| Either sample draws the stroke when run | Not run |
| "Relative to the top left of the virtual screen" means measured from the virtual screen's corner, not the primary monitor's, when a monitor sits above the primary | Reported by an AI agent with Chrome 159 (offset of 314 physical pixels, see [The virtual screen](#where-0-0-is-the-virtual-screen)); a monitor to the left not checked |

## Reference

* [`CreateSyntheticPointerDevice`](https://learn.microsoft.com/windows/win32/api/winuser/nf-winuser-createsyntheticpointerdevice)
* [`InjectSyntheticPointerInput`](https://learn.microsoft.com/windows/win32/api/winuser/nf-winuser-injectsyntheticpointerinput)
* [`POINTER_FEEDBACK_MODE`](https://learn.microsoft.com/windows/win32/api/winuser/ne-winuser-pointer_feedback_mode)
* [`POINTER_PEN_INFO`](https://learn.microsoft.com/windows/win32/api/winuser/ns-winuser-pointer_pen_info)
