// The contract between the shell and the app (painting-app-ui/shell-spec/contract.md), in C#.
// The names follow the web shell's, in C#'s spelling; the meaning is the same.
using Avalonia;
using Avalonia.Controls;
using Avalonia.Input;
using Avalonia.Media;
using Avalonia.Media.Imaging;

namespace PenShell;

public enum Phase { Begin, Change, End }

/// <summary>Whether a command can run now; if not, why, in the artist's words. For a toggle, whether it is on.</summary>
public readonly record struct CommandState(bool Enabled, string? Reason = null, bool? Checked = null)
{
    public static readonly CommandState On = new(true);
    public static CommandState Off(string reason) => new(false, reason);
}

public sealed record DocumentInfo(string Id, string Name, bool Dirty);
public sealed record ViewInfo(double Zoom, double Angle, bool MirrorX, bool MirrorY);
/// <summary>The current document's size in pixels. The shell shows it first in the status bar.</summary>
public sealed record SizeInfo(int Width, int Height);
public sealed record BrushInfo(string Id, string Name, string Icon, bool Erases);
public sealed record ChoiceOption(string Value, string Label);

/// <summary>One setting of the current brush. Kind: slider, check or choice.</summary>
/// <summary>
/// One setting of the current brush. Kind: slider, check, choice, or modeAmount (a mode and an amount on one
/// row, such as smoothing: Options are the modes, ChoiceValue the mode, Value the amount, with Min, Max and Unit
/// for the current mode; the mode is set at Path, the amount at Path + ".amount").
/// Group names the brush settings flyout's category (Basics, Stroke, Tip &amp; texture, Smoothing, Symmetry…);
/// settings without one are listed together. Dynamics, when present, puts a DYN button on the row.
/// </summary>
public sealed record SettingInfo(string Path, string Label, string Kind, double Value, double Min = 0, double Max = 100,
    double Step = 1, string Unit = "", IReadOnlyList<ChoiceOption>? Options = null, string? ChoiceValue = null, bool Promoted = true,
    string? Group = null, DynamicsInfo? Dynamics = null);

/// <summary>
/// A sensor driving a brush characteristic (shell-spec, Dynamics): which sensor (Sensor is "" or "off" for
/// none), the sensors to choose from, and the response curve. The curve is 0 below Low, 1 above High, and
/// ((x - Low) / (High - Low)) ^ (4 ^ -Bend) between them, with Low and High in 0..1 and Bend in -1..1.
/// Extra rows (Minimum size, for Size) go at the bottom of the popup. The shell sets Path + ".dynamics.sensor",
/// ".dynamics.low", ".dynamics.high", ".dynamics.bend", and ".dynamics.reset" (no value).
/// </summary>
public sealed record DynamicsInfo(string Sensor, IReadOnlyList<ChoiceOption> Sensors, double Low = 0, double High = 1, double Bend = 0,
    IReadOnlyList<SettingInfo>? Extra = null)
{
    public bool Active => Sensor is not ("" or "off");
    public static double Response(double x, double low, double high, double bend)
        => Math.Pow(Math.Clamp((x - low) / Math.Max(1e-6, high - low), 0, 1), Math.Pow(4, -bend));
}

public sealed record ColorInfo(string Fg, string Bg, IReadOnlyList<string?> Favorites);

public sealed record LayerInfo(string Id, string Kind, string Name, bool Visible, bool Locked, bool AlphaLocked,
    double Opacity, string Blend, int Changed, int Depth = 0);

public sealed record PaperInfo(string Color, bool Visible);
public sealed record ProgressInfo(string Label, double Fraction);

