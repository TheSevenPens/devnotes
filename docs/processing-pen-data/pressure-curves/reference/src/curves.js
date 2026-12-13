// Pressure curves: functions from input pressure (0..1) to output pressure (0..1).
//
// Every curve here is described by a plain settings object with a `type`, and
// evaluated by one function, curveAt(settings, p). The editor, the previews and the
// checks all call that one function, so what is drawn is what is painted.
//
//   linear     output = input
//   endpoints  a dead zone (low), a point where output is full (high), and a bend
//   range      the same idea with both ends free to move up and down too, an optional
//              cut to 0 below the range, and optional softened corners
//   sigmoid    an S-shape between two end points
//   points     control points joined by straight lines, or by a smooth curve that
//              never overshoots (monotone cubic)
//   bezier     anchors with handles, like a vector drawing program

export const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);

// The bend used by `endpoints` and `range`: t raised to a power. bend 0 is a straight
// line; bend +1 is t^0.25 (light pressure gives more: "soft"); bend -1 is t^4 ("firm").
export function bendCurve(t, bend) {
  return Math.pow(t, Math.pow(4, -bend));
}

// ---- endpoints: the Part 2 painter's curve ------------------------------------------
// Two end points that move only left and right, and a bend.
function endpoints(p, { low = 0, high = 1, bend = 0 }) {
  if (!(p > low)) return 0;                   // the dead zone; also p = 0 and NaN
  if (p >= high) return 1;
  return bendCurve((p - low) / (high - low), bend);
}

// ---- range: end points that move in both directions -----------------------------------
//   inLow, inHigh    the input range the curve uses
//   outLow, outHigh  the output at the two ends (outLow > 0 gives a minimum output;
//                    outHigh < 1 caps the output)
//   below            what input below inLow gives: 'clamp' (outLow) or 'cut' (0, no ink)
//   soften           0..0.5: round off the two corners over this fraction of the range,
//                    so the response has no sudden change of slope at the ends
function range(p, s) {
  const { inLow = 0, inHigh = 1, outLow = 0, outHigh = 1, bend = 0, below = 'clamp', soften = 0 } = s;
  if (below === 'cut' && !(p >= inLow)) return 0;
  const span = inHigh - inLow;
  const t = span > 0 ? clamp01((p - inLow) / span) : (p >= inHigh ? 1 : 0);
  const f = u => outLow + (outHigh - outLow) * bendCurve(u, bend);
  if (soften > 0) {
    // Over the first and last `soften` of the range, replace the curve with a cubic
    // that starts flat at the end value and joins the curve with the same slope.
    const w = Math.min(0.5, soften), slope = u => (f(Math.min(1, u + 1e-4)) - f(Math.max(0, u - 1e-4))) / (Math.min(1, u + 1e-4) - Math.max(0, u - 1e-4));
    if (t < w) return hermite(t / w, outLow, 0, f(w), slope(w) * w);
    if (t > 1 - w) return hermite((t - (1 - w)) / w, f(1 - w), slope(1 - w) * w, outHigh, 0);
  }
  return f(t);
}

function hermite(t, y0, m0, y1, m1) {
  const t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * y1 + (t3 - t2) * m1;
}

// ---- sigmoid: an S-shape -------------------------------------------------------------
// A logistic curve, rescaled so it passes exactly through (inLow, outLow) and
// (inHigh, outHigh). steepness 0 is a straight line; larger values steepen the middle.
function sigmoid(p, { inLow = 0, inHigh = 1, outLow = 0, outHigh = 1, steepness = 6 }) {
  const span = inHigh - inLow;
  const t = span > 0 ? clamp01((p - inLow) / span) : (p >= inHigh ? 1 : 0);
  let u = t;
  if (Math.abs(steepness) > 1e-3) {
    const g = x => 1 / (1 + Math.exp(-steepness * (x - 0.5)));
    u = (g(t) - g(0)) / (g(1) - g(0));
  }
  return outLow + (outHigh - outLow) * u;
}

// ---- points: control points ---------------------------------------------------------
// points: [{ x, y }, ...] sorted by x. Before the first point the output is the first
// point's y; after the last, the last point's y. This is how a curve "starts a bit to
// the right of the corner" to make a dead zone.
//   smooth false: straight lines between points.
//   smooth true:  a monotone cubic (Fritsch and Carlson): smooth, passes through every
//                 point, and never overshoots between two points, so a curve whose
//                 points rise never dips.
function points(p, { points: pts, smooth = false }) {
  if (!pts?.length) return p;
  if (p <= pts[0].x) return pts[0].y;
  const n = pts.length;
  if (p >= pts[n - 1].x) return pts[n - 1].y;
  let i = 0;
  while (i < n - 2 && p > pts[i + 1].x) i++;
  const a = pts[i], b = pts[i + 1], h = b.x - a.x;
  if (h <= 0) return b.y;
  const t = (p - a.x) / h;
  if (!smooth) return a.y + (b.y - a.y) * t;
  const m = monotoneTangents(pts);
  return hermite(t, a.y, m[i] * h, b.y, m[i + 1] * h);
}

export function monotoneTangents(pts) {
  const n = pts.length, d = [], m = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) d.push((pts[i + 1].y - pts[i].y) / Math.max(1e-9, pts[i + 1].x - pts[i].x));
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i], r = a * a + b * b;
    if (r > 9) { const k = 3 / Math.sqrt(r); m[i] = k * a * d[i]; m[i + 1] = k * b * d[i]; }
  }
  return m;
}

