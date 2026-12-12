---
description: Injecting pen packets into a Wintab application by replacing wintab32.dll with an emulator or a proxy.
---

# Injecting Wintab input

Wintab has no injection API. Input injected through `InjectSyntheticPointerInput` never passes through the tablet driver, so a Wintab application sees none of it (see [Injecting WM\_POINTER input](wm-pointer.md)). That leaves one way in: replace the `wintab32.dll` the application loads with one you wrote, and have it return your packets.

This page describes how an application finds `wintab32.dll`, the two ways to replace it, what a replacement has to do, and a sketch of one in Zig.

## How an application finds wintab32.dll

Wintab is not part of Windows. Each tablet vendor's driver installs its own `wintab32.dll` into the system folder: the 64-bit DLL in `System32` and the 32-bit DLL in `SysWOW64`. An application loads it by name, either through its import table or, more often, with `LoadLibrary("wintab32.dll")` at run time, so that it still starts when no tablet driver is installed. Qt does the latter (see [Qt pen API implementation notes](../../misc/krita-and-qt/qt-pen-api-implementation-notes.md)).

When a DLL is requested by name, Windows looks in the application's own folder before the system folder. A `wintab32.dll` placed next to the application's `.exe` is loaded instead of the driver's. Nothing else on the machine changes: other applications still load the driver's DLL.

This does not work when:

* **The application loads the DLL by full path**, for example `C:\Windows\System32\wintab32.dll`.
* **The application restricts its DLL search**, with `SetDefaultDllDirectories` or `LoadLibraryEx` and `LOAD_LIBRARY_SEARCH_SYSTEM32`. Then the application folder is not searched.
* **The bitness differs.** A 64-bit application cannot load a 32-bit DLL, or the reverse. Build the replacement for the application's bitness.

Two practical points. Copying a file into `Program Files` needs administrator rights. And this is the same technique malware uses to get code into a process (DLL search-order hijacking), so antivirus software may flag or delete the DLL. Use it on test machines, and remove it when done.

## Two designs: emulator or proxy

| | Emulator | Proxy |
| --- | --- | --- |
| What it is | A complete `wintab32.dll` of your own. No driver is involved. | A `wintab32.dll` that loads the real driver DLL from the system folder and forwards every call to it. |
| Where injected packets come from | Your code only | Your code, added to the real tablet's packets |
| Needs a tablet or driver | No | Yes |
| Real pen in that application | Does not work | Still works |
| Difficulty | Every function the application calls must be written, but each one is simple | Forwarding is simple; mixing two packet streams is not |
| Existing projects | WintabEmulator, Wine | wintab-interposer, WINTAB32Safe |

For automated tests, the emulator is the better choice. It runs on a machine with no tablet, such as a build server, and the test controls every packet.

A proxy is the better choice when the real tablet must keep working, for example to add a recorded stroke during a manual test. Its hard part is merging. The real driver owns the context handle and the serial numbers. Injected packets need serial numbers that do not collide with the driver's. `WTPacketsGet` has to return both streams in time order, and the proxy has to post its own `WT_PACKET` messages for the injected packets without upsetting the driver's.

## What an emulator has to do

### 1. Export the functions

These are the functions applications commonly call. Export at least these, with these names:

| Function | Ordinal | Purpose |
| --- | --- | --- |
| `WTInfoA`, `WTInfoW` | 20, 1020 | Describe the interface, the device, the cursors and the default contexts |
| `WTOpenA`, `WTOpenW` | 21, 1021 | Open a context from a `LOGCONTEXT` |
| `WTClose` | 22 | Close a context |
| `WTPacketsGet` | 23 | Read and remove up to *n* packets |
| `WTPacket` | 24 | Read the packet with a given serial number, and remove it and all older ones |
| `WTEnable` | 40 | Enable or disable a context |
| `WTOverlap` | 41 | Move a context to the top or bottom of the overlap order |
| `WTGetA`, `WTGetW` | 61, 1061 | Read back a context's `LOGCONTEXT` |
| `WTQueueSizeGet`, `WTQueueSizeSet` | 84, 85 | Packet queue size |

