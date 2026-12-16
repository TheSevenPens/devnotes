// The shell spec's conformance checks, C1 to C17 (painting-app-ui/shell-spec/README.md), and the color
// picker's K3 and K4 (painting-app-ui/colour-picker.md), which the shell's color panel must meet,
// against the Avalonia shell in the headless platform, with any app behind it. The same checks as the web shell's
// conformance.mjs; each returns what failed, so a test can also show a fault is caught.
using Avalonia;
using Avalonia.Automation;
using Avalonia.Controls;
using Avalonia.Controls.Primitives;
using Avalonia.Input;
using Avalonia.Headless;
using Avalonia.Layout;
using Avalonia.Media;
using Avalonia.Media.TextFormatting;
using Avalonia.VisualTree;
using PenShell;

namespace PenShell.Conformance;

public static class Checks
{
    public static readonly string[] Ids = ["C1", "C2", "C3", "C4", "C5", "C6", "C7", "C8", "C9", "C10", "C11", "C12", "C13", "C14", "C15", "C16", "C17", "K3", "K4"];

    public static List<string> Run(Opened o, string id)
    {
        try
        {
            var r = id switch
            {
                "C1" => C1(o), "C2" => C2(o), "C3" => C3(o), "C4" => C4(o), "C5" => C5(o), "C6" => C6(o),
                "C7" => C7(o), "C8" => C8(o), "C9" => C9(o), "C10" => C10(o), "C11" => C11(o), "C12" => C12(o), "C13" => C13(o), "C14" => C14(o), "C15" => C15(o),
                "C16" => C16(o), "C17" => C17(o), "K3" => K3(o), "K4" => K4(o),
                _ => throw new ArgumentException(id),
            };
            o.Shell.CloseAll(); o.Settle(1);
            return r;
        }
        catch (Exception e) { o.Shell.CloseAll(); return ["threw: " + e.GetType().Name + ": " + e.Message.Split('\n')[0]]; }
    }

    static string? Brush(Opened o) => o.App.Snapshot().CurrentBrushId;
    static bool Near(double a, double b, double tol = 1) => Math.Abs(a - b) <= tol;
    static Tokens T(Opened o) => o.Shell.T;

    // C1: region sizes, and the canvas's size at the reference window.
    static List<string> C1(Opened o)
    {
        var f = new List<string>(); var s = o.Shell;
        void Check(string what, double got, string token) { var want = T(o).Size(token); if (!Near(got, want)) f.Add($"{what} is {got}, not {want}"); }
        Check("menu bar height", s.MenuBarRegion.Bounds.Height, "regions.menuBar.height");
        Check("tab strip height", s.TabStripRegion.Bounds.Height, "regions.tabStrip.height");
        Check("status bar height", s.StatusBar.Bounds.Height, "regions.statusBar.height");
        Check("left dock width", s.LeftDock.Bounds.Width, "regions.leftDock.width");
        Check("right dock width", s.RightDock.Bounds.Width, "regions.rightDock.width");
        var c = s.HostPanel.Bounds;
        if (o.Window.Bounds.Width >= T(o).Size("window.reference.width") && (c.Width < T(o).Size("regions.canvasMinimum.width") || c.Height < T(o).Size("regions.canvasMinimum.height")))
            f.Add($"canvas is {c.Width} × {c.Height}");
        return f;
    }

    static IEnumerable<Control> MenuItems(Opened o) => o.Shell.OpenSurfaceControls.Last().GetVisualDescendants().OfType<Control>()
        .Where(c => c is Button b && b.Classes.Contains("menu-item") || c is Border bd && bd.Classes.Contains("menu-sep"));

    // C2: the menus are the command file's, in its order, with separators and shortcuts.
    static List<string> C2(Opened o)
    {
        var f = new List<string>(); var reg = o.Shell.Registry;
        var bar = o.Shell.MenuBar.Children.OfType<Button>().Select(b => (string)b.Tag!).ToList();
        if (!bar.SequenceEqual(reg.MenuNames())) f.Add($"menu bar is {string.Join(",", bar)}, not {string.Join(",", reg.MenuNames())}");
        foreach (var m in reg.MenuNames())
        {
            o.Shell.OpenMenu(m); o.Settle(1);
            var got = MenuItems(o).Select(c => c is Button b
                ? $"{b.Tag}[{(b.GetVisualDescendants().OfType<TextBlock>().FirstOrDefault(t => t.Classes.Contains("keys")) is TextBlock k && o.Shown(k) ? k.Text : "")}]" : "—").ToList();
            var want = reg.MenuItems(m).Select(c => c == null ? "—" : $"{c.Id}[{(c.Kind == "submenu" || c.Keys.Count == 0 ? "" : KeyChord.Show(c.Keys[0]))}]").ToList();
            if (!got.SequenceEqual(want)) f.Add($"{m}: {string.Join(" ", got)} ≠ {string.Join(" ", want)}");
            o.Shell.CloseAll(); o.Settle(1);
        }
        return f;
    }

