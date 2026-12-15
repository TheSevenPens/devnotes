// Brush dynamics: any input from the pen driving any brush setting, through its own curve.
//
// An input is a number 0..1 measured for each dab:
//   pressure       as sent (after Part 2's smoothing)
//   tiltAmount     0 upright, 1 lying flat: 1 − altitude / 90°
//   tiltDirection  the direction the pen leans, in the document (turned by the view):
//                  0..1 for 0..360°
//   twist          barrel rotation, turned by the view, 0..1 for 0..360°
//   speed          how fast the hand moves, 0..1 for 0 up to `fullSpeed` screen pixels per second
//   random         a new random number per dab, from a seeded generator (so replays repeat)
// A pairing { input, setting, curve } multiplies a setting by curve(input), or, for angle,
// sets it. Pairings on the same setting are combined first (dabSettings, below). The curve is Part 2's endpoints curve: { low, high, bend }.

export function curveAt(p, { low = 0, high = 1, bend = 0 } = {}) {
  if (!(p > low)) return 0;
  if (p >= high) return 1;
  return Math.pow((p - low) / (high - low), Math.pow(4, -bend));
}

// The view turns direction and twist (Part 2, page 1): a = azimuth − angle, then mirror.
export function toDocument(azimuth, { angle = 0, flipH = false, flipV = false } = {}) {
  const a = azimuth - angle, sx = flipH ? -1 : 1, sy = flipV ? -1 : 1;
  return Math.atan2(sy * Math.sin(a), sx * Math.cos(a));
}
export function twistToDocument(twistDeg, { angle = 0, flipH = false, flipV = false } = {}) {
  const t = (twistDeg - angle * 180 / Math.PI) * ((flipH ? -1 : 1) * (flipV ? -1 : 1));
  return ((t % 360) + 360) % 360;
}

// Speed of the hand: from positions in screen pixels and timestamps in ms, smoothed with
// an exponential moving average. It depends on the samples only, not on how they were
// grouped into frames.
export class Speed {
  constructor({ smoothing = 0.6 } = {}) { this.k = smoothing; this.last = null; this.value = 0; }
  push({ sx, sy, t }) {
    if (this.last && t > this.last.t) {
      const v = Math.hypot(sx - this.last.sx, sy - this.last.sy) / ((t - this.last.t) / 1000);
      this.value = this.k * this.value + (1 - this.k) * v;
    }
    this.last = { sx, sy, t };
    return this.value;
  }
}

// A small seeded random generator (mulberry32), so a stroke replays identically.
export function seeded(seed = 1) {
  return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// Inputs for one dab. `s` is a sample: pressure, altitude and azimuth (radians, on
// screen), twist (degrees), screen position sx, sy and time t (ms).
export function inputs(s, view, speed, rand, { fullSpeed = 2000 } = {}) {
  const dir = toDocument(s.azimuth ?? 0, view);
  return {
    pressure: s.pressure,
    tiltAmount: 1 - (s.altitude ?? Math.PI / 2) / (Math.PI / 2),
    tiltDirection: ((dir / (2 * Math.PI)) % 1 + 1) % 1,
    twist: twistToDocument(s.twist ?? 0, view) / 360,
    speed: Math.min(1, speed.push(s) / fullSpeed),
    random: rand(),
  };
}

// The settings of one dab: the brush's base settings with each pairing applied.
// size, opacity, flow, strength: multiplied by curve(input).
// angle: set to curve(input) × 360°, added to the base angle.
// scatter: the dab is moved sideways by up to scatter × size × (curve(input) − 0.5) × 2.
//
// Several pairings on one setting (pressure and tilt both on size, say) are combined
// first, then applied once, as Krita does: by `combine[setting]`, one of
//   'multiply' (the default: each input can only take away), 'add' (capped at 1),
//   'max' (the strongest input wins), 'min' (the weakest wins).
// Applying each pairing to the base value in turn would let the last one silently win.
const COMBINE = {
  multiply: vs => vs.reduce((a, b) => a * b, 1),
  add: vs => Math.min(1, vs.reduce((a, b) => a + b, 0)),
  max: vs => Math.max(...vs),
  min: vs => Math.min(...vs),
};
export function dabSettings(base, pairings, inp, { combine = {} } = {}) {
  const values = {};
  for (const { input, setting, curve } of pairings) (values[setting] ??= []).push(curveAt(inp[input], curve));
  const out = { ...base };
  for (const [setting, vs] of Object.entries(values)) {
    const v = (COMBINE[combine[setting] ?? 'multiply'] ?? COMBINE.multiply)(vs);
    if (setting === 'angle') out.angle = (base.angle ?? 0) + v * 2 * Math.PI;
    else if (setting === 'scatter') out.offset = (base.scatter ?? 0) * base.size * (v - 0.5) * 2;
    else out[setting] = (base[setting] ?? 1) * v;
  }
  return out;
}
