// Checks for the selections reference (Part 3, pages 11 to 13).   node test.mjs
import { rect, ellipse, polygon, combine, invert, feather, magicWand, paintThrough, makeMask } from './src/selection.js';
import { makeTransform, lift, render, cutOff, apply } from './src/transform.js';
import { fillRegion } from './src/fill.js';

const results = [];
const check = (id, name, pass, detail = '') => results.push({ id, name, pass: !!pass, detail });
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;
const sum = m => m.m.reduce((a, b) => a + b, 0);
const layerOf = (w, h) => ({ w, h, px: new Uint8ClampedArray(w * h * 4) });
const put = (l, x, y, [r, g, b], a = 1) => l.px.set([r * a, g * a, b * a, a].map(v => Math.round(v * 255)), (y * l.w + x) * 4);

// ---- page 11: selections ----------------------------------------------------------------------
{
  // A rectangle from (2.25, 3.5) to (10.75, 9) covers 8.5 × 5.5 = 46.75 pixels; an ellipse
  // with radii 20 and 12 covers π × 240 ≈ 753.98.
  const r = rect(20, 20, 2.25, 3.5, 10.75, 9), e = ellipse(60, 40, 30, 20, 20, 12);
  const edge = r.m[3 * 20 + 2];                     // the corner pixel: 0.75 × 0.5
  check('SE1', 'a rectangle and an ellipse cover the areas the geometry says, with partly covered edge pixels',
    near(sum(r), 46.75, 1e-9) && near(edge, 0.375, 1e-9) && Math.abs(sum(e) - Math.PI * 240) / (Math.PI * 240) < 0.005,
    `rectangle ${sum(r)} (want 46.75), corner ${edge}; ellipse ${sum(e).toFixed(2)} (want ${(Math.PI * 240).toFixed(2)})`);
}
{
  // A five-pointed star drawn in one line crosses itself: under 'nonzero' its middle is
  // selected, under 'evenodd' it is a hole. A loop drawn twice round a square: 'nonzero'
  // selects it, 'evenodd' does not.
  const star = Array.from({ length: 5 }, (_, i) => { const a = -Math.PI / 2 + i * 4 * Math.PI / 5; return [50 + 40 * Math.cos(a), 50 + 40 * Math.sin(a)]; });
  const sq = [[20, 20], [80, 20], [80, 80], [20, 80]], twice = [...sq, ...sq];
  const nz = polygon(100, 100, star, 'nonzero'), eo = polygon(100, 100, star, 'evenodd');
  const t2 = polygon(100, 100, twice, 'nonzero'), t2eo = polygon(100, 100, twice, 'evenodd');
  const mid = 50 * 100 + 50;
  check('SE2', 'a lasso that crosses itself: with the non-zero rule the middle of a star and a square circled twice are selected; with even-odd they are holes',
    nz.m[mid] === 1 && eo.m[mid] === 0 && t2.m[mid] === 1 && t2eo.m[mid] === 0, `star middle: nonzero ${nz.m[mid]}, evenodd ${eo.m[mid]}; circled twice: nonzero ${t2.m[mid]}, evenodd ${t2eo.m[mid]}`);
}
{
  // Two overlapping 10 × 10 squares, overlapping by 5 × 10: add 150, subtract 50, intersect 50.
  const a = rect(40, 20, 5, 5, 15, 15), b = rect(40, 20, 10, 5, 20, 15);
  const add = sum(combine(a, b, 'add')), sub = sum(combine(a, b, 'subtract')), int = sum(combine(a, b, 'intersect'));
  const inv = sum(invert(a));
  const f = feather(rect(60, 60, 15, 15, 45, 45), 4);
  check('SE3', 'add, subtract and intersect give 150, 50 and 50 pixels; invert the rest; feathering keeps the area and the middle, and softens the edge',
    near(add, 150) && near(sub, 50) && near(int, 50) && near(inv, 800 - 100) && Math.abs(sum(f) - 900) < 9 && near(f.m[30 * 60 + 30], 1, 1e-6) && f.m[30 * 60 + 15] > 0.3 && f.m[30 * 60 + 15] < 0.7,
    `add ${add}, subtract ${sub}, intersect ${int}, invert ${inv}; feathered area ${sum(f).toFixed(1)} (900), edge ${f.m[30 * 60 + 15].toFixed(2)}`);
}
{
  // Painting a whole layer red through a rectangle selection changes nothing outside it,
  // all of it inside, and part of the edge pixels.
  const l = layerOf(20, 10); for (let i = 0; i < 200; i++) put(l, i % 20, Math.floor(i / 20), [0, 0, 1]);
  const before = Array.from(l.px);
  const sel = rect(20, 10, 4.5, 2, 12, 8);
  paintThrough(l, new Float32Array(200).fill(1), sel, [1, 0, 0]);
  let outside = 0;
  for (let i = 0; i < 200; i++) if (sel.m[i] === 0 && l.px[i * 4] !== before[i * 4]) outside++;
  const inside = l.px[(5 * 20 + 8) * 4], edge = l.px[(5 * 20 + 4) * 4];
  check('SE4', 'painting through a selection changes no pixel outside it, all of it inside, and half of a half-covered edge pixel',
    outside === 0 && inside === 255 && edge === 128, `outside changed: ${outside}; inside red ${inside}; edge red ${edge}`);
}
{
  // Two separate red squares and a pink one. Contiguous from the first red: only it.
  // Not contiguous: both reds. A tolerance large enough takes the pink too.
  const l = layerOf(30, 10);
  for (let y = 2; y < 8; y++) for (let x = 2; x < 8; x++) { put(l, x, y, [1, 0, 0]); put(l, x + 10, y, [1, 0, 0]); put(l, x + 20, y, [1, 0.3, 0.3]); }
  const n = m => sum(m);
  const one = magicWand(l.px, 30, 10, 3, 3, { tolerance: 10 }), both = magicWand(l.px, 30, 10, 3, 3, { tolerance: 10, contiguous: false });
  const wide = magicWand(l.px, 30, 10, 3, 3, { tolerance: 90, contiguous: false });
  check('SE5', 'the magic wand: contiguous takes the connected area only (36 px); not contiguous, every match (72); a wider tolerance takes the pink too (108)',
    n(one) === 36 && n(both) === 72 && n(wide) === 108, `${n(one)}, ${n(both)}, ${n(wide)}`);
}

