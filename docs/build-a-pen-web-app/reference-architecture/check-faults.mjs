// Confirms the checks can fail: puts known mistakes into a copy of the reference one at a
// time and expects the named check to fail.   node check-faults.mjs
import { mkdtempSync, readFileSync, writeFileSync, cpSync, rmSync } from 'fs';
import { execFileSync } from 'child_process';
import { tmpdir } from 'os';
import { join } from 'path';
import { fileURLToPath } from 'url';

const here = fileURLToPath(new URL('.', import.meta.url));
const faults = [
  { check: 'AR1', file: 'src/shells/tablet.js', what: 'a shell that converts screen to document ignoring its own canvas position',
    edits: [['x: (e.x - this.canvas.left - v.panX) / v.zoom', 'x: (e.x - v.panX) / v.zoom']] },
  { check: 'AR1', file: 'src/shells/tablet.js', what: 'tool logic in the shell: the tablet erases with a tap of its own instead of the interaction model\'s eraser',
    edits: [["if (b.hold) e.type === 'down' ? this.app.hold(b.hold, `touch:${e.id}`) : this.app.release(b.hold, `touch:${e.id}`);", "if (b.hold === 'eraser' && e.type === 'down') this.app.run('tool.eraser'); else if (b.hold) e.type === 'down' ? this.app.hold(b.hold, `touch:${e.id}`) : this.app.release(b.hold, `touch:${e.id}`);"]] },
  { check: 'AR2', file: 'src/interaction.js', what: 'the interaction model reading the keyboard itself',
    edits: [["    if (this.isHeld('eyedropper')) return 'eyedropper';", "    if (this.isHeld('eyedropper') || globalThis.window?.event?.altKey) return 'eyedropper';"]] },
  { check: 'AR3', file: 'src/interaction.js', what: 'a modifier held as one flag, so any source releasing it releases it for all',
    edits: [['release(modifier, source) { this.held.get(modifier)?.delete(source); this.emit(); }', 'release(modifier, source) { this.held.delete(modifier); this.emit(); }']] },
  { check: 'AR4', file: 'src/shells/desktop.js', what: 'a widget that keeps its own copy of the brush size',
    edits: [['app.subscribe(s => { this.widgets.sizeSlider = s.brush.size; this.widgets.colourSwatch = s.brush.colour; this.widgets.toolButton = s.tool; });',
             '(s => { this.widgets.sizeSlider = s.brush.size; this.widgets.colourSwatch = s.brush.colour; this.widgets.toolButton = s.tool; })(app.state); this.slider = v => { this.widgets.sizeSlider = v; app.run(\'brush.size.set\', { size: v }); };']] },
  { check: 'AR5', file: 'src/document.js', what: 'a failed undo leaves the step half done',
    edits: [['catch (e) { this.layers.forEach((l, i) => { l.marks = saved[i]; }); this.redoStack.push(s);', 'catch (e) { this.redoStack.push(s);']] },
];

let bad = 0;
for (const f of faults) {
  const dir = mkdtempSync(join(tmpdir(), 'architecture-fault-'));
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
