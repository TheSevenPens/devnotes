using System.Diagnostics;
using System.Text;
using Pen.Document;
using Pen.Document.Layers;
using Pen.Document.Pixels;
using Pen.OpenRaster.Format;
using Pen.OpenRaster.Storage;
using static Pen.OpenRaster.Tests.TestDocs;

namespace Pen.OpenRaster.Tests;

/// <summary>SV2–SV5 (autosave, as the web reference checks it) and WF1–WF5 (the Windows page's file checks).</summary>
public sealed class StorageChecks : IDisposable
{
    readonly string _dir = Directory.CreateTempSubdirectory("pen-storage-").FullName;
    public void Dispose() { try { Directory.Delete(_dir, true); } catch (IOException) { } }

    sealed class TextDoc(string id) : IAutosaveDocument
    {
        public string Content = "A";
        public string AutosaveId => id;
        public AutosaveInfo AutosaveInfo => new("Doc " + id, null);
        public Task<byte[]> EncodeSnapshotAsync() => Task.FromResult(Encoding.UTF8.GetBytes(Content));
    }

    sealed class OraDoc(string id, LayerDocument doc) : IAutosaveDocument
    {
        public string AutosaveId => id;
        public AutosaveInfo AutosaveInfo => new("Painting", @"C:\art\painting.ora");
        public Task<byte[]> EncodeSnapshotAsync() { var s = doc.Snapshot(); return Task.Run(() => OraWriter.Write(s)); }
    }

    [Fact]
    public async Task SV2_autosave_waits_for_a_pause_and_still_writes_every_minute()
    {
        var store = new MemoryAutosaveStore(); var d = new TextDoc("1"); var a = new Autosaver(store);
        var log = new List<int>();
        a.Changed(d, 0); log.Add((await a.TickAsync([d], 1000)).Count);
        a.StrokeStart(); log.Add((await a.TickAsync([d], 5000)).Count);
        a.StrokeEnd(); log.Add((await a.TickAsync([d], 5000)).Count);
        log.Add((await a.TickAsync([d], 9000)).Count);
        int wrote = 0;
        for (long t = 10000; t <= 75000; t += 500) { a.Changed(d, t); wrote += (await a.TickAsync([d], t)).Count; }
        Assert.Equal([0, 0, 1, 0], log);
        Assert.Equal(1, wrote);
    }

    [Fact]
    public async Task SV3_a_snapshot_failing_halfway_leaves_the_previous_one_whole()
    {
        var store = new MemoryAutosaveStore(); var doc = Everything(24, 18); var d = new OraDoc("7", doc);
        var a = new Autosaver(store);
        a.Changed(d, 0); await a.TickAsync([d], 5000);
        var first = Picture(doc);
        ((RasterLayer)doc.Root.Children[^1]).Surface.Fill(doc.Bounds, 255, 255, 255, 255);
        a.Changed(d, 6000); store.Fail(0); await a.TickAsync([d], 20000);
        var found = await Autosaver.RecoverAsync(store);
        Assert.Single(found);
        Assert.Equal(first, Picture(OraReader.Read(found[0].Bytes).Document));
        Assert.Equal(2, (await store.KeysAsync()).Count);
    }

    [Fact]
    public async Task SV5_save_races_made_to_happen_every_time()
    {
        // An edit made while a snapshot is held open is written at the next pause.
        {
            var store = new MemoryAutosaveStore(); var gate = new TaskCompletionSource(); bool hold = true;
            store.BeforePut = async k => { if (hold && k.StartsWith("snap/")) { hold = false; await gate.Task; } };
            var d = new TextDoc("1"); var a = new Autosaver(store);
            a.Changed(d, 0); var p = a.TickAsync([d], 5000);
            d.Content = "B"; a.Changed(d, 5100); gate.SetResult(); await p;
            var later = await a.TickAsync([d], 20000);
            var rec = await Autosaver.RecoverAsync(store);
            Assert.Single(later);
            Assert.Equal("B", Encoding.UTF8.GetString(Assert.Single(rec).Bytes));
            Assert.Equal(2, (await store.KeysAsync()).Count);
        }
        // A document saved while its snapshot is held open leaves nothing to recover.
        {
            var store = new MemoryAutosaveStore(); var gate = new TaskCompletionSource(); bool hold = true;
            store.BeforePut = async k => { if (hold && k.StartsWith("snap/")) { hold = false; await gate.Task; } };
            var d = new TextDoc("2"); var a = new Autosaver(store);
            a.Changed(d, 0); var p = a.TickAsync([d], 5000);
            var f = a.ForgetAsync(d); gate.SetResult(); await p; await f;
            Assert.Empty(await Autosaver.RecoverAsync(store));
            Assert.Empty(await store.KeysAsync());
        }
    }

    [Fact]
    public async Task WF1_a_save_failing_halfway_leaves_the_old_file()
    {
        var target = Path.Combine(_dir, "Portrait.ora");
        var old = OraWriter.Write(Everything(24, 18));
        await File.WriteAllBytesAsync(target, old);
        var e = await Assert.ThrowsAsync<SaveFailedException>(() => AtomicFile.WriteAsync(target, async (s, c) =>
        {
            await s.WriteAsync(new byte[old.Length / 2], c);
            throw new IOException("the test's stream fails");
        }));
        Assert.Contains("Portrait.ora", e.Message);
        Assert.Equal(old, await File.ReadAllBytesAsync(target));
        Assert.False(File.Exists(AtomicFile.TempPathFor(target)));
    }

