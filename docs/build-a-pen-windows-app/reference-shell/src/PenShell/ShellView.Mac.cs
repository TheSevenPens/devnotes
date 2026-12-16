// What the Mac run (codex-macpendemo-1, December 2026) settled after Seven used it on the Cintiq, brought
// into this shell: docks the artist resizes, the dynamics popup, and the blend menu on a layer row.
// The shell spec's "What the Mac run changed" page lists each, with the reason.
using Avalonia;
using Avalonia.Automation;
using Avalonia.Controls;
using Avalonia.Input;
using Avalonia.Layout;
using Avalonia.Media;

namespace PenShell;

public sealed partial class ShellView
{
    // ---- docks the artist resizes ----
    // Drag a dock's inner edge to widen it from 240 up to 480; double-click the edge to put it back.
    // The widths are kept. When the window is too narrow for both, they shrink together toward 240,
    // always leaving the canvas 320, and grow back when it widens again.
    double prefLeft, prefRight;
    public Border LeftEdge { get; private set; } = null!;
    public Border RightEdge { get; private set; } = null!;
    double BaseLeft => faults.Contains("wideDock") ? 260 : T.Size("regions.leftDock.width");
    double BaseRight => T.Size("regions.rightDock.width");

    void BuildDockEdges()
    {
        prefLeft = Math.Clamp(Prefs.Get("shell.dock.left", BaseLeft), BaseLeft, T.Size("regions.leftDock.maxWidth"));
        prefRight = Math.Clamp(Prefs.Get("shell.dock.right", BaseRight), BaseRight, T.Size("regions.rightDock.maxWidth"));
        LeftEdge = Edge(left: true); RightEdge = Edge(left: false);
        Main.SizeChanged += (_, _) => ArrangeDocks();
        ArrangeDocks();
    }

    Border Edge(bool left)
    {
        var grip = new Border { Width = 3, Height = 44, CornerRadius = new CornerRadius(1.5), Background = Palette["border"], HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center, IsHitTestVisible = false };
        var e = new Border
        {
            Width = 7, Background = Brushes.Transparent, Cursor = new Cursor(StandardCursorType.SizeWestEast), Child = grip, ZIndex = 5,
            HorizontalAlignment = left ? HorizontalAlignment.Right : HorizontalAlignment.Left, Name = left ? "dock-left-edge" : "dock-right-edge",
        };
        var tip = "Drag to resize. Double-click to reset.";
        ToolTip.SetTip(e, tip); AutomationProperties.SetName(e, left ? "Left dock width" : "Right dock width");
        Grid.SetRow(e, 2); Grid.SetColumn(e, left ? 0 : 2);
        Main.Children.Add(e);
        double startX = 0, startW = 0; bool dragging = false;
        e.PointerPressed += (_, ev) =>
        {
            ev.Handled = true;
            if (ev.ClickCount == 2) { ResizeDock(left, left ? BaseLeft : BaseRight); return; }
            dragging = true; startX = ev.GetPosition(Main).X; startW = DockWidth(left); ev.Pointer.Capture(e);
        };
        e.PointerMoved += (_, ev) => { if (dragging) ResizeDock(left, startW + (ev.GetPosition(Main).X - startX) * (left ? 1 : -1)); };
        e.PointerReleased += (_, ev) => { if (!dragging) return; dragging = false; ev.Pointer.Capture(null); ev.Handled = true; };
        e.PointerCaptureLost += (_, _) => dragging = false;
        return e;
    }

    public double DockWidth(bool left) => Main.ColumnDefinitions[left ? 0 : 2].Width.Value;

    /// <summary>Set a dock's width as a drag of its edge would, within its limits, and keep it. Public for tests.</summary>
    public void ResizeDock(bool left, double width)
    {
        double b = left ? BaseLeft : BaseRight, max = T.Size(left ? "regions.leftDock.maxWidth" : "regions.rightDock.maxWidth");
        double room = Main.Bounds.Width > 0 ? Main.Bounds.Width - DockWidth(!left) - T.Size("regions.canvasWhileResizing.width") - 2 * T.Size("spacing.border") : max;
        var w = Math.Max(b, Math.Min(Math.Round(width), Math.Min(max, room)));
        if (left) { prefLeft = w; Prefs.Set("shell.dock.left", w); } else { prefRight = w; Prefs.Set("shell.dock.right", w); }
        ArrangeDocks();
    }

