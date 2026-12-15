// The benchmark runner for the web shell: plays the fixed workloads of the shell spec's
// benchmark.json into an app behind the shell, measures them the same way every time, and
// writes one JSON result file (painting-app-ui/shell-spec/benchmark.md has the rules).
//
//   node bench.mjs                              the reference painting app, every workload, one trial
//   node bench.mjs --gate                       five trials in a row (the speed gate)
//   node bench.mjs --workloads fast,sustained   only these
//   node bench.mjs --scale 2 --out result.json  at display scale 2, written there
//   node bench.mjs --root ../my-app --page /stage-2b/ --spec ../my-app/shell/spec/
//                                               an app in its own repository
//   node bench.mjs --faults                     this runner's own test: break the reference
//                                               app on purpose, and show the right check fails
//
// Needs Playwright (npm i playwright). It serves --root itself; the replay, the in-page part
// and the recordings are served from this folder and the spec, so the app copies nothing.
// Exit code: 0 every judged trial passed, 1 one failed, 2 the benchmark could not run.
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const VERSION = '1.0.0';
const here = path.dirname(fileURLToPath(import.meta.url));
const docs = path.resolve(here, '../..');
const argv = process.argv.slice(2);
const arg = (name, def = null) => { const i = argv.indexOf('--' + name); return i < 0 ? def : argv[i + 1]; };
const flag = name => argv.includes('--' + name);

// ---- numbers ----
const quantile = (xs, q) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };
const r2 = v => v == null ? null : Math.round(v * 100) / 100;

/** Judge one workload's raw record: the definitions and limits of benchmark.md. */
export function judge(raw, spec, refreshMs) {
  const L = spec.limits, late = L.lateFrameFactor * refreshMs, reported = Array.isArray(raw.work) && raw.work.length > 0;
  // Each work entry is [when it was reported, ms]: it started ms before. A frame's work is the
  // work that started inside it (a frame's time is when it began, which a long task can pass).
  const started = reported ? raw.work.map(w => [w[0] - w[1], w[1]]) : [];
  const segs = raw.segments.map(seg => {
    // Frames inside the segment, and the interval each one closes. The first is kept.
    const f = raw.frames.filter(t => t >= seg.t0 && t <= seg.t1);
    const iv = f.slice(1).map((t, i) => ({ at: t, ms: t - f[i], work: reported ? started.filter(w => w[0] >= f[i] && w[0] < t).reduce((n, w) => n + w[1], 0) : null }));
    const lates = iv.filter(x => x.ms > late).map(x => ({ at: r2(x.at - seg.t0), ms: r2(x.ms), appWorkMs: r2(x.work), cause: x.work == null ? 'unknown: the app reports no work' : x.work > refreshMs ? 'the app' : 'below the app' }));
    const work = started.filter(w => w[0] >= seg.t0 && w[0] <= seg.t1);
    const perSecond = [];
    for (const w of work) { const k = Math.floor((w[0] - seg.t0) / 1000); (perSecond[k] ??= []).push(w[1]); }
    const secondMeans = reported ? [...perSecond].map(a => a ? r2(a.reduce((x, y) => x + y, 0) / a.length) : 0) : null;
    const strokes = seg.strokes.map((s, i) => {
      const lostFocus = raw.events.some(([t, e]) => t >= s.downAt - 1 && t <= (s.upAt ?? s.downAt) + 50 && (e === 'blur' || e === 'visibility:hidden'));
      const cancelEvent = raw.events.some(([t, e]) => e === 'pointercancel' && t >= s.downAt - 1 && t <= (s.upAt ?? s.downAt) + 50);
      const first = started.find(w => w[0] >= s.upAt) ?? null;
      const fUp = f.find(t => t >= s.upAt), fBefore = [...f].reverse().find(t => t < s.upAt);
      const penUpMs = first ? first[1] : fUp && fBefore ? fUp - fBefore : null;
      const proof = raw.revisionReported ? {
        active: !s.cancelled && !cancelEvent,
        endedOnPenUp: s.revAtUp === s.revBefore,
        revisionStep: s.revAfter - s.revBefore,
        keptFocus: !lostFocus,
      } : { active: !s.cancelled && !cancelEvent, endedOnPenUp: null, revisionStep: null, keptFocus: !lostFocus };
      const problems = [];
      if (!proof.keptFocus) problems.push('the window lost focus: not a timing result');
      if (!proof.active) problems.push('the stroke was cancelled');
      if (proof.revisionStep == null) problems.push('the app reports no revision: the commit is not proved');
      else {
        if (!proof.endedOnPenUp) problems.push('a history step was added before the pen lifted');
        if (proof.revisionStep !== 1) problems.push(`the stroke added ${proof.revisionStep} history steps, not 1`);
      }
      if (penUpMs != null && penUpMs > L.penUpMs) problems.push(`pen-up took ${r2(penUpMs)} ms (limit ${L.penUpMs})`);
      return { stroke: i, readingsSent: s.sent, penUpMs: r2(penUpMs), penUpSource: first ? 'app work' : 'frame interval', proof, problems };
    });
    const hovers = seg.hovers.map(h => ({ seconds: r2((h.end - h.start) / 1000), revisionStep: h.revAfter - h.revBefore }));
    const failures = [];
    if (!seg.warmUp) {
      if (lates.length) failures.push(`${lates.length} late frame${lates.length > 1 ? 's' : ''} (longest ${r2(Math.max(...lates.map(x => x.ms)))} ms)`);
      if (secondMeans && L.secondMeanWorkUnderOneFrame) { const bad = secondMeans.filter(m => m > refreshMs); if (bad.length) failures.push(`${bad.length} second${bad.length > 1 ? 's' : ''} with mean app work over one frame`); }
      for (const s of strokes) for (const p of s.problems) failures.push(`stroke ${s.stroke}: ${p}`);
      for (const h of hovers) if (h.revisionStep) failures.push(`hovering added ${h.revisionStep} history steps`);
    }
    const ms = iv.map(x => x.ms), wk = iv.map(x => x.work).filter(x => x != null);
    return {
      label: seg.label, warmUp: !!seg.warmUp, brush: seg.brush, size: seg.size, seconds: r2((seg.t1 - seg.t0) / 1000), frames: f.length,
      intervals: { median: r2(quantile(ms, 0.5)), p95: r2(quantile(ms, 0.95)), p99: ms.length >= 600 ? r2(quantile(ms, 0.99)) : null, max: r2(Math.max(0, ...ms)) },
      firstIntervals: seg.firstIntervals ? ms.slice(0, seg.firstIntervals).map(r2) : undefined,
      late: { count: lates.length, frames: lates },
      appWork: reported ? { reported: true, median: r2(quantile(wk, 0.5)), p95: r2(quantile(wk, 0.95)), max: r2(Math.max(0, ...wk)), secondMeans } : { reported: false },
      strokes, hovers, passed: failures.length === 0, failures,
    };
  });
  const judged = segs.filter(s => !s.warmUp);
  return { segments: segs, passed: judged.every(s => s.passed), failures: judged.flatMap(s => s.failures.map(f => `${s.label}: ${f}`)) };
}

