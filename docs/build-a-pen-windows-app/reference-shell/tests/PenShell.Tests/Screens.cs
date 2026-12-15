using Avalonia.Headless.XUnit;
using PenShell.Conformance;
using Xunit;

namespace PenShell.Tests;

/// <summary>Screenshots of the shell, for people to look at. Written to tests/screens (not checked in).</summary>
public class Screens
{
    static string Dir => Path.Combine(AppContext.BaseDirectory, "screens");

    [AvaloniaTheory]
    [InlineData("2A", "dark"), InlineData("2B", "dark"), InlineData("2B", "light"), InlineData("4A", "dark")]
    public void Window(string stage, string theme)
    {
        var o = Demo.Open(stage, theme);
        o.Drag(new(400, 300), new(800, 420));
        o.Shot(Path.Combine(Dir, $"shell-{stage}-{theme}.png"));
        o.Shell.OpenMenu("Layer"); o.Settle();
        o.Shot(Path.Combine(Dir, $"menu-{stage}-{theme}.png"));
        o.Shell.CloseAll();
        if (stage != "2A") { o.Shell.Run("brush.settings"); o.Settle(); o.Shot(Path.Combine(Dir, $"flyout-{stage}-{theme}.png")); }
        o.Window.Close();
    }
}
