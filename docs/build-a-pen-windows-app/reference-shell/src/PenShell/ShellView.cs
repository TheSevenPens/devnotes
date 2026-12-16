// The Avalonia shell: the painting app's window, built to the shell spec
// (painting-app-ui/shell-spec/), around an app that keeps the contract (contract.md there).
// The shell owns the menus, docks, controls, status bar and surfaces; the app owns the canvas
// and everything behind it. It follows the web shell (build-a-pen-web-app/reference-shell)
// part for part, so the two can be read side by side.
using Avalonia;
using Avalonia.Automation;
using Avalonia.Controls;
using Avalonia.Controls.ApplicationLifetimes;
using Avalonia.Controls.Primitives;
using Avalonia.Input;
using Avalonia.Interactivity;
using Avalonia.Layout;
using Avalonia.Media;
using Avalonia.Platform.Storage;
using Avalonia.Styling;
using Avalonia.Threading;
using Avalonia.VisualTree;

namespace PenShell;

public sealed class ShellOptions
{
    public string Stage { get; init; } = "2B";
    public Prefs Prefs { get; init; } = new(null);
    public Spec? Spec { get; init; }
    /// <summary>For the conformance tests' own test only: each name breaks one rule on purpose.</summary>
    public IReadOnlySet<string> Faults { get; init; } = new HashSet<string>();
}

public sealed partial class ShellView : Grid, IShell
{
    public Spec Spec { get; }
    public CommandRegistry Registry { get; }
    public Tokens T => Spec.Tokens;
    public Palette Palette { get; }
    public string Stage { get; }
    public Prefs Prefs { get; }
    public List<string> Problems { get; } = [];
    readonly IShellApp app;

    // The app's work per frame, for the benchmark (shell-spec/benchmark.md): [when it was
    // reported, ms], on the Stopwatch clock in milliseconds. Kept short: old entries drop off.
    readonly List<(double at, double ms)> workLog = [];
    public void FrameWork(double ms)
    {
        workLog.Add((System.Diagnostics.Stopwatch.GetTimestamp() * 1000.0 / System.Diagnostics.Stopwatch.Frequency, ms));
        if (workLog.Count > 40000) workLog.RemoveRange(0, 20000);
    }
    /// <summary>The work the app reported since <paramref name="t"/> (Stopwatch milliseconds).</summary>
    public IReadOnlyList<(double at, double ms)> WorkSince(double t) => workLog.Where(w => w.at >= t).ToList();
    /// <summary>The app behind the shell (for tools such as the benchmark, which go through the contract).</summary>
    public IShellApp App => app;
    readonly IReadOnlySet<string> faults;
    bool At(string s) => Stages.AtStage(s, Stage);

    // The regions, named as in the spec.
    public Grid Main { get; } = new();
    public StackPanel MenuBar { get; } = new() { Orientation = Orientation.Horizontal };
    public Border MenuBarRegion { get; }
    public StackPanel TabStrip { get; } = new() { Orientation = Orientation.Horizontal };
    public Border TabStripRegion { get; }
    public Border LeftDock { get; }
    public Border RightDock { get; }
    public Border StatusBar { get; }
    public Grid HostPanel { get; } = new() { ClipToBounds = true };
    public Canvas SurfaceLayer { get; } = new() { IsHitTestVisible = false };
    readonly CanvasHost host;

    Snapshot snap = new();

