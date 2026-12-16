// The docks, the status bar, the brush settings flyout, and drawing the app's snapshot into them.
using Avalonia;
using Avalonia.Automation;
using Avalonia.Controls;
using Avalonia.Input;
using Avalonia.Interactivity;
using Avalonia.Layout;
using Avalonia.Media;

namespace PenShell;

public sealed partial class ShellView
{
    readonly Dictionary<string, IconButton> toolButtons = [];
    Section toolsSec = null!, optionsSec = null!, colorSec = null!, layersSec = null!;
    StackPanel brushRow = null!; Segmented? paintErase; Control? paintEraseRow;
    readonly StackPanel settingsBox = new();
    ColorPanel colorUi = null!;
    readonly List<IconButton> layerHead = [];
    SettingRow layerOpacity = null!;
    LayerList layerList = null!;
    readonly TextBlock statusFields = new() { VerticalAlignment = VerticalAlignment.Center, TextTrimming = TextTrimming.CharacterEllipsis, Classes = { "fields" } };
    readonly StackPanel progressEl = new() { Orientation = Orientation.Horizontal, Spacing = 6, IsVisible = false, VerticalAlignment = VerticalAlignment.Center };
    StackPanel viewControls = null!;
    Button? zoomSel; TextBox angleField = null!; IconButton mirrorX = null!, mirrorY = null!;
    public IReadOnlyDictionary<string, IconButton> ToolButtons => toolButtons;
    public StackPanel SettingsBox => settingsBox;

    void BuildDocks()
    {
        var gap = T.Size("spacing.gap");
        toolsSec = new Section("tools", "Tools", folded: Prefs.Get("shell.fold.tools", false), onFold: f => Prefs.Set("shell.fold.tools", f));
        var tools = new WrapPanel { Orientation = Orientation.Horizontal, ItemSpacing = 2, LineSpacing = 2 };
        bool first = true;
        foreach (var c in Registry.All.Where(c => c.Choice?.Setting == "tool"))
        {
            var b = new IconButton(c.Icon ?? "brush", Registry.Tooltip(c), pressed: false, onClick: () => Run(c.Id));
            b.Button.Tag = c.Id;
            if (first && faults.Contains("noTip")) { ToolTip.SetTip(b.Button, null); }
            first = false;
            toolButtons[c.Choice!.Value] = b; tools.Children.Add(b.Button);
        }
        toolsSec.Body.Children.Add(tools);

        var link = At("2B") ? new Button { Classes = { "flat", "link" }, Content = "Settings…", Height = T.Size("controls.smallIconButton"), FontSize = T.Size("text.small") } : null;
        if (link != null) { ToolTip.SetTip(link, "All settings of this brush"); AutomationProperties.SetName(link, "Brush settings"); link.Click += (_, _) => BrushFlyout(); }
        optionsSec = new Section("options", "Brush options", link != null ? [link] : null, folded: Prefs.Get("shell.fold.options", false), onFold: f => Prefs.Set("shell.fold.options", f));
        brushRow = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 2, Margin = new Thickness(0, 0, 0, gap) };
        if (At("2B"))
        {
            paintErase = new Segmented("Paint or erase", [("paint", "paint", "Paint"), ("erase", "erase", "Erase with this brush")], "paint", v => app.SetValue("brush.paintOrErase", v, Phase.End));
            // Paint / erase sits at the panel's right edge, so it reads as an option of the brush, not as more brushes.
            paintEraseRow = new Border { Child = paintErase.Root, Margin = new Thickness(0, 0, 0, gap), HorizontalAlignment = faults.Contains("paintEraseLeft") ? HorizontalAlignment.Left : HorizontalAlignment.Right };
            optionsSec.Body.Children.Add(brushRow); optionsSec.Body.Children.Add(paintEraseRow);
        }
        optionsSec.Body.Children.Add(settingsBox);

