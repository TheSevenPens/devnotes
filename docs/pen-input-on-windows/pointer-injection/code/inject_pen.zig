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
