using Avalonia;
using Avalonia.Automation;
using Avalonia.Controls;
using Avalonia.Headless;
using Avalonia.Headless.XUnit;
using Avalonia.Input;
using Avalonia.VisualTree;
using PenShell;
using PenShell.Conformance;
using PenShell.Demo;
using Xunit;

namespace PenShell.Tests;

/// <summary>
/// What the Mac run settled after Seven's Cintiq sessions, brought into this shell
/// (painting-app-ui/shell-spec/mac-run-changes.md): each change, end to end, with the demo app.
/// </summary>
public class MacUiTests
{
    static string Dir => Path.Combine(AppContext.BaseDirectory, "screens");

    [AvaloniaFact]
    public void DocksResizeKeepTheirWidthAndResetOnDoubleClick()
    {
        {
            var o = Opened.Open(() => new DemoApp(), "2B", "dark");
            var s = o.Shell;
            Assert.Equal(240, s.LeftDock.Bounds.Width, 0.5);
            var canvasBefore = s.HostPanel.Bounds.Width;

            // Drag the left dock's edge 100 to the right.
            var e = o.RectOf(s.LeftEdge).Center;
            o.Drag(e, e + new Point(100, 0)); o.Settle(2);
            Assert.Equal(340, s.LeftDock.Bounds.Width, 0.5);
            Assert.Equal(canvasBefore - 100, s.HostPanel.Bounds.Width, 1);
            Assert.Equal(340, s.Prefs.Get("shell.dock.left", 0.0));

            // Never past 480, never under 240.
            s.ResizeDock(true, 900); o.Settle(2); Assert.Equal(480, s.LeftDock.Bounds.Width, 0.5);
            s.ResizeDock(true, 10); o.Settle(2); Assert.Equal(240, s.LeftDock.Bounds.Width, 0.5);

            // The right dock drags the other way.
            var r = o.RectOf(s.RightEdge).Center;
            o.Drag(r, r - new Point(60, 0)); o.Settle(2);
            Assert.Equal(300, s.RightDock.Bounds.Width, 0.5);

            // Double-click resets.
            r = o.RectOf(s.RightEdge).Center;
            o.Window.MouseDown(r, MouseButton.Left); o.Window.MouseUp(r, MouseButton.Left);
            o.Window.MouseDown(r, MouseButton.Left, RawInputModifiers.None); o.Window.MouseUp(r, MouseButton.Left); o.Settle(2);
            Assert.Equal(240, s.RightDock.Bounds.Width, 0.5);

            // A narrow window shrinks both toward 240 and keeps the canvas at least 320 wide.
            s.ResizeDock(true, 480); s.ResizeDock(false, 480); o.Settle(2);
            o.Window.Width = 960; o.Settle(3);
            Assert.True(s.HostPanel.Bounds.Width >= 320 - 1, $"canvas {s.HostPanel.Bounds.Width}");
            Assert.True(s.LeftDock.Bounds.Width >= 240 && s.RightDock.Bounds.Width >= 240);
            o.Window.Width = 1600; o.Settle(3);
            Assert.Equal(480, s.LeftDock.Bounds.Width, 0.5);

            // Hide panels and back keeps the widths.
            s.Run("view.hidePanels"); o.Settle(2); Assert.False(s.LeftDock.IsVisible);
            s.Run("view.hidePanels"); o.Settle(2); Assert.Equal(480, s.LeftDock.Bounds.Width, 0.5);
            o.Shot(Path.Combine(Dir, "mac-wide-docks.png"));
        }
    }

    [AvaloniaFact]
    public void BrushSettingsOpenFromTheGearWithPaintEraseBelowTheRows()
    {
        var o = Demo.Open();
        var gear = o.All<Button>(o.Shell.Main).First(b => (string?)b.Tag == "brush.settings");
        Assert.True(gear.Classes.Contains("icon-btn"));
        // Paint / erase comes after the promoted rows.
        var pe = o.Shell.PaintEraseRow!;
        Assert.True(o.RectOf(pe).Top >= o.RectOf(o.Shell.SettingsBox).Bottom - 0.5);
        o.Tap(gear); o.Settle(2);
        Assert.Contains("flyout", o.Shell.OpenSurfaceKinds);
    }

