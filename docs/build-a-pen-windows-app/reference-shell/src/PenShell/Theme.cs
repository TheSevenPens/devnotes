// The themes: one brush per color name in tokens.json, whose colors change when the theme does,
// and the styles of the shell's own controls, which use only those brushes and the token sizes.
using Avalonia;
using Avalonia.Controls;
using Avalonia.Controls.Presenters;
using Avalonia.Controls.Documents;
using Avalonia.Controls.Primitives;
using Avalonia.Controls.Shapes;
using Path = Avalonia.Controls.Shapes.Path;
using Avalonia.Controls.Templates;
using Avalonia.Input;
using Avalonia.Layout;
using Avalonia.Media;
using Avalonia.Styling;

namespace PenShell;

public sealed class Palette
{
    readonly Tokens tokens;
    readonly Dictionary<string, SolidColorBrush> brushes = [];
    public string Theme { get; private set; } = "dark";

    public Palette(Tokens tokens)
    {
        this.tokens = tokens;
        foreach (var name in tokens.ColorNames) brushes[name] = new SolidColorBrush(tokens.Color("dark", name));
    }

    public SolidColorBrush this[string name] => brushes[name];

    /// <summary>Sets every brush to the theme's color. Controls hold the brushes, so they follow.</summary>
    public void Apply(string theme)
    {
        Theme = theme;
        foreach (var (name, brush) in brushes) brush.Color = tokens.Color(theme, name);
    }
}

public static class ShellStyles
{
    /// <summary>A button drawn as a plain box: background, border and content. Used for icon buttons, menu items, tabs and text buttons.</summary>
    public static readonly FuncControlTemplate<Button> Flat = new((b, scope) => new Border
    {
        Name = "bg",
        [!Border.BackgroundProperty] = b[!TemplatedControl.BackgroundProperty],
        [!Border.BorderBrushProperty] = b[!TemplatedControl.BorderBrushProperty],
        [!Border.BorderThicknessProperty] = b[!TemplatedControl.BorderThicknessProperty],
        [!Border.CornerRadiusProperty] = b[!TemplatedControl.CornerRadiusProperty],
        Child = new ContentPresenter
        {
            Name = "PART_ContentPresenter",
            // Local values, so the Fluent theme's Button styles (which reach into a template's
            // PART_ContentPresenter) cannot paint over this plain box.
            Background = Brushes.Transparent, BorderThickness = new Thickness(0),
            [!ContentPresenter.ForegroundProperty] = b[!TemplatedControl.ForegroundProperty],
            [!ContentPresenter.ContentProperty] = b[!ContentControl.ContentProperty],
            [!ContentPresenter.PaddingProperty] = b[!TemplatedControl.PaddingProperty],
            [!ContentPresenter.HorizontalContentAlignmentProperty] = b[!ContentControl.HorizontalContentAlignmentProperty],
            [!ContentPresenter.VerticalContentAlignmentProperty] = b[!ContentControl.VerticalContentAlignmentProperty],
        }.RegisterInNameScope(scope),
    }.RegisterInNameScope(scope));

