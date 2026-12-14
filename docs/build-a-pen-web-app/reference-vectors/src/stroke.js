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

export const ENGINE = 1;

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
export function lengthTo(st, s) {
  let d = 0;
  const whole = Math.floor(s);
  for (let i = 0; i < whole; i++) d += length(seg(st, i % st.anchors.length));
  if (s > whole) d += length(seg(st, whole % st.anchors.length), s - whole);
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
  return { ...st, closed: false, anchors };
}

// The dab distances a segment runs from and to.
function span(st, i) {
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

export function dabs(st, from = 0, to = segments(st)) {
  if (st.engine > ENGINE) throw new Error(`stroke drawn by engine ${st.engine}; this version has ${ENGINE}`);
  const sp = spacingOf(st), out = [];
  for (let i = from; i < to; i++) {
    const c = seg(st, i), L = length(c), [a, e] = span(st, i);
    for (let k = Math.ceil(a / sp - 1e-9); k * sp < e - 1e-9; k++) {
      const t = atLength(c, ((k * sp - a) / (e - a)) * L, L), p = point(c, t);
      const kk = st.period ? ((k % st.period) + st.period) % st.period : k;   // closed: the count wraps
      const pr = pressureAt(st, i + t), sc = st.brush.scatter;
      const x = p[0] + (sc ? (rand(st.seed, kk, 0) * 2 - 1) * sc : 0), y = p[1] + (sc ? (rand(st.seed, kk, 1) * 2 - 1) * sc : 0);
      out.push({ k: kk, x, y, r: (st.size / 2) * pr });
    }
  }
  return out;
}

// Draws into alpha, a Float32Array of w × h coverage (0..1): the vector layer's own
// picture, in document pixels. A round, anti-aliased dab, put down source-over.
export function render(st, alpha, w, h, from, to) {
  for (const d of dabs(st, from, to)) {
    const x0 = Math.max(0, Math.floor(d.x - d.r - 1)), x1 = Math.min(w - 1, Math.ceil(d.x + d.r + 1));
    const y0 = Math.max(0, Math.floor(d.y - d.r - 1)), y1 = Math.min(h - 1, Math.ceil(d.y + d.r + 1));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const c = Math.min(1, Math.max(0, d.r + 0.5 - Math.hypot(x + 0.5 - d.x, y + 0.5 - d.y))) * st.opacity;
      if (c > 0) { const i = y * w + x; alpha[i] += c * (1 - alpha[i]); }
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
    anchors: st.anchors.map(q => ({ x: q.x, y: q.y, ix: q.ix, iy: q.iy, ox: q.ox, oy: q.oy, corner: q.corner, p: q.p, d: q.d })) });
  return JSON.stringify({ format: 1, strokes: strokes.map(a) });
}
export const fromJSON = text => JSON.parse(text).strokes;

let nextId = 1;
export function makeStroke(anchors, props = {}) {
  const st = { id: `s${nextId++}`, closed: false, color: [0, 0, 0], opacity: 1, size: 8,
    brush: { spacing: 0.1, scatter: 0 }, seed: 12345, engine: ENGINE, anchors, ...props };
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
