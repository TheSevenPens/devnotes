namespace Pen.Document.Pixels;

/// <summary>
/// A sparse, copy-on-write tiled layer: 64 × 64 tiles, allocated when first painted, shared
/// between a surface and its snapshots until one of them writes. The baseline storage for
/// layers; an engine may keep its own and adapt it to <see cref="IRasterSurface"/>.
/// Not thread-safe for writing: write and take snapshots on one thread; read snapshots anywhere.
/// </summary>
public sealed class TiledPixels : IRasterSurface
{
    public const int TileSize = 64;
    const int TileBytes = TileSize * TileSize * 4;

    readonly byte[]?[] _tiles;
    readonly bool[] _owned;          // false: shared with a snapshot, copy before writing
    readonly int _tilesX, _tilesY;
    long _version;
    long _boundsVersion = -1;
    PixelRect _bounds;
    static long s_versions;          // versions are unique across surfaces, so a version names content

    public TiledPixels(int width, int height)
    {
        if (width <= 0 || height <= 0) throw new ArgumentOutOfRangeException(nameof(width), "A layer is at least 1 × 1.");
        Width = width; Height = height;
        _tilesX = (width + TileSize - 1) / TileSize; _tilesY = (height + TileSize - 1) / TileSize;
        _tiles = new byte[]?[_tilesX * _tilesY];
        _owned = new bool[_tiles.Length];
        _version = Interlocked.Increment(ref s_versions);
    }

    TiledPixels(TiledPixels from)
    {
        Width = from.Width; Height = from.Height; _tilesX = from._tilesX; _tilesY = from._tilesY;
        _tiles = (byte[]?[])from._tiles.Clone();
        _owned = new bool[_tiles.Length];
        _version = from._version;
        _boundsVersion = from._boundsVersion; _bounds = from._bounds;
    }

    public int Width { get; }
    public int Height { get; }
    public long Version => _version;
    public int AllocatedTiles => _tiles.Count(t => t != null);
    public long MemoryBytes => (long)AllocatedTiles * TileBytes;

    public void ReadRow(int x, int y, Span<byte> dst)
    {
        int n = dst.Length / 4;
        if (y < 0 || y >= Height) { dst.Clear(); return; }
        int i = 0;
        while (i < n)
        {
            int px = x + i;
            if (px < 0 || px >= Width)
            {
                int run = px < 0 ? Math.Min(n - i, -px) : n - i;
                dst.Slice(i * 4, run * 4).Clear(); i += run; continue;
            }
            int tx = px / TileSize, ox = px % TileSize, take = Math.Min(Math.Min(TileSize - ox, Width - px), n - i);
            var t = _tiles[(y / TileSize) * _tilesX + tx];
            var d = dst.Slice(i * 4, take * 4);
            if (t == null) d.Clear();
            else t.AsSpan(((y % TileSize) * TileSize + ox) * 4, take * 4).CopyTo(d);
            i += take;
        }
    }

    public void WriteRow(int x, int y, ReadOnlySpan<byte> src)
    {
        int n = src.Length / 4;
        if (y < 0 || y >= Height || n == 0) return;
        bool changed = false;
        int i = 0;
        while (i < n)
        {
            int px = x + i;
            if (px < 0) { i += -px; continue; }
            if (px >= Width) break;
            int tx = px / TileSize, ox = px % TileSize, take = Math.Min(Math.Min(TileSize - ox, Width - px), n - i);
            int ti = (y / TileSize) * _tilesX + tx;
            var s = src.Slice(i * 4, take * 4);
            var t = _tiles[ti];
            if (t == null)
            {
                if (s.IndexOfAnyExcept((byte)0) < 0) { i += take; continue; }   // transparent into an empty tile
                t = _tiles[ti] = new byte[TileBytes]; _owned[ti] = true;
            }
            else if (!_owned[ti]) { t = _tiles[ti] = (byte[])t.Clone(); _owned[ti] = true; }
            s.CopyTo(t.AsSpan(((y % TileSize) * TileSize + ox) * 4, take * 4));
            changed = true;
            i += take;
        }
        if (changed) _version = Interlocked.Increment(ref s_versions);
    }

