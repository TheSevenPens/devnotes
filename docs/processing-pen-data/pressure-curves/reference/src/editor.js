// The curve editor: a square plot where the artist drags the curve's own nodes.
//
// What it does, by curve type:
//   endpoints        two nodes: the bottom one slides left and right (the dead zone),
//                    the top one slides left and right (where output is full)
//   range, sigmoid   two nodes, each free to move in both directions
//   points           every point drags in both directions, between its neighbours;
//                    click the plot to add a point there; drag a point off the plot, or
//                    double-click it, or press Delete, to remove it (two always stay)
//   bezier           the same for anchors, plus each anchor's two handles. Dragging an
//                    anchor carries its handles. With "mirror handles", dragging one
//                    handle moves the other to the opposite side, keeping the curve smooth
//                    through the anchor
//
// Common to all: the plot is square (input across, output up, same scale); nodes are
// big enough to grab with a pen; the pointer is captured while dragging, so releasing
// outside the plot still ends the drag; arrow keys move the selected node by 0.01
// (Shift: 0.1); nothing here ever touches a drawing.
import { curveAt, clamp01, normalizeAnchors } from './curves.js';

const PAD = 12;          // CSS pixels around the plot, so edge nodes can be grabbed
const HIT = 12;          // CSS pixel radius for grabbing a node
const GAP = 0.01;        // smallest distance kept between ordered nodes