The ordinals are the `ORD_` values in Wine's `wintab.h`. Applications normally look functions up by name, but giving the exports these ordinals costs nothing. Other exports exist (`WTPacketsPeek`, `WTDataGet`, `WTSetA`, the `WTMgr` functions and more). Wine lists them all. An application that calls one you did not export fails at load time if it imports it, or gets `NULL` from `GetProcAddress`. [wintab-interposer](https://github.com/jchv/wintab-interposer) logs every call an application makes, so run it once against the real driver to see which functions the application needs.

On 32-bit Windows, `__stdcall` functions are exported with decorated names such as `WTInfoA@12`. Use a `.def` file to export the plain names.

### 2. Describe a device in WTInfo

Applications call `WTInfo` before they open anything:

| Query | What the application learns |
| --- | --- |
| `WTInfo(0, 0, NULL)` | Whether Wintab is present at all. Return a non-zero value: the size of the largest buffer any query needs. |
| `WTI_DEFCONTEXT`, `WTI_DEFSYSCTX` | The default digitizer and system contexts. Most applications start from one of these, change a few fields, and pass it to `WTOpen`. |
| `WTI_DEVICES`, `DVC_X`, `DVC_Y` | The tablet's coordinate range. High-res contexts scale with this. |
| `WTI_DEVICES`, `DVC_NPRESSURE` | The pressure range. The application divides by `axMax` to normalize. |
| `WTI_DEVICES`, `DVC_ORIENTATION` | Three `AXIS` values for azimuth, altitude and twist. Applications commonly check that the azimuth and altitude `axResolution` values are non-zero before using tilt. |
| `WTI_INTERFACE`, `IFC_SPECVERSION` | The specification version. 1.4 is `0x0104`. |

Every call with a `NULL` buffer must return the size the buffer would need. Applications use this to allocate, especially for strings.

### 3. Keep each context's settings

`WTOpen` receives a `LOGCONTEXT`. These fields decide what the application receives:

| Field | Meaning |
| --- | --- |
| `lcPktData` | Which fields each packet contains. This sets the size and layout of a packet. |
| `lcPktMode` | Which of those fields are relative instead of absolute. For `PK_BUTTONS`, relative mode means one press or release event per packet (see [Stage 6: Values](../pipeline/6-values.md)). |
| `lcOptions` | `CXO_MESSAGES` asks for `WT_PACKET` messages. `CXO_SYSTEM` makes it a system context. |
| `lcMsgBase` | The first message number. `WT_PACKET` is `lcMsgBase + 0`, `WT_PROXIMITY` is `lcMsgBase + 5`. The default is `WT_DEFBASE`, `0x7FF0`, but an application can change it. |
| `lcInOrg*`, `lcInExt*` | The part of the tablet the context covers, in tablet counts. |
| `lcOutOrg*`, `lcOutExt*` | The coordinate space positions are reported in. A positive `lcOutExtY` means Y grows upward from the bottom. Many applications pass a negative value to get Y growing downward. |

### 4. Lay out packets exactly

A Wintab packet is not a fixed structure. It holds only the fields set in `lcPktData`, packed one after another in this order:

