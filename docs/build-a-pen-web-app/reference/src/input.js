// Layer 6: live pen input from pointer events.
//
// Samples are queued as they arrive and drawn once per animation frame.
//
// Policy:
// * Accepted pointer types: pen and mouse by default. Touch is ignored, so a palm or
//   finger cannot start a stroke or move the brush preview. isPrimary is not enough
//   for this: it is decided per pointer type, so a pen and a touch can both be primary.
// * One pointer at a time while drawing. A pointer that is in contact owns the input
//   until its stroke ends; events from every other pointer are ignored meanwhile.
//   While nothing is drawing, any accepted pointer may hover and move the preview.
//   (Locking ownership on hover was a bug: a mouse resting over the canvas kept it,
//   because Windows sends no pointerleave for the mouse when a pen takes over the
//   cursor, and the pen was then ignored.)
// * Contact is decided on every sample, not by pointerdown/pointerup. A barrel button
//   pressed while hovering fires pointerdown with no contact; a tip can touch while
//   only the barrel bit is set; a tip can lift and touch again with no pointerup
//   (chorded buttons). So each sample is classified, and a stroke starts ('d'),
//   continues ('m') or ends ('u') when contact changes.
//     pen:   tip bit (1) or eraser bit (32), or pressure > 0. The pressure fallback is
//            for pens only: a Wacom pen in Chromium was measured touching with only the
//            barrel bit (2) set.
//     mouse: left button (bit 1). Mouse pressure is 0.5 whenever a button is down, so
//            pressure says nothing about contact for a mouse.
// * pointercancel, or losing pointer capture while in contact, cancels the stroke: its
//   ink is discarded and the event adds no position.
// * Leaving the canvas while hovering ends ownership and removes the preview ('x').

export function inContact(ev) {
  if (ev.pointerType === 'pen') return (ev.buttons & 1) !== 0 || (ev.buttons & 32) !== 0 || ev.pressure > 0;
  return (ev.buttons & 1) !== 0;
}

export class PenInput {
  constructor(canvas, display, onSample, onPredicted = null, accept = {}) {
    this.canvas = canvas; this.display = display;
    this.onSample = onSample; this.onPredicted = onPredicted;
    this.accept = { pen: true, mouse: true, touch: false, ...accept };
    this.owner = null;          // pointerId that owns the input, hovering or drawing
    this.drawing = false;       // owner is in contact and a stroke is open
    this.t0 = null;

    // Without this the browser may pan, zoom or select instead of delivering moves.
    canvas.style.touchAction = 'none';
    canvas.addEventListener('pointerdown', e => this.#down(e));
    canvas.addEventListener('pointermove', e => this.#move(e));
    canvas.addEventListener('pointerup', e => this.#up(e));
    canvas.addEventListener('pointercancel', e => this.#cancel(e));
    canvas.addEventListener('lostpointercapture', e => this.#cancel(e));
    canvas.addEventListener('pointerleave', e => this.#leave(e));
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    canvas.addEventListener('selectstart', e => e.preventDefault());
  }

  // Kept for tests and callers that read it: the pointer of the open stroke, or null.
  get activePointer() { return this.drawing ? this.owner : null; }

  #accepted(e) { return this.accept[e.pointerType] === true; }

  // While a stroke is open, only its pointer counts. Otherwise the latest accepted
  // pointer to report becomes the owner.
  #owns(e) {
    if (this.drawing) return e.pointerId === this.owner;
    if (!this.#accepted(e)) return false;
    this.owner = e.pointerId;
    return true;
  }

  #sample(ev, phase) {
    const p = this.display.clientToDoc(ev.clientX, ev.clientY);
    if (this.t0 === null) this.t0 = ev.timeStamp;
    return {
      x: p.x, y: p.y,
      pressure: ev.pressure,
      t: (ev.timeStamp - this.t0) * 1000,           // ms -> us, from the first sample of the stroke
      tiltX: ev.tiltX ?? 0, tiltY: ev.tiltY ?? 0, twist: ev.twist ?? 0,
      buttons: ev.buttons, pointerType: ev.pointerType, phase,
    };
  }

  // Classify one sample and emit d / m / u / h.
  #step(ev) {
    const c = inContact(ev);
    if (c && !this.drawing) { this.drawing = true; this.t0 = null; this.onSample(this.#sample(ev, 'd')); }
    else if (c) this.onSample(this.#sample(ev, 'm'));
    else if (this.drawing) { this.drawing = false; this.onSample(this.#sample(ev, 'u')); }
    else this.onSample(this.#sample(ev, 'h'));
  }

  #down(e) {
    if (!this.#owns(e)) return;
    // Keep receiving moves when the pen leaves the canvas mid-stroke. Script-made events
    // have no active pointer, and capture throws for them; the stroke still works without it.
    try { this.canvas.setPointerCapture(e.pointerId); } catch { /* synthetic event */ }
    this.#step(e);
  }

  #move(e) {
    if (!this.#owns(e)) return;
    // One pointermove can stand for several hardware reports. Untrusted (script-made)
    // events and some browsers give an empty list, so fall back to the event itself.
    // Each coalesced sample is classified in order, so contact can change inside a batch.
    let list = e.getCoalescedEvents?.() ?? [];
    if (list.length === 0) list = [e];
    for (const ev of list) this.#step(ev);
    if (this.drawing && this.onPredicted) {
      const predicted = e.getPredictedEvents?.() ?? [];
      this.onPredicted(predicted.map(ev => this.#sample(ev, 'p')));
    }
  }

  // pointerup: the pointer's last button was released. A pen is usually still hovering;
  // ownership ends and the next accepted pointer to arrive takes it.
  #up(e) {
    if (e.pointerId !== this.owner) return;
    if (this.drawing) { this.drawing = false; this.onSample(this.#sample(e, 'u')); }
    this.owner = null;
  }

  // lostpointercapture also fires after a normal pointerup; by then the pointer is no
  // longer drawing and this only releases ownership.
  #cancel(e) {
    if (e.pointerId !== this.owner) return;
    if (this.drawing) { this.drawing = false; this.onSample({ phase: 'c', pointerType: e.pointerType }); }
    this.owner = null;
  }

  #leave(e) {
    if (e.pointerId !== this.owner || this.drawing) return;   // captured strokes continue outside
    this.owner = null;
    this.onSample({ phase: 'x', pointerType: e.pointerType });
  }
}
