// Confirms the checks can fail: puts known mistakes into a copy of the reference one at a
// time and expects the named check to fail.   node check-faults.mjs
import { mkdtempSync, readFileSync, writeFileSync, cpSync, rmSync } from 'fs';
import { execFileSync } from 'child_process';
import { tmpdir } from 'os';
import { join } from 'path';
import { fileURLToPath } from 'url';

const here = fileURLToPath(new URL('.', import.meta.url));
const faults = [
  { check: 'BM1', file: 'src/blend.js', what: 'screen without the product term',
    edits: [['const screen = (cb, cs) => cb + cs - cb * cs;', 'const screen = (cb, cs) => Math.min(1, cb + cs);']] },
  { check: 'BM1', file: 'src/blend.js', what: 'colour dodge dividing by the source instead of by its complement',
    edits: [['Math.min(1, cb / (1 - cs))', 'Math.min(1, cb / cs)']] },
  { check: 'BM5', file: 'src/composite.js', what: 'mask strength as mask / 256, so a full mask still dims a little',
    edits: [['let m = node.mask && node.maskEnabled !== false ? node.mask[i] / 255 : 1;', 'let m = node.mask && node.maskEnabled !== false ? node.mask[i] / 256 : 1;']] },
  { check: 'BM2', file: 'src/composite.js', what: 'the (1 − αb) term left out, so blending ignores a transparent backdrop',
    edits: [['mixed = [(1 - ba) * cs[0] + ba * B[0], (1 - ba) * cs[1] + ba * B[1], (1 - ba) * cs[2] + ba * B[2]];', 'mixed = B;']] },
  { check: 'BM3', file: 'src/blend.js', what: 'luminosity as a plain average of the channels',
    edits: [['export const lum = ([r, g, b]) => 0.3 * r + 0.59 * g + 0.11 * b;', 'export const lum = ([r, g, b]) => (r + g + b) / 3;']] },
  { check: 'BM4', file: 'src/composite.js', what: 'colours mixed in linear light (gamma 2.2) instead of as stored',
    edits: [['pic[q] = sa * mixed[0] + k * pic[q]; pic[q + 1] = sa * mixed[1] + k * pic[q + 1];',
             'const L = v => v ** 2.2, S = v => v ** (1 / 2.2); pic[q] = S(sa * L(mixed[0]) + k * L(pic[q])); pic[q + 1] = S(sa * L(mixed[1]) + k * L(pic[q + 1]));']] },
  { check: 'GM1', file: 'src/composite.js', what: 'every group treated as pass-through',
    edits: [['else if (c.isolated) {', 'else if (false) {']] },
  { check: 'GM2', file: 'src/composite.js', what: 'clipped layers not limited to their base\'s paint',
    edits: [['if (o.base) sa *= baseAlpha ? baseAlpha[i] : 0;', '']] },
  { check: 'GM2', file: 'src/composite.js', what: 'an adjustment treated as a clipping base',
    edits: [["const canBase = k.kind === 'layer' || (k.kind === 'group' && k.isolated);", 'const canBase = true;']] },
  { check: 'GM3', file: 'src/composite.js', what: 'masks ignored',
    edits: [['let m = node.mask && node.maskEnabled !== false ? node.mask[i] / 255 : 1;', 'let m = 1;']] },
  { check: 'GM3', file: 'src/composite.js', what: 'the eraser on a mask reveals instead of hiding',
    edits: [['(s.erase ? 0 : s.grey) * a + m * (1 - a)', '(s.erase ? 1 : s.grey) * a + m * (1 - a)'],
            ['(s.erase ? 0 : s.grey) * a + node.mask[i] / 255 * (1 - a)', '(s.erase ? 1 : s.grey) * a + node.mask[i] / 255 * (1 - a)']] },
  { check: 'GM4', file: 'src/composite.js', what: 'painting on a mask not shown until the stroke is committed',
    edits: [['      if (a > 0) m = (s.erase ? 0 : s.grey) * a + m * (1 - a);', '']] },
  { check: 'GM5', file: 'src/composite.js', what: 'resuming one operation after the painted node instead of at it',
    edits: [['const from = at < 0 ? ops.length : at;', 'const from = at < 0 ? ops.length : at + 1;']] },
  { check: 'GM6', file: 'src/composite.js', what: 'a cache kept at too low a precision (6 bits)',
    edits: [['out[i] = Math.round(a[i] * 255) / 255;', 'out[i] = Math.round(a[i] * 63) / 63;']] },
  { check: 'AJ1', file: 'src/adjust.js', what: 'hue turned the wrong way',
    edits: [['h = (((h + (adj.hue ?? 0)) % 360) + 360) % 360;', 'h = (((h - (adj.hue ?? 0)) % 360) + 360) % 360;']] },
  { check: 'AJ2', file: 'src/composite.js', what: 'an adjustment in a group applied to the whole picture below it',
    edits: [['        const pic = state.stack.at(-1), w = r.x1 - r.x0;\n', '        const pic = state.stack[0], w = r.x1 - r.x0;\n']] },
  { check: 'AJ3', file: 'src/composite.js', what: 'an adjustment\'s mask ignored',
    edits: [['let k = node.opacity * this.#maskAt(node, x, y);', 'let k = node.opacity;']] },
];

let bad = 0;
for (const f of faults) {
  const dir = mkdtempSync(join(tmpdir(), 'compositing-fault-'));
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
