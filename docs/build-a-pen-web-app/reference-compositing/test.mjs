// Checks for the compositing reference.   node test.mjs
// Expected values are worked out by hand on the pages (Part 3, pages 5 to 7), not by
// running the formulas being tested.
import { blendColor, SEPARABLE, MODES, toLinear, toSrgb } from './src/blend.js';
import { adjustColor } from './src/adjust.js';
import { Doc, layer, group, adjustment, addMask, dab } from './src/composite.js';

const results = [];
const check = (id, name, pass, detail = '') => results.push({ id, name, pass: !!pass, detail });
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;
const fmt = v => Array.from(v).map(n => +(+n).toFixed(4)).join(', ');
const W = 8, H = 4;

// Paint a layer pixel: straight colour 0..1 and alpha 0..1, stored premultiplied 8-bit.
function put(l, x, y, [r, g, b], a = 1) { l.px.set([r * a * 255, g * a * 255, b * a * 255, a * 255].map(Math.round), (y * l.w + x) * 4); }
function fill(l, rgb, a = 1) { for (let y = 0; y < l.h; y++) for (let x = 0; x < l.w; x++) put(l, x, y, rgb, a); }
const at = (pic, x, y, w = W) => pic.slice((y * w + x) * 4, (y * w + x) * 4 + 4);
const bytes = pic => Doc.toBytes(pic);
const maxDiff = (a, b) => { let m = 0; for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i])); return m; };

