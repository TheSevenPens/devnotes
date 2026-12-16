namespace Pen.Document.Vectors;

/// <summary>
/// A spatial index of vector strokes' segments: a uniform grid of cells, each listing the
/// (stroke, segment) pairs whose box (control points, grown by half the brush size) touches it.
/// It answers "which segments may be under this eraser swipe, this point, this box" without
/// looking at every stroke, and is updated per stroke as strokes are added, cut and removed.
/// </summary>
public sealed class StrokeIndex(double cellSize = 64)
{
    readonly Dictionary<(int, int), HashSet<(string Stroke, int Segment)>> _cells = [];
    readonly Dictionary<string, (VectorStroke Stroke, List<(int, int)> Cells)> _strokes = [];

    public double CellSize => cellSize;
    public int Count => _strokes.Count;
    public IEnumerable<VectorStroke> Strokes => _strokes.Values.Select(v => v.Stroke);

    public static StrokeIndex Build(IEnumerable<VectorStroke> strokes, double cellSize = 64)
    {
        var ix = new StrokeIndex(cellSize);
        foreach (var s in strokes) ix.Add(s);
        return ix;
    }

    (int, int) Cell(double x, double y) => ((int)Math.Floor(x / cellSize), (int)Math.Floor(y / cellSize));

    public void Add(VectorStroke st)
    {
        if (_strokes.ContainsKey(st.Id)) Remove(st.Id);
        var cells = new List<(int, int)>();
        double pad = st.Size / 2 + st.Scatter + 1;
        for (int i = 0; i < Math.Max(1, st.Segments); i++)
        {
            var (x0, y0, x1, y1) = st.Segments == 0 ? (st.Anchors[0].X, st.Anchors[0].Y, st.Anchors[0].X, st.Anchors[0].Y) : st.Segment(i).HullBounds();
            var (cx0, cy0) = Cell(x0 - pad, y0 - pad); var (cx1, cy1) = Cell(x1 + pad, y1 + pad);
            for (int cy = cy0; cy <= cy1; cy++)
                for (int cx = cx0; cx <= cx1; cx++)
                {
                    if (!_cells.TryGetValue((cx, cy), out var set)) _cells[(cx, cy)] = set = [];
                    if (set.Add((st.Id, i))) cells.Add((cx, cy));
                }
        }
        _strokes[st.Id] = (st, cells);
    }

    public bool Remove(string id)
    {
        if (!_strokes.Remove(id, out var e)) return false;
        foreach (var c in e.Cells.Distinct())
            if (_cells.TryGetValue(c, out var set))
            {
                set.RemoveWhere(p => p.Stroke == id);
                if (set.Count == 0) _cells.Remove(c);
            }
        return true;
    }

    public VectorStroke? Get(string id) => _strokes.TryGetValue(id, out var e) ? e.Stroke : null;

    /// <summary>Segments whose box touches the rectangle: candidates, to be tested exactly.</summary>
    public IEnumerable<(VectorStroke Stroke, int Segment)> Query(double x0, double y0, double x1, double y1)
    {
        var (cx0, cy0) = Cell(Math.Min(x0, x1), Math.Min(y0, y1)); var (cx1, cy1) = Cell(Math.Max(x0, x1), Math.Max(y0, y1));
        var seen = new HashSet<(string, int)>();
        for (int cy = cy0; cy <= cy1; cy++)
            for (int cx = cx0; cx <= cx1; cx++)
                if (_cells.TryGetValue((cx, cy), out var set))
                    foreach (var p in set)
                        if (seen.Add(p)) yield return (_strokes[p.Stroke].Stroke, p.Segment);
    }

    /// <summary>Segments near a polyline (an eraser swipe) within <paramref name="radius"/>.</summary>
    public IEnumerable<(VectorStroke Stroke, int Segment)> QueryPath(IReadOnlyList<Vec2> path, double radius)
    {
        var seen = new HashSet<(string, int)>();
        for (int i = 0; i < path.Count; i++)
        {
            var a = path[i]; var b = path[Math.Min(i + 1, path.Count - 1)];
            foreach (var hit in Query(Math.Min(a.X, b.X) - radius, Math.Min(a.Y, b.Y) - radius, Math.Max(a.X, b.X) + radius, Math.Max(a.Y, b.Y) + radius))
                if (seen.Add((hit.Stroke.Id, hit.Segment))) yield return hit;
        }
    }

    /// <summary>The stroke whose centre line passes nearest the point, within <paramref name="maxDistance"/>: its id, position s and distance.</summary>
    public (VectorStroke Stroke, double S, double Distance)? Nearest(Vec2 p, double maxDistance, double step = 0.5)
    {
        (VectorStroke, double, double)? best = null;
        foreach (var (st, i) in Query(p.X - maxDistance, p.Y - maxDistance, p.X + maxDistance, p.Y + maxDistance))
        {
            if (st.Segments == 0) continue;
            var pts = st.Segment(i).Flatten(step);
            for (int k = 0; k + 1 < pts.Count; k++)
            {
                var (ta, pa) = pts[k]; var (tb, pb) = pts[k + 1];
                var ab = pb - pa; double len2 = ab.X * ab.X + ab.Y * ab.Y;
                double u = len2 > 0 ? Math.Clamp(((p.X - pa.X) * ab.X + (p.Y - pa.Y) * ab.Y) / len2, 0, 1) : 0;
                var q = new Vec2(pa.X + ab.X * u, pa.Y + ab.Y * u);
                double d = (p - q).Length;
                if (d <= maxDistance && (best == null || d < best.Value.Item3)) best = (st, i + ta + (tb - ta) * u, d);
            }
        }
        return best;
    }
}
