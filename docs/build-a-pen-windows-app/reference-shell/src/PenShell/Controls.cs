// The shell's controls, each knowing nothing of the app: an icon button, a section, a setting row,
// check and choice rows, a segmented switch. Each reports what the artist did through callbacks,
// and through an optional log, which the gallery shows.
using Avalonia;
using Avalonia.Automation;
using Avalonia.Controls;
using Avalonia.Controls.Primitives;
using Avalonia.Input;
using Avalonia.Interactivity;
using Avalonia.Layout;
using Avalonia.Media;

namespace PenShell;

public delegate void Log(string what);

public static class UI
{
    public static Tokens T { get; set; } = null!;
    public static Palette P { get; set; } = null!;
    public static double S(string path) => T.Size(path);

    public static TextBlock Text(string text, bool muted = false, double? size = null) => new()
    {
        Text = text, VerticalAlignment = VerticalAlignment.Center, FontSize = size ?? S("text.body"),
        TextTrimming = TextTrimming.CharacterEllipsis, Classes = { muted ? "muted" : "plain" },
        Foreground = muted ? P["textMuted"] : P["text"],
    };
}

/// <summary>An icon-only button: 28 square (24 when small), with a tooltip that is also its accessible name.</summary>
public sealed class IconButton
{
    public Button Button { get; }
    public IconButton(string icon, string label, bool small = false, bool? pressed = null, Action? onClick = null, Log? log = null)
    {
        double size = UI.S(small ? "controls.smallIconButton" : "controls.iconButton");
        Button = new Button { Classes = { "flat", "icon-btn" }, Width = size, Height = size, Content = Icons.Make(icon, small ? 14 : UI.S("controls.icon")) };
        if (small) Button.Classes.Add("small");
        SetLabel(label);
        ToolTip.SetShowDelay(Button, UI.T.TimingMs("tooltipDelayMs"));
        if (pressed != null) SetPressed(pressed.Value);
        Button.Click += (_, _) => { log?.Invoke("click " + label); onClick?.Invoke(); };
    }
    public void SetLabel(string label) { ToolTip.SetTip(Button, label); AutomationProperties.SetName(Button, label); }
    public void SetPressed(bool on) => Button.Classes.Set("pressed", on);
    public void SetEnabled(bool on) => Button.IsEnabled = on;
    public void SetIcon(string icon) => Button.Content = Icons.Make(icon, Button.Width < UI.S("controls.iconButton") ? 14 : UI.S("controls.icon"));
}

/// <summary>A dock section: a 28-unit header that folds it, with buttons at the right, and a body.</summary>
public sealed class Section
{
    public DockPanel Root { get; } = new() { LastChildFill = true };
    public Panel Body { get; }
    readonly TextBlock title;
    readonly ContentControl chevron = new();
    public bool Folded { get; private set; }

    public Section(string id, string titleText, IEnumerable<Control>? buttons = null, bool folded = false, bool grow = false, Action<bool>? onFold = null, Log? log = null)
    {
        title = new TextBlock
        {
            Text = titleText.ToUpperInvariant(), FontSize = UI.S("text.sectionHeader.size"), FontWeight = (FontWeight)(int)UI.S("text.sectionHeader.weight"),
            LetterSpacing = UI.S("text.sectionHeader.letterSpacing") * UI.S("text.sectionHeader.size"), Foreground = UI.P["textMuted"],
            VerticalAlignment = VerticalAlignment.Center, TextTrimming = TextTrimming.CharacterEllipsis,
        };
        var fold = new Button
        {
            Classes = { "flat", "fold" }, Height = UI.S("controls.sectionHeader"), HorizontalAlignment = HorizontalAlignment.Stretch,
            HorizontalContentAlignment = HorizontalAlignment.Left, BorderThickness = new Thickness(0), Foreground = UI.P["textMuted"],
            Content = new DockPanel { Children = { chevron, title } },
        };
        DockPanel.SetDock(chevron, Dock.Left);
        chevron.Margin = new Thickness(0, 0, 4, 0);
        AutomationProperties.SetName(fold, titleText);
        var head = new DockPanel { Height = UI.S("controls.sectionHeader"), Classes = { "section-header" } };
        var right = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 2, VerticalAlignment = VerticalAlignment.Center };
        foreach (var b in buttons ?? []) right.Children.Add(b);
        DockPanel.SetDock(right, Dock.Right);
        head.Children.Add(right); head.Children.Add(fold);
        Body = grow ? new DockPanel { LastChildFill = true } : new StackPanel { Spacing = 0 };
        Body.Margin = new Thickness(0, 0, 0, UI.S("spacing.sectionGap"));
        DockPanel.SetDock(head, Dock.Top);
        Root.Children.Add(head); Root.Children.Add(Body);
        Root.Classes.Add("section"); Root.Name = "section-" + id;
        SetFolded(folded);
        fold.Click += (_, _) => { SetFolded(!Folded); log?.Invoke(Folded ? "fold" : "unfold"); onFold?.Invoke(Folded); };
    }
    public void SetFolded(bool f) { Folded = f; Body.IsVisible = !f; chevron.Content = Icons.Make(f ? "chevronRight" : "chevronDown", 12); }
    public void SetTitle(string t) { title.Text = t.ToUpperInvariant(); }
}

