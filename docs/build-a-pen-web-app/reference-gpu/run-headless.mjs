// Runs the benchmark page in headless Chromium and prints the results.
//   node run-headless.mjs [--full] [--w=4000 --h=3000 --cw=2000 --ch=1500] [--only=view,composite]
//   node run-headless.mjs --faults     each known fault must make its comparison check fail
// Headless Chromium has no GPU of its own: these flags give it SwiftShader,
// a GPU emulated on the CPU. That checks the WebGPU code gives the right pixels; its
// times say nothing about a real GPU.
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript' };
const server = createServer(async (req, res) => {
  try {
    const p = normalize(join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname)));
    if (!p.startsWith(root)) throw new Error('outside');
    res.writeHead(200, { 'content-type': types[extname(p)] || 'application/octet-stream' });
    res.end(await readFile(p));
  } catch { res.writeHead(404); res.end(); }
}).listen(0);
const port = server.address().port;
const args = process.argv.slice(2);
const q = new URLSearchParams({ auto: '' });
if (!args.includes('--full')) q.set('quick', '');
for (const a of args) { const m = a.match(/^--(w|h|cw|ch|only)=([\w,]+)$/); if (m) q.set(m[1], m[2]); }
if (!q.has('cw') && !args.includes('--full')) { q.set('cw', '2000'); q.set('ch', '1500'); }

// Without the Vulkan flags, presenting to a WebGPU canvas in headless Chromium 158 loses
// the device at once (reason "destroyed").
// Without the Vulkan flags, presenting to a WebGPU canvas in headless Chromium 158 loses
// the device at once (reason "destroyed").
const browser = await chromium.launch({ args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-webgpu-adapter=swiftshader'] });
async function runPage(query, quiet = false) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  if (!quiet) page.on('console', m => console.log(m.text()));
  page.on('pageerror', e => console.log('PAGE ERROR', e.message));
  await page.goto(`http://localhost:${port}/reference-gpu/index.html?${query}`);
  await page.waitForFunction(() => window.__report, null, { timeout: 30 * 60 * 1000, polling: 1000 });
  const report = await page.evaluate(() => window.__report);
  const md = await page.$eval('#out', e => e.value);
  await page.close();
  return { report, md };
}

let failed;
if (args.includes('--faults')) {
  // Each fault must make at least one of the checks that compare with the CPU fail.
  const faults = { mode: 'B2', clip: 'B2', mask: 'B2', dab: 'B3' };
  failed = [];
  for (const [fault, id] of Object.entries(faults)) {
    const fq = new URLSearchParams({ auto: '', quick: '', cw: '2000', ch: '1500', only: id === 'B2' ? 'composite' : 'dabs', fault });
    const { report } = await runPage(fq, true);
    const caught = report.checks.filter(c => c.id === id && !c.pass && c.what.includes('against the CPU'));
    console.log(`${caught.length ? 'caught' : 'MISSED'} fault ${fault}: ${caught.map(c => c.what + ' (' + c.detail + ')').join('; ') || 'no comparison failed'}`);
    if (!caught.length) failed.push(fault);
  }
  console.log(`${Object.keys(faults).length - failed.length}/${Object.keys(faults).length} faults caught`);
} else {
  const { report, md } = await runPage(q);
  console.log('\n' + md);
  failed = report.checks.filter(c => !c.pass);
  console.log(`\n${report.checks.length - failed.length}/${report.checks.length} checks pass`);
}
await browser.close(); server.close();
process.exit(failed.length ? 1 : 0);
