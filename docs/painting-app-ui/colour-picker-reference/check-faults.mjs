// Confirms the checks can fail: puts known mistakes back one at a time.   node check-faults.mjs
import { cpSync, mkdtempSync, readFileSync, writeFileSync, rmSync, mkdirSync } from 'fs';
import { execFileSync } from 'child_process';
import { tmpdir } from 'os';
import { join } from 'path';
import { fileURLToPath } from 'url';

const docs = fileURLToPath(new URL('../..', import.meta.url));
const faults = [
  { check: 'K1', file: 'src/colour.js', what: 'HSV to RGB truncates instead of rounding', edits: [['return { r: Math.round((r + m) * 255), g: Math.round((g + m) * 255), b: Math.round((b + m) * 255) };', 'return { r: Math.floor((r + m) * 255), g: Math.floor((g + m) * 255), b: Math.floor((b + m) * 255) };']] },
  { check: 'K2', file: 'src/picker.js', what: 'the picker re-derives HSV from RGB, losing the hue at grey', edits: [['this.hsv = { h: hsv.h, s:', 'this.hsv = rgbToHsv(hsvToRgb({ h: hsv.h, s: Math.min(1, Math.max(0, hsv.s)), v: Math.min(1, Math.max(0, hsv.v)) }));\n    if (false) this.hsv = { h: hsv.h, s:']] },
  { check: 'K3', file: 'src/colour.js', what: 'a half-typed hex value accepted', edits: [["  return null;\n}\n\n// sRGB to OKLCH", "  return { r: parseInt(t, 16) || 0, g: 0, b: 0 };\n}\n\n// sRGB to OKLCH"]] },
  { check: 'K4', file: 'src/picker.js', what: 'the zone decided again at every move, so a drag that leaves the triangle starts changing the hue', edits: [['el.addEventListener(\'pointermove\', e => { if (e.pointerId === id) apply(e); });', 'el.addEventListener(\'pointermove\', e => { if (e.pointerId === id) { const p = local(e), g = wheelGeometry(p.side); zone = Math.hypot(p.x - g.c, p.y - g.c) >= g.inner ? \'ring\' : \'triangle\'; apply(e); } });']] },
  { check: 'K4', file: 'src/picker.js', what: 'hue 0 at 3 o\'clock, not at 10 o\'clock as in Clip Studio Paint', edits: [['export const HUE_AT_ZERO_DEG = -150;', 'export const HUE_AT_ZERO_DEG = 0;']] },
  { check: 'K5', file: 'src/colour.js', what: 'dragging a slot onto another copies it instead of swapping', edits: [['[out[from], out[to]] = [out[to], out[from]];', 'out[to] = out[from];']] },
  { check: 'K6', file: 'index.html', what: 'each stroke\'s color saved into the first favorite, as a recent-colors row would', edits: [["} else if (s.phase === 'u' || s.phase === 'c') {", "} else if (s.phase === 'u' || s.phase === 'c') {\n      if (s.phase === 'u' && used) app.setFavorites(setFavorite(app.favorites, 0, used));"]] },
  { check: 'K7', file: 'index.html', what: 'swap copies instead of exchanging', edits: [['[app.fg, app.bg] = [app.bg, app.fg];', 'app.fg = { ...app.bg };']] },
  { check: 'K8', file: 'index.html', what: 'Alt ignored: the pen paints instead of picking', edits: [["picking = app.keys.has('Alt');", 'picking = false;']] },
];
let bad = 0;
for (const f of faults) {
  const dir = mkdtempSync(join(tmpdir(), 'picker-fault-'));
  mkdirSync(join(dir, 'build-a-pen-web-app'));
  cpSync(join(docs, 'build-a-pen-web-app', 'reference'), join(dir, 'build-a-pen-web-app', 'reference'), { recursive: true });
  cpSync(join(docs, 'painting-app-ui', 'colour-picker-reference'), join(dir, 'painting-app-ui', 'colour-picker-reference'), { recursive: true });
  const path = join(dir, 'painting-app-ui', 'colour-picker-reference', f.file);
  let src = readFileSync(path, 'utf8');
  for (const [from, to] of f.edits) { if (!src.includes(from)) throw new Error(`${f.check}: fault text not found: ${from}`); src = src.replace(from, to); }
  writeFileSync(path, src);
  let out = '';
  try { out = execFileSync('node', [join(dir, 'painting-app-ui', 'colour-picker-reference', 'run-selftest.mjs'), '1'], { encoding: 'utf8' }); } catch (e) { out = e.stdout ?? ''; }
  rmSync(dir, { recursive: true, force: true });
  const failed = [...out.matchAll(/^FAIL\s+(\S+)/gm)].map(m => m[1]);
  const ok = failed.includes(f.check);
  if (!ok) bad++;
  console.log(`${ok ? 'OK  ' : 'MISS'}  ${f.check}  fault: ${f.what}  → failed: ${failed.join(', ') || 'none'}`);
}
process.exit(bad ? 1 : 0);
