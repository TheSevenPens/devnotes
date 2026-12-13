// Checks for the layer stack model.   node test.mjs
// Each check has known expected pixels, worked out by hand on the page.
import { LayerStack, rasterLayer, groupLayer, adjustmentLayer, blendOnto } from './layerstack.js';

const results = [];
const check = (id, name, pass, detail = '') => results.push({ id, name, pass: !!pass, detail });
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;
const px = (img, w, x, y) => Array.from(img.slice((y * w + x) * 4, (y * w + x) * 4 + 4));
const fmt = v => v.map(n => +n.toFixed(4)).join(', ');
const ALL = { x0: 0, y0: 0, x1: 4, y1: 1 };
const BLACK = [0, 0, 0], RED = [1, 0, 0], BLUE = [0, 0, 1], WHITE = [1, 1, 1];
const state = s => JSON.stringify({ order: [...s.walk()].map(([n, p]) => [n.id, p.id, n.name, n.visible, n.locked, n.alphaLocked, n.opacity, n.blend]), sel: s.selected,
  px: [...s.walk()].filter(([n]) => n.px).map(([n]) => Array.from(n.px).map(v => +v.toFixed(5))) });

// LM1. The worked example: paint on Ink, duplicate it, drag the copy below Ink, erase on
// the copy. Undo and redo each step; layers keep their identity throughout.
{
  const s = new LayerStack(4, 1);
  const ink = s.add(rasterLayer('Ink', 4, 1));
  const states = [state(s)];
  s.paint(ink.id, ALL, BLACK, 1); states.push(state(s));
  const copy = s.duplicate(ink.id); states.push(state(s));
  s.move(copy.id, { toIndex: 0 }); states.push(state(s));
  s.paint(copy.id, { x0: 0, y0: 0, x1: 2, y1: 1 }, BLACK, 1, { erase: true }); states.push(state(s));
  const inkIntact = ink.px[3] === 1 && ink.px[7] === 1, copyErased = copy.px[3] === 0 && copy.px[11] === 1;
  const below = [...s.walk()].map(([n]) => n.name).join(' < ');
  let ok = true;
  for (let k = states.length - 1; k > 0; k--) { s.undo(); if (state(s) !== states[k - 1]) ok = false; }
  for (let k = 1; k < states.length; k++) { s.redo(); if (state(s) !== states[k]) ok = false; }
  check('LM1', 'paint, duplicate, move the copy below, erase on the copy: the original stays intact, and every undo and redo restores the exact stack, pixels and selection',
    inkIntact && copyErased && below === 'Ink copy < Ink' && ok, `order ${below}; Ink intact ${inkIntact}; copy erased on the left ${copyErased}; undo/redo exact ${ok}`);
}
// LM2. History follows identity: paint on A, move A above B, undo both, redo both.
{
  const s = new LayerStack(4, 1);
  const a = s.add(rasterLayer('A', 4, 1)), b = s.add(rasterLayer('B', 4, 1));
  s.paint(a.id, ALL, RED, 1);
  s.move(a.id, { toIndex: 1 });                       // A now on top
  const top = [...s.walk()].map(([n]) => n.name).join(' < ');
  s.undo(); s.undo();
  const afterUndo = a.px[3] === 0 && b.px[3] === 0 && [...s.walk()].map(([n]) => n.name).join(' < ') === 'A < B';
  s.redo(); s.redo();
  const afterRedo = [...s.walk()].map(([n]) => n.name).join(' < ');
  check('LM2', 'undo and redo of a stroke still affect the same layer after it has been moved', top === 'B < A' && afterUndo && a.px[0] === 1 && b.px[3] === 0 && afterRedo === 'B < A',
    `after the move ${top}; undo both put A back underneath and empty: ${afterUndo}`);
}
// LM3. Hidden and locked layers refuse paint, with a reason, and add no history.
{
  const s = new LayerStack(4, 1);
  const g = s.add(groupLayer('Group')), l = s.add(rasterLayer('Sketch', 4, 1), { parentId: g.id });
  s.set(g.id, 'locked', true);
  const steps = s.undoStack.length;
  const lockedByGroup = s.paint(l.id, ALL, RED);
  s.set(g.id, 'locked', false); s.set(l.id, 'visible', false);
  const hidden = s.paint(l.id, ALL, RED);
  const cleared = s.clear(l.id);
  check('LM3', 'a locked or hidden layer (or one in a locked group) refuses paint and clear, says why, and adds no undo step',
    lockedByGroup.blocked === '"Sketch" is locked' && hidden.blocked === '"Sketch" is hidden' && cleared.blocked && s.undoStack.length === steps + 2 && l.px.every(v => v === 0),
    `${lockedByGroup.blocked}; ${hidden.blocked}`);
}
// LM4. Alpha lock: recolouring keeps every alpha, including partly transparent edges;
// erasing does nothing.
{
  const s = new LayerStack(3, 1);
  const l = s.add(rasterLayer('Ink', 3, 1));
  l.px.set([0, 0, 0, 0, 0, 0, 0, 0.5, 0, 0, 0, 1]);
  s.set(l.id, 'alphaLocked', true);
  s.paint(l.id, { x0: 0, y0: 0, x1: 3, y1: 1 }, RED, 1);
  const alphas = [l.px[3], l.px[7], l.px[11]], colour = [l.px[4], l.px[8]];
  s.paint(l.id, { x0: 0, y0: 0, x1: 3, y1: 1 }, RED, 1, { erase: true });
  check('LM4', 'alpha lock recolours paint but keeps alpha 0, 0.5 and 1 exactly; erasing changes nothing', fmt(alphas) === '0, 0.5, 1' && colour[0] === 1 && colour[1] === 1 && l.px[7] === 0.5,
    `alphas after recolouring ${fmt(alphas)}; the half-transparent pixel is now red: ${colour[0] === 1}`);
}
// LM5. Group visibility: each child keeps its own flag.
{
  const s = new LayerStack(1, 1);
  const g = s.add(groupLayer('G')), a = s.add(rasterLayer('a', 1, 1), { parentId: g.id }), b = s.add(rasterLayer('b', 1, 1), { parentId: g.id });
  s.set(b.id, 'visible', false); s.set(g.id, 'visible', false);
  const whileHidden = [s.effectivelyVisible(a.id), s.effectivelyVisible(b.id)];
  s.set(g.id, 'visible', true);
  const after = [s.effectivelyVisible(a.id), s.effectivelyVisible(b.id)];
  a.px.set([1, 0, 0, 1]);
  const img1 = px(s.composite(), 1, 0, 0);
  g.expanded = false;                                 // collapsing in the panel
  const img2 = px(s.composite(), 1, 0, 0);
  check('LM5', 'hiding and showing a group brings back only the children that were visible on their own; collapsing changes nothing on the canvas',
    whileHidden.join() === 'false,false' && after.join() === 'true,false' && fmt(img1) === fmt(img2), `after showing the group: a ${after[0]}, b ${after[1]}`);
}
// LM6. Delete a nested group and undo once.
{
  const s = new LayerStack(2, 1);
  const outer = s.add(groupLayer('Outer')), inner = s.add(groupLayer('Inner'), { parentId: outer.id });
  const l = s.add(rasterLayer('Line', 2, 1), { parentId: inner.id });
  s.paint(l.id, { x0: 0, y0: 0, x1: 1, y1: 1 }, BLUE, 0.5);
  s.set(l.id, 'blend', 'multiply'); s.set(inner.id, 'opacity', 0.6); s.set(l.id, 'alphaLocked', true); s.set(inner.id, 'locked', true);
  s.selected = l.id;
  const before = state(s);
  s.delete(inner.id);
  const gone = s.get(l.id) === null && s.selected === null;
  s.undo();
  check('LM6', 'deleting a nested group removes its contents; one undo restores order, pixels, names, visibility, locks, opacity, blend modes and selection', gone && state(s) === before, `deleted: ${gone}; restored exactly: ${state(s) === before}`);
}
// LM7. Isolated group opacity: two overlapping opaque black shapes, group at 50%, on white.
//     Overlap: the group's 50% applies once -> grey 0.5. Each child at 50% instead:
//     1 - 0.5 x 0.5 = 75% black -> 0.25.
{
  const make = isolated => {
    const s = new LayerStack(3, 1);
    const g = s.add(groupLayer('G', [], { isolated }));
    const a = s.add(rasterLayer('a', 3, 1), { parentId: g.id }), b = s.add(rasterLayer('b', 3, 1), { parentId: g.id });
    s.paint(a.id, { x0: 0, y0: 0, x1: 2, y1: 1 }, BLACK, 1); s.paint(b.id, { x0: 1, y0: 0, x1: 3, y1: 1 }, BLACK, 1);
    return { s, g, a, b };
  };
  const iso = make(true); iso.s.set(iso.g.id, 'opacity', 0.5);
  const isoImg = iso.s.composite();
  const each = make(true); each.s.set(each.a.id, 'opacity', 0.5); each.s.set(each.b.id, 'opacity', 0.5);
  const eachImg = each.s.composite();
  const pass = make(false); pass.s.set(pass.g.id, 'opacity', 0.5);
  const passImg = pass.s.composite();
  check('LM7', 'an isolated group at 50% applies its opacity once where children overlap (grey 0.5); children at 50% each give 0.25; a pass-through group behaves like the children',
    near(px(isoImg, 3, 1, 0)[0], 0.5) && near(px(isoImg, 3, 0, 0)[0], 0.5) && near(px(eachImg, 3, 1, 0)[0], 0.25) && near(px(passImg, 3, 1, 0)[0], 0.25),
    `overlap: isolated group ${px(isoImg, 3, 1, 0)[0]}, children at 50% ${px(eachImg, 3, 1, 0)[0]}, pass-through ${px(passImg, 3, 1, 0)[0]}`);
}
// LM8. Blend modes with known pixels.
{
  const dst = new Float32Array([1, 0, 0, 1, 1, 0, 0, 1]);       // red, opaque
  const grey = new Float32Array([0.5, 0.5, 0.5, 1, 0.5, 0.5, 0.5, 1]);
  const m = dst.slice(); blendOnto(m, grey, 1, 'multiply');
  const sc = dst.slice(); blendOnto(sc, grey, 1, 'screen');
  const half = dst.slice(); blendOnto(half, grey, 0.5, 'multiply');
  const clear = new Float32Array(4); blendOnto(clear, grey.slice(0, 4), 1, 'multiply');
  check('LM8', 'blend modes: 50% grey multiplied on red gives (0.5, 0, 0); screened gives (1, 0.5, 0.5); multiply at 50% opacity gives (0.75, 0, 0); on transparent it is just grey',
    fmt(m.slice(0, 4)) === '0.5, 0, 0, 1' && fmt(sc.slice(0, 4)) === '1, 0.5, 0.5, 1' && fmt(half.slice(0, 4)) === '0.75, 0, 0, 1' && fmt(clear) === '0.5, 0.5, 0.5, 1',
    `multiply ${fmt(m.slice(0, 3))}; screen ${fmt(sc.slice(0, 3))}; multiply at 50% ${fmt(half.slice(0, 3))}; onto nothing ${fmt(clear.slice(0, 3))}`);
}
// LM9. An adjustment layer changes only what is below it, inside its group; hiding it
//     restores the picture.
{
  const s = new LayerStack(2, 1);
  const base = s.add(rasterLayer('Base', 2, 1));
  s.paint(base.id, { x0: 0, y0: 0, x1: 1, y1: 1 }, RED, 1);
  const top = s.add(rasterLayer('Top', 2, 1));
  s.paint(top.id, { x0: 1, y0: 0, x1: 2, y1: 1 }, BLUE, 1);
  const plain = s.composite();
  const adj = s.add(adjustmentLayer('Invert'), { index: 1 });   // between Base and Top
  const img = s.composite();
  s.set(adj.id, 'visible', false);
  const hidden = s.composite();
  // Inside an isolated group, it only affects the group's own content.
  const s2 = new LayerStack(1, 1, { paper: [1, 1, 1] });
  const g = s2.add(groupLayer('G')); const inside = s2.add(rasterLayer('in', 1, 1), { parentId: g.id });
  s2.paint(inside.id, { x0: 0, y0: 0, x1: 1, y1: 1 }, RED, 0);
  s2.add(adjustmentLayer('Invert'), { parentId: g.id });
  const paperKept = px(s2.composite(), 1, 0, 0);
  check('LM9', 'an invert adjustment changes the layer below it (red → cyan) but not the one above (blue stays blue); hidden, the picture is back; inside an isolated group it leaves the paper alone',
    fmt(px(img, 2, 0, 0)) === '0, 1, 1, 1' && fmt(px(img, 2, 1, 0)) === '0, 0, 1, 1' && fmt(hidden) === fmt(plain) && fmt(paperKept) === '1, 1, 1, 1',
    `below ${fmt(px(img, 2, 0, 0).slice(0, 3))}, above ${fmt(px(img, 2, 1, 0).slice(0, 3))}; paper under a group with an invert inside ${fmt(paperKept.slice(0, 3))}`);
}
// LM10. Transparent export: the paper is left out; empty stays transparent, partly painted
//      stays partly transparent, deliberately painted white stays opaque white.
{
  const s = new LayerStack(3, 1);
  const l = s.add(rasterLayer('Ink', 3, 1));
  s.paint(l.id, { x0: 1, y0: 0, x1: 2, y1: 1 }, BLACK, 0.4);
  s.paint(l.id, { x0: 2, y0: 0, x1: 3, y1: 1 }, WHITE, 1);
  const t = s.composite({ paper: false }), o = s.composite();
  check('LM10', 'transparent export leaves out the paper: empty is transparent, 40% black is 40% opaque, painted white is opaque white; with paper, empty is white',
    px(t, 3, 0, 0)[3] === 0 && near(px(t, 3, 1, 0)[3], 0.4) && fmt(px(t, 3, 2, 0)) === '1, 1, 1, 1' && fmt(px(o, 3, 0, 0)) === '1, 1, 1, 1',
    `transparent: ${fmt(px(t, 3, 0, 0))} | ${fmt(px(t, 3, 1, 0))} | ${fmt(px(t, 3, 2, 0))}`);
}
// LM11. A group cannot be moved into itself or its own children.
{
  const s = new LayerStack(1, 1);
  const g = s.add(groupLayer('G')), inner = s.add(groupLayer('Inner'), { parentId: g.id });
  try {
    const r1 = s.move(g.id, { toParentId: inner.id, toIndex: 0 }), r2 = s.move(g.id, { toParentId: g.id, toIndex: 0 });
    check('LM11', 'a group cannot be moved inside itself', r1.blocked && r2.blocked && s.find(g.id)?.parent === s.root, r1.blocked ?? 'allowed');
  } catch (e) {
    check('LM11', 'a group cannot be moved inside itself', false, `threw: ${e.message}`);
  }
}

const failed = results.filter(r => !r.pass);
for (const r of results) console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.id.padEnd(4)} ${r.name}  ${r.detail}`);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