    void ArrangeDocks()
    {
        if (prefLeft == 0) return;   // not built yet
        LeftEdge.IsVisible = RightEdge.IsVisible = !panelsHidden;
        if (panelsHidden) { SetColumn(0, 0); SetColumn(2, 0); return; }
        double bl = BaseLeft, br = BaseRight, W = Main.Bounds.Width, l = prefLeft, r = prefRight;
        if (W > 0)
        {
            var available = Math.Max(0, W - bl - br - T.Size("regions.canvasWhileResizing.width") - 2 * T.Size("spacing.border"));
            var extra = prefLeft + prefRight - bl - br;
            var ratio = extra <= 0 ? 1 : Math.Min(1, available / extra);
            l = bl + Math.Floor((prefLeft - bl) * ratio); r = br + Math.Floor((prefRight - br) * ratio);
        }
        SetColumn(0, l); SetColumn(2, r);
    }
    void SetColumn(int i, double w) { if (Main.ColumnDefinitions[i].Width.Value != w || !Main.ColumnDefinitions[i].Width.IsAbsolute) Main.ColumnDefinitions[i].Width = new GridLength(w); }

    // ---- the dynamics popup ----
    /// <summary>The open dynamics popup, for tests; null when none is open.</summary>
    public Control? DynamicsPopupControl { get; private set; }
    /// <summary>The curve in the open dynamics popup, for tests.</summary>
    public DynamicsCurve? DynamicsCurveControl { get; private set; }

    /// <summary>
    /// The sensor and curve for one brush characteristic, opened from its DYN button: the characteristic first
    /// in the title ("Size dynamics"), then the sensor that drives it, the curve with its two thresholds as dots
    /// on the curve, Bend, Reset, and any extra rows (Minimum size, for Size). It stays open beside the brush
    /// settings flyout; another DYN button switches to that characteristic.
    /// </summary>
    public void DynamicsPopup(string path, Control anchor)
    {
        SettingInfo? Info() => (snap.Settings ?? []).FirstOrDefault(s => s.Path == path && s.Dynamics != null);
        var st = Info(); if (st == null) return;
        Surface? pop = null;
        var title = new TextBlock { Text = st.Label + " dynamics", FontWeight = FontWeight.SemiBold, FontSize = T.Size("text.body") + 2, VerticalAlignment = VerticalAlignment.Center };
        var close = new IconButton("close", "Close dynamics", small: true, onClick: () => { if (pop != null) CloseFrom(pop); });
        var head = new DockPanel { Height = T.Size("controls.sectionHeader") + 4 };
        DockPanel.SetDock(close.Button, Dock.Right); head.Children.Add(close.Button); head.Children.Add(title);
        var d = st.Dynamics!;
        var sensor = new ChoiceRow("Sensor", d.Sensor, d.Sensors, (_, v) => app.SetValue(path + ".dynamics.sensor", v, Phase.End));
        var curve = new DynamicsCurve(T.Size("controls.dynamics.curve")) { HorizontalAlignment = HorizontalAlignment.Center, Margin = new Thickness(0, 8) };
        curve.Moved += (which, v, phase) => app.SetValue(path + ".dynamics." + which, v, phase);
        var bend = new SettingRow("Bend", Math.Round(d.Bend * 100), -100, 100, 1, "%", (p, v) => app.SetValue(path + ".dynamics.bend", v / 100, p));
        var reset = new Button { Classes = { "flat", "text" }, Content = "Reset", Height = T.Size("controls.height"), HorizontalAlignment = HorizontalAlignment.Right };
        ToolTip.SetTip(reset, "The full range and a straight response"); AutomationProperties.SetName(reset, "Reset curve");
        reset.Click += (_, _) => app.SetValue(path + ".dynamics.reset", null, Phase.End);
        var extras = new StackPanel();
        var extraRows = new Dictionary<string, Action<SettingInfo>>();
        foreach (var x in d.Extra ?? []) { var (row, upd) = SettingControl(x, labelWidth: 92); extraRows[x.Path] = upd; extras.Children.Add(row); }
        var body = new StackPanel { Children = { head, sensor.Root, curve, bend.Root, reset, extras } };
        var el = new Border
        {
            Classes = { "flyout", "dynamics" }, Width = T.Size("controls.dynamics.popupWidth"), Background = Palette["panelRaised"], BorderBrush = Palette["border"], BorderThickness = new Thickness(1),
            CornerRadius = new CornerRadius(10), Padding = new Thickness(14, 4, 14, 12),
            BoxShadow = new BoxShadows(new BoxShadow { OffsetY = 4, Blur = 16, Color = T.Color(ResolvedTheme, "shadow") }), Child = body,
        };
        AutomationProperties.SetName(el, st.Label + " dynamics");
        void Show()
        {
            var s = Info(); if (s?.Dynamics is not DynamicsInfo dd) { if (pop != null) CloseFrom(pop); return; }
            sensor.Update(dd.Sensor); bend.Update(Math.Round(dd.Bend * 100)); curve.Set(dd.Low, dd.High, dd.Bend, dd.Active);
            foreach (var x in dd.Extra ?? []) if (extraRows.TryGetValue(x.Path, out var u)) u(x);
        }
        Show();
        // Beside the brush settings flyout when it is open, else beside the left dock, level with the button.
        var flyout = open.FirstOrDefault(o => o.Kind == "flyout" && o.El.Classes.Contains("flyout") && !o.El.Classes.Contains("color-flyout") && !o.El.Classes.Contains("paper-flyout"));
        var a = RectIn(anchor);
        var right = flyout != null ? RectIn(flyout.El).Right : RectIn(LeftDock).Right;
        pop = OpenSurfaceControl(el, "dynamics", new Rect(right + 6 - 1, Math.Max(0, a.Center.Y - 46), 1, 1), beside: true, owner: anchor,
            onClose: () => { DynamicsPopupControl = null; DynamicsCurveControl = null; });
        pop.Redraw = Show;
        DynamicsPopupControl = el; DynamicsCurveControl = curve;
    }

