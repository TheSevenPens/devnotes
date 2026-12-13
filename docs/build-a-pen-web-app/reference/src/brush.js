// Layer 5: the brush engine.
//
// Dabs are placed by distance along the path, and the distance left over is
// carried from one input segment to the next. Where the dabs land therefore does
// not depend on how the input was split into events ("segmentation invariance").
// Dabs within one stroke use a max blend on the stroke layer, so overlaps do not
// darken; the stroke's opacity is applied once, when the stroke is composited.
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
               opacity: 1, curve: curves.linear, ...options });
    this.active = false;
  }

  set(options) { Object.assign(this, options); }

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
    this.#dab(s.x, s.y, s.pressure);
  }

  add(s) {
    if (!this.active) return;
    const a = this.last;
    const dx = s.x - a.x, dy = s.y - a.y;
    const len = Math.hypot(dx, dy);
    let travelled = 0;
    while (true) {
      // Spacing from the pressure at the last dab, with a floor so tiny dabs do not stall.
      const spacing = Math.max(0.5, this.spacing * this.diameterFor(this.lastDabPressure));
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

  #dab(x, y, pressure) {
    const d = this.diameterFor(pressure);
    const r = this.layers.stroke.stampDab(x, y, d, this.color, 'max');
    this.bounds = this.bounds.union(r);
    this.layers.markDirty(r);
    this.lastDabPressure = pressure;
    this.carry = 0;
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
