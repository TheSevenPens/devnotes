using System.Buffers.Binary;
using Pen.OpenRaster.Container;

namespace Pen.OpenRaster.Images;

/// <summary>A decoded PNG: straight (not premultiplied) RGBA, and the grey values when it was 8-bit grey.</summary>
public sealed record DecodedPng(int Width, int Height, byte[] Rgba, byte[]? Grey);

/// <summary>
/// PNG written and read by hand, so pixels round-trip exactly (no graphics library converting
/// premultiplied to straight with its own rounding). Writing: 8-bit RGBA or 8-bit grey, the Sub
/// filter on every row, zlib at level 6, no interlacing: the web reference's encoder byte for
/// byte given the same deflate. Reading: every PNG other apps write (grey, grey and alpha, RGB,
/// RGBA, palette with transparency; 1 to 16 bits; interlaced), as 8-bit straight RGBA.
/// </summary>
public static class Png
{
    static readonly byte[] s_sig = [137, 80, 78, 71, 13, 10, 26, 10];

    /// <summary>Largest picture read: 32768 on a side and 2^28 pixels.</summary>
    public const int MaxSide = 32768;
    public const long MaxPixels = 1L << 28;

    static void Chunk(Stream o, string type, ReadOnlySpan<byte> data)
    {
        Span<byte> head = stackalloc byte[8];
        BinaryPrimitives.WriteUInt32BigEndian(head, (uint)data.Length);
        for (int i = 0; i < 4; i++) head[4 + i] = (byte)type[i];
        o.Write(head);
        o.Write(data);
        uint crc = Crc32.Append(Crc32.Compute(head[4..]), data);
        Span<byte> c = stackalloc byte[4];
        BinaryPrimitives.WriteUInt32BigEndian(c, crc);
        o.Write(c);
    }

    /// <param name="data">8-bit samples, width × height × channels: 4 (straight RGBA) or 1 (grey, for masks).</param>
    public static byte[] Encode(ReadOnlySpan<byte> data, int width, int height, int channels = 4)
    {
        if (channels != 4 && channels != 1) throw new ArgumentOutOfRangeException(nameof(channels));
        int stride = width * channels;
        var raw = new byte[(long)(stride + 1) * height];
        for (int y = 0; y < height; y++)
        {
            int o = y * (stride + 1), r = y * stride;
            raw[o] = 1;                                               // Sub
            for (int i = 0; i < stride; i++)
                raw[o + 1 + i] = (byte)(data[r + i] - (i >= channels ? data[r + i - channels] : 0));
        }
        Span<byte> ihdr = stackalloc byte[13];
        BinaryPrimitives.WriteUInt32BigEndian(ihdr, (uint)width);
        BinaryPrimitives.WriteUInt32BigEndian(ihdr[4..], (uint)height);
        ihdr[8] = 8; ihdr[9] = (byte)(channels == 4 ? 6 : 0); ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
        using var ms = new MemoryStream();
        ms.Write(s_sig);
        Chunk(ms, "IHDR", ihdr);
        Chunk(ms, "IDAT", Deflate.Zlib(raw));
        Chunk(ms, "IEND", []);
        return ms.ToArray();
    }

    /// <summary>Reads only the size, without decoding.</summary>
    public static (int Width, int Height) ReadSize(ReadOnlySpan<byte> b)
    {
        if (b.Length < 24 || !b[..8].SequenceEqual(s_sig)) throw new InvalidDataException("not a PNG");
        return ((int)BinaryPrimitives.ReadUInt32BigEndian(b[16..]), (int)BinaryPrimitives.ReadUInt32BigEndian(b[20..]));
    }

