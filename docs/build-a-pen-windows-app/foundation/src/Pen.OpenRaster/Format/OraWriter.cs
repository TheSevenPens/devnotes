using System.Globalization;
using System.Text;
using Pen.Document;
using Pen.Document.Compositing;
using Pen.Document.Layers;
using Pen.Document.Masks;
using Pen.Document.Pixels;
using Pen.OpenRaster.Container;
using Pen.OpenRaster.Images;

namespace Pen.OpenRaster.Format;

public sealed class OraWriteOptions
{
    /// <summary>One per open document, kept between saves; null encodes everything.</summary>
    public OraWriteCache? Cache { get; init; }
    public OraWriteStats? Stats { get; init; }
    public IPictureRenderer Renderer { get; init; } = ReferencePictureRenderer.Instance;
    public ContentCodecs Codecs { get; init; } = ContentCodecs.None;
    /// <summary>0..1 as layers are encoded.</summary>
    public IProgress<double>? Progress { get; init; }
    public CancellationToken Cancel { get; init; }
}

/// <summary>
/// Writes a document as the app's format: a valid OpenRaster file with the app's own
/// namespace for everything OpenRaster lacks, a fallback for each, <c>mergedimage.png</c> as
/// the app shows the picture, unknown layer types written back byte for byte, and the same
/// bytes for the same document (no dates, fixed order, names from position, fixed compression).
/// A port of the web documents reference's ora.js; the same document gives the same stack.xml.
///
/// Give it a snapshot (<see cref="LayerDocument.Snapshot"/>, taken on the UI thread at the start
/// of the save) and run it on the thread pool: it never touches the live document.
/// </summary>
public static class OraWriter
{
    public static byte[] Write(LayerDocument doc, OraWriteOptions? options = null)
    {
        using var ms = new MemoryStream();
        Write(doc, ms, options);
        return ms.ToArray();
    }

    public static void Write(LayerDocument doc, Stream output, OraWriteOptions? options = null)
    {
        options ??= new OraWriteOptions();
        new Job(doc, options).Run(output);
    }

    static string Num(double v) => JsMath.Format(JsMath.Round(v * 10000) / 10000);
    static string Int(int v) => v.ToString(CultureInfo.InvariantCulture);
    static KeyValuePair<string, string?> A(string k, string? v) => new(k, v);

    sealed class Job
    {
        readonly LayerDocument _doc;
        readonly OraWriteOptions _o;
        readonly OraWriteCache _cache;
        readonly OraWriteStats _stats;
        readonly int W, H;
        readonly List<ZipEntry> _files = [];
        readonly HashSet<string> _taken = [];
        int _counter;
        string? _empty;
        int _done, _total;

        public Job(LayerDocument doc, OraWriteOptions o)
        {
            _doc = doc; _o = o; _cache = o.Cache ?? new OraWriteCache(); _stats = o.Stats ?? new OraWriteStats();
            W = doc.Width; H = doc.Height;
        }

        string Fresh(string stem, string ext = ".png")
        {
            string name;
            do name = $"data/{stem}-{++_counter}{ext}"; while (_taken.Contains(name));
            _taken.Add(name);
            return name;
        }

        void Add(string name, byte[] data) => _files.Add(new ZipEntry(name, data));

        byte[] EncodePng(byte[] data, int w, int h, int channels)
        {
            string key = OraWriteCache.Hash(data, $"png{channels}:{w}x{h}");
            _cache.Use(key);
            if (_cache.PngByContent.TryGetValue(key, out var b)) return b;
            _stats.PngCompressions++;
            return _cache.PngByContent[key] = Png.Encode(data, w, h, channels);
        }

        OraWriteCache.Encoded Encoded(string key, string sig, Func<(byte[] Bytes, PixelRect Box)> make)
        {
            _cache.Use("n:" + key);
            if (_cache.ByNode.TryGetValue(key, out var hit) && hit.Sig == sig) return hit;
            var (bytes, box) = make();
            _stats.Encoded++;
            return _cache.ByNode[key] = new OraWriteCache.Encoded(sig, bytes, box);
        }

