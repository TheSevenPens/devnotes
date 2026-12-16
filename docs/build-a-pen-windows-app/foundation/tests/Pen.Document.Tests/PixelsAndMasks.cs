using Pen.Document;
using Pen.Document.Masks;
using Pen.Document.Pixels;

namespace Pen.Document.Tests;

public class PixelsAndMasks
{
    // The second Windows run crashed clipping a dab to the last partial tile; these sizes and edges are the foundation's checks.
    public static TheoryData<int, int> Sizes => new() { { 1, 1 }, { 63, 63 }, { 64, 64 }, { 65, 65 }, { 301, 205 }, { 1001, 777 }, { 4000, 3000 } };

    [Theory, MemberData(nameof(Sizes))]
    public void Writes_at_every_edge_and_corner_and_beyond_land_where_they_should(int w, int h)
    {
        var s = new TiledPixels(w, h);
        var row = Enumerable.Range(0, 40 * 4).Select(i => (byte)(i % 4 == 3 ? 255 : 77)).ToArray();
        foreach (var (x, y) in new[] { (-20, 0), (w - 20, h - 1), (w - 1, 0), (0, h - 1), (-100, -1), (w + 5, 0), (w / 2, h / 2), (w - 1, h) })
            s.WriteRow(x, y, row);
        for (int y = 0; y < h; y += Math.Max(1, h / 17))
            for (int x = 0; x < w; x += Math.Max(1, w / 23))
            {
                bool painted = (y == 0 && x < 20) || (y == h - 1 && x >= w - 20) || (y == 0 && x >= w - 1) || (y == h - 1 && x < 40)
                    || (y == h / 2 && x >= w / 2 && x < w / 2 + 40);
                Assert.Equal(painted ? 255 : 0, s.GetPixel(x, y).A);
            }
        // A dab centred outside the page in the last partial tile (the 4000 × 3000 crash: 32 px at (4023, 1500)).
        var dab = new byte[32 * 4]; Array.Fill(dab, (byte)200);
        for (int dy = -16; dy < 16; dy++) s.WriteRow(w + 23 - 16, h / 2 + dy, dab);
        var b = s.PaintedBounds();
        Assert.True(b.Right <= w && b.Bottom <= h);
        var read = new byte[(w + 50) * 4];
        s.ReadRow(-25, h / 2, read);                           // reading past both edges is transparent, never a crash
        Assert.Equal(0, read[3]);
    }

    [Fact]
    public void Snapshots_are_copy_on_write()
    {
        var s = new TiledPixels(300, 200);
        s.Fill(new PixelRect(0, 0, 300, 200), 10, 20, 30, 255);
        var snap = s.Clone();
        Assert.Equal(s.Version, snap.Version);
        Assert.Equal(0, s.BytesNotSharedWith(snap));
        s.SetPixel(5, 5, 0, 0, 0, 0);
        Assert.Equal(64 * 64 * 4, s.BytesNotSharedWith(snap));        // one tile copied
        Assert.NotEqual(s.Version, snap.Version);
        Assert.Equal(255, snap.GetPixel(5, 5).A);
        s.CopyFrom(snap);
        Assert.Equal(255, s.GetPixel(5, 5).A);
        Assert.True(s.SamePixels(snap));
    }

    [Fact]
    public void Transparent_writes_allocate_nothing_and_bounds_are_tight()
    {
        var s = new TiledPixels(1000, 1000);
        s.WriteRow(0, 0, new byte[4000]);
        Assert.Equal(0, s.AllocatedTiles);
        Assert.True(s.PaintedBounds().IsEmpty);
        s.SetPixel(700, 900, 1, 1, 1, 1);
        s.SetPixel(130, 64, 1, 1, 1, 1);
        Assert.Equal(PixelRect.FromEdges(130, 64, 701, 901), s.PaintedBounds());
    }

    [Fact]
    public void Masks_are_sparse_with_a_fill_and_copy_on_write()
    {
        var m = new Mask(130, 70, 255);
        Assert.Equal(0, m.MemoryBytes);
        Assert.True(m.IsUniform(255));
        m.FillRect(new PixelRect(60, 10, 10, 10), 0);
        Assert.Equal(0, m[65, 15]); Assert.Equal(255, m[59, 15]); Assert.Equal(0, m[-1, 0]);
        var c = m.Clone();
        m[65, 15] = 9;
        Assert.Equal(0, c[65, 15]);
        Assert.Equal(PixelRect.FromEdges(0, 0, 130, 70), m.NonZeroBounds());
        var sel = new Mask(130, 70, 0);
        Assert.True(sel.NonZeroBounds().IsEmpty);
        sel.FillRect(new PixelRect(100, 60, 50, 50), 255);
        Assert.Equal(PixelRect.FromEdges(100, 60, 130, 70), sel.NonZeroBounds());
        Assert.True(Mask.FromArray(130, 70, m.ToArray()).SameValues(m));
    }

    [Fact]
    public void Alpha_conversion_is_exact_for_all_32896_pairs()
    {
        int lost = 0;
        for (int a = 0; a < 256; a++)
            for (int c = 0; c <= a; c++)
            {
                var back = Alpha.ToPremultiplied(Alpha.ToStraight(new byte[] { (byte)c, (byte)c, (byte)c, (byte)a }));
                if (back[0] != c || back[3] != a) lost++;
            }
        Assert.Equal(0, lost);
    }

    [Theory]
    [InlineData(0.5, "0.5"), InlineData(1, "1"), InlineData(0.7, "0.7"), InlineData(-0.2, "-0.2"), InlineData(1e21, "1e+21"),
     InlineData(1e-7, "1e-7"), InlineData(123456789012, "123456789012"), InlineData(0.000001, "0.000001"), InlineData(1.5e-10, "1.5e-10"),
     InlineData(0.1 + 0.2, "0.30000000000000004"), InlineData(4023.5, "4023.5")]
    public void Numbers_format_as_JavaScript_does(double v, string js) => Assert.Equal(js, JsMath.Format(v));

    [Theory, InlineData(0.5, 1), InlineData(-0.5, -0), InlineData(2.5, 3), InlineData(-2.5, -2), InlineData(0.49999999999999994, 0)]
    public void Rounding_is_JavaScripts(double v, double r) => Assert.Equal(r, JsMath.Round(v));
}