    public static DecodedPng Decode(ReadOnlySpan<byte> bytes)
    {
        if (bytes.Length < 8 || !bytes[..8].SequenceEqual(s_sig)) throw new InvalidDataException("not a PNG");
        int p = 8, w = 0, h = 0, depth = 0, ct = -1, interlace = 0;
        byte[]? plte = null, trns = null;
        var idat = new MemoryStream();
        bool end = false;
        while (p + 12 <= bytes.Length && !end)
        {
            int len = (int)BinaryPrimitives.ReadUInt32BigEndian(bytes[p..]);
            if (len < 0 || p + 12 + (long)len > bytes.Length) throw new InvalidDataException("cut short");
            var type = bytes.Slice(p + 4, 4);
            var data = bytes.Slice(p + 8, len);
            uint crc = BinaryPrimitives.ReadUInt32BigEndian(bytes[(p + 8 + len)..]);
            if (Crc32.Compute(bytes.Slice(p + 4, 4 + len)) != crc) throw new InvalidDataException($"damaged {System.Text.Encoding.ASCII.GetString(type)} chunk");
            switch (System.Text.Encoding.ASCII.GetString(type))
            {
                case "IHDR":
                    if (len != 13) throw new InvalidDataException("bad header");
                    w = (int)BinaryPrimitives.ReadUInt32BigEndian(data); h = (int)BinaryPrimitives.ReadUInt32BigEndian(data[4..]);
                    depth = data[8]; ct = data[9]; interlace = data[12];
                    if (data[10] != 0 || data[11] != 0 || interlace > 1) throw new InvalidDataException("unsupported PNG (compression, filter or interlace method)");
                    bool ok = ct switch { 0 => depth is 1 or 2 or 4 or 8 or 16, 2 or 4 or 6 => depth is 8 or 16, 3 => depth is 1 or 2 or 4 or 8, _ => false };
                    if (!ok) throw new InvalidDataException($"unsupported PNG (bit depth {depth}, color type {ct})");
                    if (w <= 0 || h <= 0 || w > MaxSide || h > MaxSide || (long)w * h > MaxPixels) throw new InvalidDataException($"a {w} × {h} picture is too large");
                    break;
                case "PLTE": plte = data.ToArray(); break;
                case "tRNS": trns = data.ToArray(); break;
                case "IDAT": idat.Write(data); break;
                case "IEND": end = true; break;
            }
            p += 12 + len;
        }
        if (ct < 0) throw new InvalidDataException("no header");
        if (ct == 3 && plte == null) throw new InvalidDataException("a palette picture with no palette");
        int n = ct switch { 0 => 1, 2 => 3, 3 => 1, 4 => 2, _ => 4 };
        int bpp = Math.Max(1, n * depth / 8);                 // bytes per complete pixel, for filtering

        long expected = 0;
        var passes = interlace == 1
            ? new (int x0, int y0, int dx, int dy)[] { (0, 0, 8, 8), (4, 0, 8, 8), (0, 4, 4, 8), (2, 0, 4, 4), (0, 2, 2, 4), (1, 0, 2, 2), (0, 1, 1, 2) }
            : [(0, 0, 1, 1)];
        foreach (var (x0, y0, dx, dy) in passes)
        {
            long pw = (w - x0 + dx - 1) / dx, ph = (h - y0 + dy - 1) / dy;
            if (pw > 0 && ph > 0) expected += ph * (1 + (pw * n * depth + 7) / 8);
        }
        var raw = Deflate.InflateZlib(idat.ToArray(), expected);
        if (raw.LongLength < expected) throw new InvalidDataException("the image data is cut short");

        var rgba = new byte[(long)w * h * 4];
        byte[]? grey = ct == 0 && depth == 8 && trns == null ? new byte[(long)w * h] : null;
        int at = 0;
        foreach (var (x0, y0, dx, dy) in passes)
        {
            int pw = (w - x0 + dx - 1) / dx, ph = (h - y0 + dy - 1) / dy;
            if (pw <= 0 || ph <= 0) continue;
            int stride = (pw * n * depth + 7) / 8;
            var prev = new byte[stride]; var cur = new byte[stride];
            for (int y = 0; y < ph; y++)
            {
                int f = raw[at++];
                Unfilter(f, raw.AsSpan(at, stride), cur, prev, bpp);
                at += stride;
                for (int x = 0; x < pw; x++)
                {
                    long o = ((long)(y0 + y * dy) * w + x0 + x * dx);
                    Pixel(cur, x, ct, depth, plte, trns, rgba.AsSpan((int)(o * 4), 4));
                    if (grey != null) grey[o] = rgba[o * 4];
                }
                (prev, cur) = (cur, prev);
            }
        }
        return new DecodedPng(w, h, rgba, grey);
    }

