// Confirms the checks can fail: puts known mistakes into a copy of the reference one at a
// time and expects the named check to fail.   node check-faults.mjs
import { mkdtempSync, readFileSync, writeFileSync, cpSync, rmSync } from 'fs';
import { execFileSync } from 'child_process';
import { tmpdir } from 'os';
import { join } from 'path';
import { fileURLToPath } from 'url';

const here = fileURLToPath(new URL('.', import.meta.url));
const faults = [
  { check: 'SM1', file: 'src/smudge.js', what: 'the strength of each dab ignored',
    edits: [['const k = strength * cover(x, y, r, px, py);', 'const k = cover(x, y, r, px, py);']] },
  { check: 'SM2', file: 'src/smudge.js', what: 'nothing carried from dab to dab (length ignored)',
    edits: [['this.carried[i] = fresh[i] + (this.carried[i] - fresh[i]) * this.length;', 'this.carried[i] = fresh[i];']] },
  { check: 'SM2', file: 'src/smudge.js', what: 'paint picked up after the dab is put down, tying length to strength',
    edits: [['const fresh = this.#sample(x, y);                // before this dab changes anything', 'let fresh;'],
            ['    for (let i = 0; i < fresh.length; i++) this.carried[i] = fresh[i] + (this.carried[i] - fresh[i]) * this.length;\n  }', '    fresh = this.#sample(x, y);\n    for (let i = 0; i < fresh.length; i++) this.carried[i] = fresh[i] + (this.carried[i] - fresh[i]) * this.length;\n  }']] },
  { check: 'SM3', file: 'src/smudge.js', what: 'color moved without its alpha',
    edits: [['for (let ch = 0; ch < 4; ch++) l.px[q + ch] = l.px[q + ch] + (this.carried[c + ch] * 255 - l.px[q + ch]) * k;', 'for (let ch = 0; ch < 3; ch++) l.px[q + ch] = l.px[q + ch] + (this.carried[c + ch] * 255 - l.px[q + ch]) * k;']] },
  { check: 'SM4', file: 'src/smudge.js', what: 'sampling all layers ignored',
    edits: [["this.sample === 'all' ? this.source[q + ch] : l.px[q + ch] / 255", 'l.px[q + ch] / 255']] },
  { check: 'SM5', file: 'src/smudge.js', what: "the blender's color never mixed in",
    edits: [['if (this.blend > 0) {', 'if (false) {']] },
  { check: 'SM6', file: 'src/smudge.js', what: 'dulling mode ignored: the patch is carried as it is',
    edits: [["if (this.mode === 'dulling') {", "if (false) {"]] },
  { check: 'DY1', file: 'src/dynamics.js', what: 'a pairing that replaces the setting instead of scaling it',
    edits: [['else out[setting] = (base[setting] ?? 1) * v;', 'else out[setting] = v;']] },
  { check: 'DY5', file: 'src/dynamics.js', what: 'each pairing applied to the base value in turn, so the last one on a setting wins',
    edits: [['(values[setting] ??= []).push(curveAt(inp[input], curve));', 'values[setting] = [curveAt(inp[input], curve)];']] },
  { check: 'DY2', file: 'src/dynamics.js', what: "speed timed by frames instead of by the samples' timestamps",
    edits: [['((t - this.last.t) / 1000)', '(1 / 60)']] },
  { check: 'DY3', file: 'src/dynamics.js', what: 'tilt direction not turned by the view',
    edits: [['const a = azimuth - angle, ', 'const a = azimuth, ']] },
  { check: 'DY4', file: 'src/dynamics.js', what: 'the random input from Math.random, so replays differ',
    edits: [['export function seeded(seed = 1) {\n  return () => {', 'export function seeded(seed = 1) {\n  return () => Math.random(); return () => {']] },
  { check: 'TP1', file: 'src/tips.js', what: 'tips always read at level 0, however small the dab',
    edits: [['const footprint = mip ? tip.w / sw : 1;', 'const footprint = 1;']] },
  { check: 'ST1', file: 'src/stabiliser.js', what: "the string's length ignored: the brush follows the pen exactly",
    edits: [['if (d <= this.distance) return [];', ''], ['const k = (d - this.distance) / d;', 'const k = 1;']] },
  { check: 'ST2', file: 'src/stabiliser.js', what: 'no catch-up when the pen lifts',
    edits: [['if (!this.catchUp || !this.pen || !this.brush) return [];', 'if (true) return [];']] },
  { check: 'SY1', file: 'src/symmetry.js', what: 'a mirrored copy turned instead of flipped',
    edits: [['twist: (360 - (d.twist ?? 0)) % 360, flip: !d.flip });', 'twist: (360 - (d.twist ?? 0)) % 360, flip: d.flip });']] },
  { check: 'SY2', file: 'src/symmetry.js', what: 'twist not mirrored',
    edits: [['twist: (360 - (d.twist ?? 0)) % 360, flip: !d.flip });', 'twist: d.twist, flip: !d.flip });']] },
];

let bad = 0;
for (const f of faults) {
  const dir = mkdtempSync(join(tmpdir(), 'brushes-fault-'));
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
