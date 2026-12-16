using Pen.Document;
using Pen.Document.Compositing;
using Pen.Document.Documents;
using Pen.Document.History;
using Pen.Document.Layers;
using Pen.Document.Pixels;

namespace Pen.Document.Tests;

public class LayersAndHistory
{
    sealed class Log(List<int> log, int v) : IUndoable
    {
        public string Label => $"step {v}";
        public void Do() => log.Add(v);
        public void Undo() => log.RemoveAt(log.Count - 1);
    }

    [Fact]
    public void The_tree_keeps_parents_and_refuses_cycles_and_double_parents()
    {
        var d = new LayerDocument(10, 10);
        var a = d.NewRaster("A"); var g = new GroupLayer("G", [a]);
        d.Root.Children.Add(g);
        Assert.Same(g, a.Parent);
        Assert.Throws<InvalidOperationException>(() => d.Root.Children.Add(a));
        Assert.Throws<InvalidOperationException>(() => g.Children.Add(g));
        var inner = new GroupLayer("Inner"); g.Children.Add(inner);
        Assert.Throws<InvalidOperationException>(() => inner.Children.Add(g.Parent == d.Root ? (LayerNode)d.Root : g));
        g.Children.Remove(a);
        Assert.Null(a.Parent);
        Assert.Equal(["G", "Inner"], d.Walk().Select(n => n.Name));
    }

    sealed class Dots : ContentLayer      // a new kind of layer, as a distance-field or vector layer would be
    {
        public Dots(string name) : base(name) { }
        public override string TypeName => "dots";
        public long Version;
        public override long ContentVersion => Version;
        public override LayerNode Snapshot() => CopyContentTo(new Dots(Name) { Version = Version });
    }

    [Fact]
    public void A_new_kind_of_layer_composites_and_clips_through_the_contract()
    {
        var d = new LayerDocument(4, 1, null);
        var pic = new TiledPixels(4, 1); pic.Fill(new PixelRect(0, 0, 2, 1), 0, 0, 255, 255);
        var dots = new Dots("Dots") { Picture = pic };
        var red = d.NewRaster("Red"); red.Surface.Fill(d.Bounds, 255, 0, 0, 255); red.Clip = true;
        d.Root.Children.Add(dots); d.Root.Children.Add(red);
        var px = ReferenceCompositor.RenderBytes(d);
        Assert.Equal([255, 0, 0, 255], px[..4]);              // red, clipped to where the dots are
        Assert.Equal([0, 0, 0, 0], px[8..12]);
        var snap = (Dots)d.Snapshot().Root.Children[0];
        Assert.Equal(dots.Id, snap.Id);
        Assert.NotSame(dots.Picture, snap.Picture);
    }

    [Fact]
    public void DC1_unsaved_follows_the_history_by_step_not_depth()
    {
        var h = new UndoHistory(); var log = new List<int>();
        bool fresh = h.Dirty;
        for (int i = 0; i < 3; i++) h.Run(new Log(log, i));
        h.MarkSaved();
        bool a = h.Dirty; h.Run(new Log(log, 3)); bool b = h.Dirty;
        h.Undo(); bool c = h.Dirty; h.Undo(); bool e = h.Dirty;
        h.Run(new Log(log, 9));
        var after = new List<bool> { h.Dirty }; h.Undo(); after.Add(h.Dirty); h.Undo(); h.Redo(); h.Redo(); after.Add(h.Dirty);
        Assert.False(fresh); Assert.False(a); Assert.True(b); Assert.False(c); Assert.True(e);
        Assert.All(after, Assert.True);
    }

    [Fact]
    public void DC2_painting_while_a_save_is_written()
    {
        var h = new UndoHistory(); var log = new List<int>();
        h.Run(new Log(log, 1)); h.Run(new Log(log, 2));
        var t = h.BeginSave();
        h.Run(new Log(log, 3)); h.Run(new Log(log, 4));
        h.FinishSave(t);
        Assert.True(h.Dirty);
        h.Undo(); h.Undo();
        Assert.False(h.Dirty);
    }

    [Fact]
    public void Transactions_are_one_step_and_cancel_undoes_them()
    {
        var h = new UndoHistory(); var log = new List<int>();
        using (var t = h.Begin("Fill"))
        {
            t.Run(new Log(log, 1)); t.Run(new Log(log, 2));
            using (var inner = h.Begin("Inner")) { inner.Run(new Log(log, 3)); inner.Commit(); }
            t.Commit();
        }
        Assert.Equal(1, h.Count);
        Assert.Equal("Fill", h.UndoLabel);
        h.Undo(); Assert.Empty(log);
        h.Redo(); Assert.Equal([1, 2, 3], log);
        using (var t = h.Begin("Transform")) { t.Run(new Log(log, 7)); }      // disposed without Commit: cancelled
        Assert.Equal([1, 2, 3], log);
        Assert.Equal(1, h.Count);
    }

    [Fact]
    public void The_budget_evicts_the_oldest_steps_and_the_saved_state_stays_right()
    {
        var h = new UndoHistory(maxSteps: 3); var log = new List<int>();
        for (int i = 0; i < 6; i++) h.Run(new Log(log, i));
        Assert.Equal(3, h.Count);
        Assert.True(h.Dirty);
        h.MarkSaved();
        while (h.Undo()) { }
        Assert.Equal([0, 1, 2], log);
        Assert.True(h.Dirty);
        h.Redo(); h.Redo(); h.Redo();
        Assert.False(h.Dirty);
    }

