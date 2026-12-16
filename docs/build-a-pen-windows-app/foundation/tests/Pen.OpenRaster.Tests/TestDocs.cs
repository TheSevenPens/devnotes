using System.Text;
using System.Text.Json.Nodes;
using Pen.Document;
using Pen.Document.Compositing;
using Pen.Document.Layers;
using Pen.Document.Masks;
using Pen.Document.Pixels;

namespace Pen.OpenRaster.Tests;

/// <summary>Test documents, built the same way as the web reference's checks build theirs.</summary>
public static class TestDocs
{
    public static string Fixture(string name) => Path.Combine(AppContext.BaseDirectory, "Fixtures", "web", name);

    /// <summary>A rectangle of straight color [r, g, b, a] (0..255), premultiplied, as test.mjs's fill().</summary>
    public static RasterLayer Fill(RasterLayer l, int r, int g, int b, int a, int x0, int y0, int x1, int y1)
    {
        var s = l.Surface;
        x1 = Math.Min(x1, s.Width); y1 = Math.Min(y1, s.Height);
        byte pr = JsMath.RoundToByte(r * a / 255.0), pg = JsMath.RoundToByte(g * a / 255.0), pb = JsMath.RoundToByte(b * a / 255.0);
        s.Fill(PixelRect.FromEdges(x0, y0, x1, y1), pr, pg, pb, (byte)a);
        return l;
    }

    static RasterLayer L(string name, int w, int h, Action<RasterLayer>? set = null) { var l = new RasterLayer(name, w, h); set?.Invoke(l); return l; }

    /// <summary>test.mjs's everything(): every blend mode, both kinds of group, clipping to a layer and to a group,
    /// masks on a layer, a group and an adjustment, every adjustment kind, hidden layers, locks, an empty layer.</summary>
    public static LayerDocument Everything(int W = 48, int H = 36, bool adjustments = true, bool groupExtras = true, bool inexact = true)
    {
        var d = new LayerDocument(W, H, new Rgb8(250, 245, 230));
        var flats = Fill(L("Flats", W, H), 200, 120, 60, 255, 6, 4, 40, 32);
        var shade = Fill(L("Shade", W, H, l => { l.Clip = true; l.Blend = BlendMode.Multiply; l.Opacity = 0.7; }), 40, 40, 160, 200, 20, 0, 48, 36);
        var light = Fill(L("Light", W, H, l => { l.Clip = true; l.Blend = BlendMode.Screen; }), 255, 255, 200, 128, 0, 0, 14, 36);
        light.Mask = new Mask(W, H, 255); light.Mask.FillRect(new PixelRect(0, 0, W, 10), 64);
        var g = new GroupLayer("Colors", [flats, shade, light]) { Opacity = 0.9 };
        if (groupExtras) { g.Mask = new Mask(W, H, 255); g.Mask.FillRect(PixelRect.FromEdges(0, 30, W, H), 0); }
        var pass = new GroupLayer("Pass", [Fill(L("Glow", W, H, l => l.Blend = BlendMode.Overlay), 255, 0, 0, 160, 10, 10, 30, 20)]) { Isolated = false, Opacity = 0.8 };
        var modes = BlendModes.MenuOrder.Where(m => inexact || (m != BlendMode.Add && m != BlendMode.Exclusion)).ToList();
        var stripes = modes.Select((m, i) => Fill(L($"Mode {m.Name()}", W, H, l => { l.Blend = m; l.Locked = i == 2; l.AlphaLock = i == 3; }),
            i * 53 % 256, i * 97 % 256, i * 31 % 256, 200, i * 2, 2, i * 2 + 2, 34));
        var kids = new List<LayerNode> { g, pass };
        kids.AddRange(stripes);
        kids.Add(L("Empty", W, H));
        kids.Add(Fill(L("Hidden", W, H, l => l.Visible = false), 0, 255, 0, 255, 0, 0, 5, 5));
        if (groupExtras) kids.Add(new GroupLayer("Clipped group", [Fill(L("In it", W, H), 0, 0, 0, 255, 0, 16, 48, 20)]) { Clip = true });
        if (adjustments)
        {
            var hsl = new AdjustmentLayer("Hue", Adjustment.Hsl(40, -0.2, 0.1)) { Mask = new Mask(W, H, 255) };
            hsl.Mask.FillRect(new PixelRect(0, 0, W, 18), 128);
            kids.Add(hsl);
            kids.Add(new AdjustmentLayer("Levels", Adjustment.Levels(0.1, 0.9, 1.2, 0, 1)) { Opacity = 0.5 });
            kids.Add(new AdjustmentLayer("Invert", Adjustment.Invert()) { Visible = false });
        }
        var off = Fill(L("Mask off", W, H), 90, 200, 90, 200, 30, 20, 44, 30);
        off.Mask = new Mask(W, H, 0); off.MaskEnabled = false;
        kids.Add(off);
        kids.Add(Fill(L("Ink", W, H), 20, 20, 20, 255, 3, 17, 45, 19));
        foreach (var k in kids) d.Root.Children.Add(k);
        return d;
    }

