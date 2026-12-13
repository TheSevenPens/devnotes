// A colour picker: a saturation/value square, a hue bar, a hex field.
//
// It keeps HSV as its own state and reports RGB. Dragging works with a pen, a mouse or
// touch (it is a control, not the drawing canvas): the pointer is captured, so the drag
// continues and ends cleanly outside the control, and positions are clamped to the edge.
import { hsvToRgb, rgbToHsv, rgbToHex, hexToRgb } from './colour.js';

export class ColourPicker {
  constructor({ square, hue, hex }, { onChange = null } = {}) {
    this.square = square; this.hueBar = hue; this.hex = hex; this.onChange = onChange;
    this.hsv = { h: 0, s: 0, v: 0 };
    this.#drag(square, (x, y) => this.setHsv({ ...this.hsv, s: x, v: 1 - y }));
    this.#drag(hue, (x, y) => this.setHsv({ ...this.hsv, h: Math.min(359.999, y * 360) }));
    hex.addEventListener('change', () => {
      const rgb = hexToRgb(hex.value);
      if (rgb) this.setRgb(rgb); else this.#show();          // reject, show the current colour again
    });
    new ResizeObserver(() => this.redraw()).observe(square);
  }

  get rgb() { return hsvToRgb(this.hsv); }

  setHsv(hsv, { notify = true } = {}) {
    this.hsv = { h: hsv.h, s: Math.min(1, Math.max(0, hsv.s)), v: Math.min(1, Math.max(0, hsv.v)) };
    this.#show();
    if (notify) this.onChange?.(this.rgb);
  }

  // From outside (the eyedropper, a recent colour, the hex field): keep the current hue
  // if the new colour is a grey, which has none.
  setRgb(rgb, opts) { this.setHsv(rgbToHsv(rgb, this.hsv.h), opts); }

  #show() { this.hex.value = rgbToHex(this.rgb); this.redraw(); }

  #drag(el, apply) {
    el.style.touchAction = 'none';
    let id = null;
    const at = e => { const r = el.getBoundingClientRect(); apply(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))); };
    el.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      id = e.pointerId;
      try { el.setPointerCapture(id); } catch { /* script-made events in tests */ }
      at(e); e.preventDefault();
    });
    el.addEventListener('pointermove', e => { if (e.pointerId === id) at(e); });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(t, e => { if (e.pointerId === id) id = null; });
  }

  redraw() {
    const k = devicePixelRatio;
    for (const [el, draw] of [[this.square, (c, w, h) => {
      // Saturation across, value up, for the current hue.
      const base = hsvToRgb({ h: this.hsv.h, s: 1, v: 1 });
      const gx = c.createLinearGradient(0, 0, w, 0); gx.addColorStop(0, '#fff'); gx.addColorStop(1, `rgb(${base.r},${base.g},${base.b})`);
      c.fillStyle = gx; c.fillRect(0, 0, w, h);
      const gy = c.createLinearGradient(0, 0, 0, h); gy.addColorStop(0, 'rgba(0,0,0,0)'); gy.addColorStop(1, '#000');
      c.fillStyle = gy; c.fillRect(0, 0, w, h);
      const x = this.hsv.s * w, y = (1 - this.hsv.v) * h;
      c.lineWidth = 2 * k; c.strokeStyle = this.hsv.v > 0.5 ? '#000' : '#fff';
      c.beginPath(); c.arc(x, y, 6 * k, 0, 7); c.stroke();
    }], [this.hueBar, (c, w, h) => {
      const g = c.createLinearGradient(0, 0, 0, h);
      for (let i = 0; i <= 6; i++) { const q = hsvToRgb({ h: i * 60, s: 1, v: 1 }); g.addColorStop(i / 6, `rgb(${q.r},${q.g},${q.b})`); }
      c.fillStyle = g; c.fillRect(0, 0, w, h);
      const y = this.hsv.h / 360 * h;
      c.fillStyle = '#000'; c.fillRect(0, y - k, w, 2 * k);
    }]]) {
      const r = el.getBoundingClientRect(), W = Math.round(r.width * k), H = Math.round(r.height * k);
      if (!W || !H) continue;
      if (el.width !== W || el.height !== H) { el.width = W; el.height = H; }
      draw(el.getContext('2d'), W, H);
    }
  }
}
