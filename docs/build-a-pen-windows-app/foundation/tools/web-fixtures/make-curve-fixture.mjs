// Writes the web reference painter's curve output for a few strokes, so Pen.Strokes can be
// checked against it point for point.
//
//   node tools/web-fixtures/make-curve-fixture.mjs     (from the foundation folder)
//
// Output: tests/Pen.Strokes.Tests/Fixtures/web-curve.json: for each stroke, its input
// points and every point CurveFeeder returns (push, then flush), with zoom.
import { writeFileSync, mkdirSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const here = dirname(fileURLToPath(import.meta.url));
const { CurveFeeder } = await import(join(here, '../../../../build-a-pen-web-app/reference-painter/src/curve.js'));
const P = (x, y, pressure, time, azimuth = 0, altitude = Math.PI / 2) => ({ x, y, pressure, time, azimuth, altitude });
const strokes = {
  circle: { zoom: 1, points: Array.from({ length: 17 }, (_, i) => P(130 + 100 * Math.cos(i * Math.PI / 8), 130 + 100 * Math.sin(i * Math.PI / 8), 1, i * 10)) },
  zoomedWave: { zoom: 8, points: Array.from({ length: 12 }, (_, i) => P(i * 7, 20 * Math.sin(i * 0.9), 0.3 + 0.05 * i, i * 6, i * 0.6 - 3, 0.8 + 0.05 * i)) },
  reversalAndRepeats: { zoom: 1, points: [P(0, 0, 0.2, 0), P(50, 0, 0.4, 5), P(50, 0, 0.6, 9), P(100, 1, 0.5, 14), P(50, 2, 0.5, 20), P(0, 3, 0.5, 240), P(60, 40, 0.5, 246), P(61, 40, 0.5, 250)] },
};
const out = {};
for (const [name, { zoom, points }] of Object.entries(strokes)) {
  const f = new CurveFeeder({ zoom }); const drawn = [];
  for (const p of points) drawn.push(...f.push(p, p.time));
  drawn.push(...f.flush());
  out[name] = { zoom, points, drawn: drawn.map(q => ({ x: q.x, y: q.y, pressure: q.pressure, time: q.time, azimuth: q.azimuth, altitude: q.altitude, synthetic: !!q.synthetic })) };
}
const dir = join(here, '../../tests/Pen.Strokes.Tests/Fixtures');
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, 'web-curve.json'), JSON.stringify(out, null, 1) + '\n');
console.log('wrote', Object.keys(out).join(', '));
