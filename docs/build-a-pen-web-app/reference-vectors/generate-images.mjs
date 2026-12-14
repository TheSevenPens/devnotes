// Draws the images on Part 5's pages with this code:   node generate-images.mjs
// (No packages: PNGs are written with the documents reference's encoder.)
import { writeFileSync, mkdirSync } from 'fs';
import { fileURLToPath } from 'url';
import { encodePng } from '../reference-documents/src/png.js';
import { polyline, render, centreLine } from './src/stroke.js';
import { erase } from './src/erase.js';
import { ellipse, fillToVectorPath } from './src/edit.js';
import { fitStroke } from './src/fit.js';

const out = fileURLToPath(new URL('../vectors/images/', import.meta.url));
mkdirSync(out, { recursive: true });
const S = 2;                                   // drawn at twice the size, for sharp images
const PW = 220, PH = 170, GAP = 16;

function panel() {
  const w = PW * S, h = PH * S, px = new Float32Array(w * h * 3).fill(1);
  const over = (i, [r, g, b], a) => { px[i * 3] = r * a + px[i * 3] * (1 - a); px[i * 3 + 1] = g * a + px[i * 3 + 1] * (1 - a); px[i * 3 + 2] = b * a + px[i * 3 + 2] * (1 - a); };
  const scale = st => ({ ...st, size: st.size * S, brush: { ...st.brush, scatter: st.brush.scatter * S }, anchors: st.anchors.map(a => ({ ...a, x: a.x * S, y: a.y * S, ix: a.ix * S, iy: a.iy * S, ox: a.ox * S, oy: a.oy * S, d: a.d * S })), loop: st.loop && st.loop * S,
    clipStart: st.clipStart && { ...st.clipStart, x: st.clipStart.x * S, y: st.clipStart.y * S }, clipEnd: st.clipEnd && { ...st.clipEnd, x: st.clipEnd.x * S, y: st.clipEnd.y * S } });
  return {
    w, h, px,
    ink(strokes, col = [0.12, 0.13, 0.16]) { const a = new Float32Array(w * h); for (const s of strokes) render(scale(s), a, w, h); for (let i = 0; i < w * h; i++) if (a[i]) over(i, col, a[i]); },
    mask(m, mw, col, alpha) { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (m[Math.floor(y / S) * mw + Math.floor(x / S)]) over(y * w + x, col, alpha); },
    centre(strokes, col = [0.1, 0.55, 0.95]) {
      for (const s of strokes) for (const q of centreLine(s, 0.1)) { const x = Math.floor(q.p[0] * S), y = Math.floor(q.p[1] * S); if (x >= 0 && y >= 0 && x < w && y < h) over(y * w + x, col, 1); }
    },
    eraser(path, R) {                         // the swipe, in translucent fuchsia
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const p = [(x + 0.5) / S, (y + 0.5) / S];
        let d = Infinity;
        for (let i = 0; i < path.length; i++) {
          const a = path[Math.max(0, i - 1)], b = path[i], dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy;
          const t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0;
          d = Math.min(d, Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy));
        }
        if (d <= R) over(y * w + x, [0.93, 0.18, 0.62], 0.35);
      }
    },
  };
}
function save(name, panels) {
  const W = panels.length * PW * S + (panels.length - 1) * GAP * S, H = PH * S, img = new Uint8Array(W * H * 4).fill(255);
  panels.forEach((p, k) => {
    const ox = k * (PW + GAP) * S;
    for (let y = 0; y < H; y++) for (let x = 0; x < p.w; x++) {
      const i = (y * W + ox + x) * 4, j = (y * p.w + x) * 3;
      img[i] = Math.round(p.px[j] * 255); img[i + 1] = Math.round(p.px[j + 1] * 255); img[i + 2] = Math.round(p.px[j + 2] * 255);
      if (x === 0 || y === 0 || x === p.w - 1 || y === H - 1) { img[i] = img[i + 1] = img[i + 2] = 200; }
    }
  });
  writeFileSync(out + name, encodePng(img, W, H));
  console.log(`wrote ${name}`);
}

