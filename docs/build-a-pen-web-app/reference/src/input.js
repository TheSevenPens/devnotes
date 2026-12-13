// Layer 6: live pen input from pointer events.
//
// Samples are queued as they arrive and drawn once per animation frame. Nothing
// is drawn inside an event handler.
//
// Policy:
// * Accepted pointer types: pen and mouse (left button only) by default. Touch is
//   ignored, so a palm or finger cannot start a stroke or move the brush preview.
//   isPrimary is not enough for this: it is decided per pointer type, so a pen and a
//   touch can both be primary at once.
// * One stroke at a time. While a stroke is active, events from every other pointer
//   are ignored.
// * pointercancel, or losing pointer capture before pointerup, cancels the stroke:
//   its ink is discarded and the cancel event adds no position. Input is then idle,
//   ready for a fresh stroke.

export class PenInput {
  constructor(canvas, display, onSample, onPredicted = null, accept = {}) {
    this.canvas = canvas; this.display = display;
    this.onSample = onSample; this.onPredicted = onPredicted;
    this.accept = { pen: true, mouse: true, touch: false, ...accept };
    this.activePointer = null;
    this.t0 = null;

    // Without this the browser may pan, zoom or select instead of delivering moves.
    canvas.style.touchAction = 'none';
    canvas.addEventListener('pointerdown', e => this.#down(e));
    canvas.addEventListener('pointermove', e => this.#move(e));
    canvas.addEventListener('pointerup', e => this.#up(e));
    canvas.addEventListener('pointercancel', e => this.#cancel(e));
    canvas.addEventListener('lostpointercapture', e => this.#cancel(e));
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    canvas.addEventListener('selectstart', e => e.preventDefault());
  }

  #accepted(e) { return this.accept[e.pointerType] === true; }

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
    if (this.activePointer !== null || !this.#accepted(e)) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;      // left button only
    this.activePointer = e.pointerId;
    // Keep receiving moves when the pen leaves the canvas mid-stroke. Script-made events
    // have no active pointer, and capture throws for them; the stroke still works without it.
    try { this.canvas.setPointerCapture(e.pointerId); } catch { /* synthetic event */ }
    this.t0 = null;
    this.onSample(this.#sample(e, 'd'));
  }

  #move(e) {
    const drawing = this.activePointer !== null;
    if (drawing ? e.pointerId !== this.activePointer : !this.#accepted(e)) return;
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

  // lostpointercapture also fires after a normal pointerup; by then activePointer is
  // null and this does nothing.
  #cancel(e) {
    if (e.pointerId !== this.activePointer) return;
    this.activePointer = null;
    this.onSample({ phase: 'c', pointerType: e.pointerType });
  }
}
