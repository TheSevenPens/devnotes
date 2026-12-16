namespace Pen.Strokes;

/// <summary>
/// One point of a stroke after the sample pipeline: a position in document pixels, the
/// curved pressure, the pen's tilt in document space, and its time in milliseconds.
/// <see cref="Synthetic"/> marks a point the curve added between two reports: it is not
/// a report from the pen, and speed, lag and sample counts must ignore it.
/// </summary>
public readonly record struct StrokePoint(
    double X, double Y, double Pressure, double Time,
    double Azimuth = 0, double Altitude = Math.PI / 2, bool Synthetic = false)
{
    internal bool SamePlace(StrokePoint o) => X == o.X && Y == o.Y;
}

/// <summary>A 2D vector, for the curve's arithmetic.</summary>
public readonly record struct Vec(double X, double Y)
{
    public static Vec operator +(Vec a, Vec b) => new(a.X + b.X, a.Y + b.Y);
    public static Vec operator -(Vec a, Vec b) => new(a.X - b.X, a.Y - b.Y);
    public static Vec operator *(double k, Vec a) => new(k * a.X, k * a.Y);
    public double Length => Math.Sqrt(X * X + Y * Y);
}
