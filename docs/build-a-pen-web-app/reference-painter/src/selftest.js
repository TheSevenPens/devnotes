// The painter's self-test. Open index.html?selftest&doc=1200x900, or run
// run-selftest.mjs. Each check names the mistake it catches; check-faults.mjs puts
// each mistake back and expects its check to fail.
import { View, tiltToAzimuthAltitude } from './view.js';
import { PainterApp } from './app.js';
const PainterAppSteps = PainterApp.ZOOM_STEPS;
import { PaintDocument, TILE } from './document.js';
import { BrushEngine, BRUSHES, stampPencil, stampRound } from './brushes.js';
import { applyCurve, SamplePipeline, spreadBursts } from './pressure.js';
import { CurveFeeder, StrokeCurve } from './curve.js';

export async function runSelfTest(app) {
  const results = [];
  const check = (id, name, pass, detail = '') => results.push({ id, name, pass: !!pass, detail: String(detail) });
  const near = (a, b, eps) => Math.abs(a - b) <= eps;
  await app.ready;
  // Most checks below test other things, so they turn smoothing off on every brush; the
  // brushes' own smoothing is put back at the end.
  const savedSmoothing = Object.fromEntries(Object.entries(app.brushSettings).map(([k, b]) => [k, [b.smoothing, b.pressureSmoothing]]));
  const OFF = { mode: 'none', amount: 0 };
  const noSmoothing = () => { for (const b of Object.values(app.brushSettings)) Object.assign(b, { smoothing: OFF, pressureSmoothing: OFF }); };
  noSmoothing();

  // ---- View: mapping ----------------------------------------------------------------
  const views = [
    { zoom: 1, angle: 0, flipped: false, panX: 10, panY: 20 },
    { zoom: 3, angle: Math.PI / 2, flipped: false, panX: 400, panY: -50 },
    { zoom: 0.37, angle: 0.5, flipped: true, panX: 123.4, panY: 56.7 },
    { zoom: 2, angle: -2.1, flipped: true, panX: -80, panY: 300 },
  ];
  {
    let worst = 0;
    for (const v of views) {
      const view = Object.assign(new View(), v);
      for (const [x, y] of [[0, 0], [123.25, 77.5], [-40, 900], [1999.9, 3.3]]) {
        const s = view.docToScreen(x, y), d = view.screenToDoc(s.x, s.y);
        worst = Math.max(worst, Math.hypot(d.x - x, d.y - y));
      }
    }
    check('V1', 'screen to document is the exact inverse of document to screen, at any zoom, angle and flip', worst < 1e-9, `worst ${worst.toExponential(2)} px`);
  }
  {
    // Zooming and rotating about a point keep the document point under it in place.
    const view = Object.assign(new View(), views[2]);
    const sx = 321.7, sy = 210.2, before = view.screenToDoc(sx, sy);
    view.setAbout(sx, sy, { zoom: 2.6, angle: 1.1 });
    view.setAbout(sx, sy, { flipped: false });
    const after = view.docToScreen(before.x, before.y);
    check('V2', 'zoom, rotate and flip about the cursor keep the point under it fixed', near(after.x, sx, 1e-6) && near(after.y, sy, 1e-6),
      `moved ${Math.hypot(after.x - sx, after.y - sy).toExponential(2)} px`);
  }

  // ---- View: what appears on screen -------------------------------------------------
  const saved = { ...app.view };
  const doc = app.doc, W = app.viewCanvas.width, H = app.viewCanvas.height;
  const layer = doc.layers[0];
  const setPx = (x, y, r, g, b) => { const j = (y * doc.width + x) * 4; layer.px.set([r, g, b, 255], j); };
  const viewPx = (x, y) => Array.from(app.viewCtx.getImageData(Math.floor(x), Math.floor(y), 1, 1).data.slice(0, 3));
  const show = v => { Object.assign(app.view, v); app.viewDirty = true; app.doc.markAllDirty(); app.present(); };
  {
    // Marker pixels in the document must appear where docToScreen says, in every view.
    layer.px.fill(0);
    const mark = [[100, 60, [255, 0, 0]], [140, 60, [0, 180, 0]], [100, 110, [0, 0, 255]]];
    for (const [x, y, c] of mark) for (let dy = 0; dy < 3; dy++) for (let dx = 0; dx < 3; dx++) setPx(x + dx, y + dy, ...c);
    const fails = [];
    for (const v of [{ zoom: 4, angle: 0, flipped: false }, { zoom: 4, angle: Math.PI / 2, flipped: false },
                     { zoom: 3, angle: 0, flipped: true }, { zoom: 5, angle: 0.6, flipped: true }]) {
      Object.assign(app.view, v);
      app.view.panX = 0; app.view.panY = 0;
      const c = app.view.docToScreen(120, 85);              // centre the marks in the view
      app.view.panBy(W / 2 - c.x, H / 2 - c.y);
      show({});
      for (const [x, y, col] of mark) {
        const s = app.view.docToScreen(x + 1.5, y + 1.5), got = viewPx(s.x, s.y);
        if (got.some((g, i) => Math.abs(g - col[i]) > 8)) fails.push(`${JSON.stringify(v)} (${x},${y}) got ${got}`);
      }
    }
    check('V3', 'document pixels appear on screen where the mapping says, zoomed, rotated and flipped', fails.length === 0, fails.join('; ') || '12 marks found');
  }
  {
    // 100%: every document pixel lands on exactly one device pixel, unchanged.
    layer.px.fill(0);
    let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296;
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) setPx(200 + x, 150 + y, rnd() * 255 | 0, rnd() * 255 | 0, rnd() * 255 | 0);
    const fails = [];
    for (const angle of [0, Math.PI / 2]) {
      Object.assign(app.view, { zoom: 0.5, angle, flipped: false, panX: 0, panY: 0 });
      // Zoom to 100% about a fractional point, the way a mouse wheel would.
      app.view.setAbout(W * 0.4137, H * 0.3711, { zoom: 1 });
      const c = app.view.docToScreen(232, 182);
      app.view.panBy(Math.round(W / 2 - c.x), Math.round(H / 2 - c.y));
      show({});
      let bad = 0, worst = 0;
      for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
        const s = app.view.docToScreen(200 + x + 0.5, 150 + y + 0.5), got = viewPx(s.x, s.y);
        const j = ((150 + y) * doc.width + 200 + x) * 4, want = Array.from(layer.px.slice(j, j + 3));
        const e = Math.max(...got.map((g, i) => Math.abs(g - want[i])));
        if (e > 0) bad++; worst = Math.max(worst, e);
      }
      if (bad) fails.push(`${angle ? '90°' : '0°'}: ${bad}/4096 pixels differ (worst ${worst}), pan ${app.view.panX}, ${app.view.panY}`);
    }
    check('V4', 'at 100% (and 100% turned 90°) each document pixel is one device pixel, unchanged', fails.length === 0, fails.join('; ') || '4096 pixels exact at 0° and 90°');
  }
  {
    // Zoomed in: nearest neighbour, so each document pixel is a solid 4 x 4 square.
    // Zoomed out: smoothing, so a fine checkerboard turns grey instead of aliasing.
    layer.px.fill(0);
    for (let y = 0; y < 40; y++) for (let x = 0; x < 40; x++) { const v = (x + y) % 2 ? 255 : 0; setPx(300 + x, 300 + y, v, v, v); }
    Object.assign(app.view, { zoom: 4, angle: 0, flipped: false, panX: 0, panY: 0 });
    let c = app.view.docToScreen(310, 310); app.view.panBy(Math.round(W / 2 - c.x), Math.round(H / 2 - c.y));
    show({});
    const s0 = app.view.docToScreen(310, 310);
    const block = app.viewCtx.getImageData(Math.round(s0.x), Math.round(s0.y), 16, 16).data;
    let mixed = 0;
    for (let i = 0; i < block.length; i += 4) if (block[i] !== 0 && block[i] !== 255) mixed++;
    Object.assign(app.view, { zoom: 0.25, angle: 0, flipped: false, panX: 0, panY: 0 });
    c = app.view.docToScreen(320, 320); app.view.panBy(Math.round(W / 2 - c.x), Math.round(H / 2 - c.y));
    show({});
    const s1 = app.view.docToScreen(320, 320);
    const small = app.viewCtx.getImageData(Math.round(s1.x) - 2, Math.round(s1.y) - 2, 4, 4).data;
    let grey = 0;
    for (let i = 0; i < small.length; i += 4) if (small[i] > 60 && small[i] < 195) grey++;
    check('V5', 'zoomed in shows crisp pixel squares; zoomed out smooths fine detail', mixed === 0 && grey === 16,
      `400%: ${mixed}/256 blended pixels; 25%: ${grey}/16 grey (mid-tone) pixels`);
  }
  {
    // Tilt direction follows the view. Pen pointing right on screen:
    const v = new View();
    v.angle = Math.PI / 2;                            // view turned 90° clockwise
    const a = v.screenAngleToDoc(0);                   // ...so screen-right is document-up
    v.angle = 0; v.flipped = true;
    const b = v.screenAngleToDoc(0);                   // mirrored: screen-right is document-left
    v.angle = Math.PI / 2;
    const c = v.screenAngleToDoc(0);                   // turned and mirrored: document-up again? no: mirror of up is up
    check('V6', 'tilt direction is turned into document space (rotation and flip)',
      near(a, -Math.PI / 2, 1e-9) && near(Math.abs(b), Math.PI, 1e-9) && near(c, -Math.PI / 2, 1e-9),
      `rot 90°: ${(a * 180 / Math.PI).toFixed(1)}°, flipped: ${(b * 180 / Math.PI).toFixed(1)}°, both: ${(c * 180 / Math.PI).toFixed(1)}°`);
  }

  // ---- View management ------------------------------------------------------------------
  {
    // Zoom steps from Fit: stepping in passes through exactly 100%, and back out returns
    // to a step (not to Fit's odd zoom).
    app.fit();
    const start = app.view.zoom, seen = [];
    for (let k = 0; k < 12 && app.view.zoom < 4; k++) { app.zoomStep(+1); seen.push(app.view.zoom); }
    const hit100 = seen.includes(1) || start === 1;
    app.zoomStep(-1); const back = app.view.zoom;
    check('V10', 'zoom steps go through exactly 100%, and only land on round steps', hit100 && seen.every(z => PainterAppSteps.includes(z)) && PainterAppSteps.includes(back),
      `from Fit (${(start * 100).toFixed(0)}%) stepping in: ${seen.map(z => (z * 100).toFixed(z < 0.1 ? 1 : 0) + '%').join(', ')}; one step out: ${(back * 100).toFixed(0)}%`);
  }
  {
    app.fit();
    app.rotateBy(15); app.rotateBy(15); app.rotateBy(-15); app.rotateBy(15);
    const at30 = app.view.angle * 180 / Math.PI;
    for (let k = 0; k < 24; k++) app.rotateBy(15);
    const wrapped = app.view.angle * 180 / Math.PI;
    app.rotateTo(0);
    check('V11', 'rotation in 15° steps lands on whole steps, stays between −180° and 180°, and reset returns to 0°', near(at30, 30, 1e-9) && near(wrapped, 30, 1e-9) && app.view.angle === 0,
      `after +15 +15 −15 +15: ${at30}°; after 24 more steps: ${wrapped}°; after reset: ${app.view.angle}`);
  }
  {
    // Mirrored top to bottom: the mapping still inverts exactly, a mark lands where the
    // mapping says, and a pen leaning up on screen leans down in the document.
    const view = Object.assign(new View(), { zoom: 2.2, angle: 0.4, flipped: true, flippedV: true, panX: 37.5, panY: 81.25 });
    const s = view.docToScreen(321.5, 123.25), d = view.screenToDoc(s.x, s.y);
    const inv = Math.hypot(d.x - 321.5, d.y - 123.25);
    const v = new View(); v.flippedV = true;
    const up = v.screenAngleToDoc(-Math.PI / 2), right = v.screenAngleToDoc(0);
    layer.px.fill(0);
    for (let dy = 0; dy < 3; dy++) for (let dx = 0; dx < 3; dx++) setPx(400 + dx, 300 + dy, 255, 0, 0);
    Object.assign(app.view, { zoom: 4, angle: 0, flipped: false, flippedV: true, panX: 0, panY: 0 });
    const c0 = app.view.docToScreen(401.5, 301.5); app.view.panBy(Math.round(W / 2 - c0.x), Math.round(H / 2 - c0.y)); show({});
    const sp = app.view.docToScreen(401.5, 301.5), got = viewPx(sp.x, sp.y);
    // Really mirrored: a point lower in the document is higher on screen.
    const upsideDown = app.view.docToScreen(401.5, 321.5).y < sp.y;
    app.view.flippedV = false;
    check('V12', 'mirrored top to bottom: exact inverse, marks land where mapped, tilt mirrored', inv < 1e-9 && near(up, Math.PI / 2, 1e-9) && near(right, 0, 1e-9) && got[0] > 240 && got[1] < 16 && upsideDown,
      `round trip ${inv.toExponential(1)} px; screen-up tilt becomes ${(up * 180 / Math.PI).toFixed(0)}° in the document; mark color ${got}; lower in the document is higher on screen: ${upsideDown}`);
  }
  {
    // Hiding the panels widens the view. The document point at the centre must stay at
    // the centre.
    Object.assign(app.view, { zoom: 0.7, angle: 0.3, flipped: false, flippedV: false }); app.view.panX = 100; app.view.panY = 50; show({});
    const before = app.view.screenToDoc(app.viewCanvas.width / 2, app.viewCanvas.height / 2), w0 = app.viewCanvas.width;
    document.body.classList.add('canvasOnly');
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 50))));
    const after = app.view.screenToDoc(app.viewCanvas.width / 2, app.viewCanvas.height / 2), w1 = app.viewCanvas.width;
    document.body.classList.remove('canvasOnly');
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 50))));
    const moved = Math.hypot(after.x - before.x, after.y - before.y) * app.view.zoom;
    check('V13', 'hiding the panels keeps the picture\'s centre where it was', w1 > w0 && moved <= 1, `view ${w0} → ${w1} device px wide; centre moved ${moved.toFixed(2)} device px`);
  }

  // ---- End to end: pen events through the view into the document ---------------------
  const client = (x, y) => { const s = app.view.docToScreen(x, y); return app.display.docToClient(s.x, s.y); };
  const fire = (type, x, y, o = {}) => {
    const c = client(x, y);
    app.viewCanvas.dispatchEvent(new PointerEvent(type, { pointerId: 9, pointerType: 'pen', isPrimary: true, bubbles: true,
      clientX: c.x, clientY: c.y, pressure: o.pressure ?? 0.6, buttons: o.buttons ?? 1, button: o.button ?? 0, tiltX: o.tiltX ?? 0, tiltY: o.tiltY ?? 0 }));
  };
  const strokeDoc = (pts, o = {}) => {
    fire('pointerdown', pts[0][0], pts[0][1], o);
    for (const [x, y] of pts.slice(1)) fire('pointermove', x, y, o);
    const [lx, ly] = pts[pts.length - 1];
    fire('pointerup', lx, ly, { ...o, pressure: 0, buttons: 0 });
    app.frame(performance.now());
  };
  const alphaAt = (L, x, y) => L.px[(Math.floor(y) * doc.width + Math.floor(x)) * 4 + 3];
  const line = (x0, y0, x1, y1, n = 20) => Array.from({ length: n + 1 }, (_, i) => [x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n]);
  {
    layer.px.fill(0); doc.markAllDirty();
    app.selectBrush('round'); app.setBrush({ size: 6, opacity: 1, taper: 0, minWidth: 1 });
    show({ zoom: 2.5, angle: 0.7, flipped: true, panX: 0, panY: 0 });
    const c = app.view.docToScreen(500, 400); app.view.panBy(W / 2 - c.x, H / 2 - c.y); show({});
    strokeDoc(line(480, 400, 520, 400));
    const on = [480, 500, 520].map(x => alphaAt(layer, x, 400)), off = alphaAt(layer, 500, 410);
    check('V7', 'a pen stroke in a zoomed, rotated, flipped view lands at the right document pixels',
      on.every(a => a > 200) && off === 0, `on the line: ${on}; 10 px off: ${off}`);
  }
  {
    // Tilt through the whole app: the view turned 90°, the pen leaning right on screen.
    // On screen the pencil mark is long left-to-right, so in the document it is long
    // top-to-bottom.
    layer.px.fill(0); doc.markAllDirty();
    app.selectBrush('pencil'); app.setBrush({ size: 8, opacity: 1, grain: 0, taper: 0 });
    show({ zoom: 1, angle: Math.PI / 2, flipped: false, panX: 0, panY: 0 });
    const c = app.view.docToScreen(600, 300); app.view.panBy(Math.round(W / 2 - c.x), Math.round(H / 2 - c.y)); show({});
    strokeDoc([[600, 300], [600, 300]], { tiltX: 60, tiltY: 0, pressure: 1 });
    const m = moments(layer, doc.width, 570, 270, 630, 330);
    check('V8', 'pen tilt is turned with the view before the brush uses it', m.yy > 2 * m.xx,
      `spread across ${m.xx.toFixed(1)}, along ${m.yy.toFixed(1)} (document x, y)`);
    app.selectBrush('round');
  }
  {
    // Eyedropper: Alt held when the pen touches picks the color under it.
    layer.px.fill(0); for (let y = 0; y < 10; y++) for (let x = 0; x < 10; x++) setPx(700 + x, 500 + y, 30, 140, 220);
    doc.markAllDirty(); show({ zoom: 1, angle: 0, flipped: false });
    const before = app.color;
    app.keys.add('Alt');
    strokeDoc([[705, 505]]);
    app.keys.delete('Alt');
    const got = app.color.map(v => Math.round(v * 255));
    const alpha = alphaAt(layer, 690, 505);
    check('T3', 'Alt + touch picks the color from the composite and paints nothing', got.join() === '30,140,220' && alpha === 0, `picked ${got}`);
    app.color = before;
  }

  {
    // PS3: the app itself draws through the curve. A 17-point circle stroked with pen
    // events: halfway between samples, the ink's centre must be near the circle, not on
    // the chord 1.92 px inside it.
    layer.px.fill(0); doc.markAllDirty();
    app.selectBrush('round'); app.setBrush({ size: 3, opacity: 1, taper: 0, minWidth: 1 });
    show({ zoom: 1, angle: 0, flipped: false, panX: 0, panY: 0 });
    const C = 300, R = 100;
    strokeDoc(Array.from({ length: 17 }, (_, i) => [C + R * Math.cos(i * Math.PI / 8), C + R * Math.sin(i * Math.PI / 8)]), { pressure: 1 });
    let worst = 0;
    for (let i = 0; i < 8; i++) {
      const a = (i + 0.5) * Math.PI / 8;
      let sum = 0, w = 0;
      for (let r = 94; r <= 106; r += 0.05) { const v = alphaAt(layer, C + r * Math.cos(a), C + r * Math.sin(a)); sum += v * r; w += v; }
      worst = Math.max(worst, w > 0 ? Math.abs(sum / w - R) : Infinity);
    }
    check('PS3', 'the app draws through the curve: halfway between the samples of a 16-chord circle, the ink is within 1.25 px of the circle (a chord is 1.92 px inside)',
      worst < 1.25, `furthest ink centre from the circle between samples: ${worst.toFixed(2)} px`);
  }
  // ---- Layers, eraser, undo ---------------------------------------------------------
  const smallDoc = () => { const d = new PaintDocument(256, 256); d.addLayer('Top', { record: false }); return d; };
  const composeAt = (d, x, y) => { const o = { data: new Uint8ClampedArray(4), width: 1 }; d.compose({ x0: x, y0: y, x1: x + 1, y1: y + 1 }, o); return Array.from(o.data.slice(0, 3)); };
  const fill = (L, d, x0, y0, x1, y1, rgba) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) L.px.set(rgba, (y * d.width + x) * 4); };
  {
    const d = smallDoc();
    fill(d.layers[1], d, 0, 0, 50, 50, [255, 0, 0, 255]);
    d.layers[1].opacity = 0.5;
    const c = composeAt(d, 10, 10);
    check('L1', 'layer opacity: 100% red at 50% over white paper gives (255, 128, 128)', near(c[0], 255, 1) && near(c[1], 128, 1) && near(c[2], 128, 1), `${c}`);
  }
  {
    const d = smallDoc();
    fill(d.layers[0], d, 0, 0, 100, 100, [0, 0, 255, 255]);     // bottom: blue
    fill(d.layers[1], d, 0, 0, 100, 100, [255, 0, 0, 255]);     // top: red, active
    const e = new BrushEngine(d, { ...BRUSHES.round, size: 20, minWidth: 1 });
    e.begin({ x: 50, y: 50, pressure: 1 }, { color: [1, 1, 1], erase: true });
    const live = composeAt(d, 50, 50);
    e.end();
    const after = composeAt(d, 50, 50), top = d.layers[1].px[(50 * 256 + 50) * 4 + 3];
    check('L2', 'the eraser removes paint, showing the layer below (not the paper color)',
      after.join() === '0,0,255' && live.join() === '0,0,255' && top === 0, `while erasing ${live}, after ${after}, top alpha ${top}`);
  }
  {
    // The paper: hidden, transparent areas show the checkerboard; the eyedropper still sees paper.
    const d = smallDoc();
    fill(d.layers[1], d, 0, 0, 8, 8, [255, 0, 0, 255]);         // one opaque red square
    d.paper = [255, 0, 255];                                      // a loud paper, as for finding missed pixels
    const shown = composeAt(d, 20, 20);
    d.paperVisible = false;
    const light = composeAt(d, 20, 20), dark = composeAt(d, 12, 4), red = composeAt(d, 3, 3), picked = d.colorAt(20, 20);
    check('LP1', 'the paper takes any color; hidden, the checkerboard shows through and paint does not change',
      shown.join() === '255,0,255' && light.join() === '255,255,255' && dark.join() === '204,204,204' && red.join() === '255,0,0' && picked.join() === '255,0,255',
      `paper ${shown}, hidden ${light} / ${dark}, paint ${red}, eyedropper ${picked}`);
  }
  {
    // Anti-aliasing: None sets whole pixels only; the soft edge widens from Weak to Strong.
    const inStroke = (w, h) => { const d = new PaintDocument(w, h); d.addLayer('A', { record: false }); d.beginStroke({ color: [0, 0, 0], opacity: 1 }); return d; };
    const one = inStroke(16, 16); stampRound(one, 8.5, 8.5, 1, 'none');
    const set = [...one.mask].map((v, i) => [v, i]).filter(([v]) => v > 0);
    const partial = a => { const d = inStroke(64, 64); stampRound(d, 32.3, 31.7, 20, a); return [...d.mask].filter(v => v > 0 && v < 1).length; };
    const n = ['none', 'weak', 'medium', 'strong'].map(partial);
    const big = inStroke(32, 32); stampRound(big, 15.3, 16.8, 7, 'none');
    const soft = [...big.mask].filter(v => v > 0 && v < 1).length;
    check('AA1', 'anti-aliasing None: a 1 px dab on a pixel centre sets exactly that pixel, and a 7 px dab sets only whole pixels',
      set.length === 1 && set[0][0] === 1 && set[0][1] === 8 * 16 + 8 && soft === 0, `${set.length} pixels set by the 1 px dab; ${soft} partly covered by the 7 px dab`);
    check('AA2', 'anti-aliasing: no partly covered pixels at None, and more at each step from Weak to Strong',
      n[0] === 0 && n[1] > 0 && n[2] > n[1] && n[3] > n[2], `partly covered: ${n.join(', ')}`);
  }
  {
    // Committing a stroke must not change what is on screen.
    const d = smallDoc();
    fill(d.layers[0], d, 0, 0, 256, 256, [40, 90, 30, 255]);
    d.layers[1].opacity = 0.7;
    const e = new BrushEngine(d, { ...BRUSHES.airbrush, size: 60, flow: 0.3 });
    e.begin({ x: 100, y: 100, pressure: 1 }, { color: [0.9, 0.2, 0.5] });
    e.add({ x: 160, y: 130, pressure: 0.8 });
    d.stroke.opacity = 0.6;
    const pts = [[100, 100], [130, 115], [160, 130], [120, 90]];
    const live = pts.map(([x, y]) => composeAt(d, x, y));
    e.end();
    const after = pts.map(([x, y]) => composeAt(d, x, y));
    const worst = Math.max(...live.flatMap((c, i) => c.map((v, k) => Math.abs(v - after[i][k]))));
    check('L3', 'committing a stroke leaves the screen unchanged (same layer opacity, stroke opacity and color)', worst <= 2, `largest change ${worst} of 255`);
  }
  {
    const d = smallDoc();
    const hash = L => { let h = 0; for (let i = 0; i < L.px.length; i++) h = (h * 31 + L.px[i]) | 0; return h; };
    const e = new BrushEngine(d, { ...BRUSHES.round, size: 12 });
    const h0 = hash(d.layers[1]);
    e.begin({ x: 20, y: 20, pressure: 1 }, { color: [0, 0, 0] }); e.add({ x: 200, y: 180, pressure: 0.5 }); e.end();
    const h1 = hash(d.layers[1]);
    d.undo(); const hu = hash(d.layers[1]);
    d.redo(); const hr = hash(d.layers[1]);
    check('L4', 'undo restores the exact pixels, and redo the exact result', h1 !== h0 && hu === h0 && hr === h1, `${h0} -> ${h1}, undo ${hu}, redo ${hr}`);
  }
  {
    // Undo stores only what the stroke touched.
    const d = new PaintDocument(2048, 2048);
    const e = new BrushEngine(d, { ...BRUSHES.round, size: 10 });
    e.begin({ x: 100, y: 100, pressure: 1 }, { color: [0, 0, 0] }); e.add({ x: 160, y: 100, pressure: 1 }); e.end();
    const bytes = d.undoBytes, layerBytes = d.layers[0].px.byteLength;
    check('L5', 'undo memory follows the stroke, not the layer', bytes <= 4 * 2 * TILE * TILE * 4 && bytes > 0,
      `${(bytes / 1024).toFixed(0)} KB for a 60 px stroke; the layer is ${(layerBytes / 1048576).toFixed(0)} MB`);
  }
  {
    const d = smallDoc();
    d.setLayerProperty(1, 'opacity', 0.3, 1);
    d.addLayer('Third');
    const n = d.layers.length;
    d.undo(); const afterUndoAdd = d.layers.length;
    d.undo(); const op = d.layers[1].opacity;
    d.redo(); d.redo();
    check('L6', 'layer changes (opacity, adding) undo and redo too', afterUndoAdd === n - 1 && op === 1 && d.layers.length === n && d.layers[1].opacity === 0.3,
      `layers ${n} -> ${afterUndoAdd}; opacity undone to ${op}`);
  }

  {
    // A long session under a small budget: the oldest steps are dropped, memory stays
    // under the budget, and every step that is kept still undoes exactly.
    const d = new PaintDocument(512, 512);
    d.undoLimitBytes = 300 * 1024;
    const hash = () => { let h = 0; const p = d.layers[0].px; for (let k = 0; k < p.length; k += 7) h = (h * 31 + p[k]) | 0; return h; };
    const states = [hash()];
    let peak = 0;
    for (let k = 0; k < 40; k++) {
      const e = new BrushEngine(d, { ...BRUSHES.round, size: 14 });
      const x = 20 + (k * 97) % 470, y = 20 + (k * 53) % 470;
      e.begin({ x, y, pressure: 1 }, { color: [k / 40, 0.3, 0.6] }); e.add({ x: x + 25, y: y + 12, pressure: 1 }); e.end();
      states.push(hash()); peak = Math.max(peak, d.undoBytes);
    }
    const kept = d.undoStack.length;
    while (d.undo()) {}
    const back = hash() === states[40 - kept];
    while (d.redo()) {}
    const fwd = hash() === states[40];
    const d2 = new PaintDocument(256, 256); d2.addLayer('x', { record: false }); d2.deleteLayer();
    const charged = d2.undoBytes >= 256 * 256 * 4;
    check('L7', 'a long session under a small undo budget: oldest steps dropped, memory bounded, kept steps exact; a deleted layer counts',
      d.evicted > 0 && peak <= d.undoLimitBytes + 64 * 1024 && back && fwd && charged,
      `${kept} of 40 strokes kept, ${d.evicted} dropped, peak ${(peak / 1024).toFixed(0)} KB of ${(d.undoLimitBytes / 1024).toFixed(0)} KB; undo to the oldest kept state ${back ? 'exact' : 'WRONG'}, redo ${fwd ? 'exact' : 'WRONG'}; deleted layer charged: ${charged}`);
  }

  // ---- Pressure and smoothing -------------------------------------------------------
  {
    const c = { low: 0.2, high: 0.8, bend: 0 };
    const ok = applyCurve(0.15, c) === 0 && applyCurve(0.2, c) === 0 && applyCurve(0.85, c) === 1 &&
      near(applyCurve(0.5, c), 0.5, 1e-9) && applyCurve(0.5, { ...c, bend: 0.5 }) > 0.5 && applyCurve(0.5, { ...c, bend: -0.5 }) < 0.5;
    let mono = true, prev = -1;
    for (let i = 0; i <= 1000; i++) { const v = applyCurve(i / 1000, { low: 0.1, high: 0.9, bend: 0.7 }); if (v < prev) mono = false; prev = v; }
    check('Q1', 'pressure curve: dead zone below low, full above high, bend up and down, never decreasing', ok && mono,
      `0.15→${applyCurve(0.15, c)}, 0.5→${applyCurve(0.5, c)}, 0.85→${applyCurve(0.85, c)}`);
  }
  {
    // Light pressure from a real hand wobbles. Pressure smoothing must reduce the wobble
    // and, at amount 0, change nothing. Samples 5 ms apart (200 a second).
    let seed = 3; const rnd = () => (seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296 - 0.5;
    const raw = Array.from({ length: 400 }, (_, i) => 0.06 + 0.02 * Math.sin(i / 40) + 0.03 * rnd());
    const sd = a => { const d = a.slice(1).map((v, i) => v - a[i]); const m = d.reduce((s, v) => s + v, 0) / d.length; return Math.sqrt(d.reduce((s, v) => s + (v - m) ** 2, 0) / d.length); };
    const pressures = amount => {
      const p = new SamplePipeline({ pressureSmoothing: { mode: 'basic', amount } });
      return raw.map((v, i) => p.push({ x: 0, y: 0, pressure: v, time: i * 5 })[0].smoothedPressure);
    };
    const out = pressures(50), same = pressures(0);
    check('Q2', 'pressure smoothing reduces sample-to-sample wobble; amount 0 changes nothing',
      sd(out) < sd(raw) / 2 && same.every((v, i) => v === raw[i]), `wobble ${sd(raw).toFixed(4)} -> ${sd(out).toFixed(4)}`);
  }
  {
    let seed = 5; const rnd = () => (seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296 - 0.5;
    const raw = Array.from({ length: 300 }, (_, i) => ({ x: i, y: 100 + 1.5 * rnd(), pressure: 1, time: i * 5 }));
    const positions = amount => { const p = new SamplePipeline({ smoothing: { mode: 'basic', amount } }); return raw.map(s => p.push(s)[0]); };
    const dev = a => Math.sqrt(a.slice(20).reduce((s, p) => s + (p.y - 100) ** 2, 0) / (a.length - 20));
    const out = positions(50), same = positions(0);
    check('Q3', 'position smoothing steadies a jittery line; amount 0 changes nothing',
      dev(out) < dev(raw) / 2 && same.every((p, i) => p.x === raw[i].x && p.y === raw[i].y), `jitter ${dev(raw).toFixed(3)} -> ${dev(out).toFixed(3)} px`);
  }
  {
    // With a long pulled string the line trails the pen by 50 screen pixels. When the pen
    // lifts, the stroke must still reach the last place the pen touched.
    layer.px.fill(0); doc.markAllDirty();
    app.selectBrush('round'); app.setBrush({ size: 6, opacity: 1, taper: 0, minWidth: 1, smoothing: { mode: 'string', amount: 100 } });
    show({ zoom: 1, angle: 0, flipped: false });
    strokeDoc(line(200, 600, 400, 600, 10));
    const end = alphaAt(layer, 399, 600);
    noSmoothing();
    check('Q4', 'with smoothing on, the stroke still ends where the pen lifted (catch-up)', end > 200, `ink at the last contact point: ${end}`);
  }
  {
    // Taper and minimum width.
    const d = new PaintDocument(400, 120);
    const e = new BrushEngine(d, { ...BRUSHES.round, size: 20, minWidth: 2, taper: 60, endTaper: true });
    e.begin({ x: 20, y: 60, pressure: 1 }, { color: [0, 0, 0] });
    for (let x = 25; x <= 380; x += 5) e.add({ x, y: 60, pressure: 1 });
    e.end();
    const width = x => { let n = 0; for (let y = 0; y < 120; y++) n += d.layers[0].px[(y * 400 + x) * 4 + 3] / 255; return n; };
    const [start, mid, end] = [22, 200, 378].map(width);
    const light = new BrushEngine(new PaintDocument(10, 10), { ...BRUSHES.round, size: 20, minWidth: 2 }).diameter(0.01);
    // A big brush with a long taper: dabs spaced for its full 200 px width are 20 px
    // apart, so unless the thin ends get dabs of their own, they break into beads.
    const big = new PaintDocument(900, 300);
    const eb = new BrushEngine(big, { ...BRUSHES.round, size: 200, minWidth: 1, taper: 150, endTaper: true });
    eb.begin({ x: 50, y: 150, pressure: 1 }, { color: [0, 0, 0] });
    for (let x = 60; x <= 850; x += 10) eb.add({ x, y: 150, pressure: 1 });
    // While drawing (before the end is known), the thin start must already join up.
    let liveGaps = 0;
    for (let x = 50; x < 400; x++) if (!(big.mask[150 * 900 + x] > 0)) liveGaps++;
    eb.end();
    let first = -1, last = -1, gaps = 0;
    for (let x = 0; x < 900; x++) {
      if (big.layers[0].px[(150 * 900 + x) * 4 + 3] > 0) { if (first < 0) first = x; else if (x > last + 1) gaps += x - last - 1; last = x; }
    }
    // Redrawing only the end must give the same pixels as redrawing the whole stroke,
    // also where the end crosses back over the body, and for the pencil's ellipses.
    let sameEnd = true;
    for (const kind of ['round', 'pencil']) {
      const paint = full => {
        const dd = new PaintDocument(900, 300);
        const en = new BrushEngine(dd, { ...BRUSHES[kind], size: 80, minWidth: 1, taper: 200, endTaper: true, grain: 0.5, fullRedraw: full });
        const pts = [];
        for (let x = 50; x <= 850; x += 7) pts.push({ x, y: 120 });
        for (let x = 850; x >= 500; x -= 7) pts.push({ x, y: 160 + (850 - x) * 0.1 });
        en.begin({ ...pts[0], pressure: 1, azimuth: 0.6, altitude: 0.5 }, { color: [0, 0, 0] });
        for (const q of pts.slice(1)) en.add({ ...q, pressure: 0.9, azimuth: 0.6, altitude: 0.5 });
        en.end();
        return dd.layers[0].px;
      };
      const a = paint(false), b = paint(true);
      for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) { sameEnd = false; break; }
    }
    check('Q5', 'taper thins the start and the end, with no gaps even for a big brush; light pressure never goes below the minimum width',
      start < mid / 3 && end < mid / 3 && near(mid, 20, 1) && light === 2 && gaps === 0 && liveGaps === 0 && first <= 52 && last >= 848 && sameEnd,
      `width at start ${start.toFixed(1)}, middle ${mid.toFixed(1)}, end ${end.toFixed(1)}; at pressure 0.01: ${light}; 200 px brush, 150 px taper: ink from x=${first} to ${last}, ${gaps} empty pixels between; ${liveGaps} empty pixels in the start while drawing; redrawing only the end matches redrawing it all: ${sameEnd}`);
  }
  {
    // Pressure inside the dead zone draws nothing at all (the minimum width does not apply).
    const p = new SamplePipeline({ curve: { low: 0.2, high: 1, bend: 0 } });
    p.begin();
    const d = new PaintDocument(100, 100);
    const e = new BrushEngine(d, { ...BRUSHES.round, minWidth: 2 });
    e.begin(p.push({ x: 20, y: 50, pressure: 0.1, time: 0 })[0], { color: [0, 0, 0] });
    for (let x = 25; x <= 80; x += 5) for (const q of p.push({ x, y: 50, pressure: 0.15, time: x })) e.add(q);
    e.end();
    let ink = 0; for (let i = 3; i < d.layers[0].px.length; i += 4) ink += d.layers[0].px[i];
    check('Q6', 'pressure inside the dead zone puts down no ink', ink === 0, `total alpha ${ink}`);
  }

  // ---- Smoothing: SF1 to SF8 ----------------------------------------------------------
  // The checks of "Smoothing: what the artist feels" (Checks an app's code can run), with
  // its fixed tolerances. Synthetic strokes are sampled at 200 Hz with even timing unless a
  // check says otherwise; amounts are on the chapter's 0 to 100 scale. Each expectation is
  // worked out here from the chapter's own formulas, not from pressure.js.
  {
    const basic = amount => ({ mode: 'basic', amount }), str = amount => ({ mode: 'string', amount });
    const TAU = amount => 160 * Math.pow(amount / 100, 1.6);           // the chapter's tau, ms
    // Run samples through a fresh pipeline. drawn: every point given to the brush, the
    // catch-up included; heads: where the line was being drawn after each sample.
    const run = (samples, smoothing = OFF, pressureSmoothing = OFF, zoom = 1) => {
      const p = new SamplePipeline({ smoothing, pressureSmoothing }); p.begin({ zoom });
      const drawn = [], heads = [];
      for (const q of samples) { drawn.push(...p.push(q)); heads.push(p.head && { ...p.head }); }
      drawn.push(...p.catchUp());
      return { drawn, heads };
    };
    // n + 1 samples, `hz` a second, along a path given as a function of time in seconds.
    const sampled = (seconds, hz, at) => Array.from({ length: Math.round(seconds * hz) + 1 }, (_, i) => ({ ...at(i / hz), pressure: 0.6, time: i * 1000 / hz }));
    const segDist = (q, a, b) => {
      const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
      const t = l2 > 0 ? Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / l2)) : 0;
      return Math.hypot(q.x - a.x - t * dx, q.y - a.y - t * dy);
    };
    const toPath = (q, path) => { let m = Infinity; for (let i = 1; i < path.length; i++) m = Math.min(m, segDist(q, path[i - 1], path[i])); return path.length === 1 ? Math.hypot(q.x - path[0].x, q.y - path[0].y) : m; };
    // How far apart two drawn paths are: the furthest any point of one is from the other.
    const apart = (a, b) => Math.max(...a.map(q => toPath(q, b)), ...b.map(q => toPath(q, a)));
    // Consecutive repeats of one position count once: a pulled string draws nothing for them.
    const dedupe = pts => pts.filter((q, i) => i === 0 || q.x !== pts[i - 1].x || q.y !== pts[i - 1].y);

    { // SF1: off means off. A Stroke Corpus recording (Wacom PTK-870, "Four loops", CC BY 4.0
      // TheSevenPens), timed by `arrived` with its bursts spread, drawn exactly through the
      // pen's samples in None, and in Basic and Pulled string at amount 0.
      let detail = '', pass = true;
      try {
        const rec = await (await fetch(new URL('../strokes/multi-stroke-intuosprolarge-2025-20261008-172455.json', import.meta.url))).json();
        const c = n => rec.columns.indexOf(n), full = rec.device.fullScalePressure;
        let worst = 0, counted = 0, strokes = 0;
        for (const st of rec.strokes) {
          const rd = st.readings; if (!rd.length) continue;
          const times = spreadBursts(rd.map(r => (r[c('arrived')] - rd[0][c('arrived')]) / 1000));
          const pen = rd.map((r, i) => ({ x: r[c('x')], y: r[c('y')], pressure: r[c('pressure')] / full, time: times[i] }));
          const want = dedupe(pen.filter(q => q.pressure > 0));
          for (const sm of [OFF, basic(0), str(0)]) {
            const got = dedupe(run(pen, sm).drawn);
            if (got.length !== want.length) { worst = Infinity; continue; }
            got.forEach((q, i) => { worst = Math.max(worst, Math.hypot(q.x - want[i].x, q.y - want[i].y)); });
          }
          counted += want.length; strokes++;
        }
        pass = worst === 0 && strokes > 0;
        detail = `${strokes} recorded strokes, ${counted} contact positions, each drawn in all three; furthest drawn point from the pen's sample over None, Basic 0, Pulled string 0: ${worst} px`;
      } catch (e) { pass = false; detail = `could not run: ${e.message}`; }
      check('SF1', 'None, and Basic and Pulled string at amount 0, draw a recorded stroke exactly through the pen\'s samples', pass, detail);
    }
    { // SF2: a slow diagonal at 80 px/s with a ±3 px, 12 Hz wobble across it, for 3 s.
      const u = Math.SQRT1_2;
      const pen = sampled(3, 200, t => { const along = 80 * t, off = 3 * Math.sin(2 * Math.PI * 12 * t); return { x: 100 + along * u - off * u, y: 100 + along * u + off * u }; });
      const offLine = q => Math.abs((q.y - 100) * u - (q.x - 100) * u);   // distance from the straight line
      const after = (amount, sm = basic(amount)) => { const r = run(pen, sm); return r.heads.filter((h, i) => pen[i].time >= 500).concat(r.drawn.slice(-1)); };
      const worst50 = Math.max(...after(50).map(offLine));
      const rms = [0, 20, 50, 80, 100].map(a => { const pts = after(a); return Math.sqrt(pts.reduce((s, q) => s + offLine(q) ** 2, 0) / pts.length); });
      const falling = rms.every((v, i) => i === 0 || v < rms[i - 1]);
      check('SF2', 'a slow wobbly diagonal: Basic 50 keeps within 1.0 px of the straight line after 0.5 s; the wobble falls at every step of 0, 20, 50, 80, 100',
        worst50 <= 1.0 && falling, `Basic 50: furthest ${worst50.toFixed(2)} px; wobble (RMS) at 0, 20, 50, 80, 100: ${rms.map(v => v.toFixed(2)).join(', ')} px`);
    }
    { // SF3: lag on a straight line at a steady speed, in the middle of a 1.5 s stroke.
      // Between samples the pen moves on while the line waits for the next one, so Basic's
      // lag is measured halfway between samples: the average the eye sees. The string's
      // length is between the weight and the pen sample that pulled it, so its lag is
      // measured at the samples. The string is run at zoom 2, to show it is measured on screen.
      const rows = [], fails = [];
      for (const v of [100, 400, 1200]) {
        const pen = sampled(1.5, 200, t => ({ x: 50 + v * t, y: 300 }));
        const mid = pen.map((q, i) => i).filter(i => pen[i].time >= 500 && pen[i].time <= 1000);
        for (const a of [20, 50, 80]) {
          const { heads } = run(pen, basic(a));
          const lag = mid.reduce((s, i) => s + (pen[i].x + v * 0.0025 - heads[i].x), 0) / mid.length;
          const want = v * TAU(a) / 1000, err = (lag - want) / want;
          rows.push(`${v} px/s Basic ${a}: ${lag.toFixed(1)} px (speed x tau ${want.toFixed(1)}, ${(err * 100).toFixed(1)}%)`);
          if (Math.abs(err) > 0.05) fails.push(`${v}/Basic ${a}`);
        }
        for (const a of [20, 50, 80]) {
          const zoom = 2, { heads } = run(pen, str(a), OFF, zoom);
          const lags = mid.map(i => Math.hypot(pen[i].x - heads[i].x, pen[i].y - heads[i].y) * zoom);
          const worst = Math.max(...lags.map(l => Math.abs(l - 0.5 * a)));
          rows.push(`${v} px/s Pulled string ${a}: ${lags[0].toFixed(2)} screen px (L ${0.5 * a})`);
          if (!(worst <= 0.5)) fails.push(`${v}/string ${a}`);
        }
      }
      check('SF3', 'lag: Basic is speed x tau within 5% at 100, 400, 1200 px/s and amounts 20, 50, 80; a taut string is L within 0.5 px at every speed',
        fails.length === 0, (fails.length ? `off: ${fails.join(', ')}. ` : '') + rows.join('; '));
    }
    { // SF4: a 360 x 200 px figure eight in 1 s, at 100 and 200 Hz, and in bursts of eight.
      const eight = t => ({ x: 400 + 180 * Math.sin(2 * Math.PI * t), y: 300 + 100 * Math.sin(4 * Math.PI * t) });
      const at100 = run(sampled(1, 100, eight), basic(50)).drawn, at200 = run(sampled(1, 200, eight), basic(50)).drawn;
      // Bursts: the pen lands alone, then every eight samples arrive together, all with the
      // time the eighth was read. The app's own spreading (spreadBursts) puts them back.
      const even = sampled(1, 200, eight);
      const stamped = even.map((q, i) => even[Math.min(even.length - 1, i === 0 ? 0 : Math.ceil(i / 8) * 8)].time);
      const spread = spreadBursts(stamped);
      const bursty = run(even.map((q, i) => ({ ...q, time: spread[i] })), basic(50)).drawn;
      const rate = apart(at100, at200), burst = apart(bursty, at200);
      check('SF4', 'Basic 50: a figure eight at 100 Hz and at 200 Hz, and in bursts of eight, stays within 1.0 px of the evenly timed 200 Hz path',
        rate <= 1.0 && burst <= 1.0, `100 Hz vs 200 Hz: ${rate.toFixed(2)} px apart; bursts vs even: ${burst.toFixed(2)} px apart`);
    }
    { // SF5: pressure smoothing on its own moves no position.
      let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296 - 0.5;
      const pen = sampled(2, 200, t => ({ x: 100 + 300 * t, y: 200 + 40 * Math.sin(5 * t) })).map(q => ({ ...q, pressure: 0.12 + 0.08 * rnd() }));
      const { drawn } = run(pen, OFF, basic(80));
      const off = Math.max(...drawn.map((q, i) => pen[i] ? Math.hypot(q.x - pen[i].x, q.y - pen[i].y) : Infinity));
      const tv = a => a.slice(1).reduce((s, v, i) => s + Math.abs(v - a[i]), 0);
      const before = tv(pen.map(q => q.pressure)), after = tv(drawn.slice(0, pen.length).map(q => q.smoothedPressure));
      const fall = 1 - after / before;
      check('SF5', 'pressure smoothing Basic 80 with position smoothing None: every drawn position is the pen\'s, and the pressure\'s total variation falls by 30% or more',
        drawn.length === pen.length && off === 0 && fall >= 0.3, `${drawn.length} of ${pen.length} points drawn, furthest ${off} px from the pen; total variation ${before.toFixed(2)} -> ${after.toFixed(2)} (${(fall * 100).toFixed(0)}% less)`);
    }

    // Strokes through the app itself, as the input layer would queue them: document
    // positions, the view position for the brush outline, and arrival times in microseconds.
    const queued = (pts, { pressure = 0.6, hz = 200 } = {}) => {
      pts.forEach((q, i) => {
        const v = app.view.docToScreen(q.x, q.y);
        app.queue.push({ x: q.x, y: q.y, vx: v.x, vy: v.y, pressure: q.pressure ?? pressure, t: i * 1e6 / hz, phase: q.phase ?? (i === 0 ? 'd' : 'm'),
          tiltX: 0, tiltY: 0, buttons: 1, pointerType: 'pen' });
      });
      app.frame(performance.now());
    };
    const straight = (x0, x1, y, n) => Array.from({ length: n + 1 }, (_, i) => ({ x: x0 + (x1 - x0) * i / n, y }));

    { // SF6: each brush keeps its own four smoothing values, and a stroke uses them.
      show({ zoom: 1, angle: 0, flipped: false });
      const A = { smoothing: str(40), pressureSmoothing: OFF }, B = { smoothing: basic(12), pressureSmoothing: basic(70) };
      app.selectBrush('round'); app.setBrush(A);
      app.selectBrush('pencil'); app.setBrush(B);
      const four = () => [app.settings.smoothing.mode, app.settings.smoothing.amount, app.settings.pressureSmoothing.mode, app.settings.pressureSmoothing.amount].join(' ');
      const used = () => [app.pipeline.smoothing.mode, app.pipeline.smoothing.amount, app.pipeline.pressureSmoothing.mode, app.pipeline.pressureSmoothing.amount].join(' ');
      const seen = [];
      for (const name of ['round', 'pencil', 'round']) {
        app.selectBrush(name);
        const kept = four();
        queued([...straight(100, 160, 820, 12), { x: 160, y: 820, phase: 'u', pressure: 0 }]);
        seen.push({ name, kept, used: used() });
      }
      doc.undo(); doc.undo(); doc.undo();
      const ok = seen[0].kept === 'string 40 none 0' && seen[1].kept === 'basic 12 basic 70' && seen[2].kept === 'string 40 none 0' && seen.every(r => r.used === r.kept);
      noSmoothing(); app.selectBrush('round');
      check('SF6', 'two brushes, each with its own position and pressure smoothing: switching brings back each brush\'s four values, and its strokes use them',
        ok, seen.map(r => `${r.name}: kept ${r.kept}, stroke used ${r.used}`).join('; '));
    }
    { // SF7: the catch-up ends exactly at the last sample with pressure above 0.
      // A 300 px stroke at 1000 px/s with Basic 80 (the line trails by about 110 px), ended three ways.
      show({ zoom: 1, angle: 0, flipped: false });
      app.selectBrush('round'); app.setBrush({ size: 4, smoothing: basic(80) });
      const body = straight(300, 600, 700, 60);                  // 61 samples, 5 ms apart
      const ends = [];
      const end = (tail, want, what) => {
        queued([...body.slice(0, tail.cut ?? body.length), ...tail.pts]);
        const L = app.brush.last;
        ends.push({ what, off: L ? Math.hypot(L.x - want.x, L.y - want.y) : Infinity });
        doc.undo();
      };
      end({ pts: [{ x: 640, y: 700, phase: 'u', pressure: 0 }] }, { x: 600, y: 700 }, 'lift reported 40 px on, at pressure 0');
      end({ pts: [{ x: 630, y: 700, pressure: 0 }, { x: 640, y: 700, phase: 'u', pressure: 0 }] }, { x: 600, y: 700 }, 'a touching sample at pressure 0, then the lift');
      end({ cut: body.length - 1, pts: [{ x: 600, y: 700, phase: 'u', pressure: 0.6 }] }, { x: 600, y: 700 }, 'the lift itself still pressing');
      noSmoothing();
      check('SF7', 'Basic 80 at 1000 px/s: the line ends within 0.01 px of the last sample with pressure above 0, however the pen lifts',
        ends.every(e => e.off <= 0.01), ends.map(e => `${e.what}: ${e.off === Infinity ? 'no line' : e.off.toFixed(3) + ' px off'}`).join('; '));
    }
    { // SF8: a capital A's peak, 40 px wide and 60 px tall, in 160 ms, at the sketching
      // brush's (Pencil's) default.
      const peak = { x: 220, y: 100 };
      const pen = sampled(0.16, 200, t => { const f = t / 0.16; return f <= 0.5 ? { x: 200 + 40 * f, y: 160 - 120 * f } : { x: 200 + 40 * f, y: 40 + 120 * f }; });
      const def = BRUSHES.pencil.smoothing, { drawn } = run(pen, def, BRUSHES.pencil.pressureSmoothing);
      const miss = toPath(peak, drawn);
      check('SF8', 'a fast capital A\'s peak, at the sketching brush\'s default smoothing: the line passes within 6 px of the peak',
        miss <= 6, `Pencil, ${def.mode} ${def.amount}: closest ${miss.toFixed(2)} px`);
    }
  }

  // ---- The path between samples: CR1 to CR3, PS1 and PS2 -------------------------------
  // "Freehand curve reconstruction" (CR) and "From pen samples to a good stroke" (PS).
  {
    // Draw points through a fresh curve into a fresh brush; `pause` maps an index to a
    // simulated idle before that sample. Returns the engine (its dabs) and the document.
    const R = 100, C = 130;
    const circle = () => Array.from({ length: 17 }, (_, i) => ({ x: C + R * Math.cos(i * Math.PI / 8), y: C + R * Math.sin(i * Math.PI / 8), pressure: 1, time: i * 10 }));
    const draw = (pts, { curve = true, size = 3, zoom = 1, batches = null } = {}) => {
      const d = new PaintDocument(300, 300);
      const e = new BrushEngine(d, { ...BRUSHES.round, size, minWidth: 1, taper: 0 });
      const f = new CurveFeeder({ zoom });
      let begun = false;
      const paint = out => { for (const p of out) { if (begun) e.add(p); else { e.begin(p, { color: [0, 0, 0] }); begun = true; } } };
      for (const p of pts) paint(curve ? f.push(p, p.time) : [p]);
      paint(f.flush());
      e.end();
      return { d, e };
    };
    const radial = dabs => Math.max(...dabs.map(q => Math.abs(Math.hypot(q.x - C, q.y - C) - R)));
    const chordError = R * (1 - Math.cos(Math.PI / 16));
    {
      const withCurve = radial(draw(circle()).e.dabs), without = radial(draw(circle(), { curve: false }).e.dabs);
      check('CR1', 'a sparse circle (16 chords of a 100 px radius): dab centres stay within 65% of the straight-chord error, and bypassing the curve fails',
        withCurve < 0.65 * chordError && without >= 0.65 * chordError,
        `peak radial error ${withCurve.toFixed(3)} px with the curve, ${without.toFixed(3)} px along the chords (chord midpoint ${chordError.toFixed(3)} px)`);
    }
    {
      // Geometry: a straight line stays straight, uneven spacing and coincident samples stay
      // finite, a reversal never loops past its turning point, an isolated jump is kept
      // straight, and a bend is cut finer at 8x zoom.
      const pts = xs => xs.map(([x, y], i) => ({ x, y, pressure: 1, time: i * 10 }));
      const path = list => { const f = new CurveFeeder(); const out = []; for (const p of list) out.push(...f.push(p, p.time)); out.push(...f.flush()); return out; };
      const straight = path(pts([[10, 10], [20, 20], [45, 45], [50, 50], [90, 90]])).every(q => Math.abs(q.x - q.y) < 1e-9);
      const uneven = path(pts([[0, 0], [1, 0], [40, 3], [41, 3], [41, 3], [80, 30], [80.5, 30]]));
      const finite = uneven.every(q => Number.isFinite(q.x) && Number.isFinite(q.y));
      const rev = path(pts([[0, 0], [50, 0], [100, 1], [50, 2], [0, 3]]));
      const noLoop = rev.every(q => q.x <= 100 + 1e-9 && q.x >= -1e-9);
      const ends = rev.filter(q => !q.synthetic).map(q => `${q.x},${q.y}`).join(' ') === '0,0 50,0 100,1 50,2 0,3';
      const jump = new StrokeCurve({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 60, y: 40 }, { x: 61, y: 40 }, 1);
      const bend = (z) => new StrokeCurve({ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 30, y: 15 }, { x: 30, y: 35 }, z).steps;
      check('CR2', 'geometry: straight stays straight, uneven and repeated samples stay finite, a reversal does not overshoot, every real sample is drawn exactly, an isolated jump stays straight, 8x zoom cuts a bend finer',
        straight && finite && noLoop && ends && jump.steps === 1 && bend(8) > bend(1),
        `straight ${straight}, finite ${finite}, reversal x within 0..100 ${noLoop}, real samples exact ${ends}, jump pieces ${jump.steps}, bend pieces at 1x ${bend(1)} and 8x ${bend(8)}`);
    }
    {
      // Lifecycle: a tap is one dab where it landed; two points are a straight line; the
      // pending segment is drawn after a pause and on lift, never twice; cancel leaves nothing.
      const tap = draw([{ x: 50, y: 50, pressure: 1, time: 0 }]).e.dabs;
      const two = draw([{ x: 20, y: 20, pressure: 1, time: 0 }, { x: 80, y: 20, pressure: 1, time: 10 }]).e.dabs;
      const twoStraight = two.every(q => q.y === 20) && two.at(-1).x >= 79;
      const f = new CurveFeeder();
      const a = f.push({ x: 0, y: 0, pressure: 1, time: 0 }, 0), b = f.push({ x: 10, y: 5, pressure: 1, time: 8 }, 8);
      const early = f.idle(20), late = f.idle(50), again = f.flush();
      const paused = a.length === 1 && b.length === 0 && early.length === 0 && late.at(-1)?.x === 10 && again.length === 0;
      const g = new CurveFeeder(); g.push({ x: 0, y: 0, pressure: 1, time: 0 }); g.push({ x: 30, y: 0, pressure: 1, time: 200 });
      const afterPause = g.pending === null;
      check('CR3', 'lifecycle: a tap makes one dab, two points draw a straight line, a pause draws the waiting segment once (after 35 ms, not before), a report after a 100 ms gap is drawn at once',
        tap.length === 1 && tap[0].x === 50 && twoStraight && paused && afterPause,
        `tap dabs ${tap.length}; two-point line straight ${twoStraight}; idle at 20 ms drew ${early.length}, at 50 ms ended at x=${late.at(-1)?.x}, then ${again.length}; after a gap pending ${afterPause ? 'drawn' : 'waiting'}`);
    }
    {
      // PS1, ink spacing: a 300 px opaque round line's top edge, measured to a hundredth of
      // a pixel from the coverage of each column, must not bead: at a fixed 10% the dabs are
      // 30 px apart and the edge scallops by about 0.75 px.
      const edge = inkSpacing => {
        const d = new PaintDocument(1400, 400), e = new BrushEngine(d, { ...BRUSHES.round, size: 300, inkSpacing, taper: 0 });
        e.begin({ x: 200, y: 200, pressure: 1 }, { color: [0, 0, 0] });
        for (let x = 210; x <= 1200; x += 10) e.add({ x, y: 200, pressure: 1 });
        let lo = Infinity, hi = -Infinity;
        for (let x = 400; x < 1000; x++) { let cover = 0; for (let y = 0; y < 200; y++) cover += d.mask[y * d.width + x]; lo = Math.min(lo, cover); hi = Math.max(hi, cover); }
        return { depth: hi - lo, dabs: e.dabs.length };
      };
      const ink = edge(true), fixed = edge(false);
      check('PS1', 'ink spacing: a 300 px round line\'s edge varies by under 0.25 px; a fixed 10% spacing does not',
        ink.depth < 0.25 && fixed.depth >= 0.25, `ink spacing: edge varies ${ink.depth.toFixed(3)} px with ${ink.dabs} dabs; 10%: ${fixed.depth.toFixed(3)} px with ${fixed.dabs} dabs`);
    }
    {
      // PS4: the round dab's fast middle fill gives exactly the pixel-by-pixel result, at
      // every anti-aliasing width, for big and small dabs at fractional positions.
      const slow = (doc, cx, cy, dia, e) => {
        const r = dia / 2, w = doc.width, m = doc.mask, h = e / 2;
        const inner = r > h ? (r - h) * (r - h) : -1, outer = e === 0 ? r * r : (r + h) * (r + h);
        for (let y = Math.max(0, Math.floor(cy - r - h - 1)); y < Math.min(doc.height, Math.ceil(cy + r + h + 1)); y++)
          for (let x = Math.max(0, Math.floor(cx - r - h - 1)); x < Math.min(w, Math.ceil(cx + r + h + 1)); x++) {
            const dx = x + 0.5 - cx, dy = y + 0.5 - cy, d2 = dx * dx + dy * dy;
            if (e === 0 ? d2 > outer : d2 >= outer) continue;
            const c = e === 0 || d2 <= inner ? 1 : Math.min(1, Math.max(0, (r + h - Math.sqrt(d2)) / e));
            if (c > m[y * w + x]) m[y * w + x] = c;
          }
      };
      let differ = 0, stamped = 0;
      for (const [name, e] of [['none', 0], ['weak', 0.5], ['medium', 1], ['strong', 2]])
        for (const [cx, cy, dia] of [[100, 100, 300], [60.3, 77.7, 41.5], [20.5, 20.5, 9], [150.25, 40.75, 3.2], [10, 10, 1], [200, 199.5, 120]]) {
          const a = new PaintDocument(320, 320), b = new PaintDocument(320, 320);
          a.beginStroke({ color: [0, 0, 0], opacity: 1 }); b.beginStroke({ color: [0, 0, 0], opacity: 1 });
          stampRound(a, cx, cy, dia, name); slow(b, cx, cy, dia, e);
          for (let i = 0; i < a.mask.length; i++) { if (a.mask[i] !== b.mask[i]) differ++; if (a.mask[i] > 0) stamped++; }
        }
      check('PS4', 'a round dab\'s fast middle fill matches the pixel-by-pixel result exactly, at all four anti-aliasing widths', differ === 0,
        `${differ} of ${stamped} covered pixels differ`);
    }
    {
      // PS2: pressing harder without moving grows the dot; easing off changes nothing.
      const d = new PaintDocument(200, 200), e = new BrushEngine(d, { ...BRUSHES.round, size: 40, taper: 0, minWidth: 1 });
      e.begin({ x: 100, y: 100, pressure: 0.2 }, { color: [0, 0, 0] });
      const small = d.mask[100 * 200 + 112];
      e.add({ x: 100, y: 100, pressure: 1 });
      const big = d.mask[100 * 200 + 112], n = e.dabs.length;
      e.add({ x: 100, y: 100, pressure: 0.5 });
      check('PS2', 'pressing harder in place grows the dot; easing off in place adds nothing',
        small === 0 && big === 1 && e.dabs.length === n, `12 px from the centre: ${small} at 20%, ${big} at 100%; dabs ${n} then ${e.dabs.length}`);
    }
  }

  // ---- Brushes ----------------------------------------------------------------------
  {
    // Airbrush: the pen holds still and sends nothing, and the paint still builds up.
    const d = new PaintDocument(200, 200);
    const e = new BrushEngine(d, { ...BRUSHES.airbrush, size: 60, flow: 0.05, rateHz: 60, timed: true });
    e.begin({ x: 100, y: 100, pressure: 1 }, { color: [0, 0, 0] });
    e.tick(0);
    for (let t = 16; t <= 100; t += 16) e.tick(t);
    const early = d.mask[100 * 200 + 100];
    for (let t = 116; t <= 600; t += 16) e.tick(t);
    const late = d.mask[100 * 200 + 100];
    // By default it paints only as it moves: held still for 0.6 s, nothing builds up.
    const d2 = new PaintDocument(200, 200), e2 = new BrushEngine(d2, { ...BRUSHES.airbrush, size: 60, flow: 0.05 });
    e2.begin({ x: 100, y: 100, pressure: 1 }, { color: [0, 0, 0] });
    const first = d2.mask[100 * 200 + 100];
    for (let t = 0; t <= 600; t += 16) e2.tick(t);
    const still = d2.mask[100 * 200 + 100];
    check('T1', 'by default the airbrush paints only as it moves; with "spray while held still" on, it builds up while the pen is still (on a clock, not on events)',
      late > early * 2 && late > 0.5 && still === first,
      `timed: coverage after 0.1 s ${early.toFixed(2)}, after 0.6 s ${late.toFixed(2)}; default: ${first.toFixed(2)} before, ${still.toFixed(2)} after 0.6 s still`);
  }
  {
    const d = new PaintDocument(120, 120);
    d.beginStroke({ color: [0, 0, 0] });
    stampPencil(d, 60, 60, 10, 0, Math.PI / 6, 0);              // leaning towards +x, 30° from flat
    const along = spread(d.mask, 120, 'x'), across = spread(d.mask, 120, 'y');
    d.cancelStroke(); d.beginStroke({ color: [0, 0, 0] });
    stampPencil(d, 60, 60, 10, 0, Math.PI / 2, 0);              // upright
    const ux = spread(d.mask, 120, 'x'), uy = spread(d.mask, 120, 'y');
    check('T2', 'the pencil dab stretches along the tilt, and is round when the pen is upright',
      along > 1.6 * across && near(ux, uy, 0.05 * ux), `leaning: ${along.toFixed(2)} vs ${across.toFixed(2)}; upright: ${ux.toFixed(2)} vs ${uy.toFixed(2)}`);
  }

  {
    // Each brush has its own curve: set Round to 10%..80%, leave Pencil linear, and the
    // same raw pressure gives each brush its own output. The physical eraser end uses
    // the Eraser brush and leaves the chosen brush as it was.
    app.selectBrush('round');
    Object.assign(app.settings.curve, { low: 0.1, high: 0.8, bend: 0 });
    app.selectBrush('pencil');
    const pencilCurve = { ...app.settings.curve };
    app.selectBrush('round');
    layer.px.fill(0); doc.markAllDirty(); show({ zoom: 1, angle: 0, flipped: false });
    app.setBrush({ size: 32, taper: 0, minWidth: 1 });
    const widthAt = (y, x0, x1) => { let n = 0; for (let x = x0; x < x1; x++) n += layer.px[(y * doc.width + x) * 4 + 3] / 255; return n; };
    const vline = (x, p) => strokeDoc([[x, 100], [x, 160]], { pressure: p });
    vline(200, 0.05); vline(300, 0.45); vline(400, 0.8);
    const widths = [200, 300, 400].map(x => widthAt(130, x - 40, x + 40));
    // Eraser end, with Round chosen: removes paint, and Round is still Round afterwards.
    strokeDoc([[400, 120], [400, 140]], { pressure: 1, buttons: 32, button: 5 });
    const erased = layer.px[(130 * doc.width + 400) * 4 + 3];
    const stillRound = app.brushName === 'round' && app.settings.curve.low === 0.1;
    // Pencil, with its own straight curve, must put ink down at 5% even though Round's
    // dead zone would not.
    app.selectBrush('pencil');
    const pencilSame = JSON.stringify(app.settings.curve) === JSON.stringify(pencilCurve);
    strokeDoc([[600, 100], [600, 160]], { pressure: 0.05 });
    const pencilInk = widthAt(130, 590, 610) > 0;
    app.selectBrush('round');
    Object.assign(app.settings.curve, { low: 0, high: 1, bend: 0 });
    check('T5', 'each brush keeps its own pressure curve; the eraser end erases and leaves the chosen brush as it was',
      widths[0] === 0 && near(widths[1], 16, 1.5) && near(widths[2], 32, 1.5) && pencilSame && pencilInk && erased === 0 && stillRound,
      `Round (10%..80%) at 5%, 45%, 80%: widths ${widths.map(v => v.toFixed(1)).join(', ')} px (want 0, 16, 32); Pencil curve unchanged: ${pencilSame}, Pencil paints at 5%: ${pencilInk}; erased alpha ${erased}`);
  }
  {
    // The curve editor: a square plot, and dragging a node changes only the curve.
    const box = document.getElementById('curveGraph');
    if (box) {
      const r = box.getBoundingClientRect();
      const square = Math.abs(r.width - r.height) * devicePixelRatio <= 1;
      const before = layer.px.reduce((n, v) => n + v, 0), undo = doc.undoStack.length;
      const ev = (type, fx, fy) => box.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 21, pointerType: 'pen', isPrimary: true,
        clientX: r.left + fx * r.width, clientY: r.top + fy * r.height, pressure: 0.5, buttons: type === 'pointerup' ? 0 : 1 }));
      app.selectBrush('round');
      ev('pointerdown', 0.98, 0.02); ev('pointermove', 0.7, 0.02); ev('pointerup', 0.7, 0.02);
      const high = app.settings.curve.high;
      ev('pointerdown', 0.02, 0.98); ev('pointermove', 0.2, 0.98); ev('pointermove', 0.97, 0.98); ev('pointerup', 0.97, 0.98);
      const c = { ...app.settings.curve }, pushed = c.low;         // dragged past the other node
      const after = layer.px.reduce((n, v) => n + v, 0);
      Object.assign(app.settings.curve, { low: 0, high: 1, bend: 0 });
      check('T6', 'the curve editor is square, its nodes drag along the bottom and top, stay in order, and never paint',
        square && near(high, 0.7, 0.02) && near(pushed, high - 0.01, 1e-9) && c.high === high && after === before && doc.undoStack.length === undo,
        `plot ${r.width.toFixed(1)} x ${r.height.toFixed(1)} CSS px; high dragged to ${high.toFixed(2)}; low dragged far past it stopped at ${pushed.toFixed(2)}; ink unchanged: ${after === before}`);
    }
  }

  // ---- Export -------------------------------------------------------------------------
  {
    layer.px.fill(0); fill(layer, doc, 10, 10, 20, 20, [200, 30, 60, 255]); doc.markAllDirty();
    const blob = await app.exportPng();
    const bmp = await createImageBitmap(blob);
    const c = new OffscreenCanvas(bmp.width, bmp.height).getContext('2d');
    c.drawImage(bmp, 0, 0);
    const px = Array.from(c.getImageData(15, 15, 1, 1).data.slice(0, 3));
    check('T4', 'PNG export is the full document at its own size, pixel for pixel', bmp.width === doc.width && bmp.height === doc.height && px.join() === '200,30,60',
      `${bmp.width} x ${bmp.height}, pixel ${px}`);
  }

  // ---- Speed (reported; the limits are loose because this may run without a GPU) ------
  {
    const d = new PaintDocument(2048, 2048);
    d.addLayer('2', { record: false }); d.addLayer('3', { record: false });
    for (const L of d.layers) L.px.fill(120);
    const out = new ImageData(256, 256);
    const r = { x0: 0, y0: 0, x1: 256, y1: 256 };
    d.compose(r, out);
    const t0 = performance.now(); for (let i = 0; i < 10; i++) d.compose(r, out); const compose = (performance.now() - t0) / 10;
    const e = new BrushEngine(d, { ...BRUSHES.round, size: 12 });
    e.begin({ x: 10, y: 10, pressure: 1 }, { color: [0, 0, 0] });
    for (let i = 1; i <= 200; i++) e.add({ x: 10 + i * 10, y: 10 + i * 10, pressure: 1 });
    d.takeDirty();
    const t1 = performance.now(); e.end(); const commit = performance.now() - t1;
    const redisplay = d.takeDirty();       // the commit changes nothing on screen
    check('PF6', 'composing a 256 x 256 region of 3 layers, and committing a long diagonal stroke on 2048 x 2048, which marks nothing for redisplay',
      compose < 12 && commit < 40 && redisplay === null, `compose ${compose.toFixed(2)} ms; commit ${commit.toFixed(1)} ms (undo ${(d.undoBytes / 1048576).toFixed(1)} MB); marked for redisplay: ${redisplay ? `${redisplay.x1 - redisplay.x0} x ${redisplay.y1 - redisplay.y0}` : 'nothing'}`);
  }
  {
    // Canvas 2D calls return before the drawing is done: the browser records them and
    // draws later. Timing the calls alone measures almost nothing, so each repetition
    // reads one pixel back, which forces the drawing to finish.
    Object.assign(app.view, { zoom: 0.3, angle: 0.3, flipped: false });
    const flush = () => app.viewCtx.getImageData(0, 0, 1, 1);
    app.viewDirty = true; app.present(); flush();
    const t0 = performance.now(); for (let i = 0; i < 5; i++) { app.viewDirty = true; app.present(); flush(); } const full = (performance.now() - t0) / 5;
    doc.markDirty(100, 100, 140, 140); app.present(); flush();
    const t1 = performance.now(); for (let i = 0; i < 20; i++) { doc.markDirty(100, 100, 140, 140); app.present(); flush(); } const part = (performance.now() - t1) / 20;
    // The check is on what was redrawn, not on the times. Which is faster depends on the
    // machine: with a graphics card, the read-back used for timing can cost more than the
    // drawing, and the whole view can come out faster (seen on an RTX 3060). The times are
    // reported for the speed log.
    doc.markDirty(100, 100, 140, 140); app.present();
    const r = app.lastRedraw, area = (r.x1 - r.x0) * (r.y1 - r.y0);
    const s0 = [[100, 100], [140, 100], [100, 140], [140, 140]].map(([x, y]) => app.view.docToScreen(x, y));
    const bw = Math.max(...s0.map(p => p.x)) - Math.min(...s0.map(p => p.x)), bh = Math.max(...s0.map(p => p.y)) - Math.min(...s0.map(p => p.y));
    app.viewDirty = true; app.present(); const r2 = app.lastRedraw, whole = (r2.x1 - r2.x0) * (r2.y1 - r2.y0);
    check('PF7', 'a paint change redraws only its own region of the view; a view change redraws all of it',
      area <= (bw + 4) * (bh + 4) && whole === W * H,
      `paint change: redrew ${r.x1 - r.x0} x ${r.y1 - r.y0} view pixels for a region ${bw.toFixed(1)} x ${bh.toFixed(1)} on screen; view change: ${r2.x1 - r2.x0} x ${r2.y1 - r2.y0} (view ${W} x ${H}). Times: whole ${full.toFixed(2)} ms, region ${part.toFixed(2)} ms, each with one read-back`);
  }
  // Leave the app as it was, with a pattern for the on-screen 100% check.
  for (const [k, [sm, ps]] of Object.entries(savedSmoothing)) Object.assign(app.brushSettings[k], { smoothing: sm, pressureSmoothing: ps });
  layer.px.fill(0);
  doc.undoStack.length = 0; doc.redoStack.length = 0;
  Object.assign(app.view, saved);
  app.fit(); doc.markAllDirty(); app.present();
  return results;
}

// Second moments of a layer's alpha in a window, about its centroid.
function moments(L, width, x0, y0, x1, y1) {
  let n = 0, sx = 0, sy = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const a = L.px[(y * width + x) * 4 + 3]; n += a; sx += a * x; sy += a * y; }
  const cx = sx / n, cy = sy / n; let xx = 0, yy = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const a = L.px[(y * width + x) * 4 + 3]; xx += a * (x - cx) ** 2; yy += a * (y - cy) ** 2; }
  return { xx: xx / n, yy: yy / n };
}

function spread(mask, w, axis) {
  let n = 0, s = 0, s2 = 0;
  for (let i = 0; i < mask.length; i++) {
    const v = axis === 'x' ? i % w : Math.floor(i / w), a = mask[i];
    n += a; s += a * v; s2 += a * v * v;
  }
  const m = s / n; return Math.sqrt(s2 / n - m * m);
}

export { tiltToAzimuthAltitude };
