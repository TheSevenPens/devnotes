using System.Collections.Immutable;
using System.Text;
using System.Text.Json;

namespace Pen.Document.Vectors;

/// <summary>An anchor: position, handles relative to it (in, out), corner (independent handles), pressure 0..1, and dab distance.</summary>
public sealed record Anchor(double X, double Y, double Ix, double Iy, double Ox, double Oy, bool Corner, double P, double D = 0);

/// <summary>
/// A recorded mark (engine 2): a dab the brush put down while the pen was down, at dab distance
/// D along the stroke, centre (X, Y) with scatter included, radius R and opacity A.
/// </summary>
public readonly record struct Mark(double D, double X, double Y, double R, double A);

/// <summary>A clipped end left by an eraser: a straight edge through (X, Y), keeping the side the normal points to.</summary>
public sealed record EndClip(double X, double Y, double Nx, double Ny);

/// <summary>
/// A vector stroke, as the web vectors reference keeps it: a centre line of cubic segments
/// with pressure at each anchor, and everything needed to draw it the same way every time
/// (size, brush spacing and scatter, seed, engine version, and for closed strokes where the dab
/// count wraps). Immutable: an edit makes a new stroke, so undo and other layers may share them.
/// A position along a stroke is s from 0 to the number of segments.
/// </summary>
public sealed record VectorStroke
{
    public const int Engine1 = 1;
    /// <summary>Engine 2: the stroke carries its recorded marks (<see cref="Marks"/>) and draws those (<see cref="VectorMarks"/>).</summary>
    public const int Engine2 = 2;
    /// <summary>The newest engine this version draws.</summary>
    public const int LatestEngine = Engine2;

    public required string Id { get; init; }
    public bool Closed { get; init; }
    /// <summary>0..1 each.</summary>
    public ImmutableArray<double> Color { get; init; } = [0, 0, 0];
    public double Opacity { get; init; } = 1;
    /// <summary>Brush diameter at full pressure, document pixels.</summary>
    public double Size { get; init; } = 8;
    /// <summary>Dab spacing, a fraction of size.</summary>
    public double Spacing { get; init; } = 0.1;
    /// <summary>Scatter, pixels.</summary>
    public double Scatter { get; init; }
    public double Seed { get; init; } = 12345;
    /// <summary>The version of the drawing rules that drew it.</summary>
    public int Engine { get; init; } = Engine1;
    /// <summary>Closed strokes: the total, rounded up to a whole number of dabs (Loop), and that number (Period).</summary>
    public double? Loop { get; init; }
    public double? Period { get; init; }
    public EndClip? ClipStart { get; init; }
    public EndClip? ClipEnd { get; init; }
    public required ImmutableArray<Anchor> Anchors { get; init; }
    /// <summary>Engine 2 only: the recorded marks, in order of dab distance. Null for engine 1.</summary>
    public ImmutableArray<Mark>? Marks { get; init; }

    public int Segments => Closed ? Anchors.Length : Anchors.Length - 1;

    public Cubic Segment(int i)
    {
        int n = Anchors.Length; var a = Anchors[i % n]; var b = Anchors[(i + 1) % n];
        return new Cubic(new(a.X, a.Y), new(a.X + a.Ox, a.Y + a.Oy), new(b.X + b.Ix, b.Y + b.Iy), new(b.X, b.Y));
    }

    (int I, double T) Locate(double s)
    {
        int n = Segments;
        double w = Closed ? ((s % n) + n) % n : Math.Min(Math.Max(s, 0), n);
        int i = (int)Math.Floor(w); if (i >= n) i = n - 1;
        return (i, w - i);
    }

    public Vec2 PointAt(double s) { var (i, t) = Locate(s); return Segment(i).Point(t); }
    public Vec2 TangentAt(double s) { var (i, t) = Locate(s); return Segment(i).Derivative(t); }
    public double PressureAt(double s)
    {
        var (i, t) = Locate(s); int n = Anchors.Length;
        return Anchors[i % n].P + (Anchors[(i + 1) % n].P - Anchors[i % n].P) * t;
    }

    // Segment lengths, kept per anchor list (a `with` copy keeps the cache only while its anchors are the same array).
    (ImmutableArray<Anchor> Anchors, bool Closed, double[] Sums)? _sums;
    double[] Sums()
    {
        if (_sums is { } c && c.Anchors == Anchors && c.Closed == Closed) return c.Sums;
        var s = new double[Anchors.Length + 1];
        for (int i = 0; i < Anchors.Length; i++) s[i + 1] = s[i] + Segment(i).Length();
        _sums = (Anchors, Closed, s);
        return s;
    }

