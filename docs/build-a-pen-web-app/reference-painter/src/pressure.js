// Pressure and smoothing: what happens to each pen sample before the brush sees it.
//
// The order matters:
//   1. smooth the raw pressure       (the noise is in the raw signal)
//   2. apply the pressure curve      (dead zone, saturation, bend)
//   3. smooth the position           (separately, with its own mode and amount)
// Smoothing pressure before the curve means a pen wobbling around the dead zone gives a
// steady result instead of flickering in and out of ink.
//
// The smoothing model is the one in "Smoothing: what the artist feels" (How it is built):
//   position smoothing   None | Basic | Pulled string, with one Amount, 0 to 100
//   pressure smoothing   None | Basic, with its own Amount, 0 to 100
// Both belong to each brush (brushes.js); the app hands the brush's two settings to the
// pipeline when a stroke starts.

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

// ---- The amount scale ------------------------------------------------------------------
// One Amount, 0 to 100, for every mode. It is turned into the mode's own number here, and
// only here, so the artist never sees a time constant or a length.
//
// Basic smoothing's time constant, tau, in milliseconds:
//   tau = full * (amount / 100) ^ 1.6        full: 160 ms for position, 120 ms for pressure
// The scale is curved so that most of it is spent where artists choose: for position,
// amount 15 is 8 ms, 50 is 53 ms, 100 is 160 ms. Amount 0 is tau 0: no smoothing.
export const POSITION_TAU_MS = 160;
export const PRESSURE_TAU_MS = 120;
export const AMOUNT_CURVE = 1.6;
const clampAmount = a => Math.min(100, Math.max(0, Number(a) || 0));
export function tauMs(amount, fullMs) {
  return fullMs * Math.pow(clampAmount(amount) / 100, AMOUNT_CURVE);
}

// The pulled string's length, L, in screen pixels: 0.5 per point of amount, 0 to 50.
export function stringLength(amount) { return 0.5 * clampAmount(amount); }

// ---- Basic smoothing: a moving average based on time ----------------------------------
// Each new sample moves the smoothed value part of the way towards it:
//   k = 1 - exp(-dt / tau)          dt: milliseconds since the last sample
//   smoothed = smoothed + (sample - smoothed) * k
// Because tau is a time, the same amount smooths the same way whether the pen sends 100
// or 200 samples a second. tau 0 makes k 1: the sample is used as it is.
export function basicStep(smoothed, sample, dtMs, tau) {
  if (!(tau > 0)) return sample;
  const k = 1 - Math.exp(-Math.max(0, dtMs) / tau);
  return smoothed + (sample - smoothed) * k;
}

// ---- Bursts ------------------------------------------------------------------------------
// Samples often arrive in bursts that all carry the same time: Wintab, for example, delivers
// about eight at once. With dt 0, k is 0 and the smoother would freeze for the whole burst,
// turning a 240 Hz stroke into a 30 Hz staircase. So spread each burst's samples evenly over
// the time since the previous burst:
//   times   arrival times in ms, in order
//   before  the time of the burst before these samples, or null at the start of a stroke
// A burst with no earlier time (the very first of a stroke) cannot be spread and is left as
// it is. The last sample of a burst keeps its own time, so nothing drifts.
export function spreadBursts(times, before = null) {
  const out = times.slice();
  let prev = before;
  for (let i = 0; i < times.length;) {
    let j = i;
    while (j + 1 < times.length && times[j + 1] === times[i]) j++;
    const T = times[i], n = j - i + 1;
    if (prev !== null && T > prev) for (let q = 0; q < n; q++) out[i + q] = prev + (T - prev) * (q + 1) / n;
    prev = T; i = j + 1;
  }
  return out;
}

