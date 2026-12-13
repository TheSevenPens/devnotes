// Brush tips and textures.
//
// A tip is a small greyscale image (0..1) stamped instead of a circle: scaled to the dab's
// size and turned to the dab's angle, by sampling it backwards (for each pixel of the dab,
// where in the tip does it come from?), with bilinear filtering, so it stays smooth at
// any size and angle.
//
// A texture is a pattern fixed to the document, like Part 2's paper grain: each dab's
// coverage is multiplied by it, at the document position, so it stays put when the view
// moves and does not turn with the dab.

export function makeTip(w, h, f) { const px = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px[y * w + x] = f((x + 0.5) / w, (y + 0.5) / h); return { w, h, px }; }

// A flat chisel: three times as wide as it is tall, with soft ends.
// A wedge: thick at one end, thin at the other, and heavier along one edge; not symmetric
// either way, so it shows when a copy is turned instead of mirrored.
export const wedge = () => makeTip(48, 16, (u, v) => Math.min(1, Math.max(0, (0.3 + 0.5 * u - v) * 16)) * Math.min(1, (0.5 - Math.abs(u - 0.5)) * 12));
export const chisel = () => makeTip(48, 16, (u, v) => Math.min(1, (0.5 - Math.abs(u - 0.5)) * 12) * Math.min(1, (0.5 - Math.abs(v - 0.5)) * 6));

function sampleTip(tip, u, v) {
  const x = u * tip.w - 0.5, y = v * tip.h - 0.5, x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const at = (i, j) => (i < 0 || j < 0 || i >= tip.w || j >= tip.h) ? 0 : tip.px[j * tip.w + i];
  return (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
}

// Stamp a tip into a coverage mask (Float32, w × h), keeping the larger coverage.
// size: the tip's width in document pixels; angle: radians, in the document.
// flip: draw the tip mirrored across its long axis (symmetry needs this, below).
export function stampTip(mask, w, h, tip, cx, cy, size, angle, { texture = null, flip = false } = {}) {
  const sw = size, sh = size * tip.h / tip.w, c = Math.cos(angle), s = Math.sin(angle), R = Math.hypot(sw, sh) / 2 + 1;
  for (let y = Math.max(0, Math.floor(cy - R)); y < Math.min(h, Math.ceil(cy + R)); y++)
    for (let x = Math.max(0, Math.floor(cx - R)); x < Math.min(w, Math.ceil(cx + R)); x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
      const u = (dx * c + dy * s) / sw + 0.5, v = (-dx * s + dy * c) / sh + 0.5;   // into the tip's own frame
      if (u < 0 || v < 0 || u > 1 || v > 1) continue;
      let k = sampleTip(tip, u, flip ? 1 - v : v);
      if (texture) k *= texture(x, y);
      const i = y * w + x;
      if (k > mask[i]) mask[i] = k;
    }
}

// A texture fixed to the document: horizontal canvas-weave stripes, as an example.
export const weave = (strength = 0.6) => (x, y) => 1 - strength * (((x >> 1) + (y >> 2)) % 2);
