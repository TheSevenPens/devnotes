import { TILE } from './document.js';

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

// Each brush owns its settings, including its own pressure curve and its own smoothing,
// so switching brushes restores that brush's response and feel. Color and the view are
// shared.
// The eraser is a brush of its own: a round brush that removes paint. It is also what
// the pen's eraser end uses while it touches.
//
// Smoothing (pressure.js has the model): position smoothing is None, Basic or Pulled
// string ('none', 'basic', 'string'), pressure smoothing None or Basic, each with an
// amount from 0 to 100. The defaults follow the brush's job, as "Smoothing: what the
// artist feels" advises:
//   pencil    the sketching brush: Basic 15, so fast corners and handwriting stay sharp
//   round     the inking brush, for slow, careful lines: Basic 50, so slow wobble goes
//   airbrush  broad, soft, quick strokes: Basic 10; its soft edge hides any wobble
//   eraser    quick strokes, where lag only gets in the way: Basic 10
// Pressure smoothing is Basic 30 for all four (tau 17 ms): enough to steady light
// pressure near the dead zone, and it adds no position lag.
const curve = () => ({ low: 0, high: 1, bend: 0 });
const basic = amount => ({ mode: 'basic', amount });
export const BRUSHES = {
  round:    { kind: 'round', size: 16, opacity: 1, antialias: 'medium', spacing: 0.1, inkSpacing: true, minWidth: 1, taper: 0, endTaper: false, curve: curve(), smoothing: basic(50), pressureSmoothing: basic(30) },
  airbrush: { kind: 'air', size: 80, opacity: 1, flow: 0.04, spacing: 0.15, rateHz: 60, timed: false, minWidth: 2, taper: 0, endTaper: false, curve: curve(), smoothing: basic(10), pressureSmoothing: basic(30) },
  pencil:   { kind: 'pencil', size: 5, opacity: 0.85, spacing: 0.15, minWidth: 0.8, grain: 0.55, taper: 0, endTaper: false, curve: curve(), smoothing: basic(15), pressureSmoothing: basic(30) },
  eraser:   { kind: 'round', size: 40, opacity: 1, antialias: 'medium', spacing: 0.1, inkSpacing: true, minWidth: 1, taper: 0, endTaper: false, erase: true, curve: curve(), smoothing: basic(10), pressureSmoothing: basic(30) },
};

