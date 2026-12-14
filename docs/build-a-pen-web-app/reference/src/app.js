// Wires the layers together. Kept small on purpose: each layer is usable without it.
import { Rect } from './surface.js';
import { LayerStack } from './layers.js';
import { Display } from './display.js';
import { BrushEngine, curves } from './brush.js';
import { PenInput } from './input.js';
import { parseStrokeCsv, toStrokeCsv } from './recording.js';

export const ERASER_COLOR = [0.85, 0.1, 0.1, 1];
export const isEraser = s => s.pointerType === 'pen' && (s.buttons & 32) !== 0;

export class PenApp {
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.display = new Display(canvas, options);
    this.queue = [];
    this.recording = [];
    this.lastStroke = [];
    this.outline = Rect.empty();
    this.predicted = []; this.ahead = Rect.empty();   // predicted points, drawn ahead on the overlay only
    this.onReadout = null;          // called at most once per frame with the latest pen state
    this.readout = { sample: null, state: 'no input yet', received: 0, perSecond: 0, since: performance.now() };
    this.ready = new Promise(resolve => {
      this.display.onResize = (w, h) => {
        // Created at the first size, then grown to cover the canvas whenever it gets
        // bigger. See LayerStack.grow for the policy.
        if (!this.layers) {
          this.layers = new LayerStack(w, h);
          this.brush = new BrushEngine(this.layers);
          this.inkColor = this.brush.color;
          resolve();
        } else {
          this.layers.grow(w, h);
        }
        this.layers.markDirty(new Rect(0, 0, w, h));
      };
    });
    // Predicted points (getPredictedEvents) are where the browser expects the pen to go. They
    // are drawn ahead of the stroke on the overlay, and never become samples, recording or
    // paint; the next real samples replace them, and lifting or cancelling removes them.
    this.input = new PenInput(canvas, this.display, s => this.queue.push(s), p => { this.predicted = p; }, options.accept);
    const frame = () => { this.drain(); requestAnimationFrame(frame); };
    requestAnimationFrame(frame);
  }

  drain() {
    if (!this.layers) return;
    let hover = null;
    for (const s of this.queue) {
      if (s.phase === 'd') {
        // Tip or eraser is decided when the stroke starts. The eraser end of a pen is still
        // pointerType "pen"; it is told apart by the eraser bit (32) in buttons. The
        // reference does not erase (a real eraser removes paint from a layer); it draws
        // eraser strokes in red, so detection is visible and testable.
        this.brush.set({ color: isEraser(s) ? ERASER_COLOR : this.inkColor });
        this.recording = [s]; this.brush.begin(s);
      }
      else if (s.phase === 'm') { this.recording.push(s); this.brush.add(s); }
      else if (s.phase === 'u') { this.recording.push(s); this.brush.end(s); this.lastStroke = this.recording; }
      else if (s.phase === 'c') { this.recording = []; this.brush.cancel(); }
      // 'x': the pointer left while hovering; only the preview changes.
      hover = s;
    }
    this.#updateReadout(this.queue);
    this.queue.length = 0;
    if (hover) this.#drawOutline(hover);
    this.#drawAhead();
    this.display.present(this.layers.composite, this.layers.compose());
  }

  // Readout bar state: the latest sample with values, and the received sample rate.
  // Updated once per frame from the queue, never per event, so the DOM is touched at
  // most once per frame.
  #updateReadout(samples) {
    const r = this.readout;
    for (const s of samples) {
      if (s.x !== undefined) { r.sample = s; r.received++; }
      r.state = { d: 'touching', m: 'touching', u: 'lifted', h: 'hovering', c: 'cancelled', x: 'left the canvas' }[s.phase] ?? r.state;
      if (s.phase === 'd') r.tool = isEraser(s) ? 'eraser' : 'tip';
      if (s.phase === 'h' || s.phase === 'x') r.tool = '';
    }
    const now = performance.now();
    if (now - r.since >= 1000) { r.perSecond = r.received * 1000 / (now - r.since); r.received = 0; r.since = now; }
    if (samples.length || now - r.since < 20) this.onReadout?.(r);
  }

  // Brush outline on the overlay: what the next dab would look like.
  #drawOutline(s) {
    const ov = this.layers.overlay;
    ov.clear(this.outline);
    this.layers.markDirty(this.outline);
    if (s.phase === 'u' || s.phase === 'c' || s.phase === 'x') { this.outline = Rect.empty(); return; }
    const d = this.brush.diameterFor(s.phase === 'h' ? 1 : s.pressure);
    this.outline = ov.strokeCircle(s.x, s.y, d / 2, 1, [0.2, 0.5, 1, 0.9]);
    this.layers.markDirty(this.outline);
  }

  // The predicted path, as a faint line ahead of the stroke, on the overlay. Gone as soon as
  // the stroke ends or is cancelled: a prediction must never outlive the stroke it belongs to.
  #drawAhead() {
    const ov = this.layers.overlay;
    ov.clear(this.ahead); this.layers.markDirty(this.ahead); this.ahead = Rect.empty();
    const live = this.brush.active;
    if (live && this.predicted.length) {
      for (const p of this.predicted) this.ahead = this.ahead.union(ov.strokeCircle(p.x, p.y, 2, 1, [0.2, 0.5, 1, 0.5]));
      this.layers.markDirty(this.ahead);
    }
    if (!live) this.predicted = [];
  }

  // Clear also abandons the stroke in progress: queued samples are dropped, the open
  // stroke is cancelled, and later moves and the release of that stroke draw nothing
  // (the engine ignores add/end while no stroke is open).
  clear() {
    this.queue.length = 0;
    this.brush.cancel();
    this.recording = [];
    this.layers.paint.clear();
    this.layers.markDirty(new Rect(0, 0, this.layers.width, this.layers.height));
  }

  replayCsv(text) {
    const { samples } = parseStrokeCsv(text, { fitTo: this.layers });
    this.brush.playStroke(samples);
    this.lastStroke = samples;
  }

  lastStrokeCsv() {
    return toStrokeCsv(this.lastStroke, [
      `Recorded ${new Date().toISOString()} in ${navigator.userAgent}`,
      `devicePixelRatio: ${devicePixelRatio}`,
      `pointerType: ${this.lastStroke[0]?.pointerType ?? 'unknown'}`,
    ]);
  }
}

export { curves };
