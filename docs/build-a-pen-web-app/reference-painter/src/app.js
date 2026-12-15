// Wires the painter together.
//
//   pen events --(Layer 6 input, Layer 3 mapping)--> view pixels
//              --(View.screenToDoc)----------------> document pixels
//              --(SamplePipeline: smoothing, curve)-> brush samples
//              --(BrushEngine)---------------------> stroke mask --> PaintDocument
//
//   PaintDocument.compose(dirty) --putImageData--> document canvas (off screen, full size)
//   document canvas --drawImage with the view transform--> view canvas (on screen)
//   brush outline --> overlay canvas, stacked on top, redrawn on every hover move
//
// The document canvas is never read back, and the view canvas is never written with
// putImageData, so neither needs willReadFrequently (see Performance).
import { Display } from '../../reference/src/display.js';
import { PenInput } from '../../reference/src/input.js';
import { View, tiltToAzimuthAltitude } from './view.js';
import { PaintDocument } from './document.js';
import { BrushEngine, BRUSHES } from './brushes.js';
import { SamplePipeline } from './pressure.js';

export const isEraser = s => s.pointerType === 'pen' && (s.buttons & 32) !== 0;

export class PainterApp {
  constructor({ view: viewCanvas, overlay, docWidth = 4000, docHeight = 3000, accept }) {
    this.viewCanvas = viewCanvas; this.overlay = overlay;
    this.doc = new PaintDocument(docWidth, docHeight);
    this.view = new View();
    this.brushName = 'round';
    this.brushSettings = structuredClone(BRUSHES);
    this.brush = new BrushEngine(this.doc, this.brushSettings.round);
    this.pipeline = new SamplePipeline({ curve: this.brushSettings.round.curve, positionSmoothing: 0.5, pressureSmoothing: 0.5 });
    this.color = [0.1, 0.1, 0.15];
    this.queue = []; this.history = [];          // history: recent samples for the pressure graph
    this.tool = 'paint';                          // 'paint' | 'pan' | 'pick', chosen per stroke
    this.keys = new Set();
    this.eraseMode = false;                       // erase with every input, not only the eraser end
    this.onChange = null;                         // UI refresh hook, called at most once per frame

    // Off-screen canvas holding the composited document, 8-bit, at document size.
    this.docCanvas = document.createElement('canvas');
    this.docCanvas.width = docWidth; this.docCanvas.height = docHeight;
    this.docCtx = this.docCanvas.getContext('2d', { alpha: false });
    this.scratch = new ImageData(256, 256);       // reused for every composed region

    this.display = new Display(viewCanvas);
    this.viewCtx = viewCanvas.getContext('2d', { alpha: false });
    this.overCtx = overlay.getContext('2d');
    this.ready = new Promise(resolve => {
      this.display.onResize = (w, h) => {
        overlay.width = w; overlay.height = h;
        if (!this.sized) { this.sized = true; this.fit(); resolve(); }
        else if (this.lastSize) {
          // The view changed size (a panel hidden or shown, the window resized). Keep the
          // document point that was at the centre at the centre, rather than letting the
          // picture slide.
          const c = this.view.screenToDoc(this.lastSize.w / 2, this.lastSize.h / 2), n = this.view.docToScreen(c.x, c.y);
          this.view.panBy(w / 2 - n.x, h / 2 - n.y);
        }
        this.lastSize = { w, h };
        this.viewDirty = true;
      };
    });

    // The input layer maps client coordinates with this object. It goes to view pixels
    // (Layer 3), keeps them for panning, then to document pixels through the view.
    const mapper = {
      clientToDoc: (cx, cy) => {
        const v = this.display.clientToDoc(cx, cy);
        this.lastViewPoint = v;
        return this.view.screenToDoc(v.x, v.y);
      },
    };
    this.input = new PenInput(viewCanvas, mapper, s => {
      if (s.x !== undefined) { s.vx = this.lastViewPoint.x; s.vy = this.lastViewPoint.y; }
      this.queue.push(s);
    }, null, accept);

    this.doc.markAllDirty();
    this.viewDirty = true;
    const frame = now => { this.frame(now); requestAnimationFrame(frame); };
    requestAnimationFrame(frame);
  }

  // ---- view ----------------------------------------------------------------------
  // Fit the document in the view, then snap to the nearest zoom that keeps pixels exact
  // if it is close. Start at 100% if the document fits at 100%.
  fit() {
    const W = this.viewCanvas.width, H = this.viewCanvas.height;
    const z = Math.min(1, 0.95 * Math.min(W / this.doc.width, H / this.doc.height));
    this.view.zoom = z; this.view.angle = 0; this.view.flipped = false; this.view.flippedV = false;
    this.view.panX = (W - this.doc.width * z) / 2; this.view.panY = (H - this.doc.height * z) / 2;
    this.view.snap();
    this.viewDirty = true;
  }

