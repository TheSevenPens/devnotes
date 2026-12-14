// Checks for the architecture reference (the Architecture page).   node test.mjs
import { readFileSync } from 'fs';
import { Document } from './src/document.js';
import { Interaction } from './src/interaction.js';
import { DesktopShell } from './src/shells/desktop.js';
import { TabletShell } from './src/shells/tablet.js';

const results = [];
const check = (id, name, pass, detail = '') => results.push({ id, name, pass: !!pass, detail });
const make = () => { const doc = new Document(400, 300); const app = new Interaction(doc); return { doc, app }; };

// ---- AR1: the same work through two different user interfaces --------------------------------
{
  // The same artist's intent, through the desktop app (keys, a canvas 300 px from the left,
  // 100% zoom) and through the tablet app (on-screen buttons, a canvas 120 px from the left,
  // zoomed to 200%): the documents and the brush must come out identical.
  const D = make(), d = new DesktopShell(D.app);
  const T = make(), t = new TabletShell(T.app);
  T.app.run('view.zoom.set', { zoom: 2 }); D.app.run('view.zoom.set', { zoom: 1 });
  const stroke = (pen, toScreen, pts) => { pen({ type: 'down', ...toScreen(pts[0]) }); for (const p of pts.slice(1)) pen({ type: 'move', ...toScreen(p) }); pen({ type: 'up', ...toScreen(pts.at(-1)) }); };
  const dScreen = p => ({ x: 300 + p.x, y: 40 + p.y, t: 0 }), tScreen = p => ({ x: 120 + p.x * 2, y: p.y * 2, t: 0 });
  const line = [{ x: 20, y: 20 }, { x: 60, y: 30 }, { x: 100, y: 40 }], other = [{ x: 20, y: 200 }, { x: 120, y: 210 }];
  // Desktop: bigger brush three times, a red line, eyedropper (Alt held) on it, draw again, erase the first.
  d.key({ type: 'down', key: ']' }); d.key({ type: 'down', key: ']' }); d.key({ type: 'down', key: ']' });
  D.app.run('colour.set', { colour: '#d02020' }); stroke(p => d.pen(p), dScreen, line);
  D.app.run('colour.set', { colour: '#2020d0' });
  d.key({ type: 'down', key: 'Alt', t: 0 }); stroke(p => d.pen(p), dScreen, [{ x: 60, y: 30 }]); d.key({ type: 'up', key: 'Alt', t: 10 });
  stroke(p => d.pen(p), dScreen, other);
  d.key({ type: 'down', key: 'e', t: 100 }); stroke(p => d.pen(p), dScreen, [{ x: 100, y: 40 }]); d.key({ type: 'up', key: 'e', t: 900 });
  // Tablet: the same, with buttons and the dial.
  t.touch({ type: 'down', button: 'bigger', id: 1 }); t.touch({ type: 'down', button: 'bigger', id: 2 }); t.touch({ type: 'down', button: 'bigger', id: 3 });
  T.app.run('colour.set', { colour: '#d02020' }); stroke(p => t.pen(p), tScreen, line);
  T.app.run('colour.set', { colour: '#2020d0' });
  t.touch({ type: 'down', button: 'hold-eyedropper', id: 7 }); stroke(p => t.pen(p), tScreen, [{ x: 60, y: 30 }]); t.touch({ type: 'up', button: 'hold-eyedropper', id: 7 });
  stroke(p => t.pen(p), tScreen, other);
  t.touch({ type: 'down', button: 'hold-eraser', id: 8 }); stroke(p => t.pen(p), tScreen, [{ x: 100, y: 40 }]); t.touch({ type: 'up', button: 'hold-eraser', id: 8 });
  const same = D.doc.serialise() === T.doc.serialise() && JSON.stringify(D.app.state.brush) === JSON.stringify(T.app.state.brush) && D.app.state.tool === T.app.state.tool;
  check('AR1', 'two different user interfaces, one core: the same work done through the desktop app (keys, its layout) and the tablet app (buttons, another layout and zoom) gives the identical document and brush',
    same && D.doc.layer().marks.length === 1 && D.app.state.brush.colour === '#d02020', `documents identical: ${D.doc.serialise() === T.doc.serialise()}; brush ${JSON.stringify(D.app.state.brush)} and ${JSON.stringify(T.app.state.brush)}; marks left ${D.doc.layer().marks.length}`);
}

