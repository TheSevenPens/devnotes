// Editing vector strokes (stage 5B): shapes as strokes, moving an anchor, Connect, Simplify,
// and filling up to the vector path.

import { makeStroke, anchor, segments, seg, centreLine, pressureAt, pointAt, tangentAt, measure, dabs, dabDistanceAt } from './stroke.js';
import { fitStroke } from './fit.js';
import { length } from './bezier.js';
import { materialize, relay } from './marks.js';

// ---- shapes are strokes ------------------------------------------------------------------
// A rectangle or an ellipse is an ordinary closed stroke, so the erasers, Connect and the
// control-point tools work on shapes and freehand lines alike.
export function rectangle(x0, y0, x1, y1, props = {}) {
  const pts = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const anchors = pts.map(([x, y]) => anchor(x, y, 1, { corner: true }));
  anchors.forEach((a, i) => {
    const b = anchors[(i + 1) % 4];
    a.ox = (b.x - a.x) / 3; a.oy = (b.y - a.y) / 3; b.ix = (a.x - b.x) / 3; b.iy = (a.y - b.y) / 3;
  });
  return makeStroke(anchors, { closed: true, ...props });
}
export function ellipse(cx, cy, rx, ry, props = {}) {
  const k = 0.5522847498;              // four cubic quarter-arcs: within 0.03% of the radius
  const anchors = [[1, 0], [0, 1], [-1, 0], [0, -1]].map(([u, v]) =>
    anchor(cx + rx * u, cy + ry * v, 1, { ix: v * rx * k, iy: -u * ry * k, ox: -v * rx * k, oy: u * ry * k }));
  return makeStroke(anchors, { closed: true, ...props });
}

// ---- moving an anchor -------------------------------------------------------------------------
// Moves anchor i (its handles with it). Returns the stroke, and the rectangle of the layer
// to redraw: the two segments next to it, before and after. Dab distances are not changed
// (stroke.js), and only those two segments get new marks (relay, marks.js), laid along their
// new length: a segment stretched to three times its length gets three times the marks, not
// the same marks three times as far apart. Nothing else moves.
const touchedBy = (st, i) => {
  const n = st.anchors.length, nseg = segments(st);
  return [...new Set([i - 1, i].filter(j => st.closed ? true : j >= 0 && j < nseg).map(j => ((j % n) + n) % n))];
};
function editAnchor(st, i, change) {
  st = materialize(st);
  const touched = touchedBy(st, i);
  const box = (s) => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const j of touched) for (const d of dabs(s, j, j + 1)) {
      x0 = Math.min(x0, d.x - d.r - 1); y0 = Math.min(y0, d.y - d.r - 1); x1 = Math.max(x1, d.x + d.r + 1); y1 = Math.max(y1, d.y + d.r + 1);
    }
    return [x0, y0, x1, y1];
  };
  const before = box(st);
  const anchors = st.anchors.map((a, j) => j === i ? change(a) : a);
  const out = relay({ ...st, anchors }, new Set(touched), st);
  const after = box(out);
  return { stroke: out, dirty: [Math.floor(Math.min(before[0], after[0])), Math.floor(Math.min(before[1], after[1])), Math.ceil(Math.max(before[2], after[2])), Math.ceil(Math.max(before[3], after[3]))] };
}
export const moveAnchor = (st, i, dx, dy) => editAnchor(st, i, a => ({ ...a, x: a.x + dx, y: a.y + dy }));
// Line width at a point (Clip Studio Paint's Adjust line width): the pressure at anchor i.
// The marks of its two segments are laid again, each scaled by new pressure / old pressure
// at its place, so the line thickens or thins there and nowhere else.
export const setPressure = (st, i, p) => editAnchor(st, i, a => ({ ...a, p: Math.min(1, Math.max(0, p)) }));