    // C3: every icon button has a tooltip, equal to its accessible name, naming its shortcut.
    static List<string> C3(Opened o)
    {
        var f = new List<string>();
        foreach (var b in o.All<Button>(o.Shell.Main).Where(b => b.Classes.Contains("icon-btn") && o.Shown(b)))
        {
            var tip = ToolTip.GetTip(b) as string; var name = AutomationProperties.GetName(b);
            if (string.IsNullOrEmpty(tip)) { f.Add($"no tooltip: {name}"); continue; }
            if (tip != name) f.Add($"tooltip \"{tip}\" ≠ name \"{name}\"");
            if (b.Tag is string id && o.Shell.Registry.Get(id) is Command c && tip != o.Shell.Registry.Tooltip(c)) f.Add($"{id}: tooltip \"{tip}\" lacks its label or shortcut");
        }
        return f;
    }

    // C4: control sizes.
    static List<string> C4(Opened o)
    {
        var f = new HashSet<string>(); var t = T(o);
        void Each<TC>(Func<TC, bool> which, Func<TC, double> size, string token, string what) where TC : Control
        {
            foreach (var c in o.All<TC>(o.Shell.Main).Where(c => which(c) && o.Shown(c)))
                if (!Near(size(c), t.Size(token))) f.Add($"{what} is {size(c)}, not {t.Size(token)}");
        }
        Each<DockPanel>(c => c.Classes.Contains("section-header"), c => c.Bounds.Height, "controls.sectionHeader", "section header");
        Each<Grid>(c => c.Classes.Contains("row"), c => c.Bounds.Height, "controls.settingRow", "setting row");
        Each<Border>(c => c.Classes.Contains("layer-row"), c => c.Bounds.Height, "controls.layerRow", "layer row");
        Each<Button>(c => c.Classes.Contains("icon-btn") && !c.Classes.Contains("small"), c => c.Bounds.Height, "controls.iconButton", "icon button");
        Each<Button>(c => c.Classes.Contains("icon-btn") && c.Classes.Contains("small") && c.Width >= t.Size("controls.smallIconButton"), c => c.Bounds.Height, "controls.smallIconButton", "small icon button");
        o.Shell.OpenMenu(o.Shell.Registry.MenuNames()[0]); o.Settle(1);
        foreach (var b in MenuItems(o).OfType<Button>()) if (!Near(b.Bounds.Height, t.Size("controls.menuItem"))) f.Add($"menu item is {b.Bounds.Height}, not {t.Size("controls.menuItem")}");
        return f.ToList();
    }

    // C5: number fields show their widest value; the left dock never scrolls sideways.
    public static double TextWidth(TextBox box, string text)
    {
        var tl = new TextLayout(text, new Typeface(box.FontFamily, box.FontStyle, box.FontWeight), box.FontSize, Brushes.Black);
        return tl.WidthIncludingTrailingWhitespace + box.Padding.Left + box.Padding.Right + box.BorderThickness.Left + box.BorderThickness.Right;
    }
    static List<string> C5(Opened o)
    {
        var f = new List<string>();
        if (o.Shell.Registry.Get("brush.settings") != null) { o.Shell.Run("brush.settings"); o.Settle(1); }
        foreach (var row in o.All<Grid>(o.Shell).Where(g => g.Classes.Contains("row") && o.Shown(g)))
        {
            var num = row.Children.OfType<TextBox>().FirstOrDefault(b => b.Classes.Contains("num"));
            var slider = row.Children.OfType<Slider>().FirstOrDefault();
            if (num == null || slider == null) continue;
            var widest = new[] { slider.Maximum, slider.Minimum }.Select(v => v.ToString(slider.SmallChange < 1 ? "0.##" : "0", System.Globalization.CultureInfo.InvariantCulture)).MaxBy(s => s.Length)!;
            var need = TextWidth(num, widest);
            if (need > num.Bounds.Width + 0.5) f.Add($"{AutomationProperties.GetName(slider)}: \"{widest}\" needs {need:0.#}, field is {num.Bounds.Width}");
        }
        var sv = (ScrollViewer)o.Shell.LeftDock.Child!;
        if (sv.Extent.Width > sv.Viewport.Width + 1) f.Add("left dock scrolls sideways");
        return f;
    }

