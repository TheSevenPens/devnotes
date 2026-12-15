// The benchmark runner for the Avalonia shell: plays the fixed workloads of the shell spec's
// benchmark.json into an app behind the shell, measures them the same way every time, and
// returns one result (pen-bench-result/1). painting-app-ui/shell-spec/benchmark.md has the
// rules; this is the same runner as the web shell's bench.mjs and src/bench.js, in C#.
//
// It goes through the contract only: the snapshot (brushes, settings, revision), SetValue and
// Run for the view and the brush, the shell's FrameWork log, and the replay into the window.
using System.Diagnostics;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Text.Json.Nodes;
using Avalonia;
using Avalonia.Controls;
using Avalonia.Threading;

namespace PenShell.Bench;

/// <summary>A window, shown, with an app behind the shell: what the benchmark plays into.</summary>
public sealed record BenchTarget(TopLevel Window, ShellView Shell);

public sealed class BenchOptions
{
    /// <summary>Makes a fresh window for each workload (shown, laid out), with the app behind the shell.</summary>
    public required Func<BenchTarget> Open { get; init; }
    /// <summary>Closes a window the benchmark is done with. Default: Window.Close.</summary>
    public Action<BenchTarget>? Close { get; init; }
    /// <summary>Workload ids, in order. Default: all of benchmark.json's.</summary>
    public IReadOnlyList<string>? Workloads { get; init; }
    /// <summary>1 at the end of a stage; 5 for the speed gate.</summary>
    public int Trials { get; init; } = 1;
    public string Stage { get; init; } = "2B";
    /// <summary>What is being benchmarked, for the result file (a project or executable name).</summary>
    public string App { get; init; } = "";
    /// <summary>
    /// Headless only: Avalonia's headless platform draws a frame only when told to. Pass
    /// () => AvaloniaHeadlessPlatform.ForceRenderTimerTick(), and the runner calls it TickHz times
    /// a second from a thread of its own, as a real render timer ticks. Leave it null in a real window.
    /// </summary>
    public Action? Tick { get; init; }
    public double TickHz { get; init; } = 60;
    /// <summary>A fault in the replay, for the runner's own test: "focusLoss" loses focus half-way through the first timed stroke.</summary>
    public string? Fault { get; init; }
    /// <summary>The folder with benchmark.json and strokes/. Default: the copies built into this library.</summary>
    public string? SpecDir { get; init; }
    public Action<string>? Log { get; init; } = Console.WriteLine;
}

public static class Bench
{
    public const string Version = "1.0.0";
    static double Now => Replay.Now;

    // ---- the spec's files ----
    static JsonNode Read(string? dir, string name)
    {
        if (dir != null) return JsonNode.Parse(File.ReadAllText(Path.Combine(dir, name)))!;
        using var s = typeof(Bench).Assembly.GetManifestResourceStream(name) ?? throw new FileNotFoundException(name + " is not built into PenShell.Bench");
        return JsonNode.Parse(s)!;
    }
    public static JsonNode Spec(string? dir = null) => Read(dir, "benchmark.json");

    // ---- numbers ----
    static double? Quantile(IReadOnlyList<double> xs, double q) { if (xs.Count == 0) return null; var s = xs.OrderBy(x => x).ToList(); return s[Math.Min(s.Count - 1, (int)Math.Floor(q * s.Count))]; }
    static double? R2(double? v) => v is double d ? Math.Round(d * 100) / 100 : null;

    // ---- the raw record of one workload: what happened, nothing judged ----
    internal sealed class RawStroke { public double? DownAt, UpAt; public int Sent; public bool Cancelled; public long? RevBefore, RevAtUp, RevAfter; }
    internal sealed class RawHover { public double Start, End; public long? RevBefore, RevAfter; }
    internal sealed class RawSegment
    {
        public string Label = ""; public bool WarmUp; public string? Brush; public double? Size; public int? FirstIntervals;
        public double T0, T1; public List<RawStroke> Strokes = []; public List<RawHover> Hovers = [];
    }
    internal sealed class Raw
    {
        public List<double> Frames = []; public List<(double at, double ms)>? Work; public List<(double t, string e)> Events = [];
        public List<RawSegment> Segments = []; public bool RevisionReported; public long HeapBefore, HeapAfter;
    }