// ---- bezier: anchors with handles ----------------------------------------------------
// anchors: [{ x, y, inX, inY, outX, outY }, ...] sorted by x. Between two anchors the
// curve is a cubic Bezier: from anchor a, pulled towards a's out-handle and b's
// in-handle, to anchor b.
//
// A Bezier is drawn by a parameter t, not by x. To find the output for an input p we
// need the t whose x is p, then that t's y. If each handle's x stays between the two
// anchors of its segment, x only ever increases with t (see the page for why), so a
// simple bisection finds t, and there is exactly one output for every input.
function bezier(p, { anchors }) {
  if (!anchors?.length) return p;
  const n = anchors.length;
  if (p <= anchors[0].x) return anchors[0].y;
  if (p >= anchors[n - 1].x) return anchors[n - 1].y;
  let i = 0;
  while (i < n - 2 && p > anchors[i + 1].x) i++;
  const a = anchors[i], b = anchors[i + 1];
  const seg = [a.x, a.outX, b.inX, b.x], segY = [a.y, a.outY, b.inY, b.y];
  let lo = 0, hi = 1;
  for (let k = 0; k < 40; k++) { const mid = (lo + hi) / 2; if (cubic(seg, mid) < p) lo = mid; else hi = mid; }
  return cubic(segY, (lo + hi) / 2);
}

export function cubic([p0, c0, c1, p1], t) {
  const s = 1 - t;
  return s * s * s * p0 + 3 * s * s * t * c0 + 3 * s * t * t * c1 + t * t * t * p1;
}

// Keep a Bezier well behaved: anchors sorted and inside the square; each handle's x
// between its own anchor and the neighbouring one, so x never goes back (one output for
// each input). With `monotonic`, also keep each anchor's y at least the previous one's
// and each handle's y between the two anchors of its segment, so the output never goes
// down as pressure goes up. Returns a new array.
export function normalizeAnchors(anchors, { monotonic = true } = {}) {
  const a = anchors.map(v => ({ ...v })).sort((p, q) => p.x - q.x);
  for (const v of a) { v.x = clamp01(v.x); v.y = clamp01(v.y); }
  if (monotonic) for (let i = 1; i < a.length; i++) a[i].y = Math.max(a[i].y, a[i - 1].y);
  for (let i = 0; i < a.length; i++) {
    const v = a[i], prev = a[i - 1], next = a[i + 1];
    v.inX = prev ? Math.min(v.x, Math.max(prev.x, v.inX ?? v.x)) : v.x;
    v.outX = next ? Math.max(v.x, Math.min(next.x, v.outX ?? v.x)) : v.x;
    v.inY = clamp01(v.inY ?? v.y); v.outY = clamp01(v.outY ?? v.y);
    if (!prev) v.inY = v.y;
    if (!next) v.outY = v.y;
    if (monotonic) {
      if (prev) v.inY = Math.min(v.y, Math.max(prev.y, v.inY));
      if (next) v.outY = Math.max(v.y, Math.min(next.y, v.outY));
    }
  }
  return a;
}

// ---- one entry point -----------------------------------------------------------------
export function curveAt(settings, p) {
  p = clamp01(Number.isFinite(p) ? p : 0);
  switch (settings.type) {
    case 'linear': return p;
    case 'endpoints': return endpoints(p, settings);
    case 'range': return range(p, settings);
    case 'sigmoid': return sigmoid(p, settings);
    case 'points': return points(p, settings);
    case 'bezier': return bezier(p, settings);
    default: throw new Error(`Unknown curve type: ${settings.type}`);
  }
}

// The input that gives this output, for a curve that only goes up. Used to show where
// an output came from (for example to mark it on the plot after smoothing). Returns
// null when the curve is flat at that output (many inputs give it) or never reaches it.
export function inverseAt(settings, y) {
  const y0 = curveAt(settings, 0), y1 = curveAt(settings, 1);
  if (y < y0 - 1e-12 || y > y1 + 1e-12 || y1 - y0 < 1e-12) return null;
  let lo = 0, hi = 1;
  for (let k = 0; k < 50; k++) { const mid = (lo + hi) / 2; if (curveAt(settings, mid) < y) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}

// ---- presets ---------------------------------------------------------------------------
// Starting points an artist can pick and then adjust. The bezier versions use the
// same shapes with handles.
const anchor = (x, y, inX, inY, outX, outY) => ({ x, y, inX, inY, outX, outY });
export const PRESETS = {
  Linear:        { type: 'bezier', anchors: [anchor(0, 0, 0, 0, 0.33, 0.33), anchor(1, 1, 0.67, 0.67, 1, 1)] },
  Soft:          { type: 'bezier', anchors: [anchor(0, 0, 0, 0, 0.1, 0.5), anchor(1, 1, 0.5, 1, 1, 1)] },
  Firm:          { type: 'bezier', anchors: [anchor(0, 0, 0, 0, 0.5, 0), anchor(1, 1, 0.9, 0.5, 1, 1)] },
  'S-curve':     { type: 'bezier', anchors: [anchor(0, 0, 0, 0, 0.45, 0), anchor(1, 1, 0.55, 1, 1, 1)] },
  'Dead zone':   { type: 'bezier', anchors: [anchor(0.1, 0, 0.1, 0, 0.4, 0.3), anchor(1, 1, 0.7, 0.7, 1, 1)] },
  'Light touch': { type: 'bezier', anchors: [anchor(0, 0, 0, 0, 0.2, 0.4), anchor(0.75, 1, 0.5, 1, 0.75, 1), anchor(1, 1, 0.8, 1, 1, 1)] },
};
