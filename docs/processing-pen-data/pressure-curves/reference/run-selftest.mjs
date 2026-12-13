// Runs the pressure curve reference's self-test headless at several display scales.
//   node run-selftest.mjs [scales]      e.g. node run-selftest.mjs 1,2.25
// Needs Playwright with Chromium.
import { createRequire } from 'module';
import http from 'http';
import { readFile } from 'fs/promises';
import { extname, join, normalize } from 'path';
import { fileURLToPath } from 'url';

const { chromium } = createRequire(import.meta.url)('playwright');
// Serve the docs folder: the page imports the pen web app guide's input modules.
const root = fileURLToPath(new URL('../../..', import.meta.url));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.mjs': 'text/javascript' };
const server = http.createServer(async (req, res) => {
  const path = normalize(join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname)));
  if (!path.startsWith(root)) { res.writeHead(403).end(); return; }
  try { res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(await readFile(path)); }
  catch { res.writeHead(404).end(); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/processing-pen-data/pressure-curves/reference/index.html?selftest`;

let failures = 0;
for (const dpr of (process.argv[2] ?? '1,1.25,1.5,2,2.25,3').split(',').map(Number)) {
  const browser = await chromium.launch({ args: [`--force-device-scale-factor=${dpr}`] });
  const page = await (await browser.newContext({ viewport: { width: 1200, height: 800 }, deviceScaleFactor: dpr })).newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(url);
  await page.waitForFunction(() => window.__selftest, null, { timeout: 60000 });
  const results = await page.evaluate(() => window.__selftest);
  for (const e of errors) results.push({ id: 'ERR', name: 'page error', pass: false, detail: e });
  const failed = results.filter(r => !r.pass);
  failures += failed.length;
  console.log(`\n=== devicePixelRatio ${dpr}: ${results.length - failed.length}/${results.length} passed`);
  for (const r of results) console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.id.padEnd(4)} ${r.name}  ${r.detail}`);
  await browser.close();
}
server.close();
process.exit(failures ? 1 : 0);
