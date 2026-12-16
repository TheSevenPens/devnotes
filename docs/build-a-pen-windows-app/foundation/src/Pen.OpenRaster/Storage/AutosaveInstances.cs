namespace Pen.OpenRaster.Storage;

/// <summary>
/// Which running instance of the app a snapshot belongs to, with files. Each instance makes
/// <c>&lt;root&gt;\&lt;instance id&gt;\</c> and holds <c>instance.lock</c> in it open with no sharing for as long
/// as it runs; the operating system closes it the moment the process ends, however it ends. At
/// start, an instance folder whose lock can be opened belongs to an instance that is gone: its
/// snapshots are offered back. No waiting for replies, and no stale locks after a crash.
/// </summary>
public sealed class AutosaveInstance : IDisposable
{
    public const string LockName = "instance.lock";
    readonly FileStream _lock;

    AutosaveInstance(string root, string id, FileStream l) { Root = root; Id = id; _lock = l; Store = new FolderAutosaveStore(Folder); }

    public string Root { get; }
    public string Id { get; }
    public string Folder => Path.Combine(Root, Id);
    /// <summary>This instance's own snapshots.</summary>
    public FolderAutosaveStore Store { get; }

    /// <summary>The usual root: %LOCALAPPDATA%\&lt;app&gt;\Autosave (local, not roaming, app data).</summary>
    public static string DefaultRoot(string appName) =>
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), appName, "Autosave");

    /// <summary>Starts this instance: a new folder, its lock held.</summary>
    public static AutosaveInstance Start(string root, string? id = null)
    {
        id ??= Guid.NewGuid().ToString("N");
        var folder = Path.Combine(root, id);
        Directory.CreateDirectory(folder);
        var l = new FileStream(Path.Combine(folder, LockName), FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None);
        return new AutosaveInstance(root, id, l);
    }

    /// <summary>Other instances' folders whose instance is no longer running, with their stores.</summary>
    public IReadOnlyList<(string Id, FolderAutosaveStore Store)> FindOrphans()
    {
        var out_ = new List<(string, FolderAutosaveStore)>();
        if (!Directory.Exists(Root)) return out_;
        foreach (var dir in Directory.EnumerateDirectories(Root).Order(StringComparer.Ordinal))
        {
            var id = Path.GetFileName(dir);
            if (id == Id || !IsGone(dir)) continue;
            out_.Add((id, new FolderAutosaveStore(dir)));
        }
        return out_;
    }

    /// <summary>True when no running instance holds the folder's lock.</summary>
    public static bool IsGone(string instanceFolder)
    {
        var path = Path.Combine(instanceFolder, LockName);
        try
        {
            using var f = new FileStream(path, FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None);
            return true;
        }
        catch (IOException) { return false; }           // a sharing violation: still running
        catch (UnauthorizedAccessException) { return false; }
    }

    /// <summary>Removes a gone instance's folder, once its snapshots are recovered or discarded.</summary>
    public static void DeleteOrphan(string root, string id)
    {
        var dir = Path.Combine(root, id);
        if (IsGone(dir)) Directory.Delete(dir, recursive: true);
    }

    public void Dispose() => _lock.Dispose();
}
