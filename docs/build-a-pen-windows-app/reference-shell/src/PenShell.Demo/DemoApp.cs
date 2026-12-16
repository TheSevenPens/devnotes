// A minimal app behind the shell. It keeps the contract so the shell can be tried and checked
// with something real behind it: three layers in plain arrays, round dabs, a simple view and a
// short undo list. It shows the seam; it is NOT an example of how to build the painting app (for
// that, read the guide: build-a-pen-windows-app). It follows the web shell's demo-app.js.
using System.Runtime.InteropServices;
using Avalonia;
using Avalonia.Controls;
using Avalonia.Input;
using Avalonia.Media;
using Avalonia.Media.Imaging;
using Avalonia.Platform;
using PenShell;

namespace PenShell.Demo;

public sealed class DemoApp : IShellApp
{
    public const int W = 1000, H = 750;
    static readonly double[] Ladder = [0.125, 0.167, 0.25, 0.333, 0.5, 0.667, 1, 1.5, 2, 3, 4, 6, 8];

    public sealed class Layer
    {
        public required string Id; public required string Name;
        public bool Visible = true, Locked, AlphaLocked; public double Opacity = 1; public int Changed;
        public string Blend = "Normal";   // kept and shown, not drawn: the demo composites every layer as Normal
        public byte[] Px = new byte[W * H * 4];   // premultiplied BGRA
        public WriteableBitmap? Bitmap; public bool Dirty = true;
    }
    sealed class Brush(string id, string name, string icon, bool erases, Dictionary<string, double> settings)
    {
        public string Id = id, Name = name, Icon = icon; public bool Erases = erases; public Dictionary<string, double> S = settings;
    }
    static readonly Dictionary<string, (string label, double min, double max, string unit, string kind)> Setting = new()
    {
        ["size"] = ("Size", 1, 300, "px", "slider"), ["opacity"] = ("Opacity", 0, 100, "%", "slider"), ["hardness"] = ("Hardness", 0, 100, "%", "slider"),
        ["flow"] = ("Flow", 1, 100, "%", "slider"), ["grain"] = ("Grain", 0, 100, "%", "slider"), ["spray"] = ("Spray still", 0, 1, "", "check"),
        ["spacing"] = ("Spacing", 1, 100, "%", "slider"), ["position"] = ("Position", 0, 100, "", "modeAmount"), ["pressure"] = ("Pressure", 0, 100, "", "modeAmount"),
    };
    // The brush settings flyout's categories, as the Mac run grouped them (by task).
    static readonly Dictionary<string, string> Group = new()
    {
        ["size"] = "Basics", ["opacity"] = "Basics", ["hardness"] = "Basics", ["flow"] = "Basics", ["spray"] = "Basics",
        ["spacing"] = "Stroke", ["grain"] = "Tip & texture", ["position"] = "Smoothing", ["pressure"] = "Smoothing",
    };
    // Dynamics: which settings a sensor can drive, and the sensors. The demo keeps them and draws nothing with them.
    static readonly IReadOnlyList<ChoiceOption> Sensors = [new("off", "Dynamics off"), new("pressure", "Pressure"), new("tiltAmount", "Tilt amount"), new("tiltDirection", "Tilt direction"), new("twist", "Twist"), new("speed", "Speed"), new("random", "Random")];
    static readonly IReadOnlyList<ChoiceOption> PositionModes = [new("off", "Off"), new("basic", "Basic"), new("pulled", "Pull")];
    static readonly IReadOnlyList<ChoiceOption> PressureModes = [new("off", "Off"), new("basic", "Basic")];
    public static readonly IReadOnlyList<string?> BlendList = ["Normal", null, "Multiply", "Darken", "Color burn", null, "Screen", "Lighten", "Color dodge", "Add", null, "Overlay", "Soft light", "Hard light", null, "Difference", "Exclusion", null, "Hue", "Saturation", "Color", "Luminosity"];
    sealed class Dyn { public string Sensor = "off"; public double Low, High = 1, Bend; }
    readonly Dictionary<(string brush, string setting), Dyn> dyns = [];
    readonly Dictionary<(string brush, string setting), string> modes = [];
    Dyn DynOf(string brush, string key) => dyns.TryGetValue((brush, key), out var d) ? d : dyns[(brush, key)] = new Dyn { Sensor = key == "size" ? "pressure" : "off" };
    /// <summary>The blend being previewed from the blend menu, and the one to put back. For the tests.</summary>
    public string? BlendPreview { get; private set; }

