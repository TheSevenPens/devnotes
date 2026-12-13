// Brushes. Each brush stamps dabs into the document's stroke mask (coverage 0..1).
//
// Three brushes, each testing something different:
//   round     hard, anti-aliased round dabs; size follows pressure. The baseline.
//   airbrush  soft dabs that build up (flow), including while the pen holds still.
//             Chrome sends no events for a still pen, so the build-up runs on a clock.
//   pencil    small elliptical dabs shaped by tilt, with a paper grain fixed to the
//             document, so the texture stays put when you pan, zoom or rotate.
//
// Shared rules from Layer 5: dabs are placed by distance with the leftover distance
// carried between samples; size and position are interpolated between samples.
//
// Width:
//   diameter = size * curvedPressure * taper, but never below minWidth.
//   A curved pressure of 0 (the pen inside the dead zone) draws nothing at all: the dead
//   zone means "no ink", and minWidth only keeps light strokes from vanishing.
// Taper: the start of the stroke grows from minWidth to full width over `taper`
// document pixels while drawing. The end can only be tapered once the end is known, so
// when the pen lifts the stroke is redrawn from its dabs with the end tapered too. The
// stroke mask is separate from the layer, which is what makes that redraw cheap and exact.

// Each brush owns its settings, including its own pressure curve, so switching brushes
// restores that brush's response. Colour and the view are shared; smoothing is shared too
// in this reference (a choice: it could belong to each brush as well).
// The eraser is a brush of its own: a round brush that removes paint. It is also what
// the pen's eraser end uses while it touches.
const curve = () => ({ low: 0, high: 1, bend: 0 });
export const BRUSHES = {
  round:    { kind: 'round', size: 16, opacity: 1, spacing: 0.1, minWidth: 1, taper: 0, endTaper: false, curve: curve() },
  airbrush: { kind: 'air', size: 80, opacity: 1, flow: 0.04, spacing: 0.15, rateHz: 60, minWidth: 2, taper: 0, endTaper: false, curve: curve() },
  pencil:   { kind: 'pencil', size: 5, opacity: 0.85, spacing: 0.15, minWidth: 0.8, grain: 0.55, taper: 0, endTaper: false, curve: curve() },
  eraser:   { kind: 'round', size: 40, opacity: 1, spacing: 0.1, minWidth: 1, taper: 0, endTaper: false, erase: true, curve: curve() },
};

export class BrushEngine {
  constructor(doc, settings = BRUSHES.round) {
    this.doc = doc;
    this.settings = { ...settings };
    this.active = false;
  }

  set(settings) { Object.assign(this.settings, settings); }

  // The diameter a dab gets at this curved pressure and distance along the stroke.
  // Returns 0 for "no dab".
  diameter(p, along = Infinity, toEnd = Infinity) {
    const st = this.settings;
    if (!(p > 0)) return 0;
    let k = 1;
    if (st.taper > 0) k = Math.min(k, smooth(along / st.taper), st.endTaper ? smooth(toEnd / st.taper) : 1);
    return Math.max(st.minWidth, st.size * p * k);
  }

  begin(s, { color, erase = false }) {
    this.active = true;
    this.doc.beginStroke({ color, opacity: this.settings.opacity, erase });
    this.dabs = [];            // every dab, so the stroke can be redrawn with an end taper
    this.along = 0;            // distance travelled along the stroke, document pixels
    this.carry = 0;
    this.last = s;
    this.nextAirMs = null;
    this.#dabAt(s, true);
  }

  add(s) {
    if (!this.active) return;
    const a = this.last, dx = s.x - a.x, dy = s.y - a.y, len = Math.hypot(dx, dy);
    let travelled = 0;
    while (true) {
      const ref = this.diameter(this.lastDabP ?? a.pressure) || this.settings.minWidth;
      const step = Math.max(0.5, this.settings.spacing * ref) - this.carry;
      if (travelled + step > len) break;
      travelled += step;
      const t = len > 0 ? travelled / len : 0;
      this.#dabAt(lerpSample(a, s, t), true, this.along + travelled);
    }
    this.carry += len - travelled;
    this.along += len;
    this.last = s;
  }

  // The airbrush's clock. Called every frame with the current time; adds one dab per
  // 1/rateHz seconds at the pen's last position, whether or not new samples arrived.
  tick(nowMs) {
    const st = this.settings;
    if (!this.active || st.kind !== 'air' || !(st.rateHz > 0)) return 0;
    const period = 1000 / st.rateHz;
    if (this.nextAirMs === null) { this.nextAirMs = nowMs + period; return 0; }
    let n = 0;
    while (this.nextAirMs <= nowMs && n < 10) {      // at most 10 per frame after a stall
      this.#dabAt(this.last, false, this.along); this.nextAirMs += period; n++;
    }
    if (this.nextAirMs <= nowMs) this.nextAirMs = nowMs + period;
    return n;
  }

  end() {
    if (!this.active) return;
    this.active = false;
    if (this.settings.endTaper && this.settings.taper > 0) {
      // Redraw the whole stroke with the end tapered. Same dabs, new diameters.
      const total = this.along;
      this.doc.clearStrokeMask();
      for (const d of this.dabs) {
        const dia = this.diameter(d.p, d.along, total - d.along);
        if (dia > 0) this.#stamp(d, dia);
      }
    }
    this.doc.commitStroke();
  }

  cancel() {
    if (!this.active) return;
    this.active = false;
    this.doc.cancelStroke();
  }

