// Fitting a freehand stroke with cubic Béziers when the pen lifts.
//
// The pen gives hundreds of points; the vector layer keeps a few anchors with handles that
// pass within `tolerance` pixels of every one, and whose pressure, interpolated between
// anchors, is within `pressureTolerance` of the pen's. This is P. J. Schneider's method
// ("An Algorithm for Automatically Fitting Digitized Curves", Graphics Gems, 1990), with
// pressure added as a reason to add an anchor, and sharp corners found first:
//   1. Find corners: where the line turns sharply, it is cut, and each side fitted on its
//      own, so the corner stays sharp instead of being rounded off.
//   2. Fit one cubic to a run of points by least squares, its end directions fixed.
//   3. If some point is too far from it, improve the guess of where each point falls on
//      the curve (Newton's method) and fit again, a few times.
//   4. Still too far, or the pressure does not fit: split at the worst point and fit each
//      half, the halves meeting smoothly there.
//
// Input: points [{ x, y, p }] in document pixels (after the stroke's own smoothing).

import { makeStroke } from './stroke.js';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1]], add = (a, b) => [a[0] + b[0], a[1] + b[1]];
const mul = (a, k) => [a[0] * k, a[1] * k], dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const norm = a => { const l = Math.hypot(a[0], a[1]) || 1; return [a[0] / l, a[1] / l]; };
const B = ([p0, p1, p2, p3], t) => { const u = 1 - t; return add(add(mul(p0, u * u * u), mul(p1, 3 * u * u * t)), add(mul(p2, 3 * u * t * t), mul(p3, t * t * t))); };
const B1 = ([p0, p1, p2, p3], t) => { const u = 1 - t; return add(add(mul(sub(p1, p0), 3 * u * u), mul(sub(p2, p1), 6 * u * t)), mul(sub(p3, p2), 3 * t * t)); };
const B2 = ([p0, p1, p2, p3], t) => add(mul(add(sub(p2, mul(p1, 2)), p0), 6 * (1 - t)), mul(add(sub(p3, mul(p2, 2)), p1), 6 * t));

// Where the pen turned sharply: the angle between the direction over the last `reach`
// pixels and the direction over the next `reach` is more than `angle` degrees.
export function corners(pts, { reach = 4, angle = 70 } = {}) {
  const out = [];
  const back = i => { for (let j = i - 1; j >= 0; j--) if (Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]) >= reach) return j; return -1; };
  const fwd = i => { for (let j = i + 1; j < pts.length; j++) if (Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]) >= reach) return j; return -1; };
  let best = -1, bestA = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const a = back(i), b = fwd(i);
    let turn = 0;
    if (a >= 0 && b >= 0) {
      const u = norm(sub(pts[i], pts[a])), v = norm(sub(pts[b], pts[i]));
      turn = Math.acos(Math.max(-1, Math.min(1, dot(u, v)))) * 180 / Math.PI;
    }
    if (turn > angle) { if (turn > bestA) { best = i; bestA = turn; } }
    else if (best >= 0) { out.push(best); best = -1; bestA = 0; }   // the sharpest point of each sharp run
  }
  if (best >= 0) out.push(best);
  return out;
}

