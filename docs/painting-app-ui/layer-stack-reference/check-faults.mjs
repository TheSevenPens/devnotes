// Confirms the checks can fail: puts known mistakes into a copy of layerstack.js one at
// a time and expects the named check to fail.   node check-faults.mjs
import { mkdtempSync, readFileSync, writeFileSync, copyFileSync, rmSync } from 'fs';
import { execFileSync } from 'child_process';
import { tmpdir } from 'os';
import { join } from 'path';
import { fileURLToPath } from 'url';

const here = fileURLToPath(new URL('.', import.meta.url));
const faults = [
  { check: 'LM1', what: 'duplicate shares the original\'s pixels', edits: [['if (node.px) copy.px = node.px.slice();', '']] },
  { check: 'LM2', what: 'moving a layer is not recorded in the history', edits: [["this.#record(`move ${from.node.name}`, () => { to.children.splice(to.children.indexOf(from.node), 1); fromParent.children.splice(fromIndex, 0, from.node); }, doIt);", '']] },
  { check: 'LM3', what: 'locks on groups not inherited', edits: [['if (this.effectivelyLocked(id)) return', 'if (node.locked) return']] },
  { check: 'LM4', what: 'alpha lock ignored when painting', edits: [['      if (node.alphaLocked) {\n        // Recolour only', '      if (false) {\n        // Recolour only']] },
  { check: 'LM5', what: 'visibility not inherited from groups', edits: [['return chain.every(n => n.visible);', 'return chain[0].visible;']] },
  { check: 'LM6', what: 'undoing a delete does not restore the selection', edits: [['this.#record(`delete ${node.name}`, () => { parent.children.splice(index, 0, node); restoreSel(); }, doIt);', 'this.#record(`delete ${node.name}`, () => { parent.children.splice(index, 0, node); }, doIt);']] },
  { check: 'LM7', what: 'isolated groups composited as pass-through', edits: [['        if (c.isolated) {', '        if (false) {']] },
  { check: 'LM8', what: 'blend modes that ignore the backdrop\'s transparency', edits: [['const mixed = (1 - ab) * cs + ab * B(cb, cs);', 'const mixed = B(cb, cs);']] },
  { check: 'LM9', what: 'an adjustment that also changes the layers above it', edits: [["else if (c.kind === 'adjustment') adjustOnto(backdrop, c);", "else if (c.kind === 'adjustment') { this.pendingAdjust = c; }"], ['    this.#compositeGroup(this.root, out);\n    return out;', '    this.#compositeGroup(this.root, out);\n    if (this.pendingAdjust) { adjustOnto(out, this.pendingAdjust); this.pendingAdjust = null; }\n    return out;']] },
  { check: 'LM10', what: 'transparent export that keeps the paper', edits: [['if (paper && this.paper.visible)', 'if (this.paper.visible)']] },
  { check: 'LM11', what: 'a group can be moved inside itself', edits: [["if (to === from.node || this.#inside(from.node, to.id)) return { blocked: 'A group cannot go inside itself' };", '']] },
];
let bad = 0;
for (const f of faults) {
  const dir = mkdtempSync(join(tmpdir(), 'layers-fault-'));
  copyFileSync(join(here, 'test.mjs'), join(dir, 'test.mjs'));
  let src = readFileSync(join(here, 'layerstack.js'), 'utf8');
  for (const [from, to] of f.edits) { if (!src.includes(from)) throw new Error(`${f.check}: fault text not found: ${from}`); src = src.replace(from, to); }
  writeFileSync(join(dir, 'layerstack.js'), src);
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
