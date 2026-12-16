using System.Collections.Immutable;
using Pen.Document.Layers;

namespace Pen.Document.Vectors;

/// <summary>
/// A layer of vector strokes (stage 5A): its truth is the strokes; its <see cref="ContentLayer.Picture"/>
/// is what the engine drew from them. Saved as pw:type="vector" with the strokes in a pw:data
/// file (the file library's VectorLayerCodec). Strokes are immutable; set <see cref="Strokes"/>
/// to a new list for every edit (cheap with ImmutableList), which bumps the content version.
/// </summary>
public sealed class VectorLayer : ContentLayer
{
    public const string Type = "vector";
    ImmutableList<VectorStroke> _strokes = [];
    long _version;
    static long s_versions;

    public VectorLayer(string name) : base(name) { _version = Interlocked.Increment(ref s_versions); }

    public override string TypeName => Type;
    public override long ContentVersion => _version;

    public ImmutableList<VectorStroke> Strokes
    {
        get => _strokes;
        set { _strokes = value; _version = Interlocked.Increment(ref s_versions); }
    }

    public override LayerNode Snapshot()
    {
        var v = CopyContentTo(new VectorLayer(Name));
        v._strokes = _strokes; v._version = _version;
        return v;
    }
}