// ---- Connect ----------------------------------------------------------------------------------
// An end of a stroke: { id, end: 'start' | 'end' }.
// Engine 1 lays its dabs out again (measure). An engine 2 stroke keeps its marks: the
// addresses run the other way (d becomes first + last − d), so every mark stays where it is.
export function reverse(st) {
  const flip = a => ({ ...a, ix: a.ox, iy: a.oy, ox: a.ix, oy: a.iy });
  if (!st.marks) {
    const anchors = st.anchors.slice().reverse().map(flip);
    return measure({ ...st, anchors, clipStart: st.clipEnd ?? null, clipEnd: st.clipStart ?? null });
  }
  if (st.closed) {
    // Keep the first anchor first: [a0, a(n-1), ..., a1], addresses loop − d (0 stays 0).
    const L = st.loop, back = d => d === 0 ? 0 : L - d;
    const anchors = [st.anchors[0], ...st.anchors.slice(1).reverse()].map(a => ({ ...flip(a), d: back(a.d) }));
    const marks = st.marks.map(m => ({ ...m, d: back(m.d) })).sort((x, y) => x.d - y.d);
    return { ...st, anchors, marks };
  }
  const S = st.anchors[0].d + st.anchors.at(-1).d;
  const anchors = st.anchors.slice().reverse().map(a => ({ ...flip(a), d: S - a.d }));
  const marks = st.marks.slice().reverse().map(m => ({ ...m, d: S - m.d }));
  return { ...st, anchors, marks, clipStart: st.clipEnd ?? null, clipEnd: st.clipStart ?? null };
}
const endPoint = (st, end) => { const a = end === 'start' ? st.anchors[0] : st.anchors.at(-1); return [a.x, a.y]; };

// Join two chosen ends with a straight segment. Two ends of one stroke close it into a
// loop. The joined stroke takes the first stroke's brush, color and seed. Both strokes keep
// every mark where it was (both become engine 2 first); only the new segment gets marks,
// laid along it with sizes going from one end's last mark to the other's first (the Mac run;
// the reference's first version laid the whole joined stroke out afresh, which moved every
// dab of a scattered line). Returns the layer's new list of strokes.
export function connect(strokes, a, b) {
  const A = strokes.find(s => s.id === a.id), Bs = strokes.find(s => s.id === b.id);
  if (!A || !Bs || A.closed || Bs.closed) throw new Error('Connect joins the ends of open strokes');
  if (a.id === b.id) {
    if (a.end === b.end) throw new Error('choose two different ends');
    const first = A.anchors[0], last = A.anchors.at(-1);
    const M = materialize(A), anchors = M.anchors.map(x => ({ ...x }));
    anchors.at(-1).ox = (first.x - last.x) / 3; anchors.at(-1).oy = (first.y - last.y) / 3; anchors.at(-1).corner = true;
    anchors[0].ix = (last.x - first.x) / 3; anchors[0].iy = (last.y - first.y) / 3; anchors[0].corner = true;
    // The loop's addresses run on from the last anchor across the closing segment.
    const d0 = anchors[0].d;
    anchors.forEach(q => { q.d -= d0; });
    const marks = M.marks.map(m => ({ ...m, d: m.d - d0 }));
    const loop = anchors.at(-1).d + Math.hypot(first.x - last.x, first.y - last.y);
    const shaped = { ...M, anchors, marks, closed: true, loop: loop > anchors.at(-1).d ? loop : anchors.at(-1).d + 1e-9, period: null, clipStart: null, clipEnd: null };
    const joined = relay(shaped, new Set([anchors.length - 1]), shaped);
    return strokes.map(s => s.id === A.id ? joined : s);
  }
  const mA = materialize(A), mB = materialize(Bs);
  const P = a.end === 'end' ? mA : reverse(mA), Q = b.end === 'start' ? mB : reverse(mB);
  const pa = P.anchors.map(x => ({ ...x })), qa = Q.anchors.map(x => ({ ...x }));
  const l = pa.at(-1), f = qa[0];
  l.ox = (f.x - l.x) / 3; l.oy = (f.y - l.y) / 3; l.corner = true;
  f.ix = (l.x - f.x) / 3; f.iy = (l.y - f.y) / 3; f.corner = true;
  // Q's addresses carry on from P's end across the new segment.
  const shift = l.d + Math.hypot(f.x - l.x, f.y - l.y) - f.d;
  qa.forEach(q => { q.d += shift; });
  const marks = [...P.marks, ...Q.marks.map(m => ({ ...m, d: m.d + shift }))];
  // The joined ends are no longer ends: their clips go. The outer ends keep theirs.
  const shaped = { ...P, id: A.id, anchors: [...pa, ...qa], marks, loop: null, period: null, clipStart: P.clipStart ?? null, clipEnd: Q.clipEnd ?? null };
  const joined = relay(shaped, new Set([pa.length - 1]), shaped);
  return strokes.filter(s => s.id !== Bs.id).map(s => s.id === A.id ? joined : s);
}