// ---- page 5: blend modes -------------------------------------------------------------------
{
  // Backdrop 0.6, source 0.3 and 0.8, one channel. Worked out by hand in the page's table.
  const table = {
    normal: [0.3, 0.8], multiply: [0.18, 0.48], darken: [0.3, 0.6], 'color-burn': [0, 0.5],
    screen: [0.72, 0.92], lighten: [0.6, 0.8], 'color-dodge': [0.6 / 0.7, 1], add: [0.9, 1],
    overlay: [0.44, 0.84], 'soft-light': [0.504, 0.6 + 0.6 * (Math.sqrt(0.6) - 0.6)], 'hard-light': [0.36, 0.84],
    difference: [0.3, 0.2], exclusion: [0.54, 0.44],
  };
  const bad = [];
  for (const [mode, [lo, hi]] of Object.entries(table)) {
    const f = SEPARABLE[mode];
    if (!f || !near(f(0.6, 0.3), lo, 1e-9) || !near(f(0.6, 0.8), hi, 1e-9)) bad.push(`${mode}: ${f ? `${f(0.6, 0.3)}, ${f(0.6, 0.8)}` : 'missing'}`);
  }
  check('BM1', 'each separable mode gives the table\'s values for backdrop 0.6 and source 0.3 and 0.8', bad.length === 0 && Object.keys(table).length === 13,
    bad.join('; ') || `${Object.keys(table).length} modes match`);
}
{
  // On an empty backdrop every mode shows the layer's own colour; over a half-transparent
  // backdrop the (1 − αb) term matters; opacity 0 is the layer hidden.
  const bad = [];
  for (const mode of MODES) {
    const d = new Doc(1, 1), l = layer('L', 1, 1, { blend: mode });
    put(l, 0, 0, [0.8, 0.4, 0.2]); d.root.children.push(l);
    const p = d.render(undefined, { paper: false });
    if (!near(p[0], 0.8, 0.003) || !near(p[1], 0.4, 0.003) || !near(p[2], 0.2, 0.003) || !near(p[3], 1)) bad.push(`${mode} on empty: ${fmt(p)}`);
  }
  // Half-transparent backdrop of colour 0.6 (premultiplied 0.3, alpha 0.5), multiply 0.3:
  // mixed = 0.5 × 0.3 + 0.5 × 0.18 = 0.24, alpha 1.
  const d = new Doc(1, 1), under = layer('under', 1, 1), over = layer('over', 1, 1, { blend: 'multiply' });
  put(under, 0, 0, [0.6, 0.6, 0.6], 0.5); put(over, 0, 0, [0.3, 0.3, 0.3]);
  d.root.children.push(under, over);
  const half = d.render(undefined, { paper: false });
  const hidden = new Doc(1, 1), h1 = layer('a', 1, 1), h2 = layer('b', 1, 1, { blend: 'difference', opacity: 0 });
  put(h1, 0, 0, [0.6, 0.2, 0.9]); put(h2, 0, 0, [1, 1, 1]); hidden.root.children.push(h1, h2);
  const zero = hidden.render();
  check('BM2', 'on an empty backdrop every mode shows the layer\'s own colour; over a half-transparent backdrop the (1 − αb) term gives 0.24; at opacity 0 the layer changes nothing',
    bad.length === 0 && near(half[0], 0.24, 0.003) && near(half[3], 1) && near(zero[0], 0.6, 0.003) && near(zero[1], 0.2, 0.003),
    `${bad.join('; ') || 'all modes show their colour on empty'}; half-transparent multiply: ${fmt(half)}; opacity 0: ${fmt(zero)}`);
}
{
  // Non-separable modes, worked by hand on the page: backdrop (0.2, 0.4, 0.6), source (0.9, 0.1, 0.1).
  const cb = [0.2, 0.4, 0.6], cs = [0.9, 0.1, 0.1];
  const want = { color: [0.922, 0.122, 0.122], luminosity: [0.178, 0.378, 0.578], hue: [0.642, 0.242, 0.242], saturation: [0.038, 0.438, 0.838] };
  const bad = Object.entries(want).filter(([m, v]) => blendColor(m, cb, cs).some((c, i) => !near(c, v[i], 1e-9))).map(([m]) => `${m}: ${fmt(blendColor(m, cb, cs))}`);
  check('BM3', 'hue, saturation, colour and luminosity give the page\'s worked values', bad.length === 0, bad.join('; ') || 'all four match');
}
{
  // The engine blends in sRGB, as stored: 50% red over green gives (0.5, 0.5, 0), which is
  // 128 in 8 bits. Mixing in linear light would give about 188 (worked out on the page).
  const d = new Doc(1, 1), g = layer('green', 1, 1), r = layer('red', 1, 1, { opacity: 0.5 });
  put(g, 0, 0, [0, 1, 0]); put(r, 0, 0, [1, 0, 0]); d.root.children.push(g, r);
  const out = bytes(d.render());
  const linear = Math.round(toSrgb(0.5 * toLinear(1)) * 255);
  check('BM4', 'colours mix in sRGB, as stored: 50% red over green is (128, 128, 0); in linear light it would be about (188, 188, 0)',
    out[0] === 128 && out[1] === 128 && out[2] === 0 && linear === 188, `sRGB: ${fmt(out.slice(0, 3))}; linear would be ${linear}`);
}