    public ShellView(IShellApp app, ShellOptions? options = null)
    {
        options ??= new();
        this.app = app;
        CloseApp = () => { if (Application.Current?.ApplicationLifetime is IClassicDesktopStyleApplicationLifetime d) d.Shutdown(); else (TopLevel.GetTopLevel(this) as Window)?.Close(); };
        faults = options.Faults;
        Hex.SixOnly = faults.Contains("hexSixOnly"); HueTriangle.Faults = faults;   // the color panel's own faults, for checks K3 and K4
        Spec = options.Spec ?? Spec.Load();
        Stage = options.Stage;
        Prefs = options.Prefs;
        Registry = new CommandRegistry(Spec, Stage);
        Problems.AddRange(Registry.Clashes.Select(c => "key clash: " + c));
        Palette = new Palette(T);
        UI.T = T; UI.P = Palette;
        Icons.Init(Spec);
        Styles.Add(ShellStyles.Build(Palette, T));
        Resources.MergedDictionaries.Add(ShellStyles.Resources(Palette, T, sliderMargins: !faults.Contains("sliderClipped")));
        ClipToBounds = true;
        SetValue(TextElementFontSize, T.Size("text.body"));
        TextElementForeground(this, Palette["text"]);

        double leftW = faults.Contains("wideDock") ? 260 : T.Size("regions.leftDock.width"), rightW = T.Size("regions.rightDock.width");
        bool statusPushes = faults.Contains("statusPushes");
        Main.RowDefinitions = new RowDefinitions($"{T.Size("regions.menuBar.height")},{T.Size("regions.tabStrip.height")},*,{(statusPushes ? "Auto" : T.Size("regions.statusBar.height").ToString())}");
        Main.ColumnDefinitions = new ColumnDefinitions($"{leftW},*,{rightW}");
        Background = Palette["bg"];

        MenuBarRegion = new Border { Background = Palette["panel"], BorderBrush = Palette["border"], BorderThickness = new Thickness(0, 0, 0, 1), Child = MenuBar, Name = "menubar" };
        TabStripRegion = new Border { Background = Palette["panel"], BorderBrush = Palette["border"], BorderThickness = new Thickness(0, 0, 0, 1), Child = TabStrip, Name = "tabstrip" };
        var pad = T.Size("spacing.dockPadding");
        LeftDock = new Border { Background = Palette["panel"], BorderBrush = Palette["border"], BorderThickness = new Thickness(0, 0, 1, 0), Name = "dock-left" };
        RightDock = new Border { Background = Palette["panel"], BorderBrush = Palette["border"], BorderThickness = new Thickness(1, 0, 0, 0), Name = "dock-right", Padding = new Thickness(pad, 0, pad, pad) };
        StatusBar = new Border { Background = Palette["panel"], BorderBrush = Palette["border"], BorderThickness = new Thickness(0, 1, 0, 0), Name = "statusbar", Padding = new Thickness(8, 0, 2, 0) };
        if (faults.Contains("minCut")) StatusBar.MinWidth = 1100;
        HostPanel.Name = "canvas-host";
        AutomationProperties.SetName(HostPanel, "Canvas");
        Place(MenuBarRegion, 0, 0, 3); Place(TabStripRegion, 1, 0, 3); Place(LeftDock, 2, 0); Place(HostPanel, 2, 1); Place(RightDock, 2, 2); Place(StatusBar, 3, 0, 3);
        Children.Add(Main);
        Children.Add(SurfaceLayer);

        host = new CanvasHost(this);
        BuildTheme();
        BuildMenuBar();
        BuildDocks();
        BuildStatusBar();
        BuildDockEdges();
        AttachedToVisualTree += OnAttached;
        DetachedFromVisualTree += OnDetached;
        app.AttachCanvas(host, this);
        Render(null);
    }

    void Place(Control c, int row, int col, int span = 1) { Grid.SetRow(c, row); Grid.SetColumn(c, col); Grid.SetColumnSpan(c, span); Main.Children.Add(c); }
    static readonly AttachedProperty<double> TextElementFontSize = Avalonia.Controls.Documents.TextElement.FontSizeProperty;
    static void TextElementForeground(Control c, IBrush b) => c.SetValue(Avalonia.Controls.Documents.TextElement.ForegroundProperty, b);

    CommandState Enabled(string id, object? args = null)
    {
        try { return app.IsEnabled(id, args); } catch { return CommandState.On; }
    }

    // ---- theme ----
    string themePref = "system";
    readonly List<Action<Color>> themeCallbacks = [];
    public string ResolvedTheme { get; private set; } = "dark";
    void BuildTheme() { themePref = Prefs.Get("shell.theme", "system"); ApplyTheme(); }
    string SystemTheme()
    {
        var tl = TopLevel.GetTopLevel(this);
        var v = (tl as Visual ?? this).GetPlatformSettings()?.GetColorValues().ThemeVariant;
        return v == Avalonia.Platform.PlatformThemeVariant.Light ? "light" : "dark";
    }
    void ApplyTheme()
    {
        ResolvedTheme = themePref == "system" ? SystemTheme() : themePref;
        Palette.Apply(ResolvedTheme);
        var tl = TopLevel.GetTopLevel(this);
        if (tl != null) tl.RequestedThemeVariant = ResolvedTheme == "light" ? ThemeVariant.Light : ThemeVariant.Dark;
        HostPanel.Opacity = faults.Contains("themeLeak") && ResolvedTheme == "light" ? 0.8 : 1;
        foreach (var f in themeCallbacks) f(T.Color(ResolvedTheme, "canvasSurround"));
    }
    void SetTheme(string t) { themePref = t; Prefs.Set("shell.theme", t); ApplyTheme(); }

