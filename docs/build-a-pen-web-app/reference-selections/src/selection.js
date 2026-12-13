// Selections are masks: a Float32 value per document pixel, 1 inside, 0 outside, and in
// between at anti-aliased or feathered edges. Once made, every tool that changes pixels
// multiplies what it does by the selection, so nothing outside changes, and soft edges
// change partly.
//
// Shapes are turned into masks by supersampling: each pixel is tested at SS × SS points
// and the mask is the fraction inside. That gives anti-aliased edges for any shape,
// including a freehand lasso.

export const SS = 4;
export const makeMask = (w, h) => ({ w, h, m: new Float32Array(w * h) });

function rasterise(w, h, inside, aa = true) {
  const out = makeMask(w, h), n = aa ? SS : 1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let k = 0;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (inside(x + (i + 0.5) / n, y + (j + 0.5) / n)) k++;
    out.m[y * w + x] = k / (n * n);
  }
  return out;
}

// A rectangle: exact coverage of each pixel by the rectangle's area.
export function rect(w, h, x0, y0, x1, y1) {
  const out = makeMask(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const cx = Math.max(0, Math.min(x + 1, x1) - Math.max(x, x0)), cy = Math.max(0, Math.min(y + 1, y1) - Math.max(y, y0));
    out.m[y * w + x] = cx * cy;
  }
  return out;
}

export const ellipse = (w, h, cx, cy, rx, ry, aa = true) => rasterise(w, h, (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1, aa);

// A polygon (a lasso is one, with many points), filled by one of the two usual rules:
//   'nonzero'  a point is inside if the outline winds around it at all. Going round an
//              area twice still selects it, and a loop that crosses itself selects
//              everything it encloses.
//   'evenodd'  inside if a ray from it crosses the outline an odd number of times.
//              Going round twice deselects; the middle of a star is a hole.
export function polygon(w, h, pts, rule = 'nonzero', aa = true) {
  return rasterise(w, h, (x, y) => {
    let wind = 0, crossings = 0;
    for (let i = 0; i < pts.length; i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length];
      if ((ay <= y) !== (by <= y)) {
        const xi = ax + ((y - ay) * (bx - ax)) / (by - ay);
        if (xi > x) { crossings++; wind += by > ay ? 1 : -1; }
      }
    }
    return rule === 'evenodd' ? crossings % 2 === 1 : wind !== 0;
  }, aa);
}

// Combining a new shape with the selection there is.
export function combine(a, b, mode) {
  const out = makeMask(a.w, a.h);
  for (let i = 0; i < a.m.length; i++) {
    const x = a.m[i], y = b.m[i];
    out.m[i] = mode === 'replace' ? y : mode === 'add' ? Math.max(x, y) : mode === 'subtract' ? Math.min(x, 1 - y) : Math.min(x, y);
  }
  return out;
}
export const invert = a => ({ ...a, m: a.m.map(v => 1 - v) });

// Feather: soften the edge by about `radius` pixels: three box blurs in a row are close to
// a Gaussian blur, and each pass is cheap whatever the radius (a running sum).
export function feather(a, radius) {
  let m = a.m;
  const r = Math.max(1, Math.round(radius / Math.sqrt(3)));
  for (let pass = 0; pass < 3; pass++) m = boxBlur(boxBlur(m, a.w, a.h, r, true), a.w, a.h, r, false);
  return { ...a, m };
}
function boxBlur(src, w, h, r, horizontal) {
  const out = new Float32Array(src.length), n = horizontal ? w : h, lines = horizontal ? h : w;
  for (let l = 0; l < lines; l++) {
    const at = i => src[horizontal ? l * w + Math.min(n - 1, Math.max(0, i)) : Math.min(n - 1, Math.max(0, i)) * w + l];
    let sum = 0; for (let i = -r; i <= r; i++) sum += at(i);
    for (let i = 0; i < n; i++) {
      out[horizontal ? l * w + i : i * w + l] = sum / (2 * r + 1);
      sum += at(i + r + 1) - at(i - r);
    }
  }
  return out;
}

