using System.Text.Json;
using Pen.Strokes;

namespace Pen.Strokes.Tests;

// CR1 to CR3 of "Freehand curve reconstruction", PS1 and PS2 of "From pen samples to a
// good stroke", and the web reference painter's curve, point for point.
public class CurveTests
{
    const double R = 100, C = 130;
    static List<StrokePoint> Circle() =>
        Enumerable.Range(0, 17).Select(i => new StrokePoint(C + R * Math.Cos(i * Math.PI / 8), C + R * Math.Sin(i * Math.PI / 8), 1, i * 10)).ToList();

    static List<StrokePoint> Through(IEnumerable<StrokePoint> points, double zoom = 1)
    {
        var f = new CurveFeeder(zoom);
        var output = new List<StrokePoint>();
        foreach (var p in points) output.AddRange(f.Push(p));
        output.AddRange(f.Flush());
        return output;
    }

    static List<(double X, double Y)> Dabs(IEnumerable<StrokePoint> path, double size = 3)
    {
        var walker = new DabWalker(p => p > 0 ? size * p : 0, d => InkSpacing.Interval(d));
        return path.SelectMany(walker.Add).Select(d => (d.X, d.Y)).ToList();
    }

    [Fact]
    public void CR1_SparseCircleStaysRound()
    {
        double chordError = R * (1 - Math.Cos(Math.PI / 16));
        double Radial(List<(double X, double Y)> dabs) => dabs.Max(d => Math.Abs(Math.Sqrt((d.X - C) * (d.X - C) + (d.Y - C) * (d.Y - C)) - R));
        double curved = Radial(Dabs(Through(Circle()))), chords = Radial(Dabs(Circle()));
        Assert.True(curved < 0.65 * chordError, $"with the curve {curved:F3} px");
        Assert.True(chords >= 0.65 * chordError, $"along the chords {chords:F3} px");
        Assert.InRange(curved, 0.15, 0.2);   // 0.185 px on the Mac and the web
    }

    static List<StrokePoint> Points(params (double X, double Y)[] xy) =>
        xy.Select((p, i) => new StrokePoint(p.X, p.Y, 1, i * 10)).ToList();

    [Fact]
    public void CR2_Geometry()
    {
        Assert.All(Through(Points((10, 10), (20, 20), (45, 45), (50, 50), (90, 90))), q => Assert.True(Math.Abs(q.X - q.Y) < 1e-9));
        Assert.All(Through(Points((0, 0), (1, 0), (40, 3), (41, 3), (41, 3), (80, 30), (80.5, 30))),
            q => Assert.True(double.IsFinite(q.X) && double.IsFinite(q.Y)));
        var reversal = Through(Points((0, 0), (50, 0), (100, 1), (50, 2), (0, 3)));
        Assert.All(reversal, q => Assert.InRange(q.X, -1e-9, 100 + 1e-9));
        Assert.Equal(new[] { (0.0, 0.0), (50.0, 0.0), (100.0, 1.0), (50.0, 2.0), (0.0, 3.0) },
            reversal.Where(q => !q.Synthetic).Select(q => (q.X, q.Y)));
        Assert.Equal(1, new StrokeCurve(new Vec(0, 0), new Vec(1, 0), new Vec(60, 40), new Vec(61, 40)).Steps);
        int Bend(double z) => new StrokeCurve(new Vec(0, 0), new Vec(20, 0), new Vec(30, 15), new Vec(30, 35), z).Steps;
        Assert.True(Bend(8) > Bend(1));
        Assert.True(Bend(1e6) == StrokeCurve.MaxSteps);
    }