// Ink spacing, for hard round brushes (round and the eraser), from the Mac painter
// (codex-macpendemo-1, shared/vectors/Spacing.swift). A row of overlapping discs of
// diameter d, s apart, leaves scallops along each edge about s² / (4 d) deep. A fixed
// fraction of the diameter makes that depth grow with the brush: at 10%, a 16 px brush
// scallops by 0.04 px and a 300 px one by 0.75 px, which shows as a beaded edge.
// Spacing by sqrt(0.2 d) keeps the depth at 0.05 px for every size; below about 56 px,
// 6% of the diameter is closer still, so small brushes use that. Never closer than
// 0.35 px. Turn inkSpacing off to use the brush's own Spacing fraction instead.
export function dabInterval(st, d) {
  if (st.inkSpacing && st.kind === 'round') return Math.max(0.35, Math.min(0.06 * d, Math.sqrt(0.2 * d)));
  return Math.max(0.5, st.spacing * d);
}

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
    if (len === 0) {
      // Pressing harder without moving: the dot grows, so stamp the bigger dab here.
      // (Lighter pressure in place changes nothing: the larger dab already covers it.)
      if (s.pressure > a.pressure) this.#dabAt(s, true, this.along);
      this.last = s;
      return;
    }
    let travelled = 0;
    while (true) {
      // Space dabs for the size the last one actually had, taper included, so the
      // thin start of a tapered stroke gets dabs close enough together to join up.
      const ref = this.diameter(this.lastDabP ?? a.pressure, this.lastDabAlong) || this.settings.minWidth;
      const step = dabInterval(this.settings, ref) - this.carry;
      if (travelled + step > len) break;
      travelled += step;
      const t = len > 0 ? travelled / len : 0;
      this.#dabAt(lerpSample(a, s, t), true, this.along + travelled);
    }
    this.carry += len - travelled;
    this.along += len;
    this.last = s;
  }

  // The airbrush's clock, when "spray while held still" (timed) is on. Called every frame
  // with the current time; adds one dab per 1/rateHz seconds at the pen's last position,
  // whether or not new samples arrived. Off by default: most artists expect a digital
  // airbrush to paint only as it moves, and turn the timed spray on when they want it.
  tick(nowMs) {
    const st = this.settings;
    if (!this.active || st.kind !== 'air' || !st.timed || !(st.rateHz > 0)) return 0;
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
      // Dabs are placed by distance, so the last one can fall up to one spacing short of
      // where the pen lifted. Without a taper that is hidden inside the dab (spacing is a
      // fraction of the width); with one, the end dabs are tiny, so add one at the very
      // end to reach it.
      const lastDab = this.dabs.at(-1);
      if (lastDab && Math.hypot(this.last.x - lastDab.x, this.last.y - lastDab.y) > 0.5)
        this.dabs.push({ x: this.last.x, y: this.last.y, p: this.last.pressure, along: this.along,
                         azimuth: this.last.azimuth ?? 0, altitude: this.last.altitude ?? Math.PI / 2 });
      // Redraw the end of the stroke tapered: the same dabs, with new diameters.
      //
      // Only the end changes, so only the end is redrawn: clear the tiles the last `taper`
      // pixels of dabs drew into, then stamp again every dab that reaches those tiles (the
      // body of the stroke can pass through them too). Outside them the mask is already
      // right. Redrawing the whole stroke instead made the pen-up frame of a long 300 px
      // stroke take a third of a second. The airbrush adds paint dab on dab instead of
      // keeping the larger coverage, so a dab stamped twice would darken; it redraws all.
      //
      // The dabs were spaced for the full width, so near the end, where they shrink, they
      // would stand apart like beads. Wherever two neighbours are now further apart than
      // the spacing for the first one's new size, add dabs between them.
      const total = this.along, st = this.settings, doc = this.doc;
      const size = d => this.diameter(d.p, d.along, total - d.along);
      const reach = dia => (st.kind === 'pencil' ? 1.5 * dia : dia / 2) + 2;   // a dab's extent
      let cleared = null;
      if (st.kind !== 'air' && !st.fullRedraw) {
        cleared = new Set();
        for (const d of this.dabs) if (total - d.along < st.taper) forTiles(doc, d.x, d.y, reach(this.diameter(d.p, d.along)), t => { cleared.add(t); });
        doc.clearStrokeTiles(cleared);
      } else {
        doc.clearStrokeMask();
      }
      const stamp = (d, dia) => {
        if (!(dia > 0)) return;
        if (cleared && !forTiles(doc, d.x, d.y, reach(dia), t => cleared.has(t))) return;
        this.#stamp(d, dia);
      };
      let prev = null;
      for (const d of this.dabs) {
        if (prev) {
          const gap = Math.hypot(d.x - prev.x, d.y - prev.y);
          const step = dabInterval(st, size(prev) || st.minWidth);
          const n = Math.ceil(gap / step - 1e-6) - 1;
          for (let k = 1; k <= n; k++) { const m = lerpDab(prev, d, k / (n + 1)); stamp(m, size(m)); }
        }
        stamp(d, size(d));
        prev = d;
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
    if (resetCarry) { this.carry = 0; this.lastDabP = dab.p; this.lastDabAlong = along; }
    if (dia <= 0) return;
    this.dabs.push(dab);
    this.#stamp(dab, dia);
  }

  #stamp(d, dia) {
    const st = this.settings;
    if (st.kind === 'air') stampSoft(this.doc, d.x, d.y, dia, st.flow);
    else if (st.kind === 'pencil') stampPencil(this.doc, d.x, d.y, dia, d.azimuth, d.altitude, st.grain);
    else stampRound(this.doc, d.x, d.y, dia, st.antialias);
  }
}

// Calls fn for each tile of a square around (x, y); stops and returns true when fn does.
function forTiles(doc, x, y, r, fn) {
  const tx0 = Math.max(0, Math.floor((x - r) / TILE)), tx1 = Math.min(doc.tilesX - 1, Math.floor((x + r) / TILE));
  const ty0 = Math.max(0, Math.floor((y - r) / TILE)), ty1 = Math.min(doc.tilesY - 1, Math.floor((y + r) / TILE));
  for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) if (fn(ty * doc.tilesX + tx)) return true;
  return false;
}

function lerpDab(a, b, t) {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, p: a.p + (b.p - a.p) * t,
           along: a.along + (b.along - a.along) * t, azimuth: lerpAngle(a.azimuth, b.azimuth, t),
           altitude: a.altitude + (b.altitude - a.altitude) * t };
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

// Anti-aliasing: how wide the soft edge of a round dab is, in pixels. 'none' is a hard
// edge: a pixel is either covered (its centre is inside the circle) or not, so a 1 px
// brush tapped on a pixel's centre sets exactly that one pixel. 'medium' is the guide's
// default, a ramp one pixel wide.
export const ANTIALIAS = { none: 0, weak: 0.5, medium: 1, strong: 2 };

