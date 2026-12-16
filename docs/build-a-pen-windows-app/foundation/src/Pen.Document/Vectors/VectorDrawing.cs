namespace Pen.Document.Vectors;

/// <summary>One dab of a vector stroke: its number on the finest grid, dab distance, centre, radius and opacity.</summary>
public readonly record struct Dab(long K, double D, double X, double Y, double R, double A);

/// <summary>
/// Engine 1's drawing rules for vector strokes (and engine 2's recorded marks, <see cref="VectorMarks"/>), ported from the web vectors reference: where the
/// dabs go (fixed dab distances on a grid that halves where pressure makes dabs small, each
/// dab's random choices from the seed and its number) and a plain round-dab renderer. The
/// agent's brush engine draws vector layers in the app; this is the oracle that says where
/// engine 1's dabs are, so a file saved by engine 1 draws the same in every later version.
/// </summary>
public static class VectorDrawing
{
    const int Levels = 6, Fine = 1 << Levels;

    static double Mix32(int a)
    {
        unchecked
        {
            a = a + 0x6D2B79F5;
            int t = (a ^ (int)((uint)a >> 15)) * (1 | a);
            t = (t + (t ^ (int)((uint)t >> 7)) * (61 | t)) ^ t;
            return (uint)(t ^ (int)((uint)t >> 14)) / 4294967296.0;
        }
    }

    static int ToInt32(double v) => unchecked((int)(long)Math.Truncate(v % 4294967296.0));

    /// <summary>The web reference's rand(seed, k, j): 0..1, the same for the same inputs, everywhere.</summary>
    public static double Rand(double seed, long k, int j) => unchecked(Mix32(ToInt32(seed) ^ (int)(k + 1) * (int)0x9E3779B1 ^ (j + 1) * (int)0x85EBCA77));

    static (double A, double E) Span(VectorStroke st, int i) => st.DabSpan(i);

    /// <summary>The dabs of segments [from, to).</summary>
    public static List<Dab> Dabs(VectorStroke st, int from = 0, int? to = null)
    {
        if (st.Engine > VectorStroke.LatestEngine) throw new NotSupportedException($"stroke drawn by engine {st.Engine}; this version has {VectorStroke.LatestEngine}");
        int end = to ?? st.Segments;
        if (st.Marks is not null)
        {
            // Engine 2: the recorded marks of these segments; the last segment of an open stroke keeps a mark exactly on its end.
            if (from >= end) return [];
            var marks = st.MarksBetween(Span(st, from).A, Span(st, end - 1).E, !st.Closed && end >= st.Segments);
            return [.. marks.Select((m, k) => new Dab(k, m.D, m.X, m.Y, m.R, m.A))];
        }
        double b = st.SpacingPx, sc = st.Scatter;
        long wrap = st.Period is { } per ? (long)per * Fine : 0;
        var out_ = new List<Dab>();
        var a0 = st.Anchors[0];
        if (!st.Closed && from == 0 && st.Anchors.All(q => q.X == a0.X && q.Y == a0.Y))
        {
            double p = st.Anchors.Max(q => q.P);
            out_.Add(new Dab(0, a0.D, a0.X + (sc != 0 ? (Rand(st.Seed, 0, 0) * 2 - 1) * sc : 0), a0.Y + (sc != 0 ? (Rand(st.Seed, 0, 1) * 2 - 1) * sc : 0), st.Size / 2 * p, st.Opacity));
            return out_;
        }
        int n = st.Anchors.Length;
        for (int i = from; i < end; i++)
        {
            var c = st.Segment(i); double L = c.Length(); var (a, e) = Span(st, i);
            double At(double d) => c.AtLength((d - a) / (e - a) * L, L);
            double Want(double t) => st.Spacing * Math.Max(1, st.Size * st.PressureAt(i + t));
            double pmin = Math.Min(st.Anchors[i % n].P, st.Anchors[(i + 1) % n].P);
            int need = (int)Math.Min(Levels, Math.Max(0, Math.Ceiling(Math.Log2(b / (st.Spacing * Math.Max(1, st.Size * pmin))))));
            double step = b / (1 << need);
            for (long m = (long)Math.Ceiling(a / step - 1e-9); m * step < e - 1e-9; m++)
            {
                int level = need; long j = m;
                while (level > 0 && j % 2 == 0) { j /= 2; level--; }
                double d = m * step, t = At(d);
                if (level > 0 && !(Want(t) < b / (1 << (level - 1)))) continue;
                var p = c.Point(t);
                long idx = (long)JsMath.Round(d / (b / Fine)), key = wrap != 0 ? ((idx % wrap) + wrap) % wrap : idx;
                double x = p.X + (sc != 0 ? (Rand(st.Seed, key, 0) * 2 - 1) * sc : 0), y = p.Y + (sc != 0 ? (Rand(st.Seed, key, 1) * 2 - 1) * sc : 0);
                double used = level > 0 ? b / (1 << level) : b;
                out_.Add(new Dab(key, d, x, y, st.Size / 2 * st.PressureAt(i + t), 1 - Math.Pow(1 - st.Opacity, used / b)));
            }
        }
        return out_;
    }

    /// <summary>Draws the stroke into <paramref name="alpha"/> (w × h coverage, 0..1): round anti-aliased dabs, source-over.</summary>
    public static void Render(VectorStroke st, float[] alpha, int w, int h, int from = 0, int? to = null)
    {
        double reach = st.Size / 2 + 1, d0 = st.Anchors[0].D, d1 = st.Anchors[^1].D;
        static double Side(EndClip c, int x, int y) => Math.Min(1, Math.Max(0, (x + 0.5 - c.X) * c.Nx + (y + 0.5 - c.Y) * c.Ny + 0.5));
        foreach (var d in Dabs(st, from, to))
        {
            var cs = !st.Closed && st.ClipStart != null && d.D - d0 <= reach ? st.ClipStart : null;
            var ce = !st.Closed && st.ClipEnd != null && d1 - d.D <= reach ? st.ClipEnd : null;
            int x0 = Math.Max(0, (int)Math.Floor(d.X - d.R - 1)), x1 = Math.Min(w - 1, (int)Math.Ceiling(d.X + d.R + 1));
            int y0 = Math.Max(0, (int)Math.Floor(d.Y - d.R - 1)), y1 = Math.Min(h - 1, (int)Math.Ceiling(d.Y + d.R + 1));
            for (int y = y0; y <= y1; y++)
                for (int x = x0; x <= x1; x++)
                {
                    double c = Math.Min(1, Math.Max(0, d.R + 0.5 - JsMathExt.Hypot(x + 0.5 - d.X, y + 0.5 - d.Y))) * d.A;
                    double k = c > 0 ? c * (cs != null ? Side(cs, x, y) : 1) * (ce != null ? Side(ce, x, y) : 1) : 0;
                    if (k > 0) { int i = y * w + x; alpha[i] = (float)(alpha[i] + k * (1 - alpha[i])); }
                }
        }
    }
}
