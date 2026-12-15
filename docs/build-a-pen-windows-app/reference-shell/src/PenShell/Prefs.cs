using System.Text.Json;
using System.Text.Json.Nodes;

namespace PenShell;

/// <summary>
/// The settings store: plain JSON values by key, kept in a file in the user's settings folder.
/// The shell keeps its own under keys starting "shell."; the app uses any other key.
/// A missing or damaged file, or a value of the wrong type, gives the fallback.
/// </summary>
public sealed class Prefs
{
    readonly string? path;
    readonly JsonObject values;

    /// <param name="path">The file, or null to keep nothing (tests, the gallery).</param>
    public Prefs(string? path)
    {
        this.path = path;
        try { values = path != null && File.Exists(path) ? JsonNode.Parse(File.ReadAllText(path)) as JsonObject ?? [] : []; }
        catch { values = []; }
    }

    public static string DefaultPath(string app) =>
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), app, "prefs.json");

    public T Get<T>(string key, T fallback)
    {
        try { return values[key] is JsonNode n ? n.Deserialize<T>() ?? fallback : fallback; }
        catch { return fallback; }
    }

    public void Set<T>(string key, T value)
    {
        values[key] = JsonSerializer.SerializeToNode(value);
        if (path == null) return;
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            var tmp = path + ".tmp";
            File.WriteAllText(tmp, values.ToJsonString());
            File.Move(tmp, path, overwrite: true);
        }
        catch (IOException) { }   // a full disk or a locked file: the setting lasts until the app closes
        catch (UnauthorizedAccessException) { }
    }
}