        colorSec = new Section("color", "Color", folded: Prefs.Get("shell.fold.color", false), onFold: f => Prefs.Set("shell.fold.color", f));
        colorUi = new ColorPanel(plain: !At("2B"), onColor: hex => app.SetValue("color.fg", hex, Phase.End), onSwap: () => Run("color.swap"), onFavorites: f => app.SetValue("color.favorites", f, Phase.End));
        colorSec.Body.Children.Add(colorUi.Root);
        var pad = T.Size("spacing.dockPadding");
        LeftDock.Child = new ScrollViewer
        {
            HorizontalScrollBarVisibility = Avalonia.Controls.Primitives.ScrollBarVisibility.Disabled, VerticalScrollBarVisibility = Avalonia.Controls.Primitives.ScrollBarVisibility.Auto,
            Content = new StackPanel { Margin = new Thickness(pad, 0, pad, pad), Children = { toolsSec.Root, optionsSec.Root, colorSec.Root } },
        };

        IconButton? Head(string id, string icon)
        {
            var c = Registry.Get(id); if (c == null) return null;
            var b = new IconButton(icon, Registry.Tooltip(c), small: true, onClick: () => Run(id)); b.Button.Tag = id; return b;
        }
        foreach (var (id, icon) in new[] { ("layer.new", "add"), ("layer.duplicate", "duplicate"), ("layer.delete", "trash") })
            if (Head(id, icon) is IconButton hb) layerHead.Add(hb);
        layersSec = new Section("layers", "Layers", layerHead.Select(b => (Control)b.Button), grow: true);
        layerOpacity = new SettingRow("Opacity", 100, 0, 100, onValue: (p, v) => app.SetValue("layer.opacity", v / 100, p));
        layerList = new LayerList(
            onSelect: id => app.SetValue("layer.current", id, Phase.End),
            onToggle: (id, kind) => app.SetValue("layer." + kind, id, Phase.End),
            onMenu: (id, p) => OpenLayerMenuAt(p),
            onRename: (id, name) => app.SetValue("layer.name", (id, name), Phase.End),
            onMove: (id, target, above) => app.SetValue("layer.move", (id, target, above), Phase.End),
            getThumb: (id, w, h) => app.Thumbnail(id, w, h),
            onPaperColor: c => PaperFlyout(c));
        DockPanel.SetDock(layerOpacity.Root, Dock.Top);
        layersSec.Body.Children.Add(layerOpacity.Root);
        layersSec.Body.Children.Add(new ScrollViewer { HorizontalScrollBarVisibility = Avalonia.Controls.Primitives.ScrollBarVisibility.Disabled, Content = layerList.Root });
        RightDock.Child = layersSec.Root;

