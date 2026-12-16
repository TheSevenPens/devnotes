using Pen.Document.Pixels;

namespace Pen.Document.Layers;

/// <summary>An opaque paper color, 8 bits a channel.</summary>
public readonly record struct Rgb8(byte R, byte G, byte B)
{
    public static readonly Rgb8 White = new(255, 255, 255);
    public string ToHex() => $"#{R:x2}{G:x2}{B:x2}";
    public static Rgb8 FromHex(string s)
    {
        if (s.Length != 7 || s[0] != '#') throw new FormatException($"\"{s}\" is not a #rrggbb color.");
        return new Rgb8(Convert.ToByte(s.Substring(1, 2), 16), Convert.ToByte(s.Substring(3, 2), 16), Convert.ToByte(s.Substring(5, 2), 16));
    }
}

/// <summary>
/// A painting: its size, its paper, and its layer tree. This is the content only; the open
/// document around it (history, selection, view, file) is <c>OpenDocument</c>.
/// </summary>
public sealed class LayerDocument
{
    public const int MaxSide = 16384;

    public LayerDocument(int width, int height, Rgb8? paper = null)
    {
        if (width < 1 || height < 1 || width > MaxSide || height > MaxSide)
            throw new ArgumentOutOfRangeException(nameof(width), $"A document is 1 to {MaxSide} pixels on each side; {width} × {height} is not.");
        Width = width; Height = height; Paper = paper;
        Root = new GroupLayer("root");
    }

    public int Width { get; }
    public int Height { get; }
    /// <summary>The paper under everything; null for transparent.</summary>
    public Rgb8? Paper { get; set; }
    /// <summary>The root group: its children are the document's layers, bottom first.</summary>
    public GroupLayer Root { get; private set; }

    public PixelRect Bounds => new(0, 0, Width, Height);

    /// <summary>Every node, depth first, bottom first.</summary>
    public IEnumerable<LayerNode> Walk() => Root.Descendants();

    public LayerNode? Find(long id) => Walk().FirstOrDefault(n => n.Id == id);

    /// <summary>A new, empty raster layer of the document's size.</summary>
    public RasterLayer NewRaster(string name) => new(name, Width, Height);

    /// <summary>An unchanging copy for saving or rendering elsewhere; cheap (copy-on-write pixels and masks).</summary>
    public LayerDocument Snapshot()
    {
        var d = new LayerDocument(Width, Height, Paper);
        d.Root = (GroupLayer)Root.Snapshot();
        return d;
    }

    public long MemoryBytes => Root.MemoryBytes;
}
