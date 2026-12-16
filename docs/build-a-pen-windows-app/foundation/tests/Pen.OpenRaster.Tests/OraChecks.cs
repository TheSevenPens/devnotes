using System.Text;
using Pen.Document;
using Pen.Document.Compositing;
using Pen.Document.Layers;
using Pen.Document.Masks;
using Pen.Document.Pixels;
using Pen.OpenRaster.Container;
using Pen.OpenRaster.Format;
using Pen.OpenRaster.Images;
using static Pen.OpenRaster.Tests.TestDocs;

namespace Pen.OpenRaster.Tests;

/// <summary>The guide's checks OR1–OR10 and SV1 (page 15 and 16), as the web reference's test.mjs runs them.</summary>
public class OraChecks
{
    static readonly LayerDocument Doc0 = Everything();
    static readonly byte[] File0 = OraWriter.Write(Doc0);

    static ZipEntry Entry(string name, string text, bool store = false) => new(name, Encoding.UTF8.GetBytes(text), store);

    [Fact]
    public void OR1_valid_container()
    {
        var entries = Zip.Read(File0);
        var names = entries.Select(e => e.Name).ToList();
        var xml = Text(entries.Single(e => e.Name == "stack.xml").Data);
        Assert.Equal("mimetype", names[0]);
        Assert.True(entries[0].Store);
        Assert.Equal("mimetype", Encoding.ASCII.GetString(File0, 30, 8));
        Assert.Equal("image/openraster", Encoding.ASCII.GetString(File0, 38, 16));
        Assert.Contains("stack.xml", names); Assert.Contains("mergedimage.png", names); Assert.Contains("Thumbnails/thumbnail.png", names);
        foreach (var n in names.Where(n => n.StartsWith("data/"))) Assert.Contains($"\"{n}\"", xml);
        Assert.DoesNotContain("thumbnail", xml);
        var big = Zip.Read(OraWriter.Write(Everything(600, 300)));
        var thumb = Png.Decode(big.Single(e => e.Name == "Thumbnails/thumbnail.png").Data);
        Assert.Equal((256, 128), (thumb.Width, thumb.Height));
    }

    [Fact]
    public void OR2_save_and_open_gives_back_the_same_document()
    {
        var r = OraReader.Read(File0);
        Assert.Equal(Shape(Doc0), Shape(r.Document));
        Assert.Equal(0, MaxDiff(Picture(Doc0), Picture(r.Document)));
        Assert.Empty(r.Warnings);
    }

    [Fact]
    public void OR3_fallbacks_show_other_apps_the_picture()
    {
        var d = Everything(48, 36, adjustments: false, groupExtras: false, inexact: false);
        var plain = OraReader.Read(OraWriter.Write(d), new OraReadOptions { Extensions = false }).Document;
        Assert.True(MaxDiff(Picture(d), Picture(plain)) <= 1);
        var merged = Png.Decode(Zip.Read(File0).Single(e => e.Name == "mergedimage.png").Data).Rgba;
        Assert.Equal(0, MaxDiff(merged, Alpha.ToStraight(Picture(Doc0))));
    }

    [Fact]
    public void OR4_other_apps_files()
    {
        var r = OraReader.Read(File.ReadAllBytes(Fixture("other-app.ora")));
        var k = r.Document.Root.Children;
        var (bottom, pass, top) = ((RasterLayer)k[0], (GroupLayer)k[1], (RasterLayer)k[2]);
        var mult = pass.Children[0];
        Assert.Equal(("Bottom", "Top"), (bottom.Name, top.Name));
        Assert.False(pass.Isolated); Assert.Equal(0.5, pass.Opacity);
        Assert.False(mult.Visible); Assert.Equal(BlendMode.Multiply, mult.Blend);
        Assert.Equal(255, bottom.Pixels.GetPixel(10, 3).A); Assert.Equal(0, bottom.Pixels.GetPixel(9, 3).A);
        Assert.Equal(255, top.Pixels.GetPixel(0, 8).A); Assert.Equal(BlendMode.Normal, top.Blend);
        Assert.Null(r.Document.Paper);
        Assert.Contains(r.Warnings, w => w.Contains("outside the canvas"));
        Assert.Contains(r.Warnings, w => w.Contains("dst-out"));
    }

