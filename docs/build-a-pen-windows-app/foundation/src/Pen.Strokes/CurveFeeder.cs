namespace Pen.Strokes;

/// <summary>
/// Feeds a stroke's points through the curve. Sits between the sample pipeline (pressure
/// smoothing, pressure curve, position smoothing) and the brush (dabs spaced by distance),
/// and runs with smoothing off too. <see cref="Push"/> returns the points to draw now: the
/// first contact at once, then for each new point the reconstructed segment before it.
/// Call <see cref="Idle"/> every frame and <see cref="Flush"/> on lift, after the catch-up.
/// </summary>
public sealed class CurveFeeder
{
    /// <summary>No new point for this long: draw the pending segment.</summary>
    public const double IdleMs = 35;
    /// <summary>A point this long after the last is drawn at once.</summary>
    public const double PauseMs = 100;

    double _zoom = 1;
    StrokePoint? _before, _head, _pending;
    double? _arrived;

    public CurveFeeder(double zoom = 1) => Begin(zoom);

    /// <summary>True while a segment waits for the point after it.</summary>
    public bool HasPending => _pending is not null;

    /// <summary>Start a stroke. <paramref name="zoom"/>: screen pixels per document pixel.</summary>
    public void Begin(double zoom = 1)
    {
        _zoom = zoom; _before = null; _head = null; _pending = null; _arrived = null;
    }

    /// <param name="now">The caller's clock in ms, for <see cref="Idle"/>; defaults to the point's time.</param>
    public List<StrokePoint> Push(StrokePoint p, double? now = null)
    {
        var output = new List<StrokePoint>();
        double gap = _head is { } h ? p.Time - (_pending ?? h).Time : 0;
        if (_pending is not null) FlushInto(p, output);
        if (_head is { } head && !head.SamePlace(p))
        {
            _pending = p;
            _arrived = now ?? p.Time;
            // After a pause the pen is unlikely to be mid-curve: draw this piece now.
            if (gap >= PauseMs) FlushInto(null, output);
        }
        else
        {
            // The first contact, or a pressure change without movement: nothing to fit.
            output.Add(p);
            _head = p;
            _before = null;
        }
        return output;
    }

    /// <summary>After <see cref="IdleMs"/> without a new point, draw the pending segment.</summary>
    public List<StrokePoint> Idle(double now) =>
        _pending is null || _arrived is not { } at || now - at < IdleMs ? new() : Flush();

    /// <summary>The pen lifted: draw what is pending.</summary>
    public List<StrokePoint> Flush()
    {
        var output = new List<StrokePoint>();
        if (_pending is not null) FlushInto(null, output);
        return output;
    }

    static double LerpAngle(double a, double b, double t) => a + Math.Atan2(Math.Sin(b - a), Math.Cos(b - a)) * t;

    void FlushInto(StrokePoint? next, List<StrokePoint> output)
    {
        var a = _head!.Value; var b = _pending!.Value;
        var curve = new StrokeCurve(_before is { } p ? new Vec(p.X, p.Y) : null, new Vec(a.X, a.Y), new Vec(b.X, b.Y),
            next is { } n ? new Vec(n.X, n.Y) : null, _zoom);
        for (int i = 1; i < curve.Steps; i++)
        {
            double t = (double)i / curve.Steps;
            var q = curve.Point(t);
            output.Add(b with
            {
                X = q.X, Y = q.Y, Synthetic = true,
                Pressure = a.Pressure + (b.Pressure - a.Pressure) * t,
                Time = a.Time + (b.Time - a.Time) * t,
                Azimuth = LerpAngle(a.Azimuth, b.Azimuth, t),
                Altitude = a.Altitude + (b.Altitude - a.Altitude) * t,
            });
        }
        output.Add(b);                         // the real point, exactly
        _before = a; _head = b; _pending = null; _arrived = null;
    }
}
