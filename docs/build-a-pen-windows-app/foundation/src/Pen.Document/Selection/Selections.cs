using Pen.Document.Masks;
using Pen.Document.Pixels;

namespace Pen.Document.Selection;

/// <summary>How a new shape combines with the selection there is.</summary>
public enum CombineMode { Replace, Add, Subtract, Intersect }

/// <summary>Which points a self-crossing outline encloses.</summary>
public enum FillRule
{
    /// <summary>Inside if the outline winds round the point at all: going round twice still selects.</summary>
    NonZero,
    /// <summary>Inside if a ray crosses the outline an odd number of times: the middle of a star is a hole.</summary>
    EvenOdd,
}

/// <summary>
/// Selections are masks (<see cref="Mask"/>, 255 inside, 0 outside, between at soft edges):
/// once made, every tool multiplies what it does by the selection. These make and change them,
/// as the web selections reference does, with work limited to the shape's bounds so a lasso on
/// a 4000 × 3000 document stays fast. Shapes are anti-aliased by 4 × 4 supersampling (a
/// rectangle by its exact area).
/// </summary>
public static class Selections
{
    public const int Supersample = 4;

    static byte ToByte(double v) => JsMath.RoundToByte(v * 255);

    /// <summary>A rectangle, each pixel covered by its exact area. Coordinates in document pixels, may be fractional.</summary>
    public static Mask Rect(int w, int h, double x0, double y0, double x1, double y1)
    {
        var m = new Mask(w, h, 0);
        if (x1 < x0) (x0, x1) = (x1, x0);
        if (y1 < y0) (y0, y1) = (y1, y0);
        var box = PixelRect.FromEdges((int)Math.Floor(x0), (int)Math.Floor(y0), (int)Math.Ceiling(x1), (int)Math.Ceiling(y1)).Intersect(new PixelRect(0, 0, w, h));
        var row = new byte[box.Width];
        for (int y = box.Y; y < box.Bottom; y++)
        {
            double cy = Math.Max(0, Math.Min(y + 1, y1) - Math.Max(y, y0));
            for (int x = box.X; x < box.Right; x++)
                row[x - box.X] = ToByte(Math.Max(0, Math.Min(x + 1, x1) - Math.Max(x, x0)) * cy);
            m.WriteRow(box.X, y, row);
        }
        return m;
    }

    /// <summary>An ellipse centred at (cx, cy) with radii rx, ry.</summary>
    public static Mask Ellipse(int w, int h, double cx, double cy, double rx, double ry, bool antialias = true)
    {
        rx = Math.Abs(rx); ry = Math.Abs(ry);
        var box = PixelRect.FromEdges((int)Math.Floor(cx - rx), (int)Math.Floor(cy - ry), (int)Math.Ceiling(cx + rx) + 1, (int)Math.Ceiling(cy + ry) + 1);
        if (rx == 0 || ry == 0) return new Mask(w, h, 0);
        return Raster(w, h, box, antialias, (x, y) => Sq((x - cx) / rx) + Sq((y - cy) / ry) <= 1);
    }

    static double Sq(double v) => v * v;

    static Mask Raster(int w, int h, PixelRect box, bool aa, Func<double, double, bool> inside)
    {
        var m = new Mask(w, h, 0);
        box = box.Intersect(new PixelRect(0, 0, w, h));
        int n = aa ? Supersample : 1;
        var row = new byte[Math.Max(0, box.Width)];
        for (int y = box.Y; y < box.Bottom; y++)
        {
            for (int x = box.X; x < box.Right; x++)
            {
                int k = 0;
                for (int j = 0; j < n; j++) for (int i = 0; i < n; i++) if (inside(x + (i + 0.5) / n, y + (j + 0.5) / n)) k++;
                row[x - box.X] = ToByte((double)k / (n * n));
            }
            m.WriteRow(box.X, y, row);
        }
        return m;
    }

