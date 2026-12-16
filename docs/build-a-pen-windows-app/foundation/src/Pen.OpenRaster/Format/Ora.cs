using Pen.Document.Layers;

namespace Pen.OpenRaster.Format;

/// <summary>The format's constants and OpenRaster's names for blend modes.</summary>
public static class Ora
{
    /// <summary>The app's own namespace. Never changes; files are found by this URI, not by the "pw" prefix.</summary>
    public const string Namespace = "https://docs.sevenpens.com/ns/pen-web-app/1";
    /// <summary>pw:version this library writes. Bump when a file uses something older versions would misread.</summary>
    public const int FormatVersion = 1;
    public const string MimeType = "image/openraster";
    public const int ThumbnailMax = 256;

    /// <summary>Attributes of our namespace this version understands; any other is kept and written back.</summary>
    public static readonly IReadOnlySet<string> KnownAttributes = new HashSet<string>
    {
        "version", "type", "blend", "pixels", "mask", "mask-enabled", "clip", "visible", "locked", "alpha-lock", "src-crc", "adjust", "color",
    };

    public static string CompositeOp(BlendMode m) => m switch
    {
        BlendMode.Normal => "svg:src-over",
        BlendMode.Add => "svg:plus",
        BlendMode.Exclusion => "svg:difference",
        _ => "svg:" + m.Name(),
    };

    /// <summary>True when OpenRaster's name is only the nearest: the exact mode is written to pw:blend as well.</summary>
    public static bool IsInexact(BlendMode m) => m is BlendMode.Add or BlendMode.Exclusion;

    /// <summary>OpenRaster's composite-op to ours; false for ones this app lacks (dst-in, other apps' own…).</summary>
    public static bool TryFromCompositeOp(string op, out BlendMode m)
    {
        m = BlendMode.Normal;
        if (op == "svg:src-over") return true;
        if (op == "svg:plus") { m = BlendMode.Add; return true; }
        if (!op.StartsWith("svg:", StringComparison.Ordinal)) return false;
        return BlendModes.TryParse(op[4..], out m) && m is not (BlendMode.Add or BlendMode.Exclusion or BlendMode.Normal);
    }
}
