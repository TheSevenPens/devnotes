namespace Pen.Document;

/// <summary>A rectangle of whole pixels: X and Y inclusive, Right and Bottom exclusive.</summary>
public readonly record struct PixelRect(int X, int Y, int Width, int Height)
{
    public static readonly PixelRect Empty = new(0, 0, 0, 0);

    public int Right => X + Width;
    public int Bottom => Y + Height;
    public bool IsEmpty => Width <= 0 || Height <= 0;
    public long Area => IsEmpty ? 0 : (long)Width * Height;

    public static PixelRect FromEdges(int x0, int y0, int x1, int y1) =>
        x1 <= x0 || y1 <= y0 ? Empty : new PixelRect(x0, y0, x1 - x0, y1 - y0);

    public PixelRect Intersect(PixelRect o) =>
        FromEdges(Math.Max(X, o.X), Math.Max(Y, o.Y), Math.Min(Right, o.Right), Math.Min(Bottom, o.Bottom));

    public PixelRect Union(PixelRect o) =>
        IsEmpty ? o : o.IsEmpty ? this
        : FromEdges(Math.Min(X, o.X), Math.Min(Y, o.Y), Math.Max(Right, o.Right), Math.Max(Bottom, o.Bottom));

    public bool Contains(int x, int y) => x >= X && y >= Y && x < Right && y < Bottom;

    public override string ToString() => IsEmpty ? "(empty)" : $"({X}, {Y}) {Width} × {Height}";
}
