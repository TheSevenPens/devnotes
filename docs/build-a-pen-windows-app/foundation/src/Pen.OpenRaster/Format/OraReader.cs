using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using Pen.Document;
using Pen.Document.Layers;
using Pen.Document.Masks;
using Pen.Document.Pixels;
using Pen.OpenRaster.Container;
using Pen.OpenRaster.Images;

namespace Pen.OpenRaster.Format;

/// <summary>A file that cannot be opened. The message is written for the artist.</summary>
public sealed class OraFormatException(string message, Exception? inner = null) : Exception(message, inner);

public sealed class OraReadOptions
{
    /// <summary>False reads the file as any other OpenRaster app would, ignoring the app's namespace (checks use it).</summary>
    public bool Extensions { get; init; } = true;
    public ContentCodecs Codecs { get; init; } = ContentCodecs.None;
    /// <summary>Learns the file's encoded pictures and zip entries, so saving it unchanged gives the same bytes.
    /// Pass the cache the document will be saved with.</summary>
    public OraWriteCache? Cache { get; init; }
}

public sealed record OraReadResult(LayerDocument Document, IReadOnlyList<string> Warnings, int FileFormatVersion);

/// <summary>
/// Reads the app's files and other apps' OpenRaster files. Everything is read and checked
/// before the document is built: a damaged file is refused with a message, never opened in part.
/// A port of the web documents reference's readOra, with the same warnings.
/// </summary>
public static class OraReader
{
    public static OraReadResult Read(byte[] bytes, OraReadOptions? options = null)
    {
        options ??= new OraReadOptions();
        List<Zip.ReadEntry> entries;
        try { entries = Zip.Read(bytes); }
        catch (InvalidDataException e) { throw new OraFormatException($"This file is damaged or not an OpenRaster file ({e.Message}).", e); }
        return new Reader(entries, options).Run();
    }

    public static OraReadResult Read(string path, OraReadOptions? options = null) => Read(File.ReadAllBytes(path), options);

    static readonly Regex s_float = new(@"^\s*[+-]?(Infinity|(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?)", RegexOptions.CultureInvariant);
    static readonly Regex s_int = new(@"^\s*[+-]?\d+", RegexOptions.CultureInvariant);

    /// <summary>JavaScript's parseFloat: the longest number at the start, NaN if none.</summary>
    internal static double ParseFloat(string s)
    {
        var m = s_float.Match(s);
        if (!m.Success) return double.NaN;
        var t = m.Value.Trim();
        if (t.EndsWith("Infinity", StringComparison.Ordinal)) return t[0] == '-' ? double.NegativeInfinity : double.PositiveInfinity;
        return double.Parse(t, NumberStyles.Float, CultureInfo.InvariantCulture);
    }

    /// <summary>parseInt(s, 10) || 0.</summary>
    internal static int ParseIntOrZero(string? s)
    {
        if (s == null) return 0;
        var m = s_int.Match(s);
        if (!m.Success) return 0;
        return double.TryParse(m.Value, NumberStyles.Integer, CultureInfo.InvariantCulture, out var v) ? (int)Math.Clamp(v, int.MinValue, int.MaxValue) : 0;
    }

    /// <summary>Number(s) for the picture size: whole string, whitespace allowed around it.</summary>
    static double ParseNumber(string? s)
    {
        if (s == null) return double.NaN;
        var t = s.Trim();
        if (t.Length == 0) return 0;
        return double.TryParse(t, NumberStyles.Float, CultureInfo.InvariantCulture, out var v) ? v : double.NaN;
    }

    sealed class Reader
    {
        readonly List<Zip.ReadEntry> _entries;
        readonly Dictionary<string, Zip.ReadEntry> _byName = new(StringComparer.Ordinal);
        readonly OraReadOptions _o;
        readonly List<string> _warnings = [];
        int W, H;
        bool _ours;
        int _version;
        Rgb8? _paper;

        public Reader(List<Zip.ReadEntry> entries, OraReadOptions o)
        {
            _entries = entries; _o = o;
            foreach (var e in entries) _byName[e.Name] = e;
        }

        static string Text(byte[] d) => Encoding.UTF8.GetString(d);