export class CurveEditor {
  constructor(canvas, curve, { onChange = null, monotonic = true, mirror = true } = {}) {
    this.canvas = canvas; this.onChange = onChange;
    this.monotonic = monotonic; this.mirror = mirror;
    this.selected = null; this.drag = null; this.marker = null;
    this.setCurve(curve);
    canvas.tabIndex = 0;
    canvas.style.touchAction = 'none';
    canvas.addEventListener('pointerdown', e => this.#down(e));
    canvas.addEventListener('pointermove', e => this.#move(e));
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(t, e => this.#up(e));
    canvas.addEventListener('dblclick', e => this.#double(e));
    canvas.addEventListener('keydown', e => this.#key(e));
    new ResizeObserver(() => this.redraw()).observe(canvas);
  }

  setCurve(curve) {
    this.curve = structuredClone(curve);
    if (this.curve.type === 'bezier') this.curve.anchors = normalizeAnchors(this.curve.anchors, { monotonic: this.monotonic });
    this.selected = null;
    this.redraw();
  }

  // ---- geometry: curve values (0..1) <-> CSS pixels inside the canvas -----------------
  #box() { const r = this.canvas.getBoundingClientRect(); return { r, w: r.width - 2 * PAD, h: r.height - 2 * PAD }; }
  toCss(x, y) { const { w, h } = this.#box(); return { x: PAD + x * w, y: PAD + (1 - y) * h }; }
  toClient(x, y) { const { r } = this.#box(), c = this.toCss(x, y); return { x: r.left + c.x, y: r.top + c.y }; }
  #fromEvent(e) {
    const { r, w, h } = this.#box();
    const cx = e.clientX - r.left, cy = e.clientY - r.top;
    return { x: (cx - PAD) / w, y: 1 - (cy - PAD) / h, cx, cy, outside: cx < -HIT || cy < -HIT || cx > r.width + HIT || cy > r.height + HIT };
  }

  // The draggable things, in drawing order: { id, x, y, kind }
  nodes() {
    const c = this.curve;
    switch (c.type) {
      case 'endpoints': return [{ id: 'low', x: c.low, y: 0 }, { id: 'high', x: c.high, y: 1 }];
      case 'range': case 'sigmoid':
        return [{ id: 'a', x: c.inLow, y: c.outLow }, { id: 'b', x: c.inHigh, y: c.outHigh }];
      case 'points': return c.points.map((p, i) => ({ id: i, x: p.x, y: p.y }));
      case 'bezier': {
        const out = [];
        c.anchors.forEach((a, i) => {
          if (i > 0) out.push({ id: `${i}:in`, x: a.inX, y: a.inY, kind: 'handle', anchor: i });
          if (i < c.anchors.length - 1) out.push({ id: `${i}:out`, x: a.outX, y: a.outY, kind: 'handle', anchor: i });
        });
        c.anchors.forEach((a, i) => out.push({ id: i, x: a.x, y: a.y }));
        return out;
      }
      default: return [];
    }
  }

  #hit(cx, cy) {
    // Anchors and end nodes take priority over handles when they overlap.
    const ns = this.nodes().slice().reverse();
    let best = null, bestD = HIT;
    for (const n of ns) {
      const p = this.toCss(n.x, n.y), d = Math.hypot(p.x - cx, p.y - cy);
      if (d < bestD - (n.kind === 'handle' ? 0 : 0.5)) { best = n; bestD = d; }
    }
    return best;
  }

  // ---- changing the curve -------------------------------------------------------------
  moveNode(id, x, y) {
    const c = this.curve;
    x = clamp01(x); y = clamp01(y);
    if (c.type === 'endpoints') {
      if (id === 'low') c.low = Math.min(x, c.high - GAP); else c.high = Math.max(x, c.low + GAP);
    } else if (c.type === 'range' || c.type === 'sigmoid') {
      if (id === 'a') { c.inLow = Math.min(x, c.inHigh - GAP); c.outLow = Math.min(y, c.outHigh); }
      else { c.inHigh = Math.max(x, c.inLow + GAP); c.outHigh = Math.max(y, c.outLow); }
    } else if (c.type === 'points') {
      const pts = c.points, i = id;
      const lo = i > 0 ? pts[i - 1].x + GAP : 0, hi = i < pts.length - 1 ? pts[i + 1].x - GAP : 1;
      pts[i] = { x: Math.min(hi, Math.max(lo, x)), y };
      // Never decreasing: keep the point's output between its neighbours'.
      if (this.monotonic) pts[i].y = Math.min(i < pts.length - 1 ? pts[i + 1].y : 1, Math.max(i > 0 ? pts[i - 1].y : 0, pts[i].y));
    } else if (c.type === 'bezier') {
      const A = c.anchors;
      if (typeof id === 'number') {
        const a = A[id], lo = id > 0 ? A[id - 1].x + GAP : 0, hi = id < A.length - 1 ? A[id + 1].x - GAP : 1;
        const nx = Math.min(hi, Math.max(lo, x)), dx = nx - a.x, dy = y - a.y;
        Object.assign(a, { x: nx, y, inX: a.inX + dx, inY: a.inY + dy, outX: a.outX + dx, outY: a.outY + dy });
      } else {
        const [i, side] = id.split(':'), a = A[Number(i)];
        if (side === 'in') { a.inX = x; a.inY = y; } else { a.outX = x; a.outY = y; }
        if (this.mirror) {
          const ox = 2 * a.x - x, oy = 2 * a.y - y;
          if (side === 'in' && Number(i) < A.length - 1) { a.outX = ox; a.outY = oy; }
          if (side === 'out' && Number(i) > 0) { a.inX = ox; a.inY = oy; }
        }
      }
      c.anchors = normalizeAnchors(A, { monotonic: this.monotonic });
    }
    this.#changed();
  }

  // Add a point (points, bezier) at an input, on the curve as it is now, so adding a
  // point does not change the curve until it is dragged. Returns its index.
  addNodeAt(x, y = curveAt(this.curve, x)) {
    const c = this.curve;
    if (c.type === 'points') {
      const i = c.points.findIndex(p => p.x > x);
      const at = i < 0 ? c.points.length : i;
      c.points.splice(at, 0, { x: clamp01(x), y: clamp01(y) });
      this.#changed(); return at;
    }
    if (c.type === 'bezier') {
      const i = c.anchors.findIndex(p => p.x > x);
      const at = i < 0 ? c.anchors.length : i;
      const dx = 0.06, slope = (curveAt(c, Math.min(1, x + 0.01)) - curveAt(c, Math.max(0, x - 0.01))) / 0.02;
      c.anchors.splice(at, 0, { x, y, inX: x - dx, inY: y - slope * dx, outX: x + dx, outY: y + slope * dx });
      c.anchors = normalizeAnchors(c.anchors, { monotonic: this.monotonic });
      this.#changed(); return c.anchors.findIndex(a => a.x === x && a.y === y);
    }
    return null;
  }

  removeNode(i) {
    const c = this.curve, list = c.type === 'points' ? c.points : c.type === 'bezier' ? c.anchors : null;
    if (!list || typeof i !== 'number' || list.length <= 2) return false;
    list.splice(i, 1);
    if (c.type === 'bezier') c.anchors = normalizeAnchors(c.anchors, { monotonic: this.monotonic });
    this.selected = null;
    this.#changed();
    return true;
  }

  #changed() { this.redraw(); this.onChange?.(structuredClone(this.curve)); }

  // ---- input ----------------------------------------------------------------------------
  #down(e) {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    this.canvas.focus({ preventScroll: true });
    const p = this.#fromEvent(e);
    let n = this.#hit(p.cx, p.cy);
    if (!n && (this.curve.type === 'points' || this.curve.type === 'bezier') && !p.outside && p.x >= 0 && p.x <= 1) {
      const i = this.addNodeAt(clamp01(p.x));
      n = i === null ? null : { id: i };
    }
    this.selected = n ? n.id : null;
    this.drag = n ? { id: n.id, pointerId: e.pointerId } : null;
    // Script-made events (in tests) cannot be captured; the drag still works without it.
    if (this.drag) try { this.canvas.setPointerCapture(e.pointerId); } catch {}
    this.redraw();
    e.preventDefault();
  }

  #move(e) {
    if (!this.drag || e.pointerId !== this.drag.pointerId) return;
    const p = this.#fromEvent(e);
    this.drag.outside = p.outside;
    this.moveNode(this.drag.id, p.x, p.y);
  }

  #up(e) {
    if (!this.drag || e.pointerId !== this.drag.pointerId) return;
    const { id, outside } = this.drag;
    this.drag = null;
    // Dragging a point off the plot removes it, as in Krita.
    if (outside && e.type === 'pointerup' && typeof id === 'number') this.removeNode(id);
    this.redraw();
  }

  #double(e) {
    const p = this.#fromEvent(e), n = this.#hit(p.cx, p.cy);
    if (n && typeof n.id === 'number') this.removeNode(n.id);
  }

  #key(e) {
    if (this.selected === null) return;
    const step = e.shiftKey ? 0.1 : 0.01;
    const n = this.nodes().find(v => v.id === this.selected);
    if (!n) return;
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key];
    if (d) { this.moveNode(n.id, n.x + d[0], n.y + d[1]); e.preventDefault(); }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && typeof n.id === 'number') { this.removeNode(n.id); e.preventDefault(); }
  }

  // ---- drawing --------------------------------------------------------------------------
  redraw() {
    const cv = this.canvas, r = cv.getBoundingClientRect(), k = devicePixelRatio;
    const W = Math.round(r.width * k), H = Math.round(r.height * k);
    if (!W || !H) return;
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const ctx = cv.getContext('2d');
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.clearRect(0, 0, r.width, r.height);
    const P = (x, y) => this.toCss(x, y);
    // Frame, quarter lines, the diagonal for reference.
    ctx.strokeStyle = '#e6e6ea'; ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      const a = P(i / 4, 0), b = P(i / 4, 1), c = P(0, i / 4), d = P(1, i / 4);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.moveTo(c.x, c.y); ctx.lineTo(d.x, d.y); ctx.stroke();
    }
    ctx.strokeStyle = '#b8b8c0'; ctx.strokeRect(P(0, 1).x, P(0, 1).y, P(1, 0).x - P(0, 1).x, P(1, 0).y - P(0, 1).y);
    ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.moveTo(P(0, 0).x, P(0, 0).y); ctx.lineTo(P(1, 1).x, P(1, 1).y); ctx.stroke(); ctx.setLineDash([]);
    // The curve.
    ctx.beginPath();
    for (let i = 0; i <= 256; i++) { const x = i / 256, p = P(x, curveAt(this.curve, x)); i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); }
    ctx.strokeStyle = '#111'; ctx.lineWidth = 2; ctx.stroke();
    // Handle lines.
    if (this.curve.type === 'bezier') {
      ctx.strokeStyle = '#8aa4e8'; ctx.lineWidth = 1;
      this.curve.anchors.forEach((a, i, A) => {
        const pa = P(a.x, a.y);
        if (i > 0) { const h = P(a.inX, a.inY); ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(h.x, h.y); ctx.stroke(); }
        if (i < A.length - 1) { const h = P(a.outX, a.outY); ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(h.x, h.y); ctx.stroke(); }
      });
    }
    // Nodes.
    for (const n of this.nodes()) {
      const p = P(n.x, n.y), sel = n.id === this.selected;
      ctx.beginPath();
      if (n.kind === 'handle') ctx.rect(p.x - 4, p.y - 4, 8, 8); else ctx.arc(p.x, p.y, 7, 0, Math.PI * 2);
      ctx.fillStyle = sel ? '#2d5bd7' : '#fff'; ctx.fill();
      ctx.strokeStyle = '#2d5bd7'; ctx.lineWidth = 2; ctx.stroke();
    }
    // The latest pressure, if any: where the pen is on the curve right now.
    if (this.marker) {
      const p = P(this.marker.x, this.marker.y);
      ctx.fillStyle = '#d33'; ctx.beginPath(); ctx.arc(p.x, p.y, 4, 0, Math.PI * 2); ctx.fill();
    }
  }
}