    [Fact]
    public void A_pixels_step_costs_only_the_tiles_it_changed()
    {
        var d = new LayerDocument(1000, 1000);
        var l = d.NewRaster("L"); d.Root.Children.Add(l);
        var s = (TiledPixels)l.Pixels;
        s.Fill(d.Bounds, 1, 2, 3, 255);
        var h = new UndoHistory();
        var before = s.Clone();
        s.Fill(new PixelRect(10, 10, 5, 5), 0, 0, 0, 255);            // a stroke inside one tile
        var step = PixelsCommand.Capture("Stroke", s, before);
        h.Push(step);
        Assert.Equal(2 * 64 * 64 * 4, step.MemoryBytes);
        Assert.Single(step.ChangedTiles);
        h.Undo(); Assert.Equal(255, s.GetPixel(12, 12).A); Assert.Equal(1, s.GetPixel(12, 12).R);
        h.Redo(); Assert.Equal(0, s.GetPixel(12, 12).R);
    }

    [Fact]
    public void Layer_commands_undo_exactly()
    {
        var d = new LayerDocument(8, 8); var h = new UndoHistory();
        var a = d.NewRaster("A"); var b = d.NewRaster("B"); var g = new GroupLayer("G");
        h.Run(LayerCommands.Insert(d.Root, 0, a)); h.Run(LayerCommands.Insert(d.Root, 1, b)); h.Run(LayerCommands.Insert(d.Root, 2, g));
        h.Run(LayerCommands.Move(a, g, 0));
        h.Run(LayerCommands.Set(b, "Opacity", l => l.Opacity, (l, v) => l.Opacity = v, 0.25));
        h.Run(LayerCommands.Remove(b));
        Assert.Equal(["G", "A"], d.Walk().Select(n => n.Name));
        h.Undo(); h.Undo(); Assert.Equal(1, b.Opacity);
        h.Undo(); Assert.Equal(["A", "B", "G"], d.Walk().Select(n => n.Name));
    }

    static Task<CloseAnswer> Answer(CloseAnswer a, ref int asked) { asked++; return Task.FromResult(a); }

    [Fact]
    public async Task DC3_to_DC6_documents_and_tabs()
    {
        // DC3: each document keeps its own view and history.
        var ws = new Workspace();
        var A = ws.NewDocument(200, 100).Doc!; var B = ws.NewDocument(50, 50).Doc!;
        var la = new List<int>(); var lb = new List<int>();
        A.View.Zoom = 2.5; A.View.Rotation = 15; A.View.Flip = true;
        ws.Activate(A); A.History.Run(new Log(la, 1)); A.History.Run(new Log(la, 2));
        ws.Activate(B); B.History.Run(new Log(lb, 1)); B.View.Zoom = 0.5; B.History.Undo(); B.History.Undo();
        ws.Activate(A);
        Assert.Equal([1, 2], la); Assert.Empty(lb); Assert.Equal(2.5, A.View.Zoom); Assert.True(A.View.Flip); Assert.Same(A, ws.Active);

        // Nothing switches during a stroke.
        A.InStroke = true; Assert.False(ws.Activate(B)); A.InStroke = false;

        // DC4: a file already open comes forward.
        var path = Path.Combine(Path.GetTempPath(), "a.ora");
        Task<(LayerDocument, string)> Load(string p) => Task.FromResult((new LayerDocument(10, 10), Path.GetFileName(p)));
        var r1 = await ws.OpenAsync(path, Load);
        ws.Activate(A);
        var r3 = await ws.OpenAsync(path.ToUpperInvariant() == path ? path : path, Load);
        Assert.True(r3.Already); Assert.Same(r1.Doc, ws.Active); Assert.Equal(3, ws.Documents.Count);

        // DC5: closing.
        var w2 = new Workspace();
        var a = w2.NewDocument(9, 9, "A").Doc!; var b = w2.NewDocument(9, 9, "B").Doc!; var c = w2.NewDocument(9, 9, "C").Doc!;
        w2.Activate(b); b.History.Run(new Log([], 1));
        int asked = 0;
        Assert.False(await w2.CloseAsync(b, _ => { asked++; return Task.FromResult(CloseAnswer.Cancel); }, _ => Task.FromResult(true)));
        Assert.False(await w2.CloseAsync(b, _ => { asked++; return Task.FromResult(CloseAnswer.Save); }, _ => Task.FromResult(false)));
        Assert.True(await w2.CloseAsync(b, _ => { asked++; return Task.FromResult(CloseAnswer.Discard); }, _ => Task.FromResult(true)));
        Assert.Same(c, w2.Active);
        await w2.CloseAsync(c, _ => Task.FromResult(CloseAnswer.Cancel), _ => Task.FromResult(true));
        Assert.Same(a, w2.Active);
        await w2.CloseAsync(a, _ => { asked++; return Task.FromResult(CloseAnswer.Cancel); }, _ => Task.FromResult(true));
        Assert.Equal(3, asked); Assert.Null(w2.Active); Assert.Empty(w2.Documents);

        // DC6: sizes and the memory budget.
        var w3 = new Workspace(512L << 20);
        Assert.All(new[] { (0.0, 100.0), (100.5, 100.0), (16385.0, 10.0), (-5.0, 5.0) }, s => Assert.False(w3.CheckSize(s.Item1, s.Item2).Ok));
        Assert.True(w3.NewDocument(4000, 4000).Check.Ok);
        var big = w3.CheckSize(8000, 8000);
        Assert.False(big.Ok); Assert.Contains("memory", big.Reason, StringComparison.OrdinalIgnoreCase);
    }
}
