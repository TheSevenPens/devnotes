// Checks for the vectors reference (Part 5, pages 17 to 19).   node test.mjs
import { split, point } from './src/bezier.js';
import { polyline, makeStroke, anchor, segments, seg, pointAt, pressureAt, sub, render, dabs, toJSON, fromJSON, totalLength, ENGINE } from './src/stroke.js';
import { length } from './src/bezier.js';
import { fitStroke } from './src/fit.js';
import { erase, touched, nearest, EraseSession } from './src/erase.js';
import { rectangle, ellipse, moveAnchor, connect, connectByGesture, simplify, fillToVectorPath, reverse } from './src/edit.js';

const results = [];
const check = (id, name, pass, detail = '') => results.push({ id, name, pass: !!pass, detail });
const W = 300, H = 220;
const draw = (strokes, w = W, h = H) => { const a = new Float32Array(w * h); for (const s of strokes) render(s, a, w, h); return a; };
const maxDiff = (a, b) => { let m = 0; for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i])); return m; };
const ends = st => st ? [pointAt(st, 0), pointAt(st, segments(st))] : [[NaN, NaN], [NaN, NaN]];
const near = (p, q, e = 0.01) => Math.hypot(p[0] - q[0], p[1] - q[1]) <= e;
const f2 = p => p.map(v => v.toFixed(2)).join(',');
const centreLineOf = st => { const out = []; for (let i = 0; i < segments(st); i++) for (let k = 0; k <= 100; k++) out.push(point(seg(st, i), k / 100)); return out; };

// A pen stroke: half a circle, a sharp corner, then a straight run, with pressure varying.
const penSamples = () => {
  const s = [];
  for (let i = 0; i <= 120; i++) { const a = Math.PI * i / 120; s.push({ x: 100 + 60 * Math.cos(Math.PI - a), y: 100 - 60 * Math.sin(a), p: 0.3 + 0.6 * Math.sin(a) }); }
  for (let i = 1; i <= 60; i++) s.push({ x: 160 - i, y: 100, p: 0.3 + i / 120 });
  return s;
};
const scatterBrush = { size: 10, brush: { spacing: 0.15, scatter: 2.5 }, seed: 777 };

