// What one tile costs to move on this machine, at each tile size, three ways:
// - cpu:   copying a tile's rows from the layer into a separate buffer (what an app does to fill
//          a tile bitmap before the framework uploads it, or to save a tile for undo);
// - canvas: Canvas 2D putImageData of a tile into a large canvas, then a one-pixel read to make
//          the browser finish it;
// - webgpu: writeTexture of a tile into a large texture, waited for with onSubmittedWorkDone.
// Each is fitted to cost = perCall + pixels x perMpx, so tiles.js can price a frame's copies.
// The numbers are this machine's only. In headless Chromium the GPU is SwiftShader, on the CPU.

import { SIZES } from './tiles.js';

const now = () => performance.now();
function fit(points) {   // least squares of ms per tile against millions of pixels
  const n = points.length, sx = points.reduce((a, p) => a + p.mpx, 0), sy = points.reduce((a, p) => a + p.ms, 0);
  const sxx = points.reduce((a, p) => a + p.mpx * p.mpx, 0), sxy = points.reduce((a, p) => a + p.mpx * p.ms, 0);
  const perMpx = (n * sxy - sx * sy) / (n * sxx - sx * sx), perCall = (sy - perMpx * sx) / n;
  return { perCall: Math.max(0, perCall), perMpx: Math.max(0, perMpx) };
}
const median = a => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };

/** Runs `once(i)` until about `budgetMs` has passed (at least 8 times), five rounds; the median ms per call. */
async function timeIt(once, budgetMs, settle = null) {
  const rounds = [];
  for (let r = 0; r < 5; r++) {
    let i = 0; const t0 = now();
    do { once(i++); } while (now() - t0 < budgetMs || i < 8);
    if (settle) await settle();
    rounds.push((now() - t0) / i);
  }
  return median(rounds);
}

export async function measure({ quick = false, power = null, log = () => {} } = {}) {
  const budget = quick ? 20 : 120, out = { cpu: {}, canvas: {}, webgpu: {} }, BIG = 4096;
  const layer = new Uint8ClampedArray(BIG * BIG * 4);
  for (let i = 0; i < layer.length; i++) layer[i] = (i * 2654435761) >>> 24;
  const pos = (i, T) => [((i * 7919) % Math.floor(BIG / T)) * T, ((i * 104729) % Math.floor(BIG / T)) * T];

  for (const T of SIZES) {
    const tile = new Uint8ClampedArray(T * T * 4);
    out.cpu[T] = await timeIt(i => {
      const [x, y] = pos(i, T);
      for (let r = 0; r < T; r++) tile.set(layer.subarray(((y + r) * BIG + x) * 4, ((y + r) * BIG + x + T) * 4), r * T * 4);
    }, budget);
    log(`cpu copy ${T}: ${out.cpu[T].toFixed(4)} ms`);
  }

  const canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(BIG, BIG) : null;
  const ctx = canvas?.getContext('2d');
  if (ctx) for (const T of SIZES) {
    const img = new ImageData(new Uint8ClampedArray(layer.buffer, 0, T * T * 4).slice(), T, T);
    out.canvas[T] = await timeIt(i => { const [x, y] = pos(i, T); ctx.putImageData(img, x, y); }, budget, async () => { ctx.getImageData(0, 0, 1, 1); });
    log(`canvas putImageData ${T}: ${out.canvas[T].toFixed(4)} ms`);
  }

  // Drawing a tile that is already on the GPU: Canvas 2D drawImage from a tile canvas into the
  // view. This is the cost every visible tile pays every frame, changed or not.
  const view = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(2000, 1400) : null;
  const vctx = view?.getContext('2d');
  out.draw = {};
  if (vctx) for (const T of SIZES) {
    const src = new OffscreenCanvas(T, T); src.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(layer.buffer, 0, T * T * 4).slice(), T, T), 0, 0);
    out.draw[T] = await timeIt(i => { vctx.drawImage(src, (i * 37) % (2000 - T), (i * 53) % (1400 - T)); }, budget, async () => { vctx.getImageData(0, 0, 1, 1); });
    log(`canvas drawImage ${T}: ${out.draw[T].toFixed(4)} ms`);
  }

  // power: 'low-power' asks for the integrated GPU on a machine with two, without changing any Windows setting.
  const adapter = await navigator.gpu?.requestAdapter?.(power ? { powerPreference: power } : undefined).catch(() => null);
  const device = adapter ? await adapter.requestDevice().catch(() => null) : null;
  if (device) {
    const tex = device.createTexture({ size: [BIG, BIG], format: 'rgba8unorm', usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING });
    for (const T of SIZES) {
      const data = new Uint8Array(layer.buffer, 0, T * T * 4).slice();
      out.webgpu[T] = await timeIt(i => { const [x, y] = pos(i, T); device.queue.writeTexture({ texture: tex, origin: [x, y] }, data, { bytesPerRow: T * 4 }, [T, T]); },
        budget, () => device.queue.onSubmittedWorkDone());
      log(`webgpu writeTexture ${T}: ${out.webgpu[T].toFixed(4)} ms`);
    }
    out.adapter = adapter.info ? `${adapter.info.vendor} ${adapter.info.architecture} ${adapter.info.description}`.trim() : 'unknown';
    tex.destroy(); device.destroy();
  }

  const models = {};
  for (const way of ['cpu', 'canvas', 'webgpu', 'draw']) {
    const pts = Object.entries(out[way]).map(([T, ms]) => ({ mpx: (T * T) / 1e6, ms }));
    if (pts.length < 2) continue;
    const m = fit(pts);
    models[way] = Object.fromEntries(SIZES.map(T => [T, m]));
    models[way].fit = m;
  }
  return { raw: out, models };
}
