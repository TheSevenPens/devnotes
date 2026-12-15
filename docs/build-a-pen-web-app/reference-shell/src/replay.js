// Replay: plays a recorded pen stroke into the shell's canvas host, as the pointer events a
// live pen would send. The app behind the shell cannot tell the difference, so it needs no
// change to be benchmarked. The rules are in painting-app-ui/shell-spec/benchmark.md:
// how a recording is read, where it is placed, and what each event carries.
//
// These are script-made events (isTrusted is false) at the page's own level: they test the
// app and the shell, not the browser's input path. That path is tested once, in final
// qualification, with trusted DevTools Protocol input.

/** Load a recording in Stroke Corpus's format (FORMAT.md). */
export async function loadRecording(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`could not load ${url}: ${r.status}`);
  return r.json();
}

const DEG = Math.PI / 180;

/**
 * The chosen strokes' contact readings, as samples: t in ms from the stroke's first reading
 * (on the host clock, `arrived`, or `at` where a file has no `arrived`), the raw position, and
 * pressure from 0 to 1. Readings that arrived together keep the same t: they are sent together.
 */
export function strokesOf(rec, which = 'all') {
  const c = rec.columns, col = n => c.indexOf(n);
  const [iT, iX, iY, iP, iL, iA, iW] = [col('arrived') >= 0 ? col('arrived') : col('at'), col('x'), col('y'), col('pressure'), col('lean'), col('azimuth'), col('twist')];
  const full = rec.device?.fullScalePressure || 1;
  // A tablet-space recording is in digitizer counts: scale each axis by its millimeters a count,
  // so the shape is the hand's. Desktop recordings are in desktop pixels: as drawn on screen.
  const k = rec.coordinates?.space === 'tablet' ? [rec.coordinates.widthMm / rec.coordinates.maxX, rec.coordinates.heightMm / rec.coordinates.maxY] : [1, 1];
  const all = rec.strokes.map(s => s.readings).filter(r => r.length);
  const idx = which === 'all' ? all.map((_, i) => i) : which;
  return idx.map(i => {
    const rd = all[i], t0 = rd[0][iT];
    return rd.map(r => ({
      t: (r[iT] - t0) / 1000, x: r[iX] * k[0], y: r[iY] * k[1],
      pressure: Math.max(0, Math.min(1, r[iP] / full)),
      lean: iL >= 0 ? r[iL] : null, azimuth: iA >= 0 ? r[iA] : null, twist: iW >= 0 ? r[iW] : null,
    }));
  });
}

/**
 * Where samples land: the bounding box of all the given strokes, scaled by one factor (the
 * shape is kept) to fit the canvas host inset by `inset` of its size on every side, centered.
 */
export function placeIn(rect, strokes, inset = 0.1) {
  const pts = strokes.flat();
  const x0 = Math.min(...pts.map(p => p.x)), x1 = Math.max(...pts.map(p => p.x));
  const y0 = Math.min(...pts.map(p => p.y)), y1 = Math.max(...pts.map(p => p.y));
  const w = rect.width * (1 - 2 * inset), h = rect.height * (1 - 2 * inset);
  const s = Math.min(w / Math.max(x1 - x0, 1e-9), h / Math.max(y1 - y0, 1e-9));
  const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2, mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  return p => ({ clientX: cx + (p.x - mx) * s, clientY: cy + (p.y - my) * s });
}

/**
 * Tilt from the recording's lean (degrees from vertical) and azimuth (compass bearing the pen
 * leans towards: 0 is up the screen, 90 right), as Pointer Events give it.
 */
