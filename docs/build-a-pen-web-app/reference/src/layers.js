// Layer 2: layers and compositing.
//
//   background  opaque paper colour
//   paint       finished strokes
//   stroke      the stroke being drawn; merged into paint when it ends
//   overlay     things that are not paint: the brush outline, debug marks
//
// The composite is rebuilt only inside the dirty rectangle.
import { Surface, Rect } from './surface.js';

export class LayerStack {
  constructor(width, height, paper = [1, 1, 1, 1]) {
    this.width = width; this.height = height; this.paper = paper;
    this.paint = new Surface(width, height);
    this.stroke = new Surface(width, height);
    this.overlay = new Surface(width, height);
    this.composite = new Surface(width, height);
    this.strokeOpacity = 1;
    this.dirty = new Rect(0, 0, width, height);
  }

  // Viewport policy: the document grows to cover the canvas and never shrinks. Existing
  // pixels keep their document coordinates (anchored top-left). Newly exposed space is
  // empty paper and can be drawn on. Because one document pixel is one device pixel,
  // after a display-scale change existing work keeps its pixel size, so it looks
  // larger or smaller on screen; zoom is left to a view transform, which this does not have.
  grow(width, height) {
    if (width <= this.width && height <= this.height) return false;
    for (const k of ['paint', 'stroke', 'overlay', 'composite']) this[k] = this[k].grownTo(width, height);
    this.width = this.paint.width; this.height = this.paint.height;
    this.dirty = new Rect(0, 0, this.width, this.height);
    return true;
  }

  markDirty(rect) { if (rect && !rect.isEmpty) this.dirty = this.dirty.union(rect); }

  // Merge the stroke layer into paint at the stroke's opacity, then clear it.
  commitStroke(rect) {
    this.paint.compositeFrom(this.stroke, rect, this.strokeOpacity);
    this.stroke.clear(rect);
    this.markDirty(rect);
  }

  // Rebuild the composite in the dirty rectangle and return that rectangle.
  compose() {
    const r = this.dirty.clampTo(this.width, this.height);
    this.dirty = Rect.empty();
    if (r.isEmpty) return r;
    this.composite.clear(r);
    this.composite.fillRect(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0, this.paper);
    this.composite.compositeFrom(this.paint, r);
    this.composite.compositeFrom(this.stroke, r, this.strokeOpacity);
    this.composite.compositeFrom(this.overlay, r);
    return r;
  }
}
