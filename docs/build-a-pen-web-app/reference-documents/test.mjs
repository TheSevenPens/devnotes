// Checks for the documents reference (Part 4, pages 14 to 16).   node test.mjs
import { Workspace, MAX_SIDE } from './src/documents.js';
import { writeOra, readOra, PW } from './src/ora.js';
import { readZip, writeZip, crc32 } from './src/zip.js';
import { decodePng, encodePng, toStraight, toPremultiplied } from './src/png.js';
import { Autosaver, MemoryStore } from './src/autosave.js';
import { Doc, layer, group, adjustment, addMask } from '../reference-compositing/src/composite.js';
import { MODES } from '../reference-compositing/src/blend.js';

const results = [];
const check = (id, name, pass, detail = '') => results.push({ id, name, pass: !!pass, detail });
const txt = d => new TextDecoder().decode(d);
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const maxDiff = (a, b) => { let m = 0; for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i])); return m; };
const pic = d => Doc.toBytes(d.render(d.full(), { paper: !!d.paper }));
const cmd = (log, v) => ({ do: () => log.push(v), undo: () => log.pop() });

// A rectangle of colour [r, g, b, a] (0..255, straight) on a layer, premultiplied.
const fill = (l, W, [r, g, b, a], x0, y0, x1, y1) => {
  x1 = Math.min(x1, W); y1 = Math.min(y1, l.h);
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) l.px.set([r * a / 255, g * a / 255, b * a / 255, a].map(Math.round), (y * W + x) * 4);
  return l;
};
// A document using everything the format must keep: every blend mode, both kinds of group,
// clipping to a layer and to a group, masks on a layer, a group and an adjustment, every
// adjustment kind, hidden things, locks, a layer smaller than the canvas and an empty one.
function everything(W = 48, H = 36, { adjustments = true, groupExtras = true, inexact = true } = {}) {
  const d = new Doc(W, H); d.paper = [250 / 255, 245 / 255, 230 / 255];
  const flats = fill(layer('Flats', W, H), W, [200, 120, 60, 255], 6, 4, 40, 32);
  const shade = fill(layer('Shade', W, H, { clip: true, blend: 'multiply', opacity: 0.7 }), W, [40, 40, 160, 200], 20, 0, 48, 36);
  const light = fill(layer('Light', W, H, { clip: true, blend: 'screen' }), W, [255, 255, 200, 128], 0, 0, 14, 36);
  addMask(light, W, H, 255).fill(64, 0, W * 10);
  const g = group('Colours', [flats, shade, light], { opacity: 0.9 });
  if (groupExtras) { const m = addMask(g, W, H, 255); m.fill(0, W * 30); }
  const pass = group('Pass', [fill(layer('Glow', W, H, { blend: 'overlay' }), W, [255, 0, 0, 160], 10, 10, 30, 20)], { isolated: false, opacity: 0.8 });
  const modes = MODES.filter(m => inexact || (m !== 'add' && m !== 'exclusion'));
  const stripes = modes.map((m, i) => fill(layer(`Mode ${m}`, W, H, { blend: m, locked: i === 2, alphaLock: i === 3 }), W, [(i * 53) % 256, (i * 97) % 256, (i * 31) % 256, 200], i * 2, 2, i * 2 + 2, 34));
  const kids = [g, pass, ...stripes, layer('Empty', W, H), fill(layer('Hidden', W, H, { visible: false }), W, [0, 255, 0, 255], 0, 0, 5, 5)];
  if (groupExtras) kids.push(group('Clipped group', [fill(layer('In it', W, H), W, [0, 0, 0, 255], 0, 16, 48, 20)], { clip: true }));
  if (adjustments) {
    const hsl = adjustment('Hue', { kind: 'hsl', hue: 40, saturation: -0.2, lightness: 0.1 });
    addMask(hsl, W, H, 255).fill(128, 0, W * 18);
    kids.push(hsl, adjustment('Levels', { kind: 'levels', inBlack: 0.1, inWhite: 0.9, gamma: 1.2, outBlack: 0, outWhite: 1 }, { opacity: 0.5 }),
      adjustment('Invert', { kind: 'invert' }, { visible: false }));
  }
  const off = fill(layer('Mask off', W, H), W, [90, 200, 90, 200], 30, 20, 44, 30);
  addMask(off, W, H, 0); off.maskEnabled = false;          // a disabled mask: kept, not applied
  kids.push(off, fill(layer('Ink', W, H), W, [20, 20, 20, 255], 3, 17, 45, 19));
  d.root.children = kids;
  return d;
}
// The tree as plain data, to compare two documents node by node.
const shape = d => {
  const node = n => ({ kind: n.kind, name: n.name, visible: n.visible, opacity: n.opacity, blend: n.blend, clip: !!n.clip,
    isolated: n.isolated, locked: !!n.locked, alphaLock: !!n.alphaLock, maskEnabled: n.maskEnabled !== false, adjust: n.adjust && JSON.stringify(n.adjust),
    mask: n.mask ? [...n.mask].join() : null, px: n.px ? [...n.px].join() : null, children: n.children?.map(node) });
  return JSON.stringify({ w: d.width, h: d.height, paper: d.paper, kids: d.root.children.map(node) });
};