    /// <summary>Judge one workload's raw record: the definitions and limits of benchmark.md.</summary>
    internal static JsonObject Judge(Raw raw, JsonNode spec, double refreshMs)
    {
        var L = spec["limits"]!; double late = (double)L["lateFrameFactor"]! * refreshMs, penUpLimit = (double)L["penUpMs"]!;
        bool reported = raw.Work is { Count: > 0 }, secondRule = (bool?)L["secondMeanWorkUnderOneFrame"] ?? true;
        // Each work entry is (when it was reported, ms): it started ms before. A frame's work is the
        // work that started inside it.
        var started = reported ? raw.Work!.Select(w => (at: w.at - w.ms, w.ms)).ToList() : [];
        var segs = new JsonArray(); var allFailures = new JsonArray(); bool allPassed = true;
        foreach (var seg in raw.Segments)
        {
            var f = raw.Frames.Where(t => t >= seg.T0 && t <= seg.T1).ToList();
            var iv = f.Skip(1).Select((t, i) => (at: t, ms: t - f[i], work: reported ? started.Where(w => w.at >= f[i] && w.at < t).Sum(w => w.ms) : (double?)null)).ToList();
            var lates = iv.Where(x => x.ms > late).Select(x => new JsonObject
            {
                ["at"] = R2(x.at - seg.T0), ["ms"] = R2(x.ms), ["appWorkMs"] = R2(x.work),
                ["cause"] = x.work is not double w ? "unknown: the app reports no work" : w > refreshMs ? "the app" : "below the app",
            }).ToList();
            var work = started.Where(w => w.at >= seg.T0 && w.at <= seg.T1).ToList();
            var perSecond = new SortedDictionary<int, List<double>>();
            foreach (var w in work) { int k = (int)Math.Floor((w.at - seg.T0) / 1000); (perSecond.TryGetValue(k, out var l) ? l : perSecond[k] = []).Add(w.ms); }
            List<double>? secondMeans = null;
            if (reported) { int n = perSecond.Count == 0 ? 0 : perSecond.Keys.Max() + 1; secondMeans = Enumerable.Range(0, n).Select(k => perSecond.TryGetValue(k, out var a) ? R2(a.Average())!.Value : 0).ToList(); }

            var strokes = new JsonArray(); var strokeProblems = new List<(int, string)>();
            for (int i = 0; i < seg.Strokes.Count; i++)
            {
                var s = seg.Strokes[i]; double down = s.DownAt ?? s.UpAt ?? 0, up = s.UpAt ?? down;
                bool lostFocus = raw.Events.Any(e => e.t >= down - 1 && e.t <= up + 50 && e.e is "blur" or "hidden");
                bool cancelEvent = raw.Events.Any(e => e.e == "pointercancel" && e.t >= down - 1 && e.t <= up + 50);
                var first = s.UpAt is double u ? started.Cast<(double at, double ms)?>().FirstOrDefault(w => w!.Value.at >= u) : null;
                double? fUp = s.UpAt is double u2 ? f.Cast<double?>().FirstOrDefault(t => t >= u2) : null;
                double? fBefore = s.UpAt is double u3 ? f.Cast<double?>().LastOrDefault(t => t < u3) : null;
                double? penUp = first is { } fw ? fw.ms : fUp is double a && fBefore is double b ? a - b : null;
                bool active = !s.Cancelled && !cancelEvent;
                bool? endedOnPenUp = raw.RevisionReported ? s.RevAtUp == s.RevBefore : null;
                long? step = raw.RevisionReported && s.RevAfter is long ra && s.RevBefore is long rb ? ra - rb : null;
                var problems = new List<string>();
                if (lostFocus) problems.Add("the window lost focus: not a timing result");
                if (!active) problems.Add("the stroke was cancelled");
                if (step is not long st) problems.Add("the app reports no revision: the commit is not proved");
                else
                {
                    if (endedOnPenUp == false) problems.Add("a history step was added before the pen lifted");
                    if (st != 1) problems.Add($"the stroke added {st} history steps, not 1");
                }
                if (penUp is double pu && pu > penUpLimit) problems.Add($"pen-up took {R2(pu)} ms (limit {penUpLimit})");
                foreach (var p in problems) strokeProblems.Add((i, p));
                strokes.Add(new JsonObject
                {
                    ["stroke"] = i, ["readingsSent"] = s.Sent, ["penUpMs"] = R2(penUp), ["penUpSource"] = first != null ? "app work" : "frame interval",
                    ["proof"] = new JsonObject { ["active"] = active, ["endedOnPenUp"] = endedOnPenUp, ["revisionStep"] = step, ["keptFocus"] = !lostFocus },
                    ["problems"] = new JsonArray(problems.Select(p => (JsonNode)p).ToArray()),
                });
            }
            var hovers = seg.Hovers.Select(h => new JsonObject { ["seconds"] = R2((h.End - h.Start) / 1000), ["revisionStep"] = h.RevAfter - h.RevBefore }).ToList();
            var failures = new List<string>();
            if (!seg.WarmUp)
            {
                if (lates.Count > 0) failures.Add($"{lates.Count} late frame{(lates.Count > 1 ? "s" : "")} (longest {lates.Max(x => (double)x["ms"]!)} ms)");
                if (secondMeans != null && secondRule) { int bad = secondMeans.Count(m => m > refreshMs); if (bad > 0) failures.Add($"{bad} second{(bad > 1 ? "s" : "")} with mean app work over one frame"); }
                foreach (var (i, p) in strokeProblems) failures.Add($"stroke {i}: {p}");
                foreach (var h in seg.Hovers) if (h.RevAfter - h.RevBefore is long hs && hs != 0) failures.Add($"hovering added {hs} history steps");
            }
            var ms = iv.Select(x => x.ms).ToList(); var wk = iv.Where(x => x.work != null).Select(x => x.work!.Value).ToList();
            var o = new JsonObject
            {
                ["label"] = seg.Label, ["warmUp"] = seg.WarmUp, ["brush"] = seg.Brush, ["size"] = seg.Size, ["seconds"] = R2((seg.T1 - seg.T0) / 1000), ["frames"] = f.Count,
                ["intervals"] = new JsonObject { ["median"] = R2(Quantile(ms, 0.5)), ["p95"] = R2(Quantile(ms, 0.95)), ["p99"] = ms.Count >= 600 ? R2(Quantile(ms, 0.99)) : null, ["max"] = R2(ms.Count > 0 ? ms.Max() : 0) },
            };
            if (seg.FirstIntervals is int fi) o["firstIntervals"] = new JsonArray(ms.Take(fi).Select(x => (JsonNode)R2(x)!.Value).ToArray());
            o["late"] = new JsonObject { ["count"] = lates.Count, ["frames"] = new JsonArray(lates.ToArray<JsonNode>()) };
            o["appWork"] = reported
                ? new JsonObject { ["reported"] = true, ["median"] = R2(Quantile(wk, 0.5)), ["p95"] = R2(Quantile(wk, 0.95)), ["max"] = R2(wk.Count > 0 ? wk.Max() : 0), ["secondMeans"] = new JsonArray(secondMeans!.Select(x => (JsonNode)x).ToArray()) }
                : new JsonObject { ["reported"] = false };
            o["strokes"] = strokes; o["hovers"] = new JsonArray(hovers.ToArray<JsonNode>());
            o["passed"] = failures.Count == 0; o["failures"] = new JsonArray(failures.Select(x => (JsonNode)x).ToArray());
            segs.Add(o);
            if (!seg.WarmUp) { if (failures.Count > 0) allPassed = false; foreach (var x in failures) allFailures.Add($"{seg.Label}: {x}"); }
        }
        return new JsonObject { ["segments"] = segs, ["passed"] = allPassed, ["failures"] = allFailures };
    }

