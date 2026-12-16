using System.Security.Cryptography;

namespace Pen.OpenRaster.Format;

/// <summary>
/// Kept between saves of one document, so a save encodes only what changed since the last
/// (each layer's pixels, mask and fallback, by their versions), and so a file opened and saved
/// unchanged keeps its bytes (pictures and zip entries seen before are reused by content).
/// One cache per open document; one save at a time.
/// </summary>
public sealed class OraWriteCache
{
    internal sealed record Encoded(string Sig, byte[] Bytes, Document.PixelRect Box);
    internal readonly Dictionary<string, Encoded> ByNode = [];
    internal readonly Dictionary<string, byte[]> PngByContent = [];
    internal readonly Dictionary<string, byte[]> ZipBodyByContent = [];
    readonly HashSet<string> _used = [];

    internal static string Hash(ReadOnlySpan<byte> data, string tag) =>
        tag + ":" + data.Length + ":" + Convert.ToHexString(SHA256.HashData(data));

    internal void Use(string key) => _used.Add(key);

    /// <summary>Drops whatever the last save did not use.</summary>
    internal void Prune()
    {
        foreach (var k in ByNode.Keys.Where(k => !_used.Contains("n:" + k)).ToList()) ByNode.Remove(k);
        foreach (var k in PngByContent.Keys.Where(k => !_used.Contains(k)).ToList()) PngByContent.Remove(k);
        foreach (var k in ZipBodyByContent.Keys.Where(k => !_used.Contains(k)).ToList()) ZipBodyByContent.Remove(k);
        _used.Clear();
    }

    /// <summary>Bytes held.</summary>
    public long MemoryBytes => ByNode.Values.Sum(e => (long)e.Bytes.Length) + PngByContent.Values.Sum(b => (long)b.Length) + ZipBodyByContent.Values.Sum(b => (long)b.Length);
}

/// <summary>What one save did, for checks.</summary>
public sealed class OraWriteStats
{
    /// <summary>Layer, mask and fallback pictures made again because they changed (or were never made).</summary>
    public int Encoded { get; internal set; }
    /// <summary>PNGs actually compressed (not reused by content).</summary>
    public int PngCompressions { get; internal set; }
}