    /// <summary>A polygon (a lasso is one, with many points), filled by a rule. Scanline per sub-row: cost grows with the
    /// polygon's bounds and its edges, not their product.</summary>
    public static Mask Polygon(int w, int h, IReadOnlyList<(double X, double Y)> pts, FillRule rule = FillRule.NonZero, bool antialias = true)
    {
        var m = new Mask(w, h, 0);
        if (pts.Count < 3) return m;
        double minX = pts.Min(p => p.X), maxX = pts.Max(p => p.X), minY = pts.Min(p => p.Y), maxY = pts.Max(p => p.Y);
        var box = PixelRect.FromEdges((int)Math.Floor(minX), (int)Math.Floor(minY), (int)Math.Ceiling(maxX) + 1, (int)Math.Ceiling(maxY) + 1).Intersect(new PixelRect(0, 0, w, h));
        if (box.IsEmpty) return m;
        int n = antialias ? Supersample : 1;
        var counts = new int[box.Width];
        var row = new byte[box.Width];
        var xs = new List<(double X, int Dir)>();
        for (int y = box.Y; y < box.Bottom; y++)
        {
            Array.Clear(counts);
            for (int j = 0; j < n; j++)
            {
                double sy = y + (j + 0.5) / n;
                xs.Clear();
                for (int i = 0; i < pts.Count; i++)
                {
                    var (ax, ay) = pts[i]; var (bx, by) = pts[(i + 1) % pts.Count];
                    if ((ay <= sy) != (by <= sy)) xs.Add((ax + (sy - ay) * (bx - ax) / (by - ay), by > ay ? 1 : -1));
                }
                xs.Sort((a, b) => a.X.CompareTo(b.X));
                // Walk the crossings left to right; inside between them by the rule.
                int wind = 0, cross = 0;
                for (int k = 0; k + 1 <= xs.Count; k++)
                {
                    wind += xs[k].Dir; cross++;
                    bool inside = rule == FillRule.EvenOdd ? cross % 2 == 1 : wind != 0;
                    if (!inside || k + 1 >= xs.Count) continue;
                    double from = xs[k].X, to = xs[k + 1].X;
                    // Sample points x + (i + 0.5)/n strictly right of 'from' and not right of 'to' (a crossing counts when xi > x).
                    for (int i = 0; i < n; i++)
                    {
                        double off = (i + 0.5) / n;
                        // Inside is [from, to): a crossing counts for a point only when it is strictly to its right.
                        int x0 = (int)Math.Ceiling(from - off), x1 = (int)Math.Ceiling(to - off) - 1;
                        x0 = Math.Max(x0, box.X); x1 = Math.Min(x1, box.Right - 1);
                        for (int x = x0; x <= x1; x++) counts[x - box.X]++;
                    }
                }
            }
            for (int x = 0; x < box.Width; x++) row[x] = ToByte((double)counts[x] / (n * n));
            m.WriteRow(box.X, y, row);
        }
        return m;
    }

    /// <summary>Combines <paramref name="shape"/> into <paramref name="selection"/>, in place.</summary>
    public static void Combine(Mask selection, Mask shape, CombineMode mode)
    {
        if (mode == CombineMode.Replace) { selection.CopyFrom(shape.Clone()); return; }
        int w = selection.Width;
        var a = new byte[w]; var b = new byte[w];
        var area = mode == CombineMode.Add ? shape.NonZeroBounds()
                 : mode == CombineMode.Subtract ? shape.NonZeroBounds().Intersect(selection.NonZeroBounds())
                 : new PixelRect(0, 0, w, selection.Height);
        for (int y = area.Y; y < area.Bottom; y++)
        {
            selection.ReadRow(0, y, a); shape.ReadRow(0, y, b);
            for (int x = area.X; x < area.Right; x++)
                a[x] = mode switch
                {
                    CombineMode.Add => Math.Max(a[x], b[x]),
                    CombineMode.Subtract => Math.Min(a[x], (byte)(255 - b[x])),
                    _ => Math.Min(a[x], b[x]),
                };
            selection.WriteRow(0, y, a);
        }
    }

    public static void Invert(Mask m)
    {
        var r = new byte[m.Width];
        var inverted = new Mask(m.Width, m.Height, (byte)(255 - m.Fill));
        for (int y = 0; y < m.Height; y++)
        {
            m.ReadRow(0, y, r);
            for (int x = 0; x < r.Length; x++) r[x] = (byte)(255 - r[x]);
            inverted.WriteRow(0, y, r);
        }
        m.CopyFrom(inverted);
    }