function chordParams(pts) {
  const u = [0];
  for (let i = 1; i < pts.length; i++) u.push(u[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const L = u.at(-1) || 1;
  return u.map(v => v / L);
}

function generate(pts, u, t1, t2) {
  const p0 = pts[0], p3 = pts.at(-1);
  let c00 = 0, c01 = 0, c11 = 0, x0 = 0, x1 = 0;
  for (let i = 0; i < pts.length; i++) {
    const t = u[i], s = 1 - t, a1 = mul(t1, 3 * s * s * t), a2 = mul(t2, 3 * s * t * t);
    c00 += dot(a1, a1); c01 += dot(a1, a2); c11 += dot(a2, a2);
    const tmp = sub(pts[i], add(mul(p0, s * s * s + 3 * s * s * t), mul(p3, 3 * s * t * t + t * t * t)));
    x0 += dot(a1, tmp); x1 += dot(a2, tmp);
  }
  const det = c00 * c11 - c01 * c01, seg = Math.hypot(p3[0] - p0[0], p3[1] - p0[1]);
  let al = det ? (x0 * c11 - x1 * c01) / det : 0, ar = det ? (c00 * x1 - c01 * x0) / det : 0;
  // Degenerate or backwards handles: use a third of the chord instead (Wu and Barsky).
  if (!(al > seg * 1e-6) || !(ar > seg * 1e-6)) al = ar = seg / 3;
  return [p0, add(p0, mul(t1, al)), add(p3, mul(t2, ar)), p3];
}

function reparam(c, pts, u) {
  return u.map((t, i) => {
    const d = sub(B(c, t), pts[i]), d1 = B1(c, t), d2 = B2(c, t);
    const den = dot(d1, d1) + dot(d, d2);
    const n = den ? t - dot(d, d1) / den : t;
    return Math.min(1, Math.max(0, n));
  });
}

function worst(c, pts, u, pr, tol, ptol) {
  let at = -1, worstScore = 0, maxD = 0, maxP = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = Math.hypot(...sub(B(c, u[i]), pts[i]));
    const e = Math.abs(pr[0] + (pr.at(-1) - pr[0]) * u[i] - pr[i]);
    maxD = Math.max(maxD, d); maxP = Math.max(maxP, e);
    const score = Math.max(d / tol, e / ptol);
    if (score > worstScore) { worstScore = score; at = i; }
  }
  return { at, maxD, maxP, score: worstScore };
}

function fitRun(pts, pr, t1, t2, tol, ptol, out) {
  if (pts.length === 2) {
    const d = Math.hypot(...sub(pts[1], pts[0])) / 3;
    out.push({ c: [pts[0], add(pts[0], mul(t1, d)), add(pts[1], mul(t2, d)), pts[1]], p0: pr[0], p1: pr[1] });
    return;
  }
  let u = chordParams(pts), c = generate(pts, u, t1, t2), w = worst(c, pts, u, pr, tol, ptol);
  if (w.score > 1 && w.maxD < tol * 4 && w.maxP <= ptol) {
    for (let k = 0; k < 6 && w.score > 1; k++) { u = reparam(c, pts, u); c = generate(pts, u, t1, t2); w = worst(c, pts, u, pr, tol, ptol); }
  }
  if (w.score <= 1) { out.push({ c, p0: pr[0], p1: pr.at(-1) }); return; }
  const m = w.at;
  const tc = norm(sub(pts[Math.max(0, m - 1)], pts[Math.min(pts.length - 1, m + 1)]));   // the direction through the split point
  fitRun(pts.slice(0, m + 1), pr.slice(0, m + 1), t1, tc, tol, ptol, out);
  fitRun(pts.slice(m), pr.slice(m), mul(tc, -1), t2, tol, ptol, out);
}

export function fitStroke(samples, { tolerance = 0.5, pressureTolerance = 0.05, ...props } = {}) {
  const pts = [], pr = [];
  for (const s of samples) {
    if (pts.length && Math.hypot(s.x - pts.at(-1)[0], s.y - pts.at(-1)[1]) < 0.01) continue;
    pts.push([s.x, s.y]); pr.push(s.p ?? 1);
  }
  if (pts.length < 2) throw new Error('a stroke needs two distinct points');
  const cut = [0, ...corners(pts), pts.length - 1], pieces = [];
  const isCorner = new Set(cut.slice(1, -1));
  for (let k = 0; k + 1 < cut.length; k++) {
    const a = cut[k], b = cut[k + 1], P = pts.slice(a, b + 1), R = pr.slice(a, b + 1);
    const t1 = norm(sub(P[Math.min(2, P.length - 1)], P[0])), t2 = norm(sub(P[Math.max(0, P.length - 3)], P.at(-1)));
    const out = [];
    fitRun(P, R, t1, t2, tolerance, pressureTolerance, out);
    out.forEach((o, j) => pieces.push({ ...o, cornerStart: j === 0 && isCorner.has(a) }));
  }
  const anchors = [];
  pieces.forEach((q, j) => {
    const [p0, p1, p2, p3] = q.c;
    if (j === 0) anchors.push({ x: p0[0], y: p0[1], ix: 0, iy: 0, ox: 0, oy: 0, corner: false, p: q.p0 });
    const a = anchors.at(-1);
    a.ox = p1[0] - p0[0]; a.oy = p1[1] - p0[1]; if (q.cornerStart) a.corner = true;
    anchors.push({ x: p3[0], y: p3[1], ix: p2[0] - p3[0], iy: p2[1] - p3[1], ox: 0, oy: 0, corner: false, p: q.p1 });
  });
  return makeStroke(anchors, props);
}