    IShell shell = null!; ICanvasHost host = null!;
    DemoCanvas view = null!;
    int nextId = 1;
    public List<Layer> Layers { get; private set; } = [];
    public string Current { get; private set; } = "";
    (string color, bool visible) paper = ("#ffffff", true);
    string tool = "brush", brush = "round", lastPaintBrush = "round", paintOrErase = "paint";
    readonly List<Brush> brushes =
    [
        new("round", "Round", "round", false, new() { ["size"] = 16, ["opacity"] = 100, ["hardness"] = 100, ["spacing"] = 10, ["position"] = 20, ["pressure"] = 0 }),
        new("airbrush", "Airbrush", "airbrush", false, new() { ["size"] = 60, ["opacity"] = 100, ["flow"] = 20, ["spray"] = 0 }),
        new("pencil", "Pencil", "pencil", false, new() { ["size"] = 4, ["opacity"] = 100, ["grain"] = 50 }),
        new("eraser", "Eraser", "eraser", true, new() { ["size"] = 30, ["opacity"] = 100, ["hardness"] = 100, ["spacing"] = 10, ["position"] = 20, ["pressure"] = 0 }),
    ];
    Dictionary<string, List<string>> promoted = new() { ["round"] = ["size", "opacity"], ["airbrush"] = ["size", "opacity", "spray"], ["pencil"] = ["size", "opacity"], ["eraser"] = ["size", "opacity"] };
    string fg = "#141a24", bg = "#ffffff";
    string?[] favorites = new string?[8];
    public double Zoom = 1, Angle, PanX, PanY; public bool MirrorX, MirrorY;
    readonly List<(Action undo, Action redo)> undo = [], redo = [];
    bool panning, eyedropperHeld;
    (DateTime at, string wasBrush, bool wasEraser, bool drew)? eraserKey;
    double opacityBefore;

    public DemoApp()
    {
        Layers = [NewLayer("Layer 3"), NewLayer("Layer 2"), NewLayer("Layer 1")];
        Current = Layers[1].Id;
    }
    Layer NewLayer(string name) => new() { Id = "L" + nextId++, Name = name };
    public Layer Cur => Layers.First(l => l.Id == Current);
    Brush B => brushes.First(b => b.Id == brush);
    void Tell(params string[] parts) => shell?.Changed(parts);
    // Revision counts every step ever added to the history and only goes up: undo and redo add
    // none. The benchmark reads it to prove a stroke added exactly one (the shell's contract).
    long revision;
    void Push(Action u, Action r) { revision++; undo.Add((u, r)); if (undo.Count > 30) undo.RemoveAt(0); redo.Clear(); Tell("commands", "layers", "documents"); }

    /// <summary>
    /// Faults put back on purpose, so the benchmark's own tests can show each check fails
    /// (benchmark.md, "Proving the runner can fail"): commitNothing, commitTwice, stallApp, stallOutside.
    /// </summary>
    public HashSet<string> BenchFaults { get; } = [];
    internal int frames;
    internal void ReportFrame(double ms) => shell?.FrameWork(ms);
    public int UndoDepth => undo.Count;

    // ---- the view ----
    public Matrix ViewMatrix()
    {
        double k = host.Size.Scale, w = view.Bounds.Width, h = view.Bounds.Height;
        return Matrix.CreateTranslation(-W / 2.0, -H / 2.0)
            * Matrix.CreateScale(Zoom / k * (MirrorX ? -1 : 1), Zoom / k * (MirrorY ? -1 : 1))
            * Matrix.CreateRotation(Angle * Math.PI / 180)
            * Matrix.CreateTranslation(w / 2 + PanX, h / 2 + PanY);
    }
    void Fit()
    {
        double k = host.Size.Scale;
        Zoom = Math.Min(view.Bounds.Width * k / W, view.Bounds.Height * k / H) * 0.95; Angle = 0; PanX = PanY = 0;
    }
    void ZoomTo(double z) { Zoom = Math.Clamp(z, 0.05, 8); view.InvalidateVisual(); Tell("view", "status"); }
    void Step(int dir)
    {
        double? next = dir > 0 ? Ladder.Cast<double?>().FirstOrDefault(l => l > Zoom * 1.001) : Ladder.Reverse().Cast<double?>().FirstOrDefault(l => l < Zoom / 1.001);
        ZoomTo(next ?? Zoom);
    }
    void SetAngle(double a) { Angle = ((Math.Round(a) % 360) + 540) % 360 - 180; view.InvalidateVisual(); Tell("view", "status"); }

    // ---- painting ----
    sealed class Stroke { public Layer? L; public byte[]? Before; public Point Last; public bool Pan, Pick; public Point PanFrom; }
    Stroke? stroke;