// ---- the setup, written with every result ----
async function setupOf(page, browser, scale, refreshMs) {
  const p = await page.evaluate(async () => {
    const gl = document.createElement('canvas').getContext('webgl'), ext = gl?.getExtension('WEBGL_debug_renderer_info');
    let webgpu = null;
    try { const a = await navigator.gpu?.requestAdapter(); if (a) webgpu = { vendor: a.info?.vendor ?? '', architecture: a.info?.architecture ?? '', description: a.info?.description ?? '' }; } catch { }
    return { ua: navigator.userAgent, platform: navigator.userAgentData?.platform ?? navigator.platform, renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : null, vendor: ext ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) : null, webgpu, dpr: devicePixelRatio, w: innerWidth, h: innerHeight };
  });
  const r = p.renderer ?? '';
  return {
    os: { name: os.type(), version: os.release(), platform: p.platform },
    framework: { name: 'Chromium (Playwright)', version: browser.version(), userAgent: p.ua, headless: !flag('headed') },
    graphics: { backend: r || 'not reported', vendor: p.vendor ?? 'not reported', webgpu: p.webgpu ?? 'not available', driver: 'not reported: a web page cannot see it' },
    gpuKind: /swiftshader|llvmpipe|software/i.test(r) ? 'software (no GPU: these are not hardware results)' : 'not reported: a web page cannot tell integrated from dedicated',
    refresh: { hz: r2(1000 / refreshMs), periodMs: r2(refreshMs), source: 'measured: median of 90 idle frames' },
    displayScale: p.dpr, window: { width: p.w, height: p.h },
    power: 'not reported: a web page cannot see it',
    buildType: 'as served (no build step)',
    inputPath: 'replay into the canvas host: script-made pen PointerEvents (isTrusted false)',
    presentation: 'not seen: a web page sees when frames are requested, not when they reach the screen',
  };
}