// ---- page 17: vector strokes ------------------------------------------------------------------
{
  const samples = penSamples(), st = fitStroke(samples);
  const dense = [];
  for (let i = 0; i < segments(st); i++) for (let k = 0; k <= 400; k++) dense.push({ s: i + k / 400, p: point(seg(st, i), k / 400) });
  let md = 0, mp = 0;
  for (const q of samples) {
    let best = Infinity, bs = 0;
    for (const c of dense) { const d = Math.hypot(c.p[0] - q.x, c.p[1] - q.y); if (d < best) { best = d; bs = c.s; } }
    md = Math.max(md, best); mp = Math.max(mp, Math.abs(pressureAt(st, bs) - q.p));
  }
  const corner = st.anchors.find(a => a.corner);
  check('VS1', 'fitting on pen-up: 181 pen points become a few anchors, within 0.5 px and 0.05 pressure, with the sharp corner kept sharp',
    md <= 0.5 && mp <= 0.05 && st.anchors.length <= 10 && corner && near([corner.x, corner.y], [160, 100], 0.5),
    `${st.anchors.length} anchors; worst distance ${md.toFixed(3)} px, pressure ${mp.toFixed(3)}; corner at ${corner ? f2([corner.x, corner.y]) : 'none'}`);
}
{
  // de Casteljau: both halves lie exactly on the original; pressure at the cut is the original's.
  const c = [[10, 10], [60, -20], [120, 90], [200, 40]];
  let worst = 0;
  for (const t of [0.13, 0.5, 0.77]) {
    const [l, r] = split(c, t);
    for (let k = 0; k <= 50; k++) {
      const u = k / 50;
      worst = Math.max(worst, Math.hypot(...point(l, u).map((v, j) => v - point(c, t * u)[j])), Math.hypot(...point(r, u).map((v, j) => v - point(c, t + (1 - t) * u)[j])));
    }
  }
  const st = fitStroke(penSamples()), s = 1.37, piece = sub(st, s, segments(st));
  check('VS2', 'cutting is exact: both halves of a split lie on the original curve, and a cut stroke starts with the pressure the original had there',
    worst < 1e-9 && Math.abs(piece.anchors[0].p - pressureAt(st, s)) < 1e-12 && near(pointAt(piece, 0), pointAt(st, s), 1e-9),
    `largest gap ${worst.toExponential(1)} px; pressure at the cut ${piece.anchors[0].p.toFixed(4)} (original ${pressureAt(st, s).toFixed(4)})`);
}
{
  // Cut a scattered stroke into three pieces: drawn together, the pieces are the original.
  const st = fitStroke(penSamples(), scatterBrush), n = segments(st);
  const parts = [sub(st, 0, 0.8), sub(st, 0.8, 2.35), sub(st, 2.35, n)];
  const d = maxDiff(draw([st]), draw(parts)), count = dabs(st).length, pc = parts.reduce((k, p) => k + dabs(p).length, 0);
  check('VS3', 'pieces draw exactly as before: a scattered stroke cut into three keeps every dab where it was, with the same scatter',
    d < 1e-6 && count === pc, `largest difference ${d.toExponential(1)}; dabs ${count} before, ${pc} after`);
}
{
  // Move one anchor: only its two segments are redrawn; every pixel outside their
  // rectangle is unchanged.
  const st = fitStroke(penSamples(), scatterBrush), i = 2;
  const { stroke, dirty } = moveAnchor(st, i, 6, -4);
  const a = draw([st]), b = draw([stroke]);
  let outside = 0, changed = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const k = y * W + x;
    if (Math.abs(a[k] - b[k]) > 1e-9) { changed++; if (x < dirty[0] || x > dirty[2] || y < dirty[1] || y > dirty[3]) outside++; }
  }
  check('VS4', 'moving an anchor changes only its two segments: no pixel outside their rectangle changes, so the rest of the stroke is not redrawn',
    changed > 0 && outside === 0, `${changed} pixels changed, ${outside} outside [${dirty}]`);
}
{
  // The same strokes draw the same way: twice, after saving and opening, and only the seed
  // changes the scatter. A stroke from a newer engine is refused, not drawn wrongly.
  const st = fitStroke(penSamples(), scatterBrush);
  const json = toJSON([st]), back = fromJSON(json);
  const same = maxDiff(draw([st]), draw([st])) === 0 && maxDiff(draw([st]), draw(back)) === 0 && toJSON(back) === json;
  const other = maxDiff(draw([st]), draw([{ ...st, seed: 778 }])) > 0.1;
  let refused = false; try { dabs({ ...st, engine: ENGINE + 1 }); } catch { refused = true; }
  check('VS5', 'a stroke draws the same every time and after saving and opening (byte-identical data); its seed decides the scatter; a newer engine\'s stroke is refused',
    same && other && refused, `same: ${same}; another seed differs: ${other}; newer engine refused: ${refused}`);
}
{
  // Real pen input zoomed out: positions arrive in whole CSS pixels, each several document
  // pixels, so a slow shallow curve is a staircase. 300 such strokes, at 1 to 3.5 document
  // pixels per step, fitted (a) as an app should, with the step size, and (b) naively, with
  // none. Checked BOTH ways round: the points near the curve, and the curve near the points
  // (a curve can pass through every point and still swing far away between them), with
  // handles no longer than their segment and the length no more than 15% over.
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let worstHandle = 0, worstAway = 0, worstLen = 0, worstAnchors = 0, naiveHandle = 0;
  for (let trial = 0; trial < 300; trial++) {
    const q = 1 + rnd() * 2.5, n = 60 + Math.floor(rnd() * 500), a = rnd() * Math.PI, bend = (rnd() - 0.5) * 0.003, samples = [];
    for (let i = 0; i <= n; i++) { const u = i * 0.6, x = 2000 + u * Math.cos(a) - bend * u * u * Math.sin(a), y = 1500 + u * Math.sin(a) + bend * u * u * Math.cos(a);
      samples.push({ x: Math.round(x / q) * q, y: Math.round(y / q) * q, p: 0.6 }); }
    const pts = samples.filter((s, i) => i === 0 || s.x !== samples[i - 1].x || s.y !== samples[i - 1].y).map(s => [s.x, s.y]);
    let poly = 0; for (let i = 1; i < pts.length; i++) poly += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    const toPoly = p => { let d = Infinity; for (let i = 1; i < pts.length; i++) { const A = pts[i - 1], B = pts[i], dx = B[0] - A[0], dy = B[1] - A[1], l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((p[0] - A[0]) * dx + (p[1] - A[1]) * dy) / l)) : 0; d = Math.min(d, Math.hypot(p[0] - A[0] - t * dx, p[1] - A[1] - t * dy)); } return d; };
    const st = fitStroke(samples, { quantum: q }), naive = fitStroke(samples);
    for (const [S, isNaive] of [[st, false], [naive, true]]) for (let i = 0; i < segments(S); i++) {
      const c = seg(S, i), L = length(seg(S, i)), h = Math.max(Math.hypot(c[1][0] - c[0][0], c[1][1] - c[0][1]), Math.hypot(c[2][0] - c[3][0], c[2][1] - c[3][1])) / L;
      if (isNaive) { naiveHandle = Math.max(naiveHandle, h); continue; }
      worstHandle = Math.max(worstHandle, h);
      for (let k = 0; k <= 20; k++) worstAway = Math.max(worstAway, toPoly(point(c, k / 20)) / q);
    }
    worstLen = Math.max(worstLen, totalLength(st) / poly);
    worstAnchors = Math.max(worstAnchors, (st.anchors.length - 1) / Math.max(1, poly / 100));
  }
  check('VS6', 'fitting real, zoomed-out pen input: 300 slow shallow staircase strokes fit with few anchors, the curve never more than 1.5 steps from the pen\'s path, handles never longer than their segment, length within 15%; and even fitted with no allowance for the staircase, no handle runs away',
    worstHandle <= 1 && worstAway <= 1.5 && worstLen <= 1.15 && worstAnchors <= 6 && naiveHandle <= 1,
    `worst: ${worstAnchors.toFixed(1)} segments per 100 px, ${worstAway.toFixed(2)} steps away, handle ${worstHandle.toFixed(2)} × its segment, length × ${worstLen.toFixed(3)}; fitted naively, handle ${naiveHandle.toFixed(2)} × its segment`);
}
{
  // A big brush at light pressure, as in a taper: 56 px at full pressure, spacing 0.15,
  // pressure rising from 0.1 to 1 and back. Dabs must follow their own size (no step more
  // than 0.18 of the local diameter, so no beads), the centre line must be solid all the
  // way, and cutting it in the thin part must still leave every dab where it was.
  const pts = []; for (let i = 0; i <= 200; i++) { const u = i / 200; pts.push({ x: 30 + u * 240, y: 110 + 30 * Math.sin(u * 3), p: 0.1 + 0.9 * Math.sin(Math.PI * u) }); }
  const st = fitStroke(pts, { size: 56, brush: { spacing: 0.15, scatter: 0 } });
  const ds = dabs(st).sort((a, b) => a.d - b.d);
  let worstGap = 0; for (let i = 1; i < ds.length; i++) worstGap = Math.max(worstGap, Math.hypot(ds[i].x - ds[i - 1].x, ds[i].y - ds[i - 1].y) / (2 * Math.min(ds[i].r, ds[i - 1].r)));
  const a = draw([st]); let weak = 0;
  for (const q of centreLineOf(st)) { const v = a[Math.floor(q[1]) * W + Math.floor(q[0])]; if (v < 0.98) weak++; }
  const n = segments(st), cut = 0.3, pieces = [sub(st, 0, cut), sub(st, cut, n)];
  const same = maxDiff(a, draw(pieces));
  check('VS7', 'dabs follow their own size: a 56 px brush at 0.1 pressure leaves no beads (no step over 0.18 of the dab), a solid centre line, and cutting it in the thin part changes no pixel',
    worstGap <= 0.18 && weak === 0 && same < 1e-6, `worst step ${worstGap.toFixed(3)} × diameter; weak centre-line pixels ${weak}; cut differs by ${same.toExponential(1)}`);
}