    // ---- attaching to the window: keys, contacts, the system theme ----
    TopLevel? top;
    void OnAttached(object? s, VisualTreeAttachmentEventArgs e)
    {
        top = TopLevel.GetTopLevel(this);
        if (top == null) return;
        top.AddHandler(KeyDownEvent, OnKeyDown, RoutingStrategies.Tunnel);
        top.AddHandler(KeyUpEvent, OnKeyUp, RoutingStrategies.Tunnel);
        top.AddHandler(PointerPressedEvent, OnAnyPointerPressed, RoutingStrategies.Tunnel, handledEventsToo: true);
        top.AddHandler(PointerReleasedEvent, OnAnyPointerReleased, RoutingStrategies.Tunnel, handledEventsToo: true);
        top.AddHandler(PointerCaptureLostEvent, (_, ev) => contacts.Remove(ev.Pointer.Id), RoutingStrategies.Bubble, handledEventsToo: true);
        if (top is Window w) w.Deactivated += (_, _) => ReleaseHeld();
        if (top.GetPlatformSettings() is { } ps) ps.ColorValuesChanged += (_, _) => { if (themePref == "system") ApplyTheme(); };
        top.ScalingChanged += (_, _) => host.Resized();
        ApplyTheme();
    }
    void OnDetached(object? s, VisualTreeAttachmentEventArgs e)
    {
        if (top == null) return;
        top.RemoveHandler(KeyDownEvent, OnKeyDown);
        top.RemoveHandler(KeyUpEvent, OnKeyUp);
        top = null;
    }

    // ---- surfaces: menus, popovers, flyouts, dialogs ----
    sealed class Surface
    {
        public required Control El; public required string Kind; public Control? Owner; public Action? OnClose; public Action? Redraw;
    }
    readonly List<Surface> open = [];
    readonly Dictionary<long, string> contacts = [];   // pointer id -> canvas | consumed | other
    Border? catcher;
    public IReadOnlyList<string> OpenSurfaceKinds => open.Select(s => s.Kind).ToList();
    public IEnumerable<Control> OpenSurfaceControls => open.Select(s => s.El);

    /// <summary>Puts a surface below (or beside) its anchor, then moves it to stay inside the window.</summary>
    void PlaceSurface(Control el, Rect? anchor, bool beside = false)
    {
        el.Measure(Size.Infinity);
        double W = Bounds.Width, H = Bounds.Height, w = el.DesiredSize.Width, h = el.DesiredSize.Height;
        if (h > H) { el.MaxHeight = H; el.Measure(Size.Infinity); h = el.DesiredSize.Height; }
        double x, y;
        if (anchor is Rect a)
        {
            if (beside) { x = a.Right; y = a.Top; if (x + w > W) x = a.Left - w; }
            else { x = a.Left; y = a.Bottom; if (y + h > H && a.Top - h >= 0) y = a.Top - h; }
        }
        else { x = (W - w) / 2; y = Math.Max(20, (H - h) / 3); }
        if (faults.Contains("menuOffscreen") && el.Classes.Contains("menu")) { Canvas.SetLeft(el, x); Canvas.SetTop(el, H - 10); return; }
        Canvas.SetLeft(el, Math.Max(0, Math.Min(x, W - w)));
        Canvas.SetTop(el, Math.Max(0, Math.Min(y, H - h)));
    }

    Surface OpenSurfaceControl(Control el, string kind, Rect? anchor = null, bool beside = false, Control? owner = null, Action? onClose = null)
    {
        // A submenu stays with its menu; a dynamics popup or a blend menu stays with the brush settings flyout it was opened from.
        if (kind == "dynamics") { if (open.FirstOrDefault(o => o.Kind == "dynamics") is Surface d) CloseFrom(d); else if (open.Any(o => o.Kind != "flyout")) CloseAll(); }
        else if (kind != "submenu") CloseAll();
        var back = top?.FocusManager?.GetFocusedElement() as InputElement;
        if (catcher == null && !faults.Contains("tapThrough"))
        {
            catcher = new Border { Background = Brushes.Transparent, Width = Bounds.Width, Height = Bounds.Height, Name = "surface-catcher" };
            catcher.PointerPressed += OnCatcherPressed;
            catcher.PointerMoved += OnCatcherMoved;
            SurfaceLayer.Children.Insert(0, catcher);
        }
        if (catcher != null && kind == "dialog") catcher.Background = new SolidColorBrush(T.Color(ResolvedTheme, "shadow"));
        el.Classes.Add("surface");
        SurfaceLayer.Children.Add(el);
        SurfaceLayer.IsHitTestVisible = true;
        PlaceSurface(el, anchor, beside);
        var s = new Surface { El = el, Kind = kind, Owner = owner };
        s.OnClose = () => { onClose?.Invoke(); if (back is { IsEffectivelyVisible: true }) back.Focus(); };
        open.Add(s);
        if (owner is Button ob) ob.Classes.Add("active");
        Dispatcher.UIThread.Post(() =>
        {
            var first = el.GetVisualDescendants().OfType<InputElement>().FirstOrDefault(c => c.Classes.Contains("autofocus"))
                ?? el.GetVisualDescendants().OfType<InputElement>().FirstOrDefault(c => c.Focusable && c.IsEffectivelyEnabled);
            (first ?? el as InputElement)?.Focus(NavigationMethod.Tab);
        }, DispatcherPriority.Input);
        return s;
    }

