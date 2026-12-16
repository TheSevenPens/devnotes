// The reference painting app: the guide's painter engine (reference-painter) behind the
// ready-made web shell (reference-shell), joined by the shell's contract
// (painting-app-ui/shell-spec/contract.md). This file is that join and nothing else: the
// engine paints, the shell shows, and every call between them goes through here.
//
// It is what a stage 2A and 2B build should look like from the outside, so a stuck agent
// can compare. Read it as one way to wire the contract, not as the only one.
import { PainterApp } from '../../reference-painter/src/app.js';
import { BRUSHES } from '../../reference-painter/src/brushes.js';

const NAMES = { round: 'Round', airbrush: 'Airbrush', pencil: 'Pencil', eraser: 'Eraser' };
const ICONS = { round: 'round', airbrush: 'airbrush', pencil: 'pencil', eraser: 'eraser' };
// Each setting the shell shows: how the engine stores it, and how a person reads it.
// Labels fit the shell's 64-unit label column; the pressure curve's three are Low, High and Bend.
const SETTINGS = [
  { key: 'size', label: 'Size', min: 1, max: 500, unit: 'px' },
  { key: 'opacity', label: 'Opacity', min: 0, max: 100, unit: '%', scale: 100 },
  { key: 'flow', label: 'Flow', min: 1, max: 100, unit: '%', scale: 100 },
  { key: 'timed', label: 'Spray while held still', kind: 'check' },
  { key: 'grain', label: 'Grain', min: 0, max: 100, unit: '%', scale: 100 },
  { key: 'spacing', label: 'Spacing', min: 5, max: 100, unit: '%', scale: 100 },
  // Ink spacing: round brushes space dabs by sqrt(0.2 x size), so the edge never beads
  // (reference-painter/src/brushes.js, dabInterval). Off: the Spacing above.
  { key: 'inkSpacing', label: 'Ink spacing', kind: 'check' },
  { key: 'curve.low', label: 'Low', min: 0, max: 100, unit: '%', scale: 100 },
  { key: 'curve.high', label: 'High', min: 0, max: 100, unit: '%', scale: 100 },
  { key: 'curve.bend', label: 'Bend', min: -100, max: 100, unit: '', scale: 100 },
  { key: 'taper', label: 'Taper', min: 0, max: 500, unit: 'px' },
  { key: 'endTaper', label: 'End taper', kind: 'check' },
  { key: 'minWidth', label: 'Min size', min: 0, max: 20, step: 0.5, unit: 'px' },
  // Anti-aliasing: the width of a round dab's soft edge. None places whole pixels only.
  { key: 'antialias', label: 'Anti-alias', kind: 'choice', options: [{ value: 'none', label: 'None' }, { value: 'weak', label: 'Weak' }, { value: 'medium', label: 'Medium' }, { value: 'strong', label: 'Strong' }] },
  // Smoothing, which belongs to each brush ("Smoothing: what the artist feels", The controls):
  // the mode, then its Amount under it; pressure smoothing as a pair of its own. The shell's
  // rows have no groups, and a label fits about nine characters, so the pressure pair is
  // "P. smooth" and "P. amount".
  { key: 'smoothing.mode', label: 'Smoothing', kind: 'choice', options: [{ value: 'none', label: 'None' }, { value: 'basic', label: 'Basic' }, { value: 'string', label: 'Pulled string' }] },
  { key: 'smoothing.amount', label: 'Amount', min: 0, max: 100, unit: '' },
  { key: 'pressureSmoothing.mode', label: 'P. smooth', kind: 'choice', options: [{ value: 'none', label: 'None' }, { value: 'basic', label: 'Basic' }] },
  { key: 'pressureSmoothing.amount', label: 'P. amount', min: 0, max: 100, unit: '' },
];
const DEFAULT_PROMOTED = { round: ['size', 'opacity', 'antialias'], airbrush: ['size', 'opacity', 'timed'], pencil: ['size', 'opacity'], eraser: ['size', 'opacity', 'antialias'] };
const hex = rgb => '#' + rgb.map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);

