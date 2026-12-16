using Pen.Document.Compositing;
using Pen.Document.Layers;
using Pen.Document.Pixels;

namespace Pen.OpenRaster.Format;

/// <summary>
/// What the file library needs from the app's compositor: the whole picture (for
/// <c>mergedimage.png</c> and the thumbnail) and a clipping base group's own coverage (for the
/// fallbacks of layers clipped to a group). The default is the exact reference compositor; an
/// app with a faster compositor that gives the same picture supplies its own.
/// </summary>
public interface IPictureRenderer
{
    /// <summary>The document as the app shows it: premultiplied 8-bit RGBA, with the paper when it has one.</summary>
    byte[] RenderDocument(LayerDocument doc);

    /// <summary>The alpha (0..1) of a group drawn alone (visible, opacity 1, unmasked, unclipped), per pixel.</summary>
    float[] GroupAlpha(LayerDocument doc, GroupLayer group);
}

public sealed class ReferencePictureRenderer : IPictureRenderer
{
    public static readonly ReferencePictureRenderer Instance = new();
    public byte[] RenderDocument(LayerDocument doc) => ReferenceCompositor.RenderBytes(doc);
    public float[] GroupAlpha(LayerDocument doc, GroupLayer group)
    {
        var pic = ReferenceCompositor.RenderAlone(doc, group, doc.Bounds);
        var a = new float[pic.Length / 4];
        for (int i = 0; i < a.Length; i++) a[i] = pic[i * 4 + 3];
        return a;
    }
}

/// <summary>Where a content layer's codec writes its data.</summary>
public interface IContentWriteContext
{
    int DocumentWidth { get; }
    int DocumentHeight { get; }
    /// <summary>Adds a file to the zip under a name of the writer's choosing (data/&lt;stem&gt;-&lt;n&gt;&lt;extension&gt;) and returns the name.</summary>
    string AddFile(string stem, string extension, byte[] data);
    /// <summary>Sets an attribute of our namespace (written as pw:&lt;local&gt;), after pw:type, in the order set.</summary>
    void SetAttribute(string local, string value);
}

/// <summary>What a content layer's codec reads from.</summary>
public interface IContentReadContext
{
    int DocumentWidth { get; }
    int DocumentHeight { get; }
    string Name { get; }
    /// <summary>An attribute of our namespace by local name, or null.</summary>
    string? Attribute(string local);
    /// <summary>A file in the zip; throws a damaged-file error when it is missing.</summary>
    byte[] File(string name);
    /// <summary>The layer's src picture, placed in the document.</summary>
    IPixelSource Picture { get; }
    /// <summary>The format version of the file (pw:version), for codecs that changed their data.</summary>
    int FileFormatVersion { get; }
    void Warn(string message);
}

/// <summary>
/// Saves and reads one kind of <see cref="ContentLayer"/> (pw:type). Register it with
/// <see cref="ContentCodecs"/>; a type with no codec reads as a <see cref="ForeignLayer"/> and is
/// kept byte for byte, so an app without the codec never loses the data.
/// </summary>
public interface IContentLayerCodec
{
    string TypeName { get; }
    /// <summary>Writes the layer's own data (files and attributes). Must be deterministic: the same content, the same bytes.</summary>
    void Write(ContentLayer layer, IContentWriteContext ctx);
    /// <summary>Builds the layer from its data. Common settings (name, opacity, mask…) are set by the reader afterwards.
    /// Throw FormatException with a reason for data it cannot read.</summary>
    ContentLayer Read(IContentReadContext ctx);
}

public sealed class ContentCodecs
{
    readonly Dictionary<string, IContentLayerCodec> _byType = [];
    public static ContentCodecs None => new();
    public ContentCodecs Add(IContentLayerCodec c)
    {
        if (c.TypeName is "paper" or "adjustment") throw new ArgumentException($"\"{c.TypeName}\" is a built-in type.");
        _byType[c.TypeName] = c; return this;
    }
    public IContentLayerCodec? Find(string type) => _byType.GetValueOrDefault(type);
}
