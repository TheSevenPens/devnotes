using System.Text.Json.Nodes;
using Avalonia.Headless;
using Avalonia.Headless.XUnit;
using PenShell.Bench;
using PenShell.Conformance;
using PenShell.Demo;
using Xunit;

namespace PenShell.Tests;

/// <summary>
/// The supplied benchmark (shell-spec/benchmark.md) with the demo app behind the shell, in
/// Avalonia's headless platform. Headless timing is the test machine's CPU and the runner's own
/// frame tick, not a display: these check the benchmark's logic, and are NOT hardware results.
/// </summary>
public class BenchTests
{
    static BenchTarget OpenDemo(params string[] faults)
    {
        var o = Opened.Open(() => { var d = new DemoApp(); foreach (var f in faults) d.BenchFaults.Add(f); return d; });
        return new BenchTarget(o.Window, o.Shell);
    }
    static Task<JsonObject> Run(IReadOnlyList<string> workloads, string? replayFault = null, params string[] faults) => Bench.Bench.RunAsync(new BenchOptions
    {
        Open = () => OpenDemo(faults), Workloads = workloads, Stage = "2B", App = "PenShell.Demo",
        Tick = () => AvaloniaHeadlessPlatform.ForceRenderTimerTick(), Fault = replayFault, Log = Console.WriteLine,
    });
    static JsonObject Trial(JsonObject r) => r["workloads"]![0]!["trials"]![0]!.AsObject();
    static string Failures(JsonObject r) => string.Join("\n", Trial(r)["failures"]!.AsArray().Select(f => (string)f!));

    [AvaloniaFact]
    public async Task TheFastStrokeReachesTheAppAsPenInputAndCommitsOnce()
    {
        var r = await Run(["fast"]);
        var t = Trial(r);
        Assert.True((bool)t["revisionReported"]!);
        Assert.True((bool)t["appWorkReported"]!);
        var judged = t["segments"]!.AsArray().Where(s => !(bool)s!["warmUp"]!).ToList();
        var strokes = judged.SelectMany(s => s!["strokes"]!.AsArray()).ToList();
        Assert.Equal(3, strokes.Count);   // the fast stroke, three times
        Assert.All(strokes, s => Assert.Equal(1, (long)s!["proof"]!["revisionStep"]!));
        Assert.All(strokes, s => Assert.True((int)s!["readingsSent"]! > 80));
        Assert.True((int)judged[0]!["frames"]! > 10, "frames were counted");
    }

    // ---- the runner can fail: each fault must fail the check that guards against it ----

    // The causes of the late frames the 40 ms stall made. Headless, the test machine's own jitter
    // adds a few frames a little over the limit (up to about 27 ms here); those are left out.
    static IEnumerable<string> Causes(JsonObject r) => Trial(r)["segments"]!.AsArray()
        .Where(s => !(bool)s!["warmUp"]!).SelectMany(s => s!["late"]!["frames"]!.AsArray())
        .Where(f => (double)f!["ms"]! >= 38).Select(f => (string)f!["cause"]!);

    [AvaloniaFact]
    public async Task AStrokeThatCommitsNothingIsCaught()
    {
        var r = await Run(["fast"], null, "commitNothing");
        Assert.False(Bench.Bench.Passed(r));
        Assert.Contains("added 0 history steps", Failures(r));
    }

    [AvaloniaFact]
    public async Task AStrokeThatCommitsTwiceIsCaught()
    {
        var r = await Run(["fast"], null, "commitTwice");
        Assert.False(Bench.Bench.Passed(r));
        Assert.Contains("added 2 history steps", Failures(r));
    }

    [AvaloniaFact]
    public async Task AStallInsideTheAppsWorkIsPutOnTheApp()
    {
        var r = await Run(["fast"], null, "stallApp");
        Assert.False(Bench.Bench.Passed(r));
        Assert.Contains("late frame", Failures(r));
        var causes = Causes(r).ToList();
        Assert.NotEmpty(causes);
        Assert.All(causes, c => Assert.Equal("the app", c));
    }

    [AvaloniaFact]
    public async Task AStallOutsideTheAppsWorkIsPutBelowIt()
    {
        var r = await Run(["fast"], null, "stallOutside");
        Assert.False(Bench.Bench.Passed(r));
        Assert.Contains("late frame", Failures(r));
        var causes = Causes(r).ToList();
        Assert.NotEmpty(causes);
        Assert.All(causes, c => Assert.Equal("below the app", c));
    }

    [AvaloniaFact]
    public async Task LosingFocusMidStrokeIsNotATimingResult()
    {
        var r = await Run(["fast"], "focusLoss");
        Assert.False(Bench.Bench.Passed(r));
        Assert.Contains("lost focus: not a timing result", Failures(r));
    }

    /// <summary>
    /// Every workload, one trial, written to the file PEN_BENCH_OUT names. Off unless that is set:
    /// it takes a few minutes. Headless: the result checks the runner, and is not a hardware result.
    /// </summary>
    [AvaloniaFact]
    public async Task EveryWorkloadWhenAsked()
    {
        var path = Environment.GetEnvironmentVariable("PEN_BENCH_OUT");
        if (string.IsNullOrEmpty(path)) return;
        var only = Environment.GetEnvironmentVariable("PEN_BENCH_WORKLOADS");
        var r = await Bench.Bench.RunAsync(new BenchOptions
        {
            Open = () => OpenDemo(), Workloads = string.IsNullOrEmpty(only) ? null : only.Split(','), Stage = "2B", App = "PenShell.Demo",
            Tick = () => AvaloniaHeadlessPlatform.ForceRenderTimerTick(), Log = Console.WriteLine,
        });
        Bench.Bench.Write(r, path);
        Assert.All(r["workloads"]!.AsArray(), w => Assert.All(w!["trials"]!.AsArray(), t => Assert.True((bool)t!["revisionReported"]!)));
    }
}