        public OraReadResult Run()
        {
            if (_entries.Count == 0 || _entries[0].Name != "mimetype" || Text(_entries[0].Data) != Ora.MimeType)
                if (!_byName.ContainsKey("stack.xml")) throw new OraFormatException("This is not an OpenRaster file.");
            if (!_byName.TryGetValue("stack.xml", out var stack)) throw new OraFormatException("This file has no stack.xml.");
            XmlElementNode root;
            try { root = StackXml.Parse(stack.Data); }
            catch (Exception e) when (e is System.Xml.XmlException or InvalidOperationException) { throw new OraFormatException($"stack.xml is damaged ({e.Message}).", e); }
            if (root.Name != "image") throw new OraFormatException("stack.xml has no <image>.");
            double w = ParseNumber(root.Attr("w")), h = ParseNumber(root.Attr("h"));
            if (!(w == Math.Floor(w) && h == Math.Floor(h) && w > 0 && h > 0)) throw new OraFormatException("The picture size in stack.xml is not valid.");
            if (w > LayerDocument.MaxSide || h > LayerDocument.MaxSide)
                throw new OraFormatException($"The picture is {w} × {h} pixels; this app opens up to {LayerDocument.MaxSide} on each side.");
            W = (int)w; H = (int)h;

            var ver = _o.Extensions ? root.Ns(Ora.Namespace, "version") : null;
            _ours = ver != null;
            if (_ours)
            {
                var v = ParseNumber(ver);
                _version = double.IsNaN(v) ? 0 : (int)v;
                if (v > Ora.FormatVersion)
                    _warnings.Add($"This file was saved by a newer version of the app (format {ver}). Parts this version does not know are kept as they are.");
            }

            var top = root.Children.FirstOrDefault(c => c.Name == "stack") ?? throw new OraFormatException("stack.xml has no layers.");
            var children = ReadStack(top);
            var doc = new LayerDocument(W, H, _paper);
            foreach (var c in children) doc.Root.Children.Add(c);

            if (_o.Cache is { } cache)
                foreach (var e in _entries)
                {
                    if (!e.Store) cache.ZipBodyByContent[OraWriteCache.Hash(e.Data, "zip")] = e.Body;
                    // Pictures not decoded above (mergedimage.png, the thumbnail, adjustments' empty src): learn them
                    // too, so a document saved unchanged gives them back byte for byte.
                    if (e.Name.EndsWith(".png", StringComparison.Ordinal) && !_decoded.Contains(e.Name))
                        try { PngAt(e.Name); } catch (OraFormatException) { }
                }
            return new OraReadResult(doc, _warnings, _version);
        }

        string? Own(XmlElementNode el, string k) => _ours ? el.Ns(Ora.Namespace, k) : null;

        byte[] FileBytes(string name) =>
            _byName.TryGetValue(name, out var e) ? e.Data : throw new OraFormatException($"This file is missing {name}.");

        readonly HashSet<string> _decoded = [];

        DecodedPng PngAt(string name)
        {
            _decoded.Add(name);
            var b = FileBytes(name);
            DecodedPng d;
            try { d = Png.Decode(b); }
            catch (InvalidDataException e) { throw new OraFormatException($"{name} is damaged ({e.Message}).", e); }
            if (_o.Cache is { } cache)
            {
                cache.PngByContent[OraWriteCache.Hash(d.Rgba, $"png4:{d.Width}x{d.Height}")] = b;
                if (d.Grey != null) cache.PngByContent[OraWriteCache.Hash(d.Grey, $"png1:{d.Width}x{d.Height}")] = b;
            }
            return d;
        }

        Mask? MaskOf(XmlElementNode el)
        {
            var name = Own(el, "mask");
            if (name == null) return null;
            var d = PngAt(name);
            if (d.Width != W || d.Height != H || d.Grey == null) throw new OraFormatException($"{name} is not a {W} × {H} grey mask.");
            return Mask.FromArray(W, H, d.Grey);
        }

        BlendMode BlendOf(XmlElementNode el)
        {
            var b = Own(el, "blend");
            if (b != null && BlendModes.TryParse(b, out var mode)) return mode;
            var op = el.Attr("composite-op") ?? "svg:src-over";
            if (Ora.TryFromCompositeOp(op, out var m)) return m;
            _warnings.Add($"\"{el.Attr("name") ?? ""}\" uses {op}, which this app does not have; it is shown as Normal.");
            return BlendMode.Normal;
        }

        List<KeyValuePair<string, string>> Extra(XmlElementNode el)
        {
            var out_ = new List<KeyValuePair<string, string>>();
            if (!_ours) return out_;
            foreach (var (p, u) in el.Scope)
                if (u == Ora.Namespace)
                    foreach (var (k, v) in el.Attributes)
                        if (k.StartsWith(p + ":", StringComparison.Ordinal) && !Ora.KnownAttributes.Contains(k[(p.Length + 1)..]))
                            out_.Add(new(k[(p.Length + 1)..], v));
            return out_;
        }

