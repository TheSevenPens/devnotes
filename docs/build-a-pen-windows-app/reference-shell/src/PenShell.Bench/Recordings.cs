// Recorded strokes, read as the benchmark spec says (painting-app-ui/shell-spec/benchmark.md,
// "How the replay reads a recording"). The same rules as the web shell's src/replay.js.
using System.Text.Json.Nodes;
using Avalonia;

namespace PenShell.Bench;

/// <summary>One contact reading: t in ms from the stroke's first reading, the raw position, pressure 0 to 1.</summary>
public sealed record Sample(double T, double X, double Y, double Pressure, double? Lean, double? Azimuth, double? Twist);

public static class Recordings
{
    /// <summary>
    /// The chosen strokes' contact readings. Time is the host clock, `arrived`, in microseconds
    /// from the stroke's first reading (`at` where a file has no `arrived`). Readings that arrived
    /// together keep the same t: the replay sends them together.
    /// </summary>
    public static List<List<Sample>> StrokesOf(JsonNode rec, IReadOnlyList<int>? which = null)
    {
        var cols = rec["columns"]!.AsArray().Select(c => (string)c!).ToList();
        int Col(string n) => cols.IndexOf(n);
        int iT = Col("arrived") >= 0 ? Col("arrived") : Col("at"), iX = Col("x"), iY = Col("y"), iP = Col("pressure"), iL = Col("lean"), iA = Col("azimuth"), iW = Col("twist");
        double full = (double?)rec["device"]?["fullScalePressure"] is double f && f > 0 ? f : 1;
        // A tablet-space recording is in digitizer counts: scale each axis by its millimeters a
        // count, so the shape is the hand's. Desktop recordings are in desktop pixels.
        var c = rec["coordinates"];
        (double kx, double ky) = (string?)c?["space"] == "tablet" ? ((double)c!["widthMm"]! / (double)c["maxX"]!, (double)c["heightMm"]! / (double)c["maxY"]!) : (1, 1);
        var all = rec["strokes"]!.AsArray().Select(s => s!["readings"]!.AsArray()).Where(r => r.Count > 0).ToList();
        var idx = which ?? Enumerable.Range(0, all.Count).ToList();
        double? Opt(JsonArray r, int i) => i >= 0 && r[i] is JsonNode n ? (double)n : null;
        return idx.Select(i =>
        {
            var rd = all[i]; double t0 = (double)rd[0]![iT]!;
            return rd.Select(n => n!.AsArray()).Select(r => new Sample(
                ((double)r[iT]! - t0) / 1000, (double)r[iX]! * kx, (double)r[iY]! * ky,
                Math.Clamp((double)r[iP]! / full, 0, 1), Opt(r, iL), Opt(r, iA), Opt(r, iW))).ToList();
        }).ToList();
    }

    /// <summary>
    /// Where samples land: the bounding box of all the strokes, scaled by one factor (the shape is
    /// kept) to fit the rectangle inset by `inset` of its size on every side, centered.
    /// </summary>
    public static Func<Sample, Point> PlaceIn(Rect rect, IEnumerable<IReadOnlyList<Sample>> strokes, double inset = 0.1)
    {
        var pts = strokes.SelectMany(s => s).ToList();
        double x0 = pts.Min(p => p.X), x1 = pts.Max(p => p.X), y0 = pts.Min(p => p.Y), y1 = pts.Max(p => p.Y);
        double w = rect.Width * (1 - 2 * inset), h = rect.Height * (1 - 2 * inset);
        double k = Math.Min(w / Math.Max(x1 - x0, 1e-9), h / Math.Max(y1 - y0, 1e-9));
        double cx = rect.X + rect.Width / 2, cy = rect.Y + rect.Height / 2, mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
        return p => new Point(cx + (p.X - mx) * k, cy + (p.Y - my) * k);
    }

    /// <summary>
    /// Tilt in degrees from lean (from vertical) and azimuth (the compass bearing the pen leans
    /// towards: 0 is up the screen, 90 right): the angles of the pen's direction in the x–z and
    /// y–z planes, rounded to whole degrees as Pointer Events give them.
    /// </summary>
    public static (double X, double Y) TiltOf(double? lean, double? azimuth)
    {
        if (lean is not double l || azimuth is not double a) return (0, 0);
        const double D = Math.PI / 180;
        double vx = Math.Sin(l * D) * Math.Sin(a * D), vy = -Math.Sin(l * D) * Math.Cos(a * D), vz = Math.Cos(l * D);
        return (Math.Floor(Math.Atan2(vx, vz) / D + 0.5), Math.Floor(Math.Atan2(vy, vz) / D + 0.5));   // as JavaScript's Math.round
    }
}
