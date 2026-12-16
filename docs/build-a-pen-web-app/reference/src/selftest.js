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
    // A round trip passes even if both directions share a mistake, so also check points
    // whose answer is known without either function: the corners of the canvas's box.
    const r = canvas.getBoundingClientRect();
    const tl = app.display.clientToDoc(r.left, r.top), br = app.display.clientToDoc(r.right, r.bottom);
    const corners = Math.max(Math.abs(tl.x), Math.abs(tl.y), Math.abs(br.x - canvas.width), Math.abs(br.y - canvas.height));
    check('D3', 'the canvas box corners map to the document corners, and a round trip keeps the fraction',
      worst < 1e-6 && corners < 1e-6, `round-trip error ${worst.toExponential(2)}, corner error ${corners.toExponential(2)}`);
  }
  {
    // Enlarge the canvas after start-up. The document must grow to cover it, and the new
    // area must accept ink and reach the screen.
    const before = { w: canvas.width, h: canvas.height }, r = canvas.getBoundingClientRect();
    canvas.style.flex = 'none';
    canvas.style.width = `${r.width + 120}px`;
    canvas.style.height = `${r.height + 80}px`;
    const grew = await until(() => canvas.width > before.w && canvas.height > before.h, 3000);
    app.drain();
    const L = app.layers, x = before.w + 30, y = Math.min(before.h + 20, canvas.height - 10);
    const b = new BrushEngine(L, { size: 8 });
    b.playStroke(synthetic.line(x, y, 0, 40));
    app.display.present(L.composite, L.compose());
    const shown = app.display.ctx.getImageData(x + 10, y, 1, 1).data;
    const inked = x + 10 < L.width && y < L.height ? L.paint.get(x + 10, y)[3] : 0;   // outside the document: no ink
    check('D5', 'after the canvas grows, the document grows with it and the new area takes ink',
      grew && L.width >= canvas.width && L.height >= canvas.height && inked > 0.9 && shown[0] < 100,
      `canvas ${before.w}x${before.h} → ${canvas.width}x${canvas.height}, document ${L.width}x${L.height}, ` +
      `ink ${inked.toFixed(2)} and screen value ${shown[0]} at (${x + 10}, ${y})`);
    L.paint.clear(); L.markDirty(new Rect(0, 0, L.width, L.height));
    canvas.style.flex = canvas.style.width = canvas.style.height = '';
    await until(() => canvas.width < before.w + 50, 3000);
    app.drain();
  }

  // ---- Layer 4: recordings -------------------------------------------------------------
  {
    // Every serialized field, with values that would expose rounding or defaults:
    // fractional times and positions, non-zero tilt and twist, non-default buttons.
    const fields = ['x', 'y', 'pressure', 't', 'tiltX', 'tiltY', 'twist', 'buttons', 'phase', 'pointerType'];
    const s = synthetic.pressureRamp(20.123456789, 20.987654321, 50).map((p, i) => ({
      ...p, t: i * 4166.666666666667 + 0.123, tiltX: -37 + i % 5, tiltY: 12.5, twist: 271,
      buttons: i % 2 ? 33 : 1, pointerType: 'pen',
    }));
    const back = parseStrokeCsv(toStrokeCsv(s)).samples;
    const wrong = [];
    back.forEach((b, i) => fields.forEach(f => { if (b[f] !== s[i][f] && wrong.length < 3) wrong.push(`row ${i} ${f}: ${s[i][f]} → ${b[f]}`); }));
    check('R1', 'every field of a recording survives save and load exactly', back.length === s.length && wrong.length === 0,
      `${back.length} samples × ${fields.length} fields${wrong.length ? '; ' + wrong.join('; ') : ''}`);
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
    // The ramp's pressure at any x is known in closed form: 1 − |2(x − x0)/L − 1|. So the
    // expected diameter at each dab can be computed without the engine.
    const x0 = 10, L = 300;
    const b = engine(); b.playStroke(synthetic.pressureRamp(x0, 50, L));
    let worst = 0;
    for (const d of b.dabs) {
      const p = 1 - Math.abs(2 * (d.x - x0) / L - 1);
      const want = b.size * (b.minSizeFraction + (1 - b.minSizeFraction) * p);   // linear curve
      worst = Math.max(worst, Math.abs(d.d - want));
    }
    check('B3', 'each dab\'s diameter matches the pressure interpolated at its position', worst < 1e-9 && b.dabs.length > 50,
      `${b.dabs.length} dabs, largest difference from the expected diameter ${worst.toExponential(2)} px`);
  }
  {
    // Draw the same path twice: once with a 30 ms gap after the first sample, once with
    // even 5 ms timing. If timing leaks into the engine (a blob, a gap, a hook), the
    // two renderings differ.
    const late = synthetic.slowSecondPoint(10, 50);
    const even = late.map((s, i) => ({ ...s, t: i * 5000 }));
    const a = engine(); a.playStroke(late);
    const c = engine(); c.playStroke(even);
    let diff = 0;
    for (let i = 0; i < a.layers.paint.px.length; i++) diff = Math.max(diff, Math.abs(a.layers.paint.px[i] - c.layers.paint.px[i]));
    check('B4', 'a late second sample renders exactly like the same path with even timing', diff === 0,
      `first input gap ${(late[1].t - late[0].t) / 1000} ms vs 5 ms; largest pixel difference ${diff}`);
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
    // Look at the rendered pixels, not the dab list: flood-fill the pixels at least half
    // covered, starting from the first dab, and check every dab's centre is reached.
    const { width: W, height: H, px } = L.paint;
    const seen = new Uint8Array(W * H), stack = [];
    const start = Math.floor(b.dabs[0].y) * W + Math.floor(b.dabs[0].x);
    if (px[start * 4 + 3] >= 0.5) { seen[start] = 1; stack.push(start); }
    while (stack.length) {
      const i = stack.pop(), x = i % W, y = (i - x) / W;
      for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const j = ny * W + nx;
        if (!seen[j] && px[j * 4 + 3] >= 0.5) { seen[j] = 1; stack.push(j); }
      }
    }
    const missed = b.dabs.filter(d => !seen[Math.floor(d.y) * W + Math.floor(d.x)]).length;
    check('B6', 'the hardware recording renders as one connected stroke', b.dabs.length > 100 && missed === 0,
      `${b.dabs.length} dabs; ${missed} dab centres not connected to the first`);
  }

  {
    // Dab placement ladder. A pen held still for 100 samples, then a fast move in 20 px steps.
    const still = Array.from({ length: 100 }, (_, i) => ({ x: 50, y: 50, pressure: 0.5, t: i * 5000, phase: i ? 'm' : 'd' }));
    const fast = Array.from({ length: 10 }, (_, i) => ({ x: 70 + i * 20, y: 50, pressure: 0.5, t: (100 + i) * 5000, phase: 'm' }));
    const run = placement => { const b = new BrushEngine(new LayerStack(400, 120), { size: 10, spacing: 0.25, placement });
                               b.playStroke([...still, ...fast]); return b; };
    const every = run('every-sample'), fresh = run('new-position'), dist = run('distance');
    const stillDabs = b => b.dabs.filter(d => d.x === 50).length;
    const maxGap = b => Math.max(...b.dabs.slice(1).map((d, i) => Math.hypot(d.x - b.dabs[i].x, d.y - b.dabs[i].y)));
    check('B7', 'dab placement: every sample repeats on a still pen; new-position does not but leaves gaps; distance does neither',
      stillDabs(every) === 100 && stillDabs(fresh) === 1 && maxGap(fresh) === 20 && stillDabs(dist) === 1 && maxGap(dist) <= 2.5 + 1e-9,
      `dabs on the still point: every-sample ${stillDabs(every)}, new-position ${stillDabs(fresh)}, distance ${stillDabs(dist)}; ` +
      `largest gap: new-position ${maxGap(fresh)} px, distance ${maxGap(dist).toFixed(2)} px`);
  }
  {
    // Opacity accumulation: the same dense stroke at 30%, as flow (builds up) and as stroke opacity (capped).
    const path = synthetic.line(20, 40, 0, 200, { step: 0.5 });
    const render = opts => { const L = new LayerStack(260, 80); new BrushEngine(L, { size: 10, spacing: 0.1, ...opts }).playStroke(path);
                             L.compose(); return L.paint.get(120, 40)[3]; };
    const flow = render({ blend: 'flow', flow: 0.3 }), capped = render({ blend: 'stroke', opacity: 0.3 });
    check('B8', 'flow at 30% builds up where dabs overlap; stroke opacity at 30% stays at 30%',
      flow > 0.95 && near(capped, 0.3, 1e-6), `centre alpha: flow ${flow.toFixed(3)}, stroke opacity ${capped.toFixed(3)}`);
  }
  {
    // Pressure mapped to opacity, capped per stroke: a light stroke that crosses itself stays
    // light; a second, separate stroke over it does build up.
    const L = new LayerStack(200, 200);
    const b = new BrushEngine(L, { size: 10, spacing: 0.1, opacityFromPressure: true });
    const light = (pts) => pts.map(([x, y], i, a) => ({ x, y, pressure: 0.2, t: i * 5000, phase: i ? (i === a.length - 1 ? 'u' : 'm') : 'd' }));
    const zig = [];
    for (let i = 0; i <= 60; i++) zig.push([40 + i * 2, 100 + (i % 20 < 10 ? i % 10 : 10 - i % 10) * 6]);
    for (let i = 60; i >= 0; i--) zig.push([40 + i * 2, 100 + (i % 20 < 10 ? i % 10 : 10 - i % 10) * 6]);   // back over itself
    b.playStroke(light(zig));
    const once = L.paint.get(40, 100)[3];
    b.playStroke(light([[20, 100], [70, 100]]));
    const twice = L.paint.get(40, 100)[3];
    check('B9', 'pressure-to-opacity: a stroke crossing itself stays at its own opacity; a second stroke builds on it',
      near(once, 0.2, 1e-6) && near(twice, 1 - 0.8 * 0.8, 1e-6),
      `alpha where one stroke crosses itself ${once.toFixed(3)} (expected 0.200); after a second stroke ${twice.toFixed(3)} (expected 0.360)`);
  }
  {
    // Wash (alpha darken): pressure sets each dab's ceiling, flow the rate it is approached.
    // A light stroke that goes back over itself many times climbs toward its own opacity and
    // stops there; as flow it builds up past it. A light part over a heavy part of the same
    // stroke leaves the heavy part alone.
    const render = (blend, pressureAt) => {
      const L = new LayerStack(200, 60);
      const pts = [];
      for (let lap = 0; lap < 8; lap++)
        for (let i = 0; i <= 80; i++) { const x = lap % 2 ? 180 - i * 2 : 20 + i * 2; pts.push({ x, y: 30, pressure: pressureAt(x, lap), t: pts.length * 5000 }); }
      pts.forEach((s, i) => { s.phase = i ? (i === pts.length - 1 ? 'u' : 'm') : 'd'; });
      new BrushEngine(L, { size: 10, spacing: 0.1, blend, flow: 0.3, opacityFromPressure: true }).playStroke(pts);
      return L.paint.get(100, 30)[3];
    };
    const washOnce = (() => { const L = new LayerStack(200, 60);
      new BrushEngine(L, { size: 10, spacing: 0.1, blend: 'wash', flow: 0.3, opacityFromPressure: true })
        .playStroke(synthetic.line(20, 30, 0, 160, { step: 0.5 }).map(s => ({ ...s, pressure: 0.2 })));
      return L.paint.get(100, 30)[3]; })();
    const wash = render('wash', () => 0.2), flow = render('flow', () => 0.2);
    const heavyThenLight = render('wash', (x, lap) => lap === 0 ? 0.8 : 0.2);
    const heavyOnly = render('wash', (x, lap) => lap === 0 ? 0.8 : 0);
    check('B11', 'wash: pressure sets the ceiling and flow the rate; a light stroke over itself stops at its own opacity, flow builds past it',
      washOnce > 0.05 && washOnce < 0.199 && wash > 0.199 && wash <= 0.2 + 1e-9 && flow > 0.9 && heavyOnly > 0.7 && near(heavyThenLight, heavyOnly, 1e-9),
      `centre alpha at pressure 0.2, flow 0.3: wash one pass ${washOnce.toFixed(3)}, eight passes ${wash.toFixed(4)} (cap 0.200); ` +
      `flow eight passes ${flow.toFixed(3)}; heavy first pass ${heavyOnly.toFixed(3)}, then seven light passes ${heavyThenLight.toFixed(3)}`);
  }
  {
    // Time-based dabs (airbrush): a pen held still for 500 ms at 100 Hz adds about 50 dabs,
    // which build up with flow. With the rate at 0 (the default), holding still adds nothing.
    const still = Array.from({ length: 101 }, (_, i) => ({ x: 60, y: 40, pressure: 0.5, t: i * 5000, phase: i ? (i === 100 ? 'u' : 'm') : 'd' }));
    const run = rate => { const L = new LayerStack(120, 80); const b = new BrushEngine(L, { size: 10, blend: 'flow', flow: 0.2, airbrushRateHz: rate });
                          b.playStroke(still); L.compose(); return { n: b.dabs.length, a: L.paint.get(60, 40)[3] }; };
    const on = run(100), off = run(0);
    check('B10', 'airbrush: holding still adds dabs at the set rate and builds up; at rate 0 it adds none',
      on.n === 51 && on.a > 0.99 && off.n === 1 && near(off.a, 0.2, 1e-6),
      `100 Hz for 500 ms: ${on.n} dabs, alpha ${on.a.toFixed(3)}; rate 0: ${off.n} dab, alpha ${off.a.toFixed(3)}`);
  }

  {
    // Auto spacing: k·√diameter pixels. A 4 px dab every 1.6 px, a 100 px dab every 8 px,
    // evenly, and still the same however the input is split.
    const gapsFor = size => {
      const b = new BrushEngine(new LayerStack(400, 200), { size, spacing: 'auto', minSizeFraction: 1 });
      b.playStroke(synthetic.line(20, 100, 0, 300, { step: 3.7 }));
      return { b, gaps: b.dabs.slice(1).map((d, i) => d.x - b.dabs[i].x) };
    };
    const small = gapsFor(4), big = gapsFor(100);
    const one = new BrushEngine(new LayerStack(400, 200), { size: 30, spacing: 'auto' }); one.begin({ x: 10, y: 50, pressure: 0.5 }); one.add({ x: 210, y: 50, pressure: 0.5 }); one.end();
    const many = new BrushEngine(new LayerStack(400, 200), { size: 30, spacing: 'auto' }); many.begin({ x: 10, y: 50, pressure: 0.5 });
    for (let i = 1; i <= 200; i++) many.add({ x: 10 + i, y: 50, pressure: 0.5 }); many.end();
    const invariant = one.dabs.length === many.dabs.length && one.dabs.every((d, i) => near(d.x, many.dabs[i].x, 1e-9));
    check('B12', 'auto spacing: dabs every 0.8·√diameter px (1.6 px at 4 px, 8 px at 100 px), evenly, whatever the input split',
      small.gaps.every(g => near(g, 1.6, 1e-9)) && big.gaps.every(g => near(g, 8, 1e-9)) && invariant,
      `4 px: gaps ${Math.min(...small.gaps).toFixed(4)}..${Math.max(...small.gaps).toFixed(4)}; 100 px: ${Math.min(...big.gaps).toFixed(4)}..${Math.max(...big.gaps).toFixed(4)}; split-invariant ${invariant}`);
  }
  {
    // Small dabs: the ink a dab puts down is the disc's true area, πr², wherever it lands
    // within a pixel. The 1-pixel ramp puts down 46% too much at 1 px, and a different amount
    // at each sub-pixel offset, which is what makes thin strokes shimmer.
    let worst = 0;
    for (const d of [1, 2, 3, 6]) for (const o of [0, 0.25, 0.37, 0.5]) {
      const s = new Surface(20, 20); s.stampDab(10 + o, 10 + o * 0.6, d, [1, 1, 1, 1], 'over');
      let ink = 0; for (let i = 3; i < s.px.length; i += 4) ink += s.px[i];
      worst = Math.max(worst, Math.abs(ink - Math.PI * d * d / 4) / (Math.PI * d * d / 4));
    }
    check('B13', 'a small round dab puts down exactly its area in ink (πr²) at any sub-pixel position, at 1, 2, 3 and 6 px',
      worst < 1e-6, `worst difference from πr²: ${(worst * 100).toFixed(4)}%`);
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
  {
    const L = app.layers;
    const send = (type, pointerId, pointerType, x, y, extra = {}) => {
      const c = app.display.docToClient(x, y);
      canvas.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId, pointerType, isPrimary: true,
        clientX: c.x, clientY: c.y, pressure: 0.5, buttons: 1, button: 0, ...extra }));
    };
    const ink = () => { let a = 0; for (let i = 3; i < L.paint.px.length; i += 4) a += L.paint.px[i]; return a; };
    const reset = () => { L.paint.clear(); L.stroke.clear(); L.markDirty(new Rect(0, 0, L.width, L.height)); app.drain(); };
    const watch = () => { const got = [], orig = app.input.onSample; app.input.onSample = s => { got.push(s); orig(s); };
                          return () => { app.input.onSample = orig; app.drain(); return got; }; };
    const strokeTo = (id, type, y) => { send('pointerdown', id, type, 50, y);
      for (let x = 52; x <= 150; x += 2) send('pointermove', id, type, x, y); send('pointerup', id, type, 150, y, { buttons: 0 }); };

    // Touch first: a touch (both it and a later pen are "primary") must not draw or hover.
    reset();
    let stop = watch();
    strokeTo(21, 'touch', 80);
    send('pointerdown', 22, 'mouse', 60, 90, { button: 2, buttons: 2 });           // right button
    send('pointerup', 22, 'mouse', 60, 90, { button: 2, buttons: 0 });
    let got = stop();
    const touchSamples = got.filter(s => s.pointerType === 'touch').length;
    const strokes = got.filter(s => s.phase === 'd').length;
    check('I4', 'touch produces no samples at all; the right mouse button starts no stroke',
      touchSamples === 0 && strokes === 0 && ink() === 0, `${touchSamples} touch samples, ${strokes} stroke starts, ink ${ink().toFixed(2)}`);

    // Pen first, then a touch and a second pen during the stroke: only the first pen counts.
    reset();
    stop = watch();
    send('pointerdown', 31, 'pen', 50, 120);
    for (let x = 52; x <= 150; x += 2) {
      send('pointermove', 31, 'pen', x, 120);
      if (x === 80) send('pointerdown', 32, 'touch', 300, 40);
      if (x > 80 && x < 120) send('pointermove', 32, 'touch', 300 + x, 40);
      if (x === 90) send('pointerdown', 33, 'pen', 200, 160);
    }
    send('pointerup', 32, 'touch', 400, 40, { buttons: 0 });
    send('pointerup', 31, 'pen', 150, 120, { buttons: 0 });
    got = stop();
    const foreign = got.filter(s => Math.abs(s.y - 120) > 1e-6).length;
    check('I5', 'other pointers cannot add to or end an active stroke',
      foreign === 0 && got.length === 52 && got[got.length - 1].phase === 'u',
      `${got.length} samples (expected 52), ${foreign} from other pointers`);

    // pointercancel discards the stroke, adds no position, and leaves input ready.
    reset();
    stop = watch();
    send('pointerdown', 41, 'pen', 50, 100);
    for (let x = 52; x <= 120; x += 2) send('pointermove', 41, 'pen', x, 100);
    app.drain();
    const midStroke = L.stroke.get(80, 100)[3];
    send('pointercancel', 41, 'pen', 500, 500, { buttons: 0 });
    app.drain();
    const afterCancel = ink() + L.stroke.get(80, 100)[3];
    strokeTo(42, 'pen', 140);
    got = stop();
    const cancelSample = got.find(s => s.phase === 'c');
    check('I6', 'pointercancel discards the stroke, adds no position, and the next stroke draws',
      midStroke > 0.5 && afterCancel === 0 && cancelSample && cancelSample.x === undefined && L.paint.get(100, 140)[3] > 0.9,
      `ink before cancel ${midStroke.toFixed(2)}, after ${afterCancel}, next stroke ink ${L.paint.get(100, 140)[3].toFixed(2)}`);

    // Losing pointer capture mid-stroke does the same; after a normal pointerup it does nothing.
    reset();
    stop = watch();
    send('pointerdown', 51, 'pen', 50, 100);
    for (let x = 52; x <= 120; x += 2) send('pointermove', 51, 'pen', x, 100);
    send('lostpointercapture', 51, 'pen', 120, 100);
    app.drain();
    const afterLoss = ink();
    strokeTo(52, 'pen', 140);
    send('lostpointercapture', 52, 'pen', 150, 140);
    got = stop();
    check('I7', 'losing pointer capture mid-stroke cancels it; input is not left stuck',
      afterLoss === 0 && got.filter(s => s.phase === 'c').length === 1 && L.paint.get(100, 140)[3] > 0.9 && app.input.activePointer === null,
      `ink after loss ${afterLoss}, cancels ${got.filter(s => s.phase === 'c').length}, next stroke ink ${L.paint.get(100, 140)[3].toFixed(2)}`);

    // Contact is decided per sample. One pointerdown/pointerup pair, with the barrel
    // button held throughout (buttons = 2):
    //   x  50.. 90  hovering, pressure 0           → no ink
    //   x  92..140  touching, pressure 0.5         → ink   (tip with only the barrel bit)
    //   x 142..180  lifted, pressure 0             → no ink
    //   x 182..230  touching again, no pointerdown → ink
    reset();
    stop = watch();
    send('pointerdown', 61, 'pen', 50, 100, { buttons: 2, pressure: 0, button: 2 });
    for (let x = 52; x <= 230; x += 2) {
      const touching = (x >= 92 && x <= 140) || (x >= 182);
      send('pointermove', 61, 'pen', x, 100, { buttons: 2, pressure: touching ? 0.5 : 0 });
    }
    send('pointerup', 61, 'pen', 230, 100, { buttons: 0, pressure: 0, button: 2 });
    got = stop();
    const inkAt = x => L.paint.get(x, 100)[3];
    const pattern = [70, 115, 160, 205].map(x => inkAt(x) > 0.5 ? 1 : 0).join('');
    check('I8', 'a stroke starts, ends and restarts with contact, not with pointerdown/pointerup (barrel held)',
      pattern === '0101' && got.filter(s => s.phase === 'd').length === 2,
      `ink at x=70,115,160,205: ${pattern} (expected 0101); ${got.filter(s => s.phase === 'd').length} stroke starts`);

    // Release endpoint: the tip touches up to x=40, then the pointer reports its release
    // at x=100 with pressure 0. Nothing may be painted beyond the last contact.
    reset();
    send('pointerdown', 71, 'pen', 10, 100, { pressure: 0.6 });
    for (let x = 12; x <= 40; x += 2) send('pointermove', 71, 'pen', x, 100, { pressure: 0.6 });
    send('pointerup', 71, 'pen', 100, 100, { buttons: 0, pressure: 0 });
    app.drain();
    const tail = Math.max(inkAt(60), inkAt(80));
    check('I9', 'a zero-pressure release does not paint a tail beyond the last contact',
      inkAt(30) > 0.9 && tail === 0, `ink at x=30 ${inkAt(30).toFixed(2)}, largest ink at x=60/80 ${tail.toFixed(2)}`);

    // Clear in the middle of a stroke: the rest of that stroke must not come back.
    reset();
    send('pointerdown', 81, 'pen', 50, 100);
    for (let x = 52; x <= 100; x += 2) send('pointermove', 81, 'pen', x, 100);
    app.clear();
    for (let x = 102; x <= 150; x += 2) send('pointermove', 81, 'pen', x, 100);
    send('pointerup', 81, 'pen', 150, 100, { buttons: 0, pressure: 0 });
    app.drain();
    check('I10', 'Clear during a stroke discards it; later moves and the release add nothing',
      ink() === 0 && L.stroke.get(75, 100)[3] === 0, `ink after release ${ink().toFixed(2)}`);

    // Hovering then leaving the canvas removes the brush preview.
    reset();
    for (let x = 200; x <= 240; x += 4) send('pointermove', 91, 'pen', x, 60, { buttons: 0, pressure: 0 });
    app.drain();
    const ovInk = () => { let a = 0; for (let i = 3; i < L.overlay.px.length; i += 4) a += L.overlay.px[i]; return a; };
    const shown = ovInk();
    send('pointerleave', 91, 'pen', 240, 60, { buttons: 0, pressure: 0 });
    app.drain();
    check('I11', 'the brush preview appears while hovering and is removed when the pen leaves',
      shown > 1 && ovInk() === 0, `preview coverage while hovering ${shown.toFixed(1)}, after leaving ${ovInk().toFixed(1)}`);

    // A mouse resting over the canvas, then a pen arrives and draws, with no pointerleave
    // for the mouse (Windows sends none when the pen takes over the cursor).
    reset();
    for (let x = 100; x <= 140; x += 4) send('pointermove', 1, 'mouse', x, 60, { buttons: 0, pressure: 0 });
    for (let x = 50; x <= 70; x += 4) send('pointermove', 101, 'pen', x, 100, { buttons: 0, pressure: 0 });
    strokeTo(101, 'pen', 100);
    app.drain();
    check('I12', 'a mouse hovering over the canvas does not block a pen that arrives after it',
      L.paint.get(100, 100)[3] > 0.9, `pen stroke ink ${L.paint.get(100, 100)[3].toFixed(2)}`);

    // Eraser end: pointerType pen with the eraser bit (buttons 32, button 5). The reference
    // draws eraser strokes red and tip strokes in the ink color.
    reset();
    strokeTo(111, 'pen', 80);
    send('pointerdown', 112, 'pen', 50, 120, { buttons: 32, button: 5 });
    for (let x = 52; x <= 150; x += 2) send('pointermove', 112, 'pen', x, 120, { buttons: 32 });
    send('pointerup', 112, 'pen', 150, 120, { buttons: 0, button: 5, pressure: 0 });
    app.drain();
    const tip = L.paint.get(100, 80), er = L.paint.get(100, 120);
    const redness = p => p[3] > 0 ? p[0] / p[3] : 0;
    check('I13', 'an eraser stroke (buttons 32) is drawn red; a tip stroke is not',
      tip[3] > 0.9 && er[3] > 0.9 && redness(er) > 0.8 && redness(tip) < 0.3,
      `tip stroke red ${redness(tip).toFixed(2)}, eraser stroke red ${redness(er).toFixed(2)}`);

    // What must disappear (Chromium's predicted events; Krita's cancelled strokes). One
    // pointermove carries four real points (coalesced, the parent repeating the last) and two
    // predicted points far off the line. The real points must reach the stroke once each, the
    // paint must be exactly as when the four arrive one by one, and the predictions may show
    // ahead on the overlay but must never reach the samples, the recording or the paint, and
    // must be gone when the stroke ends or is cancelled.
    const pe = (type, id, x, y, extra = {}) => { const c = app.display.docToClient(x, y);
      return new PointerEvent(type, { bubbles: true, pointerId: id, pointerType: 'pen', isPrimary: true, clientX: c.x, clientY: c.y, pressure: 0.5, buttons: 1, button: 0, ...extra }); };
    const near = (x0, y0) => { let a = 0; for (let y = y0 - 8; y <= y0 + 8; y++) for (let x = x0 - 8; x <= x0 + 8; x++) a += L.overlay.get(x, y)[3] + L.paint.get(x, y)[3] + L.stroke.get(x, y)[3]; return a; };
    const xs = [60, 70, 80, 90];
    const batched = (id, end) => {
      send('pointerdown', id, 'pen', 50, 100);
      canvas.dispatchEvent(pe('pointermove', id, 90, 100, { coalescedEvents: xs.map(x => pe('pointermove', id, x, 100)), predictedEvents: [pe('pointermove', id, 300, 160), pe('pointermove', id, 340, 180)] }));
      app.drain();
      const ahead = near(300, 160);
      if (end === 'up') send('pointerup', id, 'pen', 90, 100, { buttons: 0 }); else send('pointercancel', id, 'pen', 90, 100, { buttons: 0 });
      app.drain();
      return ahead;
    };
    reset(); stop = watch();
    for (const [i, x] of [50, ...xs].entries()) send(i ? 'pointermove' : 'pointerdown', 121, 'pen', x, 100);
    send('pointerup', 121, 'pen', 90, 100, { buttons: 0 });
    const oneByOne = stop().filter(s => s.x !== undefined).map(s => `${s.phase}${s.x.toFixed(2)}`).join(' ');
    const paintOneByOne = Array.from(L.paint.px);
    reset(); stop = watch();
    const shownAhead = batched(122, 'up');
    const batchedSamples = stop().filter(s => s.x !== undefined).map(s => `${s.phase}${s.x.toFixed(2)}`).join(' ');
    const samePaint = Array.from(L.paint.px).every((v, i) => v === paintOneByOne[i]);
    const leftAfterUp = near(300, 160) + near(340, 180), recorded = app.lastStroke.every(s => s.x <= 90.01);
    reset();
    const shownBeforeCancel = batched(123, 'cancel');
    const leftAfterCancel = near(300, 160) + near(340, 180) + ink();
    check('I14', 'predicted points never become paint: four coalesced points (with two predictions far off the line) give the same samples and pixels as the four sent one by one; the predictions show ahead on the overlay while drawing and are gone after lifting, and after a cancel nothing is left anywhere',
      batchedSamples === oneByOne && samePaint && recorded && shownAhead > 0 && leftAfterUp === 0 && shownBeforeCancel > 0 && leftAfterCancel === 0,
      `samples ${batchedSamples === oneByOne ? 'the same' : `differ: ${batchedSamples} vs ${oneByOne}`}; pixels the same: ${samePaint}; recording within the line: ${recorded}; prediction shown while drawing ${shownAhead.toFixed(1)}, left after lifting ${leftAfterUp}; after a cancel ${leftAfterCancel}`);
    reset();
  }

  return results;
}

function until(test, timeoutMs) {
  return new Promise(resolve => {
    const start = performance.now();
    const tick = () => test() ? resolve(true) : performance.now() - start > timeoutMs ? resolve(false) : requestAnimationFrame(tick);
    tick();
  });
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
