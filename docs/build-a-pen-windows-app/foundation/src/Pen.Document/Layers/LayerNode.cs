using System.Collections.ObjectModel;
using Pen.Document.Masks;
using Pen.Document.Pixels;

namespace Pen.Document.Layers;

/// <summary>
/// The layer contract. Everything the tree, compositing, history and the file format need
/// to know about a node is here; what a kind holds beyond it is its own business.
///
/// Kinds that ship: <see cref="RasterLayer"/> (pixels), <see cref="GroupLayer"/> (children),
/// <see cref="AdjustmentLayer"/> (a change to what is below), and <see cref="ContentLayer"/>,
/// the base for any layer whose truth is not pixels (vector strokes, a distance field, text):
/// it supplies a picture for compositing and saves its own data through a codec. A layer of a
/// kind this version does not know is a <see cref="ForeignLayer"/>, kept byte for byte.
/// </summary>
public abstract class LayerNode
{
    static long s_ids;
    string _name;
    double _opacity = 1;

    protected LayerNode(string name)
    {
        Id = Interlocked.Increment(ref s_ids);
        _name = name;
    }

    /// <summary>Unique in this process, and kept by <see cref="Snapshot"/>; never written to files.</summary>
    public long Id { get; private set; }

    /// <summary>The kind, for code that switches on it: "raster", "group", "adjustment", or a content layer's type name.</summary>
    public abstract string Kind { get; }

    public string Name { get => _name; set { _name = value; Touch(); } }
    /// <summary>0..1.</summary>
    public double Opacity { get => _opacity; set { _opacity = Math.Clamp(value, 0, 1); Touch(); } }
    public bool Visible { get => _visible; set { _visible = value; Touch(); } }
    bool _visible = true;
    public BlendMode Blend { get => _blend; set { _blend = value; Touch(); } }
    BlendMode _blend;
    /// <summary>Nothing can change the layer's content.</summary>
    public bool Locked { get => _locked; set { _locked = value; Touch(); } }
    bool _locked;
    /// <summary>Shown only where its clipping base (the nearest unclipped node below it) has paint.</summary>
    public bool Clip { get => _clip; set { _clip = value; Touch(); } }
    bool _clip;
    /// <summary>The node's mask, or null. Document-sized.</summary>
    public Mask? Mask { get => _mask; set { _mask = value; Touch(); } }
    Mask? _mask;
    /// <summary>A disabled mask is kept and saved, but not applied.</summary>
    public bool MaskEnabled { get => _maskEnabled; set { _maskEnabled = value; Touch(); } }
    bool _maskEnabled = true;

    /// <summary>Attributes of the app's file namespace that this version does not know, kept and written back in order.</summary>
    public List<KeyValuePair<string, string>> UnknownAttributes { get; } = [];

    /// <summary>The group holding this node; null for a root or a detached node.</summary>
    public GroupLayer? Parent { get; internal set; }

    /// <summary>Bumps whenever a setting of this node (not its pixels) changes.</summary>
    public long SettingsVersion { get; private set; }
    protected void Touch() => SettingsVersion++;

    /// <summary>Whether a clipped layer above this one can clip to it: layers with a picture of their own.</summary>
    public virtual bool CanBeClipBase => false;

    /// <summary>The mask that applies, or null when there is none or it is disabled.</summary>
    public Mask? ActiveMask => MaskEnabled ? Mask : null;

    /// <summary>An unchanging copy of this node (and, for a group, everything in it), with the same Id,
    /// for saving or rendering on another thread. Pixels and masks are copy-on-write: cheap.</summary>
    public abstract LayerNode Snapshot();

    /// <summary>Bytes of memory this node's own content holds (pixels, masks, data).</summary>
    public virtual long MemoryBytes => Mask?.MemoryBytes ?? 0;

    protected T CopyCommonTo<T>(T n) where T : LayerNode
    {
        n.Id = Id;
        n._name = _name; n._opacity = _opacity; n._visible = _visible; n._blend = _blend; n._locked = _locked;
        n._clip = _clip; n._mask = _mask?.Clone(); n._maskEnabled = _maskEnabled;
        n.UnknownAttributes.AddRange(UnknownAttributes);
        n.SettingsVersion = SettingsVersion;
        return n;
    }

    public override string ToString() => $"{Kind} \"{Name}\" #{Id}";
}

/// <summary>A layer of pixels.</summary>
public sealed class RasterLayer : LayerNode
{
    IPixelSource _pixels;

    public RasterLayer(string name, int width, int height) : this(name, new TiledPixels(width, height)) { }
    public RasterLayer(string name, IPixelSource pixels) : base(name) { _pixels = pixels; }

