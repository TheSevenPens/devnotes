namespace Pen.Document.Pixels;

/// <summary>
/// Exact conversion between premultiplied 8-bit RGBA (how layers are kept) and straight
/// 8-bit RGBA (how PNG stores them):
/// <code>
/// straight      = round(premultiplied × 255 / alpha)    (0 when alpha is 0)
/// premultiplied = round(straight × alpha / 255)
/// </code>
/// Premultiplied → straight → premultiplied gives back every one of the 32,896 valid pairs.
/// </summary>
public static class Alpha
{
    public static void ToStraight(ReadOnlySpan<byte> pm, Span<byte> st)
    {
        for (int i = 0; i < pm.Length; i += 4)
        {
            byte a = pm[i + 3]; st[i + 3] = a;
            if (a == 0) { st[i] = st[i + 1] = st[i + 2] = 0; continue; }
            for (int c = 0; c < 3; c++) st[i + c] = (byte)Math.Min(255.0, JsMath.Round(pm[i + c] * 255.0 / a));
        }
    }

    public static void ToPremultiplied(ReadOnlySpan<byte> st, Span<byte> pm)
    {
        for (int i = 0; i < st.Length; i += 4)
        {
            byte a = st[i + 3]; pm[i + 3] = a;
            for (int c = 0; c < 3; c++) pm[i + c] = JsMath.RoundToByte(st[i + c] * (double)a / 255.0);
        }
    }

    public static byte[] ToStraight(ReadOnlySpan<byte> pm) { var o = new byte[pm.Length]; ToStraight(pm, o); return o; }
    public static byte[] ToPremultiplied(ReadOnlySpan<byte> st) { var o = new byte[st.Length]; ToPremultiplied(st, o); return o; }
}
