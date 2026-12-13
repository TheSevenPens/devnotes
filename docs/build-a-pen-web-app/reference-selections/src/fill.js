// The fill bucket: fill the area around a point with colour.
//
// The area is found on a *reference* picture: the current layer, or all visible layers
// (to fill flat colour on a layer under the lineart). Then three things make fills usable
// for real lineart:
//   tolerance   how different a pixel can be from the one tapped and still be filled
//   closeGaps   lines are drawn by hand and have small breaks. Treat breaks up to this
//               many pixels as closed: thicken the lines by half the gap, fill inside the
//               thickened lines, then grow the fill back by the same amount (but never
//               onto the lines themselves), so it reaches the real lines again
//   expand      anti-aliased lines have partly covered pixels at their edges, which differ
//               from the paper and are not filled, leaving a pale halo between fill and
//               line. Grow the fill by a pixel or two, under the line's soft edge
import { flood, matches, makeMask, grow } from './selection.js';

export function fillRegion(ref, w, h, x, y, { tolerance = 32, closeGaps = 0, expand = 0, selection = null } = {}) {
  const s = (y * w + x) * 4, seed = [ref[s], ref[s + 1], ref[s + 2], ref[s + 3]];
  const fillable = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) fillable[i] = matches(ref, i * 4, seed, tolerance) ? 1 : 0;
  let region;
  if (closeGaps > 0) {
    const r = Math.ceil(closeGaps / 2);
    // Thicken the barrier (everything not fillable) by r pixels.
    const barrier = makeMask(w, h); for (let i = 0; i < w * h; i++) barrier.m[i] = 1 - fillable[i];
    const thick = grow(barrier, r);
    const f = flood(w, h, x, y, i => thick.m[i] === 0);
    if (f.some(v => v)) {
      // Grow back by r, onto fillable pixels only.
      const m = makeMask(w, h); for (let i = 0; i < w * h; i++) m.m[i] = f[i];
      const back = grow(m, r);
      region = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) region[i] = back.m[i] > 0 && fillable[i] ? 1 : 0;
    }
  }
  if (!region) region = flood(w, h, x, y, i => fillable[i] === 1);   // no gap closing, or the tap was inside a thickened line
  const out = makeMask(w, h);
  for (let i = 0; i < w * h; i++) out.m[i] = region[i];
  const grown = expand > 0 ? grow(out, expand) : out;
  if (selection) for (let i = 0; i < w * h; i++) grown.m[i] *= selection.m[i];
  return grown;
}