  #dabAt(s, resetCarry, along = 0) {
    const dab = { x: s.x, y: s.y, p: s.pressure, along, azimuth: s.azimuth ?? 0, altitude: s.altitude ?? Math.PI / 2 };
    const dia = this.diameter(dab.p, along);
    if (resetCarry) { this.carry = 0; this.lastDabP = dab.p; }
    if (dia <= 0) return;
    this.dabs.push(dab);
    this.#stamp(dab, dia);
  }

  #stamp(d, dia) {
    const st = this.settings;
    if (st.kind === 'air') stampSoft(this.doc, d.x, d.y, dia, st.flow);
    else if (st.kind === 'pencil') stampPencil(this.doc, d.x, d.y, dia, d.azimuth, d.altitude, st.grain);
    else stampRound(this.doc, d.x, d.y, dia);
  }
}

function smooth(t) { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); }

function lerpSample(a, b, t) {
  return { ...b, x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t,
           pressure: a.pressure + (b.pressure - a.pressure) * t,
           azimuth: lerpAngle(a.azimuth ?? 0, b.azimuth ?? 0, t),
           altitude: (a.altitude ?? Math.PI / 2) + ((b.altitude ?? Math.PI / 2) - (a.altitude ?? Math.PI / 2)) * t };
}

// The shortest way round, so 350° to 10° goes through 0°, not through 180°.
function lerpAngle(a, b, t) {
  let d = b - a;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  return a + d * t;
}

// Hard round dab: coverage ramps over one pixel at the edge. Larger coverage wins.
export function stampRound(doc, cx, cy, dia) {
  const r = dia / 2, w = doc.width, m = doc.mask;
  const x0 = Math.max(0, Math.floor(cx - r - 1)), x1 = Math.min(w, Math.ceil(cx + r + 1));
  const y0 = Math.max(0, Math.floor(cy - r - 1)), y1 = Math.min(doc.height, Math.ceil(cy + r + 1));
  for (let y = y0; y < y1; y++) {
    const dy = y + 0.5 - cy;
    for (let x = x0; x < x1; x++) {
      const dx = x + 0.5 - cx;
      const c = clamp01(r + 0.5 - Math.sqrt(dx * dx + dy * dy));
      const i = y * w + x;
      if (c > m[i]) m[i] = c;
    }
  }
  doc.touch(x0, y0, x1, y1);
}

// Soft dab for the airbrush: coverage falls off smoothly from the centre, and each dab
// adds `flow` of it on top of what is there (source-over within the mask), so it builds up.
export function stampSoft(doc, cx, cy, dia, flow) {
  const r = dia / 2, w = doc.width, m = doc.mask;
  const x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(w, Math.ceil(cx + r));
  const y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(doc.height, Math.ceil(cy + r));
  for (let y = y0; y < y1; y++) {
    const dy = (y + 0.5 - cy) / r;
    for (let x = x0; x < x1; x++) {
      const dx = (x + 0.5 - cx) / r, q = 1 - (dx * dx + dy * dy);
      if (q <= 0) continue;
      const a = flow * q * q;                  // smooth falloff to 0 at the edge
      const i = y * w + x;
      m[i] = m[i] + a * (1 - m[i]);
    }
  }
  doc.touch(x0, y0, x1, y1);
}

// Pencil dab: an ellipse stretched along the tilt direction (in document space), with
// anti-aliased edges, multiplied by a grain fixed to document pixels.
// The more the pen leans (lower altitude), the longer the ellipse, up to 3x.
export function stampPencil(doc, cx, cy, dia, azimuth, altitude, grain) {
  const ry = dia / 2;
  const rx = ry * Math.min(3, 1 / Math.max(1 / 3, Math.sin(altitude)));
  const cos = Math.cos(azimuth), sin = Math.sin(azimuth), w = doc.width, m = doc.mask;
  const ext = rx + 1;
  const x0 = Math.max(0, Math.floor(cx - ext)), x1 = Math.min(w, Math.ceil(cx + ext));
  const y0 = Math.max(0, Math.floor(cy - ext)), y1 = Math.min(doc.height, Math.ceil(cy + ext));
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const px = x + 0.5 - cx, py = y + 0.5 - cy;
      const u = px * cos + py * sin, v = -px * sin + py * cos;      // ellipse axes
      // Distance from the edge, approximated by the implicit function over its gradient
      // length (Layer 5, "Elliptical dabs"). Gives a one-pixel soft edge all the way round.
      const f = (u * u) / (rx * rx) + (v * v) / (ry * ry) - 1;
      const g = Math.hypot((2 * u) / (rx * rx), (2 * v) / (ry * ry));
      const cov = g === 0 ? 1 : clamp01(0.5 - f / g);
      if (cov <= 0) continue;
      const c = cov * (1 - grain + grain * grainAt(x, y));
      const i = y * w + x;
      if (c > m[i]) m[i] = c;
    }
  }
  doc.touch(x0, y0, x1, y1);
}

// Paper grain: a fixed pseudo-random value per document pixel, smoothed over 2 x 2
// pixels. It depends only on the document position, so the texture does not move or
// change when the view does.
export function grainAt(x, y) {
  const h = (i, j) => { let n = (i * 374761393 + j * 668265263) | 0; n = (n ^ (n >>> 13)) * 1274126177 | 0; return ((n ^ (n >>> 16)) >>> 0) / 4294967295; };
  const i = x >> 1, j = y >> 1;
  return (h(i, j) * 2 + h(i + 1, j) + h(i, j + 1)) / 4;
}

function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