    [Fact]
    public void OR5_a_newer_versions_layer_is_kept_byte_for_byte()
    {
        var file = File.ReadAllBytes(Fixture("newer-vector.ora"));
        var src = Zip.Read(file);
        var r = OraReader.Read(file);
        var vec = (ForeignLayer)r.Document.Root.Children[1];
        Assert.True(vec.Locked);
        vec.Name = "Lines 2";
        ((RasterLayer)r.Document.Root.Children[0]).Surface.SetPixel(0, 0, 0, 0, 0, 255);
        var again = Zip.Read(OraWriter.Write(r.Document));
        var x2 = Text(again.Single(e => e.Name == "stack.xml").Data);
        Assert.Equal(src.Single(e => e.Name == "data/vec.json").Data, again.Single(e => e.Name == "data/vec.json").Data);
        Assert.Equal(src.Single(e => e.Name == "data/vec.png").Data, again.Single(e => e.Name == "data/vec.png").Data);
        Assert.Contains("pw:type=\"vector\"", x2); Assert.Contains("pw:data=\"data/vec.json\"", x2);
        Assert.Contains("pw:smoothing=\"0.4\"", x2); Assert.Contains("name=\"Lines 2\"", x2);
        Assert.Contains(r.Warnings, w => w.Contains("newer")); Assert.Contains(r.Warnings, w => w.Contains("vector"));
    }

    [Fact]
    public void OR6_a_fallback_changed_by_another_app_wins()
    {
        var r = OraReader.Read(File.ReadAllBytes(Fixture("edited-masked.ora")));
        var back = (RasterLayer)r.Document.Root.Children[0];
        Assert.Null(back.Mask);
        var p = back.Pixels.GetPixel(0, 0);
        Assert.Equal((0, 255), ((int)p.R, (int)p.B));
        Assert.Contains(r.Warnings, w => w.Contains("another app"));
    }

    [Fact]
    public void OR7_saving_is_deterministic()
    {
        Assert.Equal(File0, OraWriter.Write(Doc0));
        Assert.Equal(File0, OraWriter.Write(OraReader.Read(File0).Document));
        Assert.Equal(File0, OraWriter.Write(Everything()));      // a new, equal document: the same bytes
    }

    [Fact]
    public void OR8_damaged_files_are_refused()
    {
        var cut = File0[..(File0.Length / 2)];
        var name = Encoding.UTF8.GetBytes("data/layer-1.png");
        int at = File0.AsSpan().IndexOf(name) + name.Length + 8;
        var flipped = (byte[])File0.Clone(); flipped[at] ^= 0xff;
        var missing = Zip.Write(Zip.Read(File0).Where(e => e.Name != "data/layer-1.png").Select(e => new ZipEntry(e.Name, e.Data, e.Store)));
        foreach (var f in new[] { cut, flipped, missing, Encoding.UTF8.GetBytes("hello") })
        {
            var e = Assert.Throws<OraFormatException>(() => OraReader.Read(f));
            Assert.True(e.Message.Length > 10, e.Message);
        }
    }

    [Fact]
    public void OR9_a_newer_layer_painted_on_elsewhere_keeps_both()
    {
        var file = File.ReadAllBytes(Fixture("edited-vector.ora"));
        var r = OraReader.Read(file);
        Assert.Equal(2, r.Document.Root.Children.Count);
        var vec = Assert.IsType<ForeignLayer>(r.Document.Root.Children[0]);
        var pix = Assert.IsType<RasterLayer>(r.Document.Root.Children[1]);
        Assert.False(pix.Visible);
        Assert.Equal(200, pix.Pixels.GetPixel(0, 0).R);
        Assert.Contains(r.Warnings, w => w.Contains("another app"));
        var again = OraWriter.Write(r.Document);
        Assert.Equal(Zip.Read(file).Single(e => e.Name == "data/vec.json").Data, Zip.Read(again).Single(e => e.Name == "data/vec.json").Data);
        var second = OraReader.Read(again);
        Assert.DoesNotContain(second.Warnings, w => w.Contains("another app"));
        Assert.Equal(2, second.Document.Root.Children.Count);
        _ = vec;
    }

