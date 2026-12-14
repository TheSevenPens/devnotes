// Cubic Bézier curves: evaluating, splitting exactly, and measuring.
// A cubic is [p0, p1, p2, p3], each [x, y]: it starts at p0 heading towards p1, and ends
// at p3 arriving from p2.

export const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

export function point([p0, p1, p2, p3], t) {
  const u = 1 - t;
  return [u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
          u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]];
}
export function derivative([p0, p1, p2, p3], t) {
  const u = 1 - t;
  return [3 * (u * u * (p1[0] - p0[0]) + 2 * u * t * (p2[0] - p1[0]) + t * t * (p3[0] - p2[0])),
          3 * (u * u * (p1[1] - p0[1]) + 2 * u * t * (p2[1] - p1[1]) + t * t * (p3[1] - p2[1]))];
}

// de Casteljau: the two halves are exactly the original curve, re-parametrised. Nothing
// moves: the left half at t' is the original at t·t', the right half at t' the original
// at t + (1 − t)·t'. That is why cutting a stroke with a vector eraser never changes the
// shape of what is left.
export function split(c, t) {
  const [p0, p1, p2, p3] = c;
  const a = lerp(p0, p1, t), b = lerp(p1, p2, t), d = lerp(p2, p3, t);
  const e = lerp(a, b, t), f = lerp(b, d, t), m = lerp(e, f, t);
  return [[p0, a, e, m], [m, f, d, p3]];
}
// The part of the curve between t0 and t1.
export function slice(c, t0, t1) {
  if (t0 <= 0 && t1 >= 1) return c;
  let s = c;
  if (t1 < 1) s = split(s, t1)[0];
  if (t0 > 0) s = split(s, t0 / t1)[1];
  return s;
}

// Arc length from 0 to t by 16-point Gauss–Legendre quadrature, made adaptive: a piece is
// halved until its two halves add up to the whole to within 1e-10 of its length. On an
// ordinary curve the first test already passes, so this costs three quadratures, not one.
// Without it, a curve that slows down sharply (close to a cusp, which a fitted handle can
// make) is measured wrong by up to about 1%: two pixels on a 190 px curve, so dabs bunch and
// gape there, and a curve and its halves no longer agree. Checked against brute force (VS11).
const GL = [[0.0950125098376374, 0.1894506104550685], [0.2816035507792589, 0.1826034150449236],
  [0.4580167776572274, 0.1691565193950025], [0.6178762444026438, 0.1495959888165767],
  [0.7554044083550030, 0.1246289712555339], [0.8656312023878318, 0.0951585116824928],
  [0.9445750230732326, 0.0622535239386479], [0.9894009349916499, 0.0271524594117541]];
function gl(c, a, b) {
  let s = 0;
  for (const [x, w] of GL) for (const sx of [-x, x]) {
    const d = derivative(c, a + (b - a) * (sx + 1) / 2);
    s += w * Math.hypot(d[0], d[1]);
  }
  return (s * (b - a)) / 2;
}
function adaptive(c, a, b, whole, depth) {
  const m = (a + b) / 2, l = gl(c, a, m), r = gl(c, m, b);
  if (depth >= 16 || Math.abs(l + r - whole) <= 1e-10 * Math.max(1, l + r)) return l + r;
  return adaptive(c, a, m, l, depth + 1) + adaptive(c, m, b, r, depth + 1);
}
export function length(c, t = 1) {
  if (t <= 0) return 0;
  return adaptive(c, 0, t, gl(c, 0, t), 0);
}
// The t at which the length from 0 reaches `want` (Newton's method, kept inside [0, 1]).
export function atLength(c, want, total = length(c)) {
  let t = Math.min(1, Math.max(0, want / (total || 1)));
  for (let i = 0; i < 12; i++) {
    const d = derivative(c, t), sp = Math.hypot(d[0], d[1]);
    if (!(sp > 1e-12)) break;
    const next = Math.min(1, Math.max(0, t - (length(c, t) - want) / sp));
    if (Math.abs(next - t) < 1e-13) { t = next; break; }
    t = next;
  }
  return t;
}

// Points along the curve no more than `step` pixels apart (by the control polygon, which
// is never shorter than the curve), with their t.
export function flatten(c, step = 0.25) {
  const poly = Math.hypot(c[1][0] - c[0][0], c[1][1] - c[0][1]) + Math.hypot(c[2][0] - c[1][0], c[2][1] - c[1][1]) + Math.hypot(c[3][0] - c[2][0], c[3][1] - c[2][1]);
  const n = Math.max(2, Math.ceil(poly / step));
  const out = [];
  for (let i = 0; i <= n; i++) out.push({ t: i / n, p: point(c, i / n) });
  return out;
}