/// <summary>A label, a slider and an editable number on one 28-unit row. A drag is Begin, Change…, End.</summary>
public sealed class SettingRow
{
    public Grid Root { get; }
    public Slider Slider { get; }
    public TextBox Number { get; }
    bool quiet, dragging;
    double min, max, step;

    public SettingRow(string label, double value, double min = 0, double max = 100, double step = 1, string unit = "", Action<Phase, double>? onValue = null, Log? log = null, double? labelWidth = null)
    {
        this.min = min; this.max = max; this.step = step;
        Root = new Grid { Height = UI.S("controls.settingRow"), ColumnDefinitions = new ColumnDefinitions($"{labelWidth ?? UI.S("controls.settingLabel")},*,{UI.S("spacing.gap")},{UI.S("controls.numberField.width")},Auto"), Classes = { "row" } };
        var lab = UI.Text(label, muted: true); lab.Classes.Add("row-label");
        Slider = new Slider { Minimum = min, Maximum = max, SmallChange = step, LargeChange = step * 10, Value = value, VerticalAlignment = VerticalAlignment.Center };
        AutomationProperties.SetName(Slider, label);
        Number = new TextBox { Classes = { "field", "num" }, Text = Format(value), Width = UI.S("controls.numberField.width") };
        AutomationProperties.SetName(Number, label + " value");
        var u = UI.Text(unit, muted: true, size: UI.S("text.small")); u.Margin = new Thickness(4, 0, 0, 0); u.MinWidth = 14;   // the same width with or without a unit, so the fields line up
        Grid.SetColumn(Slider, 1); Grid.SetColumn(Number, 3); Grid.SetColumn(u, 4);
        Root.Children.Add(lab); Root.Children.Add(Slider); Root.Children.Add(Number); Root.Children.Add(u);

        void Send(Phase p, double v) { log?.Invoke($"{p.ToString().ToLowerInvariant()} {v}"); onValue?.Invoke(p, v); }
        Slider.AddHandler(InputElement.PointerPressedEvent, (_, _) => { dragging = true; Send(Phase.Begin, Slider.Value); }, RoutingStrategies.Tunnel, true);
        Slider.AddHandler(InputElement.PointerReleasedEvent, (_, _) => { if (dragging) { dragging = false; Send(Phase.End, Slider.Value); } }, RoutingStrategies.Tunnel, true);
        Slider.AddHandler(InputElement.PointerCaptureLostEvent, (_, _) => { if (dragging) { dragging = false; Send(Phase.End, Slider.Value); } }, RoutingStrategies.Bubble, true);
        Slider.PropertyChanged += (_, e) =>
        {
            if (e.Property != RangeBase.ValueProperty || quiet) return;
            var v = Snap(Slider.Value);
            quiet = true; Number.Text = Format(v); quiet = false;
            if (dragging) Send(Phase.Change, v);
            else { Send(Phase.Begin, v); Send(Phase.Change, v); Send(Phase.End, v); }   // the keyboard: one step, one undo step
        };
        void Commit()
        {
            if (!double.TryParse(Number.Text, System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out var v)) { Number.Text = Format(Slider.Value); return; }
            v = Math.Clamp(Snap(v), this.min, this.max);
            quiet = true; Slider.Value = v; Number.Text = Format(v); quiet = false;
            Send(Phase.Begin, v); Send(Phase.Change, v); Send(Phase.End, v);
        }
        Number.AddHandler(InputElement.KeyDownEvent, (_, e) =>
        {
            if (e.Key == Key.Enter) { Commit(); e.Handled = true; }
            else if (e.Key == Key.Escape) { Number.Text = Format(Slider.Value); }
        }, RoutingStrategies.Tunnel);
        Number.LostFocus += (_, _) => { if (Number.Text != Format(Slider.Value)) Commit(); };
    }
    double Snap(double v) => step > 0 ? Math.Round(Math.Round(v / step) * step, 6) : v;
    string Format(double v) => Snap(v).ToString(step < 1 ? "0.##" : "0", System.Globalization.CultureInfo.InvariantCulture);

