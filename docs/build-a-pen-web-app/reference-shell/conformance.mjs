// The shell spec's conformance checks, C1 to C15 (painting-app-ui/shell-spec/README.md),
// run against this web shell in headless Chromium.
//
//   node conformance.mjs                 all checks, both themes, at scale 1, 1.5 and 2
//   node conformance.mjs --stage 4A      another stage (default 2B)
//   node conformance.mjs --faults        also break each rule on purpose and show a check catches it
//   node conformance.mjs --shots DIR     save a screenshot of each run
//
// It serves the docs/ folder itself, because the shell reads the spec's files from there.
//
// An app built behind the shell runs the same checks on itself:
//   node conformance.mjs --root ../my-app --page /stage-2b/ --tokens ../my-app/shell/spec/tokens.json
// The page must set window.shell (what createShell returned) and window.app (the app), set
// document.documentElement.dataset.ready when it has started, and take ?theme=light|dark.
// --faults is for this shell's own test and needs this folder's index.html.
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const docs = path.resolve(here, '../..');
const args = process.argv.slice(2);
const opt = (name, d) => { const i = args.indexOf(name); return i < 0 ? d : args[i + 1]; };
const STAGE = opt('--stage', '2B'), SHOTS = opt('--shots', null), FAULTS = args.includes('--faults');
const ROOT = path.resolve(opt('--root', docs)), PAGE = opt('--page', '/build-a-pen-web-app/reference-shell/');
const TOKENS = path.resolve(opt('--tokens', path.join(docs, 'painting-app-ui/shell-spec/tokens.json')));

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
const server = http.createServer((q, r) => {
  let p = path.join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname));
  if (!p.startsWith(ROOT)) { r.writeHead(403); r.end(); return; }
  if (p.endsWith(path.sep)) p += 'index.html';
  fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': TYPES[path.extname(p)] ?? 'application/octet-stream' }); r.end(d); });
});
await new Promise(ok => server.listen(0, ok));
const BASE = `http://localhost:${server.address().port}${PAGE}`;
const tokens = JSON.parse(fs.readFileSync(TOKENS, 'utf8'));
const browser = await chromium.launch();