    /// <summary>Softens the edge by about <paramref name="radius"/> pixels: three box blurs in a row, close to a Gaussian.</summary>
    public static void Feather(Mask m, double radius)
    {
        int r = Math.Max(1, (int)JsMath.Round(radius / Math.Sqrt(3)));
        int w = m.Width, h = m.Height;
        var box = m.NonZeroBounds();
        if (box.IsEmpty) return;
        box = PixelRect.FromEdges(box.X - 3 * r - 1, box.Y - 3 * r - 1, box.Right + 3 * r + 1, box.Bottom + 3 * r + 1).Intersect(new PixelRect(0, 0, w, h));
        var f = new float[box.Area];
        var row = new byte[box.Width];
        for (int y = 0; y < box.Height; y++) { m.ReadRow(box.X, box.Y + y, row); for (int x = 0; x < box.Width; x++) f[y * box.Width + x] = row[x] / 255f; }
        // Outside the box the mask is 0 (or the edge value when the box touches the document's edge, as the reference clamps).
        for (int pass = 0; pass < 3; pass++) { f = BoxBlur(f, box.Width, box.Height, r, true); f = BoxBlur(f, box.Width, box.Height, r, false); }
        for (int y = 0; y < box.Height; y++) { for (int x = 0; x < box.Width; x++) row[x] = ToByte(f[y * box.Width + x]); m.WriteRow(box.X, box.Y + y, row); }
    }

    static float[] BoxBlur(float[] src, int w, int h, int r, bool horizontal)
    {
        var o = new float[src.Length];
        int n = horizontal ? w : h, lines = horizontal ? h : w;
        for (int l = 0; l < lines; l++)
        {
            float At(int i) { i = Math.Clamp(i, 0, n - 1); return src[horizontal ? l * w + i : i * w + l]; }
            double sum = 0; for (int i = -r; i <= r; i++) sum += At(i);
            for (int i = 0; i < n; i++)
            {
                o[horizontal ? l * w + i : i * w + l] = (float)(sum / (2 * r + 1));
                sum += At(i + r + 1) - At(i - r);
            }
        }
        return o;
    }

    /// <summary>Grows (or shrinks) by n pixels: the largest (smallest) value within a circle of radius n. Outside the document counts as 0.</summary>
    public static void Grow(Mask m, int n, bool shrink = false)
    {
        if (n <= 0) return;
        int w = m.Width, h = m.Height;
        var src = m.ToArray();
        var box = shrink ? m.NonZeroBounds() : PixelRect.FromEdges(m.NonZeroBounds().X - n, m.NonZeroBounds().Y - n, m.NonZeroBounds().Right + n, m.NonZeroBounds().Bottom + n);
        box = box.Intersect(new PixelRect(0, 0, w, h));
        if (box.IsEmpty) return;
        var half = new int[2 * n + 1];
        for (int dy = -n; dy <= n; dy++) half[dy + n] = (int)Math.Floor(Math.Sqrt(n * n + n - dy * dy));     // dx² + dy² ≤ n² + n
        // For each row offset, the max (min) over that row's chord of the circle.
        var row = new byte[box.Width];
        for (int y = box.Y; y < box.Bottom; y++)
        {
            Array.Fill(row, shrink ? (byte)255 : (byte)0);
            for (int dy = -n; dy <= n; dy++)
            {
                int Y = y + dy, hw = half[dy + n];
                for (int x = box.X; x < box.Right; x++)
                {
                    byte v = shrink ? (byte)255 : (byte)0;
                    if (Y < 0 || Y >= h) v = 0;
                    else
                    {
                        int from = x - hw, to = x + hw;
                        if (from < 0 || to >= w) { if (shrink) v = 0; from = Math.Max(0, from); to = Math.Min(w - 1, to); }
                        var span = src.AsSpan(Y * w + from, to - from + 1);
                        byte e = shrink ? Min(span) : Max(span);
                        v = shrink ? Math.Min(v, e) : Math.Max(v, e);
                    }
                    int i = x - box.X;
                    row[i] = shrink ? Math.Min(row[i], v) : Math.Max(row[i], v);
                }
            }
            m.WriteRow(box.X, y, row);
        }
    }

    static byte Max(ReadOnlySpan<byte> s) { byte m = 0; foreach (var b in s) if (b > m) { m = b; if (m == 255) break; } return m; }
    static byte Min(ReadOnlySpan<byte> s) { byte m = 255; foreach (var b in s) if (b < m) { m = b; if (m == 0) break; } return m; }

    /// <summary>The pixels connected to (x, y) for which ok(x, y) holds (4-connected). A scanline fill with its own stack:
    /// no recursion, so a fill across a whole 4000 × 3000 document cannot overflow.</summary>
    public static bool[] Flood(int w, int h, int x, int y, Func<int, bool> ok)
    {
        var done = new bool[(long)w * h];
        if (x < 0 || y < 0 || x >= w || y >= h || !ok(y * w + x)) return done;
        var stack = new Stack<(int, int)>();
        stack.Push((x, y));
        while (stack.Count > 0)
        {
            var (sx, sy) = stack.Pop();
            int i = sy * w + sx;
            if (done[i]) continue;
            while (sx > 0 && !done[i - 1] && ok(i - 1)) { sx--; i--; }
            bool up = false, down = false;
            for (; sx < w && !done[i] && ok(i); sx++, i++)
            {
                done[i] = true;
                if (sy > 0) { bool u = !done[i - w] && ok(i - w); if (u && !up) stack.Push((sx, sy - 1)); up = u; }
                if (sy < h - 1) { bool d = !done[i + w] && ok(i + w); if (d && !down) stack.Push((sx, sy + 1)); down = d; }
            }
        }
        return done;
    }

