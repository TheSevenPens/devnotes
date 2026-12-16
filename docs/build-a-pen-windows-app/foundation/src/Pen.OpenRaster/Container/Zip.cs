using System.Buffers.Binary;
using System.Text;

namespace Pen.OpenRaster.Container;

/// <summary>One file in a zip: its name, its uncompressed bytes, and whether it is stored uncompressed.</summary>
public sealed record ZipEntry(string Name, byte[] Data, bool Store = false);

/// <summary>
/// A small zip writer and reader with exactly what OpenRaster needs: <c>mimetype</c> first,
/// stored, with no extra field, so its text is at byte 38; one fixed date on every entry;
/// entries in the order given; fixed compression; every CRC checked on reading. Written by
/// hand because <c>System.IO.Compression.ZipArchive</c> does not promise any of that.
/// </summary>
public static class Zip
{
    // 1 January 2020, 00:00, as DOS date and time. Any fixed value would do; this is the web reference's.
    public const ushort DosTime = 0;
    public const ushort DosDate = ((2020 - 1980) << 9) | (1 << 5) | 1;

    /// <summary>Most a single entry may inflate to when reading (a guard against zip bombs).</summary>
    public const long MaxEntryBytes = 2L << 30;

    /// <summary>Writes the entries to <paramref name="output"/>. <paramref name="compress"/>, if given,
    /// supplies already-compressed bodies for data it has seen (so unchanged entries keep their bytes)
    /// and learns the new ones.</summary>
    public static void Write(Stream output, IEnumerable<ZipEntry> entries, Func<byte[], byte[]>? compress = null)
    {
        compress ??= d => Deflate.Raw(d);
        var central = new MemoryStream();
        long offset = 0; int count = 0;
        Span<byte> h = stackalloc byte[46];
        foreach (var e in entries)
        {
            var name = Encoding.UTF8.GetBytes(e.Name);
            uint crc = Crc32.Compute(e.Data);
            var body = e.Store ? e.Data : compress(e.Data);
            ushort method = (ushort)(e.Store ? 0 : 8);
            if (offset > uint.MaxValue)
                throw new IOException("This document is too large for a zip file without the zip64 extension.");

            var lh = h[..30]; lh.Clear();
            BinaryPrimitives.WriteUInt32LittleEndian(lh, 0x04034b50);
            BinaryPrimitives.WriteUInt16LittleEndian(lh[4..], 20);
            BinaryPrimitives.WriteUInt16LittleEndian(lh[6..], 0x0800);        // names are UTF-8
            BinaryPrimitives.WriteUInt16LittleEndian(lh[8..], method);
            BinaryPrimitives.WriteUInt16LittleEndian(lh[10..], DosTime);
            BinaryPrimitives.WriteUInt16LittleEndian(lh[12..], DosDate);
            BinaryPrimitives.WriteUInt32LittleEndian(lh[14..], crc);
            BinaryPrimitives.WriteUInt32LittleEndian(lh[18..], (uint)body.Length);
            BinaryPrimitives.WriteUInt32LittleEndian(lh[22..], (uint)e.Data.Length);
            BinaryPrimitives.WriteUInt16LittleEndian(lh[26..], (ushort)name.Length);
            output.Write(lh); output.Write(name); output.Write(body);

            var ch = h[..46]; ch.Clear();
            BinaryPrimitives.WriteUInt32LittleEndian(ch, 0x02014b50);
            BinaryPrimitives.WriteUInt16LittleEndian(ch[4..], 20);
            BinaryPrimitives.WriteUInt16LittleEndian(ch[6..], 20);
            BinaryPrimitives.WriteUInt16LittleEndian(ch[8..], 0x0800);
            BinaryPrimitives.WriteUInt16LittleEndian(ch[10..], method);
            BinaryPrimitives.WriteUInt16LittleEndian(ch[12..], DosTime);
            BinaryPrimitives.WriteUInt16LittleEndian(ch[14..], DosDate);
            BinaryPrimitives.WriteUInt32LittleEndian(ch[16..], crc);
            BinaryPrimitives.WriteUInt32LittleEndian(ch[20..], (uint)body.Length);
            BinaryPrimitives.WriteUInt32LittleEndian(ch[24..], (uint)e.Data.Length);
            BinaryPrimitives.WriteUInt16LittleEndian(ch[28..], (ushort)name.Length);
            BinaryPrimitives.WriteUInt32LittleEndian(ch[42..], (uint)offset);
            central.Write(ch); central.Write(name);
            offset += 30 + name.Length + body.Length;
            count++;
        }
        if (count > 0xfffe || offset > uint.MaxValue) throw new IOException("This document is too large for a zip file without the zip64 extension.");
        central.Position = 0; central.CopyTo(output);
        Span<byte> end = stackalloc byte[22]; end.Clear();
        BinaryPrimitives.WriteUInt32LittleEndian(end, 0x06054b50);
        BinaryPrimitives.WriteUInt16LittleEndian(end[8..], (ushort)count);
        BinaryPrimitives.WriteUInt16LittleEndian(end[10..], (ushort)count);
        BinaryPrimitives.WriteUInt32LittleEndian(end[12..], (uint)central.Length);
        BinaryPrimitives.WriteUInt32LittleEndian(end[16..], (uint)offset);
        output.Write(end);
    }