    [AvaloniaFact]
    public void BrushSettingsAreGroupedWithThePreviewPinned()
    {
        var o = Demo.Open();
        o.Shell.Run("brush.settings"); o.Settle(2);
        var fly = o.Shell.OpenSurfaceControls.Last();
        Assert.Equal(["Basics", "Stroke", "Smoothing"], o.Shell.BrushSettingsGroups);
        var tabs = fly.GetVisualDescendants().OfType<Button>().Where(b => b.Classes.Contains("group-tab")).ToList();
        Assert.Equal(3, tabs.Count);
        string Rows() => string.Join(",", fly.GetVisualDescendants().OfType<Grid>().Where(g => g.Classes.Contains("row") && o.Shown(g))
            .Select(g => g.Children.OfType<TextBlock>().FirstOrDefault()?.Text).Where(t => !string.IsNullOrEmpty(t)).Distinct());
        Assert.Contains("Size", Rows()); Assert.DoesNotContain("Spacing", Rows());
        // The app's panel sits above the categories and stays put while the rows change.
        var panel = o.Shell.BrushSettingsAppPanel!;
        var at = o.RectOf(panel);
        Assert.True(at.Bottom <= o.RectOf(tabs[0]).Top + 0.5);
        o.Tap(tabs.First(t => AutomationProperties.GetName(t) == "Smoothing")); o.Settle(2);
        Assert.Contains("Position", Rows()); Assert.Contains("Pressure", Rows()); Assert.DoesNotContain("Size", Rows());
        Assert.Equal(at, o.RectOf(o.Shell.BrushSettingsAppPanel!));
        o.Shot(Path.Combine(Dir, "mac-brush-settings-smoothing.png"));
        // The chosen category is kept.
        o.Shell.CloseAll(); o.Settle(1); o.Shell.Run("brush.settings"); o.Settle(2);
        Assert.Contains("Position", Rows());
    }

    [AvaloniaFact]
    public void SmoothingIsAModeAndAnAmountOnOneRow()
    {
        var o = Demo.Open();
        o.Shell.Run("brush.settings"); o.Settle(2);
        o.Shell.ChooseBrushSettingsGroup("Smoothing"); o.Settle(2);
        var fly = o.Shell.OpenSurfaceControls.Last();
        var row = fly.GetVisualDescendants().OfType<Grid>().First(g => g.Classes.Contains("mode-amount") && g.Children.OfType<TextBlock>().First().Text == "Position");
        Assert.Equal(o.Shell.T.Size("controls.settingRow"), row.Bounds.Height, 0.5);
        var mode = row.GetVisualDescendants().OfType<ComboBox>().First();
        var num = row.GetVisualDescendants().OfType<TextBox>().First(t => t.Classes.Contains("num"));
        Assert.Equal("20", num.Text);
        mode.SelectedIndex = 2; o.Settle(2);                          // Pulled string: the same amount as pixels, half
        var s = o.App.Snapshot().Settings!.First(x => x.Path == "brush.position");
        Assert.Equal("pulled", s.ChoiceValue); Assert.Equal(10, s.Value); Assert.Equal("px", s.Unit);
        num = fly.GetVisualDescendants().OfType<Grid>().First(g => g.Classes.Contains("mode-amount") && g.Children.OfType<TextBlock>().First().Text == "Position")
            .GetVisualDescendants().OfType<TextBox>().First(t => t.Classes.Contains("num"));
        num.Focus(); num.Text = "25"; o.Key(Key.Enter); o.Settle(2);
        Assert.Equal(25, o.App.Snapshot().Settings!.First(x => x.Path == "brush.position").Value);
        mode = fly.GetVisualDescendants().OfType<Grid>().First(g => g.Classes.Contains("mode-amount") && g.Children.OfType<TextBlock>().First().Text == "Position").GetVisualDescendants().OfType<ComboBox>().First();
        mode.SelectedIndex = 0; o.Settle(2);                          // Off keeps the amount for later
        s = o.App.Snapshot().Settings!.First(x => x.Path == "brush.position");
        Assert.Equal("off", s.ChoiceValue); Assert.Equal(50, s.Value);
    }

