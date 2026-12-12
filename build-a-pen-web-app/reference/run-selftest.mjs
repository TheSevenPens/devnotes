// Runs the self-test headless at several display scales, and checks on screen that
// one document pixel is one device pixel.
//   node run-selftest.mjs [scales] [extra query]   e.g. node run-selftest.mjs 1,1.5 offset=0.37
// Needs Playwright with Chromium.
// Exit code 0 when every check passes at every scale.
import { createRequire } from 'module';
import http from 'http';
import { readFile } from 'fs/promises';
import { extname, join, normalize } from 'path';
import { fileURLToPath } from 'url';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('.', import.meta.url));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.csv': 'text/csv', '.mjs': 'text/javascript' };

// ES modules do not load from file://, so serve the folder.
const server = http.createServer(async (req, res) => {
  const path = normalize(join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname)));
  if (!path.startsWith(root)) { res.writeHead(403).end(); return; }
  try {
    const body = await readFile(path.endsWith('/') ? join(path, 'index.html') : path);
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(body);
  } catch { res.writeHead(404).end(); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const extra = process.argv[3] ? '&' + process.argv[3] : '';   // e.g. offset=0.37
const url = `http://127.0.0.1:${server.address().port}/index.html?selftest&wait${extra}`;

const scales = (process.argv[2] ?? '1,1.25,1.5,1.75,2,3').split(',').map(Number);
let failures = 0;
for (const dpr of scales) {
  // A real device scale, set at launch. Playwright's deviceScaleFactor emulation is not
  // used: under it, Chromium reported the device-pixel-content-box in CSS pixels.
  const browser = await chromium.launch({ args: [`--force-device-scale-factor=${dpr}`] });
  const page = await browser.newPage({ viewport: { width: 900, height: 600 }, deviceScaleFactor: dpr });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  let shot = null;
  await page.goto(url);
  // Screenshot the checkerboard while it is on screen (the self-test sets the flag).
  await page.waitForFunction(() => window.__checkerboard, null, { timeout: 60000 });
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  shot = await page.screenshot();
  await page.evaluate(() => window.__resumeSelfTest());
  await page.waitForFunction(() => window.__selftest, null, { timeout: 120000 });
  const results = await page.evaluate(() => window.__selftest);
  if (shot) results.push(await screenCheck(page, shot, dpr));
  for (const e of errors) results.push({ id: 'ERR', name: 'page error', pass: false, detail: e });
  const failed = results.filter(r => !r.pass);
  failures += failed.length;
  console.log(`\n=== devicePixelRatio ${dpr}: ${results.length - failed.length}/${results.length} passed`);
  for (const r of results) console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.id.padEnd(4)} ${r.name}  ${r.detail}`);
  await browser.close();
}
server.close();
process.exit(failures ? 1 : 0);

// On screen, every device pixel inside the canvas must differ from its right and lower
// neighbours (pure black and white alternating). Any scaling or blur breaks this.
async function screenCheck(page, png, dpr) {
  const box = await page.evaluate(() => {
    const r = document.getElementById('canvas').getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height };
  });
  const { data, width } = await page.evaluate(async b64 => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const c = new OffscreenCanvas(img.width, img.height), ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0);
    return { data: Array.from(ctx.getImageData(0, 0, img.width, img.height).data), width: img.width };
  }, png.toString('base64'));
  const x0 = Math.ceil(box.x * dpr) + 4, y0 = Math.ceil(box.y * dpr) + 4;
  const x1 = Math.floor((box.x + box.w) * dpr) - 4, y1 = Math.floor((box.y + box.h) * dpr) - 4;
  let grey = 0, same = 0, n = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const v = data[(y * width + x) * 4];
    if (v !== 0 && v !== 255) grey++;
    if (v === data[(y * width + x + 1) * 4] || v === data[((y + 1) * width + x) * 4]) same++;
    n++;
  }
  return { id: 'D4', name: 'on screen, one document pixel is one device pixel (checkerboard intact)',
           pass: grey === 0 && same === 0, detail: `${grey} grey and ${same} non-alternating of ${n} screen pixels` };
}
