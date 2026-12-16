// A vector stroke: a centre line made of cubic Bézier segments, with the pen's pressure at
// each anchor, and what is needed to draw it the same way every time.
//
//   {
//     id, closed,                 closed: the last anchor joins the first (shapes)
//     color: [r, g, b], opacity,
//     size,                       the brush diameter at full pressure, in document pixels
//     brush: { spacing, scatter } dab spacing (a fraction of size) and scatter (pixels)
//     seed,                       the random seed for scatter and texture
//     engine,                     the version of the drawing rules that drew it
//     loop, period,               closed strokes: where the dab count wraps (below)
//     anchors: [{ x, y,           the anchor, in document pixels
//                 ix, iy, ox, oy, its handles, relative to it (in and out)
//                 corner,         true: the handles are independent (a sharp corner)
//                 p,              pressure at the anchor, 0..1
//                 d }]            the dab distance at the anchor (below)
//     marks: [{ d, x, y, r, a }]  engine 2 only: the dabs the brush put down while the pen
//                                 was down, each at its dab distance d (below; marks.js)
//   }
//
// A position along a stroke is a number s from 0 to the number of segments: segment
// floor(s), at t = s − floor(s). Pressure between two anchors goes linearly in t, which
// is what makes splitting exact for pressure as well as for position.
//
// Where the dabs go. Dabs sit at fixed "dab distances" k × spacing. Each anchor records
// its dab distance d, set to the distance along the stroke when the stroke is made, and
// never changed by editing. A segment spreads the dab distances from its anchor's d to the
// next anchor's d evenly along its real length. So:
//   * cutting a segment gives the new end anchors the dab distance the dab grid had there:
//     the pieces' dabs are exactly the dabs they had before;
//   * moving an anchor stretches its two segments' dabs a little, and nothing else moves:
//     an edit redraws only those two segments, not the rest of the stroke.
// A closed stroke's last segment runs to `loop`, the total rounded up to a whole number of
// dabs (`period`), so the count wraps cleanly where the loop closes.

import { point, derivative, slice, length, atLength, flatten } from './bezier.js';

// Engine 1 lays the dabs out from the anchors (dabs() below). Engine 2 strokes carry the
// marks the brush made while the pen was down and draw those (marks.js); an engine 1 reader
// must refuse them rather than draw them from the anchors.
export const GRID_ENGINE = 1, MARKS_ENGINE = 2, ENGINE = 2;

export const segments = st => st.closed ? st.anchors.length : st.anchors.length - 1;
export function seg(st, i) {
  const n = st.anchors.length, a = st.anchors[i % n], b = st.anchors[(i + 1) % n];
  return [[a.x, a.y], [a.x + a.ox, a.y + a.oy], [b.x + b.ix, b.y + b.iy], [b.x, b.y]];
}
const locate = (st, s) => {
  const n = segments(st), w = st.closed ? ((s % n) + n) % n : Math.min(Math.max(s, 0), n);
  let i = Math.floor(w); if (i >= n) i = n - 1;
  return [i, w - i];
};
export function pointAt(st, s) { const [i, t] = locate(st, s); return point(seg(st, i), t); }
export function tangentAt(st, s) { const [i, t] = locate(st, s); return derivative(seg(st, i), t); }
export function pressureAt(st, s) {
  const [i, t] = locate(st, s), n = st.anchors.length;
  return st.anchors[i % n].p + (st.anchors[(i + 1) % n].p - st.anchors[i % n].p) * t;
}

// Distance along the stroke from s = 0 to s.
// The segments' lengths are kept per stroke object: strokes are never changed in place (an
// edit makes a new stroke), so they stay right, and searches that ask for many distances
// along one stroke (nearest, crossings) do not measure every segment again each time.
const segLengths = new WeakMap();
export function lengthTo(st, s) {
  let L = segLengths.get(st);
  if (!L || L.anchors !== st.anchors) { L = { anchors: st.anchors, sum: [0] }; for (let i = 0; i < st.anchors.length; i++) L.sum.push(L.sum[i] + length(seg(st, i))); segLengths.set(st, L); }
  const n = st.anchors.length, whole = Math.floor(s), laps = Math.floor(whole / n), i = whole - laps * n;
  let d = laps * L.sum[n] + L.sum[i];
  if (s > whole) d += length(seg(st, i), s - whole);
  return d;
}
export const totalLength = st => lengthTo(st, segments(st));

