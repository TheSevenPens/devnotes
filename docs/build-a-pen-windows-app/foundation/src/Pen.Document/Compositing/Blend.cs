using Pen.Document.Layers;

namespace Pen.Document.Compositing;

/// <summary>
/// Blend functions B(cb, cs) on straight colors 0..1, from W3C Compositing and Blending
/// Level 1 (Add is painting apps' linear dodge). A port of the web compositing reference's
/// blend.js, operation for operation, so the two give the same numbers.
/// </summary>
public static class Blend
{
    static double Multiply(double cb, double cs) => cb * cs;
    static double ScreenF(double cb, double cs) => cb + cs - cb * cs;
    static double HardLightF(double cb, double cs) => cs <= 0.5 ? Multiply(cb, 2 * cs) : ScreenF(cb, 2 * cs - 1);
    static double SoftD(double cb) => cb <= 0.25 ? ((16 * cb - 12) * cb + 4) * cb : Math.Sqrt(cb);

    public static double Separable(BlendMode m, double cb, double cs) => m switch
    {
        BlendMode.Normal => cs,
        BlendMode.Multiply => Multiply(cb, cs),
        BlendMode.Darken => Math.Min(cb, cs),
        BlendMode.ColorBurn => cb >= 1 ? 1 : cs <= 0 ? 0 : 1 - Math.Min(1, (1 - cb) / cs),
        BlendMode.Screen => ScreenF(cb, cs),
        BlendMode.Lighten => Math.Max(cb, cs),
        BlendMode.ColorDodge => cb <= 0 ? 0 : cs >= 1 ? 1 : Math.Min(1, cb / (1 - cs)),
        BlendMode.Add => Math.Min(1, cb + cs),
        BlendMode.Overlay => HardLightF(cs, cb),
        BlendMode.SoftLight => cs <= 0.5 ? cb - (1 - 2 * cs) * cb * (1 - cb) : cb + (2 * cs - 1) * (SoftD(cb) - cb),
        BlendMode.HardLight => HardLightF(cb, cs),
        BlendMode.Difference => Math.Abs(cb - cs),
        BlendMode.Exclusion => cb + cs - 2 * cb * cs,
        _ => throw new ArgumentOutOfRangeException(nameof(m), m, "not a separable mode"),
    };

    public static bool IsSeparable(BlendMode m) => m < BlendMode.Hue;

    public static double Lum(double r, double g, double b) => 0.3 * r + 0.59 * g + 0.11 * b;

    static (double, double, double) ClipColor(double r, double g, double b)
    {
        double l = Lum(r, g, b), n = Math.Min(Math.Min(r, g), b), x = Math.Max(Math.Max(r, g), b);
        if (n < 0) { r = l + (r - l) * l / (l - n); g = l + (g - l) * l / (l - n); b = l + (b - l) * l / (l - n); }
        if (x > 1) { r = l + (r - l) * (1 - l) / (x - l); g = l + (g - l) * (1 - l) / (x - l); b = l + (b - l) * (1 - l) / (x - l); }
        return (r, g, b);
    }

    static (double, double, double) SetLum((double r, double g, double b) c, double l)
    {
        double d = l - Lum(c.r, c.g, c.b);
        return ClipColor(c.r + d, c.g + d, c.b + d);
    }

    static double Sat((double r, double g, double b) c) => Math.Max(Math.Max(c.r, c.g), c.b) - Math.Min(Math.Min(c.r, c.g), c.b);

    static (double, double, double) SetSat((double r, double g, double b) c, double s)
    {
        Span<double> v = [c.r, c.g, c.b];
        Span<int> idx = [0, 1, 2];
        // A stable sort by value, as JavaScript's Array.prototype.sort is.
        for (int i = 1; i < 3; i++) for (int j = i; j > 0 && v[idx[j - 1]] > v[idx[j]]; j--) (idx[j - 1], idx[j]) = (idx[j], idx[j - 1]);
        int lo = idx[0], mid = idx[1], hi = idx[2];
        Span<double> o = [0, 0, 0];
        if (v[hi] > v[lo]) { o[mid] = (v[mid] - v[lo]) * s / (v[hi] - v[lo]); o[hi] = s; }
        o[lo] = 0;
        return (o[0], o[1], o[2]);
    }

