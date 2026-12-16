// Writes files with the web documents reference, so the .NET library can be checked against
// it: the same documents read the same, render the same, and save to the same bytes (WF3).
//
//   node tools/web-fixtures/make-fixtures.mjs     (from the foundation folder)
//
// Output: tests/Pen.OpenRaster.Tests/Fixtures/web/<name>.ora, <name>.resaved.ora (opened and
// saved again by the web reference), and <name>.json with the tree
// as the web reference holds it (pixels and masks as base64) and its rendered picture.
import { writeFileSync, mkdirSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const here = dirname(fileURLToPath(import.meta.url));
const ref = join(here, '../../../../build-a-pen-web-app');
const { writeOra, readOra, PW } = await import(join(ref, 'reference-documents/src/ora.js'));
const { writeZip, crc32 } = await import(join(ref, 'reference-documents/src/zip.js'));
const { encodePng } = await import(join(ref, 'reference-documents/src/png.js'));
const { Doc, layer, group, adjustment, addMask } = await import(join(ref, 'reference-compositing/src/composite.js'));
const { MODES } = await import(join(ref, 'reference-compositing/src/blend.js'));
const out = join(here, '../../tests/Pen.OpenRaster.Tests/Fixtures/web');
mkdirSync(out, { recursive: true });

// The documents reference's test document (test.mjs, everything()), unchanged.
const fill = (l, W, [r, g, b, a], x0, y0, x1, y1) => {
  x1 = Math.min(x1, W); y1 = Math.min(y1, l.h);
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) l.px.set([r * a / 255, g * a / 255, b * a / 255, a].map(Math.round), (y * W + x) * 4);
  return l;
};
function everything(W = 48, H = 36, { adjustments = true, groupExtras = true, inexact = true } = {}) {
  const d = new Doc(W, H); d.paper = [250 / 255, 245 / 255, 230 / 255];
  const flats = fill(layer('Flats', W, H), W, [200, 120, 60, 255], 6, 4, 40, 32);
  const shade = fill(layer('Shade', W, H, { clip: true, blend: 'multiply', opacity: 0.7 }), W, [40, 40, 160, 200], 20, 0, 48, 36);
  const light = fill(layer('Light', W, H, { clip: true, blend: 'screen' }), W, [255, 255, 200, 128], 0, 0, 14, 36);
  addMask(light, W, H, 255).fill(64, 0, W * 10);
  const g = group('Colors', [flats, shade, light], { opacity: 0.9 });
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
  addMask(off, W, H, 0); off.maskEnabled = false;
  kids.push(off, fill(layer('Ink', W, H), W, [20, 20, 20, 255], 3, 17, 45, 19));
  d.root.children = kids;
  return d;
}

const b64 = a => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64');
const node = n => ({ kind: n.kind, name: n.name, visible: n.visible, opacity: n.opacity, blend: n.blend ?? null, clip: !!n.clip,
  isolated: n.isolated ?? null, locked: !!n.locked, alphaLock: !!n.alphaLock, maskEnabled: n.maskEnabled !== false,
  adjust: n.adjust ? JSON.stringify(n.adjust) : null, foreign: n.foreign ? n.foreign.type : null,
  mask: n.mask ? b64(n.mask) : null, px: n.px ? b64(n.px) : null, children: n.children ? n.children.map(node) : null });
const pic = d => Doc.toBytes(d.render(d.full(), { paper: !!d.paper }));
const save = (name, bytes, { json = true } = {}) => {
  writeFileSync(join(out, `${name}.ora`), bytes);
  // What the web reference writes when it opens the file and saves it unchanged.
  writeFileSync(join(out, `${name}.resaved.ora`), writeOra(readOra(bytes).doc));
  if (!json) return;
  const { doc, warnings } = readOra(bytes);
  writeFileSync(join(out, `${name}.json`), JSON.stringify({ width: doc.width, height: doc.height,
    paper: doc.paper ? doc.paper.map(v => Math.round(v * 255)) : null, warnings,
    picture: b64(pic(doc)), children: doc.root.children.map(node) }, null, 1));
};
const enc = s => new TextEncoder().encode(s);