// ---- page 12: transforms ----------------------------------------------------------------------
// A small picture with a soft edge, to transform.
function picture(w = 32, h = 32) {
  const l = layerOf(w, h);
  for (let y = 6; y < 20; y++) for (let x = 8; x < 22; x++) put(l, x, y, [x / 32, 0.5, y / 32], (x === 8 || y === 19) ? 0.5 : 1);
  return l;
}
const same = (a, b, tol = 0) => a.every((v, i) => Math.abs(v - b[i]) <= tol);
{
  // A move by whole pixels, and four quarter turns about a pixel corner, give back the
  // original exactly, with nearest and with bilinear.
  let ok = true; const detail = [];
  for (const mode of ['nearest', 'bilinear']) {
    const l = picture(), orig = Array.from(l.px);
    const fl = lift(l, null);
    const moved = layerOf(32, 32); apply(moved, fl, makeTransform({ dx: 3, dy: -2 }), mode);
    const back = layerOf(32, 32); apply(back, { w: 32, h: 32, px: Float32Array.from(moved.px, v => v / 255) }, makeTransform({ dx: -3, dy: 2 }), mode);
    let turned = { w: 32, h: 32, px: Float32Array.from(orig, v => v / 255) };
    for (let k = 0; k < 4; k++) { const out = layerOf(32, 32); apply(out, turned, makeTransform({ angle: Math.PI / 2, px: 16, py: 16 }), mode); turned = { w: 32, h: 32, px: Float32Array.from(out.px, v => v / 255) }; }
    const m = same(Array.from(back.px), orig), t = same(Array.from(turned.px, v => Math.round(v * 255)), orig);
    ok = ok && m && t; detail.push(`${mode}: move and back ${m}, four quarter turns ${t}`);
  }
  check('TR1', 'moving by whole pixels and turning by 90° four times give back the original exactly, with nearest and bilinear', ok, detail.join('; '));
}
{
  // Floating: dragged half off the canvas and back before applying, nothing is lost.
  // Applied half off, the outside half is gone, after a warning of about 50%.
  const l = picture(), orig = Array.from(l.px);
  const fl = lift(l, null);
  const off = makeTransform({ dx: 17 });                 // the picture is at x 8..21, so x 25..38: half goes past 32
  const warn = cutOff(fl, off);
  const roundTrip = layerOf(32, 32); apply(roundTrip, fl, makeTransform({ dx: 0 }), 'bilinear');   // dragged off, then back: drawn from the original
  const cut = layerOf(32, 32); apply(cut, fl, off, 'bilinear');
  let kept = 0; for (let i = 3; i < cut.px.length; i += 4) kept += cut.px[i];
  let had = 0; for (let i = 3; i < orig.length; i += 4) had += orig[i];
  check('TR2', 'while floating, a selection dragged off the canvas and back loses nothing; applied half off, the outside is cut, after a warning',
    same(Array.from(roundTrip.px), orig) && warn > 0.4 && warn < 0.6 && Math.abs(kept / had - (1 - warn)) < 0.05,
    `back exactly: ${same(Array.from(roundTrip.px), orig)}; warning ${(warn * 100).toFixed(0)}% outside; kept ${(kept / had * 100).toFixed(0)}% of the paint`);
}
{
  // The preview is drawn from the original with the whole transform: scaling to 50% and
  // back to 100% before applying gives the original exactly. Applying at 50% and scaling
  // that back up gives only a blurred copy.
  const l = picture(), orig = Array.from(l.px), fl = lift(l, null);
  let M = makeTransform({ scale: 0.5, px: 16, py: 16 }); M = makeTransform({ scale: 1, px: 16, py: 16 });   // the artist's drag ends at 100%
  const fromOriginal = layerOf(32, 32); apply(fromOriginal, fl, M, 'bilinear');
  const half = layerOf(32, 32); apply(half, fl, makeTransform({ scale: 0.5, px: 16, py: 16 }), 'bilinear');
  const twice = layerOf(32, 32); apply(twice, { w: 32, h: 32, px: Float32Array.from(half.px, v => v / 255) }, makeTransform({ scale: 2, px: 16, py: 16 }), 'bilinear');
  check('TR3', 'scaling to 50% and back before applying gives the original exactly; applying at 50% and scaling up again does not',
    same(Array.from(fromOriginal.px), orig) && !same(Array.from(twice.px), orig, 2), `from the original: exact ${same(Array.from(fromOriginal.px), orig)}; applied twice: exact ${same(Array.from(twice.px), orig, 2)}`);
}
{
  // A pure red square on transparency, turned 30° with bilinear and with bicubic: every
  // partly transparent pixel is still pure red (resampled premultiplied), never darker.
  let worst = 0;
  for (const mode of ['bilinear', 'bicubic']) {
    const l = layerOf(40, 40); for (let y = 12; y < 28; y++) for (let x = 12; x < 28; x++) put(l, x, y, [1, 0, 0]);
    const out = layerOf(40, 40); apply(out, lift(l, null), makeTransform({ angle: Math.PI / 6, px: 20, py: 20 }), mode);
    for (let i = 0; i < out.px.length; i += 4) if (out.px[i + 3] > 0) worst = Math.max(worst, Math.abs(out.px[i] - out.px[i + 3]), out.px[i + 1], out.px[i + 2]);
  }
  check('TR4', 'a red shape turned 30° on transparency stays pure red at its soft edges, with bilinear and bicubic', worst <= 1, `largest departure from pure red ${worst}/255`);
}

