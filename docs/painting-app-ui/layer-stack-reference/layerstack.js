// A layer stack model: the behaviour of layers, groups, locks, blend modes and undo,
// without any user interface. Small pictures (a few pixels) are enough to test it, and
// the rules carry over unchanged to a full-size painting app.
//
// Colour is straight (not premultiplied) RGBA, each 0..1, in a Float32Array per layer.
// Compositing follows the W3C "Compositing and Blending" rules: blend the colours, then
// put the result over the backdrop with ordinary source-over.
//
// Every layer has an `id` that never changes. Undo steps refer to layers by id, never
// by position, so they still find the right layer after the stack is reordered.

let nextId = 1;
const makePx = (w, h) => new Float32Array(w * h * 4);

export function rasterLayer(name, w, h) {
  return { id: nextId++, kind: 'raster', name, visible: true, locked: false, alphaLocked: false, opacity: 1, blend: 'normal', px: makePx(w, h) };
}
export function groupLayer(name, children = [], { isolated = true } = {}) {
  return { id: nextId++, kind: 'group', name, visible: true, locked: false, opacity: 1, blend: 'normal', isolated, expanded: true, children };
}
// An adjustment changes everything below it inside its group. Only "invert" here.
export function adjustmentLayer(name, { amount = 1 } = {}) {
  return { id: nextId++, kind: 'adjustment', name, visible: true, locked: false, opacity: 1, blend: 'normal', adjust: 'invert', amount };
}

export class LayerStack {
  constructor(width, height, { paper = [1, 1, 1] } = {}) {
    this.width = width; this.height = height;
    // The paper: a solid colour under everything. Not a bitmap, not paintable, and left
    // out of a transparent export.
    this.paper = { color: paper, visible: true };
    this.root = groupLayer('root', []);
    this.selected = null;
    this.undoStack = []; this.redoStack = [];
  }

  // ---- finding layers --------------------------------------------------------------------
  *walk(node = this.root, parent = null) {
    for (const c of node.children) { yield [c, node]; if (c.kind === 'group') yield* this.walk(c, c); }
  }
  find(id) { for (const [n, p] of this.walk()) if (n.id === id) return { node: n, parent: p, index: p.children.indexOf(n) }; return null; }
  get(id) { return this.find(id)?.node ?? null; }
  // Visible only if it and every group above it are visible. Each keeps its own flag, so
  // showing a group again shows only the children that were visible on their own.
  effectivelyVisible(id) {
    const chain = [];
    let f = this.find(id);
    while (f) { chain.push(f.node); f = f.parent === this.root ? null : this.find(f.parent.id); }
    return chain.every(n => n.visible);
  }
  // Locked if it or any group above it is locked.
  effectivelyLocked(id) {
    let f = this.find(id);
    while (f) { if (f.node.locked) return true; f = f.parent === this.root ? null : this.find(f.parent.id); }
    return false;
  }

  // ---- history -------------------------------------------------------------------------
  // A step is { label, undo(), redo() }. Steps capture ids and values, never positions
  // looked up later.
  #record(label, undo, redo) { this.undoStack.push({ label, undo, redo }); this.redoStack.length = 0; }
  undo() { const s = this.undoStack.pop(); if (!s) return false; s.undo(); this.redoStack.push(s); return true; }
  redo() { const s = this.redoStack.pop(); if (!s) return false; s.redo(); this.undoStack.push(s); return true; }

  #snapshotSelection() { const sel = this.selected; return () => { this.selected = sel; }; }

  // ---- structure -------------------------------------------------------------------------
  // Insert `node` into group `parentId` (root if null) at `index` (top if omitted).
  // Index 0 is the bottom of the group.
  add(node, { parentId = null, index } = {}) {
    const parent = parentId ? this.get(parentId) : this.root;
    const at = index ?? parent.children.length;
    const restoreSel = this.#snapshotSelection();
    const doIt = () => { parent.children.splice(at, 0, node); this.selected = node.id; };
    doIt();
    this.#record(`add ${node.name}`, () => { parent.children.splice(parent.children.indexOf(node), 1); restoreSel(); }, doIt);
    return node;
  }