// ---- page 14: documents and tabs ---------------------------------------------------------------
{
  // Paint 3 strokes, save, paint 1: unsaved. Undo it: saved again. Undo once more: unsaved.
  // Then do something new: the saved state is gone from the history, so it stays unsaved
  // whatever is undone or redone, until the next save.
  const ws = new Workspace(), { doc } = ws.newDocument({ width: 100, height: 100 }), log = [];
  const fresh = doc.dirty;
  for (let i = 0; i < 3; i++) doc.run(cmd(log, i));
  doc.finishSave(doc.beginSave());
  const a = doc.dirty; doc.run(cmd(log, 3)); const b = doc.dirty;
  doc.undo(); const c = doc.dirty; doc.undo(); const e = doc.dirty;
  doc.run(cmd(log, 9));
  const after = [doc.dirty]; doc.undo(); after.push(doc.dirty); doc.undo(); doc.redo(); doc.redo(); after.push(doc.dirty);
  check('DC1', 'unsaved changes follow the history: undoing back to the saved state is saved; doing something new after undoing past it is unsaved until the next save',
    !fresh && !a && b && !c && e && after.every(x => x), `new ${fresh}, saved ${a}, +1 ${b}, undo ${c}, undo ${e}, after a new branch ${after}`);
}
{
  // A save starts at history position 2; the artist paints twice while it is written; it
  // finishes. The file holds position 2, so the document still has unsaved changes.
  const ws = new Workspace(), { doc } = ws.newDocument({ width: 100, height: 100 }), log = [];
  doc.run(cmd(log, 1)); doc.run(cmd(log, 2));
  const ticket = doc.beginSave();
  doc.run(cmd(log, 3)); doc.run(cmd(log, 4));
  doc.finishSave(ticket);
  const dirty = doc.dirty; doc.undo(); doc.undo();
  check('DC2', 'painting while a save is being written: the document stays unsaved, and undoing back to where the save began makes it saved',
    dirty && !doc.dirty, `after the save finished: unsaved ${dirty}; undone back to where it began: unsaved ${doc.dirty}`);
}
{
  // Two documents: each keeps its own view and history.
  const ws = new Workspace(), A = ws.newDocument({ width: 200, height: 100 }).doc, B = ws.newDocument({ width: 50, height: 50 }).doc;
  const la = [], lb = [];
  Object.assign(A.view, { zoom: 2.5, panX: -40, panY: 12, rotation: 15, flip: true });
  ws.activate(A); A.run(cmd(la, 'a1')); A.run(cmd(la, 'a2'));
  ws.activate(B); B.run(cmd(lb, 'b1')); B.view.zoom = 0.5; B.undo(); B.undo();
  ws.activate(A);
  check('DC3', 'each document keeps its own view and its own history: undo in one never touches the other, and switching back restores the view exactly',
    la.join() === 'a1,a2' && lb.length === 0 && A.view.zoom === 2.5 && A.view.rotation === 15 && A.view.flip && A.index === 2 && ws.active === A,
    `A's history ${la}, B's ${lb.join() || 'empty'}; A's view zoom ${A.view.zoom}, rotation ${A.view.rotation}`);
}
{
  // Opening a file that is already open brings its tab to the front instead of a second copy.
  const ws = new Workspace(), file1 = { path: 'a.ora' }, file1again = { path: 'a.ora' }, file2 = { path: 'b.ora' };
  const sameFile = async (x, y) => x.path === y.path;
  const load = async h => ({ width: 10, height: 10, name: h.path });
  const r1 = await ws.open(file1, load, sameFile);
  await ws.open(file2, load, sameFile);
  const r3 = await ws.open(file1again, load, sameFile);
  check('DC4', 'opening a file that is already open switches to its tab instead of opening it twice',
    ws.docs.length === 2 && r3.already && ws.active === r1.doc, `${ws.docs.length} tabs; front: ${ws.active.name}`);
}
{
  // Tabs A B C, B in front, B unsaved. Cancel: nothing changes. Save fails: nothing
  // changes. Discard: B closes and C comes to the front. Close C (the last): B's left
  // neighbour, A, comes to the front. Close A: none.
  const ws = new Workspace(), A = ws.newDocument({ width: 9, height: 9, name: 'A' }).doc;
  const B = ws.newDocument({ width: 9, height: 9, name: 'B' }).doc, C = ws.newDocument({ width: 9, height: 9, name: 'C' }).doc;
  ws.activate(B); B.run(cmd([], 1));
  let asked = 0;
  const k1 = await ws.close(B, async () => (asked++, 'cancel'), async () => true);
  const k2 = await ws.close(B, async () => (asked++, 'save'), async () => false);
  const k3 = await ws.close(B, async () => (asked++, 'discard'), async () => true);
  const front1 = ws.active;
  await ws.close(C, async () => 'cancel', async () => true);
  const front2 = ws.active;
  const askedClean = asked;
  await ws.close(A, async () => (asked++, 'cancel'), async () => true);
  check('DC5', 'closing: an unsaved document asks; Cancel, or a save that fails, keeps it open; the tab to the right (else the left) comes to the front; a saved one closes without asking',
    !k1 && !k2 && k3 && asked === 3 && askedClean === 3 && front1 === C && front2 === A && ws.active === null && ws.docs.length === 0,
    `cancel ${k1}, failed save ${k2}, discard ${k3}; then front ${front1?.name}, ${front2?.name}, ${ws.active?.name ?? 'none'}`);
}
{
  // New document sizes: whole pixels, 1 to 16384 on each side, and within the memory budget.
  const ws = new Workspace({ budget: 512 * 2 ** 20 });
  const bad = [[0, 100], [100.5, 100], [MAX_SIDE + 1, 10], [-5, 5]].map(([w, h]) => ws.check(w, h).ok);
  const ok = ws.newDocument({ width: 4000, height: 4000 }).ok;              // 2 × 64 MB
  const big = ws.check(8000, 8000);                                           // 2 × 256 MB: over what is left
  check('DC6', 'a new document must be 1 to 16384 whole pixels on each side and fit in the memory left, with a reason given when it does not',
    bad.every(v => !v) && ok && !big.ok && /memory/i.test(big.reason), `refused: ${bad.map(v => !v)}; 8000 × 8000 with 4000 × 4000 open: ${big.reason}`);
}

