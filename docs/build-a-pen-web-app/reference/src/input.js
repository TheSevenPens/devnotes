// Layer 6: live pen input from pointer events.
//
// Samples are queued as they arrive and drawn once per animation frame. Nothing
// is drawn inside an event handler.

export class PenInput {
  constructor(canvas, display, onSample, onPredicted = null) {
    this.canvas = canvas; this.display = display;
    this.onSample = onSample; this.onPredicted = onPredicted;
    this.activePointer = null;
    this.t0 = null;

    // Without this the browser may pan, zoom or select instead of delivering moves.
    canvas.style.touchAction = 'none';
    canvas.addEventListener('pointerdown', e => this.#down(e));
    canvas.addEventListener('pointermove', e => this.#move(e));
    canvas.addEventListener('pointerup', e => this.#up(e));
    canvas.addEventListener('pointercancel', e => this.#up(e));
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    canvas.addEventListener('selectstart', e => e.preventDefault());
  }

  #sample(ev, phase) {
    const p = this.display.clientToDoc(ev.clientX, ev.clientY);
    if (this.t0 === null) this.t0 = ev.timeStamp;
    return {
      x: p.x, y: p.y,
      pressure: ev.pressure,
      t: (ev.timeStamp - this.t0) * 1000,           // ms -> us, from the first sample seen
      tiltX: ev.tiltX ?? 0, tiltY: ev.tiltY ?? 0, twist: ev.twist ?? 0,
      buttons: ev.buttons, pointerType: ev.pointerType, phase,
    };
  }

  #down(e) {
    if (!e.isPrimary || this.activePointer !== null) return;
    this.activePointer = e.pointerId;
    // Keep receiving moves when the pen leaves the canvas mid-stroke. Script-made events
    // have no active pointer, and capture throws for them; the stroke still works without it.
    try { this.canvas.setPointerCapture(e.pointerId); } catch { /* synthetic event */ }
    this.t0 = null;
    this.onSample(this.#sample(e, 'd'));
  }

  #move(e) {
    if (!e.isPrimary) return;
    const drawing = this.activePointer === e.pointerId;
    // One pointermove can stand for several hardware reports. Untrusted (script-made)
    // events and some browsers give an empty list, so fall back to the event itself.
    let list = e.getCoalescedEvents?.() ?? [];
    if (list.length === 0) list = [e];
    for (const ev of list) this.onSample(this.#sample(ev, drawing ? 'm' : 'h'));
    if (drawing && this.onPredicted) {
      const predicted = e.getPredictedEvents?.() ?? [];
      this.onPredicted(predicted.map(ev => this.#sample(ev, 'p')));
    }
  }

  #up(e) {
    if (e.pointerId !== this.activePointer) return;
    this.activePointer = null;
    this.onSample(this.#sample(e, 'u'));
  }
}