    [AvaloniaFact]
    public void DynamicsOpenFromDynAndEditTheCurve()
    {
        var o = Demo.Open();
        var dyn = o.All<Button>(o.Shell.Main).Where(b => b.Classes.Contains("dyn") && o.Shown(b)).ToList();
        Assert.Equal(2, dyn.Count);                                   // Size and Opacity, the promoted rows
        Assert.Equal("DYN ✓", dyn[0].Content);                         // Size has pressure
        Assert.Equal("DYN", dyn[1].Content);
        Assert.Equal("Size dynamics · Pressure", ToolTip.GetTip(dyn[0]));
        // The row still fits: its number field is whole and inside the dock.
        var row = (Grid)dyn[0].Parent!;
        Assert.True(o.RectOf(dyn[0]).Right <= o.RectOf(o.Shell.LeftDock).Right);
        o.Tap(dyn[0]); o.Settle(2);
        Assert.Contains("dynamics", o.Shell.OpenSurfaceKinds);
        var pop = o.Shell.DynamicsPopupControl!;
        Assert.Contains("Size dynamics", pop.GetVisualDescendants().OfType<TextBlock>().Select(t => t.Text));
        Assert.Contains("Minimum size", pop.GetVisualDescendants().OfType<TextBlock>().Select(t => t.Text));
        // Drag the top dot to 60%, and the bottom one to 20%.
        var c = o.Shell.DynamicsCurveControl!; var cr = o.RectOf(c);
        var top = cr.TopLeft + c.DotAt(false); var span = c.Bounds.Width - 14;
        o.Drag(top, new Point(cr.Left + 7 + 0.6 * span, top.Y)); o.Settle(2);
        var bottom = cr.TopLeft + c.DotAt(true);
        o.Drag(bottom, new Point(cr.Left + 7 + 0.2 * span, bottom.Y)); o.Settle(2);
        var d = o.D().DynamicsOf("round", "size");
        Assert.Equal(0.6, d.high, 2); Assert.Equal(0.2, d.low, 2);
        o.Shot(Path.Combine(Dir, "mac-dynamics.png"));
        // Reset puts back the full range.
        o.Tap(pop.GetVisualDescendants().OfType<Button>().First(b => AutomationProperties.GetName(b) == "Reset curve")); o.Settle(2);
        d = o.D().DynamicsOf("round", "size");
        Assert.Equal((0.0, 1.0, 0.0), (d.low, d.high, d.bend));
        // Dynamics off unticks DYN.
        var sensor = pop.GetVisualDescendants().OfType<ComboBox>().First();
        sensor.SelectedIndex = 0; o.Settle(2);
        Assert.Equal("off", o.D().DynamicsOf("round", "size").sensor);
        Assert.Equal("DYN", o.All<Button>(o.Shell.Main).First(b => b.Classes.Contains("dyn") && o.Shown(b)).Content);
        // A tap outside closes it, without painting.
        var rev = o.App.Snapshot().Revision;
        o.Tap(o.RectOf(o.Shell.HostPanel).Center + new Point(200, 0)); o.Settle(2);
        Assert.Null(o.Shell.DynamicsPopupControl);
        Assert.Equal(rev, o.App.Snapshot().Revision);
    }

    [AvaloniaFact]
    public void DynamicsFromTheFlyoutStaysBesideIt()
    {
        var o = Demo.Open();
        o.Shell.Run("brush.settings"); o.Settle(2);
        var fly = o.Shell.OpenSurfaceControls.Last();
        var dyn = fly.GetVisualDescendants().OfType<Button>().First(b => b.Classes.Contains("dyn") && o.Shown(b));
        o.Tap(dyn); o.Settle(2);
        Assert.Equal(["flyout", "dynamics"], o.Shell.OpenSurfaceKinds);
        Assert.True(o.RectOf(o.Shell.DynamicsPopupControl!).Left >= o.RectOf(fly).Right - 1);
        // Another DYN switches to that characteristic.
        var second = fly.GetVisualDescendants().OfType<Button>().Where(b => b.Classes.Contains("dyn") && o.Shown(b)).ElementAt(1);
        o.Tap(second); o.Settle(2);
        Assert.Equal(["flyout", "dynamics"], o.Shell.OpenSurfaceKinds);
        Assert.Contains("Opacity dynamics", o.Shell.DynamicsPopupControl!.GetVisualDescendants().OfType<TextBlock>().Select(t => t.Text));
    }