    /// <summary>The tree as text, as the web fixtures list it: kind, settings, mask and pixels, node by node.</summary>
    public static string Shape(LayerDocument d) =>
        new JsonObject { ["width"] = d.Width, ["height"] = d.Height, ["paper"] = Paper(d.Paper), ["children"] = Nodes(d.Root.Children) }.ToJsonString();

    static JsonNode? Paper(Rgb8? p) => p is { } c ? new JsonArray(c.R, c.G, c.B) : null;

    static JsonArray Nodes(IEnumerable<LayerNode> ns) => new(ns.Select(n => (JsonNode)Node(n)).ToArray());

    static JsonObject Node(LayerNode n) => new()
    {
        ["kind"] = n switch { GroupLayer => "group", AdjustmentLayer => "adjustment", _ => "layer" },
        ["name"] = n.Name, ["visible"] = n.Visible, ["opacity"] = n.Opacity,
        ["blend"] = n is AdjustmentLayer ? null : n.Blend.Name(),
        ["clip"] = n.Clip, ["isolated"] = n is GroupLayer g ? g.Isolated : null,
        ["locked"] = n.Locked, ["alphaLock"] = n is RasterLayer { AlphaLock: true },
        ["maskEnabled"] = n.MaskEnabled,
        ["adjust"] = n is AdjustmentLayer a ? a.Settings.ToJson() : null,
        ["foreign"] = n is ForeignLayer f ? f.TypeName : null,
        ["mask"] = n.Mask != null ? Convert.ToBase64String(n.Mask.ToArray()) : null,
        ["px"] = n switch { RasterLayer r => Convert.ToBase64String(r.Pixels.ReadAll()), ContentLayer c when c.Picture != null => Convert.ToBase64String(c.Picture.ReadAll()), _ => null },
        ["children"] = n is GroupLayer gg ? Nodes(gg.Children) : null,
    };

    /// <summary>The same tree from a web fixture's JSON, normalized the same way (the web keeps adjustment blend as undefined).</summary>
    public static string ShapeFromFixture(JsonNode j)
    {
        JsonObject N(JsonNode n) => new()
        {
            ["kind"] = (string)n["kind"]!, ["name"] = (string)n["name"]!, ["visible"] = (bool)n["visible"]!, ["opacity"] = (double)n["opacity"]!,
            ["blend"] = (string)n["kind"]! == "adjustment" ? null : (string?)n["blend"] ?? "normal",
            ["clip"] = (bool)n["clip"]!, ["isolated"] = (string)n["kind"]! == "group" ? (bool?)n["isolated"] ?? true : null,
            ["locked"] = (bool)n["locked"]!, ["alphaLock"] = (bool)n["alphaLock"]!, ["maskEnabled"] = (bool)n["maskEnabled"]!,
            ["adjust"] = (string?)n["adjust"], ["foreign"] = (string?)n["foreign"], ["mask"] = (string?)n["mask"], ["px"] = (string?)n["px"],
            ["children"] = n["children"] is JsonArray c ? new JsonArray(c.Select(x => (JsonNode)N(x!)).ToArray()) : null,
        };
        return new JsonObject
        {
            ["width"] = (int)j["width"]!, ["height"] = (int)j["height"]!, ["paper"] = j["paper"]?.DeepClone(),
            ["children"] = new JsonArray(j["children"]!.AsArray().Select(x => (JsonNode)N(x!)).ToArray()),
        }.ToJsonString();
    }

    public static byte[] Picture(LayerDocument d) => ReferenceCompositor.RenderBytes(d);

    public static int MaxDiff(byte[] a, byte[] b)
    {
        if (a.Length != b.Length) return int.MaxValue;
        int m = 0; for (int i = 0; i < a.Length; i++) m = Math.Max(m, Math.Abs(a[i] - b[i]));
        return m;
    }

    public static string Text(byte[] b) => Encoding.UTF8.GetString(b);
}