| Order | Bit | Field | Type |
| --- | --- | --- | --- |
| 1 | `PK_CONTEXT` 0x0001 | `pkContext` | `HCTX`: a handle, so 4 bytes in a 32-bit process and 8 in a 64-bit one |
| 2 | `PK_STATUS` 0x0002 | `pkStatus` | `UINT` |
| 3 | `PK_TIME` 0x0004 | `pkTime` | `DWORD`, milliseconds |
| 4 | `PK_CHANGED` 0x0008 | `pkChanged` | `WTPKT` |
| 5 | `PK_SERIAL_NUMBER` 0x0010 | `pkSerialNumber` | `UINT` |
| 6 | `PK_CURSOR` 0x0020 | `pkCursor` | `UINT` |
| 7 | `PK_BUTTONS` 0x0040 | `pkButtons` | `DWORD` |
| 8 | `PK_X` 0x0080 | `pkX` | `LONG` |
| 9 | `PK_Y` 0x0100 | `pkY` | `LONG` |
| 10 | `PK_Z` 0x0200 | `pkZ` | `LONG` |
| 11 | `PK_NORMAL_PRESSURE` 0x0400 | `pkNormalPressure` | `UINT` |
| 12 | `PK_TANGENT_PRESSURE` 0x0800 | `pkTangentPressure` | `UINT` |
| 13 | `PK_ORIENTATION` 0x1000 | `pkOrientation` | 3 × `int`: azimuth, altitude, twist, in tenths of a degree |
| 14 | `PK_ROTATION` 0x2000 | `pkRotation` | 3 × `int`: pitch, roll, yaw |

Applications describe the same layout to the compiler by defining `PACKETDATA` before including `pktdef.h`. If your DLL packs fields in a different order, or gets the size of `pkContext` wrong, every field after the mistake is read from the wrong offset. The result is plausible-looking garbage rather than an error.

### 5. Scale positions

Positions are produced in tablet counts and scaled from the context's input extent to its output extent, as a driver does:

```
out = lcOutOrg + (in - lcInOrg) × |lcOutExt| / lcInExt
```

then flipped when `lcOutExtY` is positive, because positive means Y counts upward. A system context's output is desktop pixels. A high-res context's output equals its input, so the application receives tablet counts and does its own scaling (see [Stage 4](../pipeline/4-device-to-desktop.md)).

### 6. Queue packets and notify the window

Each context has its own queue. When a packet is added:

* If the queue is full, drop the packet. Drivers do the same, and set `TPS_QUEUE_ERR` on the packet before the gap.
* If `lcOptions` has `CXO_MESSAGES`, post `WT_PACKET` to the window passed to `WTOpen`. `wParam` is the packet's serial number. `lParam` is the context handle.
* When the pen enters or leaves, post `WT_PROXIMITY`. `wParam` is the context handle. The low word of `lParam` is non-zero when the pen enters the context and zero when it leaves. The high word is non-zero when the pen also enters or leaves hardware proximity.

Applications read packets in one of two ways. Some call `WTPacket(hctx, wParam, ...)` for each `WT_PACKET` message. Others ignore the messages and drain the queue with `WTPacketsGet` on a timer or on each message. Both remove what they read, so the queue must follow the rules in the table in step 1.

`TPS_PROXIMITY` in `pkStatus` means the cursor is *out* of the context. A packet with it clear is a pen in range.

## Feeding packets to the emulator

The emulator lives inside the application's process. The test needs a way to reach it.

* **From the same process.** Export one more function, for example `FakeWintab_Inject`. A test that runs inside the application, such as a WinPenKit self-test, finds it with `GetProcAddress(GetModuleHandleW(L"wintab32.dll"), "FakeWintab_Inject")`. This is what the sketch below does.
* **From another process.** For an application you cannot change, such as Krita, the DLL has to listen. A named pipe or a shared-memory ring buffer works. The DLL starts a thread on the first `WTOpen`, reads records from the pipe, and adds them to the queue. The sketch does not do this.

## A sketch in Zig

[code/fake\_wintab.zig](code/fake_wintab.zig) and [code/wintab32.def](code/wintab32.def) are a starting point for an emulator. They implement:

* `WTInfoA` and `WTInfoW` for the queries in step 2, with a fake device covering the whole virtual desktop at 10 tablet counts per pixel, pressure 0 to 8191, and azimuth and altitude in tenths of a degree.
* `WTOpenA`, `WTOpenW`, `WTClose`, `WTEnable`, `WTOverlap`, `WTGetA`, `WTQueueSizeGet`, `WTQueueSizeSet`, `WTPacketsGet` and `WTPacket`.
* Packing by `lcPktData` in the order above, scaling from input to output extents, the Y flip, `WT_PACKET` and `WT_PROXIMITY` messages.
* `FakeWintab_Inject`, which takes desktop pixels (fractional), pressure from 0 to 1, azimuth and altitude in degrees, a button mask and an in-range flag.

