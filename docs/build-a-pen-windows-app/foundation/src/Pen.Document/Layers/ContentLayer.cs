using Pen.Document.Pixels;

namespace Pen.Document.Layers;

/// <summary>
/// A layer whose truth is not pixels: vector strokes, a signed distance field, text. To add a
/// new kind, derive from this, give it a <see cref="TypeName"/> (written as the file's
/// <c>pw:type</c>), keep <see cref="Picture"/> up to date (what compositing and other apps
/// see), bump <see cref="ContentVersion"/> when the content changes, and register a codec
/// with the file library so its data is saved and read. Nothing else in the tree, history,
/// compositing or the file format has to change.
/// </summary>
public abstract class ContentLayer : LayerNode
{
    protected ContentLayer(string name) : base(name) { }

    /// <summary>The kind's name in files (pw:type), e.g. "vector". Lowercase letters, digits and '-'.</summary>
    public abstract string TypeName { get; }
    public sealed override string Kind => TypeName;
    public override bool CanBeClipBase => true;

    /// <summary>The layer drawn as document-sized premultiplied pixels, or null for nothing yet.
    /// The engine renders it; compositing and the file's fallback use it.</summary>
    public IPixelSource? Picture { get; set; }

    /// <summary>Bumps whenever the content (not the picture or the settings) changes.</summary>
    public abstract long ContentVersion { get; }

    public override long MemoryBytes => base.MemoryBytes + (Picture as IRasterSurface)?.MemoryBytes ?? 0;

    /// <summary>Copies the common settings and a snapshot of the picture onto a snapshot of the derived kind.</summary>
    protected T CopyContentTo<T>(T n) where T : ContentLayer
    {
        CopyCommonTo(n);
        n.Picture = Picture?.Snapshot();
        return n;
    }
}

/// <summary>
/// A layer of a kind this version does not know (from a later version). It is shown as its
/// picture, locked, and written back exactly as it was read: every attribute of the app's
/// namespace and every file it names, byte for byte. Only its name, visibility and opacity
/// can change.
/// </summary>
public sealed class ForeignLayer : ContentLayer
{
    public ForeignLayer(string name, string typeName, IReadOnlyList<KeyValuePair<string, string>> attributes,
        IReadOnlyList<KeyValuePair<string, byte[]>> files, IPixelSource picture) : base(name)
    {
        ForeignType = typeName;
        Attributes = attributes;
        Files = files;
        Picture = picture;
        Locked = true;
    }

    readonly string ForeignType;
    public override string TypeName => ForeignType;
    /// <summary>The layer element's attributes as read, in order: OpenRaster's unprefixed, the app's as "pw:local".</summary>
    public IReadOnlyList<KeyValuePair<string, string>> Attributes { get; }
    /// <summary>The files it names (src and every pw: attribute whose value is a file in the zip), in order, with their bytes.</summary>
    public IReadOnlyList<KeyValuePair<string, byte[]>> Files { get; }
    public override long ContentVersion => 0;

    public override LayerNode Snapshot() => CopyContentTo(new ForeignLayer(Name, ForeignType, Attributes, Files, Picture!));
}
