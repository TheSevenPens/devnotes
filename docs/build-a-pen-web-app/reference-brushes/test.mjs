// Checks for the brushes reference (Part 3, pages 8 to 10).   node test.mjs
import { SmudgeBrush, makeLayer, put } from './src/smudge.js';
import { curveAt, dabSettings, inputs, Speed, seeded, toDocument } from './src/dynamics.js';
import { stampTip, chisel, wedge, grain } from './src/tips.js';
import { Stabiliser } from './src/stabiliser.js';
import { copies } from './src/symmetry.js';

const results = [];
const check = (id, name, pass, detail = '') => results.push({ id, name, pass: !!pass, detail });
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;
const deg = r => r * 180 / Math.PI;

// A layer, red on the left half and blue on the right.
function redBlue(w = 40, h = 12) {
  const l = makeLayer(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) put(l, x, y, x < w / 2 ? [1, 0, 0] : [0, 0, 1]);
  return l;
}
const drag = (brush, layer, x0, x1, y, r, strength) => { brush.begin(layer, x0, y, r); for (let x = x0 + 1; x <= x1; x++) brush.dab(x, y, strength); };

// ---- page 8: smudge --------------------------------------------------------------------------
{
  const zero = redBlue(), before = Array.from(zero.px);
  drag(new SmudgeBrush({ length: 0.9 }), zero, 10, 30, 6, 4, 0);
  const full = redBlue();
  drag(new SmudgeBrush({ length: 0.9 }), full, 10, 30, 6, 4, 1);
  let outside = 0, changed = 0;
  for (let i = 0; i < full.px.length; i += 4) {
    const [r, g, b, a] = full.px.slice(i, i + 4);
    if (r !== before[i] || b !== before[i + 2]) changed++;
    if (g !== 0 || a !== 255 || Math.abs(r + b - 255) > 2) outside++;
  }
  check('SM1', 'strength 0 changes nothing; smudging red into blue makes only colors on the way between them',
    Array.from(zero.px).join() === before.join() && outside === 0 && changed > 0, `unchanged at 0: ${Array.from(zero.px).join() === before.join()}; ${changed} pixels changed, ${outside} outside the red–blue range`);
}
{
  // Drag from inside the red into the blue at half strength: red travels right into the
  // blue, further with a longer smudge length; the red behind the start is left alone.
  const reach = length => {
    const l = redBlue(); drag(new SmudgeBrush({ length }), l, 12, 34, 6, 3, 0.5);
    return { l, red: [24, 28, 32].map(x => l.px[(6 * l.w + x) * 4]) };
  };
  const short = reach(0.3), long = reach(0.9);
  // Length 0 at full strength: the brush keeps nothing from dab to dab, so it can only
  // push paint a dab's width. (Picking up after putting paint down would keep it all.)
  const none = (() => { const l = redBlue(); drag(new SmudgeBrush({ length: 0 }), l, 12, 34, 6, 3, 1); return [24, 28, 32].map(x => l.px[(6 * l.w + x) * 4]); })();
  const behind = short.l.px.slice((6 * 40 + 6) * 4, (6 * 40 + 6) * 4 + 4);
  check('SM2', 'the color moves in the stroke\'s direction, further with a longer smudge length (and hardly at all at length 0, whatever the strength), and nothing comes back behind the start',
    long.red.every((v, i) => v > short.red[i]) && long.red[2] > 150 && short.red[2] < 80 && none[1] < 30 && behind[0] === 255 && behind[2] === 0,
    `red 4, 8 and 12 px into the blue: length 0.3 gives ${short.red.join(', ')}; length 0.9 gives ${long.red.join(', ')}; length 0 at full strength gives ${none.join(', ')}`);
}
{
  // Red smudged out into a transparent area: it thins out, but stays red.
  const l = makeLayer(40, 12);
  for (let y = 0; y < 12; y++) for (let x = 0; x < 16; x++) put(l, x, y, [1, 0, 0]);
  drag(new SmudgeBrush({ length: 0.85 }), l, 8, 32, 6, 4, 1);
  let worst = 0, thinned = 0;
  for (let i = 0; i < l.px.length; i += 4) {
    const a = l.px[i + 3]; if (a === 0) continue;
    if (a < 255) thinned++;
    worst = Math.max(worst, Math.abs(l.px[i] - a), l.px[i + 1], l.px[i + 2]);   // premultiplied red: r = a, g = b = 0
  }
  check('SM3', 'red smudged into a transparent area thins out but stays pure red, never darker', thinned > 10 && worst <= 1,
    `${thinned} partly transparent pixels; largest departure from pure red ${worst}/255`);
}
{
  // Painting on an empty layer above a red one: sampling the layer picks up nothing;
  // sampling all layers picks up the red and puts it on the current layer only.
  const make = sample => {
    const below = makeLayer(30, 10); for (let y = 0; y < 10; y++) for (let x = 0; x < 15; x++) put(below, x, y, [1, 0, 0]);
    const top = makeLayer(30, 10);
    const source = new Float32Array(30 * 10 * 4);          // what is visible: here just the red layer over nothing
    for (let i = 0; i < source.length; i++) source[i] = below.px[i] / 255;
    drag(new SmudgeBrush({ sample, source, length: 0.9 }), top, 8, 24, 5, 3, 1);
    return { top, below };
  };
  const own = make('layer'), all = make('all');
  const ink = l => l.px.reduce((n, v, i) => n + (i % 4 === 3 ? v : 0), 0);
  check('SM4', 'sampling the current layer picks up nothing from the layer below; sampling all layers picks it up and paints it on the current layer only',
    ink(own.top) === 0 && ink(all.top) > 0 && all.below.px[(5 * 30 + 20) * 4 + 3] === 0, `current layer: ${ink(own.top)} alpha; all layers: ${ink(all.top)} alpha on the top layer, the one below untouched`);
}
{
  // A blender adds the brush color: blue blended into red gives purples, red and blue only.
  const l = makeLayer(30, 10); for (let y = 0; y < 10; y++) for (let x = 0; x < 30; x++) put(l, x, y, [1, 0, 0]);
  drag(new SmudgeBrush({ blend: 0.3, color: [0, 0, 1], length: 0.7 }), l, 4, 26, 5, 3, 1);
  const at = x => l.px.slice((5 * 30 + x) * 4, (5 * 30 + x) * 4 + 4);
  const early = at(7), late = at(20);
  check('SM5', 'a blender mixes its color into the paint it moves: blue into red gives purples, bluer further along the stroke, with no green',
    [early, late].every(p => p[0] > 0 && p[2] > 0 && p[1] === 0 && p[3] === 255) && late[2] > early[2], `3 px in: ${Array.from(early)}; 16 px in: ${Array.from(late)}`);
}
{
  // Dulling: one dab across the red–blue edge puts down one flat color, the average under it
  // (purple), where a smear dab puts down the red and blue it picked up, side by side.
  const dab = mode => { const l = redBlue(); const b = new SmudgeBrush({ mode, length: 0 }); b.begin(l, 20, 6, 4); b.dab(20, 6, 1); return l; };
  const dull = dab('dulling'), smear = dab('smear');
  const inner = l => { const out = []; for (let y = 5; y <= 7; y++) for (let x = 19; x <= 21; x++) out.push(l.px.slice((y * l.w + x) * 4, (y * l.w + x) * 4 + 4)); return out; };
  const spread = px => Math.max(...[0, 1, 2, 3].map(ch => Math.max(...px.map(p => p[ch])) - Math.min(...px.map(p => p[ch]))));
  const d = inner(dull), m = inner(smear), mid = d[4];
  check('SM6', 'a dulling dab across a red–blue edge puts down one flat color, the average under it; a smear dab keeps the red and the blue apart',
    spread(d) <= 1 && Math.abs(mid[0] - mid[2]) <= 30 && mid[1] === 0 && spread(m) > 200, `dulling: middle ${Array.from(mid)}, spread ${spread(d)}; smear: spread ${spread(m)}`);
}