// The open end nearest p within `reach` document pixels, other than `skip`: what the pen is
// over. Give reach in SCREEN pixels divided by the zoom (the Mac run uses 14 / zoom), so the
// target is the same size under the pen at every zoom. While a Connect drag is under way, the
// app shows this end as the target (the Mac run rings it green) and snaps the preview to it.
export function endTarget(strokes, p, reach, skip = null) {
  let best = null, bd = reach;
  for (const s of strokes) if (!s.closed) for (const end of ['start', 'end']) {
    if (skip && skip.id === s.id && skip.end === end) continue;
    const q = endPoint(s, end), d = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (d <= bd) { bd = d; best = { id: s.id, end }; }
  }
  return best;
}

// Connect by gesture, as in Clip Studio Paint: the drag must start on an end, and joins it to
// the end under the pen when it lifts, each within `reach`. A drag that starts or lifts away
// from an end joins nothing (the app says why, rather than guessing). Where many ends are close
// together this can choose the wrong one; that is why the app also lets the artist choose the
// two ends themselves. Keep it a mode of its own: on the Cintiq, Seven took dragging an end in
// the ordinary anchor-moving mode for joining, until Connect had its own button and target ring.
export function connectByGesture(strokes, gesture, reach = 10) {
  const a = endTarget(strokes, gesture[0], reach), b = a && endTarget(strokes, gesture.at(-1), reach, a);
  return a && b ? { a, b, strokes: connect(strokes, a, b) } : null;
}

// ---- Simplify ---------------------------------------------------------------------------------
// Fewer anchors, the same line within `tolerance` pixels: refit the stroke's own centre line.
// Three things the Mac run learned on the Cintiq (its first Simplify fitted straight pieces and
// put visible corners into a smooth wavy stroke):
//   * Smooth stays smooth. The line is refitted with cubics whose handles share one direction
//     at every new anchor, and NO new corners are looked for: a tight smooth turn is not made
//     sharp. The corners kept are the stroke's own corner anchors where the line really turns
//     (more than 65°); a corner anchor on a straight run is dropped like any other.
//   * A closed stroke stays closed, its seam as smooth as the rest unless it is a corner.
//   * The ink keeps its grain: the new anchors carry the dab distances the old line had at
//     their places, and the marks are laid again along the new line from the old ones (relay,
//     marks.js), so a scattered line keeps its scatter and a pressure taper its taper.
// A stroke that would not get fewer anchors is returned as it was.
const SHARP = Math.cos(65 * Math.PI / 180);
export function simplify(st, tolerance = 1.5) {
  const m = materialize(st), n = segments(m), na = m.anchors.length;
  if (n < 2) return st;
  const unit = v => { const l = Math.hypot(v[0], v[1]); return l > 1e-12 ? [v[0] / l, v[1] / l] : null; };
  const turnAt = k => {
    const into = unit(tangentAt(m, k === 0 ? (m.closed ? n - 1e-9 : 0) : k - 1e-9)), out = unit(tangentAt(m, k));
    return into && out ? into[0] * out[0] + into[1] * out[1] : 1;
  };
  const sharp = k => m.anchors[k].corner && turnAt(k) < SHARP;
  const breaks = [];
  for (let k = 1; k < na; k++) if (sharp(k)) breaks.push(k);
  const seamSharp = m.closed && sharp(0);
  const stops = [0, ...breaks, n];
  const anchors = [];
  for (let r = 0; r + 1 < stops.length; r++) {
    const s0 = stops[r], s1 = stops[r + 1], pts = [];
    for (const q of centreLine(m, 0.5)) if (q.s >= s0 - 1e-12 && q.s <= s1 + 1e-12) {
      if (pts.length && Math.hypot(q.p[0] - pts.at(-1).x, q.p[1] - pts.at(-1).y) < 0.01) continue;
      pts.push({ x: q.p[0], y: q.p[1], p: pressureAt(m, q.s), s: q.s });
    }
    if (pts.length < 2) continue;
    const opts = { tolerance, pressureTolerance: 0.08, findCorners: false };
    if (m.closed && !seamSharp && s0 === 0 && s1 === n) {
      const t = unit(tangentAt(m, 0));
      if (t) { opts.startDir = t; opts.endDir = [-t[0], -t[1]]; }
    } else if (m.closed && !seamSharp) {
      if (s0 === 0) { const t = unit(tangentAt(m, 0)); if (t) opts.startDir = t; }
      if (s1 === n) { const t = unit(tangentAt(m, 0)); if (t) opts.endDir = [-t[0], -t[1]]; }
    }
    const f = fitStroke(pts, opts);
    // Each fitted anchor is one of the points; find its s on the old line, in order.
    let from = 0;
    const fitted = f.anchors.map(a => {
      while (from < pts.length - 1 && !(pts[from].x === a.x && pts[from].y === a.y)) from++;
      return { ...a, s: pts[from].s };
    });
    fitted.forEach((a, j) => {
      if (j === 0 && anchors.length) {          // the run's first anchor is the last one's end
        const prev = anchors.at(-1);
        Object.assign(prev, { ox: a.ox, oy: a.oy, corner: true });
      } else anchors.push(a);
    });
  }
  if (m.closed) {
    // The last anchor is the first one again: give its incoming handle to the first.
    const last = anchors.pop(), first = anchors[0];
    Object.assign(first, { ix: last.ix, iy: last.iy, corner: seamSharp });
  } else anchors[0].corner = m.anchors[0].corner;
  if (anchors.length >= na) return st;
  const out = anchors.map(({ s, ...a }) => ({ ...a, d: !m.closed && s >= n ? m.anchors.at(-1).d : dabDistanceAt(m, s) }));
  const shaped = { ...m, anchors: out };
  return relay(shaped, new Set(out.map((_, k) => k).slice(0, segments(shaped))), m);
}