It does not implement: more than one open context, relative mode for any field (including buttons), the eraser as a second cursor, per-field `WTInfo` queries on contexts, `WTGetW`, `WTSet`, `WTPacketsPeek`, `WTDataGet`, the `WTMgr` functions, or a cross-process feed.

Build it for the application's bitness, then copy `wintab32.dll` next to the application's `.exe`:

```
zig build-lib -dynamic -target x86_64-windows -O ReleaseSafe fake_wintab.zig wintab32.def --name wintab32 -luser32 -lkernel32
zig build-lib -dynamic -target x86-windows    -O ReleaseSafe fake_wintab.zig wintab32.def --name wintab32 -luser32 -lkernel32
```

The packing function, which is where mistakes are hardest to see:

```zig
fn packInto(out: ?[*]u8, mask: WTPKT, p: Packet) usize {
    var n: usize = 0;
    const put = struct {
        fn f(o: ?[*]u8, off: *usize, bytes: []const u8) void {
            if (o) |dst| @memcpy(dst[off.* .. off.* + bytes.len], bytes);
            off.* += bytes.len;
        }
    }.f;
    if (mask & PK_CONTEXT != 0) put(out, &n, std.mem.asBytes(&the_handle));
    if (mask & PK_STATUS != 0) put(out, &n, std.mem.asBytes(&p.status));
    if (mask & PK_TIME != 0) put(out, &n, std.mem.asBytes(&p.time));
    if (mask & PK_CHANGED != 0) put(out, &n, std.mem.asBytes(&p.changed));
    if (mask & PK_SERIAL_NUMBER != 0) put(out, &n, std.mem.asBytes(&p.serial));
    if (mask & PK_CURSOR != 0) put(out, &n, std.mem.asBytes(&p.cursor));
    if (mask & PK_BUTTONS != 0) put(out, &n, std.mem.asBytes(&p.buttons));
    if (mask & PK_X != 0) put(out, &n, std.mem.asBytes(&p.x));
    if (mask & PK_Y != 0) put(out, &n, std.mem.asBytes(&p.y));
    if (mask & PK_Z != 0) put(out, &n, std.mem.asBytes(&p.z));
    if (mask & PK_NORMAL_PRESSURE != 0) put(out, &n, std.mem.asBytes(&p.normal_pressure));
    if (mask & PK_TANGENT_PRESSURE != 0) put(out, &n, std.mem.asBytes(&p.tangent_pressure));
    if (mask & PK_ORIENTATION != 0) put(out, &n, std.mem.asBytes(&p.orientation));
    if (mask & PK_ROTATION != 0) put(out, &n, std.mem.asBytes(&p.rotation));
    return n;
}
```

Injection: convert to tablet counts, scale to the context, queue, and notify.

