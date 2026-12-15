// The shell's controls. Each is a function that makes one control from plain options and
// returns { el, update(...) }. None knows about the app: they report what the artist did
// through callbacks, and every report also goes to `log` (the galleries show it).
import { icon } from './icons.js';
// The color picker reference's code (painting-app-ui/colour-picker-reference), copied unchanged
// so the shell is one folder; the conformance check compares the copies with the originals.
import { ColorPicker } from './picker/picker.js';
import { hexToRgb, rgbToHex } from './picker/colour.js';

const h = (tag, props = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null) el.append(kid);
  return el;
};
export { h };
const noop = () => {};

// A button showing only an icon. Its label and shortcut are its tooltip and accessible name.
export function iconButton({ icon: name, label, small = false, pressed = null, onClick = noop, log = noop }) {
  const el = h('button', { class: 'icon-btn' + (small ? ' small' : ''), type: 'button', 'aria-label': label, 'data-tip': label, html: icon(name, 16) });
  if (pressed !== null) el.setAttribute('aria-pressed', String(!!pressed));
  el.addEventListener('click', e => { log('click', label); onClick(e); });
  return { el, update({ pressed: p, disabled, label: l } = {}) {
    if (p !== undefined) el.setAttribute('aria-pressed', String(!!p));
    if (disabled !== undefined) el.disabled = !!disabled;
    if (l) { el.setAttribute('aria-label', l); el.dataset.tip = l; }
  } };
}

// A foldable section of a dock: a header (title, fold triangle, buttons at the right) and a body.
export function section({ id, title, buttons = [], folded = false, grow = false, onFold = noop, log = noop }) {
  const titleEl = h('span', {}, title);
  const tri = h('span', { html: icon('chevronDown', 12) });
  const fold = h('button', { class: 'fold', type: 'button', 'aria-expanded': String(!folded) }, tri, titleEl);
  const body = h('div', { class: 'section-body' });
  const el = h('section', { class: 'section' + (grow ? ' grow' : '') + (folded ? ' folded' : ''), 'data-section': id },
    h('div', { class: 'section-header' }, fold, ...buttons), body);
  const set = f => { el.classList.toggle('folded', f); fold.setAttribute('aria-expanded', String(!f)); tri.innerHTML = icon(f ? 'chevronRight' : 'chevronDown', 12); };
  set(folded);
  fold.addEventListener('click', () => { const f = !el.classList.contains('folded'); set(f); log('fold', f); onFold(f); });
  return { el, body, setTitle: t => { titleEl.textContent = t; }, setFolded: set };
}

// One setting: label, slider, and a number you can always see and type. One drag reports
// begin, any number of change, then end, so the app makes it one undo step.
export function settingRow({ label, value, min = 0, max = 100, step = 1, unit = '', onValue = noop, log = noop }) {
  const range = h('input', { type: 'range', min: String(min), max: String(max), step: String(step), 'aria-label': label });
  const num = h('input', { type: 'number', min: String(min), max: String(max), step: String(step), 'aria-label': label + ' value', class: 'num' });
  const el = h('div', { class: 'row', 'data-setting': label }, h('label', {}, label), range, num, h('span', { class: 'unit' }, unit));
  let dragging = false;
  const send = (phase, v) => { log(phase, v); onValue(phase, v); };
  range.addEventListener('pointerdown', () => { dragging = true; send('begin', +range.value); });
  range.addEventListener('input', () => { num.value = range.value; if (!dragging) send('begin', +range.value); dragging = true; send('change', +range.value); });
  range.addEventListener('change', () => { dragging = false; send('end', +range.value); });
  num.addEventListener('change', () => {
    const v = Math.min(+range.max, Math.max(+range.min, +num.value || 0));
    num.value = v; range.value = v; send('begin', v); send('change', v); send('end', v);
  });
  // A new value, and, when the brush changed, its range: the row stays, so nothing is rebuilt.
  const update = (v, r = null) => {
    if (r) for (const k of ['min', 'max', 'step']) if (r[k] != null) { range[k] = String(r[k]); num[k] = String(r[k]); }
    if (document.activeElement !== num) num.value = v; range.value = v;
  };
  update(value);
  return { el, update, inputs: [range, num] };
}

