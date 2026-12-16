using System.Text;
using System.Xml;

namespace Pen.OpenRaster.Format;

/// <summary>An element of stack.xml: its raw name, its attributes in order (raw names: "pw:type",
/// "xmlns:pw"), the namespace prefixes in scope, and its child elements. Text is ignored.</summary>
public sealed class XmlElementNode
{
    public required string Name { get; init; }
    public List<KeyValuePair<string, string>> Attributes { get; } = [];
    public Dictionary<string, string> Scope { get; init; } = [];
    public List<XmlElementNode> Children { get; } = [];

    /// <summary>An attribute by its raw name ("x", "composite-op").</summary>
    public string? Attr(string name)
    {
        foreach (var kv in Attributes) if (kv.Key == name) return kv.Value;
        return null;
    }

    /// <summary>An attribute by namespace URI and local name, whatever prefix the file binds the URI to.</summary>
    public string? Ns(string uri, string local)
    {
        foreach (var (prefix, u) in Scope)
            if (u == uri) { var v = Attr(prefix + ":" + local); if (v != null) return v; }
        return null;
    }
}

/// <summary>Just enough XML for stack.xml: reading with namespaces, and writing with a fixed layout
/// (two-space indents, '\n', attributes in the order given, no BOM) so saves are byte-for-byte the same.</summary>
public static class StackXml
{
    public static XmlElementNode Parse(byte[] utf8)
    {
        var settings = new XmlReaderSettings
        {
            DtdProcessing = DtdProcessing.Ignore, XmlResolver = null, IgnoreComments = true,
            IgnoreProcessingInstructions = true, IgnoreWhitespace = true, CheckCharacters = false,
        };
        using var r = XmlReader.Create(new MemoryStream(utf8), settings);
        var stack = new Stack<XmlElementNode>();
        XmlElementNode? root = null;
        while (r.Read())
        {
            if (r.NodeType == XmlNodeType.Element)
            {
                var parentScope = stack.Count > 0 ? stack.Peek().Scope : new Dictionary<string, string>();
                var attrs = new List<KeyValuePair<string, string>>();
                if (r.MoveToFirstAttribute())
                {
                    do attrs.Add(new(r.Name, r.Value)); while (r.MoveToNextAttribute());
                    r.MoveToElement();
                }
                var scope = new Dictionary<string, string>(parentScope);
                foreach (var (k, v) in attrs) if (k.StartsWith("xmlns:", StringComparison.Ordinal)) scope[k[6..]] = v;
                var el = new XmlElementNode { Name = r.Name, Scope = scope };
                el.Attributes.AddRange(attrs);
                if (stack.Count > 0) stack.Peek().Children.Add(el);
                else if (root == null) root = el;
                if (!r.IsEmptyElement) stack.Push(el);
            }
            else if (r.NodeType == XmlNodeType.EndElement) stack.Pop();
        }
        return root ?? throw new XmlException("no root element");
    }

    public static string Escape(string s) => s.Replace("&", "&amp;").Replace("<", "&lt;").Replace(">", "&gt;").Replace("\"", "&quot;")
        .Replace("\n", "&#10;").Replace("\r", "&#13;").Replace("\t", "&#9;");   // kept through XML's attribute normalisation

    /// <summary>One element and its children, as the web reference's element(): attributes with a null value are left out.</summary>
    public static string Element(string name, IEnumerable<KeyValuePair<string, string?>> attrs, IReadOnlyList<string>? children = null, string indent = "")
    {
        var sb = new StringBuilder();
        sb.Append(indent).Append('<').Append(name);
        foreach (var (k, v) in attrs) if (v != null) sb.Append(' ').Append(k).Append("=\"").Append(Escape(v)).Append('"');
        if (children == null || children.Count == 0) return sb.Append("/>\n").ToString();
        sb.Append(">\n");
        foreach (var c in children) sb.Append(c);
        return sb.Append(indent).Append("</").Append(name).Append(">\n").ToString();
    }
}
