// A compositing engine for a painting app's layer tree, at full document size.
//
// Storage is as in Part 2: each layer is 8-bit premultiplied RGBA (a Uint8ClampedArray),
// document-sized. Masks are 8-bit greyscale (a Uint8Array, 255 = shown). The picture is
// built in Float32 premultiplied RGBA, 0..1, one rectangle at a time.
//
// What the tree can hold:
//   layer       pixels, opacity, blend mode, visible, an optional mask, and "clip": shown
//               only where the layer below it (its clipping base) has paint
//   group       children; isolated (its children are composited on their own, then the
//               result once) or pass-through (its children go straight onto what is below)
//   adjustment  no pixels: changes the picture below it (invert, hue/saturation/lightness,
//               levels), within its isolated group
//
// How it works: the tree is compiled into a flat list of operations for a small stack
// machine, run over a rectangle. Each isolated group pushes a new, transparent picture
// and pops it onto the one below when done. Because the list is flat, the state just
// before any operation can be saved, and drawing can resume from there: that is how the
// picture below the layer being painted is cached (resume()).

import { blendColor } from './blend.js';
import { applyAdjustment } from './adjust.js';

let nextId = 1;
export function layer(name, w, h, props = {}) {
  return { id: nextId++, kind: 'layer', name, w, h, px: new Uint8ClampedArray(w * h * 4),
           opacity: 1, blend: 'normal', visible: true, clip: false, mask: null, ...props };
}
export function group(name, children = [], props = {}) {
  return { id: nextId++, kind: 'group', name, children, opacity: 1, blend: 'normal', visible: true,
           isolated: true, clip: false, mask: null, ...props };
}
export function adjustment(name, adjust, props = {}) {
  return { id: nextId++, kind: 'adjustment', name, adjust, opacity: 1, visible: true, mask: null, ...props };
}
export function addMask(node, w, h, value = 255) { node.mask = new Uint8Array(w * h).fill(value); return node.mask; }

export class Doc {
  constructor(width, height, { paper = [1, 1, 1] } = {}) {
    this.width = width; this.height = height;
    this.paper = paper;
    this.root = group('root', []);
    this.stroke = null;          // the stroke in progress, if any (see beginStroke)
    this.stats = { ops: 0, pixelOps: 0 };
  }

  *walk(node = this.root) { for (const c of node.children) { yield c; if (c.kind === 'group') yield* this.walk(c); } }
  get(id) { for (const n of this.walk()) if (n.id === id) return n; return null; }

  // ---- compiling the tree ---------------------------------------------------------------
  // Operations, in the order they run:
  //   { op: 'push' }                                start an isolated group's own picture
  //   { op: 'pop', node, through }                  composite that picture onto the one below
  //   { op: 'layer', node, through, base }          composite a layer (clipped to `base`)
  //   { op: 'adjust', node, through }               change the picture so far
  //   { op: 'base' }                                the next layer is a clipping base: remember its alpha
  // `through` lists the pass-through groups the operation is inside: their opacity and
  // mask scale it. `reads` lists every node whose pixels, mask or settings the operation
  // uses, so the first operation affected by a change can be found.
  compile() {
    const ops = [];
    const visit = (node, through) => {
      const kids = node.children;
      for (let i = 0; i < kids.length; i++) {
        const c = kids[i];
        if (!c.visible) {
          // A hidden clipping base hides the layers clipped to it, too.
          if (!c.clip) while (kids[i + 1]?.clip) i++;
          continue;
        }
        const reads = [c.id, ...through.map(t => t.id)];
        const canBase = c.kind === 'layer' || (c.kind === 'group' && c.isolated);
        const isBase = !c.clip && canBase && kids[i + 1]?.clip;
        const base = c.clip ? this.#baseOf(kids, i) : null;
        if (c.clip && !base) continue;             // nothing to clip to: not shown
        // A clipping base must be a layer or an isolated group: a pass-through group has no
        // single picture of its own whose alpha could be the base's.
        if (c.kind === 'layer') ops.push({ op: 'layer', node: c, through, base, isBase, reads: base ? [...reads, base.id] : reads });
        else if (c.kind === 'adjustment') ops.push({ op: 'adjust', node: c, through, reads });
        else if (c.isolated) {
          ops.push({ op: 'push', reads: [] });
          visit(c, []);
          ops.push({ op: 'pop', node: c, through, base, isBase, reads: base ? [...reads, base.id] : reads });
        } else {
          visit(c, [...through, c]);                // pass-through: same picture
        }
      }
    };
    visit(this.root, []);
    return ops;
  }