    public static Styles Build(Palette p, Tokens t)
    {
        var s = new Styles();
        void Add(Func<Selector?, Selector> sel, params (AvaloniaProperty prop, object value)[] setters)
        {
            var style = new Style(sel);
            foreach (var (prop, value) in setters) style.Setters.Add(new Setter(prop, value));
            s.Add(style);
        }
        var r = new CornerRadius(t.Size("spacing.radius"));

        Add(x => x.OfType<Button>().Class("flat"),
            ((AvaloniaProperty)TemplatedControl.TemplateProperty, (object)Flat), (TemplatedControl.BackgroundProperty, Brushes.Transparent),
            (TemplatedControl.BorderBrushProperty, Brushes.Transparent), (TemplatedControl.BorderThicknessProperty, new Thickness(1)),
            (TemplatedControl.CornerRadiusProperty, r), (TemplatedControl.ForegroundProperty, p["text"]), (TemplatedControl.PaddingProperty, new Thickness(0)),
            (ContentControl.HorizontalContentAlignmentProperty, HorizontalAlignment.Center), (ContentControl.VerticalContentAlignmentProperty, VerticalAlignment.Center),
            (InputElement.FocusableProperty, true), (Control.FocusAdornerProperty, null!));
        Add(x => x.OfType<Button>().Class("flat").Class(":pointerover"), (TemplatedControl.BackgroundProperty, p["hover"]));
        Add(x => x.OfType<Button>().Class("flat").Class("pressed"), (TemplatedControl.BackgroundProperty, p["selected"]), (TemplatedControl.BorderBrushProperty, p["accent"]));
        Add(x => x.OfType<Button>().Class("flat").Class(":focus-visible"), (TemplatedControl.BorderBrushProperty, p["focus"]));
        Add(x => x.OfType<Button>().Class("flat").Class(":disabled"), (Visual.OpacityProperty, 0.4));
        Add(x => x.OfType<Button>().Class("flat").Class("active"), (TemplatedControl.BackgroundProperty, p["hover"]));
        Add(x => x.OfType<Button>().Class("text"), (TemplatedControl.PaddingProperty, new Thickness(8, 0)), (TemplatedControl.BorderBrushProperty, p["border"]));
        Add(x => x.OfType<Button>().Class("default"), (TemplatedControl.BackgroundProperty, p["accent"]), (TemplatedControl.ForegroundProperty, p["accentText"]));
        Add(x => x.OfType<Button>().Class("link"), (TemplatedControl.ForegroundProperty, p["accent"]), (TemplatedControl.PaddingProperty, new Thickness(2, 0)), (TemplatedControl.FontSizeProperty, t.Size("text.small")));
        Add(x => x.OfType<Button>().Class("menu-item"), (ContentControl.HorizontalContentAlignmentProperty, HorizontalAlignment.Stretch),
            (TemplatedControl.CornerRadiusProperty, new CornerRadius(0)), (TemplatedControl.BorderThicknessProperty, new Thickness(0)));
        Add(x => x.OfType<Button>().Class("tab"), (ContentControl.HorizontalContentAlignmentProperty, HorizontalAlignment.Stretch),
            (TemplatedControl.CornerRadiusProperty, new CornerRadius(0)), (TemplatedControl.BorderThicknessProperty, new Thickness(0, 0, 1, 2)),
            (TemplatedControl.BorderBrushProperty, p["border"]));
        Add(x => x.OfType<Button>().Class("tab").Class("selected"), (TemplatedControl.BackgroundProperty, p["bg"]),
            (TemplatedControl.BorderBrushProperty, new SolidColorBrush(Colors.Transparent)));

        // Plain controls from the Fluent theme, sized to the tokens.
        double h = t.Size("controls.height");
        Add(x => x.OfType<TextBox>().Class("field"), (Layoutable.MinHeightProperty, h), (Layoutable.HeightProperty, h),
            (TemplatedControl.PaddingProperty, new Thickness(4, 0)), (TemplatedControl.FontSizeProperty, t.Size("text.body")),
            (TextBox.VerticalContentAlignmentProperty, VerticalAlignment.Center), (Layoutable.MinWidthProperty, 0.0),
            (TemplatedControl.BackgroundProperty, p["bg"]), (TemplatedControl.BorderBrushProperty, p["border"]), (TemplatedControl.ForegroundProperty, p["text"]));
        Add(x => x.OfType<TextBox>().Class("num"), (TextBox.TextAlignmentProperty, TextAlignment.Right), (TemplatedControl.FontFeaturesProperty, FontFeatureCollection.Parse("tnum")));
        Add(x => x.OfType<ComboBox>().Class("field"), (Layoutable.MinHeightProperty, h), (Layoutable.HeightProperty, h),
            (TemplatedControl.PaddingProperty, new Thickness(6, 0, 0, 0)), (TemplatedControl.FontSizeProperty, t.Size("text.body")), (Layoutable.MinWidthProperty, 0.0),
            (TemplatedControl.BackgroundProperty, p["bg"]), (TemplatedControl.BorderBrushProperty, p["border"]), (TemplatedControl.ForegroundProperty, p["text"]));
        Add(x => x.OfType<Slider>(), (Layoutable.MinHeightProperty, 0.0), (Layoutable.HeightProperty, h), (Layoutable.MinWidthProperty, 0.0),
            (TemplatedControl.ForegroundProperty, p["accent"]));
        Add(x => x.OfType<CheckBox>(), (Layoutable.MinHeightProperty, 0.0), (TemplatedControl.PaddingProperty, new Thickness(0)), (Layoutable.MinWidthProperty, 0.0));
        Add(x => x.OfType<TextBlock>().Class("muted"), (TextBlock.ForegroundProperty, p["textMuted"]));
        Add(x => x.OfType<ToolTip>(), (TemplatedControl.FontSizeProperty, t.Size("text.small")));
        return s;
    }

