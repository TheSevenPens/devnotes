// Recorded marks (engine 2): a vector stroke that keeps the dabs the brush put down.
//
// Engine 1 (stroke.js) keeps only the anchors and lays the dabs out again from them every
// time it draws. The Mac run (codex-macpendemo-1, stage 5A and 5B, December 2026) does it
// the other way round, and Seven found it the better result on the Cintiq:
//
//   * While the pen is down, the brush lays its dabs along the reconstructed freehand path,
//     exactly as it would on a pixel layer, and the vector layer RECORDS them: position
//     (scatter included), radius, opacity, and whatever else the brush varies per dab.
//   * When the pen lifts, anchors are fitted for editing. They no longer decide where the
//     ink is: the marks do. So the picture on a vector layer is the pixel layer's picture,
//     dab for dab, and the swap at pen-up changes nothing (Curve reconstruction, CR4). Any
//     brush dynamic (tilt, rotation, a random jitter) is kept without making it a function
//     of a seed and a dab number.
//   * Each mark keeps its dab distance d, the same address along the stroke that anchors
//     carry (stroke.js). Cutting a stroke keeps the marks whose d falls in the piece, so the
//     pieces draw exactly what was there.
//   * An edit lays marks again ONLY on the segments it changed (relay below), by arc length
//     on the new curve, at the brush's own spacing. Everything else keeps its marks bit for
//     bit. The Mac run's first version kept the number of dabs in a stretched segment and
//     spread them out, and the stretched line showed gaps; engine 1 does the same (its dab
//     distances are fixed per anchor), which is why an edit turns an engine 1 stroke into
//     an engine 2 one first (materialize).
//
// The cost is space: a mark is five numbers (the Mac run keeps nine, about 80 bytes), so a
// long thin stroke stores thousands. The Mac run measured fitting 4000 samples in about
// 1 ms and restyling 500 strokes in 35 to 55 ms, so the time cost is small.

import { point, length, atLength } from './bezier.js';
import { segments, seg, span, pointAt, pressureAt, sAtDab, dabs, rand, marksBetween, GRID_ENGINE, MARKS_ENGINE } from './stroke.js';
import { fitStroke } from './fit.js';

const base = st => Math.max(0.5, st.brush.spacing * st.size);
// The distance to the next dab after one of radius r: the brush's spacing times this dab's
// own diameter, as a pixel brush does (Part 1). Never less than 0.05 px, so a zero-pressure
// stretch cannot put down millions of marks.
const interval = (st, r) => Math.max(0.05, st.brush.spacing * Math.max(1, 2 * r));
// Opacity per dab, so that closer dabs do not build up more ink than the full-size step
// would (the same rule as engine 1).
const alphaFor = (st, step) => 1 - (1 - st.opacity) ** Math.min(1, step / base(st));

// ---- recording ------------------------------------------------------------------------------
// The marks a brush lays along the pen's path, as on a pixel layer. points: the reconstructed
// path [{ x, y, p }], in document pixels, after smoothing. Each mark's d is the distance
// along that path. A path that never moves is a dot: one mark at the firmest pressure.
export function layMarks(points, st) {
  const pts = [];
  for (const q of points) if (!pts.length || Math.hypot(q.x - pts.at(-1).x, q.y - pts.at(-1).y) > 0) pts.push(q);
  const sc = st.brush.scatter, out = [];
  const jitter = (k, x, y) => sc ? [x + (rand(st.seed, k, 0) * 2 - 1) * sc, y + (rand(st.seed, k, 1) * 2 - 1) * sc] : [x, y];
  if (pts.length < 2) {
    if (!points.length) return out;
    const p = Math.max(...points.map(q => q.p ?? 1)), r = st.size / 2 * p, [x, y] = jitter(0, points[0].x, points[0].y);
    return [{ d: 0, x, y, r, a: alphaFor(st, interval(st, r)) }];
  }
  let travelled = 0, next = 0, k = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], L = Math.hypot(b.x - a.x, b.y - a.y);
    while (next <= travelled + L) {
      const u = (next - travelled) / L, p = (a.p ?? 1) + ((b.p ?? 1) - (a.p ?? 1)) * u, r = st.size / 2 * p;
      const step = interval(st, r), [x, y] = jitter(k++, a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u);
      out.push({ d: next, x, y, r, a: alphaFor(st, step) });
      next += step;
    }
    travelled += L;
  }
  return out;
}

// Distance along a polyline [{ x, y }] to the point on it nearest q, searching from index
// `from` on. Returns { d, i }.
function along(pts, cum, q, from) {
  let best = { e: Infinity, d: cum[from], i: from };
  for (let i = Math.max(1, from); i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], vx = b.x - a.x, vy = b.y - a.y, l2 = vx * vx + vy * vy;
    const u = l2 ? Math.max(0, Math.min(1, ((q[0] - a.x) * vx + (q[1] - a.y) * vy) / l2)) : 0;
    const e = Math.hypot(a.x + vx * u - q[0], a.y + vy * u - q[1]);
    if (e < best.e) best = { e, d: cum[i - 1] + Math.sqrt(l2) * u, i: i - 1 };
  }
  return best;
}

