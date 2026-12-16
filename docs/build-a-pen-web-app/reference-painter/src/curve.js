// Freehand curve reconstruction: the path between pen samples.
//
// A pen reports its position 100 to 250 times a second. At speed it travels several
// pixels between reports, so walking straight from one report to the next turns a fast
// circle into a polygon, however closely the dabs are spaced. This module draws a curve
// through the reports instead, and hands the brush short straight pieces of that curve.
//
// It sits between the sample pipeline (pressure.js: pressure smoothing, the curve,
// position smoothing) and the brush (brushes.js: dabs spaced by distance):
//
//   raw samples -> SamplePipeline -> CurveFeeder -> BrushEngine.add
//
// and it runs with smoothing set to None too. It is a port of the Mac painter's
// StrokeCurve (codex-macpendemo-1, shared/StrokeCurve.swift), which the chapter
// "From pen samples to a good stroke" explains, and "Freehand curve reconstruction"
// specifies with the checks CR1 to CR4.
//
// The curve through samples A, B, C, D, between B and C, is a cubic Hermite segment:
// it passes through B and C exactly, and its slopes there come from the neighbouring
// chords, weighted by their lengths and limited on each axis so a reversal never
// overshoots (monotone limiting). The segment from B to C can only be drawn once D has
// arrived, so the line is one report behind the pen; a pause (IDLE_MS) or the lift
// draws the last segment with a one-sided slope.

export const IDLE_MS = 35;        // no new report for this long: draw the pending segment
export const PAUSE_MS = 100;      // a report this long after the last: draw it at once
export const TOLERANCE = 0.12;    // how far the short pieces may stray from the curve, screen px
export const MAX_STEPS = 128;     // the most pieces one segment is cut into

// One segment of the curve, from a to b. before and after are the neighbouring
// positions, or null at the ends of the stroke. zoom is screen pixels per document
// pixel: at high zoom the curve is cut into more pieces, so it stays smooth on screen.
export class StrokeCurve {
  constructor(before, a, b, after, zoom = 1) {
    this.start = a; this.end = b;
    const chord = { x: b.x - a.x, y: b.y - a.y }, span = Math.hypot(chord.x, chord.y);
    const left = before ? { x: a.x - before.x, y: a.y - before.y } : { x: 0, y: 0 };
    const right = after ? { x: after.x - b.x, y: after.y - b.y } : { x: 0, y: 0 };
    const l = Math.hypot(left.x, left.y), r = Math.hypot(right.x, right.y);
    // A single jump far longer than both neighbours is a tracking glitch, not a curve:
    // keep it straight rather than sweep a wide arc through it.
    if (span < 1e-8 || (l > 0 && r > 0 && span * zoom > 6 && span > 4 * Math.max(l, r))) {
      this.first = chord; this.second = chord; this.steps = 1;
      return;
    }
    // The slope at each end, per unit of the segment's parameter (so a straight line has
    // slope = chord). Measured from the neighbour on that side, or one-sided at the ends.
    const tangent = (v, dist, boundary) => {
      if (!(dist > 1e-8)) return chord;
      const weight = span / (span + dist);
      const axis = (x, y) => {
        if (y === 0) return 0;
        const ratio = (x / dist) / (y / span);
        if (!boundary && ratio <= 0) return 0;          // the path turns back on this axis
        const slope = 1 + (boundary ? -weight : weight) * (ratio - 1);
        const limit = boundary ? 2 : 2 * Math.min(1, ratio);
        return y * Math.max(0, Math.min(limit, slope));
      };
      return { x: axis(v.x, chord.x), y: axis(v.y, chord.y) };
    };
    this.first = l > 0 ? tangent(left, l, false) : tangent(right, r, true);
    this.second = r > 0 ? tangent(right, r, false) : tangent(left, l, true);
    // How many straight pieces: linear interpolation of a curve strays by at most
    // max|p''| / (8 steps²), and a cubic's |p''| is largest at one of its ends.
    const u = { x: this.first.x - chord.x, y: this.first.y - chord.y };
    const v = { x: this.second.x - chord.x, y: this.second.y - chord.y };
    const curvature = 2 * Math.max(Math.hypot(2 * u.x + v.x, 2 * u.y + v.y), Math.hypot(u.x + 2 * v.x, u.y + 2 * v.y));
    this.steps = Math.min(MAX_STEPS, Math.max(1, Math.ceil(Math.sqrt(curvature * Math.max(1, zoom) / (8 * TOLERANCE)))));
    this.u = u; this.v = v;
  }