    void CloseFrom(Surface s)
    {
        int i = open.IndexOf(s); if (i < 0) return;
        var closing = open.Skip(i).Reverse().ToList();
        open.RemoveRange(i, open.Count - i);
        foreach (var t in closing) { SurfaceLayer.Children.Remove(t.El); if (t.Owner is Button ob) ob.Classes.Remove("active"); t.OnClose?.Invoke(); }
        if (open.Count == 0)
        {
            if (catcher != null) { SurfaceLayer.Children.Remove(catcher); catcher = null; }
            SurfaceLayer.IsHitTestVisible = false;
        }
        else if (catcher != null && !open.Any(o => o.Kind == "dialog")) catcher.Background = Brushes.Transparent;
    }
    public void CloseAll() { if (open.Count > 0) CloseFrom(open[0]); }
    void CloseTop() { if (open.Count > 0) CloseFrom(open[^1]); }

    // A tap outside an open surface closes it and is used up by closing it: nothing behind it,
    // the canvas least of all, sees any part of that contact. On the menu bar it opens the menu tapped.
    void OnCatcherPressed(object? sender, PointerPressedEventArgs e)
    {
        e.Handled = true;
        contacts[e.Pointer.Id] = "consumed";
        var title = MenuTitleAt(e);
        bool fromBar = open.Count > 0 && open[0].Owner is Button ob && ob.Parent == MenuBar;
        var sameTitle = fromBar && title == open[0].Owner;
        CloseAll();
        if (title != null && !sameTitle) OpenMenu((string)title.Tag!);
    }
    void OnCatcherMoved(object? sender, PointerEventArgs e)
    {
        if (open.Count == 0 || open[0].Owner is not Button ob || ob.Parent != MenuBar) return;
        var title = MenuTitleAt(e);
        if (title != null && title != ob) OpenMenu((string)title.Tag!);
    }
    Button? MenuTitleAt(PointerEventArgs e) => MenuBar.Children.OfType<Button>().FirstOrDefault(b => new Rect(b.Bounds.Size).Contains(e.GetPosition(b)));

    void OnAnyPointerPressed(object? sender, PointerPressedEventArgs e)
    {
        if (open.Count > 0 && faults.Contains("tapThrough"))
        {
            bool inside = open.Any(s => s.El.IsVisualAncestorOf(e.Source as Visual) || s.El == e.Source);
            if (!inside) { CloseAll(); contacts[e.Pointer.Id] = InHost(e.Source) ? "canvas" : "other"; }
            return;
        }
        if (open.Count > 0) { if (!contacts.ContainsKey(e.Pointer.Id)) contacts[e.Pointer.Id] = "other"; return; }
        contacts[e.Pointer.Id] = InHost(e.Source) ? "canvas" : "other";
    }
    bool InHost(object? source) => source is Visual v && (v == HostPanel || HostPanel.IsVisualAncestorOf(v));
    void OnAnyPointerReleased(object? sender, PointerReleasedEventArgs e) => Dispatcher.UIThread.Post(() => contacts.Remove(e.Pointer.Id), DispatcherPriority.Input);

