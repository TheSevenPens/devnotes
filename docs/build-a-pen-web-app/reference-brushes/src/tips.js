// Brush tips and textures.
//
// A tip is a small greyscale image (0..1) stamped instead of a circle: scaled to the dab's
// size and turned to the dab's angle, by sampling it backwards (for each pixel of the dab,
// where in the tip does it come from?), with bilinear filtering, so it stays smooth at
// any size and angle.
//
// Shrunk well below its own size, a tip with fine grain aliases: each document pixel reads
// one texel out of many, so the grain breaks into holes and specks that change from dab to
// dab. So a tip keeps a mip chain (each level half the size of the one before, by averaging
// 2 × 2 texels), and a dab reads the level that matches how many texels fall in one of its
// pixels, blending the two nearest. Moko does the same in its dab shader. At full size or
// larger, level 0 is read and nothing changes.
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

function sampleLevel(tip, u, v) {
  const x = u * tip.w - 0.5, y = v * tip.h - 0.5, x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const at = (i, j) => (i < 0 || j < 0 || i >= tip.w || j >= tip.h) ? 0 : tip.px[j * tip.w + i];
  return (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
}

// The mip chain, built once per tip: level 0 is the tip, each next level averages 2 × 2
// texels of the one before (an odd edge repeats its last texel), down to 1 × 1.
export function mips(tip) {
  if (tip.levels) return tip.levels;
  const levels = [tip];
  for (let l = tip; l.w > 1 || l.h > 1;) {
    const w = Math.max(1, l.w >> 1), h = Math.max(1, l.h >> 1), px = new Float32Array(w * h);
    const at = (i, j) => l.px[Math.min(j, l.h - 1) * l.w + Math.min(i, l.w - 1)];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++)
      px[y * w + x] = (at(2 * x, 2 * y) + at(2 * x + 1, 2 * y) + at(2 * x, 2 * y + 1) + at(2 * x + 1, 2 * y + 1)) / 4;
    l = { w, h, px };
    levels.push(l);
  }
  return (tip.levels = levels);
}

// Read the tip at (u, v) for a dab where `footprint` texels fall in one document pixel.
function sampleTip(tip, u, v, footprint = 1) {
  const lod = Math.log2(Math.max(1, footprint));
  if (lod === 0) return sampleLevel(tip, u, v);
  const levels = mips(tip), l0 = Math.min(levels.length - 1, Math.floor(lod)), l1 = Math.min(levels.length - 1, l0 + 1), f = lod - Math.floor(lod);
  return sampleLevel(levels[l0], u, v) * (1 - f) + sampleLevel(levels[l1], u, v) * f;
}

// Stamp a tip into a coverage mask (Float32, w × h), keeping the larger coverage.
// size: the tip's width in document pixels; angle: radians, in the document.
// flip: draw the tip mirrored across its long axis (symmetry needs this, below).
// mip: read the mip level that matches the dab's size (default); false reads level 0 only.
export function stampTip(mask, w, h, tip, cx, cy, size, angle, { texture = null, flip = false, mip = true } = {}) {
  const sw = size, sh = size * tip.h / tip.w, c = Math.cos(angle), s = Math.sin(angle), R = Math.hypot(sw, sh) / 2 + 1;
  const footprint = mip ? tip.w / sw : 1;   // texels per document pixel; the tip keeps its aspect
  for (let y = Math.max(0, Math.floor(cy - R)); y < Math.min(h, Math.ceil(cy + R)); y++)
    for (let x = Math.max(0, Math.floor(cx - R)); x < Math.min(w, Math.ceil(cx + R)); x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
      const u = (dx * c + dy * s) / sw + 0.5, v = (-dx * s + dy * c) / sh + 0.5;   // into the tip's own frame
      if (u < 0 || v < 0 || u > 1 || v > 1) continue;
      let k = sampleTip(tip, u, flip ? 1 - v : v, footprint);
      if (texture) k *= texture(x, y);
      const i = y * w + x;
      if (k > mask[i]) mask[i] = k;
    }
}

// A tip of fine grain: one-texel specks, half of them on, from a fixed hash (no Math.random).
export const grain = (n = 128) => makeTip(n, n, (u, v) => { const x = Math.floor(u * n), y = Math.floor(v * n); let t = Math.imul(x, 374761393) + Math.imul(y, 668265263); t = Math.imul(t ^ (t >>> 13), 1274126177); return ((t ^ (t >>> 16)) >>> 0) % 2; });

// A texture fixed to the document: horizontal canvas-weave stripes, as an example.
export const weave = (strength = 0.6) => (x, y) => 1 - strength * (((x >> 1) + (y >> 2)) % 2);
