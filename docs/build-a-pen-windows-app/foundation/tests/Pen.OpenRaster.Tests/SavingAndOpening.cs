using Pen.Document;
using Pen.Document.Documents;
using Pen.Document.History;
using Pen.Document.Layers;
using Pen.Document.Pixels;
using Pen.OpenRaster.Format;
using Pen.OpenRaster.Storage;

namespace Pen.OpenRaster.Tests;

/// <summary>Stage 4B's combined tests that need no screen: saving while painting, only what changed, autosave not being saving, recovery.</summary>
public sealed class SavingAndOpening : IDisposable
{
    readonly string _dir = Directory.CreateTempSubdirectory("pen-save-").FullName;
    public void Dispose() { try { Directory.Delete(_dir, true); } catch (IOException) { } }

    /// <summary>A renderer that waits until the test lets it go: a slow save, on purpose.</summary>
    sealed class HeldRenderer : IPictureRenderer
    {
        public readonly ManualResetEventSlim Started = new(), Release = new();
        public byte[] RenderDocument(LayerDocument doc) { Started.Set(); Release.Wait(TimeSpan.FromSeconds(30)); return ReferencePictureRenderer.Instance.RenderDocument(doc); }
        public float[] GroupAlpha(LayerDocument doc, GroupLayer g) => ReferencePictureRenderer.Instance.GroupAlpha(doc, g);
    }

    static void Stroke(OpenDocument d, int x, int y)
    {
        var layer = (RasterLayer)d.ActiveLayer!; var s = (TiledPixels)layer.Pixels;
        var before = s.Clone();
        s.Fill(new PixelRect(x, y, 4, 4), 0, 0, 0, 255);
        d.History.Push(PixelsCommand.Capture("Stroke", s, before));
    }

    [Fact]
    public async Task A_stroke_drawn_during_a_slow_save_is_not_in_the_file_and_the_document_stays_unsaved()
    {
        var ws = new Workspace(); var held = new HeldRenderer();
        var files = new DocumentFiles(ws) { Renderer = held };
        var doc = ws.NewDocument(64, 48, "Portrait").Doc!;
        Stroke(doc, 2, 2);
        var path = Path.Combine(_dir, "Portrait.ora");
        var save = files.SaveAsync(doc, path);
        Assert.True(held.Started.Wait(TimeSpan.FromSeconds(30)));
        Stroke(doc, 40, 40);                                   // painting goes on meanwhile
        held.Release.Set();
        await save;
        Assert.True(doc.Dirty);
        var saved = (RasterLayer)OraReader.Read(path).Document.Root.Children[0];
        Assert.Equal(255, saved.Pixels.GetPixel(3, 3).A);
        Assert.Equal(0, saved.Pixels.GetPixel(41, 41).A);
        doc.History.Undo();
        Assert.False(doc.Dirty);                               // back at the step where the save began
        Assert.Equal("Portrait", doc.Name);
    }

    [Fact]
    public async Task Saving_after_painting_one_layer_of_ten_encodes_one_layer()
    {
        var ws = new Workspace(); var files = new DocumentFiles(ws);
        var doc = ws.NewDocument(200, 150).Doc!;
        for (int i = 2; i <= 10; i++) { var l = doc.Content.NewRaster($"Layer {i}"); doc.Content.Root.Children.Add(l); l.Surface.Fill(new PixelRect(i * 10, i * 5, 30, 30), 9, 9, 9, 255); }
        var path = Path.Combine(_dir, "Ten.ora");
        await files.SaveAsync(doc, path);
        Stroke(doc, 100, 100);
        var stats = new OraWriteStats();
        OraWriter.Write(doc.Content.Snapshot(), new OraWriteOptions { Cache = (OraWriteCache)doc.SaveCache!, Stats = stats });
        Assert.Equal(1, stats.Encoded);
    }

    [Fact]
    public async Task SV4_autosave_is_not_saving_and_a_save_removes_the_snapshot()
    {
        var ws = new Workspace(); var store = new MemoryAutosaveStore(); var auto = new Autosaver(store);
        var files = new DocumentFiles(ws, auto);
        var doc = ws.NewDocument(10, 10).Doc!;
        Stroke(doc, 0, 0);
        auto.Changed(files.ForAutosave(doc), 0); await auto.TickAsync([files.ForAutosave(doc)], 4000);
        Assert.True(doc.Dirty);
        var badPath = Path.Combine(_dir, "no-such-folder", "x.ora");
        await Assert.ThrowsAsync<SaveFailedException>(() => files.SaveAsync(doc, badPath));
        Assert.True(doc.Dirty);
        Assert.NotEmpty(await store.KeysAsync());
        await files.SaveAsync(doc, Path.Combine(_dir, "x.ora"));
        Assert.False(doc.Dirty);
        Assert.Empty(await store.KeysAsync());
    }

    [Fact]
    public async Task Recovered_documents_open_unsaved_with_their_old_name_and_path()
    {
        var ws = new Workspace(); var store = new MemoryAutosaveStore(); var auto = new Autosaver(store);
        var files = new DocumentFiles(ws, auto);
        var doc = ws.NewDocument(30, 20, "Sketch").Doc!;
        await files.SaveAsync(doc, Path.Combine(_dir, "Sketch.ora"));
        Stroke(doc, 5, 5);
        auto.Changed(files.ForAutosave(doc), 0); await auto.TickAsync([files.ForAutosave(doc)], 4000);

        var ws2 = new Workspace(); var files2 = new DocumentFiles(ws2);
        var (back, _) = Assert.Single(files2.OpenRecovered(await Autosaver.RecoverAsync(store)));
        Assert.True(back.Dirty);
        Assert.Equal("Sketch", back.Name);
        Assert.Equal(Path.Combine(_dir, "Sketch.ora"), back.FilePath);
        Assert.Equal(255, ((RasterLayer)back.Content.Root.Children[0]).Pixels.GetPixel(6, 6).A);
    }

    [Fact]
    public async Task Open_brings_an_open_file_forward_and_save_checks_for_changes_elsewhere()
    {
        var ws = new Workspace(); var files = new DocumentFiles(ws);
        var doc = ws.NewDocument(30, 20, "A").Doc!;
        var path = Path.Combine(_dir, "A.ora");
        await files.SaveAsync(doc, path);
        var (_, again, _) = await files.OpenAsync(path);
        Assert.Same(doc, again);
        Assert.Single(ws.Documents);

        var ws2 = new Workspace(); var files2 = new DocumentFiles(ws2);
        var (c, opened, warnings) = await files2.OpenAsync(path);
        Assert.True(c.Ok); Assert.False(opened!.Dirty); Assert.Empty(warnings);
        await File.WriteAllBytesAsync(path, OraWriter.Write(new LayerDocument(5, 5)));   // another program saves over it
        File.SetLastWriteTimeUtc(path, DateTime.UtcNow.AddMinutes(1));
        Stroke(opened, 1, 1);
        await Assert.ThrowsAsync<FileChangedElsewhereException>(() => files2.SaveAsync(opened));
        Assert.True(opened.Dirty);
        await files2.SaveAsync(opened, replaceChangedFile: true);
        Assert.False(opened.Dirty);
        Assert.Equal(30, OraReader.Read(path).Document.Width);
    }
}
