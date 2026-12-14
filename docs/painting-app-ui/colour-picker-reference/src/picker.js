// A color picker in Clip Studio Paint's layout: a hue ring, with a saturation and value
// triangle inside it, and a hex field.
//
// The ring: hue goes round it clockwise, red at 10 o'clock, yellow at 12, blue at 6, as in
// Clip Studio Paint. The triangle does not turn: its right corner is the pure hue (s = 1,
// v = 1), its top-left corner white (s = 0, v = 1), its bottom-left corner black (v = 0).
// A color in it is the point  P = v·s·C + v·(1 − s)·W + (1 − v)·K.
//
// It keeps HSV as its own state and reports RGB. Dragging works with a pen, a mouse or
// touch (it is a control, not the drawing canvas): the pointer is captured, so the drag
// continues and ends cleanly outside the control. Where the pen lands decides what the
// whole drag changes: on the ring, only the hue; anywhere else, saturation and value,
// clamped to the triangle's nearest point when the pen goes past an edge.
import { hsvToRgb, rgbToHsv, rgbToHex, hexToRgb } from './colour.js';

export const HUE_AT_ZERO_DEG = -150;     // screen angle of hue 0 (red): 10 o'clock

// The wheel's geometry for a square of side `side` (any unit: CSS or device pixels).
export function wheelGeometry(side) {
  const c = side / 2, outer = side / 2, inner = outer * 0.8, r = inner * 0.94;
  // An equilateral triangle in the hole, pointing right.
  const C = { x: c + r, y: c }, W = { x: c - r / 2, y: c - r * Math.sqrt(3) / 2 }, K = { x: c - r / 2, y: c + r * Math.sqrt(3) / 2 };
  return { c, outer, inner, C, W, K };
}

// Hue at a point on the ring (degrees), and the point for a hue.
export function hueAt(g, x, y) { return ((Math.atan2(y - g.c, x - g.c) * 180 / Math.PI - HUE_AT_ZERO_DEG) % 360 + 360) % 360; }
export function huePoint(g, h) { const a = (h + HUE_AT_ZERO_DEG) * Math.PI / 180, m = (g.outer + g.inner) / 2; return { x: g.c + m * Math.cos(a), y: g.c + m * Math.sin(a) }; }

// The point in the triangle for s and v, and back. Back clamps to the triangle first.
export function triPoint(g, s, v) {
  const a = v * s, b = v * (1 - s), k = 1 - v;
  return { x: a * g.C.x + b * g.W.x + k * g.K.x, y: a * g.C.y + b * g.W.y + k * g.K.y };
}
export function svAt(g, x, y) {
  let [a, b, k] = bary(g, x, y);
  if (a < 0 || b < 0 || k < 0) { const p = nearestOnTriangle(g, x, y); [a, b, k] = bary(g, p.x, p.y); }
  a = Math.max(0, a); b = Math.max(0, b); k = Math.max(0, k);
  const t = a + b + k, v = (a + b) / t;
  return { s: v > 0 ? a / (a + b) : null, v };          // s is null at black: any saturation
}
function bary(g, x, y) {
  const { C, W, K } = g, d = (W.y - K.y) * (C.x - K.x) + (K.x - W.x) * (C.y - K.y);
  const a = ((W.y - K.y) * (x - K.x) + (K.x - W.x) * (y - K.y)) / d;
  const b = ((K.y - C.y) * (x - K.x) + (C.x - K.x) * (y - K.y)) / d;
  return [a, b, 1 - a - b];
}
function nearestOnTriangle(g, x, y) {
  let best = null, bd = Infinity;
  for (const [P, Q] of [[g.C, g.W], [g.W, g.K], [g.K, g.C]]) {
    const dx = Q.x - P.x, dy = Q.y - P.y, t = Math.min(1, Math.max(0, ((x - P.x) * dx + (y - P.y) * dy) / (dx * dx + dy * dy)));
    const q = { x: P.x + t * dx, y: P.y + t * dy }, d = Math.hypot(q.x - x, q.y - y);
    if (d < bd) { bd = d; best = q; }
  }
  return best;
}

export class ColorPicker {
  constructor({ wheel, hex }, { onChange = null } = {}) {
    this.wheel = wheel; this.hex = hex; this.onChange = onChange;
    this.hsv = { h: 0, s: 0, v: 0 };
    this.#drag(wheel);
    hex.addEventListener('change', () => {
      const rgb = hexToRgb(hex.value);
      if (rgb) this.setRgb(rgb); else this.#show();          // reject, show the current color again
    });
    new ResizeObserver(() => this.redraw()).observe(wheel);
  }