// The part of a stroke from s0 to s1, as a new, open stroke. For a closed stroke s1 may
// be past the end (s1 > segments), wrapping round through the first anchor. Every segment
// is cut with de Casteljau, so the piece lies exactly on the original; the new end anchors
// get the pressure the original had there; `start` records how far along the original
// the piece begins, so its dabs stay where they were (see dabs()).
export function sub(st, s0, s1) {
  const n = st.anchors.length, parts = [];
  for (let k = Math.floor(s0); k < s1; k++) {
    const t0 = Math.max(s0 - k, 0), t1 = Math.min(s1 - k, 1);
    if (t1 > t0) parts.push({ c: slice(seg(st, k), t0, t1), a: k + t0, b: k + t1, k });
  }
  const anchors = [];
  const at = (s, p, c) => ({ x: p[0], y: p[1], ix: 0, iy: 0, ox: 0, oy: 0, corner: c, p: pressureAt(st, s), d: dabDistanceAt(st, s) });
  parts.forEach((q, j) => {
    const [p0, p1, p2, p3] = q.c;
    if (j === 0) anchors.push(at(q.a, p0, false));
    const first = anchors.at(-1);
    first.ox = p1[0] - p0[0]; first.oy = p1[1] - p0[1];
    const end = at(q.b, p3, st.anchors[(q.k + 1) % n].corner && j < parts.length - 1);
    end.ix = p2[0] - p3[0]; end.iy = p2[1] - p3[1];
    anchors.push(end);
  });
  // A clip on an end (from an earlier trim, erase.js) stays only on a piece that keeps that end.
  const n0 = segments(st);
  const marks = st.marks ? marksBetween(st, anchors[0].d, anchors.at(-1).d, !st.closed && s1 >= n0) : undefined;
  return { ...st, closed: false, anchors, ...(marks ? { marks } : {}), clipStart: !st.closed && s0 <= 0 ? st.clipStart ?? null : null, clipEnd: !st.closed && s1 >= n0 ? st.clipEnd ?? null : null };
}

// The dab distances a segment runs from and to.
export function span(st, i) {
  const n = st.anchors.length, a = st.anchors[i % n], wraps = Math.floor(i / n) * (st.loop ?? 0);
  const e = (i + 1) % n === 0 && st.closed ? st.loop : st.anchors[(i + 1) % n].d;
  return [a.d + wraps, e + wraps];
}
// The dab distance at position s (s past the end of a closed stroke counts on round the loop).
export function dabDistanceAt(st, s) {
  const i = Math.floor(s) >= segments(st) && !st.closed ? segments(st) - 1 : Math.floor(s), t = s - i;
  const c = seg(st, i), [a, e] = span(st, i);
  return t <= 0 ? a : a + (e - a) * length(c, Math.min(t, 1)) / length(c);
}

// The s at which the dab distance is d: the inverse of dabDistanceAt (by length within the
// segment). On a closed stroke d wraps round the loop.
export function sAtDab(st, d) {
  const n = segments(st);
  if (st.closed && st.loop) d = ((d % st.loop) + st.loop) % st.loop;
  let i = 0;
  while (i < n - 1 && span(st, i)[1] <= d) i++;
  const c = seg(st, i), [a, e] = span(st, i), L = length(c);
  if (!(e > a) || !(L > 0)) return i;
  return i + atLength(c, Math.min(1, Math.max(0, (d - a) / (e - a))) * L, L);
}

