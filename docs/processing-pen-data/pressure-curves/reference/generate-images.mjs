// Regenerates the images on the pressure curve pages from this reference:
//   node generate-images.mjs        (needs Playwright with Chromium)
// Each image is the reference page in a known state, cropped.
import { createRequire } from 'module';
import http from 'http';
import { readFile, mkdir } from 'fs/promises';
import { extname, join, normalize } from 'path';
import { fileURLToPath } from 'url';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../../..', import.meta.url));
const out = fileURLToPath(new URL('../images/', import.meta.url));
await mkdir(out, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' };
const server = http.createServer(async (req, res) => {
  const path = normalize(join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname)));
  try { res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(await readFile(path)); }
  catch { res.writeHead(404).end(); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1200, height: 800 }, deviceScaleFactor: 2 })).newPage();
await page.goto(`http://127.0.0.1:${server.address().port}/processing-pen-data/pressure-curves/reference/index.html`);
await page.waitForFunction(() => window.app?.stroke);

const shots = [
  // name, curve, what to crop
  ['before-after-full-at-76', { type: 'endpoints', low: 0, high: 0.76, bend: 0 }, '.preview'],
  ['before-after-dead-zone-20', { type: 'endpoints', low: 0.2, high: 1, bend: 0 }, '.preview'],
  ['before-after-soft', { type: 'endpoints', low: 0, high: 1, bend: 0.6 }, '.preview'],
  ['editor-endpoints', { type: 'endpoints', low: 0.1, high: 0.8, bend: 0.3 }, '#editorBox'],
  ['editor-range', { type: 'range', inLow: 0.15, inHigh: 0.85, outLow: 0.2, outHigh: 0.9, bend: 0, below: 'cut', soften: 0.15 }, '#editorBox'],
  ['editor-sigmoid', { type: 'sigmoid', inLow: 0.05, inHigh: 0.95, outLow: 0, outHigh: 1, steepness: 8 }, '#editorBox'],
  ['editor-points', { type: 'points', points: [{ x: 0.1, y: 0 }, { x: 0.35, y: 0.55 }, { x: 0.6, y: 0.7 }, { x: 0.9, y: 1 }], smooth: true }, '#editorBox'],
  ['editor-bezier', { type: 'bezier', anchors: [
    { x: 0, y: 0, inX: 0, inY: 0, outX: 0.1, outY: 0.45 },
    { x: 0.55, y: 0.75, inX: 0.4, inY: 0.7, outX: 0.7, outY: 0.8 },
    { x: 1, y: 1, inX: 0.85, inY: 1, outX: 1, outY: 1 }] }, '#editorBox'],
];
for (const [name, curve, selector] of shots) {
  await page.evaluate(c => { document.getElementById('type').value = c.type; app.editor.setCurve(c); app.curve = app.editor.curve; app.refresh(); }, curve);
  await page.locator(selector).screenshot({ path: join(out, `${name}.png`) });
  console.log('wrote', name);
}
await browser.close();
server.close();