    // ---- menus ----
    Surface MenuSurface(IReadOnlyList<MenuEntry?> items, Rect anchor, Control? owner = null, string kind = "menu", bool beside = false)
    {
        var list = new StackPanel { Classes = { "menu-list" } };
        var el = new Border
        {
            Classes = { "menu" }, Background = Palette["panelRaised"], BorderBrush = Palette["border"], BorderThickness = new Thickness(1),
            CornerRadius = new CornerRadius(T.Size("spacing.radius")), Padding = new Thickness(0, 4), MinWidth = T.Size("controls.menuMinWidth"),
            BoxShadow = new BoxShadows(new BoxShadow { OffsetY = 4, Blur = 16, Color = T.Color(ResolvedTheme, "shadow") }), Child = list,
        };
        AutomationProperties.SetName(el, "Menu");
        var rows = new List<Button>();
        foreach (var it in items)
        {
            if (it == null) { list.Children.Add(new Border { Height = 1, Background = Palette["border"], Margin = new Thickness(0, 4), Classes = { "menu-sep" } }); continue; }
            var st = it.State;
            var keys = new TextBlock { Text = it.Keys, Foreground = Palette["textMuted"], Margin = new Thickness(16, 0, 0, 0), VerticalAlignment = VerticalAlignment.Center, Classes = { "keys" } };
            if (faults.Contains("noShortcut")) keys.IsVisible = false;
            var g = new Grid { ColumnDefinitions = new ColumnDefinitions("22,*,Auto"), Margin = new Thickness(6, 0, 10, 0) };
            var chk = new ContentControl { Content = it.Checked ? Icons.Make("check", 14) : null, VerticalAlignment = VerticalAlignment.Center };
            var label = new TextBlock { Text = it.Label, VerticalAlignment = VerticalAlignment.Center };
            Control right = it.Submenu ? Icons.Make("chevronRight", 12) : keys;
            Grid.SetColumn(label, 1); Grid.SetColumn(right, 2);
            g.Children.Add(chk); g.Children.Add(label); g.Children.Add(right);
            var row = new Button { Classes = { "flat", "menu-item" }, Height = T.Size("controls.menuItem"), Content = g, Tag = it.Id, IsEnabled = st.Enabled, HorizontalAlignment = HorizontalAlignment.Stretch };
            AutomationProperties.SetName(row, it.Label);
            if (!st.Enabled && st.Reason != null) { ToolTip.SetTip(row, st.Reason); ToolTip.SetShowOnDisabled(row, true); }
            row.Click += (_, _) =>
            {
                if (it.Submenu)
                {
                    var sub = app.Submenu(it.Id).Select(x => (MenuEntry?)new MenuEntry(x.Label, x.Label, "", CommandState.On, false, false, x.Run)).ToList();
                    if (sub.Count > 0) MenuSurface(sub, RectIn(row), kind: "submenu", beside: true);
                    return;
                }
                CloseAll();
                it.Activate();
            };
            row.PointerEntered += (_, _) => { if (row.IsEffectivelyEnabled) row.Focus(); };
            rows.Add(row); list.Children.Add(row);
        }
        el.AddHandler(KeyDownEvent, (_, e) =>
        {
            var enabled = rows.Where(r => r.IsEffectivelyEnabled).ToList();
            int i = enabled.FindIndex(r => r.IsFocused);
            if (e.Key == Key.Down) enabled.ElementAtOrDefault((i + 1) % Math.Max(1, enabled.Count))?.Focus(NavigationMethod.Directional);
            else if (e.Key == Key.Up) enabled.ElementAtOrDefault((i - 1 + enabled.Count) % Math.Max(1, enabled.Count))?.Focus(NavigationMethod.Directional);
            else if (e.Key == Key.Right && i >= 0 && items.OfType<MenuEntry>().FirstOrDefault(x => x.Id == (string?)enabled[i].Tag)?.Submenu == true) enabled[i].Command?.Execute(null);
            else return;
            e.Handled = true;
        }, RoutingStrategies.Tunnel);
        return OpenSurfaceControl(el, kind, anchor, beside, owner);
    }
    Rect RectIn(Control c) { var p = c.TranslatePoint(new Point(0, 0), this) ?? new Point(); return new Rect(p, c.Bounds.Size); }

    sealed record MenuEntry(string Id, string Label, string Keys, CommandState State, bool Checked, bool Submenu, Action Activate);
    MenuEntry? Entry(Command? c)
    {
        if (c == null) return null;
        var st = Enabled(c.Id);
        return new MenuEntry(c.Id, c.Label, c.Kind == "submenu" || c.Keys.Count == 0 ? "" : KeyChord.Show(c.Keys[0]), st, IsChecked(c, st), c.Kind == "submenu", () => Run(c.Id));
    }
    bool IsChecked(Command c, CommandState st)
    {
        if (c.Kind == "choice" && c.Choice != null)
            return c.Choice.Setting == "theme" ? themePref == c.Choice.Value
                : (snap.SettingsValues?.GetValueOrDefault(c.Choice.Setting) ?? (c.Choice.Setting == "tool" ? snap.Tool : null)) == c.Choice.Value;
        if (c.Kind == "toggle") return c.Id == "view.hidePanels" ? panelsHidden : st.Checked == true;
        return false;
    }