    static void Unfilter(int f, ReadOnlySpan<byte> src, Span<byte> cur, ReadOnlySpan<byte> prev, int bpp)
    {
        for (int i = 0; i < src.Length; i++)
        {
            int a = i >= bpp ? cur[i - bpp] : 0, b = prev[i], c = i >= bpp ? prev[i - bpp] : 0;
            int v = src[i];
            switch (f)
            {
                case 0: break;
                case 1: v += a; break;
                case 2: v += b; break;
                case 3: v += (a + b) >> 1; break;
                case 4:
                    int pp = a + b - c, pa = Math.Abs(pp - a), pb = Math.Abs(pp - b), pc = Math.Abs(pp - c);
                    v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; break;
                default: throw new InvalidDataException($"unknown filter {f}");
            }
            cur[i] = (byte)v;
        }
    }

    // A sample of `depth` bits, number k in the row, scaled to 8 bits.
    static int Sample(ReadOnlySpan<byte> row, int k, int depth, out int raw)
    {
        switch (depth)
        {
            case 8: raw = row[k]; return raw;
            case 16: raw = (row[k * 2] << 8) | row[k * 2 + 1]; return (int)Math.Floor(raw * 255.0 / 65535.0 + 0.5);
            default:
                int perByte = 8 / depth, shift = 8 - depth * (k % perByte + 1);
                raw = (row[k / perByte] >> shift) & ((1 << depth) - 1);
                return raw * 255 / ((1 << depth) - 1);
        }
    }

    static void Pixel(ReadOnlySpan<byte> row, int x, int ct, int depth, byte[]? plte, byte[]? trns, Span<byte> o)
    {
        switch (ct)
        {
            case 0:
            {
                int g = Sample(row, x, depth, out int raw);
                o[0] = o[1] = o[2] = (byte)g;
                o[3] = (byte)(trns != null && trns.Length >= 2 && raw == ((trns[0] << 8) | trns[1]) ? 0 : 255);
                break;
            }
            case 2:
            {
                int r = Sample(row, x * 3, depth, out int rr), g = Sample(row, x * 3 + 1, depth, out int rg), b = Sample(row, x * 3 + 2, depth, out int rb);
                o[0] = (byte)r; o[1] = (byte)g; o[2] = (byte)b;
                o[3] = (byte)(trns != null && trns.Length >= 6 && rr == ((trns[0] << 8) | trns[1]) && rg == ((trns[2] << 8) | trns[3]) && rb == ((trns[4] << 8) | trns[5]) ? 0 : 255);
                break;
            }
            case 3:
            {
                Sample(row, x, depth, out int i);
                if (i * 3 + 2 >= plte!.Length) throw new InvalidDataException("a palette index past the palette");
                o[0] = plte[i * 3]; o[1] = plte[i * 3 + 1]; o[2] = plte[i * 3 + 2];
                o[3] = trns != null && i < trns.Length ? trns[i] : (byte)255;
                break;
            }
            case 4:
                o[0] = o[1] = o[2] = (byte)Sample(row, x * 2, depth, out _);
                o[3] = (byte)Sample(row, x * 2 + 1, depth, out _);
                break;
            default:
                for (int c = 0; c < 4; c++) o[c] = (byte)Sample(row, x * 4 + c, depth, out _);
                break;
        }
    }
}
