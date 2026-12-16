using Pen.Document.Layers;
using Pen.Document.Masks;
using Pen.Document.Pixels;

namespace Pen.Document.History;

/// <summary>
/// A change to a layer's pixels, kept as copy-on-write snapshots before and after: only the
/// tiles the change touched cost memory. Take <c>before</c> with <see cref="TiledPixels.Clone"/>
/// at pen-down (cheap), paint, then <see cref="Capture"/> at pen-up.
/// </summary>
public sealed class PixelsCommand : IUndoable
{
    readonly TiledPixels _surface, _before, _after;

    PixelsCommand(string label, TiledPixels surface, TiledPixels before, TiledPixels after)
    { Label = label; _surface = surface; _before = before; _after = after; }

    public string Label { get; }

    /// <summary>A step from <paramref name="before"/> (a clone taken before the change) to the surface as it is now.</summary>
    public static PixelsCommand Capture(string label, TiledPixels surface, TiledPixels before) => new(label, surface, before, surface.Clone());

    public void Do() => _surface.CopyFrom(_after);
    public void Undo() => _surface.CopyFrom(_before);
    /// <summary>The tiles the change replaced, kept for undo.</summary>
    public long MemoryBytes => _before.BytesNotSharedWith(_after) + _after.BytesNotSharedWith(_before);
    /// <summary>Where the change happened, as whole tiles: what to redraw after undo or redo.</summary>
    public IEnumerable<PixelRect> ChangedTiles => _after.TilesDifferentFrom(_before);
}

/// <summary>A change to a mask (a layer's, or a selection), kept the same way.</summary>
public sealed class MaskCommand : IUndoable
{
    readonly Mask _mask, _before, _after;
    MaskCommand(string label, Mask mask, Mask before, Mask after) { Label = label; _mask = mask; _before = before; _after = after; }
    public string Label { get; }
    public static MaskCommand Capture(string label, Mask mask, Mask before) => new(label, mask, before, mask.Clone());
    public void Do() => _mask.CopyFrom(_after);
    public void Undo() => _mask.CopyFrom(_before);
    public long MemoryBytes => _before.BytesNotSharedWith(_after) + _after.BytesNotSharedWith(_before);
}

/// <summary>Edits to the layer tree as steps.</summary>
public static class LayerCommands
{
    public static IUndoable Insert(GroupLayer parent, int index, LayerNode node) => new DelegateCommand(
        $"Add {node.Name}", () => parent.Children.Insert(index, node), () => parent.Children.Remove(node),
        node.MemoryBytes);

    public static IUndoable Remove(LayerNode node)
    {
        var parent = node.Parent ?? throw new InvalidOperationException("The node is not in a group.");
        int index = parent.Children.IndexOf(node);
        return new DelegateCommand($"Delete {node.Name}", () => parent.Children.Remove(node), () => parent.Children.Insert(index, node), node.MemoryBytes);
    }

    /// <summary>Moves a node to another place, in the same group or another.</summary>
    public static IUndoable Move(LayerNode node, GroupLayer to, int index)
    {
        var from = node.Parent ?? throw new InvalidOperationException("The node is not in a group.");
        int fromIndex = from.Children.IndexOf(node);
        return new DelegateCommand($"Move {node.Name}",
            () => { from.Children.Remove(node); to.Children.Insert(index, node); },
            () => { to.Children.Remove(node); from.Children.Insert(fromIndex, node); });
    }

    /// <summary>Changes one setting: Set(layer, "Opacity", l => l.Opacity, (l, v) => l.Opacity = v, 0.5).</summary>
    public static IUndoable Set<TNode, T>(TNode node, string what, Func<TNode, T> get, Action<TNode, T> set, T value) where TNode : LayerNode
    {
        var old = get(node);
        return new DelegateCommand($"{what} of {node.Name}", () => set(node, value), () => set(node, old));
    }
}