        HostPanel.SizeChanged += (_, _) => host.Resized();
        HostPanel.Background = new SolidColorBrush(T.Color("dark", "canvasSurround"));
        themeCallbacks.Add(c => HostPanel.Background = new SolidColorBrush(c));
    }

    /// <summary>The layer menu, opened at a point in the window (a right-click or long press on a layer row).</summary>
    public void OpenLayerMenuAt(Point p) => MenuSurface(Registry.MenuItems("Layer", c => c.Group >= 2).Select(Entry).ToList(), new Rect(p, new Size(0, 0)));

    void BuildStatusBar()
    {
        Button Text(string id, string text)
        {
            var c = Registry.Get(id)!;
            var b = new Button { Classes = { "flat", "text" }, Content = text, Height = T.Size("controls.height"), Tag = id, FontSize = T.Size("text.small") };
            ToolTip.SetTip(b, Registry.Tooltip(c)); AutomationProperties.SetName(b, c.Label);
            b.Click += (_, _) => Run(id);
            return b;
        }
        IconButton Icon(string id) { var c = Registry.Get(id)!; var b = new IconButton(c.Icon!, Registry.Tooltip(c), small: true, onClick: () => Run(id)); b.Button.Tag = id; return b; }
        viewControls = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 2, VerticalAlignment = VerticalAlignment.Center, Classes = { "view" } };
        viewControls.Children.Add(Text("view.fit", "Fit"));
        viewControls.Children.Add(Text("view.actual", "100%"));
        viewControls.Children.Add(Icon("view.zoomOut").Button);
        if (At("2B"))
        {
            // The zoom levels open as a shell menu, so they follow the same rules as every other surface.
            zoomSel = new Button { Classes = { "flat", "text" }, Width = T.Size("controls.zoomMenu"), Height = T.Size("controls.height"), FontSize = T.Size("text.small"), Padding = new Thickness(4, 0) };
            AutomationProperties.SetName(zoomSel, "Zoom"); ToolTip.SetTip(zoomSel, "Zoom");
            zoomSel.Click += (_, _) =>
            {
                if (open.Any(s => s.Owner == zoomSel)) { CloseAll(); return; }
                var cur = Math.Round((snap.View?.Zoom ?? 1) * 1000) / 10;
                var items = T.ZoomMenuLevels.Select(l => (MenuEntry?)new MenuEntry("zoom." + l, l + "%", "", CommandState.On, Math.Abs(l - cur) < 0.05, false, () => app.SetValue("view.zoom", l / 100.0, Phase.End))).ToList();
                MenuSurface(items, RectIn(zoomSel), owner: zoomSel);
            };
            viewControls.Children.Add(zoomSel);
        }
        viewControls.Children.Add(Icon("view.zoomIn").Button);
        viewControls.Children.Add(Icon("view.rotateLeft").Button);
        angleField = new TextBox { Classes = { "field", "num" }, Width = T.Size("controls.angleField") };
        AutomationProperties.SetName(angleField, "Angle"); ToolTip.SetTip(angleField, "Angle (double-click to reset)");
        angleField.AddHandler(KeyDownEvent, (_, e) => { if (e.Key == Key.Enter) { CommitAngle(); e.Handled = true; } }, RoutingStrategies.Tunnel);
        angleField.LostFocus += (_, _) => CommitAngle();
        angleField.DoubleTapped += (_, _) => Run("view.resetRotation");
        viewControls.Children.Add(angleField);
        viewControls.Children.Add(Icon("view.rotateRight").Button);
        mirrorX = Icon("view.mirrorX"); mirrorY = Icon("view.mirrorY");
        viewControls.Children.Add(mirrorX.Button); viewControls.Children.Add(mirrorY.Button);

        var dock = new DockPanel { LastChildFill = true };
        DockPanel.SetDock(viewControls, Dock.Right); DockPanel.SetDock(progressEl, Dock.Right);
        dock.Children.Add(viewControls); dock.Children.Add(progressEl); dock.Children.Add(statusFields);
        if (faults.Contains("statusPushes")) { statusFields.TextWrapping = TextWrapping.Wrap; statusFields.TextTrimming = TextTrimming.None; }
        StatusBar.Child = dock;
    }
    void CommitAngle()
    {
        if (double.TryParse(angleField.Text, System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out var a) && Math.Round(a) != Math.Round(snap.View?.Angle ?? 0))
            app.SetValue("view.angle", a, Phase.End);
    }
    public TextBlock StatusFields => statusFields;
    /// <summary>The Paint / erase switch's row, for check C15; null before 2B.</summary>
    public Control? PaintEraseRow => paintEraseRow;
    public StackPanel ViewControls => viewControls;

    // ---- the brush settings flyout ----
    /// <summary>The app's panel in the open brush settings flyout, for check C17; null when none is open.</summary>
    public Control? BrushSettingsAppPanel { get; private set; }
    public ColorPanel ColorUi => colorUi;

    void BrushFlyout()
    {
        var list = new StackPanel();
        var extra = app.BrushSettingsPanel();
        var content = new StackPanel { Children = { list } };
        if (extra != null && !faults.Contains("slotDropped")) { extra.Margin = new Thickness(0, T.Size("spacing.gap"), 0, 0); extra.Classes.Add("brush-settings-app"); content.Children.Add(extra); }
        var el = new Border
        {
            Classes = { "flyout" }, Width = T.Size("controls.flyoutWidth"), Background = Palette["panelRaised"], BorderBrush = Palette["border"], BorderThickness = new Thickness(1),
            CornerRadius = new CornerRadius(T.Size("spacing.radius")), Padding = new Thickness(T.Size("spacing.dockPadding"), 0, T.Size("spacing.dockPadding"), T.Size("spacing.dockPadding")),
            BoxShadow = new BoxShadows(new BoxShadow { OffsetY = 4, Blur = 16, Color = T.Color(ResolvedTheme, "shadow") }),
            Child = new ScrollViewer { HorizontalScrollBarVisibility = Avalonia.Controls.Primitives.ScrollBarVisibility.Disabled, Content = content },
            MaxHeight = Math.Max(100, HostPanel.Bounds.Height),
        };
        AutomationProperties.SetName(el, "Brush settings");
        Surface? fly = null;
        void Draw()
        {
            list.Children.Clear();
            var head = new DockPanel { Height = T.Size("controls.sectionHeader") };
            var close = new IconButton("close", "Close (Escape)", small: true, onClick: () => { if (fly != null) CloseFrom(fly); });
            DockPanel.SetDock(close.Button, Dock.Right);
            head.Children.Add(close.Button);
            head.Children.Add(new TextBlock { Text = $"{snap.Brushes?.FirstOrDefault(b => b.Id == snap.CurrentBrushId)?.Name ?? "Brush"}: settings", FontWeight = FontWeight.SemiBold, VerticalAlignment = VerticalAlignment.Center });
            list.Children.Add(head);
            foreach (var st in snap.Settings ?? [])
            {
                var (row, _) = SettingControl(st);
                var eye = new IconButton(st.Promoted ? "eye" : "eyeOff", st.Promoted ? $"Remove {st.Label} from the brush panel" : $"Show {st.Label} in the brush panel", small: true, pressed: st.Promoted,
                    onClick: () => app.SetValue("brush.promoted", (st.Path, !st.Promoted), Phase.End));
                var g = new Grid { ColumnDefinitions = new ColumnDefinitions("*,Auto") };
                Grid.SetColumn(eye.Button, 1); eye.Button.Margin = new Thickness(4, 0, 0, 0); eye.Button.VerticalAlignment = VerticalAlignment.Center;
                g.Children.Add(row); g.Children.Add(eye.Button);
                list.Children.Add(g);
            }
        }
        Draw();
        var r = RectIn(LeftDock);
        BrushSettingsAppPanel = extra;
        fly = OpenSurfaceControl(el, "flyout", new Rect(r.Left, r.Top, r.Width, r.Height), beside: true,
            onClose: () => { content.Children.Remove(extra!); BrushSettingsAppPanel = null; if (extra != null) app.BrushSettingsClosed(); });
        fly.Redraw = Draw;
    }

    /// <summary>The paper color flyout: double-click the paper's swatch. Public for tests.</summary>
    public Control? PaperFlyoutControl { get; private set; }
    public void OpenPaperColor() { var sw = layerList?.Root.GetVisualDescendantsOfType<Border>().FirstOrDefault(b => b.Classes.Contains("paper-swatch")); if (sw != null) PaperFlyout(sw); }

    void PaperFlyout(Control swatch)
    {
        var panel = new ColorPanel(false, onColor: v => app.SetValue("paper.color", v, Phase.End), onFavorites: f => app.SetValue("color.favorites", f, Phase.End), single: true);
        panel.Update(new ColorInfo(snap.Paper?.Color ?? "#ffffff", "#ffffff", snap.Color?.Favorites ?? new string?[8]));
        Surface? fly = null;
        var head = new DockPanel { Height = T.Size("controls.sectionHeader") };
        var close = new IconButton("close", "Close (Escape)", small: true, onClick: () => { if (fly != null) CloseFrom(fly); });
        DockPanel.SetDock(close.Button, Dock.Right);
        head.Children.Add(close.Button);
        head.Children.Add(new TextBlock { Text = "Paper color", FontWeight = FontWeight.SemiBold, VerticalAlignment = VerticalAlignment.Center });
        var el = new Border
        {
            Classes = { "flyout", "paper-flyout" }, Width = T.Size("controls.flyoutWidth"), Background = Palette["panelRaised"], BorderBrush = Palette["border"], BorderThickness = new Thickness(1),
            CornerRadius = new CornerRadius(T.Size("spacing.radius")), Padding = new Thickness(T.Size("spacing.dockPadding"), 0, T.Size("spacing.dockPadding"), T.Size("spacing.dockPadding")),
            BoxShadow = new BoxShadows(new BoxShadow { OffsetY = 4, Blur = 16, Color = T.Color(ResolvedTheme, "shadow") }),
            Child = new StackPanel { Children = { head, panel.Root } },
        };
        AutomationProperties.SetName(el, "Paper color");
        var r = RectIn(swatch);
        fly = OpenSurfaceControl(el, "flyout", new Rect(r.Left, r.Top, r.Width, r.Height), beside: true);
        PaperFlyoutControl = el;
    }

    (Control row, Action<SettingInfo> update) SettingControl(SettingInfo st)
    {
        switch (st.Kind)
        {
            case "check":
                var ck = new CheckRow(st.Label, st.Value != 0, (p, v) => app.SetValue(st.Path, v, p));
                return (ck.Root, s => ck.Update(s.Value != 0));
            case "choice":
                var ch = new ChoiceRow(st.Label, st.ChoiceValue ?? "", st.Options ?? [], (p, v) => app.SetValue(st.Path, v, p));
                return (ch.Root, s => ch.Update(s.ChoiceValue ?? ""));
            default:
                var sr = new SettingRow(st.Label, st.Value, st.Min, st.Max, st.Step, st.Unit, (p, v) => app.SetValue(st.Path, v, p));
                if (faults.Contains("tallRows")) sr.Root.Height = 34;
                if (faults.Contains("narrowField")) sr.Number.Width = 24;
                return (sr.Root, s => sr.Update(s.Value, s.Min, s.Max, s.Step));
        }
    }

    // ---- drawing the snapshot ----
    // The rows shown in the brush panel, by path. Changing tool or brush updates them in place;
    // only a different set of settings rebuilds them (a rebuild on every switch made the first
    // stroke after it late, in the Windows track's first run).
    readonly Dictionary<string, (Control row, Action<SettingInfo> update)> rows = [];
    string rowsKey = "";
    public int SettingRowsBuilt { get; private set; }

    void RenderLayers() => layerList?.Update(snap.Layers ?? [], snap.CurrentLayerId, snap.Paper, highlight);

    void Render(HashSet<string>? parts)
    {
        snap = app.Snapshot();
        bool all = parts == null || parts.Contains("all");
        bool Want(string p) => all || parts!.Contains(p);
        if (Want("documents")) RenderTabs();
        if (Want("tool") || Want("brush") || Want("settings"))
        {
            foreach (var (v, b) in toolButtons) b.SetPressed(snap.Tool == v);
            optionsSec.SetTitle(snap.Tool == "eyedropper" ? "Eyedropper options" : "Brush options");
            if (At("2B"))
            {
                brushRow.Children.Clear();
                foreach (var b in snap.Brushes ?? [])
                {
                    var id = b.Id;
                    brushRow.Children.Add(new IconButton(b.Icon, b.Name, pressed: b.Id == snap.CurrentBrushId, onClick: () => app.SetValue("brush.current", id, Phase.End)).Button);
                }
                paintErase?.Update(snap.PaintOrErase ?? "paint");
                if (paintEraseRow != null) paintEraseRow.Opacity = snap.Brushes?.FirstOrDefault(b => b.Id == snap.CurrentBrushId)?.Erases == true ? 0 : 1;
                if (paintEraseRow != null) paintEraseRow.IsHitTestVisible = paintEraseRow.Opacity > 0;
            }
            var shown = (snap.Settings ?? []).Where(s => !At("2B") || s.Promoted).ToList();
            var key = string.Join("|", shown.Select(s => s.Path + ":" + s.Kind)) + (faults.Contains("rebuildRows") ? snap.CurrentBrushId + snap.Tool : "");
            if (key != rowsKey)
            {
                rowsKey = key; rows.Clear(); settingsBox.Children.Clear();
                foreach (var st in shown) { var c = SettingControl(st); rows[st.Path] = c; settingsBox.Children.Add(c.row); SettingRowsBuilt++; }
            }
            else foreach (var st in shown) if (rows.TryGetValue(st.Path, out var c)) c.update(st);
            open.FirstOrDefault(s => s.Kind == "flyout")?.Redraw?.Invoke();
        }
        if (Want("color") && snap.Color != null) colorUi.Update(snap.Color);
        if (Want("layers") || Want("commands"))
        {
            RenderLayers();
            var cur = snap.Layers?.FirstOrDefault(l => l.Id == snap.CurrentLayerId);
            layerOpacity.Update(Math.Round((cur?.Opacity ?? 1) * 100));
            foreach (var b in layerHead) b.SetEnabled(Enabled((string)b.Button.Tag!).Enabled);
        }
        if (Want("view"))
        {
            var v = snap.View ?? new ViewInfo(1, 0, false, false);
            if (!angleField.IsFocused) angleField.Text = Math.Round(v.Angle).ToString(System.Globalization.CultureInfo.InvariantCulture);
            mirrorX.SetPressed(v.MirrorX); mirrorY.SetPressed(v.MirrorY);
            if (zoomSel != null) zoomSel.Content = (Math.Round(v.Zoom * 1000) / 10).ToString("0.#", System.Globalization.CultureInfo.InvariantCulture) + "%";
        }
        if (Want("status"))
        {
            // The document's exact size always comes first, from the snapshot, so it is never left out.
            var d = faults.Contains("noDocSize") ? null : snap.DocumentSize;
            var size = d != null ? $"{d.Width} × {d.Height} px" : "size not reported";
            statusFields.Text = string.Join(" · ", new[] { size }.Concat(snap.Status ?? []));
        }
        if (Want("progress"))
        {
            var p = snap.Progress;
            progressEl.IsVisible = p != null;
            progressEl.Children.Clear();
            if (p != null) progressEl.Children.AddRange([new TextBlock { Text = p.Label, VerticalAlignment = VerticalAlignment.Center }, new ProgressBar { Width = T.Size("controls.progressBar"), Minimum = 0, Maximum = 1, Value = p.Fraction, VerticalAlignment = VerticalAlignment.Center }]);
        }
    }

    void RenderTabs()
    {
        var docs = snap.Documents ?? [new DocumentInfo("d", "Untitled", false)];
        TabStrip.Children.Clear();
        foreach (var d in docs)
        {
            var name = new TextBlock { Text = d.Name + (d.Dirty ? " •" : ""), VerticalAlignment = VerticalAlignment.Center, TextTrimming = TextTrimming.CharacterEllipsis };
            var content = new DockPanel { Margin = new Thickness(10, 0, 4, 0) };
            var id = d.Id;
            if (At("4A"))
            {
                var x = new IconButton("close", "Close " + d.Name, small: true, onClick: () => Run("file.close", id));
                x.Button.Width = x.Button.Height = 18; DockPanel.SetDock(x.Button, Dock.Right); content.Children.Add(x.Button);
            }
            content.Children.Add(name);
            var tab = new Button
            {
                Classes = { "flat", "tab" }, Content = content, Height = T.Size("regions.tabStrip.height") - 1,
                MinWidth = T.Size("regions.tabStrip.tabMinWidth"), MaxWidth = T.Size("regions.tabStrip.tabMaxWidth"), Tag = id,
            };
            if (d.Id == (snap.CurrentDocumentId ?? docs[0].Id)) tab.Classes.Add("selected");
            ToolTip.SetTip(tab, d.Name); AutomationProperties.SetName(tab, d.Name);
            tab.Click += (_, _) => app.SetValue("document.current", id, Phase.End);
            TabStrip.Children.Add(tab);
        }
        if (At("4A") && Registry.Get("file.new") is Command nc)
        {
            var add = new IconButton("add", Registry.Tooltip(nc), small: true, onClick: () => Run("file.new"));
            add.Button.Tag = "file.new"; add.Button.Margin = new Thickness(4, 0); add.Button.VerticalAlignment = VerticalAlignment.Center;
            TabStrip.Children.Add(add.Button);
        }
    }
}
