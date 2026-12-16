// The color section: stage 2A's plain color field, and from 2B the picker of the color picker
// page (painting-app-ui/colour-picker.md): a hue ring and triangle, foreground and background,
// hex and RGB, and eight favorites.
using System.Globalization;
using Avalonia;
using Avalonia.Automation;
using Avalonia.Controls;
using Avalonia.Input;
using Avalonia.Interactivity;
using Avalonia.Layout;
using Avalonia.Media;
using Avalonia.Media.Imaging;
using Avalonia.Platform;

namespace PenShell;

/// <summary>Hex colors as the artist types them: #rgb or #rrggbb, with or without the #, any case (check K3).</summary>
public static class Hex
{
    /// <summary>For the conformance tests' own test only: accept six digits only, as the shell did before #148.</summary>
    internal static bool SixOnly;
    public static bool TryParse(string? text, out Color c)
    {
        c = Colors.Black;
        var t = (text ?? "").Trim(); if (t.StartsWith('#')) t = t[1..];
        if (!System.Text.RegularExpressions.Regex.IsMatch(t, SixOnly ? "^[0-9a-fA-F]{6}$" : "^([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$")) return false;
        if (t.Length == 3) t = string.Concat(t.Select(ch => new string(ch, 2)));
        c = Color.FromRgb(Convert.ToByte(t[..2], 16), Convert.ToByte(t[2..4], 16), Convert.ToByte(t[4..], 16));
        return true;
    }
    public static Color Parse(string? s) => TryParse(s, out var c) ? c : Colors.Black;
    public static string Of(Color c) => $"#{c.R:x2}{c.G:x2}{c.B:x2}";
    public static bool Valid(string s) => TryParse(s, out _);
}

/// <summary>
/// The hue ring and the triangle, laid out as the color picker page says (check K4). Hue goes
/// round the ring clockwise, red at 10 o'clock, yellow at 12, blue at 6. The triangle does not
/// turn: its right corner is the pure hue, its top-left white, its bottom-left black, so a point
/// in it is a value (how far from black) and a saturation (how far from white). The hue is kept
/// when the color is grey, so dragging to grey and back does not lose it. Where the pen lands
/// (ring or triangle) decides the whole drag.
/// </summary>
public sealed class HueTriangle : Control
{
    public double Hue { get; private set; }          // 0..360
    public double Sat { get; private set; }          // 0..1
    public double Val { get; private set; }          // 0..1
    public event Action<Color, Phase>? ColorPicked;
    WriteableBitmap? triangle; double triangleHue = -1; double triangleScale; Rect triangleBox;
    enum Drag { None, Ring, Triangle }
    Drag drag;
    readonly double ring = 16;
    /// <summary>The screen angle of hue 0 (red), from 3 o'clock, y down: 10 o'clock.</summary>
    public const double HueAtZeroDeg = -150;
    /// <summary>For the conformance tests' own test only: each name breaks one K4 rule on purpose.</summary>
    internal static IReadOnlySet<string> Faults = new HashSet<string>();
    double ZeroDeg => Faults.Contains("wheelNoon") ? -90 : HueAtZeroDeg;

    readonly double diameter;
    readonly Func<double, double>? sizeFor;
    /// <param name="sizeFor">The wheel's diameter for a given width, when it grows with its panel (the left dock's).</param>
    public HueTriangle(double diameter, Func<double, double>? sizeFor = null) { this.diameter = diameter; this.sizeFor = sizeFor; ClipToBounds = false; Cursor = new Cursor(StandardCursorType.Cross); AutomationProperties.SetName(this, "Hue ring and triangle"); }

    // As wide as the tokens say, or narrower if the dock is: a square either way.
    protected override Size MeasureOverride(Size available)
    {
        var w = double.IsFinite(available.Width) ? available.Width : diameter;
        var d = sizeFor != null ? Math.Min(w, Math.Round(sizeFor(w))) : Math.Min(diameter, w);
        return new Size(d, d);
    }

    public void SetColor(Color c)
    {
        double r = c.R / 255.0, g = c.G / 255.0, b = c.B / 255.0, max = Math.Max(r, Math.Max(g, b)), min = Math.Min(r, Math.Min(g, b)), d = max - min;
        Val = max; Sat = max == 0 ? 0 : d / max;
        if (d > 0) Hue = (max == r ? 60 * (((g - b) / d) % 6) : max == g ? 60 * ((b - r) / d + 2) : 60 * ((r - g) / d + 4) + 360) % 360;
        if (Hue < 0) Hue += 360;
        InvalidateVisual();
    }