async function open({ theme = 'dark', scale = 1, width = 1240, height = 800, fault = '' } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, colorScheme: theme });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  await page.goto(`${BASE}?stage=${STAGE}&theme=${theme}${fault ? '&fault=' + fault : ''}`);
  await page.waitForFunction(() => document.documentElement.dataset.ready, null, { timeout: 10000 });
  await page.waitForTimeout(100);
  return { page, ctx, errors };
}
const near = (a, b, tol = 1) => Math.abs(a - b) <= tol;
const rect = (page, sel) => page.$eval(sel, el => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
const escape = async page => { for (let i = 0; i < 3; i++) await page.keyboard.press('Escape'); };

const CHECKS = {
  async C1(page) {   // region sizes
    const f = [], R = tokens.regions;
    for (const [sel, key, want] of [['.menubar', 'h', R.menuBar.height], ['.tabstrip', 'h', R.tabStrip.height], ['.statusbar', 'h', R.statusBar.height], ['.dock.left', 'w', R.leftDock.width], ['.dock.right', 'w', R.rightDock.width]]) {
      const r = await rect(page, sel); if (!near(r[key], want)) f.push(`${sel} is ${r[key]}, not ${want}`);
    }
    const c = await rect(page, '.canvas-host'), vp = page.viewportSize();
    if (vp.width >= tokens.window.reference.width && (c.w < R.canvasMinimum.width - 16 || c.h < R.canvasMinimum.height - 16)) f.push(`canvas is ${c.w} × ${c.h}`);
    return f;
  },
  async C2(page) {   // menus match the command file
    return page.evaluate(async () => {
      const showKey = shell.showKey;
      const f = [], reg = shell.registry;
      const shown = [...document.querySelectorAll('.menubar > button')].map(b => b.dataset.menu);
      if (shown.join() !== reg.menus().join()) f.push(`menu bar is ${shown}, not ${reg.menus()}`);
      for (const m of reg.menus()) {
        shell.openMenu(m);
        const got = [...document.querySelectorAll('.surface .menu-sep, .surface .menu-item')].map(e => e.classList.contains('menu-sep') ? '—' : `${e.dataset.command}[${(k => k.checkVisibility() ? k.innerText.trim() : '')(e.querySelector('.keys'))}]`);
        const want = reg.menuItems(m).map(c => c === null ? '—' : `${c.id}[${c.kind === 'submenu' ? '' : c.keys.length ? showKey(c.keys[0]) : ''}]`);
        if (got.join() !== want.join()) f.push(`${m}: ${got.join(' ')} ≠ ${want.join(' ')}`);
        document.querySelector('.menubar > button[aria-expanded=true]')?.click();
      }
      return f;
    });
  },
  async C3(page) {   // icon buttons have tooltips equal to their accessible names
    return page.evaluate(() => {
      const f = [];
      for (const b of document.querySelectorAll('.shell .icon-btn')) {
        if (!b.offsetParent) continue;
        const tip = b.dataset.tip, name = b.getAttribute('aria-label');
        if (!tip) f.push(`no tooltip: ${name ?? b.outerHTML.slice(0, 60)}`);
        else if (tip !== name) f.push(`tooltip "${tip}" ≠ name "${name}"`);
        const c = b.dataset.command && shell.registry.get(b.dataset.command);
        if (c && tip !== shell.registry.tooltip(c)) f.push(`${c.id}: tooltip "${tip}" lacks its label or shortcut`);
      }
      return f;
    });
  },
  async C4(page) {   // control sizes
    const C = tokens.controls, f = [];
    const sizes = await page.evaluate(() => {
      const all = (sel, k) => [...document.querySelectorAll(sel)].filter(e => e.offsetParent).map(e => [sel, e.getBoundingClientRect()[k]]);
      return [...all('.section-header', 'height'), ...all('.section-body .row', 'height'), ...all('.layer-row', 'height'),
        ...all('.dock .icon-btn:not(.small)', 'height'), ...all('.dock .icon-btn.small, .statusbar .icon-btn', 'height')];
    });
    const want = { '.section-header': C.sectionHeader, '.section-body .row': C.settingRow, '.layer-row': C.layerRow, '.dock .icon-btn:not(.small)': C.iconButton, '.dock .icon-btn.small, .statusbar .icon-btn': C.smallIconButton };
    for (const [sel, v] of sizes) if (!near(v, want[sel])) f.push(`${sel} is ${v}, not ${want[sel]}`);
    await page.evaluate(() => shell.openMenu(shell.registry.menus()[0]));
    for (const v of await page.$$eval('.surface .menu-item', es => es.map(e => e.getBoundingClientRect().height))) if (!near(v, C.menuItem)) f.push(`menu item is ${v}, not ${C.menuItem}`);
    await escape(page);
    return [...new Set(f)];
  },
  async C5(page) {   // number fields show the widest value
    await page.click('.dock .link').catch(() => {});   // the flyout's rows too
    const f = await page.evaluate(() => [...document.querySelectorAll('.row')].filter(r => r.offsetParent).flatMap(r => {
      const n = r.querySelector('input.num'); if (!n) return [];
      const range = r.querySelector('input[type=range]'), was = n.value;
      n.value = String(range ? range.max : 100) + (n.value.includes('.') ? '.0' : '');
      const bad = n.scrollWidth > n.clientWidth + 1;
      n.value = was;
      return bad ? [`${r.textContent.trim().split(/\s/)[0]}: ${n.scrollWidth} > ${n.clientWidth}`] : [];
    }));
    if (await page.$eval('.dock.left', d => d.scrollWidth > d.clientWidth + 1)) f.push('left dock scrolls sideways');
    await escape(page);
    return f;
  },
  async C6(page) {   // the canvas stays put
    const f = [], start = await rect(page, '.canvas-host');
    const same = async what => { const r = await rect(page, '.canvas-host'); if (['x', 'y', 'w', 'h'].some(k => !near(r[k], start[k], 0.5))) f.push(`${what}: canvas ${JSON.stringify(r)}`); };
    for (const b of await page.$$('.dock.left .section:first-child .icon-btn')) { await b.click(); await same('switching tools'); }
    for (const b of await page.$$('.fold')) { await b.click(); await same('folding'); await b.click(); await same('unfolding'); }
    for (const m of await page.evaluate(() => shell.registry.menus())) { await page.evaluate(m => shell.openMenu(m), m); await same(`menu ${m}`); await escape(page); }
    if (await page.$('.dock .link')) { await page.click('.dock .link'); await same('brush settings'); await escape(page); }
    await page.evaluate(() => { for (let i = 0; i < 10; i++) shell.run('layer.new'); shell.renderNow(); }); await same('ten layers');
    await page.evaluate(() => shell.notice('A notice that is fairly long, to see that it sits over the canvas')); await same('a notice');
    await page.evaluate(() => { document.querySelector('.statusbar .fields').textContent = 'A very long status line '.repeat(30); }); await page.waitForTimeout(50); await same('a long status line');
    await page.evaluate(() => { for (let i = 0; i < 10; i++) shell.run('edit.undo'); shell.renderNow(); });
    return f;
  },
  async C7(page) {   // surfaces open inside the window
    const f = [], vp = page.viewportSize();
    const inside = async what => {
      for (const r of await page.$$eval('.surface', es => es.map(e => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, r: r.right, b: r.bottom }; })))
        if (r.x < 0 || r.y < 0 || r.r > vp.width + 0.5 || r.b > vp.height + 0.5) f.push(`${what}: ${JSON.stringify(r)}`);
    };
    for (const m of await page.evaluate(() => shell.registry.menus())) { await page.evaluate(m => shell.openMenu(m), m); await inside(`menu ${m}`); await escape(page); }
    for (const [x, y] of [[vp.width - 4, vp.height - 4], [vp.width - 4, 60], [vp.width / 2, vp.height - 40]]) {
      await page.$eval('.layer-row:not(.paper)', (row, [x, y]) => row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: x, clientY: y })), [x, y]);
      await inside(`layer menu at ${x},${y}`); await escape(page);
    }
    if (await page.$('.dock .link')) { await page.click('.dock .link'); await inside('brush settings'); await escape(page); }
    await page.evaluate(() => shell.run('help.shortcuts')); await inside('shortcuts'); await escape(page);
    return f;
  },
  async C8(page) {   // a tap outside a surface is used up closing it
    const f = [];
    const c = await rect(page, '.canvas-host'), mid = [c.x + c.w / 2, c.y + c.h / 2];
    const undoDepth = () => page.evaluate(() => shell.registry && app.isEnabled('edit.undo').enabled);
    const before = await undoDepth();
    await page.evaluate(() => shell.openMenu('Layer'));
    await page.mouse.move(...mid); await page.mouse.down(); await page.mouse.move(mid[0] + 40, mid[1] + 20); await page.mouse.up();
    if (await page.$('.surface')) f.push('the menu stayed open');
    if ((await undoDepth()) !== before) f.push('the tap painted on the canvas');
    await page.evaluate(() => shell.run('tool.brush'));
    await page.evaluate(() => shell.openMenu('View'));
    const eraser = await page.$('.dock.left .section:first-child .icon-btn:nth-child(2)');
    await eraser.click();
    if (await page.evaluate(() => app.snapshot().currentBrushId) === 'eraser') f.push('the tap reached a dock button');
    await escape(page);
    return f;
  },
  async C9(page) { return page.evaluate(() => shell.problems.filter(p => p.startsWith('key clash'))); },
  async C10(page) {   // the theme changes every token color and nothing in the canvas
    const f = [];
    const read = () => page.evaluate(() => { const s = getComputedStyle(document.documentElement); return Object.fromEntries([...document.documentElement.style].filter(k => k.startsWith('--c-')).map(k => [k, s.getPropertyValue(k).trim()])); });
    const c = await rect(page, '.canvas-host'), clip = { x: c.x + c.w / 2 - 20, y: c.y + c.h / 2 - 20, width: 40, height: 40 };
    const was = await page.evaluate(() => document.documentElement.dataset.theme), other = was === 'dark' ? 'Light' : 'Dark';
    const a = await read(), pa = await page.screenshot({ clip });
    await page.evaluate(o => shell.run('view.theme' + o), other); await page.waitForTimeout(100);
    const b = await read(), pb = await page.screenshot({ clip });
    const T = tokens.colors;
    for (const k of Object.keys(T.dark)) { const v = '--c-' + k.replace(/[A-Z]/g, m => '-' + m.toLowerCase()); if (T.dark[k] !== T.light[k] && a[v] === b[v]) f.push(`${v} did not change`); }
    if (!pa.equals(pb)) f.push('the canvas changed with the theme');
    await page.evaluate(o => shell.run('view.theme' + o), was === 'dark' ? 'Dark' : 'Light');
    return f;
  },
  async C11(page) {   // the minimum window
    const W = tokens.window.minimum;
    await page.setViewportSize({ width: W.width, height: W.height }); await page.waitForTimeout(100);
    const f = await page.evaluate(W => {
      const f = [];
      for (const d of document.querySelectorAll('.dock')) {
        if (d.scrollWidth > d.clientWidth + 1) f.push(`${d.className} is cut sideways`);
        if (d.scrollHeight > d.clientHeight + 1 && !['auto', 'scroll'].includes(getComputedStyle(d).overflowY)) f.push(`${d.className} cannot scroll`);
      }
      for (const el of document.querySelectorAll('.menubar > *, .statusbar .view > *')) { const r = el.getBoundingClientRect(); if (r.right > W.width + 0.5 || r.bottom > W.height + 0.5) f.push(`${el.getAttribute('aria-label') ?? el.textContent} is outside the window`); }
      if (document.documentElement.scrollWidth > W.width) f.push('the window scrolls sideways');
      return f;
    }, W);
    await page.setViewportSize({ width: tokens.window.reference.width, height: tokens.window.reference.height });
    return f;
  },
  async C12(page) {   // keys are ignored in text fields and work in sliders and buttons
    const f = [], brush = () => page.evaluate(() => app.snapshot().currentBrushId);
    await page.evaluate(() => shell.run('tool.eraser')); await page.waitForTimeout(50);
    const text = await page.$('.dock input.field:not([type=range]), .dock input.num');
    await text.focus(); await page.keyboard.press('b');
    if (await brush() !== 'eraser') f.push('B in a text field switched the brush');
    const slider = await page.$('.dock input[type=range]');
    await slider.focus(); await page.keyboard.press('b');
    if (await brush() === 'eraser') f.push('B in a slider did nothing');
    await page.evaluate(() => document.activeElement.blur());
    return f;
  },
  async C13(page) {   // the brush panel's controls stay when the tool or brush changes
    const f = [];
    const mark = () => page.evaluate(() => { const r = document.querySelector('.dock.left .section-body .row'); r.dataset.mark = '1'; return shell.rowsBuilt; });
    const still = what => page.evaluate(w => document.querySelector('.dock.left .section-body .row')?.dataset.mark === '1' ? null : w, what);
    const built = await mark();
    for (const [what, keys] of [['switching to the eraser', 'e'], ['back to the brush', 'b'], ['a larger brush', ']']]) {
      await page.keyboard.press(keys); await page.waitForTimeout(50);
      const r = await still(what); if (r) f.push(`${r} rebuilt the rows`);
    }
    if (await page.evaluate(() => !!shell.registry.get('tool.eyedropper'))) {
      await page.evaluate(() => { shell.run('tool.eyedropper'); shell.run('tool.brush'); }); await page.waitForTimeout(50);
      const r = await still('the eyedropper and back'); if (r) f.push(`${r} rebuilt the rows`);
    }
    if (await page.evaluate(() => shell.rowsBuilt) !== built) f.push('rows were built again');
    return f;
  },
  async C14(page) {   // the status bar starts with the document's exact size, from the snapshot
    return page.evaluate(() => {
      const d = app.snapshot().documentSize, t = document.querySelector('.statusbar').textContent;
      if (!d) return ['the snapshot has no documentSize'];
      return t.trimStart().startsWith(`${d.width} × ${d.height} px`) ? [] : [`the status bar starts "${t.slice(0, 24)}", not "${d.width} × ${d.height} px"`];
    });
  },
  async C15(page) {   // Paint / erase sits at the brush panel's right edge, apart from the brush icons
    return page.evaluate(() => {
      const pe = document.querySelector('.paint-erase');
      if (!pe || getComputedStyle(pe).visibility === 'hidden') return [];      // not at this stage, or the eraser is current
      const sw = pe.firstElementChild.getBoundingClientRect(), body = pe.parentElement.getBoundingClientRect();
      const pad = parseFloat(getComputedStyle(pe.parentElement).paddingRight) || 0;
      return Math.abs(sw.right - (body.right - pad)) <= 1 ? [] : [`Paint / erase ends at ${Math.round(sw.right)}, the panel at ${Math.round(body.right - pad)}`];
    });
  },
};

