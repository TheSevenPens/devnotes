// Layer 3, a presentation: the desktop app. It turns keys, mouse and pen events on its own
// layout into the interaction model's intents. Here events are plain objects, so the
// checks can drive it; in an app they come from the platform (DOM events, WinPenKit).
// It keeps no state of its own except what it needs to tell a tap from a hold.

export class DesktopShell {
  constructor(app, { canvasLeft = 300, canvasTop = 40 } = {}) {
    Object.assign(this, { app, canvasLeft, canvasTop });
    this.keyDownAt = new Map();
    // Widgets read the state; they never keep their own copy.
    this.widgets = {};
    app.subscribe(s => { this.widgets.sizeSlider = s.brush.size; this.widgets.colourSwatch = s.brush.colour; this.widgets.toolButton = s.tool; });
    this.keymap = { '[': 'brush.size.smaller', ']': 'brush.size.bigger', 'b': 'tool.brush', 'ctrl+z': 'edit.undo', 'ctrl+shift+z': 'edit.redo' };
  }
  // Screen to document, through this shell's own layout and the view.
  toDoc(e) {
    const v = this.app.state.view;
    return { x: (e.x - this.canvasLeft - v.panX) / v.zoom, y: (e.y - this.canvasTop - v.panY) / v.zoom, p: e.pressure ?? 1, t: e.t };
  }
  key(e) {
    const k = (e.ctrl ? 'ctrl+' : '') + (e.shift ? 'shift+' : '') + e.key.toLowerCase();
    if (e.type === 'down') {
      if (e.key === 'Alt') return this.app.hold('eyedropper', 'key:Alt');
      if (e.key.toLowerCase() === 'e') { this.keyDownAt.set('e', e.t); return this.app.hold('eraser', 'key:E'); }
      if (this.keymap[k]) this.app.run(this.keymap[k]);
    } else {
      if (e.key === 'Alt') return this.app.release('eyedropper', 'key:Alt');
      if (e.key.toLowerCase() === 'e') {
        // Tap (under 250 ms): switch to the eraser and stay. Hold: it was only while held.
        this.app.release('eraser', 'key:E');
        if (e.t - this.keyDownAt.get('e') < 250) this.app.run('tool.eraser');
      }
    }
  }
  slider(value) { this.app.run('brush.size.set', { size: value }); }
  pen(e) {
    const p = this.toDoc(e);
    if (e.type === 'down') this.app.penDown(p); else if (e.type === 'move') this.app.penMove(p); else this.app.penUp();
  }
}
