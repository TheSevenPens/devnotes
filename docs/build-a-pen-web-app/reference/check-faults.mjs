// Confirms that checks can fail: for each known fault, copy the reference to a
// temporary folder, put the fault in, run the self-test at scale 1, and expect the
// named check to fail. A check that cannot fail proves nothing.
//   node check-faults.mjs            (needs Playwright with Chromium)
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
  { check: 'I5', file: 'src/input.js', what: 'moves from any pointer accepted during a stroke',
    edits: [['if (drawing ? e.pointerId !== this.activePointer : !this.#accepted(e)) return;', '']] },
  { check: 'I6', file: 'src/app.js', what: 'a cancelled stroke is committed',
    edits: [['this.brush.cancel();', 'this.brush.end();']] },
  { check: 'I7', file: 'src/input.js', what: 'lost pointer capture not handled',
    edits: [["canvas.addEventListener('lostpointercapture', e => this.#cancel(e));", '']] },
];

let bad = 0;
for (const f of faults) {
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
