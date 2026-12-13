---
description: The small diamond Windows shows in place of the arrow while a pen hovers.
---

# The Windows Ink hover cursor

When a pen hovers as a Windows Ink pen, Windows replaces the mouse arrow with a small white diamond with a black outline. Windows draws it, not the application.

![The hover cursor, enlarged, on black, gray and white](../../../.gitbook/assets/ink-hover-on-black-gray-white.png)

Here it is beside the standard arrow, at the same scale:

![The mouse arrow on the left, and the much smaller hover cursor on the right](../../../.gitbook/assets/mouse-vs-ink-original-blue-labeled.png)

## The facts

| | |
| --- | --- |
| Where it is stored | `user32.dll`, cursor resource **32664** |
| Stored size | 32×32, and **only** that size |
| Visible part | 9×9 pixels, from (12, 12) to (20, 20) |
| Hotspot | (16, 16), the center of the diamond |
| Colors | black, white, and two grays (128 and 168) |
| Transparency | none partial: every pixel is fully solid or fully transparent |
| What turns it on and off | [the pen visualization setting](controlling-visibility.md) |

The resource number is not documented by Microsoft, so a Windows update could change it. Checked on Windows 11 build 26300, December 2026.

## Why it looks blurry on screen

The stored cursor is sharp. It looks blurry because Windows usually has to enlarge it.

Windows asks for a cursor of 32 pixels × the pointer size setting × the display scale. With only a 32-pixel version of this cursor to work from, it stretches that one, blending neighboring pixels. The result has gray edges and a soft dark halo that the original does not have.

| Pointer size | Display scale | Cursor image | Enlargement |
| --- | --- | --- | --- |
| Default (32) | 100% | 32×32 | none, so it should be sharp |
| Default (32) | 150% | 48×48 | 1.5× |
| Default (32) | 200% | 64×64 | 2× |
| 96 | 150% | 144×144 | 4.5× |
| 96 | 200% | 192×192 | 6× |

The two 96 rows were captured from the screen. The others follow from the same rule and were not captured.

![Top: the stored cursor. Bottom: the same cursor as Windows draws it at six times the size, with blurred edges](../../../.gitbook/assets/ink-hover-stored-vs-drawn.png)

The standard arrow does not have this problem at the sizes above up to 128, because its file holds 32, 48, 64, 96 and 128 pixel versions. Below are both cursors as a 4K screen at 200% shows them, magnified 16 times: a sharp arrow and a soft diamond.

![The arrow with sharp edges beside the diamond with blurred edges](../../../.gitbook/assets/mouse-vs-ink-drawn-16x-blue-labeled.png)

## Files

| File | Use it for |
| --- | --- |
| [ink-hover-enlarged.png](../../../.gitbook/assets/ink-hover-enlarged.png) | videos and diagrams |
| [ink-hover.svg](../../../.gitbook/assets/ink-hover.svg) | any size |
| [ink-hover-9x9.png](../../../.gitbook/assets/ink-hover-9x9.png) | the visible pixels |
| [ink-hover-32x32.png](../../../.gitbook/assets/ink-hover-32x32.png) | the whole stored image |
| [ink-hover.cur](../../../.gitbook/assets/ink-hover.cur) | a working cursor file |
| [mouse-vs-ink-drawn-1x-blue-labeled.png](../../../.gitbook/assets/mouse-vs-ink-drawn-1x-blue-labeled.png) | true size on a 4K screen at 200%; view it at 100% zoom |

When enlarging any of these, use nearest-neighbor scaling. Anything else adds blur that is not in the original.

## In this section

* [Controlling its visibility](controlling-visibility.md): the settings and registry values, and scripts to hide it and bring it back.
* [How we found it](how-we-found-it.md): the evidence, and the wrong turns.
* [Regenerating the images](regenerating-the-images.md): the script that makes every image here.