```zig
// ---- Injection ------------------------------------------------------------------------------
// The test side calls this. x and y are desktop pixels and may be fractional.
// pressure is 0..1. azimuth and altitude are degrees (see Stage 6 for converting from tilt X/Y).
// in_range = 0 reports the pen leaving proximity.
//
// From inside the same process:
//   const inject = GetProcAddress(GetModuleHandleW(L"wintab32.dll"), "FakeWintab_Inject");
export fn FakeWintab_Inject(x: f64, y: f64, pressure: f32, azimuth_deg: f32, altitude_deg: f32, buttons: u32, in_range: BOOL) callconv(.winapi) BOOL {
    var post_to: HWND = null;
    var serial: u32 = 0;
    var proximity_changed = false;
    var msg_base: u32 = WT_DEFBASE;
    {
        AcquireSRWLockExclusive(&lock);
        defer ReleaseSRWLockExclusive(&lock);
        if (!ctx.open or !ctx.enabled) return 0;
        const f = ctx.fields;

        // Desktop pixels -> tablet counts -> the context's output space.
        const d = desktop();
        const tx: i32 = @intFromFloat(@round((x - @as(f64, @floatFromInt(d.x))) * COUNTS_PER_PIXEL));
        const ty: i32 = @intFromFloat(@round((y - @as(f64, @floatFromInt(d.y))) * COUNTS_PER_PIXEL));
        var oy = scale(ty, f.lcInOrgY, f.lcInExtY, 0, f.lcOutExtY);
        if (f.lcOutExtY > 0) oy = f.lcOutExtY - oy; // positive extent: Y counts up from the bottom
        oy += f.lcOutOrgY;

        proximity_changed = last_in_range != (in_range != 0);
        last_in_range = in_range != 0;

        const p = Packet{
            .status = if (in_range != 0) 0 else TPS_PROXIMITY, // TPS_PROXIMITY set = out of proximity
            .time = GetTickCount(),
            .changed = f.lcPktData,
            .serial = next_serial,
            .cursor = 1, // cursor numbers are per device; 1 is the pen tip here
            .buttons = buttons,
            .x = scale(tx, f.lcInOrgX, f.lcInExtX, f.lcOutOrgX, f.lcOutExtX),
            .y = oy,
            .z = 0,
            .normal_pressure = @intFromFloat(@round(std.math.clamp(pressure, 0, 1) * PRESSURE_MAX)),
            .tangent_pressure = 0,
            .orientation = .{
                .orAzimuth = @intFromFloat(@round(azimuth_deg * 10)),
                .orAltitude = @intFromFloat(@round(altitude_deg * 10)),
                .orTwist = 0,
            },
            .rotation = .{ .roPitch = 0, .roRoll = 0, .roYaw = 0 },
        };
        next_serial +%= 1;

        if (ctx.count == ctx.queue_size) return 0; // queue full: drop, as a driver would
        ctx.queue[(ctx.head + ctx.count) % QUEUE_MAX] = p;
        ctx.count += 1;
        serial = p.serial;
        msg_base = f.lcMsgBase;
        if (f.lcOptions & CXO_MESSAGES != 0) post_to = ctx.hwnd;
    }
    // Post outside the lock. WT_PACKET: wParam = serial number, lParam = context handle.
    if (post_to != null) {
        if (proximity_changed) {
            // WT_PROXIMITY: wParam = context handle. lParam low word: non-zero when entering
            // the context, zero when leaving. High word: non-zero when the pen also enters or
            // leaves hardware proximity, which is always the case with one context covering everything.
            const entering: isize = @intFromBool(in_range != 0);
            _ = PostMessageW(post_to, msg_base + WT_PROXIMITY_OFFSET, @intFromPtr(the_handle), entering | (1 << 16));
        }
        _ = PostMessageW(post_to, msg_base + WT_PACKET_OFFSET, serial, @bitCast(@intFromPtr(the_handle)));
    }
    return 1;
}
```

To convert tilt X and Y into azimuth and altitude before calling `FakeWintab_Inject`, use the formulas in [Stage 6: Values](../pipeline/6-values.md).

## Existing projects

### Wintab emulators and proxies