// ---- serving ----
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.csv': 'text/csv', '.png': 'image/png', '.svg': 'image/svg+xml' };
function serve(root, mounts) {
  const server = http.createServer((q, r) => {
    let u = decodeURIComponent(new URL(q.url, 'http://x').pathname), base = root;
    for (const [m, dir] of Object.entries(mounts)) if (u.startsWith(m)) { base = dir; u = u.slice(m.length - 1); break; }
    let p = path.join(base, u); if (p.endsWith(path.sep)) p += 'index.html';
    fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'content-type': TYPES[path.extname(p)] ?? 'application/octet-stream' }); r.end(d); } });
  });
  return new Promise(ok => server.listen(0, () => ok(server)));
}

/** Run the workloads on one app; returns the result object. */
export async function bench({ root, page: pagePath, specDir, workloads, trials, scale, stage, fault = null, query = '', quiet = false }) {
  const spec = JSON.parse(fs.readFileSync(path.join(specDir, 'benchmark.json'), 'utf8'));
  const server = await serve(root, { '/__bench/src/': path.join(here, 'src'), '/__bench/spec/': specDir });
  const url = `http://localhost:${server.address().port}${pagePath}?stage=${stage}${query}`;
  const browser = await chromium.launch({ headless: !flag('headed'), args: [`--force-device-scale-factor=${scale}`] });
  const ids = workloads ?? spec.workloads.map(w => w.id);
  const result = { schema: 'pen-bench-result/1', tool: { name: 'bench.mjs (web)', version: VERSION }, benchmarkVersion: spec.version, recordingsVersion: spec.recordingsVersion,
    startedAt: new Date().toISOString(), app: { url: pagePath, stage, query: query || null }, trialsAsked: trials, setup: null, workloads: [], passed: true };
  try {
    for (const id of ids) {
      const w = spec.workloads.find(x => x.id === id);
      if (!w) throw new Error('no workload ' + id);
      const out = { id, label: w.label, recording: spec.recordings[w.recording], trials: [], passed: true };
      // A fresh page for each workload: no history or memory carried over from the last.
      const page = await browser.newPage({ viewport: { width: 1240, height: 800 } });
      page.on('pageerror', e => console.log('PAGE ERROR', e.message));
      page.on('response', r => { if (r.status() >= 400) console.log(`NOT FOUND (${r.status()}): ${new URL(r.url()).pathname}`); });
      await page.goto(url);
      await page.waitForFunction(() => ['1', 'error'].includes(document.documentElement.dataset.ready), null, { timeout: 60000 });
      if (await page.evaluate(() => document.documentElement.dataset.ready) !== '1') throw new Error('the page did not start');
      await page.evaluate(async () => {
        const spec = await (await fetch('/__bench/spec/benchmark.json')).json();
        const { createBench } = await import('/__bench/src/bench.js');
        window.__bench = createBench({ shell: window.shell, app: window.app, spec, strokesBase: '/__bench/spec/strokes/' });
      });
      const refreshMs = await page.evaluate(() => window.__bench.refresh());
      result.setup ??= await setupOf(page, browser, scale, refreshMs);
      for (let t = 1; t <= trials; t++) {
        const raw = await page.evaluate(([id, fault]) => window.__bench.run(id, { fault }), [id, t === 1 ? fault : null]);
        const j = judge(raw, spec, refreshMs);
        out.trials.push({ trial: t, revisionReported: raw.revisionReported, appWorkReported: Array.isArray(raw.work) && raw.work.length > 0,
          heap: raw.heapBefore == null ? 'not shown by this browser' : { beforeMB: r2(raw.heapBefore / 1048576), afterMB: r2(raw.heapAfter / 1048576), what: 'JS heap only' }, ...j });
        if (!j.passed) out.passed = false;
        if (!quiet) {
          const judged = j.segments.filter(s => !s.warmUp);
          const late = judged.reduce((n, s) => n + s.late.count, 0), p95 = Math.max(...judged.map(s => s.intervals.p95 ?? 0)), wk = judged.map(s => s.appWork.p95).filter(v => v != null), up = judged.flatMap(s => s.strokes.map(x => x.penUpMs)).filter(v => v != null);
          console.log(`${j.passed ? 'PASS' : 'FAIL'}  ${id.padEnd(11)} trial ${t}/${trials}  interval p95 ${r2(p95)} ms, late ${late}, app work p95 ${wk.length ? r2(Math.max(...wk)) + ' ms' : 'not reported'}, pen-up max ${up.length ? r2(Math.max(...up)) + ' ms' : '-'}`);
          for (const f of j.failures.slice(0, 6)) console.log('        ' + f);
        }
      }
      await page.close();
      result.workloads.push(out);
      if (!out.passed) result.passed = false;
    }
  } finally { await browser.close(); server.close(); }
  result.endedAt = new Date().toISOString();
  return result;
}

