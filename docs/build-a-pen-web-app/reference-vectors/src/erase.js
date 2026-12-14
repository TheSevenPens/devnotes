// The vector eraser, in its three modes, as in Clip Studio Paint:
//
//   'whole'         every stroke the eraser touches is deleted
//   'intersection'  the part of a touched stroke between the crossings either side of the
//                   touch is deleted ("erase up to intersection")
//   'touched'       only the part of the centre line within the eraser is deleted, leaving
//                   a gap as wide as the eraser
//
// The rules all three share:
//   * A stroke is touched where its CENTRE LINE comes within the eraser's radius R of the
//     eraser's path, not where its ink does. Rubbing the edge of a thick line does nothing.
//   * Erasing deletes and splits strokes; it never adds an invisible "transparent" stroke.
//   * What is left is exactly what was there: pieces are cut with de Casteljau (sub() in
//     stroke.js), keep their brush, colour, seed and dab positions, and are strokes in their
//     own right. A piece shorter than half a pixel is dropped.
//   * One swipe of the eraser, pen-down to pen-up, is one undo step.
//   * A swipe is worked out from the strokes AS THEY WERE AT PEN-DOWN (a snapshot) and the
//     whole path so far: crossings are found in the snapshot, never in strokes the same
//     swipe has already cut. So the result does not depend on the order the swipe met
//     things in, and erasing one arm of a "+" cannot make the bar it crossed lose its
//     crossing and vanish whole. While the pen moves, redo this from the snapshot with the
//     longer path, and show the result.
//
// Crossings are where two centre lines cross (or a centre line crosses itself), anywhere
// inside both; a line whose END lies on another's centre line (within half a pixel) stops
// it too, as a T-junction (see crossings()). A line that only touches another with its
// ink, or ends near it by eye, does not. Which strokes can be crossed (the barriers) is the eraser's scope: the current
// layer, the current layer and the reference layers, or every visible vector layer. Raster
// layers never are.

import { segments, sub, pointAt, tangentAt, lengthTo, centreLine } from './stroke.js';

let pieceId = 1;
const dist2seg = (p, a, b) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
};
export function distToPath(p, path) {
  if (path.length === 1) return Math.hypot(p[0] - path[0][0], p[1] - path[0][1]);
  let d = Infinity;
  for (let i = 1; i < path.length; i++) d = Math.min(d, dist2seg(p, path[i - 1], path[i]));
  return d;
}

// The intervals [u, v] of s where the centre line is within R of the path, sorted, with
// their ends found to a tiny fraction of a pixel. (For a closed stroke, a touch across the
// first anchor comes back as two, at both ends; the cyclic cutting in keep() joins them.)
export function touched(st, path, R) {
  const cl = centreLine(st, 0.25), runs = [];
  const inside = s => distToPath(pointAt(st, s), path) <= R;
  const edge = (a, b) => { for (let i = 0; i < 30; i++) { const m = (a + b) / 2; if (inside(m) === inside(a)) a = m; else b = m; } return (a + b) / 2; };
  let open = null;
  for (let i = 0; i < cl.length; i++) {
    const hit = distToPath(cl[i].p, path) <= R;
    if (hit && open === null) open = i === 0 ? cl[0].s : edge(cl[i - 1].s, cl[i].s);
    if (!hit && open !== null) { runs.push([open, edge(cl[i - 1].s, cl[i].s)]); open = null; }
  }
  if (open !== null) runs.push([open, cl.at(-1).s]);
  return runs;
}