    /// <summary>Distance along the stroke from s = 0 to s.</summary>
    public double LengthTo(double s)
    {
        var sum = Sums(); int n = Anchors.Length;
        int whole = (int)Math.Floor(s), laps = (int)Math.Floor((double)whole / n), i = whole - laps * n;
        double d = laps * sum[n] + sum[i];
        if (s > whole) d += Segment(i).Length(s - whole);
        return d;
    }

    public double TotalLength => LengthTo(Segments);

    /// <summary>The dab distances segment i runs from and to (a closed stroke's later laps add the loop).</summary>
    public (double A, double E) DabSpan(int i)
    {
        int n = Anchors.Length;
        var a = Anchors[i % n];
        double wraps = Math.Floor((double)i / n) * (Loop ?? 0);
        double e = (i + 1) % n == 0 && Closed ? Loop ?? 0 : Anchors[(i + 1) % n].D;
        return (a.D + wraps, e + wraps);
    }

    /// <summary>The dab distance at position s, by length within its segment.</summary>
    public double DabDistanceAt(double s)
    {
        int n = Segments;
        int i = Math.Floor(s) >= n && !Closed ? n - 1 : (int)Math.Floor(s);
        double t = s - i;
        var c = Segment(i); var (a, e) = DabSpan(i);
        return t <= 0 ? a : a + (e - a) * c.Length(Math.Min(t, 1)) / c.Length();
    }

    /// <summary>The position s at which the dab distance is d (the inverse of <see cref="DabDistanceAt"/>); wraps on a closed stroke.</summary>
    public double SAtDab(double d)
    {
        int n = Segments;
        if (Closed && Loop is { } L && L != 0) d = ((d % L) + L) % L;
        int i = 0;
        while (i < n - 1 && DabSpan(i).E <= d) i++;
        var c = Segment(i); var (a, e) = DabSpan(i); double len = c.Length();
        if (!(e > a) || !(len > 0)) return i;
        return i + c.AtLength(Math.Min(1, Math.Max(0, (d - a) / (e - a))) * len, len);
    }

    /// <summary>The marks with dab distance in [d0, d1) (and d1 itself when <paramref name="end"/>); on a closed stroke later laps come back with d + loop.</summary>
    public List<Mark> MarksBetween(double d0, double d1, bool end = false)
    {
        var o = new List<Mark>();
        if (Marks is not { } m || m.Length == 0) return o;
        double L = Closed && Loop is { } l && l != 0 ? l : 0;
        int first = L != 0 ? (int)Math.Floor(d0 / L) : 0, last = L != 0 ? (int)Math.Floor(d1 / L) : 0;
        for (int lap = first; lap <= last; lap++)
        {
            double off = lap * L;
            int lo = 0, hi = m.Length;
            while (lo < hi) { int k = (lo + hi) >> 1; if (m[k].D + off < d0) lo = k + 1; else hi = k; }
            for (int k = lo; k < m.Length; k++)
            {
                double d = m[k].D + off;
                if (d > d1 || (d == d1 && !end)) break;
                o.Add(off != 0 ? m[k] with { D = d } : m[k]);
            }
        }
        return o;
    }

    internal double SpacingPx => Math.Max(0.5, Spacing * Size);

    /// <summary>Gives a new stroke its dab distances (the distance along it at each anchor), and closed strokes their loop.</summary>
    public VectorStroke Measure()
    {
        var anchors = Anchors.ToBuilder();
        var st = this with { Anchors = Anchors };
        double d = 0;
        for (int i = 0; i < anchors.Count; i++)
        {
            anchors[i] = anchors[i] with { D = d };
            if (i < Segments) d += st.Segment(i).Length();
        }
        if (Closed)
        {
            double period = Math.Max(1, Math.Ceiling(d / SpacingPx));
            return this with { Anchors = anchors.ToImmutable(), Period = period, Loop = period * SpacingPx };
        }
        return this with { Anchors = anchors.ToImmutable(), Loop = null, Period = null };
    }

    /// <summary>A straight-segment stroke through the points (x, y, pressure), each anchor a corner, measured.</summary>
    public static VectorStroke Polyline(string id, IReadOnlyList<(double X, double Y, double P)> pts, bool closed = false, double size = 8)
    {
        var a = pts.Select(p => new Anchor(p.X, p.Y, 0, 0, 0, 0, true, p.P)).ToArray();
        for (int i = 0; i + 1 < a.Length || (closed && i < a.Length); i++)
        {
            var x = a[i]; var y = a[(i + 1) % a.Length];
            a[i] = a[i] with { Ox = (y.X - x.X) / 3, Oy = (y.Y - x.Y) / 3 };
            a[(i + 1) % a.Length] = a[(i + 1) % a.Length] with { Ix = (x.X - y.X) / 3, Iy = (x.Y - y.Y) / 3 };
        }
        return new VectorStroke { Id = id, Closed = closed, Size = size, Anchors = [.. a] }.Measure();
    }

