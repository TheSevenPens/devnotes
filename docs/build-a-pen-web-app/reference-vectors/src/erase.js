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
//     stroke.js), keep their brush, color, seed and dab positions, and are strokes in their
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

// The same, with the direction of the line st stops at, for clipping a trimmed end (below).
export function crossings(st, barriers) { return crossingsWithLines(st, barriers).map(c => c.s); }

// Two centre lines that run along each other (a stroke traced exactly over another, or a
// copy of it) touch all along that stretch, and the flattened lines "cross" wherever rounding
// puts them: hundreds of crossings, gone again if one line moves by a millionth of a pixel.
// An overlap is not a crossing. A meeting point at sa on st (sb on b) is an overlap when the
// line just before it and just after it both still lie on b, near sb. Where
// one line leaves the other at an angle, only one side lies on b, so that point still counts.
// The test looks a twentieth of a pixel each way, and calls a side "on b" if it is within
// 1/200 of that: lines meeting at more than about 0.3 degrees still cross.
const RUN = 0.05, ON = RUN / 200;
function runsAlong(st, sa, b, sb) {
  const n = segments(st), v = tangentAt(st, sa), speed = Math.hypot(v[0], v[1]);
  if (!speed) return false;
  // Only look near sb on b (about a pixel either way): on a stroke crossing itself, the line
  // at sa is on b too, trivially, and that must not count.
  const vb = tangentAt(b, sb), reach = 1 / (Math.hypot(vb[0], vb[1]) || 1), nb = segments(b);
  const near = s => { const g = Math.abs(s - sb); return (b.closed ? Math.min(g, nb - g) : g) < reach; };
  return [-1, 1].every(side => {
    let s = sa + side * RUN / speed;
    s = st.closed ? ((s % n) + n) % n : Math.min(n, Math.max(0, s));
    const q = nearest(b, pointAt(st, s), near);
    return q && q.d <= ON;
  });
}

export function crossingsWithLines(st, barriers) {
  const A = centreLine(st, 0.5), out = [], n = segments(st), eps = 1e-9;
  // Pairs of chords that might cross, found through a grid of 8 px cells rather than by
  // testing every chord against every other: long strokes have thousands of chords.
  const CELL = 8, box = (a, b) => [Math.floor(Math.min(a[0], b[0]) / CELL), Math.floor(Math.min(a[1], b[1]) / CELL), Math.floor(Math.max(a[0], b[0]) / CELL), Math.floor(Math.max(a[1], b[1]) / CELL)];
  const hit = (P, Q) => {
    const grid = new Map(), res = [];
    for (let j = 1; j < Q.length; j++) {
      const [x0, y0, x1, y1] = box(Q[j - 1].p, Q[j].p);
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) { const k = x * 1e6 + y; (grid.get(k) ?? grid.set(k, []).get(k)).push(j); }
    }
    for (let i = 1; i < P.length; i++) {
      const a = P[i - 1].p, b = P[i].p, [x0, y0, x1, y1] = box(a, b), seen = new Set();
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (const j of grid.get(x * 1e6 + y) ?? []) {
        if (seen.has(j)) continue; seen.add(j);
        const c = Q[j - 1].p, d = Q[j].p;
        const r0 = b[0] - a[0], r1 = b[1] - a[1], s0 = d[0] - c[0], s1 = d[1] - c[1], den = r0 * s1 - r1 * s0;
        if (!den) continue;
        const t = ((c[0] - a[0]) * s1 - (c[1] - a[1]) * s0) / den, u = ((c[0] - a[0]) * r1 - (c[1] - a[1]) * r0) / den;
        if (t < 0 || t > 1 || u < 0 || u > 1) continue;
        res.push({ i, j, sa: P[i - 1].s + (P[i].s - P[i - 1].s) * t, sb: Q[j - 1].s + (Q[j].s - Q[j - 1].s) * u });
      }
    }
    return res.sort((x, y) => x.i - y.i || x.j - y.j);
  };
  const inside = (s, m, closed) => closed || (s > eps && s < m - eps);
  for (const b of barriers) {
    if (b.id === st.id) continue;
    const nb = segments(b);
    for (const h of hit(A, centreLine(b, 0.5))) {
      const [sa, sb] = refine(st, h.sa, b, h.sb);
      if (inside(sa, n, st.closed) && inside(sb, nb, b.closed) && !runsAlong(st, sa, b, sb)) out.push({ s: sa, dir: tangentAt(b, sb) });
    }
  }
  // Crossing itself: segments of the line that are not neighbours.
  for (const h of hit(A, A)) {
    if (h.j <= h.i + 1) continue;
    if (st.closed && h.i === 1 && h.j === A.length - 1) continue;
    const [sa, sb] = refine(st, h.sa, st, h.sb);
    if (runsAlong(st, sa, st, sb)) continue;
    out.push({ s: sa, dir: tangentAt(st, sb) }, { s: sb, dir: tangentAt(st, sa) });
  }
  // Ends resting on the line: the barriers' ends, and st's own (away from that end itself).
  const endsOf = b => b.closed ? [] : [pointAt(b, 0), pointAt(b, segments(b))];
  for (const b of barriers) if (b.id !== st.id) endsOf(b).forEach((e, k) => {
    const q = nearest(st, e);
    if (q && q.d <= END_ON && inside(q.s, n, st.closed)) out.push({ s: q.s, dir: tangentAt(b, k ? segments(b) : 0) });
  });
  if (!st.closed) for (const [e, s0] of [[pointAt(st, 0), 0], [pointAt(st, n), n]]) {
    // "Far from that end": more than 4 × END_ON + 1 px along the stroke from it. Find the s
    // where that distance is reached once (bisection), not a length for every sample.
    const gap = 4 * END_ON + 1, total = lengthTo(st, n), want = s0 ? total - gap : gap;
    let lo = 0, hi = n; for (let k = 0; k < 50; k++) { const m = (lo + hi) / 2; if (lengthTo(st, m) < want) lo = m; else hi = m; }
    const far = s => (s0 ? s < lo : s > lo);
    const q = nearest(st, e, far);
    if (q && q.d <= END_ON && far(q.s) && inside(q.s, n, false)) out.push({ s: q.s, dir: tangentAt(st, s0) });
  }
  // One crossing found twice (from two chords meeting at it, or from both sides of a closed
  // stroke's seam, at s = 0 and s = n) is one crossing: merge any within a millionth of a
  // pixel along the stroke, and on a closed stroke compare the last with the first too.
  if (st.closed) for (const c of out) c.s = ((c.s % n) + n) % n;
  out.sort((a, b) => a.s - b.s);
  const at = out.map(c => lengthTo(st, c.s)), total = lengthTo(st, n);
  const kept = out.filter((v, i) => i === 0 || at[i] - at[i - 1] > 1e-6);
  if (st.closed && kept.length > 1 && total - lengthTo(st, kept.at(-1).s) + lengthTo(st, kept[0].s) <= 1e-6) kept.pop();
  return kept;
}