        void Settings(LayerNode n, XmlElementNode el)
        {
            var vis = Own(el, "visible");
            n.Visible = vis != null ? vis == "true" : el.Attr("visibility") != "hidden";
            double op = ParseFloat(el.Attr("opacity") ?? "1");
            n.Opacity = double.IsFinite(op) ? Math.Clamp(op, 0, 1) : 1;
            n.Locked = Own(el, "locked") == "true";
            n.UnknownAttributes.AddRange(Extra(el));
            if (Own(el, "mask-enabled") == "false") n.MaskEnabled = false;
        }

        // A PNG placed at x, y in a document-sized, premultiplied layer. Layers have fixed edges,
        // so anything outside is cut off, with a warning.
        TiledPixels Place(string name, XmlElementNode el)
        {
            var d = PngAt(name);
            int x = ParseIntOrZero(el.Attr("x")), y = ParseIntOrZero(el.Attr("y"));
            var pm = Alpha.ToPremultiplied(d.Rgba);
            var px = new TiledPixels(W, H);
            long lost = 0;
            for (int j = 0; j < d.Height; j++)
            {
                int Y = y + j;
                for (int i = 0; i < d.Width; i++)
                {
                    int X = x + i;
                    if ((X < 0 || Y < 0 || X >= W || Y >= H) && pm[((long)j * d.Width + i) * 4 + 3] != 0) lost++;
                }
                if (Y < 0 || Y >= H) continue;
                int from = Math.Max(0, -x), to = Math.Min(d.Width, W - x);
                if (to > from) px.WriteRow(x + from, Y, pm.AsSpan((j * d.Width + from) * 4, (to - from) * 4));
            }
            if (lost > 0) _warnings.Add($"\"{el.Attr("name") ?? ""}\" has {lost} pixels outside the canvas; they were cut off.");
            return px;
        }

        bool SrcEditedElsewhere(XmlElementNode c)
        {
            var crc = Own(c, "src-crc");
            return crc != null && Crc32.ToHex(Crc32.Compute(FileBytes(c.Attr("src")!))) != crc;
        }

        List<LayerNode> ReadStack(XmlElementNode el)
        {
            var out_ = new List<LayerNode>();
            foreach (var c in el.Children)
            {
                string name = c.Attr("name") ?? "";
                if (c.Name == "stack")
                {
                    var kids = ReadStack(c);
                    var g = new GroupLayer(name, kids);
                    Settings(g, c);
                    g.Blend = BlendOf(c);
                    g.Isolated = c.Attr("isolation") != "auto";
                    g.Mask = MaskOf(c);
                    g.Clip = Own(c, "clip") == "true";
                    out_.Add(g);
                }
                else if (c.Name == "layer")
                {
                    var src = c.Attr("src") ?? throw new OraFormatException($"Layer \"{name}\" has no src.");
                    var type = Own(c, "type");
                    if (type == "paper")
                    {
                        try { _paper = Rgb8.FromHex(Own(c, "color") ?? ""); }
                        catch (FormatException) { throw new OraFormatException($"The paper's color in stack.xml is not valid."); }
                        FileBytes(src);
                        continue;
                    }
                    if (type == "adjustment")
                    {
                        Adjustment adj;
                        try { adj = Adjustment.FromJson(Own(c, "adjust") ?? ""); }
                        catch (FormatException e) { throw new OraFormatException($"The settings of adjustment layer \"{name}\" are damaged ({e.Message}).", e); }
                        if (!Compositing_IsKnown(adj.Kind))
                            _warnings.Add($"\"{name}\" is a {adj.Kind} adjustment, which this version does not have; it changes nothing, and is saved back as it is.");
                        var a = new AdjustmentLayer(name, adj);
                        Settings(a, c);
                        a.Mask = MaskOf(c);
                        FileBytes(src);
                        out_.Add(a);
                        continue;
                    }
                    if (type != null)
                    {
                        var codec = _o.Codecs.Find(type);
                        if (codec != null) { ReadContent(c, name, type, codec, out_); continue; }
                        ReadForeign(c, name, type, out_);
                        continue;
                    }
                    string pixels = Own(c, "pixels") ?? src;
                    var mask = MaskOf(c);
                    bool clip = Own(c, "clip") == "true";
                    var r = new RasterLayer(name, W, H);
                    Settings(r, c);
                    if (SrcEditedElsewhere(c))
                    {
                        _warnings.Add($"\"{name}\" was changed in another app; its mask and clipping were applied to it there and are no longer separate.");
                        pixels = src; mask = null; clip = false; r.Visible = c.Attr("visibility") != "hidden";
                        r.MaskEnabled = true;
                    }
                    r.Pixels = Place(pixels, c);
                    r.Blend = BlendOf(c);
                    r.Mask = mask;
                    r.Clip = clip;
                    r.AlphaLock = Own(c, "alpha-lock") == "true";
                    out_.Add(r);
                }
                // Other elements (OpenRaster's <text>, other apps' own) are skipped.
            }
            out_.Reverse();       // OpenRaster lists the top first; the tree keeps the bottom first.
            return out_;
        }

