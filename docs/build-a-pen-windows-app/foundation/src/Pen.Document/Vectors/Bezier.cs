namespace Pen.Document.Vectors;

/// <summary>A point or vector in document pixels.</summary>
public readonly record struct Vec2(double X, double Y)
{
    public static Vec2 operator +(Vec2 a, Vec2 b) => new(a.X + b.X, a.Y + b.Y);
    public static Vec2 operator -(Vec2 a, Vec2 b) => new(a.X - b.X, a.Y - b.Y);
    public double Length => JsMathExt.Hypot(X, Y);
}

internal static class JsMathExt
{
    /// <summary>Math.hypot as V8 computes it (scaled, with a compensated sum), so lengths match the web reference's to the last bit.</summary>
    public static double Hypot(double a, double b)
    {
        a = Math.Abs(a); b = Math.Abs(b);
        if (double.IsInfinity(a) || double.IsInfinity(b)) return double.PositiveInfinity;
        if (double.IsNaN(a) || double.IsNaN(b)) return double.NaN;
        double max = Math.Max(a, b);
        if (max == 0) return 0;
        double sum = 0, comp = 0;
        foreach (var v in new[] { a, b })
        {
            double r = v / max, summand = r * r - comp, pre = sum + summand;
            comp = (pre - sum) - summand; sum = pre;
        }
        return Math.Sqrt(sum) * max;
    }
}

/// <summary>A cubic Bézier: starts at P0 heading to P1, ends at P3 arriving from P2.</summary>
public readonly record struct Cubic(Vec2 P0, Vec2 P1, Vec2 P2, Vec2 P3)
{
    static Vec2 Lerp(Vec2 a, Vec2 b, double t) => new(a.X + (b.X - a.X) * t, a.Y + (b.Y - a.Y) * t);

    public Vec2 Point(double t)
    {
        double u = 1 - t;
        return new(u * u * u * P0.X + 3 * u * u * t * P1.X + 3 * u * t * t * P2.X + t * t * t * P3.X,
                   u * u * u * P0.Y + 3 * u * u * t * P1.Y + 3 * u * t * t * P2.Y + t * t * t * P3.Y);
    }

    public Vec2 Derivative(double t)
    {
        double u = 1 - t;
        return new(3 * (u * u * (P1.X - P0.X) + 2 * u * t * (P2.X - P1.X) + t * t * (P3.X - P2.X)),
                   3 * (u * u * (P1.Y - P0.Y) + 2 * u * t * (P2.Y - P1.Y) + t * t * (P3.Y - P2.Y)));
    }

    /// <summary>de Casteljau: the two halves are exactly the original curve.</summary>
    public (Cubic Left, Cubic Right) Split(double t)
    {
        var a = Lerp(P0, P1, t); var b = Lerp(P1, P2, t); var d = Lerp(P2, P3, t);
        var e = Lerp(a, b, t); var f = Lerp(b, d, t); var m = Lerp(e, f, t);
        return (new Cubic(P0, a, e, m), new Cubic(m, f, d, P3));
    }

    /// <summary>The part between t0 and t1.</summary>
    public Cubic Slice(double t0, double t1)
    {
        if (t0 <= 0 && t1 >= 1) return this;
        var s = this;
        if (t1 < 1) s = s.Split(t1).Left;
        if (t0 > 0) s = s.Split(t0 / t1).Right;
        return s;
    }

    static readonly (double X, double W)[] s_gl =
    [
        (0.0950125098376374, 0.1894506104550685), (0.2816035507792589, 0.1826034150449236),
        (0.4580167776572274, 0.1691565193950025), (0.6178762444026438, 0.1495959888165767),
        (0.7554044083550030, 0.1246289712555339), (0.8656312023878318, 0.0951585116824928),
        (0.9445750230732326, 0.0622535239386479), (0.9894009349916499, 0.0271524594117541),
    ];

    double Gl(double a, double b)
    {
        double s = 0;
        foreach (var (x, w) in s_gl)
            foreach (var sx in new[] { -x, x })
            {
                var d = Derivative(a + (b - a) * (sx + 1) / 2);
                s += w * JsMathExt.Hypot(d.X, d.Y);
            }
        return s * (b - a) / 2;
    }

    double Adaptive(double a, double b, double whole, int depth)
    {
        double m = (a + b) / 2, l = Gl(a, m), r = Gl(m, b);
        if (depth >= 16 || Math.Abs(l + r - whole) <= 1e-10 * Math.Max(1, l + r)) return l + r;
        return Adaptive(a, m, l, depth + 1) + Adaptive(m, b, r, depth + 1);
    }

    /// <summary>Arc length from 0 to t: adaptive 16-point Gauss–Legendre, as the web reference measures it.</summary>
    public double Length(double t = 1) => t <= 0 ? 0 : Adaptive(0, t, Gl(0, t), 0);

    /// <summary>The t at which the length from 0 reaches <paramref name="want"/>.</summary>
    public double AtLength(double want, double? total = null)
    {
        double tot = total ?? Length();
        double t = Math.Min(1, Math.Max(0, want / (tot == 0 ? 1 : tot)));
        for (int i = 0; i < 12; i++)
        {
            var d = Derivative(t); double sp = JsMathExt.Hypot(d.X, d.Y);
            if (!(sp > 1e-12)) break;
            double next = Math.Min(1, Math.Max(0, t - (Length(t) - want) / sp));
            if (Math.Abs(next - t) < 1e-13) { t = next; break; }
            t = next;
        }
        return t;
    }

    /// <summary>Points no more than <paramref name="step"/> apart, with their t.</summary>
    public List<(double T, Vec2 P)> Flatten(double step = 0.25)
    {
        double poly = (P1 - P0).Length + (P2 - P1).Length + (P3 - P2).Length;
        int n = Math.Max(2, (int)Math.Ceiling(poly / step));
        var o = new List<(double, Vec2)>(n + 1);
        for (int i = 0; i <= n; i++) o.Add(((double)i / n, Point((double)i / n)));
        return o;
    }

    /// <summary>A box that holds the curve (the control points' box).</summary>
    public (double X0, double Y0, double X1, double Y1) HullBounds() =>
        (Math.Min(Math.Min(P0.X, P1.X), Math.Min(P2.X, P3.X)), Math.Min(Math.Min(P0.Y, P1.Y), Math.Min(P2.Y, P3.Y)),
         Math.Max(Math.Max(P0.X, P1.X), Math.Max(P2.X, P3.X)), Math.Max(Math.Max(P0.Y, P1.Y), Math.Max(P2.Y, P3.Y)));
}
