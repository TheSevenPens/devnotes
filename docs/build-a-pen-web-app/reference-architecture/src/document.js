// Layer 1, the document model: what is saved. Layers of marks (a stand-in for pixels and
// strokes), undo. It knows nothing about tools, screens, keys or touch: it is changed only
// through its operations, each of which is one undo step or part of one.

export class Document {
  constructor(width, height) {
    Object.assign(this, { width, height });
    this.layers = [{ id: 1, name: 'Layer 1', marks: [] }];
    this.current = 1;
    this.undoStack = []; this.redoStack = [];
  }
  layer(id = this.current) { return this.layers.find(l => l.id === id); }

  // Operations. Each returns an undo step: { do, undo }.
  addMark(mark) { const l = this.layer(); return this.#step(() => l.marks.push(mark), () => l.marks.pop()); }
  // One eraser stroke, one undo step: every mark the path touches.
  eraseMarksAlong(path, r) {
    const l = this.layer(), before = l.marks.slice();
    const hit = m => m.points.some(p => path.some(q => Math.hypot(p.x - q.x, p.y - q.y) <= r));
    return this.#step(() => { l.marks = before.filter(m => !hit(m)); }, () => { l.marks = before; });
  }
  #step(doIt, undoIt) { const s = { do: doIt, undo: undoIt }; doIt(); this.undoStack.push(s); this.redoStack = []; return s; }
  // An undo step can fail: a tile that will not decompress, storage that is gone. Then the
  // document must be exactly as it was (no half-undone step), the person told, and the
  // older history still reachable, not stuck behind the broken step for ever. Here the
  // broken step is moved aside to redo, as Excalidraw does (devnotes #107); other policies
  // are possible, but those three requirements are not optional. Returns false on failure.
  undo() {
    const s = this.undoStack.pop(); if (!s) return true;
    const saved = this.layers.map(l => l.marks.slice());
    try { s.undo(); this.redoStack.push(s); return true; }
    catch (e) { this.layers.forEach((l, i) => { l.marks = saved[i]; }); this.redoStack.push(s); this.lastError = e; return false; }
  }
  redo() { const s = this.redoStack.pop(); if (s) { s.do(); this.undoStack.push(s); } }

  // The colour under a point: the top mark there, else paper.
  colourAt(x, y) {
    const l = this.layer();
    for (let i = l.marks.length - 1; i >= 0; i--) if (l.marks[i].points.some(p => Math.hypot(p.x - x, p.y - y) <= l.marks[i].size / 2)) return l.marks[i].colour;
    return '#ffffff';
  }
  serialise() { return JSON.stringify({ w: this.width, h: this.height, layers: this.layers }); }
}