  // Zoom by a factor about a point in view pixels (the cursor, or the centre).
  zoomBy(factor, sx = this.viewCanvas.width / 2, sy = this.viewCanvas.height / 2) {
    let z = Math.min(64, Math.max(1 / 32, this.view.zoom * factor));
    if (Math.abs(z - Math.round(z)) < 0.02 * z) z = Math.round(z) || z;   // stick to 100%, 200%...
    this.view.setAbout(sx, sy, { zoom: z });
    this.viewDirty = true;
  }

  rotateTo(deg, sx = this.viewCanvas.width / 2, sy = this.viewCanvas.height / 2) {
    deg = ((deg + 180) % 360 + 360) % 360 - 180;           // keep it between -180° and 180°
    this.view.setAbout(sx, sy, { angle: deg * Math.PI / 180 });
    this.viewDirty = true;
  }

  flip(sx = this.viewCanvas.width / 2, sy = this.viewCanvas.height / 2) {
    this.view.setAbout(sx, sy, { flipped: !this.view.flipped });
    this.viewDirty = true;
  }

  flipVertical(sx = this.viewCanvas.width / 2, sy = this.viewCanvas.height / 2) {
    this.view.setAbout(sx, sy, { flippedV: !this.view.flippedV });
    this.viewDirty = true;
  }

  // Zoom in steps. A fixed ladder that always includes exactly 100%, so stepping in from
  // any zoom lands on round numbers and passes through 100% rather than near it.
  static ZOOM_STEPS = [1 / 32, 1 / 16, 1 / 12, 1 / 8, 1 / 6, 1 / 4, 1 / 3, 1 / 2, 2 / 3, 1, 1.5, 2, 3, 4, 6, 8, 12, 16, 24, 32, 64];
  zoomStep(direction, sx = this.viewCanvas.width / 2, sy = this.viewCanvas.height / 2) {
    const z = this.view.zoom, steps = PainterApp.ZOOM_STEPS, eps = 1e-9;
    const next = direction > 0 ? steps.find(s => s > z + eps) : [...steps].reverse().find(s => s < z - eps);
    if (next !== undefined) { this.view.setAbout(sx, sy, { zoom: next }); this.viewDirty = true; }
  }

  // Rotate by a step (15° by default) about the centre; rotateTo(0) resets.
  rotateBy(deg) { this.rotateTo(Math.round((this.view.angle * 180 / Math.PI + deg) * 1e6) / 1e6); }

  zoomTo100(sx = this.viewCanvas.width / 2, sy = this.viewCanvas.height / 2) {
    this.view.setAbout(sx, sy, { zoom: 1 });
    this.viewDirty = true;
  }

  // ---- brush ---------------------------------------------------------------------
  selectBrush(name) {
    if (this.stroke) return;
    this.brushName = name;
    this.brush = new BrushEngine(this.doc, this.brushSettings[name]);
  }

