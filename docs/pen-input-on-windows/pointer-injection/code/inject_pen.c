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