/// <summary>Everything the shell shows, now. Every part is optional: the shell shows a part only if it is there.</summary>
public sealed record Snapshot
{
    public IReadOnlyList<DocumentInfo>? Documents { get; init; }
    public string? CurrentDocumentId { get; init; }
    public ViewInfo? View { get; init; }
    public string? Tool { get; init; }
    public IReadOnlyList<BrushInfo>? Brushes { get; init; }
    public string? CurrentBrushId { get; init; }
    public string? PaintOrErase { get; init; }
    public IReadOnlyList<SettingInfo>? Settings { get; init; }
    public ColorInfo? Color { get; init; }
    public IReadOnlyList<LayerInfo>? Layers { get; init; }
    public string? CurrentLayerId { get; init; }
    public PaperInfo? Paper { get; init; }
    public IReadOnlyList<string>? Status { get; init; }
    /// <summary>Required from 2A: the current document's exact size, shown first in the status bar.</summary>
    public SizeInfo? DocumentSize { get; init; }
    public ProgressInfo? Progress { get; init; }
    public IReadOnlyDictionary<string, string>? SettingsValues { get; init; }
    /// <summary>
    /// The blend modes a layer can take, in menu order, with null for a separator (from 3A). When present,
    /// each layer row's blend mode opens them: hovering a mode previews it (SetValue "layer.blend" with
    /// (id, mode), Change), choosing it keeps it (End), and closing the menu without a choice ends the
    /// preview (End with (id, null)).
    /// </summary>
    public IReadOnlyList<string?>? BlendModes { get; init; }
    /// <summary>
    /// The pen's eraser end is in proximity (from 2B): the shell shows the Eraser brush as current while it
    /// is, whatever the selected tool, and the selected tool comes back when it leaves.
    /// </summary>
    public bool PenEraser { get; init; }
    /// <summary>
    /// History steps ever added, in any document: up by exactly one per step, never down, unchanged
    /// by undo and redo. The benchmark reads it to prove a timed stroke added exactly one step.
    /// Null when the app does not report it (the benchmark then says the commit is not proved).
    /// </summary>
    public long? Revision { get; init; }
}

/// <summary>An item of a submenu the app supplies, such as Open recent.</summary>
public sealed record SubmenuItem(string Label, Action Run);

/// <summary>What the shell asks of the app.</summary>
public interface IShellApp
{
    Snapshot Snapshot();
    CommandState IsEnabled(string commandId, object? args = null);
    void Run(string commandId, object? args = null);
    /// <summary>A control changed a value. One drag is Begin, any number of Change, one End: one undo step.</summary>
    void SetValue(string path, object? value, Phase phase);
    /// <summary>A layer's thumbnail of that size, from its own pixels; asked for only after the layer's Changed counter moves.</summary>
    Bitmap? Thumbnail(string layerId, int width, int height);
    void AttachCanvas(ICanvasHost host, IShell shell);
    void KeyHeld(string commandId, bool down);
    IReadOnlyList<SubmenuItem> Submenu(string commandId) => [];
    /// <summary>
    /// The app's own part of the brush settings flyout, shown below the setting rows: a pressure
    /// curve with handles, a stroke preview on a small canvas of its own. Asked for each time the
    /// flyout opens; null for none. Contacts on it belong to the flyout: they never paint, and never
    /// close it. Nothing done in it changes the document or its history (check C17). The shell removes
    /// it when the flyout closes, then calls BrushSettingsClosed.
    /// </summary>
    Control? BrushSettingsPanel() => null;
    void BrushSettingsClosed() { }
    string Notes() => "No notes yet.";
}

/// <summary>What the app tells the shell.</summary>
public interface IShell
{
    /// <summary>Parts: documents, view, tool, brush, settings, color, layers, status, progress, commands, all.</summary>
    void Changed(params string[] parts);
    void Notice(string text, string? layerId = null);
    Task Error(string title, string text);
    Task<string?> Ask(string title, string text, params string[] choices);
    void OpenSurface(string id);
    Task<IStorageFileRef?> PickFile(bool save, IReadOnlyList<string> types, string suggestedName = "");
    /// <summary>The commands the shell runs itself (themes, Hide panels, Keyboard shortcuts, Notes, Brush settings, Rename).</summary>
    bool Handles(string commandId);
    Prefs Prefs { get; }
    /// <summary>
    /// The app's own work on the frame it has just drawn, in milliseconds, measured by the app
    /// around its frame code. Call it once per frame the app draws. The benchmark uses it to tell
    /// a late frame the app caused from one caused below it. Optional.
    /// </summary>
    void FrameWork(double ms) { }
}

/// <summary>A file the artist picked, kept platform-neutral.</summary>
public interface IStorageFileRef
{
    string Name { get; }
    Task<Stream> OpenRead();
    Task<Stream> OpenWrite();
}

public readonly record struct HostSize(double Width, double Height, int DeviceWidth, int DeviceHeight, double Scale);

/// <summary>The canvas region, given to the app once.</summary>
public interface ICanvasHost
{
    /// <summary>The region. The app adds its own control to it; the shell adds nothing but the canvas notice.</summary>
    Panel Surface { get; }
    HostSize Size { get; }
    void OnResize(Action<HostSize> callback);
    /// <summary>The theme changed; the callback gets the color for the area around the picture.</summary>
    void OnThemeChange(Action<Color> callback);
    Color Surround { get; }
    /// <summary>True only for a contact that started over the canvas while no surface was open.</summary>
    bool Owns(PointerEventArgs e);
}