// 1. The three modes, one swipe.
{
  const scene = () => [polyline([[20, 60], [200, 60]], { id: 'H1', size: 5 }), polyline([[20, 115], [200, 115]], { id: 'H2', size: 5 }),
    polyline([[70, 15], [70, 160]], { id: 'V1', size: 5 }), polyline([[150, 15], [150, 160]], { id: 'V2', size: 5 })];
  const path = [[105, 50], [118, 72], [125, 95]], R = 5;
  const p0 = panel(); p0.ink(scene()); p0.eraser(path, R);
  const ps = ['whole', 'intersection', 'touched'].map(m => { const p = panel(); p.ink(erase(scene(), path, R, m)); p.eraser(path, R); return p; });
  save('vector-erasers.png', [p0, ...ps]);
}
// 2. Working from the strokes at pen-down.
{
  const scene = () => [polyline([[20, 85], [200, 85]], { id: 'Bar', size: 5 }), polyline([[110, 30], [110, 125]], { id: 'Post', size: 5 })];
  const path = [[55, 85], [55, 145], [165, 145], [165, 85], [114, 45]], R = 6;
  const p0 = panel(); p0.ink(scene()); p0.eraser(path, R);
  const p1 = panel(); p1.ink(erase(scene(), path, R, 'intersection')); p1.eraser(path, R);
  const p2 = panel(); p2.ink(erase(scene(), path, R, 'intersection', { snapshot: false })); p2.eraser(path, R);
  save('erase-snapshot.png', [p0, p1, p2]);
}
// 2b. A loop: trim its tail back to the crossing, then erase its other end. The orange
// line is the centre line, as Clip Studio Paint's path display shows it.
{
  const pts = [];
  for (let i = 0; i <= 400; i++) { const t = -1.45 + 2.9 * i / 400; pts.push({ x: 110 + 55 * t * (t * t - 1), y: 85 - 55 * (t * t - 1) * 0.95, p: 1 }); }
  const loop = [fitStroke(pts, { id: 'Loop', size: 4 })];
  const orange = [0.95, 0.45, 0.05];
  const trimmed = erase(loop, [[200, 25]], 5, 'intersection'), left = erase(trimmed, [[22, 25]], 5, 'intersection');
  const show = (strokes, path) => { const p = panel(); p.ink(strokes); p.centre(strokes, orange); if (path) p.eraser(path, 5); return p; };
  save('trimmed-ends.png', [show(loop, [[200, 25]]), show(trimmed, [[22, 25]]), show(left)]);
}
// 2c. A thick line trimmed at a thin one: the round end left as it was, and cut flush.
{
  const scene = () => [polyline([[20, 85], [200, 85]], { id: 'K', size: 44 }), polyline([[120, 15], [120, 155]], { id: 'N', size: 5 })];
  const trimmed = erase(scene(), [[185, 85]], 4, 'intersection');
  const orange = [0.95, 0.45, 0.05];
  const show = (strokes, path) => { const p = panel(); p.ink(strokes); p.centre(strokes, orange); if (path) p.eraser(path, 4); return p; };
  const unclipped = trimmed.map(st => ({ ...st, clipEnd: null, clipStart: null }));
  save('flush-ends.png', [show(scene(), [[185, 85]]), show(unclipped), show(trimmed)]);
}
// 3. Centre lines, not ink.
{
  const two = () => [polyline([[15, 70], [205, 70]], { id: 'A', size: 26 }), polyline([[110, 160], [110, 78]], { id: 'B', size: 26 })];
  const p0 = panel(); p0.ink(two(), [0.55, 0.57, 0.62]); p0.centre(two()); p0.eraser([[110, 150]], 5);
  const p1 = panel(); const left = erase(two(), [[110, 150]], 5, 'intersection'); p1.ink(left, [0.55, 0.57, 0.62]); p1.centre(left); p1.eraser([[110, 150]], 5);
  save('centre-lines.png', [p0, p1]);
}
// 4. Filling up to the vector path, under scattered ink with gaps.
{
  const e = ellipse(110, 85, 80, 60, { size: 6, brush: { spacing: 0.9, scatter: 3 }, seed: 5 });
  const ink = new Float32Array(PW * PH); render(e, ink, PW, PH);
  // A raster fill, stopping where the ink is at least half opaque: it leaks through the gaps.
  const leak = new Uint8Array(PW * PH), st = [85 * PW + 110]; leak[st[0]] = 1;
  while (st.length) { const i = st.pop(), x = i % PW, y = (i - x) / PW; for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) { if (nx < 0 || ny < 0 || nx >= PW || ny >= PH) continue; const j = ny * PW + nx; if (!leak[j] && ink[j] < 0.5) { leak[j] = 1; st.push(j); } } }
  const vec = fillToVectorPath([e], PW, PH, 110, 85);
  const p0 = panel(); p0.mask(leak, PW, [1, 0.78, 0.35], 1); p0.ink([e]);
  const p1 = panel(); p1.mask(vec, PW, [1, 0.78, 0.35], 1); p1.ink([e]);
  save('fill-to-vector-path.png', [p0, p1]);
}