export function checkRow({ label, value, onValue = noop, log = noop }) {
  const box = h('input', { type: 'checkbox', 'aria-label': label });
  box.checked = !!value;
  box.addEventListener('change', () => { log('change', box.checked); onValue('begin', box.checked); onValue('change', box.checked); onValue('end', box.checked); });
  return { el: h('div', { class: 'row' }, h('label', {}, label), box), update: v => { box.checked = !!v; } };
}

export function choiceRow({ label, value, options, onValue = noop, log = noop }) {
  const sel = h('select', { 'aria-label': label }, options.map(o => h('option', { value: o.value }, o.label)));
  sel.value = value;
  sel.addEventListener('change', () => { log('change', sel.value); onValue('begin', sel.value); onValue('change', sel.value); onValue('end', sel.value); });
  return { el: h('div', { class: 'row' }, h('label', {}, label), sel), update: v => { sel.value = v; } };
}

// A two- or three-part switch of icons (paint or erase; painting on layer or mask).
export function segmented({ label, options, value, onChange = noop, log = noop }) {
  const btns = options.map(o => h('button', { type: 'button', 'aria-label': o.label, 'data-tip': o.label, 'data-value': o.value, html: o.icon ? icon(o.icon) : o.label }));
  const el = h('div', { class: 'segmented', role: 'group', 'aria-label': label }, btns);
  const update = v => btns.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.value === v)));
  btns.forEach(b => b.addEventListener('click', () => { log('change', b.dataset.value); update(b.dataset.value); onChange(b.dataset.value); }));
  update(value);
  return { el, update };
}

// The color section's contents: swatches and swap, hex, the wheel, R G B, favorites.
// `single`: one color only (the paper's), with no background color and no swap.
export function colorPanel({ fg = '#141a24', bg = '#ffffff', favorites = Array(8).fill(null), plain = false, single = false, onColor = noop, onSwap = noop, onFavorites = noop, log = noop }) {
  if (plain) {   // stage 2A: one plain color field
    const input = h('input', { type: 'color', 'aria-label': 'Color', value: fg });
    input.addEventListener('input', () => { log('color', input.value); onColor(input.value); });
    return { el: h('div', { class: 'row' }, h('label', {}, 'Color'), input), update: s => { input.value = s.fg; } };
  }
  const fgB = h('button', { class: 'fg', type: 'button', 'aria-label': 'Foreground color', 'data-tip': 'Foreground color' });
  const bgB = h('button', { class: 'bg', type: 'button', 'aria-label': 'Background color', 'data-tip': 'Background color' });
  const swap = iconButton({ icon: 'swap', label: 'Swap foreground and background (X)', small: true, onClick: () => { log('swap'); onSwap(); } });
  const hex = h('input', { class: 'field', 'aria-label': 'Hex', style: 'width: var(--hex-field); text-align: left' });
  const wheel = h('canvas', { class: 'wheel', 'aria-label': 'Hue ring and saturation-value triangle' });
  const rgbIn = ['R', 'G', 'B'].map(c => h('input', { type: 'number', min: '0', max: '255', 'aria-label': c, class: 'num' }));
  const favRow = h('div', { class: 'favorites' });
  let favs = favorites.slice(), current = fg, dragFrom = null;
  const picker = new ColorPicker({ wheel, hex }, { onChange: rgb => { current = rgbToHex(rgb); showRgb(rgb); fgB.style.background = current; log('color', current); onColor(current); } });
  const showRgb = rgb => rgbIn.forEach((el, i) => { if (document.activeElement !== el) el.value = [rgb.r, rgb.g, rgb.b][i]; });
  rgbIn.forEach(el => el.addEventListener('change', () => {
    const [r, g, b] = rgbIn.map(x => Math.min(255, Math.max(0, Math.round(+x.value || 0))));
    picker.setRgb({ r, g, b });
  }));
  const drawFavs = () => {
    favRow.replaceChildren(...favs.map((f, i) => {
      const b = h('button', { type: 'button', class: f ? 'filled' : '', 'aria-label': f ? `Favorite ${i + 1}: ${f}` : `Favorite ${i + 1}: empty, tap to save the current color`, 'data-tip': f ? `${f}: tap to use, right-click to clear` : 'Empty: tap to save the current color' });
      if (f) b.style.background = f;
      b.addEventListener('click', () => {
        if (favs[i]) { log('favorite.pick', i); picker.setRgb(hexToRgb(favs[i])); }
        else { favs[i] = current; log('favorite.save', i); onFavorites(favs.slice()); drawFavs(); }
      });
      b.addEventListener('contextmenu', e => { e.preventDefault(); if (!favs[i]) return; favs[i] = null; log('favorite.clear', i); onFavorites(favs.slice()); drawFavs(); });
      b.addEventListener('pointerdown', () => { dragFrom = i; });
      b.addEventListener('pointerup', () => {
        if (dragFrom != null && dragFrom !== i) { [favs[dragFrom], favs[i]] = [favs[i], favs[dragFrom]]; log('favorite.swap', [dragFrom, i]); onFavorites(favs.slice()); drawFavs(); }
        dragFrom = null;
      });
      return b;
    }));
  };
  const el = h('div', {},
    h('div', { class: 'color-head' }, single ? h('div', { class: 'swatch-one' }, fgB) : h('div', { class: 'swatches' }, fgB, bgB), single ? '' : swap.el, hex),
    wheel,
    h('div', { class: 'rgb' }, rgbIn.map((x, i) => h('label', {}, 'RGB'[i], x))),
    h('div', { class: 'small-label' }, 'Favorites'), favRow);
  const update = s => {
    if (s.fg && s.fg !== current) { current = s.fg; picker.setRgb(hexToRgb(s.fg), { notify: false }); showRgb(hexToRgb(s.fg)); }
    fgB.style.background = current; bgB.style.background = s.bg ?? bg;
    if (s.favorites && JSON.stringify(s.favorites) !== JSON.stringify(favs)) { favs = s.favorites.slice(); drawFavs(); }
  };
  picker.setRgb(hexToRgb(fg), { notify: false }); showRgb(hexToRgb(fg)); drawFavs(); update({ fg, bg, favorites });
  return { el, update, picker };
}

