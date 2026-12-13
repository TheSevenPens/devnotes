// Runs the painter's self-test headless at several display scales, then checks the
// screen itself: at 100%, a 300 x 200 picture must occupy exactly 300 x 200 device
// pixels, unchanged, wherever the canvas sits.
//   node run-selftest.mjs [scales]      e.g. node run-selftest.mjs 1,2.25
// Needs Playwright with Chromium.
import { createRequire } from 'module';
import http from 'http';
import { inflateSync } from 'zlib';
import { readFile } from 'fs/promises';
import { extname, join, normalize } from 'path';
import { fileURLToPath } from 'url';

const { chromium } = createRequire(import.meta.url)('playwright');
// Serve the guide folder, so the painter can import the drawing reference's modules.
const root = fileURLToPath(new URL('..', import.meta.url));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.csv': 'text/csv', '.mjs': 'text/javascript' };
const server = http.createServer(async (req, res) => {
  const path = normalize(join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname)));
  if (!path.startsWith(root)) { res.writeHead(403).end(); return; }
  try {
    const body = await readFile(path.endsWith('/') ? join(path, 'index.html') : path);
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(body);
  } catch { res.writeHead(404).end(); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/reference-painter/index.html?selftest&doc=1200x900`;

const scales = (process.argv[2] ?? '1,1.25,1.5,2,2.25,3').split(',').map(Number);
let failures = 0;
for (const dpr of scales) {
  // A real device scale, set at launch, as in the drawing reference's runner.
  const browser = await chromium.launch({ args: [`--force-device-scale-factor=${dpr}`] });
  const context = await browser.newContext({ viewport: { width: 1000, height: 700 }, deviceScaleFactor: dpr });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(url);
  await page.waitForFunction(() => window.__selftest, null, { timeout: 180000 });
  const results = await page.evaluate(() => window.__selftest);
  results.push(await exactOnScreen(page, dpr));
  for (const e of errors) results.push({ id: 'ERR', name: 'page error', pass: false, detail: e });
  const failed = results.filter(r => !r.pass);
  failures += failed.length;
  console.log(`\n=== devicePixelRatio ${dpr}: ${results.length - failed.length}/${results.length} passed`);
  for (const r of results) console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.id.padEnd(4)} ${r.name}  ${r.detail}`);
  await browser.close();
}
server.close();
process.exit(failures ? 1 : 0);

// Puts a 300 x 200 random picture, framed by a 1-pixel magenta border, into the
// document, shows it at 100% after zooming about a fractional point, takes a
// screenshot in device pixels, finds the frame and compares every pixel inside it.
async function exactOnScreen(page, dpr) {
  const expected = await page.evaluate(() => {
    const app = window.app, d = app.doc, L = d.layers[0];
    document.getElementById('results').style.display = 'none';   // it sits over the canvas
    L.px.fill(0);
    let seed = 11; const rnd = () => (seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296;
    const want = [];
    for (let y = -1; y <= 200; y++) for (let x = -1; x <= 300; x++) {
      const edge = x < 0 || y < 0 || x >= 300 || y >= 200;
      // Inside: random colours that are never magenta.
      const c = edge ? [255, 0, 255] : [rnd() * 200 | 0, rnd() * 255 | 0, rnd() * 200 | 0];
      L.px.set([...c, 255], ((100 + y) * d.width + 100 + x) * 4);
      if (!edge) want.push(...c);
    }
    Object.assign(app.view, { zoom: 0.5, angle: 0, flipped: false });
    app.view.setAbout(app.viewCanvas.width * 0.3713, app.viewCanvas.height * 0.4271, { zoom: 1 });
    const s = app.view.docToScreen(100, 100);
    app.view.panBy(Math.round(40 - s.x), Math.round(40 - s.y));
    app.viewDirty = true; d.markAllDirty(); app.present();
    return want;
  });
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  const { data, width, height } = decodePng(await page.screenshot());
  const px = (x, y) => [data[(y * width + x) * 4], data[(y * width + x) * 4 + 1], data[(y * width + x) * 4 + 2]];
  const magenta = (x, y) => { const p = px(x, y); return p[0] === 255 && p[1] === 0 && p[2] === 255; };
  let ox = -1, oy = -1;
  search: for (let y = 0; y < height - 2; y++) for (let x = 0; x < width - 2; x++)
    if (magenta(x, y) && magenta(x + 1, y) && magenta(x, y + 1) && !magenta(x + 1, y + 1)) { ox = x + 1; oy = y + 1; break search; }
  let bad = 0;
  if (ox >= 0) {
    for (let y = 0; y < 200; y++) for (let x = 0; x < 300; x++) {
      const p = px(ox + x, oy + y), i = (y * 300 + x) * 3;
      if (p[0] !== expected[i] || p[1] !== expected[i + 1] || p[2] !== expected[i + 2]) bad++;
    }
    // The frame must close exactly 300 and 200 device pixels later.
    if (!magenta(ox + 300, oy) || !magenta(ox, oy + 200) || magenta(ox + 299, oy + 10)) bad++;
  }
  return { id: 'V9', name: 'on screen at 100%, a 300 x 200 picture covers exactly 300 x 200 device pixels, unchanged',
           pass: ox >= 0 && bad === 0, detail: ox < 0 ? 'frame not found' : `${bad} of 60000 pixels differ (found at device pixel ${ox}, ${oy})` };
}

// Minimal decoder for the 8-bit RGB or RGBA PNGs Chromium writes. Done here in Node
// rather than in the browser, to keep large screenshots out of the page under test.
function decodePng(buf) {
  let pos = 8, width = 0, height = 0, channels = 4;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos), type = buf.toString('ascii', pos + 4, pos + 8);
    const body = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      width = body.readUInt32BE(0); height = body.readUInt32BE(4);
      if (body[8] !== 8 || (body[9] !== 6 && body[9] !== 2) || body[12] !== 0)
        throw new Error('unsupported PNG format');
      channels = body[9] === 6 ? 4 : 3;
    } else if (type === 'IDAT') idat.push(body);
    else if (type === 'IEND') break;
    pos += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat)), stride = width * channels;
  const out = new Uint8Array(width * height * 4), prev = new Uint8Array(stride), cur = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)], line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? cur[i - channels] : 0, b = prev[i], c = i >= channels ? prev[i - channels] : 0;
      let v = line[i];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
                          v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      cur[i] = v;
    }
    for (let x = 0; x < width; x++) for (let k = 0; k < 4; k++)
      out[(y * width + x) * 4 + k] = k < channels ? cur[x * channels + k] : 255;
    prev.set(cur);
  }
  return { data: out, width, height };
}
