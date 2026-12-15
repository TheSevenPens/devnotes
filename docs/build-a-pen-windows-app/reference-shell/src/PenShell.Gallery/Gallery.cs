// The control gallery: every control the shell builds, each alone, at a width you choose, in
// either theme, enabled or disabled, with usual data, data at its limits, or none; and a log of
// everything each control reports. Check a control here before looking for it in the app.
// The same page as the web shell's gallery.html.
using Avalonia;
using Avalonia.Controls;
using Avalonia.Controls.ApplicationLifetimes;
using Avalonia.Layout;
using Avalonia.Media;
using Avalonia.Media.Imaging;
using Avalonia.Platform;
using Avalonia.Styling;
using Avalonia.Themes.Fluent;
using PenShell;

namespace PenShell.Gallery;

public sealed class GalleryView : DockPanel
{
    public Spec Spec { get; } = Spec.Load();
    public Palette Palette { get; }
    public WrapPanel Grid { get; } = new() { Orientation = Orientation.Horizontal };
    readonly ComboBox width = new() { ItemsSource = new[] { "210", "240", "260", "320", "380", "free" }, SelectedIndex = 1, Classes = { "field" }, Width = 80 };
    readonly ComboBox theme = new() { ItemsSource = new[] { "dark", "light" }, SelectedIndex = 0, Classes = { "field" }, Width = 80 };
    readonly CheckBox disabled = new() { Content = "Disabled" };
    readonly ComboBox data = new() { ItemsSource = new[] { "usual", "limits", "empty" }, SelectedIndex = 0, Classes = { "field" }, Width = 90 };
    public string? Only { get; set; }

