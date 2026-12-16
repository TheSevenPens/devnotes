// A process for the WF5 crash test: it starts an autosave instance, writes a first snapshot of
// a document, paints, and starts the second snapshot, whose write it holds half-written for
// ever. The test kills it there, for real, and checks what the next start recovers.
//
//   Pen.OpenRaster.CrashHelper <autosave root> <instance id>
using Pen.Document.Layers;
using Pen.Document.Pixels;
using Pen.OpenRaster.Format;
using Pen.OpenRaster.Storage;

var (root, id) = (args[0], args[1]);
using var instance = AutosaveInstance.Start(root, id);
var doc = new LayerDocument(32, 24, Rgb8.White);
var layer = doc.NewRaster("Ink");
doc.Root.Children.Add(layer);
layer.Surface.Fill(new Pen.Document.PixelRect(2, 2, 10, 10), 0, 0, 255, 255);

var holding = new TaskCompletionSource();
instance.Store.BeforePut = async key =>
{
    if (key != $"snap/{Doc.Id}/2") return;
    // Half of the second snapshot is on the disk when the process dies.
    await File.WriteAllBytesAsync(Path.Combine(instance.Folder, $"~{Doc.Id}-2.ora.tmp"), new byte[1000]);
    Console.WriteLine("HOLDING");
    Console.Out.Flush();
    await Task.Delay(Timeout.Infinite);
};
var autosaver = new Autosaver(instance.Store);
var d = new Doc(doc);
autosaver.Changed(d, 0);
await autosaver.TickAsync([d], 5000);
Console.WriteLine("FIRST");
layer.Surface.Fill(new Pen.Document.PixelRect(0, 0, 32, 24), 255, 0, 0, 255);
autosaver.Changed(d, 6000);
await autosaver.TickAsync([d], 20000);
Console.WriteLine("NOT HELD");

sealed class Doc(LayerDocument doc) : IAutosaveDocument
{
    public const string Id = "doc1";
    public string AutosaveId => Id;
    public AutosaveInfo AutosaveInfo => new("Crash test", null);
    public Task<byte[]> EncodeSnapshotAsync() { var s = doc.Snapshot(); return Task.Run(() => OraWriter.Write(s)); }
}