// The pieces of st left after removing the given open intervals of s, as strokes. For a
// closed stroke, cuts are cyclic, and what is left is open.
// lines: for 'intersection', the crossings with their lines, so each end trimmed at a
// crossing gets a clip along that line (see clipAt). flush: for 'touched', each end left by
// a gap is cut off square across the line (see squareAt).
function keep(st, cuts, lines = null, flush = false) {
  const n = segments(st), out = [];
  const piece = (a, b) => {
    const p = sub(st, a, b);
    if (pieceLen(p) < 0.5) return;
    if (lines) { p.clipStart = clipAt(st, lines, a, 1) ?? p.clipStart; p.clipEnd = clipAt(st, lines, b, -1) ?? p.clipEnd; }
    if (flush) {
      if (st.closed || a > 0) p.clipStart = squareAt(st, a, 1) ?? p.clipStart;
      if (st.closed || b < n) p.clipEnd = squareAt(st, b, -1) ?? p.clipEnd;
    }
    out.push({ ...p, id: `${st.id}.${pieceId++}` });
  };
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

// A thick line trimmed where it crosses a thin one would keep its round end, sticking out
// past the thin line by its own radius. The trimmed end is instead cut off flush along the
// line it was trimmed at: a half-plane through the crossing, along that line's direction,
// keeping the side the piece lies on. Only the dabs near that end are clipped (render() in
// stroke.js), so another part of the same stroke passing through the same place, as in a
// loop, is untouched. The centre line itself is not changed.
function clipAt(st, lines, s, inward) {
  const n = segments(st), m = st.closed ? ((s % n) + n) % n : s;
  const c = lines.find(l => Math.abs(l.s - m) < 1e-9 || (st.closed && Math.abs(Math.abs(l.s - m) - n) < 1e-9));
  if (!c) return null;
  const p = pointAt(st, s), len = Math.hypot(c.dir[0], c.dir[1]) || 1;
  let nx = -c.dir[1] / len, ny = c.dir[0] / len;
  const q = pointAt(st, s + inward * 1e-3);
  if ((q[0] - p[0]) * nx + (q[1] - p[1]) * ny < 0) { nx = -nx; ny = -ny; }
  return { x: p[0], y: p[1], nx, ny };
}

// Touched part only cuts a gap as wide as the eraser in the CENTRE LINE. Left with round
// ends, a line thicker than the eraser closes that gap again with its own ink: a 30 px line
// rubbed with a 10 px eraser shows no gap at all. So each end the gap leaves is cut off
// square across the line, as the Mac run does: the ink gap is then the eraser's width too.
function squareAt(st, s, inward) {
  const t = tangentAt(st, s), l = Math.hypot(t[0], t[1]);
  if (!(l > 1e-12)) return null;
  const p = pointAt(st, s);
  return { x: p[0], y: p[1], nx: inward * t[0] / l, ny: inward * t[1] / l };
}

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
    if (mode === 'touched') { out.push(...keep(st, hits, null, true)); continue; }
    const lines = crossingsWithLines(st, barriers);
    const cuts = spanCuts(st, lines.map(c => c.s), hits);
    if (cuts === 'all') continue;
    out.push(...keep(st, cuts, lines));
  }
  return out;
}