    [AvaloniaFact]
    public void SwatchesOpenTheColorFlyoutAndResetGoesBlackOnWhite()
    {
        var o = Demo.Open();
        var ui = o.Shell.ColorUi;
        Assert.Equal(o.Shell.T.Size("controls.colorWheel.dockDiameter"), ui.Wheel!.Bounds.Width, 1);   // the smaller wheel in the dock
        o.Tap(ui.BgSwatch); o.Settle(2);
        var fly = o.Shell.ColorFlyoutControl!;
        Assert.Contains("Background color", fly.GetVisualDescendants().OfType<TextBlock>().Select(t => t.Text));
        Assert.Equal(o.Shell.T.Size("controls.colorWheel.diameter"), fly.GetVisualDescendants().OfType<HueTriangle>().First().Bounds.Width, 1);
        var hex = fly.GetVisualDescendants().OfType<TextBox>().First(t => AutomationProperties.GetName(t) == "Hex color");
        hex.Focus(); hex.Text = "#336699"; o.Key(Key.Enter); o.Settle(2);
        Assert.Equal("#336699", o.App.Snapshot().Color!.Bg);
        o.Shell.CloseAll(); o.Settle(1);
        o.Tap(ui.FgSwatch); o.Settle(2);
        Assert.Contains("Foreground color", o.Shell.ColorFlyoutControl!.GetVisualDescendants().OfType<TextBlock>().Select(t => t.Text));
        o.Shell.CloseAll(); o.Settle(1);
        o.Tap(ui.ResetButton!); o.Settle(2);
        Assert.Equal(("#000000", "#ffffff"), (o.App.Snapshot().Color!.Fg, o.App.Snapshot().Color!.Bg));
        // The dock wheel grows with the dock.
        o.Shell.ResizeDock(true, 480); o.Settle(3);
        Assert.True(ui.Wheel.Bounds.Width > 250, $"wheel {ui.Wheel.Bounds.Width}");
        o.Shot(Path.Combine(Dir, "mac-color-wide-dock.png"));
    }

    [AvaloniaFact]
    public void ThePaperSwatchOpensOnASingleTap()
    {
        var o = Demo.Open();
        var sw = o.All<Border>(o.Shell.Main).First(b => b.Classes.Contains("paper-swatch"));
        o.Tap(sw); o.Settle(2);
        Assert.NotNull(o.Shell.PaperFlyoutControl);
    }

    [AvaloniaFact]
    public void TheBlendModeOnARowPreviewsAndChooses()
    {
        var o = Demo.Open("3C");
        var id = o.App.Snapshot().Layers![0].Id;
        var badge = o.All<Button>(o.Shell.Main).First(b => b.Classes.Contains("blend-badge") && (string?)b.Tag == id);
        Assert.Equal("N", badge.Content);                               // short in a 240 dock
        o.Tap(badge); o.Settle(2);
        Assert.Contains("menu", o.Shell.OpenSurfaceKinds);
        var items = o.Shell.OpenSurfaceControls.Last().GetVisualDescendants().OfType<Button>().Where(b => b.Classes.Contains("menu-item")).ToList();
        var multiply = items.First(b => (string?)b.Tag == "blend.Multiply");
        o.Window.MouseMove(o.RectOf(multiply).Center); o.Settle(2);
        Assert.Equal("Multiply", o.App.Snapshot().Layers![0].Blend);     // previewed
        var rev = o.App.Snapshot().Revision;
        o.Key(Key.Escape); o.Settle(2);
        Assert.Equal("Normal", o.App.Snapshot().Layers![0].Blend);       // put back
        Assert.Equal(rev, o.App.Snapshot().Revision);
        o.Shell.OpenBlendMenu(id); o.Settle(2);
        var screen = o.Shell.OpenSurfaceControls.Last().GetVisualDescendants().OfType<Button>().First(b => (string?)b.Tag == "blend.Screen");
        o.Tap(screen); o.Settle(2);
        Assert.Equal("Screen", o.App.Snapshot().Layers![0].Blend);
        Assert.Equal(rev + 1, o.App.Snapshot().Revision);                // one step
        // The percentage goes to the opacity field.
        var pct = o.All<Button>(o.Shell.Main).First(b => b.Classes.Contains("opacity-badge") && (string?)b.Tag == id);
        o.Tap(pct); o.Settle(3);
        Assert.True(o.All<TextBox>(o.Shell.RightDock).First(t => AutomationProperties.GetName(t) == "Opacity value").IsFocused);
        // A wide dock shows the full name.
        o.Shell.ResizeDock(false, 400); o.Settle(3);
        Assert.Equal("Screen", o.All<Button>(o.Shell.Main).First(b => b.Classes.Contains("blend-badge") && (string?)b.Tag == id).Content);
    }