    // C6: the canvas stays put whatever happens around it.
    static List<string> C6(Opened o)
    {
        var f = new List<string>(); var s = o.Shell;
        var start = o.RectOf(s.HostPanel);
        void Same(string what) { o.Settle(1); var r = o.RectOf(s.HostPanel); if (!Near(r.X, start.X, 0.5) || !Near(r.Y, start.Y, 0.5) || !Near(r.Width, start.Width, 0.5) || !Near(r.Height, start.Height, 0.5)) f.Add($"{what}: canvas {r}"); }
        foreach (var b in s.ToolButtons.Values.ToList()) { o.Tap(b.Button); Same("switching tools"); }
        foreach (var b in o.All<Button>(s.Main).Where(b => b.Classes.Contains("fold") && o.Shown(b)).ToList()) { o.Tap(b); Same("folding"); o.Tap(b); Same("unfolding"); }
        foreach (var m in s.Registry.MenuNames()) { s.OpenMenu(m); Same("menu " + m); s.CloseAll(); }
        if (s.Registry.Get("brush.settings") != null) { s.Run("brush.settings"); Same("brush settings"); s.CloseAll(); }
        for (int i = 0; i < 10; i++) s.Run("layer.new");
        s.RenderNow(); Same("ten layers");
        s.Notice("A notice that is fairly long, to see that it sits over the canvas"); Same("a notice");
        s.StatusFields.Text = string.Concat(Enumerable.Repeat("A very long status line ", 30)); Same("a long status line");
        for (int i = 0; i < 10; i++) s.Run("edit.undo");
        s.RenderNow();
        return f;
    }

    // C7: every surface opens inside the window, wherever it is opened from.
    static List<string> C7(Opened o)
    {
        var f = new List<string>(); var s = o.Shell; double W = o.Window.Bounds.Width, H = o.Window.Bounds.Height;
        void Inside(string what)
        {
            o.Settle(1);
            foreach (var el in s.OpenSurfaceControls)
            {
                var r = o.RectOf(el);
                if (r.X < 0 || r.Y < 0 || r.Right > W + 0.5 || r.Bottom > H + 0.5) f.Add($"{what}: {r}");
            }
        }
        foreach (var m in s.Registry.MenuNames()) { s.OpenMenu(m); Inside("menu " + m); s.CloseAll(); }
        foreach (var p in new[] { new Point(W - 4, H - 4), new Point(W - 4, 60), new Point(W / 2, H - 40) }) { s.OpenLayerMenuAt(p); Inside($"layer menu at {p}"); s.CloseAll(); }
        if (s.Registry.Get("brush.settings") != null) { s.Run("brush.settings"); Inside("brush settings"); s.CloseAll(); }
        s.Run("help.shortcuts"); Inside("shortcuts"); s.CloseAll();
        return f;
    }

    // C8: a tap outside a surface is used up closing it.
    static List<string> C8(Opened o)
    {
        var f = new List<string>(); var s = o.Shell;
        var c = o.RectOf(s.HostPanel); var mid = c.Center;
        int Changed() => o.App.Snapshot().Layers?.Sum(l => l.Changed) ?? 0;
        int before = Changed(); bool undoBefore = o.App.IsEnabled("edit.undo").Enabled;
        s.OpenMenu("Layer"); o.Settle(1);
        o.Drag(mid, mid + new Point(40, 20));
        if (s.OpenSurfaceKinds.Count > 0) f.Add("the menu stayed open");
        if (Changed() != before || o.App.IsEnabled("edit.undo").Enabled != undoBefore) f.Add("the tap painted on the canvas");
        s.Run("tool.brush"); o.Settle(1);
        s.OpenMenu("View"); o.Settle(1);
        o.Tap(s.ToolButtons["eraser"].Button);
        if (Brush(o) == "eraser") f.Add("the tap reached a dock button");
        return f;
    }

    // C9: no two commands share a key.
    static List<string> C9(Opened o) => o.Shell.Problems.Where(p => p.StartsWith("key clash")).ToList();