// ---- page 9: dynamics, tips and textures ------------------------------------------------------
{
  // Each pairing drives only its setting, by its curve. Round at size 32 with pressure on
  // a 10%–80% curve gives 0, 16 and 32 (as Part 2's T5); tilt amount drives opacity.
  const base = { size: 32, opacity: 1, flow: 1, angle: 0 };
  const pairs = [{ input: 'pressure', setting: 'size', curve: { low: 0.1, high: 0.8 } }, { input: 'tiltAmount', setting: 'opacity', curve: {} }];
  const at = (pressure, tiltAmount) => dabSettings(base, pairs, { pressure, tiltAmount, speed: 0.9, random: 0.3 });
  const a = at(0.05, 0), b = at(0.45, 0.25), c = at(0.8, 0.5);
  check('DY1', 'each pairing changes only its own setting, by its curve: sizes 0, 16, 32; opacity 0, 0.25, 0.5; flow and angle untouched',
    a.size === 0 && near(b.size, 16) && c.size === 32 && a.opacity === 0 && near(b.opacity, 0.25) && near(c.opacity, 0.5) && [a, b, c].every(d => d.flow === 1 && d.angle === 0),
    `sizes ${a.size}, ${b.size.toFixed(2)}, ${c.size}; opacity ${a.opacity}, ${b.opacity}, ${c.opacity}`);
}
{
  // Two inputs on one setting are combined, then applied once: pressure 0.5 and tilt amount
  // 0.5 both on size give a quarter of the size when multiplied, half with max, all with add.
  const base = { size: 32, opacity: 1 };
  const pairs = [{ input: 'pressure', setting: 'size', curve: {} }, { input: 'tiltAmount', setting: 'size', curve: {} }];
  const inp = { pressure: 0.5, tiltAmount: 0.5 };
  const mul = dabSettings(base, pairs, inp), max = dabSettings(base, pairs, inp, { combine: { size: 'max' } });
  const add = dabSettings(base, pairs, inp, { combine: { size: 'add' } });
  const tiltOnly = dabSettings(base, pairs, { pressure: 1, tiltAmount: 0.25 });
  check('DY5', 'two inputs on one setting combine: pressure 0.5 and tilt 0.5 on size 32 give 8 multiplied, 16 with max, 32 with add; neither input is lost',
    mul.size === 8 && max.size === 16 && add.size === 32 && tiltOnly.size === 8 && mul.opacity === 1,
    `multiply ${mul.size}, max ${max.size}, add ${add.size}; full pressure with tilt 0.25: ${tiltOnly.size}`);
}
{
  // A tip of one-texel grain (half on, 128 texels across) stamped at 1/8 of its size: read
  // from level 0, each pixel lands on a speck or a gap, so coverage jumps between near 0 and
  // near 1; read from the matching mip level, each pixel averages the 8 × 8 texels it covers
  // and the dab is an even half. At full size the mip chain changes nothing.
  const tip = grain(), w = 40, h = 40;
  const stamp = (size, mip) => { const m = new Float32Array(w * h); stampTip(m, w, h, tip, 20, 20, size, 0, { mip }); return m; };
  const inner = m => { const v = []; for (let y = 17; y < 23; y++) for (let x = 17; x < 23; x++) v.push(m[y * w + x]); return v; };
  const stats = v => { const mean = v.reduce((a, b) => a + b, 0) / v.length; return { mean, sd: Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / v.length) }; };
  const flat = stats(inner(stamp(16, false))), mipped = stats(inner(stamp(16, true)));
  const fullSame = (() => { const W = 160, H = 160, a = new Float32Array(W * H), b = new Float32Array(W * H);
    stampTip(a, W, H, tip, 80, 80, 128, 0.3, { mip: true }); stampTip(b, W, H, tip, 80, 80, 128, 0.3, { mip: false });
    return a.every((x, i) => x === b[i]); })();
  check('TP1', 'a grainy tip at 1/8 size, read from its mip level, is an even half; read from level 0 it breaks into specks; at full size mips change nothing',
    Math.abs(mipped.mean - 0.5) < 0.06 && mipped.sd < 0.08 && flat.sd > 0.25 && fullSame,
    `inside the dab: mip mean ${mipped.mean.toFixed(3)} sd ${mipped.sd.toFixed(3)}; level 0 mean ${flat.mean.toFixed(3)} sd ${flat.sd.toFixed(3)}; full size identical: ${fullSame}`);
}
{
  // Speed: 10 px every 10 ms is 1000 px/s, whether the samples come one per frame or in
  // bursts; it is measured in screen pixels, so zooming does not change it.
  const samples = Array.from({ length: 30 }, (_, i) => ({ sx: i * 10, sy: 0, t: i * 10 }));
  const one = new Speed({ smoothing: 0 }), burst = new Speed({ smoothing: 0.6 }), burst2 = new Speed({ smoothing: 0.6 });
  const v1 = samples.map(s => one.push(s)).at(-1);
  const v2 = samples.map(s => burst.push(s)).at(-1);
  const v3 = [samples.slice(0, 10), samples.slice(10, 13), samples.slice(13)].flatMap(g => g.map(s => burst2.push(s))).at(-1);
  check('DY2', 'speed is 1000 px/s for 10 px every 10 ms, the same however the samples were grouped into frames',
    near(v1, 1000, 1e-9) && near(v2, 1000, 1e-3) && v2 === v3, `unsmoothed ${v1}; smoothed ${v2.toFixed(3)}; grouped differently ${v3.toFixed(3)}`);
}
{
  // A chisel tip turned by the pen's tilt direction, through a view turned 90° and
  // mirrored: on screen the mark points the way the pen leans.
  const az = 30 * Math.PI / 180;
  const orient = (view) => {
    const w = 80, h = 80, m = new Float32Array(w * h);
    stampTip(m, w, h, chisel(), 40, 40, 40, toDocument(az, view));
    let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, n = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const k = m[y * w + x]; n += k; sx += k * x; sy += k * y; sxx += k * x * x; syy += k * y * y; sxy += k * x * y; }
    const mx = sx / n, my = sy / n, a = sxx / n - mx * mx, b = syy / n - my * my, c = sxy / n - mx * my;
    const docAngle = 0.5 * Math.atan2(2 * c, a - b);                 // the mark's long axis, in the document
    const sxs = view.flipH ? -1 : 1, sys = view.flipV ? -1 : 1;       // to the screen: mirror, then turn
    return deg(view.angle + Math.atan2(sys * Math.sin(docAngle), sxs * Math.cos(docAngle)));
  };
  const diff = v => { const d = ((v - 30) % 180 + 180) % 180; return Math.min(d, 180 - d); };
  const plain = orient({ angle: 0 }), turned = orient({ angle: Math.PI / 2, flipH: true });
  check('DY3', 'a chisel tip following tilt points the way the pen leans on screen, in a plain view and in one turned 90° and mirrored',
    diff(plain) < 1 && diff(turned) < 1, `on screen: ${plain.toFixed(2)}° and ${turned.toFixed(2)}° (pen leans at 30°)`);
}
{
  // The random input repeats when a stroke is replayed: a seeded generator.
  const run = () => { const r = seeded(42), sp = new Speed(); return Array.from({ length: 5 }, (_, i) => inputs({ pressure: 0.5, sx: i, sy: 0, t: i * 5 }, {}, sp, r).random); };
  const a = run(), b = run();
  check('DY4', 'the random input gives the same numbers when the same stroke is replayed, and different ones from dab to dab',
    a.join() === b.join() && new Set(a).size === 5, a.map(v => v.toFixed(3)).join(', '));
}