        string EmptyPng()
        {
            if (_empty != null) return _empty;
            _empty = Fresh("empty");
            Add(_empty, EncodePng(new byte[4], 1, 1, 4));
            return _empty;
        }

        static PixelRect StoredBox(IPixelSource? px)
        {
            var b = px?.PaintedBounds() ?? PixelRect.Empty;
            return b.IsEmpty ? new PixelRect(0, 0, 1, 1) : b;     // an empty layer is one transparent pixel
        }

        byte[] Straight(IPixelSource? px, PixelRect b)
        {
            var pm = px == null ? new byte[b.Area * 4] : px.Read(b);
            return Alpha.ToStraight(pm);
        }

        OraWriteCache.Encoded MaskPng(LayerNode n) =>
            Encoded($"{n.Id}/mask", n.Mask!.Version.ToString(CultureInfo.InvariantCulture),
                () => (EncodePng(n.Mask!.ToArray(), W, H, 1), new PixelRect(0, 0, W, H)));

        // A signature that changes whenever anything a node's look alone depends on changes.
        static string Sig(LayerNode n)
        {
            var sb = new StringBuilder();
            void S(LayerNode x)
            {
                sb.Append(x.Id).Append(':').Append(x.SettingsVersion).Append(':').Append(x.Mask?.Version ?? 0);
                switch (x)
                {
                    case RasterLayer r: sb.Append(":p").Append(r.Pixels.Version); break;
                    case ContentLayer c: sb.Append(":c").Append(c.Picture?.Version ?? 0); break;
                    case GroupLayer g:
                        sb.Append(":g").Append(g.Children.Version).Append('(');
                        foreach (var k in g.Children) { S(k); sb.Append(','); }
                        sb.Append(')');
                        break;
                }
            }
            S(n);
            return sb.ToString();
        }

        static IPixelSource? PixelsOf(LayerNode n) => n switch { RasterLayer r => r.Pixels, ContentLayer c => c.Picture, _ => null };

        // How much of each pixel the clipping base covers: its own alpha times its mask (not its opacity).
        float[] Coverage(LayerNode b)
        {
            float[] alpha;
            if (b is GroupLayer g) alpha = _o.Renderer.GroupAlpha(_doc, g);
            else
            {
                alpha = new float[W * H];
                var row = new byte[W * 4];
                var px = PixelsOf(b);
                for (int y = 0; y < H && px != null; y++)
                {
                    px.ReadRow(0, y, row);
                    for (int x = 0; x < W; x++) alpha[y * W + x] = (float)(row[x * 4 + 3] / 255.0);
                }
            }
            var m = b.ActiveMask;
            if (m != null)
            {
                var mr = new byte[W];
                for (int y = 0; y < H; y++)
                {
                    m.ReadRow(0, y, mr);
                    for (int x = 0; x < W; x++) alpha[y * W + x] = (float)(alpha[y * W + x] * (mr[x] / 255.0));
                }
            }
            return alpha;
        }

        // The fallback: the layer's pixels times its mask and its base's coverage, cropped to box.
        byte[] Fallback(IPixelSource? px, Mask? mask, float[]? cov, PixelRect box)
        {
            var pm = px == null ? new byte[box.Area * 4] : px.Read(box);
            var mr = new byte[box.Width];
            for (int y = 0; y < box.Height; y++)
            {
                mask?.ReadRow(box.X, box.Y + y, mr);
                for (int x = 0; x < box.Width; x++)
                {
                    int p = (box.Y + y) * W + box.X + x;
                    double k = (mask != null ? mr[x] / 255.0 : 1) * (cov != null ? cov[p] : 1);
                    int q = (y * box.Width + x) * 4;
                    for (int c = 0; c < 4; c++) pm[q + c] = JsMath.RoundToByte(pm[q + c] * k);
                }
            }
            return Alpha.ToStraight(pm);
        }

