// The self-test. One group of checks per layer, run in build order.
// Open index.html?selftest. Results go to the page, to window.__selftest and to the
// console as one line starting "SELFTEST ". run-selftest.mjs runs it headless.
//
// Rule: when a check fails, fix the lowest failing layer first. A failure in a
// higher layer is often caused by one below it.
import { Surface, Rect } from './surface.js';
import { LayerStack } from './layers.js';
import { BrushEngine } from './brush.js';
import { parseStrokeCsv, toStrokeCsv, synthetic } from './recording.js';

export async function runSelfTest(app) {
  const results = [];
  const check = (id, name, pass, detail = '') => results.push({ id, name, pass: !!pass, detail: String(detail) });
  const near = (a, b, eps) => Math.abs(a - b) <= eps;

  // ---- Layer 1: surface -------------------------------------------------------------
  {
    const s = new Surface(64, 64);
    s.fillRect(5, 5, 10, 10, [1, 0, 0, 1]);
    const inside = s.get(5, 5), edge = s.get(14, 14), outside = [s.get(4, 5), s.get(15, 15)];
    check('S1', 'whole-pixel rectangle covers exactly its pixels',
      inside[0] === 1 && inside[3] === 1 && edge[3] === 1 && outside.every(p => p[3] === 0),
      `inside=${inside} outside=${outside.map(p => p[3])}`);
  }
  {
    const s = new Surface(4, 1);
    s.fillRect(0.5, 0, 1, 1, [0, 0, 0, 1]);
    check('S2', 'half-pixel rectangle splits coverage evenly',
      near(s.get(0, 0)[3], 0.5, 1e-6) && near(s.get(1, 0)[3], 0.5, 1e-6),
      `${s.get(0, 0)[3]}, ${s.get(1, 0)[3]}`);
  }
  {
    // A line must not drift or step. For each column (or row, for steep lines) take the
    // coverage-weighted centre across the line and compare it with the ideal line.
    // A one-pixel jump anywhere shows up as a large error at that column.
    const worst = [];
    for (const deg of [0, 10, 30, 44, 45, 46, 60, 89, 90, 135, 200, 315]) {
      const s = new Surface(260, 260);
      const a = deg * Math.PI / 180, cx = 130.3, cy = 129.7, L = 100;
      const x0 = cx - Math.cos(a) * L, y0 = cy - Math.sin(a) * L, x1 = cx + Math.cos(a) * L, y1 = cy + Math.sin(a) * L;
      s.strokeSegment(x0, y0, x1, y1, 3, [0, 0, 0, 1]);
      worst.push([deg, lineCentreError(s, x0, y0, x1, y1)]);
    }
    // This rasterizer's one-pixel coverage ramp is an approximation, which moves the
    // centre by up to about 0.07 px near 45 degrees. A step of one pixel moves it by 0.5 or more.
    const max = Math.max(...worst.map(w => w[1]));
    check('S3', 'lines at 12 angles stay on the ideal path (no steps)', max < 0.1,
      `max centre error ${max.toFixed(4)} px; ` + worst.map(([d, e]) => `${d}°:${e.toFixed(3)}`).join(' '));
  }
  {
    const s = new Surface(32, 32);
    s.stampDab(16, 16, 10, [0, 0, 0, 1]);
    let sum = 0;
    for (let i = 3; i < s.px.length; i += 4) sum += s.px[i];
    const ideal = Math.PI * 25;
    check('S4', 'a dab covers its ideal area', Math.abs(sum - ideal) / ideal < 0.01,
      `coverage ${sum.toFixed(2)} vs πr² ${ideal.toFixed(2)}`);
  }

  // ---- Layer 2: layers and compositing ------------------------------------------------
  {
    const L = new LayerStack(16, 16);
    L.paint.fillRect(0, 0, 16, 16, [0, 0, 0, 0.5]);
    L.compose();
    const p = L.composite.get(3, 3);
    check('C1', '50% black over white paper is 50% grey, opaque',
      near(p[0], 0.5, 1e-6) && near(p[3], 1, 1e-6), p.map(v => v.toFixed(4)).join(','));
  }
  {
    const L = new LayerStack(40, 40);
    L.paint.stampDab(20, 20, 12, [0, 0, 1, 1]);
    L.compose();
    const before = L.composite.px.slice();
    const r = L.overlay.strokeCircle(20, 20, 10, 1, [1, 0, 0, 1]);
    L.markDirty(r); L.compose();
    const changed = !sameArray(before, L.composite.px, 0);
    L.overlay.clear(r); L.markDirty(r); L.compose();
    check('C2', 'overlay draws on top and leaves nothing behind when cleared',
      changed && sameArray(before, L.composite.px, 0) && L.paint.get(20, 9)[3] === 0, '');
  }
  {
    const L = new LayerStack(60, 20);
    const b = new BrushEngine(L, { size: 10, opacity: 0.5, spacing: 0.1, color: [0, 0, 0, 1] });
    b.playStroke(synthetic.line(10, 10, 0, 40, { step: 0.5 }));
    L.compose();
    const a = L.paint.get(30, 10)[3];
    check('C3', 'overlapping dabs in one stroke do not build up opacity', near(a, 0.5, 1e-6), `alpha ${a}`);
  }
  {
    const L = new LayerStack(50, 50);
    L.paint.stampDab(10, 10, 8, [1, 0, 0, 1]);
    L.dirty = new Rect(0, 0, 50, 50); L.compose();
    const full = L.composite.px.slice();
    const r = L.paint.stampDab(30, 30, 8, [0, 1, 0, 0.7]);
    L.markDirty(r); L.compose();
    const M = new LayerStack(50, 50);
    M.paint.stampDab(10, 10, 8, [1, 0, 0, 1]); M.paint.stampDab(30, 30, 8, [0, 1, 0, 0.7]);
    M.compose();
    check('C4', 'recomposing only the dirty rectangle matches a full recompose',
      sameArray(L.composite.px, M.composite.px, 0) && !sameArray(full, L.composite.px, 0), '');
  }

  // ---- Layer 3: display ---------------------------------------------------------------
  const canvas = app.canvas, rect = canvas.getBoundingClientRect();
  {
    const expectW = Math.round(rect.width * devicePixelRatio), expectH = Math.round(rect.height * devicePixelRatio);
    check('D1', 'canvas backing store is sized in device pixels',
      Math.abs(canvas.width - expectW) <= 1 && Math.abs(canvas.height - expectH) <= 1,
      `backing ${canvas.width}x${canvas.height}, css ${rect.width.toFixed(2)}x${rect.height.toFixed(2)} × dpr ${devicePixelRatio}` +
      ` (${app.display.exactSize ? 'device-pixel-content-box' : 'estimated: no device-pixel-content-box'})`);
  }
  {
    // Draw a one-pixel checkerboard into the real layers, present it, read the canvas back.
    const L = app.layers, w = L.width, h = L.height;
    L.paint.clear();
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, black = ((x + y) & 1) === 0;
      L.paint.px[i + 3] = black ? 1 : 0;   // premultiplied black is (0,0,0,a)
    }
    L.markDirty(new Rect(0, 0, w, h));
    app.display.present(L.composite, L.compose());
    const img = app.display.ctx.getImageData(0, 0, w, h).data;
    let bad = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const v = img[(y * w + x) * 4], want = ((x + y) & 1) ? 255 : 0;
      if (v !== want) bad++;
    }
    check('D2', 'a one-pixel checkerboard reaches the canvas unchanged', bad === 0, `${bad} wrong pixels of ${w * h}`);
    // Leave it on screen so run-selftest.mjs can screenshot it (check D4). With ?wait the
    // test waits for the runner to call __resumeSelfTest; otherwise for half a second.
    await new Promise(r => {
      window.__resumeSelfTest = r;
      window.__checkerboard = true;
      if (!new URLSearchParams(location.search).has('wait')) setTimeout(r, 500);
    });
  }
  {
    let worst = 0;
    for (const [x, y] of [[0.5, 0.5], [100.25, 37.75], [canvas.width - 0.5, canvas.height - 0.5], [333.333, 222.222]]) {
      const c = app.display.docToClient(x, y), d = app.display.clientToDoc(c.x, c.y);
      worst = Math.max(worst, Math.abs(d.x - x), Math.abs(d.y - y));
    }
    check('D3', 'document → client → document round trip keeps the fraction', worst < 1e-6, `max error ${worst.toExponential(2)}`);
  }

  // ---- Layer 4: recordings -------------------------------------------------------------
  {
    const s = synthetic.pressureRamp(20, 20, 50);
    const back = parseStrokeCsv(toStrokeCsv(s)).samples;
    const ok = back.length === s.length && back.every((b, i) =>
      b.x === s[i].x && b.y === s[i].y && b.pressure === s[i].pressure && b.phase === s[i].phase);
    check('R1', 'a recording survives save and load with no rounding', ok, `${back.length} samples`);
  }
  let hardware = null;
  {
    try {
      const text = await (await fetch('strokes/wmpointer-hardware-stroke.csv')).text();
      hardware = parseStrokeCsv(text, { fitTo: { width: 800, height: 500 } });
      const ps = hardware.samples.map(s => s.pressure);
      check('R2', 'a WinPenKit hardware recording loads and normalizes',
        hardware.samples.length > 100 && Math.max(...ps) <= 1 && Math.min(...ps) >= 0,
        `${hardware.samples.length} samples, MaxPressure ${hardware.meta.MaxPressure}, pressure ${Math.min(...ps).toFixed(3)}..${Math.max(...ps).toFixed(3)}`);
    } catch (e) { check('R2', 'a WinPenKit hardware recording loads and normalizes', false, e.message); }
  }

  // ---- Layer 5: brush engine ------------------------------------------------------------
  const engine = () => new BrushEngine(new LayerStack(400, 200), { size: 10, spacing: 0.25 });
  {
    const one = engine(); one.begin({ x: 10, y: 50, pressure: 0.5 }); one.add({ x: 110, y: 50, pressure: 0.5 }); one.end();
    const many = engine(); many.begin({ x: 10, y: 50, pressure: 0.5 });
    for (let i = 1; i <= 100; i++) many.add({ x: 10 + i, y: 50, pressure: 0.5 });
    many.end();
    const same = one.dabs.length === many.dabs.length && one.dabs.every((d, i) => near(d.x, many.dabs[i].x, 1e-9));
    check('B1', 'dab positions do not depend on how input is split into events', same,
      `${one.dabs.length} dabs from 1 segment, ${many.dabs.length} from 100`);
  }
  {
    const b = engine(); b.playStroke(synthetic.line(10, 50, 0, 200, { step: 3.7 }));
    const step = b.spacing * b.diameterFor(0.5);
    const gaps = b.dabs.slice(1).map((d, i) => d.x - b.dabs[i].x);
    check('B2', 'constant pressure gives evenly spaced dabs', gaps.every(g => near(g, step, 1e-9)),
      `spacing ${step.toFixed(4)}, gaps ${Math.min(...gaps).toFixed(4)}..${Math.max(...gaps).toFixed(4)}`);
  }
  {
    const b = engine(); b.playStroke(synthetic.pressureRamp(10, 50, 300));
    const ds = b.dabs.map(d => d.d), peak = ds.indexOf(Math.max(...ds));
    const rises = ds.slice(0, peak + 1).every((d, i, a) => i === 0 || d >= a[i - 1] - 1e-12);
    const falls = ds.slice(peak).every((d, i, a) => i === 0 || d <= a[i - 1] + 1e-12);
    check('B3', 'width follows a pressure ramp up and down', rises && falls && peak > 0 && peak < ds.length - 1,
      `diameter ${Math.min(...ds).toFixed(2)}..${Math.max(...ds).toFixed(2)}`);
  }
  {
    const samples = synthetic.slowSecondPoint(10, 50);
    const b = engine(); b.playStroke(samples);
    const gaps = b.dabs.slice(1).map((d, i) => Math.hypot(d.x - b.dabs[i].x, d.y - b.dabs[i].y));
    const maxAllowed = b.spacing * b.size + 1e-9;
    check('B4', 'a late second sample leaves no gap or blob at the stroke start', Math.max(...gaps) <= maxAllowed,
      `first input gap ${(samples[1].t - samples[0].t) / 1000} ms; largest dab gap ${Math.max(...gaps).toFixed(3)} px (limit ${maxAllowed.toFixed(3)})`);
  }
  {
    const b = engine(); b.playStroke(synthetic.lowPressureNoise(10, 50));
    const ds = b.dabs.map(d => d.d);
    check('B5', 'noisy pressure near zero never breaks the stroke',
      Math.min(...ds) >= b.size * b.minSizeFraction - 1e-9 && b.dabs.length > 10,
      `diameter ${Math.min(...ds).toFixed(2)}..${Math.max(...ds).toFixed(2)} over ${b.dabs.length} dabs`);
  }
  if (hardware) {
    const L = new LayerStack(800, 500);
    const b = new BrushEngine(L, { size: 12, spacing: 0.15 });
    b.playStroke(hardware.samples);
    let ink = 0;
    for (let i = 3; i < L.paint.px.length; i += 4) ink += L.paint.px[i];
    check('B6', 'the hardware recording renders as one unbroken stroke',
      b.dabs.slice(1).every((d, i) => Math.hypot(d.x - b.dabs[i].x, d.y - b.dabs[i].y) <= b.spacing * b.size + 1e-9),
      `${b.dabs.length} dabs, ink ${ink.toFixed(1)}`);
  }

  // ---- Layer 6: live input, driven by script-made pointer events ---------------------------
  {
    const L = app.layers;
    L.paint.clear(); L.markDirty(new Rect(0, 0, L.width, L.height));
    app.drain();
    const path = synthetic.line(40.25, 60.75, 17, 250, { step: 2.3 });
    const received = [];
    const original = app.input.onSample;
    app.input.onSample = s => { received.push(s); original(s); };
    for (const s of path) {
      const c = app.display.docToClient(s.x, s.y);
      const type = s.phase === 'd' ? 'pointerdown' : s.phase === 'u' ? 'pointerup' : 'pointermove';
      canvas.dispatchEvent(new PointerEvent(type, {
        bubbles: true, pointerId: 7, pointerType: 'pen', isPrimary: true,
        clientX: c.x, clientY: c.y, pressure: s.pressure, buttons: s.phase === 'u' ? 0 : 1,
      }));
    }
    app.input.onSample = original;
    app.drain();
    let err = 0;
    received.forEach((r, i) => { err = Math.max(err, Math.abs(r.x - path[i].x), Math.abs(r.y - path[i].y)); });
    check('I1', 'pointer events arrive mapped to the document positions they were sent to',
      received.length === path.length && err < 0.01,
      `${received.length}/${path.length} samples, max position error ${err.toFixed(4)} px` +
      (err >= 0.01 ? ' (MouseEvent coordinates may be rounded to whole CSS pixels for script-made events)' : ''));

    // Replay into a small stack (the stroke fits in 400 x 200) to keep memory down at
    // high scales, then compare that region of the app's paint layer.
    const direct = new LayerStack(400, 200);
    new BrushEngine(direct, { ...pick(app.brush) }).playStroke(received);
    let diff = 0, outside = 0;
    for (let y = 0; y < L.height; y++) for (let x = 0; x < L.width; x++) {
      const i = (y * L.width + x) * 4;
      if (x < 400 && y < 200) {
        const j = (y * 400 + x) * 4;
        for (let k = 0; k < 4; k++) diff = Math.max(diff, Math.abs(direct.paint.px[j + k] - L.paint.px[i + k]));
      } else if (L.paint.px[i + 3] !== 0) outside++;
    }
    check('I2', 'live input and direct replay of the same samples draw the same pixels',
      diff <= 1e-6 && outside === 0, `max difference ${diff}, ${outside} stray pixels outside the stroke area`);
    check('I3', 'the canvas has touch-action: none', getComputedStyle(canvas).touchAction === 'none',
      getComputedStyle(canvas).touchAction);
  }

  return results;
}

