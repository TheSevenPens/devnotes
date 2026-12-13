// Draws a recorded stroke with a curve, so the curve's effect can be seen and checked
// without a pen. The same function draws the "before" (straight curve) and the "after".
//
// Width follows the curved pressure: diameter = maxWidth × curve(pressure). A curved
// pressure of 0 puts down no ink at all (it is the dead zone), so a stroke that dips
// into the dead zone shows a gap, not a thin connecting line.
//
// Dabs are spaced by distance along the stroke, with the leftover distance carried from
// one sample to the next ("Build a pen web app", Layer 5), and pressure is interpolated
// between samples by distance.
import { curveAt } from './curves.js';

export async function loadStroke(url) {
  const data = await (await fetch(url)).json();
  return { ...data, samples: data.points.map(([x, y, pressure, arrived]) => ({ x, y, pressure, arrived })) };
}

// Scale and centre the stroke's points into a box of width × height, with a margin.
export function fitSamples(samples, width, height, margin) {
  const xs = samples.map(s => s.x), ys = samples.map(s => s.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const k = Math.min((width - 2 * margin) / Math.max(1, x1 - x0), (height - 2 * margin) / Math.max(1, y1 - y0));
  const ox = (width - (x1 - x0) * k) / 2 - x0 * k, oy = (height - (y1 - y0) * k) / 2 - y0 * k;
  return samples.map(s => ({ ...s, x: s.x * k + ox, y: s.y * k + oy }));
}

// The dabs a stroke makes with a curve: [{ x, y, input, output, diameter }].
export function strokeDabs(samples, curve, { maxWidth = 20, spacing = 0.15 } = {}) {
  const dabs = [];
  const dab = (x, y, input) => {
    const output = curveAt(curve, input);
    dabs.push({ x, y, input, output, diameter: maxWidth * output });
  };
  if (!samples.length) return dabs;
  dab(samples[0].x, samples[0].y, samples[0].pressure);
  let carry = 0;
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1], b = samples[i];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    // Spacing follows the full-pressure size, so a light section is not packed with dabs.
    const step = Math.max(0.5, spacing * maxWidth);
    let d = step - carry;
    while (d <= len) {
      const t = d / len;
      dab(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.pressure + (b.pressure - a.pressure) * t);
      d += step;
    }
    carry = len - (d - step);
  }
  return dabs;
}

// Draw dabs as filled circles. (Canvas 2D is fine for a preview; the guide's own
// rasteriser is in Layer 1.) Dabs with no diameter draw nothing.
export function drawDabs(ctx, dabs, color = '#1d2433') {
  ctx.fillStyle = color;
  for (const d of dabs) {
    if (!(d.diameter > 0)) continue;
    ctx.beginPath();
    ctx.arc(d.x, d.y, Math.max(0.25, d.diameter / 2), 0, Math.PI * 2);
    ctx.fill();
  }
}