// ---- page 18: vector erasers -----------------------------------------------------------------
const plus = () => [polyline([[0, 50], [100, 50]], { id: 'H' }), polyline([[50, 0], [50, 100]], { id: 'V' })];
{
  // Whole line: a swipe across three strokes deletes those three in one step; a thick
  // stroke whose ink the eraser rubs, but whose centre line it does not reach, stays.
  const strokes = [0, 1, 2, 3].map(i => polyline([[20 + 30 * i, 20], [20 + 30 * i, 120]], { id: `L${i}`, size: i === 3 ? 24 : 8 }));
  const before = toJSON(strokes);
  const after = erase(strokes, [[10, 70], [85, 70]], 3, 'whole');
  const grazed = erase(strokes, [[104, 30], [104, 110]], 3, 'whole');      // L3's ink reaches 98..122; its centre line is 6 px away
  check('VE1', 'whole line: one swipe deletes every stroke it touches, in one undo step; rubbing a thick stroke\'s ink without reaching its centre line does nothing',
    after.map(s => s.id).join() === 'L3' && grazed.length === 4 && toJSON(strokes) === before,
    `left after the swipe: ${after.map(s => s.id)}; after rubbing L3's ink: ${grazed.length} strokes; the original list unchanged for undo: ${toJSON(strokes) === before}`);
}
{
  // Up to intersection, on a "#": two horizontals crossing two verticals.
  const hash = () => [polyline([[0, 40], [120, 40]], { id: 'H1' }), polyline([[0, 80], [120, 80]], { id: 'H2' }),
    polyline([[40, 0], [40, 120]], { id: 'V1' }), polyline([[80, 0], [80, 120]], { id: 'V2' }), polyline([[150, 10], [190, 110]], { id: 'X' })];
  const tail = erase(hash(), [[100, 40]], 2, 'intersection'), h1 = tail.find(s => s.id.startsWith('H1'));
  const mid = erase(hash(), [[60, 40]], 2, 'intersection'), h1s = mid.filter(s => s.id.startsWith('H1'));
  const alone = erase(hash(), [[170, 60]], 2, 'intersection');
  check('VE2', 'erase up to intersection: an end is trimmed back to the last crossing; a middle span is removed, leaving two strokes; a stroke that crosses nothing goes whole',
    h1 && near(ends(h1)[0], [0, 40]) && near(ends(h1)[1], [80, 40]) && h1s.length === 2 && near(ends(h1s[0])[1], [40, 40]) && near(ends(h1s[1])[0], [80, 40]) && !alone.some(s => s.id.startsWith('X')),
    `end: H1 now ${ends(h1).map(f2).join(' → ')}; middle: ${h1s.map(s => ends(s).map(f2).join(' → ')).join(' and ')}; lone stroke left: ${alone.some(s => s.id.startsWith('X'))}`);
}
{
  // Centre lines, not ink: a thick vertical ends with its ink overlapping a thick
  // horizontal, but its centre line stops 6 px short. Erasing its far end deletes it all.
  const strokes = [polyline([[0, 60], [200, 60]], { id: 'A', size: 24 }), polyline([[100, 160], [100, 66]], { id: 'B', size: 24 })];
  const after = erase(strokes, [[100, 150]], 3, 'intersection');
  check('VE3', 'only centre lines crossing count: thick strokes whose ink overlaps, but whose centre lines do not cross, do not stop the eraser',
    after.length === 1 && after[0].id === 'A', `left: ${after.map(s => s.id)}`);
}
{
  // A stroke that loops over itself: erasing its tail leaves the loop; erasing the loop
  // leaves the two ends, meeting where it crossed. A closed rectangle crossed by a line:
  // erasing one of its arcs leaves one open stroke; an ellipse crossing nothing goes whole.
  const loop = () => [polyline([[0, 100], [100, 100], [130, 70], [100, 40], [70, 70], [100, 100], [100, 160]], { id: 'L' })];
  const tail = erase(loop(), [[20, 100]], 2, 'intersection');
  const arc = erase(loop(), [[100, 40]], 2, 'intersection');
  const rect = () => [rectangle(20, 20, 120, 100, { id: 'R' }), polyline([[0, 60], [200, 60]], { id: 'C' })];
  const r = erase(rect(), [[70, 20]], 2, 'intersection'), rp = r.filter(s => s.id.startsWith('R'));
  const e = erase([ellipse(200, 150, 40, 30, { id: 'E' })], [[240, 150]], 2, 'intersection');
  check('VE4', 'loops and shapes: a loop\'s tail goes and the loop stays; erasing the loop leaves two strokes meeting at the crossing; a crossed closed shape opens; a shape crossing nothing goes whole',
    tail.length === 1 && near(ends(tail[0])[0], [100, 100], 0.05) && arc.length === 2 && near(ends(arc[0])[1], [100, 100], 0.05) && near(ends(arc[1])[0], [100, 100], 0.05)
      && rp.length === 1 && !rp[0].closed && near(ends(rp[0])[0], [120, 60], 0.05) && near(ends(rp[0])[1], [20, 60], 0.05) && e.length === 0,
    `tail: ${tail.map(s => ends(s).map(f2).join(' → '))}; loop: ${arc.length} strokes; rectangle: ${rp.map(s => (s.closed ? 'closed ' : 'open ') + ends(s).map(f2).join(' → '))}; ellipse left: ${e.length}`);
}
{
  // Only the touched part: a gap exactly as wide as the eraser where it crosses the centre
  // line; across a closed shape's first anchor, one open stroke round the rest.
  const line = [polyline([[0, 50], [200, 50]], { id: 'S' })];
  const cut = erase(line, [[100, 52]], 5, 'touched'), gap = ends(cut[1])[0][0] - ends(cut[0])[1][0], want = 2 * Math.sqrt(25 - 4);
  const sq = rectangle(20, 20, 120, 100, { id: 'Q' }), open = erase([sq], [[20, 20]], 5, 'touched');
  const lost = totalLength(sq) - (open[0] ? totalLength(open[0]) : 0);
  check('VE5', 'touched part only: the gap is the width of the eraser where it meets the centre line; cutting a closed shape at its first corner leaves one open stroke',
    cut.length === 2 && Math.abs(gap - want) < 0.01 && open.length === 1 && !open[0].closed && Math.abs(lost - 10) < 0.01,
    `gap ${gap.toFixed(3)} (want ${want.toFixed(3)}); the square becomes ${open.length} stroke, ${lost.toFixed(3)} px shorter (want 10)`);
}
{
  // One swipe, from the strokes as they were at pen-down. A bar crosses a short post. The
  // swipe runs along the bar's left half, round below the post's lower end, along the
  // bar's right half, then up to touch the post above the bar. From the strokes at
  // pen-down: the bar goes (both its spans were touched), and the post loses only its top
  // span. Step by step, the bar is gone before the swipe reaches the post, so the post
  // has nothing left to stop at and goes whole. The same path backwards gives the same.
  const scene = () => [polyline([[0, 50], [100, 50]], { id: 'Bar' }), polyline([[50, 20], [50, 70]], { id: 'Post' })];
  const path = [[30, 50], [30, 80], [70, 80], [70, 50], [52, 30]];
  const fwd = erase(scene(), path, 3, 'intersection'), back = erase(scene(), path.slice().reverse(), 3, 'intersection');
  const sum = r => r.map(s => s.id.split('.')[0] + ':' + ends(s).map(f2).join('→')).sort().join(' ');
  check('VE6', 'a swipe works from the strokes as they were at pen-down: a line the swipe removed still stops it later in the same swipe, and the swipe\'s direction does not matter',
    fwd.length === 1 && fwd[0].id.startsWith('Post') && near(ends(fwd[0])[0], [50, 50]) && near(ends(fwd[0])[1], [50, 70]) && sum(fwd) === sum(back),
    `${sum(fwd) || 'nothing left'} | reversed: ${sum(back) || 'nothing left'}`);
}
{
  // Seven's test in Clip Studio Paint: a line crossing itself in a loop. Trim its tail back
  // to the crossing: the end now rests exactly on the line. Then erase the line's other
  // end: it stops at that junction, leaving the loop. And two lines: trim one back to
  // where it crossed the other, then erase the other on one side: it stops at the T.
  const loop = [polyline([[0, 0], [100, 100], [130, 130], [100, 160], [70, 130], [100, 100], [140, 60]], { id: 'L' })];
  const trimmed = erase(loop, [[130, 70]], 2, 'intersection');
  const after = erase(trimmed, [[20, 20]], 2, 'intersection');
  const x = [polyline([[0, 50], [100, 50]], { id: 'A' }), polyline([[50, 0], [50, 100]], { id: 'B' })];
  const t = erase(x, [[50, 90]], 2, 'intersection');                 // B trimmed back to A: a T
  const t2 = erase(t, [[10, 50]], 2, 'intersection'), a2 = t2.find(s => s.id.startsWith('A'));
  check('VE8', 'an end resting on a line stops the eraser there (a T-junction), as Clip Studio Paint does: trim a loop\'s tail, then erase its other end, and the loop is left',
    trimmed.length === 1 && after.length === 1 && near(ends(after[0])[0], [100, 100], 1e-6) && near(ends(after[0])[1], [100, 100], 1e-6) && a2 && near(ends(a2)[0], [50, 50], 1e-6),
    `loop left: ${after.map(s => ends(s).map(f2).join(' → ')).join(' | ') || 'nothing'}; the T's bar left: ${a2 ? ends(a2).map(f2).join(' → ') : 'nothing'}`);
}
{
  // Exact crossings on curves: a line through an ellipse, trimmed back to it. The new end
  // lies on the ellipse to within a millionth of a pixel, on the line's original course.
  const e = ellipse(100, 100, 60, 40, { id: 'E' }), l = polyline([[20, 30], [190, 170]], { id: 'Ln' });
  const r = erase([e, l], [[185, 166]], 2, 'intersection'), ln = r.find(s => s.id.startsWith('Ln'));
  const end = ln && ends(ln)[1], on = end ? nearest(e, end).d : Infinity;      // distance to the ellipse stroke's own curve
  const course = end ? Math.abs((end[0] - 20) * 140 - (end[1] - 30) * 170) / Math.hypot(170, 140) : Infinity;
  check('VE9', 'a trimmed end is exactly on the crossing: on the other line to within a millionth of a pixel, and on its own original course',
    on < 1e-6 && course < 1e-9, `distance from the ellipse's curve ${on.toExponential(1)} px; from its own original line ${course.toExponential(1)} px`);
}
{
  // Scope: a stroke on a reference layer stops the eraser only when the scope includes it.
  const mine = [polyline([[0, 50], [100, 50]], { id: 'M' })], ref = [polyline([[50, 0], [50, 100]], { id: 'Ref' })];
  const current = erase(mine, [[80, 50]], 2, 'intersection'), withRef = erase(mine, [[80, 50]], 2, 'intersection', { barriers: [...mine, ...ref] });
  check('VE7', 'scope: a crossing stroke on a reference layer stops the eraser when the scope includes reference layers, and not when it is the current layer only',
    current.length === 0 && withRef.length === 1 && near(ends(withRef[0])[1], [50, 50]), `current layer only: ${current.length} left; with reference layers: ${withRef.map(s => ends(s).map(f2).join(' → '))}`);
}
{
  // A thick line trimmed at a thin one: its end must not stick out past the thin line. Two
  // strokes (60 px across 6 px), and one stroke whose thick leg crosses its own thin leg:
  // the thick end is cut flush along the thin line, and the thin leg is not clipped.
  const thick = polyline([[20, 110], [280, 110]], { id: 'K', size: 60 }), thin = polyline([[150, 20], [150, 200]], { id: 'N', size: 6 });
  const k = erase([thick, thin], [[260, 110]], 3, 'intersection').find(s => s.id.startsWith('K'));
  const a = k ? draw([k]) : new Float32Array(W * H);
  let past = 0; for (let y = 0; y < H; y++) for (let x = 151; x < W; x++) past = Math.max(past, a[y * W + x]);
  const before = draw([thick]); let atCut = 0; for (let y = 85; y < 135; y++) atCut = Math.max(atCut, before[y * W + 170]);
  // One stroke: a thin leg going right, a turn, and a thick leg coming back across it.
  const loop = makeStroke([anchor(20, 60, 0.1), anchor(200, 60, 0.1), anchor(230, 110, 1), anchor(110, 150, 1), anchor(100, 20, 1)].map((q, i, all) => {
    const prev = all[i - 1], next = all[i + 1];
    if (next) { q.ox = (next.x - q.x) / 3; q.oy = (next.y - q.y) / 3; } if (prev) { q.ix = (prev.x - q.x) / 3; q.iy = (prev.y - q.y) / 3; }
    q.corner = true; return q; }), { id: 'Lp', size: 50 });
  const r = erase([loop], [[100, 25]], 3, 'intersection');
  const thinLeg = (st) => { if (!st) return 0; const img = draw([st]); let m = 1; for (let x = 60; x <= 140; x++) m = Math.min(m, img[58 * W + x]); return m; };   // the thin leg's upper half, which a clip on the wrong dabs would cut away
  const tail = r[0], end = tail ? pointAt(tail, segments(tail)) : [NaN, NaN];
  check('VE10', 'a thick line trimmed at a thin one ends flush: no ink past the thin line\'s centre, and on a stroke crossing itself the thin leg it was trimmed at is not clipped',
    atCut > 0.9 && past < 0.02 && r.length === 1 && thinLeg(tail) >= thinLeg(loop) - 1e-6 && Math.abs(end[1] - 60) < 1e-6,
    `ink past the thin line: ${past.toFixed(3)} (before the trim: ${atCut.toFixed(2)}); the loop's thin leg ${thinLeg(tail).toFixed(3)} (was ${thinLeg(loop).toFixed(3)}), its trimmed end at y = ${end[1].toFixed(3)}`);
}
{
  // Erasing while the pen moves: 120 pen samples rubbing along one thick stroke's tail.
  // A session does work only when something new is erased: here, once. And its result is
  // exactly erase() on the whole path, in every mode.
  const scene = () => [polyline([[20, 110], [280, 110]], { id: 'K', size: 60 }), polyline([[150, 20], [150, 200]], { id: 'N', size: 6 })];
  const path = []; for (let i = 0; i < 120; i++) path.push([200 + 70 * (i / 119), 110 + 4 * Math.sin(i / 5)]);
  const ends2 = r => r.map(st => st.id.split('.')[0] + ':' + ends(st).map(f2).join('→')).sort().join(' ');
  const out = {};
  for (const mode of ['whole', 'intersection', 'touched']) {
    const ses = new EraseSession(scene(), 3, mode);
    let redraws = 0; for (const p of path) redraws += ses.add(p).length;
    out[mode] = { redraws, same: ends2(ses.result()) === ends2(erase(scene(), path, 3, mode)) };
  }
  check('VE11', 'erasing while the pen moves: 120 samples rubbing one stroke redraw it once (whole line, up to intersection), and the session\'s result is exactly the whole swipe\'s, in every mode',
    out.whole.redraws === 1 && out.intersection.redraws === 1 && out.touched.redraws <= 120 && Object.values(out).every(o => o.same),
    Object.entries(out).map(([m, o]) => `${m}: ${o.redraws} redraws, same result ${o.same}`).join('; '));
}

