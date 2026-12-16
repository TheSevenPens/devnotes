// Made fixtures/engine1.json once, for VS12: a vector layer saved by engine 1, with the
// picture it drew. Never run it again to "fix" VS12: the file is the past, kept unchanged,
// and VS12 checks that later versions still draw it the same. It refuses to overwrite.
//   node make-fixture.mjs
import { existsSync, writeFileSync } from 'fs';
import { render, toJSON, fromJSON, GRID_ENGINE } from './src/stroke.js';
import { fitStroke } from './src/fit.js';
import { ellipse } from './src/edit.js';
import { erase } from './src/erase.js';
import { polyline } from './src/stroke.js';

const out = new URL('./fixtures/engine1.json', import.meta.url);
if (existsSync(out)) { console.log('fixtures/engine1.json exists; it is never remade'); process.exit(0); }
const W = 220, H = 180, pts = [];
for (let i = 0; i <= 120; i++) { const a = Math.PI * i / 120; pts.push({ x: 100 + 60 * Math.cos(Math.PI - a), y: 100 - 60 * Math.sin(a), p: 0.3 + 0.6 * Math.sin(a) }); }
const light = []; for (let i = 0; i <= 80; i++) light.push({ x: 20 + i * 2, y: 150 + 8 * Math.sin(i / 9), p: 0.1 + 0.1 * Math.sin(Math.PI * i / 80) });
let layer = [
  fitStroke(pts, { id: 'arc', size: 10, brush: { spacing: 0.15, scatter: 2.5 }, seed: 777 }),
  fitStroke(light, { id: 'light', size: 50, brush: { spacing: 0.1, scatter: 0 } }),
  ellipse(110, 95, 40, 22, { id: 'oval', size: 4 }),
  fitStroke([{ x: 190, y: 30, p: 0.8 }], { id: 'dot', size: 12 }),
  polyline([[10, 20], [200, 60]], { id: 'thick', size: 14 }),
];
layer = erase(layer, [[195, 59]], 2, 'intersection');   // trims "thick" back to its last crossing, leaving a flush end
const alpha = new Float32Array(W * H); for (const s of fromJSON(toJSON(layer))) render(s, alpha, W, H);
writeFileSync(out, JSON.stringify({ engine: GRID_ENGINE, made: 'make-fixture.mjs, devnotes #106', width: W, height: H,
  layer: toJSON(layer), alpha8: Buffer.from(Uint8Array.from(alpha, a => Math.round(a * 255))).toString('base64') }) + '\n');
console.log('wrote fixtures/engine1.json:', layer.map(s => s.id).join(', '));