    public static Color FromHsv(double h, double s, double v)
    {
        double c = v * s, x = c * (1 - Math.Abs(h / 60 % 2 - 1)), m = v - c;
        var (r, g, b) = h < 60 ? (c, x, 0.0) : h < 120 ? (x, c, 0.0) : h < 180 ? (0.0, c, x) : h < 240 ? (0.0, x, c) : h < 300 ? (x, 0.0, c) : (c, 0.0, x);
        return Color.FromRgb((byte)Math.Round((r + m) * 255), (byte)Math.Round((g + m) * 255), (byte)Math.Round((b + m) * 255));
    }

    Point Center => new(Bounds.Width / 2, Bounds.Height / 2);
    double Outer => Math.Min(Bounds.Width, Bounds.Height) / 2;
    double Inner => Outer - ring - 4;
    // The corners, fixed: the hue at 3 o'clock, white a third of a turn back (top left), black a third on (bottom left).
    Point Corner(int i) { var a = (i == 0 ? 0 : i == 1 ? -120 : 120) * Math.PI / 180; return new(Center.X + Inner * Math.Cos(a), Center.Y + Inner * Math.Sin(a)); }
    /// <summary>The ring's middle at a hue, and the triangle's corners (hue, white, black), in this control's coordinates. For tests.</summary>
    public Point RingPoint(double hue) { var a = (hue + ZeroDeg) * Math.PI / 180; double m = Outer - ring / 2; return new(Center.X + m * Math.Cos(a), Center.Y + m * Math.Sin(a)); }
    public Point TriangleCorner(int i) => Corner(i);

    public override void Render(DrawingContext ctx)
    {
        var c = Center;
        for (int i = 0; i < 360; i += 2)
        {
            var g = new StreamGeometry();
            using (var s = g.Open())
            {
                double a0 = (i + ZeroDeg - 0.6) * Math.PI / 180, a1 = (i + 2 + ZeroDeg + 0.6) * Math.PI / 180, ro = Outer, ri = Outer - ring;
                s.BeginFigure(new Point(c.X + ri * Math.Cos(a0), c.Y + ri * Math.Sin(a0)), true);
                s.LineTo(new Point(c.X + ro * Math.Cos(a0), c.Y + ro * Math.Sin(a0)));
                s.LineTo(new Point(c.X + ro * Math.Cos(a1), c.Y + ro * Math.Sin(a1)));
                s.LineTo(new Point(c.X + ri * Math.Cos(a1), c.Y + ri * Math.Sin(a1)));
                s.EndFigure(true);
            }
            ctx.DrawGeometry(new SolidColorBrush(FromHsv(i, 1, 1)), null, g);
        }
        var scale = TopLevel.GetTopLevel(this)?.RenderScaling ?? 1;
        if (triangle == null || triangleHue != Hue || triangleScale != scale || triangleBox != TriangleBox()) BuildTriangle(scale);
        var box = TriangleBox();
        ctx.DrawImage(triangle!, new Rect(0, 0, triangle!.PixelSize.Width, triangle.PixelSize.Height), box);
        // The markers: on the ring at the hue, in the triangle at the color.
        var ha = (Hue + ZeroDeg) * Math.PI / 180; var hm = new Point(c.X + (Outer - ring / 2) * Math.Cos(ha), c.Y + (Outer - ring / 2) * Math.Sin(ha));
        var pen = new Pen(Brushes.White, 2); var dark = new Pen(Brushes.Black, 1);
        ctx.DrawEllipse(null, dark, hm, ring / 2 + 1, ring / 2 + 1); ctx.DrawEllipse(null, pen, hm, ring / 2, ring / 2);
        var p = PointOf(Sat, Val);
        ctx.DrawEllipse(null, dark, p, 6, 6); ctx.DrawEllipse(null, new Pen(Val > 0.5 && Sat < 0.5 ? Brushes.Black : Brushes.White, 2), p, 5, 5);
    }