    public GalleryView()
    {
        Palette = new Palette(Spec.Tokens);
        UI.T = Spec.Tokens; UI.P = Palette; Icons.Init(Spec);
        Styles.Add(ShellStyles.Build(Palette, Spec.Tokens));
        Resources.MergedDictionaries.Add(ShellStyles.Resources(Palette, Spec.Tokens));
        Background = Palette["bg"];
        var bar = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 12, Margin = new Thickness(16, 12),
            Children = { new TextBlock { Text = "Control gallery", FontWeight = FontWeight.SemiBold, VerticalAlignment = VerticalAlignment.Center }, Label("Width"), width, Label("Theme"), theme, disabled, Label("Data"), data } };
        DockPanel.SetDock(bar, Dock.Top);
        Children.Add(bar);
        Children.Add(new ScrollViewer { Content = Grid, Padding = new Thickness(16, 0, 16, 16) });
        width.SelectionChanged += (_, _) => Draw(); theme.SelectionChanged += (_, _) => Draw(); data.SelectionChanged += (_, _) => Draw();
        disabled.IsCheckedChanged += (_, _) => Draw();
        AttachedToVisualTree += (_, _) => Draw();
    }
    TextBlock Label(string t) => new() { Text = t, VerticalAlignment = VerticalAlignment.Center };

    public void Set(string? w = null, string? th = null, bool? dis = null, string? d = null)
    {
        if (w != null) width.SelectedItem = w; if (th != null) theme.SelectedItem = th; if (dis != null) disabled.IsChecked = dis; if (d != null) data.SelectedItem = d;
        Draw();
    }
    public string Width_ => (string)width.SelectedItem!;
    public string Data => (string)data.SelectedItem!;

    const string Long = "A layer with a very long name that cannot fit in the row";
    static Bitmap Thumb(int w, int h, int seed)
    {
        var bmp = new WriteableBitmap(new PixelSize(w, h), new Vector(96, 96), PixelFormat.Bgra8888, AlphaFormat.Premul);
        using var fb = bmp.Lock();
        var px = new byte[w * h * 4];
        Color c = (seed % 3) switch { 0 => Color.Parse("#d04040"), 1 => Color.Parse("#2050c0"), _ => Color.Parse("#208040") };
        for (int x = 0; x < w; x++) { int y = (int)(h / 2 + Math.Sin(x * 10.0 / w + seed) * h / 3); for (int dy = -1; dy <= 1; dy++) { int yy = Math.Clamp(y + dy, 0, h - 1), i = (yy * w + x) * 4; px[i] = c.B; px[i + 1] = c.G; px[i + 2] = c.R; px[i + 3] = 255; } }
        System.Runtime.InteropServices.Marshal.Copy(px, 0, fb.Address, px.Length);
        return bmp;
    }
    static List<LayerInfo> LayersFor(string d) => d switch
    {
        "empty" => [],
        "limits" => Enumerable.Range(0, 30).Select(i => new LayerInfo("L" + i, "paint", i == 0 ? Long : $"Layer {30 - i}", i % 4 != 1, i % 5 == 2, i % 3 == 0, (i * 7 % 100) / 100.0, i == 0 ? "Linear burn" : "Normal", 0)).ToList(),
        _ => new[] { "Ink", "Color", "Sketch" }.Select((n, i) => new LayerInfo("L" + i, "paint", n, i != 2, false, i == 1, i == 2 ? 0.4 : 1, "Normal", 0)).ToList(),
    };

    /// <summary>Each entry makes one control from the bar's choices and a log.</summary>
    public static IReadOnlyList<(string name, Func<string, Log, Control> make)> Controls { get; } =
    [
        ("iconButton", (d, log) => Row(new[] { "brush", "eraser", "eyedropper", "add", "trash" }.Select((n, i) => new IconButton(n, $"{n} ({(i < 3 ? "BEI"[i].ToString() : "Ctrl+" + i)})", pressed: i == 0 ? true : null, log: log).Button))),
        ("iconButtonSmall", (d, log) => Row(new[] { "add", "duplicate", "trash", "zoomIn", "zoomOut" }.Select(n => new IconButton(n, n, small: true, log: log).Button))),
        ("icons", (d, log) => new WrapPanel { Children = { } }.With(w => { foreach (var n in UI.T.IconNames) w.Children.Add(new IconButton(n, n).Button); })),
        ("section", (d, log) =>
        {
            var s = new Section("g", d == "limits" ? "Brush options of a long name" : "Brush options", [new Button { Classes = { "flat", "link" }, Content = "Settings…" }], log: log);
            if (d != "empty") s.Body.Children.Add(new SettingRow("Size", 16, 1, 300, unit: "px", log: log).Root);
            return s.Root;
        }),
        ("settingRow", (d, log) => new StackPanel().With(p =>
        {
            if (d == "limits") { p.Children.Add(new SettingRow("Size", 1000, 1, 1000, unit: "px", log: log).Root); p.Children.Add(new SettingRow("Spacing between dabs", 0.05, 0.01, 2, 0.01, "×", log: log).Root); p.Children.Add(new SettingRow("Angle", -180, -180, 180, unit: "°", log: log).Root); }
            else { p.Children.Add(new SettingRow("Size", 16, 1, 300, unit: "px", log: log).Root); p.Children.Add(new SettingRow("Opacity", 100, 0, 100, unit: "%", log: log).Root); }
        })),
        ("checkRow", (d, log) => new CheckRow(d == "limits" ? "Spray while held still" : "Spray still", true, log: log).Root),
        ("choiceRow", (d, log) => new ChoiceRow("Blend", "normal", (d == "limits" ? new[] { "Normal", "Linear dodge (add)", "Color burn", "Linear burn", "Multiply", "Screen", "Overlay", "Soft light", "Hard light", "Difference" } : new[] { "Normal", "Multiply", "Screen" }).Select(l => new ChoiceOption(l.ToLowerInvariant(), l)).ToList(), log: log).Root),
        ("segmented", (d, log) => new Segmented("Paint or erase", [("paint", "paint", "Paint"), ("erase", "erase", "Erase with this brush")], "paint", log: log).Root),
        ("colorPanel", (d, log) => new ColorPanel(false, log: log).With(c => c.Update(new ColorInfo(d == "limits" ? "#ffffff" : "#d04040", d == "limits" ? "#000000" : "#ffffff",
            d == "limits" ? ["#ff0000", "#00ff00", "#0000ff", "#ffff00", "#00ffff", "#ff00ff", "#000000", "#ffffff"] : d == "empty" ? new string?[8] : ["#d04040", "#2050c0", null, null, null, null, null, null]))).Root),
        ("colorPanelPlain", (d, log) => new ColorPanel(true, log: log).With(c => c.Update(new ColorInfo("#141a24", "#ffffff", []))).Root),
        ("layerList", (d, log) =>
        {
            var ls = LayersFor(d); var list = new LayerList(getThumb: (id, w, h) => Thumb(w, h, int.Parse(id[1..])), log: log);
            list.Update(ls, ls.FirstOrDefault()?.Id, new PaperInfo("#ffffff", true), d == "limits" ? "L2" : null);
            return d == "limits" ? new ScrollViewer { Height = 360, Content = list.Root } : list.Root;
        }),
    ];
    static StackPanel Row(IEnumerable<Control> cs) { var p = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 2 }; foreach (var c in cs) p.Children.Add(c); return p; }

    public Dictionary<string, Border> Boxes { get; } = [];
    public void Draw()
    {
        var th = (string)theme.SelectedItem!;
        Palette.Apply(th);
        if (TopLevel.GetTopLevel(this) is TopLevel tl) tl.RequestedThemeVariant = th == "light" ? ThemeVariant.Light : ThemeVariant.Dark;
        Background = Palette["bg"];
        Grid.Children.Clear(); Boxes.Clear();
        var w = Width_; var d = Data;
        foreach (var (name, make) in Controls)
        {
            if (Only != null && name != Only) continue;
            var log = new TextBox { IsReadOnly = true, Height = 72, FontSize = 11, FontFamily = new FontFamily("monospace"), AcceptsReturn = true, Classes = { "g-log" } };
            void Log(string s) { log.Text += $"{DateTime.Now:ss.fff}  {s}\n"; log.CaretIndex = log.Text?.Length ?? 0; }
            Control el;
            try { el = make(d, Log); } catch (Exception e) { el = new TextBlock { Text = "threw: " + e.Message, Foreground = Palette["danger"] }; }
            var box = new Border
            {
                Background = Palette["panel"], BorderBrush = Palette["border"], BorderThickness = new Thickness(1), Padding = new Thickness(UI.S("spacing.dockPadding")),
                Width = w == "free" ? double.NaN : double.Parse(w), HorizontalAlignment = HorizontalAlignment.Left, ClipToBounds = true,
                Child = new ContentControl { Content = el, IsEnabled = disabled.IsChecked != true },
            };
            Boxes[name] = box;
            var card = new Border
            {
                BorderBrush = Palette["border"], BorderThickness = new Thickness(1), CornerRadius = new CornerRadius(6), Width = 420, Margin = new Thickness(0, 0, 16, 16), Background = Palette["bg"],
                Child = new StackPanel { Children = { new DockPanel { Margin = new Thickness(10, 8), Children = { new TextBlock { Text = w == "free" ? "free" : w + " wide", Foreground = Palette["textMuted"], FontSize = 11 }.Dock(Dock.Right), new TextBlock { Text = name, FontWeight = FontWeight.SemiBold } } }, new Border { Padding = new Thickness(10), Child = box }, log } },
            };
            Grid.Children.Add(card);
        }
    }
}

static class Fluent
{
    public static T With<T>(this T t, Action<T> a) { a(t); return t; }
    public static T Dock<T>(this T t, Dock d) where T : Control { DockPanel.SetDock(t, d); return t; }
}

public static class Program
{
    [STAThread]
    public static void Main(string[] args) => AppBuilder.Configure<GalleryApp>().UsePlatformDetect().WithInterFont().StartWithClassicDesktopLifetime(args);
}

public sealed class GalleryApp : Application
{
    public override void Initialize() => Styles.Add(new FluentTheme { DensityStyle = DensityStyle.Compact });
    public override void OnFrameworkInitializationCompleted()
    {
        if (ApplicationLifetime is IClassicDesktopStyleApplicationLifetime d)
            d.MainWindow = new Window { Title = "Reference shell: control gallery", Width = 1400, Height = 900, Content = new GalleryView() };
        base.OnFrameworkInitializationCompleted();
    }
}
