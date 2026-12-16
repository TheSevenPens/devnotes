namespace Pen.Strokes;

/// <summary>
/// How far apart to place dabs. A row of overlapping discs of diameter d, s apart, leaves
/// scallops about s² / (4 d) deep along each edge. For hard round ink, spacing by
/// sqrt(0.2 d) keeps that at 0.05 px at every size, and 6% of d is closer still below
/// about 56 px; never closer than 0.35 px (the Mac painter's rule; PS1). Other brushes use
/// their Spacing fraction, never closer than 0.5 px.
/// </summary>
public static class InkSpacing
{
    public static double Interval(double diameter, double spacingFraction = 0.1, bool ink = true) =>
        ink ? Math.Max(0.35, Math.Min(0.06 * diameter, Math.Sqrt(0.2 * diameter)))
            : Math.Max(0.5, spacingFraction * diameter);

    /// <summary>The depth of the scallops along the edge of a line of discs: s² / (4 d).</summary>
    public static double ScallopDepth(double diameter, double interval) => interval * interval / (4 * diameter);
}

/// <summary>
/// Places dabs every interval along a path, carrying the leftover distance from one piece
/// to the next, so the same path gives the same dabs however it is cut up. The interval
/// comes from the size of the last dab. Pressing harder without moving stamps a new dab.
/// </summary>
public sealed class DabWalker
{
    readonly Func<double, double> _diameter;
    readonly Func<double, double> _interval;
    StrokePoint? _last;
    double _remaining;

    /// <param name="diameter">Diameter for a pressure; 0 means no dab.</param>
    /// <param name="interval">Interval for a diameter, such as <see cref="InkSpacing.Interval"/>.</param>
    public DabWalker(Func<double, double> diameter, Func<double, double> interval)
    {
        _diameter = diameter; _interval = interval;
    }

    /// <summary>Distance travelled along the stroke, in document pixels.</summary>
    public double Along { get; private set; }

    /// <summary>Adds a point and returns the dabs it places: (position, pressure, diameter, along).</summary>
    public List<(double X, double Y, double Pressure, double Diameter, double Along)> Add(StrokePoint p)
    {
        var dabs = new List<(double, double, double, double, double)>();
        void Dab(double x, double y, double pressure, double along)
        {
            double d = _diameter(pressure);
            _remaining = _interval(Math.Max(d, 0.0));
            if (d > 0) dabs.Add((x, y, pressure, d, along));
        }
        if (_last is not { } a)
        {
            Dab(p.X, p.Y, p.Pressure, 0);
            _last = p;
            return dabs;
        }
        double dx = p.X - a.X, dy = p.Y - a.Y, length = Math.Sqrt(dx * dx + dy * dy);
        if (length == 0)
        {
            if (p.Pressure > a.Pressure) Dab(p.X, p.Y, p.Pressure, Along);
            _last = p;
            return dabs;
        }
        double distance = _remaining;
        while (distance <= length)
        {
            double t = distance / length;
            Dab(a.X + dx * t, a.Y + dy * t, a.Pressure + (p.Pressure - a.Pressure) * t, Along + distance);
            distance += _remaining;
        }
        _remaining = distance - length;
        Along += length;
        _last = p;
        return dabs;
    }
}
