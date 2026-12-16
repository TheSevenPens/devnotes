namespace Pen.Document.Layers;

/// <summary>The blend modes of the guide's compositing page (W3C Compositing and Blending, plus Add).</summary>
public enum BlendMode
{
    Normal, Multiply, Darken, ColorBurn, Screen, Lighten, ColorDodge, Add,
    Overlay, SoftLight, HardLight, Difference, Exclusion, Hue, Saturation, Color, Luminosity,
}

public static class BlendModes
{
    static readonly string[] s_names =
    [
        "normal", "multiply", "darken", "color-burn", "screen", "lighten", "color-dodge", "add",
        "overlay", "soft-light", "hard-light", "difference", "exclusion", "hue", "saturation", "color", "luminosity",
    ];

    /// <summary>The order a blend menu shows them in (as the web reference's MODES).</summary>
    public static readonly IReadOnlyList<BlendMode> MenuOrder =
    [
        BlendMode.Normal,
        BlendMode.Multiply, BlendMode.Darken, BlendMode.ColorBurn,
        BlendMode.Screen, BlendMode.Lighten, BlendMode.ColorDodge, BlendMode.Add,
        BlendMode.Overlay, BlendMode.SoftLight, BlendMode.HardLight,
        BlendMode.Difference, BlendMode.Exclusion,
        BlendMode.Hue, BlendMode.Saturation, BlendMode.Color, BlendMode.Luminosity,
    ];

    /// <summary>The mode's name as the web reference and the file's pw:blend use it ("color-burn").</summary>
    public static string Name(this BlendMode m) => s_names[(int)m];

    public static bool TryParse(string name, out BlendMode mode)
    {
        int i = Array.IndexOf(s_names, name);
        mode = i < 0 ? BlendMode.Normal : (BlendMode)i;
        return i >= 0;
    }
}
