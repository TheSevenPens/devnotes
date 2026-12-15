// Layer 1: the surface. A pixel buffer that this code owns completely.
//
// Pixels are premultiplied RGBA in a Float32Array, values 0..1. Every drawing
// operation is written here in JavaScript, not delegated to canvas 2D, so the
// result is the same in every browser and on every GPU. That is what lets the
// self-test compare pixels against expected values.
//
// Pixel (i, j) covers the square [i, i+1) x [j, j+1). Its centre is (i+0.5, j+0.5).

export class Rect {
  constructor(x0, y0, x1, y1) { this.x0 = x0; this.y0 = y0; this.x1 = x1; this.y1 = y1; }
  static empty() { return new Rect(Infinity, Infinity, -Infinity, -Infinity); }
  get isEmpty() { return this.x1 <= this.x0 || this.y1 <= this.y0; }
  union(r) {
    return new Rect(Math.min(this.x0, r.x0), Math.min(this.y0, r.y0),
                    Math.max(this.x1, r.x1), Math.max(this.y1, r.y1));
  }
  clampTo(w, h) {
    return new Rect(Math.max(0, Math.floor(this.x0)), Math.max(0, Math.floor(this.y0)),
                    Math.min(w, Math.ceil(this.x1)), Math.min(h, Math.ceil(this.y1)));
  }
}

