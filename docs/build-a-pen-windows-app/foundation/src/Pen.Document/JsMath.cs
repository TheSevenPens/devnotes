using System.Globalization;
using System.Text;

namespace Pen.Document;

/// <summary>
/// Rounding and number formatting exactly as JavaScript does them, so files written here
/// match the web reference's byte for byte (the same documents, the same stack.xml, the same
/// vector data files), and pixels round the same way in both apps.
/// </summary>
public static class JsMath
{
    /// <summary>JavaScript's Math.round: the nearest integer, halves towards +∞.</summary>
    public static double Round(double x)
    {
        if (double.IsNaN(x) || double.IsInfinity(x)) return x;
        double f = Math.Floor(x);
        return x - f >= 0.5 ? f + 1 : f;
    }

    /// <summary>Math.round, then clamped to 0..255, as storing into a Uint8ClampedArray.</summary>
    public static byte RoundToByte(double x)
    {
        if (double.IsNaN(x)) return 0;
        double r = Round(x);
        return r <= 0 ? (byte)0 : r >= 255 ? (byte)255 : (byte)r;
    }

    /// <summary>JavaScript's String(number): shortest round-trip digits, its rules for exponents.</summary>
    public static string Format(double v)
    {
        if (double.IsNaN(v)) return "NaN";
        if (double.IsPositiveInfinity(v)) return "Infinity";
        if (double.IsNegativeInfinity(v)) return "-Infinity";
        if (v == 0) return "0";                      // -0 too
        var sb = new StringBuilder();
        if (v < 0) { sb.Append('-'); v = -v; }
        // .NET's "R" gives the shortest round-trip digits; take them apart into digits and exponent.
        string shortest = v.ToString("R", CultureInfo.InvariantCulture);
        string mant; int exp;
        int e = shortest.IndexOfAny(['E', 'e']);
        if (e >= 0) { mant = shortest[..e]; exp = int.Parse(shortest[(e + 1)..], CultureInfo.InvariantCulture); }
        else { mant = shortest; exp = 0; }
        int dot = mant.IndexOf('.');
        string intPart = dot >= 0 ? mant[..dot] : mant, frac = dot >= 0 ? mant[(dot + 1)..] : "";
        string digits = (intPart + frac).TrimStart('0');
        int lead = (intPart + frac).Length - digits.Length;     // leading zeros removed
        // value = 0.d1d2d3… × 10^n, with n = position of the decimal point relative to the first digit
        int n = intPart.Length - lead + exp;
        digits = digits.TrimEnd('0');
        int k = digits.Length;
        if (k <= n && n <= 21) { sb.Append(digits).Append('0', n - k); }
        else if (0 < n && n <= 21) { sb.Append(digits, 0, n).Append('.').Append(digits, n, k - n); }
        else if (-6 < n && n <= 0) { sb.Append("0.").Append('0', -n).Append(digits); }
        else
        {
            int ex = n - 1;
            sb.Append(digits[0]);
            if (k > 1) sb.Append('.').Append(digits, 1, k - 1);
            sb.Append('e').Append(ex >= 0 ? "+" : "-").Append(Math.Abs(ex).ToString(CultureInfo.InvariantCulture));
        }
        return sb.ToString();
    }

    /// <summary>JSON.stringify of a string: quotes, and only the escapes JavaScript makes.</summary>
    public static string JsonString(string s)
    {
        var sb = new StringBuilder("\"");
        for (int i = 0; i < s.Length; i++)
        {
            char c = s[i];
            switch (c)
            {
                case '"': sb.Append("\\\""); break;
                case '\\': sb.Append("\\\\"); break;
                case '\b': sb.Append("\\b"); break;
                case '\f': sb.Append("\\f"); break;
                case '\n': sb.Append("\\n"); break;
                case '\r': sb.Append("\\r"); break;
                case '\t': sb.Append("\\t"); break;
                default:
                    bool lone = char.IsHighSurrogate(c) ? !(i + 1 < s.Length && char.IsLowSurrogate(s[i + 1]))
                              : char.IsLowSurrogate(c) && !(i > 0 && char.IsHighSurrogate(s[i - 1]));
                    if (c < 0x20 || lone) sb.Append("\\u").Append(((int)c).ToString("x4", CultureInfo.InvariantCulture));
                    else sb.Append(c);
                    break;
            }
        }
        return sb.Append('"').ToString();
    }
}