// ---- page 15: the file format ------------------------------------------------------------------
const doc0 = everything(), file0 = writeOra(doc0), entries0 = readZip(file0);
{
  // The container: mimetype first, stored, so its text sits at byte 38; the required files;
  // every data file referenced from stack.xml; the thumbnail at most 256 and not referenced.
  const names = entries0.map(e => e.name), xml = txt(entries0.find(e => e.name === 'stack.xml').data);
  const data = names.filter(n => n.startsWith('data/'));
  const big = everything(600, 300), thumb = decodePng(readZip(writeOra(big)).find(e => e.name === 'Thumbnails/thumbnail.png').data);
  check('OR1', 'a valid OpenRaster container: mimetype first and stored ("image/openraster" at byte 38), stack.xml, mergedimage.png and a thumbnail no larger than 256, every data file referenced',
    names[0] === 'mimetype' && entries0[0].store && txt(file0.subarray(38, 54)) === 'image/openraster' && txt(file0.subarray(30, 38)) === 'mimetype'
      && names.includes('stack.xml') && names.includes('mergedimage.png') && names.includes('Thumbnails/thumbnail.png')
      && data.every(n => xml.includes(`"${n}"`)) && !xml.includes('thumbnail') && thumb.w === 256 && thumb.h === 128,
    `${names.length} entries, ${data.length} data files; thumbnail of 600 × 300: ${thumb.w} × ${thumb.h}`);
}
{
  // Save and open again: the same tree, node for node and pixel for pixel, and the same picture.
  const { doc, warnings } = readOra(file0);
  const a = pic(doc0), b = pic(doc);
  check('OR2', 'save and open again gives back the same document: every layer, group, mask (disabled ones too), adjustment, blend mode, setting and pixel, and so the same picture',
    shape(doc) === shape(doc0) && maxDiff(a, b) === 0 && warnings.length === 0, `tree same: ${shape(doc) === shape(doc0)}; picture differs by ${maxDiff(a, b)}; ${warnings.length} warnings`);
}
{
  // Another app (reading OpenRaster only) sees, for a document of layers, groups, clipping
  // and layer masks in exact blend modes, the picture this app shows, within 1/255; and
  // mergedimage.png is exactly this app's picture for any document.
  const d = everything(48, 36, { adjustments: false, groupExtras: false, inexact: false });
  const plain = readOra(writeOra(d), { extensions: false }).doc;
  const merged = decodePng(readZip(file0).find(e => e.name === 'mergedimage.png').data).rgba;
  check('OR3', 'the fallbacks work: an app that reads only OpenRaster shows clipped and masked layers as this app does, within 1/255, and mergedimage.png is exactly this app\'s picture',
    maxDiff(pic(d), pic(plain)) <= 1 && maxDiff(merged, pic(doc0)) === 0, `layers seen by another app differ by ${maxDiff(pic(d), pic(plain))}; merged image by ${maxDiff(merged, pic(doc0))}`);
}
{
  // A file another app wrote: plain OpenRaster, an older version, a group that passes
  // through, layers offset (one partly off the canvas), a mode this app lacks.
  const W = 20, H = 10, red = new Uint8Array(4 * 4 * 4).fill(255).map((v, i) => i % 4 === 1 || i % 4 === 2 ? 0 : v);
  const xml = `<?xml version="1.0"?><image version="0.0.3" w="${W}" h="${H}"><stack>
    <layer name="Top" src="data/a.png" x="-2" y="8" composite-op="svg:dst-out"/>
    <stack name="Pass" isolation="auto" opacity="0.5"><layer name="Mult" src="data/a.png" x="3" y="2" composite-op="svg:multiply" visibility="hidden"/></stack>
    <layer name="Bottom" src="data/a.png" x="10" y="3" opacity="0.25"/></stack></image>`;
  const f = writeZip([{ name: 'mimetype', data: new TextEncoder().encode('image/openraster'), store: true },
    { name: 'stack.xml', data: new TextEncoder().encode(xml) }, { name: 'data/a.png', data: encodePng(red, 4, 4) }]);
  const { doc, warnings } = readOra(f);
  const [bottom, pass, top] = doc.root.children, mult = pass.children[0];
  const at = (l, x, y) => l.px[(y * W + x) * 4 + 3];
  check('OR4', 'reads other apps\' OpenRaster: top-first order, offsets, pass-through groups, settings; pixels off the canvas and modes it lacks are warned about, not silently changed',
    bottom.name === 'Bottom' && top.name === 'Top' && !pass.isolated && pass.opacity === 0.5 && !mult.visible && mult.blend === 'multiply'
      && at(bottom, 10, 3) === 255 && at(bottom, 9, 3) === 0 && at(top, 0, 8) === 255 && top.blend === 'normal' && doc.paper === null
      && warnings.some(w => /outside the canvas/.test(w)) && warnings.some(w => /dst-out/.test(w)),
    `order ${doc.root.children.map(n => n.name)}; warnings: ${warnings.join(' | ')}`);
}
{
  // A layer type from a later version (here, "vector" with a JSON file of strokes): shown
  // from its picture, locked, and written back with its own data byte for byte, even after
  // renaming it and painting on another layer.
  const W = 16, H = 16, strokes = new TextEncoder().encode('{"strokes":[{"points":[[1,2,0.5],[9,9,0.8]]}]}');
  const look = encodePng(new Uint8Array(W * H * 4).map((_, i) => i % 4 === 3 ? (i % 7 ? 255 : 0) : 99), W, H);
  const xml = `<?xml version="1.0"?><image version="0.0.6" w="${W}" h="${H}" xmlns:v="${PW}" v:version="3"><stack>
    <layer name="Lines" src="data/vec.png" v:type="vector" v:data="data/vec.json" v:smoothing="0.4"/>
    <layer name="Paint" src="data/p.png"/></stack></image>`;
  const f = writeZip([{ name: 'mimetype', data: new TextEncoder().encode('image/openraster'), store: true },
    { name: 'stack.xml', data: new TextEncoder().encode(xml) }, { name: 'data/vec.json', data: strokes },
    { name: 'data/vec.png', data: look }, { name: 'data/p.png', data: encodePng(new Uint8Array(W * H * 4), W, H) }]);
  const { doc, warnings } = readOra(f);
  const vec = doc.root.children[1];
  vec.name = 'Lines 2'; doc.root.children[0].px[3] = 255; doc.root.children[0].rev = 1;
  const again = readZip(writeOra(doc)), x2 = txt(again.find(e => e.name === 'stack.xml').data);
  const kept = again.find(e => e.name === 'data/vec.json'), keptLook = again.find(e => e.name === 'data/vec.png');
  check('OR5', 'a layer type this version does not know (from a newer version) is shown locked, and saved back with its data byte for byte',
    vec.locked && kept && same(kept.data, strokes) && keptLook && same(keptLook.data, look) && x2.includes('pw:type="vector"') && x2.includes('pw:data="data/vec.json"')
      && x2.includes('pw:smoothing="0.4"') && x2.includes('name="Lines 2"') && warnings.some(w => /newer/.test(w)) && warnings.some(w => /vector/.test(w)),
    `data kept: ${!!kept && same(kept.data, strokes)}; picture kept: ${!!keptLook && same(keptLook.data, look)}; warnings: ${warnings.length}`);
}
{
  // Another app changed a masked layer's picture (src) but kept our attributes. Our copy of
  // the unmasked pixels is out of date: the file's src wins, as a plain layer, with a warning.
  const W = 8, H = 8, d = new Doc(W, H); d.paper = null;
  const l = fill(layer('Masked', W, H), W, [255, 0, 0, 255], 0, 0, 8, 8); addMask(l, W, H, 0);
  d.root.children = [l];
  const es = readZip(writeOra(d)), xml = txt(es.find(e => e.name === 'stack.xml').data);
  const src = xml.match(/ src="([^"]+)"/)[1], i = es.findIndex(e => e.name === src);
  const edited = new Uint8Array(W * H * 4).map((_, k) => k % 4 === 3 || k % 4 === 2 ? 255 : 0);     // all blue now
  es[i] = { name: src, data: encodePng(edited, W, H) };
  const { doc, warnings } = readOra(writeZip(es));
  const back = doc.root.children[0];
  check('OR6', 'a layer changed in another app that kept our attributes: what the other app saved wins, without the now out-of-date mask, with a warning',
    back.mask === null && back.px[2] === 255 && back.px[0] === 0 && warnings.some(w => /another app/.test(w)), `pixel 0: ${[...back.px.slice(0, 4)]}; mask ${back.mask ? 'kept' : 'dropped'}`);
}
{
  // A later version's vector layer whose picture another app painted on, keeping our
  // attributes (pw:src-crc no longer matches). Both are kept: the vector layer unchanged,
  // and the other app's picture as a hidden pixel layer above it. Saved again, the data is
  // byte for byte the same, and opening that file reports nothing new.
  const W = 16, H = 16, strokes = new TextEncoder().encode('{"strokes":[]}');
  const look = encodePng(new Uint8Array(W * H * 4).map((_, i) => i % 4 === 3 ? 255 : 10), W, H);
  const edited = encodePng(new Uint8Array(W * H * 4).map((_, i) => i % 4 === 3 ? 255 : 200), W, H);
  const xml = `<?xml version="1.0"?><image version="0.0.6" w="${W}" h="${H}" xmlns:pw="${PW}" pw:version="2"><stack>
    <layer name="Lines" src="data/vec.png" pw:type="vector" pw:data="data/vec.json" pw:src-crc="${crc32(look).toString(16)}"/></stack></image>`;
  const f = writeZip([{ name: 'mimetype', data: new TextEncoder().encode('image/openraster'), store: true },
    { name: 'stack.xml', data: new TextEncoder().encode(xml) }, { name: 'data/vec.json', data: strokes }, { name: 'data/vec.png', data: edited }]);
  const { doc, warnings } = readOra(f);
  const [vec, pix] = doc.root.children;
  let again = new Uint8Array(0), second = null;
  try { again = writeOra(doc); second = readOra(again); } catch { /* saving it again, or opening that, failed */ }
  const kept = readZip(again).find(e => e.name === 'data/vec.json');
  check('OR9', 'a later version\'s layer whose picture was painted on in another app: its data is kept unchanged, and the other app\'s picture becomes a hidden pixel layer above it; reported once, not at every opening',
    vec?.foreign && pix && !pix.foreign && !pix.visible && pix.px[0] === 200 && warnings.some(w => /another app/.test(w)) && kept && same(kept.data, strokes)
      && second && !second.warnings.some(w => /another app/.test(w)) && second.doc.root.children.length === 2,
    `layers: ${doc.root.children.map(n => `${n.name}${n.foreign ? ' (kept)' : ''}${n.visible ? '' : ' (hidden)'}`).join(', ')}; reported again after saving: ${second ? second.warnings.some(w => /another app/.test(w)) : 'could not save and open again'}`);
}
{
  // Saving is deterministic: the same document twice, and save, open, save, give the same bytes.
  const again = writeOra(doc0), reopened = writeOra(readOra(file0).doc);
  check('OR7', 'the same document saves to the same bytes, and saving what was opened gives the file back byte for byte',
    same(again, file0) && same(reopened, file0), `same twice: ${same(again, file0)}; after reopening: ${same(reopened, file0)} (${file0.length} bytes)`);
}
{
  // Damaged files: cut short, a byte changed in a layer, a layer file missing, not a zip.
  const cut = file0.slice(0, file0.length >> 1);
  // A byte inside a layer's compressed data (just after its name in its local header).
  const name = new TextEncoder().encode('data/layer-1.png');
  const at = file0.findIndex((_, i) => name.every((b, j) => file0[i + j] === b)) + name.length + 8;
  const flipped = file0.slice(); flipped[at] ^= 0xff;
  const missing = writeZip(entries0.filter(e => !/^data\/layer-1\.png$/.test(e.name)));
  const errs = [cut, flipped, missing, new TextEncoder().encode('hello')].map(f => { try { readOra(f); return null; } catch (e) { return e.message; } });
  check('OR8', 'damaged files are refused with a message, never opened as half a document: cut short, a changed byte, a missing layer, not a zip',
    errs.every(e => typeof e === 'string' && e.length > 10), errs.map(e => e ?? 'OPENED').join(' | '));
}