// ---- page 19: editing ---------------------------------------------------------------------------
{
  // Shapes are strokes: an ellipse's centre line is within 0.03% of its radius; shapes
  // erase like any stroke; connecting a line's two ends closes it.
  const e = ellipse(150, 110, 80, 50);
  let worst = 0;
  for (let i = 0; i < 4; i++) for (let k = 0; k <= 100; k++) { const [x, y] = point(seg(e, i), k / 100); worst = Math.max(worst, Math.abs(Math.hypot((x - 150) / 80, (y - 110) / 50) - 1)); }
  const v = polyline([[0, 0], [50, 80], [100, 0]], { id: 'Vee' }), closed = connect([v], { id: 'Vee', end: 'start' }, { id: 'Vee', end: 'end' })[0];
  check('ED1', 'shapes are ordinary strokes: an ellipse within 0.03% of its radius, a rectangle with sharp corners, and a line whose ends are connected becomes a closed shape',
    worst < 0.0003 && e.closed && rectangle(0, 0, 10, 10).anchors.every(a => a.corner) && closed.closed && segments(closed) === 3,
    `ellipse error ${(worst * 100).toFixed(4)}%; connected line closed: ${closed.closed}`);
}
{
  // Connect where ends crowd together: the artist wants A's end joined to B's start, but
  // C's end is nearer where the gesture began. The gesture joins the wrong pair; choosing
  // the two ends joins exactly A's end to B's start, through both strokes unchanged.
  const A = polyline([[10, 50], [100, 50]], { id: 'A' }), B = polyline([[120, 52], [200, 52]], { id: 'B' }), C = polyline([[98, 90], [99, 54]], { id: 'C' });
  const g = connectByGesture([A, B, C], [[99, 53], [119, 52]], 10);
  const chosen = connect([A, B, C], { id: 'A', end: 'end' }, { id: 'B', end: 'start' });
  const j = chosen.find(s => s.id === 'A');
  const pass = j && j.anchors.length === 4 && near(ends(j)[0], [10, 50]) && near(ends(j)[1], [200, 52]) && chosen.length === 2 && chosen.some(s => s.id === 'C');
  const back = connect([A, reverse(B)], { id: 'A', end: 'end' }, { id: B.id, end: 'end' }).find(s => s.id === 'A');
  check('ED2', 'Connect: the gesture picks the nearest ends, which in a crowd can be the wrong ones; choosing the ends joins exactly those, whichever way each stroke was drawn',
    g && g.a.id === 'C' && pass && back && near(ends(back)[1], [200, 52]),
    `gesture joined ${g ? `${g.a.id}.${g.a.end} to ${g.b.id}.${g.b.end}` : 'nothing'}; chosen: ${j ? ends(j).map(f2).join(' → ') : '-'}`);
}
{
  // Simplify: far fewer anchors, the line within the tolerance.
  const wobbly = []; for (let i = 0; i <= 300; i++) wobbly.push({ x: 20 + i * 0.8, y: 100 + 30 * Math.sin(i / 40) + 0.6 * Math.sin(i * 1.7), p: 0.7 });
  const st = fitStroke(wobbly, { tolerance: 0.3 }), s = simplify(st, 1.5);
  let worst = 0;
  for (let i = 0; i < segments(st); i++) for (let k = 0; k <= 20; k++) {
    const p = point(seg(st, i), k / 20);
    let best = Infinity; for (let j = 0; j < segments(s); j++) for (let m = 0; m <= 200; m++) { const q = point(seg(s, j), m / 200); best = Math.min(best, Math.hypot(p[0] - q[0], p[1] - q[1])); }
    worst = Math.max(worst, best);
  }
  check('ED3', 'Simplify: far fewer anchors, the line within the tolerance',
    s.anchors.length * 2 <= st.anchors.length && worst <= 1.6, `${st.anchors.length} anchors → ${s.anchors.length}; worst ${worst.toFixed(2)} px`);
}
{
  // Fill up to the vector path, under an ellipse inked with a scattered brush whose ink
  // has gaps: the fill reaches the centre line all round and does not leak.
  const e = ellipse(150, 110, 80, 50, { size: 6, brush: { spacing: 0.9, scatter: 3 }, seed: 5 });
  const fill = fillToVectorPath([e], W, H, 150, 110), ink = draw([e]);
  let outside = 0, gaps = 0, inkGaps = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const r = Math.hypot((x + 0.5 - 150) / 80, (y + 0.5 - 110) / 50), i = y * W + x;
    if (fill[i] && r > 1 + 1.5 / 50) outside++;
    if (r < 1 - 1.5 / 50 && !fill[i]) gaps++;
    if (Math.abs(r - 1) < 0.5 / 50 && ink[i] < 0.5) inkGaps++;
  }
  check('ED4', 'fill up to the vector path: under scattered ink full of gaps, the fill covers everything inside the centre line and nothing more than a pixel past it',
    outside === 0 && gaps === 0 && inkGaps > 20, `${inkGaps} pixels on the centre line with little ink; fill pixels outside: ${outside}; pixels inside not filled: ${gaps}`);
}

let failed = 0;
for (const r of results) { if (!r.pass) failed++; console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.id.padEnd(4)} ${r.name}  ${r.detail}`); }
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
