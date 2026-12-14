// Several open documents, one in front: the model behind the tabs.
//
// What belongs to a document and what to the app:
//   each document   its layers, its view (zoom, pan, rotation, flip), its undo history,
//                   its selection, its file (name and handle), whether it has unsaved changes
//   the app         the tools, the brush and its settings, the colours, the panels, the
//                   shortcuts: switching tabs keeps the brush in your hand, as in Krita,
//                   Clip Studio Paint and Photoshop
//
// Undo here is a list of commands with do() and undo(); the painter's own undo (Part 2)
// works the same way. What matters for documents is where the history is when the file was
// last saved.

export const MAX_SIDE = 16384;

export class DocumentState {
  constructor({ id, name, width, height, handle = null }) {
    Object.assign(this, { id, name, width, height, handle });
    this.view = { zoom: 1, panX: 0, panY: 0, rotation: 0, flip: false };
    this.history = [];         // commands, oldest first
    this.index = 0;            // how many of them are done
    // The history position the file on disk matches: 0 for a new, empty document that has
    // never been saved (closing it loses nothing), or null when that position can no
    // longer be reached (undone past, then something new done).
    this.savedIndex = 0;
    this.layerBytes = width * height * 4;
    this.layers = 1;
  }
  get dirty() { return this.index !== this.savedIndex; }

  run(cmd) {
    cmd.do();
    // Doing something new after undoing drops the undone commands. If the saved position
    // was among them, the file on disk now matches no position in the history.
    if (this.savedIndex !== null && this.savedIndex > this.index) this.savedIndex = null;
    this.history.length = this.index;
    this.history.push(cmd);
    this.index++;
  }
  undo() { if (this.index > 0) this.history[--this.index].undo(); }
  redo() { if (this.index < this.history.length) this.history[this.index++].do(); }

  // Saving is in two halves, because encoding and writing a big file takes time and the
  // artist may keep painting meanwhile. beginSave() notes where the history is now: the
  // file will hold that state. finishSave() marks that position as saved, not wherever the
  // history has got to since.
  beginSave() { return { index: this.index }; }
  finishSave(ticket) { this.savedIndex = ticket.index; }

  memory() { return this.layers * this.layerBytes; }
}

export class Workspace {
  constructor({ budget = 2 ** 31 } = {}) {
    this.docs = [];            // in tab order
    this.active = null;
    this.budget = budget;      // bytes of layers the app lets itself use, across all documents
    this.nextId = 1;
  }

  memory() { return this.docs.reduce((n, d) => n + d.memory(), 0); }

  // Can a new document of this size be made? Two layers' worth (its first layer and the
  // cached picture) must fit in what is left of the budget.
  check(width, height) {
    if (!Number.isInteger(width) || !Number.isInteger(height)) return { ok: false, reason: 'Width and height are whole numbers of pixels.' };
    if (width < 1 || height < 1) return { ok: false, reason: 'Width and height must be at least 1 pixel.' };
    if (width > MAX_SIDE || height > MAX_SIDE) return { ok: false, reason: `Width and height can be at most ${MAX_SIDE} pixels.` };
    const need = 2 * width * height * 4, left = this.budget - this.memory();
    if (need > left) return { ok: false, reason: `Not enough memory: this needs ${Math.ceil(need / 2 ** 20)} MB and ${Math.max(0, Math.floor(left / 2 ** 20))} MB is left. Close a document first.` };
    return { ok: true };
  }

  newDocument({ width, height, name }) {
    const c = this.check(width, height);
    if (!c.ok) return c;
    const doc = new DocumentState({ id: this.nextId++, name: name ?? `Untitled ${this.nextId - 1}`, width, height });
    this.insert(doc);
    return { ok: true, doc };
  }

  // Open a file. sameFile(a, b) says whether two handles are one file: in a browser,
  // FileSystemFileHandle.isSameEntry(). A file that is already open is not opened twice:
  // its tab comes to the front.
  async open(handle, load, sameFile) {
    for (const d of this.docs) if (d.handle && await sameFile(d.handle, handle)) { this.active = d; return { ok: true, doc: d, already: true }; }
    const { width, height, name } = await load(handle);
    const c = this.check(width, height);
    if (!c.ok) return c;
    const doc = new DocumentState({ id: this.nextId++, name, width, height, handle });
    this.insert(doc);
    return { ok: true, doc };
  }

  // New tabs open to the right of the active one, and come to the front.
  insert(doc) {
    const at = this.active ? this.docs.indexOf(this.active) + 1 : this.docs.length;
    this.docs.splice(at, 0, doc);
    this.active = doc;
  }

  activate(doc) { if (this.docs.includes(doc)) this.active = doc; }

  // Close a document. ask(doc) is called only if it has unsaved changes, and answers
  // 'save', 'discard' or 'cancel'; save(doc) saves it and returns false if that failed.
  async close(doc, ask, save) {
    if (doc.dirty) {
      const a = await ask(doc);
      if (a === 'cancel') return false;
      if (a === 'save' && !(await save(doc))) return false;     // a failed save closes nothing
    }
    const i = this.docs.indexOf(doc);
    this.docs.splice(i, 1);
    // Closing the front tab brings forward the one to its right, or to its left if it was
    // the last; closing a tab behind leaves the front one where it is.
    if (this.active === doc) this.active = this.docs[i] ?? this.docs[i - 1] ?? null;
    return true;
  }
}