export function tiltOf(lean, azimuth) {
  if (lean == null || azimuth == null) return { tiltX: 0, tiltY: 0, altitudeAngle: Math.PI / 2, azimuthAngle: 0 };
  const vx = Math.sin(lean * DEG) * Math.sin(azimuth * DEG), vy = -Math.sin(lean * DEG) * Math.cos(azimuth * DEG), vz = Math.cos(lean * DEG);
  const az = Math.atan2(vy, vx);
  return {
    tiltX: Math.round(Math.atan2(vx, vz) / DEG), tiltY: Math.round(Math.atan2(vy, vz) / DEG),
    altitudeAngle: Math.PI / 2 - lean * DEG, azimuthAngle: lean === 0 ? 0 : (az + 2 * Math.PI) % (2 * Math.PI),
  };
}

const wait = ms => new Promise(r => setTimeout(r, Math.max(0, ms)));

export class Replay {
  /** `pointerId` is one no real device uses, so a live pen and the replay never mix. */
  constructor({ pointerId = 31 } = {}) { this.pointerId = pointerId; this.sent = 0; }

  #event(type, s, at, contact, target) {
    const init = {
      bubbles: true, cancelable: true, composed: true, pointerId: this.pointerId, pointerType: 'pen', isPrimary: true,
      clientX: at.clientX, clientY: at.clientY, button: type === 'pointermove' ? -1 : 0,
      buttons: contact && type !== 'pointerup' ? 1 : 0,
      pressure: contact && type !== 'pointerup' ? s.pressure : 0, twist: Math.round(((s.twist ?? 0) % 360 + 360) % 360),
      width: 1, height: 1, ...tiltOf(s.lean, s.azimuth),
    };
    const el = target ?? document.elementFromPoint(at.clientX, at.clientY) ?? document.body;
    el.dispatchEvent(new PointerEvent(type, init));
    this.sent++;
    return el;
  }

  /**
   * Play one stroke. `contact: false` plays its path hovering, with no contact. `speed`:
   * 'recorded' (at the recording's own timing) or 'fast' (each group of readings in its own
   * task, with no wait). `stopAfterMs` lifts early, at the first reading past that time.
   * `cancelAt` (0 to 1) loses window focus part-way, as a fault: a blur and a pointercancel,
   * and no lift. `beforeUp` is called just before the lift is sent. Returns when the last
   * event was sent: { downAt, upAt, sent, cancelled }.
   */
  async stroke(samples, place, { contact = true, speed = 'recorded', stopAfterMs = Infinity, cancelAt = null, beforeUp = null } = {}) {
    const groups = [];
    for (const s of samples) { if (s.t > stopAfterMs && groups.length) break; const g = groups.at(-1); if (g && g[0].t === s.t) g.push(s); else groups.push([s]); }
    const start = performance.now(), out = { downAt: null, upAt: null, sent: 0, cancelled: false };
    let target = null; const before = this.sent;
    for (let i = 0; i < groups.length; i++) {
      if (speed === 'recorded') await wait(start + groups[i][0].t - performance.now()); else await wait(0);
      if (cancelAt != null && contact && i >= groups.length * cancelAt) {
        window.dispatchEvent(new FocusEvent('blur'));
        const s = groups[i][0]; this.#event('pointercancel', s, place(s), true, target);
        out.cancelled = true; out.upAt = performance.now(); out.sent = this.sent - before; return out;
      }
      for (const s of groups[i]) {
        const at = place(s);
        if (contact && !target) { target = this.#event('pointerdown', s, at, true); out.downAt = performance.now(); continue; }
        this.#event('pointermove', s, at, contact, contact ? target : null);
      }
    }
    if (contact) { const s = groups.at(-1).at(-1); beforeUp?.(); out.upAt = performance.now(); this.#event('pointerup', s, place(s), true, target); }
    out.sent = this.sent - before;
    return out;
  }

  /** Hover still at a point for `ms`, a reading every 1/120 s, so the app sees a pen in range before it lands. */
  async hover(s, place, ms = 100) {
    const at = place(s), t0 = performance.now();
    while (performance.now() - t0 < ms) { this.#event('pointermove', { ...s, pressure: 0 }, at, false); await wait(1000 / 120); }
  }
}