    [Fact]
    public void OR10_exact_alpha_round_trip()
    {
        // Every valid premultiplied pair: channel ≤ alpha.
        var pm = new List<byte>();
        for (int a = 0; a < 256; a++) for (int c = 0; c <= a; c++) pm.AddRange([(byte)c, (byte)c, (byte)c, (byte)a]);
        Assert.Equal(32896, pm.Count / 4);
        var arr = pm.ToArray();
        Assert.Equal(arr, Alpha.ToPremultiplied(Alpha.ToStraight(arr)));

        // Another app's straight picture: read, saved and read again gives the same pixels both times.
        var rnd = new Random(7); var st = new byte[64 * 64 * 4]; rnd.NextBytes(st);
        var xml = "<?xml version=\"1.0\"?><image w=\"64\" h=\"64\"><stack><layer name=\"P\" src=\"data/p.png\"/></stack></image>";
        var f = Zip.Write([Entry("mimetype", "image/openraster", true), Entry("stack.xml", xml), new ZipEntry("data/p.png", Png.Encode(st, 64, 64))]);
        var a1 = OraReader.Read(f).Document; var f2 = OraWriter.Write(a1); var a2 = OraReader.Read(f2).Document;
        Assert.Equal(((RasterLayer)a1.Root.Children[0]).Pixels.ReadAll(), ((RasterLayer)a2.Root.Children[0]).Pixels.ReadAll());
        Assert.Equal(f2, OraWriter.Write(a2));
    }

    [Fact]
    public void SV1_saving_again_encodes_only_what_changed()
    {
        var d = Everything(); var cache = new OraWriteCache();
        var s1 = new OraWriteStats(); var s2 = new OraWriteStats(); var s3 = new OraWriteStats();
        OraWriter.Write(d.Snapshot(), new OraWriteOptions { Cache = cache, Stats = s1 });
        var ink = (RasterLayer)d.Root.Children[^1];
        ink.Surface.SetPixel(0, 0, 0, 0, 0, 255);
        var f2 = OraWriter.Write(d.Snapshot(), new OraWriteOptions { Cache = cache, Stats = s2 });
        var flats = (RasterLayer)((GroupLayer)d.Root.Children[0]).Children[0];
        flats.Surface.SetPixel(6, 4, 0, 0, 0, 0);
        var f3 = OraWriter.Write(d.Snapshot(), new OraWriteOptions { Cache = cache, Stats = s3 });
        Assert.True(s1.Encoded > 20, $"first save {s1.Encoded}");
        Assert.Equal(1, s2.Encoded);
        Assert.Equal(3, s3.Encoded);           // Flats, and the two layers clipped to it
        Assert.Equal(f2, OraWriter.Write(OraReader.Read(f2).Document));
        Assert.Equal(Shape(d), Shape(OraReader.Read(f3).Document));
        Assert.Equal(f3, OraWriter.Write(d.Snapshot()));      // the cache never changes the bytes
    }

    [Fact]
    public void Snapshot_is_unchanged_by_later_painting()
    {
        var d = Everything();
        var snap = d.Snapshot();
        var before = OraWriter.Write(snap);
        ((RasterLayer)d.Root.Children[^1]).Surface.Fill(d.Bounds, 255, 0, 0, 255);
        ((GroupLayer)d.Root.Children[0]).Mask!.Clear(0);
        Assert.Equal(before, OraWriter.Write(snap));
    }
}