        void Tick()
        {
            _o.Cancel.ThrowIfCancellationRequested();
            _o.Progress?.Report(_total == 0 ? 1 : 0.95 * ++_done / _total);
        }

        List<KeyValuePair<string, string?>> Common(LayerNode n, bool visible) =>
            [A("name", n.Name), A("visibility", visible ? "visible" : "hidden"), A("opacity", Num(n.Opacity))];

        void MaskAttrs(LayerNode n, List<KeyValuePair<string, string?>> attrs)
        {
            if (n.Mask == null) return;
            var m = MaskPng(n);
            var name = Fresh("mask"); Add(name, m.Bytes); attrs.Add(A("pw:mask", name));
            if (!n.MaskEnabled) attrs.Add(A("pw:mask-enabled", "false"));
        }

        static void Extras(LayerNode n, List<KeyValuePair<string, string?>> attrs)
        {
            // A content codec's own attributes win over a kept copy of the same name.
            foreach (var (k, v) in n.UnknownAttributes)
                if (!attrs.Any(a => a.Key == "pw:" + k)) attrs.Add(A("pw:" + k, v));
        }

        string WriteNode(LayerNode n, IList<LayerNode> kids, int i, string ind)
        {
            switch (n)
            {
                case GroupLayer g:
                {
                    var body = new List<string>();
                    for (int j = g.Children.Count - 1; j >= 0; j--) body.Add(WriteNode(g.Children[j], g.Children, j, ind + "  "));
                    var attrs = Common(g, g.Visible);
                    attrs.Add(A("composite-op", Ora.CompositeOp(g.Blend)));
                    attrs.Add(A("isolation", g.Isolated ? "isolate" : "auto"));
                    if (Ora.IsInexact(g.Blend)) attrs.Add(A("pw:blend", g.Blend.Name()));
                    MaskAttrs(g, attrs);
                    if (g.Clip) attrs.Add(A("pw:clip", "true"));
                    if (g.Locked) attrs.Add(A("pw:locked", "true"));
                    Extras(g, attrs);
                    Tick();
                    return StackXml.Element("stack", attrs, body, ind);
                }
                case AdjustmentLayer a:
                {
                    var attrs = Common(a, a.Visible);
                    attrs.Add(A("src", EmptyPng()));
                    attrs.Add(A("pw:type", "adjustment"));
                    attrs.Add(A("pw:adjust", a.Settings.ToJson()));
                    MaskAttrs(a, attrs);
                    Extras(a, attrs);
                    Tick();
                    return StackXml.Element("layer", attrs, null, ind);
                }
                case ForeignLayer f:
                {
                    foreach (var (name, data) in f.Files) Add(name, data);
                    string? srcName = f.Attributes.FirstOrDefault(kv => kv.Key == "src").Value;
                    var srcFile = f.Files.FirstOrDefault(kv => kv.Key == srcName).Value;
                    var attrs = new List<KeyValuePair<string, string?>>();
                    foreach (var (k, v) in f.Attributes)
                        attrs.Add(k switch
                        {
                            "name" => A(k, f.Name),
                            "visibility" => A(k, f.Visible ? "visible" : "hidden"),
                            "opacity" => A(k, Num(f.Opacity)),
                            "pw:src-crc" when srcFile != null => A(k, Crc32.ToHex(Crc32.Compute(srcFile))),
                            _ => A(k, v),
                        });
                    foreach (var c in Common(f, f.Visible)) if (!attrs.Any(a => a.Key == c.Key)) attrs.Add(c);
                    Tick();
                    return StackXml.Element("layer", attrs, null, ind);
                }
                default:
                    return WritePixelLayer(n, kids, i, ind);
            }
        }

