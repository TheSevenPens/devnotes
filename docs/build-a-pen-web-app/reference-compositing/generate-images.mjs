// Regenerates the images on Part 3's pages from this reference:
//   node generate-images.mjs        (needs Playwright with Chromium)
import { createRequire } from 'module';
import http from 'http';
import { readFile, mkdir } from 'fs/promises';
import { extname, join, normalize } from 'path';
import { fileURLToPath } from 'url';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('.', import.meta.url));
const out = fileURLToPath(new URL('../painter-depth/images/', import.meta.url));
await mkdir(out, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' };
const server = http.createServer(async (req, res) => {
  const path = normalize(join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname)));
  if (!path.startsWith(root)) { res.writeHead(403).end(); return; }
  try { res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(await readFile(path)); }
  catch { res.writeHead(404).end(); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1000, height: 800 }, deviceScaleFactor: 2 })).newPage();
await page.goto(`http://127.0.0.1:${server.address().port}/images.html`);
await page.waitForFunction(() => window.ready);
for (const [id, name] of [['blend', 'blend-modes'], ['gamma', 'srgb-and-linear'], ['groups', 'isolated-and-pass-through'], ['clip', 'clipping']]) {
  await page.locator(`#${id}`).screenshot({ path: join(out, `${name}.png`) });
  console.log(`wrote ${name}.png`);
}
await browser.close(); server.close();