    void BuildMenuBar()
    {
        foreach (var m in Registry.MenuNames())
        {
            var b = new Button { Classes = { "flat", "menu-title" }, Content = m, Tag = m, Padding = new Thickness(8, 0), Height = T.Size("regions.menuBar.height") - 1, BorderThickness = new Thickness(0), CornerRadius = new CornerRadius(0) };
            AutomationProperties.SetName(b, m);
            b.Click += (_, _) => { if (open.Any(s => s.Owner == b)) CloseAll(); else OpenMenu(m); };
            MenuBar.Children.Add(b);
        }
    }
    public void OpenMenu(string name)
    {
        var b = MenuBar.Children.OfType<Button>().FirstOrDefault(x => (string?)x.Tag == name);
        if (b == null) return;
        MenuSurface(Registry.MenuItems(name).Select(Entry).ToList(), RectIn(b), owner: b);
    }

    // ---- commands ----
    bool panelsHidden;
    Dictionary<string, Action<object?>> ShellRuns => shellRuns ??= new()
    {
        ["view.themeSystem"] = _ => SetTheme("system"), ["view.themeLight"] = _ => SetTheme("light"), ["view.themeDark"] = _ => SetTheme("dark"),
        ["view.hidePanels"] = _ => { panelsHidden = !panelsHidden; LeftDock.IsVisible = RightDock.IsVisible = !panelsHidden; ArrangeDocks(); },
        ["help.shortcuts"] = _ => ShortcutsDialog(),
        ["help.notes"] = _ => _ = Dialog("Notes and known limitations", new TextBlock { Text = app.Notes(), TextWrapping = TextWrapping.Wrap, MaxWidth = 420 }, "Close"),
        ["brush.settings"] = _ => BrushFlyout(),
        ["layer.rename"] = _ => { if (snap.CurrentLayerId != null) layerList.BeginRename(snap.CurrentLayerId); },
        ["file.quit"] = _ => _ = QuitAsync(),
    };

    /// <summary>What Quit does once it may: shut the desktop app down, or close this window. Replaceable, for tests.</summary>
    public Action CloseApp { get; set; }

    async Task QuitAsync()
    {
        var unsaved = (app.Snapshot().Documents ?? []).Where(d => d.Dirty).ToList();   // fresh: the drawn one may lag a frame
        if (unsaved.Count > 0)
        {
            var what = unsaved.Count == 1 ? $"{unsaved[0].Name} has unsaved changes." : $"{unsaved.Count} documents have unsaved changes.";
            if (await Ask("Quit", what + " Quit and lose them?", "Cancel", "Quit without saving") != "Quit without saving") return;
        }
        CloseApp();
    }
    Dictionary<string, Action<object?>>? shellRuns;
    public bool Handles(string id) => ShellRuns.ContainsKey(id);

    public bool Run(string id, object? args = null)
    {
        var c = Registry.Get(id);
        if (c == null) { Problems.Add("unknown command " + id); return false; }
        if (ShellRuns.TryGetValue(id, out var run)) { run(args); return true; }
        var st = Enabled(id, args);
        if (!st.Enabled) { Notice(st.Reason ?? $"{c.Label} is not available now"); return false; }
        app.Run(id, args);
        return true;
    }

    // ---- keys ----
    readonly HashSet<string> heldDown = [];
    void OnKeyDown(object? sender, KeyEventArgs e)
    {
        if (open.Count > 0 && e.Key == Key.Escape) { CloseTop(); e.Handled = true; return; }
        var focused = top?.FocusManager?.GetFocusedElement();
        if (focused is TextBox { IsReadOnly: false } && !faults.Contains("keysInFields")) return;   // typing: keys are the field's
        if (open.Any(s => s.Kind == "dialog")) return;
        if (open.Count > 0 && open[^1].Kind is "menu" or "submenu" && e.Key is Key.Up or Key.Down or Key.Enter or Key.Right) return;
        var chord = KeyChord.FromEvent(e);
        if (chord == null) return;
        var c = Registry.ForChord(chord.Value);
        if (c == null) return;
        e.Handled = true;
        if (c.Held || c.Hold) { if (heldDown.Add(c.Id)) app.KeyHeld(c.Id, true); return; }
        bool repeatable = c.Id.StartsWith("brush.") || c.Id.StartsWith("view.zoom");
        if (repeatable || !repeats.Contains(chord.Value)) Run(c.Id);
        repeats.Add(chord.Value);
    }
    readonly HashSet<KeyChord> repeats = [];   // keys down now, so holding one does not run it again (Avalonia has no repeat flag)
    void OnKeyUp(object? sender, KeyEventArgs e)
    {
        var chord = KeyChord.FromEvent(e);
        repeats.RemoveWhere(k => chord == null || k.Name == chord.Value.Name);
        if (chord == null) return;
        foreach (var id in heldDown.ToList())
        {
            var c = Registry.Get(id)!;
            if (c.Keys.Any(k => KeyChord.Parse(k).Name == chord.Value.Name)) { heldDown.Remove(id); app.KeyHeld(id, false); }
        }
    }
    void ReleaseHeld() { foreach (var id in heldDown) app.KeyHeld(id, false); heldDown.Clear(); repeats.Clear(); }

