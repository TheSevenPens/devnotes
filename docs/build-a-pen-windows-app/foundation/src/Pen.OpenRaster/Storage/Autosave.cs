using System.Text;
using System.Text.Json;

namespace Pen.OpenRaster.Storage;

/// <summary>
/// Where autosave keeps its bytes: keys to whole values. Put must be atomic per key (a reader
/// sees the old value or the new one), which the folder store does with a temporary file and a
/// rename. Keys are "snap/&lt;doc&gt;/&lt;n&gt;" (snapshots) and "doc/&lt;doc&gt;" (pointers).
/// </summary>
public interface IAutosaveStore
{
    Task<byte[]?> GetAsync(string key);
    Task PutAsync(string key, byte[] value);
    Task DeleteAsync(string key);
    Task<IReadOnlyList<string>> KeysAsync();
}

/// <summary>A store in memory, for checks. <see cref="Fail"/> makes the nth put from now write half its bytes and throw.</summary>
public sealed class MemoryAutosaveStore : IAutosaveStore
{
    readonly SortedDictionary<string, byte[]> _map = new(StringComparer.Ordinal);
    int _failAt = -1;
    /// <summary>Lets a check hold a write open: called before each put; await whatever it returns.</summary>
    public Func<string, Task>? BeforePut { get; set; }
    public void Fail(int n = 0) => _failAt = n;
    public Task<byte[]?> GetAsync(string key) { lock (_map) return Task.FromResult(_map.GetValueOrDefault(key)); }
    public async Task PutAsync(string key, byte[] value)
    {
        if (BeforePut != null) await BeforePut(key);
        lock (_map)
        {
            if (_failAt == 0) { _failAt = -1; _map[key] = value[..(value.Length / 2)]; throw new IOException("write failed"); }
            if (_failAt > 0) _failAt--;
            _map[key] = value;
        }
    }
    public Task DeleteAsync(string key) { lock (_map) _map.Remove(key); return Task.CompletedTask; }
    public Task<IReadOnlyList<string>> KeysAsync() { lock (_map) return Task.FromResult<IReadOnlyList<string>>(_map.Keys.ToList()); }
}

/// <summary>
/// A store in a folder: "snap/7/3" is <c>7-3.ora</c>, "doc/7" is <c>7.json</c>. Every value is
/// written to a temporary file, flushed to the disk and moved over the old one, so a process
/// killed at any point leaves whole files.
/// </summary>
public sealed class FolderAutosaveStore : IAutosaveStore
{
    public FolderAutosaveStore(string folder) { Folder = folder; Directory.CreateDirectory(folder); }
    public string Folder { get; }

    /// <summary>Lets a check hold a write open (the WF5 crash test): called before each put.</summary>
    public Func<string, Task>? BeforePut { get; set; }

    string PathOf(string key)
    {
        var parts = key.Split('/');
        string file = parts switch
        {
            ["snap", var d, var n] => $"{d}-{n}.ora",
            ["doc", var d] => $"{d}.json",
            _ => throw new ArgumentException($"Not an autosave key: {key}"),
        };
        if (file.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0 || file.Contains("..")) throw new ArgumentException($"Not an autosave key: {key}");
        return Path.Combine(Folder, file);
    }

    static string? KeyOf(string file)
    {
        var n = Path.GetFileName(file);
        if (n.StartsWith('~')) return null;
        if (n.EndsWith(".json")) return "doc/" + n[..^5];
        if (n.EndsWith(".ora")) { int dash = n.LastIndexOf('-'); if (dash > 0) return $"snap/{n[..dash]}/{n[(dash + 1)..^4]}"; }
        return null;
    }

    public async Task<byte[]?> GetAsync(string key)
    {
        var p = PathOf(key);
        try { return await File.ReadAllBytesAsync(p); }
        catch (FileNotFoundException) { return null; }
    }