    /// <summary>Makes every pixel transparent and frees the tiles.</summary>
    public void Clear()
    {
        Array.Clear(_tiles); Array.Clear(_owned);
        _version = Interlocked.Increment(ref s_versions);
    }

    public PixelRect PaintedBounds()
    {
        if (_boundsVersion == _version) return _bounds;
        int x0 = Width, y0 = Height, x1 = -1, y1 = -1;
        for (int ty = 0; ty < _tilesY; ty++)
            for (int tx = 0; tx < _tilesX; tx++)
            {
                var t = _tiles[ty * _tilesX + tx];
                if (t == null) continue;
                for (int yy = 0; yy < TileSize; yy++)
                    for (int xx = 0; xx < TileSize; xx++)
                        if (t[(yy * TileSize + xx) * 4 + 3] != 0)
                        {
                            int X = tx * TileSize + xx, Y = ty * TileSize + yy;
                            if (X >= Width || Y >= Height) continue;
                            if (X < x0) x0 = X; if (X > x1) x1 = X; if (Y < y0) y0 = Y; if (Y > y1) y1 = Y;
                        }
            }
        _bounds = x1 < 0 ? PixelRect.Empty : PixelRect.FromEdges(x0, y0, x1 + 1, y1 + 1);
        _boundsVersion = _version;
        return _bounds;
    }

    /// <summary>A copy-on-write clone: shares every tile until either side writes it.</summary>
    public TiledPixels Clone()
    {
        Array.Clear(_owned);
        return new TiledPixels(this);
    }

    public IPixelSource Snapshot() => Clone();

    /// <summary>Makes this surface's pixels equal to <paramref name="source"/>'s by sharing its tiles
    /// (copy-on-write): how undo puts a layer back without replacing the surface object.</summary>
    public void CopyFrom(TiledPixels source)
    {
        if (source.Width != Width || source.Height != Height) throw new ArgumentException("Different sizes.");
        if (ReferenceEquals(source, this)) return;
        Array.Clear(source._owned);
        Array.Copy(source._tiles, _tiles, _tiles.Length);
        Array.Clear(_owned);
        _version = source._version;
    }

    /// <summary>Bytes of tiles this surface holds that <paramref name="other"/> does not share: what keeping both costs.</summary>
    public long BytesNotSharedWith(TiledPixels other)
    {
        long n = 0;
        for (int i = 0; i < _tiles.Length; i++)
            if (_tiles[i] != null && (other._tiles.Length != _tiles.Length || !ReferenceEquals(_tiles[i], other._tiles[i]))) n += TileBytes;
        return n;
    }

    /// <summary>The tiles (as rectangles) whose contents differ by identity from <paramref name="other"/>'s: where an edit happened.</summary>
    public IEnumerable<PixelRect> TilesDifferentFrom(TiledPixels other)
    {
        for (int i = 0; i < _tiles.Length; i++)
            if (!ReferenceEquals(_tiles[i], other._tiles[i]))
            {
                int tx = i % _tilesX, ty = i / _tilesX;
                yield return new PixelRect(tx * TileSize, ty * TileSize, Math.Min(TileSize, Width - tx * TileSize), Math.Min(TileSize, Height - ty * TileSize));
            }
    }

    /// <summary>A surface holding a copy of any source's pixels.</summary>
    public static TiledPixels From(IPixelSource s)
    {
        if (s is TiledPixels t) return t.Clone();
        var o = new TiledPixels(s.Width, s.Height);
        var row = new byte[s.Width * 4];
        for (int y = 0; y < s.Height; y++) { s.ReadRow(0, y, row); o.WriteRow(0, y, row); }
        return o;
    }
}
