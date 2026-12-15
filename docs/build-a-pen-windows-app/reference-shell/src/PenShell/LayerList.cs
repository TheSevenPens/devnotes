// The layer list: one 40-unit row per layer, top of the stack first, then the paper.
// A row: grip, visibility, lock, alpha lock, thumbnail, name and "blend · opacity".
// Tap selects, double-tap renames, right-click or a long press opens the layer menu,
// dragging the grip moves the layer.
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
    readonly Action<Control> onPaperColor;               // the paper's swatch, double-clicked
    readonly Func<string, int, int, Bitmap?> getThumb;
    readonly Dictionary<string, (int changed, Bitmap? bmp)> thumbs = [];
    readonly Log? log;
    IReadOnlyList<LayerInfo> layers = [];
    string? renaming;
    string? dragId;

    public LayerList(Action<string>? onSelect = null, Action<string, string>? onToggle = null, Action<string, Point>? onMenu = null,
        Action<string, string>? onRename = null, Action<string, string, bool>? onMove = null, Func<string, int, int, Bitmap?>? getThumb = null, Log? log = null,
        Action<Control>? onPaperColor = null)
    {
        this.onPaperColor = c => { log?.Invoke("paper.color"); onPaperColor?.Invoke(c); };
        this.log = log;
        this.onSelect = id => { log?.Invoke("select " + id); onSelect?.Invoke(id); };
        this.onToggle = (id, k) => { log?.Invoke($"toggle {k} {id}"); onToggle?.Invoke(id, k); };
        this.onMenu = (id, p) => { log?.Invoke("menu " + id); onMenu?.Invoke(id, p); };
        this.onRename = (id, n) => { log?.Invoke($"rename {id} {n}"); onRename?.Invoke(id, n); };
        this.onMove = (id, t, above) => { log?.Invoke($"move {id} {(above ? "above" : "below")} {t}"); onMove?.Invoke(id, t, above); };
        this.getThumb = getThumb ?? ((_, _, _) => null);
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
        layers = ls;
        var rows = new List<Control>();
        double rowH = UI.S("controls.layerRow"), tw = UI.S("controls.layerThumb.width"), th = UI.S("controls.layerThumb.height");
        foreach (var L in ls)
        {
            var grip = new Border { Width = UI.S("controls.gripWidth"), Background = Brushes.Transparent, Cursor = new Cursor(StandardCursorType.SizeNorthSouth), Child = Icons.Make("grip", 12), VerticalAlignment = VerticalAlignment.Stretch };
            ToolTip.SetTip(grip, "Drag to move " + L.Name); AutomationProperties.SetName(grip, "Move " + L.Name);
            var img = new Image { Width = tw, Height = th, Stretch = Stretch.Fill, Source = Thumb(L, (int)tw, (int)th) };
            var thumb = new Border { Width = tw, Height = th, Background = Checker(), BorderBrush = UI.P["border"], BorderThickness = new Thickness(1), Child = img, VerticalAlignment = VerticalAlignment.Center };
            var name = new TextBlock { Text = L.Name, FontSize = UI.S("text.body"), Foreground = UI.P["text"], TextTrimming = TextTrimming.CharacterEllipsis, Classes = { "layer-name" } };
            var meta = new TextBlock { Text = $"{L.Blend} · {Math.Round(L.Opacity * 100)}%", FontSize = UI.S("text.small"), Foreground = UI.P["textMuted"], TextTrimming = TextTrimming.CharacterEllipsis };
            var names = new StackPanel { VerticalAlignment = VerticalAlignment.Center, Margin = new Thickness(6, 0, 4, 0), Children = { name, meta } };
            var grid = new Grid { ColumnDefinitions = new ColumnDefinitions($"Auto,Auto,Auto,Auto,Auto,*"), Margin = new Thickness(L.Depth * UI.S("controls.treeIndent"), 0, 0, 0) };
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
            Wire(row, grip, name, L);
            rows.Add(row);
        }
        if (paper != null)
        {
            var sw = new Border { Width = tw, Height = th, Background = new SolidColorBrush(Hex.Parse(paper.Color)), BorderBrush = UI.P["border"], BorderThickness = new Thickness(1), Margin = new Thickness(4, 0, 0, 0), VerticalAlignment = VerticalAlignment.Center };
            // Double-click the swatch to change the paper's color, as in Clip Studio Paint.
            ToolTip.SetTip(sw, "Double-click to change the paper color"); AutomationProperties.SetName(sw, $"Paper color {paper.Color}: double-click to change");
            sw.Cursor = new Cursor(StandardCursorType.Hand); sw.Classes.Add("paper-swatch");
            sw.DoubleTapped += (_, e) => { e.Handled = true; onPaperColor(sw); };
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

    void Wire(Border row, Control grip, TextBlock name, LayerInfo L)
    {
        DispatcherTimer? press = null;
        row.PointerPressed += (_, e) =>
        {
            var pt = e.GetCurrentPoint(row);
            if (pt.Properties.IsRightButtonPressed) { onSelect(L.Id); onMenu(L.Id, e.GetPosition(TopLevel.GetTopLevel(row))); e.Handled = true; return; }
            if (grip.IsPointerOver) { dragId = L.Id; e.Pointer.Capture(row); e.Handled = true; return; }
            if (e.ClickCount == 2) { Rename(row, name, L); e.Handled = true; return; }
            onSelect(L.Id);
            if (e.Pointer.Type != PointerType.Mouse)
            {
                var where = e.GetPosition(TopLevel.GetTopLevel(row));
                press = new DispatcherTimer(TimeSpan.FromMilliseconds(UI.T.TimingMs("longPressMs")), DispatcherPriority.Input, (_, _) => { press?.Stop(); press = null; onMenu(L.Id, where); });
                press.Start();
            }
        };
        row.PointerMoved += (_, e) => { if (press != null && !row.IsPointerOver) { press.Stop(); press = null; } if (dragId != null) ShowDrop(e); };
        row.PointerReleased += (_, e) =>
        {
            press?.Stop(); press = null;
            if (dragId == null) return;
            var (target, above) = DropAt(e);
            var id = dragId; dragId = null; e.Pointer.Capture(null); ClearDrop();
            if (target != null && target != id) onMove(id, target, above);
        };
        row.ContextRequested += (_, e) => { if (e.TryGetPosition(TopLevel.GetTopLevel(row), out var p)) { onSelect(L.Id); onMenu(L.Id, p); } e.Handled = true; };
    }

    (string? target, bool above) DropAt(PointerEventArgs e)
    {
        foreach (var r in Root.Children.OfType<Border>())
        {
            if (r.Tag is not string id || id == "paper") continue;
            var p = e.GetPosition(r);
            if (p.Y >= 0 && p.Y < r.Bounds.Height) return (id, p.Y < r.Bounds.Height / 2);
        }
        return (null, false);
    }
    void ShowDrop(PointerEventArgs e)
    {
        var (t, above) = DropAt(e);
        foreach (var r in Root.Children.OfType<Border>())
            if ((string?)r.Tag == t && t != dragId) r.BorderThickness = above ? new Thickness(1, 3, 1, 1) : new Thickness(1, 1, 1, 3);
            else r.BorderThickness = new Thickness(1);
    }
    void ClearDrop() { foreach (var r in Root.Children.OfType<Border>()) r.BorderThickness = new Thickness(1); }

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