    [Fact]
    public async Task WF1_a_save_replaces_the_file_and_stale_temps_are_cleaned()
    {
        var target = Path.Combine(_dir, "Portrait.ora");
        await File.WriteAllBytesAsync(AtomicFile.TempPathFor(target), [1, 2, 3]);       // left by a crash
        Assert.Equal(1, AtomicFile.DeleteStaleTemps(_dir));
        var bytes = OraWriter.Write(Everything(24, 18));
        AtomicFile.Write(target, bytes);
        AtomicFile.Write(target, bytes);
        Assert.Equal(bytes, await File.ReadAllBytesAsync(target));
        Assert.Single(Directory.GetFiles(_dir));
    }

    [Fact]
    public async Task WF2_a_read_only_file_is_refused_with_a_message()
    {
        var target = Path.Combine(_dir, "Locked.ora");
        await File.WriteAllBytesAsync(target, [1]);
        File.SetAttributes(target, FileAttributes.ReadOnly);
        try
        {
            if (OperatingSystem.IsWindows())
            {
                var e = Assert.Throws<SaveFailedException>(() => AtomicFile.Write(target, [2]));
                Assert.Contains("read-only", e.Message);
                Assert.Equal([1], await File.ReadAllBytesAsync(target));
            }
            // Elsewhere a rename replaces a read-only file (the folder's permissions decide); the message is still right.
            Assert.Contains("read-only", AtomicFile.Describe(new UnauthorizedAccessException(), "Locked.ora", target));
        }
        finally { File.SetAttributes(target, FileAttributes.Normal); }
    }

    [Fact]
    public async Task WF2_a_file_open_in_another_program_is_refused_with_a_message()
    {
        var target = Path.Combine(_dir, "Busy.ora");
        await File.WriteAllBytesAsync(target, [1]);
        using (new FileStream(target, FileMode.Open, FileAccess.ReadWrite, FileShare.None))
        {
            if (OperatingSystem.IsWindows())
            {
                var e = Assert.Throws<SaveFailedException>(() => AtomicFile.Write(target, [2]));
                Assert.Contains("open in another program", e.Message);
            }
            Assert.Contains("open in another program", AtomicFile.Describe(new IOException("x", unchecked((int)0x80070020)), "Busy.ora", target));
        }
    }

    [Fact]
    public async Task A_file_changed_elsewhere_is_not_replaced_without_asking()
    {
        var target = Path.Combine(_dir, "Shared.ora");
        AtomicFile.Write(target, [1]);
        var stamp = FileStamp.Of(target);
        await File.WriteAllBytesAsync(target, [1, 2, 3, 4]);            // someone else saves it
        await Assert.ThrowsAsync<FileChangedElsewhereException>(() =>
            AtomicFile.WriteAsync(target, (s, c) => s.WriteAsync(new byte[] { 9 }, c).AsTask(), stamp, checkExpected: true));
        Assert.Equal([1, 2, 3, 4], await File.ReadAllBytesAsync(target));
    }

    [Fact]
    public async Task WF4_instances_hold_their_locks_and_a_gone_ones_snapshots_are_offered()
    {
        var root = Path.Combine(_dir, "Autosave");
        var a = AutosaveInstance.Start(root, "a");
        using var b = AutosaveInstance.Start(root, "b");
        var doc = new TextDoc("d1");
        var auto = new Autosaver(a.Store);
        auto.Changed(doc, 0); await auto.TickAsync([doc], 5000);
        Assert.Empty(b.FindOrphans());                  // a is running: its snapshots are not offered
        a.Dispose();                                    // a ends (a crash closes the lock the same way)
        var orphan = Assert.Single(b.FindOrphans());
        Assert.Equal("a", orphan.Id);
        var rec = Assert.Single(await Autosaver.RecoverAsync(orphan.Store));
        Assert.Equal("Doc d1", rec.Name);
        AutosaveInstance.DeleteOrphan(root, "a");
        Assert.Empty(b.FindOrphans());
    }

    [Fact]
    public async Task WF5_killed_in_the_middle_of_a_snapshot_the_previous_one_is_recovered_whole()
    {
        var root = Path.Combine(_dir, "Autosave");
        var helper = Path.Combine(AppContext.BaseDirectory, "Pen.OpenRaster.CrashHelper.dll");
        var psi = new ProcessStartInfo("dotnet", [helper, root, "crashed"]) { RedirectStandardOutput = true, UseShellExecute = false };
        using var p = Process.Start(psi)!;
        string? line;
        var cts = new CancellationTokenSource(TimeSpan.FromSeconds(60));
        do line = await p.StandardOutput.ReadLineAsync(cts.Token); while (line != null && line != "HOLDING");
        Assert.Equal("HOLDING", line);
        p.Kill(entireProcessTree: true);
        await p.WaitForExitAsync();

        using var next = AutosaveInstance.Start(root);
        var orphan = Assert.Single(next.FindOrphans());
        var rec = Assert.Single(await Autosaver.RecoverAsync(orphan.Store));
        Assert.EndsWith("/1", rec.SnapshotKey);
        var doc = OraReader.Read(rec.Bytes).Document;              // whole: it opens
        var ink = (RasterLayer)doc.Root.Children[0];
        Assert.Equal((0, 0, 255, 255), ((int, int, int, int))ink.Pixels.GetPixel(3, 3));
        Assert.Equal(0, ink.Pixels.GetPixel(20, 20).A);           // not the half-written second snapshot's red
    }
}