// 1. Everything the format keeps.
save('everything', writeOra(everything()));
// 2. The same with only what OpenRaster can say exactly (for OR3), and a bigger one (thumbnail).
save('plain-features', writeOra(everything(48, 36, { adjustments: false, groupExtras: false, inexact: false })));
save('wide', writeOra(everything(600, 300)), { json: false });     // too big to list; checked by its bytes
// 3. Another app's file (OR4).
{
  const W = 20, H = 10, red = new Uint8Array(4 * 4 * 4).fill(255).map((v, i) => i % 4 === 1 || i % 4 === 2 ? 0 : v);
  const xml = `<?xml version="1.0"?><image version="0.0.3" w="${W}" h="${H}"><stack>
    <layer name="Top" src="data/a.png" x="-2" y="8" composite-op="svg:dst-out"/>
    <stack name="Pass" isolation="auto" opacity="0.5"><layer name="Mult" src="data/a.png" x="3" y="2" composite-op="svg:multiply" visibility="hidden"/></stack>
    <layer name="Bottom" src="data/a.png" x="10" y="3" opacity="0.25"/></stack></image>`;
  save('other-app', writeZip([{ name: 'mimetype', data: enc('image/openraster'), store: true },
    { name: 'stack.xml', data: enc(xml) }, { name: 'data/a.png', data: encodePng(red, 4, 4) }]));
}
// 4. A later version's vector layer, under another prefix (OR5).
{
  const W = 16, H = 16, strokes = enc('{"strokes":[{"points":[[1,2,0.5],[9,9,0.8]]}]}');
  const look = encodePng(new Uint8Array(W * H * 4).map((_, i) => i % 4 === 3 ? (i % 7 ? 255 : 0) : 99), W, H);
  const xml = `<?xml version="1.0"?><image version="0.0.6" w="${W}" h="${H}" xmlns:v="${PW}" v:version="3"><stack>
    <layer name="Lines" src="data/vec.png" v:type="vector" v:data="data/vec.json" v:smoothing="0.4"/>
    <layer name="Paint" src="data/p.png"/></stack></image>`;
  save('newer-vector', writeZip([{ name: 'mimetype', data: enc('image/openraster'), store: true },
    { name: 'stack.xml', data: enc(xml) }, { name: 'data/vec.json', data: strokes },
    { name: 'data/vec.png', data: look }, { name: 'data/p.png', data: encodePng(new Uint8Array(W * H * 4), W, H) }]));
}
// 5. That vector layer's picture painted on in another app (OR9).
{
  const W = 16, H = 16, strokes = enc('{"strokes":[]}');
  const look = encodePng(new Uint8Array(W * H * 4).map((_, i) => i % 4 === 3 ? 255 : 10), W, H);
  const edited = encodePng(new Uint8Array(W * H * 4).map((_, i) => i % 4 === 3 ? 255 : 200), W, H);
  const xml = `<?xml version="1.0"?><image version="0.0.6" w="${W}" h="${H}" xmlns:pw="${PW}" pw:version="2"><stack>
    <layer name="Lines" src="data/vec.png" pw:type="vector" pw:data="data/vec.json" pw:src-crc="${crc32(look).toString(16)}"/></stack></image>`;
  save('edited-vector', writeZip([{ name: 'mimetype', data: enc('image/openraster'), store: true },
    { name: 'stack.xml', data: enc(xml) }, { name: 'data/vec.json', data: strokes }, { name: 'data/vec.png', data: edited }]));
}
// 6. A masked layer whose picture another app replaced, keeping our attributes (OR6).
{
  const W = 8, H = 8, d = new Doc(W, H); d.paper = null;
  const l = fill(layer('Masked', W, H), W, [255, 0, 0, 255], 0, 0, 8, 8); addMask(l, W, H, 0);
  d.root.children = [l];
  const { readZip } = await import(join(ref, 'reference-documents/src/zip.js'));
  const es = readZip(writeOra(d)), xml = new TextDecoder().decode(es.find(e => e.name === 'stack.xml').data);
  const src = xml.match(/ src="([^"]+)"/)[1], i = es.findIndex(e => e.name === src);
  es[i] = { name: src, data: encodePng(new Uint8Array(W * H * 4).map((_, k) => k % 4 === 3 || k % 4 === 2 ? 255 : 0), W, H) };
  save('edited-masked', writeZip(es));
}
console.log('wrote fixtures to', out);

