// Layer 5: the brush engine.
//
// Dabs are placed by distance along the path, and the distance left over is
// carried from one input segment to the next. Where the dabs land therefore does
// not depend on how the input was split into events ("segmentation invariance").
// Dabs within one stroke use a max blend on the stroke layer, so overlaps do not
// darken; the stroke's opacity is applied once, when the stroke is composited.
//
// Options that switch these choices off, for comparison and for tools that want them:
//   placement: 'distance' (default) | 'every-sample' | 'new-position'
//   blend:     'stroke' (default: max inside the stroke, opacity once) | 'flow' (each dab
//              source-over at `flow`, so overlaps build up) | 'wash' (each dab moves alpha
//              toward its own alpha by coverage × `flow`, never past it: Krita's Wash mode)
//   opacityFromPressure: dab alpha follows the pressure curve
//   airbrushRateHz: > 0 adds dabs at this rate, by sample time, even when the pen is still
//   spacing:   a fraction of the diameter (default 0.15), or 'auto': k·√diameter pixels
//              (Krita's auto spacing, k = autoSpacingK, 0.8 as in Krita's fallback brush),
//              which spaces small dabs further apart and big ones closer than any fixed fraction
import { Rect } from './surface.js';

export const curves = {
  linear: p => p,
  soft: p => Math.pow(p, 0.6),
  firm: p => Math.pow(p, 1.8),
};

export class BrushEngine {
  constructor(layers, options = {}) {
    this.layers = layers;
    this.set({ size: 12, minSizeFraction: 0.1, spacing: 0.15, color: [0.1, 0.1, 0.15, 1],
               opacity: 1, curve: curves.linear, placement: 'distance', blend: 'stroke', flow: 1,
               opacityFromPressure: false, airbrushRateHz: 0, autoSpacingK: 0.8, ...options });
    this.active = false;
  }

  set(options) { Object.assign(this, options); }

  // The distance from one dab to the next, in pixels, for a dab of diameter d.
  spacingFor(d) {
    if (this.spacing === 'auto') return this.autoSpacingK * (d < 1 ? d : Math.sqrt(d));
    return this.spacing * d;
  }

  diameterFor(pressure) {
    const p = this.curve(Math.min(1, Math.max(0, pressure)));
    return this.size * (this.minSizeFraction + (1 - this.minSizeFraction) * p);
  }

  begin(s) {
    this.active = true;
    this.last = s;
    this.carry = 0;              // distance travelled since the last dab
    this.bounds = Rect.empty();
    this.dabs = [];              // kept for tests
    this.layers.strokeOpacity = this.opacity;
    this.nextAirT = this.airbrushRateHz > 0 ? (s.t ?? 0) + 1e6 / this.airbrushRateHz : Infinity;
    this.#dab(s.x, s.y, s.pressure);
  }

  add(s) {
    if (!this.active) return;
    const a = this.last;
    this.#airbrush(a, s);
    if (this.placement === 'every-sample') { this.#dab(s.x, s.y, s.pressure); this.last = s; return; }
    if (this.placement === 'new-position') {
      const p = this.dabs[this.dabs.length - 1];
      if (s.x !== p.x || s.y !== p.y) this.#dab(s.x, s.y, s.pressure);
      this.last = s;
      return;
    }
    const dx = s.x - a.x, dy = s.y - a.y;
    const len = Math.hypot(dx, dy);
    let travelled = 0;
    while (true) {
      // Spacing from the pressure at the last dab, with a floor so tiny dabs do not stall.
      const spacing = Math.max(0.5, this.spacingFor(this.diameterFor(this.lastDabPressure)));
      const need = spacing - this.carry;
      if (travelled + need > len) break;
      travelled += need;
      const t = len > 0 ? travelled / len : 0;
      this.#dab(a.x + dx * t, a.y + dy * t, a.pressure + (s.pressure - a.pressure) * t);
    }
    this.carry += len - travelled;
    this.last = s;
  }

  // Discard the stroke in progress: nothing reaches the paint layer.
  cancel() {
    if (!this.active) return Rect.empty();
    this.active = false;
    this.layers.stroke.clear(this.bounds);
    this.layers.markDirty(this.bounds);
    return this.bounds;
  }

  // Release policy: the release sample is drawn only if it still has pressure. A
  // zero-pressure release (the normal case for a pen lifting) is where the pointer was
  // when contact was lost, not a point it drew; drawing to it paints a tail beyond the
  // last real contact. The stroke ends at the last sample with pressure.
  end(s = null) {
    if (!this.active) return Rect.empty();
    if (s && s.pressure > 0) this.add(s);
    this.active = false;
    this.layers.commitStroke(this.bounds);
    return this.bounds;
  }

  // Time-based dabs (airbrush): one dab per 1/rate seconds of sample time, at the
  // position interpolated for that moment. This is the one deliberate use of time in
  // the engine; it is off unless airbrushRateHz > 0.
  #airbrush(a, s) {
    if (!(this.airbrushRateHz > 0) || s.t === undefined) return;
    const step = 1e6 / this.airbrushRateHz;
    while (this.nextAirT <= s.t) {
      const u = s.t > a.t ? (this.nextAirT - a.t) / (s.t - a.t) : 1;
      const k = Math.min(1, Math.max(0, u));
      this.#dab(a.x + (s.x - a.x) * k, a.y + (s.y - a.y) * k, a.pressure + (s.pressure - a.pressure) * k, false);
      this.nextAirT += step;
    }
  }

  #dab(x, y, pressure, resetCarry = true) {
    const d = this.diameterFor(pressure);
    const p = this.curve(Math.min(1, Math.max(0, pressure)));
    // flow: the dab's alpha is flow (× pressure). stroke and wash: the dab's alpha is its
    // cap (pressure, or 1); wash approaches it at the rate `flow`, stroke jumps to it.
    const alpha = (this.blend === 'flow' ? this.flow : 1) * (this.opacityFromPressure ? p : 1);
    const color = [this.color[0], this.color[1], this.color[2], this.color[3] * alpha];
    const mode = { flow: 'over', wash: 'wash' }[this.blend] ?? 'max';
    const r = this.layers.stroke.stampDab(x, y, d, color, mode, this.flow);
    this.bounds = this.bounds.union(r);
    this.layers.markDirty(r);
    if (resetCarry) { this.lastDabPressure = pressure; this.carry = 0; }
    this.dabs.push({ x, y, d });
  }

  // Draw a whole recorded stroke. No clock, no DOM: just the samples in order.
  playStroke(samples) {
    const down = samples.filter(s => s.phase !== 'h' && s.phase !== 'x');
    if (!down.length) return Rect.empty();
    this.begin(down[0]);
    const last = down[down.length - 1];
    for (let i = 1; i < down.length - 1; i++) this.add(down[i]);
    // The last sample goes through end(), so the release policy applies to it.
    return down.length > 1 ? this.end(last) : this.end();
  }
}
