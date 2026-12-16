using Pen.Document.Layers;
using Pen.Document.Masks;
using Pen.Document.Pixels;

namespace Pen.Document.Compositing;

/// <summary>
/// The slow, exact compositor: the test oracle. It is a port of the web compositing
/// reference (composite.js), operation for operation and with the same float and double
/// steps, so it gives the same picture as the web reference. It is not the app's compositor:
/// compositing is the agent's work. Use it to check the agent's compositor (within the
/// tolerance the stage allows), and in the file library for <c>mergedimage.png</c> and the
/// fallback pictures when the app supplies nothing faster.
///
/// The picture is Float32 premultiplied RGBA, 0..1, over a rectangle.
/// </summary>
public sealed class ReferenceCompositor
{
    enum OpKind { Push, Pop, Layer, Adjust }

    sealed record Op(OpKind Kind, LayerNode? Node, LayerNode[] Through, LayerNode? Base, bool IsBase);

    // A view of the tree in which one node may be shown alone: visible, opacity 1, no mask, not clipped.
    readonly long _soloId;
    ReferenceCompositor(long soloId) => _soloId = soloId;
    public ReferenceCompositor() : this(0) { }

    bool Visible(LayerNode n) => n.Id == _soloId || n.Visible;
    double Opacity(LayerNode n) => n.Id == _soloId ? 1 : n.Opacity;
    bool Clipped(LayerNode n) => n.Id != _soloId && n.Clip;
    Mask? MaskOf(LayerNode n) => n.Id == _soloId ? null : n.ActiveMask;

    static bool CanBase(LayerNode k) => k is RasterLayer or ContentLayer || (k is GroupLayer g && g.Isolated);

    /// <summary>The clipping base of the clipped node at i: the nearest unclipped node below, if a visible layer or isolated group.</summary>
    LayerNode? BaseOf(IList<LayerNode> kids, int i)
    {
        for (int j = i - 1; j >= 0; j--)
        {
            var k = kids[j];
            if (Clipped(k)) continue;
            return Visible(k) && CanBase(k) ? k : null;
        }
        return null;
    }

    /// <summary>The web reference's rule, for the file library's fallbacks.</summary>
    public static LayerNode? ClipBaseOf(IList<LayerNode> kids, int i) => new ReferenceCompositor().BaseOf(kids, i);

    List<Op> Compile(IList<LayerNode> top)
    {
        var ops = new List<Op>();
        void Visit(IList<LayerNode> kids, LayerNode[] through)
        {
            for (int i = 0; i < kids.Count; i++)
            {
                var c = kids[i];
                if (!Visible(c))
                {
                    if (!Clipped(c)) while (i + 1 < kids.Count && Clipped(kids[i + 1])) i++;
                    continue;
                }
                bool isBase = !Clipped(c) && CanBase(c) && i + 1 < kids.Count && Clipped(kids[i + 1]);
                var bse = Clipped(c) ? BaseOf(kids, i) : null;
                if (Clipped(c) && bse == null) continue;
                switch (c)
                {
                    case RasterLayer or ContentLayer: ops.Add(new Op(OpKind.Layer, c, through, bse, isBase)); break;
                    case AdjustmentLayer: ops.Add(new Op(OpKind.Adjust, c, through, null, false)); break;
                    case GroupLayer g when g.Isolated:
                        ops.Add(new Op(OpKind.Push, null, [], null, false));
                        Visit(g.Children, []);
                        ops.Add(new Op(OpKind.Pop, c, through, bse, isBase));
                        break;
                    case GroupLayer g:
                        Visit(g.Children, [.. through, g]);
                        break;
                }
            }
        }
        Visit(top, []);
        return ops;
    }

    sealed class State(int n)
    {
        public readonly List<float[]> Stack = [new float[n * 4]];
        public readonly List<float[]?> Base = [null];
    }

    double MaskAt(LayerNode n, int x, int y) { var m = MaskOf(n); return m != null ? m[x, y] / 255.0 : 1; }

    double Strength(LayerNode node, LayerNode[] through, int x, int y)
    {
        double k = Opacity(node) * MaskAt(node, x, y);
        foreach (var t in through) k *= Opacity(t) * MaskAt(t, x, y);
        return k;
    }

    static IPixelSource? PixelsOf(LayerNode n) => n switch { RasterLayer r => r.Pixels, ContentLayer c => c.Picture, _ => null };

