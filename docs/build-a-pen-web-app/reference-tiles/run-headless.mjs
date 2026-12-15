// Runs the tile-size page in headless Chromium and prints its Markdown.
//   node run-headless.mjs [--quick]
// Headless Chromium has no GPU of its own: the flags give WebGPU SwiftShader, a GPU emulated on
// the CPU. The counts hold everywhere; the timings are this container's CPU only.
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.csv': 'text/csv' };
const server = createServer(async (req, res) => {
  try {
    const p = normalize(join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname)));
    if (!p.startsWith(root)) throw new Error('outside');
    res.writeHead(200, { 'content-type': types[extname(p)] || 'application/octet-stream' });
    res.end(await readFile(p));
  } catch { res.writeHead(404); res.end(); }
}).listen(0);
const browser = await chromium.launch({ args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-webgpu-adapter=swiftshader'] });
const page = await browser.newPage();
page.on('pageerror', e => console.log('PAGE ERROR', e.message));
await page.goto(`http://localhost:${server.address().port}/reference-tiles/index.html?auto${process.argv.includes('--quick') ? '&quick' : ''}`);
await page.waitForFunction(() => window.__report, null, { timeout: 10 * 60 * 1000, polling: 500 });
const r = await page.evaluate(() => window.__report);
console.log(r.error ? 'FAILED: ' + r.error : r.text);
await browser.close(); server.close();
process.exit(r.error ? 1 : 0);
