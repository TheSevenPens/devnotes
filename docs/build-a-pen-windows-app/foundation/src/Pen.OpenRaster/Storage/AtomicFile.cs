namespace Pen.OpenRaster.Storage;

/// <summary>A save that failed, with a message written for the artist. The file on disk is unchanged.</summary>
public sealed class SaveFailedException(string message, Exception? inner = null) : IOException(message, inner);

/// <summary>What a file looked like when it was opened or last saved, to notice it being changed by someone else.</summary>
public readonly record struct FileStamp(long Length, DateTime LastWriteUtc)
{
    /// <summary>The file's stamp now, or null when it does not exist.</summary>
    public static FileStamp? Of(string path)
    {
        var f = new FileInfo(path);
        return f.Exists ? new FileStamp(f.Length, f.LastWriteTimeUtc) : null;
    }
}

/// <summary>
/// Writing a file so that a failure never damages it: the whole file goes to a temporary file
/// in the same folder (<c>~Portrait.ora.tmp</c>), is flushed to the disk and closed, and only
/// then replaces the target, by a rename on one disk. Killed at any moment, the target is the
/// old file or the new one, never a mix.
/// </summary>
public static class AtomicFile
{
    public static string TempPathFor(string target) =>
        Path.Combine(Path.GetDirectoryName(Path.GetFullPath(target))!, "~" + Path.GetFileName(target) + ".tmp");

    /// <summary>Writes the file through <paramref name="write"/>. On any failure the temporary file is
    /// deleted, the target is untouched, and a <see cref="SaveFailedException"/> says what happened.</summary>
    /// <param name="expected">When given, the target must still look like this (or still not exist, for null),
    /// or the save stops with <see cref="FileChangedElsewhereException"/> before writing anything.</param>
    public static async Task WriteAsync(string target, Func<Stream, CancellationToken, Task> write,
        FileStamp? expected = null, bool checkExpected = false, CancellationToken cancel = default)
    {
        target = Path.GetFullPath(target);
        string name = Path.GetFileName(target);
        if (checkExpected && FileStamp.Of(target) != expected) throw new FileChangedElsewhereException(target);
        string temp = TempPathFor(target);
        try
        {
            await using (var fs = new FileStream(temp, FileMode.Create, FileAccess.Write, FileShare.None, 1 << 16, FileOptions.Asynchronous))
            {
                await write(fs, cancel).ConfigureAwait(false);
                await fs.FlushAsync(cancel).ConfigureAwait(false);
                fs.Flush(flushToDisk: true);
            }
            if (File.Exists(target)) File.Replace(temp, target, null, ignoreMetadataErrors: true);
            else File.Move(temp, target);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or OperationCanceledException or InvalidOperationException)
        {
            TryDelete(temp);
            if (e is OperationCanceledException) throw;
            throw new SaveFailedException(Describe(e, name, target), e);
        }
        catch
        {
            TryDelete(temp);
            throw;
        }
    }

    public static void Write(string target, byte[] bytes) =>
        WriteAsync(target, (s, c) => s.WriteAsync(bytes, c).AsTask()).GetAwaiter().GetResult();

    /// <summary>Deletes temporary files a crash left in the folder (<c>~*.tmp</c>). Call before saving there.</summary>
    public static int DeleteStaleTemps(string folder, string? onlyFor = null)
    {
        int n = 0;
        if (!Directory.Exists(folder)) return 0;
        foreach (var f in Directory.EnumerateFiles(folder, onlyFor != null ? "~" + onlyFor + ".tmp" : "~*.tmp"))
            if (TryDelete(f)) n++;
        return n;
    }

    static bool TryDelete(string path)
    {
        try { if (File.Exists(path)) { File.SetAttributes(path, FileAttributes.Normal); File.Delete(path); return true; } }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
        return false;
    }

    /// <summary>The reason, in words the artist understands.</summary>
    public static string Describe(Exception e, string name, string target)
    {
        string? folder = Path.GetDirectoryName(target);
        if (e is DirectoryNotFoundException || (folder != null && !Directory.Exists(folder)))
            return $"{name} could not be saved: its folder no longer exists.";
        if (File.Exists(target) && new FileInfo(target).IsReadOnly)
            return $"{name} could not be saved: the file is read-only.";
        if (e is UnauthorizedAccessException)
            return $"{name} could not be saved: you do not have permission to write there.";
        if (e is IOException io)
        {
            int code = io.HResult & 0xffff;
            if (code is 0x70 or 0x27 || io.Message.Contains("space", StringComparison.OrdinalIgnoreCase))
                return $"{name} could not be saved: the disk is full.";
            if (code is 0x20 or 0x21 || io.Message.Contains("used by another process", StringComparison.OrdinalIgnoreCase))
                return $"{name} is open in another program, so it could not be saved. Close it there and save again.";
        }
        return $"{name} could not be saved ({e.Message}).";
    }
}

/// <summary>The file was changed by someone else since it was opened or last saved. Ask before replacing it.</summary>
public sealed class FileChangedElsewhereException(string path)
    : IOException($"{Path.GetFileName(path)} was changed by another program since it was opened. Replace it with this version?")
{
    public string FilePath { get; } = path;
}