// ---- recorded marks (engine 2) -------------------------------------------------------------
// The marks with dab distance in [d0, d1) (and d1 itself when `end`), in order. On a closed
// stroke the range may run past the loop: marks from the next lap come back with d + loop.
export function marksBetween(st, d0, d1, end = false) {
  const m = st.marks, out = [];
  if (!m || !m.length) return out;
  const L = st.closed && st.loop ? st.loop : 0;
  const first = L ? Math.floor(d0 / L) : 0, last = L ? Math.floor(d1 / L) : 0;
  for (let lap = first; lap <= last; lap++) {
    const off = lap * L;
    let lo = 0, hi = m.length;                 // first mark with d + off >= d0
    while (lo < hi) { const k = (lo + hi) >> 1; if (m[k].d + off < d0) lo = k + 1; else hi = k; }
    for (let k = lo; k < m.length; k++) {
      const d = m[k].d + off;
      if (d > d1 || (d === d1 && !end)) break;
      out.push(off ? { ...m[k], d } : m[k]);
    }
  }
  return out;
}

// Give a new stroke its dab distances: the distance along it at each anchor.
// Returns a new stroke (anchors are copied, never changed in place: other strokes, and
// undo, may share them).
export function measure(st) {
  st = { ...st, anchors: st.anchors.map(a => ({ ...a })) };
  let D = 0;
  st.anchors.forEach((a, i) => { a.d = D; if (i < segments(st)) D += length(seg(st, i)); });
  if (st.closed) {
    const sp = spacingOf(st);
    st.period = Math.max(1, Math.ceil(D / sp)); st.loop = st.period * sp;
  } else { st.loop = null; st.period = null; }
  return st;
}

// ---- drawing ----------------------------------------------------------------------------
// A stroke is drawn as dabs, by the same brush engine as a pixel stroke. Two rules keep it
// drawing the same way after any edit, and in every session:
//   * Dabs sit at fixed distances along the stroke, k × spacing, counted from where the
//     original stroke began (start + distance). A piece left by an eraser keeps its start,
//     so its dabs are the very dabs it had before: nothing shifts or shimmers.
//   * Every random choice for a dab (its scatter, its texture) comes from the stroke's
//     seed and the dab's number k, never from a random generator that runs on.
const mix32 = (a) => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
export const rand = (seed, k, j) => mix32(seed ^ Math.imul(k + 1, 0x9E3779B1) ^ Math.imul(j + 1, 0x85EBCA77));

const spacingOf = st => Math.max(0.5, st.brush.spacing * st.size);

// Spacing follows the dab's own size, as a pixel brush's does (Part 1): dabs every
// spacing × diameter. A stroke that does not would bead at light pressure and in tapers,
// where the dabs are small but still a full-pressure step apart (Gemini's build did,
// devnotes #103). But dabs must also sit at fixed dab distances, so cutting and editing
// move none of them. Both at once: a fixed grid that halves where needed.
//   * Level 0: dab distances k × base, base = spacing × full diameter.
//   * Level L: the midpoints between level L − 1's dabs, at (k + (2j + 1) / 2^L) × base.
//     A midpoint is used when the brush there wants a step smaller than its level's
//     parent step: spacing × diameter(at that point) < base / 2^(L − 1).
// Whether a dab exists depends only on its own dab distance and the pressure there, so a
// piece cut from a stroke has exactly the dabs it had. Each dab's random choices come from
// its position on the finest grid, an integer, so they stay put too. With more dabs
// overlapping, each puts down less, so the stroke's opacity does not build up with them:
// opacity per dab = 1 − (1 − opacity)^(step / base).
const LEVELS = 6, FINE = 2 ** LEVELS;

