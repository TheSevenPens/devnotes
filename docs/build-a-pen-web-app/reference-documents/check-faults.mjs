// Confirms the checks can fail: puts known mistakes into a copy of the reference one at a
// time and expects the named check to fail.   node check-faults.mjs
import { mkdtempSync, readFileSync, writeFileSync, cpSync, rmSync } from 'fs';
import { execFileSync } from 'child_process';
import { tmpdir } from 'os';
import { join } from 'path';
import { fileURLToPath } from 'url';

const here = fileURLToPath(new URL('.', import.meta.url));
const compositing = fileURLToPath(new URL('../reference-compositing/', import.meta.url));
const faults = [
  { check: 'DC1', file: 'src/documents.js', what: 'the saved state kept in the history after a new branch drops it',
    edits: [['if (this.savedIndex !== null && this.savedIndex > this.index) this.savedIndex = null;', '']] },
  { check: 'DC2', file: 'src/documents.js', what: 'a save marks wherever the history is when it finishes',
    edits: [['finishSave(ticket) { this.savedIndex = ticket.index; }', 'finishSave(ticket) { this.savedIndex = this.index; }']] },
  { check: 'DC3', file: 'src/documents.js', what: 'one view shared by every document',
    edits: [['this.view = { zoom: 1, panX: 0, panY: 0, rotation: 0, flip: false };', 'this.view = (globalThis.__view ??= { zoom: 1, panX: 0, panY: 0, rotation: 0, flip: false });']] },
  { check: 'DC4', file: 'src/documents.js', what: 'a file already open is opened again',
    edits: [['for (const d of this.docs) if (d.handle && await sameFile(d.handle, handle))', 'for (const d of this.docs) if (false)']] },
  { check: 'DC5', file: 'src/documents.js', what: 'closing the front tab brings forward the one to its left',
    edits: [['this.active = this.docs[i] ?? this.docs[i - 1] ?? null;', 'this.active = this.docs[i - 1] ?? this.docs[i] ?? null;']] },
  { check: 'DC6', file: 'src/documents.js', what: 'no memory check',
    edits: [['if (need > left) return', 'if (false) return']] },
  { check: 'OR1', file: 'src/ora.js', what: 'mimetype compressed like every other entry',
    edits: [["data: new TextEncoder().encode('image/openraster'), store: true }", "data: new TextEncoder().encode('image/openraster') }"]] },
  { check: 'OR2', file: 'src/ora.js', what: 'alpha lock not saved',
    edits: [["if (n.alphaLock) attrs.push(['pw:alpha-lock', 'true']);", '']] },
  { check: 'OR2', file: 'src/ora.js', what: 'a disabled mask saved as an enabled one',
    edits: [['...(maskOff ? { maskEnabled: false } : {}),', '...{},']] },
  { check: 'OR9', file: 'src/ora.js', what: 'a later version\'s layer edited elsewhere: the other app\'s picture dropped',
    edits: [['if (crc !== undefined && crc32(file(c.attrs.src)).toString(16) !== crc) {', 'if (false) {']] },
  { check: 'OR3', file: 'src/ora.js', what: 'clipped layers\' fallbacks not clipped',
    edits: [['const k = (maskOn ? n.mask[p] / 255 : 1) * (cov ? cov[p] : 1);', 'const k = (maskOn ? n.mask[p] / 255 : 1);']] },
  { check: 'OR4', file: 'src/ora.js', what: 'OpenRaster\'s top-first order not reversed',
    edits: [['return out.reverse();', 'return out;']] },
  { check: 'OR5', file: 'src/ora.js', what: 'an unknown layer type\'s own files not written back',
    edits: [['for (const [name, data] of n.foreign.files) add(name, data);', '']] },
  { check: 'OR6', file: 'src/ora.js', what: 'no check that the fallback still matches',
    edits: [['if (crc !== undefined && crc32(file(c.attrs.src)).toString(16) !== crc) {\n          // Another app changed the picture', 'if (false) {\n          // Another app changed the picture']] },
  { check: 'OR7', file: 'src/ora.js', what: 'the time of saving written into the file',
    edits: [["['pw:version', FORMAT_VERSION]]", "['pw:version', FORMAT_VERSION], ['pw:saved', Date.now() + Math.random()]]"]] },
  { check: 'OR8', file: 'src/ora.js', what: 'a missing layer file opened as an empty layer',
    edits: [['if (!byName.has(name)) throw new Error(`This file is missing ${name}.`);', 'if (!byName.has(name)) return encodePng(new Uint8Array(4), 1, 1);']] },
  { check: 'SV1', file: 'src/ora.js', what: 'the encode cache never used',
    edits: [['if (hit && hit.s === s) return hit;', '']] },
  { check: 'SV2', file: 'src/autosave.js', what: 'autosave during a stroke',
    edits: [['if (this.stroking || this.busy) return [];', 'if (this.busy) return [];']] },
  { check: 'SV3', file: 'src/autosave.js', what: 'each snapshot written over the last one',
    edits: [['const key = `snap/${doc.id}/${++s.seq}`', 'const key = `snap/${doc.id}`']] },
  { check: 'SV4', file: 'src/autosave.js', what: 'autosave marks the document saved',
    edits: [['s.firstChange = s.version === version ? null : s.changedWhileWriting;\n        done.push', 'doc.savedIndex = doc.index;\n        s.firstChange = s.version === version ? null : s.changedWhileWriting;\n        done.push']] },
  { check: 'SV5', file: 'src/autosave.js', what: 'a snapshot clears all pending changes, including one made while it was being written',
    edits: [['s.firstChange = s.version === version ? null : s.changedWhileWriting;', 's.firstChange = null;']] },
  { check: 'SV5', file: 'src/autosave.js', what: 'forgetting a document does not wait for its snapshot in flight',
    edits: [['if (this.current) await this.current.catch(() => {});', '']] },
  { check: 'OR10', file: 'src/png.js', what: 'straight colour rounded down instead of to the nearest',
    edits: [['out[i + c] = Math.min(255, Math.round((pm[i + c] * 255) / a));', 'out[i + c] = Math.min(255, Math.floor((pm[i + c] * 255) / a));']] },
];

let bad = 0;
for (const f of faults) {
  const dir = mkdtempSync(join(tmpdir(), 'documents-fault-')), copy = join(dir, 'reference-documents');
  cpSync(here, copy, { recursive: true });
  cpSync(compositing, join(dir, 'reference-compositing'), { recursive: true });
  const path = join(copy, f.file);
  let src = readFileSync(path, 'utf8');
  for (const [from, to] of f.edits) { if (!src.includes(from)) throw new Error(`${f.check}: fault text not found in ${f.file}: ${from}`); src = src.replace(from, to); }
  writeFileSync(path, src);
  let out = '';
  try { out = execFileSync('node', [join(copy, 'test.mjs')], { encoding: 'utf8' }); } catch (e) { out = (e.stdout ?? '') + (e.stderr ?? ''); }
  rmSync(dir, { recursive: true, force: true });
  const failed = [...out.matchAll(/^FAIL\s+(\S+)/gm)].map(m => m[1]);
  const crashed = !/passed$/m.test(out);
  const ok = failed.includes(f.check);
  if (!ok) bad++;
  console.log(`${ok ? 'OK  ' : 'MISS'}  ${f.check}  fault: ${f.what}  → failed: ${failed.join(', ') || (crashed ? 'crashed' : 'none')}`);
}
process.exit(bad ? 1 : 0);
