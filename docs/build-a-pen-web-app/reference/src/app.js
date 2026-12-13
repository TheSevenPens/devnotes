// Wires the layers together. Kept small on purpose: each layer is usable without it.
import { Rect } from './surface.js';
import { LayerStack } from './layers.js';
import { Display } from './display.js';
import { BrushEngine, curves } from './brush.js';
import { PenInput } from './input.js';
import { parseStrokeCsv, toStrokeCsv } from './recording.js';

export class PenApp {
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.display = new Display(canvas, options);
    this.queue = [];
    this.recording = [];
    this.lastStroke = [];
    this.outline = Rect.empty();
    this.ready = new Promise(resolve => {
      this.display.onResize = (w, h) => {
        // Created at the first size, then grown to cover the canvas whenever it gets
        // bigger. See LayerStack.grow for the policy.
        if (!this.layers) {
          this.layers = new LayerStack(w, h);
          this.brush = new BrushEngine(this.layers);
          resolve();
        } else {
          this.layers.grow(w, h);
        }
        this.layers.markDirty(new Rect(0, 0, w, h));
      };
    });
    this.input = new PenInput(canvas, this.display, s => this.queue.push(s), null, options.accept);
    const frame = () => { this.drain(); requestAnimationFrame(frame); };
    requestAnimationFrame(frame);
  }

  drain() {
    if (!this.layers) return;
    let hover = null;
    for (const s of this.queue) {
      if (s.phase === 'd') { this.recording = [s]; this.brush.begin(s); }
      else if (s.phase === 'm') { this.recording.push(s); this.brush.add(s); }
      else if (s.phase === 'u') { this.recording.push(s); this.brush.end(s); this.lastStroke = this.recording; }
      else if (s.phase === 'c') { this.recording = []; this.brush.cancel(); }
      // 'x': the pointer left while hovering; only the preview changes.
      hover = s;
    }
    this.queue.length = 0;
    if (hover) this.#drawOutline(hover);
    this.display.present(this.layers.composite, this.layers.compose());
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
