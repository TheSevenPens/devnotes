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
    edits: [['const cut = [0, ...corners(pts, { reach: Math.max(4, 3 * quantum) }), pts.length - 1]', 'const cut = [0, pts.length - 1]']] },
  { check: 'VS2', file: 'src/bezier.js', what: 'splitting by halving the control polygon instead of de Casteljau',
    edits: [['const e = lerp(a, b, t), f = lerp(b, d, t), m = lerp(e, f, t);', 'const e = lerp(a, b, 0.5), f = lerp(b, d, 0.5), m = lerp(e, f, t);']] },
  { check: 'VS3', file: 'src/stroke.js', what: 'pieces laid out afresh, their dabs counted from their own start',
    edits: [['p: pressureAt(st, s), d: dabDistanceAt(st, s) })', 'p: pressureAt(st, s), d: dabDistanceAt(st, s) - dabDistanceAt(st, s0) })']] },
  { check: 'VS4', file: 'src/edit.js', what: 'dab distances measured again after moving an anchor',
    edits: [['const out = { ...st, anchors };', 'const out = measure({ ...st, anchors });']] },
  { check: 'VS5', file: 'src/stroke.js', what: 'scatter from Math.random() instead of the seed',
    edits: [['export const rand = (seed, k, j) => mix32(', 'export const rand = (seed, k, j) => Math.random() + 0 * mix32(']] },
  { check: 'VS6', file: 'src/fit.js', what: 'no smoothing of the staircase from zoomed-out input',
    edits: [['const P = quantum > 0 ? destair(pts.slice(a, b + 1), 1.5 * quantum) : pts.slice(a, b + 1);', 'const P = pts.slice(a, b + 1);']] },
  { check: 'VS6', file: 'src/fit.js', what: 'least squares with an absolute guard and no cap on handle length',
    edits: [['if (!(det > 1e-3 * c00 * c11)) return third();', 'if (!(Math.abs(det) > 1e-12)) return third();'],
            ['  al = Math.min(al, 0.85 * run); ar = Math.min(ar, 0.85 * run);\n  if (al + ar > 1.3 * run) { const k = 1.3 * run / (al + ar); al *= k; ar *= k; }\n', '']] },
  { check: 'VS7', file: 'src/stroke.js', what: 'one spacing for the whole stroke, from its full-pressure size',
    edits: [['const need = Math.min(LEVELS,', 'const need = 0 * Math.min(LEVELS,']] },
  { check: 'VE1', file: 'src/erase.js', what: 'touching the ink counts, not just the centre line',
    edits: [['const hit = distToPath(cl[i].p, path) <= R;', 'const hit = distToPath(cl[i].p, path) <= R + st.size / 2;']] },
  { check: 'VE2', file: 'src/erase.js', what: 'crossings never found',
    edits: [['    const lines = crossingsWithLines(st, barriers);\n', '    const lines = [];\n']] },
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
  { check: 'VE10', file: 'src/erase.js', what: 'trimmed ends keep their round end, unclipped',
    edits: [['if (lines) { p.clipStart = clipAt(st, lines, a, 1) ?? p.clipStart; p.clipEnd = clipAt(st, lines, b, -1) ?? p.clipEnd; }', '']] },
  { check: 'VE10', file: 'src/stroke.js', what: 'the clip applied to every dab of the stroke, not just those near the trimmed end',
    edits: [['const ce = !st.closed && st.clipEnd && d1 - d.d <= reach ? st.clipEnd : null;', 'const ce = !st.closed && st.clipEnd ? st.clipEnd : null;']] },
  { check: 'VE11', file: 'src/erase.js', what: 'a stroke reported changed whenever the eraser touches it',
    edits: [['if (!s.erased[j] && hits.some(', 'if (hits.some(']] },
  { check: 'VE7', file: 'src/erase.js', what: 'the scope ignored: only the current layer stops the eraser',
    edits: [['    const lines = crossingsWithLines(st, barriers);\n', '    const lines = crossingsWithLines(st, strokes);\n']] },
  { check: 'ED1', file: 'src/edit.js', what: 'quarter-arcs with handles of half the radius',
    edits: [['const k = 0.5522847498;', 'const k = 0.5;']] },
  { check: 'ED2', file: 'src/edit.js', what: 'Connect ignores which end of the second stroke was chosen',
    edits: [["Q = b.end === 'start' ? Bs : reverse(Bs);", 'Q = Bs;']] },
  { check: 'ED3', file: 'src/edit.js', what: 'Simplify refits at a tiny tolerance',
    edits: [['const f = fitStroke(pts, { tolerance, pressureTolerance: 0.08 });', 'const f = fitStroke(pts, { tolerance: 0.05, pressureTolerance: 0.08 });']] },
  { check: 'ED4', file: 'src/edit.js', what: 'the fill spreads to diagonal neighbours, slipping through the wall\'s diagonal steps',
    edits: [['for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {', 'for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1], [x + 1, y + 1], [x - 1, y - 1], [x + 1, y - 1], [x - 1, y + 1]]) {']] },
  { check: 'VE12', file: 'src/erase.js', what: 'lines running along each other counted as crossing wherever rounding says so',
    edits: [['inside(sb, nb, b.closed) && !runsAlong(st, sa, b, sb))', 'inside(sb, nb, b.closed))']] },
  { check: 'VE13', file: 'src/erase.js', what: 'a crossing at a closed stroke\'s seam counted twice (at s = 0 and at s = n)',
    edits: [['if (st.closed) for (const c of out) c.s = ((c.s % n) + n) % n;', ''],
            ['if (st.closed && kept.length > 1 && total - lengthTo(st, kept.at(-1).s) + lengthTo(st, kept[0].s) <= 1e-6) kept.pop();', '']] },
  { check: 'VE14', file: 'src/erase.js', what: 'crossings near the joins between flattened chords missed',
    edits: [['if (t < 0 || t > 1 || u < 0 || u > 1) continue;', 'if (t < 0.02 || t > 0.98 || u < 0 || u > 1) continue;']] },
  { check: 'VE15', file: 'src/erase.js', what: 'a centre line exactly at the eraser\'s edge not counted as touched',
    edits: [['const inside = s => distToPath(pointAt(st, s), path) <= R;', 'const inside = s => distToPath(pointAt(st, s), path) < R;'],
            ['const hit = distToPath(cl[i].p, path) <= R;', 'const hit = distToPath(cl[i].p, path) < R;']] },
  { check: 'VS8', file: 'src/stroke.js', what: 'a tap drawn like any stroke: a zero-length line, so no dabs at all',
    edits: [['if (!st.closed && from === 0 && st.anchors.every(', 'if (false && st.anchors.every(']] },
  { check: 'VS9', file: 'src/edit.js', what: 'reverse turns the original stroke round in place (undo then holds the edited stroke)',
    edits: [['const anchors = st.anchors.slice().reverse().map(', 'const anchors = st.anchors.reverse().map(']] },
  { check: 'VS10', file: 'src/stroke.js', what: 'positions past the ends of an open stroke not clamped',
    edits: [['w = st.closed ? ((s % n) + n) % n : Math.min(Math.max(s, 0), n);', 'w = st.closed ? ((s % n) + n) % n : s;']] },
  { check: 'VS11', file: 'src/bezier.js', what: 'arc length from one fixed 16-point quadrature, never halved',
    edits: [['if (depth >= 16 || Math.abs(l + r - whole)', 'if (depth >= 0 || Math.abs(l + r - whole)']] },
  { check: 'VS12', file: 'src/stroke.js', what: 'dabs drawn 2% bigger than engine 1 drew them',
    edits: [['r: (st.size / 2) * pressureAt(st, i + t), a:', 'r: 1.02 * (st.size / 2) * pressureAt(st, i + t), a:']] },
  { check: 'ED2', file: 'src/edit.js', what: 'a stroke\'s end joined to its own start left open',
    edits: [['const joined = measure({ ...A, anchors, closed: true, clipStart: null, clipEnd: null });', 'const joined = measure({ ...A, anchors, closed: false, clipStart: null, clipEnd: null });']] },
  { check: 'ED3', file: 'src/edit.js', what: 'Simplify refits only the first four fifths of the stroke (close to the original one way, not the other)',
    edits: [['const pts = centreLine(st, 0.5).map(', 'const pts = centreLine(st, 0.5).filter((q, i, a) => i < 0.8 * a.length).map(']] },
  { check: 'ED5', file: 'src/edit.js', what: 'Simplify gives the new stroke one even pressure',
    edits: [['p: pressureAt(st, q.s) }));', 'p: 0.5 }));']] },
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