// ---- page 13: fill ---------------------------------------------------------------------------
// A ring of black lineart on white paper, 2 px thick, anti-aliased (soft) on both sides,
// with an optional gap at the right.
function ring(gap = 0, w = 60, h = 60) {
  const ref = new Uint8ClampedArray(w * h * 4).fill(255);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const d = Math.abs(Math.hypot(x + 0.5 - 30, y + 0.5 - 30) - 20);
    let ink = Math.min(1, Math.max(0, 1.5 - d));                // a line 2 px wide, soft by half a pixel each side
    if (gap && x > 45 && Math.abs(y + 0.5 - 30) < gap / 2) ink = 0;
    const v = Math.round(255 * (1 - ink)); ref.set([v, v, v, 255], (y * w + x) * 4);
  }
  return ref;
}
const inside = (x, y) => Math.hypot(x + 0.5 - 30, y + 0.5 - 30) < 18;
{
  const ref = ring(), f = fillRegion(ref, 60, 60, 30, 30, { tolerance: 16 });
  let wrong = 0; for (let y = 0; y < 60; y++) for (let x = 0; x < 60; x++) if ((f.m[y * 60 + x] > 0) !== inside(x, y) && Math.abs(Math.hypot(x + 0.5 - 30, y + 0.5 - 30) - 18) > 1.5) wrong++;
  check('FL1', 'a closed ring fills its inside and nothing outside', wrong === 0 && f.m[0] === 0, `${sum(f)} pixels filled; wrong: ${wrong}`);
}
{
  const ref = ring(3), open = fillRegion(ref, 60, 60, 30, 30, { tolerance: 16 }), closed = fillRegion(ref, 60, 60, 30, 30, { tolerance: 16, closeGaps: 4 });
  let leak = 0; for (let y = 0; y < 60; y++) for (let x = 0; x < 60; x++) if (closed.m[y * 60 + x] > 0 && Math.hypot(x + 0.5 - 30, y + 0.5 - 30) > 22) leak++;
  check('FL2', 'a ring with a 3 px gap: the fill leaks out without gap closing, and stays inside with gap closing at 4',
    open.m[0] === 1 && closed.m[0] === 0 && leak === 0, `without: corner filled ${open.m[0] === 1}; with: corner filled ${closed.m[0] === 1}, pixels outside the ring ${leak}`);
}
{
  // Under the ring's soft inner edge: without expanding, pixels between the fill and the
  // solid line stay pale (a halo); expanding by 1 covers them.
  const ref = ring();
  const halo = f => { let n = 0; for (let i = 0; i < 3600; i++) { const v = ref[i * 4]; if (v > 64 && v < 230 && f.m[i] === 0 && Math.hypot((i % 60) + 0.5 - 30, Math.floor(i / 60) + 0.5 - 30) < 20) n++; } return n; };
  const plain = fillRegion(ref, 60, 60, 30, 30, { tolerance: 16 }), grown = fillRegion(ref, 60, 60, 30, 30, { tolerance: 16, expand: 1 });
  check('FL3', 'without expanding, the soft inner edge of the line leaves a pale halo; expanding by 1 px covers it', halo(plain) > 20 && halo(grown) === 0,
    `soft edge pixels left unfilled: ${halo(plain)} without, ${halo(grown)} with`);
}
{
  // The fill stays inside a selection; and it fills a 4000 × 3000 document quickly.
  const ref = ring(), sel = rect(60, 60, 0, 0, 30, 60);
  const f = fillRegion(ref, 60, 60, 25, 30, { tolerance: 16, selection: sel });
  let right = 0; for (let y = 0; y < 60; y++) for (let x = 30; x < 60; x++) right += f.m[y * 60 + x];
  const W = 4000, H = 3000, big = new Uint8ClampedArray(W * H * 4).fill(255);
  const t = performance.now(); const all = fillRegion(big, W, H, 10, 10, { tolerance: 0 }); const ms = performance.now() - t;
  check('FL4', 'the fill stays inside the selection; a fill over a whole 4000 × 3000 document runs without recursion',
    right === 0 && sum(f) > 300 && sum(all) === W * H, `outside the selection: ${right}; 4000 × 3000 filled in ${ms.toFixed(0)} ms`);
}

