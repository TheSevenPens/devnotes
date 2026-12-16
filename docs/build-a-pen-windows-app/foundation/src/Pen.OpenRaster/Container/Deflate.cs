using System.IO.Compression;

namespace Pen.OpenRaster.Container;

/// <summary>Fixed compression settings, so the same bytes in give the same bytes out.
/// Zip entries are raw deflate; PNG image data is a zlib stream. They are not interchangeable.</summary>
public static class Deflate
{
    public const int Level = 6;
    static ZLibCompressionOptions Options => new() { CompressionLevel = Level, CompressionStrategy = ZLibCompressionStrategy.Default };

    public static byte[] Raw(ReadOnlySpan<byte> data)
    {
        using var ms = new MemoryStream();
        using (var z = new DeflateStream(ms, Options, leaveOpen: true)) z.Write(data);
        return ms.ToArray();
    }

    public static byte[] Zlib(ReadOnlySpan<byte> data)
    {
        using var ms = new MemoryStream();
        using (var z = new ZLibStream(ms, Options, leaveOpen: true)) z.Write(data);
        return ms.ToArray();
    }

    /// <summary>Inflates raw deflate; refuses more than <paramref name="limit"/> bytes out.</summary>
    public static byte[] InflateRaw(ReadOnlySpan<byte> data, long limit) => Inflate(new DeflateStream(new MemoryStream(data.ToArray()), CompressionMode.Decompress), limit);
    public static byte[] InflateZlib(ReadOnlySpan<byte> data, long limit) => Inflate(new ZLibStream(new MemoryStream(data.ToArray()), CompressionMode.Decompress), limit);

    static byte[] Inflate(Stream z, long limit)
    {
        using (z)
        {
            using var o = new MemoryStream();
            var buf = new byte[81920];
            int n;
            while ((n = z.Read(buf, 0, buf.Length)) > 0)
            {
                if (o.Length + n > limit) throw new InvalidDataException("the data inflates to more than it says it holds");
                o.Write(buf, 0, n);
            }
            return o.ToArray();
        }
    }
}