    // ---- telling the artist things ----
    Border? noticeEl; DispatcherTimer? noticeTimer; string? highlight;
    public void Notice(string text, string? layerId = null)
    {
        if (noticeEl != null) HostPanel.Children.Remove(noticeEl);
        noticeTimer?.Stop();
        noticeEl = new Border
        {
            Classes = { "notice" }, Background = Palette["panelRaised"], BorderBrush = Palette["warning"], BorderThickness = new Thickness(1), CornerRadius = new CornerRadius(T.Size("spacing.radius")),
            Padding = new Thickness(12, 6), Margin = new Thickness(0, 12, 0, 0), HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Top,
            IsHitTestVisible = false, MaxWidth = 520, Child = new TextBlock { Text = text, TextWrapping = TextWrapping.Wrap },
        };
        AutomationProperties.SetLiveSetting(noticeEl, AutomationLiveSetting.Polite);
        HostPanel.Children.Add(noticeEl);
        highlight = layerId; RenderLayers();
        noticeTimer = new DispatcherTimer(TimeSpan.FromMilliseconds(T.TimingMs("noticeMs")), DispatcherPriority.Background, (_, _) =>
        {
            noticeTimer?.Stop(); if (noticeEl != null) HostPanel.Children.Remove(noticeEl); noticeEl = null; highlight = null; RenderLayers();
        });
        noticeTimer.Start();
    }
    public string? NoticeText => (noticeEl?.Child as TextBlock)?.Text;