    public async Task PutAsync(string key, byte[] value)
    {
        if (BeforePut != null) await BeforePut(key);
        var p = PathOf(key);
        var tmp = Path.Combine(Folder, "~" + Path.GetFileName(p) + ".tmp");
        try
        {
            await using (var fs = new FileStream(tmp, FileMode.Create, FileAccess.Write, FileShare.None))
            {
                await fs.WriteAsync(value);
                fs.Flush(flushToDisk: true);
            }
            File.Move(tmp, p, overwrite: true);
        }
        catch { try { File.Delete(tmp); } catch (IOException) { } throw; }
    }

    public Task DeleteAsync(string key) { File.Delete(PathOf(key)); return Task.CompletedTask; }

    public Task<IReadOnlyList<string>> KeysAsync() =>
        Task.FromResult<IReadOnlyList<string>>(Directory.EnumerateFiles(Folder).Select(KeyOf).OfType<string>().Order(StringComparer.Ordinal).ToList());
}

/// <summary>What the pointer records about a document, besides which snapshot is its latest.</summary>
public sealed record AutosaveInfo(string Name, string? FilePath);

/// <summary>A document autosave can snapshot.</summary>
public interface IAutosaveDocument
{
    /// <summary>Stable for the document's life in this instance; letters, digits and '-' only.</summary>
    string AutosaveId { get; }
    AutosaveInfo AutosaveInfo { get; }
    /// <summary>The document's bytes as it is now. Take the snapshot synchronously, before the first await
    /// (on the UI thread), then encode on the thread pool.</summary>
    Task<byte[]> EncodeSnapshotAsync();
}

/// <summary>A snapshot found at start, to offer back.</summary>
public sealed record RecoveredDocument(string Id, string SnapshotKey, string Name, string? FilePath, DateTime SavedAtUtc, byte[] Bytes);

/// <summary>
/// Autosave: a copy of each document with unsaved changes, so a crash loses a minute, not an
/// afternoon. It is not saving: the artist's file is untouched and the document stays unsaved.
/// A port of the web reference's autosave.js. Two rules make it safe: a snapshot is written
/// under a new key and only then does the document's pointer move to it; and snapshots are
/// taken at a pause (no change for <see cref="IdleMs"/>), never in a stroke, and at least every
/// <see cref="MaxWaitMs"/> while changes keep coming. Times are milliseconds from any clock.
/// Call <see cref="TickAsync"/> on the UI thread.
/// </summary>
public sealed class Autosaver(IAutosaveStore store)
{
    sealed class State { public long? FirstChange; public long LastChange; public int Seq; public long Version; public bool Writing; public long? ChangedWhileWriting; }

    readonly Dictionary<string, State> _state = [];
    Task<List<string>>? _current;

    public long IdleMs { get; init; } = 3000;
    public long MaxWaitMs { get; init; } = 60000;
    public IAutosaveStore Store => store;
    public bool Stroking { get; private set; }
    bool _busy;
    public Func<DateTime> UtcNow { get; init; } = () => DateTime.UtcNow;
    /// <summary>Called once when a snapshot cannot be written (storage full…); the old snapshot is kept.</summary>
    public Action<string, Exception>? OnFailure { get; init; }

    public void Changed(IAutosaveDocument doc, long now)
    {
        if (!_state.TryGetValue(doc.AutosaveId, out var s)) _state[doc.AutosaveId] = s = new State();
        s.FirstChange ??= now; s.LastChange = now; s.Version++;
        if (s.Writing) s.ChangedWhileWriting ??= now;
    }

    public void StrokeStart() => Stroking = true;
    public void StrokeEnd() => Stroking = false;

    /// <summary>Writes the documents that are due. Returns the ids written.</summary>
    public Task<List<string>> TickAsync(IEnumerable<IAutosaveDocument> docs, long now)
    {
        if (Stroking || _busy) return Task.FromResult(new List<string>());
        _busy = true;
        return _current = Run(docs.ToList(), now);
    }

