// The layer list: one 40-unit row per layer, top of the stack first, then the paper.
// A row: grip, visibility, lock, alpha lock, thumbnail, name and, below it, the blend mode and opacity.
// Tap selects, double-tap renames, right-click or a long press opens the layer menu. Dragging the grip,
// the thumbnail or the name moves the layer: a thin line between rows reorders it, the whole row of a
// group lit up puts it inside that group, at the top. From 3A, the blend mode on the second line opens
// the blend menu and the percentage goes to the opacity field.
using Avalonia;
using Avalonia.Automation;
using Avalonia.Controls;
using Avalonia.Input;
using Avalonia.Interactivity;
using Avalonia.Layout;
using Avalonia.Media;
using Avalonia.Media.Imaging;
using Avalonia.Threading;

namespace PenShell;

public sealed class LayerList
{
    public StackPanel Root { get; } = new() { Classes = { "layer-list" } };
    readonly Action<string> onSelect;
    readonly Action<string, string> onToggle;            // id, visible | locked | alphaLocked
    readonly Action<string, Point> onMenu;               // id, where (in the window)
    readonly Action<string, string> onRename;
    readonly Action<string, string, bool> onMove;        // id, target, above
    readonly Action<Control> onPaperColor;               // the paper's swatch, tapped
    readonly Action<string, Control>? onBlend;           // id, the blend mode tapped (null: the blend mode is plain text)
    readonly Action<string>? onOpacity;                  // id: the percentage tapped
    readonly Action<string, string>? onMoveInto;         // id, the group it was dropped on
    readonly Func<string, int, int, Bitmap?> getThumb;
    readonly Dictionary<string, (int changed, Bitmap? bmp)> thumbs = [];
    readonly Log? log;
    IReadOnlyList<LayerInfo> layers = [];
    string? current;
    (IReadOnlyList<LayerInfo> ls, string? current, PaperInfo? paper, string? highlight)? last;
    bool drawnWide;
    string? renaming;
    string? dragId;

    public LayerList(Action<string>? onSelect = null, Action<string, string>? onToggle = null, Action<string, Point>? onMenu = null,
        Action<string, string>? onRename = null, Action<string, string, bool>? onMove = null, Func<string, int, int, Bitmap?>? getThumb = null, Log? log = null,
        Action<Control>? onPaperColor = null, Action<string, Control>? onBlend = null, Action<string>? onOpacity = null, Action<string, string>? onMoveInto = null)
    {
        this.onBlend = onBlend == null ? null : (id, c) => { log?.Invoke("blend " + id); onBlend(id, c); };
        this.onOpacity = onOpacity == null ? null : id => { log?.Invoke("opacity " + id); onOpacity(id); };
        this.onMoveInto = onMoveInto == null ? null : (id, g) => { log?.Invoke($"move {id} into {g}"); onMoveInto(id, g); };
        this.onPaperColor = c => { log?.Invoke("paper.color"); onPaperColor?.Invoke(c); };
        this.log = log;
        this.onSelect = id => { log?.Invoke("select " + id); onSelect?.Invoke(id); };
        this.onToggle = (id, k) => { log?.Invoke($"toggle {k} {id}"); onToggle?.Invoke(id, k); };
        this.onMenu = (id, p) => { log?.Invoke("menu " + id); onMenu?.Invoke(id, p); };
        this.onRename = (id, n) => { log?.Invoke($"rename {id} {n}"); onRename?.Invoke(id, n); };
        this.onMove = (id, t, above) => { log?.Invoke($"move {id} {(above ? "above" : "below")} {t}"); onMove?.Invoke(id, t, above); };
        this.getThumb = getThumb ?? ((_, _, _) => null);
        // A dock widened past the point where blend modes fit in full draws the rows again with full names, and back.
        Root.SizeChanged += (_, _) => { if (this.onBlend != null && last is { } l && (Root.Bounds.Width >= 330) != drawnWide && dragId == null) Update(l.ls, l.current, l.paper, l.highlight); };
    }

