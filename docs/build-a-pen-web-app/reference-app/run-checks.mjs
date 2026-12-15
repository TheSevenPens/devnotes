// The reference app's own checks, in headless Chromium, with a mouse as the pen:
// what the app adds behind the shell, end to end. The shell's checks C1 to C15 run with
//   node ../reference-shell/conformance.mjs --page /build-a-pen-web-app/reference-app/
//   node run-checks.mjs [--shots DIR]
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const docs = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.csv': 'text/csv' };
const server = http.createServer((q, r) => {
  let p = path.join(docs, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (p.endsWith(path.sep)) p += 'index.html';
  fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'content-type': TYPES[path.extname(p)] ?? 'application/octet-stream' }); r.end(d); } });
});
await new Promise(ok => server.listen(0, ok));
const shots = (() => { const i = process.argv.indexOf('--shots'); return i < 0 ? null : process.argv[i + 1]; })();
const browser = await chromium.launch();
let failed = 0;
const check = (id, ok, what, got = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${id}  ${what}${got ? '  ' + got : ''}`); if (!ok) failed++; };

async function open(stage = '2B', theme = 'dark') {
  const page = await browser.newPage({ viewport: { width: 1240, height: 800 } });
  page.on('pageerror', e => console.log('PAGE ERROR', e.message));
  await page.goto(`http://localhost:${server.address().port}/build-a-pen-web-app/reference-app/?stage=${stage}&theme=${theme}&doc=1200x900`);
  await page.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 20000 });
  await page.waitForTimeout(200);
  return page;
}
const box = page => page.$eval('.canvas-host', e => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
async function stroke(page, dx0, dy0, dx1, dy1) {
  const b = await box(page), cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  await page.mouse.move(cx + dx0, cy + dy0); await page.mouse.down();
  for (let i = 1; i <= 12; i++) await page.mouse.move(cx + dx0 + (dx1 - dx0) * i / 12, cy + dy0 + (dy1 - dy0) * i / 12);
  await page.mouse.up(); await page.waitForTimeout(80);
}
const E = page => ({
  layers: () => page.evaluate(() => app.engine.doc.layers.map(L => L.name)),
  undo: () => page.evaluate(() => app.engine.doc.undoStack.length),
  alphaSum: (i = null) => page.evaluate(i => { const d = app.engine.doc, L = d.layers[i ?? d.active]; let s = 0; for (let j = 3; j < L.px.length; j += 4) s += L.px[j]; return s; }, i),
  run: id => page.evaluate(id => { shell.run(id); shell.renderNow(); }, id),
});

{ // Painting, undo, the thumbnail
  const page = await open(), e = E(page);
  await stroke(page, -150, 0, 150, 40);
  check('R1', (await e.undo()) === 1 && (await e.alphaSum()) > 0, 'a stroke paints the current layer and is one undo step', `undo ${await e.undo()}`);
  const thumb = await page.$eval('.layer-row.current canvas, .layer-row[aria-current] canvas, .layer-row canvas', c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let s = 0; for (let j = 3; j < d.length; j += 4) s += d[j]; return s; }).catch(() => -1);
  check('R2', thumb !== 0, 'the layer\'s thumbnail shows the stroke', `alpha sum ${thumb}`);
  await e.run('edit.undo');
  check('R3', (await e.alphaSum()) === 0, 'undo removes it exactly');
  if (shots) { fs.mkdirSync(shots, { recursive: true }); await stroke(page, -200, -60, 200, 80); await page.screenshot({ path: path.join(shots, 'reference-2B-dark.png') }); }
  await page.close();
}
{ // Hidden and locked layers refuse paint, and say why
  const page = await open(), e = E(page);
  await e.run('layer.toggleVisible');
  const before = await e.undo();
  await stroke(page, -50, 0, 50, 0);
  const notice = await page.$eval('.notice', n => n.textContent).catch(() => '');
  check('R4', (await e.undo()) === before && /hidden/.test(notice), 'a hidden layer refuses paint and says so', notice);
  await e.run('edit.undo'); await e.run('layer.toggleLock');
  await stroke(page, -50, 0, 50, 0);
  const n2 = await page.$eval('.notice', n => n.textContent).catch(() => '');
  check('R5', (await e.alphaSum()) === 0 && /locked/.test(n2), 'a locked layer refuses paint and says so', n2);
  await page.close();
}
{ // Alpha lock keeps the alpha and changes the color
  const page = await open(), e = E(page);
  await page.evaluate(() => app.setValue('brush.size', 40, 'end'));
  await stroke(page, -100, 0, 100, 0);
  const a0 = await e.alphaSum();
  await e.run('layer.alphaLock');
  await page.evaluate(() => app.setValue('color.fg', '#ff0000', 'end'));
  await stroke(page, 0, -150, 0, 150);   // crosses the first stroke and goes beyond it
  const red = await page.evaluate(() => { const d = app.engine.doc, L = d.layers[d.active], W = d.width, H = d.height, j = (Math.floor(H / 2) * W + Math.floor(W / 2)) * 4; return [L.px[j], L.px[j + 3]]; });
  check('R6', (await e.alphaSum()) === a0 && red[0] > 200, 'with alpha lock, paint recolors where there is paint and adds none elsewhere', `alpha ${a0} -> ${await e.alphaSum()}, red ${red[0]} at alpha ${red[1]}`);
  await page.close();
}
{ // Duplicate, move, rename, with undo
  const page = await open(), e = E(page);
  await stroke(page, -80, 0, 80, 0);
  await e.run('layer.duplicate');
  const names = await e.layers();
  const same = await page.evaluate(() => { const d = app.engine.doc, a = d.layers[d.active].px, b = d.layers[d.active - 1].px; return a.every((v, i) => v === b[i]); });
  check('R7', names.length === 2 && names[1] === 'Layer 1 copy' && same, 'Duplicate makes a copy just above, pixel for pixel', names.join(', '));
  await page.evaluate(() => { const s = app.snapshot(); app.setValue('layer.move', { id: s.layers[0].id, target: s.layers[1].id, above: false }, 'end'); });
  check('R8', (await e.layers()).join() === 'Layer 1 copy,Layer 1', 'Move puts the copy below', (await e.layers()).join(', '));
  await e.run('edit.undo'); await e.run('edit.undo');
  check('R9', (await e.layers()).join() === 'Layer 1', 'two undos take back the move and the copy', (await e.layers()).join(', '));
  await page.evaluate(() => { const s = app.snapshot(); app.setValue('layer.name', { id: s.layers[0].id, name: 'Ink' }, 'end'); });
  check('R10', (await e.layers()).join() === 'Ink' && (await e.undo()) === 2, 'renaming is one undo step', (await e.layers()).join());
  await page.close();
}
{ // The eraser key: tap to switch and stay, hold (or draw while held) for the moment only
  const page = await open(), e = E(page), brush = () => page.evaluate(() => app.engine.brushName);
  await page.keyboard.press('e'); const a = await brush();
  await page.keyboard.press('e'); const b = await brush();
  await page.keyboard.down('e'); await stroke(page, -30, 0, 30, 0); const c = await brush(); await page.keyboard.up('e'); await page.waitForTimeout(30); const d = await brush();
  check('R11', a === 'eraser' && b === 'round' && c === 'eraser' && d === 'round', 'E tapped switches and stays; tapped again goes back; held while drawing goes back after', [a, b, c, d].join(' → '));
  await page.close();
}
{ // The transparent export keeps a half-transparent layer half transparent
  const page = await open(), e = E(page);
  await page.evaluate(() => app.setValue('brush.size', 60, 'end'));
  await stroke(page, -100, 0, 100, 0);
  await page.evaluate(() => { app.setValue('layer.opacity', 0.5, 'begin'); app.setValue('layer.opacity', 0.5, 'end'); });
  const px = await page.evaluate(async () => {
    const d = app.engine.doc, bmp = await createImageBitmap(await (await import('./src/app.js')).then ? null : null).catch(() => null);
    return null;
  }).catch(() => null);
  const alpha = await page.evaluate(async () => {
    let blob = null; const orig = URL.createObjectURL; URL.createObjectURL = b => { blob = b; return orig.call(URL, b); };
    shell.run('file.exportTransparent'); await new Promise(r => setTimeout(r, 1500)); URL.createObjectURL = orig;
    if (!blob) return -1;
    const bmp = await createImageBitmap(blob), c = new OffscreenCanvas(bmp.width, bmp.height), x = c.getContext('2d'); x.drawImage(bmp, 0, 0);
    return x.getImageData(Math.floor(bmp.width / 2), Math.floor(bmp.height / 2), 1, 1).data[3];
  });
  check('R12', Math.abs(alpha - 128) <= 2, 'the transparent export of a stroke on a 50% layer is half transparent', `alpha ${alpha}`);
  await page.close();
}
{ // The paper: hidden shows the checkerboard; double-clicking its swatch changes its color
  const page = await open();
  await page.click('.layer-row.paper .tog'); await page.waitForTimeout(50);
  const hidden = await page.evaluate(() => { const d = app.engine.doc, o = { data: new Uint8ClampedArray(40), width: 10 }; d.compose({ x0: 0, y0: 0, x1: 10, y1: 1 }, o); return { visible: d.paperVisible, px: [o.data[0], o.data[32]] }; });
  await page.click('.layer-row.paper .tog'); await page.waitForTimeout(50);
  await page.dblclick('.layer-row.paper .swatch'); await page.waitForTimeout(50);
  const opened = await page.$('.paper-flyout') !== null;
  if (opened) { await page.fill('.paper-flyout input[aria-label=Hex]', '#ff00ff'); await page.press('.paper-flyout input[aria-label=Hex]', 'Enter'); await page.waitForTimeout(50); }
  const paper = await page.evaluate(() => app.engine.doc.paper.join());
  check('R14', !hidden.visible && hidden.px.join() === '255,204' && opened && paper === '255,0,255', 'the paper hides to a checkerboard, and double-clicking its swatch changes its color',
    `hidden: checkerboard ${hidden.px.join(' / ')}; flyout ${opened ? 'opened' : 'did not open'}; paper ${paper}`);
  await page.close();
}
{ // Anti-aliasing None, chosen in the brush panel, paints whole pixels only
  const page = await open();
  await page.selectOption('.dock.left .row select[aria-label="Anti-alias"]', 'none');
  await page.evaluate(() => app.setValue('brush.size', 9, 'end'));
  await stroke(page, -60, -20, 60, 25);
  const counts = await page.evaluate(() => { const d = app.engine.doc, L = d.layers[d.active].px; let full = 0, part = 0; for (let i = 3; i < L.length; i += 4) { if (L[i] === 255) full++; else if (L[i] > 0) part++; } return { full, part }; });
  check('R15', counts.full > 0 && counts.part === 0, 'anti-aliasing None, chosen in the brush panel, paints only whole pixels', `${counts.full} whole, ${counts.part} partly covered`);
  await page.close();
}
{ // Smoothing belongs to each brush: its rows in the brush panel follow the brush
  const page = await open('2A', 'light');
  const rows = async () => page.evaluate(() => {
    const row = l => document.querySelector(`.dock.left .row select[aria-label="${l}"], .dock.left .row input[type=number][aria-label="${l} value"]`)?.value;
    return [row('Smoothing'), row('Amount'), row('P. smooth'), row('P. amount')].join(' ');
  });
  const choices = await page.$$eval('.dock.left .row select[aria-label="Smoothing"] option', o => o.map(e => e.textContent).join(', '));
  await page.selectOption('.dock.left .row select[aria-label="Smoothing"]', 'string');
  await page.fill('.dock.left .row input[aria-label="Amount value"]', '40'); await page.press('.dock.left .row input[aria-label="Amount value"]', 'Enter');
  await page.waitForTimeout(50);
  const round = await rows();
  await page.evaluate(() => { app.setValue('brush.current', 'pencil', 'end'); shell.renderNow(); });
  const pencil = await rows();
  await page.evaluate(() => { app.setValue('brush.current', 'round', 'end'); shell.renderNow(); });
  const back = await rows();
  const engine = await page.evaluate(() => JSON.stringify([app.engine.brushSettings.round.smoothing, app.engine.brushSettings.pencil.smoothing]));
  check('R16', choices === 'None, Basic, Pulled string' && round === 'string 40 basic 30' && pencil === 'basic 15 basic 30' && back === round,
    'smoothing is per brush: None, Basic or Pulled string with an Amount, and pressure smoothing, in the brush panel; switching brushes brings each brush\'s back',
    `choices ${choices}; Round ${round}; Pencil ${pencil}; Round again ${back}; engine ${engine}`);
  await page.close();
}
{ // The lag readout: live while drawing, and the stroke's average and largest kept after the lift
  const page = await open();
  const b = await box(page), cx = b.x + b.w / 2, cy = b.y + b.h / 2, status = () => page.$eval('.statusbar .fields', e => e.textContent);
  await page.mouse.move(cx - 200, cy); await page.mouse.down();
  for (let i = 1; i <= 20; i++) { await page.mouse.move(cx - 200 + 20 * i, cy); await page.waitForTimeout(8); }
  await page.waitForTimeout(50);
  const live = await status();
  await page.mouse.up(); await page.waitForTimeout(100);
  const after = await status(), stats = await page.evaluate(() => app.engine.lag);
  check('R17', /lag \d+ px/.test(live) && /lag avg [\d.]+ px, max [\d.]+ px/.test(after) && stats.max > 0,
    'the status bar shows the lag while drawing, and keeps the stroke\'s average and largest after the pen lifts',
    `while drawing: "${live.match(/lag[^·|]*/)?.[0] ?? 'none'}"; after: "${after.match(/lag avg[^·|]*/)?.[0] ?? 'none'}"`);
  await page.close();
}
{ // Stage 2A: the same app, the 2A window
  const page = await open('2A', 'light');
  const rows = await page.$$eval('.dock.left .section-body .row', r => r.length);
  check('R13', rows >= 10, 'at 2A every brush setting is a row in the brush panel', `${rows} rows`);
  if (shots) await page.screenshot({ path: path.join(shots, 'reference-2A-light.png') });
  await page.close();
}
await browser.close(); server.close();
console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
