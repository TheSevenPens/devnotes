// The document: a fixed-size picture made of layers, plus undo.
//
// Storage choices, and why:
// * Layers hold 8-bit premultiplied RGBA (Uint8ClampedArray), 4 bytes a pixel. The
//   drawing reference (Layers 1 to 6) used 32-bit floats, 16 bytes a pixel, which is
//   fine at screen size but not at an artist's size: a 4000 x 4000 float layer is 256 MB,
//   and an app needs several. In 8 bits it is 64 MB. The cost is precision: very faint
//   color (alpha near 0) keeps fewer color levels. Krita's default is 8-bit too.
// * The stroke being drawn is not a full color layer. It is a coverage mask, one float
//   per pixel, 0..1. Every dab in a stroke has the same color, so the color is applied
//   once, when the stroke is shown or committed. Dabs combine in the mask (the larger
//   coverage wins, or, for an airbrush, they build up), and the stroke's opacity is
//   applied once on top. This is the same "stroke layer" idea as Layer 2, smaller.
// * The canvas is split into 64 x 64 tiles for bookkeeping only. The stroke records which
//   tiles it touched; committing, clearing the mask and saving undo work on those tiles
//   only. The layers themselves are still one array each. (Whether storing layers as
//   tiles pays off is a later, measured question.)
//
// Pixel (i, j) covers [i, i+1) x [j, j+1); its centre is (i + 0.5, j + 0.5), as before.

export const TILE = 64;

export class Layer {
  constructor(name, width, height) {
    this.name = name;
    this.px = new Uint8ClampedArray(width * height * 4);
    this.opacity = 1;
    this.visible = true;
    this.locked = false;        // refuses paint and clear (the app enforces this, and says why)
    this.alphaLocked = false;   // paint changes color only where there is paint, keeping alpha
  }
}