    Button Toggle(LayerInfo L, string kind, bool on, string iconOn, string iconOff, string labelOn, string labelOff)
    {
        double s = UI.S("controls.layerRowIcon");
        var label = $"{(on ? labelOn : labelOff)}: {L.Name}";
        var b = new Button { Classes = { "flat", "tog" }, Width = s, Height = s, Content = Icons.Make(on ? iconOn : iconOff, 14), Foreground = on ? UI.P["text"] : UI.P["textMuted"], VerticalAlignment = VerticalAlignment.Center };
        if (kind != "visible") b.Opacity = on ? 1 : 0.55;
        ToolTip.SetTip(b, label); AutomationProperties.SetName(b, label);
        b.Click += (_, e) => { onToggle(L.Id, kind); e.Handled = true; };
        return b;
    }

    public void Update(IReadOnlyList<LayerInfo> ls, string? currentId, PaperInfo? paper, string? highlight)
    {
        if (renaming != null) return;   // leave a name being typed alone
        last = (ls, currentId, paper, highlight); drawnWide = Root.Bounds.Width >= 330;
        layers = ls; current = currentId;
        var rows = new List<Control>();
        double rowH = UI.S("controls.layerRow"), tw = UI.S("controls.layerThumb.width"), th = UI.S("controls.layerThumb.height");
        foreach (var L in ls)
        {
            var grip = new Border { Width = UI.S("controls.gripWidth"), Background = Brushes.Transparent, Cursor = new Cursor(StandardCursorType.SizeNorthSouth), Child = Icons.Make("grip", 12), VerticalAlignment = VerticalAlignment.Stretch };
            ToolTip.SetTip(grip, "Drag to move " + L.Name); AutomationProperties.SetName(grip, "Move " + L.Name);
            var img = new Image { Width = tw, Height = th, Stretch = Stretch.Fill, Source = Thumb(L, (int)tw, (int)th) };
            var thumb = new Border { Width = tw, Height = th, Background = Checker(), BorderBrush = UI.P["border"], BorderThickness = new Thickness(1), Child = img, VerticalAlignment = VerticalAlignment.Center };
            var name = new TextBlock { Text = L.Name, FontSize = UI.S("text.body"), Foreground = UI.P["text"], TextTrimming = TextTrimming.CharacterEllipsis, Classes = { "layer-name" } };
            Control meta;
            if (onBlend != null)
            {
                // The blend mode and the opacity are buttons on the second line: the mode, short in a narrow dock
                // and in full when there is room, opens the blend menu; the percentage goes to the opacity field.
                var wide = Root.Bounds.Width >= 330;   // room for the full name (a dock widened past about 350)
                var blend = new Button { Classes = { "flat", "blend-badge" }, Content = wide ? L.Blend : ShortBlend(L.Blend), Tag = L.Id, Height = 16, Padding = new Thickness(2, 0), FontSize = UI.S("text.small"), Foreground = UI.P["accent"], VerticalAlignment = VerticalAlignment.Center };
                ToolTip.SetTip(blend, "Blend mode · " + L.Blend); AutomationProperties.SetName(blend, "Blend mode · " + L.Blend);
                blend.Click += (_, e) => { e.Handled = true; this.onBlend!(L.Id, blend); };
                var pct = new Button { Classes = { "flat", "opacity-badge" }, Content = $"{Math.Round(L.Opacity * 100)}%", Tag = L.Id, Height = 16, Padding = new Thickness(2, 0), FontSize = UI.S("text.small"), Foreground = UI.P["textMuted"], VerticalAlignment = VerticalAlignment.Center };
                ToolTip.SetTip(pct, "Edit layer opacity"); AutomationProperties.SetName(pct, "Edit layer opacity");
                pct.Click += (_, e) => { e.Handled = true; this.onOpacity?.Invoke(L.Id); };
                meta = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 2, Children = { blend, pct } };
                if (L.Kind == "group" && L.Blend == "Pass-through") blend.Content = wide ? "Pass-through" : "Pass";
            }
            else meta = new TextBlock { Text = $"{L.Blend} · {Math.Round(L.Opacity * 100)}%", FontSize = UI.S("text.small"), Foreground = UI.P["textMuted"], TextTrimming = TextTrimming.CharacterEllipsis };
            var names = new StackPanel { VerticalAlignment = VerticalAlignment.Center, Margin = new Thickness(6, 0, 4, 0), Children = { name, meta } };
            // Each of the first three levels indents the row's contents; deeper levels stay at the third.
            var indent = Math.Min(L.Depth, (int)UI.S("controls.treeIndentLevels")) * UI.S("controls.treeIndent");
            var grid = new Grid { ColumnDefinitions = new ColumnDefinitions($"Auto,Auto,Auto,Auto,Auto,*"), Margin = new Thickness(indent, 0, 0, 0) };
            Control[] cells = [grip, Toggle(L, "visible", L.Visible, "eye", "eyeOff", "Hide", "Show"), Toggle(L, "locked", L.Locked, "lock", "unlock", "Unlock", "Lock"),
                Toggle(L, "alphaLocked", L.AlphaLocked, "alphaLock", "alphaLock", "Turn off alpha lock", "Lock transparent pixels"), thumb, names];
            for (int i = 0; i < cells.Length; i++) { Grid.SetColumn(cells[i], i); grid.Children.Add(cells[i]); }
            thumb.Margin = new Thickness(4, 0, 0, 0);
            var row = new Border
            {
                Height = rowH, Child = grid, CornerRadius = new CornerRadius(UI.S("spacing.radius")), BorderThickness = new Thickness(1),
                Background = L.Id == currentId ? UI.P["selected"] : Brushes.Transparent,
                BorderBrush = L.Id == highlight ? UI.P["warning"] : L.Id == currentId ? UI.P["accent"] : Brushes.Transparent,
                Classes = { "layer-row" }, Tag = L.Id,
            };
            AutomationProperties.SetName(row, L.Name);
            Wire(row, grip, name, L, thumb);
            rows.Add(row);
        }
        if (paper != null)
        {
            var sw = new Border { Width = tw, Height = th, Background = new SolidColorBrush(Hex.Parse(paper.Color)), BorderBrush = UI.P["border"], BorderThickness = new Thickness(1), Margin = new Thickness(4, 0, 0, 0), VerticalAlignment = VerticalAlignment.Center };
            // Tap the swatch to change the paper's color (the Mac run's; double-click, as in Clip Studio Paint, still works).
            ToolTip.SetTip(sw, "Change paper color"); AutomationProperties.SetName(sw, $"Paper color {paper.Color}: tap to change");
            sw.Cursor = new Cursor(StandardCursorType.Hand); sw.Classes.Add("paper-swatch");
            sw.Tapped += (_, e) => { e.Handled = true; onPaperColor(sw); };
            var eye = Toggle(new LayerInfo("paper", "paper", "Paper", paper.Visible, false, false, 1, "Normal", 0), "visible", paper.Visible, "eye", "eyeOff", "Hide", "Show");
            eye.Margin = new Thickness(UI.S("controls.gripWidth"), 0, 0, 0);
            var g = new StackPanel { Orientation = Orientation.Horizontal, Children = { eye, sw, new TextBlock { Text = "Paper", Margin = new Thickness(6, 0), VerticalAlignment = VerticalAlignment.Center, FontSize = UI.S("text.body"), Foreground = UI.P["text"] } } };
            var pr = new Border { Height = rowH, Child = g, Classes = { "layer-row", "paper" }, Tag = "paper", BorderThickness = new Thickness(1), BorderBrush = Brushes.Transparent };
            rows.Add(pr);
        }
        Root.Children.Clear();
        Root.Children.AddRange(rows);
        foreach (var id in thumbs.Keys.Except(ls.Select(l => l.Id)).ToList()) thumbs.Remove(id);
    }

    Bitmap? Thumb(LayerInfo L, int w, int h)
    {
        if (thumbs.TryGetValue(L.Id, out var t) && t.changed == L.Changed) return t.bmp;
        var b = getThumb(L.Id, w, h); thumbs[L.Id] = (L.Changed, b); return b;
    }

    static IBrush? checker;
    static IBrush Checker() => checker ??= new VisualBrush
    {
        TileMode = TileMode.Tile, DestinationRect = new RelativeRect(0, 0, 8, 8, RelativeUnit.Absolute), SourceRect = new RelativeRect(0, 0, 8, 8, RelativeUnit.Absolute),
        Visual = new Canvas { Width = 8, Height = 8, Background = new SolidColorBrush(Color.Parse("#ffffff")), Children = { new Border { Width = 4, Height = 4, Background = new SolidColorBrush(Color.Parse("#cccccc")) }, Place(new Border { Width = 4, Height = 4, Background = new SolidColorBrush(Color.Parse("#cccccc")) }) } },
    };
    static Control Place(Control c) { Canvas.SetLeft(c, 4); Canvas.SetTop(c, 4); return c; }

    static readonly Dictionary<string, string> Short = new()
    {
        ["Normal"] = "N", ["Multiply"] = "M", ["Darken"] = "Dk", ["Color burn"] = "CB", ["Screen"] = "S", ["Lighten"] = "Lt", ["Color dodge"] = "CD", ["Add"] = "A",
        ["Overlay"] = "O", ["Soft light"] = "SL", ["Hard light"] = "HL", ["Difference"] = "Df", ["Exclusion"] = "Ex", ["Hue"] = "H", ["Saturation"] = "Sa", ["Color"] = "C", ["Luminosity"] = "Lu",
    };
    /// <summary>A blend mode's short form, for a narrow dock: N, M, CB, SL…</summary>
    public static string ShortBlend(string mode) => Short.TryGetValue(mode, out var s) ? s : mode.Length <= 2 ? mode : mode[..2];

    void Wire(Border row, Control grip, TextBlock name, LayerInfo L, Control thumb)
    {
        DispatcherTimer? press = null;
        row.PointerPressed += (_, e) =>
        {
            var pt = e.GetCurrentPoint(row);
            if (pt.Properties.IsRightButtonPressed) { onSelect(L.Id); onMenu(L.Id, e.GetPosition(TopLevel.GetTopLevel(row))); e.Handled = true; return; }
            if (grip.IsPointerOver) { dragId = L.Id; e.Pointer.Capture(row); e.Handled = true; return; }
            if (e.ClickCount == 2) { Rename(row, name, L); e.Handled = true; return; }
            // The thumbnail and the name drag too, once the pen has moved a little (a tap still selects).
            static bool Over(Control c, PointerEventArgs ev) { var q = ev.GetPosition(c); return q.X >= 0 && q.Y >= 0 && q.X < c.Bounds.Width && q.Y < c.Bounds.Height; }
            if (Over(thumb, e) || Over(name, e)) { pendingDrag = (L.Id, e.GetPosition(Root)); e.Pointer.Capture(row); }
            onSelect(L.Id);
            if (e.Pointer.Type != PointerType.Mouse)
            {
                var where = e.GetPosition(TopLevel.GetTopLevel(row));
                press = new DispatcherTimer(TimeSpan.FromMilliseconds(UI.T.TimingMs("longPressMs")), DispatcherPriority.Input, (_, _) => { press?.Stop(); press = null; onMenu(L.Id, where); });
                press.Start();
            }
        };
        row.PointerMoved += (_, e) =>
        {
            if (press != null && !row.IsPointerOver) { press.Stop(); press = null; }
            if (dragId == null && pendingDrag is { } pd && Point.Distance(pd.at, e.GetPosition(Root)) > 4) { dragId = pd.id; pendingDrag = null; press?.Stop(); press = null; }
            if (dragId != null) ShowDrop(e);
        };
        row.PointerReleased += (_, e) =>
        {
            press?.Stop(); press = null;
            if (pendingDrag != null) { pendingDrag = null; e.Pointer.Capture(null); }
            if (dragId == null) return;
            var (target, above, into) = DropAt(e);
            var id = dragId; dragId = null; e.Pointer.Capture(null); ClearDrop();
            if (target == null || target == id) return;
            if (into && onMoveInto != null) onMoveInto(id, target); else onMove(id, target, above);
        };
        row.ContextRequested += (_, e) => { if (e.TryGetPosition(TopLevel.GetTopLevel(row), out var p)) { onSelect(L.Id); onMenu(L.Id, p); } e.Handled = true; };
    }

    (string id, Point at)? pendingDrag;

    /// <summary>
    /// Where a drag would drop: the row under the pen, and above or below it. Over the middle half of a
    /// group's row (one the dragged layer is not already inside), it goes into that group instead.
    /// </summary>
    public (string? target, bool above, bool into) DropAt(PointerEventArgs e) => DropAtY(r => e.GetPosition(r).Y);
    public (string? target, bool above, bool into) DropAtY(Func<Control, double> yIn)
    {
        foreach (var r in Root.Children.OfType<Border>())
        {
            if (r.Tag is not string id || id == "paper") continue;
            var y = yIn(r); var h = r.Bounds.Height;
            if (y < 0 || y >= h) continue;
            var L = layers.FirstOrDefault(l => l.Id == id);
            if (L?.Kind == "group" && onMoveInto != null && y >= h / 4 && y < h * 3 / 4) return (id, false, true);
            return (id, y < h / 2, false);
        }
        return (null, false, false);
    }
    void ShowDrop(PointerEventArgs e)
    {
        var (t, above, into) = DropAt(e);
        foreach (var r in Root.Children.OfType<Border>())
        {
            bool hit = (string?)r.Tag == t && t != dragId;
            r.BorderThickness = !hit ? new Thickness(1) : into ? new Thickness(2) : above ? new Thickness(1, 3, 1, 1) : new Thickness(1, 1, 1, 3);
            if (r.Classes.Contains("drop-into") != (hit && into)) { r.Classes.Set("drop-into", hit && into); r.Background = hit && into ? UI.P["selected"] : (string?)r.Tag == current ? UI.P["selected"] : Brushes.Transparent; }
        }
    }
    void ClearDrop() { foreach (var r in Root.Children.OfType<Border>()) { r.BorderThickness = new Thickness(1); if (r.Classes.Contains("drop-into")) { r.Classes.Remove("drop-into"); r.Background = (string?)r.Tag == current ? UI.P["selected"] : Brushes.Transparent; } } }

    void Rename(Border row, TextBlock name, LayerInfo L)
    {
        var box = new TextBox { Classes = { "field" }, Text = L.Name, Margin = new Thickness(0) };
        AutomationProperties.SetName(box, "Layer name");
        var parent = (Panel)name.Parent!;
        int i = parent.Children.IndexOf(name);
        parent.Children[i] = box;
        renaming = L.Id;
        bool done = false;
        void Finish(bool accept)
        {
            if (done) return; done = true; renaming = null;
            parent.Children[i] = name;
            var n = box.Text?.Trim() ?? "";
            if (accept && n.Length > 0 && n != L.Name) { name.Text = n; onRename(L.Id, n); }
        }
        box.AddHandler(InputElement.KeyDownEvent, (_, e) =>
        {
            if (e.Key == Key.Enter) { Finish(true); e.Handled = true; }
            else if (e.Key == Key.Escape) { Finish(false); e.Handled = true; }
        }, RoutingStrategies.Tunnel);
        box.LostFocus += (_, _) => Finish(true);
        Dispatcher.UIThread.Post(() => { box.Focus(); box.SelectAll(); }, DispatcherPriority.Input);
    }

    /// <summary>Start renaming a layer, as the Rename command does.</summary>
    public void BeginRename(string id)
    {
        var row = Root.Children.OfType<Border>().FirstOrDefault(r => (string?)r.Tag == id);
        var L = layers.FirstOrDefault(l => l.Id == id);
        var name = row?.GetVisualDescendantsOfType<TextBlock>().FirstOrDefault(t => t.Classes.Contains("layer-name"));
        if (row != null && L != null && name != null) Rename(row, name, L);
    }
}

static class VisualExtensions
{
    public static IEnumerable<T> GetVisualDescendantsOfType<T>(this Visual v) where T : Visual
        => Avalonia.VisualTree.VisualExtensions.GetVisualDescendants(v).OfType<T>();
}