    void Dab(Layer l, double cx, double cy)
    {
        var b = B; double r = Math.Max(0.5, b.S["size"] / 2), a = b.S["opacity"] / 100 * (b.Id == "airbrush" ? b.S["flow"] / 100 : 1);
        bool erase = b.Erases || paintOrErase == "erase";
        var c = Hex.Parse(fg);
        int x0 = Math.Max(0, (int)(cx - r - 1)), x1 = Math.Min(W - 1, (int)(cx + r + 1)), y0 = Math.Max(0, (int)(cy - r - 1)), y1 = Math.Min(H - 1, (int)(cy + r + 1));
        var px = l.Px;
        for (int y = y0; y <= y1; y++)
            for (int x = x0; x <= x1; x++)
            {
                double d = Math.Sqrt((x + 0.5 - cx) * (x + 0.5 - cx) + (y + 0.5 - cy) * (y + 0.5 - cy));
                double cov = Math.Clamp(r + 0.5 - d, 0, 1) * a;   // a one-pixel soft edge
                if (cov <= 0) continue;
                int i = (y * W + x) * 4;
                if (erase) { for (int k = 0; k < 4; k++) px[i + k] = (byte)Math.Round(px[i + k] * (1 - cov)); continue; }
                if (l.AlphaLocked) cov *= px[i + 3] / 255.0;   // paint only where there is paint, keeping its alpha
                double sa = cov, ia = 1 - sa;
                px[i] = (byte)Math.Round(c.B * sa + px[i] * ia); px[i + 1] = (byte)Math.Round(c.G * sa + px[i + 1] * ia); px[i + 2] = (byte)Math.Round(c.R * sa + px[i + 2] * ia);
                if (!l.AlphaLocked) px[i + 3] = (byte)Math.Round(255 * sa + px[i + 3] * ia);
            }
        l.Dirty = true;
    }
    bool Refuse(Layer l)
    {
        if (!l.Visible) { shell.Notice($"{l.Name} is hidden", l.Id); return true; }
        if (l.Locked) { shell.Notice($"{l.Name} is locked", l.Id); return true; }
        return false;
    }
    void Pick(Point p)
    {
        int x = (int)Math.Floor(p.X), y = (int)Math.Floor(p.Y);
        if (x < 0 || y < 0 || x >= W || y >= H) return;
        var c = paper.visible ? Hex.Parse(paper.color) : Colors.White;
        double r = c.R, g = c.G, bl = c.B;
        foreach (var l in Enumerable.Reverse(Layers))
        {
            if (!l.Visible) continue;
            int i = (y * W + x) * 4; double a = l.Px[i + 3] / 255.0 * l.Opacity, o = l.Opacity;
            bl = l.Px[i] * o + bl * (1 - a); g = l.Px[i + 1] * o + g * (1 - a); r = l.Px[i + 2] * o + r * (1 - a);
        }
        fg = Hex.Of(Color.FromRgb((byte)Math.Round(r), (byte)Math.Round(g), (byte)Math.Round(bl))); Tell("color");
    }

    internal void PointerDown(PointerPressedEventArgs e)
    {
        if (!host.Owns(e) || e.Pointer.Type == PointerType.Touch) return;
        var pt = e.GetCurrentPoint(view);
        if (e.Pointer.Type == PointerType.Mouse && !pt.Properties.IsLeftButtonPressed) return;
        e.Pointer.Capture(view);
        var p = ToDoc(pt.Position);
        if (panning) { stroke = new Stroke { Pan = true, PanFrom = pt.Position }; return; }
        if (tool == "eyedropper" || eyedropperHeld) { Pick(p); stroke = new Stroke { Pick = true }; return; }
        var l = Cur; if (Refuse(l)) return;
        stroke = new Stroke { L = l, Before = (byte[])l.Px.Clone(), Last = p };
        if (eraserKey is { } k) eraserKey = k with { drew = true };
        Dab(l, p.X, p.Y); view.InvalidateVisual();
    }
    internal void PointerMove(PointerEventArgs e)
    {
        if (stroke == null) return;
        if (stroke.Pan) { var q = e.GetPosition(view); PanX += q.X - stroke.PanFrom.X; PanY += q.Y - stroke.PanFrom.Y; stroke.PanFrom = q; view.InvalidateVisual(); return; }
        foreach (var ev in e.GetIntermediatePoints(view))
        {
            var p = ToDoc(ev.Position);
            if (stroke.Pick) { Pick(p); continue; }
            double d = Point.Distance(p, stroke.Last), step = Math.Max(1, B.S["size"] * 0.1);
            for (double t = step; t <= d; t += step) Dab(stroke.L!, stroke.Last.X + (p.X - stroke.Last.X) * t / d, stroke.Last.Y + (p.Y - stroke.Last.Y) * t / d);
            if (d >= step) stroke.Last = p;
        }
        view.InvalidateVisual();
    }
    internal void PointerUp(IPointer? pointer)
    {
        if (stroke == null) return;
        if (stroke.L is Layer l)
        {
            var before = stroke.Before!; var after = (byte[])l.Px.Clone();
            l.Changed++;
            if (!BenchFaults.Contains("commitNothing"))
                Push(() => { Array.Copy(before, l.Px, before.Length); l.Changed++; l.Dirty = true; }, () => { Array.Copy(after, l.Px, after.Length); l.Changed++; l.Dirty = true; });
            if (BenchFaults.Contains("commitTwice"))
                Push(() => { Array.Copy(before, l.Px, before.Length); l.Changed++; l.Dirty = true; }, () => { Array.Copy(after, l.Px, after.Length); l.Changed++; l.Dirty = true; });
        }
        stroke = null; pointer?.Capture(null);
    }
    Point ToDoc(Point viewPoint) => ViewMatrix().Invert().Transform(viewPoint);