    void Run(List<Op> ops, PixelRect r, State st)
    {
        int w = r.Width, n = r.Width * r.Height;
        var row = new byte[w * 4];
        var tmp = new float[4];
        foreach (var o in ops)
        {
            switch (o.Kind)
            {
                case OpKind.Push: st.Stack.Add(new float[n * 4]); st.Base.Add(null); break;
                case OpKind.Pop:
                {
                    var src = st.Stack[^1]; st.Stack.RemoveAt(st.Stack.Count - 1); st.Base.RemoveAt(st.Base.Count - 1);
                    CompositeSource(o, r, st, (i, x, y) => { tmp[0] = src[i * 4]; tmp[1] = src[i * 4 + 1]; tmp[2] = src[i * 4 + 2]; tmp[3] = src[i * 4 + 3]; return tmp; }, null);
                    break;
                }
                case OpKind.Layer:
                {
                    var px = PixelsOf(o.Node!);
                    int rowY = int.MinValue;
                    CompositeSource(o, r, st, (i, x, y) =>
                    {
                        if (y != rowY) { if (px != null) px.ReadRow(r.X, y, row); else Array.Clear(row); rowY = y; }
                        int j = (x - r.X) * 4;
                        tmp[0] = (float)(row[j] / 255.0); tmp[1] = (float)(row[j + 1] / 255.0); tmp[2] = (float)(row[j + 2] / 255.0); tmp[3] = (float)(row[j + 3] / 255.0);
                        return tmp;
                    }, null);
                    break;
                }
                case OpKind.Adjust:
                {
                    var pic = st.Stack[^1]; var adj = ((AdjustmentLayer)o.Node!).Settings;
                    for (int y = r.Y; y < r.Bottom; y++)
                        for (int x = r.X; x < r.Right; x++)
                        {
                            int i = (y - r.Y) * w + (x - r.X);
                            double k2 = Strength(o.Node!, o.Through, x, y);
                            if (k2 > 0) Adjust.Apply(adj, pic, i * 4, k2);
                        }
                    break;
                }
            }
        }
    }

    // Blend, then source-over:  mixed = (1 − αb) Cs + αb B(Cb, Cs);  result = αs mixed + (1 − αs) backdrop.
    void CompositeSource(Op o, PixelRect r, State st, Func<int, int, int, float[]> sourceAt, object? _)
    {
        var pic = st.Stack[^1]; int w = r.Width; var node = o.Node!;
        var keepBase = o.IsBase ? new float[r.Width * r.Height] : null;
        var baseAlpha = st.Base[^1];
        for (int y = r.Y; y < r.Bottom; y++)
            for (int x = r.X; x < r.Right; x++)
            {
                int i = (y - r.Y) * w + (x - r.X), q = i * 4;
                var src = sourceAt(i, x, y);
                double sa0 = src[3];
                double sa = sa0 * Strength(node, o.Through, x, y);
                if (keepBase != null) keepBase[i] = (float)(sa0 * MaskAt(node, x, y));
                if (o.Base != null) sa *= baseAlpha != null ? baseAlpha[i] : 0;
                if (!(sa > 0)) continue;
                double c0 = src[0] / sa0, c1 = src[1] / sa0, c2 = src[2] / sa0;
                double ba = pic[q + 3];
                double m0 = c0, m1 = c1, m2 = c2;
                if (node.Blend != BlendMode.Normal && ba > 0)
                {
                    var B = Blend.Apply(node.Blend, (pic[q] / ba, pic[q + 1] / ba, pic[q + 2] / ba), (c0, c1, c2));
                    m0 = (1 - ba) * c0 + ba * B.R; m1 = (1 - ba) * c1 + ba * B.G; m2 = (1 - ba) * c2 + ba * B.B;
                }
                double k = 1 - sa;
                pic[q] = (float)(sa * m0 + k * pic[q]); pic[q + 1] = (float)(sa * m1 + k * pic[q + 1]);
                pic[q + 2] = (float)(sa * m2 + k * pic[q + 2]); pic[q + 3] = (float)(sa + k * ba);
            }
        if (o.IsBase) st.Base[^1] = keepBase;
        else if (o.Base == null) st.Base[^1] = null;
    }

    /// <summary>The picture over r, Float32 premultiplied; paper false leaves the paper out.</summary>
    public static float[] Render(LayerDocument doc, PixelRect r, bool paper = true) =>
        new ReferenceCompositor().RenderTree(doc.Root.Children, doc.Paper, r, paper);

    /// <summary>The whole picture as premultiplied 8-bit RGBA (with the paper when the document has one).</summary>
    public static byte[] RenderBytes(LayerDocument doc) => ToBytes(Render(doc, doc.Bounds, doc.Paper != null));

    /// <summary>One node drawn alone, as if visible, at opacity 1, unmasked and unclipped, without paper:
    /// its own picture, whose alpha is what layers clipped to it may show through.</summary>
    public static float[] RenderAlone(LayerDocument doc, LayerNode node, PixelRect r) =>
        new ReferenceCompositor(node.Id).RenderTree([node], null, r, false);

    float[] RenderTree(IList<LayerNode> kids, Rgb8? paperColor, PixelRect r, bool paper)
    {
        var ops = Compile(kids);
        var st = new State(r.Width * r.Height);
        if (paper && paperColor is { } p)
        {
            var pic = st.Stack[0];
            float pr = (float)(p.R / 255.0), pg = (float)(p.G / 255.0), pb = (float)(p.B / 255.0);
            for (int i = 0; i < r.Width * r.Height; i++) { pic[i * 4] = pr; pic[i * 4 + 1] = pg; pic[i * 4 + 2] = pb; pic[i * 4 + 3] = 1; }
        }
        Run(ops, r, st);
        return st.Stack[0];
    }

    /// <summary>8-bit, as it goes to the screen: round(v × 255), clamped.</summary>
    public static byte[] ToBytes(float[] pic)
    {
        var o = new byte[pic.Length];
        for (int i = 0; i < pic.Length; i++) o[i] = JsMath.RoundToByte(pic[i] * 255.0);
        return o;
    }
}