    Point NearestOnTriangle(Point p)
    {
        Point best = p; double bd = double.MaxValue;
        foreach (var (P, Q) in new[] { (Corner(0), Corner(1)), (Corner(1), Corner(2)), (Corner(2), Corner(0)) })
        {
            double dx = Q.X - P.X, dy = Q.Y - P.Y, t = Math.Clamp(((p.X - P.X) * dx + (p.Y - P.Y) * dy) / (dx * dx + dy * dy), 0, 1);
            var q = new Point(P.X + t * dx, P.Y + t * dy); var d = Point.Distance(p, q);
            if (d < bd) { bd = d; best = q; }
        }
        return best;
    }
    Rect TriangleBox() { var c = Center; return new Rect(c.X - Inner, c.Y - Inner, Inner * 2, Inner * 2); }
    Point PointOf(double s, double v) { Point h = Corner(0), w = Corner(1), k = Corner(2); double a = s * v, b = (1 - s) * v, cc = 1 - v; return new(a * h.X + b * w.X + cc * k.X, a * h.Y + b * w.Y + cc * k.Y); }
    (double a, double b, double c) Bary(Point p)
    {
        Point h = Corner(0), w = Corner(1), k = Corner(2);
        double det = (w.Y - k.Y) * (h.X - k.X) + (k.X - w.X) * (h.Y - k.Y);
        double a = ((w.Y - k.Y) * (p.X - k.X) + (k.X - w.X) * (p.Y - k.Y)) / det;
        double b = ((k.Y - h.Y) * (p.X - k.X) + (h.X - k.X) * (p.Y - k.Y)) / det;
        return (a, b, 1 - a - b);
    }

    unsafe void BuildTriangle(double scale)
    {
        var box = TriangleBox();
        int n = Math.Max(2, (int)Math.Ceiling(box.Width * scale));
        triangle = new WriteableBitmap(new PixelSize(n, n), new Vector(96 * scale, 96 * scale), PixelFormat.Bgra8888, AlphaFormat.Premul);
        var hue = FromHsv(Hue, 1, 1);
        using var fb = triangle.Lock();
        for (int y = 0; y < n; y++)
        {
            var row = (uint*)(fb.Address + y * fb.RowBytes);
            for (int x = 0; x < n; x++)
            {
                var (a, b, c) = Bary(new Point(box.X + (x + 0.5) / scale, box.Y + (y + 0.5) / scale));
                if (a < -0.01 || b < -0.01 || c < -0.01) { row[x] = 0; continue; }
                a = Math.Max(0, a); b = Math.Max(0, b);
                byte R = (byte)Math.Clamp(Math.Round(a * hue.R + b * 255), 0, 255), G = (byte)Math.Clamp(Math.Round(a * hue.G + b * 255), 0, 255), B = (byte)Math.Clamp(Math.Round(a * hue.B + b * 255), 0, 255);
                row[x] = 0xFF000000u | (uint)R << 16 | (uint)G << 8 | B;
            }
        }
        triangleHue = Hue; triangleScale = scale; triangleBox = box;
    }

    protected override void OnPointerPressed(PointerPressedEventArgs e)
    {
        var p = e.GetPosition(this); var d = Point.Distance(p, Center);
        drag = d > Outer + 1 ? Drag.None : d >= Outer - ring - 2 ? Drag.Ring : Drag.Triangle;
        if (drag == Drag.None) return;
        e.Pointer.Capture(this); e.Handled = true;
        Move(p, Phase.Begin);
    }
    protected override void OnPointerMoved(PointerEventArgs e) { if (drag != Drag.None) Move(e.GetPosition(this), Phase.Change); }
    protected override void OnPointerReleased(PointerReleasedEventArgs e) { if (drag == Drag.None) return; Move(e.GetPosition(this), Phase.End); drag = Drag.None; e.Pointer.Capture(null); e.Handled = true; }
    protected override void OnPointerCaptureLost(PointerCaptureLostEventArgs e) { if (drag == Drag.None) return; drag = Drag.None; ColorPicked?.Invoke(FromHsv(Hue, Sat, Val), Phase.End); }