// Round dab: coverage ramps over the anti-aliasing width at the edge. Larger coverage wins.
export function stampRound(doc, cx, cy, dia, antialias = 'medium') {
  const r = dia / 2, w = doc.width, m = doc.mask, e = ANTIALIAS[antialias] ?? 1, h = e / 2;
  const x0 = Math.max(0, Math.floor(cx - r - h - 1)), x1 = Math.min(w, Math.ceil(cx + r + h + 1));
  const y0 = Math.max(0, Math.floor(cy - r - h - 1)), y1 = Math.min(doc.height, Math.ceil(cy + r + h + 1));
  // Coverage is 1 inside r - e/2 and 0 outside r + e/2; only the ring between needs the
  // square root, so compare squared distances first. With no edge (e = 0), a pixel is
  // covered when its centre is within r.
  const inner = r > h ? (r - h) * (r - h) : -1, outer = e === 0 ? r * r : (r + h) * (r + h);
  // Each row's fully covered middle is filled in one operation; only the soft fringe on
  // either side is computed pixel by pixel (the Mac painter does the same). With ink
  // spacing a big brush stamps several times more dabs, and this keeps them cheap. The
  // result is exactly the pixel-by-pixel one (PS4).
  const inside = (x, dy2) => { const dx = x + 0.5 - cx; return dx * dx + dy2 <= inner; };
  const known = doc.solidRows();
  // Fill [a, b) of a row with 1, skipping what the row's known covered span already holds.
  const fillCore = (y, row, a, b) => {
    const L = known.lo[y], H = known.hi[y];
    if (L < H && a <= H && b >= L) {
      if (a < L) m.fill(1, row + a, row + L);
      if (b > H) m.fill(1, row + H, row + b);
      known.lo[y] = Math.min(a, L); known.hi[y] = Math.max(b, H);
    } else {
      m.fill(1, row + a, row + b);
      if (b - a > H - L) { known.lo[y] = a; known.hi[y] = b; }
    }
  };
  for (let y = y0; y < y1; y++) {
    const dy = y + 0.5 - cy, dy2 = dy * dy, row = y * w;
    let a = x1, b = x1;                         // the covered middle is [a, b)
    if (inner - dy2 >= 0 && e > 0) {
      const core = Math.sqrt(inner - dy2);
      a = Math.max(x0, Math.ceil(cx - 0.5 - core)); b = Math.min(x1, Math.floor(cx - 0.5 + core) + 1);
      while (a < b && !inside(a, dy2)) a++;     // settle rounding at the exact boundary
      while (a > x0 && inside(a - 1, dy2)) a--;
      while (b > a && !inside(b - 1, dy2)) b--;
      while (b < x1 && inside(b, dy2)) b++;
      if (a < b) fillCore(y, row, a, b);
      else a = b = x1;
    }
    // Only the pixels that can be inside the outer circle, with a pixel's margin for ties.
    if (outer - dy2 < 0) continue;
    const reach = Math.sqrt(outer - dy2);
    const lo = Math.max(x0, Math.floor(cx - 0.5 - reach) - 1), hi = Math.min(x1, Math.ceil(cx - 0.5 + reach) + 2);
    for (let x = lo; x < hi; x++) {
      if (x === a) { x = b - 1; continue; }
      const dx = x + 0.5 - cx, d2 = dx * dx + dy2;
      if (e === 0 ? d2 > outer : d2 >= outer) continue;
      const c = e === 0 || d2 <= inner ? 1 : clamp01((r + h - Math.sqrt(d2)) / e);
      const i = row + x;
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
//
// Speed matters here more than anywhere: at the largest size, leaning hard, one dab is
// 900 x 300 pixels, and a fast stroke places ten of them a frame. So:
//   * each row visits only the pixels between the ellipse's edges (plus a margin for the
//     soft edge), not the whole square around it;
//   * no square root except on the soft edge: inside, coverage is 1, and far outside it
//     is 0, both decided from squared values;
//   * u and v step by a constant from one pixel to the next instead of being recomputed.
// The result is the same as computing every pixel of the square the slow way.
export function stampPencil(doc, cx, cy, dia, azimuth, altitude, grain) {
  const ry = dia / 2;
  const rx = ry * Math.min(3, 1 / Math.max(1 / 3, Math.sin(altitude)));
  const cos = Math.cos(azimuth), sin = Math.sin(azimuth), w = doc.width, m = doc.mask;
  const irx2 = 1 / (rx * rx), iry2 = 1 / (ry * ry);
  // The row's span comes from a larger ellipse that contains every pixel with coverage.
  const A = rx + 2, B = ry + 2, iA2 = 1 / (A * A), iB2 = 1 / (B * B);
  const qa = cos * cos * iA2 + sin * sin * iB2, qb2 = cos * sin * (iA2 - iB2), qc = sin * sin * iA2 + cos * cos * iB2;
  const ext = Math.sqrt(qa / (qa * qc - qb2 * qb2)) + 1;          // half-height of that ellipse
  const y0 = Math.max(0, Math.floor(cy - ext)), y1 = Math.min(doc.height, Math.ceil(cy + ext));
  let bx0 = w, bx1 = 0;
  for (let y = y0; y < y1; y++) {
    const py = y + 0.5 - cy;
    // qa*px^2 + 2*qb2*py*px + qc*py^2 <= 1, solved for px.
    const bh = qb2 * py, disc = bh * bh - qa * (qc * py * py - 1);
    if (disc <= 0) continue;
    const r = Math.sqrt(disc);
    const xa = Math.max(0, Math.floor(cx - 0.5 + (-bh - r) / qa) - 1);
    const xb = Math.min(w, Math.ceil(cx - 0.5 + (-bh + r) / qa) + 2);
    if (xa >= xb) continue;
    if (xa < bx0) bx0 = xa;
    if (xb > bx1) bx1 = xb;
    const px0 = xa + 0.5 - cx;
    let u = px0 * cos + py * sin, v = -px0 * sin + py * cos;
    const row = y * w;
    for (let x = xa; x < xb; x++, u += cos, v -= sin) {
      // Distance from the edge, approximated by the implicit function over its gradient
      // length (Layer 5, "Elliptical dabs"). Gives a one-pixel soft edge all the way round.
      // cov = 0.5 - f / g, so cov >= 1 when f <= -g/2 and cov <= 0 when f >= g/2:
      // compare f^2 with g^2 / 4 and take the root only in between.
      const f = u * u * irx2 + v * v * iry2 - 1;
      const gu = 2 * u * irx2, gv = 2 * v * iry2, g2 = gu * gu + gv * gv;
      let cov;
      if (f * f >= 0.25 * g2) { if (f > 0) continue; cov = 1; }
      else cov = 0.5 - f / Math.sqrt(g2);
      const c = cov * (1 - grain + grain * grainAt(x, y));
      const i = row + x;
      if (c > m[i]) m[i] = c;
    }
  }
  if (bx0 < bx1) doc.touch(bx0, y0, bx1, y1);
}

// The slow way, kept to check the fast one against: every pixel of the square.
export function stampPencilSlow(doc, cx, cy, dia, azimuth, altitude, grain) {
  const ry = dia / 2;
  const rx = ry * Math.min(3, 1 / Math.max(1 / 3, Math.sin(altitude)));
  const cos = Math.cos(azimuth), sin = Math.sin(azimuth), w = doc.width, m = doc.mask;
  const ext = rx + 1;
  const x0 = Math.max(0, Math.floor(cx - ext)), x1 = Math.min(w, Math.ceil(cx + ext));
  const y0 = Math.max(0, Math.floor(cy - ext)), y1 = Math.min(doc.height, Math.ceil(cy + ext));
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const px = x + 0.5 - cx, py = y + 0.5 - cy;
      const u = px * cos + py * sin, v = -px * sin + py * cos;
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
// change when the view does. It is computed once into a 512 x 512 table that repeats
// seamlessly, so a dab looks it up instead of hashing every pixel. (Repeating every 512
// document pixels is invisible in noise this fine.)
const GRAIN_SIZE = 512, GRAIN = new Float32Array(GRAIN_SIZE * GRAIN_SIZE);
{
  const n = GRAIN_SIZE >> 1;      // hash cells, 2 x 2 pixels each, wrapping at the edge
  const h = (i, j) => { i %= n; j %= n; let k = (i * 374761393 + j * 668265263) | 0; k = (k ^ (k >>> 13)) * 1274126177 | 0; return ((k ^ (k >>> 16)) >>> 0) / 4294967295; };
  for (let y = 0; y < GRAIN_SIZE; y++) for (let x = 0; x < GRAIN_SIZE; x++) {
    const i = x >> 1, j = y >> 1;
    GRAIN[y * GRAIN_SIZE + x] = (h(i, j) * 2 + h(i + 1, j) + h(i, j + 1)) / 4;
  }
}
export function grainAt(x, y) { return GRAIN[(y & (GRAIN_SIZE - 1)) * GRAIN_SIZE + (x & (GRAIN_SIZE - 1))]; }

function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
