// Confirms the painter's checks can fail: for each known mistake, copy the painter (and
// the drawing reference it imports) to a temporary folder, put the mistake in, run the
// self-test at scale 1, and expect the named check to fail.
//   node check-faults.mjs [CHECK,CHECK]   (needs Playwright with Chromium)
import { cpSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'fs';
import { execFileSync } from 'child_process';
import { tmpdir } from 'os';
import { join } from 'path';
import { fileURLToPath } from 'url';

const guide = fileURLToPath(new URL('..', import.meta.url));
const faults = [
  { check: 'PS4', file: 'src/brushes.js', what: 'the fast middle fill one pixel too wide',
    edits: [['if (a < b) fillCore(y, row, a, b);', 'if (a < b) fillCore(y, row, Math.max(x0, a - 1), b);']] },
  { check: 'CR1', file: 'src/curve.js', what: 'straight chords between samples: no curve',
    edits: [['if (span < 1e-8 || (l > 0', 'if (true || span < 1e-8 || (l > 0']] },
  { check: 'PS3', file: 'src/app.js', what: 'the app hands the pipeline\'s points straight to the brush, skipping the curve',
    edits: [['for (const pt of points) this.#paint(this.curve.push(pt, now));', 'this.#paint(points);']] },
  { check: 'PS1', file: 'src/brushes.js', what: 'ink spacing ignored: every brush uses its Spacing fraction',
    edits: [['if (st.inkSpacing && st.kind', 'if (false && st.kind']] },
  { check: 'PS2', file: 'src/brushes.js', what: 'pressing harder in place stamps nothing',
    edits: [['if (s.pressure > a.pressure) this.#dabAt(s, true, this.along);', '']] },
  { check: 'V1', file: 'src/view.js', what: 'screen to document inverts the wrong matrix entry',
    edits: [['(d * vx - c * vy) / det', '(d * vx - b * vy) / det']] },
  { check: 'V2', file: 'src/view.js', what: 'zoom and rotate about the cursor without moving the pan',
    edits: [['this.panX += sx - q.x; this.panY += sy - q.y;', '']] },
  { check: 'V3', file: 'src/app.js', what: 'the view drawn with zoom and pan only, ignoring rotation and flip',
    edits: [['ctx.setTransform(...this.view.transform());', 'ctx.setTransform(this.view.zoom, 0, 0, this.view.zoom, this.view.panX, this.view.panY);']] },
  { check: 'V4', file: 'src/view.js', what: 'pan not rounded and smoothing on at 100%',
    edits: [['  snap() {\n', '  snap() { return;\n'], ['  smoothing() {\n', '  smoothing() { return true;\n']] },
  { check: 'V9', file: 'src/view.js', what: 'pan not rounded and smoothing on at 100% (seen on screen)',
    edits: [['  snap() {\n', '  snap() { return;\n'], ['  smoothing() {\n', '  smoothing() { return true;\n']] },
  { check: 'V5', file: 'src/view.js', what: 'smoothing always on, even zoomed in',
    edits: [['  smoothing() {\n', '  smoothing() { return true;\n']] },
  { check: 'V6', file: 'src/view.js', what: 'tilt direction not turned by the view rotation',
    edits: [['let a = azimuth - this.angle;', 'let a = azimuth;']] },
  { check: 'V8', file: 'src/view.js', what: 'tilt direction not turned by the view rotation (through the app)',
    edits: [['let a = azimuth - this.angle;', 'let a = azimuth;']] },
  { check: 'V7', file: 'src/app.js', what: 'pen positions not mapped through the view',
    edits: [['return this.view.screenToDoc(v.x, v.y);', 'return v;']] },
  { check: 'V10', file: 'src/app.js', what: 'a zoom ladder without exactly 100%',
    edits: [['1 / 2, 2 / 3, 1, 1.5, 2,', '1 / 2, 2 / 3, 1.25, 1.5, 2,']] },
  { check: 'V11', file: 'src/app.js', what: 'rotation angle not kept between -180° and 180°',
    edits: [['    deg = ((deg + 180) % 360 + 360) % 360 - 180;           // keep it between -180° and 180°\n', '']] },
  { check: 'V12', file: 'src/view.js', what: 'top-to-bottom mirroring ignored when mapping',
    edits: [["fy = this.flippedV ? -1 : 1;", "fy = 1;"]] },
  { check: 'V13', file: 'src/app.js', what: 'the picture slides when the view changes size',
    edits: [['this.view.panBy(w / 2 - n.x, h / 2 - n.y);', '']] },
  { check: 'T3', file: 'src/app.js', what: 'Alt does not pick a color',
    edits: [["this.keys.has('Alt') ? 'pick'", "false ? 'pick'"]] },
  { check: 'L1', file: 'src/document.js', what: 'layer opacity ignored when compositing',
    edits: [['const op = ops[l],', 'const op = 1,']] },
  { check: 'L2', file: 'src/document.js', what: 'the eraser paints instead of removing paint',
    edits: [['if (erase) {\n            // A real eraser', 'if (false) {\n            // A real eraser']] },
  { check: 'L3', file: 'src/document.js', what: 'stroke opacity applied twice when committing',
    edits: [['const a = m[i] * opacity;\n          if (a <= 0) continue;', 'const a = m[i] * opacity * opacity;\n          if (a <= 0) continue;']] },
  { check: 'L4', file: 'src/document.js', what: 'undo does not restore pixels',
    edits: [['  #restoreTiles(layer, saved) {\n', '  #restoreTiles(layer, saved) { return;\n']] },
  { check: 'L5', file: 'src/document.js', what: 'undo saves the whole layer before every stroke',
    edits: [['const before = this.#saveTiles(layer, s.tiles);', 'const before = this.#saveTiles(layer, new Set(Array.from({ length: this.tilesX * this.tilesY }, (_, i) => i)));']] },
  { check: 'L6', file: 'src/document.js', what: 'layer property changes not recorded for undo',
    edits: [['if (from !== value) this.#record', 'if (false) this.#record']] },
  { check: 'L7', file: 'src/document.js', what: 'a deleted layer not charged to the undo budget',
    edits: [["if (step.kind === 'delete') return step.layer.px.byteLength;", '']] },
  { check: 'Q1', file: 'src/pressure.js', what: 'no dead zone',
    edits: [['if (!(p > low)) return 0;', 'if (!(p > 0)) return 0;']] },
  { check: 'Q2', file: 'src/pressure.js', what: 'smoothing amount ignored',
    edits: [['const k = 1 - Math.exp(-Math.max(0, dtMs) / tau);', 'const k = 1;']] },
  { check: 'Q3', file: 'src/pressure.js', what: 'smoothing amount ignored (position)',
    edits: [['const k = 1 - Math.exp(-Math.max(0, dtMs) / tau);', 'const k = 1;']] },
  { check: 'Q4', file: 'src/app.js', what: 'no catch-up when the pen lifts',
    edits: [['this.#draw(this.pipeline.catchUp());', '']] },
  // Smoothing, SF1 to SF8 ("Smoothing: what the artist feels"): each guards against the
  // faults in the chapter's "Fails when" column.
  { check: 'SF1', file: 'src/pressure.js', what: 'Basic at amount 0 still smooths a little',
    edits: [['if (!(tau > 0)) return sample;', 'if (!(tau > 0)) tau = 1;']] },
  { check: 'SF1', file: 'src/pressure.js', what: 'None still smooths a little',
    edits: [["this.head = { x: s.x, y: s.y };                        // None", "this.head = { x: basicStep(this.head.x, s.x, dt, 2), y: basicStep(this.head.y, s.y, dt, 2) }; // None"]] },
  { check: 'SF2', file: 'src/pressure.js', what: 'Basic smoothing that does nothing',
    edits: [['const k = 1 - Math.exp(-Math.max(0, dtMs) / tau);', 'const k = 1;']] },
  { check: 'SF2', file: 'src/pressure.js', what: 'the amount scale reversed: more amount, less smoothing',
    edits: [['Math.pow(clampAmount(amount) / 100, AMOUNT_CURVE)', 'Math.pow((100 - clampAmount(amount)) / 100, AMOUNT_CURVE)']] },
  { check: 'SF3', file: 'src/pressure.js', what: 'tau taken as a number of samples, not milliseconds',
    edits: [['const k = 1 - Math.exp(-Math.max(0, dtMs) / tau);', 'const k = 1 - Math.exp(-1 / tau);']] },
  { check: 'SF3', file: 'src/pressure.js', what: 'a string whose lag grows with speed (the weight closes only half the gap)',
    edits: [['const back = L / d;', 'const back = (L + (d - L) / 2) / d;']] },
  { check: 'SF3', file: 'src/pressure.js', what: 'the string measured in document pixels, not on screen',
    edits: [['stringLength(amount) / this.zoom;', 'stringLength(amount);']] },
  { check: 'SF4', file: 'src/pressure.js', what: 'a filter whose strength changes with the report rate (every sample taken as 5 ms)',
    edits: [['const k = 1 - Math.exp(-Math.max(0, dtMs) / tau);', 'const k = 1 - Math.exp(-5 / tau);']] },
  { check: 'SF4', file: 'src/pressure.js', what: 'bursts not spread: a staircase',
    edits: [['if (prev !== null && T > prev)', 'if (false)']] },
  { check: 'SF5', file: 'src/pressure.js', what: 'pressure smoothing drags position smoothing in with it',
    edits: [['const { mode, amount } = this.smoothing;', "const { mode, amount } = ps.mode === 'basic' ? ps : this.smoothing;"]] },
  { check: 'SF6', file: 'src/app.js', what: 'one smoothing for every brush: a stroke does not take its brush\'s',
    edits: [['      this.pipeline.smoothing = settings.smoothing;\n      this.pipeline.pressureSmoothing = settings.pressureSmoothing;\n', '']] },
  { check: 'SF7', file: 'src/app.js', what: 'no catch-up: the line ends short',
    edits: [['this.#draw(this.pipeline.catchUp());', '']] },
  { check: 'SF7', file: 'src/pressure.js', what: 'catch-up to the zero-pressure position: a stray tail',
    edits: [['if (!(s.pressure > 0)) return [];', '']] },
  { check: 'SF7', file: 'src/app.js', what: 'the last sample dropped (the lift still pressing is not drawn)',
    edits: [['if (s.pressure > 0) this.#draw(this.#process(s));', '']] },
  { check: 'SF8', file: 'src/brushes.js', what: 'a sketching default that rounds every corner (Pencil at Basic 50)',
    edits: [['curve: curve(), smoothing: basic(15)', 'curve: curve(), smoothing: basic(50)']] },
  { check: 'SF8', file: 'src/pressure.js', what: 'a straight amount scale (1.6 ms a point)',
    edits: [['fullMs * Math.pow(clampAmount(amount) / 100, AMOUNT_CURVE)', 'fullMs * clampAmount(amount) / 100']] },
  { check: 'Q5', file: 'src/brushes.js', what: 'no minimum width',
    edits: [['return Math.max(st.minWidth, st.size * p * k);', 'return st.size * p * k;']] },
  { check: 'Q5', file: 'src/brushes.js', what: 'the tapered end redrawn with the dabs spaced for full width',
    edits: [['const n = Math.ceil(gap / step - 1e-6) - 1;', 'const n = 0;']] },
  { check: 'Q5', file: 'src/brushes.js', what: 'dabs at the start spaced for full width, ignoring the taper',
    edits: [['this.diameter(this.lastDabP ?? a.pressure, this.lastDabAlong)', 'this.diameter(this.lastDabP ?? a.pressure)']] },
  { check: 'Q5', file: 'src/brushes.js', what: 'a tapered stroke stops short of where the pen lifted',
    edits: [['if (lastDab && Math.hypot(this.last.x - lastDab.x, this.last.y - lastDab.y) > 0.5)', 'if (false)']] },
  { check: 'Q5', file: 'src/brushes.js', what: 'only the end\'s own dabs redrawn, not the body passing through its tiles',
    edits: [['if (cleared && !forTiles(doc, d.x, d.y, reach(dia), t => cleared.has(t))) return;', 'if (cleared && total - d.along >= st.taper) return;']] },
  { check: 'Q6', file: 'src/brushes.js', what: 'the dead zone still draws at the minimum width',
    edits: [['if (!(p > 0)) return 0;\n    let k = 1;', 'if (!(p >= 0)) return 0;\n    let k = 1;']] },
  { check: 'T1', file: 'src/brushes.js', what: 'the airbrush only adds dabs when samples arrive',
    edits: [["if (!this.active || st.kind !== 'air' || !st.timed || !(st.rateHz > 0)) return 0;", 'return 0;']] },
  { check: 'T1', file: 'src/brushes.js', what: 'the airbrush sprays while held still by default',
    edits: [['rateHz: 60, timed: false,', 'rateHz: 60, timed: true,']] },
  { check: 'T2', file: 'src/brushes.js', what: 'the pencil ignores how far the pen leans',
    edits: [['const rx = ry * Math.min(3, 1 / Math.max(1 / 3, Math.sin(altitude)));', 'const rx = ry;']] },
  { check: 'T5', file: 'src/app.js', what: 'one pressure curve shared by every brush',
    edits: [['this.pipeline.curve = settings.curve;', '']] },
  { check: 'T5', file: 'src/app.js', what: 'the eraser end switches to the eraser brush for good',
    edits: [["return { engine: new BrushEngine(this.doc, this.brushSettings.eraser), settings: this.brushSettings.eraser, erase: true };",
             "{ this.selectBrush('eraser'); return { engine: this.brush, settings: this.settings, erase: true }; }"]] },
  { check: 'T6', file: 'index.html', what: 'curve nodes allowed to cross',
    edits: [['if (dragging === \'low\') c.low = Math.min(x, c.high - MIN_GAP);', 'if (dragging === \'low\') c.low = x;']] },
  { check: 'PF6', file: 'src/document.js', what: 'the commit marks the stroke for redisplay',
    edits: [['this.#clearMaskTiles(s.tiles, { redisplay: false });', 'this.#clearMaskTiles(s.tiles);']] },
  { check: 'PF7', file: 'src/app.js', what: 'the whole view redrawn for every change of paint',
    edits: [['else if (d) this.#drawView(d);', 'else if (d) this.#drawView(null);']] },
  { check: 'LP1', file: 'src/document.js', what: 'a hidden paper still drawn, with no checkerboard',
    edits: [['const onPaper = this.paperVisible || forcePaper;', 'const onPaper = true;']] },
  { check: 'AA1', file: 'src/brushes.js', what: 'anti-aliasing None treated as the default soft edge',
    edits: [["export const ANTIALIAS = { none: 0,", "export const ANTIALIAS = { none: 1,"]] },
  { check: 'AA2', file: 'src/brushes.js', what: 'every anti-aliasing level gives the same edge',
    edits: [["e = ANTIALIAS[antialias] ?? 1", "e = 1"]] },
  { check: 'T4', file: 'src/app.js', what: 'export without bringing the document canvas up to date',
    edits: [['    this.doc.markAllDirty();\n    this.present();\n    return new Promise', '    return new Promise']] },
];

const only = process.argv[2] ? new Set(process.argv[2].split(',')) : null;
let bad = 0;
for (const f of faults.filter(f => !only || only.has(f.check))) {
  const dir = mkdtempSync(join(tmpdir(), 'painter-fault-'));
  cpSync(join(guide, 'reference'), join(dir, 'reference'), { recursive: true });
  cpSync(join(guide, 'reference-painter'), join(dir, 'reference-painter'), { recursive: true });
  const path = join(dir, 'reference-painter', f.file);
  let src = readFileSync(path, 'utf8');
  for (const [from, to] of f.edits) {
    if (!src.includes(from)) throw new Error(`${f.check}: fault text not found in ${f.file}: ${from}`);
    src = src.replace(from, to);
  }
  writeFileSync(path, src);
  let out = '';
  try { out = execFileSync('node', [join(dir, 'reference-painter', 'run-selftest.mjs'), '1'], { encoding: 'utf8' }); }
  catch (e) { out = e.stdout ?? ''; }
  rmSync(dir, { recursive: true, force: true });
  const failed = [...out.matchAll(/^FAIL\s+(\S+)/gm)].map(m => m[1]);
  const ok = failed.includes(f.check);
  if (!ok) bad++;
  console.log(`${ok ? 'OK  ' : 'MISS'}  ${f.check}  fault: ${f.what}  → failed: ${failed.join(', ') || 'none'}`);
}
process.exit(bad ? 1 : 0);