// ---- page 6: groups, clipping and masks ------------------------------------------------------
{
  // Two overlapping opaque black squares in a group at 50% on white: isolated gives 0.5
  // everywhere; pass-through gives 0.25 where they overlap.
  const make = isolated => {
    const d = new Doc(3, 1), a = layer('a', 3, 1), b = layer('b', 3, 1);
    put(a, 0, 0, [0, 0, 0]); put(a, 1, 0, [0, 0, 0]); put(b, 1, 0, [0, 0, 0]); put(b, 2, 0, [0, 0, 0]);
    d.root.children.push(group('g', [a, b], { opacity: 0.5, isolated })); return bytes(d.render());
  };
  const iso = make(true), pass = make(false);
  check('GM1', 'a group at 50%: isolated, the overlap is 0.5 like the rest (128); pass-through, it is 0.25 (64)',
    iso[0] === 128 && iso[4] === 128 && iso[8] === 128 && pass[0] === 128 && pass[4] === 64,
    `isolated ${iso[0]}, ${iso[4]}, ${iso[8]}; pass-through ${pass[0]}, ${pass[4]}, ${pass[8]}`);
}
{
  // A base layer with alpha 1, 0.5 and 0; a red multiply layer clipped to it; then a layer
  // that is not clipped. Paper white.
  const make = ({ hideBase = false, groupBase = false } = {}) => {
    const d = new Doc(3, 1), base = layer('base', 3, 1, { visible: !hideBase });
    put(base, 0, 0, [0.5, 0.5, 0.5], 1); put(base, 1, 0, [0.5, 0.5, 0.5], 0.5);
    const shade = layer('shade', 3, 1, { clip: true, blend: 'multiply' }); fill(shade, [1, 0, 0]);
    const kids = d.root.children;
    if (groupBase) kids.push(group('base group', [base]), shade); else kids.push(base, shade);
    return bytes(d.render());
  };
  const plain = make(), hidden = make({ hideBase: true }), grouped = make({ groupBase: true });
  // A layer marked clipped directly above an adjustment has no base: it is not shown,
  // and does not clip to whatever layer happens to be below the adjustment.
  const adj = (() => {
    const d = new Doc(3, 1), base = layer('base', 3, 1); fill(base, [0.5, 0.5, 0.5]); base.px.fill(0, 8);
    const first = layer('first', 3, 1, { clip: true });               // a clip run on the base...
    const shade = layer('shade', 3, 1, { clip: true }); fill(shade, [1, 0, 0]);
    // ...interrupted by an adjustment that is not clipped: the run ends there.
    d.root.children.push(base, first, adjustment('none', { kind: 'levels', inBlack: 0, inWhite: 1, gamma: 1, outBlack: 0, outWhite: 1 }), shade);
    return bytes(d.render());
  })();
  // x=0: grey 0.5 multiplied by red → (0.5, 0, 0) = (128, 0, 0).
  // x=1: base 50% grey over white = 0.75; the shade at alpha 0.5: 0.5 × 0.75 × red + 0.5 × 0.75 → (0.75, 0.375, 0.375),
  //      which would be (191, 96, 96); stored in 8 bits, "50%" is 128/255, which makes it (191, 95, 95).
  // x=2: no base paint: white.
  const ok = r => r[0] === 128 && r[1] === 0 && r[4] === 191 && r[5] === 95 && r[8] === 255 && r[9] === 255;
  check('GM2', 'a clipped multiply layer shows only where its base has paint, in proportion to the base\'s alpha; hiding the base hides it; a group can be the base; an adjustment cannot',
    ok(plain) && ok(grouped) && hidden.every(v => v === 255) && adj[0] === 128 && adj[1] === 128 && adj[8] === 255,
    `layer base ${fmt(plain.slice(0, 12))}; group base same: ${ok(grouped)}; base hidden all white: ${hidden.every(v => v === 255)}; clipped above an adjustment not shown: ${adj[1] === 128}`);
}
{
  // A black layer with a mask of 0, 128 and 255 on white paper; deleting the mask brings
  // every pixel back; painting the mask with the eraser hides.
  const d = new Doc(3, 1), l = layer('ink', 3, 1); fill(l, [0, 0, 0]); d.root.children.push(l);
  const m = addMask(l, 3, 1); m.set([0, 128, 255]);
  const masked = bytes(d.render());
  const pixels = Array.from(l.px);
  l.mask = null; const unmasked = bytes(d.render());
  addMask(l, 3, 1);
  const s = d.beginStroke(l, { target: 'mask', erase: true }); s.mask[2] = 1; d.commitStroke();
  const erased = bytes(d.render());
  check('GM3', 'a mask of 0, 128 and 255 shows none, half and all of the layer; removing it restores every pixel; the eraser on a mask hides and leaves the pixels alone',
    masked[0] === 255 && masked[4] === 127 && masked[8] === 0 && unmasked.slice(0, 12).every((v, i) => i % 4 === 3 || v === 0) && l.mask[2] === 0 && erased[8] === 255 && Array.from(l.px).join() === pixels.join(),
    `masked ${masked[0]}, ${masked[4]}, ${masked[8]}; without the mask all black: ${unmasked[0] === 0 && unmasked[8] === 0}; after erasing the mask: ${erased[8]}`);
}