// The layer list. Rows are rebuilt from the snapshot's layers; thumbnails are asked for only
// when a layer's `changed` counter moves.
export function layerList({ stage = '2B', onSelect = noop, onToggle = noop, onMenu = noop, onRename = noop, onMove = noop, onPaperColor = noop, getThumb = () => null, log = noop }) {
  const el = h('div', { class: 'layer-list', role: 'listbox', 'aria-label': 'Layers' });
  const thumbs = new Map();   // id -> { changed, canvas }
  const full = stage !== '2A';
  let layers = [], dragId = null;
  const thumbFor = (L, tw, th) => {
    let t = thumbs.get(L.id);
    if (!t) { t = { changed: -1, canvas: h('canvas', { class: 'thumb', width: tw, height: th }) }; thumbs.set(L.id, t); }
    if (t.changed !== L.changed) {
      const img = getThumb(L.id, tw, th);
      if (img) t.canvas.getContext('2d').putImageData(img, 0, 0);
      t.changed = L.changed;
    }
    return t.canvas;
  };
  const tog = (L, kind, on, iconOn, iconOff, labelOn, labelOff) => {
    const b = h('button', { class: 'tog', type: 'button', 'aria-pressed': String(on), 'aria-label': (on ? labelOn : labelOff) + ' ' + L.name, 'data-tip': on ? labelOn : labelOff, html: icon(on ? iconOn : iconOff, 14) });
    b.addEventListener('click', e => { e.stopPropagation(); log('toggle', [L.id, kind]); onToggle(L.id, kind); });
    return b;
  };
  const rename = (row, L) => {
    const nameEl = row.querySelector('.name'), input = h('input', { class: 'rename', value: L.name, 'aria-label': 'Layer name' });
    nameEl.replaceWith(input); input.focus(); input.select();
    let done = false;
    const finish = ok => { if (done) return; done = true; if (ok && input.value.trim()) { log('rename', [L.id, input.value.trim()]); onRename(L.id, input.value.trim()); } input.replaceWith(nameEl); };
    input.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') finish(true); if (e.key === 'Escape') finish(false); });
    input.addEventListener('blur', () => finish(true));
  };
  // The paper's swatch: double-click it to change the paper's color, as in Clip Studio Paint.
  const paperSwatch = color => {
    const b = h('button', { class: 'swatch', type: 'button', style: `background:${color}`, 'aria-label': `Paper color ${color}: double-click to change`, 'data-tip': 'Double-click to change the paper color' });
    b.addEventListener('dblclick', e => { e.stopPropagation(); log('paper.color'); onPaperColor(b.getBoundingClientRect()); });
    return b;
  };
  const update = ({ layers: ls = [], currentLayerId, paper, thumbSize = { width: 40, height: 30 }, highlight } = {}) => {
    layers = ls;
    const rows = ls.map(L => {
      const row = h('div', { class: 'layer-row' + (highlight === L.id ? ' highlight' : ''), role: 'option', 'aria-selected': String(L.id === currentLayerId), 'data-layer': L.id, style: `padding-left: calc(4px + ${L.depth || 0} * var(--tree-indent))` },
        full ? h('span', { class: 'grip', html: icon('grip', 12), 'aria-hidden': 'true' }) : null,
        tog(L, 'visible', L.visible, 'eye', 'eyeOff', 'Hide', 'Show'),
        full ? tog(L, 'locked', L.locked, 'lock', 'unlock', 'Unlock', 'Lock') : null,
        full ? tog(L, 'alphaLocked', L.alphaLocked, 'alphaLock', 'alphaLock', 'Alpha lock off', 'Alpha lock') : null,
        full ? thumbFor(L, thumbSize.width, thumbSize.height) : null,
        h('div', { class: 'names' }, h('div', { class: 'name' }, L.name), h('div', { class: 'meta tnum' }, `${full ? (L.blend || 'Normal') + ' · ' : ''}${Math.round((L.opacity ?? 1) * 100)}%`)));
      row.addEventListener('click', () => { log('select', L.id); onSelect(L.id); });
      row.addEventListener('dblclick', () => full && rename(row, L));
      row.addEventListener('contextmenu', e => { e.preventDefault(); log('menu', L.id); onSelect(L.id); onMenu(L.id, e.clientX, e.clientY); });
      let press = null;   // a long press opens the menu too, for pens without a barrel button
      row.addEventListener('pointerdown', e => {
        if (e.button > 0) return;
        if (full && e.target.closest('.grip')) { dragId = L.id; row.setPointerCapture?.(e.pointerId); return; }
        press = setTimeout(() => { press = null; log('menu', L.id); onSelect(L.id); onMenu(L.id, e.clientX, e.clientY); }, 500);
      });
      const cancelPress = () => { clearTimeout(press); press = null; };
      row.addEventListener('pointerup', cancelPress); row.addEventListener('pointerleave', cancelPress);
      return row;
    });
    if (paper) rows.push(h('div', { class: 'layer-row paper', 'data-layer': 'paper' },
      h('button', { class: 'tog', type: 'button', 'aria-pressed': String(paper.visible), 'aria-label': (paper.visible ? 'Hide' : 'Show') + ' paper', 'data-tip': paper.visible ? 'Hide' : 'Show', html: icon(paper.visible ? 'eye' : 'eyeOff', 14), onclick: () => { log('toggle', ['paper', 'visible']); onToggle('paper', 'visible'); } }),
      paperSwatch(paper.color), h('span', {}, 'Paper')));
    el.replaceChildren(...rows);
  };
  // Dragging a row by its grip: show where it lands, drop on pointer up, Escape cancels.
  const clearDrop = () => el.querySelectorAll('.drop-above,.drop-below').forEach(r => r.classList.remove('drop-above', 'drop-below'));
  let target = null;
  el.addEventListener('pointermove', e => {
    if (!dragId) return;
    clearDrop(); target = null;
    const row = document.elementFromPoint(e.clientX, e.clientY)?.closest('.layer-row[data-layer]:not(.paper)');
    if (!row || row.dataset.layer === dragId) return;
    const r = row.getBoundingClientRect(), above = e.clientY < r.top + r.height / 2;
    row.classList.add(above ? 'drop-above' : 'drop-below');
    target = { id: row.dataset.layer, above };
  });
  el.addEventListener('pointerup', () => { if (dragId && target) { log('move', [dragId, target]); onMove(dragId, target.id, target.above); } dragId = null; target = null; clearDrop(); });
  window.addEventListener('keydown', e => { if (dragId && e.key === 'Escape') { dragId = null; target = null; clearDrop(); } });
  return { el, update, rename: id => { const row = el.querySelector(`.layer-row[data-layer="${id}"]`); const L = layers.find(x => x.id === id); if (row && L) rename(row, L); } };
}