  get rgb() { return hsvToRgb(this.hsv); }

  setHsv(hsv, { notify = true } = {}) {
    this.hsv = { h: hsv.h, s: Math.min(1, Math.max(0, hsv.s)), v: Math.min(1, Math.max(0, hsv.v)) };
    this.#show();
    if (notify) this.onChange?.(this.rgb);
  }

  // From outside (the eyedropper, a favorite, the hex field): keep the current hue if the
  // new color is a grey, which has none.
  setRgb(rgb, opts) { this.setHsv(rgbToHsv(rgb, this.hsv.h), opts); }

  #show() { this.hex.value = rgbToHex(this.rgb); this.redraw(); }

  // One drag: the zone (ring or triangle) is chosen where the pen lands and kept until it
  // lifts, so a hue drag that strays into the triangle does not start changing saturation.
  #drag(el) {
    el.style.touchAction = 'none';
    let id = null, zone = null;
    const local = e => { const r = el.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top, side: r.width }; };
    const apply = e => {
      const p = local(e), g = wheelGeometry(p.side);
      if (zone === 'ring') this.setHsv({ ...this.hsv, h: Math.min(359.999, hueAt(g, p.x, p.y)) });
      else { const q = svAt(g, p.x, p.y); this.setHsv({ ...this.hsv, s: q.s ?? this.hsv.s, v: q.v }); }
    };
    el.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const p = local(e), g = wheelGeometry(p.side), d = Math.hypot(p.x - g.c, p.y - g.c);
      if (d > g.outer) return;                                       // the corners outside the ring
      zone = d >= g.inner ? 'ring' : 'triangle';
      id = e.pointerId;
      try { el.setPointerCapture(id); } catch { /* script-made events in tests */ }
      apply(e); e.preventDefault();
    });
    el.addEventListener('pointermove', e => { if (e.pointerId === id) apply(e); });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(t, e => { if (e.pointerId === id) { id = null; zone = null; } });
  }

  redraw() {
    const el = this.wheel, k = devicePixelRatio, r = el.getBoundingClientRect(), W = Math.round(r.width * k);
    if (!W) return;
    if (el.width !== W || el.height !== W) { el.width = W; el.height = W; }
    const c = el.getContext('2d'), g = wheelGeometry(W);
    c.clearRect(0, 0, W, W);
    // The ring: thin wedges, one per degree.
    for (let h = 0; h < 360; h++) {
      const a0 = (h - 0.6 + HUE_AT_ZERO_DEG) * Math.PI / 180, a1 = (h + 0.6 + HUE_AT_ZERO_DEG) * Math.PI / 180, q = hsvToRgb({ h, s: 1, v: 1 });
      c.beginPath(); c.arc(g.c, g.c, g.outer, a0, a1); c.arc(g.c, g.c, g.inner, a1, a0, true); c.closePath();
      c.fillStyle = `rgb(${q.r},${q.g},${q.b})`; c.fill();
    }
    // The triangle: per pixel, from s and v.
    const xs = [g.C.x, g.W.x, g.K.x], ys = [g.C.y, g.W.y, g.K.y];
    const x0 = Math.floor(Math.min(...xs)), x1 = Math.ceil(Math.max(...xs)), y0 = Math.floor(Math.min(...ys)), y1 = Math.ceil(Math.max(...ys));
    const img = c.getImageData(x0, y0, x1 - x0, y1 - y0);
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const [a, b, kk] = bary(g, x + 0.5, y + 0.5); if (a < -0.01 || b < -0.01 || kk < -0.01) continue;
      const v = Math.min(1, Math.max(0, a + b)), s = v > 0 ? Math.min(1, Math.max(0, a / (a + b))) : 0, q = hsvToRgb({ h: this.hsv.h, s, v });
      const i = ((y - y0) * (x1 - x0) + (x - x0)) * 4; img.data.set([q.r, q.g, q.b, 255], i);
    }
    c.putImageData(img, x0, y0);
    // Markers: a notch on the ring for the hue, a circle in the triangle for s and v.
    const hp = huePoint(g, this.hsv.h), tp = triPoint(g, this.hsv.s, this.hsv.v);
    c.lineWidth = 2 * k; c.strokeStyle = '#fff';
    c.beginPath(); c.arc(hp.x, hp.y, (g.outer - g.inner) / 2, 0, 7); c.stroke();
    c.strokeStyle = this.hsv.v > 0.5 ? '#000' : '#fff';
    c.beginPath(); c.arc(tp.x, tp.y, 6 * k, 0, 7); c.stroke();
  }
}
