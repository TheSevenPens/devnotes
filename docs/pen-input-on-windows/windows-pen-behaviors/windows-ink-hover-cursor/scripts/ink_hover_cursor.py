"""Extract, illustrate and verify the Windows Ink hover cursor.

    python ink_hover_cursor.py find                  # locate it, if Windows moved it
    python ink_hover_cursor.py make --out out        # every image
    python ink_hover_cursor.py make --docs           # only the images devnotes shows
    python ink_hover_cursor.py verify --enable       # compare with what Windows draws

Needs Windows and Pillow. `find` and `make` only read. `verify` simulates a pen
hover, so the pointer moves for a few seconds. --enable also turns the pen
cursor on. It puts the setting back afterwards, but Windows may keep showing the
diamond until you restart.
"""

import argparse
import ctypes
import struct
import sys
import time
import uuid
from ctypes import wintypes as w
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

RESOURCE_ID = 32664            # in user32.dll
ARROW = r'C:\Windows\Cursors\aero_arrow.cur'
FONT = r'C:\Windows\Fonts\segoeui.ttf'
ASSETS = Path(__file__).resolve().parents[4] / '.gitbook' / 'assets'
NEAREST = Image.Resampling.NEAREST
BLUE, GRAY = '#0063b1', '#c9ced6'

IMAGE_CURSOR, LR_LOADFROMFILE = 2, 0x10
RT_CURSOR, RT_GROUP_CURSOR = 1, 12
SPI_GETPENVISUALIZATION, SPI_SETPENVISUALIZATION = 0x201E, 0x201F
PENVISUALIZATION_ON = 0x23

VP = ctypes.c_void_p
user32 = ctypes.WinDLL('user32', use_last_error=True)
gdi32 = ctypes.WinDLL('gdi32')
kernel32 = ctypes.WinDLL('kernel32')


def declare(fn, restype, *argtypes):
    fn.restype, fn.argtypes = restype, argtypes


declare(user32.LoadImageW, VP, VP, VP, w.UINT, ctypes.c_int, ctypes.c_int, w.UINT)
declare(user32.SetThreadDpiAwarenessContext, VP, VP)
declare(user32.GetIconInfo, w.BOOL, VP, VP)
declare(user32.DestroyCursor, w.BOOL, VP)
declare(user32.SystemParametersInfoW, w.BOOL, w.UINT, w.UINT, VP, w.UINT)
declare(user32.CreateSyntheticPointerDevice, VP, w.UINT, w.ULONG, w.UINT)
declare(user32.InjectSyntheticPointerInput, w.BOOL, VP, VP, w.UINT)
declare(user32.DestroySyntheticPointerDevice, None, VP)
declare(gdi32.CreateCompatibleDC, VP, VP)
declare(gdi32.DeleteDC, w.BOOL, VP)
declare(gdi32.DeleteObject, w.BOOL, VP)
declare(gdi32.GetDIBits, ctypes.c_int, VP, VP, w.UINT, w.UINT, VP, VP, w.UINT)
declare(kernel32.GetModuleHandleW, VP, w.LPCWSTR)
declare(kernel32.LoadLibraryExW, VP, w.LPCWSTR, VP, w.DWORD)
declare(kernel32.FindResourceW, VP, VP, VP, VP)
declare(kernel32.LoadResource, VP, VP, VP)
declare(kernel32.LockResource, VP, VP)
declare(kernel32.SizeofResource, w.DWORD, VP, VP)


# ---- reading cursors ---------------------------------------------------------

class ICONINFO(ctypes.Structure):
    _fields_ = [('icon', w.BOOL), ('x', w.DWORD), ('y', w.DWORD), ('mask', VP), ('color', VP)]


def cursor_image(handle, size):
    """A 32-bit HCURSOR as an RGBA image, straight (not premultiplied) alpha."""
    if not handle:
        raise SystemExit('Cursor not found. Run the find command.')
    info = ICONINFO()
    user32.GetIconInfo(handle, ctypes.byref(info))
    header = ctypes.create_string_buffer(
        struct.pack('<IiiHHIIiiII', 40, size, -size, 1, 32, 0, 0, 0, 0, 0, 0), 1100)
    bits = ctypes.create_string_buffer(size * size * 4)
    dc = gdi32.CreateCompatibleDC(None)
    gdi32.GetDIBits(dc, info.color, 0, size, bits, header, 0)
    gdi32.DeleteDC(dc)
    for bitmap in (info.mask, info.color):
        if bitmap:
            gdi32.DeleteObject(bitmap)
    user32.DestroyCursor(handle)
    return Image.frombytes('RGBA', (size, size), bits.raw, 'raw', 'BGRA')


