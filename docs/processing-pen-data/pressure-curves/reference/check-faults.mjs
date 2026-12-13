// Confirms the checks can fail: copies the reference (and the guide modules it imports)
// to a temporary folder, puts one known mistake in, runs the self-test at scale 1, and
// expects the named check to fail.   node check-faults.mjs [CHECK,CHECK]
import { cpSync, mkdtempSync, readFileSync, writeFileSync, rmSync, mkdirSync } from 'fs';
import { execFileSync } from 'child_process';
import { tmpdir } from 'os';
import { join } from 'path';
import { fileURLToPath } from 'url';

const docs = fileURLToPath(new URL('../../..', import.meta.url));
const faults = [
  { check: 'C2', file: 'src/curves.js', what: 'no dead zone in the endpoints curve', edits: [['if (!(p > low)) return 0;', 'if (!(p > 0)) return 0;']] },
  { check: 'C2', file: 'src/curves.js', what: 'bend applied the wrong way round', edits: [['return Math.pow(t, Math.pow(4, -bend));', 'return Math.pow(t, Math.pow(4, bend));']] },
  { check: 'C3', file: 'src/curves.js', what: '"no ink below the range" ignored', edits: [["if (below === 'cut' && !(p >= inLow)) return 0;", '']] },
  { check: 'C3', file: 'src/curves.js', what: 'softened corners that start at the wrong value', edits: [['if (t < w) return hermite(t / w, outLow, 0, f(w), slope(w) * w);', 'if (t < w) return hermite(t / w, 0, 0, f(w), slope(w) * w);']] },
  { check: 'C4', file: 'src/curves.js', what: 'sigmoid not rescaled to pass through its ends', edits: [['u = (g(t) - g(0)) / (g(1) - g(0));', 'u = g(t);']] },
  { check: 'C5', file: 'src/curves.js', what: 'smooth points that overshoot (plain averaged tangents, no limit)', edits: [['if (r > 9) {', 'if (false) {'], ['m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;', 'm[i] = (d[i - 1] + d[i]) / 2;'], ["if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }", '']] },
  { check: 'C6', file: 'src/curves.js', what: 'handles allowed past the neighbouring anchor', edits: [['v.outX = next ? Math.max(v.x, Math.min(next.x, v.outX ?? v.x)) : v.x;', 'v.outX = next ? (v.outX ?? v.x) : v.x;']] },
  { check: 'C6', file: 'src/curves.js', what: '"never decrease" not enforced on handles', edits: [['if (next) v.outY = Math.max(v.y, Math.min(next.y, v.outY));', '']] },
  { check: 'C7', file: 'src/curves.js', what: 'inverse bisection searching the wrong way', edits: [['if (curveAt(settings, mid) < y) lo = mid; else hi = mid;', 'if (curveAt(settings, mid) < y) hi = mid; else lo = mid;']] },
  { check: 'C9', file: 'src/stroke.js', what: 'the dead zone still draws a thin line', edits: [['if (!(d.diameter > 0)) continue;', ''], ['diameter: maxWidth * output', 'diameter: Math.max(1, maxWidth * output)']] },
  { check: 'C10', file: 'src/stroke.js', what: 'the stroke drawn with raw pressure, ignoring the curve', edits: [['const output = curveAt(curve, input);', 'const output = input;']] },
  { check: 'E1', file: 'index.html', what: 'a wide, shallow plot', edits: [['#editorBox { width: 260px; aspect-ratio: 1;', '#editorBox { width: 260px; aspect-ratio: 2.6;']] },
  { check: 'E2', file: 'src/editor.js', what: 'endpoint nodes allowed to cross', edits: [["if (id === 'low') c.low = Math.min(x, c.high - GAP); else c.high = Math.max(x, c.low + GAP);", "if (id === 'low') c.low = x; else c.high = x;"]] },
  { check: 'E3', file: 'src/editor.js', what: 'points allowed to pass their neighbours', edits: [['pts[i] = { x: Math.min(hi, Math.max(lo, x)), y };', 'pts[i] = { x, y };']] },
  { check: 'E3', file: 'src/editor.js', what: 'dragging a point off the plot does not remove it', edits: [["if (outside && e.type === 'pointerup' && typeof id === 'number') this.removeNode(id);", '']] },
  { check: 'E4', file: 'src/editor.js', what: 'handle drags not kept well behaved', edits: [['c.anchors = normalizeAnchors(A, { monotonic: this.monotonic });\n    }', 'c.anchors = A;\n    }']] },
  { check: 'E5', file: 'src/editor.js', what: 'Shift ignored for arrow keys', edits: [['const step = e.shiftKey ? 0.1 : 0.01;', 'const step = 0.01;']] },
  { check: 'E7', file: 'index.html', what: 'Reset does nothing', edits: [["$('reset').onclick = () => {", "$('reset').onclick = () => { return;"]] },
];

const only = process.argv[2] ? new Set(process.argv[2].split(',')) : null;
let bad = 0;
for (const f of faults.filter(f => !only || only.has(f.check))) {
  const dir = mkdtempSync(join(tmpdir(), 'curve-fault-'));
  mkdirSync(join(dir, 'build-a-pen-web-app'));
  cpSync(join(docs, 'build-a-pen-web-app', 'reference'), join(dir, 'build-a-pen-web-app', 'reference'), { recursive: true });
  cpSync(join(docs, 'processing-pen-data', 'pressure-curves', 'reference'), join(dir, 'processing-pen-data', 'pressure-curves', 'reference'), { recursive: true });
  const path = join(dir, 'processing-pen-data', 'pressure-curves', 'reference', f.file);
  let src = readFileSync(path, 'utf8');
  for (const [from, to] of f.edits) {
    if (!src.includes(from)) throw new Error(`${f.check}: fault text not found in ${f.file}: ${from}`);
    src = src.replace(from, to);
  }
  writeFileSync(path, src);
  let out = '';
  try { out = execFileSync('node', [join(dir, 'processing-pen-data', 'pressure-curves', 'reference', 'run-selftest.mjs'), '1'], { encoding: 'utf8' }); }
  catch (e) { out = e.stdout ?? ''; }
  rmSync(dir, { recursive: true, force: true });
  const failed = [...out.matchAll(/^FAIL\s+(\S+)/gm)].map(m => m[1]);
  const ok = failed.includes(f.check);
  if (!ok) bad++;
  console.log(`${ok ? 'OK  ' : 'MISS'}  ${f.check}  fault: ${f.what}  → failed: ${failed.join(', ') || 'none'}`);
}
process.exit(bad ? 1 : 0);
