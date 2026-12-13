---
description: How the hover cursor was located, confirmed, and captured.
---

# How we found it

The starting point was advice that the hover cursor is drawn on the fly inside the Windows pen pipeline, has no file behind it, and can only be captured from the screen. All of that turned out to be wrong: it is an ordinary cursor resource. This page records the steps, so the result can be checked or repeated.

## 1. Search the system files

We listed the cursor resources in `user32.dll`, `ninput.dll` and other Windows input libraries. Only a few are modern 32-bit color cursors with a centered hotspot:

| Resource | Contents |
| --- | --- |
| `user32.dll` 32664 | **the diamond** |
| `user32.dll` 32667 | the diamond with a question mark, lower left |
| `user32.dll` 32668 | the diamond with a question mark, lower right |
| `user32.dll` 32670 | one nearly invisible pixel |
| `ninput.dll` 1 | one nearly invisible pixel |

32664 was the likely answer. Finding an image in a file does not prove that Windows shows it, so the next step was to watch it happen.

## 2. Hover without a pen

Windows can simulate a pen:

1. `CreateSyntheticPointerDevice` creates a virtual pen.
2. `InjectSyntheticPointerInput` with the in-range flag, and **without** the in-contact flag, makes it hover.

This makes the test repeatable, and needs no tablet. It also means a physical pen has not been used to confirm the result.

## 3. Read what Windows draws

Ordinary screenshots leave the cursor out. The desktop duplication API provides it separately: `IDXGIOutputDuplication::GetFramePointerShape` returns the cursor's own bitmap, with nothing behind it.

**The first attempt showed the arrow, not the diamond.** The test machine had pen visualization set to 0. With it set to `0x23`, the diamond appeared at once, and then [stayed after the setting went back to 0](controlling-visibility.md#what-was-tested). That is also how we learned [what controls it](controlling-visibility.md).

## 4. Prove they are the same

The captures were larger and blurrier than the stored cursor: 192 pixels at 200% scaling and 144 at 150%, because the pointer size was set to 96. Comparing by eye was not enough.

Asking Windows to load resource 32664 at 144 and 192 pixels, using `LoadImage`, applies Windows' own scaling. The results **matched the captures on every pixel**, after allowing for the trap below. That proves two things:

* Resource 32664 is the hover cursor.
* `LoadImage` reproduces what appears on screen at a given size, so most images need no capture at all.

## Traps

**Captured color is premultiplied.** The bitmap from desktop duplication has each color already multiplied by its transparency. Saving it as an ordinary PNG makes soft edges too dark. Our first captures had this fault. Load the cursor with `LoadImage` instead, and use the capture only to compare.

**`LoadImage` gives a damaged image to a DPI-aware program.** On the test machine, loading the cursor from a DPI-aware thread gave a distorted image at every size, even 32. It looked as if Windows had already resized it once. Switch the thread to DPI-unaware first, with `SetThreadDpiAwarenessContext(DPI_AWARENESS_CONTEXT_UNAWARE)`. Getting this wrong made the first version of our check report no match while the diamond was on screen. The script now does it for you.

**`GetCursorInfo` did not help.** It reported the arrow during the first hover. That was with pen visualization off, so it was probably correct, but we did not try it again with the diamond showing.

**Magnify with nearest-neighbor scaling.** Otherwise your own blur is indistinguishable from Windows' blur.
