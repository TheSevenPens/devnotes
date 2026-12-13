// Pressure and smoothing: what happens to each pen sample before the brush sees it.
//
// The order matters:
//   1. smooth the raw pressure       (the noise is in the raw signal)
//   2. apply the pressure curve      (dead zone, saturation, bend)
//   3. smooth the position           (separately, with its own strength)
// Smoothing pressure before the curve means a pen wobbling around the dead zone gives a
// steady result instead of flickering in and out of ink.

// The pressure curve. Three settings, matching the controls an artist sees:
//   low   the lower-left point, moved right: input below it gives 0 (a dead zone)
//   high  the upper-right point, moved left: input above it gives 1 (full output sooner,
//         for pens whose maximum force is very high)
//   bend  -1..1: 0 is a straight line, above 0 bends it up (softer: light pressure gives
//         more), below 0 bends it down (firmer)
// Between low and high, the input is stretched to 0..1 and bent with a power curve.
export function applyCurve(p, { low = 0, high = 1, bend = 0 } = {}) {
  if (!(p > low)) return 0;                // includes p = 0 and NaN
  if (p >= high) return 1;
  const t = (p - low) / (high - low);
  return Math.pow(t, Math.pow(4, -bend));  // bend 1: t^0.25, bend -1: t^4
}

// Exponential moving average, the basic smoother: each new value moves the smoothed
// value part of the way towards the input.
//   strength 0: no smoothing (the output is the input)
//   strength near 1: heavy smoothing (the output moves slowly)
// It is applied per sample. So at the same strength, a pen sending 200 samples a second
// is smoothed over less time than one sending 100: the lag is a number of samples, not
// milliseconds. That keeps the result independent of timing (same samples, same
// result), which this guide prefers; a time-based smoother is the alternative.
export class Ema {
  constructor(strength = 0) { this.strength = strength; this.value = null; }
  reset(v = null) { this.value = v; }
  push(v) {
    if (this.value === null || this.strength <= 0) return (this.value = v);
    const k = 1 - Math.min(0.98, this.strength);
    return (this.value += (v - this.value) * k);
  }
}

// Position smoothing in document pixels. The strength is per sample, as above. Only
// the position is smoothed; tilt and the like are passed through.
export class PositionSmoother {
  constructor(strength = 0) { this.x = new Ema(strength); this.y = new Ema(strength); }
  set strength(s) { this.x.strength = s; this.y.strength = s; }
  get strength() { return this.x.strength; }
  reset() { this.x.reset(); this.y.reset(); }
  push(x, y) { return { x: this.x.push(x), y: this.y.push(y) }; }
}

// The whole sample pipeline for one stroke.
export class SamplePipeline {
  constructor({ curve = {}, positionSmoothing = 0, pressureSmoothing = 0 } = {}) {
    this.curve = curve;
    this.position = new PositionSmoother(positionSmoothing);
    this.pressure = new Ema(pressureSmoothing);
    this.lastRaw = null;
  }

  begin() { this.position.reset(); this.pressure.reset(); this.lastRaw = null; }

  // A raw sample in document pixels -> the sample the brush draws.
  push(s) {
    this.lastRaw = s;
    const smoothedP = this.pressure.push(s.pressure);
    const p = this.position.push(s.x, s.y);
    return { ...s, x: p.x, y: p.y, rawPressure: s.pressure, smoothedPressure: smoothedP, pressure: applyCurve(smoothedP, this.curve) };
  }

  // Smoothing trails the pen, so when the pen lifts the smoothed line has not reached the
  // last place the pen touched. The catch-up adds points along a straight line from where
  // the smoothed line is to the last raw contact sample, so the stroke ends where the pen
  // did. (Krita's "Finish line" and "Stroke ending" options do this; its manual notes the
  // catch-up is a straight line.) The pressure eases towards the smoothed value too.
  catchUp(steps = 8) {
    const raw = this.lastRaw;
    if (!raw || this.position.x.value === null) return [];
    const x0 = this.position.x.value, y0 = this.position.y.value;
    if (Math.hypot(raw.x - x0, raw.y - y0) < 1e-6) return [];
    const p = this.pressure.value;
    const out = [];
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      out.push({ ...raw, x: x0 + (raw.x - x0) * t, y: y0 + (raw.y - y0) * t,
                 rawPressure: raw.pressure, smoothedPressure: p, pressure: applyCurve(p, this.curve) });
    }
    return out;
  }
}