    // C10: the theme changes every token color and nothing in the canvas.
    static List<string> C10(Opened o)
    {
        var f = new List<string>(); var s = o.Shell; var t = T(o);
        var names = t.ColorNames.ToList();
        var a = names.ToDictionary(n => n, n => s.Palette[n].Color);
        var c = o.RectOf(s.HostPanel); var clip = new PixelRect((int)(c.Center.X - 20), (int)(c.Center.Y - 20), 40, 40);
        var pa = Pixels(o, clip);
        var was = s.ResolvedTheme;
        s.Run(was == "dark" ? "view.themeLight" : "view.themeDark"); o.Settle();
        var b = names.ToDictionary(n => n, n => s.Palette[n].Color);
        var pb = Pixels(o, clip);
        foreach (var n in names) if (t.Color("dark", n) != t.Color("light", n) && a[n] == b[n]) f.Add($"{n} did not change");
        if (!pa.SequenceEqual(pb)) f.Add("the canvas changed with the theme");
        s.Run(was == "dark" ? "view.themeDark" : "view.themeLight"); o.Settle();
        return f;
    }
    static byte[] Pixels(Opened o, PixelRect r)
    {
        var frame = o.Frame();
        var buf = new byte[r.Width * r.Height * 4];
        var h = System.Runtime.InteropServices.GCHandle.Alloc(buf, System.Runtime.InteropServices.GCHandleType.Pinned);
        try
        {
            var full = new byte[frame.PixelSize.Width * frame.PixelSize.Height * 4];
            var fh = System.Runtime.InteropServices.GCHandle.Alloc(full, System.Runtime.InteropServices.GCHandleType.Pinned);
            try { frame.CopyPixels(new PixelRect(frame.PixelSize), fh.AddrOfPinnedObject(), full.Length, frame.PixelSize.Width * 4); } finally { fh.Free(); }
            for (int y = 0; y < r.Height; y++) Array.Copy(full, ((r.Y + y) * frame.PixelSize.Width + r.X) * 4, buf, y * r.Width * 4, r.Width * 4);
        }
        finally { h.Free(); }
        return buf;
    }

    // C11: at the minimum window, nothing is cut off and the docks scroll.
    static List<string> C11(Opened o)
    {
        var f = new List<string>(); var t = T(o);
        double w0 = o.Window.Width, h0 = o.Window.Height, W = t.Size("window.minimum.width"), H = t.Size("window.minimum.height");
        o.Window.Width = W; o.Window.Height = H; o.Settle();
        foreach (var d in new[] { o.Shell.LeftDock, o.Shell.RightDock })
        {
            var sv = d.GetVisualDescendants().OfType<ScrollViewer>().FirstOrDefault();
            if (sv != null && sv.Extent.Width > sv.Viewport.Width + 1) f.Add($"{d.Name} is cut sideways");
            if (d.Bounds.Right > W + 0.5) f.Add($"{d.Name} is outside the window");
        }
        foreach (var c in o.Shell.MenuBar.Children.Concat(o.Shell.ViewControls.Children))
        {
            var r = o.RectOf(c);
            if (r.Right > W + 0.5 || r.Bottom > H + 0.5) f.Add($"{AutomationProperties.GetName(c)} is outside the window");
        }
        if (o.Shell.Main.Bounds.Width > W + 0.5) f.Add("the window's content is wider than the window");
        o.Window.Width = w0; o.Window.Height = h0; o.Settle();
        return f;
    }

    // C12: keys are ignored in text fields, and work in sliders and buttons.
    static List<string> C12(Opened o)
    {
        var f = new List<string>(); var s = o.Shell;
        s.Run("tool.eraser"); o.Settle();
        var text = o.All<TextBox>(s.LeftDock).First(b => o.Shown(b));
        text.Focus(); o.Settle(1);
        o.Key(Key.B);
        if (Brush(o) != "eraser") f.Add("B in a text field switched the brush");
        var slider = o.All<Slider>(s.LeftDock).First(b => o.Shown(b));
        slider.Focus(); o.Settle(1);
        o.Key(Key.B);
        if (Brush(o) == "eraser") f.Add("B in a slider did nothing");
        return f;
    }

