// The control gallery: every control the shell builds, each alone, at a width you choose,
// in either theme, enabled or disabled, with usual data, data at its limits, or none; and a
// log of everything each control reports. Check a control here before looking for it in the app.
import { loadSpec, applyTokens, GUIDE_SPEC } from './tokens.js';
import { h, iconButton, section, settingRow, checkRow, choiceRow, segmented, colorPanel, layerList } from './controls.js';
import { ICON_NAMES } from './icons.js';

const { tokens: T } = await loadSpec(GUIDE_SPEC);
const q = new URLSearchParams(location.search);
const $ = id => document.getElementById(id);
for (const k of ['width', 'theme', 'data']) if (q.get(k)) $(k).value = q.get(k);
$('disabled').checked = q.get('disabled') === '1';

const LONG = 'A layer with a very long name that cannot fit in the row';
const thumb = (w, hh, seed) => {   // a made-up thumbnail: a few strokes
  const c = new OffscreenCanvas(w, hh).getContext('2d');
  c.strokeStyle = ['#d04040', '#2050c0', '#208040'][seed % 3]; c.lineWidth = 3; c.beginPath();
  for (let i = 0; i <= 10; i++) c.lineTo(i * w / 10, hh / 2 + Math.sin(i + seed) * hh / 3);
  c.stroke(); return c.getImageData(0, 0, w, hh);
};
const layersFor = data => data === 'empty' ? [] : data === 'limits'
  ? Array.from({ length: 30 }, (_, i) => ({ id: 'L' + i, kind: 'paint', name: i === 0 ? LONG : `Layer ${30 - i}`, visible: i % 4 !== 1, locked: i % 5 === 2, alphaLocked: i % 3 === 0, opacity: (i * 7 % 100) / 100, blend: i === 0 ? 'Linear burn' : 'Normal', changed: 0, depth: 0 }))
  : ['Ink', 'Color', 'Sketch'].map((n, i) => ({ id: 'L' + i, kind: 'paint', name: n, visible: i !== 2, locked: false, alphaLocked: i === 1, opacity: i === 2 ? 0.4 : 1, blend: 'Normal', changed: 0, depth: 0 }));

// Each entry makes one control from the bar's choices and a log function.
const CONTROLS = {
  iconButton: ({ log }) => h('div', { class: 'btn-row' }, ['brush', 'eraser', 'eyedropper', 'add', 'trash'].map((n, i) => iconButton({ icon: n, label: `${n} (${'BEI'[i] ?? 'Ctrl+' + i})`, pressed: i === 0 ? true : null, log }).el)),
  iconButtonSmall: ({ log }) => h('div', { class: 'btn-row' }, ['add', 'duplicate', 'trash', 'zoomIn', 'zoomOut'].map(n => iconButton({ icon: n, label: n, small: true, log }).el)),
  icons: () => h('div', { class: 'btn-row', style: 'flex-wrap: wrap' }, ICON_NAMES.map(n => iconButton({ icon: n, label: n }).el)),
  section: ({ data, log }) => {
    const s = section({ id: 'g', title: data === 'limits' ? 'Brush options of a long name' : 'Brush options', buttons: [h('button', { class: 'link', type: 'button' }, 'Settings…')], log });
    if (data !== 'empty') s.body.append(settingRow({ label: 'Size', value: 16, max: 300, unit: 'px', log }).el);
    return s.el;
  },
  settingRow: ({ data, log }) => h('div', {}, data === 'limits'
    ? [settingRow({ label: 'Size', value: 1000, min: 1, max: 1000, unit: 'px', log }).el, settingRow({ label: 'Spacing between dabs', value: 0.05, min: 0.01, max: 2, step: 0.01, unit: '×', log }).el, settingRow({ label: 'Angle', value: -180, min: -180, max: 180, unit: '°', log }).el]
    : [settingRow({ label: 'Size', value: 16, max: 300, unit: 'px', log }).el, settingRow({ label: 'Opacity', value: 100, unit: '%', log }).el]),
  checkRow: ({ data, log }) => checkRow({ label: data === 'limits' ? 'Spray while held still' : 'Spray still', value: true, log }).el,
  choiceRow: ({ data, log }) => choiceRow({ label: 'Blend', value: 'normal', log, options: (data === 'limits' ? ['Normal', 'Linear dodge (add)', 'Color burn', 'Linear burn', 'Multiply', 'Screen', 'Overlay', 'Soft light', 'Hard light', 'Difference'] : ['Normal', 'Multiply', 'Screen']).map(l => ({ value: l.toLowerCase(), label: l })) }).el,
  segmented: ({ log }) => segmented({ label: 'Paint or erase', value: 'paint', log, options: [{ value: 'paint', icon: 'paint', label: 'Paint' }, { value: 'erase', icon: 'erase', label: 'Erase with this brush' }] }).el,
  colorPanel: ({ data, log }) => colorPanel({ fg: data === 'limits' ? '#ffffff' : '#d04040', bg: data === 'limits' ? '#000000' : '#ffffff', log,
    favorites: data === 'limits' ? ['#ff0000', '#00ff00', '#0000ff', '#ffff00', '#00ffff', '#ff00ff', '#000000', '#ffffff'] : data === 'empty' ? Array(8).fill(null) : ['#d04040', '#2050c0', null, null, null, null, null, null] }).el,
  colorPanelPlain: ({ log }) => colorPanel({ plain: true, fg: '#141a24', log }).el,
  layerList: ({ data, log }) => {
    const layers = layersFor(data), list = layerList({ log, getThumb: (id, w, hh) => thumb(w, hh, +id.slice(1)), onMove: () => {}, onRename: () => {} });
    list.update({ layers, currentLayerId: layers[0]?.id, paper: { color: '#ffffff', visible: true }, thumbSize: T.controls.layerThumb, highlight: data === 'limits' ? 'L2' : null });
    return h('div', { style: data === 'limits' ? 'height: 360px; overflow: auto' : '' }, list.el);
  },
};

function draw() {
  const width = $('width').value, theme = $('theme').value, data = $('data').value, disabled = $('disabled').checked;
  applyTokens(T, theme);
  const only = q.get('control');
  $('grid').replaceChildren(...Object.entries(CONTROLS).filter(([name]) => !only || name === only).map(([name, make]) => {
    const logEl = h('div', { class: 'g-log', 'aria-label': name + ' events' });
    const log = (...a) => { logEl.textContent += `${new Date().toISOString().slice(17, 23)}  ${a.map(x => typeof x === 'object' ? JSON.stringify(x) : x).join(' ')}\n`; logEl.scrollTop = 1e9; };
    let el;
    try { el = make({ data, log }); } catch (e) { el = h('div', { style: 'color: var(--c-danger)' }, 'threw: ' + e.message); }
    const box = h('div', { class: 'g-box', 'data-control': name, style: width === 'free' ? 'width: 240px' : `width: ${width}px; resize: none` }, h('fieldset', { disabled }, el));
    return h('div', { class: 'g-card' }, h('h2', {}, name, h('small', {}, width === 'free' ? 'drag the corner' : width + ' wide')), h('div', { class: 'g-stage' }, box), logEl);
  }));
}
for (const k of ['width', 'theme', 'data', 'disabled']) $(k).addEventListener('change', draw);
draw();
document.documentElement.dataset.ready = '1';
