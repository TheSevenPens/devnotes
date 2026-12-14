// Autosave: a copy of each open document with unsaved changes, kept in the browser's own
// storage, so a crash, a killed tab or a flat battery loses a minute of work, not an
// afternoon. It is not saving: the file the person chose is untouched, and the document
// stays marked unsaved. On the next start, the app offers what it finds.
//
// store: async get(key), put(key, bytes), delete(key), keys(). In a browser, IndexedDB
// (one object store) or the origin private file system both do.
//
// Two rules make it safe:
//   * A snapshot is written under a new key, and only then does the document's pointer
//     move to it. If the tab dies halfway, the pointer still names the last whole snapshot.
//   * Snapshots are taken when the person pauses (no change for idleMs), never in the
//     middle of a stroke, and at least every maxWaitMs while they keep working.

export class Autosaver {
  constructor(store, { idleMs = 3000, maxWaitMs = 60000, encode } = {}) {
    Object.assign(this, { store, idleMs, maxWaitMs, encode });
    this.state = new Map();      // doc id -> { firstChange, lastChange, seq }
    this.stroking = false;
    this.busy = false;
  }

  changed(doc, now) {
    const s = this.state.get(doc.id) ?? { firstChange: null, lastChange: 0, seq: 0, version: 0 };
    s.firstChange ??= now; s.lastChange = now; s.version++;
    if (s.writing) s.changedWhileWriting ??= now;
    this.state.set(doc.id, s);
  }
  strokeStart() { this.stroking = true; }
  strokeEnd() { this.stroking = false; }

  // Call regularly (a timer, or each animation frame when idle). Returns the ids written.
  async tick(docs, now) {
    if (this.stroking || this.busy) return [];
    this.current = this.#tick(docs, now);
    return this.current;
  }
  async #tick(docs, now) {
    const done = [];
    this.busy = true;
    try {
      for (const doc of docs) {
        const s = this.state.get(doc.id);
        if (!s || s.firstChange === null) continue;
        if (now - s.lastChange < this.idleMs && now - s.firstChange < this.maxWaitMs) continue;
        const key = `snap/${doc.id}/${++s.seq}`, ptr = `doc/${doc.id}`;
        // The snapshot is the document as it is now. Changes that arrive while it is being
        // written are not in it, so they must still be pending afterwards: a change made
        // during a slow write would otherwise never be snapshotted (devnotes #107, from a
        // tldraw test that holds a write open and edits meanwhile).
        const bytes = this.encode(doc), version = s.version;
        s.writing = true; s.changedWhileWriting = null;
        const old = await this.store.get(ptr);
        try {
          await this.store.put(key, bytes);
          await this.store.put(ptr, new TextEncoder().encode(key));
        } catch (e) {
          // Storage full, or the write failed: keep the old snapshot and try again later.
          s.writing = false;
          await this.store.delete(key).catch(() => {});
          continue;
        }
        s.writing = false;
        if (old) await this.store.delete(new TextDecoder().decode(old));
        s.firstChange = s.version === version ? null : s.changedWhileWriting;
        done.push(doc.id);
      }
    } finally { this.busy = false; }
    return done;
  }

  // When a document is saved to its file, or closed without saving, its snapshot is no
  // longer needed.
  // If a snapshot is being written at that moment, wait for it first: otherwise it lands
  // after the forgetting, and the next start offers back a document that was saved, or that
  // the person chose to close without saving (devnotes #107).
  async forget(doc) {
    if (this.current) await this.current.catch(() => {});
    const ptr = `doc/${doc.id}`, old = await this.store.get(ptr);
    if (old) await this.store.delete(new TextDecoder().decode(old));
    await this.store.delete(ptr);
    this.state.delete(doc.id);
  }

  // On start: every snapshot a pointer names, to offer back.
  static async recover(store) {
    const out = [];
    for (const k of await store.keys()) if (k.startsWith('doc/')) {
      const key = new TextDecoder().decode(await store.get(k));
      const bytes = await store.get(key);
      if (bytes) out.push({ id: k.slice(4), key, bytes });
    }
    return out;
  }
}

// A store in memory, for the checks. fail(n) makes the nth put from now write only half
// its bytes and then throw, as a write cut off by a crash or a full disk would.
export class MemoryStore {
  constructor() { this.map = new Map(); this.failAt = -1; }
  fail(n = 0) { this.failAt = n; }
  async get(k) { return this.map.get(k); }
  async put(k, v) {
    if (this.failAt === 0) { this.failAt = -1; this.map.set(k, v.slice(0, v.length >> 1)); throw new Error('write failed'); }
    if (this.failAt > 0) this.failAt--;
    this.map.set(k, v);
  }
  async delete(k) { this.map.delete(k); }
  async keys() { return [...this.map.keys()].sort(); }
}
