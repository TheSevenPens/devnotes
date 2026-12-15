using Avalonia.VisualTree;
using Avalonia.Automation;
using Avalonia;
using Avalonia.Controls;
using Avalonia.Headless.XUnit;
using Avalonia.Headless;
using Avalonia.Input;
using PenShell;
using PenShell.Conformance;
using Xunit;

namespace PenShell.Tests;

/// <summary>The shell with the demo app behind it: what an artist does, end to end.</summary>
public class BehaviourTests
{
    static Point Mid(Opened o) => o.RectOf(o.Shell.HostPanel).Center;

    [AvaloniaFact]
    public void TheChecksFindWhatTheyMeasure()
    {
        // A check that finds nothing passes; these counts make sure each one has something to look at.
        var o = Demo.Open();
        Assert.True(o.All<DockPanel>(o.Shell.Main).Count(d => d.Classes.Contains("section-header")) >= 4);
        Assert.True(o.All<Grid>(o.Shell.Main).Count(g => g.Classes.Contains("row")) >= 4);
        Assert.Equal(4, o.All<Border>(o.Shell.Main).Count(b => b.Classes.Contains("layer-row")));   // three layers and the paper
        Assert.True(o.All<Button>(o.Shell.Main).Count(b => b.Classes.Contains("icon-btn")) >= 15);
        Assert.True(o.All<TextBox>(o.Shell.Main).Count(b => b.Classes.Contains("num")) >= 4);
        o.Shell.OpenMenu("Edit"); o.Settle(1);
        Assert.Contains("menu", o.Shell.OpenSurfaceKinds);
    }

    [AvaloniaFact]
    public void PaperHidesAndTakesAColor()
    {
        var o = Demo.Open();
        o.Shell.OpenPaperColor(); o.Settle(2);
        var fly = o.Shell.PaperFlyoutControl;
        Assert.NotNull(fly);
        Assert.Contains("flyout", o.Shell.OpenSurfaceKinds);
        var hex = fly!.GetVisualDescendants().OfType<TextBox>().First(t => AutomationProperties.GetName(t) == "Hex color");
        hex.Focus(); hex.Text = "#ff00ff"; o.Key(Key.Enter); o.Settle(2);
        Assert.Equal("#ff00ff", o.App.Snapshot().Paper!.Color);                  // the paper took the color
        o.Shell.CloseAll(); o.Settle(1);
        o.App.SetValue("layer.visible", "paper", Phase.End); o.Settle(2);
        Assert.False(o.App.Snapshot().Paper!.Visible);                          // and can be hidden
    }

    [AvaloniaFact]
    public void QuitAsksBeforeLosingWork()
    {
        var o = Demo.Open(); int closed = 0;
        o.Shell.CloseApp = () => closed++;
        o.Shell.Run("file.quit"); o.Settle(2);
        Assert.Equal(1, closed);                                              // nothing unsaved: quits at once
        o.Drag(Mid(o), Mid(o) + new Point(60, 0));                           // now there is
        o.Key(Key.Q, RawInputModifiers.Control); o.Settle(2);
        Assert.Contains("dialog", o.Shell.OpenSurfaceKinds);
        o.Tap(o.All<Button>(o.Window).First(b => (b.Content as string) == "Cancel")); o.Settle(2);
        Assert.Equal(1, closed);                                              // Cancel keeps the app
        o.Shell.Run("file.quit"); o.Settle(2);
        o.Tap(o.All<Button>(o.Window).First(b => (b.Content as string) == "Quit without saving")); o.Settle(2);
        Assert.Equal(2, closed);
    }

    [AvaloniaFact]
    public void PaintingUndoAndTheLayerThumbnail()
    {
        var o = Demo.Open();
        Assert.Equal("Nothing to undo", o.App.IsEnabled("edit.undo").Reason);
        o.Drag(Mid(o) - new Point(100, 0), Mid(o) + new Point(100, 30));
        Assert.Equal(1, o.D().UndoDepth);
        Assert.True(o.D().Cur.Changed > 0);
        o.Key(Key.Z, RawInputModifiers.Control);
        Assert.Equal(0, o.D().UndoDepth);
        Assert.All(o.D().Cur.Px, b => Assert.Equal(0, b));
    }

    [AvaloniaFact]
    public void AHiddenLayerRefusesPaintAndSaysWhy()
    {
        var o = Demo.Open();
        o.Shell.Run("layer.toggleVisible"); o.Settle();
        int depth = o.D().UndoDepth;
        o.Drag(Mid(o), Mid(o) + new Point(50, 0));
        Assert.Equal(depth, o.D().UndoDepth);
        Assert.Equal("Layer 2 is hidden", o.Shell.NoticeText);
    }

