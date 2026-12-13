// fake_wintab.zig: a sketch of a replacement wintab32.dll whose packets come
// from code instead of a tablet. One device, one cursor (the pen), one open
// context at a time, absolute button mode only. Not a full Wintab.
//
// Build (64-bit app):  zig build-lib -dynamic -target x86_64-windows -O ReleaseSafe fake_wintab.zig wintab32.def --name wintab32 -luser32 -lkernel32
// Build (32-bit app):  zig build-lib -dynamic -target x86-windows -O ReleaseSafe fake_wintab.zig wintab32.def --name wintab32 -luser32 -lkernel32
// The .def file gives the exports their plain names and the ordinals from wintab.h.
// Without it, a 32-bit build exports decorated names such as WTInfoA@12.
// Copy wintab32.dll next to the application's .exe.
// Written against Zig 0.17.
const std = @import("std");

const BOOL = i32;
const HWND = ?*anyopaque;
const HCTX = ?*anyopaque; // A handle, so pointer-sized: 4 bytes in a 32-bit app, 8 in a 64-bit one.
const WTPKT = u32;
const FIX32 = u32;

// ---- Win32 ----------------------------------------------------------------
const SRWLOCK = extern struct { ptr: ?*anyopaque = null };
extern "kernel32" fn AcquireSRWLockExclusive(lock: *SRWLOCK) callconv(.winapi) void;
extern "kernel32" fn ReleaseSRWLockExclusive(lock: *SRWLOCK) callconv(.winapi) void;
extern "kernel32" fn GetTickCount() callconv(.winapi) u32;
extern "user32" fn PostMessageW(hwnd: HWND, msg: u32, wparam: usize, lparam: isize) callconv(.winapi) BOOL;
extern "user32" fn GetSystemMetrics(index: i32) callconv(.winapi) i32;
const SM_XVIRTUALSCREEN = 76;
const SM_YVIRTUALSCREEN = 77;
const SM_CXVIRTUALSCREEN = 78;
const SM_CYVIRTUALSCREEN = 79;

// ---- Wintab constants (values from wintab.h / pktdef.h) --------------------
const WTI_INTERFACE = 1;
const WTI_DEFCONTEXT = 3;
const WTI_DEFSYSCTX = 4;
const WTI_DEVICES = 100;
const WTI_CURSORS = 200;

const IFC_WINTABID = 1;
const IFC_SPECVERSION = 2;
const IFC_NDEVICES = 4;
const IFC_NCURSORS = 5;

const DVC_NAME = 1;
const DVC_PKTDATA = 6;
const DVC_X = 12;
const DVC_Y = 13;
const DVC_NPRESSURE = 15;
const DVC_ORIENTATION = 17;

const CSR_NAME = 1;
const CSR_ACTIVE = 2;
const CSR_BUTTONS = 4;
const CSR_TYPE = 20;

const PK_CONTEXT: WTPKT = 0x0001;
const PK_STATUS: WTPKT = 0x0002;
const PK_TIME: WTPKT = 0x0004;
const PK_CHANGED: WTPKT = 0x0008;
const PK_SERIAL_NUMBER: WTPKT = 0x0010;
const PK_CURSOR: WTPKT = 0x0020;
const PK_BUTTONS: WTPKT = 0x0040;
const PK_X: WTPKT = 0x0080;
const PK_Y: WTPKT = 0x0100;
const PK_Z: WTPKT = 0x0200;
const PK_NORMAL_PRESSURE: WTPKT = 0x0400;
const PK_TANGENT_PRESSURE: WTPKT = 0x0800;
const PK_ORIENTATION: WTPKT = 0x1000;
const PK_ROTATION: WTPKT = 0x2000;
const SUPPORTED_PKTDATA: WTPKT = PK_CONTEXT | PK_STATUS | PK_TIME | PK_CHANGED |
    PK_SERIAL_NUMBER | PK_CURSOR | PK_BUTTONS | PK_X | PK_Y | PK_Z |
    PK_NORMAL_PRESSURE | PK_TANGENT_PRESSURE | PK_ORIENTATION | PK_ROTATION;

const CXO_SYSTEM: u32 = 0x0001;
const CXO_MESSAGES: u32 = 0x0004;
const TPS_PROXIMITY: u32 = 0x0001;
const WT_DEFBASE: u32 = 0x7FF0;
const WT_PACKET_OFFSET: u32 = 0; // message = lcMsgBase + 0
const WT_PROXIMITY_OFFSET: u32 = 5;

// ---- Wintab structures -------------------------------------------------------
const AXIS = extern struct { axMin: i32, axMax: i32, axUnits: u32, axResolution: FIX32 };
const ORIENTATION = extern struct { orAzimuth: i32, orAltitude: i32, orTwist: i32 };
const ROTATION = extern struct { roPitch: i32, roRoll: i32, roYaw: i32 };

