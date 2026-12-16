namespace Pen.Document.Masks;

/// <summary>
/// A document-sized 8-bit grey mask (255 = fully shown or selected, 0 = hidden or not
/// selected): one storage for layer masks, group masks, adjustment masks and selections.
/// Sparse and copy-on-write, like <see cref="Pixels.TiledPixels"/>: a tile never written
/// holds the mask's <see cref="Fill"/> value and takes no memory, and a clone shares tiles
/// until one side writes. Write on one thread; read clones anywhere.
/// </summary>
public sealed class Mask
{
    public const int TileSize = 64;
    const int TileBytes = TileSize * TileSize;

    readonly byte[]?[] _tiles;
    readonly bool[] _owned;
    readonly int _tilesX, _tilesY;
    long _version;
    static long s_versions;

    public Mask(int width, int height, byte fill = 255)
    {
        if (width <= 0 || height <= 0) throw new ArgumentOutOfRangeException(nameof(width), "A mask is at least 1 × 1.");
        Width = width; Height = height; Fill = fill;
        _tilesX = (width + TileSize - 1) / TileSize; _tilesY = (height + TileSize - 1) / TileSize;
        _tiles = new byte[]?[_tilesX * _tilesY];
        _owned = new bool[_tiles.Length];
        _version = Interlocked.Increment(ref s_versions);
    }

    Mask(Mask m)
    {
        Width = m.Width; Height = m.Height; Fill = m.Fill; _tilesX = m._tilesX; _tilesY = m._tilesY;
        _tiles = (byte[]?[])m._tiles.Clone(); _owned = new bool[_tiles.Length]; _version = m._version;
    }

    public int Width { get; }
    public int Height { get; }
    /// <summary>The value of every pixel in a tile never written.</summary>
    public byte Fill { get; private set; }
    /// <summary>Changes whenever any value changes; unique across masks, so equal versions mean equal masks.</summary>
    public long Version => _version;
    public long MemoryBytes => (long)_tiles.Count(t => t != null) * TileBytes;

    void Bump() => _version = Interlocked.Increment(ref s_versions);

    public byte this[int x, int y]
    {
        get
        {
            if ((uint)x >= (uint)Width || (uint)y >= (uint)Height) return 0;
            var t = _tiles[(y / TileSize) * _tilesX + x / TileSize];
            return t == null ? Fill : t[(y % TileSize) * TileSize + x % TileSize];
        }
        set
        {
            if ((uint)x >= (uint)Width || (uint)y >= (uint)Height) return;
            var t = Writable((y / TileSize) * _tilesX + x / TileSize, value);
            if (t == null) return;
            t[(y % TileSize) * TileSize + x % TileSize] = value;
            Bump();
        }
    }

    // The tile, ready to write; null when writing `value` into an unallocated tile changes nothing.
    byte[]? Writable(int ti, byte value)
    {
        var t = _tiles[ti];
        if (t == null)
        {
            if (value == Fill) return null;
            t = _tiles[ti] = new byte[TileBytes];
            if (Fill != 0) Array.Fill(t, Fill);
            _owned[ti] = true;
        }
        else if (!_owned[ti]) { t = _tiles[ti] = (byte[])t.Clone(); _owned[ti] = true; }
        return t;
    }

    /// <summary>Copies dst.Length values of row y from x. Outside the mask reads 0.</summary>
    public void ReadRow(int x, int y, Span<byte> dst)
    {
        for (int i = 0; i < dst.Length;)
        {
            int px = x + i;
            if (y < 0 || y >= Height || px < 0 || px >= Width) { dst[i++] = 0; continue; }
            int ox = px % TileSize, take = Math.Min(Math.Min(TileSize - ox, Width - px), dst.Length - i);
            var t = _tiles[(y / TileSize) * _tilesX + px / TileSize];
            if (t == null) dst.Slice(i, take).Fill(Fill);
            else t.AsSpan((y % TileSize) * TileSize + ox, take).CopyTo(dst[i..]);
            i += take;
        }
    }

    public void WriteRow(int x, int y, ReadOnlySpan<byte> src)
    {
        if (y < 0 || y >= Height) return;
        bool changed = false;
        for (int i = 0; i < src.Length;)
        {
            int px = x + i;
            if (px < 0) { i++; continue; }
            if (px >= Width) break;
            int ox = px % TileSize, take = Math.Min(Math.Min(TileSize - ox, Width - px), src.Length - i);
            int ti = (y / TileSize) * _tilesX + px / TileSize;
            var s = src.Slice(i, take);
            if (_tiles[ti] == null && s.IndexOfAnyExcept(Fill) < 0) { i += take; continue; }
            var t = Writable(ti, s[0] == Fill ? (byte)(Fill ^ 1) : s[0])!;
            s.CopyTo(t.AsSpan((y % TileSize) * TileSize + ox, take));
            changed = true;
            i += take;
        }
        if (changed) Bump();
    }