    /// <summary>Put a control at the row's right end, after the unit: the DYN button of a setting with dynamics.</summary>
    public void AddTrailing(Control c)
    {
        Root.ColumnDefinitions.Add(new ColumnDefinition(GridLength.Auto));
        c.Margin = new Thickness(UI.S("spacing.gap"), 0, 0, 0); c.VerticalAlignment = VerticalAlignment.Center;
        Grid.SetColumn(c, Root.ColumnDefinitions.Count - 1); Root.Children.Add(c);
    }
    /// <summary>The unit shown after the number, for a row whose unit changes with its mode.</summary>
    public void SetUnit(string unit) { if (Root.Children.OfType<TextBlock>().LastOrDefault() is TextBlock u && Grid.GetColumn(u) == 4) u.Text = unit; }

    /// <summary>Show a value the app sent, without reporting it back; leave a field being typed in alone.</summary>
    public void Update(double value, double? newMin = null, double? newMax = null, double? newStep = null)
    {
        quiet = true;
        if (newMin != null) { min = newMin.Value; Slider.Minimum = min; }
        if (newMax != null) { max = newMax.Value; Slider.Maximum = max; }
        if (newStep != null) step = newStep.Value;
        if (!dragging) Slider.Value = value;
        if (!Number.IsFocused) Number.Text = Format(value);
        quiet = false;
    }
}

public sealed class CheckRow
{
    public Grid Root { get; }
    readonly CheckBox box;
    bool quiet;
    public CheckRow(string label, bool value, Action<Phase, bool>? onValue = null, Log? log = null)
    {
        Root = new Grid { Height = UI.S("controls.settingRow"), ColumnDefinitions = new ColumnDefinitions("*,Auto"), Classes = { "row" } };
        box = new CheckBox { IsChecked = value, VerticalAlignment = VerticalAlignment.Center };
        AutomationProperties.SetName(box, label);
        Grid.SetColumn(box, 1);
        Root.Children.Add(UI.Text(label, muted: true)); Root.Children.Add(box);
        box.IsCheckedChanged += (_, _) => { if (quiet) return; var v = box.IsChecked == true; log?.Invoke("end " + v); onValue?.Invoke(Phase.End, v); };
    }
    public void Update(bool v) { quiet = true; box.IsChecked = v; quiet = false; }
}

public sealed class ChoiceRow
{
    public Grid Root { get; }
    readonly ComboBox combo;
    readonly IReadOnlyList<ChoiceOption> options;
    bool quiet;
    public ChoiceRow(string label, string value, IReadOnlyList<ChoiceOption> options, Action<Phase, string>? onValue = null, Log? log = null)
    {
        this.options = options;
        Root = new Grid { Height = UI.S("controls.settingRow"), ColumnDefinitions = new ColumnDefinitions($"{UI.S("controls.settingLabel")},*"), Classes = { "row" } };
        combo = new ComboBox { Classes = { "field" }, HorizontalAlignment = HorizontalAlignment.Stretch, VerticalAlignment = VerticalAlignment.Center,
            ItemsSource = options.Select(o => o.Label).ToList(), SelectedIndex = Math.Max(0, options.ToList().FindIndex(o => o.Value == value)) };
        AutomationProperties.SetName(combo, label);
        Grid.SetColumn(combo, 1);
        Root.Children.Add(UI.Text(label, muted: true)); Root.Children.Add(combo);
        combo.SelectionChanged += (_, _) => { if (quiet || combo.SelectedIndex < 0) return; var v = options[combo.SelectedIndex].Value; log?.Invoke("end " + v); onValue?.Invoke(Phase.End, v); };
    }
    public void Update(string v) { quiet = true; combo.SelectedIndex = options.ToList().FindIndex(o => o.Value == v); quiet = false; }
}

/// <summary>Two or more icon buttons, exactly one pressed.</summary>
public sealed class Segmented
{
    public StackPanel Root { get; } = new() { Orientation = Orientation.Horizontal, Spacing = 0 };
    readonly Dictionary<string, IconButton> buttons = [];
    public Segmented(string label, IReadOnlyList<(string value, string icon, string label)> options, string value, Action<string>? onChange = null, Log? log = null)
    {
        AutomationProperties.SetName(Root, label);
        foreach (var o in options)
        {
            var b = new IconButton(o.icon, o.label, pressed: o.value == value, onClick: () => { Update(o.value); log?.Invoke("change " + o.value); onChange?.Invoke(o.value); });
            buttons[o.value] = b; Root.Children.Add(b.Button);
        }
    }
    public void Update(string value) { foreach (var (v, b) in buttons) b.SetPressed(v == value); }
}

