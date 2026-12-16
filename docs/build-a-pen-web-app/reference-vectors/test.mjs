// Checks for the vectors reference (Part 5, pages 17 to 19).   node test.mjs
import { split, point } from './src/bezier.js';
import { polyline, makeStroke, anchor, segments, seg, pointAt, pressureAt, sub, render, dabs, toJSON, fromJSON, totalLength, lengthTo, ENGINE, GRID_ENGINE, MARKS_ENGINE, span, sAtDab } from './src/stroke.js';
import { length } from './src/bezier.js';
import { readFileSync } from 'fs';
import { fitStroke } from './src/fit.js';
import { erase, touched, nearest, crossingsWithLines, EraseSession } from './src/erase.js';
import { rectangle, ellipse, moveAnchor, setPressure, connect, connectByGesture, endTarget, simplify, fillToVectorPath, reverse } from './src/edit.js';
import { recordStroke, layMarks, materialize } from './src/marks.js';

const results = [];
const check = (id, name, pass, detail = '') => results.push({ id, name, pass: !!pass, detail });
const W = 300, H = 220;
const draw = (strokes, w = W, h = H) => { const a = new Float32Array(w * h); for (const s of strokes) render(s, a, w, h); return a; };
const maxDiff = (a, b) => { let m = 0; for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i])); return m; };
const ends = st => st ? [pointAt(st, 0), pointAt(st, segments(st))] : [[NaN, NaN], [NaN, NaN]];
const near = (p, q, e = 0.01) => Math.hypot(p[0] - q[0], p[1] - q[1]) <= e;
const f2 = p => p.map(v => v.toFixed(2)).join(',');
const centreLineOf = st => { const out = []; for (let i = 0; i < segments(st); i++) for (let k = 0; k <= 100; k++) out.push(point(seg(st, i), k / 100)); return out; };

