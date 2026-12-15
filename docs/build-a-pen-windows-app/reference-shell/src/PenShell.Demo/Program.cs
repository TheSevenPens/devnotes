// Starts the shell with the demo app behind it.
//   PenShell.Demo [--stage 2B] [--theme light|dark]
// Or runs the supplied benchmark on it, in real windows, and exits (0 passed, 1 failed, 2 could not run):
//   PenShell.Demo --bench [--gate | --trials 1] [--workloads fast,sustained] [--out bench-result.json] [--stage 2B]
using Avalonia;
using Avalonia.Controls;
using Avalonia.Controls.ApplicationLifetimes;
using Avalonia.Themes.Fluent;
using Avalonia.Threading;
using PenShell;
using PenShell.Bench;

namespace PenShell.Demo;

public static class Program
{
    [STAThread]
    public static int Main(string[] args) => BuildApp().StartWithClassicDesktopLifetime(args);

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
            if (a.Contains("--bench")) { RunBench(desktop, a, Arg); base.OnFrameworkInitializationCompleted(); return; }
            var prefs = new Prefs(PenShell.Prefs.DefaultPath("PenShell.Demo"));
            if (Arg("--theme", "") is { Length: > 0 } t) prefs.Set("shell.theme", t);
            desktop.MainWindow = MakeWindow(new DemoApp(), new ShellOptions { Stage = Arg("--stage", "2B"), Prefs = prefs });
        }
        base.OnFrameworkInitializationCompleted();
    }

    // The benchmark (painting-app-ui/shell-spec/benchmark.md), each workload in a fresh window.
    // An agent's own app does the same from its own entry point, with its own app behind the shell.
    static void RunBench(IClassicDesktopStyleApplicationLifetime desktop, string[] a, Func<string, string, string> arg)
    {
        desktop.ShutdownMode = ShutdownMode.OnExplicitShutdown;
        Dispatcher.UIThread.Post(async () =>
        {
            try
            {
                string stage = arg("--stage", "2B"), out_ = arg("--out", "bench-result.json"), ws = arg("--workloads", "");
                var r = await Bench.Bench.RunAsync(new BenchOptions
                {
                    Open = () =>
                    {
                        var w = MakeWindow(new DemoApp(), new ShellOptions { Stage = stage, Prefs = new Prefs(null) });
                        w.Show(); w.Activate();
                        return new BenchTarget(w, (ShellView)w.Content!);
                    },
                    Workloads = ws.Length > 0 ? ws.Split(',') : null,
                    Trials = a.Contains("--gate") ? 5 : int.Parse(arg("--trials", "1")),
                    Stage = stage, App = "PenShell.Demo",
                });
                Bench.Bench.Write(r, out_);
                Console.WriteLine($"\n{(Bench.Bench.Passed(r) ? "All judged trials passed" : "Some trials failed")}. Result: {out_}");
                desktop.Shutdown(Bench.Bench.Passed(r) ? 0 : 1);
            }
            catch (Exception e) { Console.Error.WriteLine("The benchmark could not run: " + e.Message); desktop.Shutdown(2); }
        });
    }

    public static Window MakeWindow(IShellApp app, ShellOptions options) => new()
    {
        Title = "Reference shell (Avalonia)",
        Width = 1240, Height = 800, MinWidth = 960, MinHeight = 600,
        Content = new ShellView(app, options),
    };
}
