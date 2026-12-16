// Builds manifest.json: one row per check ID the Windows track must account for, from the guide's
// check tables (the pages) and the web references' checks and faults (the code).
//   node docs/build-a-pen-windows-app/checks/make-manifest.mjs [--check]
// --check: exit 1 if manifest.json is out of date with the pages and references.
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from 'fs';
import { join, relative, dirname } from 'path';
import { fileURLToPath } from 'url';

const here = dirname(fileURLToPath(import.meta.url));
const docs = join(here, '..', '..');
const rel = p => relative(docs, p).split('\\').join('/');
const ID = /^[A-Z]{1,3}[0-9]{1,2}[a-z]?$/;

// Where each web reference's checks belong. Stage as in the stage specs; "measure" for measurement pages.
const areas = {
  'build-a-pen-web-app/reference': { area: 'drawing (stage 1)', stage: '1' },
  'build-a-pen-web-app/reference-painter': { area: 'painter core', stage: '2A' },
  'processing-pen-data/pressure-curves/reference': { area: 'pressure curves', stage: '2A' },
  'build-a-pen-web-app/reference-architecture': { area: 'architecture', stage: '2A' },
  'painting-app-ui/layer-stack-reference': { area: 'layer list', stage: '2A' },
  'painting-app-ui/colour-picker-reference': { area: 'color picker', stage: '2B' },
  'build-a-pen-web-app/reference-app': { area: 'reference painting app', stage: '2B' },
  'build-a-pen-web-app/reference-compositing': { area: 'compositing', stage: '3A' },
  'build-a-pen-web-app/reference-brushes': { area: 'brushes that move paint', stage: '3B' },
  'build-a-pen-web-app/reference-selections': { area: 'selections, transforms, fill', stage: '3C' },
  'build-a-pen-web-app/reference-documents': { area: 'documents and files', stage: '4A-4B' },
  'build-a-pen-web-app/reference-vectors': { area: 'vector layers', stage: '5A-5B' },
  'build-a-pen-web-app/reference-gpu': { area: 'GPU measurement', stage: 'measure' },
};
// Checks the Windows track already has as code, supplied with the guide.
const supplied = { 'painting-app-ui/shell-spec/README.md': 'PenShell.Conformance (reference-shell)' };
const suppliedIds = new Set(['K3', 'K4']);   // run by PenShell.Conformance with the shell's checks

function walk(dir, out = []) {
  for (const n of readdirSync(dir)) {
    if (n === 'node_modules' || n.startsWith('.') || n === 'bin' || n === 'obj') continue;
    const p = join(dir, n), s = statSync(p);
    if (s.isDirectory()) walk(p, out); else out.push(p);
  }
  return out;
}
const files = walk(docs);

// 1. The pages' check tables: a row whose first cell is an ID.
const pages = [];
for (const f of files.filter(f => f.endsWith('.md'))) {
  const r = rel(f);
  if (r.startsWith('misc/') || r.startsWith('readme/') || r === 'SUMMARY.md') continue;
  const lines = readFileSync(f, 'utf8').split('\n');
  lines.forEach((line, i) => {
    const cells = line.split('|').map(c => c.trim());
    if (cells.length < 4 || !ID.test(cells[1])) return;
    pages.push({ id: cells[1], page: r, line: i + 1, text: cells.slice(2, -1).join(' | ').replace(/\s+/g, ' ') });
  });
}