    // ---- the blend menu on a layer row ----
    /// <summary>
    /// The blend modes, opened from a layer row's blend mode. Hovering previews a mode, choosing keeps it,
    /// closing without a choice puts back the one it had.
    /// </summary>
    void BlendMenu(string id, Control anchor)
    {
        var modes = snap.BlendModes; if (modes == null) return;
        app.SetValue("layer.current", id, Phase.End);
        var was = snap.Layers?.FirstOrDefault(l => l.Id == id)?.Blend;
        bool chosen = false, previewed = false;
        var list = new StackPanel { Classes = { "menu-list" } };
        Surface? s = null;
        foreach (var m in modes)
        {
            if (m == null) { list.Children.Add(new Border { Height = 1, Margin = new Thickness(0, 4), Background = Palette["border"], Classes = { "menu-sep" } }); continue; }
            var mode = m;
            var g = new Grid { ColumnDefinitions = new ColumnDefinitions("22,*"), Margin = new Thickness(6, 0, 10, 0) };
            if (mode == was) g.Children.Add(Icons.Make("check", 14));
            var t = new TextBlock { Text = mode, VerticalAlignment = VerticalAlignment.Center }; Grid.SetColumn(t, 1); g.Children.Add(t);
            var b = new Button { Classes = { "flat", "menu-item" }, Content = g, Height = T.Size("controls.menuItem"), HorizontalAlignment = HorizontalAlignment.Stretch, HorizontalContentAlignment = HorizontalAlignment.Stretch, Tag = "blend." + mode };
            AutomationProperties.SetName(b, mode);
            b.PointerEntered += (_, _) => { previewed = true; app.SetValue("layer.blend", (id, (string?)mode), Phase.Change); };
            b.Click += (_, _) => { chosen = true; app.SetValue("layer.blend", (id, (string?)mode), Phase.End); if (s != null) CloseFrom(s); };
            list.Children.Add(b);
        }
        var el = new Border
        {
            Classes = { "menu" }, MinWidth = T.Size("controls.menuMinWidth"), Background = Palette["panelRaised"], BorderBrush = Palette["border"], BorderThickness = new Thickness(1),
            CornerRadius = new CornerRadius(T.Size("spacing.radius")), Padding = new Thickness(0, 4),
            BoxShadow = new BoxShadows(new BoxShadow { OffsetY = 4, Blur = 16, Color = T.Color(ResolvedTheme, "shadow") }),
            Child = new ScrollViewer { Content = list },
        };
        AutomationProperties.SetName(el, "Blend mode");
        s = OpenSurfaceControl(el, "menu", RectIn(anchor), owner: anchor as Button, onClose: () => { if (!chosen && previewed) app.SetValue("layer.blend", (id, (string?)null), Phase.End); });
    }

