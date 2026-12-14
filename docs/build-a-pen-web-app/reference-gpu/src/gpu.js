// The WebGPU side of the benchmarks. Each piece does on the GPU what a reference does on
// the CPU, with the same formulas, so the results can be compared:
//
//   Compositor   runs the compositing reference's compiled operation list (Doc.compile())
//                as one compute dispatch per operation, in 32-bit floats
//   Dabber       the compositing reference's dab(): coverage of a hard round dab, kept as
//                the maximum, into a document-sized buffer of floats
//   ViewRenderer draws a document texture into a canvas with the view's transform, as
//                the painter reference does with drawImage
//
// Layers, masks and pictures live in storage buffers, not textures: the pixels are read
// as whole numbers (exact), and every step is the reference's own arithmetic.

// ?fault=mode|clip|mask|dab puts one known mistake into the GPU code, to show the
// comparison checks fail when the GPU's arithmetic is not the reference's (run-headless.mjs --faults).
const FAULT = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('fault');

export const MODE_IDS = ['normal', 'multiply', 'darken', 'color-burn', 'screen', 'lighten', 'color-dodge', 'add',
  'overlay', 'soft-light', 'hard-light', 'difference', 'exclusion', 'hue', 'saturation', 'color', 'luminosity'];

export async function initGpu({ wantTimestamps = true } = {}) {
  if (!navigator.gpu) return { error: 'navigator.gpu is missing: this browser has no WebGPU, or the page is not a secure context' };
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) return { error: 'requestAdapter() returned null: WebGPU is present but no GPU is available to it' };
  const features = [];
  if (wantTimestamps && adapter.features.has('timestamp-query')) features.push('timestamp-query');
  const limits = {
    maxStorageBufferBindingSize: adapter.limits.maxStorageBufferBindingSize,
    maxBufferSize: adapter.limits.maxBufferSize,
  };
  const device = await adapter.requestDevice({ requiredFeatures: features, requiredLimits: limits });
  return { adapter, device, timestamps: features.includes('timestamp-query'), info: adapterInfo(adapter) };
}

export function adapterInfo(adapter) {
  const i = adapter.info || {};
  return { vendor: i.vendor || '', architecture: i.architecture || '', device: i.device || '', description: i.description || '',
    isFallbackAdapter: !!(i.isFallbackAdapter ?? adapter.isFallbackAdapter) };
}