// A document with every kind of node, and a list of places to paint in it.
function scene() {
  const d = new Doc(W, H, { paper: [0.95, 0.93, 0.9] });
  const sketch = layer('sketch', W, H, { opacity: 0.4 }); fill(sketch, [0.3, 0.3, 0.6]);
  const flats = layer('flats', W, H); for (let x = 1; x < 7; x++) for (let y = 0; y < H; y++) put(flats, x, y, [0.9, 0.7, 0.5], x === 1 ? 0.5 : 1);
  const shadow = layer('shadow', W, H, { clip: true, blend: 'multiply', opacity: 0.8 }); for (let x = 3; x < 8; x++) for (let y = 0; y < H; y++) put(shadow, x, y, [0.5, 0.4, 0.7]);
  const light = layer('light', W, H, { clip: true, blend: 'screen' }); put(light, 2, 1, [0.4, 0.4, 0.2]);
  const iso = group('colours', [flats, shadow, light], { opacity: 0.85 });
  addMask(iso, W, H).fill(200, 0, W);
  const pt1 = layer('pt child', W, H, { blend: 'overlay' }); for (let x = 0; x < 4; x++) put(pt1, x, 2, [0.2, 0.8, 0.3], 0.7);
  const pass = group('effects', [pt1], { isolated: false, opacity: 0.6 });
  const tint = adjustment('tint', { kind: 'hsl', hue: 25, saturation: -0.3, lightness: 0.1 }, { opacity: 0.9 });
  const ink = layer('ink', W, H); for (let x = 0; x < W; x++) put(ink, x, 3, [0.05, 0.05, 0.1], x % 2 ? 1 : 0.6);
  d.root.children.push(sketch, iso, pass, tint, ink);
  return { d, sketch, flats, shadow, light, iso, pt1, pass, tint, ink };
}
const cases = [
  ['a normal layer below an adjustment', s => s.sketch, {}],
  ['a clipping base', s => s.flats, { color: [0.2, 0.6, 0.9] }],
  ['a clipped multiply layer', s => s.shadow, { color: [0.3, 0.1, 0.5] }],
  ['a clipped screen layer, erasing', s => s.light, { erase: true }],
  ['a child of a pass-through group', s => s.pt1, { color: [1, 0.2, 0.2] }],
  ['the topmost layer', s => s.ink, { color: [0.9, 0.9, 0.2], opacity: 0.5 }],
  ['an alpha-locked layer', s => s.flats, { color: [0.1, 0.8, 0.1], alphaLock: true }],
  ['a group\'s mask', s => s.iso, { target: 'mask', color: [0.2, 0.2, 0.2] }],
  ['a layer\'s mask, erasing', s => s.shadow, { target: 'mask', erase: true }],
];
const paint = (s, node, opts, beforeDabs = () => {}) => {
  const st = s.d.beginStroke(node, opts);
  beforeDabs();                    // the cache is built here: when the stroke starts, before any paint
  dab(st, W, 3.2, 1.6, 2.2); dab(st, W, 5.5, 2.2, 1.4);
  return st;
};
{
  const bad = [];
  for (const [name, pick, opts] of cases) {
    const s = scene(), node = pick(s);
    paint(s, node, opts);
    const live = bytes(s.d.render());
    s.d.commitStroke();
    const after = bytes(s.d.render());
    const diff = maxDiff(live, after);
    if (diff > 2) bad.push(`${name}: ${diff}`);
  }
  check('GM4', 'the live stroke looks as it will when committed, within 2/255, on every kind of layer and mask', bad.length === 0,
    bad.join('; ') || `${cases.length} cases`);
}
{
  // The cache: the state just before the first operation that reads the painted node,
  // kept for the whole document when the stroke starts; each frame then resumes from it
  // over the dirty rectangle, with whatever has been painted since.
  const bad = [], counts = [];
  const r = { x0: 1, y0: 0, x1: 7, y1: 3 };
  for (const [name, pick, opts] of cases) {
    const s = scene(), node = pick(s);
    paint(s, node, opts, () => s.d.buildCache(node.id));
    const full = s.d.render(r);
    s.d.stats.ops = 0;
    const fast = s.d.resume(r);
    const ran = s.d.stats.ops, total = s.d.compile().length;
    counts.push(`${name} ${ran}/${total}`);
    let same = full.length === fast.length;
    for (let i = 0; same && i < full.length; i++) if (full[i] !== fast[i]) same = false;
    if (!same) bad.push(`${name}: differs by ${maxDiff(full, fast)}`);
  }
  check('GM5', 'resuming from the cache gives exactly the full composite, in every case, running only the operations from the painted node on',
    bad.length === 0, bad.join('; ') || counts.join('; '));
}
{
  // The same cache stored in 8 bits: within 1/255 on screen.
  let worst = 0;
  const r = { x0: 0, y0: 0, x1: W, y1: H };
  for (const [, pick, opts] of cases) {
    const s = scene(), node = pick(s);
    paint(s, node, opts, () => s.d.buildCache(node.id, { precision: 'u8' }));
    worst = Math.max(worst, maxDiff(bytes(s.d.render(r)), bytes(s.d.resume(r))));
  }
  check('GM6', 'a cache kept in 8 bits per channel stays within 1/255 of the full composite', worst <= 1, `largest difference ${worst}/255`);
}

