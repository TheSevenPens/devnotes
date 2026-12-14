// The test material for the GPU benchmarks, made the same way on every machine.
//
//   picture(w, h)          a finished picture (8-bit RGBA, opaque) with fine detail, so that
//                          resampling it for the view has real work to do
//   compositingDoc(w, h)   a document for the compositing reference (reference-compositing):
//                          12 layers with blend modes, an isolated group with a mask, a
//                          clipped layer and a layer mask
//
// Everything comes from a seeded random generator, so two machines composite the same
// pixels and their results can be compared byte for byte.

import { Doc, layer, group, addMask } from '../../reference-compositing/src/composite.js';

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A picture with something at every scale: an XOR pattern (detail at the pixel level,
// which aliases badly if resampled carelessly), rings, and a slow gradient.
export function picture(w, h) {
  const px = new Uint8ClampedArray(w * h * 4);
  const cx = w / 2, cy = h / 2;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, d = Math.hypot(x - cx, y - cy);
      px[i] = (x ^ y) & 255;
      px[i + 1] = 128 + 127 * Math.sin(d / 7);
      px[i + 2] = (255 * y) / h;
      px[i + 3] = 255;
    }
  }
  return px;
}

// Paint a soft disc onto a layer, source-over, keeping its pixels premultiplied.
function disc(l, cx, cy, radius, feather, [r, g, b], alpha) {
  const { w, h, px } = l;
  const x0 = Math.max(0, Math.floor(cx - radius)), x1 = Math.min(w, Math.ceil(cx + radius));
  const y0 = Math.max(0, Math.floor(cy - radius)), y1 = Math.min(h, Math.ceil(cy + radius));
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      const c = Math.min(1, Math.max(0, (radius - d) / feather)) * alpha;
      if (c <= 0) continue;
      const i = (y * w + x) * 4, k = 1 - c;
      px[i] = Math.round(r * 255 * c + px[i] * k);
      px[i + 1] = Math.round(g * 255 * c + px[i + 1] * k);
      px[i + 2] = Math.round(b * 255 * c + px[i + 2] * k);
      px[i + 3] = Math.round(255 * c + px[i + 3] * k);
    }
  }
}

function paintLayer(l, rand, count, scale) {
  for (let n = 0; n < count; n++) {
    const radius = (80 + rand() * 420) * scale;
    disc(l, rand() * l.w, rand() * l.h, radius, Math.max(2, radius * 0.25),
      [rand(), rand(), rand()], 0.3 + rand() * 0.7);
  }
}

// The compositing document. Its layer tree, bottom first:
//
//   1  base         normal, opaque gradient
//   2  multiply     3  screen (with a layer mask)     4  overlay at 80%     5  soft-light
//   group (isolated, 90%, a horizontal gradient mask):
//      6  normal (a clipping base)   7  normal, clipped to 6   8  color-dodge   9  hard-light
//   10 difference   11 color (a non-separable mode)   12 luminosity at 60%
export function compositingDoc(w, h, seed = 7) {
  const rand = rng(seed), scale = w / 4000;
  const doc = new Doc(w, h);
  const L = (name, props) => layer(name, w, h, props);

  const base = L('1 base');
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    base.px[i] = (200 * x) / w + 30; base.px[i + 1] = (180 * y) / h + 40; base.px[i + 2] = 160; base.px[i + 3] = 255;
  }
  const layers = [
    base,
    L('2 multiply', { blend: 'multiply' }),
    L('3 screen', { blend: 'screen' }),
    L('4 overlay', { blend: 'overlay', opacity: 0.8 }),
    L('5 soft-light', { blend: 'soft-light' }),
  ];
  const g6 = L('6 normal'), g7 = L('7 clipped', { clip: true }), g8 = L('8 color-dodge', { blend: 'color-dodge' }), g9 = L('9 hard-light', { blend: 'hard-light' });
  const grp = group('group', [g6, g7, g8, g9], { opacity: 0.9 });
  const top = [L('10 difference', { blend: 'difference' }), L('11 color', { blend: 'color' }), L('12 luminosity', { blend: 'luminosity', opacity: 0.6 })];

  for (const l of [...layers.slice(1), g6, g7, g8, g9, ...top]) paintLayer(l, rand, 24, scale);

  // Masks: a radial one on layer 3, a left-to-right gradient on the group.
  const m3 = addMask(layers[2], w, h, 0);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) m3[y * w + x] = Math.max(0, 255 - Math.round((255 * Math.hypot(x - w / 2, y - h / 2)) / (0.6 * w)));
  const mg = addMask(grp, w, h, 0);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) mg[y * w + x] = Math.round((255 * x) / (w - 1));

  doc.root.children.push(...layers, grp, ...top);
  return doc;
}

// The path of a stroke for the dab benchmarks: a gentle wave across the document.
export function strokePath(w, h, count, spacing) {
  const pts = [];
  for (let n = 0; n < count; n++) {
    const x = 300 + ((n * spacing) % (w - 600));
    const row = Math.floor((n * spacing) / (w - 600));
    pts.push({ x, y: 400 + row * 500 + 150 * Math.sin(x / 300) });
  }
  return pts.map(p => ({ x: p.x, y: Math.min(h - 200, p.y) }));
}