  // A copy above the original, with new ids throughout. Pixels are copied, so painting on
  // the copy leaves the original alone.
  duplicate(id) {
    const { node, parent, index } = this.find(id);
    const copy = cloneTree(node, n => `${n.name} copy`);
    return this.add(copy, { parentId: parent === this.root ? null : parent.id, index: index + 1 });
  }

  // Deleting a group deletes everything in it; one undo brings back the whole subtree,
  // exactly, at the same place, and the selection.
  delete(id) {
    const { node, parent, index } = this.find(id);
    const restoreSel = this.#snapshotSelection();
    const doIt = () => { parent.children.splice(parent.children.indexOf(node), 1); if (this.selected === node.id || this.#inside(node, this.selected)) this.selected = null; };
    doIt();
    this.#record(`delete ${node.name}`, () => { parent.children.splice(index, 0, node); restoreSel(); }, doIt);
  }
  #inside(group, id) { if (group.kind !== 'group' || id == null) return false; for (const c of group.children) if (c.id === id || this.#inside(c, id)) return true; return false; }

  // Move a layer to group `toParentId` at `toIndex` (both after removing it from where it
  // was). A whole drag is one step. A group cannot be moved into itself.
  move(id, { toParentId = null, toIndex }) {
    const from = this.find(id), to = toParentId ? this.get(toParentId) : this.root;
    if (to === from.node || this.#inside(from.node, to.id)) return { blocked: 'A group cannot go inside itself' };
    const fromParent = from.parent, fromIndex = from.index;
    const doIt = () => { fromParent.children.splice(fromParent.children.indexOf(from.node), 1); to.children.splice(Math.min(toIndex, to.children.length), 0, from.node); };
    doIt();
    this.#record(`move ${from.node.name}`, () => { to.children.splice(to.children.indexOf(from.node), 1); fromParent.children.splice(fromIndex, 0, from.node); }, doIt);
    return {};
  }

  // Name, visibility, opacity, blend mode, locks: one step each (a slider drag passes the
  // value from before the drag as `from`).
  set(id, key, value, from) {
    const node = this.get(id), old = from ?? node[key];
    node[key] = value;
    if (old !== value) this.#record(`${key} ${node.name}`, () => { node[key] = old; }, () => { node[key] = value; });
  }

  // ---- painting --------------------------------------------------------------------------
  // Why an edit cannot happen, or null if it can. Blocked edits change nothing and add no
  // step, and the app shows the reason next to the canvas.
  whyBlocked(id) {
    const node = this.get(id);
    if (!node) return 'No layer selected';
    if (node.kind !== 'raster') return `"${node.name}" is not a paint layer`;
    if (this.effectivelyLocked(id)) return `"${node.name}" is locked`;
    if (!this.effectivelyVisible(id)) return `"${node.name}" is hidden`;
    return null;
  }

  // Paint `color` at `alpha` over the pixels in `rect`, on layer `id`. With alpha lock
  // on, only the colour of existing paint changes: every pixel keeps its alpha exactly.
  paint(id, rect, color, alpha = 1, { erase = false } = {}) {
    const why = this.whyBlocked(id);
    if (why) return { blocked: why };
    const node = this.get(id), before = node.px.slice();
    const { x0, y0, x1, y1 } = rect, w = this.width, p = node.px;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const j = (y * w + x) * 4, da = p[j + 3];
      if (erase) {
        if (node.alphaLocked) continue;               // alpha lock: erasing would change alpha
        p[j + 3] = da * (1 - alpha);
        continue;
      }
      if (node.alphaLocked) {
        // Recolour only: mix the colour in by `alpha`, keep the pixel's alpha as it was.
        for (let k = 0; k < 3; k++) p[j + k] = p[j + k] + (color[k] - p[j + k]) * alpha;
        continue;
      }
      const oa = alpha + da * (1 - alpha);             // source-over, straight colour
      for (let k = 0; k < 3; k++) p[j + k] = oa > 0 ? (color[k] * alpha + p[j + k] * da * (1 - alpha)) / oa : 0;
      p[j + 3] = oa;
    }
    const after = p.slice();
    this.#record(`${erase ? 'erase' : 'paint'} ${node.name}`, () => node.px.set(before), () => node.px.set(after));
    return {};
  }

  clear(id) {
    const why = this.whyBlocked(id);
    if (why) return { blocked: why };
    const node = this.get(id), before = node.px.slice();
    node.px.fill(0);
    this.#record(`clear ${node.name}`, () => node.px.set(before), () => node.px.fill(0));
    return {};
  }

  // ---- compositing -----------------------------------------------------------------------
  // The picture: [r, g, b, a] per pixel, straight colour. With `paper: false`, the paper
  // is left out (a transparent export); painted white stays opaque white.
  composite({ paper = true } = {}) {
    const n = this.width * this.height, out = new Float32Array(n * 4);
    if (paper && this.paper.visible) for (let i = 0; i < n; i++) out.set([...this.paper.color, 1], i * 4);
    this.#compositeGroup(this.root, out);
    return out;
  }

  #compositeGroup(group, backdrop) {
    for (const c of group.children) {
      if (!c.visible) continue;
      if (c.kind === 'raster') blendOnto(backdrop, c.px, c.opacity, c.blend);
      else if (c.kind === 'adjustment') adjustOnto(backdrop, c);
      else if (c.kind === 'group') {
        if (c.isolated) {
          // Isolated: the group's children are composed on their own, then the result is
          // put on the backdrop once, with the group's opacity and blend mode. Where two
          // children overlap, the group's opacity applies once.
          const own = new Float32Array(backdrop.length);
          this.#compositeGroup(c, own);
          blendOnto(backdrop, own, c.opacity, c.blend);
        } else {
          // Pass-through: the children go straight onto the backdrop, as if the group were
          // not there, each with the group's opacity multiplied in.
          this.#compositeGroup({ children: c.children.map(k => ({ ...k, opacity: k.opacity * c.opacity })) }, backdrop);
        }
      }
    }
  }
}

// Separable blend modes, from the W3C Compositing and Blending spec. Cb: backdrop, Cs: source.
export const BLEND = {
  normal: (cb, cs) => cs,
  multiply: (cb, cs) => cb * cs,
  screen: (cb, cs) => cb + cs - cb * cs,
};

// Put `src` (straight RGBA) onto `dst` (straight RGBA) with `opacity` and `mode`:
//   blended colour  Cs' = (1 - ab) * Cs + ab * B(Cb, Cs)
//   then source-over with alpha as = src alpha * opacity
export function blendOnto(dst, src, opacity, mode) {
  const B = BLEND[mode];
  for (let j = 0; j < dst.length; j += 4) {
    const as = src[j + 3] * opacity;
    if (as <= 0) continue;
    const ab = dst[j + 3], ao = as + ab * (1 - as);
    for (let k = 0; k < 3; k++) {
      const cs = src[j + k], cb = dst[j + k];
      const mixed = (1 - ab) * cs + ab * B(cb, cs);
      dst[j + k] = (mixed * as + cb * ab * (1 - as)) / ao;
    }
    dst[j + 3] = ao;
  }
}

function adjustOnto(dst, adj) {
  const t = adj.amount * adj.opacity;
  for (let j = 0; j < dst.length; j += 4) for (let k = 0; k < 3; k++) dst[j + k] = dst[j + k] + ((1 - dst[j + k]) - dst[j + k]) * t;
}

function cloneTree(node, rename) {
  const copy = { ...node, id: nextId++, name: rename(node) };
  if (node.px) copy.px = node.px.slice();
  if (node.children) copy.children = node.children.map(c => cloneTree(c, n => n.name));
  return copy;
}
