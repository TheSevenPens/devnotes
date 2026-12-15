using Avalonia;
using Avalonia.Controls;
using Avalonia.Headless;
using Avalonia.Headless.XUnit;
using PenShell.Gallery;
using Avalonia.VisualTree;
using PenShell.Conformance;
using Xunit;

namespace PenShell.Tests;

public class GalleryTests
{
    /// <summary>Every control, at every width and with data at its limits, fits its box: nothing wider than the box, no number cut.</summary>
    [AvaloniaTheory]
    [InlineData("210"), InlineData("240"), InlineData("260"), InlineData("320"), InlineData("380")]
    public void EveryControlFits(string width)
    {
        var g = new GalleryView();
        var w = new Window { Width = 1400, Height = 900, Content = g };
        w.Show();
        var problems = new List<string>();
        foreach (var data in new[] { "usual", "limits", "empty" })
            foreach (var theme in new[] { "dark", "light" })
            {
                g.Set(width, theme, false, data);
                Avalonia.Threading.Dispatcher.UIThread.RunJobs();
                foreach (var (name, box) in g.Boxes)
                {
                    if (Overflow((Control)box.Child!, w) is string what) problems.Add($"{name} at {width}, {data}: {what}");
                    foreach (var tb in Avalonia.VisualTree.VisualExtensions.GetVisualDescendants(box).OfType<TextBox>().Where(t => t.Classes.Contains("num") && !string.IsNullOrEmpty(t.Text)))
                        if (Checks.TextWidth(tb, tb.Text!) > tb.Bounds.Width + 0.5) problems.Add($"{name} at {width}, {data}: \"{tb.Text}\" is cut");
                }
            }
        w.Close();
        Assert.True(problems.Count == 0, string.Join("\n", problems.Distinct()));
    }

    /// <summary>Everything drawn inside the box's content area: nothing reaches past its right edge.</summary>
    static string? Overflow(Control content, Visual root)
    {
        var right = content.TranslatePoint(new Point(content.Bounds.Width, 0), root)!.Value.X;
        foreach (var v in content.GetVisualDescendants().OfType<Control>().Where(c => c.IsEffectivelyVisible && c.Bounds.Width > 0))
        {
            var r = v.TranslatePoint(new Point(v.Bounds.Width, 0), root)!.Value.X;
            if (r > right + 0.5 && v.FindAncestorOfType<ScrollViewer>() is null) return $"{v.GetType().Name} reaches {r - right:0.#} past the edge";
        }
        return null;
    }

    [AvaloniaFact]
    public void TheFitCheckCatchesAWideControl()
    {
        var inner = new Border { Width = 300, Height = 20 };
        var box = new Border { Width = 210, ClipToBounds = true, HorizontalAlignment = Avalonia.Layout.HorizontalAlignment.Left, Child = new ContentControl { Content = new StackPanel { Children = { inner } } } };
        var w = new Window { Width = 400, Height = 200, Content = box };
        w.Show(); Avalonia.Threading.Dispatcher.UIThread.RunJobs();
        Assert.NotNull(Overflow((Control)box.Child!, w));
        w.Close();
    }

    [AvaloniaTheory]
    [InlineData("240", "dark", "usual"), InlineData("210", "light", "limits")]
    public void Screens(string width, string theme, string data)
    {
        var g = new GalleryView();
        var w = new Window { Width = 1400, Height = 1700, Content = g };
        w.Show(); g.Set(width, theme, false, data);
        Avalonia.Threading.Dispatcher.UIThread.RunJobs(); Avalonia.Headless.AvaloniaHeadlessPlatform.ForceRenderTimerTick(); Avalonia.Threading.Dispatcher.UIThread.RunJobs();
        var dir = Path.Combine(AppContext.BaseDirectory, "screens"); Directory.CreateDirectory(dir);
        w.CaptureRenderedFrame()!.Save(Path.Combine(dir, $"gallery-{width}-{theme}-{data}.png"));
        w.Close();
    }
}