    // ---- structure, with undo ----
    void Structural(Action mutate)
    {
        var before = (Layers.ToList(), Current); mutate(); var after = (Layers.ToList(), Current);
        Push(() => { Layers = before.Item1.ToList(); Current = before.Current; }, () => { Layers = after.Item1.ToList(); Current = after.Current; });
        Tell("layers", "status", "commands"); view.InvalidateVisual();
    }
    void Flag(Layer l, string key)
    {
        bool Get() => key switch { "visible" => l.Visible, "locked" => l.Locked, _ => l.AlphaLocked };
        void Set(bool v) { if (key == "visible") l.Visible = v; else if (key == "locked") l.Locked = v; else l.AlphaLocked = v; }
        var was = Get(); Set(!was);
        Push(() => Set(was), () => Set(!was));
        Tell("layers"); view.InvalidateVisual();
    }
    void ClearLayer()
    {
        var l = Cur; if (Refuse(l)) return;
        var before = (byte[])l.Px.Clone(); Array.Clear(l.Px); l.Changed++; l.Dirty = true;
        Push(() => { Array.Copy(before, l.Px, before.Length); l.Changed++; l.Dirty = true; }, () => { Array.Clear(l.Px); l.Changed++; l.Dirty = true; });
        view.InvalidateVisual();
    }

    public WriteableBitmap Composite(bool onPaper)
    {
        var bmp = new WriteableBitmap(new PixelSize(W, H), new Vector(96, 96), PixelFormat.Bgra8888, AlphaFormat.Premul);
        var outPx = new byte[W * H * 4];
        if (onPaper && paper.visible) { var c = Hex.Parse(paper.color); for (int i = 0; i < outPx.Length; i += 4) { outPx[i] = c.B; outPx[i + 1] = c.G; outPx[i + 2] = c.R; outPx[i + 3] = 255; } }
        foreach (var l in Enumerable.Reverse(Layers))
        {
            if (!l.Visible) continue;
            double o = l.Opacity;
            for (int i = 0; i < outPx.Length; i += 4)
            {
                double a = l.Px[i + 3] / 255.0 * o; if (a <= 0) continue;
                for (int k = 0; k < 4; k++) outPx[i + k] = (byte)Math.Round(l.Px[i + k] * o + outPx[i + k] * (1 - a));
            }
        }
        using var fb = bmp.Lock(); Marshal.Copy(outPx, 0, fb.Address, outPx.Length);
        return bmp;
    }
    async Task Export(bool onPaper)
    {
        var f = await shell.PickFile(true, ["image/png"], onPaper ? "untitled.png" : "untitled-transparent.png");
        if (f == null) return;
        await using var s = await f.OpenWrite();
        Composite(onPaper).Save(s);
    }
    async Task Import()
    {
        var f = await shell.PickFile(false, ["image/png", "image/jpeg"]);
        if (f == null) return;
        try
        {
            await using var s = await f.OpenRead();
            var bmp = new Bitmap(s);
            double k = Math.Min(1, Math.Min((double)W / bmp.PixelSize.Width, (double)H / bmp.PixelSize.Height));
            double w = bmp.PixelSize.Width * k, h = bmp.PixelSize.Height * k;
            using var rtb = new RenderTargetBitmap(new PixelSize(W, H));
            using (var ctx = rtb.CreateDrawingContext()) ctx.DrawImage(bmp, new Rect(0, 0, bmp.PixelSize.Width, bmp.PixelSize.Height), new Rect((W - w) / 2, (H - h) / 2, w, h));
            var l = NewLayer(f.Name);
            var handle = GCHandle.Alloc(l.Px, GCHandleType.Pinned);
            try { rtb.CopyPixels(new PixelRect(0, 0, W, H), handle.AddrOfPinnedObject(), l.Px.Length, W * 4); } finally { handle.Free(); }
            Structural(() => { Layers.Insert(Layers.IndexOf(Cur), l); Current = l.Id; });
        }
        catch (Exception) { await shell.Error("Could not import", $"{f.Name} could not be read as an image."); }
    }

