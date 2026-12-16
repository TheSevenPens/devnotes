// Confirms that checks can fail: for each known fault, copy the reference to a
// temporary folder, put the fault in, run the self-test at scale 1, and expect the
// named check to fail. A check that cannot fail proves nothing.
//   node check-faults.mjs [CHECK,CHECK]   (needs Playwright with Chromium)
import { cpSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'fs';
import { execFileSync } from 'child_process';
import { tmpdir } from 'os';
import { join } from 'path';
import { fileURLToPath } from 'url';

const here = fileURLToPath(new URL('.', import.meta.url));
const faults = [
  { check: 'D3', file: 'src/display.js', what: 'mapping ignores the canvas offset in both directions',
    edits: [['(clientY - r.top)', '(clientY)'], ['r.top + y *', 'y *']] },
  { check: 'D5', file: 'src/app.js', what: 'document not grown when the canvas grows',
    edits: [['this.layers.grow(w, h);', ';']] },
  { check: 'R1', file: 'src/recording.js', what: 'timestamps rounded on save',
    edits: [['[s.x, s.y, s.pressure, s.t,', '[s.x, s.y, s.pressure, Math.round(s.t),']] },
  { check: 'B3', file: 'src/brush.js', what: 'pressure not interpolated between samples',
    edits: [['a.pressure + (s.pressure - a.pressure) * t', 'a.pressure']] },
  { check: 'B4', file: 'src/brush.js', what: 'a long input gap stamps an extra, larger dab',
    edits: [['    const a = this.last;\n', '    const a = this.last;\n    if (s.t - a.t > 20000) this.layers.stroke.stampDab(a.x, a.y, this.size * 2, this.color, \'max\');\n']] },
  { check: 'B6', file: 'src/brush.js', what: 'dabs spaced three diameters apart',
    edits: [['Math.max(0.5, this.spacing * this.diameterFor', 'Math.max(0.5, 3 * this.diameterFor']] },
  { check: 'I4', file: 'src/input.js', what: 'touch accepted',
    edits: [['touch: false', 'touch: true']] },
  { check: 'I5', file: 'src/input.js', what: 'any accepted pointer can take over during a stroke',
    edits: [['    if (this.drawing) return e.pointerId === this.owner;\n', '    if (this.drawing && e.pointerId === this.owner) return true;\n']] },
  { check: 'I14', file: 'src/app.js', what: 'predicted points treated as samples, so they are painted',
    edits: [['p => { this.predicted = p; }', 'p => { for (const q of p) this.queue.push({ ...q, phase: \'m\' }); }']] },
  { check: 'I14', file: 'src/app.js', what: 'the predicted path left on the overlay after the stroke ends',
    edits: [['const live = this.brush.active;', 'const live = true;']] },
  { check: 'I6', file: 'src/app.js', what: 'a cancelled stroke is committed',
    edits: [["{ this.recording = []; this.brush.cancel(); }", "{ this.recording = []; this.brush.end(); }"]] },
  { check: 'I7', file: 'src/input.js', what: 'lost pointer capture not handled',
    edits: [["canvas.addEventListener('lostpointercapture', e => this.#cancel(e));", '']] },
  { check: 'B9', file: 'src/brush.js', what: 'stroke blend adds dabs source-over instead of keeping the maximum',
    edits: [["[this.blend] ?? 'max'", "[this.blend] ?? 'over'"]] },
  { check: 'B11', file: 'src/surface.js', what: 'wash adds dabs source-over, ignoring each dab\'s cap',
    edits: [["else if (mode === 'wash') this.washPixel(i, r, g, b, a, c, rate);", "else if (mode === 'wash') this.blendPixel(i, r, g, b, a * rate, c);"]] },
  { check: 'B12', file: 'src/brush.js', what: 'auto spacing as a fixed fraction of the diameter, not k·√diameter',
    edits: [['return this.autoSpacingK * (d < 1 ? d : Math.sqrt(d));', 'return this.autoSpacingK * 0.15 * d;']] },
  { check: 'B13', file: 'src/surface.js', what: 'small dabs drawn with the 1-pixel ramp instead of their exact area',
    edits: [["export const SMALL_DAB = { from: 12, to: 16, off: false };", "export const SMALL_DAB = { from: 12, to: 16, off: true };"]] },
  { check: 'B10', file: 'src/brush.js', what: 'airbrush rate ignored',
    edits: [['if (!(this.airbrushRateHz > 0) || s.t === undefined) return;', 'return;']] },
  { check: 'I12', file: 'src/input.js', what: 'hovering locks ownership (the bug found with a real pen)',
    edits: [['    if (this.drawing) return e.pointerId === this.owner;\n    if (!this.#accepted(e)) return false;', '    if (this.owner !== null) return e.pointerId === this.owner;\n    if (!this.#accepted(e)) return false;']] },
  { check: 'I13', file: 'src/app.js', what: 'eraser bit ignored',
    edits: [["(s.buttons & 32) !== 0", "false"]] },
  { check: 'I8', file: 'src/input.js', what: 'no pressure fallback: a tip touching with only the barrel bit is not contact',
    edits: [[' || ev.pressure > 0;', ';']] },
  { check: 'I9', file: 'src/brush.js', what: 'the release sample is always drawn',
    edits: [['if (s && s.pressure > 0) this.add(s);', 'if (s) this.add(s);']] },
  { check: 'I10', file: 'src/app.js', what: 'Clear does not cancel the stroke in progress',
    edits: [['    this.queue.length = 0;\n    this.brush.cancel();\n', '']] },
  { check: 'I11', file: 'src/input.js', what: 'pointerleave not handled',
    edits: [["canvas.addEventListener('pointerleave', e => this.#leave(e));", '']] },
];

// node check-faults.mjs I5,I12   runs only the named checks' faults
const only = process.argv[2] ? new Set(process.argv[2].split(',')) : null;
let bad = 0;
for (const f of faults.filter(f => !only || only.has(f.check))) {
  const dir = mkdtempSync(join(tmpdir(), 'fault-'));
  cpSync(here, dir, { recursive: true });
  const path = join(dir, f.file);
  let src = readFileSync(path, 'utf8');
  for (const [from, to] of f.edits) {
    if (!src.includes(from)) throw new Error(`${f.check}: fault text not found in ${f.file}: ${from}`);
    src = src.replace(from, to);
  }
  writeFileSync(path, src);
  let out = '';
  try { out = execFileSync('node', [join(dir, 'run-selftest.mjs'), '1'], { encoding: 'utf8' }); }
  catch (e) { out = e.stdout ?? ''; }
  rmSync(dir, { recursive: true, force: true });
  const failed = [...out.matchAll(/^FAIL\s+(\S+)/gm)].map(m => m[1]);
  const ok = failed.includes(f.check);
  if (!ok) bad++;
  console.log(`${ok ? 'OK  ' : 'MISS'}  ${f.check}  fault: ${f.what}  → failed: ${failed.join(', ') || 'none'}`);
}
process.exit(bad ? 1 : 0);