    public override string Kind => "raster";
    public override bool CanBeClipBase => true;

    /// <summary>The layer's pixels. Writable when it is an <see cref="IRasterSurface"/> (the snapshot's are not).</summary>
    public IPixelSource Pixels { get => _pixels; set { _pixels = value; Touch(); } }
    /// <summary>The writable surface; throws on a snapshot.</summary>
    public IRasterSurface Surface => _pixels as IRasterSurface ?? throw new InvalidOperationException("This layer's pixels cannot be written (a snapshot).");
    /// <summary>Painting changes color only where there is already paint.</summary>
    public bool AlphaLock { get => _alphaLock; set { _alphaLock = value; Touch(); } }
    bool _alphaLock;

    public override long MemoryBytes => base.MemoryBytes + (_pixels as IRasterSurface)?.MemoryBytes ?? 0;

    public override LayerNode Snapshot()
    {
        var n = CopyCommonTo(new RasterLayer(Name, _pixels.Snapshot()));
        n._alphaLock = _alphaLock;
        return n;
    }
}

/// <summary>An adjustment: no pixels of its own; changes the picture below it, inside its isolated group.</summary>
public sealed class AdjustmentLayer : LayerNode
{
    Adjustment _settings;
    public AdjustmentLayer(string name, Adjustment settings) : base(name) { _settings = settings; }
    public override string Kind => "adjustment";
    public Adjustment Settings { get => _settings; set { _settings = value; Touch(); } }
    public override LayerNode Snapshot() => CopyCommonTo(new AdjustmentLayer(Name, _settings));
}

/// <summary>A group. Children are kept bottom first (index 0 is the lowest), as compositing walks them.</summary>
public sealed class GroupLayer : LayerNode
{
    public GroupLayer(string name, IEnumerable<LayerNode>? children = null) : base(name)
    {
        Children = new LayerList(this);
        if (children != null) foreach (var c in children) Children.Add(c);
    }

    public override string Kind => "group";
    public override bool CanBeClipBase => Isolated;

    /// <summary>Bottom first. Adding a node that is in another group throws: remove it first.</summary>
    public LayerList Children { get; }

    /// <summary>True: the children are composited on their own, then the result once.
    /// False: pass-through; the children go straight onto what is below.</summary>
    public bool Isolated { get => _isolated; set { _isolated = value; Touch(); } }
    bool _isolated = true;

    /// <summary>Every node inside, depth first, each group before its children, bottom first.</summary>
    public IEnumerable<LayerNode> Descendants()
    {
        foreach (var c in Children)
        {
            yield return c;
            if (c is GroupLayer g) foreach (var d in g.Descendants()) yield return d;
        }
    }

    public override long MemoryBytes => base.MemoryBytes + Children.Sum(c => c.MemoryBytes);

    public override LayerNode Snapshot()
    {
        var g = CopyCommonTo(new GroupLayer(Name));
        g._isolated = _isolated;
        foreach (var c in Children) g.Children.Add(c.Snapshot());
        return g;
    }
}

/// <summary>A group's children: keeps each node's Parent right and refuses cycles and double parents.</summary>
public sealed class LayerList : Collection<LayerNode>
{
    readonly GroupLayer _owner;
    internal LayerList(GroupLayer owner) => _owner = owner;

    /// <summary>Bumps whenever the list changes (order, adds, removes).</summary>
    public long Version { get; private set; }

    void Check(LayerNode item)
    {
        ArgumentNullException.ThrowIfNull(item);
        if (item.Parent != null) throw new InvalidOperationException($"{item} is already in group \"{item.Parent.Name}\"; remove it first.");
        for (var g = _owner; g != null; g = g.Parent)
            if (ReferenceEquals(g, item)) throw new InvalidOperationException("A group cannot be put inside itself.");
    }

    protected override void InsertItem(int index, LayerNode item) { Check(item); base.InsertItem(index, item); item.Parent = _owner; Version++; }
    protected override void SetItem(int index, LayerNode item)
    {
        if (ReferenceEquals(this[index], item)) return;
        Check(item); this[index].Parent = null; base.SetItem(index, item); item.Parent = _owner; Version++;
    }
    protected override void RemoveItem(int index) { this[index].Parent = null; base.RemoveItem(index); Version++; }
    protected override void ClearItems() { foreach (var c in this) c.Parent = null; base.ClearItems(); Version++; }

    /// <summary>Moves the node at <paramref name="from"/> to <paramref name="to"/> (after removal).</summary>
    public void Move(int from, int to)
    {
        if (from == to) return;
        var n = this[from];
        base.RemoveItem(from);
        base.InsertItem(to, n);
        Version++;
    }
}
