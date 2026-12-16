using System.Collections.Immutable;
using System.Text.Json;
using Pen.Document.Vectors;

namespace Pen.Document.Tests;

/// <summary>Vector stroke records, their data file and drawing (5A) and the spatial index (5B).</summary>
public class VectorChecks
{
    static readonly JsonElement Fx = JsonDocument.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "Fixtures", "web", "engine1.json"))).RootElement;
    static readonly string LayerJson = Fx.GetProperty("layer").GetString()!;

    [Fact]
    public void Data_file_from_the_web_reference_reads_and_writes_back_byte_for_byte()
    {
        var strokes = VectorData.FromJson(LayerJson);
        Assert.Equal(["arc", "light", "oval", "dot", "thick.1"], strokes.Select(s => s.Id));   // "thick" was cut by the eraser
        Assert.NotNull(strokes[^1].ClipEnd);
        Assert.Equal(LayerJson, VectorData.ToJson(strokes));
        Assert.Equal(strokes, VectorData.FromJson(VectorData.ToJson(strokes)));
    }

    [Fact]
    public void VS12_engine_1_file_draws_the_same_picture_to_one_level_in_255()
    {
        int w = Fx.GetProperty("width").GetInt32(), h = Fx.GetProperty("height").GetInt32();
        var want = Convert.FromBase64String(Fx.GetProperty("alpha8").GetString()!);
        var alpha = new float[w * h];
        foreach (var s in VectorData.FromJson(LayerJson)) VectorDrawing.Render(s, alpha, w, h);
        int worst = 0;
        for (int i = 0; i < want.Length; i++) worst = Math.Max(worst, Math.Abs((int)JsMath.Round(alpha[i] * 255) - want[i]));
        Assert.True(worst <= 1, $"largest difference {worst} levels");
        Assert.Contains(want, v => v > 200);   // the fixture is not blank
    }

    [Fact]
    public void Measuring_again_gives_the_web_reference_dab_distances()
    {
        foreach (var s in VectorData.FromJson(LayerJson).Where(s => s.Anchors[0].D == 0 && s.ClipStart == null && s.ClipEnd == null))
        {
            var bare = s with { Anchors = [.. s.Anchors.Select(a => a with { D = 0 })], Loop = null, Period = null };
            var m = bare.Measure();
            for (int i = 0; i < s.Anchors.Length; i++) Assert.Equal(s.Anchors[i].D, m.Anchors[i].D, 9);
            Assert.Equal(s.Loop, m.Loop); Assert.Equal(s.Period, m.Period);
        }
    }

    [Fact]
    public void A_newer_data_format_is_refused_as_not_supported_and_junk_as_a_format_error()
    {
        Assert.Throws<NotSupportedException>(() => VectorData.FromJson("{\"format\":99,\"strokes\":[]}"));
        Assert.Throws<FormatException>(() => VectorData.FromJson("{\"format\":1,\"strokes\":[{\"id\":3}]}"));
        Assert.Throws<FormatException>(() => VectorData.FromJson("not json"));
    }

    [Fact]
    public void Polyline_lengths_positions_and_pressure()
    {
        var st = VectorStroke.Polyline("p", [(0, 0, 0.2), (30, 40, 1), (30, 100, 0.6)]);
        Assert.Equal(2, st.Segments);
        Assert.Equal(50, st.LengthTo(1), 6);
        Assert.Equal(110, st.TotalLength, 6);
        Assert.Equal(50, st.Anchors[1].D, 6);
        var mid = st.PointAt(0.5); Assert.Equal(15, mid.X, 9); Assert.Equal(20, mid.Y, 9);
        Assert.Equal(0.6, st.PressureAt(0.5), 12);
        var closed = VectorStroke.Polyline("sq", [(0, 0, 1), (10, 0, 1), (10, 10, 1), (0, 10, 1)], closed: true, size: 10);
        Assert.Equal(40, closed.TotalLength, 6);
        Assert.Equal(40, closed.Period);   // spacing 0.1 × size 10 = 1 px per dab
        Assert.Equal(closed.PointAt(0.25), closed.PointAt(4.25));   // positions wrap round a closed stroke
    }

    [Fact]
    public void Dabs_depend_only_on_seed_and_distance_so_drawing_part_of_a_stroke_draws_the_same_dabs()
    {
        var st = VectorStroke.Polyline("p", [(10, 10, 1), (60, 10, 0.5), (60, 60, 1)], size: 12) with { Scatter = 3 };
        var all = VectorDrawing.Dabs(st);
        var second = VectorDrawing.Dabs(st, 1, 2);
        Assert.NotEmpty(second);
        foreach (var d in second) Assert.Contains(all, a => a.K == d.K && a.X == d.X && a.Y == d.Y && a.R == d.R);
        Assert.Equal(all, VectorDrawing.Dabs(st));
    }

    [Fact]
    public void Index_finds_candidates_near_a_box_a_path_and_a_point_and_forgets_removed_strokes()
    {
        var a = VectorStroke.Polyline("a", [(10, 10, 1), (300, 10, 1)], size: 6);
        var b = VectorStroke.Polyline("b", [(10, 200, 1), (300, 200, 1), (300, 400, 1)], size: 6);
        var ix = StrokeIndex.Build([a, b], cellSize: 32);
        Assert.Equal(2, ix.Count);
        Assert.Equal(["a"], ix.Query(100, 0, 120, 20).Select(h => h.Stroke.Id).Distinct());
        Assert.Empty(ix.Query(100, 100, 120, 120));
        Assert.Equal([("b", 1)], ix.QueryPath([new(290, 300), new(310, 300)], 3).Select(h => (h.Stroke.Id, h.Segment)));

        var near = ix.Nearest(new Vec2(150, 14), 10);
        Assert.NotNull(near);
        Assert.Equal("a", near.Value.Stroke.Id);
        Assert.Equal(4, near.Value.Distance, 6);
        Assert.Equal(150, near.Value.Stroke.PointAt(near.Value.S).X, 3);
        Assert.Null(ix.Nearest(new Vec2(150, 100), 10));

        Assert.True(ix.Remove("a"));
        Assert.Empty(ix.Query(100, 0, 120, 20));
        Assert.False(ix.Remove("a"));
        ix.Add(b with { Anchors = [.. b.Anchors.Select(p => p with { X = p.X + 1000 })] });   // replacing a stroke re-indexes it
        Assert.Empty(ix.Query(0, 190, 400, 210));
        Assert.Single(ix.Strokes);
    }

    [Fact]
    public void Vector_layer_snapshot_keeps_its_strokes_and_an_edit_changes_the_version()
    {
        var layer = new VectorLayer("ink") { Strokes = [VectorStroke.Polyline("p", [(0, 0, 1), (5, 5, 1)])] };
        var v = layer.ContentVersion;
        var snap = (VectorLayer)layer.Snapshot();
        layer.Strokes = layer.Strokes.Add(VectorStroke.Polyline("q", [(1, 1, 1), (2, 9, 1)]));
        Assert.NotEqual(v, layer.ContentVersion);
        Assert.Single(snap.Strokes);
        Assert.Equal(v, snap.ContentVersion);
    }

    [Fact]
    public void Cubic_split_halves_add_up_to_the_whole_length()
    {
        var c = new Cubic(new(0, 0), new(10, 40), new(60, -20), new(80, 30));
        var (l, r) = c.Split(0.3);
        Assert.Equal(c.Length(), l.Length() + r.Length(), 6);
        Assert.Equal(0.3, c.AtLength(c.Length(0.3)), 6);
        Assert.Equal(c.Point(0.3).X, l.P3.X, 12); Assert.Equal(c.Point(0.3).Y, l.P3.Y, 12);
    }
}
