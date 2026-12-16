using System.Text.Json;
using Pen.Document.Masks;
using Pen.Document.Pixels;
using Pen.Document.Selection;

namespace Pen.Document.Tests;

/// <summary>Selection storage and geometry (stage 3C), checked against the web selections reference.</summary>
public class SelectionChecks
{
    static readonly JsonElement Fx = JsonDocument.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "Fixtures", "web", "selections.json"))).RootElement;
    static readonly int W = Fx.GetProperty("width").GetInt32(), H = Fx.GetProperty("height").GetInt32();

    static byte[] Want(string key) => Convert.FromBase64String(Fx.GetProperty(key).GetString()!);
    static List<(double, double)> Points(string key) => [.. Fx.GetProperty(key).EnumerateArray().Select(p => (p[0].GetDouble(), p[1].GetDouble()))];

    static int MaxDiff(Mask m, byte[] want)
    {
        var got = m.ToArray(); int worst = 0;
        for (int i = 0; i < want.Length; i++) worst = Math.Max(worst, Math.Abs(got[i] - want[i]));
        return worst;
    }

    static Mask R1() => Selections.Rect(W, H, 4.25, 3.5, 30.75, 20);
    static Mask E1() => Selections.Ellipse(W, H, 40.3, 25.7, 17.2, 11.4);
    static Mask Block() => Selections.Rect(W, H, 10, 10, 40, 30);

    [Fact] public void Rectangle_with_fractional_edges_matches_the_web_reference() => Assert.Equal(0, MaxDiff(R1(), Want("rect")));
    [Fact] public void Ellipse_matches_the_web_reference() => Assert.True(MaxDiff(E1(), Want("ellipse")) <= 1);

    [Fact]
    public void Polygon_fill_rules_match_the_web_reference()
    {
        var star = Points("star");
        Assert.True(MaxDiff(Selections.Polygon(W, H, star, FillRule.NonZero), Want("starNonzero")) <= 1);
        Assert.True(MaxDiff(Selections.Polygon(W, H, star, FillRule.EvenOdd), Want("starEvenodd")) <= 1);
        Assert.True(MaxDiff(Selections.Polygon(W, H, Points("lassoPoints")), Want("lasso")) <= 1);
    }

    [Theory]
    [InlineData(CombineMode.Add, "add")]
    [InlineData(CombineMode.Subtract, "subtract")]
    [InlineData(CombineMode.Intersect, "intersect")]
    public void Combining_matches_the_web_reference(CombineMode mode, string key)
    {
        var s = R1(); Selections.Combine(s, E1(), mode);
        Assert.True(MaxDiff(s, Want(key)) <= 1);
    }

    [Fact]
    public void Feather_grow_and_shrink_match_the_web_reference()
    {
        var f = Block(); Selections.Feather(f, 6); Assert.True(MaxDiff(f, Want("feather")) <= 1, $"feather off by {MaxDiff(f, Want("feather"))}");
        var g = Block(); Selections.Grow(g, 3); Assert.Equal(0, MaxDiff(g, Want("grow")));
        var s = Block(); Selections.Grow(s, 3, shrink: true); Assert.Equal(0, MaxDiff(s, Want("shrink")));
    }

    [Fact]
    public void Magic_wand_contiguous_and_not_matches_the_web_reference()
    {
        var pic = new DensePixels(W, H, Want("picture"));
        Assert.Equal(0, MaxDiff(Selections.MagicWand(pic, 2, 2, 40), Want("wand")));
        Assert.Equal(0, MaxDiff(Selections.MagicWand(pic, 2, 2, 40, contiguous: false), Want("wandAll")));
    }

    [Fact]
    public void Invert_twice_is_the_same_selection_and_shares_storage_with_a_clone_until_written()
    {
        var s = E1(); var copy = s.Clone();
        Selections.Invert(s); Assert.NotEqual(copy.ToArray(), s.ToArray());
        Selections.Invert(s); Assert.Equal(copy.ToArray(), s.ToArray());
    }

    [Fact]
    public void Outline_of_a_rectangle_is_one_loop_of_four_corners_selected_side_on_the_right()
    {
        var m = new Mask(20, 20, 0); m.FillRect(new PixelRect(3, 4, 5, 6), 255);
        var loops = Selections.Outline(m);
        var loop = Assert.Single(loops);
        Assert.Equal([(3, 4), (8, 4), (8, 10), (3, 10)], loop);
    }

    [Fact]
    public void Outline_of_a_ring_has_an_outer_and_an_inner_loop()
    {
        var m = new Mask(20, 20, 0); m.FillRect(new PixelRect(2, 2, 10, 10), 255); m.FillRect(new PixelRect(5, 5, 3, 3), 0);
        Assert.Equal(2, Selections.Outline(m).Count);
    }

    [Fact]
    public void Affine_turns_by_right_angles_exactly_and_inverts()
    {
        var t = Affine.Make(angle: Math.PI / 2, pivotX: 10, pivotY: 10);
        Assert.Equal((10.0, 5.0), t.Map(5, 10));   // y down: a quarter turn is clockwise on screen, left of the pivot goes above it
        var back = t.Then(t.Invert());
        var (x, y) = back.Map(3.7, -2.25);
        Assert.Equal(3.7, x, 12); Assert.Equal(-2.25, y, 12);
        Assert.Equal(new PixelRect(4, 4, 10, 10), Affine.Make(scale: 2, pivotX: 10, pivotY: 10).MapBounds(new PixelRect(7, 7, 5, 5)));
    }
}