    Dictionary<string, Action> RunMap => runMap ??= new()
    {
        ["edit.undo"] = () => { var st = undo[^1]; undo.RemoveAt(undo.Count - 1); st.undo(); redo.Add(st); Tell("all"); view.InvalidateVisual(); },
        ["edit.redo"] = () => { var st = redo[^1]; redo.RemoveAt(redo.Count - 1); st.redo(); undo.Add(st); Tell("all"); view.InvalidateVisual(); },
        ["edit.clear"] = ClearLayer, ["layer.clear"] = ClearLayer,
        ["layer.new"] = () => Structural(() => { var l = NewLayer("Layer " + (Layers.Count + 1)); Layers.Insert(Layers.IndexOf(Cur), l); Current = l.Id; }),
        ["layer.duplicate"] = () => Structural(() => { var o = Cur; var l = NewLayer(o.Name + " copy"); Array.Copy(o.Px, l.Px, o.Px.Length); l.Opacity = o.Opacity; l.Visible = o.Visible; Layers.Insert(Layers.IndexOf(o), l); Current = l.Id; }),
        ["layer.delete"] = () => Structural(() => { int i = Layers.IndexOf(Cur); Layers.RemoveAt(i); Current = Layers[Math.Min(i, Layers.Count - 1)].Id; }),
        ["layer.toggleVisible"] = () => Flag(Cur, "visible"), ["layer.toggleLock"] = () => Flag(Cur, "locked"), ["layer.alphaLock"] = () => Flag(Cur, "alphaLocked"),
        ["view.fit"] = () => { Fit(); view.InvalidateVisual(); Tell("view", "status"); }, ["view.actual"] = () => ZoomTo(1),
        ["view.zoomIn"] = () => Step(1), ["view.zoomOut"] = () => Step(-1),
        ["view.rotateLeft"] = () => SetAngle(Angle - 15), ["view.rotateRight"] = () => SetAngle(Angle + 15), ["view.resetRotation"] = () => SetAngle(0),
        ["view.mirrorX"] = () => { MirrorX = !MirrorX; view.InvalidateVisual(); Tell("view", "status"); },
        ["view.mirrorY"] = () => { MirrorY = !MirrorY; view.InvalidateVisual(); Tell("view", "status"); },
        ["tool.brush"] = () => { tool = "brush"; if (brush == "eraser") brush = lastPaintBrush; Tell("tool", "brush", "settings", "status"); },
        ["tool.eraser"] = () => { if (brush != "eraser") lastPaintBrush = brush; tool = "brush"; brush = "eraser"; Tell("tool", "brush", "settings", "status"); },
        ["tool.eyedropper"] = () => { tool = "eyedropper"; Tell("tool", "settings"); },
        ["brush.smaller"] = () => { var s = B.S["size"]; B.S["size"] = Math.Max(1, Math.Min(s - 1, Math.Round(s / 1.12))); Tell("settings", "status"); },
        ["brush.larger"] = () => { var s = B.S["size"]; B.S["size"] = Math.Min(300, Math.Max(s + 1, Math.Round(s * 1.12))); Tell("settings", "status"); },
        ["color.swap"] = () => { (fg, bg) = (bg, fg); Tell("color"); },
        ["file.exportOnPaper"] = () => _ = Export(true), ["file.exportTransparent"] = () => _ = Export(false), ["file.import"] = () => _ = Import(),
    };
    Dictionary<string, Action>? runMap;

    string? When(string? name) => name switch
    {
        "canUndo" => undo.Count > 0 ? null : "Nothing to undo",
        "canRedo" => redo.Count > 0 ? null : "Nothing to redo",
        "canDeleteLayer" => Layers.Count > 1 ? null : "The last layer cannot be deleted",
        "canClearLayer" => !Cur.Visible ? $"{Cur.Name} is hidden" : Cur.Locked ? $"{Cur.Name} is locked" : null,
        _ => null,
    };
    bool? Checked(string id) => id switch
    {
        "view.mirrorX" => MirrorX, "view.mirrorY" => MirrorY, "layer.toggleVisible" => Cur.Visible, "layer.toggleLock" => Cur.Locked, "layer.alphaLock" => Cur.AlphaLocked, _ => null,
    };

    // ---- the contract ----
    public void AttachCanvas(ICanvasHost h, IShell s)
    {
        host = h; shell = s;
        promoted = shell.Prefs.Get("demo.promoted", promoted);
        favorites = shell.Prefs.Get("demo.favorites", favorites);
        view = new DemoCanvas(this);
        host.Surface.Children.Insert(0, view);
        // A fault for the benchmark's own test: something else holds the UI thread 40 ms, three
        // times a second, outside the app's frame work. Late frames must be put "below the app".
        if (BenchFaults.Contains("stallOutside"))
            new Avalonia.Threading.DispatcherTimer(TimeSpan.FromMilliseconds(333), Avalonia.Threading.DispatcherPriority.Background,
                (_, _) => { var w = System.Diagnostics.Stopwatch.StartNew(); while (w.ElapsedMilliseconds < 40) { } }).Start();
        bool fitted = false;
        host.OnResize(sz => { if (!fitted && sz.Width > 0) { fitted = true; Fit(); Tell("view", "status"); } view.InvalidateVisual(); });
        host.OnThemeChange(_ => view.InvalidateVisual());
    }
    public Color Surround => host.Surround;

    public Snapshot Snapshot()
    {
        var b = B; var L = Layers.FirstOrDefault(l => l.Id == Current);
        return new Snapshot
        {
            Documents = [new DocumentInfo("d1", "Untitled", undo.Count > 0)], CurrentDocumentId = "d1", Revision = revision,
            View = new ViewInfo(Zoom, Angle, MirrorX, MirrorY),
            Tool = tool, Brushes = brushes.Select(x => new BrushInfo(x.Id, x.Name, x.Icon, x.Erases)).ToList(), CurrentBrushId = brush, PaintOrErase = paintOrErase,
            Settings = b.S.Select(kv => SettingOf(b, kv.Key, kv.Value)).ToList(),
            BlendModes = BlendList, PenEraser = PenEraserNear,
            Color = new ColorInfo(fg, bg, favorites),
            Layers = Layers.Select(l => new LayerInfo(l.Id, "paint", l.Name, l.Visible, l.Locked, l.AlphaLocked, l.Opacity, l.Blend, l.Changed)).ToList(),
            CurrentLayerId = Current, Paper = new PaperInfo(paper.color, paper.visible),
            Status = [$"{Math.Round(Zoom * 1000) / 10}%", $"{Angle}°", .. (MirrorX || MirrorY ? new[] { "mirrored" } : []), $"{b.Name} {b.S["size"]} px", L?.Name ?? ""],
            DocumentSize = new SizeInfo(W, H),
        };
    }