// A seeded generator, so every run (and every failure) is the same.
const lcg = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
// Every number in a stroke is finite (NaN and Infinity are what a zero-length tangent or a
// division by zero leave behind; JSON would quietly write them as null).
const allFinite = v => typeof v === 'number' ? Number.isFinite(v) : Array.isArray(v) ? v.every(allFinite) : v && typeof v === 'object' ? Object.values(v).every(allFinite) : true;
// b traces the same centre line as a, either way round: each lies on the other.
const sameLine = (a, b, e = 1e-6) => {
  const oneWay = (x, y) => centreLineOf(x).filter((_, i) => i % 7 === 0).every(p => nearest(y, p).d <= e);
  return oneWay(a, b) && oneWay(b, a);
};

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
  // Every pairing of ends (end–start, end–end, start–start, start–end), each with the two
  // strokes given either way round, joins the same line; a stroke's end joined to its own
  // start closes it; and Connect never changes its input, so undo is the list from before.
  const P1 = polyline([[10, 150, 0.3], [60, 160, 0.5], [100, 150, 0.7]], { id: 'P1' }), P2 = polyline([[120, 150, 0.9], [170, 140, 0.4]], { id: 'P2' });
  const input = toJSON([P1, P2]);
  let pairings = 0;
  for (const e1 of ['start', 'end']) for (const e2 of ['start', 'end']) {
    const ab = connect([P1, P2], { id: 'P1', end: e1 }, { id: 'P2', end: e2 })[0], ba = connect([P1, P2], { id: 'P2', end: e2 }, { id: 'P1', end: e1 })[0];
    const joinsChosen = [pointAt(P1, e1 === 'start' ? 0 : segments(P1)), pointAt(P2, e2 === 'start' ? 0 : segments(P2))]
      .every(p => [0, 1, 2, 3].some(k => near(pointAt(ab, k), p, 1e-9)));   // the chosen ends are the joined anchors, in the middle
    if (joinsChosen && segments(ab) === 4 && sameLine(ab, ba)) pairings++;
  }
  const loop = connect([P1], { id: 'P1', end: 'end' }, { id: 'P1', end: 'start' })[0];
  const closes = loop.closed && segments(loop) === 3 && loop.clipStart === null && loop.clipEnd === null;
  check('ED2', 'Connect: the gesture picks the nearest ends, which in a crowd can be the wrong ones; choosing the ends joins exactly those, whichever way each stroke was drawn; all four pairings of ends, in either order, give the same line; a stroke\'s end joined to its own start closes it; the input is never changed',
    g && g.a.id === 'C' && pass && back && near(ends(back)[1], [200, 52]) && pairings === 4 && closes && toJSON([P1, P2]) === input,
    `gesture joined ${g ? `${g.a.id}.${g.a.end} to ${g.b.id}.${g.b.end}` : 'nothing'}; chosen: ${j ? ends(j).map(f2).join(' → ') : '-'}; pairings that join the same line both ways: ${pairings}/4; own ends: ${closes ? 'closed' : 'not closed'}; input unchanged: ${toJSON([P1, P2]) === input}`);
}
{
  // Simplify: far fewer anchors, the line within the tolerance.
  const wobbly = []; for (let i = 0; i <= 300; i++) wobbly.push({ x: 20 + i * 0.8, y: 100 + 30 * Math.sin(i / 40) + 0.6 * Math.sin(i * 1.7), p: 0.7 });
  const st = fitStroke(wobbly, { tolerance: 0.3 }), before = toJSON([st]), s = simplify(st, 1.5);
  // Both ways (as Inkscape measures): from the original to the simplified line, and back.
  // One way alone misses a result that covers only part of the original, or adds a spur.
  const oneWay = (a, b) => { let w = 0; for (let i = 0; i < segments(a); i++) for (let k = 0; k <= 20; k++) w = Math.max(w, nearest(b, point(seg(a, i), k / 20)).d); return w; };
  const worst = Math.max(oneWay(st, s), oneWay(s, st));
  check('ED3', 'Simplify: far fewer anchors, the line within the tolerance measured both ways (original to simplified and back), and the original left as it was',
    s.anchors.length * 2 <= st.anchors.length && worst <= 1.6 && toJSON([st]) === before, `${st.anchors.length} anchors → ${s.anchors.length}; worst ${worst.toFixed(2)} px, both ways; original unchanged: ${toJSON([st]) === before}`);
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

// ---- checks from how other vector apps test themselves (devnotes #106) ------------------------
{
  // Overlapping centre lines are not crossings. A stroke traced exactly over another (or a
  // copy) touches it all along, and flattened lines "cross" wherever rounding puts them.
  const A = polyline([[0, 50], [200, 50]], { id: 'A' }), copy = polyline([[0, 50], [200, 50]], { id: 'C' });
  const moved = polyline([[0, 50 + 1e-6], [200, 50 + 1e-6]], { id: 'M' });
  const along = polyline([[30, 20], [50, 50], [100, 50], [120, 80]], { id: 'B' });   // joins A at 50, runs along it, leaves at 100
  const xs = crossingsWithLines(A, [copy]).length, xm = crossingsWithLines(A, [moved]).length;
  const xa = crossingsWithLines(A, [along]).map(c => pointAt(A, c.s)[0]);
  const both = erase([A, copy], [[150, 50]], 2, 'intersection');
  const t = Math.tan(Math.PI / 180) * 100, shallow = crossingsWithLines(A, [polyline([[0, 50 - t], [200, 50 + t]], { id: 'S' })]).length;
  check('VE12', 'overlapping lines do not stop each other: a stroke traced exactly over another meets it nowhere; one that joins a line, runs along it and leaves meets it where it joins and where it leaves; lines crossing at 1° still cross',
    xs === 0 && xm === 0 && xa.length === 2 && Math.abs(xa[0] - 50) < 1e-6 && Math.abs(xa[1] - 100) < 1e-6 && both.length === 0 && shallow === 1,
    `identical: ${xs} crossings; moved 1e-6: ${xm}; join and leave at x = ${xa.map(v => v.toFixed(3)).join(', ')}; swiping the identical pair leaves ${both.length} strokes; 1° crossing: ${shallow}`);
}
{
  // Every crossing the eraser uses is real: put it back in. On curved strokes, the point at
  // each reported position lies on the other line (or, crossing itself, on another part of
  // the same line), to a millionth of a pixel; and the counts are right.
  const arc = fitStroke(penSamples(), { id: 'P' });                        // half circle, then a run back
  const post = polyline([[130, 0], [130, 90]], { id: 'L' });                // crosses the arc once
  const oval = ellipse(100, 100, 50, 30, { id: 'O' });
  const bar = polyline([[20, 100], [180, 100]], { id: 'B' });               // through the oval: two crossings, and along P's run
  const eight = polyline([[0, 0], [50, 50], [100, 100], [100, 0], [50, 50], [0, 100]], { id: 'E' }); // crosses itself at an anchor
  let worst = 0;
  const realOn = (st, lines, barriers) => lines.forEach(c => {
    const p = pointAt(st, c.s);
    const d = Math.min(...barriers.map(b => b.id === st.id
      ? nearest(st, p, s => Math.abs(lengthTo(st, s) - lengthTo(st, c.s)) > 2).d
      : nearest(b, p).d));
    worst = Math.max(worst, d);
  });
  const cArc = crossingsWithLines(arc, [post]), cOval = crossingsWithLines(oval, [bar]), cEight = crossingsWithLines(eight, [eight]);
  realOn(arc, cArc, [post]); realOn(oval, cOval, [bar]); realOn(eight, cEight, [eight]);
  check('VE13', 'every crossing is real: the point at each reported position lies on the line it crosses, to 1e-6 px, on curves as well as straight lines; a crossing at an anchor is counted once per pass',
    worst <= 1e-6 && cArc.length === 1 && cOval.length === 2 && cEight.length === 2,
    `worst ${worst.toExponential(1)} px; arc × post ${cArc.length} (1), oval × bar ${cOval.length} (2), figure eight through an anchor ${cEight.length} (2)`);
}
{
  // Random curves with a known answer: each runs left to right (every control point further
  // right than the last, so x only grows), so it crosses the line x = 100 exactly once.
  const rnd = lcg(106), post = polyline([[100, -100], [100, 400]], { id: 'X' });
  let bad = null, trimmed = 0;
  for (let k = 0; k < 400 && !bad; k++) {
    const xs = [20, 20 + 20 + rnd() * 50, 110 + rnd() * 50, 180], anchors = xs.map((x, i) => {
      const gapIn = i ? x - xs[i - 1] : 0, gapOut = i < 3 ? xs[i + 1] - x : 0;
      return anchor(x, 40 + rnd() * 140, 0.3 + rnd() * 0.7, { corner: true, ix: -rnd() * gapIn / 2, iy: (rnd() - 0.5) * 200, ox: rnd() * gapOut / 2, oy: (rnd() - 0.5) * 200 });
    });
    const st = makeStroke(anchors, { id: `R${k}` }), c = crossingsWithLines(st, [post]);
    if (c.length !== 1 || Math.abs(pointAt(st, c[0].s)[0] - 100) > 1e-6) { bad = { k, found: c.length, json: toJSON([st]) }; break; }
    if (k < 40) {   // erase the left end up to the crossing: what is left starts on the line
      const left = erase([st, post], [pointAt(st, 0)], 1, 'intersection').find(s => s.id.startsWith(`R${k}`));
      if (left && Math.abs(pointAt(left, 0)[0] - 100) < 1e-6) trimmed++;
    }
  }
  check('VE14', 'random curves with a known answer: 400 seeded random curves, each built to cross x = 100 exactly once, give exactly one crossing, on the line to 1e-6 px; trimming the left end stops there',
    !bad && trimmed === 40, bad ? `curve ${bad.k}: ${bad.found} crossings: ${bad.json}` : `400 curves, one crossing each; ${trimmed}/40 trimmed on the line`);
}
{
  // Both sides of every threshold: END_ON (0.5 px), touching versus crossing, and the
  // eraser's radius.
  const A = polyline([[0, 50], [200, 50]], { id: 'A' });
  const n = (b) => crossingsWithLines(A, [b]).length;
  const endAt = y => polyline([[100, 0], [100, y]], { id: 'T' });
  const vee = y => polyline([[50, 0], [100, y], [150, 0]], { id: 'V' });
  const r = [n(endAt(49.51)), n(endAt(49.49)), n(vee(50)), n(vee(50 - 1e-4)), n(vee(50 + 1e-4))];
  const R = 2, line = () => [polyline([[0, 50], [200, 50]], { id: 'A' })];
  const atEdge = erase(line(), [[100, 50 + R]], R, 'whole').length, past = erase(line(), [[100, 50 + R + 1e-6]], R, 'whole').length;
  check('VE15', 'both sides of each threshold: an end 0.49 px from a line stops the eraser and 0.51 px does not; a tip just touching a line meets it once, 1e-4 short not at all, 1e-4 across twice; an eraser whose edge just reaches a centre line erases it, 1e-6 further does not',
    r.join() === '1,0,1,0,2' && atEdge === 0 && past === 1,
    `end at 0.49 / 0.51: ${r[0]} / ${r[1]}; tip touching, short, across: ${r.slice(2).join(', ')}; eraser edge on the line: ${atEdge ? 'kept' : 'erased'}, 1e-6 past it: ${past ? 'kept' : 'erased'}`);
}
{
  // Tiny moves: each eraser scene again with the swipe moved by a hair. The same strokes are
  // left, and their ends move by no more than the swipe did.
  const hash = () => [polyline([[0, 40], [120, 40]], { id: 'H1' }), polyline([[0, 80], [120, 80]], { id: 'H2' }),
    polyline([[40, 0], [40, 120]], { id: 'V1' }), polyline([[80, 0], [80, 120]], { id: 'V2' }), fitStroke(penSamples(), { id: 'P' })];
  const scenes = [[[100, 40]], [[60, 40]], [[60, 60], [60, 100]], [[100, 95], [150, 60]]];
  // Up to intersection: the ends are crossings, so they must not move at all. Touched part
  // only: the ends are where the eraser's edge meets the line, which moves with the swipe;
  // where the line meets the edge at a slant it moves a little more than the swipe did.
  let worst = { intersection: 0, touched: 0 }, changed = [];
  for (const mode of ['intersection', 'touched']) for (const [i, path] of scenes.entries()) {
    const base = erase(hash(), path, 2, mode);
    for (const e of [1e-9, -1e-9, 1e-6, -1e-6, 1e-3, -1e-3]) {
      const got = erase(hash(), path.map(([x, y]) => [x + e, y + e]), 2, mode);
      if (got.length !== base.length || got.some((s, j) => s.id.split('.')[0] !== base[j].id.split('.')[0])) { changed.push(`${mode} ${i} ${e}`); continue; }
      got.forEach((s, j) => ends(s).forEach((p, k) => { const q = ends(base[j])[k], d = Math.hypot(p[0] - q[0], p[1] - q[1]);
        worst[mode] = Math.max(worst[mode], mode === 'intersection' ? d : d / (Math.abs(e) * Math.SQRT2)); }));
    }
  }
  check('VE16', 'tiny moves change nothing: each eraser scene, with the swipe moved by ±1e-9, ±1e-6 and ±1e-3 px, leaves the same strokes; ends trimmed at crossings do not move, and the edges of a touched gap move no more than 3 times the swipe',
    !changed.length && worst.intersection <= 1e-9 && worst.touched <= 3, changed.length ? `changed: ${changed.slice(0, 4).join('; ')}` : `48 moved swipes; crossing ends moved ${worst.intersection.toExponential(1)} px; gap edges at most ${worst.touched.toFixed(2)} × the swipe's move`);
}
{
  // Odd pen input: a tap, a pen that sits still and then moves, repeated samples, a stroke
  // that doubles back on itself, a cusp, zero pressure.
  const P = (x, y, p = 0.6) => ({ x, y, p });
  const cases = {
    'a tap': [P(50, 50, 0.4), P(50, 50, 0.7)],
    'still, then moving': [...Array(200).fill(0).map(() => P(50, 50)), ...Array(50).fill(0).map((_, i) => P(50 + i, 50 + i / 3))],
    'every sample three times': Array(150).fill(0).map((_, i) => { const j = Math.floor(i / 3); return P(20 + j * 1.3, 80 + Math.sin(j / 8) * 10); }),
    'doubling back': [...Array(101).fill(0).map((_, i) => P(i, 50)), ...Array(50).fill(0).map((_, i) => P(99 - i, 50))],
    'a cusp': Array(121).fill(0).map((_, i) => { const t = i / 60 - 1; return P(100 + 60 * t * t, 100 + 60 * t * t * t); }),
    'zero pressure': Array(50).fill(0).map((_, i) => P(i * 2, 10, 0)),
  };
  const bad = [];
  for (const [name, s] of Object.entries(cases)) {
    let st; try { st = fitStroke(s); } catch (e) { bad.push(`${name}: ${e.message}`); continue; }
    const len = totalLength(st), d = dabs(st);
    if (!allFinite(st) || !d.every(allFinite)) bad.push(`${name}: not finite`);
    if (!d.length) bad.push(`${name}: no dabs`);
    if (st.anchors.length > 2 + 9 * len / 100) bad.push(`${name}: ${st.anchors.length} anchors for ${len.toFixed(0)} px`);
    if (toJSON([fitStroke(s, { id: 'x' })]) !== toJSON([fitStroke(s, { id: 'x' })])) bad.push(`${name}: differs between runs`);
  }
  const tap = fitStroke(cases['a tap']), td = dabs(tap);
  check('VS8', 'odd pen input: a tap makes a dot (one dab, at the tap\'s firmest pressure); a still pen, repeated samples, doubling back, a cusp and zero pressure all give finite numbers, at least one dab, at most 9 anchors per 100 px, and the same result every time',
    !bad.length && td.length === 1 && Math.abs(td[0].r - tap.size / 2 * 0.7) < 1e-12 && fitStroke([]) === null,
    bad.length ? bad.join('; ') : `a tap: ${td.length} dab of radius ${td[0].r}; no samples: no stroke`);
}
{
  // Must not break: random strokes at sizes from 0.1 to 2000 px, put through random cuts,
  // erasers (every mode), Connects, reverses and Simplifies. Every number stays finite,
  // nothing throws, no operation changes its input (undo keeps the input), and every kind of
  // operation is actually tried (a random test that never takes a branch tests nothing).
  const rnd = lcg(2026), taken = {};
  let failure = null, steps = 0;
  const randomStroke = id => {
    const n = 20 + Math.floor(rnd() * 60), x0 = rnd() * 200, y0 = rnd() * 200, a = rnd() * 6.3, bend = (rnd() - 0.5) * 0.2, pts = [];
    let x = x0, y = y0, dir = a;
    for (let i = 0; i < n; i++) { pts.push({ x, y, p: rnd() }); dir += bend + (rnd() - 0.5) * 0.3; const step = 0.3 + rnd() * 4; x += Math.cos(dir) * step; y += Math.sin(dir) * step; }
    return fitStroke(pts, { id, size: Math.exp(Math.log(0.1) + rnd() * Math.log(20000)), brush: { spacing: 0.05 + rnd() * 0.3, scatter: rnd() < 0.3 ? rnd() * 5 : 0 }, seed: Math.floor(rnd() * 1e6) });
  };
  let layer = Array(12).fill(0).map((_, i) => randomStroke(`F${i}`)), next = 12;
  const t0 = performance.now();
  for (; steps < 150 && !failure; steps++) {
    const before = toJSON(layer), op = ['cut', 'whole', 'intersection', 'touched', 'connect', 'reverse', 'simplify', 'add'][Math.floor(rnd() * 8)];
    taken[op] = (taken[op] ?? 0) + 1;
    try {
      let out = layer;
      const pick = () => layer[Math.floor(rnd() * layer.length)];
      if (op === 'add' || layer.length < 2) out = [...layer, randomStroke(`F${next++}`)];
      else if (op === 'cut') { const st = pick(), n = segments(st), a = rnd() * n, b = a + rnd() * (n - a); out = layer.map(s => s === st ? { ...sub(st, a, b), id: st.id } : s); }
      else if (op === 'reverse') { const st = pick(); out = layer.map(s => s === st ? reverse(st) : s); }
      else if (op === 'simplify') { const st = pick(); out = layer.map(s => s === st ? { ...simplify(st, 0.5 + rnd() * 3), id: st.id } : s); }
      else if (op === 'connect') {
        const open = layer.filter(s => !s.closed); if (open.length < 2) continue;
        const a = open[Math.floor(rnd() * open.length)]; let b = open[Math.floor(rnd() * open.length)]; if (b === a) b = open.find(s => s !== a);
        out = connect(layer, { id: a.id, end: rnd() < 0.5 ? 'start' : 'end' }, { id: b.id, end: rnd() < 0.5 ? 'start' : 'end' });
      } else {
        const p = [[rnd() * 250, rnd() * 250]]; for (let i = 0; i < 5; i++) p.push([p.at(-1)[0] + (rnd() - 0.5) * 60, p.at(-1)[1] + (rnd() - 0.5) * 60]);
        out = erase(layer, p, 0.5 + rnd() * 10, op);
      }
      if (toJSON(layer) !== before) failure = `step ${steps} (${op}) changed its input`;
      else if (!out.every(allFinite) || !out.every(s => dabs(s).every(allFinite))) failure = `step ${steps} (${op}) left a number that is not finite`;
      layer = out;
    } catch (e) { failure = `step ${steps} (${op}) threw: ${e.message}`; }
  }
  const ms = performance.now() - t0, kinds = ['cut', 'whole', 'intersection', 'touched', 'connect', 'reverse', 'simplify', 'add'];
  const missing = kinds.filter(k => !(taken[k] >= 5));
  check('VS9', 'must not break: 150 seeded random operations (cuts, every eraser mode, Connect, reverse, Simplify) on strokes from 0.1 to 2000 px leave every number finite, never throw or change their input, try every kind of operation at least 5 times, and finish within 20 s',
    !failure && !missing.length && ms < 20000,
    failure ? `seed 2026, ${failure}` : missing.length ? `never or rarely tried: ${missing.join(', ')}` : `${steps} steps in ${(ms / 1000).toFixed(1)} s; ${layer.length} strokes at the end; tried ${kinds.map(k => `${k} ${taken[k]}`).join(', ')}`);
}
{
  // Positions past the ends: an open stroke clamps to its ends; a closed one wraps.
  const open = fitStroke(penSamples()), n = segments(open), shut = ellipse(100, 100, 50, 30), m = segments(shut);
  let ok = false;
  try { ok = near(pointAt(open, -0.7), pointAt(open, 0), 1e-12) && near(pointAt(open, n + 2.3), pointAt(open, n), 1e-12)
    && Math.abs(pressureAt(open, -1) - pressureAt(open, 0)) < 1e-12 && Math.abs(pressureAt(open, n + 1) - pressureAt(open, n)) < 1e-12
    && [0.3, 1.7, m - 0.2].every(s => near(pointAt(shut, s + m), pointAt(shut, s), 1e-9) && near(pointAt(shut, s - m), pointAt(shut, s), 1e-9)); } catch { ok = false; }
  check('VS10', 'positions past the ends: on an open stroke a position before the start or after the end gives the end (point and pressure); on a closed stroke a position one lap on or back gives the same point',
    ok, ok ? 'clamped and wrapped' : 'a position past an end went somewhere else');
}
{
  // Arc length against brute force, on curves that slow down sharply (a cusp, a near-cusp):
  // where fixed-order quadrature goes wrong by up to 1%. And the halves add up.
  const curves = { 'a cusp': [[0, 0], [100, 100], [0, 100], [100, 0]], 'nearly a cusp': [[0, 0], [200, 0], [-100, 1], [100, 1]],
    'sharp slow-down': [[55.01, 431.5], [-18.24, 499.57], [480.33, 100.07], [499.09, 93.15]] };
  let worst = 0, halves = 0;
  for (const c of Object.values(curves)) {
    let s = 0, p = point(c, 0); const N = 400000;
    for (let i = 1; i <= N; i++) { const q = point(c, i / N); s += Math.hypot(q[0] - p[0], q[1] - p[1]); p = q; }
    worst = Math.max(worst, Math.abs(length(c) - s) / s);
    for (const t of [0.13, 0.5, 0.77]) { const [l, r] = split(c, t); halves = Math.max(halves, Math.abs(length(l) + length(r) - length(c)) / length(c)); }
  }
  const st = fitStroke(penSamples()), cutAt = 1.37, total = totalLength(st), a = sub(st, 0, cutAt), b = sub(st, cutAt, segments(st));
  const pieces = Math.abs(totalLength(a) + totalLength(b) - total) / total;
  check('VS11', 'arc length is right where the curve slows down sharply: within 1e-6 of a 400,000-chord sum on a cusp and near-cusps; a curve\'s halves, and a stroke\'s pieces, add up to the whole to 1e-9',
    worst < 1e-6 && halves < 1e-9 && pieces < 1e-9, `worst against brute force ${worst.toExponential(1)}; halves ${halves.toExponential(1)}; pieces ${pieces.toExponential(1)}`);
}
{
  // An old file keeps drawing: fixtures/engine1.json was saved by this engine (version 1)
  // with its picture. It is never changed. Every later version must open it and draw the
  // same picture, to one level in 255.
  const fx = JSON.parse(readFileSync(new URL('./fixtures/engine1.json', import.meta.url), 'utf8'));
  const strokes = fromJSON(fx.layer), pic = draw(strokes, fx.width, fx.height), want = Buffer.from(fx.alpha8, 'base64');
  let off = 0; for (let i = 0; i < want.length; i++) off = Math.max(off, Math.abs(Math.round(pic[i] * 255) - want[i]));
  check('VS12', 'an old file keeps drawing: a vector layer saved by engine 1, kept unchanged as test data, opens and draws the same picture, to one level in 255',
    off <= 1, `largest difference ${off} levels over ${fx.width} × ${fx.height} pixels, ${strokes.length} strokes`);
}
{
  // Pressure stays where it was on the paper through every edit (the pen's pressure is the
  // stroke's width). Sample 20 places, edit, find each place again, compare.
  const st = fitStroke(penSamples(), { id: 'P' }), n = segments(st);
  const places = Array(20).fill(0).map((_, i) => (i + 0.5) * n / 20).map(s => ({ p: pointAt(st, s), pr: pressureAt(st, s), s }));
  const drift = (edited, keepIf = () => true, tol) => Math.max(0, ...places.filter(q => keepIf(q.s)).map(q => {
    const f = nearest(edited, q.p); return f.d < 0.5 ? Math.abs(pressureAt(edited, f.s) - q.pr) : (tol ? 1 : 0);
  }));
  const rev = drift(reverse(st), undefined, true), cut = drift(sub(st, 0, n * 0.6), s => s < n * 0.6 - 0.05, true), simp = drift(simplify(st, 1));
  const other = polyline([[170, 140, 0.2], [240, 140, 0.9]], { id: 'Q' });
  const joined = connect([st, other], { id: 'P', end: 'end' }, { id: 'Q', end: 'start' })[0];
  const con = drift(joined, undefined, true);
  const e1 = pointAt(st, n), e2 = [170, 140], mid = nearest(joined, [(e1[0] + e2[0]) / 2, (e1[1] + e2[1]) / 2]);
  const across = Math.abs(pressureAt(joined, mid.s) - (pressureAt(st, n) + 0.2) / 2);
  check('ED5', 'pressure stays where it was on the paper: after reverse, cut and Connect it matches at 20 places to 0.001, after Simplify to 0.05; across a Connect\'s new segment it goes straight from one end\'s pressure to the other\'s',
    rev < 1e-3 && cut < 1e-3 && con < 1e-3 && simp < 0.05 && across < 0.01,
    `reverse ${rev.toFixed(4)}, cut ${cut.toFixed(4)}, Connect ${con.toFixed(4)}, Simplify ${simp.toFixed(3)}; halfway across the join ${across.toFixed(4)} off`);
}

// ---- recorded marks (engine 2), from the Mac run ------------------------------------------------
const plainBrush = { size: 10, brush: { spacing: 0.15, scatter: 0 }, seed: 777 };
const sameMark = (m, q) => m.x === q.x && m.y === q.y && m.r === q.r && m.a === q.a;
// Largest distance between neighbouring dab centres with addresses in [d0, d1], and the step
// the brush wanted after the first of each pair.
const worstGap = (st, d0, d1) => {
  const m = dabs(st).filter(q => q.d >= d0 && q.d <= d1);
  let worst = 0;
  for (let i = 1; i < m.length; i++) worst = Math.max(worst, Math.hypot(m[i].x - m[i - 1].x, m[i].y - m[i - 1].y) / (st.brush.spacing * Math.max(1, 2 * m[i - 1].r)));
  return worst;
};
{
  // A recorded stroke draws the marks the brush laid along the pen's path, whatever the fit:
  // the same picture with a 0.5 px and a 3 px fitting tolerance (an engine 1 stroke's ink
  // moves with its fit). Few anchors, addresses in order, the marks between them; saving
  // and opening keeps every byte; engine 1 cannot draw it; a tap is one mark.
  const samples = []; for (let i = 0; i <= 300; i++) samples.push({ x: 20 + i * 0.8, y: 100 + 30 * Math.sin(i / 40) + 0.3 * Math.sin(i * 1.7), p: 0.4 + 0.5 * Math.sin(i / 60) ** 2 });
  const tight = recordStroke(samples, { ...scatterBrush, tolerance: 0.5 }), loose = recordStroke(samples, { ...scatterBrush, tolerance: 3 });
  const marksPic = draw([{ ...tight, marks: layMarks(samples, tight) }]);
  const fitFree = maxDiff(draw([tight]), draw([loose])) === 0 && maxDiff(draw([tight]), marksPic) === 0;
  const e1 = maxDiff(draw([fitStroke(samples, { ...scatterBrush, tolerance: 0.5 })]), draw([fitStroke(samples, { ...scatterBrush, tolerance: 3 })]));
  let path = 0; for (let i = 1; i < samples.length; i++) path += Math.hypot(samples[i].x - samples[i - 1].x, samples[i].y - samples[i - 1].y);
  const a = tight.anchors, ordered = a.every((q, i) => i === 0 || q.d >= a[i - 1].d) && a[0].d === 0 && Math.abs(a.at(-1).d - path) < 1e-9
    && !!tight.marks && tight.marks.every((m, i) => m.d >= 0 && m.d <= path && (i === 0 || m.d > tight.marks[i - 1].d));
  const json = toJSON([tight]), saved = toJSON(fromJSON(json)) === json && maxDiff(draw(fromJSON(json)), draw([tight])) === 0;
  let refused = false; try { dabs({ ...tight, engine: ENGINE + 1 }); } catch { refused = true; }
  const tap = recordStroke([{ x: 50, y: 50, p: 0.4 }, { x: 50, y: 50, p: 0.9 }], plainBrush);
  check('VS13', 'recorded marks: a stroke draws the marks its brush laid along the pen\'s path, so a 0.5 px and a 3 px fit give the same picture; anchors are few and carry addresses in order; saving keeps every byte; a tap is one mark',
    fitFree && e1 > 0.05 && a.length < samples.length / 2 && ordered && saved && tight.engine === MARKS_ENGINE && MARKS_ENGINE > GRID_ENGINE && refused && tap.marks?.length === 1 && tap.marks[0].r === 0.9 * 5,
    `fit changes the picture: ${!fitFree} (engine 1: ${e1.toFixed(2)}); ${a.length} anchors, ${tight.marks?.length ?? 0} marks, in order: ${ordered}; save and open: ${saved}; tap: ${tap.marks?.length ?? 0} mark`);
}
{
  // Respacing only what an edit changed. Drag an anchor 60 px, so its segments stretch to
  // several times their length: every mark outside them is exactly as it was; inside, the
  // marks lie on the new line, no further apart than the brush's own spacing (no beads);
  // a scattered stroke keeps its scatter there. An engine 1 stroke dragged the same way is
  // made engine 2 first and gets the same treatment: before, its dab distances stretched
  // with the segment and the dabs spread apart.
  const plain = recordStroke(penSamples(), plainBrush), i = 2, [lo, hi] = [plain.anchors[i - 1].d, plain.anchors[i + 1].d];
  const moved = moveAnchor(plain, i, 60, -40).stroke;
  const keptOutside = plain.marks.filter(m => m.d < lo || m.d >= hi).every(m => moved.marks.some(q => q.d === m.d && sameMark(m, q)));
  const onLine = moved.marks.filter(m => m.d >= lo && m.d < hi).every(m => nearest(moved, [m.x, m.y]).d < 1e-6);
  const gap = worstGap(moved, lo, hi);
  const sc = recordStroke(penSamples(), scatterBrush), scm = moveAnchor(sc, i, 60, -40).stroke;
  const off = Math.max(...scm.marks.filter(m => m.d >= lo && m.d < hi).map(m => nearest(scm, [m.x, m.y]).d));
  const grid = fitStroke(penSamples(), plainBrush), [glo, ghi] = [grid.anchors[i - 1].d, grid.anchors[i + 1].d];
  const gmoved = moveAnchor(grid, i, 60, -40).stroke;
  const stretchedOld = worstGap({ ...grid, anchors: gmoved.anchors, marks: undefined }, glo, ghi), gridGap = worstGap(gmoved, glo, ghi);
  check('VS14', 'an edit lays marks again only on the segments it changed: outside them every mark is exactly kept; inside, the marks lie on the new line at the brush\'s spacing even when a segment is stretched several times over, scatter kept; an engine 1 stroke is made engine 2 first, so it no longer beads when stretched',
    keptOutside && onLine && gap <= 1.0001 && off > 0.5 && off <= 2.5 * Math.SQRT2 + 0.6 && gridGap <= 1.0001 && stretchedOld > 1.5,
    `outside kept: ${keptOutside}; on the new line: ${onLine}; worst step ${gap.toFixed(3)} of the brush's; scatter kept (largest offset ${off.toFixed(2)} px); engine 1 stretched would step ${stretchedOld.toFixed(2)}, now ${gridGap.toFixed(3)}`);
}
{
  // Line width at a point: doubling the pressure at an anchor doubles the marks' size
  // there, scales the rest of its two segments in proportion, and changes nothing else.
  const st = recordStroke(penSamples(), plainBrush), i = 2, A = st.anchors[i], [lo, hi] = [st.anchors[i - 1].d, st.anchors[i + 1].d];
  const thick = setPressure(st, i, Math.min(1, A.p * 1.5)).stroke;
  const near_ = (s, d) => s.marks.reduce((b, m) => Math.abs(m.d - d) < Math.abs(b.d - d) ? m : b);
  const ratio = near_(thick, A.d).r / near_(st, A.d).r, want = Math.min(1, A.p * 1.5) / A.p;
  const outside = st.marks.filter(m => m.d < lo || m.d >= hi).every(m => thick.marks.some(q => q.d === m.d && sameMark(m, q)));
  const ends_ = Math.abs(near_(thick, lo + 0.01).r / near_(st, lo + 0.01).r - 1) < 0.1;
  check('VS15', 'line width at a point: raising the pressure at an anchor scales the marks there by new / old pressure, tapering to nothing at its neighbours, and leaves every other mark as it was',
    Math.abs(ratio - want) < 0.05 && outside && ends_, `size at the anchor × ${ratio.toFixed(3)} (want × ${want.toFixed(3)}); other marks kept: ${outside}; neighbours unchanged: ${ends_}`);
}
{
  // Cutting a recorded stroke keeps its marks: each piece holds exactly the marks whose
  // addresses fall inside it, unchanged, and nothing else. Saving the pieces keeps them.
  const st = recordStroke(penSamples(), { ...scatterBrush, id: 'R' }), n = segments(st);
  const pieces = [sub(st, 0, n * 0.3), sub(st, n * 0.3, n * 0.71), sub(st, n * 0.71, n)];
  const own = pieces.every(p => p.marks.every(m => m.d >= p.anchors[0].d && m.d <= p.anchors.at(-1).d && st.marks.some(q => q.d === m.d && sameMark(m, q))));
  const all = pieces.reduce((k, p) => k + p.marks.length, 0) === st.marks.length;
  const pic = maxDiff(draw(pieces), draw([st])) === 0;
  const cut = erase([st], [[100, 30], [100, 60]], 4, 'whole').length === 0 && erase([st], [[40, 100], [45, 100]], 3, 'touched').every(p => p.marks.every(m => st.marks.some(q => q.d === m.d && sameMark(m, q))));
  const back = fromJSON(toJSON(pieces)).every((p, k) => p.marks.length === pieces[k].marks.length);
  check('VS16', 'cutting a recorded stroke: each piece keeps exactly the marks inside it, unchanged, so the pieces draw exactly what was there; the eraser\'s pieces too; saved and opened the same',
    own && all && pic && cut && back, `pieces own their marks: ${own}; every mark in one piece: ${all}; same picture: ${pic}; eraser pieces: ${cut}; saved: ${back}`);
}
{
  // Touched part only, on a line thicker than the eraser: the INK has a gap too, square
  // across the line, as wide as the eraser.
  const thick = polyline([[20, 60], [180, 60]], { id: 'T', size: 30 }), R = 5;
  const left = erase([thick], [[100, 60]], R, 'touched'), pic = draw(left);
  const at = x => pic[60 * W + x];
  let inGap = 0; for (let x = 96; x <= 104; x++) inGap = Math.max(inGap, at(x), pic[50 * W + x], pic[70 * W + x]);
  const inkEitherSide = at(93) > 0.5 && at(107) > 0.5 && pic[48 * W + 93] > 0.5;
  check('VE17', 'touched part only on a 30 px line with a 10 px eraser: the ink shows a gap as wide as the eraser, cut square across the line, not closed again by the round ends',
    left.length === 2 && inGap < 0.02 && inkEitherSide, `${left.length} pieces; most ink in the gap ${inGap.toFixed(3)}; ink either side: ${inkEitherSide}`);
}
{
  // Connect keeps every mark of both strokes, whichever way each was drawn; only the new
  // segment gets marks, at the brush's spacing, their size going from one end to the other.
  const A = recordStroke([...Array(60)].map((_, k) => ({ x: 20 + k, y: 150 + Math.sin(k / 9) * 6, p: 0.4 + k / 200 })), { ...scatterBrush, id: 'A' });
  const B = recordStroke([...Array(60)].map((_, k) => ({ x: 160 - k, y: 160 + Math.cos(k / 7) * 5, p: 0.9 - k / 150 })), { ...scatterBrush, id: 'B', seed: 9 });
  let kept = 0, ok = 0, gapOk = true;
  for (const [ea, eb] of [['end', 'end'], ['end', 'start'], ['start', 'end'], ['start', 'start']]) {
    const j = connect([A, B], { id: 'A', end: ea }, { id: 'B', end: eb })[0];
    const all = [...A.marks, ...B.marks].every(m => j.marks.some(q => sameMark(m, q)));
    if (all) kept++;
    const [lo, hi] = span(j, A.anchors.length - 1), mid = j.marks.filter(m => m.d > lo && m.d < hi);
    const inOrder = mid.length > 3 && mid.every((m, i) => i === 0 || Math.sign(m.r - mid[i - 1].r) === Math.sign(mid.at(-1).r - mid[0].r) || m.r === mid[i - 1].r);
    if (inOrder) ok++;
    gapOk = gapOk && worstGap({ ...j, brush: { ...j.brush, scatter: 0 }, marks: j.marks.map(m => ({ ...m, x: pointAt(j, sAtDab(j, m.d))[0], y: pointAt(j, sAtDab(j, m.d))[1] })) }, lo, hi) <= 1.0001;
  }
  const grid = polyline([[20, 20, 0.5], [90, 30, 1]], { ...scatterBrush, id: 'G' }), grid2 = polyline([[100, 30, 1], [180, 20, 0.5]], { ...scatterBrush, id: 'H', seed: 4 });
  const gj = connect([grid, grid2], { id: 'G', end: 'end' }, { id: 'H', end: 'start' })[0];
  const gridKept = [...dabs(grid), ...dabs(grid2)].every(m => gj.marks.some(q => q.x === m.x && q.y === m.y && q.r === m.r));
  const loop = connect([A], { id: 'A', end: 'end' }, { id: 'A', end: 'start' })[0];
  const loopKept = loop.closed && A.marks.every(m => loop.marks.some(q => sameMark(m, q))) && maxDiff(draw([fromJSON(toJSON([loop]))[0]]), draw([loop])) === 0;
  check('ED6', 'Connect keeps every mark of both strokes, in all four pairings and for engine 1 strokes too, so a scattered line\'s grain does not move; only the new segment gets marks, at the brush\'s spacing, sizes going from one end to the other; closing a stroke keeps its marks',
    kept === 4 && ok === 4 && gapOk && gridKept && loopKept, `pairings keeping every mark: ${kept}/4; new segment graded: ${ok}/4; spacing kept: ${gapOk}; engine 1 dabs kept: ${gridKept}; closed: ${loopKept}`);
}
{
  // Simplify keeps smooth lines smooth (the Mac run's Cintiq finding): a wave with tight
  // bends, fitted smooth, gets no corners, and every new anchor's handles line up; a real
  // corner stays; a closed stroke stays closed with a smooth seam; the marks keep their
  // scatter.
  const wave = []; for (let i = 0; i <= 400; i++) wave.push({ x: 20 + i * 0.6, y: 100 + 7 * Math.sin(i / 5), p: 0.7 });
  const smooth = { ...fitStroke(wave, { ...scatterBrush, tolerance: 0.15, findCorners: false }), id: 'W' }, s = simplify(smooth, 1.5);
  const aligned = a => { const c = a.ix * a.oy - a.iy * a.ox, l = Math.hypot(a.ix, a.iy) * Math.hypot(a.ox, a.oy); return !(l > 0) || (Math.abs(c) / l < 1e-6 && a.ix * a.ox + a.iy * a.oy < 0); };
  const noCorners = s.anchors.slice(1, -1).every(a => !a.corner && aligned(a)) && s.anchors.length < smooth.anchors.length;
  const L = []; for (let i = 0; i <= 100; i++) L.push({ x: 40 + i, y: 40, p: 0.8 }); for (let i = 1; i <= 100; i++) L.push({ x: 140, y: 40 + i, p: 0.8 });
  const ell = recordStroke(L, plainBrush), sl = simplify({ ...ell, anchors: ell.anchors }, 2);
  const cornerKept = sl.anchors.some(a => a.corner && Math.hypot(a.x - 140, a.y - 40) < 1);
  const circ = []; for (let i = 0; i <= 200; i++) circ.push({ x: 150 + 50 * Math.cos(i * Math.PI / 100), y: 110 + 50 * Math.sin(i * Math.PI / 100), p: 0.8 });
  const ring = connect([recordStroke(circ, { ...scatterBrush, id: 'O', tolerance: 0.05 })], { id: 'O', end: 'end' }, { id: 'O', end: 'start' })[0], sr = simplify(ring, 1);
  const seam = sr.closed && aligned({ ...sr.anchors[0] }) && !sr.anchors[0].corner;
  const off = Math.max(0, ...(s.marks ?? []).map(m => nearest(s, [m.x, m.y]).d));
  check('ED7', 'Simplify keeps smooth lines smooth: a wave with tight bends gets fewer anchors, no corners, and handles that line up at every new anchor; a real corner stays a corner; a closed stroke stays closed with a smooth seam; the marks keep their scatter',
    noCorners && cornerKept && seam && off > 0.5 && off < 2.5 * Math.SQRT2 + 2,
    `wave: ${smooth.anchors.length} → ${s.anchors.length} anchors, smooth: ${noCorners}; corner kept: ${cornerKept}; ring: ${sr.closed ? 'closed' : 'open'}, seam smooth: ${seam}; largest scatter offset ${off.toFixed(2)} px`);
}
{
  // Connect by dragging: the target is the end under the pen, within a reach given in
  // screen pixels (14 here), so it is as easy to hit at every zoom; the end the drag started
  // on is never its own target; lifting away from every end joins nothing.
  const S1 = polyline([[10, 10], [60, 10]], { id: 'S1' }), S2 = polyline([[65, 10], [120, 10]], { id: 'S2' }), strokes = [S1, S2];
  const reachAt = zoom => 14 / zoom;
  const zoomedIn = endTarget(strokes, [60, 10], reachAt(4), { id: 'S1', end: 'end' });           // 5 px away = 20 screen px
  const zoomedOut = endTarget(strokes, [60, 10], reachAt(0.5), { id: 'S1', end: 'end' });        // 5 px = 2.5 screen px
  const self = endTarget(strokes, [60, 10], 3, { id: 'S1', end: 'end' });
  const miss = connectByGesture(strokes, [[60, 10], [90, 40]], reachAt(1)), hit = connectByGesture(strokes, [[60, 11], [64, 10]], reachAt(1));
  check('ED8', 'Connect by dragging: the target is the end under the pen within 14 screen pixels at every zoom; the end the drag began on is never its own target; a drag that lifts away from every end joins nothing',
    zoomedIn === null && zoomedOut && zoomedOut.id === 'S2' && self === null && miss === null && hit && hit.strokes.length === 1,
    `zoom 4: ${zoomedIn ? zoomedIn.id : 'none'}; zoom 0.5: ${zoomedOut ? zoomedOut.id : 'none'}; own end: ${self ? 'itself' : 'none'}; lift away: ${miss ? 'joined' : 'nothing'}; lift on an end: ${hit ? 'joined' : 'nothing'}`);
}

let failed = 0;
for (const r of results) { if (!r.pass) failed++; console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.id.padEnd(4)} ${r.name}  ${r.detail}`); }
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