export function dabs(st, from = 0, to = segments(st)) {
  if (st.engine > ENGINE) throw new Error(`stroke drawn by engine ${st.engine}; this version has ${ENGINE}`);
  if (st.marks) {
    // Engine 2: the recorded marks of these segments. The last segment of an open stroke
    // keeps a mark that sits exactly on its end.
    if (from >= to) return [];
    const n = segments(st);
    return marksBetween(st, span(st, from)[0], span(st, to - 1)[1], !st.closed && to >= n);
  }
  const base = spacingOf(st), out = [], sc = st.brush.scatter, wrap = st.period ? st.period * FINE : 0;
  // A dot (a tap: every anchor in one place) is one dab, numbered 0.
  const a0 = st.anchors[0];
  if (!st.closed && from === 0 && st.anchors.every(q => q.x === a0.x && q.y === a0.y)) {
    const p = Math.max(...st.anchors.map(q => q.p));
    return [{ k: 0, d: a0.d, x: a0.x + (sc ? (rand(st.seed, 0, 0) * 2 - 1) * sc : 0), y: a0.y + (sc ? (rand(st.seed, 0, 1) * 2 - 1) * sc : 0), r: (st.size / 2) * p, a: st.opacity }];
  }
  for (let i = from; i < to; i++) {
    const c = seg(st, i), L = length(c), [a, e] = span(st, i), n = st.anchors.length;
    const at = d => atLength(c, ((d - a) / (e - a)) * L, L);
    const want = t => st.brush.spacing * Math.max(1, st.size * pressureAt(st, i + t));
    // The finest level this segment can need (pressure is linear between its two anchors,
    // so its smallest is at one of them): only a bound, to save work.
    const pmin = Math.min(st.anchors[i % n].p, st.anchors[(i + 1) % n].p);
    const need = Math.min(LEVELS, Math.max(0, Math.ceil(Math.log2(base / (st.brush.spacing * Math.max(1, st.size * pmin))))));
    const step = base / 2 ** need;
    for (let m = Math.ceil(a / step - 1e-9); m * step < e - 1e-9; m++) {
      // This grid point's level: how many times its index divides by two.
      let level = need, j = m; while (level > 0 && j % 2 === 0) { j /= 2; level--; }
      const d = m * step, t = at(d);
      if (level > 0 && !(want(t) < base / 2 ** (level - 1))) continue;
      const p = point(c, t), idx = Math.round(d / (base / FINE)), key = wrap ? ((idx % wrap) + wrap) % wrap : idx;
      const x = p[0] + (sc ? (rand(st.seed, key, 0) * 2 - 1) * sc : 0), y = p[1] + (sc ? (rand(st.seed, key, 1) * 2 - 1) * sc : 0);
      const used = level > 0 ? base / 2 ** level : base;
      out.push({ k: key, d, x, y, r: (st.size / 2) * pressureAt(st, i + t), a: 1 - (1 - st.opacity) ** (used / base) });
    }
  }
  return out;
}

// Draws into alpha, a Float32Array of w × h coverage (0..1): the vector layer's own
// picture, in document pixels. A round, anti-aliased dab, put down source-over.
export function render(st, alpha, w, h, from, to) {
  // Clipped ends: only dabs within reach of that end, by dab distance, are clipped.
  const reach = st.size / 2 + 1, d0 = st.anchors[0].d, d1 = st.anchors.at(-1).d;
  const side = (c, x, y) => Math.min(1, Math.max(0, (x + 0.5 - c.x) * c.nx + (y + 0.5 - c.y) * c.ny + 0.5));
  for (const d of dabs(st, from, to)) {
    const cs = !st.closed && st.clipStart && d.d - d0 <= reach ? st.clipStart : null;
    const ce = !st.closed && st.clipEnd && d1 - d.d <= reach ? st.clipEnd : null;
    const x0 = Math.max(0, Math.floor(d.x - d.r - 1)), x1 = Math.min(w - 1, Math.ceil(d.x + d.r + 1));
    const y0 = Math.max(0, Math.floor(d.y - d.r - 1)), y1 = Math.min(h - 1, Math.ceil(d.y + d.r + 1));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const c = Math.min(1, Math.max(0, d.r + 0.5 - Math.hypot(x + 0.5 - d.x, y + 0.5 - d.y))) * d.a;
      const k = c > 0 ? c * (cs ? side(cs, x, y) : 1) * (ce ? side(ce, x, y) : 1) : 0;
      if (k > 0) { const i = y * w + x; alpha[i] += k * (1 - alpha[i]); }
    }
  }
  return alpha;
}

// The stroke's centre line as points, with their positions s along the stroke.
export function centreLine(st, step = 0.25) {
  const out = [];
  for (let i = 0; i < segments(st); i++)
    for (const q of flatten(seg(st, i), step)) if (i === 0 || q.t > 0) out.push({ s: i + q.t, p: q.p });
  return out;
}