    Task<string?> Dialog(string title, Control body, params string[] buttons)
    {
        var tcs = new TaskCompletionSource<string?>();
        string? result = null;
        Surface? s = null;
        var row = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 6, HorizontalAlignment = HorizontalAlignment.Right, Margin = new Thickness(0, 12, 0, 0) };
        for (int i = 0; i < buttons.Length; i++)
        {
            var label = buttons[i];
            var b = new Button { Classes = { "flat", "text" }, Content = label, Height = T.Size("controls.height") + 4, MinWidth = 72 };
            if (i == 0) { b.Classes.Add("default"); b.Classes.Add("autofocus"); b.IsDefault = true; }
            b.Click += (_, _) => { result = label; if (s != null) CloseFrom(s); };
            row.Children.Add(b);
        }
        var el = new Border
        {
            Classes = { "dialog" }, Background = Palette["panelRaised"], BorderBrush = Palette["border"], BorderThickness = new Thickness(1), CornerRadius = new CornerRadius(6),
            Padding = new Thickness(16), MinWidth = 320, MaxWidth = 560,
            BoxShadow = new BoxShadows(new BoxShadow { OffsetY = 8, Blur = 32, Color = T.Color(ResolvedTheme, "shadow") }),
            Child = new StackPanel { Children = { new TextBlock { Text = title, FontSize = 14, FontWeight = FontWeight.SemiBold, Margin = new Thickness(0, 0, 0, 8) }, body, row } },
        };
        AutomationProperties.SetName(el, title);
        s = OpenSurfaceControl(el, "dialog", onClose: () => tcs.TrySetResult(result));
        return tcs.Task;
    }
    public Task Error(string title, string text) => Dialog(title, new TextBlock { Text = text, TextWrapping = TextWrapping.Wrap }, "OK");
    public Task<string?> Ask(string title, string text, params string[] choices) => Dialog(title, new TextBlock { Text = text, TextWrapping = TextWrapping.Wrap }, choices);

    void ShortcutsDialog()
    {
        var search = new TextBox { Classes = { "field", "autofocus" }, Watermark = "Search", Margin = new Thickness(0, 0, 0, 8) };
        AutomationProperties.SetName(search, "Search shortcuts");
        var table = new StackPanel();
        void Fill()
        {
            var q = (search.Text ?? "").ToLowerInvariant();
            table.Children.Clear();
            foreach (var m in Spec.Menus.Cast<string?>().Append(null))
            {
                var cs = Registry.All.Where(c => c.Menu == m && c.Keys.Count > 0 && (c.Label.ToLowerInvariant().Contains(q) || string.Join(" ", c.Keys).ToLowerInvariant().Contains(q))).ToList();
                if (cs.Count == 0) continue;
                table.Children.Add(new TextBlock { Text = m ?? "Tools and keys", FontWeight = FontWeight.SemiBold, Margin = new Thickness(0, 8, 0, 2) });
                foreach (var c in cs)
                {
                    var g = new Grid { ColumnDefinitions = new ColumnDefinitions("*,Auto"), Height = 20 };
                    var k = new TextBlock { Text = string.Join(", ", c.Keys.Select(KeyChord.Show)), Foreground = Palette["textMuted"] };
                    Grid.SetColumn(k, 1);
                    g.Children.Add(new TextBlock { Text = c.Label + (c.Held ? " (hold)" : c.Hold ? " (tap or hold)" : "") }); g.Children.Add(k);
                    table.Children.Add(g);
                }
            }
        }
        search.TextChanged += (_, _) => Fill(); Fill();
        _ = Dialog("Keyboard shortcuts", new StackPanel { Width = 380, Children = { search, new ScrollViewer { MaxHeight = Math.Max(200, Bounds.Height - 200), Content = table } } }, "Close");
    }

    public void OpenSurface(string id) { if (ShellRuns.TryGetValue(id == "brushSettings" ? "brush.settings" : id, out var r)) r(null); }

    public async Task<IStorageFileRef?> PickFile(bool save, IReadOnlyList<string> types, string suggestedName = "")
    {
        var sp = top?.StorageProvider;
        if (sp == null) return null;
        var filter = new FilePickerFileType("Images") { MimeTypes = types.ToList(), Patterns = types.Select(t => "*." + t.Split('/').Last().Replace("jpeg", "jpg")).ToList() };
        if (save)
        {
            var f = await sp.SaveFilePickerAsync(new FilePickerSaveOptions { SuggestedFileName = suggestedName, FileTypeChoices = [filter] });
            return f == null ? null : new FileRef(f);
        }
        var files = await sp.OpenFilePickerAsync(new FilePickerOpenOptions { AllowMultiple = false, FileTypeFilter = [filter] });
        return files.Count == 0 ? null : new FileRef(files[0]);
    }
    sealed class FileRef(IStorageFile f) : IStorageFileRef
    {
        public string Name => f.Name;
        public Task<Stream> OpenRead() => f.OpenReadAsync();
        public Task<Stream> OpenWrite() => f.OpenWriteAsync();
    }

    // ---- the canvas host ----
    sealed class CanvasHost(ShellView shell) : ICanvasHost
    {
        readonly List<Action<HostSize>> callbacks = [];
        HostSize? last;
        public Panel Surface => shell.HostPanel;
        public HostSize Size
        {
            get
            {
                var b = shell.HostPanel.Bounds; var s = TopLevel.GetTopLevel(shell)?.RenderScaling ?? 1;
                return new HostSize(b.Width, b.Height, (int)Math.Round(b.Width * s), (int)Math.Round(b.Height * s), s);
            }
        }
        public void OnResize(Action<HostSize> cb) { callbacks.Add(cb); if (shell.HostPanel.Bounds.Width > 0) cb(Size); }
        public void OnThemeChange(Action<Color> cb) => shell.themeCallbacks.Add(cb);
        public Color Surround => shell.T.Color(shell.ResolvedTheme, "canvasSurround");
        public bool Owns(PointerEventArgs e) => shell.contacts.GetValueOrDefault(e.Pointer.Id) == "canvas";
        public void Resized()
        {
            var s = Size;
            if (last is HostSize l && l == s) return;
            last = s;
            foreach (var cb in callbacks) cb(s);
        }
    }
    protected override void OnSizeChanged(SizeChangedEventArgs e)
    {
        base.OnSizeChanged(e);
        if (catcher != null) { catcher.Width = e.NewSize.Width; catcher.Height = e.NewSize.Height; }
    }

    public void Changed(params string[] parts)
    {
        pending ??= [];
        foreach (var p in parts.Length == 0 ? ["all"] : parts) pending.Add(p);
        if (scheduled) return;
        scheduled = true;
        if (top != null) top.RequestAnimationFrame(_ => Flush());
        else Dispatcher.UIThread.Post(Flush, DispatcherPriority.Render);
    }
    HashSet<string>? pending; bool scheduled;
    void Flush() { scheduled = false; var p = pending; pending = null; Render(p); }
    public void RenderNow() => Render(null);
}