| Project | Design | What it does | License |
| --- | --- | --- | --- |
| [WintabEmulator](https://github.com/perlfu/WintabEmulator) | Emulator | Implements Wintab on top of the Windows 8 pointer API, so pressure from a pen that only has a Windows Ink driver reaches a Wintab application. Written so PaintTool SAI could read pressure on a Surface Pro. Rename `WintabEmulator.dll` to `wintab32.dll` and put it next to the application; an optional `wintab.ini` configures it. Its README says many advanced Wintab features are not implemented, and that the real tablet driver cannot be used by that application while it is in place. Built with Visual Studio 2012. | MIT |
| [wintab-interposer](https://github.com/jchv/wintab-interposer) | Proxy | Logs every Wintab call an application makes, then forwards it. Loads the real `wintab32.dll` from the system folder, or `wintab32_real.dll` if that fails. Log goes to stderr, or to the file named in `WINTAB_LOG`. Built from code generated by Winedump; needs only MinGW-w64. | ISC |
| [WINTAB32Safe](https://github.com/devil-tamachan/WINTAB32Safe) | Proxy | A wrapper around `wintab32.dll` that works around bugs in specific applications (AzPainter2 and AzDrawing2; a crash with Flash and a PTB-STRP1 tablet). 32-bit only. README in Japanese. | Not checked |
| [Wine `dlls/wintab32`](https://github.com/wine-mirror/wine/tree/master/dlls/wintab32) | Emulator | Wine's complete Wintab, fed by the X11 or macOS tablet driver underneath. `context.c` shows the queue, `WTPacket` and `WTPacketsGet` semantics, and packet packing; `include/wintab.h` has every constant and ordinal. The best reference for how a full implementation behaves. Copying its code into a project brings the LGPL with it. | LGPL 2.1 |

### General DLL proxying

These are not about tablets, but explain or automate building a proxy DLL.

| Project | What it is |
| --- | --- |
| [dll-proxy](https://github.com/enXov/dll-proxy) | Generates a proxy DLL for any DLL, for Windows and for Wine/Proton. Uses `#pragma` export forwarding to the original. |
| [dll-hijack-by-proxying](https://github.com/tothi/dll-hijack-by-proxying) | A tutorial on the proxying technique, written from the security side. Explains forwarding exports so the application keeps working. |
| [WS2\_32-Proxy-DLL](https://github.com/fatrolls/WS2_32-Proxy-DLL) | A complete proxy for `ws2_32.dll` that logs and injects network packets. The same structure as a Wintab proxy, for a different DLL. |

### Reading Wintab

[wintab32.py](https://github.com/jzitelli/wintab32.py) is a Python wrapper for reading from `wintab32.dll`. It is useful as a quick client to test an emulator against. [WinTab resources](../../misc/wintab-resouces.md) lists more Wintab clients and tools.

## What this tests, and what it does not

An emulator tests the application's Wintab code: how it opens contexts, reads and unpacks packets, scales positions, and handles proximity and focus. That is every Wintab path that [Stage 8](../pipeline/8-verifying.md) currently marks as needing a person.

It does not test any real driver. Each driver has its own behavior: which output extent it actually honors, whether it reports physical pixels on mixed-DPI desktops, how it orders overlapping contexts, and when it stops delivering packets after focus changes ([Stage 1](../pipeline/1-source.md) and [Stage 2](../pipeline/2-delivery.md) describe several). An emulator reproduces only the behavior you write into it. Where a test depends on a driver quirk, write the quirk into the emulator deliberately, and still confirm with the real tablet.

## What has been checked

| Claim | Status |
| --- | --- |
| Constants, structure layouts, packet field order, ordinals | Wine's `wintab.h` and `context.c` |
| `WT_PACKET` carries the serial number in `wParam` and the context handle in `lParam` | Wine's implementation |
| The Zig sketch compiles as a DLL for x86 and x86\_64 Windows (Zig 0.17.1), and exports the plain names with the ordinals above | Checked by building it and reading its export table |
| The Zig sketch works with any application | Not run |
| `WT_PROXIMITY` parameter meanings | From the Wintab specification as recalled; not checked against a driver |
| Application folder searched before the system folder for `wintab32.dll` | Standard Windows DLL search order; not tested with a specific application |
| Applications check `axResolution` before using tilt | Common practice; not checked per application |
| Project descriptions | From each project's README; none of them was built or run here |

## Reference

* [Wine `include/wintab.h`](https://github.com/wine-mirror/wine/blob/master/include/wintab.h)
* [Wine `dlls/wintab32/context.c`](https://github.com/wine-mirror/wine/blob/master/dlls/wintab32/context.c)
* [Dynamic-link library search order](https://learn.microsoft.com/windows/win32/dlls/dynamic-link-library-search-order)
