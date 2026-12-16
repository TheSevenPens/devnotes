using Avalonia.Headless.XUnit;
using PenShell;
using PenShell.Conformance;
using Xunit;

namespace PenShell.Tests;

public class ConformanceTests
{
    public static TheoryData<string, string> Runs()
    {
        var d = new TheoryData<string, string>();
        foreach (var stage in new[] { "2A", "2B", "3C", "4B", "5B" }) foreach (var theme in new[] { "dark", "light" }) d.Add(stage, theme);
        return d;
    }

    /// <summary>Every check passes, at each stage, in each theme.</summary>
    [AvaloniaTheory, MemberData(nameof(Runs))]
    public void AllPass(string stage, string theme)
    {
        var o = Demo.Open(stage, theme);
        var failed = Checks.Ids.SelectMany(id => Checks.Run(o, id).Select(m => $"{id}: {m}")).ToList();
        o.Window.Close();
        Assert.True(failed.Count == 0, string.Join("\n", failed));
    }

    public static TheoryData<string, string> Faults() => new()
    {
        { "wideDock", "C1" }, { "noShortcut", "C2" }, { "noTip", "C3" }, { "tallRows", "C4" }, { "narrowField", "C5" }, { "statusPushes", "C6" },
        { "menuOffscreen", "C7" }, { "tapThrough", "C8" }, { "clash", "C9" }, { "themeLeak", "C10" }, { "minCut", "C11" }, { "keysInFields", "C12" }, { "rebuildRows", "C13" }, { "noDocSize", "C14" }, { "paintEraseLeft", "C15" },
        { "sliderClipped", "C16" }, { "slotDropped", "C17" }, { "hexSixOnly", "K3" }, { "wheelNoon", "K4" }, { "wheelRezone", "K4" },
    };

    /// <summary>Each rule broken on purpose is caught by its own check.</summary>
    [AvaloniaTheory, MemberData(nameof(Faults))]
    public void FaultIsCaught(string fault, string check)
    {
        Spec? spec = fault == "clash" ? Spec.Load(c => { foreach (var n in c["commands"]!.AsArray()) if ((string?)n!["id"] == "tool.eyedropper") n["keys"] = new System.Text.Json.Nodes.JsonArray("B"); return c; }) : null;
        var o = Demo.Open("2B", "dark", [fault], spec: spec);
        var failing = Checks.Ids.Where(id => Checks.Run(o, id).Count > 0).ToList();
        o.Window.Close();
        Assert.True(failing.Contains(check), $"{fault}: {check} passed (failing: {string.Join(", ", failing)})");
    }
}