export function createReferenceApp({ docWidth = 4000, docHeight = 3000 } = {}) {
  let p, host, shell, prefs;
  const ids = new WeakMap(); let nextId = 1;
  const idOf = L => { if (!ids.has(L)) ids.set(L, 'L' + nextId++); return ids.get(L); };
  const layerById = id => p.doc.layers.find(L => idOf(L) === id);
  const cur = () => p.doc.layers[p.doc.active];
  let bg = [1, 1, 1], tool = 'brush', lastPaintBrush = 'round', opacityFrom = null, eraserKey = null;
  const tell = (...parts) => shell?.changed(parts);

  // What changed since the last frame, cheaply, so the shell is told only when it must be.
  // The lag readout changes on almost every frame while drawing, so it has a signature of
  // its own and redraws only the status bar.
  let last = '', lastLag = '';
  const lagSignature = () => p.lag.n ? [p.lag.now === null ? '' : Math.round(p.lag.now), p.lag.avg.toFixed(1), p.lag.max.toFixed(1), Math.round(p.lag.speed / 10)].join('|') : '';
  const lagStatus = () => !p.lag.n ? [] : p.lag.now !== null
    ? [`lag ${Math.round(p.lag.now)} px`, `${Math.round(p.lag.speed)} px/s`]
    : [`lag avg ${p.lag.avg.toFixed(1)} px, max ${p.lag.max.toFixed(1)} px`];
  const signature = () => [p.view.zoom, p.view.angle, p.view.flipped, p.view.flippedV, hex(p.color), p.doc.undoStack.length, p.doc.redoStack.length,
    p.doc.active, p.doc.layers.length, p.brushName, p.settings.size].join('|');

  // ---- refusing paint where it would do nothing ----
  function refuses() {
    const L = cur();
    if (!L.visible) { shell.notice(`${L.name} is hidden`, { layerId: idOf(L) }); return true; }
    if (L.locked) { shell.notice(`${L.name} is locked`, { layerId: idOf(L) }); return true; }
    return false;
  }

  // ---- exports ----
  function download(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }
  function transparent() {   // the visible layers, without the paper, straight (not premultiplied) RGBA
    const { width: w, height: h, layers } = p.doc, out = new Uint8ClampedArray(w * h * 4);
    const acc = new Float32Array(w * h * 4);
    for (const L of layers) {
      if (!L.visible || L.opacity <= 0) continue;
      const px = L.px, op = L.opacity;
      for (let j = 0; j < acc.length; j += 4) {
        const a = px[j + 3] * op / 255; if (a <= 0) continue;
        const k = 1 - a;
        acc[j] = px[j] * op + acc[j] * k; acc[j + 1] = px[j + 1] * op + acc[j + 1] * k; acc[j + 2] = px[j + 2] * op + acc[j + 2] * k; acc[j + 3] = 255 * a + acc[j + 3] * k;
      }
    }
    for (let j = 0; j < acc.length; j += 4) { const a = acc[j + 3]; if (a > 0) { const f = 255 / a; out[j] = acc[j] * f; out[j + 1] = acc[j + 1] * f; out[j + 2] = acc[j + 2] * f; out[j + 3] = a; } }
    const c = new OffscreenCanvas(w, h); c.getContext('2d').putImageData(new ImageData(out, w, h), 0, 0);
    return c.convertToBlob({ type: 'image/png' });
  }
  async function importImage() {
    const f = await shell.pickFile({ types: ['image/png', 'image/jpeg'] }); if (!f) return;
    try {
      const bmp = await createImageBitmap(f), { width: W, height: H } = p.doc;
      const k = Math.min(1, W / bmp.width, H / bmp.height), w = bmp.width * k, h = bmp.height * k;
      const c = new OffscreenCanvas(W, H), x = c.getContext('2d'); x.drawImage(bmp, (W - w) / 2, (H - h) / 2, w, h);
      const d = x.getImageData(0, 0, W, H).data, L = p.doc.addLayer(f.name.replace(/\.[^.]+$/, ''));
      for (let j = 0; j < d.length; j += 4) { const a = d[j + 3] / 255; L.px[j] = d[j] * a; L.px[j + 1] = d[j + 1] * a; L.px[j + 2] = d[j + 2] * a; L.px[j + 3] = d[j + 3]; }
      p.doc.markAllDirty(); tell('all');
    } catch { await shell.error('Could not import', `${f.name} could not be read as an image.`); }
  }

  const RUN = {
    'edit.undo': () => { p.doc.undo(); tell('all'); }, 'edit.redo': () => { p.doc.redo(); tell('all'); },
    'edit.clear': () => { if (!refuses()) { p.doc.clearLayer(); tell('layers', 'commands', 'documents'); } },
    'layer.clear': () => RUN['edit.clear'](),
    'layer.new': () => { p.doc.addLayer(); tell('layers', 'commands', 'status', 'documents'); },
    'layer.duplicate': () => { p.doc.duplicateLayer(); tell('layers', 'commands', 'status', 'documents'); },
    'layer.delete': () => { p.doc.deleteLayer(); tell('layers', 'commands', 'status', 'documents'); },
    'layer.toggleVisible': () => toggle(cur(), 'visible'), 'layer.toggleLock': () => toggle(cur(), 'locked'), 'layer.alphaLock': () => toggle(cur(), 'alphaLocked'),
    'view.fit': () => p.fit(), 'view.actual': () => p.zoomTo100(), 'view.zoomIn': () => p.zoomStep(1), 'view.zoomOut': () => p.zoomStep(-1),
    'view.rotateLeft': () => p.rotateBy(-15), 'view.rotateRight': () => p.rotateBy(15), 'view.resetRotation': () => p.rotateTo(0),
    'view.mirrorX': () => p.flip(), 'view.mirrorY': () => p.flipVertical(),
    'tool.brush': () => { tool = 'brush'; p.keys.delete('Alt'); if (p.brushName === 'eraser') p.selectBrush(lastPaintBrush); tell('tool', 'brush', 'settings', 'status'); },
    'tool.eraser': () => { tool = 'brush'; p.keys.delete('Alt'); if (p.brushName !== 'eraser') lastPaintBrush = p.brushName; p.selectBrush('eraser'); tell('tool', 'brush', 'settings', 'status'); },
    'tool.eyedropper': () => { tool = 'eyedropper'; p.keys.add('Alt'); tell('tool', 'settings'); },
    'brush.smaller': () => { const s = p.settings.size; p.setBrush({ size: Math.max(1, Math.min(s - 1, Math.round(s / 1.12))) }); tell('settings', 'status'); },
    'brush.larger': () => { const s = p.settings.size; p.setBrush({ size: Math.min(500, Math.max(s + 1, Math.round(s * 1.12))) }); tell('settings', 'status'); },
    'color.swap': () => { [p.color, bg] = [bg, p.color]; tell('color'); },
    'file.exportOnPaper': async () => {   // on paper even when the paper is hidden on screen
      const shown = p.doc.paperVisible; p.doc.paperVisible = true;
      const png = p.exportPng(); p.doc.paperVisible = shown; repaint();
      download(await png, 'untitled.png');
    },
    'file.exportTransparent': async () => download(await transparent(), 'untitled-transparent.png'),
    'file.import': () => importImage(),
  };
  const toggle = (L, key) => { p.doc.setLayerProperty(p.doc.layers.indexOf(L), key, !L[key]); tell('layers', 'commands'); };
  const WHEN = {
    canUndo: () => p.doc.undoStack.length ? null : 'Nothing to undo', canRedo: () => p.doc.redoStack.length ? null : 'Nothing to redo',
    canDeleteLayer: () => p.doc.layers.length > 1 ? null : 'The last layer cannot be deleted',
    canClearLayer: () => !cur().visible ? `${cur().name} is hidden` : cur().locked ? `${cur().name} is locked` : null,
  };
  const CHECKED = { 'view.mirrorX': () => p.view.flipped, 'view.mirrorY': () => p.view.flippedV, 'layer.toggleVisible': () => cur().visible, 'layer.toggleLock': () => cur().locked, 'layer.alphaLock': () => cur().alphaLocked };

  // The paper changed: every pixel may look different, so recompose all of it.
  function repaint() { p.doc.markAllDirty(); p.present(); tell('layers'); }
  // Keys with a dot are one field of a group the brush keeps together: curve.low,
  // smoothing.mode, pressureSmoothing.amount. A change replaces the group with a new object,
  // so no two brushes can ever share one.
  function settingValue(key, st) {
    const [group, field] = key.split('.');
    return field ? st[group]?.[field] : st[key];
  }
  function setSetting(key, v) {
    const [group, field] = key.split('.');
    if (field) { p.setBrush({ [group]: { ...p.settings[group], [field]: v } }); return; }
    p.setBrush({ [key]: v });
  }

  const app = {
    attachCanvas(h, sh) {
      host = h; shell = sh; prefs = sh.prefs;
      const box = document.createElement('div'); box.style.cssText = 'position:absolute;inset:0';
      const view = document.createElement('canvas'), overlay = document.createElement('canvas');
      for (const c of [view, overlay]) c.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none';
      overlay.style.pointerEvents = 'none';
      box.append(view, overlay); host.el.append(box);
      // Only contacts that start on the canvas, with nothing open over it, reach the engine;
      // and a hidden or locked layer refuses paint here, with the reason (pan and pick still work).
      // The engine decides contact sample by sample (Layer 6), so a move with the pen down
      // starts a stroke even without a pointerdown here: moves of a refused contact, or of
      // one that started outside the canvas, are stopped too, until it lifts.
      const refused = new Set();
      box.addEventListener('pointerdown', e => {
        if (!host.owns(e)) { e.stopPropagation(); return; }
        if (!p.keys.has(' ') && !p.keys.has('Alt') && refuses()) { refused.add(e.pointerId); e.stopPropagation(); }
        else if (eraserKey) eraserKey.drew = true;
      }, true);
      box.addEventListener('pointermove', e => {
        if (refused.has(e.pointerId) || (e.buttons && !host.owns(e) && !p.stroke)) e.stopPropagation();
      }, true);
      for (const t of ['pointerup', 'pointercancel']) box.addEventListener(t, e => { if (refused.delete(e.pointerId)) e.stopPropagation(); }, true);
      p = new PainterApp({ view, overlay, docWidth, docHeight, accept: { pen: true, mouse: true, touch: false } });
      p.surround = host.surround();
      host.onThemeChange(c => { p.surround = c; p.viewDirty = true; });
      const promoted = prefs.get('reference.promoted', DEFAULT_PROMOTED);
      app.promoted = promoted;
      p.onChange = () => {
        const s = signature(); if (s !== last) { last = s; tell('view', 'status', 'color', 'layers', 'commands', 'documents', 'settings'); }
        const l = lagSignature(); if (l !== lastLag) { lastLag = l; tell('status'); }
      };
      app.engine = p;   // for the checks
      // The engine does its work once per frame: time it, and tell the shell (for the benchmark).
      const engineFrame = p.frame.bind(p);
      p.frame = now => { const t0 = performance.now(); engineFrame(now); shell.frameWork?.(performance.now() - t0); };
    },
    snapshot() {
      if (!p) return {};
      const st = p.settings, name = p.brushName;
      const promoted = app.promoted[name] ?? [];
      const settings = SETTINGS.filter(d => settingValue(d.key, st) !== undefined).map(d => {
        const raw = settingValue(d.key, st);
        if (d.kind === 'choice') return { path: 'brush.' + d.key, label: d.label, kind: 'choice', value: raw, options: d.options, promoted: promoted.includes(d.key) };
        return d.kind === 'check'
          ? { path: 'brush.' + d.key, label: d.label, kind: 'check', value: !!raw, promoted: promoted.includes(d.key) }
          : { path: 'brush.' + d.key, label: d.label, kind: 'slider', value: Math.round(raw * (d.scale ?? 1) * 100) / 100, min: d.min, max: d.max, step: d.step ?? 1, unit: d.unit, promoted: promoted.includes(d.key) };
      });
      const L = cur(), deg = Math.round(p.view.angle * 180 / Math.PI);
      return {
        documents: [{ id: 'd1', name: 'Untitled', dirty: p.doc.undoStack.length > 0 }], currentDocumentId: 'd1', revision: p.doc.revision,
        view: { zoom: p.view.zoom, angle: deg, mirrorX: p.view.flipped, mirrorY: p.view.flippedV },
        tool, brushes: Object.keys(BRUSHES).map(id => ({ id, name: NAMES[id], icon: ICONS[id], erases: !!BRUSHES[id].erase })), currentBrushId: name,
        paintOrErase: p.eraseMode ? 'erase' : 'paint', settings,
        color: { fg: hex(p.color), bg: hex(bg), favorites: prefs.get('reference.favorites', Array(8).fill(null)) },
        layers: [...p.doc.layers].reverse().map(L => ({ id: idOf(L), kind: 'paint', name: L.name, visible: L.visible, locked: L.locked, alphaLocked: L.alphaLocked, opacity: L.opacity, blend: 'Normal', changed: changedCount(L), depth: 0 })),
        documentSize: { width: p.doc.width, height: p.doc.height },
        currentLayerId: idOf(L), paper: { color: hex(p.doc.paper.map(v => v / 255)), visible: p.doc.paperVisible },
        status: [`${Math.round(p.view.zoom * 1000) / 10}%`, `${deg}°`, ...(p.view.flipped || p.view.flippedV ? ['mirrored'] : []), `${NAMES[name]} ${Math.round(st.size)} px`, L.name,
          `undo ${(p.doc.undoBytes / 1048576).toFixed(1)} MB`, ...lagStatus()],
      };
    },
    isEnabled(id) {
      const c = shell.registry.get(id), why = c?.when && WHEN[c.when] ? WHEN[c.when]() : null;
      if (!RUN[id] && !c?.held && !c?.hold && !shell.handles(id)) return { enabled: false, reason: 'Not in the reference app yet' };
      return { enabled: !why, reason: why ?? undefined, checked: CHECKED[id]?.() };
    },
    run(id) { RUN[id]?.(); tell('view', 'status'); },
    setValue(path, v, phase) {
      if (path.startsWith('brush.') && SETTINGS.some(d => 'brush.' + d.key === path)) {
        const d = SETTINGS.find(d => 'brush.' + d.key === path);
        setSetting(d.key, d.kind === 'check' ? !!v : d.kind === 'choice' ? v : v / (d.scale ?? 1)); tell('settings', 'status'); return;
      }
      switch (path) {
        case 'brush.current': if (v !== 'eraser') lastPaintBrush = v; p.selectBrush(v); tool = 'brush'; p.keys.delete('Alt'); tell('tool', 'brush', 'settings', 'status'); return;
        case 'brush.paintOrErase': p.eraseMode = v === 'erase'; return;
        case 'brush.promoted': { const k = v.path.slice(6), set = new Set(app.promoted[p.brushName] ?? []); v.on ? set.add(k) : set.delete(k); app.promoted = { ...app.promoted, [p.brushName]: [...set] }; prefs.set('reference.promoted', app.promoted); tell('settings'); return; }
        case 'color.fg': p.color = rgb(v); tell('color'); return;
        case 'color.favorites': prefs.set('reference.favorites', v); return;
        case 'paper.color': p.doc.paper = rgb(v).map(c => Math.round(c * 255)); repaint(); return;
        case 'layer.current': p.doc.active = p.doc.layers.indexOf(layerById(v)); tell('layers', 'status', 'commands'); return;
        case 'layer.visible': case 'layer.locked': case 'layer.alphaLocked':
          if (v === 'paper') { if (path === 'layer.visible') { p.doc.paperVisible = !p.doc.paperVisible; repaint(); } return; }
          toggle(layerById(v), path.slice(6)); return;
        case 'layer.name': { const L = layerById(v.id); p.doc.setLayerProperty(p.doc.layers.indexOf(L), 'name', v.name); tell('layers', 'status'); return; }
        case 'layer.move': {
          const L = layerById(v.id), T = layerById(v.target), from = p.doc.layers.indexOf(L);
          // The list is top first, the stack bottom first: "above" the target is one higher in the stack.
          let to = p.doc.layers.indexOf(T) + (v.above ? 1 : 0); if (from < to) to--;
          p.doc.moveLayer(from, to); tell('layers', 'commands'); return;
        }
        case 'layer.opacity': {
          const L = cur(), i = p.doc.active;
          if (phase === 'begin') opacityFrom = L.opacity;
          if (phase === 'end') { p.doc.setLayerProperty(i, 'opacity', v, opacityFrom ?? L.opacity); opacityFrom = null; }
          else { L.opacity = v; p.doc.markAllDirty(); }
          tell('layers'); return;
        }
        case 'view.zoom': { const c = p.viewCanvas; p.view.setAbout(c.width / 2, c.height / 2, { zoom: v }); p.viewDirty = true; return; }
        case 'view.angle': p.rotateTo(v); return;
      }
    },
    keyHeld(id, down) {
      if (id === 'tool.pan') { down ? p.keys.add(' ') : p.keys.delete(' '); return; }
      if (id === 'tool.eyedropperHeld') { if (tool !== 'eyedropper') down ? p.keys.add('Alt') : p.keys.delete('Alt'); return; }
      if (id !== 'tool.eraser') return;
      // E: tapped, switch and stay (tap again to go back); held, or drawn with, use it only while held.
      if (down) { eraserKey = { at: performance.now(), wasBrush: p.brushName, wasEraser: p.brushName === 'eraser', drew: false }; if (!eraserKey.wasEraser) RUN['tool.eraser'](); return; }
      const k = eraserKey; eraserKey = null; if (!k) return;
      const held = performance.now() - k.at > 250 || k.drew;
      if (k.wasEraser && !held) RUN['tool.brush']();
      else if (held && !k.wasEraser) { p.selectBrush(k.wasBrush); tell('tool', 'brush', 'settings', 'status'); }
    },
    thumbnail(id, w, h) {
      const L = layerById(id); if (!L) return null;
      const W = p.doc.width, H = p.doc.height, out = new ImageData(w, h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const s = (Math.floor((y + 0.5) * H / h) * W + Math.floor((x + 0.5) * W / w)) * 4, d = (y * w + x) * 4, a = L.px[s + 3];
        if (a) { out.data[d] = L.px[s] * 255 / a; out.data[d + 1] = L.px[s + 1] * 255 / a; out.data[d + 2] = L.px[s + 2] * 255 / a; out.data[d + 3] = a; }
      }
      return out;
    },
    notes: () => 'The reference painting app: the guide\'s painter engine (Part 2) behind the ready-made shell. Smoothing belongs to each brush: None, Basic or Pulled string, with an Amount from 0 to 100 (more smoothing, more lag), and pressure smoothing (P.) separately. The status bar shows the lag while drawing, and the stroke\'s average and largest after the pen lifts. Not yet here: brush hardness, the brush preview and the square curve editor in the settings flyout, and the unsaved-changes warning.',
  };
  // A layer's pixels change through undo steps; count them to know when its thumbnail is stale.
  const counts = new WeakMap();
  function changedCount(L) {
    const n = p.doc.undoStack.filter(s => s.layer === L && s.kind === 'pixels').length + p.doc.redoStack.filter(s => s.layer === L && s.kind === 'pixels').length * 1000;
    const prev = counts.get(L); if (!prev || prev.n !== n) counts.set(L, { n, v: (prev?.v ?? 0) + 1 });
    return counts.get(L).v;
  }
  return app;
}