    public static byte[] Write(IEnumerable<ZipEntry> entries)
    {
        using var ms = new MemoryStream();
        Write(ms, entries);
        return ms.ToArray();
    }

    /// <summary>A read entry, with its compressed body (to reuse when writing it back unchanged).</summary>
    public sealed record ReadEntry(string Name, byte[] Data, bool Store, byte[] Body);

    /// <summary>Every entry, in the central directory's order, each CRC checked. Throws InvalidDataException with a reason.</summary>
    public static List<ReadEntry> Read(ReadOnlySpan<byte> bytes)
    {
        int e = bytes.Length - 22;
        int stop = Math.Max(-1, bytes.Length - 22 - 65535 - 1);
        while (e > stop && (e < 0 || BinaryPrimitives.ReadUInt32LittleEndian(bytes[e..]) != 0x06054b50)) e--;
        if (e <= stop || e < 0) throw new InvalidDataException("not a zip file");
        int count = BinaryPrimitives.ReadUInt16LittleEndian(bytes[(e + 10)..]);
        long p = BinaryPrimitives.ReadUInt32LittleEndian(bytes[(e + 16)..]);
        if (count == 0xffff || p == 0xffffffff) throw new InvalidDataException("zip64 files are not supported");
        var out_ = new List<ReadEntry>(count);
        for (int i = 0; i < count; i++)
        {
            Need(bytes, p, 46);
            if (BinaryPrimitives.ReadUInt32LittleEndian(bytes[(int)p..]) != 0x02014b50) throw new InvalidDataException("the zip directory is damaged");
            var c = bytes[(int)p..];
            ushort flags = BinaryPrimitives.ReadUInt16LittleEndian(c[8..]);
            ushort method = BinaryPrimitives.ReadUInt16LittleEndian(c[10..]);
            uint crc = BinaryPrimitives.ReadUInt32LittleEndian(c[16..]);
            long csize = BinaryPrimitives.ReadUInt32LittleEndian(c[20..]);
            long usize = BinaryPrimitives.ReadUInt32LittleEndian(c[24..]);
            int nlen = BinaryPrimitives.ReadUInt16LittleEndian(c[28..]), xlen = BinaryPrimitives.ReadUInt16LittleEndian(c[30..]), clen = BinaryPrimitives.ReadUInt16LittleEndian(c[32..]);
            long loc = BinaryPrimitives.ReadUInt32LittleEndian(c[42..]);
            Need(bytes, p + 46, nlen);
            string name = Encoding.UTF8.GetString(bytes.Slice((int)p + 46, nlen));
            if ((flags & 1) != 0) throw new InvalidDataException($"{name} is encrypted");
            if (csize == 0xffffffff || usize == 0xffffffff || loc == 0xffffffff) throw new InvalidDataException("zip64 files are not supported");
            Need(bytes, loc, 30);
            if (BinaryPrimitives.ReadUInt32LittleEndian(bytes[(int)loc..]) != 0x04034b50) throw new InvalidDataException($"{name}: the zip is damaged");
            long start = loc + 30 + BinaryPrimitives.ReadUInt16LittleEndian(bytes[((int)loc + 26)..]) + BinaryPrimitives.ReadUInt16LittleEndian(bytes[((int)loc + 28)..]);
            Need(bytes, start, csize);
            var body = bytes.Slice((int)start, (int)csize).ToArray();
            if (usize > MaxEntryBytes) throw new InvalidDataException($"{name} is too large");
            byte[] data = method switch
            {
                0 => body,
                8 => Deflate.InflateRaw(body, usize),
                _ => throw new InvalidDataException($"{name} uses a compression method this app cannot read ({method})"),
            };
            if (data.LongLength != usize) throw new InvalidDataException($"damaged entry {name}");
            if (Crc32.Compute(data) != crc) throw new InvalidDataException($"damaged entry {name}");
            out_.Add(new ReadEntry(name, data, method == 0, body));
            p += 46 + nlen + xlen + clen;
        }
        return out_;
    }

    static void Need(ReadOnlySpan<byte> b, long at, long n)
    {
        if (at < 0 || n < 0 || at + n > b.Length) throw new InvalidDataException("the file is cut short");
    }
}