// A freehand stroke on a vector layer, at pen-up: the marks the brush laid while the pen was
// down, and anchors fitted to the same path for editing (fit.js). Each anchor's dab distance
// is the distance along the pen's path to where the anchor sits, so the marks between two
// anchors belong to the segment between them.
export function recordStroke(samples, options = {}) {
  const fitted = fitStroke(samples, options);
  if (!fitted) return null;
  const st = { ...fitted, engine: MARKS_ENGINE, loop: null, period: null };
  const pts = [];
  for (const s of samples) if (!pts.length || Math.hypot(s.x - pts.at(-1).x, s.y - pts.at(-1).y) > 0) pts.push(s);
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
  let from = 0, last = 0;
  st.anchors = st.anchors.map((a, j) => {
    let d;
    if (j === 0) d = 0;
    else if (j === st.anchors.length - 1) d = cum.at(-1);
    else { const f = along(pts, cum, [a.x, a.y], from); from = f.i; d = f.d; }
    d = Math.max(d, last); last = d;
    return { ...a, d };
  });
  st.marks = layMarks(samples, st);
  return st;
}

// An engine 1 stroke as an engine 2 one with the very same dabs: what an edit does first,
// so the edit can relay only its own segments. Already engine 2: unchanged.
export function materialize(st) {
  if (st.marks) return st;
  return { ...st, engine: MARKS_ENGINE, marks: dabs(st).map(({ d, x, y, r, a }) => ({ d, x, y, r, a })) };
}

// ---- laying marks again where an edit changed the line ----------------------------------------
// next: the edited stroke, whose marks are still the old ones; changed: the indices of the
// segments the edit changed; source: the stroke the old marks were made on (the stroke
// before the edit), used to look up what the brush did near each address.
//
// Unchanged segments keep their marks exactly. Each run of changed segments gets new marks
// from its start, by arc length along the new curve, at the brush's spacing for each new
// mark's size, so a stretched segment gets more marks and a shrunk one fewer. For each new
// mark at address d (spread evenly along the segment's real length, as anchors' dab
// distances are):
//   * radius and opacity are interpolated from the old marks either side of d, and the
//     radius is scaled by (new pressure / old pressure) there, so Line width at an anchor
//     thickens or thins the ink (the Mac run's rule);
//   * a scattered brush reuses the scatter offset of the nearer old mark, measured from the
//     old centre line, so the texture of the line survives the edit.
// A run with no length at all, when it is the whole stroke, keeps one mark: still a dot.
export function relay(next, changed, source = next) {
  if (!next.marks) throw new Error('relay: an engine 2 stroke is needed (materialize it first)');
  const n = segments(next), old = source.marks ?? [], out = [];
  const L = source.closed && source.loop ? source.loop : 0;
  const pick = d => {                    // the old marks either side of address d, and the weight
    if (!old.length) return null;
    const w = L ? ((d % L) + L) % L : d;
    let lo = 0, hi = old.length;         // first mark past w
    while (lo < hi) { const k = (lo + hi) >> 1; if (old[k].d <= w) lo = k + 1; else hi = k; }
    const left = lo > 0 ? old[lo - 1] : L ? { ...old.at(-1), d: old.at(-1).d - L } : old[0];
    const right = lo < old.length ? old[lo] : L ? { ...old[0], d: old[0].d + L } : old.at(-1);
    const gap = right.d - left.d;
    return { left, right, u: gap > 0 ? Math.min(1, Math.max(0, (w - left.d) / gap)) : 0 };
  };
  const inSource = d => L > 0 || (d >= source.anchors[0].d && d <= source.anchors.at(-1).d);
  const emit = (k, c, Lk, a, e, l) => {
    const t = Lk > 0 ? atLength(c, l, Lk) : 0, d = Lk > 0 ? a + (e - a) * l / Lk : a;
    const p = pressureAt(next, k + t), q = pick(d);
    let [x, y] = point(c, t), r = next.size / 2 * p;
    if (q) {
      r = q.left.r + (q.right.r - q.left.r) * q.u;
      const was = inSource(d) ? pressureAt(source, sAtDab(source, d)) : p;
      if (Math.abs(p - was) > 1e-9) r *= p / Math.max(0.001, was);
      if (next.brush.scatter) {
        const m = q.u < 0.5 ? q.left : q.right, at = pointAt(source, sAtDab(source, m.d));
        x += m.x - at[0]; y += m.y - at[1];
      }
    }
    r = Math.min(1e5, Math.max(0, r));
    const step = interval(next, r);
    out.push({ d, x, y, r, a: alphaFor(next, step) });
    return step;
  };
  let i = 0;
  while (i < n) {
    if (!changed.has(i)) { out.push(...dabs(next, i, i + 1)); i++; continue; }
    let j = i; while (j + 1 < n && changed.has(j + 1)) j++;
    const before = out.length;
    let carry = 0;
    for (let k = i; k <= j; k++) {
      const c = seg(next, k), Lk = length(c), [a, e] = span(next, k);
      let l = carry;
      while (l < Lk) l += emit(k, c, Lk, a, e, l);
      carry = Math.max(0, l - Lk);
    }
    // A whole stroke with no length left is still a dot.
    if (out.length === before && i === 0 && j === n - 1) { const [a, e] = span(next, 0); emit(0, seg(next, 0), 0, a, e, 0); }
    i = j + 1;
  }
  return { ...next, engine: MARKS_ENGINE, marks: out };
}

export { GRID_ENGINE, MARKS_ENGINE, marksBetween };
