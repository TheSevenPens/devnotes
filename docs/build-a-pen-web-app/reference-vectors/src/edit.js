// Editing vector strokes (stage 5B): shapes as strokes, moving an anchor, Connect, Simplify,
// and filling up to the vector path.

import { makeStroke, anchor, segments, seg, centreLine, pressureAt, pointAt, measure, dabs } from './stroke.js';
import { fitStroke } from './fit.js';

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
// (stroke.js), so nothing else moves.
export function moveAnchor(st, i, dx, dy) {
  const n = st.anchors.length, nseg = segments(st);
  const touched = [i - 1, i].filter(j => st.closed ? true : j >= 0 && j < nseg).map(j => ((j % n) + n) % n);
  const box = (s) => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const j of touched) for (const d of dabs(s, j, j + 1)) {
      x0 = Math.min(x0, d.x - d.r - 1); y0 = Math.min(y0, d.y - d.r - 1); x1 = Math.max(x1, d.x + d.r + 1); y1 = Math.max(y1, d.y + d.r + 1);
    }
    return [x0, y0, x1, y1];
  };
  const before = box(st);
  const anchors = st.anchors.map((a, j) => j === i ? { ...a, x: a.x + dx, y: a.y + dy } : a);
  const out = { ...st, anchors };
  const after = box(out);
  return { stroke: out, dirty: [Math.floor(Math.min(before[0], after[0])), Math.floor(Math.min(before[1], after[1])), Math.ceil(Math.max(before[2], after[2])), Math.ceil(Math.max(before[3], after[3]))] };
}

// ---- Connect ----------------------------------------------------------------------------------
// An end of a stroke: { id, end: 'start' | 'end' }.
export function reverse(st) {
  const anchors = st.anchors.slice().reverse().map(a => ({ ...a, ix: a.ox, iy: a.oy, ox: a.ix, oy: a.iy }));
  return measure({ ...st, anchors, clipStart: st.clipEnd ?? null, clipEnd: st.clipStart ?? null });
}
const endPoint = (st, end) => { const a = end === 'start' ? st.anchors[0] : st.anchors.at(-1); return [a.x, a.y]; };

// Join two chosen ends with a straight segment. Two ends of one stroke close it into a
// loop. The joined stroke takes the first stroke's brush, colour and seed, and its dabs are
// laid out afresh. Returns the layer's new list of strokes.
export function connect(strokes, a, b) {
  const A = strokes.find(s => s.id === a.id), Bs = strokes.find(s => s.id === b.id);
  if (!A || !Bs || A.closed || Bs.closed) throw new Error('Connect joins the ends of open strokes');
  if (a.id === b.id) {
    if (a.end === b.end) throw new Error('choose two different ends');
    const first = A.anchors[0], last = A.anchors.at(-1);
    const anchors = A.anchors.map(x => ({ ...x }));
    anchors.at(-1).ox = (first.x - last.x) / 3; anchors.at(-1).oy = (first.y - last.y) / 3; anchors.at(-1).corner = true;
    anchors[0].ix = (last.x - first.x) / 3; anchors[0].iy = (last.y - first.y) / 3; anchors[0].corner = true;
    const joined = measure({ ...A, anchors, closed: true, clipStart: null, clipEnd: null });
    return strokes.map(s => s.id === A.id ? joined : s);
  }
  const P = a.end === 'end' ? A : reverse(A), Q = b.end === 'start' ? Bs : reverse(Bs);
  const pa = P.anchors.map(x => ({ ...x })), qa = Q.anchors.map(x => ({ ...x }));
  const l = pa.at(-1), f = qa[0];
  l.ox = (f.x - l.x) / 3; l.oy = (f.y - l.y) / 3; l.corner = true;
  f.ix = (l.x - f.x) / 3; f.iy = (l.y - f.y) / 3; f.corner = true;
  // The joined ends are no longer ends: their clips go. The outer ends keep theirs.
  const joined = measure({ ...P, id: A.id, anchors: [...pa, ...qa], clipStart: P.clipStart ?? null, clipEnd: Q.clipEnd ?? null });
  return strokes.filter(s => s.id !== Bs.id).map(s => s.id === A.id ? joined : s);
}

// Connect by gesture, as in Clip Studio Paint: the ends nearest the gesture's first and
// last points, each within `reach`. Where many ends are close together this can choose the
// wrong one; that is why the app also lets the artist choose the two ends themselves.
export function connectByGesture(strokes, gesture, reach = 10) {
  const nearest = (p, skip) => {
    let best = null, bd = reach;
    for (const s of strokes) if (!s.closed) for (const end of ['start', 'end']) {
      if (skip && skip.id === s.id && skip.end === end) continue;
      const q = endPoint(s, end), d = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (d <= bd) { bd = d; best = { id: s.id, end }; }
    }
    return best;
  };
  const a = nearest(gesture[0]), b = a && nearest(gesture.at(-1), a);
  return a && b ? { a, b, strokes: connect(strokes, a, b) } : null;
}

// ---- Simplify ---------------------------------------------------------------------------------
// Fewer anchors, the same line within `tolerance` pixels: refit the stroke's own centre line.
export function simplify(st, tolerance = 1.5) {
  const pts = centreLine(st, 0.5).map(q => ({ x: q.p[0], y: q.p[1], p: pressureAt(st, q.s) }));
  const f = fitStroke(pts, { tolerance, pressureTolerance: 0.08 });
  return measure({ ...st, anchors: f.anchors, closed: false });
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

export { pointAt, seg };