    // C13: switching tools and brushes updates the brush panel's controls in place.
    static List<string> C13(Opened o)
    {
        var f = new List<string>(); var s = o.Shell;
        o.Shell.Focus(); o.Settle(1);
        var first = s.SettingsBox.Children.FirstOrDefault(); int built = s.SettingRowsBuilt;
        if (first == null) return ["the brush panel has no rows"];
        void Still(string what) { o.Settle(); if (!ReferenceEquals(s.SettingsBox.Children.FirstOrDefault(), first)) f.Add($"{what} rebuilt the rows"); }
        o.Key(Key.E); Still("switching to the eraser");
        o.Key(Key.B); Still("back to the brush");
        o.Key(Key.OemCloseBrackets, RawInputModifiers.None, "]"); Still("a larger brush");
        if (s.Registry.Get("tool.eyedropper") != null) { s.Run("tool.eyedropper"); s.Run("tool.brush"); Still("the eyedropper and back"); }
        if (s.SettingRowsBuilt != built) f.Add("rows were built again");
        return f;
    }

    // C14: the status bar starts with the document's exact size, from the snapshot.
    static List<string> C14(Opened o)
    {
        o.Settle(1);
        var d = o.App.Snapshot().DocumentSize;
        if (d == null) return ["the snapshot has no DocumentSize"];
        var t = o.Shell.StatusFields.Text ?? "";
        return t.StartsWith($"{d.Width} × {d.Height} px") ? [] : [$"the status bar starts \"{t[..Math.Min(24, t.Length)]}\", not \"{d.Width} × {d.Height} px\""];
    }

    // C15: Paint / erase sits at the brush panel's right edge, apart from the brush icons.
    static List<string> C15(Opened o)
    {
        o.Settle(1);
        var row = o.Shell.PaintEraseRow;
        if (row == null || row.Opacity == 0) return [];                 // not at this stage, or the eraser is current
        var body = row.GetVisualParent() as Control;
        if (body == null) return ["Paint / erase has no panel"];
        var right = row.TranslatePoint(new Point(row.Bounds.Width, 0), body)!.Value.X;
        var edge = body.Bounds.Width - ((body as Panel)?.Margin.Right ?? 0);
        return Near(right, edge) ? [] : [$"Paint / erase ends at {right:0}, the panel at {edge:0}"];
    }

    // C16: every slider's thumb is drawn whole inside the slider, centered on it and on its row's number field (#159).
    static List<string> C16(Opened o)
    {
        var f = new List<string>();
        void Look(string where)
        {
            foreach (var sl in o.All<Slider>().Where(o.Shown))
            {
                var thumb = sl.GetVisualDescendants().OfType<Thumb>().FirstOrDefault(t => o.Shown(t));
                if (thumb == null) continue;
                var R = o.RectOf(sl); var t = o.RectOf(thumb); var name = $"{where}{AutomationProperties.GetName(sl)}";
                if (t.Top < R.Top - 0.5 || t.Bottom > R.Bottom + 0.5) f.Add($"{name}: the thumb ({t.Top:0.#} to {t.Bottom:0.#}) is cut off by the slider ({R.Top:0.#} to {R.Bottom:0.#})");
                else if (!Near(t.Center.Y, R.Center.Y)) f.Add($"{name}: the thumb's middle is {t.Center.Y - R.Center.Y:0.#} from the slider's");
                if (sl.Parent is Grid g && g.Children.OfType<TextBox>().FirstOrDefault(o.Shown) is TextBox n && !Near(t.Center.Y, o.RectOf(n).Center.Y))
                    f.Add($"{name}: the thumb's middle is {t.Center.Y - o.RectOf(n).Center.Y:0.#} from its number field's");
            }
        }
        Look("");
        if (o.Shell.Registry.Get("brush.settings") != null && o.Shell.Run("brush.settings")) { o.Settle(); Look("brush settings, "); o.Shell.CloseAll(); o.Settle(1); }
        return f.Distinct().ToList();
    }