    /// <summary>B(cb, cs) for three channels.</summary>
    public static (double R, double G, double B) Apply(BlendMode m, (double r, double g, double b) cb, (double r, double g, double b) cs)
    {
        if (IsSeparable(m)) return (Separable(m, cb.r, cs.r), Separable(m, cb.g, cs.g), Separable(m, cb.b, cs.b));
        return m switch
        {
            BlendMode.Hue => SetLum(SetSat(cs, Sat(cb)), Lum(cb.r, cb.g, cb.b)),
            BlendMode.Saturation => SetLum(SetSat(cb, Sat(cs)), Lum(cb.r, cb.g, cb.b)),
            BlendMode.Color => SetLum(cs, Lum(cb.r, cb.g, cb.b)),
            BlendMode.Luminosity => SetLum(cb, Lum(cs.r, cs.g, cs.b)),
            _ => throw new ArgumentOutOfRangeException(nameof(m)),
        };
    }
}

/// <summary>Adjustment layers' color changes: a port of the web reference's adjust.js.</summary>
public static class Adjust
{
    /// <summary>True for the kinds this version can apply; others change nothing.</summary>
    public static bool IsKnown(string kind) => kind is "invert" or "hsl" or "levels";

    public static (double R, double G, double B) Color(Adjustment adj, double r, double g, double b)
    {
        switch (adj.Kind)
        {
            case "invert": return (1 - r, 1 - g, 1 - b);
            case "levels":
            {
                double inB = adj.Get("inBlack"), inW = adj.Get("inWhite"), gamma = adj.Get("gamma"), oB = adj.Get("outBlack"), oW = adj.Get("outWhite");
                double F(double v) { double t = Math.Min(1, Math.Max(0, (v - inB) / (inW - inB))); return oB + Math.Pow(t, 1 / gamma) * (oW - oB); }
                return (F(r), F(g), F(b));
            }
            case "hsl":
            {
                var (h, s, l) = RgbToHsl(r, g, b);
                h = ((h + adj.Get("hue")) % 360 + 360) % 360;
                s = Math.Min(1, Math.Max(0, s * (1 + adj.Get("saturation"))));
                double L = adj.Get("lightness");
                l = L >= 0 ? l + (1 - l) * L : l * (1 + L);
                return HslToRgb(h, s, l);
            }
            default: return (r, g, b);
        }
    }

    /// <summary>Changes the premultiplied pixel at pic[q..q+3] with strength k.</summary>
    public static void Apply(Adjustment adj, float[] pic, int q, double k)
    {
        double a = pic[q + 3];
        if (!(a > 0)) return;
        double r = pic[q] / a, g = pic[q + 1] / a, b = pic[q + 2] / a;
        var d = Color(adj, r, g, b);
        pic[q] = (float)((r + (d.R - r) * k) * a);
        pic[q + 1] = (float)((g + (d.G - g) * k) * a);
        pic[q + 2] = (float)((b + (d.B - b) * k) * a);
    }

    public static (double H, double S, double L) RgbToHsl(double r, double g, double b)
    {
        double x = Math.Max(Math.Max(r, g), b), n = Math.Min(Math.Min(r, g), b), l = (x + n) / 2, d = x - n;
        if (d == 0) return (0, 0, l);
        double s = d / (1 - Math.Abs(2 * l - 1));
        double h = x == r ? ((g - b) / d) % 6 : x == g ? (b - r) / d + 2 : (r - g) / d + 4;
        return ((h * 60 + 360) % 360, s, l);
    }

    public static (double R, double G, double B) HslToRgb(double h, double s, double l)
    {
        double c = (1 - Math.Abs(2 * l - 1)) * s, hp = h / 60, x = c * (1 - Math.Abs(hp % 2 - 1)), m = l - c / 2;
        var (r, g, b) = hp < 1 ? (c, x, 0.0) : hp < 2 ? (x, c, 0.0) : hp < 3 ? (0.0, c, x) : hp < 4 ? (0.0, x, c) : hp < 5 ? (x, 0.0, c) : (c, 0.0, x);
        return (r + m, g + m, b + m);
    }
}
