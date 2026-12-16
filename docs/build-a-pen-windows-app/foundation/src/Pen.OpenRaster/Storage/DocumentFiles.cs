using System.Runtime.CompilerServices;
using Pen.Document.Documents;
using Pen.Document.Layers;
using Pen.OpenRaster.Format;

namespace Pen.OpenRaster.Storage;

/// <summary>
/// Save, Save as and Open for an open document, with the rules that make them safe:
/// saved means written (the document is marked saved, at the history position where the save
/// began, only when the file is closed successfully); painting never waits (the snapshot is
/// taken at once, encoding and writing run on the thread pool); one save at a time per
/// document; a file changed by someone else is not replaced without asking; only what changed
/// since the last save is encoded again; a saved document's autosave snapshot goes.
/// </summary>
public sealed class DocumentFiles(Workspace workspace, Autosaver? autosaver = null)
{
    static readonly ConditionalWeakTable<OpenDocument, SemaphoreSlim> s_locks = new();

    public IPictureRenderer Renderer { get; init; } = ReferencePictureRenderer.Instance;
    public ContentCodecs Codecs { get; init; } = ContentCodecs.None;
    public Workspace Workspace => workspace;

    static OraWriteCache CacheOf(OpenDocument d) => d.SaveCache as OraWriteCache ?? (OraWriteCache)(d.SaveCache = new OraWriteCache());

    /// <summary>Saves to the document's file, or to <paramref name="saveAsPath"/>. Throws <see cref="SaveFailedException"/>
    /// (the document stays unsaved) or <see cref="FileChangedElsewhereException"/> (ask; then call again with
    /// <paramref name="replaceChangedFile"/>). Must be called on the UI thread: the snapshot is taken before the first await.</summary>
    public async Task SaveAsync(OpenDocument doc, string? saveAsPath = null, bool replaceChangedFile = false,
        IProgress<double>? progress = null, CancellationToken cancel = default)
    {
        var path = saveAsPath ?? doc.FilePath ?? throw new InvalidOperationException("The document has no file yet: use Save as.");
        if (doc.Busy) throw new InvalidOperationException("Finish the stroke or transform before saving.");
        var gate = s_locks.GetValue(doc, _ => new SemaphoreSlim(1));
        // The state the file will hold: taken now, on the UI thread, before anything can change it.
        var ticket = doc.History.BeginSave();
        var snapshot = doc.Content.Snapshot();
        bool sameFile = saveAsPath == null || (doc.FilePath != null && string.Equals(Path.GetFullPath(saveAsPath), Path.GetFullPath(doc.FilePath), StringComparison.OrdinalIgnoreCase));
        var expected = sameFile ? doc.FileStamp as FileStamp? : null;
        bool check = sameFile && doc.FileStamp != null && !replaceChangedFile;

        await gate.WaitAsync(cancel);
        try
        {
            var cache = CacheOf(doc);
            AtomicFile.DeleteStaleTemps(Path.GetDirectoryName(Path.GetFullPath(path))!, Path.GetFileName(path));
            await AtomicFile.WriteAsync(path, (stream, c) => Task.Run(() =>
                OraWriter.Write(snapshot, stream, new OraWriteOptions { Cache = cache, Renderer = Renderer, Codecs = Codecs, Progress = progress, Cancel = c }), c),
                expected, check, cancel);
        }
        finally { gate.Release(); }

        doc.History.FinishSave(ticket);
        doc.FilePath = path;
        doc.FileStamp = FileStamp.Of(path);
        if (saveAsPath != null) doc.Name = Path.GetFileNameWithoutExtension(path);
        if (autosaver != null && doc is { Dirty: false }) await autosaver.ForgetAsync(new AutosaveAdapter(doc, this));
    }

    /// <summary>Opens a file, or brings it forward when it is already open. Warnings are for the artist; a damaged file throws <see cref="OraFormatException"/>.</summary>
    public async Task<(Check Check, OpenDocument? Doc, IReadOnlyList<string> Warnings)> OpenAsync(string path, CancellationToken cancel = default)
    {
        if (workspace.FindByPath(path) is { } open)
            return (workspace.Activate(open) ? Check.Yes : new Check(false, "Finish the stroke or transform first."), open, []);
        var cache = new OraWriteCache();
        var stamp = FileStamp.Of(path);
        var bytes = await File.ReadAllBytesAsync(path, cancel);
        var r = await Task.Run(() => OraReader.Read(bytes, new OraReadOptions { Codecs = Codecs, Cache = cache }), cancel);
        var (c, doc) = workspace.Add(r.Document, Path.GetFileNameWithoutExtension(path), path);
        if (doc != null) { doc.SaveCache = cache; doc.FileStamp = stamp; }
        return (c, doc, r.Warnings);
    }

    /// <summary>Opens recovered snapshots: unsaved, under their old names and paths, so Save writes back where they came from.</summary>
    public List<(OpenDocument Doc, IReadOnlyList<string> Warnings)> OpenRecovered(IEnumerable<RecoveredDocument> found)
    {
        var out_ = new List<(OpenDocument, IReadOnlyList<string>)>();
        foreach (var f in found)
        {
            var r = OraReader.Read(f.Bytes, new OraReadOptions { Codecs = Codecs });
            var (_, doc) = workspace.Add(r.Document, string.IsNullOrEmpty(f.Name) ? "Recovered" : f.Name, f.FilePath, saved: false);
            if (doc != null) { doc.FileStamp = f.FilePath != null ? FileStamp.Of(f.FilePath) : null; out_.Add((doc, r.Warnings)); }
        }
        return out_;
    }

    /// <summary>The document as autosave sees it.</summary>
    public IAutosaveDocument ForAutosave(OpenDocument doc) => new AutosaveAdapter(doc, this);

    sealed class AutosaveAdapter(OpenDocument doc, DocumentFiles files) : IAutosaveDocument
    {
        public string AutosaveId => doc.AutosaveId;
        public AutosaveInfo AutosaveInfo => new(doc.Name, doc.FilePath);
        public Task<byte[]> EncodeSnapshotAsync()
        {
            var snap = doc.Content.Snapshot();
            return Task.Run(() => OraWriter.Write(snap, new OraWriteOptions { Renderer = files.Renderer, Codecs = files.Codecs }));
        }
    }
}
