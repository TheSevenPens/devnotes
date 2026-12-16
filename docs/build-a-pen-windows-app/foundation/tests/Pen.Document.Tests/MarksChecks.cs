using System.Text.Json;
using Pen.Document.Vectors;

namespace Pen.Document.Tests;

/// <summary>
/// Recorded marks (engine 2) against the web vectors reference (fixture marks.json, written by
/// tools/web-fixtures/make-fixtures.mjs): the data file, drawing, recording, and laying marks
/// again after an edit, each the same as the web's.
/// </summary>
public class MarksChecks
{
    static readonly JsonElement Fx = JsonDocument.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "Fixtures", "web", "marks.json"))).RootElement;
    static readonly string LayerJson = Fx.GetProperty("layer").GetString()!;
    static readonly List<VectorStroke> Layer = VectorData.FromJson(LayerJson);
    static VectorStroke Get(string id) => Layer.Single(s => s.Id == id);
    static List<(double X, double Y, double P)> PathOf() =>
        [.. Fx.GetProperty("path").EnumerateArray().Select(q => (q[0].GetDouble(), q[1].GetDouble(), q[2].GetDouble()))];

    static void SameMarks(VectorStroke want, VectorStroke got, double tol = 1e-9)
    {
        Assert.Equal(want.Marks!.Value.Length, got.Marks!.Value.Length);
        for (int i = 0; i < want.Marks.Value.Length; i++)
        {
            Mark a = want.Marks.Value[i], b = got.Marks.Value[i];
            Assert.True(Math.Abs(a.D - b.D) <= tol && Math.Abs(a.X - b.X) <= tol && Math.Abs(a.Y - b.Y) <= tol && Math.Abs(a.R - b.R) <= tol && Math.Abs(a.A - b.A) <= tol,
                $"mark {i}: web {a}, here {b}");
        }
    }

    // The edits as the web's edit.js does them: the anchor changed, then its two segments relaid.
    static VectorStroke EditAnchor(VectorStroke st, int i, Func<Anchor, Anchor> change)
    {
        st = VectorMarks.Materialize(st);
        var next = st with { Anchors = st.Anchors.SetItem(i, change(st.Anchors[i])) };
        var touched = new HashSet<int>(new[] { i - 1, i }.Where(j => j >= 0 && j < st.Segments));
        return VectorMarks.Relay(next, touched, st);
    }

    [Fact]
    public void Engine_2_data_file_reads_and_writes_back_byte_for_byte()
    {
        Assert.Equal(["rec", "moved", "thin", "grid", "gridMoved"], Layer.Select(s => s.Id));
        Assert.All(Layer.Where(s => s.Id != "grid"), s => Assert.Equal(VectorStroke.Engine2, s.Engine));
        Assert.Null(Get("grid").Marks);
        Assert.Equal(LayerJson, VectorData.ToJson(Layer));
        Assert.Equal(Layer, VectorData.FromJson(VectorData.ToJson(Layer)));
    }

    [Fact]
    public void Recorded_marks_draw_the_web_picture_to_one_level_in_255()
    {
        int w = Fx.GetProperty("width").GetInt32(), h = Fx.GetProperty("height").GetInt32();
        var want = Convert.FromBase64String(Fx.GetProperty("alpha8").GetString()!);
        var alpha = new float[w * h];
        foreach (var s in Layer) VectorDrawing.Render(s, alpha, w, h);
        int worst = 0;
        for (int i = 0; i < want.Length; i++) worst = Math.Max(worst, Math.Abs((int)JsMath.Round(alpha[i] * 255) - want[i]));
        Assert.True(worst <= 1, $"largest difference {worst} levels");
    }

    [Fact]
    public void Recording_gives_the_web_addresses_and_marks()
    {
        var rec = Get("rec");
        var bare = rec with { Engine = VectorStroke.Engine1, Marks = null, Anchors = [.. rec.Anchors.Select(a => a with { D = 0 })] };
        var mine = VectorMarks.Record(bare, PathOf());
        for (int i = 0; i < rec.Anchors.Length; i++) Assert.Equal(rec.Anchors[i].D, mine.Anchors[i].D, 9);
        SameMarks(rec, mine);
    }

    [Fact]
    public void Moving_an_anchor_relays_only_its_two_segments_as_the_web_does()
    {
        var e = Fx.GetProperty("edits").GetProperty("moved");
        int i = e.GetProperty("anchor").GetInt32(); double dx = e.GetProperty("dx").GetDouble(), dy = e.GetProperty("dy").GetDouble();
        var rec = Get("rec");
        var mine = EditAnchor(rec, i, a => a with { X = a.X + dx, Y = a.Y + dy });
        SameMarks(Get("moved"), mine);
        double lo = rec.Anchors[i - 1].D, hi = rec.Anchors[i + 1].D;
        foreach (var m in rec.Marks!.Value.Where(m => m.D < lo || m.D >= hi)) Assert.Contains(m, mine.Marks!.Value);
    }

    [Fact]
    public void Line_width_at_an_anchor_scales_the_marks_as_the_web_does()
    {
        var e = Fx.GetProperty("edits").GetProperty("thin");
        int i = e.GetProperty("anchor").GetInt32(); double p = e.GetProperty("p").GetDouble();
        SameMarks(Get("thin"), EditAnchor(Get("rec"), i, a => a with { P = p }));
    }

    [Fact]
    public void An_engine_1_stroke_is_materialized_with_its_own_dabs_then_relaid_as_the_web_does()
    {
        var grid = Get("grid");
        var m = VectorMarks.Materialize(grid);
        Assert.Equal(VectorDrawing.Dabs(grid).Select(d => (d.X, d.Y, d.R)), m.Marks!.Value.Select(q => (q.X, q.Y, q.R)));
        var e = Fx.GetProperty("edits").GetProperty("gridMoved");
        int i = e.GetProperty("anchor").GetInt32(); double dx = e.GetProperty("dx").GetDouble(), dy = e.GetProperty("dy").GetDouble();
        SameMarks(Get("gridMoved"), EditAnchor(grid, i, a => a with { X = a.X + dx, Y = a.Y + dy }));
    }

    [Fact]
    public void Damaged_engine_2_data_is_a_format_error_and_a_later_engine_is_not_drawn()
    {
        var rec = Get("rec");
        var swapped = rec with { Marks = [rec.Marks!.Value[1], rec.Marks.Value[0], .. rec.Marks.Value.Skip(2)] };
        Assert.Throws<FormatException>(() => VectorData.FromJson(VectorData.ToJson([swapped])));
        var nan = rec with { Marks = [rec.Marks!.Value[0] with { X = double.NaN }] };
        Assert.Throws<FormatException>(() => VectorData.FromJson(VectorData.ToJson([nan]).Replace("NaN", "1e300")));
        Assert.Throws<NotSupportedException>(() => VectorDrawing.Dabs(rec with { Engine = VectorStroke.LatestEngine + 1 }));
    }

    [Fact]
    public void Cutting_marks_by_address_keeps_each_piece_its_own_marks()
    {
        var rec = Get("rec");
        double mid = rec.Anchors[2].D;
        var left = rec.MarksBetween(rec.Anchors[0].D, mid); var right = rec.MarksBetween(mid, rec.Anchors[^1].D, end: true);
        Assert.Equal(rec.Marks!.Value.Length, left.Count + right.Count);
        Assert.Equal(rec.Marks.Value, [.. left, .. right]);
        double s = rec.SAtDab(mid);
        Assert.Equal(2, s, 9);
        Assert.Equal(mid, rec.DabDistanceAt(s), 9);
    }
}
