// The web shell: the painting app's window, built to the shell spec
// (painting-app-ui/shell-spec/), around an app that keeps the contract (contract.md there).
// The shell owns the menus, docks, controls, status bar and surfaces; the app owns the canvas
// and everything behind it.
import { loadSpec, applyTokens } from './tokens.js';
import { Registry, showKey, atStage } from './commands.js';
import { icon } from './icons.js';
import { h, iconButton, section, settingRow, checkRow, choiceRow, segmented, colorPanel, layerList } from './controls.js';

const TYPING = 'input:not([type=range]):not([type=checkbox]):not([type=radio]):not([type=button]):not([type=color]), textarea, select, [contenteditable=true]';

export const prefs = {
  get(key, fallback) { try { const v = localStorage.getItem(key); return v == null ? fallback : JSON.parse(v); } catch { return fallback; } },
  set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode, full */ } },
};

// `faults` is for the conformance check's own test only: each name breaks one rule on purpose.
export async function createShell({ root = document.body, app, stage = '2B', spec = null, faults = new Set() }) {
  const { tokens, commands } = spec ?? await loadSpec();
  const reg = new Registry(commands, stage);
  const T = tokens, at = s => atStage(s, stage);
  const shell = { tokens: T, registry: reg, stage, problems: [...reg.clashes.map(c => 'key clash: ' + c)], prefs, showKey };

  // ---- theme ----
  const dark = matchMedia('(prefers-color-scheme: dark)');
  let themePref = prefs.get('shell.theme', 'system');
  const themeCallbacks = [];
  const resolvedTheme = () => themePref === 'system' ? (dark.matches ? 'dark' : 'light') : themePref;
  const applyTheme = () => { applyTokens(T, resolvedTheme()); themeCallbacks.forEach(f => f(T.colors[resolvedTheme()].canvasSurround)); };
  dark.addEventListener('change', () => themePref === 'system' && applyTheme());
  applyTheme();

  // ---- the window ----
  const menubar = h('nav', { class: 'menubar', role: 'menubar' });
  const tabstrip = h('div', { class: 'tabstrip', role: 'tablist' });
  const left = h('aside', { class: 'dock left', 'aria-label': 'Tools and color' });
  const host = h('main', { class: 'canvas-host', 'aria-label': 'Canvas' });
  const right = h('aside', { class: 'dock right', 'aria-label': 'Layers' });
  const fields = h('div', { class: 'fields' }), progress = h('div', { class: 'progress', hidden: true });
  const viewEl = h('div', { class: 'view' });
  const statusbar = h('footer', { class: 'statusbar' }, fields, progress, viewEl);
  const win = h('div', { class: 'shell' }, menubar, tabstrip, left, host, right, statusbar);
  root.replaceChildren(win);
  shell.el = win; shell.host = host;

  let snap = {};
  const enabled = (id, args) => { try { return app.isEnabled?.(id, args) ?? { enabled: true }; } catch { return { enabled: true }; } };

  // ---- surfaces: menus, popovers, flyouts, dialogs ----
  const open = [];   // the surfaces that are open, last on top
  const contacts = new Map();   // pointerId -> 'canvas' | 'consumed' | 'other'
  function place(el, anchor) {
    // Below (or beside) the anchor; flipped and moved to stay inside the window.
    const r = el.getBoundingClientRect(), W = innerWidth, H = innerHeight;
    let x = anchor.x, y = anchor.y;
    if (anchor.side === 'right') { x = anchor.right; y = anchor.top; if (x + r.width > W) x = anchor.left - r.width; }
    else if (y + r.height > H && anchor.top - r.height >= 0) y = anchor.top - r.height;
    el.style.left = Math.max(0, Math.min(x, W - r.width)) + 'px';
    el.style.top = Math.max(0, Math.min(y, H - r.height)) + 'px';
  }
  function openSurface(el, { anchor = null, kind = 'menu', onClose = null, modal = false, owner = null } = {}) {
    if (kind !== 'submenu') closeAll();
    const back = document.activeElement;
    let backdrop = null;
    if (modal) { backdrop = h('div', { class: 'dialog-backdrop' }); document.body.append(backdrop); }
    el.classList.add('surface'); el.dataset.surface = kind; el.style.left = '-9999px'; el.style.top = '0px';
    document.body.append(el);
    if (anchor) place(el, anchor);
    else { const r = el.getBoundingClientRect(); el.style.left = (innerWidth - r.width) / 2 + 'px'; el.style.top = Math.max(20, (innerHeight - r.height) / 3) + 'px'; }
    const s = { el, kind, owner, close() {
      const i = open.indexOf(s); if (i < 0) return;
      open.splice(i).reverse().forEach(t => { t.el.remove(); t.backdrop?.remove(); t.owner?.setAttribute('aria-expanded', 'false'); t.onClose?.(); });
      if (back && document.contains(back)) back.focus({ preventScroll: true });
    }, backdrop, onClose };
    open.push(s);
    owner?.setAttribute('aria-expanded', 'true');
    (el.querySelector('[data-autofocus]') || el.querySelector('input,button,[tabindex]') || el).focus({ preventScroll: true });
    return s;
  }
  function closeAll() { open[0]?.close(); }
  shell.openSurfaces = () => open.map(s => s.kind);
  // A tap outside an open surface closes it and is used up by closing it: nothing behind
  // it, the canvas least of all, sees any part of that contact.
  addEventListener('pointerdown', e => {
    consumedClick = null;
    const inside = open.some(s => s.el.contains(e.target) || s.owner?.contains(e.target));
    if (open.length && !inside) {
      if (faults.has('tapThrough')) { closeAll(); contacts.set(e.pointerId, host.contains(e.target) ? 'canvas' : 'other'); return; }
      contacts.set(e.pointerId, 'consumed');
      e.preventDefault(); e.stopPropagation();
      closeAll();
      return;
    }
    contacts.set(e.pointerId, host.contains(e.target) && !open.length ? 'canvas' : 'other');
  }, true);
  for (const t of ['pointermove', 'pointerup', 'pointercancel', 'click', 'contextmenu']) addEventListener(t, e => {
    // The click that follows a used-up contact is the same pointer's, and real: only that one is
    // swallowed. (A timer would also swallow a click made in code straight after, such as a
    // menu opened by a test or by the app.)
    if (contacts.get(e.pointerId) === 'consumed' || (t === 'click' && e.isTrusted && e.pointerId === consumedClick)) { e.stopPropagation(); e.preventDefault?.(); if (t === 'click') consumedClick = null; }
    if (t === 'pointerup' || t === 'pointercancel') { if (contacts.get(e.pointerId) === 'consumed') consumedClick = e.pointerId; contacts.delete(e.pointerId); }
  }, true);
  let consumedClick = null;   // the pointer whose next click is the end of a used-up contact

  // ---- menus ----
  function menuSurface(items, { anchor, owner, kind = 'menu' }) {
    const el = h('div', { class: 'menu', role: 'menu', tabindex: '-1' });
    const rows = [];
    for (const c of items) {
      if (c === null) { el.append(h('div', { class: 'menu-sep', role: 'separator' })); continue; }
      const st = c.custom ? { enabled: true } : enabled(c.id, c.args);
      const checked = c.custom ? c.checked : isChecked(c, st);
      const row = h('div', { class: 'menu-item', role: c.kind === 'toggle' || c.kind === 'choice' ? 'menuitemcheckbox' : 'menuitem', tabindex: '-1',
        'aria-disabled': String(!st.enabled), 'aria-checked': c.kind === 'toggle' || c.kind === 'choice' ? String(!!checked) : null, 'data-command': c.id, title: st.enabled ? '' : st.reason || '' },
        h('span', { class: 'chk', html: checked ? icon('check', 14) : '' }), h('span', {}, c.label),
        c.kind === 'submenu' ? h('span', { class: 'keys', html: icon('chevronRight', 12) }) : h('span', { class: 'keys' }, c.keys?.length ? showKey(c.keys[0]) : ''));
      const activate = () => {
        if (!st.enabled) return;
        if (c.kind === 'submenu') { const sub = (app.submenu?.(c.id) || []).map(x => ({ ...x, custom: true, kind: 'action' })); if (sub.length) menuSurface(sub, { anchor: { ...row.getBoundingClientRect(), side: 'right' }, kind: 'submenu' }); return; }
        closeAll();
        c.custom ? c.run() : runCommand(c.id, c.args);
      };
      row.addEventListener('click', activate);
      row.addEventListener('pointerenter', () => setActive(rows.indexOf(row)));
      rows.push(row); el.append(row);
    }
    let active = -1;
    const setActive = i => { rows.forEach((r, j) => r.classList.toggle('active', j === i)); active = i; rows[i]?.focus({ preventScroll: true }); };
    el.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown') setActive((active + 1) % rows.length);
      else if (e.key === 'ArrowUp') setActive((active - 1 + rows.length) % rows.length);
      else if (e.key === 'Enter' || e.key === ' ' || (e.key === 'ArrowRight' && rows[active]?.querySelector('.keys svg'))) rows[active]?.click();
      else if (e.key === 'Escape') open.at(-1).close();
      else return;
      e.preventDefault(); e.stopPropagation();
    });
    return openSurface(el, { anchor, owner, kind });
  }
  function isChecked(c, st) {
    if (c.kind === 'choice') return c.choice.setting === 'theme' ? themePref === c.choice.value : (snap.settingsValues?.[c.choice.setting] ?? snap[c.choice.setting]) === c.choice.value;
    if (c.kind === 'toggle') return c.id === 'view.hidePanels' ? win.classList.contains('panels-hidden') : !!st.checked;
    return false;
  }
  function buildMenubar() {
    menubar.replaceChildren(...reg.menus().map(m => {
      const b = h('button', { type: 'button', role: 'menuitem', 'aria-haspopup': 'menu', 'aria-expanded': 'false', 'data-menu': m }, m);
      const openIt = () => { const r = b.getBoundingClientRect(); menuSurface(reg.menuItems(m), { anchor: { x: r.left, y: r.bottom, top: r.top }, owner: b }); };
      b.addEventListener('click', () => (open.some(s => s.owner === b) ? closeAll() : openIt()));
      b.addEventListener('pointerenter', () => { if (open.length && open[0].owner?.parentElement === menubar && open[0].owner !== b) openIt(); });
      return b;
    }));
  }
  shell.openMenu = name => menubar.querySelector(`[data-menu="${name}"]`)?.click();

  // ---- commands ----
  const SHELL_RUNS = {
    'view.themeSystem': () => setTheme('system'), 'view.themeLight': () => setTheme('light'), 'view.themeDark': () => setTheme('dark'),
    'view.hidePanels': () => { win.classList.toggle('panels-hidden'); resized(); },
    'help.shortcuts': () => shortcutsDialog(),
    'help.notes': () => dialog('Notes and known limitations', app.notes?.() || 'No notes yet.', ['Close']),
    'brush.settings': () => brushFlyout(),
    'layer.rename': () => list.rename(snap.currentLayerId),
    'file.quit': () => quit(),
  };
  // Quit: ask if anything is unsaved, then close. A page can only close a tab that a script
  // opened; otherwise it stays open, so say so. shell.close is replaceable, for tests.
  shell.close = () => { window.close(); setTimeout(() => { if (!window.closed) notice('A web page cannot close its own tab: close it in the browser'); }, 100); };
  async function quit() {
    const unsaved = (app.snapshot().documents ?? []).filter(d => d.dirty);   // fresh: the drawn one may lag a frame
    if (unsaved.length) {
      const what = unsaved.length === 1 ? `${unsaved[0].name} has unsaved changes.` : `${unsaved.length} documents have unsaved changes.`;
      if (await dialog('Quit', what + ' Quit and lose them?', ['Cancel', 'Quit without saving']) !== 'Quit without saving') return;
    }
    shell.close();
  }
  shell.handles = id => id in SHELL_RUNS;   // the commands the shell runs itself
  function setTheme(t) { themePref = t; prefs.set('shell.theme', t); applyTheme(); }
  function runCommand(id, args) {
    const c = reg.get(id);
    if (!c) { shell.problems.push('unknown command ' + id); return false; }
    if (SHELL_RUNS[id]) { SHELL_RUNS[id](args); return true; }
    const st = enabled(id, args);
    if (!st.enabled) { notice(st.reason || `${c.label} is not available now`); return false; }
    app.run(id, args);
    return true;
  }
  shell.run = runCommand;

  // ---- keys ----
  const heldDown = new Set();
  addEventListener('keydown', e => {
    if (open.length && e.key === 'Escape') { open.at(-1).close(); e.preventDefault(); return; }
    if (e.target.closest?.(TYPING) && !faults.has('keysInFields')) return;          // typing: keys are the field's
    if (open.some(s => s.kind === 'dialog')) return;
    const c = reg.forEvent(e);
    if (!c) return;
    e.preventDefault();
    if (c.held || c.hold) { if (!e.repeat && !heldDown.has(c.id)) { heldDown.add(c.id); app.keyHeld?.(c.id, true); } return; }
    if (!e.repeat || c.id.startsWith('brush.') || c.id.startsWith('view.zoom')) runCommand(c.id);
  });
  addEventListener('keyup', e => {
    for (const id of [...heldDown]) { const c = reg.get(id); if (c.keys.some(k => k.split('+').pop().toLowerCase() === (e.key === ' ' ? 'space' : e.key.toLowerCase()))) { heldDown.delete(id); app.keyHeld?.(id, false); } }
  });
  addEventListener('blur', () => { for (const id of heldDown) app.keyHeld?.(id, false); heldDown.clear(); });

  // ---- tooltips ----
  let tipTimer = null, tipEl = null;
  const hideTip = () => { clearTimeout(tipTimer); tipEl?.remove(); tipEl = null; };
  addEventListener('pointerover', e => {
    const t = e.target.closest?.('[data-tip]'); hideTip();
    if (!t || !t.dataset.tip) return;
    tipTimer = setTimeout(() => { const r = t.getBoundingClientRect(); tipEl = h('div', { class: 'tooltip', role: 'tooltip' }, t.dataset.tip); document.body.append(tipEl); place(tipEl, { x: r.left, y: r.bottom + 4, top: r.top - 4 }); }, T.timing.tooltipDelayMs);
  });
  addEventListener('pointerdown', hideTip, true); addEventListener('keydown', hideTip, true);

  // ---- telling the artist things ----
  let noticeEl = null, noticeTimer = null, highlight = null;
  function notice(text, { layerId = null } = {}) {
    noticeEl?.remove(); clearTimeout(noticeTimer);
    noticeEl = h('div', { class: 'notice', role: 'status' }, text); host.append(noticeEl);
    highlight = layerId; renderLayers();
    noticeTimer = setTimeout(() => { noticeEl?.remove(); noticeEl = null; highlight = null; renderLayers(); }, T.timing.noticeMs);
  }
  function dialog(title, body, buttons) {
    return new Promise(resolve => {
      const el = h('div', { class: 'dialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, h('h2', {}, title), typeof body === 'string' ? h('div', { class: 'body' }, body) : body);
      let result = null;
      const row = h('div', { class: 'buttons' }, buttons.map((b, i) => h('button', { type: 'button', class: 'text-btn' + (i === 0 ? ' default' : ''), 'data-autofocus': i === 0 ? '' : null, onclick: () => { result = b; s.close(); } }, b)));
      el.append(row);
      const s = openSurface(el, { kind: 'dialog', modal: true, onClose: () => resolve(result) });
    });
  }
  function shortcutsDialog() {
    const search = h('input', { class: 'search', type: 'search', placeholder: 'Search', 'aria-label': 'Search shortcuts', 'data-autofocus': '' });
    const table = h('table');
    const fill = () => {
      const q = search.value.toLowerCase(), rows = [];
      for (const m of [...reg.file.menus, null]) {
        const cs = reg.all.filter(c => c.menu === m && c.keys.length && (c.label.toLowerCase().includes(q) || c.keys.join(' ').toLowerCase().includes(q)));
        if (!cs.length) continue;
        rows.push(h('tr', {}, h('td', { colspan: '2', style: 'padding-top:8px;font-weight:600' }, m ?? 'Tools and keys')));
        for (const c of cs) rows.push(h('tr', {}, h('td', {}, c.label + (c.held ? ' (hold)' : c.hold ? ' (tap or hold)' : '')), h('td', { class: 'k' }, c.keys.map(showKey).join(', '))));
      }
      table.replaceChildren(...rows);
    };
    search.addEventListener('input', fill); fill();
    dialog('Keyboard shortcuts', h('div', { class: 'body' }, search, table), ['Close']);
  }
  shell.notice = notice;
  shell.error = (title, text) => dialog(title, text, ['OK']);
  shell.ask = (title, text, choices) => dialog(title, text, choices);
  // The app's own work in each frame it draws, in ms, for the benchmark runner (benchmark.md).
  // Kept as [when, ms] pairs; the runner reads the pairs inside each frame interval.
  const workLog = [];
  shell.frameWork = ms => { workLog.push([performance.now(), ms]); if (workLog.length > 40000) workLog.splice(0, 20000); };
  shell.workSince = t => workLog.filter(w => w[0] >= t);
  shell.openSurface = id => SHELL_RUNS[id === 'brushSettings' ? 'brush.settings' : id]?.();
  shell.pickFile = ({ save = false, types = [], suggestedName = '' } = {}) => new Promise(resolve => {
    if (save) { resolve({ name: suggestedName }); return; }     // the web saves by download
    const input = h('input', { type: 'file', accept: types.join(',') });
    input.addEventListener('change', () => resolve(input.files[0] ?? null));
    input.click();
  });

  // ---- the canvas host ----
  const resizeCallbacks = [];
  const size = () => { const r = host.getBoundingClientRect(), s = devicePixelRatio; return { width: r.width, height: r.height, deviceWidth: Math.round(r.width * s), deviceHeight: Math.round(r.height * s), scale: s }; };
  let lastSize = null;
  function resized() { const s = size(); if (lastSize && s.width === lastSize.width && s.height === lastSize.height && s.scale === lastSize.scale) return; lastSize = s; resizeCallbacks.forEach(f => f(s)); }
  new ResizeObserver(resized).observe(host);
  const canvasHost = {
    el: host, get size() { return size(); },
    onResize: f => resizeCallbacks.push(f),
    onThemeChange: f => themeCallbacks.push(f),
    owns: e => contacts.get(e.pointerId) === 'canvas',
    surround: () => T.colors[resolvedTheme()].canvasSurround,
  };

  // ---- the docks ----
  const toolButtons = new Map();
  const tools = section({ id: 'tools', title: 'Tools', folded: prefs.get('shell.fold.tools', false), onFold: f => prefs.set('shell.fold.tools', f) });
  const toolCmds = reg.all.filter(c => c.choice?.setting === 'tool');
  tools.body.append(h('div', { class: 'btn-row' }, toolCmds.map(c => {
    const b = iconButton({ icon: c.icon, label: reg.tooltip(c), pressed: false, onClick: () => runCommand(c.id) });
    toolButtons.set(c.choice.value, b); return b.el;
  })));
  const settingsLink = at('2B') ? h('button', { class: 'link', type: 'button', 'data-tip': 'All settings of this brush' }, 'Settings…') : null;
  settingsLink?.addEventListener('click', () => brushFlyout());
  const options = section({ id: 'options', title: 'Brush options', buttons: settingsLink ? [settingsLink] : [], folded: prefs.get('shell.fold.options', false), onFold: f => prefs.set('shell.fold.options', f) });
  const brushRow = h('div', { class: 'btn-row', style: 'margin-bottom: var(--gap)' });
  const paintErase = at('2B') ? segmented({ label: 'Paint or erase', options: [{ value: 'paint', icon: 'paint', label: 'Paint' }, { value: 'erase', icon: 'erase', label: 'Erase with this brush' }], value: 'paint', onChange: v => app.setValue('brush.paintOrErase', v, 'end') }) : null;
  const settingsBox = h('div');
  // Paint / erase sits at the panel's right edge, so it reads as an option of the brush, not as more brushes.
  options.body.append(brushRow, paintErase ? h('div', { class: 'paint-erase', style: `margin-bottom: var(--gap); display: flex; justify-content: ${faults.has('paintEraseLeft') ? 'flex-start' : 'flex-end'}` }, paintErase.el) : '', settingsBox);
  const color = section({ id: 'color', title: 'Color', folded: prefs.get('shell.fold.color', false), onFold: f => prefs.set('shell.fold.color', f) });
  const colorUi = colorPanel({ plain: !at('2B'), onColor: hex => app.setValue('color.fg', hex, 'end'), onSwap: () => runCommand('color.swap'), onFavorites: f => app.setValue('color.favorites', f, 'end') });
  color.body.append(colorUi.el);
  left.append(tools.el, options.el, color.el);

  const headBtn = (id, iconName) => { const c = reg.get(id); if (!c) return null; const b = iconButton({ icon: iconName, label: reg.tooltip(c), small: true, onClick: () => runCommand(id) }); b.el.dataset.command = id; return b; };
  const layerHead = ['layer.new', 'layer.duplicate', 'layer.delete'].map((id, i) => headBtn(id, ['add', 'duplicate', 'trash'][i])).filter(Boolean);
  const layersSec = section({ id: 'layers', title: 'Layers', grow: true, buttons: [h('div', { class: 'layer-head-btns' }, layerHead.map(b => b.el))] });
  const opacity = settingRow({ label: 'Opacity', value: 100, min: 0, max: 100, onValue: (p, v) => app.setValue('layer.opacity', v / 100, p) });
  const list = layerList({ stage, onSelect: id => app.setValue('layer.current', id, 'end'), onToggle: (id, kind) => app.setValue(`layer.${kind}`, id, 'end'),
    onRename: (id, name) => app.setValue('layer.name', { id, name }, 'end'), onMove: (id, target, above) => app.setValue('layer.move', { id, target, above }, 'end'),
    onMenu: (id, x, y) => menuSurface(reg.menuItems('Layer', c => c.group >= 2), { anchor: { x, y, top: y } }),
    onPaperColor: r => paperFlyout(r),
    getThumb: (id, w, hh) => app.thumbnail?.(id, w, hh) });
  layersSec.body.append(opacity.el, list.el);
  right.append(layersSec.el);

  // ---- the status bar's view controls ----
  const vbtn = (id, text) => { const c = reg.get(id); const b = h('button', { class: 'text-btn', type: 'button', 'data-tip': reg.tooltip(c), 'data-command': id, 'aria-label': c.label }, text); b.addEventListener('click', () => runCommand(id)); return b; };
  const vicon = id => { const c = reg.get(id); const b = iconButton({ icon: c.icon, label: reg.tooltip(c), small: true, onClick: () => runCommand(id) }); b.el.dataset.command = id; return b; };
  const zoomSel = at('2B') ? h('select', { class: 'field', 'aria-label': 'Zoom', style: 'width: var(--zoom-menu)' }) : null;
  zoomSel?.addEventListener('change', () => app.setValue('view.zoom', +zoomSel.value / 100, 'end'));
  const angle = h('input', { class: 'field num', type: 'number', 'aria-label': 'Angle', 'data-tip': 'Angle (double-click to reset)', style: 'width: var(--angle-field)' });
  angle.addEventListener('change', () => app.setValue('view.angle', +angle.value || 0, 'end'));
  angle.addEventListener('dblclick', () => runCommand('view.resetRotation'));
  const mirrorX = vicon('view.mirrorX'), mirrorY = vicon('view.mirrorY');
  viewEl.append(vbtn('view.fit', 'Fit'), vbtn('view.actual', '100%'), vicon('view.zoomOut').el, zoomSel ?? '', vicon('view.zoomIn').el,
    vicon('view.rotateLeft').el, angle, vicon('view.rotateRight').el, mirrorX.el, mirrorY.el);

  // ---- the paper color flyout: double-click the paper's swatch ----
  function paperFlyout(r) {
    const el = h('div', { class: 'flyout paper-flyout', role: 'dialog', 'aria-label': 'Paper color' });
    const panel = colorPanel({ single: true, fg: snap.paper?.color ?? '#ffffff', favorites: snap.color?.favorites,
      onColor: v => app.setValue('paper.color', v, 'end'), onFavorites: f => app.setValue('color.favorites', f, 'end') });
    el.append(h('div', { class: 'flyout-head' }, h('span', {}, 'Paper color'), iconButton({ icon: 'close', label: 'Close (Escape)', small: true, onClick: () => fly.close() }).el), panel.el);
    const anchor = { x: r.left, y: r.top, top: r.top, left: r.left, right: r.right, side: 'right' };
    const fly = openSurface(el, { kind: 'flyout', anchor });
    place(el, anchor);
    el.style.maxHeight = host.getBoundingClientRect().height + 'px';
    return fly;
  }
  shell.openPaperColor = () => paperFlyout(document.querySelector('.layer-row.paper .swatch').getBoundingClientRect());

  // ---- the brush settings flyout ----
  function brushFlyout() {
    const el = h('div', { class: 'flyout', role: 'dialog', 'aria-label': 'Brush settings' });
    const draw = () => {
      const s = snap.settings ?? [];
      const head = h('div', { class: 'flyout-head' }, h('span', {}, `${(snap.brushes ?? []).find(b => b.id === snap.currentBrushId)?.name ?? 'Brush'}: settings`),
        iconButton({ icon: 'close', label: 'Close (Escape)', small: true, onClick: () => fly.close() }).el);
      el.replaceChildren(head, ...s.map(st => {
        const row = settingControl(st);
        const eye = h('button', { class: 'tog eye icon-btn small', type: 'button', 'aria-pressed': String(!!st.promoted), 'aria-label': `${st.promoted ? 'Remove' : 'Show'} ${st.label} in the brush panel`, 'data-tip': st.promoted ? 'Shown in the brush panel' : 'Show in the brush panel', html: icon(st.promoted ? 'eye' : 'eyeOff', 14) });
        eye.addEventListener('click', () => { app.setValue('brush.promoted', { path: st.path, on: !st.promoted }, 'end'); });
        row.el.append(eye);
        return row.el;
      }));
    };
    const r = left.getBoundingClientRect();
    const fly = openSurface(el, { kind: 'flyout', anchor: { x: r.right, y: r.top, top: r.top, left: r.left, right: r.right, side: 'right' } });
    draw(); place(el, { x: r.right, y: r.top, top: r.top, left: r.left, right: r.right, side: 'right' });
    el.style.maxHeight = host.getBoundingClientRect().height + 'px';
    fly.redraw = draw;
  }
  function settingControl(st) {
    const onValue = (p, v) => app.setValue(st.path, v, p);
    if (st.kind === 'check') return checkRow({ label: st.label, value: st.value, onValue });
    if (st.kind === 'choice') return choiceRow({ label: st.label, value: st.value, options: st.options, onValue });
    return settingRow({ label: st.label, value: st.value, min: st.min, max: st.max, step: st.step ?? 1, unit: st.unit ?? '', onValue });
  }

  // ---- drawing the snapshot ----
  // The setting rows shown, by path. Changing tool or brush updates them in place; only a
  // different set of settings rebuilds them (spec check C13). Rebuilding on every switch made
  // the first stroke after it late, in the Windows track's first run.
  const rows = new Map();
  shell.rowsBuilt = 0;
  let promotedKey = '';
  function renderLayers() { list.update({ layers: snap.layers ?? [], currentLayerId: snap.currentLayerId, paper: snap.paper, thumbSize: T.controls.layerThumb, highlight }); }
  function render(parts) {
    snap = app.snapshot();
    const all = !parts || parts.has('all');
    const want = p => all || parts.has(p);
    if (want('documents')) {
      const docs = snap.documents ?? [{ id: 'd', name: 'Untitled', dirty: false }];
      tabstrip.replaceChildren(...docs.map(d => {
        const tab = h('div', { class: 'tab', role: 'tab', 'aria-selected': String(d.id === (snap.currentDocumentId ?? docs[0].id)), 'data-tip': d.name }, h('span', {}, d.name), d.dirty ? h('span', { class: 'dirty' }, '•') : null);
        if (at('4A')) { const x = h('span', { class: 'x', role: 'button', 'aria-label': 'Close ' + d.name, html: icon('close', 12) }); x.addEventListener('click', e => { e.stopPropagation(); runCommand('file.close', { id: d.id }); }); tab.append(x); }
        tab.addEventListener('click', () => app.setValue('document.current', d.id, 'end'));
        return tab;
      }), at('4A') ? iconButton({ icon: 'add', label: reg.tooltip(reg.get('file.new')), small: true, onClick: () => runCommand('file.new') }).el : '');
      if (at('4A')) tabstrip.lastChild.classList.add('add');
    }
    if (want('tool') || want('brush') || want('settings')) {
      for (const [v, b] of toolButtons) b.update({ pressed: snap.tool === v });
      options.setTitle(snap.tool === 'eyedropper' ? 'Eyedropper options' : 'Brush options');
      if (at('2B')) {
        brushRow.replaceChildren(...(snap.brushes ?? []).map(b => iconButton({ icon: b.icon, label: b.name + (b.keys ? ` (${b.keys})` : ''), pressed: b.id === snap.currentBrushId, onClick: () => app.setValue('brush.current', b.id, 'end') }).el));
        paintErase.update(snap.paintOrErase ?? 'paint');
        paintErase.el.parentElement.style.visibility = (snap.brushes ?? []).find(b => b.id === snap.currentBrushId)?.erases ? 'hidden' : 'visible';
      }
      const shown = (snap.settings ?? []).filter(s => !at('2B') || s.promoted);
      const key = shown.map(s => s.path + s.kind).join('|') + (faults.has('rebuildRows') ? snap.currentBrushId + snap.tool : '');
      if (key !== promotedKey) { promotedKey = key; rows.clear(); settingsBox.replaceChildren(...shown.map(st => { const c = settingControl(st); rows.set(st.path, c); shell.rowsBuilt++; return c.el; })); }
      else for (const st of shown) rows.get(st.path)?.update(st.value, st);
      const fly = open.find(s => s.kind === 'flyout'); fly?.redraw?.();
    }
    if (want('color')) colorUi.update(snap.color ?? {});
    if (want('layers') || want('commands')) {
      renderLayers();
      const cur = (snap.layers ?? []).find(l => l.id === snap.currentLayerId);
      opacity.update(Math.round((cur?.opacity ?? 1) * 100));
      for (const b of layerHead) { const st = enabled(b.el.dataset.command); b.update({ disabled: !st.enabled }); }
    }
    if (want('view')) {
      const v = snap.view ?? { zoom: 1, angle: 0 };
      if (document.activeElement !== angle) angle.value = Math.round(v.angle);
      mirrorX.update({ pressed: !!v.mirrorX }); mirrorY.update({ pressed: !!v.mirrorY });
      if (zoomSel) {
        const pct = Math.round(v.zoom * 1000) / 10, levels = T.zoomMenuLevels.includes(pct) ? T.zoomMenuLevels : [...T.zoomMenuLevels, pct].sort((a, b) => a - b);
        zoomSel.replaceChildren(...levels.map(l => h('option', { value: String(l) }, l + '%'))); zoomSel.value = String(pct);
      }
    }
    if (want('status')) {
      // The document's exact size always comes first, from the snapshot, so it is never left out.
      const d = faults.has('noDocSize') ? null : snap.documentSize;
      const size = d ? `${d.width} × ${d.height} px` : 'size not reported';
      fields.textContent = [size, ...(snap.status ?? [])].join(' · ');
    }
    if (want('progress')) {
      const p = snap.progress;
      progress.hidden = !p;
      if (p) progress.replaceChildren(h('span', {}, p.label), h('span', { class: 'bar' }, h('i', { style: `width:${Math.round(p.fraction * 100)}%` })));
    }
  }
  let pending = null;
  shell.changed = (parts = ['all']) => {
    pending ??= new Set();
    for (const p of parts) pending.add(p);
    if (shell._scheduled) return;
    shell._scheduled = true;
    requestAnimationFrame(() => { shell._scheduled = false; const p = pending; pending = null; render(p); });
  };
  shell.renderNow = () => render(null);

  buildMenubar();
  app.attachCanvas(canvasHost, shell);
  render(null);
  resized();
  return shell;
}