// ---- page 16: saving, opening and autosave -----------------------------------------------------
{
  // Save once; paint on one layer; save again with the same cache: only that layer's files
  // are encoded again (its pixels; nothing else changed). Painting on a clipping base also
  // re-encodes the layers clipped to it (their fallbacks depend on it).
  const d = everything(), cache = new Map(), s1 = { encoded: 0 }, s2 = { encoded: 0 }, s3 = { encoded: 0 };
  writeOra(d, { cache, stats: s1 });
  const ink = d.root.children.at(-1); ink.px[3] = 255; ink.rev = 1;
  const f2 = writeOra(d, { cache, stats: s2 });
  const flats = d.root.children[0].children[0]; flats.px[3] = 0; flats.rev = 1;
  const f3 = writeOra(d, { cache, stats: s3 });
  check('SV1', 'saving again encodes only what changed: one layer painted, one layer encoded; a clipping base painted, it and the layers clipped to it',
    s1.encoded > 20 && s2.encoded === 1 && s3.encoded === 3 && same(f2, writeOra(readOra(f2).doc)) && shape(readOra(f3).doc) === shape(d),
    `first save ${s1.encoded} encodes; after painting Ink ${s2.encoded}; after painting Flats ${s3.encoded}`);
}
{
  // Autosave waits for a pause: not during a stroke, 3 s after the last change, and at
  // least every 60 s while changes keep coming.
  const store = new MemoryStore(), d = { id: 1 }, as = new Autosaver(store, { encode: () => new Uint8Array([1, 2, 3]) });
  const log = [];
  as.changed(d, 0); log.push((await as.tick([d], 1000)).length);         // too soon
  as.strokeStart(); log.push((await as.tick([d], 5000)).length);          // during a stroke
  as.strokeEnd(); log.push((await as.tick([d], 5000)).length);            // paused: write
  log.push((await as.tick([d], 9000)).length);                            // nothing new
  let wrote = 0;
  for (let t = 10000; t <= 75000; t += 500) { as.changed(d, t); wrote += (await as.tick([d], t)).length; }   // never pausing
  check('SV2', 'autosave waits for a pause (never during a stroke), and still writes at least once a minute when the changes never stop',
    log.join() === '0,0,1,0' && wrote === 1, `ticks ${log}; 65 s of constant change: ${wrote} snapshot`);
}
{
  // The second snapshot's write fails halfway. The pointer still names the first, whole,
  // snapshot, which opens; the failed one leaves nothing behind.
  const store = new MemoryStore(), d = everything(24, 18), wrap = { id: 7 };
  const as = new Autosaver(store, { encode: () => writeOra(d) });
  as.changed(wrap, 0); await as.tick([wrap], 5000);
  const first = pic(d);
  d.root.children.at(-1).px.fill(255); d.root.children.at(-1).rev = 9;
  as.changed(wrap, 6000); store.fail(0); await as.tick([wrap], 20000);
  const found = await Autosaver.recover(store);
  let opened = null; try { opened = readOra(found[0].bytes).doc; } catch {}
  check('SV3', 'a snapshot whose write fails halfway leaves the previous one in place and whole: recovery opens it',
    found.length === 1 && opened && maxDiff(pic(opened), first) === 0 && (await store.keys()).length === 2,
    `recovered ${found.length}; opens: ${!!opened}; keys left: ${(await store.keys()).join(', ')}`);
}
{
  // Autosave never marks a document saved; a failed save leaves it unsaved; a save that
  // works clears it and drops the snapshot.
  const ws = new Workspace(), { doc } = ws.newDocument({ width: 10, height: 10 }), store = new MemoryStore();
  const as = new Autosaver(store, { encode: () => new Uint8Array(10) });
  doc.run(cmd([], 1)); as.changed(doc, 0); await as.tick([doc], 4000);
  const afterAuto = doc.dirty;
  const save = async (fails) => { const t = doc.beginSave(); if (fails) return false; doc.finishSave(t); await as.forget(doc); return true; };
  await save(true); const afterFail = doc.dirty;
  await save(false);
  check('SV4', 'an autosave leaves the document unsaved; a failed save leaves it unsaved; a save that works makes it saved and removes the snapshot',
    afterAuto && afterFail && !doc.dirty && (await store.keys()).length === 0, `after autosave ${afterAuto}, after a failed save ${afterFail}, after saving ${doc.dirty}`);
}