// ---- page 7: adjustment layers ---------------------------------------------------------------
{
  const inv = adjustColor({ kind: 'invert' }, [0.2, 0.4, 0.6]);
  const lv = { kind: 'levels', inBlack: 0.2, inWhite: 0.8, gamma: 1, outBlack: 0, outWhite: 1 };
  const lv2 = { ...lv, gamma: 2 };
  const levels = adjustColor(lv, [0.2, 0.5, 0.8]), gamma = adjustColor(lv2, [0.5, 0.5, 0.5]);
  const hue = adjustColor({ kind: 'hsl', hue: 120 }, [1, 0, 0]);
  const grey = adjustColor({ kind: 'hsl', saturation: -1 }, [1, 0, 0]);
  const light = adjustColor({ kind: 'hsl', lightness: 0.5 }, [0.5, 0, 0]);
  const ok = [near(inv[0], 0.8) && near(inv[1], 0.6) && near(inv[2], 0.4),
    near(levels[0], 0) && near(levels[1], 0.5) && near(levels[2], 1), near(gamma[0], Math.SQRT1_2),
    near(hue[0], 0) && near(hue[1], 1) && near(hue[2], 0), grey.every(v => near(v, 0.5)),
    near(light[0], 1) && near(light[1], 0.25) && near(light[2], 0.25)];
  check('AJ1', 'invert, levels and hue/saturation/lightness give the page\'s worked values', ok.every(Boolean),
    `invert ${fmt(inv)}; levels ${fmt(levels)}; gamma 2 at 0.5: ${gamma[0].toFixed(4)}; hue +120 on red ${fmt(hue)}; saturation −1 ${fmt(grey)}; lightness +0.5 on dark red ${fmt(light)}`);
}
{
  // Invert between a red layer and a blue one: red turns cyan, blue stays blue. Hidden, or
  // at opacity 0, the picture is exactly as without it. Inside an isolated group it
  // changes only the group's own paint, not the paper.
  const build = adj => {
    const d = new Doc(2, 1), red = layer('red', 2, 1), blue = layer('blue', 2, 1);
    put(red, 0, 0, [1, 0, 0]); put(red, 1, 0, [1, 0, 0]); put(blue, 1, 0, [0, 0, 1]);
    d.root.children.push(red); if (adj) d.root.children.push(adj); d.root.children.push(blue); return d;
  };
  const on = bytes(build(adjustment('inv', { kind: 'invert' })).render());
  const without = build(null).render();
  const hidden = build(adjustment('inv', { kind: 'invert' }, { visible: false })).render();
  const zero = build(adjustment('inv', { kind: 'invert' }, { opacity: 0 })).render();
  const same = (a, b) => a.every((v, i) => v === b[i]);
  const d = new Doc(2, 1), inside = layer('red', 2, 1); put(inside, 0, 0, [1, 0, 0]);
  d.root.children.push(group('g', [inside, adjustment('inv', { kind: 'invert' })]));
  const grouped = bytes(d.render());
  check('AJ2', 'an adjustment changes only what is below it (red to cyan, blue stays blue); hidden or at 0 the picture is exactly as without it; in an isolated group it leaves the paper alone',
    on[0] === 0 && on[1] === 255 && on[2] === 255 && on[4] === 0 && on[6] === 255 && same(hidden, without) && same(zero, without) && grouped[0] === 0 && grouped[1] === 255 && grouped[4] === 255 && grouped[5] === 255,
    `below ${fmt(on.slice(0, 3))}, above ${fmt(on.slice(4, 7))}; hidden exact: ${same(hidden, without)}; opacity 0 exact: ${same(zero, without)}; in a group, the paper stays white: ${grouped[4] === 255}`);
}
{
  // A mask on an adjustment: 128 gives half the effect.
  const d = new Doc(2, 1), l = layer('grey', 2, 1); put(l, 0, 0, [0.2, 0.2, 0.2]); put(l, 1, 0, [0.2, 0.2, 0.2]);
  const inv = adjustment('inv', { kind: 'invert' }); addMask(inv, 2, 1).set([255, 128]);
  d.root.children.push(l, inv);
  const p = d.render();
  check('AJ3', 'an adjustment\'s mask sets its strength: 255 inverts 0.2 to 0.8; 128 gives about 0.5',
    near(p[0], 0.8, 1e-6) && near(p[4], 0.2 + 0.6 * 128 / 255, 1e-6), `${p[0].toFixed(4)}, ${p[4].toFixed(4)}`);
}