// ---- page 10: stabiliser and symmetry ---------------------------------------------------------
{
  // A line along y = 50 with ±3 px of wobble, every 2 px: with a 20 px string the brush
  // stays within 1 px of the line once it has started moving.
  const st = new Stabiliser({ distance: 20 });
  const pen = Array.from({ length: 200 }, (_, i) => ({ x: i * 2, y: 50 + 3 * Math.sin(i * 1.7) * (i % 3 === 0 ? 1 : -1), pressure: 0.6 }));
  const out = pen.flatMap(p => st.push(p));
  const after = out.slice(5);
  const worst = Math.max(...after.map(p => Math.abs(p.y - 50)));
  const rawWorst = Math.max(...pen.map(p => Math.abs(p.y - 50)));
  check('ST1', 'a wobbly line comes out steady: within 1 px of the line where the pen wobbled 3 px', worst <= 1 && rawWorst > 2.5,
    `pen up to ${rawWorst.toFixed(2)} px off the line; brush up to ${worst.toFixed(3)} px`);
}
{
  // While drawing, the brush is the string's length behind the pen; at the end, catch-up
  // takes it to the pen, and without catch-up the line ends short.
  const line = Array.from({ length: 60 }, (_, i) => ({ x: i * 4, y: 0 }));
  const run = catchUp => { const st = new Stabiliser({ distance: 20, catchUp }); const pts = line.flatMap(p => st.push(p)); const lagging = Math.hypot(line.at(-1).x - pts.at(-1).x, 0); return { lagging, end: [...pts, ...st.end()].at(-1) }; };
  const on = run(true), off = run(false);
  check('ST2', 'while drawing, the brush lags the pen by the string\'s length (20 px); with catch-up the line ends at the pen, without it 20 px short',
    near(on.lagging, 20, 1e-9) && on.end.x === 236 && near(off.end.x, 216, 1e-9), `lag ${on.lagging}; ends at ${on.end.x} with catch-up, ${off.end.x} without (pen at 236)`);
}
{
  // Mirror left-right across x = 40: an asymmetric wedge tip at 25°, and its mirrored copy,
  // are exact mirror images, pixel for pixel. Radial with 4 copies around a pixel corner:
  // each copy is the first turned by 90°.
  const w = 80, h = 80;
  const stamp = d => { const m = new Float32Array(w * h); stampTip(m, w, h, wedge(), d.x, d.y, 24, d.azimuth, { flip: !!d.flip }); return m; };
  const [orig, mir] = copies({ x: 22.3, y: 31.7, azimuth: 25 * Math.PI / 180, twist: 40 }, { mode: 'vertical', cx: 40 }).map(stamp);
  let mErr = 0; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) mErr = Math.max(mErr, Math.abs(orig[y * w + x] - mir[y * w + (79 - x)]));
  const rad = copies({ x: 25.4, y: 30.2, azimuth: 0.4 }, { mode: 'radial', cx: 40, cy: 40, count: 4 }).map(stamp);
  let rErr = 0; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) rErr = Math.max(rErr, Math.abs(rad[0][y * w + x] - rad[1][x * w + (79 - y)]));
  check('SY1', 'a mirrored copy of an asymmetric tip is its exact mirror image, and a radial copy its exact quarter turn',
    mErr < 1e-4 && rErr < 1e-4, `largest difference: mirror ${mErr.toExponential(1)}, quarter turn ${rErr.toExponential(1)}`);
}
{
  const [, m] = copies({ x: 10, y: 10, azimuth: 0.5, twist: 40 }, { mode: 'vertical', cx: 20 });
  const [, , hm] = copies({ x: 10, y: 10, azimuth: 0.5, twist: 40 }, { mode: 'both', cx: 20, cy: 20 });
  check('SY2', 'mirroring turns tilt direction and twist with it: left-right gives π − a and −twist; top-bottom gives −a',
    near(m.azimuth, Math.PI - 0.5) && m.twist === 320 && near(hm.azimuth, -0.5) && hm.y === 30, `left-right: ${m.azimuth.toFixed(4)}, ${m.twist}°; top-bottom: ${hm.azimuth.toFixed(4)}`);
}

let failed = 0;
for (const r of results) { if (!r.pass) failed++; console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.id.padEnd(4)} ${r.name}  ${r.detail}`); }
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