    // Records compare members, but the cached sums are not part of the stroke.
    public bool Equals(VectorStroke? o) => o is not null && o.Id == Id && o.Closed == Closed && o.Color.SequenceEqual(Color)
        && o.Opacity == Opacity && o.Size == Size && o.Spacing == Spacing && o.Scatter == Scatter && o.Seed == Seed && o.Engine == Engine
        && o.Loop == Loop && o.Period == Period && Equals(o.ClipStart, ClipStart) && Equals(o.ClipEnd, ClipEnd) && o.Anchors.SequenceEqual(Anchors)
        && o.Marks.HasValue == Marks.HasValue && (Marks is not { } m || m.SequenceEqual(o.Marks!.Value));
    public override int GetHashCode() => HashCode.Combine(Id, Anchors.Length, Size);
}

/// <summary>
/// The vector layer's data file (page 15's pw:data): JSON with a fixed key order and JavaScript's
/// number format, so the same strokes give the same bytes here and in the web reference.
/// </summary>
public static class VectorData
{
    public const int Format = 1;

    static string N(double v) => JsMath.Format(v);
    static string N(double? v) => v is { } x ? JsMath.Format(x) : "null";

    public static string ToJson(IEnumerable<VectorStroke> strokes)
    {
        var sb = new StringBuilder("{\"format\":1,\"strokes\":[");
        bool first = true;
        foreach (var st in strokes)
        {
            if (!first) sb.Append(','); first = false;
            sb.Append("{\"id\":").Append(JsMath.JsonString(st.Id))
              .Append(",\"closed\":").Append(st.Closed ? "true" : "false")
              .Append(",\"color\":[").Append(string.Join(",", st.Color.Select(N))).Append(']')
              .Append(",\"opacity\":").Append(N(st.Opacity))
              .Append(",\"size\":").Append(N(st.Size))
              .Append(",\"brush\":{\"spacing\":").Append(N(st.Spacing)).Append(",\"scatter\":").Append(N(st.Scatter)).Append('}')
              .Append(",\"seed\":").Append(N(st.Seed))
              .Append(",\"engine\":").Append(st.Engine)
              .Append(",\"loop\":").Append(N(st.Loop))
              .Append(",\"period\":").Append(N(st.Period))
              .Append(",\"clipStart\":").Append(Clip(st.ClipStart))
              .Append(",\"clipEnd\":").Append(Clip(st.ClipEnd))
              .Append(",\"anchors\":[");
            for (int i = 0; i < st.Anchors.Length; i++)
            {
                var a = st.Anchors[i];
                if (i > 0) sb.Append(',');
                sb.Append("{\"x\":").Append(N(a.X)).Append(",\"y\":").Append(N(a.Y))
                  .Append(",\"ix\":").Append(N(a.Ix)).Append(",\"iy\":").Append(N(a.Iy))
                  .Append(",\"ox\":").Append(N(a.Ox)).Append(",\"oy\":").Append(N(a.Oy))
                  .Append(",\"corner\":").Append(a.Corner ? "true" : "false")
                  .Append(",\"p\":").Append(N(a.P)).Append(",\"d\":").Append(N(a.D)).Append('}');
            }
            sb.Append(']');
            if (st.Marks is { } marks)
            {
                // Engine 2 strokes only, so an engine 1 file keeps its bytes.
                sb.Append(",\"marks\":[");
                for (int i = 0; i < marks.Length; i++)
                {
                    var m = marks[i];
                    if (i > 0) sb.Append(',');
                    sb.Append("{\"d\":").Append(N(m.D)).Append(",\"x\":").Append(N(m.X)).Append(",\"y\":").Append(N(m.Y))
                      .Append(",\"r\":").Append(N(m.R)).Append(",\"a\":").Append(N(m.A)).Append('}');
                }
                sb.Append(']');
            }
            sb.Append('}');
        }
        return sb.Append("]}").ToString();
    }