    void Move(Point p, Phase phase)
    {
        if (Faults.Contains("wheelRezone") && phase == Phase.Change) { var d = Point.Distance(p, Center); drag = d >= Outer - ring - 2 ? Drag.Ring : Drag.Triangle; }
        if (drag == Drag.Ring) Hue = Math.Min(359.999, ((Math.Atan2(p.Y - Center.Y, p.X - Center.X) * 180 / Math.PI - ZeroDeg) % 360 + 360) % 360);
        else
        {
            var (a, b, c) = Bary(p);
            if (a < 0 || b < 0 || c < 0) (a, b, c) = Bary(NearestOnTriangle(p));   // clamped: the nearest point on the edge
            a = Math.Max(0, a); b = Math.Max(0, b); c = Math.Max(0, c);
            var t = a + b + c; a /= t; b /= t;
            Val = a + b; Sat = Val > 0 ? a / Val : Sat;
        }
        InvalidateVisual();
        ColorPicked?.Invoke(FromHsv(Hue, Sat, Val), phase);
    }
}

public sealed class ColorPanel
{
    public Control Root { get; }
    /// <summary>The hue ring and triangle (null in the plain panel), and the hex field. For checks K3 and K4.</summary>
    public HueTriangle? Wheel => wheel;
    public TextBox HexField => hex;
    readonly bool plain;
    readonly Border fgSwatch = new(), bgSwatch = new();
    readonly TextBox hex = new() { Classes = { "field" } };
    readonly TextBox[] rgb = new TextBox[3];
    readonly HueTriangle? wheel;
    readonly Border[] favs = new Border[8];
    string?[] favorites = new string?[8];
    string fg = "#141a24", bg = "#ffffff";
    readonly Action<string> onColor; readonly Action<string?[]> onFavorites;
    int dragFrom = -1;

    /// <summary>The foreground and background swatches, which open the color flyout from 2B. For tests.</summary>
    public Border FgSwatch => fgSwatch;
    public Border BgSwatch => bgSwatch;
    public Button? ResetButton { get; private set; }

