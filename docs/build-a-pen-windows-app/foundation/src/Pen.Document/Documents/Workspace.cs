using Pen.Document.History;
using Pen.Document.Layers;
using Pen.Document.Masks;

namespace Pen.Document.Documents;

/// <summary>A document's view: kept per document, so switching tabs shows it exactly as it was left. Not in the history.</summary>
public sealed class ViewState
{
    public double Zoom { get; set; } = 1;
    public double PanX { get; set; }
    public double PanY { get; set; }
    /// <summary>Degrees.</summary>
    public double Rotation { get; set; }
    public bool Flip { get; set; }
}

/// <summary>
/// One open document (one tab). What belongs to it: its layers, view, history, selection, file
/// and unsaved state. What belongs to the app (tools, brush, colors, panels, shortcuts) does
/// not live here, so switching keeps the brush in the artist's hand.
/// </summary>
public sealed class OpenDocument
{
    internal OpenDocument(long id, string name, LayerDocument content, string? filePath)
    {
        Id = id; Name = name; Content = content; FilePath = filePath;
    }

    public long Id { get; }
    /// <summary>Stable text id for autosave and recovery.</summary>
    public string AutosaveId => $"doc{Id}-{Created:yyyyMMddHHmmssfff}";
    public DateTime Created { get; } = DateTime.UtcNow;
    public string Name { get; set; }
    public LayerDocument Content { get; }
    public UndoHistory History { get; } = new();
    public ViewState View { get; } = new();
    /// <summary>The selection, or null for none (everything). Same storage as masks: <see cref="Masks.Mask"/>.</summary>
    public Mask? Selection { get; set; }
    /// <summary>The file this document is saved to: the Windows form of a browser's file handle. Null until first saved.</summary>
    public string? FilePath { get; set; }
    /// <summary>What the file looked like when opened or last saved (length and time), to notice it changed elsewhere. Set by the app.</summary>
    public object? FileStamp { get; set; }
    /// <summary>Kept between saves by the file library (its write cache), so only what changed is encoded again.</summary>
    public object? SaveCache { get; set; }
    /// <summary>The layer painting goes to.</summary>
    public LayerNode? ActiveLayer { get; set; }

    /// <summary>A stroke is being painted. Nothing switches documents, saves a snapshot or undoes meanwhile.</summary>
    public bool InStroke { get; set; }
    /// <summary>A transform is floating, not yet applied.</summary>
    public bool TransformPending { get; set; }
    public bool Busy => InStroke || TransformPending;

    public bool Dirty => History.Dirty;
    /// <summary>The title a tab shows: the name, with • when unsaved.</summary>
    public string Title => Dirty ? Name + " •" : Name;

    /// <summary>Memory this document holds: its layers, its history, and its cached picture.</summary>
    public long MemoryBytes => Content.MemoryBytes + History.MemoryBytes + PictureBytes;
    internal long PictureBytes => (long)Content.Width * Content.Height * 4;
}

/// <summary>The answer to closing a document with unsaved changes.</summary>
public enum CloseAnswer { Save, Discard, Cancel }

/// <summary>Whether something fits, and why not.</summary>
public readonly record struct Check(bool Ok, string? Reason = null)
{
    public static readonly Check Yes = new(true);
}

/// <summary>
/// The open documents, in tab order, one in front, sharing one memory budget. A port of the web
/// reference's documents.js: new tabs open to the right of the front one; closing the front tab
/// brings forward the one to its right, else its left; a file already open is brought forward,
/// not opened twice; nothing switches during a stroke or an unapplied transform.
/// </summary>
public sealed class Workspace(long budgetBytes = 2L << 30)
{
    readonly List<OpenDocument> _docs = [];
    long _nextId = 1;

    public IReadOnlyList<OpenDocument> Documents => _docs;
    public OpenDocument? Active { get; private set; }
    public long BudgetBytes { get; set; } = budgetBytes;
    public long MemoryBytes => _docs.Sum(d => d.MemoryBytes);
    public event Action? Changed;