// Everything in LOGCONTEXT after the name. LOGCONTEXTA and LOGCONTEXTW differ only
// in the name (40 chars vs 40 wide chars), so the rest is shared.
const CtxFields = extern struct {
    lcOptions: u32, lcStatus: u32, lcLocks: u32, lcMsgBase: u32, lcDevice: u32, lcPktRate: u32,
    lcPktData: WTPKT, lcPktMode: WTPKT, lcMoveMask: WTPKT, lcBtnDnMask: u32, lcBtnUpMask: u32,
    lcInOrgX: i32, lcInOrgY: i32, lcInOrgZ: i32, lcInExtX: i32, lcInExtY: i32, lcInExtZ: i32,
    lcOutOrgX: i32, lcOutOrgY: i32, lcOutOrgZ: i32, lcOutExtX: i32, lcOutExtY: i32, lcOutExtZ: i32,
    lcSensX: FIX32, lcSensY: FIX32, lcSensZ: FIX32,
    lcSysMode: BOOL, lcSysOrgX: i32, lcSysOrgY: i32, lcSysExtX: i32, lcSysExtY: i32,
    lcSysSensX: FIX32, lcSysSensY: FIX32,
};
const LOGCONTEXTA = extern struct { lcName: [40]u8, f: CtxFields };
const LOGCONTEXTW = extern struct { lcName: [40]u16, f: CtxFields };

// ---- The fake device -------------------------------------------------------------
// Tablet counts per desktop pixel. More than 1 lets a high-res context see sub-pixel positions.
const COUNTS_PER_PIXEL = 10;
const PRESSURE_MAX = 8191;
const ONE: FIX32 = 0x0001_0000; // 1.0 in FIX32 (16.16)

fn desktop() struct { x: i32, y: i32, w: i32, h: i32 } {
    return .{
        .x = GetSystemMetrics(SM_XVIRTUALSCREEN),
        .y = GetSystemMetrics(SM_YVIRTUALSCREEN),
        .w = GetSystemMetrics(SM_CXVIRTUALSCREEN),
        .h = GetSystemMetrics(SM_CYVIRTUALSCREEN),
    };
}

fn axisX() AXIS {
    return .{ .axMin = 0, .axMax = desktop().w * COUNTS_PER_PIXEL - 1, .axUnits = 0, .axResolution = 0 };
}
fn axisY() AXIS {
    return .{ .axMin = 0, .axMax = desktop().h * COUNTS_PER_PIXEL - 1, .axUnits = 0, .axResolution = 0 };
}

fn defaultContext(system: bool) CtxFields {
    const d = desktop();
    const ax = axisX();
    const ay = axisY();
    return .{
        .lcOptions = if (system) CXO_SYSTEM else 0, .lcStatus = 0, .lcLocks = 0,
        .lcMsgBase = WT_DEFBASE, .lcDevice = 0, .lcPktRate = 200,
        .lcPktData = SUPPORTED_PKTDATA, .lcPktMode = 0, .lcMoveMask = SUPPORTED_PKTDATA,
        .lcBtnDnMask = 0xFFFF_FFFF, .lcBtnUpMask = 0xFFFF_FFFF,
        .lcInOrgX = 0, .lcInOrgY = 0, .lcInOrgZ = 0,
        .lcInExtX = ax.axMax + 1, .lcInExtY = ay.axMax + 1, .lcInExtZ = 0,
        // A system context reports desktop pixels. A positive Y extent means Y grows upward.
        .lcOutOrgX = if (system) d.x else 0, .lcOutOrgY = if (system) d.y else 0, .lcOutOrgZ = 0,
        .lcOutExtX = if (system) d.w else ax.axMax + 1,
        .lcOutExtY = if (system) d.h else ay.axMax + 1, .lcOutExtZ = 0,
        .lcSensX = ONE, .lcSensY = ONE, .lcSensZ = ONE,
        .lcSysMode = 0, .lcSysOrgX = d.x, .lcSysOrgY = d.y, .lcSysExtX = d.w, .lcSysExtY = d.h,
        .lcSysSensX = ONE, .lcSysSensY = ONE,
    };
}

// ---- State -------------------------------------------------------------------------
const Packet = struct {
    status: u32, time: u32, changed: WTPKT, serial: u32, cursor: u32, buttons: u32,
    x: i32, y: i32, z: i32, normal_pressure: u32, tangent_pressure: u32,
    orientation: ORIENTATION, rotation: ROTATION,
};

const QUEUE_MAX = 512;
const Context = struct {
    open: bool = false,
    enabled: bool = true,
    hwnd: HWND = null,
    fields: CtxFields = undefined,
    queue: [QUEUE_MAX]Packet = undefined,
    head: usize = 0, // index of the oldest packet
    count: usize = 0,
    queue_size: usize = 128, // what the application asked for with WTQueueSizeSet
};