// Where st must stop: sorted s values. Two kinds:
//   * crossings: st's centre line crosses a barrier's, or itself;
//   * ends resting on it: a barrier's end (or st's own other end) lies on st's centre line,
//     within END_ON pixels: a T-junction. Trimming a line back to a crossing leaves its end
//     exactly on the other line, and the artist sees a junction there; Clip Studio Paint
//     stops at it too (checked by Seven, 13 December 2026). Lines that end near another by
//     eye, more than END_ON away, do not count.
// Both are found roughly on flattened lines, then made exact on the curves themselves
// (Newton's method), so a trimmed end lies on the other line to within 1e-9 pixels.
export const END_ON = 0.5;
const sub2 = (a, b) => [a[0] - b[0], a[1] - b[1]], dot = (a, b) => a[0] * b[0] + a[1] * b[1];

// Exact crossing near (sa on A, sb on B): solve A(sa) = B(sb).
function refine(A, sa, B, sb) {
  for (let k = 0; k < 30; k++) {
    const f = sub2(pointAt(A, sa), pointAt(B, sb)), da = tangentAt(A, sa), db = tangentAt(B, sb);
    const det = -da[0] * db[1] + db[0] * da[1];
    if (!det) break;
    const ka = (-f[0] * -db[1] + db[0] * -f[1]) / det, kb = (da[0] * -f[1] - -f[0] * da[1]) / det;
    sa += ka; sb += kb;
    if (Math.abs(ka) + Math.abs(kb) < 1e-14) break;
  }
  return [sa, sb];
}
// The s on st nearest to point p, searched only where `allow(s)` is true.
export function nearest(st, p, allow = () => true) {
  let best = null, bd = Infinity;
  for (const q of centreLine(st, 0.5)) if (allow(q.s)) { const d = Math.hypot(q.p[0] - p[0], q.p[1] - p[1]); if (d < bd) { bd = d; best = q.s; } }
  if (best === null) return null;
  const n = segments(st);
  for (let k = 0; k < 30; k++) {
    const d = sub2(pointAt(st, best), p), t = tangentAt(st, best), tt = dot(t, t);
    if (!tt) break;
    const step = dot(d, t) / tt;
    best = st.closed ? best - step : Math.min(n, Math.max(0, best - step));
    if (Math.abs(step) < 1e-14) break;
  }
  return { s: best, d: Math.hypot(...sub2(pointAt(st, best), p)) };
}

export function crossings(st, barriers) {
  const A = centreLine(st, 0.5), out = [], n = segments(st), eps = 1e-9;
  const hit = (P, Q) => {
    const res = [];
    for (let i = 1; i < P.length; i++) for (let j = 1; j < Q.length; j++) {
      const a = P[i - 1].p, b = P[i].p, c = Q[j - 1].p, d = Q[j].p;
      const r = [b[0] - a[0], b[1] - a[1]], s = [d[0] - c[0], d[1] - c[1]], den = r[0] * s[1] - r[1] * s[0];
      if (!den) continue;
      const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / den, u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den;
      if (t < 0 || t > 1 || u < 0 || u > 1) continue;
      res.push({ i, j, sa: P[i - 1].s + (P[i].s - P[i - 1].s) * t, sb: Q[j - 1].s + (Q[j].s - Q[j - 1].s) * u });
    }
    return res;
  };
  const inside = (s, m, closed) => closed || (s > eps && s < m - eps);
  for (const b of barriers) {
    if (b.id === st.id) continue;
    const nb = segments(b);
    for (const h of hit(A, centreLine(b, 0.5))) {
      const [sa, sb] = refine(st, h.sa, b, h.sb);
      if (inside(sa, n, st.closed) && inside(sb, nb, b.closed)) out.push(sa);
    }
  }
  // Crossing itself: segments of the line that are not neighbours.
  for (const h of hit(A, A)) {
    if (h.j <= h.i + 1) continue;
    if (st.closed && h.i === 1 && h.j === A.length - 1) continue;
    out.push(...refine(st, h.sa, st, h.sb));
  }
  // Ends resting on the line: the barriers' ends, and st's own (away from that end itself).
  const endsOf = b => b.closed ? [] : [pointAt(b, 0), pointAt(b, segments(b))];
  for (const b of barriers) if (b.id !== st.id) for (const e of endsOf(b)) {
    const q = nearest(st, e);
    if (q && q.d <= END_ON && inside(q.s, n, st.closed)) out.push(q.s);
  }
  if (!st.closed) for (const [e, s0] of [[pointAt(st, 0), 0], [pointAt(st, n), n]]) {
    const far = s => Math.abs(lengthTo(st, s) - lengthTo(st, s0)) > 4 * END_ON + 1;
    const q = nearest(st, e, far);
    if (q && q.d <= END_ON && far(q.s) && inside(q.s, n, false)) out.push(q.s);
  }
  out.sort((a, b) => a - b);
  return out.filter((v, i) => i === 0 || v - out[i - 1] > 1e-6);
}