  // The clipping base of the clipped node at i: the nearest node below it that is not
  // clipped, if that is a visible layer or isolated group. An adjustment has no pixels and
  // a pass-through group no picture of its own, so neither can be a base: a layer marked
  // clipped above one is not shown (an app should not offer "clip" there).
  #baseOf(kids, i) {
    for (let j = i - 1; j >= 0; j--) {
      const k = kids[j];
      if (k.clip) continue;
      const canBase = k.kind === 'layer' || (k.kind === 'group' && k.isolated);
      return k.visible && canBase ? k : null;
    }
    return null;
  }

  // ---- running it -----------------------------------------------------------------------
  // A state: a stack of pictures (Float32 premultiplied RGBA over the rectangle), and,
  // for each, the alpha of its current clipping base (null if none).
  #start(r, { paper = true } = {}) {
    const n = (r.x1 - r.x0) * (r.y1 - r.y0), pic = new Float32Array(n * 4);
    if (paper) for (let i = 0; i < n; i++) { pic[i * 4] = this.paper[0]; pic[i * 4 + 1] = this.paper[1]; pic[i * 4 + 2] = this.paper[2]; pic[i * 4 + 3] = 1; }
    return { stack: [pic], base: [null] };
  }

  #run(ops, from, to, r, state) {
    for (let k = from; k < to; k++) {
      const o = ops[k];
      this.stats.ops++;
      this.stats.pixelOps += (r.x1 - r.x0) * (r.y1 - r.y0);
      if (o.op === 'push') { state.stack.push(new Float32Array(state.stack[0].length)); state.base.push(null); }
      else if (o.op === 'pop') {
        const src = state.stack.pop(); state.base.pop();
        this.#compositeSource(o, r, state, (i, x, y) => src.subarray(i * 4, i * 4 + 4));
      } else if (o.op === 'layer') {
        const tmp = new Float32Array(4);
        this.#compositeSource(o, r, state, (i, x, y) => this.#layerPixel(o.node, x, y, tmp));
      } else if (o.op === 'adjust') {
        const pic = state.stack.at(-1), w = r.x1 - r.x0;
        for (let y = r.y0; y < r.y1; y++) for (let x = r.x0; x < r.x1; x++) {
          const i = (y - r.y0) * w + (x - r.x0);
          const k2 = this.#strength(o.node, o.through, x, y);
          if (k2 > 0) applyAdjustment(o.node.adjust, pic, i * 4, k2);
        }
      }
    }
    return state;
  }

  // How strongly a node applies at a pixel: its opacity and mask, and those of every
  // pass-through group it is inside.
  #strength(node, through, x, y) {
    let k = node.opacity * this.#maskAt(node, x, y);
    for (const t of through) k *= t.opacity * this.#maskAt(t, x, y);
    return k;
  }

  #maskAt(node, x, y) {
    const i = y * this.width + x, s = this.stroke;
    let m = node.mask && node.maskEnabled !== false ? node.mask[i] / 255 : 1;   // a disabled mask is kept, not applied
    if (s && s.target === 'mask' && s.node === node) {
      // Painting on the mask: grey from the colour's lightness; the eraser hides.
      const a = s.mask[i] * s.opacity;
      if (a > 0) m = (s.erase ? 0 : s.grey) * a + m * (1 - a);
    }
    return m;
  }

  // A layer's own pixel, premultiplied 0..1, with the stroke in progress applied exactly
  // as committing it will.
  #layerPixel(node, x, y, out) {
    const j = (y * this.width + x) * 4, p = node.px, s = this.stroke;
    let r = p[j], g = p[j + 1], b = p[j + 2], a = p[j + 3];
    if (s && s.target === 'pixels' && s.node === node) {
      const c = s.mask[y * this.width + x] * s.opacity;
      if (c > 0) {
        const k = 1 - c;
        if (s.erase) { r *= k; g *= k; b *= k; a *= k; }
        else if (s.alphaLock) { r = s.color[0] * 255 * a / 255 * c + r * k; g = s.color[1] * 255 * a / 255 * c + g * k; b = s.color[2] * 255 * a / 255 * c + b * k; }
        else { r = s.color[0] * 255 * c + r * k; g = s.color[1] * 255 * c + g * k; b = s.color[2] * 255 * c + b * k; a = 255 * c + a * k; }
      }
    }
    out[0] = r / 255; out[1] = g / 255; out[2] = b / 255; out[3] = a / 255;
    return out;
  }

  // Put a source (a layer, or a finished group) onto the top picture: blend, then source-over.
  //   mixed  = (1 − αb) × Cs + αb × B(Cb, Cs)
  //   result = αs × mixed + (1 − αs) × backdrop          (premultiplied)
  // αs is the source's own alpha times its strength, and, if it is clipped, times its
  // clipping base's alpha.
  #compositeSource(o, r, state, sourceAt) {
    const pic = state.stack.at(-1), w = r.x1 - r.x0, node = o.node;
    const keepBase = o.isBase ? new Float32Array((r.x1 - r.x0) * (r.y1 - r.y0)) : null;
    const baseAlpha = state.base.at(-1);
    for (let y = r.y0; y < r.y1; y++) for (let x = r.x0; x < r.x1; x++) {
      const i = (y - r.y0) * w + (x - r.x0), q = i * 4;
      const src = sourceAt(i, x, y), sa0 = src[3];
      let sa = sa0 * this.#strength(node, o.through, x, y);
      if (keepBase) keepBase[i] = sa0 * this.#maskAt(node, x, y);
      if (o.base) sa *= baseAlpha ? baseAlpha[i] : 0;
      if (!(sa > 0)) continue;
      const cs = [src[0] / sa0, src[1] / sa0, src[2] / sa0];
      const ba = pic[q + 3];
      let mixed = cs;
      if (node.blend !== 'normal' && ba > 0) {
        const cb = [pic[q] / ba, pic[q + 1] / ba, pic[q + 2] / ba];
        const B = blendColor(node.blend, cb, cs);
        mixed = [(1 - ba) * cs[0] + ba * B[0], (1 - ba) * cs[1] + ba * B[1], (1 - ba) * cs[2] + ba * B[2]];
      }
      const k = 1 - sa;
      pic[q] = sa * mixed[0] + k * pic[q]; pic[q + 1] = sa * mixed[1] + k * pic[q + 1];
      pic[q + 2] = sa * mixed[2] + k * pic[q + 2]; pic[q + 3] = sa + k * ba;
    }
    if (o.isBase) state.base[state.base.length - 1] = keepBase;
    else if (!o.base) state.base[state.base.length - 1] = null;   // neither base nor clipped: the clip run is over
  }

  // ---- the whole picture ------------------------------------------------------------------
  // The picture over rectangle r, Float32 premultiplied. paper: false leaves the paper out
  // (transparent export).
  render(r = this.full(), { paper = true } = {}) {
    const ops = this.compile();
    return this.#run(ops, 0, ops.length, r, this.#start(r, { paper })).stack[0];
  }
  full() { return { x0: 0, y0: 0, x1: this.width, y1: this.height }; }

  // 8-bit RGBA, as it would go to the screen (paper on: opaque).
  static toBytes(pic) {
    const out = new Uint8ClampedArray(pic.length);
    for (let i = 0; i < pic.length; i++) out[i] = Math.round(pic[i] * 255);
    return out;
  }

  // ---- painting ----------------------------------------------------------------------------
  // target 'pixels' paints the layer; 'mask' paints its mask (or a group's mask).
  // `mask` is the stroke's coverage, Float32, document-sized, 0..1, filled in by a brush.
  beginStroke(node, { target = 'pixels', color = [0, 0, 0], opacity = 1, erase = false, alphaLock = false } = {}) {
    const grey = 0.3 * color[0] + 0.59 * color[1] + 0.11 * color[2];
    this.stroke = { node, target, color, opacity, erase, alphaLock, grey, mask: new Float32Array(this.width * this.height) };
    return this.stroke;
  }

  commitStroke() {
    const s = this.stroke; if (!s) return;
    const n = this.width * this.height, node = s.node;
    if (s.target === 'mask') {
      if (!node.mask) addMask(node, this.width, this.height);
      for (let i = 0; i < n; i++) if (s.mask[i] > 0) {
        const a = s.mask[i] * s.opacity;
        node.mask[i] = Math.round(((s.erase ? 0 : s.grey) * a + node.mask[i] / 255 * (1 - a)) * 255);
      }
    } else {
      const tmp = new Float32Array(4);
      for (let i = 0; i < n; i++) if (s.mask[i] > 0) {
        const x = i % this.width, y = (i - x) / this.width;
        this.#layerPixel(node, x, y, tmp);
        node.px.set([tmp[0] * 255, tmp[1] * 255, tmp[2] * 255, tmp[3] * 255], i * 4);
      }
    }
    this.stroke = null;
  }

  // ---- caching the picture below the layer being painted ---------------------------------
  // While a stroke is painted, nothing before the first operation that reads the painted
  // node changes. Run the operations up to there once, over the whole document, and keep
  // the state; each frame then copies the dirty rectangle out of it and runs only the
  // rest. precision 'float' keeps the state exactly; 'u8' stores it in 8 bits per channel
  // (a quarter of the memory), at the cost of up to about 1/255.
  buildCache(changedId, { precision = 'float' } = {}) {
    const ops = this.compile();
    const at = ops.findIndex(o => o.reads.includes(changedId));
    const from = at < 0 ? ops.length : at;
    const r = this.full();
    const saved = this.#run(ops, 0, from, r, this.#start(r));
    const keep = a => (a === null ? null : precision === 'u8' ? quantise(a) : a);
    this.cache = { ops, from, stack: saved.stack.map(keep), base: saved.base.map(keep) };
    return this.cache;
  }

  resume(r) {
    const c = this.cache, W = this.width, w = r.x1 - r.x0;
    const cut = (a, ch) => {
      if (a === null) return null;
      const out = new Float32Array(w * (r.y1 - r.y0) * ch);
      for (let y = r.y0; y < r.y1; y++) {
        const row = a.subarray((y * W + r.x0) * ch, (y * W + r.x1) * ch);
        for (let i = 0; i < row.length; i++) out[(y - r.y0) * w * ch + i] = row[i];
      }
      return out;
    };
    const state = { stack: c.stack.map(a => cut(a, 4)), base: c.base.map(a => cut(a, 1)) };
    return this.#run(c.ops, c.from, c.ops.length, r, state).stack[0];
  }
}

function quantise(a) {
  const out = new Float32Array(a.length);
  for (let i = 0; i < a.length; i++) out[i] = Math.round(a[i] * 255) / 255;
  return out;
}

// Fill a stroke's coverage with a hard round dab (enough for the checks).
export function dab(stroke, width, cx, cy, radius) {
  const height = stroke.mask.length / width;
  for (let y = Math.max(0, Math.floor(cy - radius - 1)); y < Math.min(height, Math.ceil(cy + radius + 1)); y++)
    for (let x = Math.max(0, Math.floor(cx - radius - 1)); x < Math.min(width, Math.ceil(cx + radius + 1)); x++) {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy), c = Math.min(1, Math.max(0, radius + 0.5 - d)), i = y * width + x;
      if (c > stroke.mask[i]) stroke.mask[i] = c;
    }
}
