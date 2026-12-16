namespace Pen.OpenRaster.Container;

/// <summary>CRC-32 (IEEE), as zip and PNG use it.</summary>
public static class Crc32
{
    static readonly uint[] s_table = Make();
    static uint[] Make()
    {
        var t = new uint[256];
        for (uint n = 0; n < 256; n++) { uint c = n; for (int k = 0; k < 8; k++) c = (c & 1) != 0 ? 0xedb88320 ^ (c >> 1) : c >> 1; t[n] = c; }
        return t;
    }

    public static uint Compute(ReadOnlySpan<byte> data) => Append(0, data);

    /// <summary>Continues a CRC: Append(Append(0, a), b) == Compute(a + b).</summary>
    public static uint Append(uint crc, ReadOnlySpan<byte> data)
    {
        uint c = ~crc;
        foreach (byte b in data) c = s_table[(c ^ b) & 0xff] ^ (c >> 8);
        return ~c;
    }

    /// <summary>As the file's pw:src-crc writes it: lowercase hex, no leading zeros (JavaScript's toString(16)).</summary>
    public static string ToHex(uint crc) => crc.ToString("x");
}
