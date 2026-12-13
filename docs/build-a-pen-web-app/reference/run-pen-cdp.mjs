// Drives the drawing reference with trusted pen input from the Chrome DevTools Protocol,
// and checks the ink.
//   node run-pen-cdp.mjs [scales]      e.g. node run-pen-cdp.mjs 1,2
// Needs Playwright with Chromium. Runs headless, on any operating system.
//
// Script-made events (new PointerEvent) are untrusted: pointer capture throws for them and
// getCoalescedEvents returns nothing. Input.dispatchMouseEvent with pointerType "pen" goes
// through the browser's own input pipeline instead, so the page sees trusted pen events,
// pointer capture works, and pressure, tilt, twist and buttons arrive as a pen sends them.
// It does not go through the operating system or a tablet driver, and it cannot send the
// eraser (buttons 32). See ../testing-with-real-input.md.
import { createRequire } from 'module';
import http from 'http';
import { readFile } from 'fs/promises';
import { extname, join, normalize } from 'path';
import { fileURLToPath } from 'url';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('.', import.meta.url));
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
const url = `http://127.0.0.1:${server.address().port}/index.html`;

const scales = (process.argv[2] ?? '1,2').split(',').map(Number);
let failures = 0;

for (const dpr of scales) {
  const browser = await chromium.launch({ args: [`--force-device-scale-factor=${dpr}`] });
  const context = await browser.newContext({ viewport: { width: 900, height: 600 }, deviceScaleFactor: dpr });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(url);
  await page.waitForFunction(() => window.app?.layers);
  const cdp = await context.newCDPSession(page);
  const results = [];
  const check = (id, name, pass, detail = '') => results.push({ id, name, pass: !!pass, detail: String(detail) });

  // One input event, then a frame, so the app drains its queue as it would live.
  const frame = () => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  const send = async (type, x, y, o = {}) => {
    await cdp.send('Input.dispatchMouseEvent', { type, x, y, pointerType: 'pen', ...o });
    await frame();
  };
  const mouse = async (type, x, y, o = {}) => {
    await cdp.send('Input.dispatchMouseEvent', { type, x, y, pointerType: 'mouse', ...o });
    await frame();
  };
  // Ink: the largest alpha in the committed paint layer within r CSS pixels of a point.
  const ink = (x, y, r = 2) => page.evaluate(([x, y, r]) => {
    const { layers, display } = window.app;
    const c = display.clientToDoc(x, y), k = devicePixelRatio;
    let max = 0;
    for (let j = Math.floor(c.y - r * k); j <= Math.ceil(c.y + r * k); j++)
      for (let i = Math.floor(c.x - r * k); i <= Math.ceil(c.x + r * k); i++)
        if (i >= 0 && j >= 0 && i < layers.width && j < layers.height) max = Math.max(max, layers.paint.get(i, j)[3]);
    return max;
  }, [x, y, r]);
  // Ink thickness across a horizontal stroke, in CSS pixels.
  const thickness = (x, y) => page.evaluate(([x, y]) => {
    const { layers, display } = window.app;
    const c = display.clientToDoc(x, y);
    let n = 0;
    for (let j = Math.max(0, Math.round(c.y) - 60); j < Math.min(layers.height, Math.round(c.y) + 60); j++)
      if (layers.paint.get(Math.round(c.x), j)[3] > 0.5) n++;
    return n / devicePixelRatio;
  }, [x, y]);
  const clear = async () => { await page.evaluate(() => window.app.clear()); await frame(); };
  const box = await page.evaluate(() => { const r = window.app.canvas.getBoundingClientRect(); return { top: r.top, left: r.left }; });
  const Y = box.top + 150;

  // T1 Trusted input: capture works, so the pointerdown's own sample is drawn.
  await page.evaluate(() => window.app.canvas.addEventListener('pointerdown',
    e => { window.__t1 = { trusted: e.isTrusted, type: e.pointerType }; }, { once: true }));
  await clear();
  await send('mouseMoved', 100, Y);
  await send('mousePressed', 100, Y, { button: 'left', buttons: 1, clickCount: 1, force: 0.6 });
  for (let x = 120; x <= 300; x += 20) await send('mouseMoved', x, Y, { button: 'left', buttons: 1, force: 0.6 });
  await send('mouseReleased', 300, Y, { button: 'left', buttons: 0, clickCount: 1, force: 0 });
  const t1 = await page.evaluate(() => window.__t1);
  check('T1', 'trusted pen events draw a stroke from its first sample', t1?.trusted && t1.type === 'pen' && await ink(100, Y) > 0.5 && await ink(200, Y) > 0.5,
    `isTrusted ${t1?.trusted}, pointerType ${t1?.type}`);

  // T2 Pressure drives width.
  await clear();
  for (const [yy, f] of [[Y, 0.2], [Y + 100, 0.9]]) {
    await send('mouseMoved', 100, yy);
    await send('mousePressed', 100, yy, { button: 'left', buttons: 1, clickCount: 1, force: f });
    for (let x = 120; x <= 300; x += 20) await send('mouseMoved', x, yy, { button: 'left', buttons: 1, force: f });
    await send('mouseReleased', 300, yy, { button: 'left', buttons: 0, clickCount: 1 });
  }
  const thin = await thickness(200, Y), thick = await thickness(200, Y + 100);
  check('T2', 'higher pressure draws a wider stroke', thick > thin * 1.5 && thin > 0, `${thin.toFixed(1)} px at 0.2, ${thick.toFixed(1)} px at 0.9`);

  // T3 Barrel button: held while hovering draws nothing; held and touching draws.
  await clear();
  await send('mouseMoved', 100, Y);
  await send('mousePressed', 100, Y, { button: 'right', buttons: 2, clickCount: 1, force: 0 });
  for (let x = 120; x <= 300; x += 20) await send('mouseMoved', x, Y, { button: 'right', buttons: 2, force: 0 });
  const hoverInk = await ink(200, Y, 6);
  for (let x = 300; x <= 500; x += 20) await send('mouseMoved', x, Y, { button: 'right', buttons: 2, force: 0.6 });
  await send('mouseReleased', 500, Y, { button: 'right', buttons: 0, clickCount: 1 });
  check('T3', 'barrel held: no ink while hovering, ink once pressure arrives', hoverInk === 0 && await ink(400, Y) > 0.5,
    `hover ${hoverInk}, contact ${await ink(400, Y)}`);

  // T4 Capture: leave the canvas over the toolbar mid-stroke and come back.
  await clear();
  await send('mouseMoved', 200, Y);
  await send('mousePressed', 200, Y, { button: 'left', buttons: 1, clickCount: 1, force: 0.6 });
  for (const [x, y] of [[220, Y - 60], [240, box.top - 10], [260, 5], [280, box.top - 10], [300, Y - 60], [320, Y], [400, Y]])
    await send('mouseMoved', x, y, { button: 'left', buttons: 1, force: 0.6 });
  await send('mouseReleased', 400, Y, { button: 'left', buttons: 0, clickCount: 1 });
  // With capture the stroke follows the pen out to the canvas edge (from (220, Y-60) toward
  // (240, above the canvas), crossing near x 237 just inside the top). Without capture the
  // moves over the toolbar never arrive, and the app joins exit to re-entry with a straight
  // line, so there is ink after the return either way: the edge is what tells them apart.
  const edgeOut = await ink(237, box.top + 4, 3), edgeBack = await ink(283, box.top + 4, 3);
  check('T4', 'pointer capture: a stroke that leaves over the toolbar reaches the edge and continues', edgeOut > 0.5 && edgeBack > 0.5 && await ink(360, Y) > 0.5,
    `ink at the edge going out ${edgeOut.toFixed(2)}, coming back ${edgeBack.toFixed(2)}`);

  // T5 A mouse resting over the canvas does not block the pen (P1, I12), with real events.
  await clear();
  await mouse('mouseMoved', 600, Y + 100);
  await send('mouseMoved', 100, Y);
  await send('mousePressed', 100, Y, { button: 'left', buttons: 1, clickCount: 1, force: 0.6 });
  for (let x = 120; x <= 300; x += 20) await send('mouseMoved', x, Y, { button: 'left', buttons: 1, force: 0.6 });
  await send('mouseReleased', 300, Y, { button: 'left', buttons: 0, clickCount: 1 });
  check('T5', 'with the mouse resting over the canvas, the pen draws', await ink(200, Y) > 0.5, '');

  // T6 Lift with the barrel still held: no ink while lifted, a new stroke on touch (P5).
  await clear();
  await send('mouseMoved', 100, Y);
  await send('mousePressed', 100, Y, { button: 'right', buttons: 2, clickCount: 1, force: 0.6 });
  for (let x = 120; x <= 200; x += 20) await send('mouseMoved', x, Y, { button: 'right', buttons: 2, force: 0.6 });
  for (let x = 220; x <= 400; x += 20) await send('mouseMoved', x, Y + 80, { button: 'right', buttons: 2, force: 0 });
  for (let x = 420; x <= 600; x += 20) await send('mouseMoved', x, Y, { button: 'right', buttons: 2, force: 0.6 });
  await send('mouseReleased', 600, Y, { button: 'right', buttons: 0, clickCount: 1 });
  check('T6', 'barrel held: lift draws nothing, touching again starts a new stroke', await ink(150, Y) > 0.5 && await ink(500, Y) > 0.5 &&
    await ink(300, Y + 80, 6) === 0 && await ink(310, Y + 40, 6) === 0, '');

  for (const e of errors) results.push({ id: 'ERR', name: 'page error', pass: false, detail: e });
  const failed = results.filter(r => !r.pass);
  failures += failed.length;
  console.log(`\n=== devicePixelRatio ${dpr}: ${results.length - failed.length}/${results.length} passed (Chromium ${browser.version()})`);
  for (const r of results) console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.id.padEnd(4)} ${r.name}  ${r.detail}`);
  await browser.close();
}
server.close();
process.exit(failures ? 1 : 0);