    /// <summary>Sets every value to v and frees all tiles.</summary>
    public void Clear(byte v)
    {
        Array.Clear(_tiles); Array.Clear(_owned); Fill = v; Bump();
    }

    /// <summary>Sets every value in r to v.</summary>
    public void FillRect(PixelRect r, byte v)
    {
        r = r.Intersect(new PixelRect(0, 0, Width, Height));
        if (r.IsEmpty) return;
        if (r == new PixelRect(0, 0, Width, Height)) { Clear(v); return; }
        var row = new byte[r.Width]; Array.Fill(row, v);
        for (int y = r.Y; y < r.Bottom; y++) WriteRow(r.X, y, row);
    }

    /// <summary>The smallest rectangle holding every value that is not 0 (what a selection covers).</summary>
    public PixelRect NonZeroBounds()
    {
        if (Fill != 0) return new PixelRect(0, 0, Width, Height).Intersect(Covered(t => t == null || t.AsSpan().IndexOfAnyExcept((byte)0) >= 0, nonZero: true));
        return Covered(t => t != null && t.AsSpan().IndexOfAnyExcept((byte)0) >= 0, nonZero: true);
    }

    PixelRect Covered(Func<byte[]?, bool> any, bool nonZero)
    {
        int x0 = Width, y0 = Height, x1 = -1, y1 = -1;
        var row = new byte[TileSize];
        for (int ty = 0; ty < _tilesY; ty++)
            for (int tx = 0; tx < _tilesX; tx++)
            {
                var t = _tiles[ty * _tilesX + tx];
                if (!any(t)) continue;
                for (int yy = 0; yy < TileSize; yy++)
                {
                    int Y = ty * TileSize + yy; if (Y >= Height) break;
                    for (int xx = 0; xx < TileSize; xx++)
                    {
                        int X = tx * TileSize + xx; if (X >= Width) break;
                        byte v = t == null ? Fill : t[yy * TileSize + xx];
                        if (nonZero ? v != 0 : true)
                        {
                            if (X < x0) x0 = X; if (X > x1) x1 = X; if (Y < y0) y0 = Y; if (Y > y1) y1 = Y;
                        }
                    }
                }
            }
        return x1 < 0 ? PixelRect.Empty : PixelRect.FromEdges(x0, y0, x1 + 1, y1 + 1);
    }

    /// <summary>True when every value is v.</summary>
    public bool IsUniform(byte v)
    {
        for (int i = 0; i < _tiles.Length; i++)
        {
            var t = _tiles[i];
            if (t == null) { if (Fill != v) return false; continue; }
            int ty = i / _tilesX, tx = i % _tilesX;
            int h = Math.Min(TileSize, Height - ty * TileSize), w = Math.Min(TileSize, Width - tx * TileSize);
            for (int yy = 0; yy < h; yy++) if (t.AsSpan(yy * TileSize, w).IndexOfAnyExcept(v) >= 0) return false;
        }
        return true;
    }

    /// <summary>Makes this mask equal to <paramref name="source"/> by sharing its tiles (copy-on-write).</summary>
    public void CopyFrom(Mask source)
    {
        if (source.Width != Width || source.Height != Height) throw new ArgumentException("Different sizes.");
        if (ReferenceEquals(source, this)) return;
        Array.Clear(source._owned);
        Array.Copy(source._tiles, _tiles, _tiles.Length);
        Array.Clear(_owned);
        Fill = source.Fill;
        _version = source._version;
    }

    /// <summary>Bytes of tiles this mask holds that <paramref name="other"/> does not share.</summary>
    public long BytesNotSharedWith(Mask other)
    {
        long n = 0;
        for (int i = 0; i < _tiles.Length; i++)
            if (_tiles[i] != null && !ReferenceEquals(_tiles[i], other._tiles[i])) n += TileBytes;
        return n;
    }

    /// <summary>A copy-on-write clone.</summary>
    public Mask Clone() { Array.Clear(_owned); return new Mask(this); }

    /// <summary>Every value, row by row.</summary>
    public byte[] ToArray()
    {
        var a = new byte[(long)Width * Height];
        for (int y = 0; y < Height; y++) ReadRow(0, y, a.AsSpan(y * Width, Width));
        return a;
    }

    public static Mask FromArray(int width, int height, ReadOnlySpan<byte> values, byte fill = 255)
    {
        var m = new Mask(width, height, fill);
        for (int y = 0; y < height; y++) m.WriteRow(0, y, values.Slice(y * width, width));
        return m;
    }

    public bool SameValues(Mask o)
    {
        if (o.Width != Width || o.Height != Height) return false;
        var a = new byte[Width]; var b = new byte[Width];
        for (int y = 0; y < Height; y++) { ReadRow(0, y, a); o.ReadRow(0, y, b); if (!a.AsSpan().SequenceEqual(b)) return false; }
        return true;
    }
}
