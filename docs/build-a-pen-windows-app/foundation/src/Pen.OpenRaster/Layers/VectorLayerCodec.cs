using System.Collections.Immutable;
using System.Text;
using Pen.Document.Layers;
using Pen.Document.Vectors;
using Pen.OpenRaster.Format;

namespace Pen.OpenRaster.Layers;

/// <summary>
/// Saves and reads vector layers (stage 5A) as page 15 describes: <c>pw:type="vector"</c>, the
/// strokes in a JSON file named by <c>pw:data</c> (<see cref="VectorData"/>: the same strokes give
/// the same bytes), and the layer's picture in <c>src</c> for other apps. On opening, the strokes
/// are the truth; the saved picture is kept as <see cref="ContentLayer.Picture"/> until the app
/// draws the strokes again. Data from a later format reads as a locked foreign layer, kept unchanged.
/// Register it: <c>new ContentCodecs().Add(new VectorLayerCodec())</c>.
/// </summary>
public sealed class VectorLayerCodec : IContentLayerCodec
{
    public string TypeName => VectorLayer.Type;

    public void Write(ContentLayer layer, IContentWriteContext ctx)
    {
        var v = (VectorLayer)layer;
        var name = ctx.AddFile("vector", ".json", Encoding.UTF8.GetBytes(VectorData.ToJson(v.Strokes)));
        ctx.SetAttribute("data", name);
    }

    public ContentLayer Read(IContentReadContext ctx)
    {
        var file = ctx.Attribute("data") ?? throw new FormatException("it has no pw:data file");
        var strokes = VectorData.FromJson(Encoding.UTF8.GetString(ctx.File(file)));
        var newer = strokes.FirstOrDefault(s => s.Engine > VectorStroke.LatestEngine);
        if (newer != null)
            throw new NotSupportedException($"stroke \"{newer.Id}\" was drawn by engine {newer.Engine}, newer than this version's");
        return new VectorLayer(ctx.Name) { Strokes = [.. strokes], Picture = ctx.Picture };
    }
}