    /// <param name="single">One color only (the paper's, or the one a color flyout edits): no background color and no swap.</param>
    /// <param name="onPick">From 2B in the dock: a swatch was tapped ("fg" or "bg"); the shell opens the color flyout beside it.</param>
    /// <param name="onReset">The small black-and-white button: back to black on white.</param>
    public ColorPanel(bool plain, Action<string>? onColor = null, Action? onSwap = null, Action<string?[]>? onFavorites = null, Log? log = null, bool single = false,
        Action<string, Control>? onPick = null, Action? onReset = null)
    {
        this.plain = plain;
        this.onColor = c => { log?.Invoke("color " + c); onColor?.Invoke(c); };
        this.onFavorites = f => { log?.Invoke("favorites " + string.Join(",", f.Select(x => x ?? "-"))); onFavorites?.Invoke(f); };
        hex.Width = UI.S("controls.hexField");
        AutomationProperties.SetName(hex, "Hex color");
        hex.AddHandler(InputElement.KeyDownEvent, (_, e) => { if (e.Key == Key.Enter) { CommitHex(); e.Handled = true; } }, RoutingStrategies.Tunnel);
        hex.LostFocus += (_, _) => CommitHex();
        double h = UI.S("controls.height");
        foreach (var b in new[] { fgSwatch, bgSwatch }) { b.BorderBrush = UI.P["border"]; b.BorderThickness = new Thickness(1); b.CornerRadius = new CornerRadius(3); }

        if (plain)
        {
            fgSwatch.Width = 40; fgSwatch.Height = h;
            var row = new Grid { Height = UI.S("controls.settingRow"), ColumnDefinitions = new ColumnDefinitions($"{UI.S("controls.settingLabel")},Auto,{UI.S("spacing.gap")},Auto"), Classes = { "row" } };
            Grid.SetColumn(fgSwatch, 1); Grid.SetColumn(hex, 3);
            row.Children.Add(UI.Text("Color", muted: true)); row.Children.Add(fgSwatch); row.Children.Add(hex);
            Root = row;
            return;
        }

        Control head;
        var swap = new IconButton("swap", "Swap colors (X)", small: true, onClick: onSwap);
        if (single)
        {
            // One color: its swatch and hex. 40 high: its own kind of row.
            fgSwatch.Width = fgSwatch.Height = 24;
            AutomationProperties.SetName(fgSwatch, "Color");
            var one = new StackPanel { Orientation = Orientation.Horizontal, Spacing = UI.S("spacing.gap"), Height = 40, Classes = { "color-head" }, Children = { fgSwatch, hex } };
            fgSwatch.VerticalAlignment = VerticalAlignment.Center; hex.VerticalAlignment = VerticalAlignment.Center;
            head = one;
        }
        else
        {
            // The head, as the Mac run settled it: the foreground swatch over the background one, overlapping,
            // swap above the background's corner, the reset (black on white) below the foreground's, and the
            // hex field at the right. A tap on either swatch opens the color flyout for that color.
            double sw = UI.S("controls.colorSwatch.width"), sh = UI.S("controls.colorSwatch.height"), off = UI.S("controls.colorSwatch.overlap");
            fgSwatch.Width = bgSwatch.Width = sw; fgSwatch.Height = bgSwatch.Height = sh;
            AutomationProperties.SetName(fgSwatch, "Foreground color"); AutomationProperties.SetName(bgSwatch, "Background color");
            ToolTip.SetTip(fgSwatch, "Foreground color: tap to edit"); ToolTip.SetTip(bgSwatch, "Background color: tap to edit");
            var reset = new IconButton("defaultColors", "Black on white", small: true, onClick: onReset);
            reset.Button.Width = reset.Button.Height = 22; ResetButton = reset.Button;
            var pair = new Canvas { Width = off + sw + 4 + 24, Height = 22 + sh, Children = { bgSwatch, fgSwatch, swap.Button, reset.Button } };
            Canvas.SetLeft(bgSwatch, off); Canvas.SetTop(bgSwatch, 22);
            Canvas.SetLeft(swap.Button, sw + 4); Canvas.SetTop(swap.Button, -2);
            Canvas.SetLeft(reset.Button, 0); Canvas.SetTop(reset.Button, sh);
            foreach (var (b, which) in new[] { (fgSwatch, "fg"), (bgSwatch, "bg") })
            {
                b.Cursor = new Cursor(StandardCursorType.Hand); b.Classes.Add("color-swatch");
                b.PointerPressed += (_, e) => { e.Handled = true; log?.Invoke("pick " + which); onPick?.Invoke(which, b); };
            }
            hex.Width = 100; hex.VerticalAlignment = VerticalAlignment.Center;
            var g = new DockPanel { Height = 22 + sh + 4, Classes = { "color-head" } };
            pair.HorizontalAlignment = HorizontalAlignment.Left;
            DockPanel.SetDock(hex, Dock.Right); g.Children.Add(hex); g.Children.Add(pair);
            head = g;
        }

        // In the dock the wheel is smaller (dockDiameter at the dock's 240 width, growing with it); in a flyout it is full size.
        double full = UI.S("controls.colorWheel.diameter"), dockD = UI.S("controls.colorWheel.dockDiameter");
        wheel = single || onPick == null
            ? new HueTriangle(full) { HorizontalAlignment = HorizontalAlignment.Center, Margin = new Thickness(0, 4) }
            : new HueTriangle(full, w => (w - (UI.S("regions.leftDock.width") - UI.S("spacing.border") - 2 * UI.S("spacing.dockPadding") - full)) * dockD / full) { HorizontalAlignment = HorizontalAlignment.Center, Margin = new Thickness(0, 4) };
        wheel.ColorPicked += (c, phase) => { fg = Hex.Of(c); ShowFg(fromWheel: true); if (phase == Phase.End) this.onColor(fg); };

        var rgbRow = new Grid { Height = UI.S("controls.settingRow"), ColumnDefinitions = new ColumnDefinitions("Auto,*,6,Auto,*,6,Auto,*"), Classes = { "row" } };
        string[] names = ["R", "G", "B"];
        for (int i = 0; i < 3; i++)
        {
            var label = UI.Text(names[i], muted: true); label.Margin = new Thickness(0, 0, 4, 0);
            var box = rgb[i] = new TextBox { Classes = { "field", "num" } };
            AutomationProperties.SetName(box, names[i]);
            box.AddHandler(InputElement.KeyDownEvent, (_, e) => { if (e.Key == Key.Enter) { CommitRgb(); e.Handled = true; } }, RoutingStrategies.Tunnel);
            box.LostFocus += (_, _) => CommitRgb();
            Grid.SetColumn(label, i * 3); Grid.SetColumn(box, i * 3 + 1);
            rgbRow.Children.Add(label); rgbRow.Children.Add(box);
        }

        var favRow = new Grid { Height = UI.S("controls.favoriteSwatch") + 4, ColumnDefinitions = new ColumnDefinitions(string.Join(",", Enumerable.Repeat("*", 8))) };
        for (int i = 0; i < 8; i++)
        {
            int k = i;
            var f = favs[i] = new Border
            {
                Width = UI.S("controls.favoriteSwatch"), Height = UI.S("controls.favoriteSwatch"), CornerRadius = new CornerRadius(3),
                BorderBrush = UI.P["border"], BorderThickness = new Thickness(1), HorizontalAlignment = HorizontalAlignment.Center, Cursor = new Cursor(StandardCursorType.Hand),
            };
            ToolTip.SetTip(f, "Favorite: tap to save or pick, right-click to clear, drag to reorder");
            f.PointerPressed += (_, e) => { if (e.GetCurrentPoint(f).Properties.IsRightButtonPressed) { favorites[k] = null; DrawFavs(); this.onFavorites(favorites.ToArray()); } else dragFrom = k; e.Handled = true; };
            f.PointerReleased += (_, e) =>
            {
                if (dragFrom < 0) return;
                var over = Array.FindIndex(favs, b => b.Bounds.Contains(e.GetPosition(b.Parent as Visual)));
                int from = dragFrom; dragFrom = -1;
                if (over >= 0 && over != from) { (favorites[from], favorites[over]) = (favorites[over], favorites[from]); DrawFavs(); this.onFavorites(favorites.ToArray()); return; }
                if (favorites[from] == null) { favorites[from] = fg; DrawFavs(); this.onFavorites(favorites.ToArray()); }
                else { fg = favorites[from]!; ShowFg(); this.onColor(fg); }
            };
            Grid.SetColumn(f, i); favRow.Children.Add(f);
        }
        Root = new StackPanel
        {
            Children = { head, wheel, rgbRow, new TextBlock { Text = "Favorites", FontSize = UI.S("text.small"), Foreground = UI.P["textMuted"], Margin = new Thickness(0, 4, 0, 2) }, favRow },
        };
    }