    // C17: the app's part of the brush settings flyout is inside the flyout; a drag on it neither
    // closes the flyout nor adds a history step; it goes when the flyout closes. Passes when the app has none.
    static List<string> C17(Opened o)
    {
        if (o.Shell.Registry.Get("brush.settings") == null || !o.Shell.Run("brush.settings")) return [];
        o.Settle();
        var panel = o.Shell.BrushSettingsAppPanel;
        if (panel == null) return [];
        var fly = o.Shell.OpenSurfaceControls.LastOrDefault();
        if (fly == null || !panel.GetVisualAncestors().Contains(fly)) return ["the app's panel is not in the brush settings flyout"];
        var f = new List<string>();
        var pr = o.RectOf(panel); var fr = o.RectOf(fly);
        if (pr.Width <= 0 || pr.Height <= 0 || !fr.Contains(pr.Center)) f.Add("the app's panel is not shown inside the flyout");
        var rev = o.App.Snapshot().Revision;
        o.Drag(new Point(pr.X + pr.Width * 0.2, pr.Center.Y), new Point(pr.X + pr.Width * 0.8, pr.Y + 4));
        o.Settle();
        if (!o.Shell.OpenSurfaceControls.Contains(fly)) f.Add("a drag on the app's panel closed the flyout");
        if (rev != o.App.Snapshot().Revision) f.Add("a drag on the app's panel added a history step");
        o.Shell.CloseAll(); o.Settle(1);
        if (panel.GetVisualParent() != null) f.Add("the app's panel stayed after the flyout closed");
        return f;
    }

    static string Fg(Opened o) => o.App.Snapshot().Color?.Fg?.ToLowerInvariant() ?? "";

    // K3: the hex field takes #rgb and #rrggbb, with or without #, and rejects anything else without changing the color.
    static List<string> K3(Opened o)
    {
        var hex = o.Shell.ColorUi.HexField;
        if (!o.Shown(hex)) return [];
        var f = new List<string>();
        void Type(string t) { hex.Focus(); o.Settle(1); hex.Text = t; o.Key(Key.Enter); }
        foreach (var (t, want) in new[] { ("#f00", "#ff0000"), ("0a0", "#00aa00"), ("#123456", "#123456"), ("ABCDEF", "#abcdef"), (" #0F0 ", "#00ff00") })
        { Type(t); if (Fg(o) != want) f.Add($"\"{t}\" gave {Fg(o)}, not {want}"); }
        foreach (var bad in new[] { "#12", "#1234", "#12345", "#ggg", "", "#1234567", "red" })
        {
            var before = Fg(o); Type(bad);
            if (Fg(o) != before) f.Add($"\"{bad}\" changed the color to {Fg(o)}");
            else if (!string.Equals(hex.Text, before, StringComparison.OrdinalIgnoreCase)) f.Add($"after \"{bad}\" the field shows \"{hex.Text}\", not the color");
        }
        o.Shell.Focus(); o.Settle(1);
        return f;
    }

    static (double h, double s, double v) Hsv(string hex)
    {
        var c = PenShell.Hex.Parse(hex); double r = c.R / 255.0, g = c.G / 255.0, b = c.B / 255.0, max = Math.Max(r, Math.Max(g, b)), min = Math.Min(r, Math.Min(g, b)), d = max - min;
        double h = d == 0 ? 0 : max == r ? 60 * (((g - b) / d) % 6) : max == g ? 60 * ((b - r) / d + 2) : 60 * ((r - g) / d + 4);
        return ((h + 360) % 360, max == 0 ? 0 : d / max, max);
    }
    static double HueGap(double a, double b) { var d = Math.Abs(a - b) % 360; return Math.Min(d, 360 - d); }