    public CommandState IsEnabled(string id, object? args = null)
    {
        var c = ((ShellView)shell).Registry.Get(id);
        if (!RunMap.ContainsKey(id) && c is { Held: false, Hold: false } && !shell.Handles(id)) return CommandState.Off("Not in this demo app");
        var why = When(c?.When);
        return new CommandState(why == null, why, Checked(id));
    }
    public void Run(string id, object? args = null) { if (RunMap.TryGetValue(id, out var r)) r(); }

    SettingInfo SettingOf(Brush b, string key, double value)
    {
        var d = Setting[key]; bool promotedHere = promoted.GetValueOrDefault(b.Id)?.Contains(key) == true;
        if (d.kind == "modeAmount")
        {
            var mode = modes.GetValueOrDefault((b.Id, key), key == "position" ? "basic" : "off");
            // Pulled string shows the same amount as a length in screen pixels, 0 to 50 in half-pixel steps.
            var pulled = mode == "pulled";
            return new SettingInfo("brush." + key, d.label, "modeAmount", pulled ? value / 2 : value, 0, pulled ? 50 : 100, pulled ? 0.5 : 1, pulled ? "px" : "",
                key == "position" ? PositionModes : PressureModes, mode, promotedHere, Group.GetValueOrDefault(key));
        }
        DynamicsInfo? dyn = null;
        if (key is "size" or "opacity" or "flow")
        {
            var y = DynOf(b.Id, key);
            IReadOnlyList<SettingInfo>? extra = key == "size" ? [new SettingInfo("brush.minimum", "Minimum size", "slider", minimum.GetValueOrDefault(b.Id), 0, 300, 1, "px")] : null;
            dyn = new DynamicsInfo(y.Sensor, Sensors, y.Low, y.High, y.Bend, extra);
        }
        return new SettingInfo("brush." + key, d.label, d.kind, value, d.min, d.max, 1, d.unit, Promoted: promotedHere, Group: Group.GetValueOrDefault(key), Dynamics: dyn);
    }
    readonly Dictionary<string, double> minimum = [];
    /// <summary>The pen's eraser end is near (the tests set it; a real app reads it from the pen).</summary>
    public bool PenEraserNear { get; set; }
    /// <summary>A brush's dynamics for a setting, for the tests: sensor, low, high, bend.</summary>
    public (string sensor, double low, double high, double bend) DynamicsOf(string brush, string key) { var d = DynOf(brush, key); return (d.Sensor, d.Low, d.High, d.Bend); }

    public void SetValue(string path, object? value, Phase phase)
    {
        var b = B;
        if (path.StartsWith("brush.") && path.Contains(".dynamics."))
        {
            var parts = path[6..].Split(".dynamics."); var d = DynOf(b.Id, parts[0]);
            switch (parts[1])
            {
                case "sensor": d.Sensor = (string)value!; break;
                case "low": d.Low = Convert.ToDouble(value); break;
                case "high": d.High = Convert.ToDouble(value); break;
                case "bend": d.Bend = Convert.ToDouble(value); break;
                case "reset": d.Low = 0; d.High = 1; d.Bend = 0; break;
            }
            Tell("settings"); return;
        }
        if (path == "brush.minimum") { minimum[b.Id] = Convert.ToDouble(value); Tell("settings"); return; }
        if (path.StartsWith("brush.") && path.EndsWith(".amount") && b.S.ContainsKey(path[6..^7]))
        {
            var key = path[6..^7]; var v = Convert.ToDouble(value);
            b.S[key] = modes.GetValueOrDefault((b.Id, key)) == "pulled" ? v * 2 : v; Tell("settings"); return;
        }
        if (path.StartsWith("brush.") && b.S.ContainsKey(path[6..]) && Setting[path[6..]].kind == "modeAmount") { modes[(b.Id, path[6..])] = (string)value!; Tell("settings"); return; }
        if (path.StartsWith("brush.") && b.S.ContainsKey(path[6..])) { b.S[path[6..]] = value is bool v ? (v ? 1 : 0) : Convert.ToDouble(value); Tell("settings", "status"); return; }
        switch (path)
        {
            case "brush.current": var id = (string)value!; if (id != "eraser") lastPaintBrush = id; brush = id; tool = "brush"; Tell("tool", "brush", "settings", "status"); return;
            case "brush.paintOrErase": paintOrErase = (string)value!; return;
            case "brush.promoted":
                var (p, on) = ((string, bool))value!; var k = p[6..];
                var set = promoted.GetValueOrDefault(b.Id)?.ToList() ?? [];
                if (on && !set.Contains(k)) set.Add(k); if (!on) set.Remove(k);
                promoted[b.Id] = set; shell.Prefs.Set("demo.promoted", promoted); Tell("settings"); return;
            case "color.fg": fg = (string)value!; Tell("color"); return;
            case "color.bg": bg = (string)value!; Tell("color"); return;
            case "layer.blend":
                {
                    var (bid, mode) = ((string, string?))value!; var bl = Layers.First(l => l.Id == bid);
                    if (phase == Phase.Change) { BlendPreview ??= bl.Blend; bl.Blend = mode!; Tell("layers"); return; }
                    var before = BlendPreview ?? bl.Blend; BlendPreview = null;
                    var after = mode ?? before; bl.Blend = after;
                    if (after != before) Push(() => bl.Blend = before, () => bl.Blend = after);
                    Tell("layers"); return;
                }
            case "paper.color": paper.color = (string)value!; Tell("layers"); view.InvalidateVisual(); return;
            case "color.favorites": favorites = (string?[])value!; shell.Prefs.Set("demo.favorites", favorites); return;
            case "layer.current": Current = (string)value!; Tell("layers", "status", "commands"); return;
            case "layer.visible" or "layer.locked" or "layer.alphaLocked":
                if ((string)value! == "paper") { paper.visible = !paper.visible; Tell("layers"); view.InvalidateVisual(); return; }
                Flag(Layers.First(l => l.Id == (string)value), path[6..]); return;
            case "layer.name":
                var (lid, name) = ((string, string))value!; var ln = Layers.First(l => l.Id == lid); var was = ln.Name; ln.Name = name;
                Push(() => ln.Name = was, () => ln.Name = name); Tell("layers", "status"); return;
            case "layer.move":
                var (mid, target, above) = ((string, string, bool))value!;
                Structural(() => { var l = Layers.First(x => x.Id == mid); Layers.Remove(l); int i = Layers.FindIndex(x => x.Id == target); Layers.Insert(above ? i : i + 1, l); });
                return;
            case "layer.opacity":
                var L = Cur;
                if (phase == Phase.Begin) opacityBefore = L.Opacity;
                L.Opacity = Convert.ToDouble(value); view.InvalidateVisual(); Tell("layers");
                if (phase == Phase.End) { double before = opacityBefore, now = L.Opacity; if (before != now) Push(() => L.Opacity = before, () => L.Opacity = now); }
                return;
            case "view.zoom": ZoomTo(Convert.ToDouble(value)); return;
            case "view.angle": SetAngle(Convert.ToDouble(value)); return;
        }
    }

