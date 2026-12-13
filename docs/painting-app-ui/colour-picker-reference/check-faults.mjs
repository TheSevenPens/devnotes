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
  { check: 'K4', file: 'src/picker.js', what: 'drag positions not clamped to the control', edits: [['apply(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)));', 'apply((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);'], ["this.hsv = { h: hsv.h, s: Math.min(1, Math.max(0, hsv.s)), v: Math.min(1, Math.max(0, hsv.v)) };", 'this.hsv = { ...hsv };']] },
  { check: 'K5', file: 'src/colour.js', what: 'recent colours keep duplicates', edits: [['return [hex, ...list.filter(h => h !== hex)].slice(0, limit);', 'return [hex, ...list].slice(0, limit);']] },
  { check: 'K6', file: 'index.html', what: 'every picker change added to recent colours', edits: [["onChange: rgb => { app.fg = rgb; show(); }", "onChange: rgb => { app.fg = rgb; app.recent = pushRecent(app.recent, rgb); show(); }"]] },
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