function lineCentreError(s, x0, y0, x1, y1) {
  const steep = Math.abs(y1 - y0) > Math.abs(x1 - x0);
  const [lo, hi] = steep ? [Math.min(y0, y1), Math.max(y0, y1)] : [Math.min(x0, x1), Math.max(x0, x1)];
  let worst = 0;
  // Stay 6 px away from the round ends, whose caps pull the centre.
  for (let k = Math.ceil(lo + 6); k < hi - 6; k++) {
    let sum = 0, moment = 0;
    const n = steep ? s.width : s.height;
    for (let j = 0; j < n; j++) {
      const a = steep ? s.px[(k * s.width + j) * 4 + 3] : s.px[(j * s.width + k) * 4 + 3];
      sum += a; moment += a * (j + 0.5);
    }
    if (sum === 0) return Infinity;
    const c = k + 0.5;
    const ideal = steep ? x0 + (x1 - x0) * (c - y0) / (y1 - y0) : y0 + (y1 - y0) * (c - x0) / (x1 - x0);
    worst = Math.max(worst, Math.abs(moment / sum - ideal));
  }
  return worst;
}

function sameArray(a, b, eps) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > eps) return false;
  return true;
}

function pick(b) {
  return { size: b.size, minSizeFraction: b.minSizeFraction, spacing: b.spacing, color: b.color, opacity: b.opacity, curve: b.curve };
}