var lock: SRWLOCK = .{};
var ctx: Context = .{};
var next_serial: u32 = 1;
var last_in_range: bool = false;
const the_handle: HCTX = @ptrFromInt(0x1); // one context, one handle

fn handleOk(h: HCTX) bool {
    return ctx.open and h == the_handle;
}

// ---- Packing ------------------------------------------------------------------------
// Copy only the fields the context asked for (lcPktData), in the order the
// Wintab specification defines. Returns the number of bytes written.
fn packedSize(mask: WTPKT) usize {
    return packInto(null, mask, undefined);
}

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

// Scale a tablet count into the context's output space, as a driver does.
fn scale(v: i32, in_org: i32, in_ext: i32, out_org: i32, out_ext: i32) i32 {
    const t = @divTrunc(@as(i64, v - in_org) * @as(i64, @intCast(@abs(out_ext))), @as(i64, in_ext));
    return out_org + @as(i32, @intCast(t));
}

// ---- WTInfo ---------------------------------------------------------------------------
fn give(out: ?*anyopaque, bytes: []const u8) u32 {
    if (out) |dst| @memcpy(@as([*]u8, @ptrCast(dst))[0..bytes.len], bytes);
    return @intCast(bytes.len);
}

fn info(category: u32, index: u32, out: ?*anyopaque, wide: bool) u32 {
    switch (category) {
        // WTInfo(0, 0, NULL) is how applications test for Wintab. It returns the
        // size of the largest buffer any query can need.
        0 => return @sizeOf(LOGCONTEXTW),
        WTI_INTERFACE => switch (index) {
            IFC_WINTABID => return if (wide) give(out, std.mem.sliceAsBytes(std.unicode.utf8ToUtf16LeStringLiteral("Fake Wintab\x00"))) else give(out, "Fake Wintab\x00"),
            IFC_SPECVERSION => return give(out, std.mem.asBytes(&@as(u16, 0x0104))),
            IFC_NDEVICES, IFC_NCURSORS => return give(out, std.mem.asBytes(&@as(u32, 1))),
            else => return 0,
        },
        WTI_DEFCONTEXT, WTI_DEFSYSCTX => {
            if (index != 0) return 0; // per-field queries not sketched
            const f = defaultContext(category == WTI_DEFSYSCTX);
            if (wide) {
                var lc = std.mem.zeroes(LOGCONTEXTW);
                lc.f = f;
                return give(out, std.mem.asBytes(&lc));
            }
            var lc = std.mem.zeroes(LOGCONTEXTA);
            @memcpy(lc.lcName[0..11], "Fake Wintab");
            lc.f = f;
            return give(out, std.mem.asBytes(&lc));
        },
        WTI_DEVICES => switch (index) {
            DVC_NAME => return if (wide) give(out, std.mem.sliceAsBytes(std.unicode.utf8ToUtf16LeStringLiteral("Fake tablet\x00"))) else give(out, "Fake tablet\x00"),
            DVC_PKTDATA => return give(out, std.mem.asBytes(&SUPPORTED_PKTDATA)),
            DVC_X => return give(out, std.mem.asBytes(&axisX())),
            DVC_Y => return give(out, std.mem.asBytes(&axisY())),
            DVC_NPRESSURE => return give(out, std.mem.asBytes(&AXIS{ .axMin = 0, .axMax = PRESSURE_MAX, .axUnits = 0, .axResolution = 0 })),
            DVC_ORIENTATION => {
                // Azimuth, altitude and twist, each in tenths of a degree.
                const axes = [3]AXIS{
                    .{ .axMin = 0, .axMax = 3599, .axUnits = 2, .axResolution = 3600 << 16 },
                    .{ .axMin = -900, .axMax = 900, .axUnits = 2, .axResolution = 3600 << 16 },
                    .{ .axMin = 0, .axMax = 3599, .axUnits = 2, .axResolution = 3600 << 16 },
                };
                return give(out, std.mem.sliceAsBytes(&axes));
            },
            else => return 0,
        },
        WTI_CURSORS => switch (index) {
            CSR_NAME => return if (wide) give(out, std.mem.sliceAsBytes(std.unicode.utf8ToUtf16LeStringLiteral("Pen\x00"))) else give(out, "Pen\x00"),
            CSR_ACTIVE => return give(out, std.mem.asBytes(&@as(BOOL, 1))),
            CSR_BUTTONS => return give(out, std.mem.asBytes(&@as(u8, 3))),
            CSR_TYPE => return give(out, std.mem.asBytes(&@as(u32, 0x0802))), // general stylus
            else => return 0,
        },
        else => return 0,
    }
}

