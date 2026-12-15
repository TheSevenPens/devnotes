// The shell spec's three files (painting-app-ui/shell-spec/), read once: the sizes and colors
// (tokens.json), the commands (commands.json) and the icons (icons.json). The web shell reads
// the same files; nothing here is a second copy of them.
using System.Reflection;
using System.Text.Json;
using System.Text.Json.Nodes;
using Avalonia.Input;
using Avalonia.Media;

namespace PenShell;

public sealed class Tokens
{
    public JsonNode Root { get; }
    public Tokens(JsonNode root) => Root = root;

    /// <summary>A size by its path in tokens.json, such as "regions.menuBar.height".</summary>
    public double Size(string path)
    {
        JsonNode? n = Root;
        foreach (var part in path.Split('.')) n = n?[part];
        return n?.GetValue<double>() ?? throw new KeyNotFoundException("tokens.json has no " + path);
    }

    public Color Color(string theme, string name)
    {
        var text = Root["colors"]![theme]![name]!.GetValue<string>();
        if (text.StartsWith("rgba("))
        {
            var p = text[5..^1].Split(',').Select(s => double.Parse(s, System.Globalization.CultureInfo.InvariantCulture)).ToArray();
            return Avalonia.Media.Color.FromArgb((byte)Math.Round(p[3] * 255), (byte)p[0], (byte)p[1], (byte)p[2]);
        }
        return Avalonia.Media.Color.Parse(text);
    }

    public IEnumerable<string> ColorNames => Root["colors"]!["dark"]!.AsObject().Select(kv => kv.Key);
    public IReadOnlyList<string> IconNames => Root["icons"]!.AsArray().Select(n => n!.GetValue<string>()).ToList();
    public IReadOnlyList<int> ZoomMenuLevels => Root["zoomMenuLevels"]!.AsArray().Select(n => n!.GetValue<int>()).ToList();
    public int TimingMs(string name) => Root["timing"]![name]!.GetValue<int>();
}

public sealed record CommandChoice(string Setting, string Value);

/// <summary>One command of commands.json, as it is there.</summary>
public sealed class Command
{
    public required string Id { get; init; }
    public required string Label { get; init; }
    public string? Menu { get; init; }
    public int Group { get; init; }
    public IReadOnlyList<string> Keys { get; init; } = [];
    public required string Stage { get; init; }
    public required string Kind { get; init; }
    public CommandChoice? Choice { get; init; }
    public string? When { get; init; }
    public string? Icon { get; init; }
    public bool Hold { get; init; }
    public bool Held { get; init; }
}

public static class Stages
{
    public static readonly string[] All = ["1", "2A", "2B", "3A", "3B", "3C", "4A", "4B", "5A", "5B"];
    /// <summary>Whether something that first appears at <paramref name="first"/> is there at <paramref name="stage"/>.</summary>
    public static bool AtStage(string first, string stage) => Array.IndexOf(All, first) <= Array.IndexOf(All, stage);
}

public sealed class Spec
{
    public Tokens Tokens { get; }
    public IReadOnlyList<string> Menus { get; }
    public IReadOnlyList<Command> Commands { get; }
    public IReadOnlyDictionary<string, string> IconPaths { get; }

    public Spec(JsonNode tokens, JsonNode commands, JsonNode icons)
    {
        Tokens = new Tokens(tokens);
        Menus = commands["menus"]!.AsArray().Select(n => n!.GetValue<string>()).ToList();
        Commands = commands["commands"]!.AsArray().Select(n => new Command
        {
            Id = n!["id"]!.GetValue<string>(),
            Label = n["label"]!.GetValue<string>(),
            Menu = n["menu"]?.GetValue<string>(),
            Group = n["group"]?.GetValue<int>() ?? 0,
            Keys = n["keys"]?.AsArray().Select(k => k!.GetValue<string>()).ToList() ?? [],
            Stage = n["stage"]!.GetValue<string>(),
            Kind = n["kind"]!.GetValue<string>(),
            Choice = n["choice"] is JsonNode c ? new CommandChoice(c["setting"]!.GetValue<string>(), c["value"]!.GetValue<string>()) : null,
            When = n["when"]?.GetValue<string>(),
            Icon = n["icon"]?.GetValue<string>(),
            Hold = n["hold"]?.GetValue<bool>() ?? false,
            Held = n["held"]?.GetValue<bool>() ?? false,
        }).ToList();
        IconPaths = icons["paths"]!.AsObject().ToDictionary(kv => kv.Key, kv => kv.Value!.GetValue<string>());
    }

    /// <summary>The spec built into this library.</summary>
    public static Spec Load(Func<JsonNode, JsonNode>? editCommands = null)
    {
        var asm = typeof(Spec).Assembly;
        JsonNode Read(string name)
        {
            using var s = asm.GetManifestResourceStream(name) ?? throw new FileNotFoundException(name);
            return JsonNode.Parse(s)!;
        }
        var commands = Read("commands.json");
        if (editCommands != null) commands = editCommands(commands);
        return new Spec(Read("tokens.json"), commands, Read("icons.json"));
    }
}

