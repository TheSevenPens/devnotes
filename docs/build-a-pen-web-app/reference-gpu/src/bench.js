// The benchmarks: each one times the CPU reference and the WebGPU version of the same
// work, and, where both produce pixels, compares them.
//
//   B1 view       drawing a 4000 x 3000 document into the view, with Canvas 2D drawImage
//                 (what the painter reference does) and with WebGPU, at Fit, at Fit
//                 rotated, at 200% rotated, and at 100%
//   B2 composite  the compositing reference's 12-layer tree, over one 256 x 256 tile, a
//                 1024 x 1024 region, and (GPU only) the whole document
//   B3 dabs       one 300-pixel hard round dab, and a stroke of 200 of them
//   B4 readback   a 256 x 256 tile and a whole layer, from the GPU to JavaScript
//   B5 upload     a changed 256 x 256 tile, and a whole layer, to the GPU
//   B6 recovery   how long getting a new device and re-uploading everything takes after
//                 the GPU device is lost
//
// Times are milliseconds. "wall" is from starting the work to its result being usable
// (for the GPU: until onSubmittedWorkDone or the mapped data); "gpu" is the GPU's own
// time from timestamp queries, where the browser offers them.

import { Doc, dab as cpuDab } from '../../reference-compositing/src/composite.js';
import { View } from '../../reference-painter/src/view.js';
import { picture, compositingDoc, strokePath } from './scene.js';
import { initGpu, GpuTimer, Compositor, Dabber, ViewRenderer } from './gpu.js';

const params = new URLSearchParams(location.search);
export const QUICK = params.has('quick');
const DOC_W = +(params.get('w') || 4000), DOC_H = +(params.get('h') || 3000);
const COMP_W = +(params.get('cw') || DOC_W), COMP_H = +(params.get('ch') || DOC_H);

const now = () => performance.now();
const frame = () => new Promise(r => requestAnimationFrame(r));
const pause = () => new Promise(r => setTimeout(r, 0));

export function stats(xs) {
  const s = [...xs].sort((a, b) => a - b), q = p => s[Math.min(s.length - 1, Math.ceil(p * s.length) - 1)];
  return { n: s.length, median: q(0.5), p95: q(0.95), min: s[0], max: s.at(-1) };
}

export class Bench {
  constructor({ log, viewCanvas2d, viewCanvasGpu }) {
    this.log = log; this.c2d = viewCanvas2d; this.cgpu = viewCanvasGpu;
    this.rows = [];           // { id, what, path, stats, unit, note }
    this.checks = [];         // { id, what, pass, detail }
    this.machine = {};
  }

  row(id, what, path, xs, note = '') { const st = stats(xs); this.rows.push({ id, what, path, ...st, note }); this.log(`${id} ${what} [${path}] median ${st.median.toFixed(3)} ms, p95 ${st.p95.toFixed(3)} ms${note ? ' · ' + note : ''}`); }
  check(id, what, pass, detail) { this.checks.push({ id, what, pass: !!pass, detail }); this.log(`${pass ? 'PASS' : 'FAIL'} ${id} ${what}: ${detail}`); }

  async setup() {
    const g = await initGpu();
    this.machine = {
      userAgent: navigator.userAgent, platform: navigator.userAgentData?.platform || navigator.platform,
      devicePixelRatio: devicePixelRatio, screen: `${screen.width} x ${screen.height}`, cores: navigator.hardwareConcurrency,
      memoryGB: navigator.deviceMemory ?? null, webgpu: !g.error, gpu: g.info || null, timestampQuery: !!g.timestamps,
      gpuError: g.error || null, docSize: `${DOC_W} x ${DOC_H}`, compositingDocSize: `${COMP_W} x ${COMP_H}`, quick: QUICK,
      when: new Date().toISOString(),
    };
    this.log(`Machine: ${JSON.stringify(this.machine)}`);
    if (g.error) { this.log(g.error); return false; }
    this.gpu = g; this.device = g.device;
    this.#watch(this.device);
    this.timer = g.timestamps ? new GpuTimer(this.device) : null;
    return true;
  }