    public void KeyHeld(string id, bool down)
    {
        if (id == "tool.pan") { panning = down; view.Cursor = down ? new Cursor(StandardCursorType.Hand) : null; return; }
        if (id == "tool.eyedropperHeld") { eyedropperHeld = down; return; }
        if (id != "tool.eraser") return;
        if (down) { eraserKey = (DateTime.UtcNow, brush, brush == "eraser", false); if (brush != "eraser") RunMap["tool.eraser"](); return; }
        if (eraserKey is not { } k) return;
        eraserKey = null;
        bool held = (DateTime.UtcNow - k.at).TotalMilliseconds > 250 || k.drew;
        if (k.wasEraser && !held) RunMap["tool.brush"]();                          // tap again: back to the brush
        else if (held && !k.wasEraser) { brush = k.wasBrush; Tell("tool", "brush", "settings", "status"); }   // held: back to what it was
    }

    // The brush settings flyout's own part: a pressure curve with one handle. It is a preference
    // of the brush, never a document change, so it adds no history step (check C17).
    double curveBend = 0.5;
    /// <summary>How many times the flyout closed with this app's panel in it. For the tests.</summary>
    public int SettingsPanelsClosed { get; private set; }
    public Control? BrushSettingsPanel() => new CurvePanel(() => curveBend, v => curveBend = v);
    public void BrushSettingsClosed() => SettingsPanelsClosed++;

    sealed class CurvePanel : Control
    {
        readonly Func<double> get; readonly Action<double> set; bool down;
        public CurvePanel(Func<double> get, Action<double> set) { this.get = get; this.set = set; Height = 120; Avalonia.Automation.AutomationProperties.SetName(this, "Pressure curve"); }
        public override void Render(DrawingContext ctx)
        {
            var r = new Rect(Bounds.Size); ctx.FillRectangle(new SolidColorBrush(Color.FromRgb(40, 44, 52)), r);
            var g = new StreamGeometry(); double k = get();
            using (var c = g.Open()) { c.BeginFigure(r.BottomLeft, false); c.QuadraticBezierTo(new Point(r.Width * k, r.Height * (1 - k)), r.TopRight); c.EndFigure(false); }
            ctx.DrawGeometry(null, new Pen(Brushes.White, 2), g);
            ctx.DrawEllipse(Brushes.White, null, new Point(r.Width * k, r.Height * (1 - k)), 5, 5);
        }
        protected override void OnPointerPressed(PointerPressedEventArgs e) { down = true; e.Pointer.Capture(this); Move(e.GetPosition(this)); e.Handled = true; }
        protected override void OnPointerMoved(PointerEventArgs e) { if (down) Move(e.GetPosition(this)); }
        protected override void OnPointerReleased(PointerReleasedEventArgs e) { down = false; e.Pointer.Capture(null); e.Handled = true; }
        void Move(Point p) { set(Math.Clamp(p.X / Math.Max(1, Bounds.Width), 0.05, 0.95)); InvalidateVisual(); }
    }