{
  // Every pair of bytes (as Skia's Blend_byte_multiply tests): a grey layer of value v under
  // a mask of value o, over nothing, must give round(v × o / 255), all 65,536 pairs, and
  // exactly v at o = 255 and exactly 0 at o = 0. The same measure, applied to two quick
  // approximations of x × y / 255, shows what it catches: (x × y) >> 8 makes full strength
  // slightly weaker (255 × 255 gives 254), so every opaque stroke dims a little on each pass.
  const d = new Doc(256, 256), l = layer('grey', 256, 256), m = addMask(l, 256, 256);
  for (let o = 0; o < 256; o++) for (let v = 0; v < 256; v++) { l.px.set([v, v, v, 255], (o * 256 + v) * 4); m[o * 256 + v] = o; }
  d.root.children.push(l);
  const got = bytes(d.render(d.full(), { paper: false }));
  const grade = f => { let off = 0, ends = 0; for (let o = 0; o < 256; o++) for (let v = 0; v < 256; v++) {
    const want = Math.round(v * o / 255), have = f(v, o, (o * 256 + v) * 4);
    if (have !== want) { off++; if (o === 0 || o === 255 || v === 0 || v === 255) ends++; } } return { off, ends }; };
  const ours = grade((v, o, i) => got[i] + (got[i + 3] === o ? 0 : 1000));
  const shift = grade((v, o) => (v * o) >> 8), exact = grade((v, o) => ((v * o + 128) * 257) >> 16);
  check('BM5', 'every pair of bytes: a layer of value v under a mask of o gives round(v × o / 255) for all 65,536 pairs, exactly v at full strength and 0 at none (and the check fails (x × y) >> 8, which is off at the ends)',
    ours.off === 0 && shift.ends > 0 && exact.off === 0, `ours: ${ours.off} pairs off; (x × y) >> 8: ${shift.off} off, ${shift.ends} of them at 0 or 255; ((x × y + 128) × 257) >> 16: ${exact.off} off`);
}

let failed = 0;
for (const r of results) { if (!r.pass) failed++; console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.id.padEnd(4)} ${r.name}  ${r.detail}`); }
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
