using Pen.Document.Pixels;

namespace Pen.Document.Selection;

/// <summary>
/// An affine transform: x' = A x + C y + E, y' = B x + D y + F (the web reference's [a, b, c, d, e, f]).
/// Built from a move, a scale, a turn and flips about a pivot; a turn by a multiple of 90° uses
/// exact 0 and ±1, so it is exact.
/// </summary>
public readonly record struct Affine(double A, double B, double C, double D, double E, double F)
{
    public static readonly Affine Identity = new(1, 0, 0, 1, 0, 0);

    public static Affine Make(double dx = 0, double dy = 0, double scale = 1, double? scaleY = null, double angle = 0,
        bool flipH = false, bool flipV = false, double pivotX = 0, double pivotY = 0)
    {
        double q = angle / (Math.PI / 2);
        bool exact = Math.Abs(q - Math.Round(q)) < 1e-9;
        int k = (((int)Math.Round(q) % 4) + 4) % 4;
        double cos = exact ? new[] { 1.0, 0, -1, 0 }[k] : Math.Cos(angle), sin = exact ? new[] { 0.0, 1, 0, -1 }[k] : Math.Sin(angle);
        double sx = scale * (flipH ? -1 : 1), sy = (scaleY ?? scale) * (flipV ? -1 : 1);
        double a = cos * sx, b = sin * sx, c = -sin * sy, d = cos * sy;
        return new Affine(a, b, c, d, pivotX + dx - a * pivotX - c * pivotY, pivotY + dy - b * pivotX - d * pivotY);
    }

    public Affine Invert()
    {
        double det = A * D - B * C;
        if (det == 0) throw new InvalidOperationException("The transform squashes everything flat; it cannot be undone.");
        return new Affine(D / det, -B / det, -C / det, A / det, (C * F - D * E) / det, (B * E - A * F) / det);
    }

    /// <summary>This, then <paramref name="then"/>.</summary>
    public Affine Then(Affine then) => new(
        then.A * A + then.C * B, then.B * A + then.D * B,
        then.A * C + then.C * D, then.B * C + then.D * D,
        then.A * E + then.C * F + then.E, then.B * E + then.D * F + then.F);

    public (double X, double Y) Map(double x, double y) => (A * x + C * y + E, B * x + D * y + F);

    /// <summary>The bounds of a rectangle after the transform, in whole pixels.</summary>
    public PixelRect MapBounds(PixelRect r)
    {
        var pts = new[] { Map(r.X, r.Y), Map(r.Right, r.Y), Map(r.X, r.Bottom), Map(r.Right, r.Bottom) };
        return PixelRect.FromEdges((int)Math.Floor(pts.Min(p => p.X)), (int)Math.Floor(pts.Min(p => p.Y)),
            (int)Math.Ceiling(pts.Max(p => p.X)), (int)Math.Ceiling(pts.Max(p => p.Y)));
    }

    /// <summary>
    /// How much a floating copy would lose to the document's edges when applied: the pixels
    /// with any alpha whose centres land outside (soft edges included), and their share of the
    /// total alpha. Shown as a warning before Apply.
    /// </summary>
    public (long Pixels, double AlphaFraction) CutOff(IPixelSource floating, int docWidth, int docHeight)
    {
        var box = floating.PaintedBounds();
        if (box.IsEmpty) return (0, 0);
        var row = new byte[box.Width * 4];
        long n = 0; double total = 0, lost = 0;
        for (int y = box.Y; y < box.Bottom; y++)
        {
            floating.ReadRow(box.X, y, row);
            for (int x = 0; x < box.Width; x++)
            {
                int al = row[x * 4 + 3]; if (al == 0) continue;
                var (u, v) = Map(box.X + x + 0.5, y + 0.5);
                total += al;
                if (u < 0 || v < 0 || u >= docWidth || v >= docHeight) { n++; lost += al; }
            }
        }
        return (n, total > 0 ? lost / total : 0);
    }
}