    [AvaloniaFact]
    public void ALayerDroppedOnAGroupGoesInside()
    {
        var o = Demo.Open("3C");
        string? into = null; (string, string, bool)? moved = null;
        var list = new LayerList(onMove: (a, b, c) => moved = (a, b, c), onMoveInto: (a, g) => into = $"{a}>{g}", onBlend: (_, _) => { });
        var host = new Border { Width = 240, Child = list.Root };
        o.Window.Content = host; o.Settle(1);
        list.Update([new LayerInfo("g", "group", "Group", true, false, false, 1, "Pass-through", 0), new LayerInfo("a", "paint", "Ink", true, false, false, 1, "Normal", 0, Depth: 1),
            new LayerInfo("b", "paint", "Flats", true, false, false, 1, "Normal", 0), new LayerInfo("deep", "paint", "Deep", true, false, false, 1, "Normal", 0, Depth: 5)], "b", null, null);
        o.Settle(2);
        var rows = list.Root.Children.OfType<Border>().ToList();
        // Indents: 16 a level, for three levels at most.
        double Indent(Border r) => ((Grid)r.Child!).Margin.Left;
        Assert.Equal(0, Indent(rows[0])); Assert.Equal(16, Indent(rows[1])); Assert.Equal(48, Indent(rows[3]));
        // The middle of a group's row puts the layer in; its edges reorder; other rows only reorder.
        Assert.Equal(("g", false, true), list.DropAtY(r => r == rows[0] ? 20 : -1));
        Assert.Equal(("g", true, false), list.DropAtY(r => r == rows[0] ? 4 : -1));
        Assert.Equal(("a", false, false), list.DropAtY(r => r == rows[1] ? 20 : -1));
        // Dragging Flats by its name onto the group's middle.
        var name = rows[2].GetVisualDescendants().OfType<TextBlock>().First(t => t.Classes.Contains("layer-name"));
        o.Drag(o.RectOf(name).Center, o.RectOf(rows[0]).Center, 12); o.Settle(2);
        Assert.Equal("b>g", into); Assert.Null(moved);
    }

    [AvaloniaFact]
    public void ThePensEraserShowsAsTheCurrentBrush()
    {
        var o = Demo.Open();
        o.D().PenEraserNear = true; ((IShell)o.Shell).Changed("brush"); o.Settle(2);
        var pressed = o.All<Button>(o.Shell.Main).Where(b => b.Classes.Contains("icon-btn") && b.Classes.Contains("pressed") && o.Shown(b)).Select(b => AutomationProperties.GetName(b)).ToList();
        Assert.Contains("Eraser", pressed); Assert.DoesNotContain("Round", pressed);
        Assert.Equal("round", o.App.Snapshot().CurrentBrushId);           // the chosen brush is kept
        o.D().PenEraserNear = false; ((IShell)o.Shell).Changed("brush"); o.Settle(2);
        pressed = o.All<Button>(o.Shell.Main).Where(b => b.Classes.Contains("icon-btn") && b.Classes.Contains("pressed") && o.Shown(b)).Select(b => AutomationProperties.GetName(b)).ToList();
        Assert.Contains("Round", pressed);
    }
}
