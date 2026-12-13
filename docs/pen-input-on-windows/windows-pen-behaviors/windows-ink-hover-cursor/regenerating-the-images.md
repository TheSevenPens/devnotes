---
description: Rebuild every hover cursor image, and check them against a new version of Windows.
---

# Regenerating the images

One script makes every image in this section: [ink_hover_cursor.py](scripts/ink_hover_cursor.py). It reads the cursor from the copy of Windows it runs on.

## What you need

* Windows
* Python with Pillow: `python -m pip install pillow`

No pen or tablet is needed. Run the commands from `pen-input-on-windows/windows-pen-behaviors/windows-ink-hover-cursor`.

## Make the images

To get every variation in a folder of your choice:

```powershell
python scripts/ink_hover_cursor.py make --out C:\temp\ink-hover
```

To replace the images these pages show, in `.gitbook/assets`:

```powershell
python scripts/ink_hover_cursor.py make --docs
```

Then look at the result of `git status`. **No changes to the images means Windows still has the same cursor.** A different Pillow version or font can change some files without the cursor having changed.

## What it makes

| Files | What they show |
| --- | --- |
| `ink-hover.cur`, `.svg`, `-9x9.png`, `-32x32.png`, `-enlarged.png` | the stored cursor |
| `ink-hover-on-black-gray-white.png` | the stored cursor on three backgrounds |
| `ink-hover-drawn-<size>px.png` | the cursor as Windows scales it, transparent |
| `ink-hover-stored-vs-drawn.png` | stored above, blurred below |
| `mouse-vs-ink-original-<color>.png` | arrow and diamond, stored pixels, enlarged 64 times |
| `mouse-vs-ink-drawn-<zoom>x-<color>.png` | arrow and diamond as a 4K screen at 200% shows them, magnified 1 to 32 times |

The side-by-sides are 3840×2160, on blue (`#0063B1`) or gray (`#C9CED6`). Each also has a `-labeled` version. To change the colors or sizes, edit `BLUE`, `GRAY` and the `sets` in `make`.

`make` reads the standard white Windows arrow from its file, so your own pointer theme and size do not affect the images.

## Check that it is still the right cursor

Do this after a major Windows update.

```powershell
python scripts/ink_hover_cursor.py verify --enable
```

This simulates a hover on each monitor and compares what Windows draws with resource 32664. Do not touch the mouse while it runs.

* **It turns the pen cursor on, and the diamond may stay until you restart.** It does not change the saved setting. Leave out `--enable` to keep it from changing anything; the check then works only if the diamond is already showing.
* A match without `--enable` is valid even if the script reports pen visualization as `0x0`, because [that value can be out of date](controlling-visibility.md#what-was-tested).
* `MATCH` means the resource is correct.
* `hover cursor not seen` means it was not drawn, or no longer matches.

## If Windows changes the cursor

```powershell
python scripts/ink_hover_cursor.py find
```

This lists every 32-bit color cursor in `user32.dll` and `ninput.dll`. Look for a 32×32 cursor with hotspot (16, 16) whose pixels fill a small box in the center; today that is the box (12, 12, 21, 21). If the number changed, update `RESOURCE_ID` in the script and the [facts table](README.md). If larger sizes appear, the blur described there may be gone.

If nothing fits, Windows may have moved it to another file. [How we found it](how-we-found-it.md) describes the search.
