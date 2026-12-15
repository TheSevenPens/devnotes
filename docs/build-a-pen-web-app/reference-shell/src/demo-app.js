// A minimal app behind the shell. It keeps the contract (painting-app-ui/shell-spec/
// contract.md) so the shell can be tried and checked with something real behind it: plain
// layers on 2D canvases, round dabs, a simple view and undo. It shows the seam; it is NOT an
// example of how to build the app (for that, read the guide and its reference code).
import { prefs } from './shell.js';

const W = 1000, H = 750, LADDER = [0.125, 0.167, 0.25, 0.333, 0.5, 0.667, 1, 1.5, 2, 3, 4, 6, 8];
const BRUSHES = [
  { id: 'round', name: 'Round', icon: 'round', keys: '', settings: { size: 16, opacity: 100, hardness: 100 } },
  { id: 'airbrush', name: 'Airbrush', icon: 'airbrush', settings: { size: 60, opacity: 100, flow: 20, spray: false } },
  { id: 'pencil', name: 'Pencil', icon: 'pencil', settings: { size: 4, opacity: 100, grain: 50 } },
  { id: 'eraser', name: 'Eraser', icon: 'eraser', erases: true, settings: { size: 30, opacity: 100, hardness: 100 } },
];
const SETTING = {
  size: { label: 'Size', min: 1, max: 300, unit: 'px' }, opacity: { label: 'Opacity', min: 0, max: 100, unit: '%' },
  hardness: { label: 'Hardness', min: 0, max: 100, unit: '%' }, flow: { label: 'Flow', min: 1, max: 100, unit: '%' },
  grain: { label: 'Grain', min: 0, max: 100, unit: '%' }, spray: { label: 'Spray still', kind: 'check' },
};
const DEFAULT_PROMOTED = { round: ['size', 'opacity'], airbrush: ['size', 'opacity', 'spray'], pencil: ['size', 'opacity'], eraser: ['size', 'opacity'] };

// The transparency checkerboard, 8 x 8 document pixels, white and light grey.
let checkerPattern = null;
function checker(c) {
  if (!checkerPattern) { const t = new OffscreenCanvas(16, 16), x = t.getContext('2d'); x.fillStyle = '#ffffff'; x.fillRect(0, 0, 16, 16); x.fillStyle = '#cccccc'; x.fillRect(8, 0, 8, 8); x.fillRect(0, 8, 8, 8); checkerPattern = c.createPattern(t, 'repeat'); }
  return checkerPattern;
}