// ---- this runner's own test: each fault must fail the check that guards against it ----
const FAULTS = {
  commitNothing: { file: 'build-a-pen-web-app/reference-painter/src/document.js', find: "    this.#record({ kind: 'pixels', layer, before, after });", put: '', expect: /added 0 history steps/ },
  commitTwice: { file: 'build-a-pen-web-app/reference-painter/src/document.js', find: "    this.#record({ kind: 'pixels', layer, before, after });", put: "    this.#record({ kind: 'pixels', layer, before, after }); this.#record({ kind: 'pixels', layer, before, after });", expect: /added 2 history steps/ },
  stallApp: { file: 'build-a-pen-web-app/reference-app/src/app.js', find: 'engineFrame(now); shell.frameWork', put: 'engineFrame(now); if (++window.__n % 20 === 0) { const s = performance.now(); while (performance.now() - s < 40); } shell.frameWork', pre: 'window.__n = 0;', expect: /late frame[\s\S]*|over one frame/, cause: 'the app' },
  stallOutside: { file: 'build-a-pen-web-app/reference-app/src/app.js', find: '      app.engine = p;   // for the checks', put: '      app.engine = p;   // for the checks\n      setInterval(() => { const s = performance.now(); while (performance.now() - s < 40); }, 333);', expect: /late frame/, cause: 'below the app' },
  focusLoss: { replay: 'focusLoss', expect: /lost focus/ },
};
async function selfTest() {
  const specDir = path.join(docs, 'painting-app-ui/shell-spec');
  let failed = 0;
  for (const [name, f] of Object.entries(FAULTS)) {
    let root = docs;
    if (f.file) {
      root = fs.mkdtempSync(path.join(os.tmpdir(), 'bench-fault-'));
      for (const d of ['build-a-pen-web-app/reference-app', 'build-a-pen-web-app/reference-painter', 'build-a-pen-web-app/reference', 'build-a-pen-web-app/reference-shell', 'painting-app-ui']) fs.cpSync(path.join(docs, d), path.join(root, d), { recursive: true, filter: s => !s.includes('node_modules') });
      const p = path.join(root, f.file); let s = fs.readFileSync(p, 'utf8');
      if (!s.includes(f.find)) { console.log(`FAULT ${name}: the text to break was not found`); failed++; continue; }
      s = s.replace(f.find, f.put); if (f.pre) s = f.pre + '\n' + s; fs.writeFileSync(p, s);
    }
    const r = await bench({ root, page: '/build-a-pen-web-app/reference-app/', specDir, workloads: ['fast'], trials: 1, scale: 1, stage: '2B', fault: f.replay ?? null, query: '&doc=1200x900', quiet: true });
    const t = r.workloads[0].trials[0], text = t.failures.join('\n');
    const causes = t.segments.flatMap(s => s.late.frames.map(x => x.cause));
    const caught = !t.passed && f.expect.test(text) && (!f.cause || (causes.length > 0 && causes.every(c => c === f.cause)));
    console.log(`${caught ? 'caught' : 'MISSED'} ${name}: ${t.failures[0] ?? 'no failure'}${f.cause ? `  (late-frame causes: ${[...new Set(causes)].join(', ') || 'none'})` : ''}`);
    if (!caught) failed++;
    if (root !== docs) fs.rmSync(root, { recursive: true, force: true });
  }
  return failed;
}

// ---- command line ----
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    if (flag('faults')) process.exit(await selfTest() ? 1 : 0);
    const root = path.resolve(arg('root', docs));
    const specDir = path.resolve(arg('spec', path.join(docs, 'painting-app-ui/shell-spec')));
    const r = await bench({
      root, page: arg('page', '/build-a-pen-web-app/reference-app/'), specDir,
      workloads: arg('workloads')?.split(','), trials: flag('gate') ? 5 : Number(arg('trials', 1)), scale: Number(arg('scale', 1)), stage: arg('stage', '2B'),
      query: arg('query', '') ? '&' + arg('query') : '',
    });
    const out = arg('out', 'bench-result.json');
    fs.writeFileSync(out, JSON.stringify(r, null, 1));
    console.log(`\n${r.passed ? 'All judged trials passed' : 'Some trials failed'}. Result: ${out}`);
    if (/software/.test(r.setup?.gpuKind ?? '')) console.log('Note: no GPU in this browser (software rendering): these are not hardware results.');
    process.exit(r.passed ? 0 : 1);
  } catch (e) { console.error('The benchmark could not run:', e.message); process.exit(2); }
}