// The icons are drawn from the same paths as every other shell's.
async function iconsMatchSpec(page) {
  return page.evaluate(async () => {
    const { icon, ICON_NAMES } = await import('./src/icons.js');
    const spec = await (await fetch('../../painting-app-ui/shell-spec/icons.json')).json();
    const f = [];
    for (const [name, d] of Object.entries(spec.paths)) if (!icon(name).includes(`d="${d}"`)) f.push(`icon ${name} differs from icons.json`);
    for (const n of ICON_NAMES) if (!(n in spec.paths)) f.push(`icon ${n} is not in icons.json`);
    return f;
  });
}

// The shell's copy of the color picker reference is the same as the original.
function pickerCopiesMatch() {
  const f = [];
  for (const n of ['picker.js', 'colour.js'])
    if (fs.readFileSync(path.join(here, 'src/picker', n), 'utf8') !== fs.readFileSync(path.join(docs, 'painting-app-ui/colour-picker-reference/src', n), 'utf8')) f.push(`src/picker/${n} differs from the color picker reference`);
  return f;
}

async function runAll(o) {
  const { page, ctx, errors } = await open(o), result = {};
  for (const [id, check] of Object.entries(CHECKS)) {
    try { result[id] = await check(page); } catch (e) { result[id] = ['threw: ' + e.message.split('\n')[0]]; }
    await escape(page);
  }
  result.copies = ROOT === docs ? pickerCopiesMatch() : [];
  result.icons = ROOT === docs && PAGE.includes("reference-shell") ? await iconsMatchSpec(page) : [];   // this shell's own files
  if (errors.length) result.errors = errors;
  if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `${STAGE}-${o.theme}-${o.scale}${o.fault ? '-' + o.fault : ''}.png`) }); }
  await ctx.close();
  return result;
}

