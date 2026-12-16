using System.Text;
using Pen.Document;
using Pen.Document.Layers;
using Pen.Document.Pixels;
using Pen.Document.Vectors;
using Pen.OpenRaster.Container;
using Pen.OpenRaster.Format;
using Pen.OpenRaster.Layers;

namespace Pen.OpenRaster.Tests;

/// <summary>Vector layers in the file (stage 5A with page 15): pw:type="vector" and its pw:data file.</summary>
public class VectorLayerChecks
{
    static readonly ContentCodecs Codecs = new ContentCodecs().Add(new VectorLayerCodec());
    const int W = 64, H = 48;

    static (LayerDocument Doc, VectorLayer Layer) Doc()
    {
        var d = new LayerDocument(W, H, new Rgb8(255, 255, 255));
        var pic = new TiledPixels(W, H); pic.Fill(new PixelRect(8, 8, 30, 4), 0, 0, 0, 255);
        var v = new VectorLayer("Lines")
        {
            Strokes = [VectorStroke.Polyline("a", [(8, 10, 0.5), (38, 10, 1)], size: 4), VectorStroke.Polyline("b", [(5, 40, 1), (60, 5, 0.25)], size: 6) with { Scatter = 1.5, Seed = 99 }],
            Picture = pic, Opacity = 0.8,
        };
        d.Root.Children.Add(d.NewRaster("Paint"));
        d.Root.Children.Add(v);
        return (d, v);
    }

    static string Stack(byte[] ora) => Encoding.UTF8.GetString(Zip.Read(ora).Single(e => e.Name == "stack.xml").Data);

    [Fact]
    public void A_vector_layer_saves_its_strokes_and_picture_and_opens_as_strokes()
    {
        var (d, v) = Doc();
        var bytes = OraWriter.Write(d, new OraWriteOptions { Codecs = Codecs });
        var xml = Stack(bytes);
        Assert.Contains("pw:type=\"vector\"", xml);
        Assert.Matches("pw:data=\"data/vector-\\d+\\.json\"", xml);
        Assert.Contains("pw:src-crc=", xml);
        var data = Zip.Read(bytes).Single(e => e.Name.StartsWith("data/vector-", StringComparison.Ordinal)).Data;
        Assert.Equal(VectorData.ToJson(v.Strokes), Encoding.UTF8.GetString(data));

        var r = OraReader.Read(bytes, new OraReadOptions { Codecs = Codecs });
        Assert.Empty(r.Warnings);
        var back = Assert.IsType<VectorLayer>(r.Document.Root.Children[1]);
        Assert.Equal("Lines", back.Name);
        Assert.Equal(0.8, back.Opacity);
        Assert.Equal(v.Strokes, back.Strokes);
        Assert.True(back.Picture!.SamePixels(v.Picture!));
        Assert.Empty(back.UnknownAttributes);

        // Saved again: the same bytes, and pw:data written once.
        var again = OraWriter.Write(r.Document, new OraWriteOptions { Codecs = Codecs });
        Assert.Equal(bytes, again);
        Assert.Single(System.Text.RegularExpressions.Regex.Matches(Stack(again), "pw:data="));
    }

    [Fact]
    public void Without_the_codec_a_vector_layer_is_kept_whole_and_written_back_unchanged()
    {
        var (d, _) = Doc();
        var bytes = OraWriter.Write(d, new OraWriteOptions { Codecs = Codecs });
        var r = OraReader.Read(bytes);
        var f = Assert.IsType<ForeignLayer>(r.Document.Root.Children[1]);
        Assert.True(f.Locked);
        var reopened = OraReader.Read(OraWriter.Write(r.Document), new OraReadOptions { Codecs = Codecs });
        Assert.Equal(((VectorLayer)d.Root.Children[1]).Strokes, Assert.IsType<VectorLayer>(reopened.Document.Root.Children[1]).Strokes);
    }