  // The point at t, 0..1. point(0) is a and point(1) is b, exactly.
  point(t) {
    const a = this.start, b = this.end;
    const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
    if (!this.u) return { x, y };
    const k = t * (1 - t);
    return { x: x + k * ((1 - t) * this.u.x - t * this.v.x), y: y + k * ((1 - t) * this.u.y - t * this.v.y) };
  }
}

// Shortest way round, for angles in radians.
function lerpAngle(a = 0, b = 0, t) {
  const d = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + d * t;
}

// Feeds a stroke's points through the curve. push() takes each point the sample pipeline
// gives the brush and returns the points to draw now: the first contact at once, then,
// for each new point, the reconstructed segment before it. Points in between carry
// interpolated pressure, tilt and time, and `synthetic: true`: they are not reports from
// the pen, and must not count as such (in speed, lag or sample counts).
export class CurveFeeder {
  constructor({ zoom = 1 } = {}) { this.begin({ zoom }); }

  begin({ zoom = 1 } = {}) {
    this.zoom = zoom;
    this.before = null;      // the position before head, for head's slope
    this.head = null;        // the last point drawn
    this.pending = null;     // the next point, waiting for the one after it
    this.arrived = null;     // when pending arrived (the caller's clock, ms)
  }

  // p: a point from the pipeline, with x, y, pressure, time (ms) and any tilt.
  // now: the caller's clock in ms, for the idle check; defaults to the point's time.
  push(p, now = p.time) {
    const out = [];
    const gap = this.head && p.time !== undefined && this.head.time !== undefined ? p.time - (this.pending ?? this.head).time : 0;
    if (this.pending) this.#flush(p, out);
    if (this.head && (this.head.x !== p.x || this.head.y !== p.y)) {
      this.pending = p;
      this.arrived = now;
      // After a pause, the pen is unlikely to be mid-curve: draw this piece now rather
      // than wait for the next report.
      if (gap >= PAUSE_MS) this.#flush(null, out);
    } else {
      // The first contact, or a pressure change without movement: nothing to fit.
      out.push(p);
      this.head = p;
      this.before = null;
    }
    return out;
  }

  // Called every frame: after IDLE_MS without a new point, draw the pending segment
  // with a one-sided slope at its end. Returns the points to draw.
  idle(now) {
    if (!this.pending || this.arrived === null || now - this.arrived < IDLE_MS) return [];
    return this.flush();
  }

  // The pen lifted (after the catch-up has been pushed): draw what is pending.
  flush() {
    const out = [];
    if (this.pending) this.#flush(null, out);
    return out;
  }

  #flush(next, out) {
    const a = this.head, b = this.pending;
    const curve = new StrokeCurve(this.before, a, b, next, this.zoom);
    for (let i = 1; i < curve.steps; i++) {
      const t = i / curve.steps, q = curve.point(t);
      out.push({
        ...b, x: q.x, y: q.y, synthetic: true,
        pressure: a.pressure + (b.pressure - a.pressure) * t,
        time: a.time !== undefined && b.time !== undefined ? a.time + (b.time - a.time) * t : b.time,
        azimuth: lerpAngle(a.azimuth, b.azimuth, t),
        altitude: (a.altitude ?? Math.PI / 2) + ((b.altitude ?? Math.PI / 2) - (a.altitude ?? Math.PI / 2)) * t,
      });
    }
    out.push(b);                         // the real point, exactly
    this.before = a;
    this.head = b;
    this.pending = null;
    this.arrived = null;
  }
}
