namespace Pen.Document.Pixels;

/// <summary>
/// Pixels of a document-sized layer, read-only: 8-bit premultiplied RGBA, 4 bytes a pixel.
/// This is the only thing the file library, the compositor oracle and the save path read
/// from a layer, so an engine can keep its pixels however it likes (tiles on the CPU, a GPU
/// texture read back for saving) and hand over an adapter.
/// </summary>
public interface IPixelSource
{
    int Width { get; }
    int Height { get; }

    /// <summary>Changes whenever any pixel changes. Equal versions on the same source mean equal pixels.</summary>
    long Version { get; }

    /// <summary>Copies <paramref name="dst"/>.Length / 4 pixels of row <paramref name="y"/>, from <paramref name="x"/>.
    /// Pixels outside the layer read as transparent.</summary>
    void ReadRow(int x, int y, Span<byte> dst);

    /// <summary>The smallest rectangle holding every pixel with alpha above zero; empty if none.</summary>
    PixelRect PaintedBounds();

    /// <summary>An unchanging copy, cheap to take (copy-on-write where the source can), safe to read
    /// from another thread while the original keeps changing.</summary>
    IPixelSource Snapshot();
}

/// <summary>A layer's pixels that can be written. Writes bump <see cref="IPixelSource.Version"/>.</summary>
public interface IRasterSurface : IPixelSource
{
    /// <summary>Writes src.Length / 4 premultiplied pixels into row <paramref name="y"/> from <paramref name="x"/>; pixels outside are skipped.</summary>
    void WriteRow(int x, int y, ReadOnlySpan<byte> src);

    /// <summary>Bytes of memory held by this surface's own storage.</summary>
    long MemoryBytes { get; }
}

public static class PixelSourceExtensions
{
    /// <summary>The whole layer as one premultiplied RGBA array, row by row.</summary>
    public static byte[] ReadAll(this IPixelSource s) => s.Read(new PixelRect(0, 0, s.Width, s.Height));

    public static byte[] Read(this IPixelSource s, PixelRect r)
    {
        var out_ = new byte[r.Area * 4];
        for (int y = 0; y < r.Height; y++) s.ReadRow(r.X, r.Y + y, out_.AsSpan(y * r.Width * 4, r.Width * 4));
        return out_;
    }

    public static (byte R, byte G, byte B, byte A) GetPixel(this IPixelSource s, int x, int y)
    {
        Span<byte> p = stackalloc byte[4];
        s.ReadRow(x, y, p);
        return (p[0], p[1], p[2], p[3]);
    }

    public static void SetPixel(this IRasterSurface s, int x, int y, byte r, byte g, byte b, byte a) =>
        s.WriteRow(x, y, [r, g, b, a]);

    /// <summary>Writes a premultiplied RGBA block of r's size at r.</summary>
    public static void Write(this IRasterSurface s, PixelRect r, ReadOnlySpan<byte> rgba)
    {
        for (int y = 0; y < r.Height; y++) s.WriteRow(r.X, r.Y + y, rgba.Slice(y * r.Width * 4, r.Width * 4));
    }

    /// <summary>Fills r with one premultiplied color.</summary>
    public static void Fill(this IRasterSurface s, PixelRect r, byte pr, byte pg, byte pb, byte pa)
    {
        r = r.Intersect(new PixelRect(0, 0, s.Width, s.Height));
        if (r.IsEmpty) return;
        var row = new byte[r.Width * 4];
        for (int i = 0; i < r.Width; i++) { row[i * 4] = pr; row[i * 4 + 1] = pg; row[i * 4 + 2] = pb; row[i * 4 + 3] = pa; }
        for (int y = r.Y; y < r.Bottom; y++) s.WriteRow(r.X, y, row);
    }

    /// <summary>True when both sources have the same size and the same pixels.</summary>
    public static bool SamePixels(this IPixelSource a, IPixelSource b)
    {
        if (a.Width != b.Width || a.Height != b.Height) return false;
        var ra = new byte[a.Width * 4]; var rb = new byte[b.Width * 4];
        for (int y = 0; y < a.Height; y++)
        {
            a.ReadRow(0, y, ra); b.ReadRow(0, y, rb);
            if (!ra.AsSpan().SequenceEqual(rb)) return false;
        }
        return true;
    }
}