    void CommitHex()
    {
        if (!Hex.Valid(hex.Text ?? "")) { hex.Text = fg; return; }
        var v = Hex.Of(Hex.Parse(hex.Text)); if (v == fg) return;
        fg = v; ShowFg(); onColor(fg);
    }
    void CommitRgb()
    {
        var parts = rgb.Select(b => int.TryParse(b.Text, out var n) ? Math.Clamp(n, 0, 255) : -1).ToArray();
        if (parts.Any(p => p < 0)) { ShowFg(); return; }
        var v = Hex.Of(Color.FromRgb((byte)parts[0], (byte)parts[1], (byte)parts[2])); if (v == fg) return;
        fg = v; ShowFg(); onColor(fg);
    }
    void ShowFg(bool fromWheel = false)
    {
        var c = Hex.Parse(fg);
        fgSwatch.Background = new SolidColorBrush(c);
        if (!hex.IsFocused) hex.Text = fg;
        if (!plain)
        {
            byte[] v = [c.R, c.G, c.B];
            for (int i = 0; i < 3; i++) if (!rgb[i].IsFocused) rgb[i].Text = v[i].ToString(CultureInfo.InvariantCulture);
            if (!fromWheel) wheel!.SetColor(c);
        }
    }
    void DrawFavs()
    {
        for (int i = 0; i < 8; i++)
        {
            favs[i].Background = favorites[i] is string s ? new SolidColorBrush(Hex.Parse(s)) : Brushes.Transparent;
            favs[i].BorderBrush = favorites[i] == null ? UI.P["border"] : UI.P["border"];
            AutomationProperties.SetName(favs[i], favorites[i] is string s2 ? "Favorite " + s2 : "Empty favorite");
        }
    }

    public void Update(ColorInfo c)
    {
        if (!string.Equals(c.Fg, fg, StringComparison.OrdinalIgnoreCase) || fgSwatch.Background == null) { fg = c.Fg.ToLowerInvariant(); ShowFg(); }
        bg = c.Bg; bgSwatch.Background = new SolidColorBrush(Hex.Parse(bg));
        if (!plain) { for (int i = 0; i < 8; i++) favorites[i] = i < c.Favorites.Count ? c.Favorites[i] : null; DrawFavs(); }
    }
}