    public Bitmap? Thumbnail(string layerId, int width, int height)
    {
        var l = Layers.FirstOrDefault(x => x.Id == layerId); if (l == null) return null;
        var bmp = new WriteableBitmap(new PixelSize(width, height), new Vector(96, 96), PixelFormat.Bgra8888, AlphaFormat.Premul);
        var px = new byte[width * height * 4];
        for (int y = 0; y < height; y++)
            for (int x = 0; x < width; x++)
            {
                int sx = (int)((x + 0.5) * W / width), sy = (int)((y + 0.5) * H / height), s = (sy * W + sx) * 4, d = (y * width + x) * 4;
                px[d] = l.Px[s]; px[d + 1] = l.Px[s + 1]; px[d + 2] = l.Px[s + 2]; px[d + 3] = l.Px[s + 3];
            }
        using (var fb = bmp.Lock()) Marshal.Copy(px, 0, fb.Address, px.Length);
        return bmp;
    }

    public string Notes() => "This is the shell spec's demo app: plain layers, round dabs and a simple view, so the shell can be tried and checked. It is not the guide's painting app. Commands it does not implement are shown disabled, with the reason \"Not in this demo app\".";

    // For the tests.
    public string CurrentBrushId => brush;
    public bool PaperVisible => paper.visible;
    public string PaperColor => paper.color;
}

/// <summary>The demo's canvas: the layers drawn through the view's transform, over the paper.</summary>
public sealed class DemoCanvas : Control
{
    // 8 x 8 document pixels, white and light grey, tiled.
    static readonly IBrush Checker = MakeChecker();
    static IBrush MakeChecker()
    {
        var g = new DrawingGroup();
        g.Children.Add(new GeometryDrawing { Brush = Brushes.White, Geometry = new RectangleGeometry(new Rect(0, 0, 16, 16)) });
        g.Children.Add(new GeometryDrawing { Brush = new SolidColorBrush(Color.FromRgb(204, 204, 204)), Geometry = new RectangleGeometry(new Rect(8, 0, 8, 8)) });
        g.Children.Add(new GeometryDrawing { Brush = new SolidColorBrush(Color.FromRgb(204, 204, 204)), Geometry = new RectangleGeometry(new Rect(0, 8, 8, 8)) });
        return new DrawingBrush(g) { TileMode = TileMode.Tile, DestinationRect = new RelativeRect(0, 0, 16, 16, RelativeUnit.Absolute), SourceRect = new RelativeRect(0, 0, 16, 16, RelativeUnit.Absolute) };
    }

    readonly DemoApp app;
    public DemoCanvas(DemoApp app) { this.app = app; ClipToBounds = true; Focusable = false; }

    protected override void OnPointerPressed(PointerPressedEventArgs e) => app.PointerDown(e);
    protected override void OnPointerMoved(PointerEventArgs e) => app.PointerMove(e);
    protected override void OnPointerReleased(PointerReleasedEventArgs e) => app.PointerUp(e.Pointer);
    protected override void OnPointerCaptureLost(PointerCaptureLostEventArgs e) => app.PointerUp(null);

    public override void Render(DrawingContext ctx)
    {
        // The app's own work for this frame, timed and told to the shell (for the benchmark).
        long t0 = System.Diagnostics.Stopwatch.GetTimestamp();
        RenderLayers(ctx);
        if (app.BenchFaults.Contains("stallApp") && ++app.frames % 20 == 0) { var s = System.Diagnostics.Stopwatch.StartNew(); while (s.ElapsedMilliseconds < 40) { } }
        app.ReportFrame((System.Diagnostics.Stopwatch.GetTimestamp() - t0) * 1000.0 / System.Diagnostics.Stopwatch.Frequency);
    }

    void RenderLayers(DrawingContext ctx)
    {
        ctx.FillRectangle(new SolidColorBrush(app.Surround), new Rect(Bounds.Size));
        using (ctx.PushTransform(app.ViewMatrix()))
        {
            // The paper in its color; hidden, the transparency checkerboard inside the document's edges.
            ctx.FillRectangle(app.PaperVisible ? new SolidColorBrush(Hex.Parse(app.PaperColor)) : Checker, new Rect(0, 0, DemoApp.W, DemoApp.H));
            foreach (var l in Enumerable.Reverse(app.Layers))
            {
                if (!l.Visible) continue;
                if (l.Bitmap == null) l.Bitmap = new WriteableBitmap(new PixelSize(DemoApp.W, DemoApp.H), new Vector(96, 96), PixelFormat.Bgra8888, AlphaFormat.Premul);
                if (l.Dirty) { using (var fb = l.Bitmap.Lock()) Marshal.Copy(l.Px, 0, fb.Address, l.Px.Length); l.Dirty = false; }
                using (ctx.PushOpacity(l.Opacity))
                    ctx.DrawImage(l.Bitmap, new Rect(0, 0, DemoApp.W, DemoApp.H));
            }
        }
    }
}
