using Avalonia;
using Avalonia.Headless;
using PenShell;
using PenShell.Conformance;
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

/// <summary>The shell with the demo app behind it.</summary>
static class Demo
{
    public static Opened Open(string stage = "2B", string theme = "dark", IEnumerable<string>? faults = null, Spec? spec = null)
        => Opened.Open(() => new DemoApp(), stage, theme, faults, spec: spec);
    public static DemoApp D(this Opened o) => (DemoApp)o.App;
}
