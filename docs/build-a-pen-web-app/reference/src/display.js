// Layer 3: the display canvas and coordinate mapping.
//
// The canvas's backing store is sized to the exact number of device pixels its
// CSS box covers, and the document is drawn into it at 1:1. One document pixel
// is one device pixel, at any browser zoom and any OS display scale.

export class Display {
  constructor(canvas, { estimateSize = false } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.onResize = null;            // called with (widthPx, heightPx) when the backing size changes
    this.observer = new ResizeObserver(entries => this.#resized(entries[0]));
    try {
      if (estimateSize) throw new Error('estimate requested');   // for testing the fallback
      this.observer.observe(canvas, { box: 'device-pixel-content-box' });
      this.exactSize = true;
    } catch {
      // Safari has no device-pixel-content-box. Fall back to an estimate.
      this.observer.observe(canvas);
      this.exactSize = false;
    }
  }

  #resized(entry) {
    let w, h;
    if (entry.devicePixelContentBoxSize) {
      w = entry.devicePixelContentBoxSize[0].inlineSize;
      h = entry.devicePixelContentBoxSize[0].blockSize;
    } else {
      // Estimate. It can disagree with the device pixels the box really covers when the
      // box sits at a fractional position; a one-pixel difference makes the browser scale
      // the canvas slightly, which blurs it. In Chromium the estimate matched at every
      // scale and offset tested, but Safari, which needs this path, has not been tested.
      w = Math.round(entry.contentRect.width * devicePixelRatio);
      h = Math.round(entry.contentRect.height * devicePixelRatio);
    }
    if (w === this.canvas.width && h === this.canvas.height) return;
    this.canvas.width = w;
    this.canvas.height = h;
    this.onResize?.(w, h);
  }

  // Copy part of a surface to the canvas, pixel for pixel.
  present(surface, rect) {
    if (rect.isEmpty) return;
    const { imageData, x, y } = surface.toImageData(rect);
    this.ctx.putImageData(imageData, x, y);
  }

  // Client (CSS pixel) coordinates to document pixels. Keeps the fraction.
  // Uses the canvas's current box, so it stays right after scrolling, zooming or resizing.
  clientToDoc(clientX, clientY) {
    const r = this.canvas.getBoundingClientRect();
    return {
      x: (clientX - r.left) * (this.canvas.width / r.width),
      y: (clientY - r.top) * (this.canvas.height / r.height),
    };
  }

  docToClient(x, y) {
    const r = this.canvas.getBoundingClientRect();
    return {
      x: r.left + x * (r.width / this.canvas.width),
      y: r.top + y * (r.height / this.canvas.height),
    };
  }
}