// ---- saving -------------------------------------------------------------------------------
// The vector layer's data file (page 15's pw:data): fixed key order, so the same strokes
// always give the same bytes. JSON numbers round-trip doubles exactly.
export function toJSON(strokes) {
  const a = st => ({ id: st.id, closed: st.closed, color: st.color, opacity: st.opacity, size: st.size,
    brush: { spacing: st.brush.spacing, scatter: st.brush.scatter }, seed: st.seed, engine: st.engine, loop: st.loop ?? null, period: st.period ?? null,
    clipStart: st.clipStart ?? null, clipEnd: st.clipEnd ?? null,
    anchors: st.anchors.map(q => ({ x: q.x, y: q.y, ix: q.ix, iy: q.iy, ox: q.ox, oy: q.oy, corner: q.corner, p: q.p, d: q.d })),
    // Engine 2 strokes only, so an engine 1 file is byte for byte what it was.
    ...(st.marks ? { marks: st.marks.map(m => ({ d: m.d, x: m.x, y: m.y, r: m.r, a: m.a })) } : {}) });
  return JSON.stringify({ format: 1, strokes: strokes.map(a) });
}
// Opening checks every number before anything is drawn: a damaged or hand-edited file must
// not put NaN, a coordinate of 1e300 or marks out of order into the layer (the Mac run
// refuses such a layer and keeps its picture, stage 5B's corrupt-data test).
export function fromJSON(text) {
  const strokes = JSON.parse(text).strokes;
  const num = (v, lo = -1e7, hi = 1e7) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
  for (const st of strokes) {
    const bad = why => { throw new Error(`vector data: stroke ${st.id}: ${why}`); };
    if (!Array.isArray(st.anchors) || !st.anchors.length) bad('no anchors');
    if (!num(st.size, 0, 1e5) || !num(st.opacity, 0, 1)) bad('size or opacity out of range');
    for (const q of st.anchors) {
      if (!['x', 'y', 'ix', 'iy', 'ox', 'oy', 'd'].every(k => num(q[k])) || !num(q.p, 0, 1)) bad('an anchor out of range');
    }
    for (let i = 1; i < st.anchors.length; i++) if (st.anchors[i].d < st.anchors[i - 1].d) bad('dab distances out of order');
    if (st.marks) {
      if (!Array.isArray(st.marks)) bad('marks not a list');
      for (let i = 0; i < st.marks.length; i++) {
        const m = st.marks[i];
        if (!['d', 'x', 'y'].every(k => num(m[k])) || !num(m.r, 0, 1e5) || !num(m.a, 0, 1)) bad('a mark out of range');
        if (i && m.d < st.marks[i - 1].d) bad('marks out of order');
      }
    }
  }
  return strokes;
}

let nextId = 1;
export function makeStroke(anchors, props = {}) {
  const st = { id: `s${nextId++}`, closed: false, color: [0, 0, 0], opacity: 1, size: 8,
    brush: { spacing: 0.1, scatter: 0 }, seed: 12345, engine: GRID_ENGINE, anchors, ...props };
  return measure(st);
}
// An anchor with straight handles towards its neighbours is made by line(); smooth curves
// come from fitting (fit.js) or from shapes (edit.js).
export const anchor = (x, y, p = 1, props = {}) => ({ x, y, ix: 0, iy: 0, ox: 0, oy: 0, corner: false, p, ...props });
export function polyline(points, props = {}) {
  const anchors = points.map(([x, y, p = 1]) => anchor(x, y, p, { corner: true }));
  for (let i = 0; i + 1 < anchors.length || (props.closed && i < anchors.length); i++) {
    const a = anchors[i], b = anchors[(i + 1) % anchors.length];
    a.ox = (b.x - a.x) / 3; a.oy = (b.y - a.y) / 3; b.ix = (a.x - b.x) / 3; b.iy = (a.y - b.y) / 3;
  }
  return makeStroke(anchors, props);
}