/// <summary>
/// The DYN button at the end of a setting row whose value a sensor can drive: "DYN" when no sensor is
/// assigned, "DYN ✓" and pressed when one is. It opens the dynamics popup.
/// </summary>
public sealed class DynButton
{
    public Button Button { get; }
    public DynButton(string label, Action onClick)
    {
        Button = new Button
        {
            Classes = { "flat", "dyn" }, Width = UI.S("controls.dynamics.button"), Height = UI.S("controls.height"), Padding = new Thickness(0),
            FontSize = UI.S("text.small") - 1, FontWeight = FontWeight.SemiBold, HorizontalContentAlignment = HorizontalAlignment.Center, VerticalContentAlignment = VerticalAlignment.Center,
            BorderThickness = new Thickness(1), CornerRadius = new CornerRadius(UI.S("controls.height") / 2),
        };
        Button.Click += (_, _) => onClick();
        Update(label, false, "");
    }
    public void Update(string label, bool active, string sensorName)
    {
        Button.Content = active ? "DYN ✓" : "DYN";
        Button.Classes.Set("pressed", active);
        Button.Foreground = active ? UI.P["text"] : UI.P["textMuted"];
        Button.BorderBrush = active ? UI.P["accent"] : UI.P["border"];
        var tip = $"{label} dynamics · {sensorName}";
        ToolTip.SetTip(Button, tip); AutomationProperties.SetName(Button, tip);
    }
}

/// <summary>
/// A mode and an amount on one 28-unit row, as smoothing is: the label, a compact drop-down of modes, a
/// slider and an editable number. Off keeps the amount for later. Each mode may have its own range and unit.
/// </summary>
public sealed class ModeAmountRow
{
    public Grid Root { get; }
    public ComboBox Mode { get; }
    public SettingRow Amount { get; }
    readonly IReadOnlyList<ChoiceOption> options;
    bool quiet;
    public ModeAmountRow(string label, string mode, IReadOnlyList<ChoiceOption> options, double amount, double min, double max, double step, string unit,
        Action<Phase, string>? onMode = null, Action<Phase, double>? onAmount = null, Log? log = null)
    {
        this.options = options;
        // The amount's own row, without a label, sits in the last column; the label and the mode before it.
        Amount = new SettingRow("", amount, min, max, step, unit, (p, v) => { log?.Invoke($"amount {p.ToString().ToLowerInvariant()} {v}"); onAmount?.Invoke(p, v); }, labelWidth: 0);
        AutomationProperties.SetName(Amount.Slider, label + " amount"); AutomationProperties.SetName(Amount.Number, label + " amount value");
        Root = new Grid { Height = UI.S("controls.settingRow"), ColumnDefinitions = new ColumnDefinitions($"{UI.S("controls.settingLabel")},{UI.S("controls.modeField")},{UI.S("spacing.gap")},*"), Classes = { "row", "mode-amount" } };
        Mode = new ComboBox
        {
            Classes = { "field", "mode" }, HorizontalAlignment = HorizontalAlignment.Stretch, VerticalAlignment = VerticalAlignment.Center, FontSize = UI.S("text.small"),
            ItemsSource = options.Select(o => o.Label).ToList(), SelectedIndex = Math.Max(0, options.ToList().FindIndex(o => o.Value == mode)),
        };
        AutomationProperties.SetName(Mode, label); ToolTip.SetTip(Mode, label);
        Grid.SetColumn(Mode, 1); Grid.SetColumn(Amount.Root, 3);
        Root.Children.Add(UI.Text(label, muted: true)); Root.Children.Add(Mode); Root.Children.Add(Amount.Root);
        Mode.SelectionChanged += (_, _) => { if (quiet || Mode.SelectedIndex < 0) return; var v = options[Mode.SelectedIndex].Value; log?.Invoke("mode " + v); onMode?.Invoke(Phase.End, v); };
    }
    public void Update(string mode, double amount, double min, double max, double step, string unit)
    {
        quiet = true; Mode.SelectedIndex = options.ToList().FindIndex(o => o.Value == mode); quiet = false;
        Amount.Update(amount, min, max, step); Amount.SetUnit(unit);
    }
}