{
  // Moved across tile boundaries (MyPaint's test_translation_invariant): the same ring with
  // a 3 px gap, and the same tap, moved by one pixel less than a tile (64), by a whole tile,
  // by both, and back towards the corner. Gap closing at 4 and expanding by 1 are on, since
  // those reach across pixels and so across tiles. Moved back, every fill is the same mask,
  // pixel for pixel; none leaks.
  const W = 260, H = 200;
  const ringAt = (cx, cy) => { const ref = new Uint8ClampedArray(W * H * 4).fill(255);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const d = Math.abs(Math.hypot(x + 0.5 - cx, y + 0.5 - cy) - 20);
      let ink = Math.min(1, Math.max(0, 1.5 - d)); if (x - cx > 15 && Math.abs(y + 0.5 - cy) < 1.5) ink = 0;
      const v = Math.round(255 * (1 - ink)); ref.set([v, v, v, 255], (y * W + x) * 4);
    } return ref; };
  const fillAt = (cx, cy) => fillRegion(ringAt(cx, cy), W, H, cx, cy, { tolerance: 16, closeGaps: 4, expand: 1 }).m;
  const base = fillAt(70, 70), moves = [[63, 0], [64, 0], [0, 63], [63, 64], [127, 1], [-40, -40]];
  const bad = [];
  for (const [dx, dy] of moves) {
    const f = fillAt(70 + dx, 70 + dy); let diff = 0, edge = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const X = x + dx, Y = y + dy, moved = X >= 0 && Y >= 0 && X < W && Y < H ? f[Y * W + X] : 0;
      if (moved !== base[y * W + x]) diff++;
      if ((x === 0 || y === 0 || x === W - 1 || y === H - 1) && f[y * W + x]) edge++;
    }
    if (diff || edge) bad.push(`moved (${dx}, ${dy}): ${diff} pixels differ, ${edge} on the canvas edge`);
  }
  const filled = base.reduce((a, b) => a + (b > 0), 0);
  check('FL5', 'the same fill moved across tile boundaries (by 63, 64, 63 and 64, 127 px, and back towards the corner) gives the same mask, pixel for pixel, with gap closing and expanding on; none leaks',
    !bad.length && filled > 1000, bad.join('; ') || `${moves.length} moves, each identical to the original (${filled} pixels filled)`);
}

