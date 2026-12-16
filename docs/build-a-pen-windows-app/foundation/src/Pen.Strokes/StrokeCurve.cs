namespace Pen.Strokes;

/// <summary>
/// Freehand curve reconstruction: one cubic Hermite segment from <c>a</c> to <c>b</c>, with
/// its slopes taken from the neighbouring positions (<c>before</c>, <c>after</c>; null at
/// the ends of a stroke). A port of the web reference painter's curve.js and the Mac
/// painter's StrokeCurve.swift; see "Freehand curve reconstruction" (CR1 to CR4) and
/// "From pen samples to a good stroke".
/// </summary>
public sealed class StrokeCurve
{
    /// <summary>How far the straight pieces may stray from the curve, in screen pixels.</summary>
    public const double Tolerance = 0.12;
    /// <summary>The most pieces one segment is cut into.</summary>
    public const int MaxSteps = 128;

    public Vec Start { get; }
    public Vec End { get; }
    /// <summary>The slope at each end, per unit of the segment's parameter.</summary>
    public Vec First { get; }
    public Vec Second { get; }
    /// <summary>How many straight pieces to draw the segment with.</summary>
    public int Steps { get; }
    readonly Vec? _u, _v;

    public StrokeCurve(Vec? before, Vec a, Vec b, Vec? after, double zoom = 1)
    {
        Start = a; End = b;
        var chord = b - a;
        double span = chord.Length;
        var left = before is { } p ? a - p : new Vec(0, 0);
        var right = after is { } q ? q - b : new Vec(0, 0);
        double l = left.Length, r = right.Length;
        // A single jump far longer than both neighbours is a tracking glitch: keep it straight.
        if (span < 1e-8 || (l > 0 && r > 0 && span * zoom > 6 && span > 4 * Math.Max(l, r)))
        {
            First = chord; Second = chord; Steps = 1;
            return;
        }
        Vec Tangent(Vec v, double dist, bool boundary)
        {
            if (!(dist > 1e-8)) return chord;
            double weight = span / (span + dist);
            double Axis(double x, double y)
            {
                if (y == 0) return 0;
                double ratio = (x / dist) / (y / span);
                if (!boundary && ratio <= 0) return 0;          // the path turns back on this axis
                double slope = 1 + (boundary ? -weight : weight) * (ratio - 1);
                double limit = boundary ? 2 : 2 * Math.Min(1, ratio);
                return y * Math.Max(0, Math.Min(limit, slope));
            }
            return new Vec(Axis(v.X, chord.X), Axis(v.Y, chord.Y));
        }
        First = l > 0 ? Tangent(left, l, false) : Tangent(right, r, true);
        Second = r > 0 ? Tangent(right, r, false) : Tangent(left, l, true);
        // Linear interpolation strays by at most max|p''| / (8 steps²); a cubic's |p''| is
        // largest at one of its ends.
        var u = First - chord;
        var w = Second - chord;
        double curvature = 2 * Math.Max((2 * u + w).Length, (u + 2 * w).Length);
        Steps = (int)Math.Min(MaxSteps, Math.Max(1, Math.Ceiling(Math.Sqrt(curvature * Math.Max(1, zoom) / (8 * Tolerance)))));
        _u = u; _v = w;
    }

    /// <summary>The point at <paramref name="t"/>, 0 to 1: Point(0) is a and Point(1) is b, exactly.</summary>
    public Vec Point(double t)
    {
        double x = Start.X + (End.X - Start.X) * t, y = Start.Y + (End.Y - Start.Y) * t;
        if (_u is not { } u || _v is not { } v) return new Vec(x, y);
        double k = t * (1 - t);
        return new Vec(x + k * ((1 - t) * u.X - t * v.X), y + k * ((1 - t) * u.Y - t * v.Y));
    }
}