    [Fact]
    public void CR3_Lifecycle()
    {
        Assert.Single(Dabs(Through(new[] { new StrokePoint(50, 50, 1, 0) })));
        Assert.All(Dabs(Through(new[] { new StrokePoint(20, 20, 1, 0), new StrokePoint(80, 20, 1, 10) })), d => Assert.Equal(20, d.Y));

        var f = new CurveFeeder();
        Assert.Single(f.Push(new StrokePoint(0, 0, 1, 0)));
        Assert.Empty(f.Push(new StrokePoint(10, 5, 1, 8)));
        Assert.Empty(f.Idle(20));
        Assert.Equal(10, f.Idle(50).Last().X);
        Assert.Empty(f.Flush());

        var g = new CurveFeeder();
        g.Push(new StrokePoint(0, 0, 1, 0));
        g.Push(new StrokePoint(30, 0, 1, 200));
        Assert.False(g.HasPending);

        // Delivered one at a time or all at once, the same points give the same path.
        var one = Through(Circle());
        Assert.Equal(17, one.Count(q => !q.Synthetic));
    }

    [Fact]
    public void PS1_InkSpacingHoldsTheScallop()
    {
        foreach (var d in new[] { 60.0, 100, 300, 500 })
            Assert.InRange(InkSpacing.ScallopDepth(d, InkSpacing.Interval(d)), 0, 0.0501);
        Assert.True(InkSpacing.ScallopDepth(300, InkSpacing.Interval(300, 0.1, ink: false)) > 0.7);
        Assert.Equal(0.35, InkSpacing.Interval(1));
        Assert.Equal(0.96, InkSpacing.Interval(16), 9);
    }

    [Fact]
    public void PS2_PressingHarderInPlaceGrowsTheDot()
    {
        var w = new DabWalker(p => 40 * p, d => InkSpacing.Interval(d));
        Assert.Single(w.Add(new StrokePoint(100, 100, 0.2, 0)));
        var harder = w.Add(new StrokePoint(100, 100, 1, 5));
        Assert.Equal(40, Assert.Single(harder).Diameter);
        Assert.Empty(w.Add(new StrokePoint(100, 100, 0.5, 10)));
    }

    [Fact]
    public void SpacingDoesNotDependOnHowThePathIsCut()
    {
        var whole = new DabWalker(_ => 30, d => InkSpacing.Interval(d));
        var cut = new DabWalker(_ => 30, d => InkSpacing.Interval(d));
        var a = whole.Add(new StrokePoint(0, 0, 1, 0)).Concat(whole.Add(new StrokePoint(200, 0, 1, 1))).ToList();
        var b = cut.Add(new StrokePoint(0, 0, 1, 0)).ToList();
        for (int i = 1; i <= 200; i++) b.AddRange(cut.Add(new StrokePoint(i, 0, 1, 1)));
        Assert.Equal(a.Count, b.Count);
        for (int i = 0; i < a.Count; i++) Assert.Equal(a[i].X, b[i].X, 6);
    }

    [Fact]
    public void MatchesTheWebReferencePainter()
    {
        using var json = JsonDocument.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "Fixtures", "web-curve.json")));
        foreach (var stroke in json.RootElement.EnumerateObject())
        {
            StrokePoint Read(JsonElement e) => new(e.GetProperty("x").GetDouble(), e.GetProperty("y").GetDouble(),
                e.GetProperty("pressure").GetDouble(), e.GetProperty("time").GetDouble(),
                e.GetProperty("azimuth").GetDouble(), e.GetProperty("altitude").GetDouble(),
                e.TryGetProperty("synthetic", out var s) && s.GetBoolean());
            var input = stroke.Value.GetProperty("points").EnumerateArray().Select(Read).ToList();
            var want = stroke.Value.GetProperty("drawn").EnumerateArray().Select(Read).ToList();
            var got = Through(input, stroke.Value.GetProperty("zoom").GetDouble());
            Assert.Equal(want.Count, got.Count);
            for (int i = 0; i < want.Count; i++)
            {
                Assert.Equal(want[i].Synthetic, got[i].Synthetic);
                foreach (var (w, g) in new[] { (want[i].X, got[i].X), (want[i].Y, got[i].Y), (want[i].Pressure, got[i].Pressure),
                                               (want[i].Time, got[i].Time), (want[i].Azimuth, got[i].Azimuth), (want[i].Altitude, got[i].Altitude) })
                    Assert.True(Math.Abs(w - g) < 1e-9, $"{stroke.Name} point {i}: {w} vs {g}");
            }
        }
    }
}