export class PaintDocument {
  constructor(width, height, { paper = [255, 255, 255], paperVisible = true } = {}) {
    if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0)
      throw new Error(`Document size must be positive integers, got ${width}x${height}`);
    this.width = width; this.height = height; this.paper = paper;
    // The paper is a color, not a layer of pixels. Hidden, the transparency checkerboard
    // shows through instead, inside the document's edges.
    this.paperVisible = paperVisible;
    this.tilesX = Math.ceil(width / TILE); this.tilesY = Math.ceil(height / TILE);
    this.layers = [];                    // bottom to top
    this.active = 0;
    this.mask = new Float32Array(width * height);
    this.stroke = null;                  // { color: [r, g, b] 0..1, opacity, erase, tiles: Set }
    this.undoStack = []; this.redoStack = [];
    this.undoLimitBytes = 512 * 1024 * 1024;
    this.dirty = null;                   // { x0, y0, x1, y1 } document pixels to recompose
    this.onDirty = null;
    this.addLayer('Layer 1', { record: false });
  }

  // ---- dirty tracking ---------------------------------------------------------------
  markDirty(x0, y0, x1, y1) {
    x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0));
    x1 = Math.min(this.width, Math.ceil(x1)); y1 = Math.min(this.height, Math.ceil(y1));
    if (x1 <= x0 || y1 <= y0) return;
    const d = this.dirty;
    this.dirty = d ? { x0: Math.min(d.x0, x0), y0: Math.min(d.y0, y0), x1: Math.max(d.x1, x1), y1: Math.max(d.y1, y1) }
                   : { x0, y0, x1, y1 };
  }
  markAllDirty() { this.markDirty(0, 0, this.width, this.height); }
  takeDirty() { const d = this.dirty; this.dirty = null; return d; }

  // ---- the stroke mask --------------------------------------------------------------
  beginStroke({ color, opacity = 1, erase = false }) {
    this.stroke = { color, opacity, erase, tiles: new Set() };
    this.solid = null;
  }

  // For each row, one span of the stroke mask already known to be fully covered (1), so a
  // round dab only fills the part of its middle that is new (brushes.js, stampRound). With
  // ink spacing a 500 px brush's dabs overlap by 98%, and refilling the overlap was most of
  // the cost. Forgotten whenever the mask is cleared.
  solidRows() {
    if (!this.solid) this.solid = { lo: new Int32Array(this.height), hi: new Int32Array(this.height) };
    return this.solid;
  }

  // Record that a dab touched this rectangle. Brushes call this for every dab.
  touch(x0, y0, x1, y1) {
    const s = this.stroke;
    x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0));
    x1 = Math.min(this.width, Math.ceil(x1)); y1 = Math.min(this.height, Math.ceil(y1));
    if (x1 <= x0 || y1 <= y0) return;
    for (let ty = Math.floor(y0 / TILE); ty <= Math.floor((y1 - 1) / TILE); ty++)
      for (let tx = Math.floor(x0 / TILE); tx <= Math.floor((x1 - 1) / TILE); tx++)
        s.tiles.add(ty * this.tilesX + tx);
    this.markDirty(x0, y0, x1, y1);
  }

  #tileRect(t) {
    const tx = t % this.tilesX, ty = (t - tx) / this.tilesX;
    return { x0: tx * TILE, y0: ty * TILE, x1: Math.min(this.width, (tx + 1) * TILE), y1: Math.min(this.height, (ty + 1) * TILE) };
  }

  #clearMaskTiles(tiles, { redisplay = true } = {}) {
    this.solid = null;
    for (const t of tiles) {
      const r = this.#tileRect(t);
      for (let y = r.y0; y < r.y1; y++) this.mask.fill(0, y * this.width + r.x0, y * this.width + r.x1);
      if (redisplay) this.markDirty(r.x0, r.y0, r.x1, r.y1);
    }
  }

  // Throw the stroke's coverage away and start it again (end taper redraws the stroke).
  clearStrokeMask() { if (this.stroke) this.#clearMaskTiles(this.stroke.tiles); }
  // The same for some tiles only (an end taper redraws just the end).
  clearStrokeTiles(tiles) { if (this.stroke) this.#clearMaskTiles(tiles); }

  cancelStroke() {
    if (!this.stroke) return;
    this.#clearMaskTiles(this.stroke.tiles);
    this.stroke = null;
  }

  // Merge the stroke into the active layer, tile by tile, saving those tiles for undo.
  // Nothing else is touched, and nothing on screen changes: the composite already
  // showed the stroke, so nothing is marked for recomposing. (Recomposing the touched
  // tiles would give the same picture, and for a stroke across a third of a 4000 x 3000
  // document it costs more than the commit itself.)
  commitStroke() {
    const s = this.stroke;
    if (!s) return;
    this.stroke = null;
    if (s.tiles.size === 0) return;
    const layer = this.layers[this.active];
    const before = this.#saveTiles(layer, s.tiles);
    const [cr, cg, cb] = s.color.map(v => v * 255), w = this.width, p = layer.px, m = this.mask;
    const opacity = s.opacity, erase = s.erase, keepAlpha = layer.alphaLocked && !erase;
    for (const t of s.tiles) {
      const r = this.#tileRect(t);
      for (let y = r.y0; y < r.y1; y++) {
        for (let i = y * w + r.x0, end = y * w + r.x1; i < end; i++) {
          const a = m[i] * opacity;
          if (a <= 0) continue;
          const j = i * 4, k = 1 - a;
          if (erase) {
            // A real eraser removes paint: everything (premultiplied) scales down, so the
            // layers below, or the paper, show through.
            p[j] = p[j] * k; p[j + 1] = p[j + 1] * k; p[j + 2] = p[j + 2] * k; p[j + 3] = p[j + 3] * k;
          } else if (keepAlpha) {
            // Alpha lock: the color moves toward the paint's, at the pixel's own alpha, which
            // stays as it was. (Premultiplied, so the paint's color is scaled by that alpha.)
            const la = p[j + 3] / 255;
            p[j] = cr * a * la + p[j] * k; p[j + 1] = cg * a * la + p[j + 1] * k; p[j + 2] = cb * a * la + p[j + 2] * k;
          } else {
            p[j] = cr * a + p[j] * k; p[j + 1] = cg * a + p[j + 1] * k;
            p[j + 2] = cb * a + p[j + 2] * k; p[j + 3] = 255 * a + p[j + 3] * k;
          }
        }
      }
    }
    this.#clearMaskTiles(s.tiles, { redisplay: false });
    const after = this.#saveTiles(layer, s.tiles);
    this.#record({ kind: 'pixels', layer, before, after });
  }

  // ---- layers -----------------------------------------------------------------------
  addLayer(name = `Layer ${this.layers.length + 1}`, { record = true } = {}) {
    const layer = new Layer(name, this.width, this.height);
    const index = this.layers.length ? this.active + 1 : 0;
    this.layers.splice(index, 0, layer);
    this.active = index;
    if (record) this.#record({ kind: 'add', layer, index });
    this.markAllDirty();
    return layer;
  }

  deleteLayer(index = this.active) {
    if (this.layers.length <= 1) return false;
    const [layer] = this.layers.splice(index, 1);
    this.active = Math.min(this.active, this.layers.length - 1);
    this.#record({ kind: 'delete', layer, index });
    this.markAllDirty();
    return true;
  }

  // Property changes (opacity, visibility) are undoable too. A slider drag should be one
  // step, so the caller passes the value from before the drag began.
  setLayerProperty(index, key, value, from = this.layers[index][key]) {
    const layer = this.layers[index];
    layer[key] = value;
    if (from !== value) this.#record({ kind: 'prop', layer, key, from, to: value });
    this.markAllDirty();
  }

  // A copy of a layer, just above it, as one undo step (an "add" of the copy).
  duplicateLayer(index = this.active) {
    const src = this.layers[index], layer = new Layer(`${src.name} copy`, this.width, this.height);
    layer.px.set(src.px);
    for (const k of ['opacity', 'visible', 'locked', 'alphaLocked']) layer[k] = src[k];
    this.layers.splice(index + 1, 0, layer);
    this.active = index + 1;
    this.#record({ kind: 'add', layer, index: index + 1 });
    this.markAllDirty();
    return layer;
  }

  // Move a layer from one place in the stack to another (bottom is 0), as one undo step.
  moveLayer(from, to) {
    if (from === to || to < 0 || to >= this.layers.length) return false;
    const [layer] = this.layers.splice(from, 1);
    this.layers.splice(to, 0, layer);
    this.active = to;
    this.#record({ kind: 'move', layer, from, to });
    this.markAllDirty();
    return true;
  }

  clearLayer(index = this.active) {
    const layer = this.layers[index];
    const all = new Set(Array.from({ length: this.tilesX * this.tilesY }, (_, i) => i));
    const before = this.#saveTiles(layer, all);
    layer.px.fill(0);
    this.#record({ kind: 'pixels', layer, before, after: this.#saveTiles(layer, all) });
    this.markAllDirty();
  }

  // ---- undo -------------------------------------------------------------------------
  // A pixel step keeps copies of the touched tiles from before and after, so undo and
  // redo are exact and their memory follows the size of the change, not of the layer.
  #saveTiles(layer, tiles) {
    const out = new Map();
    for (const t of tiles) {
      const r = this.#tileRect(t), w = r.x1 - r.x0, copy = new Uint8ClampedArray(w * (r.y1 - r.y0) * 4);
      for (let y = r.y0; y < r.y1; y++)
        copy.set(layer.px.subarray((y * this.width + r.x0) * 4, (y * this.width + r.x1) * 4), (y - r.y0) * w * 4);
      out.set(t, copy);
    }
    return out;
  }

  #restoreTiles(layer, saved) {
    for (const [t, copy] of saved) {
      const r = this.#tileRect(t), w = r.x1 - r.x0;
      for (let y = r.y0; y < r.y1; y++)
        layer.px.set(copy.subarray((y - r.y0) * w * 4, (y - r.y0 + 1) * w * 4), (y * this.width + r.x0) * 4);
      this.markDirty(r.x0, r.y0, r.x1, r.y1);
    }
  }

  // What a step keeps alive. Pixel steps hold their tile copies. A deleted layer is
  // kept alive by its undo step, so its whole buffer counts until the step is dropped.
  static bytesOf(step) {
    if (step.kind === 'delete') return step.layer.px.byteLength;
    if (step.kind !== 'pixels') return 0;
    let n = 0;
    for (const c of step.before.values()) n += c.byteLength;
    for (const c of step.after.values()) n += c.byteLength;
    return n;
  }

  // Undo and redo both hold memory, so both count against the budget.
  get undoBytes() {
    return [...this.undoStack, ...this.redoStack].reduce((n, s) => n + PaintDocument.bytesOf(s), 0);
  }

  // revision counts every step ever added to the history, and only goes up: undo and redo
  // add none. A benchmark reads it to prove a stroke added exactly one (the shell's contract).
  revision = 0;

  #record(step) {
    this.revision++;
    this.undoStack.push(step);
    this.redoStack.length = 0;
    // Forget the oldest steps when undo grows past its memory budget. The newest step is
    // always kept, even if it alone is over the budget.
    let bytes = this.undoBytes;
    while (bytes > this.undoLimitBytes && this.undoStack.length > 1) {
      bytes -= PaintDocument.bytesOf(this.undoStack.shift());
      this.evicted = (this.evicted ?? 0) + 1;
    }
  }

  #apply(step, forward) {
    if (step.kind === 'pixels') this.#restoreTiles(step.layer, forward ? step.after : step.before);
    else if (step.kind === 'prop') { step.layer[step.key] = forward ? step.to : step.from; this.markAllDirty(); }
    else if (step.kind === 'move') {
      const [a, b] = forward ? [step.from, step.to] : [step.to, step.from];
      this.layers.splice(this.layers.indexOf(step.layer), 1);
      this.layers.splice(b, 0, step.layer);
      this.active = b; void a;
      this.markAllDirty();
    }
    else {
      const adding = (step.kind === 'add') === forward;
      if (adding) { this.layers.splice(step.index, 0, step.layer); this.active = step.index; }
      else { this.layers.splice(this.layers.indexOf(step.layer), 1); this.active = Math.min(this.active, this.layers.length - 1); }
      this.markAllDirty();
    }
  }

  undo() {
    if (this.stroke) return false;           // not in the middle of a stroke
    const step = this.undoStack.pop();
    if (!step) return false;
    this.#apply(step, false); this.redoStack.push(step);
    return true;
  }

  redo() {
    if (this.stroke) return false;
    const step = this.redoStack.pop();
    if (!step) return false;
    this.#apply(step, true); this.undoStack.push(step);
    return true;
  }

  // ---- compositing ------------------------------------------------------------------
  // Paper, then each visible layer bottom to top at its opacity. The live stroke is
  // drawn onto the active layer first (or, for the eraser, removed from it), so the
  // layer's opacity applies to it, exactly as it will after commit.
  // Writes opaque 8-bit RGBA for the rectangle into `out` (an ImageData-like
  // { data, width }), starting at (0, 0).
  // With the paper hidden, transparent areas show the checkerboard (8 x 8 document pixels,
  // white and light grey), unless `forcePaper` asks for the paper anyway (the eyedropper).
  compose(r, out, { forcePaper = false } = {}) {
    const w = this.width, [pr, pg, pb] = this.paper, s = this.stroke, m = this.mask;
    const onPaper = this.paperVisible || forcePaper;
    const sc = s ? s.color.map(v => v * 255) : null;
    const d = out.data, ow = out.width;
    const layers = this.layers.filter(l => l.visible && l.opacity > 0);
    const activeLayer = this.layers[this.active];
    // Plain arrays and indexed loops: this runs for every pixel of every changed region,
    // so it is worth keeping the inner loop free of iterators and property lookups.
    const n = layers.length, px = layers.map(L => L.px), ops = layers.map(L => L.opacity);
    const live = s ? layers.indexOf(activeLayer) : -1, so = s ? s.opacity : 0, erase = s ? s.erase : false;
    const keepAlpha = s && !erase && activeLayer.alphaLocked;
    const [sr, sg, sb] = sc ?? [0, 0, 0];
    for (let y = r.y0; y < r.y1; y++) {
      let o = (y - r.y0) * ow * 4;
      for (let x = r.x0; x < r.x1; x++, o += 4) {
        const i = y * w + x, j = i * 4;
        // Composite onto nothing, keeping the coverage A; the background goes under at the end.
        let R = 0, G = 0, B = 0, A = 0;
        for (let l = 0; l < n; l++) {
          const p = px[l];
          let la = p[j + 3];
          const a = l === live ? m[i] * so : 0;
          if (la === 0 && a <= 0) continue;           // nothing here on this layer
          let lr = p[j], lg = p[j + 1], lb = p[j + 2];
          if (a > 0) {
            const k = 1 - a;
            if (erase) { lr *= k; lg *= k; lb *= k; la *= k; }
            else if (keepAlpha) { const f = la / 255; lr = sr * a * f + lr * k; lg = sg * a * f + lg * k; lb = sb * a * f + lb * k; }
            else { lr = sr * a + lr * k; lg = sg * a + lg * k; lb = sb * a + lb * k; la = 255 * a + la * k; }
          }
          if (la === 0) continue;
          const op = ops[l], k = 1 - la * op / 255;
          R = lr * op + R * k; G = lg * op + G * k; B = lb * op + B * k; A = la * op / 255 + A * k;
        }
        const u = 1 - A;
        if (onPaper) { R += pr * u; G += pg * u; B += pb * u; }
        else { const c = ((x >> 3) + (y >> 3)) & 1 ? 204 : 255; R += c * u; G += c * u; B += c * u; }
        d[o] = R; d[o + 1] = G; d[o + 2] = B; d[o + 3] = 255;
      }
    }
  }

  // The color shown at a document pixel, for the eyedropper: [r, g, b] 0..255.
  colorAt(x, y) {
    x = Math.floor(x); y = Math.floor(y);
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return null;
    const out = { data: new Uint8ClampedArray(4), width: 1 };
    this.compose({ x0: x, y0: y, x1: x + 1, y1: y + 1 }, out, { forcePaper: true });
    return [out.data[0], out.data[1], out.data[2]];
  }
}
