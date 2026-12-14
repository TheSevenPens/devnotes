// Layer 3, another presentation: the tablet app for a 13-inch pen display. No keyboard.
// Touch presses on-screen buttons and drags sliders (never draws); the pen draws. Buttons
// along the left edge, under the left hand, can be HELD while the right hand draws. A
// different layout, a different view, and different events, on the same interaction model.

export class TabletShell {
  constructor(app) {
    this.app = app;
    this.widgets = {};
    app.subscribe(s => { this.widgets.sizeDial = s.brush.size; this.widgets.colourDot = s.brush.colour; this.widgets.toolRail = s.tool; });
    // The rail of buttons down the left edge: tap buttons run a command; hold buttons hold
    // a modifier for as long as the finger stays on them.
    this.rail = {
      brush: { tap: 'tool.brush' }, eraser: { tap: 'tool.eraser' }, undo: { tap: 'edit.undo' }, redo: { tap: 'edit.redo' },
      'hold-eyedropper': { hold: 'eyedropper' }, 'hold-eraser': { hold: 'eraser' },
      bigger: { tap: 'brush.size.bigger' }, smaller: { tap: 'brush.size.smaller' },
    };
    this.canvas = { left: 120, top: 0 };
  }
  toDoc(e) {
    const v = this.app.state.view;
    return { x: (e.x - this.canvas.left - v.panX) / v.zoom, y: (e.y - this.canvas.top - v.panY) / v.zoom, p: e.pressure ?? 1, t: e.t };
  }
  touch(e) {
    const b = this.rail[e.button];
    if (!b) return;
    if (b.tap && e.type === 'down') this.app.run(b.tap);
    if (b.hold) e.type === 'down' ? this.app.hold(b.hold, `touch:${e.id}`) : this.app.release(b.hold, `touch:${e.id}`);
  }
  dial(value) { this.app.run('brush.size.set', { size: value }); }
  pen(e) {
    const p = this.toDoc(e);
    if (e.type === 'down') this.app.penDown(p); else if (e.type === 'move') this.app.penMove(p); else this.app.penUp();
  }
}