export fn WTInfoA(category: u32, index: u32, out: ?*anyopaque) callconv(.winapi) u32 {
    return info(category, index, out, false);
}
export fn WTInfoW(category: u32, index: u32, out: ?*anyopaque) callconv(.winapi) u32 {
    return info(category, index, out, true);
}

// ---- Contexts ---------------------------------------------------------------------------
fn open(hwnd: HWND, fields: CtxFields, enable: BOOL) HCTX {
    AcquireSRWLockExclusive(&lock);
    defer ReleaseSRWLockExclusive(&lock);
    if (ctx.open) return null; // sketch: one context only
    ctx = .{ .open = true, .enabled = enable != 0, .hwnd = hwnd, .fields = fields };
    ctx.fields.lcPktData &= SUPPORTED_PKTDATA;
    return the_handle;
}

export fn WTOpenA(hwnd: HWND, lc: *LOGCONTEXTA, enable: BOOL) callconv(.winapi) HCTX {
    return open(hwnd, lc.f, enable);
}
export fn WTOpenW(hwnd: HWND, lc: *LOGCONTEXTW, enable: BOOL) callconv(.winapi) HCTX {
    return open(hwnd, lc.f, enable);
}

export fn WTClose(h: HCTX) callconv(.winapi) BOOL {
    AcquireSRWLockExclusive(&lock);
    defer ReleaseSRWLockExclusive(&lock);
    if (!handleOk(h)) return 0;
    ctx.open = false;
    return 1;
}

export fn WTEnable(h: HCTX, enable: BOOL) callconv(.winapi) BOOL {
    AcquireSRWLockExclusive(&lock);
    defer ReleaseSRWLockExclusive(&lock);
    if (!handleOk(h)) return 0;
    ctx.enabled = enable != 0;
    return 1;
}

// With one context there is no overlap order to change.
export fn WTOverlap(h: HCTX, to_top: BOOL) callconv(.winapi) BOOL {
    _ = to_top;
    return @intFromBool(handleOk(h));
}

export fn WTGetA(h: HCTX, lc: *LOGCONTEXTA) callconv(.winapi) BOOL {
    AcquireSRWLockExclusive(&lock);
    defer ReleaseSRWLockExclusive(&lock);
    if (!handleOk(h)) return 0;
    lc.* = std.mem.zeroes(LOGCONTEXTA);
    lc.f = ctx.fields;
    return 1;
}

export fn WTQueueSizeGet(h: HCTX) callconv(.winapi) i32 {
    if (!handleOk(h)) return 0;
    return @intCast(ctx.queue_size);
}

export fn WTQueueSizeSet(h: HCTX, n: i32) callconv(.winapi) BOOL {
    AcquireSRWLockExclusive(&lock);
    defer ReleaseSRWLockExclusive(&lock);
    if (!handleOk(h) or n <= 0 or n > QUEUE_MAX) return 0;
    ctx.queue_size = @intCast(n);
    ctx.head = 0;
    ctx.count = 0; // the specification says resizing flushes the queue
    return 1;
}

// ---- Reading packets ---------------------------------------------------------------------
export fn WTPacketsGet(h: HCTX, max: i32, out: ?*anyopaque) callconv(.winapi) i32 {
    AcquireSRWLockExclusive(&lock);
    defer ReleaseSRWLockExclusive(&lock);
    if (!handleOk(h) or max <= 0) return 0;
    const n = @min(@as(usize, @intCast(max)), ctx.count);
    const stride = packedSize(ctx.fields.lcPktData);
    for (0..n) |i| {
        const p = ctx.queue[(ctx.head + i) % QUEUE_MAX];
        if (out) |o| _ = packInto(@as([*]u8, @ptrCast(o)) + i * stride, ctx.fields.lcPktData, p);
    }
    // Packets read, or discarded when out is null, leave the queue.
    ctx.head = (ctx.head + n) % QUEUE_MAX;
    ctx.count -= n;
    return @intCast(n);
}

// Return the packet with this serial number, and discard it and every older packet.
export fn WTPacket(h: HCTX, serial: u32, out: ?*anyopaque) callconv(.winapi) BOOL {
    AcquireSRWLockExclusive(&lock);
    defer ReleaseSRWLockExclusive(&lock);
    if (!handleOk(h)) return 0;
    for (0..ctx.count) |i| {
        const p = ctx.queue[(ctx.head + i) % QUEUE_MAX];
        if (p.serial != serial) continue;
        if (out) |o| _ = packInto(@ptrCast(o), ctx.fields.lcPktData, p);
        ctx.head = (ctx.head + i + 1) % QUEUE_MAX;
        ctx.count -= i + 1;
        return 1;
    }
    return 0;
}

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