// 2. The references' checks: check('ID', 'what', ...), and their faults: { check: 'ID', ... what: '...' }.
const code = [], faults = [];
for (const f of files.filter(f => /\.(m?js)$/.test(f))) {
  const r = rel(f), src = readFileSync(f, 'utf8');
  const root = Object.keys(areas).filter(a => r.startsWith(a + '/')).sort((a, b) => b.length - a.length)[0];
  for (const m of src.matchAll(/check\(\s*'([A-Z]{1,3}[0-9]{1,2}[a-z]?)'\s*,\s*(['"`])((?:\\.|(?!\2).)*)\2/gs))
    code.push({ id: m[1], file: r, line: src.slice(0, m.index).split('\n').length, text: m[3].replace(/\\'/g, "'").replace(/\s+/g, ' '), root });
  for (const m of src.matchAll(/check:\s*'([A-Z]{1,3}[0-9]{1,2}[a-z]?)'[^}]*?what:\s*(['"])((?:\\.|(?!\2).)*)\2/gs))
    faults.push({ id: m[1], file: r, what: m[3].replace(/\\'/g, "'"), root });
}

// The stage a page's checks belong to, from where the page sits in the guide.
const pageStages = [
  [/^build-a-pen-web-app\/[0-7]-/, '1'], [/^build-a-pen-web-app\/(testing-with-real-input|architecture)\.md/, '1-2A'],
  [/^build-a-pen-web-app\/painter\//, '2A'], [/^build-a-pen-web-app\/painter-depth\/[567]-/, '3A'], [/^build-a-pen-web-app\/painter-depth\/(8|9|10)-/, '3B'],
  [/^build-a-pen-web-app\/painter-depth\/1[123]-/, '3C'], [/^build-a-pen-web-app\/documents\/14-/, '4A'], [/^build-a-pen-web-app\/documents\//, '4B'],
  [/^build-a-pen-web-app\/vectors\/1[78]-/, '5A'], [/^build-a-pen-web-app\/vectors\//, '5B'],
  [/^build-a-pen-web-app\/(performance|using-the-gpu)\.md/, 'measure'], [/^build-a-pen-web-app\/checklist\.md/, 'every'],
  [/^build-a-pen-windows-app\/0-/, '0'], [/^build-a-pen-windows-app\/[12]-/, '1'], [/^build-a-pen-windows-app\/3-/, '0-1'], [/^build-a-pen-windows-app\/4-/, '4B'],
  [/^build-a-pen-windows-app\/basic-drawing-acceptance/, 'every'],
  [/^painting-app-ui\/colour-picker/, '2B'], [/^build-a-pen-web-app\/reference-app\//, '2B'], [/^build-a-pen-web-app\/reference-gpu\//, 'measure'], [/^painting-app-ui\/(layer-management|view-management|shell-spec)/, '2A'], [/^processing-pen-data\//, '2A'],
];
const stageOf = page => pageStages.find(([re]) => re.test(page))?.[1] ?? null;

// 3. Join: a code check and a page row are the same check when they share an ID and the page is
// the one its reference explains (or the ID is on one page only).
const rows = [];
const key = (root, id) => `${root}|${id}`;
const codeByKey = new Map();
for (const c of code) { const k = key(c.root ?? c.file, c.id); if (!codeByKey.has(k)) codeByKey.set(k, c); }
const pageCount = new Map(); for (const p of pages) pageCount.set(p.id, (pageCount.get(p.id) ?? 0) + 1);
const used = new Set();
for (const p of pages) {
  const winPage = p.page.startsWith('build-a-pen-windows-app/') || p.page.startsWith('pen-input-on-windows/');
  let c = null;
  for (const [k, v] of codeByKey) if (!used.has(k) && v.id === p.id && (pageCount.get(p.id) === 1 || (v.root && p.page.startsWith(v.root.split('/')[0])))) { c = v; used.add(k); break; }
  const root = c?.root;
  const fs = faults.filter(f => f.id === p.id && (root ? f.root === root : false)).map(f => f.what);
  const sup = supplied[p.page] || (suppliedIds.has(p.id) && p.page.startsWith('painting-app-ui/colour-picker')) ? supplied['painting-app-ui/shell-spec/README.md'] : null;
  rows.push({
    id: p.id, area: root ? areas[root].area : p.page.replace(/\.md$/, ''), stage: stageOf(p.page) ?? (root ? areas[root].stage : null),
    page: `${p.page}#L${p.line}`, assertion: p.text,
    reference: c ? `${c.file}#L${c.line}` : null, faults: fs,
    platforms: winPage ? ['windows'] : ['web', 'windows'],
    windows: sup ? 'supplied' : p.page === 'build-a-pen-web-app/checklist.md' ? 'review' : c ? 'port' : 'write',
    suppliedBy: sup,
  });
}
for (const [k, c] of codeByKey) if (!used.has(k)) rows.push({
  id: c.id, area: c.root ? areas[c.root].area : c.file, stage: c.root ? areas[c.root].stage : null, page: null, assertion: c.text,
  reference: `${c.file}#L${c.line}`, faults: faults.filter(f => f.id === c.id && f.root === c.root).map(f => f.what),
  platforms: ['web', 'windows'], windows: 'port', suppliedBy: null,
});
rows.sort((a, b) => (a.page ?? a.reference).localeCompare(b.page ?? b.reference) || a.id.localeCompare(b.id, 'en', { numeric: true }));

const count = s => rows.filter(r => r.windows === s).length;
const manifest = {
  format: 'pen-check-manifest/1',
  note: 'Generated by make-manifest.mjs from the pages\' check tables and the web references\' checks and faults. Do not edit by hand: change the page or the reference, then run the script. Expected values and limits are in the reference check (reference) and the page (page); a port uses the same ones.',
  counts: { rows: rows.length, supplied: count('supplied'), port: count('port'), write: count('write'), review: count('review'), withFaults: rows.filter(r => r.faults.length).length },
  checks: rows,
};
const out = join(here, 'manifest.json'), text = JSON.stringify(manifest, null, 1) + '\n';
if (process.argv.includes('--check')) {
  if (!existsSync(out) || readFileSync(out, 'utf8') !== text) { console.error('manifest.json is out of date: run node make-manifest.mjs'); process.exit(1); }
  console.log('manifest.json is up to date'); process.exit(0);
}
writeFileSync(out, text);
console.log(manifest.counts);