    // K4: the wheel. Hue on the ring, red at 10 o'clock, yellow at 12, blue at 6; the triangle's pure hue at the
    // right, white top left, black bottom left; the zone where the pen lands holds for the whole drag; clamped
    // past the edges; nothing painted; the wheel is round.
    static List<string> K4(Opened o)
    {
        var w = o.Shell.ColorUi.Wheel;
        if (w == null || !o.Shown(w)) return [];
        var f = new List<string>();
        if (!Near(w.Bounds.Width, w.Bounds.Height)) f.Add($"the wheel is {w.Bounds.Width:0} × {w.Bounds.Height:0}, not round");
        var hex = o.Shell.ColorUi.HexField;
        hex.Focus(); o.Settle(1); hex.Text = "#ff0000"; o.Key(Key.Enter); o.Shell.Focus(); o.Settle();
        var box = o.RectOf(w); var c = box.Center; double outer = Math.Min(box.Width, box.Height) / 2;
        Point At(double deg, double radius) => new(c.X + radius * Math.Cos(deg * Math.PI / 180), c.Y + radius * Math.Sin(deg * Math.PI / 180));
        var frame = o.Frame(); double k = frame.PixelSize.Width / o.Window.Bounds.Width;
        bool bgra = frame.Format == Avalonia.Platform.PixelFormat.Bgra8888;
        var full = new byte[frame.PixelSize.Width * frame.PixelSize.Height * 4];
        var hnd = System.Runtime.InteropServices.GCHandle.Alloc(full, System.Runtime.InteropServices.GCHandleType.Pinned);
        try { frame.CopyPixels(new PixelRect(frame.PixelSize), hnd.AddrOfPinnedObject(), full.Length, frame.PixelSize.Width * 4); } finally { hnd.Free(); }
        (int r, int g, int b) Px(Point p) { int x = (int)(p.X * k), y = (int)(p.Y * k), i = (y * frame.PixelSize.Width + x) * 4; return bgra ? (full[i + 2], full[i + 1], full[i]) : (full[i], full[i + 1], full[i + 2]); }
        // The ring, sampled at its middle (8 in from the edge), at clock positions worked out here, not from the wheel.
        foreach (var (clock, deg, name, ok) in new (string, double, string, Func<(int r, int g, int b), bool>)[]
        {
            ("10 o'clock", -150, "red", p => p.r > 200 && p.g < 60 && p.b < 60),
            ("12 o'clock", -90, "yellow", p => p.r > 200 && p.g > 200 && p.b < 60),
            ("6 o'clock", 90, "blue", p => p.b > 200 && p.r < 60 && p.g < 60),
        })
        { var p = Px(At(deg, outer - 8)); if (!ok(p)) f.Add($"the ring at {clock} is rgb({p.r},{p.g},{p.b}), not {name}"); }
        // The triangle, sampled near each corner, with red chosen.
        double inner = outer - 20;
        foreach (var (where, deg, name, ok) in new (string, double, string, Func<(int r, int g, int b), bool>)[]
        {
            ("right", 0, "the pure hue (red)", p => p.r > 200 && p.g < 70 && p.b < 70),
            ("top-left", -120, "white", p => p.r > 200 && p.g > 200 && p.b > 200),
            ("bottom-left", 120, "black", p => p.r < 60 && p.g < 60 && p.b < 60),
        })
        { var p = Px(At(deg, inner * 0.8)); if (!ok(p)) f.Add($"the triangle's {where} corner is rgb({p.r},{p.g},{p.b}), not {name}"); }

        var rev = o.App.Snapshot().Revision;
        // Landing on the ring: hue only, even when the pen crosses the triangle.
        hex.Focus(); o.Settle(1); hex.Text = "#996633"; o.Key(Key.Enter); o.Shell.Focus(); o.Settle();
        var (_, s0, v0) = Hsv(Fg(o));
        var a = At(-90, outer - 8); o.Window.MouseMove(a); o.Window.MouseDown(a, MouseButton.Left);
        foreach (var p in new[] { At(-60, outer * 0.5), c, At(120, inner * 0.6), At(30, outer - 8) }) o.Window.MouseMove(p);
        o.Window.MouseUp(At(30, outer - 8), MouseButton.Left); o.Settle();
        var (h1, s1, v1) = Hsv(Fg(o));
        if (Math.Abs(s1 - s0) > 0.02 || Math.Abs(v1 - v0) > 0.02) f.Add($"a drag that landed on the ring changed saturation or value ({s0:0.00},{v0:0.00} to {s1:0.00},{v1:0.00})");
        if (HueGap(h1, 30 + 150) > 4) f.Add($"a drag ending at 4 o'clock on the ring gave hue {h1:0}, not 180");
        // Landing in the triangle: saturation and value only, even far outside the wheel; clamped to the triangle.
        var t0 = At(0, inner * 0.2); o.Window.MouseMove(t0); o.Window.MouseDown(t0, MouseButton.Left);
        foreach (var p in new[] { At(-90, outer - 8), At(-60, outer + 60), At(10, outer * 3) }) o.Window.MouseMove(p);
        o.Window.MouseUp(At(10, outer * 3), MouseButton.Left); o.Settle();
        var (h2, s2, v2) = Hsv(Fg(o));
        if (HueGap(h2, h1) > 2) f.Add($"a drag that landed in the triangle changed the hue ({h1:0} to {h2:0})");
        if (v2 < 0.95 || s2 < 0.9) f.Add($"a drag far past the triangle's right corner gave saturation {s2:0.00} and value {v2:0.00}, not its corner");
        if (rev != o.App.Snapshot().Revision) f.Add("picking a color added a history step");
        return f;
    }
}