// ---- erasing while the pen moves --------------------------------------------------------
// erase() above defines the result of a swipe. Recomputing it for the whole path at every
// pen sample, and redrawing every stroke it returns, is correct and far too slow: a pen
// sends 200 samples a second, and a big stroke takes milliseconds to redraw (Gemini's
// build stalled for one to two seconds this way, devnotes #103). An app keeps a session
// instead, using what erasing guarantees: it only ever removes more. So:
//   * keep, per touched stroke, what is erased so far: a flag (whole line), which spans
//     between crossings (up to intersection; the crossings are found once, against the
//     snapshot), or the erased intervals (touched part only);
//   * for each new sample, test only the new piece of the path, [previous point, point],
//     and only against strokes whose box it reaches;
//   * report a stroke as changed only when something new is erased from it, and redraw
//     only those. A swipe that keeps rubbing out the same span redraws nothing more.
// result() gives the same strokes as erase() on the whole path.
export class EraseSession {
  constructor(strokes, R, mode, { barriers = strokes } = {}) {
    Object.assign(this, { strokes, R, mode, barriers });
    this.state = new Map();             // stroke id -> what is erased so far
    this.prev = null;
    this.stats = { tested: 0, changed: 0 };
    this.boxes = new Map(strokes.map(st => {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const q of centreLine(st, 1)) { x0 = Math.min(x0, q.p[0]); y0 = Math.min(y0, q.p[1]); x1 = Math.max(x1, q.p[0]); y1 = Math.max(y1, q.p[1]); }
      return [st.id, [x0, y0, x1, y1]];
    }));
  }
  // Returns the ids of the strokes whose picture must be redrawn.
  add(p) {
    const piece = this.prev ? [this.prev, p] : [p], R = this.R, changed = [];
    this.prev = p;
    const bx0 = Math.min(...piece.map(q => q[0])) - R, bx1 = Math.max(...piece.map(q => q[0])) + R;
    const by0 = Math.min(...piece.map(q => q[1])) - R, by1 = Math.max(...piece.map(q => q[1])) + R;
    for (const st of this.strokes) {
      const [x0, y0, x1, y1] = this.boxes.get(st.id);
      if (x1 < bx0 || x0 > bx1 || y1 < by0 || y0 > by1) continue;
      const s = this.state.get(st.id);
      if (s && s.gone) continue;
      this.stats.tested++;
      const hits = touched(st, piece, R);
      if (!hits.length) continue;
      if (this.grow(st, hits)) { changed.push(st.id); this.stats.changed++; }
    }
    return changed;
  }
  // Adds hits to a stroke's erased state; true if anything new was erased.
  grow(st, hits) {
    let s = this.state.get(st.id);
    if (this.mode === 'whole') { this.state.set(st.id, { gone: true }); return true; }
    if (this.mode === 'touched') {
      if (!s) this.state.set(st.id, s = { cuts: [] });
      const before = s.cuts.reduce((k, [u, v]) => k + v - u, 0);
      s.cuts = merge([...s.cuts, ...hits]);
      return s.cuts.reduce((k, [u, v]) => k + v - u, 0) > before + 1e-12;
    }
    if (!s) {
      const lines = crossingsWithLines(st, this.barriers), n = segments(st), T = lines.map(c => c.s);
      const spans = st.closed ? (T.length ? T.map((t, j) => [t, j + 1 < T.length ? T[j + 1] : T[0] + n]) : [[0, n]]) : [0, ...T, n].slice(0, -1).map((t, j) => [t, [...T, n][j]]);
      this.state.set(st.id, s = { lines, spans, erased: spans.map(() => false) });
    }
    const n = segments(st);
    let grew = false;
    s.spans.forEach(([a, b], j) => {
      if (!s.erased[j] && hits.some(([u, v]) => [-n, 0, n].some(o => u + o < b && v + o > a))) { s.erased[j] = true; grew = true; }
    });
    return grew;
  }
  result() {
    const out = [];
    for (const st of this.strokes) {
      const s = this.state.get(st.id);
      if (!s) { out.push(st); continue; }
      if (s.gone) continue;
      if (this.mode === 'touched') { out.push(...keep(st, s.cuts, null, true)); continue; }
      if (s.erased.every(Boolean) || (!st.closed && s.lines.length === 0)) continue;
      out.push(...keep(st, s.spans.filter((_, j) => s.erased[j]), s.lines));
    }
    return out;
  }
}
function merge(iv) {
  iv.sort((a, b) => a[0] - b[0]);
  const out = [];
  for (const [u, v] of iv) { const l = out.at(-1); if (l && u <= l[1] + 1e-9) l[1] = Math.max(l[1], v); else out.push([u, v]); }
  return out;
}
