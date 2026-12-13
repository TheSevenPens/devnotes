---
description: What turns the hover cursor on and off, and how to hide it.
---

# Controlling its visibility

The **pen visualization** setting decides whether the diamond appears. Turning it off does not leave you without a cursor: you get the normal mouse pointer instead.

## To hide it

1. Run [atnas-winink-use-normal-pointer.reg](registry/atnas-winink-use-normal-pointer.reg) and approve the administrator prompt.
2. Restart. Signing out may be enough, but has not been tested.

```
Windows Registry Editor Version 5.00

[HKEY_LOCAL_MACHINE\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System]
"EnableCursorSuppression"=dword:00000000

[HKEY_CURRENT_USER\Control Panel\Cursors]
"PenVisualization"=dword:00000000
```

## To bring it back

Run [atnas-undo-winink-use-normal-pointer.reg](registry/atnas-undo-winink-use-normal-pointer.reg), then restart.

```
Windows Registry Editor Version 5.00

[HKEY_LOCAL_MACHINE\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System]
"EnableCursorSuppression"=-

[HKEY_CURRENT_USER\Control Panel\Cursors]
"PenVisualization"=-
```

{% hint style="warning" %}
**The undo script deletes both values. It does not restore what was there before.** A [2014 article about Windows 8.1](https://www.kapilarya.com/fix-cursor-disappears-weirdly-windows-8-1) reports that `EnableCursorSuppression` is normally present and set to 1, so deleting it may not match the original state. Before hiding the cursor, note both values:

```powershell
reg query "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System" /v EnableCursorSuppression
reg query "HKCU\Control Panel\Cursors" /v PenVisualization
```
{% endhint %}

The undo script has not been tested.

## What each value does

| Value | Effect on the hover cursor | How we know |
| --- | --- | --- |
| `PenVisualization` | 0 hides it. `0x20` is the bit for the pen cursor. | Documented by Microsoft as a setting, and tested |
| `EnableCursorSuppression` | Unknown | Not tested, and no Microsoft documentation found |

### `PenVisualization`

This holds a set of flags, which Microsoft documents as [pen visualization](https://learn.microsoft.com/windows/win32/winmsg/pen-visualization):

| Flag | Value | Controls |
| --- | --- | --- |
| `PENVISUALIZATION_OFF` | `0x00` | everything below, off |
| `PENVISUALIZATION_TAP` | `0x01` | tap feedback |
| `PENVISUALIZATION_DOUBLETAP` | `0x02` | double-tap feedback |
| `PENVISUALIZATION_CURSOR` | `0x20` | **the pen cursor** |
| `PENVISUALIZATION_ON` | `0x23` | everything above, on |

So the value 0 in the script **also turns off the tap and double-tap effects**. By the flags, `0x03` should hide only the cursor and keep those effects. That has not been tested.

Microsoft documents the flags but not the registry value. On the test machine the registry value and the setting Windows reported were both 0.

### `EnableCursorSuppression`

Cursor suppression is how Windows hides the mouse pointer during touch and pen use. The script sets it to 0, presumably so the arrow stays visible. During our test it stayed at 0, and turning pen visualization on was enough to show the diamond. So setting it to 0 **does not hide the diamond by itself**. Whether the arrow would still appear with it left at 1 is untested.

### What was tested

With a simulated pen, on Windows 11 build 26300, with `EnableCursorSuppression` at 0, in this order:

| Step | Pen visualization | Cursor while hovering |
| --- | --- | --- |
| After a restart with the registry value at 0 | `0x00` | the normal arrow |
| Turned on with `SystemParametersInfo` | `0x23` | the diamond, at once |
| Turned off with `SystemParametersInfo` | `0x00` | **still the diamond** |

The last row means that **reading 0 does not prove the diamond is off.** Turning it on was immediate. Turning it off was not, and sending the change notification (`SPIF_SENDCHANGE`) did not help. A restart is expected to clear it, because that is how the first row began.

{% hint style="info" %}
A variant of these scripts puts both values under `HKCU\Software\Microsoft\Wisp\Pen\SysEventParameters` instead. We found no evidence that Windows reads them there, and it has not been tested. Use the versions on this page.
{% endhint %}

## From code

`SystemParametersInfo` reads and changes the same setting. **Use it to turn the diamond on, not off**: in testing, turning it off changed the reported value but the diamond stayed. With a last argument of 0, the change is not saved to the user's profile.

```c
ULONG original = 0;
SystemParametersInfoW(SPI_GETPENVISUALIZATION, 0, &original, 0);                   // 0x201E

SystemParametersInfoW(SPI_SETPENVISUALIZATION, 0, (PVOID)PENVISUALIZATION_ON, 0);  // 0x201F
// ... the diamond is now on, for every application ...

SystemParametersInfoW(SPI_SETPENVISUALIZATION, 0, (PVOID)(ULONG_PTR)original, 0);  // may not hide it
```

* **Reading takes a pointer, and writing takes the value itself.** Passing the value is what worked in testing.
* **It affects every application**, and you may not be able to undo it without a restart. Warn the user first.

To change the cursor over one window only, set the window's own cursor: see [Hide the cursor during a pen hold](../disable-press-and-hold-right-click/hide-the-cursor-during-a-pen-hold.md). That has not been tested against the diamond.

## If the diamond does not appear

1. **Check pen visualization.** If it is 0, or lacks `0x20`, the diamond is probably off. `python scripts/ink_hover_cursor.py verify` prints the value.
2. **Check how the pen arrives.** The diamond is for a pen delivered through Windows Ink. A tablet driver in Wintab or mouse mode may not produce it. See [Windows pen & touch settings](../windows-pen-touch-settings.md).