        // A raster layer, or a content layer with a codec: its picture as OpenRaster's src (baked
        // with its mask and clipping when it has them), and its own data.
        string WritePixelLayer(LayerNode n, IList<LayerNode> kids, int i, string ind)
        {
            var bse = n.Clip ? ReferenceCompositor.ClipBaseOf(kids, i) : null;
            bool shown = n.Visible && (!n.Clip || bse != null);
            var mask = n.ActiveMask;
            bool baked = mask != null || n.Clip;
            var px = PixelsOf(n);
            var content = n as ContentLayer;
            string pv = (px?.Version ?? 0).ToString(CultureInfo.InvariantCulture);

            var own = Encoded($"{n.Id}/pixels", pv, () =>
            {
                var b = StoredBox(px);
                return (EncodePng(Straight(px, b), b.Width, b.Height, 4), b);
            });
            var attrs = Common(n, shown);
            attrs.Add(A("composite-op", Ora.CompositeOp(n.Blend)));
            attrs.Add(A("x", Int(own.Box.X)));
            attrs.Add(A("y", Int(own.Box.Y)));
            byte[] srcBytes;
            if (!baked)
            {
                var name = Fresh("layer"); Add(name, own.Bytes); attrs.Add(A("src", name));
                srcBytes = own.Bytes;
            }
            else
            {
                string sig = $"{pv}|{(mask != null ? mask.Version.ToString(CultureInfo.InvariantCulture) : "-")}|{(bse != null ? Sig(bse) : "-")}";
                var fb = Encoded($"{n.Id}/fallback", sig, () =>
                    (EncodePng(Fallback(px, mask, bse != null ? Coverage(bse) : null, own.Box), own.Box.Width, own.Box.Height, 4), own.Box));
                var src = Fresh("layer");
                Add(src, fb.Bytes);
                attrs.Add(A("src", src));
                if (content == null) { var pix = Fresh("pixels"); Add(pix, own.Bytes); attrs.Add(A("pw:pixels", pix)); }
                srcBytes = fb.Bytes;
            }
            if (content != null)
            {
                var codec = _o.Codecs.Find(content.TypeName)
                    ?? throw new InvalidOperationException($"No codec is registered for \"{content.TypeName}\" layers, so \"{n.Name}\" cannot be saved.");
                attrs.Add(A("pw:type", content.TypeName));
                var ctx = new WriteContext(this);
                codec.Write(content, ctx);
                attrs.AddRange(ctx.Attributes);
            }
            if (baked || content != null) attrs.Add(A("pw:src-crc", Crc32.ToHex(Crc32.Compute(srcBytes))));
            if (Ora.IsInexact(n.Blend)) attrs.Add(A("pw:blend", n.Blend.Name()));
            MaskAttrs(n, attrs);
            if (n.Clip) attrs.Add(A("pw:clip", "true"));
            if (shown != n.Visible) attrs.Add(A("pw:visible", n.Visible ? "true" : "false"));
            if (n.Locked) attrs.Add(A("pw:locked", "true"));
            if (n is RasterLayer { AlphaLock: true }) attrs.Add(A("pw:alpha-lock", "true"));
            Extras(n, attrs);
            Tick();
            return StackXml.Element("layer", attrs, null, ind);
        }

        sealed class WriteContext(Job job) : IContentWriteContext
        {
            public readonly List<KeyValuePair<string, string?>> Attributes = [];
            public int DocumentWidth => job.W;
            public int DocumentHeight => job.H;
            public string AddFile(string stem, string extension, byte[] data)
            {
                var name = job.Fresh(stem, extension); job.Add(name, data); return name;
            }
            public void SetAttribute(string local, string value)
            {
                if (Ora.KnownAttributes.Contains(local)) throw new ArgumentException($"pw:{local} is the format's own attribute.");
                Attributes.Add(A("pw:" + local, value));
            }
        }