export class Surface {
  constructor(width, height) {
    if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0)
      throw new Error(`Surface size must be positive integers, got ${width}x${height}`);
    this.width = width;
    this.height = height;
    this.px = new Float32Array(width * height * 4);
  }

  // A new surface of at least this size, with this one's pixels at the same positions.
  grownTo(width, height) {
    const out = new Surface(Math.max(width, this.width), Math.max(height, this.height));
    for (let y = 0; y < this.height; y++)
      out.px.set(this.px.subarray(y * this.width * 4, (y + 1) * this.width * 4), y * out.width * 4);
    return out;
  }

  clear(rect = null) {
    if (!rect) { this.px.fill(0); return; }
    const r = rect.clampTo(this.width, this.height);
    for (let y = r.y0; y < r.y1; y++)
      this.px.fill(0, (y * this.width + r.x0) * 4, (y * this.width + r.x1) * 4);
  }

  get(x, y) {
    const i = (y * this.width + x) * 4;
    return [this.px[i], this.px[i + 1], this.px[i + 2], this.px[i + 3]];
  }

  // Source-over one premultiplied color onto a pixel, scaled by coverage 0..1.
  blendPixel(i, r, g, b, a, coverage) {
    const k = coverage;
    const sa = a * k, inv = 1 - sa, p = this.px;
    p[i] = r * k + p[i] * inv;
    p[i + 1] = g * k + p[i + 1] * inv;
    p[i + 2] = b * k + p[i + 2] * inv;
    p[i + 3] = sa + p[i + 3] * inv;
  }

  // Keep whichever coverage is larger. Used for dabs within one stroke so that
  // overlapping dabs do not build up opacity.
  maxPixel(i, r, g, b, a, coverage) {
    const sa = a * coverage, p = this.px;
    if (sa <= p[i + 3]) return;
    p[i] = r * coverage; p[i + 1] = g * coverage; p[i + 2] = b * coverage; p[i + 3] = sa;
  }

  // Move alpha toward this dab's own alpha (its cap), by coverage × rate, and never past
  // it: Krita's "alpha darken" (Wash mode) and Moko's opacity envelope. Every dab in a
  // stroke has one color, so color follows alpha. A pixel already above the cap is left alone.
  washPixel(i, r, g, b, a, coverage, rate) {
    const p = this.px, pa = p[i + 3];
    if (!(a > pa)) return;
    const na = pa + (a - pa) * coverage * rate, k = na / a;
    p[i] = r * k; p[i + 1] = g * k; p[i + 2] = b * k; p[i + 3] = na;
  }

  // Axis-aligned rectangle with exact fractional coverage on its edges.
  fillRect(x, y, w, h, color) {
    const [r, g, b, a] = premultiply(color);
    const bounds = new Rect(x, y, x + w, y + h).clampTo(this.width, this.height);
    for (let py = bounds.y0; py < bounds.y1; py++) {
      const cy = Math.min(py + 1, y + h) - Math.max(py, y);
      for (let px = bounds.x0; px < bounds.x1; px++) {
        const cx = Math.min(px + 1, x + w) - Math.max(px, x);
        const c = cx * cy;
        if (c > 0) this.blendPixel((py * this.width + px) * 4, r, g, b, a, c);
      }
    }
    return bounds;
  }

  // A line of the given width with round ends (a capsule). Coverage at each
  // pixel centre is 0.5 + halfWidth - distance, clamped to 0..1: a one-pixel ramp.
  strokeSegment(x0, y0, x1, y1, width, color, mode = 'over', rate = 1) {
    const [r, g, b, a] = premultiply(color);
    const hw = width / 2;
    const bounds = new Rect(Math.min(x0, x1) - hw - 1, Math.min(y0, y1) - hw - 1,
                            Math.max(x0, x1) + hw + 1, Math.max(y0, y1) + hw + 1)
      .clampTo(this.width, this.height);
    const dx = x1 - x0, dy = y1 - y0, len2 = dx * dx + dy * dy;
    for (let py = bounds.y0; py < bounds.y1; py++) {
      for (let px = bounds.x0; px < bounds.x1; px++) {
        const cx = px + 0.5, cy = py + 0.5;
        let t = len2 > 0 ? ((cx - x0) * dx + (cy - y0) * dy) / len2 : 0;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const ex = cx - (x0 + t * dx), ey = cy - (y0 + t * dy);
        const c = clamp01(hw + 0.5 - Math.sqrt(ex * ex + ey * ey));
        if (c <= 0) continue;
        const i = (py * this.width + px) * 4;
        if (mode === 'max') this.maxPixel(i, r, g, b, a, c);
        else if (mode === 'wash') this.washPixel(i, r, g, b, a, c, rate);
        else this.blendPixel(i, r, g, b, a, c);
      }
    }
    return bounds;
  }

  // A round dab is a zero-length capsule.
  stampDab(x, y, diameter, color, mode = 'over', rate = 1) {
    return this.strokeSegment(x, y, x, y, diameter, color, mode, rate);
  }

  // A circle outline, for the brush preview on the overlay layer.
  strokeCircle(cx, cy, radius, width, color) {
    const [r, g, b, a] = premultiply(color);
    const hw = width / 2, ext = radius + hw + 1;
    const bounds = new Rect(cx - ext, cy - ext, cx + ext, cy + ext).clampTo(this.width, this.height);
    for (let py = bounds.y0; py < bounds.y1; py++) {
      for (let px = bounds.x0; px < bounds.x1; px++) {
        const d = Math.hypot(px + 0.5 - cx, py + 0.5 - cy);
        const c = clamp01(hw + 0.5 - Math.abs(d - radius));
        if (c > 0) this.blendPixel((py * this.width + px) * 4, r, g, b, a, c);
      }
    }
    return bounds;
  }

  // Composite another surface of the same size onto this one, source-over, in a rect.
  compositeFrom(src, rect, opacity = 1) {
    const r = rect.clampTo(this.width, this.height), p = this.px, s = src.px;
    for (let y = r.y0; y < r.y1; y++) {
      for (let i = (y * this.width + r.x0) * 4, end = (y * this.width + r.x1) * 4; i < end; i += 4) {
        const sa = s[i + 3] * opacity;
        if (sa === 0) continue;
        const inv = 1 - sa;
        p[i] = s[i] * opacity + p[i] * inv;
        p[i + 1] = s[i + 1] * opacity + p[i + 1] * inv;
        p[i + 2] = s[i + 2] * opacity + p[i + 2] * inv;
        p[i + 3] = sa + p[i + 3] * inv;
      }
    }
  }

  copyFrom(src, rect) {
    const r = rect.clampTo(this.width, this.height);
    for (let y = r.y0; y < r.y1; y++) {
      const a = (y * this.width + r.x0) * 4, b = (y * this.width + r.x1) * 4;
      this.px.set(src.px.subarray(a, b), a);
    }
  }

  // Convert a region to 8-bit straight (non-premultiplied) RGBA, which is what ImageData holds.
  toImageData(rect) {
    const r = rect.clampTo(this.width, this.height);
    const w = r.x1 - r.x0, h = r.y1 - r.y0;
    const out = new ImageData(w, h), d = out.data, p = this.px;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = ((r.y0 + y) * this.width + r.x0 + x) * 4, o = (y * w + x) * 4;
        const a = p[i + 3];
        if (a > 0) {
          d[o] = Math.round(p[i] / a * 255);
          d[o + 1] = Math.round(p[i + 1] / a * 255);
          d[o + 2] = Math.round(p[i + 2] / a * 255);
        }
        d[o + 3] = Math.round(a * 255);
      }
    }
    return { imageData: out, x: r.x0, y: r.y0 };
  }
}

export function premultiply([r, g, b, a]) { return [r * a, g * a, b * a, a]; }
export function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
