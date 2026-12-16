using System.Text.Json.Nodes;
using Pen.Document.Pixels;
using Pen.OpenRaster.Container;
using Pen.OpenRaster.Format;
using Pen.OpenRaster.Images;
using static Pen.OpenRaster.Tests.TestDocs;

namespace Pen.OpenRaster.Tests;

/// <summary>
/// The web documents reference and this library read and write the same files (WF3). The
/// fixtures are written by the web reference (tools/web-fixtures/make-fixtures.mjs).
/// </summary>
public class WebCompatibility
{
    public static TheoryData<string> Listed => ["everything", "plain-features", "other-app", "newer-vector", "edited-vector", "edited-masked"];

    [Theory, MemberData(nameof(Listed))]
    public void A_web_file_reads_as_the_web_reference_reads_it(string name)
    {
        var json = JsonNode.Parse(File.ReadAllText(Fixture(name + ".json")))!;
        var r = OraReader.Read(File.ReadAllBytes(Fixture(name + ".ora")));
        Assert.Equal(ShapeFromFixture(json), Shape(r.Document));
        Assert.Equal(json["warnings"]!.AsArray().Select(w => (string)w!), r.Warnings);
        Assert.Equal(Convert.FromBase64String((string)json["picture"]!), Picture(r.Document));
    }

    public static TheoryData<string> All => ["everything", "plain-features", "wide", "other-app", "newer-vector", "edited-vector", "edited-masked"];

    [Theory, MemberData(nameof(All))]
    public void Saving_a_web_file_writes_what_the_web_reference_writes(string name)
    {
        var r = OraReader.Read(File.ReadAllBytes(Fixture(name + ".ora")), new OraReadOptions { Cache = new OraWriteCache() });
        var mine = Zip.Read(OraWriter.Write(r.Document));
        var web = Zip.Read(File.ReadAllBytes(Fixture(name + ".resaved.ora")));
        Assert.Equal(web.Select(e => e.Name), mine.Select(e => e.Name));
        for (int i = 0; i < web.Count; i++)
        {
            if (web[i].Name.EndsWith(".png") && !web[i].Data.AsSpan().SequenceEqual(mine[i].Data))
                Assert.Equal(Png.Decode(web[i].Data).Rgba, Png.Decode(mine[i].Data).Rgba);       // the same picture, compressed differently
            else
                Assert.Equal(Text(web[i].Data), Text(mine[i].Data));
        }
    }

    [Theory, InlineData("everything"), InlineData("plain-features"), InlineData("wide")]
    public void A_web_file_opened_and_saved_unchanged_keeps_its_bytes(string name)
    {
        var file = File.ReadAllBytes(Fixture(name + ".ora"));
        var cache = new OraWriteCache();
        var r = OraReader.Read(file, new OraReadOptions { Cache = cache });
        Assert.Equal(file, OraWriter.Write(r.Document, new OraWriteOptions { Cache = cache }));
    }

    [Fact]
    public void The_same_document_built_here_writes_the_web_references_stack_xml_and_pictures()
    {
        var mine = Zip.Read(OraWriter.Write(Everything()));
        var web = Zip.Read(File.ReadAllBytes(Fixture("everything.ora")));
        Assert.Equal(web.Select(e => e.Name), mine.Select(e => e.Name));
        Assert.Equal(Text(web.Single(e => e.Name == "stack.xml").Data), Text(mine.Single(e => e.Name == "stack.xml").Data));
        for (int i = 0; i < web.Count; i++)
            if (web[i].Name.EndsWith(".png")) Assert.Equal(Png.Decode(web[i].Data).Rgba, Png.Decode(mine[i].Data).Rgba);
    }
}