    /// <summary>Can a new document of this size be made? Two layers' worth (its first layer and its cached picture) must fit in what is left.</summary>
    public Check CheckSize(double width, double height)
    {
        if (width != Math.Floor(width) || height != Math.Floor(height)) return new(false, "Width and height are whole numbers of pixels.");
        if (width < 1 || height < 1) return new(false, "Width and height must be at least 1 pixel.");
        if (width > LayerDocument.MaxSide || height > LayerDocument.MaxSide) return new(false, $"Width and height can be at most {LayerDocument.MaxSide} pixels.");
        long need = 2L * (long)width * (long)height * 4, left = BudgetBytes - MemoryBytes;
        if (need > left)
            return new(false, $"Not enough memory: this needs {Math.Ceiling(need / (double)(1 << 20))} MB and {Math.Max(0, Math.Floor(left / (double)(1 << 20)))} MB is left. Close a document first.");
        return Check.Yes;
    }

    /// <summary>A new document with one empty layer, in front.</summary>
    public (Check Check, OpenDocument? Doc) NewDocument(int width, int height, string? name = null, Rgb8? paper = null)
    {
        var c = CheckSize(width, height);
        if (!c.Ok) return (c, null);
        var content = new LayerDocument(width, height, paper ?? Rgb8.White);
        var layer = content.NewRaster("Layer 1");
        content.Root.Children.Add(layer);
        long id = _nextId++;
        var doc = new OpenDocument(id, name ?? $"Untitled {id}", content, null) { ActiveLayer = layer };
        Insert(doc);
        return (c, doc);
    }

    /// <summary>Adds a document read from a file (or recovered), in front. Refused, leaving nothing half-made, when it does not fit.</summary>
    public (Check Check, OpenDocument? Doc) Add(LayerDocument content, string name, string? filePath, bool saved = true)
    {
        long extra = content.MemoryBytes + 2L * content.Width * content.Height * 4;
        if (extra > BudgetBytes - MemoryBytes)
            return (new(false, $"Not enough memory to open {name}: it needs {Math.Ceiling(extra / (double)(1 << 20))} MB. Close a document first."), null);
        var doc = new OpenDocument(_nextId++, name, content, filePath)
        {
            ActiveLayer = content.Walk().LastOrDefault(n => n is RasterLayer { Locked: false }),
        };
        if (!saved) doc.History.MarkUnsaved();
        Insert(doc);
        return (Check.Yes, doc);
    }

    /// <summary>The open document saved to this file, if any (paths compared as Windows does, ignoring case).</summary>
    public OpenDocument? FindByPath(string path)
    {
        var full = Path.GetFullPath(path);
        return _docs.FirstOrDefault(d => d.FilePath != null && string.Equals(Path.GetFullPath(d.FilePath), full, StringComparison.OrdinalIgnoreCase));
    }

    /// <summary>Opens a file through <paramref name="load"/>, or brings it forward when it is already open.</summary>
    public async Task<(Check Check, OpenDocument? Doc, bool Already)> OpenAsync(string path, Func<string, Task<(LayerDocument Content, string Name)>> load)
    {
        if (FindByPath(path) is { } open) { if (!Activate(open)) return (new(false, "Finish the stroke or transform first."), null, false); return (Check.Yes, open, true); }
        var (content, name) = await load(path);
        var (c, d) = Add(content, name, path);
        return (c, d, false);
    }

    void Insert(OpenDocument doc)
    {
        int at = Active != null ? _docs.IndexOf(Active) + 1 : _docs.Count;
        _docs.Insert(at, doc);
        Active = doc;
        Changed?.Invoke();
    }

    /// <summary>Brings a document forward. Refused (false) during a stroke or an unapplied transform in the front one.</summary>
    public bool Activate(OpenDocument doc)
    {
        if (!_docs.Contains(doc)) return false;
        if (Active != null && Active != doc && Active.Busy) return false;
        Active = doc;
        Changed?.Invoke();
        return true;
    }

    /// <summary>Closes a document. <paramref name="ask"/> is called only when it has unsaved changes; <paramref name="save"/>
    /// saves it and returns false when that failed, which closes nothing.</summary>
    public async Task<bool> CloseAsync(OpenDocument doc, Func<OpenDocument, Task<CloseAnswer>> ask, Func<OpenDocument, Task<bool>> save)
    {
        if (doc.Busy) return false;
        if (doc.Dirty)
        {
            var a = await ask(doc);
            if (a == CloseAnswer.Cancel) return false;
            if (a == CloseAnswer.Save && !await save(doc)) return false;
        }
        int i = _docs.IndexOf(doc);
        if (i < 0) return false;
        _docs.RemoveAt(i);
        doc.History.Clear();
        if (Active == doc) Active = i < _docs.Count ? _docs[i] : i > 0 ? _docs[i - 1] : null;
        Changed?.Invoke();
        return true;
    }
}