export function createDemoApp() {
  let shell, host, view, vctx, nextId = 1;
  const layer = name => { const c = new OffscreenCanvas(W, H); return { id: 'L' + nextId++, name, visible: true, locked: false, alphaLocked: false, opacity: 1, blend: 'Normal', changed: 0, canvas: c, ctx: c.getContext('2d') }; };
  const s = {
    layers: [layer('Layer 3'), layer('Layer 2'), layer('Layer 1')], current: null, paper: { color: '#ffffff', visible: true },
    tool: 'brush', brushes: structuredClone(BRUSHES), brush: 'round', paintOrErase: 'paint',
    promoted: prefs.get('demo.promoted', DEFAULT_PROMOTED),
    fg: '#141a24', bg: '#ffffff', favorites: prefs.get('demo.favorites', Array(8).fill(null)),
    view: { zoom: 1, angle: 0, mirrorX: false, mirrorY: false, panX: 0, panY: 0 },
    undo: [], redo: [], panning: false,
  };
  s.current = s.layers[1].id;
  const cur = () => s.layers.find(l => l.id === s.current);
  const brush = () => s.brushes.find(b => b.id === s.brush);
  const tell = parts => shell?.changed(parts);
  const push = step => { s.revision = (s.revision ?? 0) + 1; s.undo.push(step); if (s.undo.length > 30) s.undo.shift(); s.redo = []; tell(['commands', 'layers']); };

  // ---- the view ----
  const matrix = () => {
    const k = host.size.scale, v = s.view, m = new DOMMatrix();
    m.translateSelf(view.width / 2 + v.panX, view.height / 2 + v.panY).rotateSelf(v.angle)
      .scaleSelf(v.zoom * (v.mirrorX ? -1 : 1), v.zoom * (v.mirrorY ? -1 : 1)).translateSelf(-W / 2, -H / 2);
    return m;
  };
  const fit = () => { const k = host.size.scale; s.view = { ...s.view, zoom: Math.min(view.width / W, view.height / H) * 0.95, angle: 0, panX: 0, panY: 0 }; void k; };
  function draw() {
    const c = vctx; c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = host.surround(); c.fillRect(0, 0, view.width, view.height);
    c.setTransform(matrix()); c.imageSmoothingEnabled = s.view.zoom < 1;
    if (s.paper.visible) { c.fillStyle = s.paper.color; c.fillRect(0, 0, W, H); }
    else { c.fillStyle = checker(c); c.fillRect(0, 0, W, H); }       // hidden paper: the transparency checkerboard
    for (const l of [...s.layers].reverse()) if (l.visible) { c.globalAlpha = l.opacity; c.drawImage(l.canvas, 0, 0); }
    c.globalAlpha = 1;
  }
  let drawQueued = false;
  const redraw = () => { if (drawQueued) return; drawQueued = true; requestAnimationFrame(() => { drawQueued = false; const t0 = performance.now(); draw(); shell?.frameWork?.(performance.now() - t0); }); };

  // ---- painting ----
  let stroke = null;
  function dab(l, x, y, b) {
    const set = b.settings, r = set.size / 2, c = l.ctx;
    c.globalCompositeOperation = b.erases || s.paintOrErase === 'erase' ? 'destination-out' : l.alphaLocked ? 'source-atop' : 'source-over';
    c.globalAlpha = (set.opacity / 100) * (b.id === 'airbrush' ? set.flow / 100 : 1);
    c.fillStyle = s.fg; c.beginPath(); c.arc(x, y, Math.max(0.5, r), 0, Math.PI * 2); c.fill();
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
  }
  function refuse(l) {
    if (!l.visible) { shell.notice(`${l.name} is hidden`, { layerId: l.id }); return true; }
    if (l.locked) { shell.notice(`${l.name} is locked`, { layerId: l.id }); return true; }
    return false;
  }
  function pick(x, y) {
    const c = new OffscreenCanvas(1, 1).getContext('2d');
    if (s.paper.visible) { c.fillStyle = s.paper.color; c.fillRect(0, 0, 1, 1); }
    for (const l of [...s.layers].reverse()) if (l.visible) { c.globalAlpha = l.opacity; c.drawImage(l.canvas, -Math.floor(x), -Math.floor(y)); }
    const [r, g, b] = c.getImageData(0, 0, 1, 1).data;
    s.fg = '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join(''); tell(['color']);
  }
  function input(view) {
    view.addEventListener('pointerdown', e => {
      if (!host.owns(e) || e.pointerType === 'touch' || (e.pointerType === 'mouse' && e.button !== 0)) return;
      view.setPointerCapture(e.pointerId);
      const p = matrix().inverse().transformPoint({ x: e.offsetX * host.size.scale, y: e.offsetY * host.size.scale });
      if (s.panning) { stroke = { pan: true, x: e.clientX, y: e.clientY }; return; }
      if (s.tool === 'eyedropper' || s.eyedropperHeld) { pick(p.x, p.y); stroke = { pick: true }; return; }
      const l = cur(); if (!l || refuse(l)) return;
      stroke = { l, before: l.ctx.getImageData(0, 0, W, H), last: p, b: brush() };
      if (eraserKey) eraserKey.drew = true;
      dab(l, p.x, p.y, stroke.b); redraw();
    });
    view.addEventListener('pointermove', e => {
      if (!stroke) return;
      if (stroke.pan) { s.view.panX += (e.clientX - stroke.x) * host.size.scale; s.view.panY += (e.clientY - stroke.y) * host.size.scale; stroke.x = e.clientX; stroke.y = e.clientY; redraw(); return; }
      const pts = e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e];
      for (const q of pts) {
        const p = matrix().inverse().transformPoint({ x: q.offsetX * host.size.scale, y: q.offsetY * host.size.scale });
        if (stroke.pick) { pick(p.x, p.y); continue; }
        const d = Math.hypot(p.x - stroke.last.x, p.y - stroke.last.y), step = Math.max(1, stroke.b.settings.size * 0.1);
        for (let t = step; t <= d; t += step) dab(stroke.l, stroke.last.x + (p.x - stroke.last.x) * t / d, stroke.last.y + (p.y - stroke.last.y) * t / d, stroke.b);
        if (d >= step) stroke.last = p;
      }
      redraw();
    });
    const end = e => {
      if (!stroke) return;
      if (stroke.l) {
        const { l, before } = stroke, after = l.ctx.getImageData(0, 0, W, H);
        l.changed++;
        push({ undo: () => { l.ctx.putImageData(before, 0, 0); l.changed++; }, redo: () => { l.ctx.putImageData(after, 0, 0); l.changed++; } });
        tell(['layers', 'documents']);
      }
      stroke = null;
    };
    view.addEventListener('pointerup', end); view.addEventListener('pointercancel', end);
    view.addEventListener('wheel', e => { e.preventDefault(); zoomTo(s.view.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1)); }, { passive: false });
  }
  const zoomTo = z => { s.view.zoom = Math.min(8, Math.max(0.05, z)); redraw(); tell(['view', 'status']); };
  const step = dir => { const z = s.view.zoom, next = dir > 0 ? LADDER.find(l => l > z * 1.001) : [...LADDER].reverse().find(l => l < z / 1.001); zoomTo(next ?? z); };

  // ---- structure, with undo ----
  function structural(mutate) {
    const before = { layers: [...s.layers], current: s.current };
    mutate();
    const after = { layers: [...s.layers], current: s.current };
    push({ undo: () => { s.layers = [...before.layers]; s.current = before.current; }, redo: () => { s.layers = [...after.layers]; s.current = after.current; } });
    tell(['layers', 'status', 'commands']); redraw();
  }
  function flag(l, key) {
    const was = l[key];
    l[key] = !was;
    push({ undo: () => { l[key] = was; }, redo: () => { l[key] = !was; } });
    tell(['layers']); redraw();
  }
  async function exportPng(paper) {
    const c = new OffscreenCanvas(W, H), x = c.getContext('2d');
    if (paper && s.paper.visible) { x.fillStyle = s.paper.color; x.fillRect(0, 0, W, H); }
    for (const l of [...s.layers].reverse()) if (l.visible) { x.globalAlpha = l.opacity; x.drawImage(l.canvas, 0, 0); }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(await c.convertToBlob()); a.download = paper ? 'untitled.png' : 'untitled-transparent.png'; a.click();
  }

  const RUN = {
    'edit.undo': () => { const st = s.undo.pop(); st.undo(); s.redo.push(st); tell(['all']); redraw(); },
    'edit.redo': () => { const st = s.redo.pop(); st.redo(); s.undo.push(st); tell(['all']); redraw(); },
    'edit.clear': () => { const l = cur(); if (refuse(l)) return; const before = l.ctx.getImageData(0, 0, W, H); l.ctx.clearRect(0, 0, W, H); l.changed++; const after = l.ctx.getImageData(0, 0, W, H); push({ undo: () => { l.ctx.putImageData(before, 0, 0); l.changed++; }, redo: () => { l.ctx.putImageData(after, 0, 0); l.changed++; } }); redraw(); },
    'layer.clear': () => RUN['edit.clear'](),
    'layer.new': () => structural(() => { const l = layer('Layer ' + (s.layers.length + 1)); s.layers.splice(s.layers.findIndex(x => x.id === s.current), 0, l); s.current = l.id; }),
    'layer.duplicate': () => structural(() => { const o = cur(), l = layer(o.name + ' copy'); l.ctx.drawImage(o.canvas, 0, 0); Object.assign(l, { opacity: o.opacity, visible: o.visible }); s.layers.splice(s.layers.indexOf(o), 0, l); s.current = l.id; }),
    'layer.delete': () => structural(() => { const i = s.layers.indexOf(cur()); s.layers.splice(i, 1); s.current = s.layers[Math.min(i, s.layers.length - 1)].id; }),
    'layer.toggleVisible': () => flag(cur(), 'visible'), 'layer.toggleLock': () => flag(cur(), 'locked'), 'layer.alphaLock': () => flag(cur(), 'alphaLocked'),
    'view.fit': () => { fit(); redraw(); tell(['view', 'status']); }, 'view.actual': () => zoomTo(1),
    'view.zoomIn': () => step(1), 'view.zoomOut': () => step(-1),
    'view.rotateLeft': () => { s.view.angle = ((s.view.angle - 15 + 540) % 360) - 180; redraw(); tell(['view', 'status']); },
    'view.rotateRight': () => { s.view.angle = ((s.view.angle + 15 + 540) % 360) - 180; redraw(); tell(['view', 'status']); },
    'view.resetRotation': () => { s.view.angle = 0; redraw(); tell(['view', 'status']); },
    'view.mirrorX': () => { s.view.mirrorX = !s.view.mirrorX; redraw(); tell(['view', 'status']); },
    'view.mirrorY': () => { s.view.mirrorY = !s.view.mirrorY; redraw(); tell(['view', 'status']); },
    'tool.brush': () => { s.tool = 'brush'; if (s.brush === 'eraser') s.brush = s.lastPaintBrush ?? 'round'; tell(['tool', 'brush', 'settings', 'status']); },
    'tool.eraser': () => { if (s.brush !== 'eraser') s.lastPaintBrush = s.brush; s.tool = 'brush'; s.brush = 'eraser'; tell(['tool', 'brush', 'settings', 'status']); },
    'tool.eyedropper': () => { s.tool = 'eyedropper'; tell(['tool', 'settings']); },
    'brush.smaller': () => { const b = brush(); b.settings.size = Math.max(1, Math.min(b.settings.size - 1, Math.round(b.settings.size / 1.12))); tell(['settings', 'status']); },
    'brush.larger': () => { const b = brush(); b.settings.size = Math.min(300, Math.max(b.settings.size + 1, Math.round(b.settings.size * 1.12))); tell(['settings', 'status']); },
    'color.swap': () => { [s.fg, s.bg] = [s.bg, s.fg]; tell(['color']); },
    'file.exportOnPaper': () => exportPng(true), 'file.exportTransparent': () => exportPng(false),
    'file.import': async () => {
      const f = await shell.pickFile({ types: ['image/png', 'image/jpeg'] }); if (!f) return;
      try { const bmp = await createImageBitmap(f); structural(() => { const l = layer(f.name); const k = Math.min(1, W / bmp.width, H / bmp.height); l.ctx.drawImage(bmp, (W - bmp.width * k) / 2, (H - bmp.height * k) / 2, bmp.width * k, bmp.height * k); s.layers.splice(s.layers.indexOf(cur()), 0, l); s.current = l.id; }); }
      catch { shell.error('Could not import', `${f.name} could not be read as an image.`); }
    },
  };
  const WHEN = {
    canUndo: () => s.undo.length ? null : 'Nothing to undo', canRedo: () => s.redo.length ? null : 'Nothing to redo',
    hasDocument: () => null, hasLayer: () => cur() ? null : 'No layer is selected', isPaintLayer: () => null,
    canDeleteLayer: () => s.layers.length > 1 ? null : 'The last layer cannot be deleted',
    canClearLayer: () => !cur()?.visible ? `${cur()?.name} is hidden` : cur()?.locked ? `${cur()?.name} is locked` : null,
  };
  const CHECKED = { 'view.mirrorX': () => s.view.mirrorX, 'view.mirrorY': () => s.view.mirrorY, 'layer.toggleVisible': () => cur()?.visible, 'layer.toggleLock': () => cur()?.locked, 'layer.alphaLock': () => cur()?.alphaLocked };

  // E: tap to switch, hold to use only while held. Space: pan while held. Alt: eyedropper while held.
  let eraserKey = null;
  const app = {
    attachCanvas(h, sh) {
      host = h; shell = sh;
      view = document.createElement('canvas'); view.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;touch-action:none';
      host.el.append(view); vctx = view.getContext('2d');
      const size = sz => { view.width = sz.deviceWidth; view.height = sz.deviceHeight; redraw(); };
      let fitted = false;
      host.onResize(sz => { size(sz); if (!fitted && sz.width > 0) { fitted = true; fit(); tell(['view', 'status']); } });
      host.onThemeChange(() => redraw());
      input(view);
    },
    snapshot() {
      const b = brush();
      const settings = Object.entries(b.settings).map(([k, v]) => ({ path: 'brush.' + k, label: SETTING[k].label, kind: SETTING[k].kind ?? 'slider', value: v, min: SETTING[k].min, max: SETTING[k].max, unit: SETTING[k].unit, promoted: (s.promoted[b.id] ?? []).includes(k) }));
      const L = cur();
      return {
        documents: [{ id: 'd1', name: 'Untitled', dirty: s.undo.length > 0 }], currentDocumentId: 'd1', revision: s.revision ?? 0,
        view: { zoom: s.view.zoom, angle: s.view.angle, mirrorX: s.view.mirrorX, mirrorY: s.view.mirrorY },
        tool: s.tool, brushes: s.brushes.map(({ id, name, icon, erases }) => ({ id, name, icon, erases: !!erases })), currentBrushId: s.brush, paintOrErase: s.paintOrErase,
        settings, color: { fg: s.fg, bg: s.bg, favorites: s.favorites },
        layers: s.layers.map(({ id, name, visible, locked, alphaLocked, opacity, blend, changed }) => ({ id, kind: 'paint', name, visible, locked, alphaLocked, opacity, blend, changed, depth: 0 })),
        currentLayerId: s.current, paper: { ...s.paper },
        status: [`${Math.round(s.view.zoom * 1000) / 10}%`, `${s.view.angle}°`, ...(s.view.mirrorX || s.view.mirrorY ? ['mirrored'] : []), `${b.name} ${b.settings.size} px`, L?.name ?? ''],
        documentSize: { width: W, height: H },
      };
    },
    isEnabled(id) {
      const c = shell.registry.get(id), why = c?.when && WHEN[c.when] ? WHEN[c.when]() : null;
      if (!RUN[id] && !c?.held && !c?.hold && !shell.handles(id)) return { enabled: false, reason: 'Not in this demo app' };
      return { enabled: !why, reason: why ?? undefined, checked: CHECKED[id]?.() };
    },
    run(id) { RUN[id]?.(); },
    setValue(path, v, phase) {
      const b = brush(), L = cur();
      if (path.startsWith('brush.') && path.slice(6) in b.settings) { b.settings[path.slice(6)] = v; tell(['settings', 'status']); return; }
      switch (path) {
        case 'brush.current': if (v !== 'eraser') s.lastPaintBrush = v; s.brush = v; s.tool = 'brush'; tell(['tool', 'brush', 'settings', 'status']); return;
        case 'brush.paintOrErase': s.paintOrErase = v; return;
        case 'brush.promoted': { const set = new Set(s.promoted[b.id] ?? []), k = v.path.slice(6); v.on ? set.add(k) : set.delete(k); s.promoted = { ...s.promoted, [b.id]: [...set] }; prefs.set('demo.promoted', s.promoted); tell(['settings']); return; }
        case 'color.fg': s.fg = v; tell(['color']); return;
        case 'paper.color': s.paper.color = v; tell(['layers']); redraw(); return;
        case 'color.favorites': s.favorites = v; prefs.set('demo.favorites', v); return;
        case 'layer.current': s.current = v; tell(['layers', 'status', 'commands']); return;
        case 'layer.visible': case 'layer.locked': case 'layer.alphaLocked': {
          if (v === 'paper') { s.paper.visible = !s.paper.visible; tell(['layers']); redraw(); return; }
          flag(s.layers.find(l => l.id === v), path.slice(6)); return;
        }
        case 'layer.name': { const l = s.layers.find(x => x.id === v.id), was = l.name; l.name = v.name; push({ undo: () => { l.name = was; }, redo: () => { l.name = v.name; } }); tell(['layers', 'status']); return; }
        case 'layer.move': structural(() => { const l = s.layers.find(x => x.id === v.id); s.layers.splice(s.layers.indexOf(l), 1); const i = s.layers.findIndex(x => x.id === v.target); s.layers.splice(v.above ? i : i + 1, 0, l); }); return;
        case 'layer.opacity':
          if (phase === 'begin') s.opacityBefore = L.opacity;
          L.opacity = v; redraw(); tell(['layers']);
          if (phase === 'end') { const was = s.opacityBefore, now = v; push({ undo: () => { L.opacity = was; }, redo: () => { L.opacity = now; } }); }
          return;
        case 'view.zoom': zoomTo(v); return;
        case 'view.angle': s.view.angle = ((Math.round(v) + 540) % 360) - 180; redraw(); tell(['view', 'status']); return;
      }
    },
    keyHeld(id, down) {
      if (id === 'tool.pan') { s.panning = down; view.style.cursor = down ? 'grab' : ''; return; }
      if (id === 'tool.eyedropperHeld') { s.eyedropperHeld = down; return; }
      if (id === 'tool.eraser') {
        if (down) { eraserKey = { at: performance.now(), wasBrush: s.brush, wasEraser: s.brush === 'eraser', drew: false }; if (!eraserKey.wasEraser) RUN['tool.eraser'](); return; }
        const k = eraserKey; eraserKey = null; if (!k) return;
        const held = performance.now() - k.at > 250 || k.drew;
        if (k.wasEraser && !held) RUN['tool.brush']();                       // tap again: back to the brush
        else if (held && !k.wasEraser) { s.brush = k.wasBrush; tell(['tool', 'brush', 'settings', 'status']); }   // hold: back to what it was
      }
    },
    thumbnail(id, w, hh) {
      const l = s.layers.find(x => x.id === id); if (!l) return null;
      const c = new OffscreenCanvas(w, hh).getContext('2d'); c.drawImage(l.canvas, 0, 0, w, hh); return c.getImageData(0, 0, w, hh);
    },
    notes: () => 'This is the shell spec\'s demo app: plain layers, round dabs and a simple view, so the shell can be tried and checked. It is not the guide\'s painting app. Commands it does not implement are shown disabled, with the reason "Not in this demo app".',
  };
  return app;
}
