using System.Globalization;
using System.Text;
using System.Text.Json;

namespace Pen.Document.Layers;

/// <summary>
/// An adjustment layer's settings: a kind ("invert", "hsl", "levels", or a later one) and
/// named numbers, kept in the order given so they save to the same JSON every time.
/// <code>
/// invert
/// hsl      hue (degrees), saturation, lightness (−1..1)
/// levels   inBlack, inWhite, gamma, outBlack, outWhite
/// </code>
/// </summary>
public sealed class Adjustment : IEquatable<Adjustment>
{
    readonly List<KeyValuePair<string, double>> _values;

    public Adjustment(string kind, IEnumerable<KeyValuePair<string, double>>? values = null)
    {
        Kind = kind;
        _values = values?.ToList() ?? [];
    }

    public string Kind { get; }
    public IReadOnlyList<KeyValuePair<string, double>> Values => _values;

    public double Get(string name, double fallback = 0)
    {
        foreach (var kv in _values) if (kv.Key == name) return kv.Value;
        return fallback;
    }

    public bool Has(string name) => _values.Any(kv => kv.Key == name);

    /// <summary>A copy with one value set (added at the end if new).</summary>
    public Adjustment With(string name, double value)
    {
        var v = _values.ToList();
        int i = v.FindIndex(kv => kv.Key == name);
        if (i >= 0) v[i] = new(name, value); else v.Add(new(name, value));
        return new Adjustment(Kind, v);
    }

    public static Adjustment Invert() => new("invert");
    public static Adjustment Hsl(double hue, double saturation, double lightness) =>
        new("hsl", [new("hue", hue), new("saturation", saturation), new("lightness", lightness)]);
    public static Adjustment Levels(double inBlack, double inWhite, double gamma, double outBlack, double outWhite) =>
        new("levels", [new("inBlack", inBlack), new("inWhite", inWhite), new("gamma", gamma), new("outBlack", outBlack), new("outWhite", outWhite)]);

    /// <summary>JSON as the web reference writes it: {"kind":"hsl","hue":40,…}, keys in order.</summary>
    public string ToJson()
    {
        var sb = new StringBuilder("{\"kind\":");
        sb.Append(JsMath.JsonString(Kind));
        foreach (var (k, v) in _values) sb.Append(',').Append(JsMath.JsonString(k)).Append(':').Append(JsMath.Format(v));
        return sb.Append('}').ToString();
    }

    /// <summary>Reads {"kind":…, name: number, …}. Throws FormatException when it is not that.</summary>
    public static Adjustment FromJson(string json)
    {
        try
        {
            using var d = JsonDocument.Parse(json);
            if (d.RootElement.ValueKind != JsonValueKind.Object) throw new FormatException("not an object");
            string? kind = null; var values = new List<KeyValuePair<string, double>>();
            foreach (var p in d.RootElement.EnumerateObject())
            {
                if (p.Name == "kind") kind = p.Value.GetString();
                else if (p.Value.ValueKind == JsonValueKind.Number) values.Add(new(p.Name, p.Value.GetDouble()));
                else throw new FormatException($"\"{p.Name}\" is not a number");
            }
            return new Adjustment(kind ?? throw new FormatException("no kind"), values);
        }
        catch (JsonException e) { throw new FormatException(e.Message, e); }
    }

    public bool Equals(Adjustment? o) => o != null && o.Kind == Kind && o._values.SequenceEqual(_values);
    public override bool Equals(object? obj) => Equals(obj as Adjustment);
    public override int GetHashCode() => HashCode.Combine(Kind, _values.Count);
    public override string ToString() => ToJson();
}