{
  // Mirroring, checked against an independent answer (as Krita's testMirrorX_Odd and its
  // companions do): an asymmetric patch, off centre, in a 70 px and a 71 px wide box, flipped
  // about the box's centre, must equal the picture read with its columns (or rows) reversed,
  // by array index, exactly. Flipping twice giving back the original is not enough on its
  // own: two wrong flips can cancel out.
  const bad = [];
  for (const n of [70, 71]) for (const mode of ['nearest', 'bilinear']) for (const flip of ['flipH', 'flipV']) {
    const l = layerOf(n, n);
    for (let y = 8; y < 40; y++) for (let x = 5; x < 30; x++) l.px.set([(x * 37) & 255, (y * 53) & 255, (x * y) & 255, 255], (y * n + x) * 4);
    const orig = Uint8ClampedArray.from(l.px);   // lifting takes the pixels off the layer
    const out = layerOf(n, n); apply(out, lift(l, null), makeTransform({ [flip]: true, px: n / 2, py: n / 2 }), mode);
    let off = 0;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const sx = flip === 'flipH' ? n - 1 - x : x, sy = flip === 'flipV' ? n - 1 - y : y;
      for (let c = 0; c < 4; c++) if (out.px[(y * n + x) * 4 + c] !== orig[(sy * n + sx) * 4 + c]) off++;
    }
    const again = layerOf(n, n); apply(again, lift(out, null), makeTransform({ [flip]: true, px: n / 2, py: n / 2 }), mode);
    const back = Array.from(again.px).every((v, i) => v === orig[i]);
    if (off || !back) bad.push(`${n} px, ${mode}, ${flip}: ${off} values differ from reversing the array${back ? '' : '; twice is not the original'}`);
  }
  check('TR5', 'a flip equals reversing the pixels by index, exactly, in 70 and 71 px boxes, both ways, with nearest and bilinear; flipping twice gives the original',
    !bad.length, bad.join('; ') || '8 flips, each exactly the reversed array');
}

let failed = 0;
for (const r of results) { if (!r.pass) failed++; console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.id.padEnd(4)} ${r.name}  ${r.detail}`); }
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
