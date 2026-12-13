// Transforms: moving, scaling, rotating and flipping a selection's pixels.
//
// The selection's pixels are lifted off the layer into a *floating* copy. While the artist
// drags, scales and turns it, every preview is drawn from that original copy with the
// whole transform so far, never from the last preview: quality is lost once, when the
// transform is applied, not once per drag. And because the original is kept, the floating
// pixels can go off the edge of the canvas and come back with nothing lost.
//
// Applying draws the transformed copy onto the layer once. Layers here have fixed edges
// (the document's), so anything outside is cut off: a known limitation, warned about
// before it happens (cutOff()).
//
// Pixels are premultiplied, and resampling works on premultiplied values, so soft and
// transparent edges keep their colour: no dark fringe where a red shape meets transparency.

// An affine transform as [a, b, c, d, e, f]: x' = a x + c y + e, y' = b x + d y + f.
// Built from a move, a scale, a turn and flips, about a pivot point (all in document
// pixels). A turn by a multiple of 90° uses exact 0 and ±1, so it is exact.
export function makeTransform({ dx = 0, dy = 0, scale = 1, scaleY = scale, angle = 0, flipH = false, flipV = false, px = 0, py = 0 } = {}) {
  const q = angle / (Math.PI / 2), exact = Math.abs(q - Math.round(q)) < 1e-9;
  const k = ((Math.round(q) % 4) + 4) % 4;
  const cos = exact ? [1, 0, -1, 0][k] : Math.cos(angle), sin = exact ? [0, 1, 0, -1][k] : Math.sin(angle);
  const sx = scale * (flipH ? -1 : 1), sy = scaleY * (flipV ? -1 : 1);
  const a = cos * sx, b = sin * sx, c = -sin * sy, d = cos * sy;
  return [a, b, c, d, px + dx - a * px - c * py, py + dy - b * px - d * py];
}
export function invertTransform([a, b, c, d, e, f]) {
  const det = a * d - b * c;
  return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det];
}

// Lift the selected pixels off a layer: the floating copy is layer × selection; the layer
// keeps layer × (1 − selection). Both premultiplied, so a soft selection edge splits each
// pixel cleanly between the two.
export function lift(layer, sel) {
  const { w, h } = layer, px = new Float32Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const s = sel ? sel.m[i] : 1;
    if (!(s > 0)) continue;
    for (let ch = 0; ch < 4; ch++) {
      const v = layer.px[i * 4 + ch] / 255;
      px[i * 4 + ch] = v * s;
      layer.px[i * 4 + ch] = Math.round(v * (1 - s) * 255);
    }
  }
  return { w, h, px };
}

// Read the floating copy at (u, v) in its own pixels, premultiplied, into out.
function sample(fl, u, v, mode, out) {
  const get = (x, y, ch) => (x < 0 || y < 0 || x >= fl.w || y >= fl.h) ? 0 : fl.px[(y * fl.w + x) * 4 + ch];
  if (mode === 'nearest') { const x = Math.floor(u), y = Math.floor(v); for (let ch = 0; ch < 4; ch++) out[ch] = get(x, y, ch); return out; }
  const x = u - 0.5, y = v - 0.5, x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  if (mode === 'bilinear') {
    for (let ch = 0; ch < 4; ch++)
      out[ch] = (get(x0, y0, ch) * (1 - fx) + get(x0 + 1, y0, ch) * fx) * (1 - fy) + (get(x0, y0 + 1, ch) * (1 - fx) + get(x0 + 1, y0 + 1, ch) * fx) * fy;
    return out;
  }
  // bicubic (Catmull-Rom): sharper than bilinear; can overshoot, so clamp, and keep each
  // colour channel no larger than alpha (it is premultiplied).
  const wgt = t => { const a = -0.5, t2 = t * t, t3 = t2 * t; return [a * (t3 - 2 * t2 + t), (a + 2) * t3 - (a + 3) * t2 + 1, -(a + 2) * t3 + (2 * a + 3) * t2 - a * t, -a * (t3 - t2)]; };
  const wx = wgt(fx), wy = wgt(fy);
  for (let ch = 0; ch < 4; ch++) {
    let s = 0;
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) s += get(x0 - 1 + i, y0 - 1 + j, ch) * wx[i] * wy[j];
    out[ch] = s;
  }
  out[3] = Math.min(1, Math.max(0, out[3]));
  for (let ch = 0; ch < 3; ch++) out[ch] = Math.min(out[3], Math.max(0, out[ch]));
  return out;
}

// Draw the floating copy, transformed by M, as a document-sized premultiplied picture.
// Sampled backwards: for each document pixel, where in the original does it come from?
export function render(fl, M, mode = 'bilinear') {
  const [a, b, c, d, e, f] = invertTransform(M), out = new Float32Array(fl.w * fl.h * 4), tmp = new Float32Array(4);
  for (let y = 0; y < fl.h; y++) for (let x = 0; x < fl.w; x++) {
    const X = x + 0.5, Y = y + 0.5;
    sample(fl, a * X + c * Y + e, b * X + d * Y + f, mode, tmp);
    out.set(tmp, (y * fl.w + x) * 4);
  }
  return out;
}

// How much of the floating paint would end up outside the document: the fraction of its
// alpha whose pixel centres land outside. Shown as a warning before applying.
export function cutOff(fl, M) {
  const [a, b, c, d, e, f] = M;
  let total = 0, out = 0;
  for (let y = 0; y < fl.h; y++) for (let x = 0; x < fl.w; x++) {
    const al = fl.px[(y * fl.w + x) * 4 + 3]; if (!(al > 0)) continue;
    const X = x + 0.5, Y = y + 0.5, u = a * X + c * Y + e, v = b * X + d * Y + f;
    total += al; if (u < 0 || v < 0 || u >= fl.w || v >= fl.h) out += al;
  }
  return total ? out / total : 0;
}

// Apply: put the transformed copy onto the layer (source over), once.
export function apply(layer, fl, M, mode = 'bilinear') {
  const pic = render(fl, M, mode);
  for (let i = 0; i < layer.w * layer.h; i++) {
    const sa = pic[i * 4 + 3]; if (!(sa > 0)) continue;
    for (let ch = 0; ch < 4; ch++) layer.px[i * 4 + ch] = Math.round(pic[i * 4 + ch] * 255 + layer.px[i * 4 + ch] * (1 - sa));
  }
}