/// <summary>A key as commands.json writes it ("Ctrl+Shift+Z", "[", "?", "Space"), in a form to compare key events with.</summary>
public readonly record struct KeyChord(bool Ctrl, bool Shift, bool Alt, string Name)
{
    static readonly Dictionary<string, string> Named = new() { ["Plus"] = "+", ["Space"] = "Space" };

    public static KeyChord Parse(string text)
    {
        var parts = text.Split('+', StringSplitOptions.RemoveEmptyEntries).ToList();
        if (text.EndsWith("++") || text == "+") parts.Add("+");
        var key = parts[^1];
        var mods = parts.Take(parts.Count - 1).Select(p => p.ToLowerInvariant()).ToHashSet();
        return Make(mods.Contains("ctrl"), mods.Contains("shift"), mods.Contains("alt"), Named.GetValueOrDefault(key, key));
    }

    static KeyChord Make(bool ctrl, bool shift, bool alt, string key) =>
        new(ctrl, shift, alt, key.Length == 1 ? key.ToLowerInvariant() : key);

    /// <summary>
    /// A key event as a chord. Printed symbols ("?", "[", "+") are compared by the symbol typed, with
    /// Shift left out, since Shift is how "?" and "+" are typed; letters and digits by the key.
    /// </summary>
    public static KeyChord? FromEvent(KeyEventArgs e)
    {
        bool ctrl = e.KeyModifiers.HasFlag(KeyModifiers.Control) || e.KeyModifiers.HasFlag(KeyModifiers.Meta);
        bool shift = e.KeyModifiers.HasFlag(KeyModifiers.Shift);
        bool alt = e.KeyModifiers.HasFlag(KeyModifiers.Alt);
        string? name = e.Key switch
        {
            >= Key.A and <= Key.Z => ((char)('a' + (e.Key - Key.A))).ToString(),
            >= Key.D0 and <= Key.D9 => ((char)('0' + (e.Key - Key.D0))).ToString(),
            >= Key.NumPad0 and <= Key.NumPad9 => ((char)('0' + (e.Key - Key.NumPad0))).ToString(),
            Key.Space => "Space",
            Key.Tab => "Tab",
            Key.Back => "Backspace",
            Key.Delete => "Delete",
            Key.LeftAlt or Key.RightAlt => "Alt",
            Key.Add => "+",
            Key.Subtract => "-",
            _ => null,
        };
        var sym = e.KeySymbol;
        if (name == null && sym is { Length: 1 } && !char.IsLetterOrDigit(sym[0]) && !char.IsControl(sym[0])) return Make(ctrl, false, alt, sym);
        name ??= e.Key switch
        {
            Key.OemOpenBrackets => "[", Key.OemCloseBrackets => "]", Key.OemMinus => "-", Key.OemPlus => shift ? "+" : "=",
            Key.OemQuestion => shift ? "?" : "/", _ => null,
        };
        if (name == null) return null;
        bool printed = name.Length == 1 && !char.IsLetterOrDigit(name[0]);
        return Make(ctrl, shift && !printed, alt && name != "Alt", name);
    }

    public static string Show(string text) => OperatingSystem.IsMacOS()
        ? text.Replace("Ctrl+", "⌘").Replace("Shift+", "⇧").Replace("Alt+", "⌥") : text;
}

/// <summary>The commands of one stage, with their keys parsed. Menus, buttons, tooltips, keys and the shortcuts list all read from here.</summary>
public sealed class CommandRegistry
{
    public Spec Spec { get; }
    public string Stage { get; }
    public IReadOnlyList<Command> All { get; }
    readonly Dictionary<string, Command> byId;
    readonly Dictionary<KeyChord, Command> byKey = [];
    public List<string> Clashes { get; } = [];

    public CommandRegistry(Spec spec, string stage)
    {
        Spec = spec; Stage = stage;
        All = spec.Commands.Where(c => Stages.AtStage(c.Stage, stage)).ToList();
        byId = All.ToDictionary(c => c.Id);
        foreach (var c in All)
            foreach (var k in c.Keys)
            {
                var chord = KeyChord.Parse(k);
                if (byKey.TryGetValue(chord, out var other)) Clashes.Add($"{k}: {other.Id} and {c.Id}");
                else byKey[chord] = c;
            }
    }

    public Command? Get(string id) => byId.GetValueOrDefault(id);
    public Command? ForChord(KeyChord chord) => byKey.GetValueOrDefault(chord);
    public IReadOnlyList<string> MenuNames() => Spec.Menus.Where(m => All.Any(c => c.Menu == m)).ToList();

    /// <summary>A menu's items in the file's order, with null where a separator goes.</summary>
    public IReadOnlyList<Command?> MenuItems(string menu, Func<Command, bool>? filter = null)
    {
        var items = All.Where(c => c.Menu == menu && (filter?.Invoke(c) ?? true)).OrderBy(c => c.Group).ToList();   // OrderBy is stable
        var outList = new List<Command?>();
        foreach (var c in items)
        {
            if (outList.Count > 0 && outList[^1]!.Group != c.Group) outList.Add(null);
            outList.Add(c);
        }
        return outList;
    }

    public string Tooltip(Command c) => c.Keys.Count > 0 ? $"{c.Label} ({KeyChord.Show(c.Keys[0])})" : c.Label;
}