// ---- timing on the GPU -----------------------------------------------------------------
// Timestamp queries give the GPU's own time for a pass, without the wait in the queue.
// Browsers may round them (Chrome rounds to 100 µs unless its developer features are on).
export class GpuTimer {
  constructor(device) {
    this.device = device;
    this.set = device.createQuerySet({ type: 'timestamp', count: 2 });
    this.resolve = device.createBuffer({ size: 16, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC });
    this.read = device.createBuffer({ size: 16, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  }
  begin() { return { querySet: this.set, beginningOfPassWriteIndex: 0 }; }
  end() { return { querySet: this.set, endOfPassWriteIndex: 1 }; }
  both() { return { querySet: this.set, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 }; }
  finish(enc) { enc.resolveQuerySet(this.set, 0, 2, this.resolve, 0); enc.copyBufferToBuffer(this.resolve, 0, this.read, 0, 16); }
  async ms() {
    await this.read.mapAsync(GPUMapMode.READ);
    const t = new BigUint64Array(this.read.getMappedRange().slice(0));
    this.read.unmap();
    return Number(t[1] - t[0]) / 1e6;
  }
}

// ---- compositing ---------------------------------------------------------------------------
const COMPOSITE_WGSL = /* wgsl */`
struct Params { rx0: u32, ry0: u32, rw: u32, rh: u32, docW: u32, mode: u32, flags: u32, opacity: f32 };
@group(0) @binding(0) var<storage, read_write> dst: array<vec4f>;
@group(0) @binding(1) var<storage, read> srcPic: array<vec4f>;
@group(0) @binding(2) var<storage, read> layerPx: array<u32>;
@group(0) @binding(3) var<storage, read> maskPx: array<u32>;
@group(0) @binding(4) var<storage, read_write> baseKeep: array<f32>;
@group(0) @binding(5) var<storage, read> baseIn: array<f32>;
@group(0) @binding(6) var<uniform> u: Params;

const FROM_PICTURE = 1u; const HAS_MASK = 2u; const IS_BASE = 4u; const CLIPPED = 8u;

fn lum(c: vec3f) -> f32 { return 0.3 * c.r + 0.59 * c.g + 0.11 * c.b; }
fn clipColor(c: vec3f) -> vec3f {
  let l = lum(c); let n = min(c.r, min(c.g, c.b)); let x = max(c.r, max(c.g, c.b));
  var o = c;
  if (n < 0.0) { o = l + ((o - l) * l) / (l - n); }
  if (x > 1.0) { o = l + ((o - l) * (1.0 - l)) / (x - l); }
  return o;
}
fn setLum(c: vec3f, l: f32) -> vec3f { return clipColor(c + (l - lum(c))); }
fn sat(c: vec3f) -> f32 { return max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b)); }
fn setSat(c: vec3f, s: f32) -> vec3f {
  // Sort the channel indices by value, stably, as the reference's Array.sort does.
  var v = array<f32, 3>(c.r, c.g, c.b);
  var idx = array<u32, 3>(0u, 1u, 2u);
  if (v[idx[0]] > v[idx[1]]) { let t = idx[0]; idx[0] = idx[1]; idx[1] = t; }
  if (v[idx[1]] > v[idx[2]]) { let t = idx[1]; idx[1] = idx[2]; idx[2] = t; }
  if (v[idx[0]] > v[idx[1]]) { let t = idx[0]; idx[0] = idx[1]; idx[1] = t; }
  var o = array<f32, 3>(0.0, 0.0, 0.0);
  let lo = idx[0]; let mid = idx[1]; let hi = idx[2];
  if (v[hi] > v[lo]) { o[mid] = ((v[mid] - v[lo]) * s) / (v[hi] - v[lo]); o[hi] = s; }
  o[lo] = 0.0;
  return vec3f(o[0], o[1], o[2]);
}
fn screen1(cb: f32, cs: f32) -> f32 { return cb + cs - cb * cs; }
fn hardLight1(cb: f32, cs: f32) -> f32 { if (cs <= 0.5) { return cb * 2.0 * cs; } return screen1(cb, 2.0 * cs - 1.0); }
fn softD(cb: f32) -> f32 { if (cb <= 0.25) { return ((16.0 * cb - 12.0) * cb + 4.0) * cb; } return sqrt(cb); }
fn sep(m: u32, cb: f32, cs: f32) -> f32 {
  switch m {
    case 1u: { return cb * cs; }
    case 2u: { return min(cb, cs); }
    case 3u: { if (cb >= 1.0) { return 1.0; } if (cs <= 0.0) { return 0.0; } return 1.0 - min(1.0, (1.0 - cb) / cs); }
    case 4u: { return screen1(cb, cs); }
    case 5u: { return max(cb, cs); }
    case 6u: { if (cb <= 0.0) { return 0.0; } if (cs >= 1.0) { return 1.0; } return min(1.0, cb / (1.0 - cs)); }
    case 7u: { return min(1.0, cb + cs); }
    case 8u: { return hardLight1(cs, cb); }
    case 9u: { if (cs <= 0.5) { return cb - (1.0 - 2.0 * cs) * cb * (1.0 - cb); } return cb + (2.0 * cs - 1.0) * (softD(cb) - cb); }
    case 10u: { return hardLight1(cb, cs); }
    case 11u: { return abs(cb - cs); }
    case 12u: { return cb + cs - 2.0 * cb * cs; }
    default: { return cs; }
  }
}
fn blend(m: u32, cb: vec3f, cs: vec3f) -> vec3f {
  switch m {
    case 13u: { return setLum(setSat(cs, sat(cb)), lum(cb)); }
    case 14u: { return setLum(setSat(cb, sat(cs)), lum(cb)); }
    case 15u: { return setLum(cs, lum(cb)); }
    case 16u: { return setLum(cb, lum(cs)); }
    default: { return vec3f(sep(m, cb.r, cs.r), sep(m, cb.g, cs.g), sep(m, cb.b, cs.b)); }
  }
}
fn maskAt(di: u32) -> f32 { let w = maskPx[di >> 2u]; return f32((w >> ((di & 3u) * 8u)) & 255u) / 255.0; }

@compute @workgroup_size(8, 8)
fn composite(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= u.rw || g.y >= u.rh) { return; }
  let i = g.y * u.rw + g.x;
  let di = (u.ry0 + g.y) * u.docW + u.rx0 + g.x;
  var src: vec4f;
  if ((u.flags & FROM_PICTURE) != 0u) { src = srcPic[i]; }
  else { let p = layerPx[di]; src = vec4f(f32(p & 255u), f32((p >> 8u) & 255u), f32((p >> 16u) & 255u), f32(p >> 24u)) / 255.0; }
  let sa0 = src.a;
  var m = 1.0;
  if ((u.flags & HAS_MASK) != 0u) { m = maskAt(di); }
  var sa = sa0 * (u.opacity * m);
  if ((u.flags & IS_BASE) != 0u) { baseKeep[i] = sa0 * m; }
  if ((u.flags & CLIPPED) != 0u) { sa = sa * baseIn[i]; }
  if (!(sa > 0.0)) { return; }
  let cs = src.rgb / sa0;
  let b = dst[i];
  let ba = b.a;
  var mixed = cs;
  if (u.mode != 0u && ba > 0.0) { mixed = (1.0 - ba) * cs + ba * blend(u.mode, b.rgb / ba, cs); }
  let k = 1.0 - sa;
  dst[i] = vec4f(sa * mixed + k * b.rgb, sa + k * ba);
}

// Fill a picture: the paper (opaque) for the bottom of the stack, or transparent for a
// group's own picture.
@compute @workgroup_size(64)
fn fill(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= u.rw * u.rh) { return; }
  dst[g.x] = select(vec4f(0.0), vec4f(1.0), u.flags == 1u);
}

// The picture as 8-bit RGBA, as the reference's Doc.toBytes does: Math.round(v * 255),
// clamped. WGSL's round() rounds halves to even, so use floor(v * 255 + 0.5).
@group(0) @binding(0) var<storage, read> pic: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> outPx: array<u32>;
@group(0) @binding(2) var<uniform> p: Params;
@compute @workgroup_size(8, 8)
fn toBytes(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= p.rw || g.y >= p.rh) { return; }
  let v = vec4u(clamp(floor(pic[g.y * p.rw + g.x] * 255.0 + 0.5), vec4f(0.0), vec4f(255.0)));
  outPx[(p.ry0 + g.y) * p.docW + p.rx0 + g.x] = v.r | (v.g << 8u) | (v.b << 16u) | (v.a << 24u);
}
`;

// Each entry point uses its own subset of bindings; WGSL needs each declared once per
// module, so the three entry points live in separate modules made from one source.
function moduleFor(device, entry) {
  let code = COMPOSITE_WGSL;
  if (entry === 'toBytes') code = code.slice(code.indexOf('// The picture as 8-bit')).replace(/^/, 'struct Params { rx0: u32, ry0: u32, rw: u32, rh: u32, docW: u32, mode: u32, flags: u32, opacity: f32 };\n');
  else code = code.slice(0, code.indexOf('// The picture as 8-bit'));
  return device.createShaderModule({ code });
}

export class Compositor {
  // doc: a reference-compositing Doc. Its layers and masks are uploaded once.
  constructor(device, doc, maxRegion = 1024) {
    this.device = device; this.doc = doc; this.maxRegion = maxRegion;
    const S = GPUBufferUsage.STORAGE, D = GPUBufferUsage.COPY_DST, C = GPUBufferUsage.COPY_SRC;
    const m = moduleFor(device, 'composite');
    this.pipe = device.createComputePipeline({ layout: 'auto', compute: { module: m, entryPoint: 'composite' } });
    this.fillPipe = device.createComputePipeline({ layout: 'auto', compute: { module: m, entryPoint: 'fill' } });
    this.bytesPipe = device.createComputePipeline({ layout: 'auto', compute: { module: moduleFor(device, 'toBytes'), entryPoint: 'toBytes' } });
    const n = maxRegion * maxRegion;
    this.pics = [0, 1, 2, 3].map(() => device.createBuffer({ size: n * 16, usage: S | C | D }));
    this.bases = [0, 1, 2, 3].map(() => device.createBuffer({ size: n * 4, usage: S }));
    this.dummyR = device.createBuffer({ size: 16, usage: S });
    this.dummyW = device.createBuffer({ size: 16, usage: S });
    this.dummyPic = device.createBuffer({ size: 16, usage: S });
    this.out = device.createBuffer({ size: doc.width * doc.height * 4, usage: S | C });
    this.buffers = new Map();     // node id -> { px, mask }
    this.bytes = 0;
    for (const node of doc.walk()) {
      const e = {};
      if (node.px) { e.px = this.#upload(node.px); }
      if (node.mask) { e.mask = this.#upload(node.mask); }
      this.buffers.set(node.id, e);
    }
    this.cache = new Map();
  }

  #upload(typed) {
    const b = this.device.createBuffer({ size: Math.ceil(typed.byteLength / 4) * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    this.device.queue.writeBuffer(b, 0, typed.buffer, typed.byteOffset, typed.byteLength);
    this.bytes += b.size;
    return b;
  }

  #params(r, mode, flags, opacity) {
    const b = this.device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const a = new ArrayBuffer(32), u = new Uint32Array(a), f = new Float32Array(a);
    u[0] = r.x0; u[1] = r.y0; u[2] = r.x1 - r.x0; u[3] = r.y1 - r.y0; u[4] = this.doc.width; u[5] = mode; u[6] = flags; f[7] = opacity;
    this.device.queue.writeBuffer(b, 0, a);
    return b;
  }

  // Turn the compiled operations into a list of dispatches for region r, mirroring the
  // reference's stack machine (Doc #run and #compositeSource). Cached per region.
  plan(r) {
    const key = `${r.x0},${r.y0},${r.x1},${r.y1}`;
    if (this.cache.has(key)) return this.cache.get(key);
    const dev = this.device, steps = [], w = r.x1 - r.x0, h = r.y1 - r.y0;
    if (w > this.maxRegion || h > this.maxRegion) throw new Error('region too large');
    const bg = (pipe, entries) => dev.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: entries.map((buffer, binding) => ({ binding, resource: { buffer } })) });
    const fill = (level, paper) => steps.push({ pipe: this.fillPipe, group: dev.createBindGroup({ layout: this.fillPipe.getBindGroupLayout(0), entries: [
      { binding: 0, resource: { buffer: this.pics[level] } }, { binding: 6, resource: { buffer: this.#params(r, 0, paper ? 1 : 0, 1) } }] }), x: Math.ceil((w * h) / 64), y: 1 });
    let level = 0;
    const baseValid = [false];
    fill(0, true);
    for (const o of this.doc.compile()) {
      if (o.op === 'push') { level++; baseValid[level] = false; fill(level, false); continue; }
      if (o.op === 'adjust') throw new Error('adjustment layers are not in the GPU benchmark');
      if (o.through.length) throw new Error('pass-through groups are not in the GPU benchmark');
      const node = o.node, fromPic = o.op === 'pop';
      if (fromPic) level--;
      if (o.base && !baseValid[level]) continue;      // clipped to nothing: draws nothing, base unchanged
      const buf = this.buffers.get(node.id) || {};
      const hasMask = !!(node.mask && node.maskEnabled !== false) && FAULT !== 'mask';
      const flags = (fromPic ? 1 : 0) | (hasMask ? 2 : 0) | (o.isBase ? 4 : 0) | (o.base && FAULT !== 'clip' ? 8 : 0);
      const mode = FAULT === 'mode' && node.blend === 'overlay' ? MODE_IDS.indexOf('hard-light') : MODE_IDS.indexOf(node.blend);
      const params = this.#params(r, mode, flags, node.opacity);
      steps.push({ pipe: this.pipe, x: Math.ceil(w / 8), y: Math.ceil(h / 8), group: bg(this.pipe, [
        this.pics[level],
        fromPic ? this.pics[level + 1] : this.dummyPic,
        buf.px || this.dummyR,
        hasMask ? buf.mask : this.dummyR,
        o.isBase ? this.bases[level] : this.dummyW,
        o.base ? this.bases[level] : this.dummyR,
        params,
      ]) });
      if (o.isBase) baseValid[level] = true;
      else if (!o.base) baseValid[level] = false;
    }
    steps.push({ pipe: this.bytesPipe, x: Math.ceil(w / 8), y: Math.ceil(h / 8), group: bg(this.bytesPipe, [this.pics[0], this.out, this.#params(r, 0, 0, 1)]) });
    this.cache.set(key, steps);
    return steps;
  }

  // Encode the composite of one or more regions into one compute pass.
  encode(enc, regions, timestampWrites) {
    const pass = enc.beginComputePass(timestampWrites ? { timestampWrites } : {});
    for (const r of regions) for (const s of this.plan(r)) {
      pass.setPipeline(s.pipe); pass.setBindGroup(0, s.group); pass.dispatchWorkgroups(s.x, s.y);
    }
    pass.end();
  }

  // The 8-bit result for region r, read back (for comparing with the CPU).
  async readRegion(r) {
    const W = this.doc.width, w = r.x1 - r.x0, h = r.y1 - r.y0;
    const rb = this.device.createBuffer({ size: W * h * 4, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const enc = this.device.createCommandEncoder();
    enc.copyBufferToBuffer(this.out, r.y0 * W * 4, rb, 0, W * h * 4);
    this.device.queue.submit([enc.finish()]);
    await rb.mapAsync(GPUMapMode.READ);
    const all = new Uint8Array(rb.getMappedRange());
    const out = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) out.set(all.subarray((y * W + r.x0) * 4, (y * W + r.x1) * 4), y * w * 4);
    rb.unmap(); rb.destroy();
    return out;
  }
}

// ---- dabs ----------------------------------------------------------------------------------
const DAB_WGSL = /* wgsl */`
struct Dab { cx: f32, cy: f32, r: f32, docW: u32, x0: u32, y0: u32, w: u32, h: u32 };
@group(0) @binding(0) var<storage, read_write> cover: array<f32>;
@group(0) @binding(1) var<uniform> d: Dab;
@compute @workgroup_size(8, 8)
fn dab(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= d.w || g.y >= d.h) { return; }
  let x = d.x0 + g.x; let y = d.y0 + g.y;
  let dx = f32(x) + 0.5 - d.cx; let dy = f32(y) + 0.5 - d.cy;
  let c = clamp(d.r + 0.5 - sqrt(dx * dx + dy * dy), 0.0, 1.0);
  let i = y * d.docW + x;
  if (c > cover[i]) { cover[i] = c; }
}`;

export class Dabber {
  constructor(device, w, h) {
    this.device = device; this.w = w; this.h = h;
    this.pipe = device.createComputePipeline({ layout: 'auto', compute: { module: device.createShaderModule({ code: FAULT === 'dab' ? DAB_WGSL.replace('d.r + 0.5', 'd.r') : DAB_WGSL }), entryPoint: 'dab' } });
    this.cover = device.createBuffer({ size: w * h * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST });
  }
  // Bounding box exactly as the reference's dab() loops over it.
  prepare(dabs) {
    return dabs.map(({ x: cx, y: cy, r }) => {
      const y0 = Math.max(0, Math.floor(cy - r - 1)), y1 = Math.min(this.h, Math.ceil(cy + r + 1));
      const x0 = Math.max(0, Math.floor(cx - r - 1)), x1 = Math.min(this.w, Math.ceil(cx + r + 1));
      const b = this.device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      const a = new ArrayBuffer(32), f = new Float32Array(a), u = new Uint32Array(a);
      f[0] = cx; f[1] = cy; f[2] = r; u[3] = this.w; u[4] = x0; u[5] = y0; u[6] = x1 - x0; u[7] = y1 - y0;
      this.device.queue.writeBuffer(b, 0, a);
      return { x: Math.ceil((x1 - x0) / 8), y: Math.ceil((y1 - y0) / 8),
        group: this.device.createBindGroup({ layout: this.pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: this.cover } }, { binding: 1, resource: { buffer: b } }] }) };
    });
  }
  clear(enc) { enc.clearBuffer(this.cover); }
  encode(enc, prepared, timestampWrites) {
    const pass = enc.beginComputePass(timestampWrites ? { timestampWrites } : {});
    pass.setPipeline(this.pipe);
    for (const p of prepared) { pass.setBindGroup(0, p.group); pass.dispatchWorkgroups(p.x, p.y); }
    pass.end();
  }
  async read() {
    const rb = this.device.createBuffer({ size: this.w * this.h * 4, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const enc = this.device.createCommandEncoder();
    enc.copyBufferToBuffer(this.cover, 0, rb, 0, this.w * this.h * 4);
    this.device.queue.submit([enc.finish()]);
    await rb.mapAsync(GPUMapMode.READ);
    const out = new Float32Array(rb.getMappedRange().slice(0));
    rb.unmap(); rb.destroy();
    return out;
  }
}

// ---- the view ------------------------------------------------------------------------------
const VIEW_WGSL = /* wgsl */`
struct V { a: f32, b: f32, c: f32, d: f32, e: f32, f: f32, cw: f32, ch: f32, dw: f32, dh: f32 };
@group(0) @binding(0) var<uniform> v: V;
@group(0) @binding(1) var t: texture_2d<f32>;
@group(0) @binding(2) var s: sampler;
struct Out { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) k: u32) -> Out {
  let c = vec2f(f32(k & 1u), f32(k >> 1u));              // the document's four corners
  let dp = c * vec2f(v.dw, v.dh);
  let vp = vec2f(v.a * dp.x + v.c * dp.y + v.e, v.b * dp.x + v.d * dp.y + v.f);   // view pixels
  var o: Out;
  o.pos = vec4f(vp.x / v.cw * 2.0 - 1.0, 1.0 - vp.y / v.ch * 2.0, 0.0, 1.0);
  o.uv = c;
  return o;
}
@fragment fn fs(i: Out) -> @location(0) vec4f { return textureSample(t, s, i.uv); }

// Making the smaller copies of the texture (mipmaps) for zooming out: each level is the
// one above, averaged 2 x 2 by linear filtering.
@vertex fn fullVs(@builtin(vertex_index) k: u32) -> Out {
  let c = vec2f(f32(k & 1u), f32(k >> 1u));
  var o: Out; o.pos = vec4f(c.x * 2.0 - 1.0, 1.0 - c.y * 2.0, 0.0, 1.0); o.uv = c; return o;
}
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var lin: sampler;
@fragment fn mipFs(i: Out) -> @location(0) vec4f { return textureSample(src, lin, i.uv); }
`;

export class ViewRenderer {
  constructor(device, canvas, docW, docH) {
    this.device = device; this.canvas = canvas; this.docW = docW; this.docH = docH;
    this.format = navigator.gpu.getPreferredCanvasFormat();
    this.ctx = canvas.getContext('webgpu');
    this.ctx.configure({ device, format: this.format, alphaMode: 'opaque', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
    const mod = device.createShaderModule({ code: VIEW_WGSL });
    this.levels = 1 + Math.floor(Math.log2(Math.max(docW, docH)));
    this.tex = device.createTexture({ size: [docW, docH], format: 'rgba8unorm', mipLevelCount: this.levels,
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC | GPUTextureUsage.RENDER_ATTACHMENT });
    this.pipe = device.createRenderPipeline({ layout: 'auto', vertex: { module: mod, entryPoint: 'vs' },
      fragment: { module: mod, entryPoint: 'fs', targets: [{ format: this.format }] }, primitive: { topology: 'triangle-strip' } });
    this.mipPipe = device.createRenderPipeline({ layout: 'auto', vertex: { module: mod, entryPoint: 'fullVs' },
      fragment: { module: mod, entryPoint: 'mipFs', targets: [{ format: 'rgba8unorm' }] }, primitive: { topology: 'triangle-strip' } });
    this.nearest = device.createSampler({ magFilter: 'nearest', minFilter: 'nearest', mipmapFilter: 'nearest' });
    this.smooth = device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' });
    this.mipSampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    this.ubuf = device.createBuffer({ size: 48, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.groups = new Map();
  }

  upload(px) {
    this.device.queue.writeTexture({ texture: this.tex }, px, { bytesPerRow: this.docW * 4 }, [this.docW, this.docH]);
    this.makeMips();
  }

  makeMips() {
    const enc = this.device.createCommandEncoder();
    for (let l = 1; l < this.levels; l++) {
      const g = this.device.createBindGroup({ layout: this.mipPipe.getBindGroupLayout(0), entries: [
        { binding: 0, resource: this.tex.createView({ baseMipLevel: l - 1, mipLevelCount: 1 }) },
        { binding: 1, resource: this.mipSampler }] });
      const pass = enc.beginRenderPass({ colorAttachments: [{ view: this.tex.createView({ baseMipLevel: l, mipLevelCount: 1 }), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }] });
      pass.setPipeline(this.mipPipe); pass.setBindGroup(0, g); pass.draw(4); pass.end();
    }
    this.device.queue.submit([enc.finish()]);
  }

  group(smooth) {
    if (!this.groups.has(smooth)) this.groups.set(smooth, this.device.createBindGroup({ layout: this.pipe.getBindGroupLayout(0), entries: [
      { binding: 0, resource: { buffer: this.ubuf } }, { binding: 1, resource: this.tex.createView() },
      { binding: 2, resource: smooth ? this.smooth : this.nearest }] }));
    return this.groups.get(smooth);
  }

  // What the canvas shows, as RGBA bytes: call straight after draw(), in the same task,
  // while the canvas still holds the frame.
  async readCanvas() {
    const w = this.canvas.width, h = this.canvas.height, bpr = Math.ceil((w * 4) / 256) * 256;
    const tex = this.ctx.getCurrentTexture();
    const b = this.device.createBuffer({ size: bpr * h, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const enc = this.device.createCommandEncoder();
    enc.copyTextureToBuffer({ texture: tex }, { buffer: b, bytesPerRow: bpr }, [w, h]);
    this.device.queue.submit([enc.finish()]);
    await b.mapAsync(GPUMapMode.READ);
    const src = new Uint8Array(b.getMappedRange()), out = new Uint8ClampedArray(w * h * 4), bgra = this.format === 'bgra8unorm';
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * bpr + x * 4, o = (y * w + x) * 4;
      out[o] = src[i + (bgra ? 2 : 0)]; out[o + 1] = src[i + 1]; out[o + 2] = src[i + (bgra ? 0 : 2)]; out[o + 3] = src[i + 3];
    }
    b.unmap(); b.destroy();
    return out;
  }

  // Draw the document `times` times (to load the GPU for the capacity test), the first
  // clearing to the same grey as the painter reference's background.
  draw(view, times = 1, timestampWrites = null) {
    const [a, b, c, d, e, f] = view.transform();
    this.device.queue.writeBuffer(this.ubuf, 0, new Float32Array([a, b, c, d, e, f, this.canvas.width, this.canvas.height, this.docW, this.docH]));
    const enc = this.device.createCommandEncoder();
    const target = this.ctx.getCurrentTexture().createView();
    for (let k = 0; k < times; k++) {
      const desc = { colorAttachments: [{ view: target, loadOp: k ? 'load' : 'clear', storeOp: 'store', clearValue: [0x8a / 255, 0x8a / 255, 0x90 / 255, 1] }] };
      if (timestampWrites && k === 0) desc.timestampWrites = times === 1 ? timestampWrites.both() : timestampWrites.begin();
      else if (timestampWrites && k === times - 1) desc.timestampWrites = timestampWrites.end();
      const pass = enc.beginRenderPass(desc);
      pass.setPipeline(this.pipe); pass.setBindGroup(0, this.group(view.smoothing())); pass.draw(4); pass.end();
    }
    if (timestampWrites) timestampWrites.finish(enc);
    this.device.queue.submit([enc.finish()]);
  }
}
