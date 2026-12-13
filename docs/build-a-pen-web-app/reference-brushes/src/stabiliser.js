// A stabiliser ("lazy brush", "rope"): the brush point follows the pen only once the pen
// is more than `distance` screen pixels away, as if pulled on a string of that length.
// Wobbles smaller than the string never reach the brush, so lines come out very steady;
// the price is that the brush lags behind the pen by up to the string's length.
//
// Part 2's smoothing is different: it averages recent samples, so it reduces wobble by a
// fraction and lags by a time. The two can be used together.
//
// Positions are in screen pixels: the string should feel the same at any zoom. Convert
// to the document afterwards.

export class Stabiliser {
  constructor({ distance = 20, catchUp = true } = {}) { this.distance = distance; this.catchUp = catchUp; this.brush = null; }

  // Returns the brush points to draw for this pen sample (none while the string is slack).
  push(p) {
    if (!this.brush) { this.brush = { ...p }; return [{ ...p }]; }
    this.pen = p;
    const dx = p.x - this.brush.x, dy = p.y - this.brush.y, d = Math.hypot(dx, dy);
    if (d <= this.distance) return [];
    const k = (d - this.distance) / d;
    this.brush = { ...p, x: this.brush.x + dx * k, y: this.brush.y + dy * k };
    return [{ ...this.brush }];
  }

  // The pen lifted. With catch-up, the brush is pulled the rest of the way, so the line
  // ends where the pen did; without it, it ends where the brush was.
  end(steps = 8) {
    if (!this.catchUp || !this.pen || !this.brush) return [];
    const out = [], from = this.brush;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      out.push({ ...this.pen, x: from.x + (this.pen.x - from.x) * t, y: from.y + (this.pen.y - from.y) * t });
    }
    this.brush = { ...this.pen };
    return out;
  }
}
