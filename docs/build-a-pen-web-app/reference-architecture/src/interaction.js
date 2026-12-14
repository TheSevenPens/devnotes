// Layer 2, the interaction model: everything about HOW the artist works that is not about
// what it looks like. The chosen tool, brush and colour; the commands; which modifiers are
// held; what a pen stroke does with the current tool. It reads no keys, no touches, no
// screen positions and no clock of its own: shells (layer 3) turn those into intents, and
// pass in times and document coordinates.
//
// Three rules make a second user interface possible:
//   1. Every action is a COMMAND, with an id, run the same way from a key, a menu, a button
//      or a gesture.
//   2. The state has ONE owner, here. Widgets show it and ask commands to change it; they
//      never keep their own copy (a brush size held by a slider is lost to the other shell).
//   3. Modifiers are HELD BY SOURCES, not read from the keyboard. "Eyedropper while held"
//      can be held by Alt, by an on-screen button under the left hand, or by a pen button;
//      it stays held until every source that holds it lets go.

export class Interaction {
  constructor(doc) {
    this.doc = doc;
    this.state = { tool: 'brush', previousTool: null, brush: { size: 12, colour: '#202020' }, view: { zoom: 1, panX: 0, panY: 0 } };
    this.held = new Map();          // modifier -> set of sources holding it
    this.listeners = new Set();
    this.stroke = null;
    this.commands = new Map(Object.entries({
      'tool.brush': () => this.set({ tool: 'brush' }),
      'tool.eraser': () => this.set({ tool: 'eraser' }),
      'tool.eyedropper': () => this.set({ tool: 'eyedropper' }),
      'brush.size.set': ({ size }) => this.setBrush({ size: Math.max(1, Math.min(500, Math.round(size))) }),
      'brush.size.bigger': () => this.setBrush({ size: Math.max(this.state.brush.size + 1, Math.round(this.state.brush.size * 1.12)) }),
      'brush.size.smaller': () => this.setBrush({ size: Math.max(1, Math.min(this.state.brush.size - 1, Math.round(this.state.brush.size / 1.12))) }),
      'colour.set': ({ colour }) => this.setBrush({ colour }),
      'edit.undo': () => { this.doc.undo(); this.emit(); },
      'edit.redo': () => { this.doc.redo(); this.emit(); },
      'view.zoom.set': ({ zoom }) => this.set({ view: { ...this.state.view, zoom } }),
    }));
  }

  // ---- state, with one owner -------------------------------------------------------------
  subscribe(fn) { this.listeners.add(fn); fn(this.state); return () => this.listeners.delete(fn); }
  emit() { for (const fn of this.listeners) fn(this.state); }
  set(patch) { this.state = { ...this.state, ...patch }; this.emit(); }
  setBrush(patch) { this.set({ brush: { ...this.state.brush, ...patch } }); }

  // ---- commands ------------------------------------------------------------------------------
  run(id, args = {}) {
    const c = this.commands.get(id);
    if (!c) throw new Error(`no command ${id}`);
    c(args);
  }

  // ---- modifiers, held by sources -------------------------------------------------------------
  hold(modifier, source) { if (!this.held.has(modifier)) this.held.set(modifier, new Set()); this.held.get(modifier).add(source); this.emit(); }
  release(modifier, source) { this.held.get(modifier)?.delete(source); this.emit(); }
  isHeld(modifier) { return (this.held.get(modifier)?.size ?? 0) > 0; }
  // The tool a pen stroke uses now: a held modifier wins over the chosen tool.
  effectiveTool() {
    if (this.isHeld('eyedropper')) return 'eyedropper';
    if (this.isHeld('eraser')) return 'eraser';
    return this.state.tool;
  }

  // ---- the pen, in document coordinates ---------------------------------------------------------
  penDown(p) {
    const tool = this.effectiveTool();
    if (tool === 'eyedropper') { this.setBrush({ colour: this.doc.colourAt(p.x, p.y) }); this.stroke = null; return; }
    this.stroke = { tool, points: [p] };
  }
  penMove(p) { if (this.stroke) this.stroke.points.push(p); }
  penUp() {
    const s = this.stroke; this.stroke = null;
    if (!s) return;
    if (s.tool === 'brush') this.doc.addMark({ points: s.points, size: this.state.brush.size, colour: this.state.brush.colour });
    else if (s.tool === 'eraser') this.doc.eraseMarksAlong(s.points, this.state.brush.size / 2);
    this.emit();
  }
}
