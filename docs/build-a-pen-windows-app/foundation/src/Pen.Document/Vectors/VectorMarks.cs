using System.Collections.Immutable;

namespace Pen.Document.Vectors;

/// <summary>
/// Recorded marks (engine 2), ported from the web vectors reference (<c>marks.js</c>), which took
/// them from the Mac run (codex-macpendemo-1). While the pen is down the brush lays its dabs along
/// the reconstructed path exactly as on a pixel layer, and the vector layer records them; the
/// anchors fitted at pen-up are for editing and no longer decide where the ink is. Each mark keeps
/// its dab distance, the address anchors carry, so cutting keeps the marks inside each piece, and
/// an edit lays marks again only on the segments it changed (<see cref="Relay"/>), by arc length
/// at the brush's own spacing. Every result matches the web reference to 1e-9.
/// </summary>
public static class VectorMarks
{
    static double Base(VectorStroke st) => Math.Max(0.5, st.Spacing * st.Size);
    static double Interval(VectorStroke st, double r) => Math.Max(0.05, st.Spacing * Math.Max(1, 2 * r));
    static double AlphaFor(VectorStroke st, double step) => 1 - Math.Pow(1 - st.Opacity, Math.Min(1, step / Base(st)));

    /// <summary>The marks the stroke's brush lays along a path (x, y, pressure), as on a pixel layer; each mark's D is the distance along the path. A path that never moves is one mark at the firmest pressure.</summary>
    public static List<Mark> LayMarks(IReadOnlyList<(double X, double Y, double P)> points, VectorStroke st)
    {
        var pts = Dedupe(points);
        double sc = st.Scatter;
        var o = new List<Mark>();
        (double, double) Jitter(long k, double x, double y) => sc != 0
            ? (x + (VectorDrawing.Rand(st.Seed, k, 0) * 2 - 1) * sc, y + (VectorDrawing.Rand(st.Seed, k, 1) * 2 - 1) * sc) : (x, y);
        if (pts.Count < 2)
        {
            if (points.Count == 0) return o;
            double p = points.Max(q => q.P), r = st.Size / 2 * p;
            var (x, y) = Jitter(0, points[0].X, points[0].Y);
            o.Add(new Mark(0, x, y, r, AlphaFor(st, Interval(st, r))));
            return o;
        }
        double travelled = 0, next = 0; long k = 0;
        for (int i = 1; i < pts.Count; i++)
        {
            var a = pts[i - 1]; var b = pts[i]; double L = JsMathExt.Hypot(b.X - a.X, b.Y - a.Y);
            while (next <= travelled + L)
            {
                double u = (next - travelled) / L, p = a.P + (b.P - a.P) * u, r = st.Size / 2 * p;
                double step = Interval(st, r);
                var (x, y) = Jitter(k++, a.X + (b.X - a.X) * u, a.Y + (b.Y - a.Y) * u);
                o.Add(new Mark(next, x, y, r, AlphaFor(st, step)));
                next += step;
            }
            travelled += L;
        }
        return o;
    }

    static List<(double X, double Y, double P)> Dedupe(IReadOnlyList<(double X, double Y, double P)> points)
    {
        var pts = new List<(double X, double Y, double P)>();
        foreach (var q in points) if (pts.Count == 0 || JsMathExt.Hypot(q.X - pts[^1].X, q.Y - pts[^1].Y) > 0) pts.Add(q);
        return pts;
    }

    /// <summary>
    /// A freehand stroke at pen-up: <paramref name="fitted"/> is the stroke with the anchors the app
    /// fitted to <paramref name="path"/> (the reconstructed pen path); this gives each anchor the
    /// distance along the path to where it sits as its dab distance, and records the marks.
    /// </summary>
    public static VectorStroke Record(VectorStroke fitted, IReadOnlyList<(double X, double Y, double P)> path)
    {
        var pts = Dedupe(path);
        var cum = new double[Math.Max(1, pts.Count)];
        for (int i = 1; i < pts.Count; i++) cum[i] = cum[i - 1] + JsMathExt.Hypot(pts[i].X - pts[i - 1].X, pts[i].Y - pts[i - 1].Y);
        int from = 0; double last = 0;
        var anchors = fitted.Anchors.ToBuilder();
        for (int j = 0; j < anchors.Count; j++)
        {
            double d;
            if (j == 0) d = 0;
            else if (j == anchors.Count - 1) d = cum[^1];
            else
            {
                double best = double.PositiveInfinity; d = cum[from]; int bi = from;
                for (int i = Math.Max(1, from); i < pts.Count; i++)
                {
                    var a = pts[i - 1]; var b = pts[i]; double vx = b.X - a.X, vy = b.Y - a.Y, l2 = vx * vx + vy * vy;
                    double u = l2 != 0 ? Math.Max(0, Math.Min(1, ((anchors[j].X - a.X) * vx + (anchors[j].Y - a.Y) * vy) / l2)) : 0;
                    double e = JsMathExt.Hypot(a.X + vx * u - anchors[j].X, a.Y + vy * u - anchors[j].Y);
                    if (e < best) { best = e; d = cum[i - 1] + Math.Sqrt(l2) * u; bi = i - 1; }
                }
                from = bi;
            }
            d = Math.Max(d, last); last = d;
            anchors[j] = anchors[j] with { D = d };
        }
        var st = fitted with { Engine = VectorStroke.Engine2, Loop = null, Period = null, Anchors = anchors.ToImmutable() };
        return st with { Marks = [.. LayMarks(path, st)] };
    }

