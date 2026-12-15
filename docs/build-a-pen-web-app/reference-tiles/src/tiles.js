// What a tile size costs, counted rather than timed: for a set of strokes and brush sizes,
// how many tiles each frame touches, how many pixels those tiles hold against the pixels the
// brush really changed, and how much a whole stroke's undo keeps. These numbers are the same
// on every machine. What one tile costs to copy or upload is not: timing.js measures that.
// Runs in Node and in the browser.

export const SIZES = [32, 64, 128, 256, 512];
export const BRUSHES = [4, 16, 60, 300];
export const DOC = { w: 4000, h: 3000 };
const FRAME_MS = 1000 / 60;

// ---- the strokes: positions in document pixels, with times ----

/** A hand-drawn stroke: the WinPenKit hardware recording (Wacom DTH246, WM_POINTER), 11.5 s. */
export function handStroke(csv) {
  const rows = csv.split('\n').filter(l => l && !l.startsWith('#') && !l.startsWith('desktopX'));
  const pts = rows.map(l => { const [x, y, , t] = l.split(',').map(Number); return { x, y, t: t / 1000 }; });
  const minX = Math.min(...pts.map(p => p.x)), minY = Math.min(...pts.map(p => p.y));
  return pts.map(p => ({ x: p.x - minX + 600, y: p.y - minY + 600, t: p.t }));   // moved onto the document, same scale
}
/** PF5's fast stroke: a long, slightly curved diagonal in half a second, sampled at 240 Hz. */
export function fastStroke() {
  const out = [];
  for (let i = 0; i <= 120; i++) { const u = i / 120; out.push({ x: 500 + 3000 * u, y: 500 + 2000 * u + 300 * Math.sin(u * Math.PI), t: u * 500 }); }
  return out;
}
/** PF8's figure 8, four seconds, 240 Hz. */
export function figureEight() {
  const out = [];
  for (let i = 0; i <= 960; i++) { const u = i / 960, a = u * 2 * Math.PI * 2; out.push({ x: 2000 + 1200 * Math.sin(a), y: 1500 + 700 * Math.sin(2 * a), t: u * 4000 }); }
  return out;
}
/** Detail work: small circles, 40 px across, two seconds. */
export function detail() {
  const out = [];
  for (let i = 0; i <= 480; i++) { const u = i / 480, a = u * 2 * Math.PI * 8; out.push({ x: 2000 + u * 120 + 20 * Math.cos(a), y: 1500 + 20 * Math.sin(a), t: u * 2000 }); }
  return out;
}

/** Dabs along the samples, spaced a tenth of the brush size (at least one pixel), each with the time it is drawn. */
export function dabsOf(samples, size) {
  const r = size / 2, step = Math.max(1, size * 0.1), dabs = [{ x: samples[0].x, y: samples[0].y, r, t: samples[0].t }];
  let carry = 0;
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1], b = samples[i], d = Math.hypot(b.x - a.x, b.y - a.y);
    let s = step - carry;
    while (s <= d) { const u = s / d; dabs.push({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, r, t: a.t + (b.t - a.t) * u }); s += step; }
    carry = d - (s - step);
  }
  return dabs;
}

// ---- counting ----

const clampTile = (v, T, n) => Math.max(0, Math.min(n - 1, Math.floor(v / T)));
function tilesOf(d, T, set) {
  const nx = Math.ceil(DOC.w / T), ny = Math.ceil(DOC.h / T);
  const x0 = clampTile(d.x - d.r, T, nx), x1 = clampTile(d.x + d.r, T, nx), y0 = clampTile(d.y - d.r, T, ny), y1 = clampTile(d.y + d.r, T, ny);
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) set.add(ty * nx + tx);
}
const tileArea = (key, T) => { const nx = Math.ceil(DOC.w / T), tx = key % nx, ty = Math.floor(key / nx); return Math.min(T, DOC.w - tx * T) * Math.min(T, DOC.h - ty * T); };