// ---- AR2: the core and the interaction model never touch the platform -------------------------
{
  // A rule nothing checks lasts until the next hurry. So scan: the document and interaction
  // layers may not mention the DOM, the window, the keyboard, the clock or the layout.
  const banned = /\b(document\.(?!js)|window\b|navigator\b|addEventListener|KeyboardEvent|PointerEvent|TouchEvent|performance\.now|Date\.now|innerWidth|getBoundingClientRect|localStorage|requestAnimationFrame)/;
  const offences = [];
  for (const f of ['src/document.js', 'src/interaction.js']) readFileSync(new URL(f, import.meta.url), 'utf8').split('\n').forEach((line, i) => {
    const code = line.replace(/\/\/.*$/, '');
    if (banned.test(code)) offences.push(`${f}:${i + 1}`);
  });
  check('AR2', 'the document and interaction layers mention no platform: no DOM, window, keyboard, clock or layout, checked by scanning their source',
    offences.length === 0, offences.length ? `offences at ${offences.join(', ')}` : 'none');
}

// ---- AR3: modifiers are held by sources -------------------------------------------------------
{
  // The eyedropper held by Alt and by an on-screen button at once: letting go of one keeps
  // it held. The eraser held by a button while the pen draws erases, and on release the
  // chosen tool is still the brush.
  const { app } = make();
  app.hold('eyedropper', 'key:Alt'); app.hold('eyedropper', 'touch:1');
  app.release('eyedropper', 'key:Alt'); const stillHeld = app.effectiveTool();
  app.release('eyedropper', 'touch:1'); const after = app.effectiveTool();
  app.hold('eraser', 'touch:2'); const whileHeld = app.effectiveTool(); app.release('eraser', 'touch:2');
  check('AR3', 'modifiers are held by sources: held by a key and a button at once, releasing one keeps it; a held eraser leaves the chosen tool unchanged',
    stillHeld === 'eyedropper' && after === 'brush' && whileHeld === 'eraser' && app.state.tool === 'brush', `after releasing Alt: ${stillHeld}; after both: ${after}; held eraser: ${whileHeld}, chosen tool ${app.state.tool}`);
}

// ---- AR4: one owner for the state -------------------------------------------------------------
{
  // Two user interfaces open on one interaction model (as when a tablet app and a desktop
  // app share a core, or two panels show one setting): a change made in either shows in both.
  const { app } = make(), d = new DesktopShell(app), t = new TabletShell(app);
  d.key({ type: 'down', key: ']' }); const a = [d.widgets.sizeSlider, t.widgets.sizeDial];
  t.dial(40); const b = [d.widgets.sizeSlider, t.widgets.sizeDial];
  check('AR4', 'the state has one owner: a change made through either user interface shows in both, because widgets show the state rather than keep a copy',
    a[0] === a[1] && a[0] === 13 && b[0] === 40 && b[1] === 40, `after ] on the desktop: ${a}; after the tablet dial: ${b}`);
}

{
  // An undo that fails part-way (Excalidraw tests this): a step that removes a mark and
  // then throws. The document is exactly as before, the failure is reported, and the older
  // history is still there: the next undo undoes the step below.
  const d = new Document(100, 100);
  d.addMark({ points: [{ x: 10, y: 10 }], size: 4, colour: '#000' });
  d.addMark({ points: [{ x: 20, y: 20 }], size: 4, colour: '#000' });
  const l = d.layer();
  d.undoStack.push({ do() {}, undo() { l.marks.pop(); throw new Error('tile 2 would not decompress'); } });
  const before = d.serialise(), ok = d.undo(), same = d.serialise() === before;
  const next = d.undo(), marksAfter = d.layer().marks.length;
  d.addMark({ points: [{ x: 30, y: 30 }], size: 4, colour: '#000' });
  check('AR5', 'an undo that fails part-way leaves the document exactly as it was, reports the failure, and leaves the older history reachable: the next undo undoes the step below, and drawing still works',
    ok === false && same && d.lastError && next === true && marksAfter === 1 && d.layer().marks.length === 2,
    `failed undo reported: ${ok === false}; document unchanged: ${same}; next undo: ${next ? 'worked' : 'failed'}, ${marksAfter} mark left; drawing afterwards: ${d.layer().marks.length} marks`);
}

let failed = 0;
for (const r of results) { if (!r.pass) failed++; console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.id.padEnd(4)} ${r.name}  ${r.detail}`); }
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