    /// <summary>An engine 1 stroke as an engine 2 one with the very same dabs (what an edit does first). Engine 2: unchanged.</summary>
    public static VectorStroke Materialize(VectorStroke st) => st.Marks is not null ? st
        : st with { Engine = VectorStroke.Engine2, Marks = [.. VectorDrawing.Dabs(st).Select(d => new Mark(d.D, d.X, d.Y, d.R, d.A))] };

    /// <summary>
    /// Lays marks again on the segments listed in <paramref name="changed"/>: <paramref name="next"/>
    /// is the edited stroke, still holding the old marks; <paramref name="source"/> is the stroke the
    /// old marks were made on (before the edit). Unchanged segments keep their marks exactly; each run
    /// of changed segments gets new marks from its start by arc length at the brush's spacing, radius
    /// and opacity interpolated from the old marks either side of each address, the radius scaled by
    /// new / old pressure there, and a scattered brush's offset taken from the nearer old mark.
    /// </summary>
    public static VectorStroke Relay(VectorStroke next, IReadOnlySet<int> changed, VectorStroke? source = null)
    {
        if (next.Marks is null) throw new InvalidOperationException("Relay needs an engine 2 stroke (Materialize it first)");
        var src = source ?? next;
        var old = src.Marks ?? [];
        int n = next.Segments;
        double L = src.Closed && src.Loop is { } lp && lp != 0 ? lp : 0;
        var o = new List<Mark>();

        (Mark Left, Mark Right, double U)? Pick(double d)
        {
            if (old.Length == 0) return null;
            double w = L != 0 ? ((d % L) + L) % L : d;
            int lo = 0, hi = old.Length;
            while (lo < hi) { int k = (lo + hi) >> 1; if (old[k].D <= w) lo = k + 1; else hi = k; }
            var left = lo > 0 ? old[lo - 1] : L != 0 ? old[^1] with { D = old[^1].D - L } : old[0];
            var right = lo < old.Length ? old[lo] : L != 0 ? old[0] with { D = old[0].D + L } : old[^1];
            double gap = right.D - left.D;
            return (left, right, gap > 0 ? Math.Min(1, Math.Max(0, (w - left.D) / gap)) : 0);
        }
        bool InSource(double d) => L > 0 || (d >= src.Anchors[0].D && d <= src.Anchors[^1].D);
        double Emit(int k, Cubic c, double lk, double a, double e, double l)
        {
            double t = lk > 0 ? c.AtLength(l, lk) : 0, d = lk > 0 ? a + (e - a) * l / lk : a;
            double p = next.PressureAt(k + t);
            var q = Pick(d);
            var pt = c.Point(t); double x = pt.X, y = pt.Y, r = next.Size / 2 * p;
            if (q is { } s)
            {
                r = s.Left.R + (s.Right.R - s.Left.R) * s.U;
                double was = InSource(d) ? src.PressureAt(src.SAtDab(d)) : p;
                if (Math.Abs(p - was) > 1e-9) r *= p / Math.Max(0.001, was);
                if (next.Scatter != 0)
                {
                    var m = s.U < 0.5 ? s.Left : s.Right; var at = src.PointAt(src.SAtDab(m.D));
                    x += m.X - at.X; y += m.Y - at.Y;
                }
            }
            r = Math.Min(1e5, Math.Max(0, r));
            double step = Interval(next, r);
            o.Add(new Mark(d, x, y, r, AlphaFor(next, step)));
            return step;
        }

        int i = 0;
        while (i < n)
        {
            if (!changed.Contains(i)) { o.AddRange(VectorDrawing.Dabs(next, i, i + 1).Select(d => new Mark(d.D, d.X, d.Y, d.R, d.A))); i++; continue; }
            int j = i; while (j + 1 < n && changed.Contains(j + 1)) j++;
            int before = o.Count; double carry = 0;
            for (int k = i; k <= j; k++)
            {
                var c = next.Segment(k); double lk = c.Length(); var (a, e) = next.DabSpan(k);
                double l = carry;
                while (l < lk) l += Emit(k, c, lk, a, e, l);
                carry = Math.Max(0, l - lk);
            }
            if (o.Count == before && i == 0 && j == n - 1) { var (a, e) = next.DabSpan(0); Emit(0, next.Segment(0), 0, a, e, 0); }
            i = j + 1;
        }
        return next with { Engine = VectorStroke.Engine2, Marks = [.. o] };
    }
}