    async Task<List<string>> Run(List<IAutosaveDocument> docs, long now)
    {
        var done = new List<string>();
        try
        {
            foreach (var doc in docs)
            {
                if (!_state.TryGetValue(doc.AutosaveId, out var s) || s.FirstChange == null) continue;
                if (now - s.LastChange < IdleMs && now - s.FirstChange < MaxWaitMs) continue;
                string key = $"snap/{doc.AutosaveId}/{++s.Seq}", ptr = $"doc/{doc.AutosaveId}";
                // The snapshot is the document as it is now. Changes that arrive while it is written are not in it,
                // so they stay pending (devnotes #107).
                var encoding = doc.EncodeSnapshotAsync();
                long version = s.Version;
                s.Writing = true; s.ChangedWhileWriting = null;
                var info = doc.AutosaveInfo;
                byte[]? old = await store.GetAsync(ptr);
                try
                {
                    var bytes = await encoding;
                    await store.PutAsync(key, bytes);
                    await store.PutAsync(ptr, Pointer(key, info));
                }
                catch (Exception e) when (e is IOException or UnauthorizedAccessException)
                {
                    s.Writing = false;
                    try { await store.DeleteAsync(key); } catch (IOException) { }
                    OnFailure?.Invoke(doc.AutosaveId, e);
                    continue;
                }
                s.Writing = false;
                if (old != null && PointerKey(old) is { } oldKey && oldKey != key) await store.DeleteAsync(oldKey);
                s.FirstChange = s.Version == version ? null : s.ChangedWhileWriting;
                done.Add(doc.AutosaveId);
            }
        }
        finally { _busy = false; }
        return done;
    }

    /// <summary>When a document is saved, or closed without saving, its snapshot goes. Waits for a snapshot being written first,
    /// or it would land afterwards and be offered back at the next start (devnotes #107).</summary>
    public async Task ForgetAsync(IAutosaveDocument doc)
    {
        if (_current != null) { try { await _current; } catch (Exception) { } }
        string ptr = $"doc/{doc.AutosaveId}";
        var old = await store.GetAsync(ptr);
        if (old != null && PointerKey(old) is { } k) await store.DeleteAsync(k);
        await store.DeleteAsync(ptr);
        _state.Remove(doc.AutosaveId);
    }

    byte[] Pointer(string key, AutosaveInfo info) => JsonSerializer.SerializeToUtf8Bytes(
        new PointerJson(key, info.Name, info.FilePath, UtcNow().ToString("O")));

    sealed record PointerJson(string snapshot, string name, string? path, string time);

    static PointerJson? ReadPointer(byte[] b)
    {
        try { return JsonSerializer.Deserialize<PointerJson>(b); } catch (JsonException) { }
        // A bare key (the web reference's pointers).
        var s = Encoding.UTF8.GetString(b);
        return s.StartsWith("snap/") ? new PointerJson(s, "", null, DateTime.MinValue.ToString("O")) : null;
    }

    static string? PointerKey(byte[] b) => ReadPointer(b)?.snapshot;

    /// <summary>On start: every snapshot a pointer names, to offer back.</summary>
    public static async Task<List<RecoveredDocument>> RecoverAsync(IAutosaveStore store)
    {
        var out_ = new List<RecoveredDocument>();
        foreach (var k in await store.KeysAsync())
        {
            if (!k.StartsWith("doc/", StringComparison.Ordinal)) continue;
            var raw = await store.GetAsync(k);
            if (raw == null || ReadPointer(raw) is not { } p) continue;
            var bytes = await store.GetAsync(p.snapshot);
            if (bytes == null) continue;
            DateTime.TryParse(p.time, null, System.Globalization.DateTimeStyles.RoundtripKind, out var t);
            out_.Add(new RecoveredDocument(k[4..], p.snapshot, p.name, p.path, t, bytes));
        }
        return out_;
    }
}
