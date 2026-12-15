// Draws with trusted pen input (Chrome DevTools Protocol) through a zoomed, rotated,
// flipped view, and checks where the ink lands in the document. Script-made DOM events
// (the self-test) skip pointer capture and coalesced events; these do not.
//   node run-pen-cdp.mjs [scales]     (needs Playwright with Chromium)
// See "Testing with real input" in the guide.
import { createRequire } from 'module';
import http from 'http';
import { readFile } from 'fs/promises';
import { extname, join, normalize } from 'path';
import { fileURLToPath } from 'url';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('..', import.meta.url));
const server = http.createServer(async (req, res) => {
  const path = normalize(join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname)));
  if (!path.startsWith(root)) { res.writeHead(403).end(); return; }
  try { res.writeHead(200, { 'content-type': extname(path) === '.html' ? 'text/html' : 'text/javascript' }).end(await readFile(path)); }
  catch { res.writeHead(404).end(); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/reference-painter/index.html?doc=1200x900`;

let failures = 0;
for (const dpr of (process.argv[2] ?? '1,2.25').split(',').map(Number)) {
  const browser = await chromium.launch({ args: [`--force-device-scale-factor=${dpr}`] });
  const page = await (await browser.newContext({ viewport: { width: 1000, height: 700 }, deviceScaleFactor: dpr })).newPage();
  await page.goto(url);
  await page.evaluate(() => window.app.ready);
  const cdp = await page.context().newCDPSession(page);
  const pen = (type, x, y, o = {}) => cdp.send('Input.dispatchMouseEvent', { type, x, y, pointerType: 'pen', ...o });

  // Set a view, then work out where document points are in CSS pixels.
  const toClient = pts => page.evaluate(pts => {
    const app = window.app;
    Object.assign(app.view, { zoom: 2.5, angle: 0.6, flipped: true, panX: 0, panY: 0 });
    const c = app.view.docToScreen(500, 400);
    app.view.panBy(app.viewCanvas.width / 2 - c.x, app.viewCanvas.height / 2 - c.y);
    app.viewDirty = true;
    app.setBrush({ size: 6, taper: 0, smoothing: { mode: 'none', amount: 0 }, pressureSmoothing: { mode: 'none', amount: 0 } });
    return pts.map(([x, y]) => { const s = app.view.docToScreen(x, y); return app.display.docToClient(s.x, s.y); });
  }, pts);

  const docPts = Array.from({ length: 21 }, (_, i) => [470 + i * 3, 400]);
  const client = await toClient(docPts);
  await pen('mouseMoved', client[0].x, client[0].y, { buttons: 0, force: 0 });
  await pen('mousePressed', client[0].x, client[0].y, { button: 'left', buttons: 1, clickCount: 1, force: 0.7 });
  for (const c of client.slice(1)) await pen('mouseMoved', c.x, c.y, { button: 'left', buttons: 1, force: 0.7 });
  // Leave the canvas mid-stroke: pointer capture must keep the stroke going.
  await pen('mouseMoved', 5, 5, { button: 'left', buttons: 1, force: 0.7 });
  await pen('mouseReleased', 5, 5, { button: 'left', buttons: 0, clickCount: 1, force: 0 });
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));

  const res = await page.evaluate(() => {
    const d = window.app.doc, L = d.layers[0];
    const a = (x, y) => L.px[(y * d.width + x) * 4 + 3];
    return { on: [470, 500, 530].map(x => a(x, 400)), off: a(500, 412), undo: d.undoStack.length };
  });
  const pass = res.on.every(v => v > 200) && res.off === 0 && res.undo === 1;
  if (!pass) failures++;
  console.log(`${pass ? 'PASS' : 'FAIL'}  dpr ${dpr}: trusted pen stroke through a 250%, 34°, flipped view lands on the document line ` +
              `(alpha on the line ${res.on}, 12 px off ${res.off}, ${res.undo} undo step)`);
  await browser.close();
}
server.close();
process.exit(failures ? 1 : 0);