    // ---- one workload, on one window: the same steps as the web's src/bench.js ----
    sealed class Recorder
    {
        readonly BenchTarget t; readonly JsonNode spec; readonly Replay replay; readonly Action<string>? log;
        public readonly List<double> Frames = []; public readonly List<(double, string)> Events = [];
        readonly List<TaskCompletionSource> waiters = []; bool recording, alive = true;
        IShellApp App => t.Shell.App;

        public Recorder(BenchTarget t, JsonNode spec, Action<string>? log)
        {
            this.t = t; this.spec = spec; this.log = log;
            replay = new Replay(t.Window, (int)spec["replay"]!["pointerId"]!);
            replay.FocusLost = () => Events.Add((Now, "blur"));
            if (t.Window is WindowBase w) w.Deactivated += (_, _) => Events.Add((Now, "blur"));
            t.Window.RequestAnimationFrame(OnFrame);
        }
        // The platform's frame callback, every frame. Its time is when it ran, on the Stopwatch
        // clock the app's work is reported on, so the two can be compared.
        void OnFrame(TimeSpan _)
        {
            if (!alive) return;
            double now = Now; if (recording) Frames.Add(now);
            var ws = waiters.ToList(); waiters.Clear(); foreach (var w in ws) w.TrySetResult();
            t.Window.RequestAnimationFrame(OnFrame);
        }
        public void Stop() { alive = false; foreach (var w in waiters) w.TrySetResult(); }
        public Task NextFrame() { var w = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously); waiters.Add(w); return w.Task; }
        async Task FramesN(int n) { for (int i = 0; i < n; i++) await NextFrame(); }
        long? Revision() => App.Snapshot().Revision;