    /// <summary>Two premultiplied pixels match if no channel (alpha too) differs by more than the tolerance.</summary>
    public static bool Matches(ReadOnlySpan<byte> px, int i, ReadOnlySpan<byte> seed, int tolerance) =>
        Math.Abs(px[i] - seed[0]) <= tolerance && Math.Abs(px[i + 1] - seed[1]) <= tolerance &&
        Math.Abs(px[i + 2] - seed[2]) <= tolerance && Math.Abs(px[i + 3] - seed[3]) <= tolerance;

    /// <summary>The magic wand: pixels like the one tapped, connected to it (contiguous) or anywhere.</summary>
    public static Mask MagicWand(IPixelSource picture, int x, int y, int tolerance = 32, bool contiguous = true)
    {
        int w = picture.Width, h = picture.Height;
        var px = picture.ReadAll();
        var seed = px.AsSpan((y * w + x) * 4, 4).ToArray();
        bool Ok(int i) => Matches(px, i * 4, seed, tolerance);
        var m = new Mask(w, h, 0);
        var row = new byte[w];
        bool[]? f = contiguous ? Flood(w, h, x, y, Ok) : null;
        for (int yy = 0; yy < h; yy++)
        {
            for (int xx = 0; xx < w; xx++) { int i = yy * w + xx; row[xx] = (f != null ? f[i] : Ok(i)) ? (byte)255 : (byte)0; }
            m.WriteRow(0, yy, row);
        }
        return m;
    }

    /// <summary>
    /// The selection's outline for marching ants: closed loops along pixel edges between
    /// selected (≥ <paramref name="threshold"/>) and unselected pixels, in document pixel
    /// corners. Each loop keeps the selected side on its right in screen coordinates (y down).
    /// </summary>
    public static List<List<(int X, int Y)>> Outline(Mask m, byte threshold = 128)
    {
        var box = m.NonZeroBounds();
        var loops = new List<List<(int, int)>>();
        if (box.IsEmpty) return loops;
        int w = m.Width, h = m.Height;
        bool In(int x, int y) => x >= 0 && y >= 0 && x < w && y < h && m[x, y] >= threshold;
        // Directed edges from corner to corner, selected pixel on the right: map start → list of ends.
        var next = new Dictionary<(int, int), List<(int, int)>>();
        void Edge((int, int) a, (int, int) b) { if (!next.TryGetValue(a, out var l)) next[a] = l = []; l.Add(b); }
        for (int y = box.Y - 1; y <= box.Bottom; y++)
            for (int x = box.X - 1; x <= box.Right; x++)
            {
                if (!In(x, y)) continue;
                if (!In(x, y - 1)) Edge((x, y), (x + 1, y));             // top: left to right
                if (!In(x + 1, y)) Edge((x + 1, y), (x + 1, y + 1));     // right: down
                if (!In(x, y + 1)) Edge((x + 1, y + 1), (x, y + 1));     // bottom: right to left
                if (!In(x - 1, y)) Edge((x, y + 1), (x, y));             // left: up
            }
        while (next.Count > 0)
        {
            var start = next.Keys.OrderBy(k => k.Item2).ThenBy(k => k.Item1).First();
            var loop = new List<(int, int)> { start };
            var cur = start;
            while (true)
            {
                var outs = next[cur];
                var to = outs[^1]; outs.RemoveAt(outs.Count - 1);
                if (outs.Count == 0) next.Remove(cur);
                if (to == start) break;
                loop.Add(to); cur = to;
            }
            // Drop corners where the direction does not change.
            var simple = new List<(int, int)>();
            for (int i = 0; i < loop.Count; i++)
            {
                var p = loop[(i + loop.Count - 1) % loop.Count]; var c = loop[i]; var q = loop[(i + 1) % loop.Count];
                if ((c.Item1 - p.Item1, c.Item2 - p.Item2) != (q.Item1 - c.Item1, q.Item2 - c.Item2)) simple.Add(c);
            }
            loops.Add(simple);
        }
        return loops;
    }
}