// The pieces of st left after removing the given open intervals of s, as strokes. For a
// closed stroke, cuts are cyclic, and what is left is open.
function keep(st, cuts) {
  const n = segments(st), out = [];
  const piece = (a, b) => { const p = sub(st, a, b); if (pieceLen(p) >= 0.5) out.push({ ...p, id: `${st.id}.${pieceId++}` }); };
  if (!cuts.length) return [st];
  cuts = [...cuts].sort((x, y) => x[0] - y[0]);
  if (!st.closed) {
    let at = 0;
    for (const [u, v] of cuts) { if (u > at) piece(at, u); at = Math.max(at, v); }
    if (at < n) piece(at, n);
  } else {
    // Rotate so the first cut starts the loop; the gaps between cuts are what is left.
    for (let i = 0; i < cuts.length; i++) {
      const end = cuts[i][1], next = i + 1 < cuts.length ? cuts[i + 1][0] : cuts[0][0] + n;
      if (next > end) piece(end, next);
    }
  }
  return out;
}
const pieceLen = p => lengthTo(p, segments(p));

// Cuts for 'intersection': the spans between neighbouring crossings that the eraser touched.
function spanCuts(st, T, hits) {
  const n = segments(st);
  const overlaps = (a, b) => hits.some(([u, v]) => [-n, 0, n].some(o => u + o < b && v + o > a));
  if (!st.closed) {
    const bounds = [0, ...T, n], cuts = [];
    for (let j = 0; j + 1 < bounds.length; j++) if (overlaps(bounds[j], bounds[j + 1])) cuts.push([bounds[j], bounds[j + 1]]);
    return cuts.length === bounds.length - 1 ? 'all' : cuts;
  }
  if (T.length === 0) return 'all';
  const spans = T.map((t, j) => [t, j + 1 < T.length ? T[j + 1] : T[0] + n]);
  const cuts = spans.filter(([a, b]) => overlaps(a, b));
  return cuts.length === spans.length ? 'all' : cuts;
}

// One eraser swipe. strokes: the current layer's strokes at pen-down. barriers: the
// strokes that can stop 'intersection' (the scope), also as at pen-down. path: the eraser's
// points so far; R its radius. Returns the layer's new list of strokes; the swipe's undo
// step is the pair (strokes, result).
export function erase(strokes, path, R, mode, { barriers = strokes, snapshot = true } = {}) {
  if (!snapshot) {
    // Not how to do it (kept to show why): each step of the path against what the steps
    // before it left.
    let cur = strokes;
    for (let i = 0; i < path.length; i++) cur = erase(cur, path.slice(Math.max(0, i - 1), i + 1), R, mode, { barriers: barriers === strokes ? cur : barriers, snapshot: true });
    return cur;
  }
  const out = [];
  for (const st of strokes) {
    const hits = touched(st, path, R);
    if (!hits.length) { out.push(st); continue; }
    if (mode === 'whole') continue;
    if (mode === 'touched') { out.push(...keep(st, hits)); continue; }
    const cuts = spanCuts(st, crossings(st, barriers), hits);
    if (cuts === 'all') continue;
    out.push(...keep(st, cuts));
  }
  return out;
}
