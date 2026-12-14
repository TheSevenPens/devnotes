// PF8, the worst case: every brush at its largest size (300 px) on a 4000 x 3000 document
// at Fit, drawn fast for 4 seconds, with the pencil also leaning 65°. Also the two pen-up
// cases that only show with big brushes: a long end taper with strong smoothing, and an
// airbrush held still for 3 seconds.
//
// Samples arrive at 200 a second and are handed to the app once per frame, as the browser
// would. Each frame's work is timed, and reported per second of drawing: an app that falls
// behind gets slower second by second, and an average over the whole stroke hides that.
//   node run-stress.mjs [scales]       e.g. node run-stress.mjs 2.25   (needs Playwright)
// Pass: every one-second average stays under one frame (16.7 ms), so drawing keeps up,
// and the frame in which the pen lifts takes under 150 ms.
// (Time here is simulated, so a backlog cannot build up in this run; in a real browser,
// an app over budget falls further behind every second. Watch the per-second figures in a
// run with trusted input to see that.) The pen-up frame is reported on its own.
//
// Headless Chromium usually draws without a graphics card, and its own drawing then adds
// several milliseconds a frame that a visible Chrome does not pay. Use this run to catch
// problems early; log the numbers from a visible Chrome (performance.md).
import { createRequire } from 'module';
import http from 'http';
import { readFile } from 'fs/promises';
import { extname, join, normalize } from 'path';
import { fileURLToPath } from 'url';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('..', import.meta.url));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.csv': 'text/csv' };
const server = http.createServer(async (req, res) => {
  const path = normalize(join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname)));
  if (!path.startsWith(root)) { res.writeHead(403).end(); return; }
  try { res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(await readFile(path)); }
  catch { res.writeHead(404).end(); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));

const scales = (process.argv[2] ?? '2.25').split(',').map(Number);
let failures = 0;
for (const dpr of scales) {
  const browser = await chromium.launch({ args: [`--force-device-scale-factor=${dpr}`] });
  const page = await (await browser.newContext({ viewport: { width: 1000, height: 700 }, deviceScaleFactor: dpr })).newPage();
  page.on('pageerror', e => { console.log('page error:', e.message); failures++; });
  await page.goto(`http://127.0.0.1:${server.address().port}/reference-painter/index.html?doc=4000x3000`);
  await page.waitForFunction(() => window.app);
  const rows = await page.evaluate(() => {
    const app = window.app, doc = app.doc, HZ = 200, FPS = 60, out = [];
    // A figure 8 across most of the document: 3000 x 2000 pixels, once a second.
    const figure8 = (i, n, tiltX) => {
      const a = 2 * Math.PI * i / HZ;
      return { phase: i === 0 ? 'd' : i === n - 1 ? 'u' : 'm', x: doc.width / 2 + 1500 * Math.sin(a), y: doc.height / 2 + 1000 * Math.sin(2 * a),
               vx: 0, vy: 0, pressure: 0.8, tiltX, tiltY: 0, pointerType: 'pen', buttons: 1 };
    };
    const still = (i, n) => ({ phase: i === 0 ? 'd' : i === n - 1 ? 'u' : 'm', x: doc.width / 2, y: doc.height / 2,
                               vx: 0, vy: 0, pressure: 0.8, tiltX: 0, tiltY: 0, pointerType: 'pen', buttons: 1 });
    const run = (name, brush, settings, seconds, sample, { smoothing = 0.5, samples = true } = {}) => {
      app.selectBrush(brush);
      const saved = { ...app.settings }, savedSmooth = [app.pipeline.position.strength, app.pipeline.pressure.strength];
      app.setBrush({ size: 300, ...settings });
      app.pipeline.position.strength = smoothing; app.pipeline.pressure.strength = smoothing;
      app.fit(); app.present();
      const n = seconds * HZ, frames = [];
      let i = 0, now = performance.now();
      for (let f = 0; i < n; f++) {
        // A pen held still sends nothing between touching down and lifting.
        const due = Math.min(n, Math.round((f + 1) * HZ / FPS));
        for (; i < due; i++) if (samples || i === 0 || i === n - 1) app.queue.push(sample(i, n));
        const t0 = performance.now();
        app.frame(now += 1000 / FPS);
        frames.push({ ms: performance.now() - t0, up: i >= n });
      }
      const drawing = frames.filter(fr => !fr.up);
      const perSecond = Array.from({ length: seconds }, (_, s) => {
        const fr = drawing.slice(s * FPS, (s + 1) * FPS);
        return fr.reduce((a, b) => a + b.ms, 0) / fr.length;
      });
      const sorted = drawing.map(fr => fr.ms).sort((a, b) => a - b);
      out.push({ name, perSecond, p95: sorted[Math.floor(0.95 * sorted.length)], penUp: frames.at(-1).ms });
      doc.undo();
      app.setBrush(saved);
      [app.pipeline.position.strength, app.pipeline.pressure.strength] = savedSmooth;
    };
    run('Round, 300 px', 'round', {}, 4, (i, n) => figure8(i, n, 0));
    run('Airbrush, 300 px', 'airbrush', {}, 4, (i, n) => figure8(i, n, 0));
    run('Eraser, 300 px', 'eraser', {}, 4, (i, n) => figure8(i, n, 0));
    run('Pencil, 300 px, upright', 'pencil', {}, 4, (i, n) => figure8(i, n, 0));
    run('Pencil, 300 px, leaning 65°', 'pencil', {}, 4, (i, n) => figure8(i, n, 65));
    run('Round, 300 px, 300 px end taper, smoothing 0.95', 'round', { taper: 300, endTaper: true }, 4, (i, n) => figure8(i, n, 0), { smoothing: 0.95 });
    run('Airbrush, 300 px, held still, spraying', 'airbrush', { timed: true }, 3, still, { samples: false });
    return out;
  });
  console.log(`\n=== devicePixelRatio ${dpr}: document 4000 x 3000 at Fit, frame work in ms`);
  for (const r of rows) {
    const keepsUp = r.perSecond.every(v => v < 1000 / 60), quickUp = r.penUp < 150;
    if (!keepsUp || !quickUp) failures++;
    console.log(`${keepsUp && quickUp ? 'PASS' : 'FAIL'}  PF8  ${r.name.padEnd(48)} per second ${r.perSecond.map(v => v.toFixed(1)).join(' / ')}; p95 ${r.p95.toFixed(1)}; pen-up ${r.penUp.toFixed(1)}`
      + (keepsUp ? '' : '  (over one frame)') + (quickUp ? '' : '  (pen-up over 150 ms)'));
  }
  await browser.close();
}
server.close();
process.exit(failures ? 1 : 0);
