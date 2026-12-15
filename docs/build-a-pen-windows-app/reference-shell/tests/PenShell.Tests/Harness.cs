// Opens the shell in Avalonia's headless platform, drawn by Skia, so the tests can measure it,
// press keys, tap and drag with a pointer, and read the pixels drawn.
using Avalonia;
using Avalonia.Controls;
using Avalonia.Headless;
using Avalonia.Input;
using Avalonia.Media.Imaging;
using Avalonia.Threading;
using Avalonia.VisualTree;
using PenShell;
using PenShell.Demo;

[assembly: AvaloniaTestApplication(typeof(PenShell.Tests.TestApp))]

namespace PenShell.Tests;

public sealed class TestApp
{
    public static AppBuilder BuildAvaloniaApp() => AppBuilder.Configure<App>()
        .UseSkia()
        .UseHeadless(new AvaloniaHeadlessPlatformOptions { UseHeadlessDrawing = false })
        .WithInterFont();
}

public sealed class Opened
{
    public required Window Window; public required ShellView Shell; public required DemoApp App;

    public static Opened Open(string stage = "2B", string theme = "dark", IEnumerable<string>? faults = null, double width = 1240, double height = 800, Spec? spec = null)
    {
        var prefs = new Prefs(null);
        prefs.Set("shell.theme", theme);
        var app = new DemoApp();
        var shell = new ShellView(app, new ShellOptions { Stage = stage, Prefs = prefs, Faults = (faults ?? []).ToHashSet(), Spec = spec });
        var w = new Window { Width = width, Height = height, Content = shell };
        w.Show();
        var o = new Opened { Window = w, Shell = shell, App = app };
        o.Settle();
        return o;
    }

    /// <summary>Lets layout, posted work and a frame run.</summary>
    public void Settle(int frames = 2)
    {
        for (int i = 0; i < frames; i++)
        {
            Dispatcher.UIThread.RunJobs();
            AvaloniaHeadlessPlatform.ForceRenderTimerTick();
            Dispatcher.UIThread.RunJobs();
        }
    }

    public Rect RectOf(Visual v) => new(v.TranslatePoint(new Point(0, 0), Window) ?? new Point(-1, -1), v.Bounds.Size);
    public IEnumerable<T> All<T>(Visual? root = null) where T : Visual => (root ?? Window).GetVisualDescendants().OfType<T>();
    public bool Shown(Visual v) => v.IsEffectivelyVisible && v.GetVisualAncestors().OfType<Visual>().All(a => a.IsVisible);

    public WriteableBitmap Frame() { Settle(1); return Window.CaptureRenderedFrame()!; }
    public void Shot(string path) { var f = Frame(); Directory.CreateDirectory(Path.GetDirectoryName(path)!); f.Save(path); }

    public void Key(Key key, RawInputModifiers mods = RawInputModifiers.None, string? symbol = null)
    {
        Window.KeyPress(key, mods, PhysicalKey.None, symbol);
        Window.KeyRelease(key, mods, PhysicalKey.None, symbol);
        Settle(1);
    }
    public void Tap(Point p, MouseButton button = MouseButton.Left, RawInputModifiers mods = RawInputModifiers.None)
    {
        Window.MouseMove(p, mods); Window.MouseDown(p, button, mods); Window.MouseUp(p, button, mods); Settle(1);
    }
    public void Tap(Visual v) => Tap(RectOf(v).Center);
    public void Drag(Point a, Point b, int steps = 10)
    {
        Window.MouseMove(a); Window.MouseDown(a, MouseButton.Left);
        for (int i = 1; i <= steps; i++) Window.MouseMove(new Point(a.X + (b.X - a.X) * i / steps, a.Y + (b.Y - a.Y) * i / steps));
        Window.MouseUp(b, MouseButton.Left); Settle(1);
    }
}
