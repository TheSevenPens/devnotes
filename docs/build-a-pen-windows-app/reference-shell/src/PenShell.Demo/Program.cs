// Starts the shell with the demo app behind it.
//   PenShell.Demo [--stage 2B] [--theme light|dark]
using Avalonia;
using Avalonia.Controls;
using Avalonia.Controls.ApplicationLifetimes;
using Avalonia.Themes.Fluent;
using PenShell;

namespace PenShell.Demo;

public static class Program
{
    [STAThread]
    public static void Main(string[] args) => BuildApp().StartWithClassicDesktopLifetime(args);

    public static AppBuilder BuildApp() => AppBuilder.Configure<App>()
        .UsePlatformDetect()
        .With(new Win32PlatformOptions { RenderingMode = [Win32RenderingMode.Wgl, Win32RenderingMode.AngleEgl, Win32RenderingMode.Software] })
        .WithInterFont();
}

public sealed class App : Application
{
    public override void Initialize() => Styles.Add(new FluentTheme { DensityStyle = DensityStyle.Compact });

    public override void OnFrameworkInitializationCompleted()
    {
        if (ApplicationLifetime is IClassicDesktopStyleApplicationLifetime desktop)
        {
            var a = desktop.Args ?? [];
            string Arg(string name, string fallback) { int i = Array.IndexOf(a, name); return i >= 0 && i + 1 < a.Length ? a[i + 1] : fallback; }
            var prefs = new Prefs(PenShell.Prefs.DefaultPath("PenShell.Demo"));
            if (Arg("--theme", "") is { Length: > 0 } t) prefs.Set("shell.theme", t);
            desktop.MainWindow = MakeWindow(new DemoApp(), new ShellOptions { Stage = Arg("--stage", "2B"), Prefs = prefs });
        }
        base.OnFrameworkInitializationCompleted();
    }

    public static Window MakeWindow(IShellApp app, ShellOptions options) => new()
    {
        Title = "Reference shell (Avalonia)",
        Width = 1240, Height = 800, MinWidth = 960, MinHeight = 600,
        Content = new ShellView(app, options),
    };
}
