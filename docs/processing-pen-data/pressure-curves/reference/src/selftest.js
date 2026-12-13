// Checks for the pressure curve reference. Open index.html?selftest, or run
// run-selftest.mjs. check-faults.mjs puts known mistakes back and expects these to fail.
import { curveAt, inverseAt, normalizeAnchors, cubic, PRESETS, monotoneTangents } from './curves.js';
import { strokeDabs, fitSamples } from './stroke.js';

export async function runSelfTest(app) {
  const results = [];
  const check = (id, name, pass, detail = '') => results.push({ id, name, pass: !!pass, detail: String(detail) });
  const near = (a, b, e) => Math.abs(a - b) <= e;
  const pct = v => `${(v * 100).toFixed(1)}%`;
  const grid = n => Array.from({ length: n + 1 }, (_, i) => i / n);
  const nonDecreasing = (c, n = 400) => { let prev = -1; for (const x of grid(n)) { const y = curveAt(c, x); if (y < prev - 1e-9) return false; prev = y; } return true; };
  let seed = 9; const rnd = () => (seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296;

  // ---- the curve maths ----------------------------------------------------------------
  {
    const worst = Math.max(...grid(100).map(x => Math.abs(curveAt({ type: 'linear' }, x) - x)),
      ...grid(100).map(x => Math.abs(curveAt({ type: 'endpoints', low: 0, high: 1, bend: 0 }, x) - x)));
    check('C1', 'a straight curve gives back its input exactly', worst < 1e-12, `largest difference ${worst}`);
  }
  {
    // The Part 2 example: dead zone at 10%, full at 80%, no bend.
    const c = { type: 'endpoints', low: 0.1, high: 0.8, bend: 0 };
    const v = [0.05, 0.1, 0.45, 0.8, 0.9].map(p => curveAt(c, p));
    const soft = curveAt({ ...c, bend: 0.5 }, 0.45), firm = curveAt({ ...c, bend: -0.5 }, 0.45);
    const same = curveAt({ ...c, low: 0.5, high: 0.5 }, 0.5) === 0 && curveAt({ ...c, low: 0.5, high: 0.5 }, 0.51) === 1;
    check('C2', 'endpoints: 0 in the dead zone, half way at the middle, 1 from "full at"; bend up and down; equal ends still defined',
      v[0] === 0 && v[1] === 0 && near(v[2], 0.5, 1e-12) && v[3] === 1 && v[4] === 1 && soft > 0.5 && firm < 0.5 && nonDecreasing({ ...c, bend: 0.7 }) && same,
      `5% ${pct(v[0])}, 45% ${pct(v[2])}, 80% ${pct(v[3])}; bend +0.5 at 45%: ${pct(soft)}, −0.5: ${pct(firm)}`);
  }
  {
    const c = { type: 'range', inLow: 0.2, inHigh: 0.7, outLow: 0.1, outHigh: 0.9, bend: 0, below: 'clamp', soften: 0 };
    const clampBelow = curveAt(c, 0.1), cutBelow = curveAt({ ...c, below: 'cut' }, 0.1), cutAt = curveAt({ ...c, below: 'cut' }, 0.2);
    const top = curveAt(c, 0.95), mid = curveAt(c, 0.45);
    // Softened corners: still reaches both end values, and the slope changes smoothly at
    // the low corner (no sudden jump in how fast output rises).
    const s = { ...c, soften: 0.2 };
    const slope = x => (curveAt(s, x + 1e-4) - curveAt(s, x - 1e-4)) / 2e-4;
    const edge = 0.2 + 0.2 * 0.5;                      // where the softened part meets the curve
    const kink = Math.abs(slope(edge - 1e-3) - slope(edge + 1e-3));
    const hardKink = Math.abs(((curveAt(c, 0.2 + 1e-3) - curveAt(c, 0.2)) / 1e-3) - 0);
    check('C3', 'range: output range respected; below the range gives the bottom value or no ink; softened corners have no sudden slope change',
      near(clampBelow, 0.1, 1e-12) && cutBelow === 0 && near(cutAt, 0.1, 1e-12) && near(top, 0.9, 1e-12) && near(mid, 0.5, 1e-12) &&
      near(curveAt(s, 0.2), 0.1, 1e-9) && near(curveAt(s, 0.7), 0.9, 1e-9) && kink < 0.05 && hardKink > 1 && nonDecreasing(s),
      `below 20%: clamp ${pct(clampBelow)}, cut ${pct(cutBelow)}; middle ${pct(mid)}; slope jump where softening ends ${kink.toFixed(3)} (unsoftened corner: ${hardKink.toFixed(2)})`);
  }
  {
    const c = { type: 'sigmoid', inLow: 0.1, inHigh: 0.9, outLow: 0, outHigh: 1, steepness: 8 };
    const ends = [curveAt(c, 0.1), curveAt(c, 0.9)], mid = curveAt(c, 0.5);
    const sym = Math.abs(curveAt(c, 0.3) + curveAt(c, 0.7) - 1);
    const flat = Math.max(...grid(50).map(x => Math.abs(curveAt({ ...c, steepness: 0, inLow: 0, inHigh: 1 }, x) - x)));
    check('C4', 'sigmoid: passes through both ends, symmetric about the middle, a straight line at steepness 0',
      near(ends[0], 0, 1e-12) && near(ends[1], 1, 1e-12) && near(mid, 0.5, 1e-12) && sym < 1e-12 && flat < 1e-12 && nonDecreasing(c),
      `ends ${ends.map(pct)}, middle ${pct(mid)}, steepness 0 off a straight line by ${flat}`);
  }
  {
    const pts = [{ x: 0.1, y: 0 }, { x: 0.4, y: 0.6 }, { x: 0.5, y: 0.6 }, { x: 0.9, y: 1 }];
    const lin = { type: 'points', points: pts, smooth: false }, sm = { type: 'points', points: pts, smooth: true };
    const atNodes = pts.every(p => near(curveAt(lin, p.x), p.y, 1e-12) && near(curveAt(sm, p.x), p.y, 1e-12));
    const halfway = curveAt(lin, 0.25);
    const before = curveAt(lin, 0.05), after = curveAt(lin, 0.95);
    // Between two points at the same height, a smooth curve that overshoots would rise
    // above 0.6. The monotone cubic must not.
    const flatMax = Math.max(...grid(100).map(t => curveAt(sm, 0.4 + 0.1 * t)));
    check('C5', 'points: exact at every point, straight between, flat beyond the ends; the smooth version never overshoots',
      atNodes && near(halfway, 0.3, 1e-12) && before === 0 && after === 1 && near(flatMax, 0.6, 1e-12) && nonDecreasing(sm),
      `25% → ${pct(halfway)}; highest point between the two 60% points ${pct(flatMax)}`);
  }
  {
    // The Linear preset gives back its input; the value found for an input lies on the
    // drawn curve; any handles kept inside their segment give one output per input; with
    // "never decrease", random curves never go down.
    const linErr = Math.max(...grid(100).map(x => Math.abs(curveAt(PRESETS.Linear, x) - x)));
    const s = PRESETS['S-curve'], A = normalizeAnchors(s.anchors);
    let onCurve = 0;
    for (const t of grid(20)) {
      const x = cubic([A[0].x, A[0].outX, A[1].inX, A[1].x], t), y = cubic([A[0].y, A[0].outY, A[1].inY, A[1].y], t);
      onCurve = Math.max(onCurve, Math.abs(curveAt(s, x) - y));
    }
    let xBackwards = 0, yDown = 0;
    for (let k = 0; k < 300; k++) {
      const n = 2 + Math.floor(rnd() * 3);
      const raw = Array.from({ length: n }, (_, i) => ({ x: i === 0 ? 0 : i === n - 1 ? 1 : rnd(), y: rnd(), inX: rnd(), inY: rnd(), outX: rnd(), outY: rnd() }));
      const free = normalizeAnchors(raw, { monotonic: false }), mono = normalizeAnchors(raw, { monotonic: true });
      for (let i = 0; i + 1 < free.length; i++) {
        const seg = [free[i].x, free[i].outX, free[i + 1].inX, free[i + 1].x];
        let prev = -1;
        for (const t of grid(200)) { const x = cubic(seg, t); if (x < prev - 1e-12) xBackwards++; prev = x; }
      }
      if (!nonDecreasing({ type: 'bezier', anchors: mono }, 200)) yDown++;
    }
    check('C6', 'bezier: Linear preset is straight; outputs lie on the drawn curve; handles kept in their segment never make x go back; "never decrease" holds for 300 random curves',
      linErr < 1e-6 && onCurve < 1e-6 && xBackwards === 0 && yDown === 0,
      `Linear off by ${linErr.toExponential(1)}; off the drawn S-curve by ${onCurve.toExponential(1)}; x went back ${xBackwards} times; ${yDown} random curves went down`);
  }
  {
    const curves = [{ type: 'endpoints', low: 0.1, high: 0.8, bend: 0.4 }, { type: 'sigmoid', inLow: 0, inHigh: 1, outLow: 0, outHigh: 1, steepness: 5 }, PRESETS.Soft];
    let worst = 0;
    for (const c of curves) for (const x of grid(40)) {
      const y = curveAt(c, x);
      if (y <= curveAt(c, 0) + 1e-6 || y >= curveAt(c, 1) - 1e-6) continue;     // the flat parts have no single input
      worst = Math.max(worst, Math.abs(curveAt(c, inverseAt(c, y)) - y));
    }
    check('C7', 'the inverse finds an input that gives each output', worst < 1e-9, `worst output error ${worst.toExponential(1)}`);
  }
  {
    // Smoothing before or after the curve. A light pen wobbling around a 15% dead zone:
    // smoothed first, the pressure settles near 15% and the output stays near 0; curved
    // first, every wobble above the dead zone gets through, and smoothing those leaves a
    // faint line that should not be there.
    const c = { type: 'endpoints', low: 0.15, high: 1, bend: 0 };
    const raw = Array.from({ length: 200 }, (_, i) => (i % 2 ? 0.20 : 0.08));
    const ema = k => { let v = null; return x => (v = v === null ? x : v + (x - v) * (1 - k)); };
    const a = ema(0.8), b = ema(0.8);
    const smoothThenCurve = raw.map(p => curveAt(c, a(p))), curveThenSmooth = raw.map(p => b(curveAt(c, p)));
    const tail = arr => arr.slice(50).reduce((m, v) => Math.max(m, v), 0);
    check('C8', 'smoothing before the curve differs from after: a wobble around the dead zone gives no ink only when smoothed first',
      tail(smoothThenCurve) === 0 && tail(curveThenSmooth) > 0.01, `largest output after settling: smooth then curve ${pct(tail(smoothThenCurve))}, curve then smooth ${pct(tail(curveThenSmooth))}`);
  }

  // ---- strokes drawn with a curve -----------------------------------------------------
  {
    // A stroke that dips into the dead zone and out again: no dab while inside, so a gap.
    const samples = Array.from({ length: 101 }, (_, i) => ({ x: i * 3, y: 0, pressure: i > 40 && i < 60 ? 0.05 : 0.6 }));
    const c = { type: 'endpoints', low: 0.1, high: 1, bend: 0 };
    const dabs = strokeDabs(samples, c, { maxWidth: 20 });
    const inGap = dabs.filter(d => d.x > 130 && d.x < 170 && d.diameter > 0).length;
    const widthsOk = dabs.every(d => near(d.diameter, 20 * curveAt(c, d.input), 1e-9));
    check('C9', 'stroke width is the curve times the full width, and the dead zone leaves a gap, not a thin line', widthsOk && inGap === 0 && dabs.some(d => d.x > 175 && d.diameter > 0),
      `${dabs.length} dabs; dabs with ink inside the dead-zone stretch: ${inGap}`);
  }
  {
    // The recorded stroke never gets above 76% pressure. With a straight curve it never
    // reaches full width; with "full at" moved to 76%, its heaviest part does.
    const s = app.stroke.samples, maxP = Math.max(...s.map(v => v.pressure));
    const fit = fitSamples(s, 800, 500, 20);
    const before = strokeDabs(fit, { type: 'linear' }, { maxWidth: 20 }), after = strokeDabs(fit, { type: 'endpoints', low: 0, high: maxP, bend: 0 }, { maxWidth: 20 });
    const maxB = Math.max(...before.map(d => d.diameter)), maxA = Math.max(...after.map(d => d.diameter));
    check('C10', 'before and after on a real recorded stroke: moving "full at" to the stroke\'s heaviest pressure brings it to full width',
      near(maxB, 20 * maxP, 0.05) && near(maxA, 20, 1e-6) && before.length === after.length,
      `heaviest pressure ${pct(maxP)}; widest dab ${maxB.toFixed(1)} px before, ${maxA.toFixed(1)} px after (full is 20)`);
  }

  // ---- the editor -----------------------------------------------------------------------
  const ed = app.editor, cv = ed.canvas;
  const fire = (type, x, y, extra = {}) => {
    const c = ed.toClient(x, y);
    cv.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 31, pointerType: 'pen', isPrimary: true, clientX: c.x, clientY: c.y, pressure: 0.5, buttons: type === 'pointerup' ? 0 : 1, button: 0, ...extra }));
  };
  const dragNode = (from, to) => { fire('pointerdown', ...from); fire('pointermove', (from[0] + to[0]) / 2, (from[1] + to[1]) / 2); fire('pointermove', ...to); fire('pointerup', ...to); };
  const use = curve => { ed.setCurve(curve); app.curve = ed.curve; };
  {
    const r = cv.getBoundingClientRect();
    check('E1', 'the plot is square within one device pixel', Math.abs(r.width - r.height) * devicePixelRatio <= 1, `${r.width.toFixed(2)} x ${r.height.toFixed(2)} CSS px at ×${devicePixelRatio}`);
  }
  {
    use({ type: 'endpoints', low: 0, high: 1, bend: 0 });
    dragNode([1, 1], [0.8, 0.6]);            // the top node, dragged left and down: only left counts
    dragNode([0, 0], [0.1, 0.3]);            // the bottom node
    const after = { ...app.curve };
    dragNode([0.1, 0], [0.95, 0]);           // dragged past the top node: stops 1% short
    const crossed = app.curve.low;
    check('E2', 'endpoints: the nodes slide left and right only, and never cross', near(after.high, 0.8, 0.02) && near(after.low, 0.1, 0.02) && near(crossed, after.high - 0.01, 1e-9),
      `top node at ${pct(after.high)}, bottom at ${pct(after.low)}; bottom dragged past the top stopped at ${pct(crossed)}`);
  }
  {
    use({ type: 'points', points: [{ x: 0, y: 0 }, { x: 1, y: 1 }], smooth: false });
    ed.monotonic = true;
    fire('pointerdown', 0.5, 0.5); fire('pointermove', 0.5, 0.8); fire('pointerup', 0.5, 0.8);   // click on the plot: adds a point, then drags it
    const added = app.curve.points.length, raised = curveAt(app.curve, 0.5);
    dragNode([0.5, 0.8], [1.0, 0.8]);                                                             // can't pass its neighbour at 100%
    const x = app.curve.points[1].x;
    const p = ed.toClient(x, 0.8), r = cv.getBoundingClientRect();
    // Drag it well below the plot and let go there.
    fire('pointerdown', x, 0.8); cv.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerId: 31, pointerType: 'pen', clientX: p.x, clientY: r.bottom + 80, buttons: 1, pressure: 0.5 }));
    cv.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 31, pointerType: 'pen', clientX: p.x, clientY: r.bottom + 80, buttons: 0 }));
    const removed = app.curve.points.length;
    const keptTwo = ed.removeNode(0) === false && app.curve.points.length === 2;
    check('E3', 'points: a click on the plot adds a point; a point cannot pass its neighbour; dragging a point off the plot removes it; two always stay',
      added === 3 && near(raised, 0.8, 0.02) && near(x, 0.99, 1e-9) && removed === 2 && keptTwo,
      `points after click ${added}, curve at 50% then ${pct(raised)}; dragged right stopped at ${pct(x)}; after dragging off ${removed}`);
  }
  {
    use(PRESETS.Linear);
    ed.mirror = true; ed.monotonic = true;
    const a0 = app.curve.anchors[0];
    dragNode([a0.outX, a0.outY], [0.1, 0.6]);                     // pull the first handle up: softer curve
    const soft = curveAt(app.curve, 0.3);
    // Three anchors: drag the middle one's out-handle down and right. Mirrored, its
    // in-handle goes up and left, above the middle anchor, which would make the curve
    // rise and then fall back. "Never decrease" must keep it from going down.
    use({ type: 'bezier', anchors: [
      { x: 0, y: 0, inX: 0, inY: 0, outX: 0.15, outY: 0.15 },
      { x: 0.5, y: 0.5, inX: 0.35, inY: 0.35, outX: 0.65, outY: 0.65 },
      { x: 1, y: 1, inX: 0.85, inY: 0.85, outX: 1, outY: 1 }] });
    const m = app.curve.anchors[1];
    dragNode([m.outX, m.outY], [0.9, 0.02]);
    const ok = nonDecreasing(app.curve);
    check('E4', 'bezier: dragging a handle reshapes the curve, and "never decrease" keeps it from going down',
      soft > 0.4 && ok, `output at 30% after pulling the handle up: ${pct(soft)}; never decreases: ${ok}`);
  }
  {
    use({ type: 'endpoints', low: 0, high: 1, bend: 0 });
    fire('pointerdown', 1, 1); fire('pointerup', 1, 1);           // select the top node
    cv.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    cv.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', shiftKey: true, bubbles: true }));
    check('E5', 'arrow keys move the selected node: 1% a press, 10% with Shift', near(app.curve.high, 0.89, 1e-9), `top node at ${pct(app.curve.high)} (want 89%)`);
  }
  {
    // Editing the curve must not draw on the pen pad.
    const before = app.padInk;
    use({ type: 'endpoints', low: 0, high: 1, bend: 0 });
    dragNode([0, 0], [0.3, 0]); dragNode([1, 1], [0.6, 1]);
    check('E6', 'dragging nodes draws nothing anywhere else', app.padInk === before, `pad dabs before ${before}, after ${app.padInk}`);
  }
  {
    use(PRESETS['S-curve']);
    const s = curveAt(app.curve, 0.25);
    document.getElementById('type').value = 'endpoints';
    document.getElementById('type').dispatchEvent(new Event('change'));
    dragNode([1, 1], [0.6, 1]);
    document.getElementById('reset').click();
    const straight = curveAt(app.curve, 0.25);
    check('E7', 'a preset gives its shape; Reset gives a straight line again', s < 0.2 && near(straight, 0.25, 1e-12), `S-curve at 25%: ${pct(s)}; after Reset: ${pct(straight)}`);
  }
  app.refresh();
  return results;
}

export { monotoneTangents };