let failed = 0;
for (const theme of ['dark', 'light']) for (const scale of [1, 1.5, 2]) {
  const r = await runAll({ theme, scale });
  const bad = Object.entries(r).filter(([, v]) => v.length);
  console.log(`${STAGE} ${theme} ×${scale}: ${bad.length ? 'FAIL' : 'pass'} (${Object.keys(CHECKS).length} checks)`);
  for (const [id, v] of bad) { failed++; for (const m of v.slice(0, 6)) console.log(`  ${id}: ${m}`); }
}

if (FAULTS) {
  const EXPECT = { wideDock: 'C1', noShortcut: 'C2', noTip: 'C3', tallRows: 'C4', narrowField: 'C5', statusPushes: 'C6', menuOffscreen: 'C7', tapThrough: 'C8', clash: 'C9', themeLeak: 'C10', minCut: 'C11', keysInFields: 'C12', rebuildRows: 'C13', noDocSize: 'C14', paintEraseLeft: 'C15' };
  console.log('\nfaults (each should be caught by its check):');
  for (const [fault, want] of Object.entries(EXPECT)) {
    const r = await runAll({ theme: fault === 'themeLeak' ? 'dark' : 'dark', scale: 1, fault });
    const caught = Object.entries(r).filter(([k, v]) => v.length && k !== 'errors').map(([k]) => k);
    const ok = caught.includes(want);
    if (!ok) failed++;
    console.log(`  ${ok ? 'caught' : 'MISSED'} ${fault}: ${want} ${ok ? 'fails' : 'passes'}${caught.length ? ` (failing: ${caught.join(', ')})` : ''}`);
  }
}
await browser.close(); server.close();
process.exit(failed ? 1 : 0);