    /// <summary>The Fluent theme's own sizes for the plain controls it draws, set to the tokens.</summary>
    public static ResourceDictionary Resources(Palette p, Tokens t, bool sliderMargins = true)
    {
        double thumb = t.Size("controls.sliderThumb"), h = t.Size("controls.height");
        var d = new ResourceDictionary
        {
            ["SliderHorizontalHeight"] = h,
            ["SliderHorizontalThumbWidth"] = thumb, ["SliderHorizontalThumbHeight"] = thumb,
            ["SliderThumbCornerRadius"] = new CornerRadius(thumb / 2),
            ["SliderTrackThemeHeight"] = t.Size("controls.sliderTrack"),
            ["SliderTopHeaderMargin"] = new Thickness(0),
            ["SliderTrackValueFill"] = p["accent"], ["SliderTrackValueFillPointerOver"] = p["accent"], ["SliderTrackValueFillPressed"] = p["accent"],
            ["SliderThumbBackground"] = p["accent"], ["SliderThumbBackgroundPointerOver"] = p["accent"], ["SliderThumbBackgroundPressed"] = p["accent"],
            ["SliderTrackFill"] = p["border"], ["SliderTrackFillPointerOver"] = p["border"], ["SliderTrackFillPressed"] = p["border"],
        };
        // Fluent's slider puts 15 above and 15 below the thumb's row (SliderPreContentMargin and
        // SliderPostContentMargin). In a control 24 high that pushes the track 9 below the middle
        // and cuts the thumb's bottom off (devnotes #159). Split what the thumb leaves evenly instead.
        if (sliderMargins)
        {
            var m = new GridLength(Math.Max(0, (h - thumb) / 2));
            d["SliderPreContentMargin"] = m; d["SliderPostContentMargin"] = m;
        }
        return d;
    }
}

/// <summary>The icons of icons.json, drawn as 1.8-unit strokes on a 24-unit grid in the text color.</summary>
public static class Icons
{
    static IReadOnlyDictionary<string, string> paths = new Dictionary<string, string>();
    static readonly Dictionary<string, Geometry> geometry = [];
    public static void Init(Spec spec) { paths = spec.IconPaths; geometry.Clear(); }

    public static Geometry GeometryOf(string name)
    {
        if (!geometry.TryGetValue(name, out var g))
            geometry[name] = g = Geometry.Parse(paths.TryGetValue(name, out var d) ? d : throw new KeyNotFoundException($"no icon \"{name}\""));
        return g;
    }

    public static Control Make(string name, double size = 16)
    {
        var path = new Path
        {
            Data = GeometryOf(name), StrokeThickness = 1.8, StrokeLineCap = PenLineCap.Round, StrokeJoin = PenLineJoin.Round,
            Width = 24, Height = 24,
        };
        path[!Shape.StrokeProperty] = path[!TextElement.ForegroundProperty];
        return new Viewbox { Width = size, Height = size, Child = new Canvas { Width = 24, Height = 24, Children = { path } }, IsHitTestVisible = false };
    }
}