        static bool Compositing_IsKnown(string kind) => Document.Compositing.Adjust.IsKnown(kind);

        RasterLayer EditedElsewhereLayer(XmlElementNode c, string name)
        {
            var l = new RasterLayer($"{name} (edited elsewhere)", Place(c.Attr("src")!, c));
            Settings(l, c);
            l.UnknownAttributes.Clear();
            l.Visible = false; l.Locked = false;
            l.Blend = BlendOf(c);
            return l;
        }

        // A type from a later version: show its picture, keep everything, change nothing.
        void ReadForeign(XmlElementNode c, string name, string type, List<LayerNode> out_)
        {
            var files = new List<KeyValuePair<string, byte[]>>();
            foreach (var (_, v) in c.Attributes)
                if (v != "stack.xml" && _byName.TryGetValue(v, out var e) && !files.Any(f => f.Key == v)) files.Add(new(v, e.Data));
            // Its attributes in order: OpenRaster's, and ours under our usual prefix. Other namespaces' are dropped.
            var attrs = new List<KeyValuePair<string, string>>();
            foreach (var (k, v) in c.Attributes)
            {
                int colon = k.IndexOf(':');
                if (colon < 0) attrs.Add(new(k, v));
                else
                {
                    string p = k[..colon], local = k[(colon + 1)..];
                    if (p != "xmlns" && c.Scope.TryGetValue(p, out var u) && u == Ora.Namespace) attrs.Add(new("pw:" + local, v));
                }
            }
            _warnings.Add($"\"{name}\" is a {type} layer, which this version cannot edit. It is shown, locked, and saved back unchanged.");
            if (SrcEditedElsewhere(c))
            {
                _warnings.Add($"\"{name}\" was painted on in another app. Its {type} data is kept unchanged; the other app's picture is in the hidden layer \"{name} (edited elsewhere)\" above it.");
                out_.Add(EditedElsewhereLayer(c, name));
            }
            var f = new ForeignLayer(name, type, attrs, files, Place(c.Attr("src")!, c));
            Settings(f, c);
            f.Locked = true;
            f.Blend = BlendOf(c);
            out_.Add(f);
        }

        void ReadContent(XmlElementNode c, string name, string type, IContentLayerCodec codec, List<LayerNode> out_)
        {
            var picture = Place(c.Attr("src")!, c);
            ContentLayer layer;
            var ctx = new ReadContext(this, c, name, picture);
            try { layer = codec.Read(ctx); }
            catch (FormatException e) { throw new OraFormatException($"The {type} data of \"{name}\" is damaged ({e.Message}).", e); }
            // Data from a later version of the codec: keep the layer whole, as an unknown type is kept.
            catch (NotSupportedException) { ReadForeign(c, name, type, out_); return; }
            if (SrcEditedElsewhere(c))
            {
                _warnings.Add($"\"{name}\" was painted on in another app. Its {type} data is kept unchanged; the other app's picture is in the hidden layer \"{name} (edited elsewhere)\" above it.");
                out_.Add(EditedElsewhereLayer(c, name));
            }
            layer.Name = name;
            Settings(layer, c);
            layer.UnknownAttributes.RemoveAll(a => ctx.Asked.Contains(a.Key));   // the codec's own, written again by it
            layer.Blend = BlendOf(c);
            layer.Mask = MaskOf(c);
            layer.Clip = Own(c, "clip") == "true";
            layer.Picture ??= picture;
            out_.Add(layer);
        }

        sealed class ReadContext(Reader r, XmlElementNode el, string name, IPixelSource picture) : IContentReadContext
        {
            public int DocumentWidth => r.W;
            public int DocumentHeight => r.H;
            public string Name => name;
            public readonly HashSet<string> Asked = [];
            public string? Attribute(string local) { Asked.Add(local); return r.Own(el, local); }
            public byte[] File(string n) => r.FileBytes(n);
            public IPixelSource Picture => picture;
            public int FileFormatVersion => r._version;
            public void Warn(string message) => r._warnings.Add(message);
        }
    }
}