    // Every number is checked before anything is drawn: a damaged or hand-edited file must not
    // put NaN, a coordinate of 1e300 or marks out of order into the layer (the web reference's fromJSON).
    static void Validate(VectorStroke st)
    {
        static bool Num(double v, double lo = -1e7, double hi = 1e7) => double.IsFinite(v) && v >= lo && v <= hi;
        void Bad(string why) => throw new FormatException($"vector data: stroke {st.Id}: {why}");
        if (st.Anchors.Length == 0) Bad("no anchors");
        if (!Num(st.Size, 0, 1e5) || !Num(st.Opacity, 0, 1)) Bad("size or opacity out of range");
        foreach (var q in st.Anchors)
            if (!(Num(q.X) && Num(q.Y) && Num(q.Ix) && Num(q.Iy) && Num(q.Ox) && Num(q.Oy) && Num(q.D) && Num(q.P, 0, 1))) Bad("an anchor out of range");
        for (int i = 1; i < st.Anchors.Length; i++) if (st.Anchors[i].D < st.Anchors[i - 1].D) Bad("dab distances out of order");
        if (st.Marks is { } m)
            for (int i = 0; i < m.Length; i++)
            {
                if (!(Num(m[i].D) && Num(m[i].X) && Num(m[i].Y) && Num(m[i].R, 0, 1e5) && Num(m[i].A, 0, 1))) Bad("a mark out of range");
                if (i > 0 && m[i].D < m[i - 1].D) Bad("marks out of order");
            }
    }

    static string Clip(EndClip? c) => c == null ? "null"
        : $"{{\"x\":{N(c.X)},\"y\":{N(c.Y)},\"nx\":{N(c.Nx)},\"ny\":{N(c.Ny)}}}";

    /// <summary>Reads the data file. Throws FormatException for data it cannot read, NotSupportedException for a later format.</summary>
    public static List<VectorStroke> FromJson(string json)
    {
        try
        {
            using var d = JsonDocument.Parse(json);
            var root = d.RootElement;
            if (root.TryGetProperty("format", out var f) && f.GetInt32() > Format)
                throw new NotSupportedException($"vector data format {f.GetInt32()} is newer than this version's {Format}");
            var list = new List<VectorStroke>();
            foreach (var s in root.GetProperty("strokes").EnumerateArray())
            {
                double? Opt(string k) => s.TryGetProperty(k, out var v) && v.ValueKind == JsonValueKind.Number ? v.GetDouble() : null;
                EndClip? C(string k) => s.TryGetProperty(k, out var v) && v.ValueKind == JsonValueKind.Object
                    ? new EndClip(v.GetProperty("x").GetDouble(), v.GetProperty("y").GetDouble(), v.GetProperty("nx").GetDouble(), v.GetProperty("ny").GetDouble()) : null;
                var brush = s.GetProperty("brush");
                list.Add(new VectorStroke
                {
                    Id = s.GetProperty("id").GetString()!,
                    Closed = s.GetProperty("closed").GetBoolean(),
                    Color = [.. s.GetProperty("color").EnumerateArray().Select(c => c.GetDouble())],
                    Opacity = s.GetProperty("opacity").GetDouble(),
                    Size = s.GetProperty("size").GetDouble(),
                    Spacing = brush.GetProperty("spacing").GetDouble(),
                    Scatter = brush.GetProperty("scatter").GetDouble(),
                    Seed = s.GetProperty("seed").GetDouble(),
                    Engine = s.GetProperty("engine").GetInt32(),
                    Loop = Opt("loop"), Period = Opt("period"),
                    ClipStart = C("clipStart"), ClipEnd = C("clipEnd"),
                    Anchors = [.. s.GetProperty("anchors").EnumerateArray().Select(a => new Anchor(
                        a.GetProperty("x").GetDouble(), a.GetProperty("y").GetDouble(), a.GetProperty("ix").GetDouble(), a.GetProperty("iy").GetDouble(),
                        a.GetProperty("ox").GetDouble(), a.GetProperty("oy").GetDouble(), a.GetProperty("corner").GetBoolean(),
                        a.GetProperty("p").GetDouble(), a.GetProperty("d").GetDouble()))],
                    Marks = s.TryGetProperty("marks", out var mk) && mk.ValueKind == JsonValueKind.Array
                        ? [.. mk.EnumerateArray().Select(m => new Mark(m.GetProperty("d").GetDouble(), m.GetProperty("x").GetDouble(),
                            m.GetProperty("y").GetDouble(), m.GetProperty("r").GetDouble(), m.GetProperty("a").GetDouble()))]
                        : null,
                });
            }
            foreach (var st in list) Validate(st);
            return list;
        }
        catch (Exception e) when (e is JsonException or KeyNotFoundException or InvalidOperationException or FormatException)
        {
            throw new FormatException(e.Message, e);
        }
    }
}