  #watch(device) {
    device.lost.then(info => { this.log(`Device lost: ${info.reason} ${info.message}`); this.lost = info; });
    device.onuncapturederror = e => this.log(`WebGPU error: ${e.error.message}`);
  }

  async #done() { await this.device.queue.onSubmittedWorkDone(); }

  // ---- B1: the view -----------------------------------------------------------------------
  async view() {
    this.log('B1: making the picture');
    const px = picture(DOC_W, DOC_H);
    // Canvas 2D: the painter reference's path. The document goes into an off-screen canvas
    // once; each frame draws it into the view with the view's transform.
    const docCanvas = document.createElement('canvas');
    docCanvas.width = DOC_W; docCanvas.height = DOC_H;
    docCanvas.getContext('2d').putImageData(new ImageData(px, DOC_W, DOC_H), 0, 0);
    this.docCanvas = docCanvas; this.px = px;
    const ctx = this.c2d.getContext('2d', { alpha: false });
    this.viewer = new ViewRenderer(this.device, this.cgpu, DOC_W, DOC_H);
    this.viewer.upload(px);
    await this.#done();

    const W = this.c2d.width, H = this.c2d.height;
    const fit = Math.min(W / DOC_W, H / DOC_H) * 0.95;
    const scenarios = [
      { name: 'Fit', zoom: fit, angle: 0 },
      { name: 'Fit, rotated 30°', zoom: fit, angle: Math.PI / 6 },
      { name: '200%, rotated 30°', zoom: 2, angle: Math.PI / 6 },
      { name: '100%', zoom: 1, angle: 0 },
    ];
    const frames = QUICK ? 12 : 90, loads = QUICK ? [1, 8] : [1, 4, 16, 64];
    const draw2d = (v, times) => {
      for (let k = 0; k < times; k++) {
        ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#8a8a90'; ctx.fillRect(0, 0, W, H);
        ctx.setTransform(...v.transform()); ctx.imageSmoothingEnabled = v.smoothing(); ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(docCanvas, 0, 0);
      }
    };
    // The refresh interval, measured with nothing drawn.
    const idle = [];
    let t = await frame();
    for (let i = 0; i < 30; i++) { const t2 = await frame(); idle.push(t2 - t); t = t2; }
    const refresh = stats(idle).median;
    this.machine.refreshMs = +refresh.toFixed(2);
    this.log(`Refresh interval ${refresh.toFixed(2)} ms; canvases ${W} x ${H} device pixels`);

    for (const sc of scenarios) {
      const v = new View();
      v.zoom = sc.zoom; v.angle = sc.angle;
      v.setAbout(W / 2, H / 2, {});                  // snaps the pan where it should
      const c = v.docToScreen(DOC_W / 2, DOC_H / 2); v.panX += W / 2 - c.x; v.panY += H / 2 - c.y; v.snap();
      for (const path of ['canvas2d', 'webgpu']) {
        for (const times of loads) {
          const js = [], gaps = [], gpu = [];
          let last = await frame();
          for (let f = 0; f < frames; f++) {
            const t0 = now();
            if (path === 'canvas2d') draw2d(v, times);
            else this.viewer.draw(v, times, this.timer);
            js.push(now() - t0);
            if (path === 'webgpu' && this.timer) gpu.push(await this.timer.ms());
            const t1 = await frame(); gaps.push(t1 - last); last = t1;
          }
          const dropped = gaps.filter(g => g > refresh * 1.5).length;
          const note = `${times} draw${times > 1 ? 's' : ''}/frame; dropped ${dropped}/${frames} frames; frame gap median ${stats(gaps).median.toFixed(1)} ms`
            + (gpu.length ? `; GPU ${stats(gpu).median.toFixed(3)} ms median` : '');
          this.row('B1', `view ${sc.name}, ${times}×`, path, js, note);
          this.rows.at(-1).dropped = dropped; this.rows.at(-1).frames = frames; this.rows.at(-1).times = times;
          if (gpu.length) this.rows.at(-1).gpuMedian = stats(gpu).median;
        }
      }
      // Do the two paths show the same picture? At 100% both copy pixels unchanged, so the
      // bytes must match. Elsewhere each resamples its own way (Canvas 2D's "high" quality
      // against mipmaps and linear filtering): report how far apart they are.
      draw2d(v, 1);
      const a = ctx.getImageData(0, 0, W, H).data;
      this.viewer.draw(v, 1, null);
      const b = await this.viewer.readCanvas();
      let sum = 0, diff = 0, max = 0;
      for (let i = 0; i < a.length; i++) if (i % 4 !== 3) { const d = Math.abs(a[i] - b[i]); sum += d; if (d) diff++; max = Math.max(max, d); }
      const n = (a.length / 4) * 3, detail = `mean difference ${(sum / n).toFixed(2)}/255, largest ${max}/255, ${((100 * diff) / n).toFixed(2)}% of values differ`;
      if (sc.name === '100%') this.check('B1', 'view at 100%: WebGPU shows exactly the pixels Canvas 2D shows', max === 0, detail);
      else this.info('B1', `view ${sc.name}: WebGPU against Canvas 2D (different resampling)`, detail);
    }
  }

  info(id, what, detail) { this.checks.push({ id, what, pass: true, info: true, detail }); this.log(`INFO ${id} ${what}: ${detail}`); }

  // ---- B2: compositing ---------------------------------------------------------------------
  async composite() {
    this.log(`B2: making the ${COMP_W} x ${COMP_H} compositing document (12 layers)`);
    await pause();
    const doc = compositingDoc(COMP_W, COMP_H);
    const comp = new Compositor(this.device, doc);
    this.machine.compositingGpuMB = Math.round(comp.bytes / 1048576);
    await this.#done();
    const regions = [
      { name: '256 × 256 tile', r: { x0: 512, y0: 512, x1: 768, y1: 768 }, cpuReps: QUICK ? 2 : 10, gpuReps: QUICK ? 3 : 30 },
      { name: '1024 × 1024', r: { x0: 0, y0: 0, x1: 1024, y1: 1024 }, cpuReps: QUICK ? 1 : 3, gpuReps: QUICK ? 3 : 20 },
    ];
    for (const { name, r, cpuReps, gpuReps } of regions) {
      const cpu = [];
      let cpuBytes;
      for (let k = 0; k < cpuReps; k++) { await pause(); const t0 = now(); cpuBytes = Doc.toBytes(doc.render(r)); cpu.push(now() - t0); }
      this.row('B2', `composite ${name}`, 'cpu (reference)', cpu);
      const { wall, gpu } = await this.#gpuReps(gpuReps, (enc, ts) => comp.encode(enc, [r], ts));
      this.row('B2', `composite ${name}`, 'webgpu', wall, gpu.length ? `GPU ${stats(gpu).median.toFixed(3)} ms median` : '');
      const gpuBytes = await comp.readRegion(r);
      this.#compareBytes('B2', `composite ${name}: GPU against the CPU reference`, cpuBytes, gpuBytes, 1);
      // The same device twice gives the same bytes.
      const again = await comp.readRegion(r);
      let same = gpuBytes.every((v, i) => v === again[i]);
      this.check('B2', `composite ${name}: two GPU runs give identical bytes`, same, same ? 'identical' : 'differ');
    }
    // The whole document on the GPU, in 1024 x 1024 regions in one submission.
    const all = [];
    for (let y = 0; y < COMP_H; y += 1024) for (let x = 0; x < COMP_W; x += 1024) all.push({ x0: x, y0: y, x1: Math.min(COMP_W, x + 1024), y1: Math.min(COMP_H, y + 1024) });
    for (const r of all) comp.plan(r);
    const { wall, gpu } = await this.#gpuReps(QUICK ? 2 : 10, (enc, ts) => comp.encode(enc, all, ts));
    this.row('B2', `composite whole ${COMP_W} × ${COMP_H}`, 'webgpu', wall, gpu.length ? `GPU ${stats(gpu).median.toFixed(3)} ms median` : '');
    const per = this.rows.find(x => x.what === 'composite 1024 × 1024' && x.path === 'cpu (reference)');
    if (per) this.log(`B2: the CPU reference would take about ${(per.median * (COMP_W * COMP_H) / (1024 * 1024) / 1000).toFixed(1)} s for the whole document (scaled from 1024 × 1024)`);
    this.comp = comp;
  }

  async #gpuReps(reps, encode) {
    const wall = [], gpu = [];
    for (let k = 0; k < reps; k++) {
      const enc = this.device.createCommandEncoder();
      const ts = this.timer ? this.timer.both() : null;
      encode(enc, ts);
      if (this.timer) this.timer.finish(enc);
      const t0 = now();
      this.device.queue.submit([enc.finish()]);
      await this.#done();
      wall.push(now() - t0);
      if (this.timer) gpu.push(await this.timer.ms());
    }
    return { wall, gpu };
  }

  #compareBytes(id, what, a, b, allowed) {
    let diff = 0, max = 0, hist = new Map();
    for (let i = 0; i < a.length; i++) {
      const d = Math.abs(a[i] - b[i]);
      if (d) { diff++; max = Math.max(max, d); hist.set(d, (hist.get(d) || 0) + 1); }
    }
    // Floats on two different machines may round a value either way at the last step:
    // allow a difference of one 8-bit step, in a tiny fraction of values. A real mistake
    // changes far more, by far more.
    const pct = (100 * diff) / a.length;
    this.check(id, what, max <= allowed && pct <= 0.01, `${diff} of ${a.length} channel values differ (${pct.toFixed(4)}%), largest difference ${max}/255`);
  }

  // ---- B3: dabs ------------------------------------------------------------------------------
  async dabs() {
    const W = DOC_W, H = DOC_H, radius = 150;
    const one = [{ x: W / 2 + 0.3, y: H / 2 + 0.7, r: radius }];
    const stroke = strokePath(W, H, 200, 30).map(p => ({ ...p, r: radius }));
    const mask = new Float32Array(W * H);
    const cpuStroke = { mask };
    const dabber = new Dabber(this.device, W, H);
    for (const [name, list, reps] of [['one 300 px dab', one, QUICK ? 3 : 30], ['a stroke of 200 dabs of 300 px, spaced 30 px', stroke, QUICK ? 2 : 10]]) {
      const cpu = [];
      for (let k = 0; k < reps; k++) {
        mask.fill(0); await pause();
        const t0 = now(); for (const d of list) cpuDab(cpuStroke, W, d.x, d.y, d.r); cpu.push(now() - t0);
      }
      this.row('B3', name, 'cpu (reference)', cpu);
      const prepared = dabber.prepare(list);
      const { wall, gpu } = await this.#gpuReps(reps, (enc, ts) => { dabber.clear(enc); dabber.encode(enc, prepared, ts); });
      this.row('B3', name, 'webgpu', wall, gpu.length ? `GPU ${stats(gpu).median.toFixed(3)} ms median` : '');
      const g = await dabber.read();
      let max = 0, steps = 0;
      for (let i = 0; i < mask.length; i++) {
        const d = Math.abs(mask[i] - g[i]); if (d > max) max = d;
        if (Math.round(mask[i] * 255) !== Math.round(g[i] * 255)) steps++;
      }
      this.check('B3', `${name}: GPU coverage against the CPU reference`, max < 1e-3,
        `largest difference ${max.toExponential(2)}; ${steps} pixels would differ by one 8-bit step`);
    }
  }

  // ---- B4 and B5: moving pixels between the CPU and the GPU -----------------------------------
  async transfers() {
    const dev = this.device, tex = this.viewer.tex, W = DOC_W, H = DOC_H;
    const tile = new Uint8ClampedArray(256 * 256 * 4).fill(200);
    const reps = QUICK ? 3 : 30;
    // Upload a changed tile; then the whole layer.
    for (const [name, data, w, h] of [['a 256 × 256 tile', tile, 256, 256], [`a whole ${W} × ${H} layer`, this.px, W, H]]) {
      const call = [], wall = [];
      for (let k = 0; k < (h > 256 ? Math.min(reps, 10) : reps); k++) {
        const t0 = now();
        dev.queue.writeTexture({ texture: tex, origin: [0, 0] }, data, { bytesPerRow: w * 4 }, [w, h]);
        call.push(now() - t0);
        await this.#done(); wall.push(now() - t0);
      }
      this.row('B5', `upload ${name}`, 'webgpu writeTexture (call)', call);
      this.row('B5', `upload ${name}`, 'webgpu writeTexture (until done)', wall);
    }
    // For comparison: the painter reference's path, putImageData into the document canvas.
    const ctx = this.docCanvas.getContext('2d'), img = new ImageData(tile, 256, 256), put = [];
    for (let k = 0; k < reps; k++) { const t0 = now(); ctx.putImageData(img, 0, 0); put.push(now() - t0); await pause(); }
    this.row('B5', 'upload a 256 × 256 tile', 'canvas2d putImageData (call)', put, 'the browser finishes the upload later; this is only the call');

    // Read back: copy to a mappable buffer, wait, map, copy out.
    for (const [name, w, h] of [['a 256 × 256 tile', 256, 256], [`a whole ${W} × ${H} layer`, W, H]]) {
      const bpr = Math.ceil((w * 4) / 256) * 256;
      const buf = dev.createBuffer({ size: bpr * h, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
      const xs = [];
      for (let k = 0; k < (h > 256 ? Math.min(reps, 10) : reps); k++) {
        const t0 = now();
        const enc = dev.createCommandEncoder();
        enc.copyTextureToBuffer({ texture: tex }, { buffer: buf, bytesPerRow: bpr }, [w, h]);
        dev.queue.submit([enc.finish()]);
        await buf.mapAsync(GPUMapMode.READ);
        const out = new Uint8Array(buf.getMappedRange()).slice();
        buf.unmap();
        xs.push(now() - t0);
        if (!out.length) throw new Error('empty readback');
      }
      buf.destroy();
      this.row('B4', `read back ${name}`, 'webgpu copy + mapAsync', xs);
    }
    const get = [];
    for (let k = 0; k < reps; k++) { const t0 = now(); ctx.getImageData(0, 0, 256, 256); get.push(now() - t0); await pause(); }
    this.row('B4', 'read back a 256 × 256 tile', 'canvas2d getImageData', get, 'from the document canvas, which Chrome may keep on the GPU');
  }

  // ---- B6: losing the device ----------------------------------------------------------------
  async recovery() {
    const t0 = now();
    this.device.destroy();
    const info = await this.device.lost;
    const g = await initGpu();
    if (g.error) { this.check('B6', 'a new device after losing one', false, g.error); return; }
    this.gpu = g; this.device = g.device; this.#watch(this.device); this.timer = g.timestamps ? new GpuTimer(this.device) : null;
    this.viewer = new ViewRenderer(this.device, this.cgpu, DOC_W, DOC_H);
    this.viewer.upload(this.px);
    await this.device.queue.onSubmittedWorkDone();
    const ms = now() - t0;
    this.row('B6', `lose the device, get a new one, re-upload the ${DOC_W} × ${DOC_H} picture`, 'webgpu', [ms], `lost reason: ${info.reason}`);
    this.check('B6', 'a new device after losing one', true, `${ms.toFixed(0)} ms; the app must keep its own copy of every layer to do this`);
  }

  async runAll(which = ['view', 'composite', 'dabs', 'transfers', 'recovery']) {
    if (!(await this.setup())) return this.report();
    for (const w of which) {
      if (w === 'transfers' && !this.viewer) await this.view();
      try { await this[w](); } catch (e) { this.log(`ERROR in ${w}: ${e.stack || e}`); this.check('ERR', w, false, String(e)); }
    }
    return this.report();
  }

  report() { return { machine: this.machine, rows: this.rows, checks: this.checks }; }

  markdown() {
    const m = this.machine, g = m.gpu || {};
    const lines = [
      `**Machine:** ${m.platform}, ${m.cores} cores${m.memoryGB ? `, ${m.memoryGB}+ GB` : ''}; display scale ${m.devicePixelRatio}, screen ${m.screen}, refresh ${m.refreshMs} ms`,
      `**GPU:** ${[g.vendor, g.architecture, g.device, g.description].filter(Boolean).join(' / ') || '(not reported)'}${g.isFallbackAdapter ? ' (fallback adapter: a software GPU)' : ''}; timestamp queries ${m.timestampQuery ? 'yes' : 'no'}`,
      `**Browser:** ${m.userAgent}`,
      `**Documents:** view ${m.docSize}, compositing ${m.compositingDocSize}${m.compositingGpuMB ? ` (${m.compositingGpuMB} MB of layers on the GPU)` : ''}; ${m.quick ? 'quick run' : 'full run'}; ${m.when}`,
      '',
      '| Id | What | Path | n | Median ms | p95 ms | Notes |',
      '| --- | --- | --- | ---: | ---: | ---: | --- |',
      ...this.rows.map(r => `| ${r.id} | ${r.what} | ${r.path} | ${r.n} | ${r.median.toFixed(3)} | ${r.p95.toFixed(3)} | ${r.note} |`),
      '',
      '| Check | What | Result | Detail |',
      '| --- | --- | --- | --- |',
      ...this.checks.map(c => `| ${c.id} | ${c.what} | ${c.info ? 'info' : c.pass ? 'pass' : '**fail**'} | ${c.detail} |`),
    ];
    return lines.join('\n');
  }
}