        /// <summary>The display's frame period, read from 90 idle frames (median), not assumed.</summary>
        public async Task<double> Refresh(int n = 90)
        {
            var ts = new List<double>(); for (int i = 0; i < n; i++) { await NextFrame(); ts.Add(Now); }
            var d = ts.Skip(1).Select((v, i) => v - ts[i]).OrderBy(x => x).ToList();
            return d[d.Count / 2];
        }

        Rect HostRect() { var p = t.Shell.HostPanel.TranslatePoint(new Point(0, 0), t.Window) ?? default; return new Rect(p, t.Shell.HostPanel.Bounds.Size); }
        double? SizeMax() => App.Snapshot().Settings?.FirstOrDefault(d => d.Path == "brush.size")?.Max;
        async Task SetView(JsonNode zoom)
        {
            if (zoom.GetValueKind() == JsonValueKind.String && (string)zoom! == "fit") t.Shell.Run("view.fit"); else App.SetValue("view.zoom", (double)zoom, Phase.End);
            await FramesN(3);
        }
        async Task SetBrush(string? id, string size)
        {
            if (id != null) App.SetValue("brush.current", id, Phase.End);
            if (size == "max" && SizeMax() is double m) App.SetValue("brush.size", m, Phase.End);
            await FramesN(2);
        }
        // After the lift: wait for the revision to move, then six more frames, to catch a second step.
        async Task<long?> Committed(long? before)
        {
            double t0 = Now, wait = (double)spec["limits"]!["commitWaitMs"]!;
            while (Now - t0 < wait && Revision() == before) await NextFrame();
            await FramesN(6);
            return Revision();
        }
        async Task<RawStroke> Stroke(IReadOnlyList<Sample> samples, Func<Sample, Point> place, double? cancelAt = null, double stopAfterMs = double.PositiveInfinity)
        {
            await replay.Hover(samples[0], place, (double)spec["replay"]!["hoverBeforeMs"]!);
            long? before = Revision(), atUp = null;
            var r = await replay.Stroke(samples, place, cancelAt: cancelAt, stopAfterMs: stopAfterMs, beforeUp: () => atUp = Revision());
            long? after;
            if (r.Cancelled) { atUp = Revision(); Events.Add((r.UpAt ?? Now, "pointercancel")); await FramesN(6); after = Revision(); } else after = await Committed(before);
            await Task.Delay(TimeSpan.FromMilliseconds((double)spec["replay"]!["gapMs"]!));
            return new RawStroke { DownAt = r.DownAt, UpAt = r.UpAt, Sent = r.Sent, Cancelled = r.Cancelled, RevBefore = before, RevAtUp = atUp, RevAfter = after };
        }
        async Task<RawHover> HoverPath(IReadOnlyList<Sample> samples, Func<Sample, Point> place, double ms)
        {
            long? before = Revision(); double t0 = Now;
            while (Now - t0 < ms) await replay.Stroke(samples, place, contact: false, stopAfterMs: ms - (Now - t0));
            return new RawHover { Start = t0, End = Now, RevBefore = before, RevAfter = Revision() };
        }