  // The engine and settings used for one stroke. The pen's eraser end always uses the
  // Eraser brush while it touches; the chosen brush is untouched and back for the next
  // stroke. Otherwise the chosen brush, painting or (in erase mode) erasing.
  #strokeEngine(s) {
    if (isEraser(s) && this.brushName !== 'eraser')
      return { engine: new BrushEngine(this.doc, this.brushSettings.eraser), settings: this.brushSettings.eraser, erase: true };
    const st = this.settings;
    return { engine: this.brush, settings: st, erase: !!st.erase || this.eraseMode || isEraser(s) };
  }
  get settings() { return this.brushSettings[this.brushName]; }
  setBrush(values) { Object.assign(this.settings, values); this.brush.set(values); }

  // ---- per frame -----------------------------------------------------------------
  frame(now = performance.now()) {
    let hover = null;
    for (const s of this.queue) this.#handle(s), hover = s;
    this.queue.length = 0;
    this.stroke?.tick(now);
    this.present();
    if (hover !== null || this.overlayDirty) this.#drawOutline(hover ?? this.lastHover);
    if (hover) this.lastHover = hover;
    this.onChange?.();
  }

  #handle(s) {
    const p = s.phase;
    if (p === 'd') {
      // What this contact does is decided when it starts: pan with space held, pick a
      // color with Alt held, otherwise paint (or erase, with the eraser end).
      this.tool = this.keys.has(' ') ? 'pan' : this.keys.has('Alt') ? 'pick' : 'paint';
      this.panFrom = { x: s.vx, y: s.vy };
    }
    if (this.tool === 'pan' && (p === 'd' || p === 'm')) {
      this.view.panBy(s.vx - this.panFrom.x, s.vy - this.panFrom.y);
      this.panFrom = { x: s.vx, y: s.vy };
      this.viewDirty = true;
      return;
    }
    if (this.tool === 'pick' && (p === 'd' || p === 'm')) {
      const c = this.doc.colorAt(s.x, s.y);
      if (c) this.color = c.map(v => v / 255);
      return;
    }
    if (p === 'd') {
      const { engine, settings, erase } = this.#strokeEngine(s);
      this.stroke = engine;
      this.pipeline.curve = settings.curve;          // this brush's own pressure curve
      this.pipeline.begin();
      this.history.push({ start: true });
      engine.begin(this.#process(s), { color: this.color, erase });
    } else if (!this.stroke) {
      return;
    } else if (p === 'm') {
      this.stroke.add(this.#process(s));
    } else if (p === 'u') {
      if (this.tool === 'paint') {
        // The release sample is a contact point only if it still has pressure (Layer 6).
        if (s.pressure > 0) this.stroke.add(this.#process(s));
        for (const c of this.pipeline.catchUp()) this.stroke.add(c);
        this.stroke.end();
      }
      this.stroke = null;
      this.tool = 'paint';
    } else if (p === 'c') {
      this.stroke.cancel(); this.stroke = null; this.tool = 'paint';
    }
  }

  // One raw sample -> the sample the brush draws: tilt turned into document space,
  // then pressure smoothing, the curve and position smoothing.
  #process(s) {
    const { azimuth, altitude } = tiltToAzimuthAltitude(s.tiltX ?? 0, s.tiltY ?? 0);
    const t = { ...s, azimuth: this.view.screenAngleToDoc(azimuth), altitude };
    // A mouse reports 0.5 whenever a button is down: that is "no pressure", so draw at full.
    if (s.pointerType === 'mouse') t.pressure = 1;
    const out = this.pipeline.push(t);
    this.history.push({ raw: out.rawPressure, smoothed: out.smoothedPressure, out: out.pressure });
    if (this.history.length > 600) this.history.splice(0, this.history.length - 600);
    return out;
  }

  // ---- presenting ----------------------------------------------------------------
  // 1. Compose the dirty document region into the document canvas, in 256 x 256 pieces
  //    through one reused ImageData.
  // 2. Draw the document into the view: the whole view when the view changed, otherwise
  //    only the screen area the dirty region covers (clipped), which keeps a frame
  //    cheap while drawing on a large, zoomed-out document.
  present() {
    const d = this.doc.takeDirty();
    if (d) {
      for (let y = d.y0; y < d.y1; y += 256) for (let x = d.x0; x < d.x1; x += 256) {
        const r = { x0: x, y0: y, x1: Math.min(d.x1, x + 256), y1: Math.min(d.y1, y + 256) };
        this.doc.compose(r, this.scratch);
        this.docCtx.putImageData(this.scratch, r.x0, r.y0, 0, 0, r.x1 - r.x0, r.y1 - r.y0);
      }
    }
    if (this.viewDirty) { this.viewDirty = false; this.#drawView(null); this.overlayDirty = true; }
    else if (d) this.#drawView(d);
  }

  #drawView(region) {
    const ctx = this.viewCtx, W = this.viewCanvas.width, H = this.viewCanvas.height;
    ctx.save();
    if (region) {
      // The dirty document rectangle's corners on screen, as a bounding box.
      const pts = [[region.x0, region.y0], [region.x1, region.y0], [region.x0, region.y1], [region.x1, region.y1]]
        .map(([x, y]) => this.view.docToScreen(x, y));
      const x0 = Math.floor(Math.min(...pts.map(p => p.x))) - 1, y0 = Math.floor(Math.min(...pts.map(p => p.y))) - 1;
      const x1 = Math.ceil(Math.max(...pts.map(p => p.x))) + 1, y1 = Math.ceil(Math.max(...pts.map(p => p.y))) + 1;
      ctx.beginPath(); ctx.rect(x0, y0, x1 - x0, y1 - y0); ctx.clip();
      this.lastRedraw = { x0, y0, x1, y1 };
    } else {
      this.lastRedraw = { x0: 0, y0: 0, x1: W, y1: H };
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = this.surround ?? '#8a8a90';   // the area around the picture; an app's theme can set it
    ctx.fillRect(0, 0, W, H);
    ctx.setTransform(...this.view.transform());
    ctx.imageSmoothingEnabled = this.view.smoothing();
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(this.docCanvas, 0, 0);
    ctx.restore();
  }

  // The brush outline, in view pixels, on its own canvas. Its size is what the next dab
  // would be: at full pressure while hovering, scaled by the zoom.
  #drawOutline(s) {
    this.overlayDirty = false;
    const ctx = this.overCtx;
    ctx.clearRect(0, 0, this.overlay.width, this.overlay.height);
    if (!s || s.phase === 'x' || s.phase === 'c' || s.vx === undefined || this.tool === 'pan') return;
    const st = this.settings;
    const d = Math.max(st.minWidth, st.size) * this.view.zoom;
    ctx.beginPath();
    ctx.arc(s.vx, s.vy, Math.max(1, d / 2), 0, 2 * Math.PI);
    ctx.lineWidth = Math.max(1, devicePixelRatio);
    ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.stroke();
    ctx.lineWidth = Math.max(1, devicePixelRatio) / 2;
    ctx.strokeStyle = 'rgba(0,0,0,0.9)'; ctx.stroke();
  }

  // ---- export --------------------------------------------------------------------
  // The document canvas already holds the composite at full size, so export is a copy
  // of it. Recompose all of it first: a committed stroke is not recomposed (it looks the
  // same), so the canvas can hold the live stroke's values, up to 2/255 away.
  exportPng() {
    this.doc.markAllDirty();
    this.present();
    return new Promise(resolve => this.docCanvas.toBlob(resolve, 'image/png'));
  }
}