/** Pixels whose centre lies inside any of the dabs: what the brush really changed. Counted in a mask over the dabs' bounds. */
function touched(dabs) {
  let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
  for (const d of dabs) { bx0 = Math.min(bx0, d.x - d.r); by0 = Math.min(by0, d.y - d.r); bx1 = Math.max(bx1, d.x + d.r); by1 = Math.max(by1, d.y + d.r); }
  bx0 = Math.max(0, Math.floor(bx0)); by0 = Math.max(0, Math.floor(by0)); bx1 = Math.min(DOC.w - 1, Math.ceil(bx1)); by1 = Math.min(DOC.h - 1, Math.ceil(by1));
  const W = bx1 - bx0 + 1, mask = new Uint8Array(W * (by1 - by0 + 1));
  let n = 0;
  for (const d of dabs) {
    const x0 = Math.max(bx0, Math.floor(d.x - d.r)), x1 = Math.min(bx1, Math.ceil(d.x + d.r)), y0 = Math.max(by0, Math.floor(d.y - d.r)), y1 = Math.min(by1, Math.ceil(d.y + d.r));
    const r2 = Math.max(0.25, d.r * d.r);
    for (let y = y0; y <= y1; y++) {
      const dy = y + 0.5 - d.y, row = (y - by0) * W - bx0;
      for (let x = x0; x <= x1; x++) { const dx = x + 0.5 - d.x; if (dx * dx + dy * dy <= r2 && !mask[row + x]) { mask[row + x] = 1; n++; } }
    }
  }
  return n;
}

const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : 0; };

/**
 * For one stroke and brush, at each tile size:
 * - tiles: how many tiles a frame changes (mean, p95, max): one copy or upload each;
 * - copied: pixels in those tiles, against pixels the brush changed that frame (the ratio is the waste);
 * - undo: the bytes a stroke's undo keeps if it stores whole 8-bit RGBA tiles, against the bytes really changed.
 */
export function analyse(samples, size, sizes = SIZES) {
  const dabs = dabsOf(samples, size);
  const frames = new Map();
  for (const d of dabs) { const f = Math.floor(d.t / FRAME_MS); if (!frames.has(f)) frames.set(f, []); frames.get(f).push(d); }
  // Pixels changed per frame (a pixel changed again in a later frame counts again: it is copied again).
  const changedPerFrame = [...frames.values()].map(touched);
  const changedTotal = touched(dabs);
  const out = {};
  for (const T of sizes) {
    const counts = [], pixels = []; const all = new Set();
    for (const fd of frames.values()) {
      const set = new Set(); for (const d of fd) { tilesOf(d, T, set); tilesOf(d, T, all); }
      counts.push(set.size); let p = 0; for (const k of set) p += tileArea(k, T); pixels.push(p);
    }
    const copied = pixels.reduce((a, b) => a + b, 0), changed = changedPerFrame.reduce((a, b) => a + b, 0);
    let undoPx = 0; for (const k of all) undoPx += tileArea(k, T);
    out[T] = {
      frames: counts.length,
      tilesMean: counts.reduce((a, b) => a + b, 0) / counts.length, tilesP95: pct(counts, 0.95), tilesMax: Math.max(...counts),
      copiedPerFrame: copied / counts.length, waste: copied / Math.max(1, changed),
      undoMB: undoPx * 4 / 1048576, undoWaste: undoPx / Math.max(1, changedTotal), undoTiles: all.size,
    };
  }
  return { dabs: dabs.length, frames: frames.size, changedPerFrame: changedPerFrame.reduce((a, b) => a + b, 0) / frames.size, changedTotal, bySize: out };
}

/**
 * What a frame's copies would cost on a machine: the mean tiles a frame changes, times what one
 * tile of that size took there (`msPerTile`, from timing.js). The best size is the cheapest.
 */
export function frameCost(a, msPerTile) {
  const out = {};
  for (const [T, r] of Object.entries(a.bySize)) if (msPerTile[T] != null) out[T] = r.tilesMean * msPerTile[T];
  return out;
}

/**
 * Tiles drawn each frame to fill a view of `w` × `h` device pixels at 100%: every visible tile
 * is drawn, changed or not, so this is the number of draw calls a tiled display makes per frame.
 * (A view that does not line up with the tile grid shows one more column and row.)
 */
export function drawsPerFrame(T, w = 2000, h = 1400) { return (Math.ceil(w / T) + 1) * (Math.ceil(h / T) + 1); }

export const STROKES = { hand: 'Hand-drawn, 11.5 s', fast: 'Fast diagonal (PF5), 0.5 s', eight: 'Figure 8 (PF8), 4 s', detail: 'Small circles, 2 s' };
export function strokeOf(name, csv) { return name === 'hand' ? handStroke(csv) : name === 'fast' ? fastStroke() : name === 'eight' ? figureEight() : detail(); }