{
  // A save race, made to happen every time (as tldraw's tests do): the store holds the
  // snapshot's write open until the test lets it go. An edit made meanwhile is not in that
  // snapshot, so it must still be pending, and written at the next pause. And a document
  // saved (or closed) while its snapshot is being written must not have that snapshot turn
  // up afterwards, to be offered back at the next start.
  const held = () => {
    const store = new MemoryStore(), put = store.put.bind(store);
    let release, hold = true; const gate = new Promise(r => release = r);
    store.put = async (k, v) => { if (hold && k.startsWith('snap/')) { hold = false; await gate; } return put(k, v); };
    return { store, release };
  };
  const text = b => new TextDecoder().decode(b);
  let a; { const { store, release } = held(), doc = { id: 1, content: 'A' };
    const as = new Autosaver(store, { encode: d => new TextEncoder().encode(d.content) });
    as.changed(doc, 0); const p = as.tick([doc], 5000); await new Promise(r => setTimeout(r, 0));
    doc.content = 'B'; as.changed(doc, 5100); release(); await p;
    const later = await as.tick([doc], 20000), rec = await Autosaver.recover(store);
    a = { later: later.length, got: rec.length === 1 ? text(rec[0].bytes) : `${rec.length} snapshots`, keys: (await store.keys()).length }; }
  let b; { const { store, release } = held(), doc = { id: 2, content: 'A' };
    const as = new Autosaver(store, { encode: d => new TextEncoder().encode(d.content) });
    as.changed(doc, 0); const p = as.tick([doc], 5000); await new Promise(r => setTimeout(r, 0));
    const f = as.forget(doc); release(); await p; await f;
    b = { offered: (await Autosaver.recover(store)).length, keys: (await store.keys()).length }; }
  check('SV5', 'a save race made to happen every time: an edit made while a snapshot is being written is written at the next pause (recovery gives the edit, not the older state); a document saved while its snapshot is being written leaves nothing to recover',
    a.later === 1 && a.got === 'B' && a.keys === 2 && b.offered === 0 && b.keys === 0,
    `edit during the write: next pause wrote ${a.later}, recovery gives ${a.got}; saved during the write: ${b.offered} offered back, ${b.keys} keys left`);
}
{
  // Every premultiplied pixel survives being saved as straight colour (PNG) and read back:
  // all 32,896 pairs of colour and alpha, tried one by one, as Skia tries every pair of
  // bytes. Alpha 0 and 255, and colour 0 and alpha, come back exactly. And a straight
  // picture from another app, converted in and out twice, gives the same bytes the second
  // time as the first: the first conversion may lose information, later ones must not.
  let lost = 0, first = null;
  for (let a = 0; a <= 255; a++) for (let c = 0; c <= a; c++) {
    const back = toPremultiplied(toStraight(new Uint8ClampedArray([c, c, c, a])));
    if (back[0] !== c || back[3] !== a) { lost++; first ??= `(${c}, ${a}) came back as (${back[0]}, ${back[3]})`; }
  }
  const straight = new Uint8Array(256 * 256 * 4);
  for (let a = 0; a < 256; a++) for (let r = 0; r < 256; r++) straight.set([r, 255 - r, (r * 7) & 255, a], (a * 256 + r) * 4);
  const read1 = toPremultiplied(straight), read2 = toPremultiplied(toStraight(read1));
  let drift = 0; for (let i = 0; i < read1.length; i++) if (read1[i] !== read2[i]) drift++;
  check('OR10', 'every premultiplied pixel survives saving as straight colour and reading back: all 32,896 pairs of colour and alpha, exactly; another app\'s straight picture, read, saved and read again, gives the same bytes both times',
    lost === 0 && drift === 0, lost ? `${lost} pairs changed, first ${first}` : `32,896 pairs exact; second read differs from the first in ${drift} bytes`);
}

let failed = 0;
for (const r of results) { if (!r.pass) failed++; console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.id.padEnd(4)} ${r.name}  ${r.detail}`); }
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