    [AvaloniaFact]
    public void TheEraserKeyTapsAndHolds()
    {
        var o = Demo.Open();
        o.Key(Key.E); Assert.Equal("eraser", o.D().CurrentBrushId);           // tap: switch and stay
        o.Key(Key.E); Assert.Equal("round", o.D().CurrentBrushId);            // tap again: back
        o.Window.KeyPress(Key.E, RawInputModifiers.None, PhysicalKey.E, "e"); o.Settle(1);
        Assert.Equal("eraser", o.D().CurrentBrushId);
        o.Drag(Mid(o), Mid(o) + new Point(30, 0));                            // drawn while held
        o.Window.KeyRelease(Key.E, RawInputModifiers.None, PhysicalKey.E, "e"); o.Settle(1);
        Assert.Equal("round", o.D().CurrentBrushId);                          // held: back to what it was
    }

    [AvaloniaFact]
    public void SpacePansAndPaintsNothing()
    {
        var o = Demo.Open();
        double x = o.D().PanX;
        o.Window.KeyPress(Key.Space, RawInputModifiers.None, PhysicalKey.Space, " "); o.Settle(1);
        o.Drag(Mid(o), Mid(o) + new Point(60, 0));
        o.Window.KeyRelease(Key.Space, RawInputModifiers.None, PhysicalKey.Space, " "); o.Settle(1);
        Assert.Equal(x + 60, o.D().PanX, 1);
        Assert.Equal(0, o.D().UndoDepth);
    }

    [AvaloniaFact]
    public void RenameFromTheLayerMenu()
    {
        var o = Demo.Open();
        o.Shell.OpenLayerMenuAt(new Point(1100, 200)); o.Settle(1);
        var rename = o.All<Button>(o.Shell.SurfaceLayer).First(b => (string?)b.Tag == "layer.rename");
        Assert.True(rename.IsEffectivelyEnabled);
        o.Tap(rename);
        var box = o.All<TextBox>(o.Shell.RightDock).Single(t => Avalonia.Automation.AutomationProperties.GetName(t) == "Layer name");
        box.Text = "Sky"; box.Focus(); o.Settle(1);
        o.Key(Key.Enter);
        Assert.Equal("Sky", o.D().Cur.Name);
    }

    [AvaloniaFact]
    public void ControlsStayAliveAcrossToolChanges()
    {
        // The Windows track's first run: rebuilding the panel's controls on every tool switch made
        // the first stroke afterwards late. The shell updates them in place.
        var o = Demo.Open();
        int built = o.Shell.SettingRowsBuilt;
        var first = o.Shell.SettingsBox.Children[0];
        o.Key(Key.E); o.Key(Key.B); o.Shell.Run("tool.eyedropper"); o.Settle(); o.Shell.Run("tool.brush"); o.Settle();
        Assert.Equal(built, o.Shell.SettingRowsBuilt);
        Assert.Same(first, o.Shell.SettingsBox.Children[0]);
        o.Key(Key.OemCloseBrackets, RawInputModifiers.None, "]");
        Assert.Equal(built, o.Shell.SettingRowsBuilt);
    }

    [AvaloniaFact]
    public void ADisabledCommandSaysWhy()
    {
        var o = Demo.Open();
        o.Key(Key.Z, RawInputModifiers.Control);
        Assert.Equal("Nothing to undo", o.Shell.NoticeText);
        o.Shell.OpenMenu("Edit"); o.Settle(1);
        var undo = o.All<Button>(o.Shell.SurfaceLayer).First(b => (string?)b.Tag == "edit.undo");
        Assert.False(undo.IsEnabled);
        Assert.Equal("Nothing to undo", ToolTip.GetTip(undo));
    }

    [AvaloniaFact]
    public void ThemeIsKeptAndTheMenuShowsIt()
    {
        var o = Demo.Open(theme: "dark");
        o.Shell.Run("view.themeLight"); o.Settle();
        Assert.Equal("light", o.Shell.Prefs.Get("shell.theme", ""));
        Assert.Equal("light", o.Shell.ResolvedTheme);
        o.Shell.OpenMenu("View"); o.Settle(1);
        var light = o.All<Button>(o.Shell.SurfaceLayer).First(b => (string?)b.Tag == "view.themeLight");
        Assert.Contains(light.GetLogicalDescendants().OfType<ContentControl>(), c => c.Content != null);   // the check mark
    }
}

static class LogicalExt
{
    public static IEnumerable<object> GetLogicalDescendants(this Control c) => Avalonia.LogicalTree.LogicalExtensions.GetLogicalDescendants(c);
}
