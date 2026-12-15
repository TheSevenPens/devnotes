using Avalonia;
using Avalonia.Controls;
using Avalonia.Headless.XUnit;
using Avalonia.Headless;
using Avalonia.Input;
using PenShell;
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
        var o = Opened.Open();
        Assert.True(o.All<DockPanel>(o.Shell.Main).Count(d => d.Classes.Contains("section-header")) >= 4);
        Assert.True(o.All<Grid>(o.Shell.Main).Count(g => g.Classes.Contains("row")) >= 4);
        Assert.Equal(4, o.All<Border>(o.Shell.Main).Count(b => b.Classes.Contains("layer-row")));   // three layers and the paper
        Assert.True(o.All<Button>(o.Shell.Main).Count(b => b.Classes.Contains("icon-btn")) >= 15);
        Assert.True(o.All<TextBox>(o.Shell.Main).Count(b => b.Classes.Contains("num")) >= 4);
        o.Shell.OpenMenu("Edit"); o.Settle(1);
        Assert.Contains("menu", o.Shell.OpenSurfaceKinds);
    }

    [AvaloniaFact]
    public void PaintingUndoAndTheLayerThumbnail()
    {
        var o = Opened.Open();
        Assert.Equal("Nothing to undo", o.App.IsEnabled("edit.undo").Reason);
        o.Drag(Mid(o) - new Point(100, 0), Mid(o) + new Point(100, 30));
        Assert.Equal(1, o.App.UndoDepth);
        Assert.True(o.App.Cur.Changed > 0);
        o.Key(Key.Z, RawInputModifiers.Control);
        Assert.Equal(0, o.App.UndoDepth);
        Assert.All(o.App.Cur.Px, b => Assert.Equal(0, b));
    }

    [AvaloniaFact]
    public void AHiddenLayerRefusesPaintAndSaysWhy()
    {
        var o = Opened.Open();
        o.Shell.Run("layer.toggleVisible"); o.Settle();
        int depth = o.App.UndoDepth;
        o.Drag(Mid(o), Mid(o) + new Point(50, 0));
        Assert.Equal(depth, o.App.UndoDepth);
        Assert.Equal("Layer 2 is hidden", o.Shell.NoticeText);
    }

    [AvaloniaFact]
    public void TheEraserKeyTapsAndHolds()
    {
        var o = Opened.Open();
        o.Key(Key.E); Assert.Equal("eraser", o.App.CurrentBrushId);           // tap: switch and stay
        o.Key(Key.E); Assert.Equal("round", o.App.CurrentBrushId);            // tap again: back
        o.Window.KeyPress(Key.E, RawInputModifiers.None, PhysicalKey.E, "e"); o.Settle(1);
        Assert.Equal("eraser", o.App.CurrentBrushId);
        o.Drag(Mid(o), Mid(o) + new Point(30, 0));                            // drawn while held
        o.Window.KeyRelease(Key.E, RawInputModifiers.None, PhysicalKey.E, "e"); o.Settle(1);
        Assert.Equal("round", o.App.CurrentBrushId);                          // held: back to what it was
    }

    [AvaloniaFact]
    public void SpacePansAndPaintsNothing()
    {
        var o = Opened.Open();
        double x = o.App.PanX;
        o.Window.KeyPress(Key.Space, RawInputModifiers.None, PhysicalKey.Space, " "); o.Settle(1);
        o.Drag(Mid(o), Mid(o) + new Point(60, 0));
        o.Window.KeyRelease(Key.Space, RawInputModifiers.None, PhysicalKey.Space, " "); o.Settle(1);
        Assert.Equal(x + 60, o.App.PanX, 1);
        Assert.Equal(0, o.App.UndoDepth);
    }

    [AvaloniaFact]
    public void RenameFromTheLayerMenu()
    {
        var o = Opened.Open();
        o.Shell.OpenLayerMenuAt(new Point(1100, 200)); o.Settle(1);
        var rename = o.All<Button>(o.Shell.SurfaceLayer).First(b => (string?)b.Tag == "layer.rename");
        Assert.True(rename.IsEffectivelyEnabled);
        o.Tap(rename);
        var box = o.All<TextBox>(o.Shell.RightDock).Single(t => Avalonia.Automation.AutomationProperties.GetName(t) == "Layer name");
        box.Text = "Sky"; box.Focus(); o.Settle(1);
        o.Key(Key.Enter);
        Assert.Equal("Sky", o.App.Cur.Name);
    }

    [AvaloniaFact]
    public void ControlsStayAliveAcrossToolChanges()
    {
        // The Windows track's first run: rebuilding the panel's controls on every tool switch made
        // the first stroke afterwards late. The shell updates them in place.
        var o = Opened.Open();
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
        var o = Opened.Open();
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
        var o = Opened.Open(theme: "dark");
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
