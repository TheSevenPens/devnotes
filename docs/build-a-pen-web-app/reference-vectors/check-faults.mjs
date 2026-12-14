// Confirms the checks can fail: puts known mistakes into a copy of the reference one at a
// time and expects the named check to fail.   node check-faults.mjs
import { mkdtempSync, readFileSync, writeFileSync, cpSync, rmSync } from 'fs';
import { execFileSync } from 'child_process';
import { tmpdir } from 'os';
import { join } from 'path';
import { fileURLToPath } from 'url';

const here = fileURLToPath(new URL('.', import.meta.url));
const faults = [
  { check: 'VS1', file: 'src/fit.js', what: 'no corners found: every corner rounded off',
    edits: [['const cut = [0, ...corners(pts), pts.length - 1]', 'const cut = [0, pts.length - 1]']] },
  { check: 'VS2', file: 'src/bezier.js', what: 'splitting by halving the control polygon instead of de Casteljau',
    edits: [['const e = lerp(a, b, t), f = lerp(b, d, t), m = lerp(e, f, t);', 'const e = lerp(a, b, 0.5), f = lerp(b, d, 0.5), m = lerp(e, f, t);']] },
  { check: 'VS3', file: 'src/stroke.js', what: 'pieces laid out afresh, their dabs counted from their own start',
    edits: [['  return { ...st, closed: false, anchors };\n}', '  return measure({ ...st, closed: false, anchors });\n}']] },
  { check: 'VS4', file: 'src/edit.js', what: 'dab distances measured again after moving an anchor',
    edits: [['const out = { ...st, anchors };', 'const out = measure({ ...st, anchors });']] },
  { check: 'VS5', file: 'src/stroke.js', what: 'scatter from Math.random() instead of the seed',
    edits: [['export const rand = (seed, k, j) => mix32(', 'export const rand = (seed, k, j) => Math.random() + 0 * mix32(']] },
  { check: 'VE1', file: 'src/erase.js', what: 'touching the ink counts, not just the centre line',
    edits: [['const hit = distToPath(cl[i].p, path) <= R;', 'const hit = distToPath(cl[i].p, path) <= R + st.size / 2;']] },
  { check: 'VE2', file: 'src/erase.js', what: 'crossings never found',
    edits: [['const cuts = spanCuts(st, crossings(st, barriers), hits);', 'const cuts = spanCuts(st, [], hits);']] },
  { check: 'VE4', file: 'src/erase.js', what: 'a stroke crossing itself not counted',
    edits: [['for (const h of hit(A, A)) {', 'for (const h of []) {']] },
  { check: 'VE5', file: 'src/erase.js', what: 'the edges of the touched part not refined (taken at the nearest point of the centre line)',
    edits: [['const edge = (a, b) => { for (let i = 0; i < 30; i++)', 'const edge = (a, b) => { for (let i = 0; i < 0; i++)']] },
  { check: 'VE6', file: 'src/erase.js', what: 'each step of the swipe worked out from what the steps before it left',
    edits: [["{ barriers = strokes, snapshot = true } = {}", "{ barriers = strokes, snapshot = false } = {}"]] },
  { check: 'VE8', file: 'src/erase.js', what: 'an end resting on a line not counted as a stop',
    edits: [['export const END_ON = 0.5;', 'export const END_ON = -1;']] },
  { check: 'VE9', file: 'src/erase.js', what: 'crossings taken from the flattened lines, not made exact on the curves',
    edits: [['const [sa, sb] = refine(st, h.sa, b, h.sb);', 'const [sa, sb] = [h.sa, h.sb];']] },
  { check: 'VE7', file: 'src/erase.js', what: 'the scope ignored: only the current layer stops the eraser',
    edits: [['const cuts = spanCuts(st, crossings(st, barriers), hits);', 'const cuts = spanCuts(st, crossings(st, strokes), hits);']] },
  { check: 'ED1', file: 'src/edit.js', what: 'quarter-arcs with handles of half the radius',
    edits: [['const k = 0.5522847498;', 'const k = 0.5;']] },
  { check: 'ED2', file: 'src/edit.js', what: 'Connect ignores which end of the second stroke was chosen',
    edits: [["Q = b.end === 'start' ? Bs : reverse(Bs);", 'Q = Bs;']] },
  { check: 'ED3', file: 'src/edit.js', what: 'Simplify refits at a tiny tolerance',
    edits: [['const f = fitStroke(pts, { tolerance, pressureTolerance: 0.08 });', 'const f = fitStroke(pts, { tolerance: 0.05, pressureTolerance: 0.08 });']] },
  { check: 'ED4', file: 'src/edit.js', what: 'the fill spreads to diagonal neighbours, slipping through the wall\'s diagonal steps',
    edits: [['for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {', 'for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1], [x + 1, y + 1], [x - 1, y - 1], [x + 1, y - 1], [x - 1, y + 1]]) {']] },
];

let bad = 0;
for (const f of faults) {
  const dir = mkdtempSync(join(tmpdir(), 'vectors-fault-'));
  cpSync(here, dir, { recursive: true });
  const path = join(dir, f.file);
  let src = readFileSync(path, 'utf8');
  for (const [from, to] of f.edits) { if (!src.includes(from)) throw new Error(`${f.check}: fault text not found in ${f.file}: ${from}`); src = src.replace(from, to); }
  writeFileSync(path, src);
  let out = '';
  try { out = execFileSync('node', [join(dir, 'test.mjs')], { encoding: 'utf8', timeout: 300000 }); } catch (e) { out = (e.stdout ?? '') + (e.stderr ?? ''); }
  rmSync(dir, { recursive: true, force: true });
  const failed = [...out.matchAll(/^FAIL\s+(\S+)/gm)].map(m => m[1]);
  const crashed = !/passed$/m.test(out);
  const ok = failed.includes(f.check);
  if (!ok) bad++;
  console.log(`${ok ? 'OK  ' : 'MISS'}  ${f.check}  fault: ${f.what}  → failed: ${failed.join(', ') || (crashed ? 'crashed' : 'none')}`);
}
process.exit(bad ? 1 : 0);