        public async Task<Raw> Run(JsonNode w, string? fault, string? specDir)
        {
            var recs = spec["recordings"]!;
            var strokes = Recordings.StrokesOf(Read(specDir, "strokes/" + (string)recs[(string)w["recording"]!]!["file"]!), w["strokes"]!.AsArray().Select(x => (int)x!).ToList());
            var fast = Recordings.StrokesOf(Read(specDir, "strokes/" + (string)recs["fast"]!["file"]!), [0]);
            Frames.Clear(); Events.Clear(); recording = true;
            double t0 = Now; long heapBefore = GC.GetTotalMemory(false); var segs = new List<RawSegment>();
            string? faultLeft = fault;
            double? Cancel() { var c = faultLeft == "focusLoss" ? 0.5 : (double?)null; faultLeft = null; return c; }
            string size = (string?)w["size"] ?? "default"; int repeat = (int?)w["repeat"] ?? 1;
            try
            {
                await SetView(w["zoom"]!); await SetBrush(null, size);
                // One untimed stroke first: memory touched for the first time is slow once (Performance, PF2).
                { double s0 = Now; var st = await Stroke(fast[0], Recordings.PlaceIn(HostRect(), fast)); segs.Add(new RawSegment { Label = "warm-up", WarmUp = true, T0 = s0, T1 = Now, Strokes = [st] }); }
                var brushes = App.Snapshot().Brushes ?? [];
                string brush = (string)w["brush"]!;
                if (brush == "each")
                {
                    foreach (var b in brushes)
                    {
                        await SetBrush(b.Id, size);
                        double s0 = Now; var place = Recordings.PlaceIn(HostRect(), strokes); var sts = new List<RawStroke>();
                        for (int k = 0; k < repeat; k++) foreach (var s in strokes) sts.Add(await Stroke(s, place, Cancel()));
                        segs.Add(new RawSegment { Label = size == "max" ? $"{b.Name} at its largest" : b.Name, Brush = b.Id, Size = App.Snapshot().Settings?.FirstOrDefault(d => d.Path == "brush.size")?.Value, T0 = s0, T1 = Now, Strokes = sts });
                    }
                }
                else if (brush == "switch")
                {
                    // With one brush only, the switch is to the same brush: the app still handles it.
                    var cur = App.Snapshot().CurrentBrushId;
                    var other = brushes.FirstOrDefault(b => b.Id != cur && !b.Erases) ?? brushes.FirstOrDefault(b => b.Id != cur) ?? brushes.FirstOrDefault(b => b.Id == cur) ?? new BrushInfo(cur ?? "", cur ?? "", "", false);
                    var place = Recordings.PlaceIn(HostRect(), strokes); int? fi = (int?)w["firstIntervals"];
                    App.SetValue("brush.current", other.Id, Phase.End);   // the switch: no frames waited on purpose
                    double s0 = Now; var st = await Stroke(strokes[0], place, Cancel());
                    segs.Add(new RawSegment { Label = $"first stroke after switching to {other.Name}", Brush = other.Id, FirstIntervals = fi, T0 = s0, T1 = Now, Strokes = [st] });
                    App.SetValue("brush.current", cur, Phase.End);
                    double s1 = Now; var st2 = await Stroke(strokes[0], place, Cancel());
                    segs.Add(new RawSegment { Label = "and after switching back", Brush = cur, FirstIntervals = fi, T0 = s1, T1 = Now, Strokes = [st2] });
                }
                else if (w["sustained"] is JsonNode su)
                {
                    double draw = (double)su["drawSeconds"]!, hover = (double)su["hoverSeconds"]!; int cycles = (int)su["cycles"]!;
                    var place = Recordings.PlaceIn(HostRect(), strokes); double s0 = Now; var sts = new List<RawStroke>(); var hovers = new List<RawHover>();
                    for (int c = 0; c < cycles; c++)
                    {
                        double d0 = Now;
                        while (Now - d0 < draw * 1000 - 200) sts.Add(await Stroke(strokes[0], place, Cancel(), draw * 1000 - (Now - d0)));
                        hovers.Add(await HoverPath(strokes[0], place, hover * 1000));
                    }
                    segs.Add(new RawSegment { Label = $"{cycles} × ({draw} s drawing, {hover} s hovering)", T0 = s0, T1 = Now, Strokes = sts, Hovers = hovers });
                }
                else
                {
                    var place = Recordings.PlaceIn(HostRect(), strokes); double s0 = Now; var sts = new List<RawStroke>();
                    for (int k = 0; k < repeat; k++) foreach (var s in strokes) sts.Add(await Stroke(s, place, Cancel()));
                    segs.Add(new RawSegment { Label = (string)w["label"]!, T0 = s0, T1 = Now, Strokes = sts });
                }
            }
            finally { recording = false; }
            return new Raw
            {
                Frames = [.. Frames], Work = t.Shell.WorkSince(t0).ToList() is { Count: > 0 } wl ? wl : null, Events = [.. Events], Segments = segs,
                RevisionReported = Revision() != null, HeapBefore = heapBefore, HeapAfter = GC.GetTotalMemory(false),
            };
        }
    }

    // ---- the setup, written with every result ----
    static JsonObject SetupOf(BenchTarget t, double refreshMs, bool headless)
    {
        string backend = "not reported";
        try
        {
            // Avalonia keeps its graphics service in its locator; its type names the backend (WGL, ANGLE, ...).
            var loc = typeof(AvaloniaLocator).GetProperty("Current", BindingFlags.Static | BindingFlags.Public | BindingFlags.NonPublic)?.GetValue(null);
            var gfx = loc?.GetType().GetMethod("GetService", [typeof(Type)])?.Invoke(loc, [typeof(Avalonia.Platform.IPlatformGraphics)]);
            backend = gfx == null ? (headless ? "Skia, software (headless platform)" : "software: no GPU graphics in use") : gfx.GetType().Name;
        }
        catch { }
        var entry = Assembly.GetEntryAssembly();
        bool debug = entry?.GetCustomAttribute<DebuggableAttribute>()?.IsJITOptimizerDisabled == true;
        return new JsonObject
        {
            ["os"] = new JsonObject { ["name"] = RuntimeInformation.OSDescription, ["version"] = Environment.OSVersion.VersionString, ["platform"] = RuntimeInformation.OSArchitecture.ToString() },
            ["framework"] = new JsonObject { ["name"] = "Avalonia", ["version"] = typeof(TopLevel).Assembly.GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion?.Split('+')[0], ["dotnet"] = RuntimeInformation.FrameworkDescription, ["headless"] = headless },
            ["graphics"] = new JsonObject { ["backend"] = backend, ["vendor"] = "not reported", ["driver"] = "not reported" },
            ["gpuKind"] = headless ? "software (headless platform, no GPU: these are not hardware results)"
                : backend.StartsWith("software") ? "software (no GPU: these are not hardware results)"
                : "not reported: the runner cannot tell integrated from dedicated",
            ["refresh"] = new JsonObject { ["hz"] = R2(1000 / refreshMs), ["periodMs"] = R2(refreshMs), ["source"] = headless ? "the runner's own frame tick (headless): not a display" : "measured: median of 90 idle frames" },
            ["displayScale"] = t.Window.RenderScaling,
            ["window"] = new JsonObject { ["width"] = t.Window.ClientSize.Width, ["height"] = t.Window.ClientSize.Height },
            ["power"] = "not reported",
            ["buildType"] = debug ? "Debug" : "Release",
            ["inputPath"] = "replay into the canvas host: Avalonia pen pointer events raised on the element under the point, not through Windows, the pen driver, WinPenKit or Avalonia's input manager",
            ["presentation"] = "not seen: the frame callback shows when Avalonia started a frame, not when it reached the screen",
        };
    }

    /// <summary>Run the workloads; returns the result (pen-bench-result/1). Call it on the UI thread.</summary>
    public static async Task<JsonObject> RunAsync(BenchOptions o)
    {
        var spec = Spec(o.SpecDir);
        var ids = o.Workloads ?? spec["workloads"]!.AsArray().Select(w => (string)w!["id"]!).ToList();
        // Headless: tick the render timer from a thread of its own, at a steady rate, as a real
        // render timer does. A timer on the UI thread ticks unevenly, and its jitter would show as
        // late frames that are the runner's, not the app's.
        var stopTick = new CancellationTokenSource();
        if (o.Tick is Action tick)
            new Thread(() =>
            {
                var clock = Stopwatch.StartNew(); double period = 1000 / o.TickHz, next = period;
                while (!stopTick.IsCancellationRequested)
                {
                    double wait = next - clock.Elapsed.TotalMilliseconds;
                    if (wait > 2) Thread.Sleep((int)(wait - 1.5));
                    while (clock.Elapsed.TotalMilliseconds < next) Thread.SpinWait(50);
                    next += period;
                    try { tick(); } catch { }
                }
            }) { IsBackground = true, Name = "PenShell.Bench tick" }.Start();
        var result = new JsonObject
        {
            ["schema"] = "pen-bench-result/1", ["tool"] = new JsonObject { ["name"] = "PenShell.Bench (Avalonia)", ["version"] = Version },
            ["benchmarkVersion"] = (string)spec["version"]!, ["recordingsVersion"] = (string)spec["recordingsVersion"]!,
            ["startedAt"] = DateTime.UtcNow.ToString("o"), ["app"] = new JsonObject { ["project"] = o.App, ["stage"] = o.Stage, ["fault"] = o.Fault },
            ["trialsAsked"] = o.Trials, ["setup"] = null, ["workloads"] = new JsonArray(), ["passed"] = true,
        };
        try
        {
            foreach (var id in ids)
            {
                var w = spec["workloads"]!.AsArray().FirstOrDefault(x => (string)x!["id"]! == id) ?? throw new ArgumentException("no workload " + id);
                var trials = new JsonArray(); bool passed = true;
                // A fresh window for each workload: no history or memory carried over from the last.
                var t = o.Open();
                bool headless = t.Window.PlatformImpl?.GetType().FullName?.Contains("Headless") == true;
                var rec = new Recorder(t, spec, o.Log);
                try
                {
                    double refreshMs = await rec.Refresh();
                    result["setup"] ??= SetupOf(t, refreshMs, headless);
                    for (int n = 1; n <= o.Trials; n++)
                    {
                        var raw = await rec.Run(w, n == 1 ? o.Fault : null, o.SpecDir);
                        var j = Judge(raw, spec, refreshMs);
                        var trial = new JsonObject
                        {
                            ["trial"] = n, ["revisionReported"] = raw.RevisionReported, ["appWorkReported"] = raw.Work is { Count: > 0 },
                            ["heap"] = new JsonObject { ["beforeMB"] = R2(raw.HeapBefore / 1048576.0), ["afterMB"] = R2(raw.HeapAfter / 1048576.0), ["what"] = ".NET managed heap only" },
                        };
                        foreach (var kv in j.ToList()) { j.Remove(kv.Key); trial[kv.Key] = kv.Value; }
                        trials.Add(trial);
                        if (!(bool)trial["passed"]!) passed = false;
                        if (o.Log != null)
                        {
                            var judged = trial["segments"]!.AsArray().Where(s => !(bool)s!["warmUp"]!).ToList();
                            int late = judged.Sum(s => (int)s!["late"]!["count"]!);
                            double p95 = judged.Max(s => (double?)s!["intervals"]!["p95"] ?? 0);
                            var wk = judged.Select(s => (double?)s!["appWork"]!["p95"]).Where(v => v != null).ToList();
                            var up = judged.SelectMany(s => s!["strokes"]!.AsArray().Select(x => (double?)x!["penUpMs"])).Where(v => v != null).ToList();
                            o.Log($"{((bool)trial["passed"]! ? "PASS" : "FAIL")}  {id,-11} trial {n}/{o.Trials}  interval p95 {R2(p95)} ms, late {late}, app work p95 {(wk.Count > 0 ? R2(wk.Max()) + " ms" : "not reported")}, pen-up max {(up.Count > 0 ? R2(up.Max()) + " ms" : "-")}");
                            foreach (var f in trial["failures"]!.AsArray().Take(6)) o.Log("        " + (string)f!);
                        }
                    }
                }
                finally { rec.Stop(); (o.Close ?? (x => (x.Window as Window)?.Close()))(t); }
                ((JsonArray)result["workloads"]!).Add(new JsonObject { ["id"] = id, ["label"] = (string)w["label"]!, ["recording"] = spec["recordings"]![(string)w["recording"]!]!.DeepClone(), ["trials"] = trials, ["passed"] = passed });
                if (!passed) result["passed"] = false;
            }
        }
        finally { stopTick.Cancel(); }
        result["endedAt"] = DateTime.UtcNow.ToString("o");
        return result;
    }

    public static bool Passed(JsonObject result) => (bool?)result["passed"] == true;

    public static void Write(JsonObject result, string path)
    {
        if (Path.GetDirectoryName(Path.GetFullPath(path)) is string d) Directory.CreateDirectory(d);
        File.WriteAllText(path, result.ToJsonString(new JsonSerializerOptions { WriteIndented = true, Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping }));
    }
}