    /// <summary>Open a layer row's blend menu, as tapping its blend mode does. For tests.</summary>
    public bool OpenBlendMenu(string id)
    {
        var b = layerList.Root.GetVisualDescendantsOfType<Button>().FirstOrDefault(x => x.Classes.Contains("blend-badge") && (string?)x.Tag == id);
        if (b == null) return false;
        BlendMenu(id, b); return true;
    }
    public LayerList Layers => layerList;
}

/// <summary>
/// The dynamics curve: input across, output up. Two dots sit on the curve: the bottom one is the low
/// threshold (below it the output is 0), the top one where the output reaches full strength. Each drags
/// sideways only. Bend changes the curve between them (a slider under it).
/// </summary>
public sealed class DynamicsCurve : Control
{
    double low, high = 1, bend; bool active = true;
    enum Dot { None, Low, High }
    Dot drag;
    const double Inset = 7;
    public event Action<string, double, Phase>? Moved;
    public DynamicsCurve(double size) { Width = Height = size; Cursor = new Cursor(StandardCursorType.SizeWestEast); AutomationProperties.SetName(this, "Response curve"); }
    public double Low => low; public double High => high;
    public void Set(double low, double high, double bend, bool active) { this.low = low; this.high = high; this.bend = bend; this.active = active; InvalidateVisual(); }
    double Span => Bounds.Width - 2 * Inset;
    /// <summary>Where a dot is drawn, in this control's coordinates. For tests.</summary>
    public Point DotAt(bool lowDot) => lowDot ? new Point(Inset + low * Span, Inset + Span) : new Point(Inset + high * Span, Inset);

    public override void Render(DrawingContext ctx)
    {
        var grid = new Pen(UI.P["border"], 1);
        for (int i = 0; i <= 4; i++)
        {
            var x = Inset + i * Span / 4;
            ctx.DrawLine(grid, new Point(x, Inset), new Point(x, Inset + Span));
            ctx.DrawLine(grid, new Point(Inset, x), new Point(Inset + Span, x));
        }
        var g = new StreamGeometry();
        using (var c = g.Open())
        {
            c.BeginFigure(new Point(Inset, Inset + Span), false);
            for (int i = 0; i <= 160; i++)
            {
                double t = i / 160.0, y = DynamicsInfo.Response(t, low, high, bend);
                c.LineTo(new Point(Inset + t * Span, Inset + Span * (1 - y)));
            }
            c.EndFigure(false);
        }
        var ink = active ? UI.P["accent"] : UI.P["textMuted"];
        ctx.DrawGeometry(null, new Pen(ink, 2), g);
        foreach (var p in new[] { DotAt(true), DotAt(false) }) ctx.DrawEllipse(ink, null, p, 7, 7);
    }

    protected override void OnPointerPressed(PointerPressedEventArgs e)
    {
        var p = e.GetPosition(this);
        drag = p.Y > Bounds.Height / 2 ? Dot.Low : Dot.High;
        e.Pointer.Capture(this); e.Handled = true;
        Move(p, Phase.Begin);
    }
    protected override void OnPointerMoved(PointerEventArgs e) { if (drag != Dot.None) Move(e.GetPosition(this), Phase.Change); }
    protected override void OnPointerReleased(PointerReleasedEventArgs e) { if (drag == Dot.None) return; Move(e.GetPosition(this), Phase.End); drag = Dot.None; e.Pointer.Capture(null); e.Handled = true; }
    void Move(Point p, Phase phase)
    {
        var t = (p.X - Inset) / Math.Max(1, Span);
        if (drag == Dot.Low) { low = Math.Round(Math.Clamp(t, 0, high - 0.01), 2); Moved?.Invoke("low", low, phase); }
        else { high = Math.Round(Math.Clamp(t, low + 0.01, 1), 2); Moved?.Invoke("high", high, phase); }
        InvalidateVisual();
    }
}
