// Smudge and blender brushes: brushes that move paint instead of only adding it.
//
// The layer is 8-bit premultiplied RGBA, as in Part 2. A smudge brush cannot use Part 2's
// stroke mask (coverage, composited at the end), because each dab depends on what the
// earlier dabs did to the layer. So it works on the layer's pixels directly, dab by dab;
// undo saves the touched tiles before the stroke starts, as Part 2's does.
//
// The brush carries a small patch of paint, the size of the dab. At each dab:
//   1. Look at what is under the dab, before changing anything: `fresh`
//   2. Put the carried paint down:   layer = lerp(layer, carried, strength × dab coverage)
//   3. Pick up from `fresh`:          carried = lerp(fresh, carried, length)
// Picking up from what was there *before* this dab keeps the two settings independent:
// read after step 2, the layer already holds `strength` of the carried paint, so even
// length 0 would keep most of it at high strength.
// strength: how much of the carried paint goes down (pressure usually drives it).
// length:   how much of the carried paint it keeps from one dab to the next: 0 picks up
//           everything fresh each dab (short smears), near 1 drags color a long way.
// A blender also mixes some of the brush color into what it carries (wet paint).
//
// mode: 'smear' (the default) carries the patch as it is, so streaks and edges travel.
// 'dulling' (Krita's Dulling smudge) carries one color: the average of what is under the
// dab, weighted by the dab's coverage, and puts it down flat. Edges blur into that average
// instead of being dragged. It looks like oils, and costs one color instead of a patch.
//
// Mixing is done on premultiplied values. That way smudging paint into a transparent area
// drags color and alpha together, and never darkens it: transparent pixels have no
// color to mix in.

export function makeLayer(w, h) { return { w, h, px: new Uint8ClampedArray(w * h * 4) }; }
export function put(l, x, y, [r, g, b], a = 1) { l.px.set([r * a, g * a, b * a, a].map(v => Math.round(v * 255)), (y * l.w + x) * 4); }

// Coverage of a soft round dab at a pixel: 1 inside, falling to 0 over the last pixel.
export function cover(cx, cy, radius, x, y) {
  return Math.min(1, Math.max(0, radius + 0.5 - Math.hypot(x + 0.5 - cx, y + 0.5 - cy)));
}

export class SmudgeBrush {
  // sample: 'layer' picks up from the layer being painted; 'all' picks up from `source`,
  // a premultiplied Float32 picture of every visible layer (0..1), and puts paint on the
  // current layer only.
  constructor({ strength = 1, length = 0.8, sample = 'layer', source = null, blend = 0, color = [0, 0, 0], mode = 'smear' } = {}) {
    Object.assign(this, { strength, length, sample, source, blend, color, mode });
  }

  begin(layer, x, y, radius) { this.layer = layer; this.radius = radius; this.carried = this.#sample(x, y); }

  // One dab. `strength` (0..1) overrides the brush's for this dab, usually from pressure.
  dab(x, y, strength = this.strength) {
    const l = this.layer, r = this.radius, R = Math.ceil(r + 1), size = 2 * R + 1;
    const fresh = this.#sample(x, y);                // before this dab changes anything
    for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
      const px = Math.round(x) - R + i, py = Math.round(y) - R + j;
      if (px < 0 || py < 0 || px >= l.w || py >= l.h) continue;
      const k = strength * cover(x, y, r, px, py);
      if (!(k > 0)) continue;
      const q = (py * l.w + px) * 4, c = (j * size + i) * 4;
      for (let ch = 0; ch < 4; ch++) l.px[q + ch] = l.px[q + ch] + (this.carried[c + ch] * 255 - l.px[q + ch]) * k;
    }
    for (let i = 0; i < fresh.length; i++) this.carried[i] = fresh[i] + (this.carried[i] - fresh[i]) * this.length;
  }

  // What is under the dab, as a patch (premultiplied, 0..1), with the blender's color mixed in.
  #sample(x, y) {
    const l = this.layer, R = Math.ceil(this.radius + 1), size = 2 * R + 1, fresh = new Float32Array(size * size * 4);
    for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
      const px = Math.min(l.w - 1, Math.max(0, Math.round(x) - R + i)), py = Math.min(l.h - 1, Math.max(0, Math.round(y) - R + j));
      const q = (py * l.w + px) * 4, c = (j * size + i) * 4;
      for (let ch = 0; ch < 4; ch++) fresh[c + ch] = this.sample === 'all' ? this.source[q + ch] : l.px[q + ch] / 255;
      if (this.blend > 0) {
        // A blender: mix the brush color (opaque) into what it picks up.
        const b = this.blend, col = this.color;
        for (let ch = 0; ch < 3; ch++) fresh[c + ch] = fresh[c + ch] * (1 - b) + col[ch] * b;
        fresh[c + 3] = fresh[c + 3] * (1 - b) + b;
      }
    }
    if (this.mode === 'dulling') {
      // One color for the whole patch: the coverage-weighted average of what is under the dab.
      const avg = [0, 0, 0, 0]; let total = 0;
      for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
        const w = cover(x, y, this.radius, Math.round(x) - R + i, Math.round(y) - R + j); if (!(w > 0)) continue;
        const c = (j * size + i) * 4; total += w;
        for (let ch = 0; ch < 4; ch++) avg[ch] += fresh[c + ch] * w;
      }
      if (total > 0) for (let i = 0; i < fresh.length; i++) fresh[i] = avg[i % 4] / total;
    }
    return fresh;
  }
}