// ---- The whole pipeline for one stroke ---------------------------------------------------
// push(s) takes one raw sample in document pixels, with `time` in milliseconds (bursts
// already spread), and returns the points the brush should draw: usually one, none while a
// pulled string is slack, two the moment it first goes taut (the start, then the weight).
//
// A sample with no pressure is not part of the stroke: the position a pen reports as it
// leaves, with pressure 0, would otherwise pull the line into a stray tail.
export class SamplePipeline {
  constructor({ curve = {}, smoothing = { mode: 'none', amount: 0 }, pressureSmoothing = { mode: 'none', amount: 0 } } = {}) {
    this.curve = curve;
    this.smoothing = smoothing;                  // { mode: 'none' | 'basic' | 'string', amount }
    this.pressureSmoothing = pressureSmoothing;  // { mode: 'none' | 'basic', amount }
    this.begin();
  }

  // Start a stroke. `zoom` is screen pixels per document pixel: the pulled string is
  // measured on screen, so it feels the same at every zoom, and is turned into document
  // pixels here.
  begin({ zoom = 1 } = {}) {
    this.zoom = zoom;
    this.pressure = null;        // the smoothed raw pressure
    this.head = null;            // where the line is being drawn: the smoothed position or the weight
    this.start = null;           // the first point of the stroke
    this.emitted = false;        // has the brush been given anything yet?
    this.lastTime = null;
    this.lastContact = null;     // the last sample with pressure above 0: where the catch-up goes
  }

  #point(s, x, y) {
    return { ...s, x, y, rawPressure: s.pressure, smoothedPressure: this.pressure, pressure: applyCurve(this.pressure, this.curve) };
  }

  push(s) {
    if (!(s.pressure > 0)) return [];
    const dt = this.lastTime === null ? 0 : s.time - this.lastTime;
    this.lastTime = s.time;
    this.lastContact = s;

    // 1 and 2. Pressure: smoothed (or not), then curved in #point.
    const ps = this.pressureSmoothing;
    this.pressure = this.pressure === null || ps.mode !== 'basic' ? s.pressure
      : basicStep(this.pressure, s.pressure, dt, tauMs(ps.amount, PRESSURE_TAU_MS));

    // 3. Position.
    const { mode, amount } = this.smoothing;
    if (this.head === null) {                    // the first sample: the line starts here
      this.head = { x: s.x, y: s.y };
      this.start = this.#point(s, s.x, s.y);
      if (mode === 'string') return [];          // nothing is drawn until the string is taut
      this.emitted = true;
      return [this.start];
    }
    if (mode === 'basic') {
      const tau = tauMs(amount, POSITION_TAU_MS);
      this.head = { x: basicStep(this.head.x, s.x, dt, tau), y: basicStep(this.head.y, s.y, dt, tau) };
    } else if (mode === 'string') {
      // The pen drags a weight on a string of length L. While the string is slack, nothing
      // moves; once it is taut, the weight moves towards the pen by (d - L), which leaves it
      // exactly L behind the pen, on the line between them.
      const L = stringLength(amount) / this.zoom;            // screen pixels -> document pixels
      const dx = s.x - this.head.x, dy = s.y - this.head.y, d = Math.hypot(dx, dy);
      if (!(d > L)) return [];
      const back = L / d;
      this.head = { x: s.x - dx * back, y: s.y - dy * back };
    } else {
      this.head = { x: s.x, y: s.y };                        // None: the pen's own position
    }
    // Each point drawn takes the smoothed pressure of the sample that moved it.
    const p = this.#point(s, this.head.x, this.head.y);
    const out = this.emitted ? [p] : [this.start, p];
    this.emitted = true;
    return out;
  }

  // The catch-up, always on. Smoothing trails the pen, so when the pen lifts the line has
  // not reached the last place the pen touched. Draw it straight on to the last sample with
  // pressure above 0, at the smoothed pressure of the moment the pen lifted. A tap with a
  // pulled string, which never went taut, still leaves its dot here.
  catchUp() {
    const end = this.lastContact;
    if (!end) return [];
    const out = this.emitted ? [] : [this.start];
    this.emitted = true;
    if (end.x !== this.head.x || end.y !== this.head.y) {
      this.head = { x: end.x, y: end.y };
      out.push(this.#point(end, end.x, end.y));
    }
    return out;
  }
}