// ---- selections and vectors, for Pen.Document's tests ----------------------------------------
{
  const sel = await import(join(ref, 'reference-selections/src/selection.js'));
  const dout = join(here, '../../tests/Pen.Document.Tests/Fixtures/web');
  mkdirSync(dout, { recursive: true });
  const W = 64, H = 48, q = m => Buffer.from(Uint8Array.from(m.m, v => Math.round(v * 255))).toString('base64');
  const star = [[32, 2], [40, 40], [4, 16], [60, 16], [24, 40]];
  const lasso = []; for (let i = 0; i < 90; i++) { const a = i / 90 * Math.PI * 2, r = 14 + 6 * Math.sin(5 * a); lasso.push([30 + r * Math.cos(a), 24 + r * Math.sin(a)]); }
  const r1 = sel.rect(W, H, 4.25, 3.5, 30.75, 20), e1 = sel.ellipse(W, H, 40.3, 25.7, 17.2, 11.4);
  const block = sel.rect(W, H, 10, 10, 40, 30);
  const picture = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) picture.set(x < 20 || (y > 30 && x < 50) ? [200, 10, 10, 255] : [10 + x, 10, 200, 255], (y * W + x) * 4);
  writeFileSync(join(dout, 'selections.json'), JSON.stringify({ width: W, height: H, star, lassoPoints: lasso,
    rect: q(r1), ellipse: q(e1), starNonzero: q(sel.polygon(W, H, star, 'nonzero')), starEvenodd: q(sel.polygon(W, H, star, 'evenodd')),
    lasso: q(sel.polygon(W, H, lasso)), add: q(sel.combine(r1, e1, 'add')), subtract: q(sel.combine(r1, e1, 'subtract')), intersect: q(sel.combine(r1, e1, 'intersect')),
    feather: q(sel.feather(block, 6)), grow: q(sel.grow(block, 3)), shrink: q(sel.grow(block, 3, true)),
    picture: b64(picture), wand: q(sel.magicWand(picture, W, H, 2, 2, { tolerance: 40 })), wandAll: q(sel.magicWand(picture, W, H, 2, 2, { tolerance: 40, contiguous: false })) }));
  // The vectors reference's engine 1 fixture, copied as it is (it is never remade).
  writeFileSync(join(dout, 'engine1.json'), (await import('fs')).readFileSync(join(ref, 'reference-vectors/fixtures/engine1.json')));
}

// ---- recorded marks (engine 2), for Pen.Document's tests -------------------------------------
// A stroke recorded by the vectors reference (marks.js), the same stroke after moving an
// anchor, after changing the pressure at one, and an engine 1 polyline after moving an anchor
// (made engine 2 first). The tests redo each edit with VectorMarks and compare.
{
  const vs = await import(join(ref, 'reference-vectors/src/stroke.js'));
  const vm = await import(join(ref, 'reference-vectors/src/marks.js'));
  const ve = await import(join(ref, 'reference-vectors/src/edit.js'));
  const dout = join(here, '../../tests/Pen.Document.Tests/Fixtures/web');
  const W = 240, H = 200, path = [];
  for (let i = 0; i <= 200; i++) path.push({ x: 20 + i, y: 100 + 30 * Math.sin(i / 25), p: 0.3 + 0.6 * Math.sin(i / 64) ** 2 });
  const rec = vm.recordStroke(path, { id: 'rec', size: 10, brush: { spacing: 0.15, scatter: 2.5 }, seed: 777 });
  const moved = { ...ve.moveAnchor(rec, 2, 30, -20).stroke, id: 'moved' };
  const thin = { ...ve.setPressure(rec, 3, 0.15).stroke, id: 'thin' };
  const grid = vs.polyline([[20, 170, 0.5], [90, 185, 1], [150, 170, 0.7]], { id: 'grid', size: 8, brush: { spacing: 0.1, scatter: 1.5 }, seed: 31 });
  const gridMoved = { ...ve.moveAnchor(grid, 1, 0, -40).stroke, id: 'gridMoved' };
  const layer = [rec, moved, thin, grid, gridMoved], alpha = new Float32Array(W * H);
  for (const s of layer) vs.render(s, alpha, W, H);
  writeFileSync(join(dout, 'marks.json'), JSON.stringify({
    width: W, height: H, path: path.map(q => [q.x, q.y, q.p]), layer: vs.toJSON(layer),
    edits: { moved: { anchor: 2, dx: 30, dy: -20 }, thin: { anchor: 3, p: 0.15 }, gridMoved: { anchor: 1, dx: 0, dy: -40 } },
    alpha8: Buffer.from(Uint8Array.from(alpha, v => Math.round(v * 255))).toString('base64') }));
}
