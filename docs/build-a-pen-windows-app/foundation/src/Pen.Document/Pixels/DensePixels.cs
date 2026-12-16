namespace Pen.Document.Pixels;

/// <summary>Unchanging pixels in one array: a decoded image, a rendered picture.</summary>
public sealed class DensePixels : IPixelSource
{
    readonly byte[] _rgba;
    PixelRect? _bounds;
    static long s_versions = long.MinValue / 2;

    /// <param name="rgba">Premultiplied RGBA, width × height × 4 bytes. Taken, not copied.</param>
    public DensePixels(int width, int height, byte[] rgba)
    {
        if (rgba.Length != (long)width * height * 4) throw new ArgumentException("Wrong pixel count.", nameof(rgba));
        Width = width; Height = height; _rgba = rgba;
        Version = Interlocked.Increment(ref s_versions);
    }

    public int Width { get; }
    public int Height { get; }
    public long Version { get; }
    public ReadOnlySpan<byte> Bytes => _rgba;

    public void ReadRow(int x, int y, Span<byte> dst)
    {
        int n = dst.Length / 4;
        if (y < 0 || y >= Height) { dst.Clear(); return; }
        for (int i = 0; i < n; i++)
        {
            int px = x + i;
            if (px < 0 || px >= Width) dst.Slice(i * 4, 4).Clear();
            else
            {
                int run = Math.Min(n - i, Width - px);
                _rgba.AsSpan((y * Width + px) * 4, run * 4).CopyTo(dst[(i * 4)..]);
                i += run - 1;
            }
        }
    }

    public PixelRect PaintedBounds() => _bounds ??= Bounds(_rgba, Width, Height);

    public IPixelSource Snapshot() => this;

    internal static PixelRect Bounds(ReadOnlySpan<byte> px, int w, int h)
    {
        int x0 = w, y0 = h, x1 = -1, y1 = -1;
        for (int y = 0; y < h; y++)
            for (int x = 0; x < w; x++)
                if (px[(y * w + x) * 4 + 3] != 0)
                {
                    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
                }
        return x1 < 0 ? PixelRect.Empty : PixelRect.FromEdges(x0, y0, x1 + 1, y1 + 1);
    }
}