def load_cursor(module, name, size, flags):
    """LoadImage, as a DPI-unaware thread. A DPI-aware one gets an image Windows has
    already resized once, which is not what appears on screen."""
    previous = user32.SetThreadDpiAwarenessContext(VP(-1))
    try:
        handle = user32.LoadImageW(module, name, IMAGE_CURSOR, size, size, flags)
        return cursor_image(handle, size)
    finally:
        user32.SetThreadDpiAwarenessContext(previous)


def ink(size):
    """The hover cursor scaled by Windows. 32 is the stored size."""
    module = kernel32.GetModuleHandleW('user32.dll')
    return load_cursor(module, RESOURCE_ID, size, 0)


def arrow(size):
    path = ctypes.create_unicode_buffer(ARROW)
    return load_cursor(None, ctypes.addressof(path), size, LR_LOADFROMFILE)


def resource(module, kind, ident):
    found = kernel32.FindResourceW(module, ident, kind)
    if not found:
        return None
    data = kernel32.LockResource(kernel32.LoadResource(module, found))
    return ctypes.string_at(data, kernel32.SizeofResource(module, found))


def cursor_file():
    """The stored resource, repackaged as a .cur file."""
    module = kernel32.GetModuleHandleW('user32.dll')
    group = resource(module, RT_GROUP_CURSOR, RESOURCE_ID)
    count = struct.unpack_from('<H', group, 4)[0]
    directory, body = struct.pack('<HHH', 0, 2, count), b''
    for i in range(count):
        width, height, _, _, _, ident = struct.unpack_from('<HHHHIH', group, 6 + 14 * i)
        data = resource(module, RT_CURSOR, ident)
        hot_x, hot_y = struct.unpack_from('<HH', data)
        directory += struct.pack('<BBBBHHII', width & 255, (height // 2) & 255, 0, 0, hot_x,
                                 hot_y, len(data) - 4, 6 + 16 * count + len(body))
        body += data[4:]
    return directory + body


def find():
    """List every full-colour cursor with its hotspot and the box its pixels fill."""
    for name in ('user32', 'ninput'):
        module = kernel32.LoadLibraryExW(f'C:/Windows/System32/{name}.dll', None, 0x22)
        for ident in range(1, 65536):
            group = resource(module, RT_GROUP_CURSOR, ident)
            if not group:
                continue
            for i in range(struct.unpack_from('<H', group, 4)[0]):
                width, height, _, bpp, _, rid = struct.unpack_from('<HHHHIH', group, 6 + 14 * i)
                if bpp != 32:
                    continue
                data = resource(module, RT_CURSOR, rid)
                hot = struct.unpack_from('<HH', data)
                start = 4 + struct.unpack_from('<I', data, 4)[0]
                size = (width, height // 2)
                img = Image.frombytes('RGBA', size, data[start:start + size[0] * size[1] * 4],
                                      'raw', 'BGRA', 0, -1)
                print(f'{name}.dll {ident:6} {size[0]}x{size[1]} hotspot {hot} pixels {img.getbbox()}')


# ---- making images -----------------------------------------------------------

def trim(img):
    return img.crop(img.getbbox())


def centered(img, side=48):
    """Pad to a square, so every zoom level keeps the same centre."""
    base = Image.new('RGBA', (side, side))
    base.paste(img, (side // 2 - img.width // 2, side // 2 - img.height // 2))
    return base


def enlarge(img, n):
    return img.resize((img.width * n, img.height * n), NEAREST)


def on(img, color):
    base = Image.new('RGBA', img.size, color)
    base.alpha_composite(img)
    return base.convert('RGB')


def backgrounds(rows):
    """One row per image, each on black, mid-gray and white."""
    side = rows[0].width
    sheet = Image.new('RGB', (side * 3, side * len(rows)))
    for y, img in enumerate(rows):
        for x, color in enumerate(('#000', '#808080', '#fff')):
            sheet.paste(on(img, color), (x * side, y * side))
    return sheet


def side_by_side(pair, color, label):
    """3840x2160: the mouse pointer on the left, the hover cursor on the right."""
    sheet = Image.new('RGBA', (3840, 2160), color)
    for img, x in zip(pair, (960, 2880)):
        y = 960 if label else 1080
        sheet.alpha_composite(img, (x - img.width // 2, y - img.height // 2))
    if label:
        draw, font = ImageDraw.Draw(sheet), ImageFont.truetype(FONT, 100)
        fill = '#1b1f26' if color == GRAY else 'white'
        for text, x in (('Mouse pointer', 960), ('Windows Ink hover cursor', 2880)):
            draw.text((x, 1880), text, font=font, fill=fill, anchor='mm')
    return sheet.convert('RGB')


def svg(img):
    cells = ''.join(
        f'<rect x="{x}" y="{y}" width="1" height="1" fill="rgb{img.getpixel((x, y))[:3]}"/>'
        for y in range(img.height) for x in range(img.width) if img.getpixel((x, y))[3])
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {img.width} {img.height}" '
            f'width="576" height="576" shape-rendering="crispEdges">{cells}</svg>')


DOCS = {'ink-hover-enlarged.png', 'ink-hover-9x9.png', 'ink-hover-32x32.png', 'ink-hover.svg',
        'ink-hover.cur', 'ink-hover-on-black-gray-white.png', 'ink-hover-stored-vs-drawn.png',
        'mouse-vs-ink-original-blue-labeled.png', 'mouse-vs-ink-drawn-1x-blue-labeled.png',
        'mouse-vs-ink-drawn-16x-blue-labeled.png'}


def make(out, only=None):
    out.mkdir(parents=True, exist_ok=True)

    def save(name, build):
        if only and name not in only:
            return
        result, path = build(), out / name
        if isinstance(result, Image.Image):
            result.save(path)
        elif isinstance(result, bytes):
            path.write_bytes(result)
        else:
            path.write_text(result, encoding='utf-8')
        print(path.name)

    stored = ink(32)
    dot = trim(stored)
    big = enlarge(stored.crop((11, 11, 22, 22)), 96)
    save('ink-hover.cur', cursor_file)
    save('ink-hover-32x32.png', lambda: stored)
    save('ink-hover-9x9.png', lambda: dot)
    save('ink-hover.svg', lambda: svg(dot))
    save('ink-hover-enlarged.png', lambda: big)
    save('ink-hover-on-black-gray-white.png', lambda: backgrounds([big]))
    for size in (48, 64, 144, 192):
        save(f'ink-hover-drawn-{size}px.png', lambda s=size: ink(s))
    middle = (66, 66, 132, 132)
    save('ink-hover-stored-vs-drawn.png', lambda: backgrounds(
        [enlarge(i.crop(middle), 8) for i in (enlarge(stored, 6), ink(192))]))

    # "original": stored pixels, enlarged 64x, always sharp.
    # "drawn": as a 4K screen at 200% scaling shows it, then magnified 1x to 32x.
    sets = {'original': (64, (trim(arrow(32)), dot))}
    for zoom in (1, 2, 4, 8, 16, 32):
        sets[f'drawn-{zoom}x'] = (zoom, (centered(trim(arrow(64))), centered(trim(ink(64)))))
    for name, (zoom, pair) in sets.items():
        pair = [enlarge(i, zoom) for i in pair]
        for color_name, color in (('blue', BLUE), ('gray', GRAY)):
            for suffix, label in (('', False), ('-labeled', True)):
                save(f'mouse-vs-ink-{name}-{color_name}{suffix}.png',
                     lambda p=pair, c=color, l=label: side_by_side(p, c, l))


# ---- verifying against the live cursor ---------------------------------------

class POINTER_INFO(ctypes.Structure):
    _fields_ = [('type', w.DWORD), ('id', w.UINT), ('frame', w.UINT), ('flags', w.UINT),
                ('device', w.HANDLE), ('hwnd', w.HWND), ('pixel', w.POINT), ('himetric', w.POINT),
                ('pixel_raw', w.POINT), ('himetric_raw', w.POINT), ('time', w.DWORD),
                ('history', w.UINT), ('input', ctypes.c_int32), ('keys', w.DWORD),
                ('perf', ctypes.c_uint64), ('button', ctypes.c_int)]


class POINTER_PEN_INFO(ctypes.Structure):
    _fields_ = [('pointer', POINTER_INFO), ('pen_flags', w.UINT), ('pen_mask', w.UINT),
                ('pressure', w.UINT), ('rotation', w.UINT), ('tilt_x', ctypes.c_int32),
                ('tilt_y', ctypes.c_int32)]


class POINTER_UNION(ctypes.Union):
    _fields_ = [('pen', POINTER_PEN_INFO), ('touch_sized', ctypes.c_byte * 144)]


class POINTER_TYPE_INFO(ctypes.Structure):
    _fields_ = [('type', w.DWORD), ('u', POINTER_UNION)]


class FRAME_INFO(ctypes.Structure):
    _fields_ = [('present', ctypes.c_int64), ('mouse', ctypes.c_int64), ('frames', w.UINT),
                ('coalesced', w.BOOL), ('masked', w.BOOL), ('position', w.POINT),
                ('visible', w.BOOL), ('metadata', w.UINT), ('shape_size', w.UINT)]


class SHAPE_INFO(ctypes.Structure):
    _fields_ = [('type', w.UINT), ('width', w.UINT), ('height', w.UINT), ('pitch', w.UINT),
                ('hotspot', w.POINT)]


PT_PEN, INRANGE, UPDATE = 3, 0x2, 0x20000


def com(obj, slot, types, *args):
    """Call a COM method by vtable slot."""
    table = ctypes.cast(ctypes.cast(obj, ctypes.POINTER(VP))[0], ctypes.POINTER(VP))
    return ctypes.WINFUNCTYPE(ctypes.c_long, VP, *types)(table[slot])(obj, *args)


def duplicated_outputs():
    """(desktop rectangle, IDXGIOutputDuplication) for each monitor."""
    factory = VP()
    ctypes.WinDLL('dxgi').CreateDXGIFactory1(
        uuid.UUID('770aae78-f26f-4dba-a829-253c83d1b387').bytes_le, ctypes.byref(factory))
    for a in range(16):
        adapter = VP()
        if com(factory, 7, [w.UINT, VP], a, ctypes.addressof(adapter)):      # EnumAdapters
            return
        for o in range(16):
            output, output1, device, dup = VP(), VP(), VP(), VP()
            if com(adapter, 7, [w.UINT, VP], o, ctypes.addressof(output)):   # EnumOutputs
                break
            desc = ctypes.create_string_buffer(256)
            com(output, 7, [VP], ctypes.addressof(desc))                     # GetDesc
            if ctypes.WinDLL('d3d11').D3D11CreateDevice(
                    adapter, 0, None, 0x20, None, 0, 7, ctypes.byref(device), None, None):
                continue
            com(output, 0, [ctypes.c_char_p, VP],                            # IDXGIOutput1
                uuid.UUID('00cddea8-939b-4b83-a340-a685226666cc').bytes_le,
                ctypes.addressof(output1))
            if com(output1, 22, [VP, VP], device, ctypes.addressof(dup)):    # DuplicateOutput
                print('Could not duplicate a monitor; skipping it.')
                continue
            yield struct.unpack_from('<4i', desc.raw, 64), dup


def next_shape(dup):
    """The cursor bitmap, if it changed since the last frame."""
    info, frame = FRAME_INFO(), VP()
    if com(dup, 8, [w.UINT, VP, VP], 15, ctypes.addressof(info), ctypes.addressof(frame)):
        return None
    image = None
    if info.shape_size:
        buf, needed, shape = ctypes.create_string_buffer(info.shape_size), w.UINT(), SHAPE_INFO()
        com(dup, 11, [w.UINT, VP, VP, VP], info.shape_size, ctypes.addressof(buf),
            ctypes.addressof(needed), ctypes.addressof(shape))
        if shape.type == 2:     # colour
            image = Image.frombytes('RGBA', (shape.width, shape.height), buf.raw, 'raw', 'BGRA',
                                    shape.pitch)
    com(frame, 2, [])
    com(dup, 14, [])            # ReleaseFrame
    return image


def premultiplied(img):
    data = bytearray(img.tobytes())
    for i in range(0, len(data), 4):
        for c in range(3):
            data[i + c] = data[i + c] * data[i + 3] // 255
    return bytes(data)


def pen_visualization():
    value = w.ULONG()
    user32.SystemParametersInfoW(SPI_GETPENVISUALIZATION, 0, ctypes.addressof(value), 0)
    return value.value


def set_pen_visualization(value):
    # The value itself goes in pvParam. Last argument 0: do not save to the user profile.
    user32.SystemParametersInfoW(SPI_SETPENVISUALIZATION, 0, value, 0)


def hover_and_compare(pen):
    import tkinter as tk

    def inject(x, y, flags):
        info = POINTER_TYPE_INFO(type=PT_PEN)
        info.u.pen.pointer.type = PT_PEN
        info.u.pen.pointer.flags = flags
        info.u.pen.pointer.pixel = w.POINT(x, y)
        if not user32.InjectSyntheticPointerInput(pen, ctypes.byref(info), 1):
            raise ctypes.WinError(ctypes.get_last_error())

    matched = []
    for (left, top, right, bottom), dup in duplicated_outputs():
        root = tk.Tk()
        root.overrideredirect(True)
        root.attributes('-topmost', True)
        root.geometry(f'500x400+{left + 200}+{top + 200}')
        root.configure(bg='#808080')
        root.update()
        sizes = set()
        try:
            for i in range(90):
                inject(left + 350 + i * 2, top + 400, INRANGE | UPDATE)
                root.update()
                img = next_shape(dup)
                if img and img.width not in sizes and img.width >= 32:
                    if img.tobytes() == premultiplied(ink(img.width)):
                        sizes.add(img.width)
                time.sleep(.01)
        finally:
            inject(left + 530, top + 400, UPDATE)
            root.destroy()
            com(dup, 2, [])
        print(f'monitor {left},{top} {right - left}x{bottom - top}:',
              f'MATCH at {sorted(sizes)} px' if sizes else 'hover cursor not seen')
        matched.append(bool(sizes))
    return any(matched)


def verify(enable):
    user32.SetProcessDpiAwarenessContext(VP(-4))
    original = pen_visualization()
    print(f'pen visualization: {original:#x}')
    start = w.POINT()
    user32.GetCursorPos(ctypes.byref(start))
    pen = None
    try:
        if enable and original != PENVISUALIZATION_ON:
            set_pen_visualization(PENVISUALIZATION_ON)
        pen = user32.CreateSyntheticPointerDevice(PT_PEN, 1, 1)
        ok = hover_and_compare(pen)
    finally:
        if pen:
            user32.DestroySyntheticPointerDevice(pen)
        if pen_visualization() != original:
            set_pen_visualization(original)
        user32.SetCursorPos(start.x, start.y)
        print(f'pen visualization now: {pen_visualization():#x}')
    if enable and not original & 0x20:
        print('Windows may keep showing the diamond until you restart.')
    if not ok and not enable and not original & 0x20:
        print('The pen cursor is turned off. Try verify --enable.')
    return 0 if ok else 1


def main():
    parser = argparse.ArgumentParser(description=__doc__,
                                     formatter_class=argparse.RawDescriptionHelpFormatter)
    commands = parser.add_subparsers(dest='command', required=True)
    commands.add_parser('find')
    maker = commands.add_parser('make')
    where = maker.add_mutually_exclusive_group(required=True)
    where.add_argument('--out', type=Path)
    where.add_argument('--docs', action='store_true', help=f'write to {ASSETS}')
    commands.add_parser('verify').add_argument('--enable', action='store_true')
    args = parser.parse_args()
    if args.command == 'find':
        find()
    elif args.command == 'make':
        make(ASSETS, DOCS) if args.docs else make(args.out)
    else:
        return verify(args.enable)
    return 0


if __name__ == '__main__':
    sys.exit(main())