    [Fact]
    public void Engine_2_strokes_with_recorded_marks_save_and_open_as_they_were()
    {
        var (d, v) = Doc();
        var path = Enumerable.Range(0, 80).Select(i => (X: 10.0 + i, Y: 20 + 5 * Math.Sin(i / 9.0), P: 0.4 + i / 200.0)).ToList();
        var fitted = VectorStroke.Polyline("rec", [(path[0].X, path[0].Y, path[0].P), (path[40].X, path[40].Y, path[40].P), (path[^1].X, path[^1].Y, path[^1].P)]) with { Scatter = 1.5 };
        v.Strokes = v.Strokes.Add(VectorMarks.Record(fitted, path));
        var r = OraReader.Read(OraWriter.Write(d, new OraWriteOptions { Codecs = Codecs }), new OraReadOptions { Codecs = Codecs });
        var back = Assert.IsType<VectorLayer>(r.Document.Root.Children[1]);
        Assert.Equal(v.Strokes, back.Strokes);
        Assert.Equal(VectorStroke.Engine2, back.Strokes[^1].Engine);
        Assert.NotEmpty(back.Strokes[^1].Marks!.Value);
    }

    [Theory]
    [InlineData("{\"format\":2,\"strokes\":[]}")]
    [InlineData(null)]   // a stroke from a later engine
    public void Data_from_a_later_version_opens_as_a_locked_layer_and_its_bytes_are_kept(string? json)
    {
        var (d, v) = Doc();
        if (json == null) v.Strokes = v.Strokes.SetItem(0, v.Strokes[0] with { Engine = VectorStroke.LatestEngine + 1 });
        var bytes = OraWriter.Write(d, new OraWriteOptions { Codecs = Codecs });
        if (json != null)
        {
            var entries = Zip.Read(bytes);
            bytes = Zip.Write(entries.Select(e => new ZipEntry(e.Name, e.Name.StartsWith("data/vector-", StringComparison.Ordinal) ? Encoding.UTF8.GetBytes(json) : e.Data, e.Store)));
        }
        var dataBefore = Zip.Read(bytes).Single(e => e.Name.StartsWith("data/vector-", StringComparison.Ordinal)).Data;

        var r = OraReader.Read(bytes, new OraReadOptions { Codecs = Codecs });
        var f = Assert.IsType<ForeignLayer>(r.Document.Root.Children[1]);
        Assert.True(f.Locked);
        Assert.Contains(r.Warnings, w => w.Contains("cannot edit", StringComparison.Ordinal));
        var saved = OraWriter.Write(r.Document, new OraWriteOptions { Codecs = Codecs });
        Assert.Equal(dataBefore, Zip.Read(saved).Single(e => e.Name.StartsWith("data/vector-", StringComparison.Ordinal)).Data);
    }

    [Fact]
    public void Damaged_vector_data_is_a_damaged_file()
    {
        var (d, _) = Doc();
        var bytes = OraWriter.Write(d, new OraWriteOptions { Codecs = Codecs });
        bytes = Zip.Write(Zip.Read(bytes).Select(e => new ZipEntry(e.Name, e.Name.StartsWith("data/vector-", StringComparison.Ordinal) ? Encoding.UTF8.GetBytes("{oops") : e.Data, e.Store)));
        var ex = Assert.Throws<OraFormatException>(() => OraReader.Read(bytes, new OraReadOptions { Codecs = Codecs }));
        Assert.Contains("Lines", ex.Message);
    }

    [Fact]
    public void OR9_with_the_codec_a_vector_picture_painted_on_elsewhere_opens_as_strokes_plus_the_other_apps_picture()
    {
        var r = OraReader.Read(File.ReadAllBytes(TestDocs.Fixture("edited-vector.ora")), new OraReadOptions { Codecs = Codecs });
        var k = r.Document.Root.Children;
        Assert.IsType<VectorLayer>(k[0]);
        var other = Assert.IsType<RasterLayer>(k[1]);
        Assert.Equal("Lines (edited elsewhere)", other.Name);
        Assert.False(other.Visible);
        Assert.Contains(r.Warnings, w => w.Contains("another app", StringComparison.Ordinal));
    }
}