        public void Run(Stream output)
        {
            foreach (var n in _doc.Walk()) if (n is ForeignLayer f) foreach (var (name, _) in f.Files) _taken.Add(name);
            _total = _doc.Walk().Count();

            var kids = _doc.Root.Children;
            var body = new List<string>();
            for (int j = kids.Count - 1; j >= 0; j--) body.Add(WriteNode(kids[j], kids, j, "    "));
            if (_doc.Paper is { } paper)
            {
                var p = Encoded("paper", paper.ToHex() + W + "x" + H, () =>
                {
                    var px = new byte[(long)W * H * 4];
                    for (int i = 0; i < W * H; i++) { px[i * 4] = paper.R; px[i * 4 + 1] = paper.G; px[i * 4 + 2] = paper.B; px[i * 4 + 3] = 255; }
                    return (EncodePng(px, W, H, 4), new PixelRect(0, 0, W, H));
                });
                var name = Fresh("paper"); Add(name, p.Bytes);
                body.Add(StackXml.Element("layer",
                    [A("name", "Paper"), A("visibility", "visible"), A("opacity", "1"), A("src", name), A("pw:type", "paper"), A("pw:color", paper.ToHex())],
                    null, "    "));
            }
            string xml = "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n" + StackXml.Element("image",
                [A("version", "0.0.6"), A("w", Int(W)), A("h", Int(H)), A("xmlns:pw", Ora.Namespace), A("pw:version", Int(Ora.FormatVersion))],
                [StackXml.Element("stack", [], body, "  ")]);

            _o.Cancel.ThrowIfCancellationRequested();
            var merged = Alpha.ToStraight(_o.Renderer.RenderDocument(_doc));
            var (thumb, tw, th) = Downscale(merged, W, H, Ora.ThumbnailMax);

            var entries = new List<ZipEntry>
            {
                new("mimetype", Encoding.ASCII.GetBytes(Ora.MimeType), Store: true),
                new("stack.xml", Encoding.UTF8.GetBytes(xml)),
            };
            entries.AddRange(_files);
            entries.Add(new("mergedimage.png", EncodePng(merged, W, H, 4)));
            entries.Add(new("Thumbnails/thumbnail.png", EncodePng(thumb, tw, th, 4)));
            Zip.Write(output, entries, data =>
            {
                string key = OraWriteCache.Hash(data, "zip");
                _cache.Use(key);
                if (_cache.ZipBodyByContent.TryGetValue(key, out var body)) return body;
                return _cache.ZipBodyByContent[key] = Deflate.Raw(data);
            });
            _cache.Prune();
            _o.Progress?.Report(1);
        }
    }

    /// <summary>The thumbnail: a box filter over straight RGBA, weighted by alpha so transparent colors do not leak in.</summary>
    internal static (byte[] Rgba, int W, int H) Downscale(byte[] rgba, int w, int h, int max)
    {
        double s = Math.Min(1, (double)max / Math.Max(w, h));
        int tw = Math.Max(1, (int)JsMath.Round(w * s)), th = Math.Max(1, (int)JsMath.Round(h * s));
        var o = new byte[tw * th * 4];
        for (int ty = 0; ty < th; ty++)
            for (int tx = 0; tx < tw; tx++)
            {
                int xa = (int)Math.Floor((double)tx * w / tw), xb = Math.Max(xa + 1, (int)Math.Floor((double)(tx + 1) * w / tw));
                int ya = (int)Math.Floor((double)ty * h / th), yb = Math.Max(ya + 1, (int)Math.Floor((double)(ty + 1) * h / th));
                double a0 = 0, a1 = 0, a2 = 0, a3 = 0; int k = 0;
                for (int y = ya; y < yb; y++)
                    for (int x = xa; x < xb; x++)
                    {
                        int i = (y * w + x) * 4; double a = rgba[i + 3] / 255.0;
                        a0 += rgba[i] * a; a1 += rgba[i + 1] * a; a2 += rgba[i + 2] * a; a3 += rgba[i + 3]; k++;
                    }
                int q = (ty * tw + tx) * 4; double al = a3 / k;
                o[q + 3] = JsMath.RoundToByte(al);
                if (al != 0)
                {
                    o[q] = (byte)Math.Min(255, JsMath.Round(a0 / k / (al / 255)));
                    o[q + 1] = (byte)Math.Min(255, JsMath.Round(a1 / k / (al / 255)));
                    o[q + 2] = (byte)Math.Min(255, JsMath.Round(a2 / k / (al / 255)));
                }
            }
        return (o, tw, th);
    }
}