// Grow and shrink by n pixels: the largest (or smallest) value within a circle of radius n.
export function grow(a, n, shrink = false) {
  const out = makeMask(a.w, a.h), offs = [];
  for (let dy = -n; dy <= n; dy++) for (let dx = -n; dx <= n; dx++) if (dx * dx + dy * dy <= n * n + n) offs.push([dx, dy]);
  for (let y = 0; y < a.h; y++) for (let x = 0; x < a.w; x++) {
    let v = shrink ? 1 : 0;
    for (const [dx, dy] of offs) {
      const X = x + dx, Y = y + dy;
      const s = X < 0 || Y < 0 || X >= a.w || Y >= a.h ? 0 : a.m[Y * a.w + X];
      v = shrink ? Math.min(v, s) : Math.max(v, s);
    }
    out.m[y * a.w + x] = v;
  }
  return out;
}

// ---- matching colours: the magic wand, and the fill bucket's reference ------------------
// Two premultiplied 8-bit pixels match if no channel (alpha included) differs by more
// than the tolerance (0..255).
export function matches(px, i, seed, tolerance) {
  return Math.abs(px[i] - seed[0]) <= tolerance && Math.abs(px[i + 1] - seed[1]) <= tolerance &&
         Math.abs(px[i + 2] - seed[2]) <= tolerance && Math.abs(px[i + 3] - seed[3]) <= tolerance;
}

// The pixels connected to (x, y) for which ok(i) is true, as a Uint8Array (1 = in).
// A scanline flood fill with its own stack: no recursion, so a fill across a whole
// 4000 × 3000 document cannot overflow the call stack.
export function flood(w, h, x, y, ok) {
  const done = new Uint8Array(w * h), stack = [[x, y]];
  if (!ok(y * w + x)) return done;
  while (stack.length) {
    let [sx, sy] = stack.pop();
    let i = sy * w + sx;
    if (done[i]) continue;
    while (sx > 0 && !done[i - 1] && ok(i - 1)) { sx--; i--; }
    let up = false, down = false;
    for (; sx < w && !done[i] && ok(i); sx++, i++) {
      done[i] = 1;
      if (sy > 0) { const u = ok(i - w) && !done[i - w]; if (u && !up) stack.push([sx, sy - 1]); up = u; }
      if (sy < h - 1) { const d = ok(i + w) && !done[i + w]; if (d && !down) stack.push([sx, sy + 1]); down = d; }
    }
  }
  return done;
}

// The magic wand: select pixels like the one tapped. contiguous: only the area connected
// to it; otherwise every matching pixel in the picture.
export function magicWand(px, w, h, x, y, { tolerance = 32, contiguous = true } = {}) {
  const s = (y * w + x) * 4, seed = [px[s], px[s + 1], px[s + 2], px[s + 3]];
  const ok = i => matches(px, i * 4, seed, tolerance);
  const out = makeMask(w, h);
  if (contiguous) { const f = flood(w, h, x, y, ok); for (let i = 0; i < f.length; i++) out.m[i] = f[i]; }
  else for (let i = 0; i < w * h; i++) out.m[i] = ok(i) ? 1 : 0;
  return out;
}

// Painting through a selection: whatever coverage a tool computed is multiplied by the
// selection before it touches the layer. Here, painting a colour over premultiplied 8-bit
// pixels with a coverage mask.
export function paintThrough(layer, coverage, sel, [r, g, b]) {
  for (let i = 0; i < coverage.length; i++) {
    const a = coverage[i] * (sel ? sel.m[i] : 1);
    if (!(a > 0)) continue;
    const q = i * 4, k = 1 - a;
    layer.px[q] = r * 255 * a + layer.px[q] * k; layer.px[q + 1] = g * 255 * a + layer.px[q + 1] * k;
    layer.px[q + 2] = b * 255 * a + layer.px[q + 2] * k; layer.px[q + 3] = 255 * a + layer.px[q + 3] * k;
  }
}
