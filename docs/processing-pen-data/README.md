# Processing pen data

What happens to pen data between reading it from an API and drawing it. None of this is Windows-specific — it applies to any platform, with examples in C# and Swift.

The pressure and position paths have separate jobs.

- **[Pressure curves](pressure-curves/README.md)**: changing pressure before the brush uses it. The kinds of curve, how artists edit them, and how to check one without a pen, with a tested reference.
- **[Pressure Quantization](pressure-quantization.md)** — coarsening pressure to a fixed number of levels, to model what a lower-resolution pen feels like. The rounding rule matters more than the level count.
- **[Position Smoothing](position-smoothing.md)** — interpolation and smoothing of the path, which are different operations addressing different defects. Includes what Krita does, and a measurement showing that on quantized input, mild smoothing is *more* accurate than the raw data.
- **[From pen samples to a good stroke](pen-data-to-strokes.md)**: the whole path, in order, as the Mac painter does it, with the reference code and checks PS1 to PS4. Start here.
- [Freehand curve reconstruction](curve-reconstruction.md) keeps fast arcs smooth between samples, even when stabilization is off. Includes a portable circle test.

Keep these stages distinct from the input layer. A defect that looks like it belongs here is often a coordinate problem upstream — see [Framework Coordinate Conversion](../pen-input-on-windows/pipeline/5-desktop-to-canvas.md) before reaching for a filter.