// ---- fill up to the vector path ---------------------------------------------------------------
// Fill on a raster layer, stopping at the vector strokes' CENTRE LINES, not at their ink.
// The centre lines are drawn as one-pixel walls, 8-connected; the fill spreads 4-connected,
// so it cannot slip through a diagonal step. The wall pixels next to the fill are then
// filled too ("include vector path"), so the fill reaches the centre line and the ink
// above covers the join: no halo, and no leak through gaps in textured or scattered ink.
export function fillToVectorPath(strokes, w, h, sx, sy) {
  const wall = new Uint8Array(w * h);
  const mark = (x, y) => { x = Math.floor(x); y = Math.floor(y); if (x >= 0 && y >= 0 && x < w && y < h) wall[y * w + x] = 1; };
  for (const st of strokes) {
    const cl = centreLine(st, 0.2);
    for (let i = 1; i < cl.length; i++) {
      // Step pixel by pixel so consecutive wall pixels always touch, at least diagonally.
      const [a, b] = [cl[i - 1].p, cl[i].p], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 4) + 1;
      for (let k = 0; k <= n; k++) mark(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n);
    }
  }
  const fill = new Uint8Array(w * h), stack = [];
  const seed = Math.floor(sy) * w + Math.floor(sx);
  if (wall[seed]) return fill;
  stack.push(seed); fill[seed] = 1;
  while (stack.length) {
    const i = stack.pop(), x = i % w, y = (i - x) / w;
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const j = ny * w + nx;
      if (!fill[j] && !wall[j]) { fill[j] = 1; stack.push(j); }
    }
  }
  // Include the path: wall pixels beside the filled area.
  const grown = fill.slice();
  for (let i = 0; i < w * h; i++) if (wall[i] && !fill[i]) {
    const x = i % w, y = (i - x) / w;
    if ((x > 0 && fill[i - 1]) || (x < w - 1 && fill[i + 1]) || (y > 0 && fill[i - w]) || (y < h - 1 && fill[i + w])) grown[i] = 1;
  }
  return grown;
}

export { pointAt, seg, length };
