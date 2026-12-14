// Confirms the checks can fail: puts known mistakes into a copy of the reference one at a
// time and expects the named check to fail.   node check-faults.mjs
import { mkdtempSync, readFileSync, writeFileSync, cpSync, rmSync } from 'fs';
import { execFileSync } from 'child_process';
import { tmpdir } from 'os';
import { join } from 'path';
import { fileURLToPath } from 'url';

const here = fileURLToPath(new URL('.', import.meta.url));
const faults = [
  { check: 'SE1', file: 'src/selection.js', what: 'rectangle edges all or nothing',
    edits: [['out.m[y * w + x] = cx * cy;', 'out.m[y * w + x] = cx * cy > 0 ? 1 : 0;']] },
  { check: 'SE2', file: 'src/selection.js', what: 'the even-odd rule used for every lasso',
    edits: [["return rule === 'evenodd' ? crossings % 2 === 1 : wind !== 0;", 'return crossings % 2 === 1;']] },
  { check: 'SE3', file: 'src/selection.js', what: 'invert that changes nothing',
    edits: [['export const invert = a => ({ ...a, m: a.m.map(v => 1 - v) });', 'export const invert = a => ({ ...a, m: a.m.map(v => v) });']] },
  { check: 'TR5', file: 'src/transform.js', what: 'a flip one pixel off (x → w − x, not w − 1 − x): flipping twice still gives the original',
    edits: [['return [a, b, c, d, px + dx - a * px - c * py, py + dy - b * px - d * py];', 'return [a, b, c, d, px + dx - a * px - c * py - (flipH ? 1 : 0), py + dy - b * px - d * py - (flipV ? 1 : 0)];']] },
  { check: 'FL5', file: 'src/selection.js', what: 'growing works tile by tile and stops at tile edges, as if each 64 px tile were the whole picture',
    edits: [['const s = X < 0 || Y < 0 || X >= a.w || Y >= a.h ? 0 : a.m[Y * a.w + X];', 'const s = X < 0 || Y < 0 || X >= a.w || Y >= a.h || X >> 6 !== x >> 6 || Y >> 6 !== y >> 6 ? 0 : a.m[Y * a.w + X];']] },
  { check: 'SE4', file: 'src/selection.js', what: 'painting ignores the selection',
    edits: [['const a = coverage[i] * (sel ? sel.m[i] : 1);', 'const a = coverage[i];']] },
  { check: 'SE5', file: 'src/selection.js', what: 'the magic wand always takes every match',
    edits: [['if (contiguous) {', 'if (false) {']] },
  { check: 'TR1', file: 'src/transform.js', what: 'nearest sampling that rounds instead of taking the pixel the point is in',
    edits: [['const x = Math.floor(u), y = Math.floor(v); for', 'const x = Math.round(u), y = Math.round(v); for']] },
  { check: 'TR2', file: 'src/transform.js', what: 'no warning of what will be cut off',
    edits: [['if (u < 0 || v < 0 || u >= fl.w || v >= fl.h) out += al;', '']] },
  { check: 'TR4', file: 'src/transform.js', what: 'bilinear resampling of straight (not premultiplied) colour',
    edits: [['  if (mode === \'bilinear\') {\n', "  if (mode === 'bilinear') {\n    const g0 = get; const get2 = (x, y, ch) => ch === 3 ? g0(x, y, 3) : (g0(x, y, 3) > 0 ? g0(x, y, ch) / g0(x, y, 3) : 0);\n    for (let ch = 0; ch < 4; ch++) out[ch] = (get2(x0, y0, ch) * (1 - fx) + get2(x0 + 1, y0, ch) * fx) * (1 - fy) + (get2(x0, y0 + 1, ch) * (1 - fx) + get2(x0 + 1, y0 + 1, ch) * fx) * fy;\n    for (let ch = 0; ch < 3; ch++) out[ch] *= out[3];\n    return out;\n"]] },
  { check: 'FL1', file: 'src/fill.js', what: 'tolerance ignored',
    edits: [['matches(ref, i * 4, seed, tolerance)', 'matches(ref, i * 4, seed, 255)']] },
  { check: 'FL2', file: 'src/fill.js', what: 'gaps never closed',
    edits: [['if (closeGaps > 0) {', 'if (false) {']] },
  { check: 'FL3', file: 'src/fill.js', what: 'expand ignored',
    edits: [['const grown = expand > 0 ? grow(out, expand) : out;', 'const grown = out;']] },
  { check: 'FL4', file: 'src/fill.js', what: 'the fill ignores the selection',
    edits: [['if (selection) for', 'if (false) for']] },
];

let bad = 0;
for (const f of faults) {
  const dir = mkdtempSync(join(tmpdir(), 'selections-fault-'));
  cpSync(here, dir, { recursive: true });
  const path = join(dir, f.file);
  let src = readFileSync(path, 'utf8');
  for (const [from, to] of f.edits) { if (!src.includes(from)) throw new Error(`${f.check}: fault text not found in ${f.file}: ${from}`); src = src.replace(from, to); }
  writeFileSync(path, src);
  let out = '';
  try { out = execFileSync('node', [join(dir, 'test.mjs')], { encoding: 'utf8' }); } catch (e) { out = (e.stdout ?? '') + (e.stderr ?? ''); }
  rmSync(dir, { recursive: true, force: true });
  const failed = [...out.matchAll(/^FAIL\s+(\S+)/gm)].map(m => m[1]);
  const crashed = !/passed$/m.test(out);
  const ok = failed.includes(f.check);
  if (!ok) bad++;
  console.log(`${ok ? 'OK  ' : 'MISS'}  ${f.check}  fault: ${f.what}  → failed: ${failed.join(', ') || (crashed ? 'crashed' : 'none')}`);
}
process.exit(bad ? 1 : 0);
