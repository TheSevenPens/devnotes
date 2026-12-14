// Checks for the color picker reference. index.html?selftest, or run-selftest.mjs.
import { hsvToRgb, rgbToHsv, rgbToHex, hexToRgb, rgbToOklch, setFavorite, moveFavorite, saveFavorites, loadFavorites, emptyFavorites } from './colour.js';
import { wheelGeometry, triPoint } from './picker.js';

export async function runSelfTest(app) {
  const results = [];
  const check = (id, name, pass, detail = '') => results.push({ id, name, pass: !!pass, detail: String(detail) });
  const same = (a, b) => a.r === b.r && a.g === b.g && a.b === b.b;
  const p = app.picker;

  {
    // Every 8-bit color on a coarse grid survives RGB -> HSV -> RGB exactly.
    let bad = 0, n = 0;
    for (let r = 0; r <= 255; r += 15) for (let g = 0; g <= 255; g += 15) for (let b = 0; b <= 255; b += 15) {
      n++; if (!same(hsvToRgb(rgbToHsv({ r, g, b })), { r, g, b })) bad++;
    }
    check('K1', 'RGB to HSV and back gives the same 8-bit color', bad === 0, `${n - bad} of ${n} exact`);
  }
  {
    // The artist picks a hue, drags to grey (saturation 0) and back: the hue is still there.
    p.setHsv({ h: 210, s: 0.8, v: 0.7 });
    p.setHsv({ ...p.hsv, s: 0 });
    p.setHsv({ ...p.hsv, s: 0.8 });
    const kept = Math.round(p.hsv.h);
    // And picking a grey from outside keeps the hue too.
    p.setRgb({ r: 128, g: 128, b: 128 });
    const keptAfterGrey = Math.round(p.hsv.h);
    check('K2', 'the hue is kept when saturation goes to 0 and back, and when a grey is picked', kept === 210 && keptAfterGrey === 210, `hue after the drag ${kept}°, after picking grey ${keptAfterGrey}°`);
  }
  {
    const ok = ['#1a2b3c', '1a2b3c', '#abc', ' #FFFFFF '].map(hexToRgb);
    const bad = ['#12', 'zzzzzz', '#1234567', ''].map(hexToRgb);
    const before = { ...app.fg };
    const hex = document.getElementById('hex');
    hex.value = '#12'; hex.dispatchEvent(new Event('change'));
    const unchanged = same(app.fg, before) && hex.value === rgbToHex(before);
    hex.value = '#ff8000'; hex.dispatchEvent(new Event('change'));
    check('K3', 'hex: #rgb and #rrggbb accepted; anything else rejected without changing the color',
      same(ok[0], { r: 26, g: 43, b: 60 }) && same(ok[2], { r: 170, g: 187, b: 204 }) && bad.every(v => v === null) && unchanged && same(app.fg, { r: 255, g: 128, b: 0 }),
      `'#abc' → ${JSON.stringify(ok[2])}; a half-typed '#12' left the color at ${rgbToHex(before)}: ${unchanged}`);
  }
  {
    // The wheel with a pen. Where the pen lands decides the whole drag: on the ring, only
    // the hue; in the triangle, saturation and value, clamped to the triangle past its edges.
    // Red at 10 o'clock, yellow at 12, blue at 6 (as in Clip Studio Paint). Nothing is painted.
    const el = document.getElementById('wheel'), r = el.getBoundingClientRect(), g = wheelGeometry(r.width);
    const round = Math.abs(r.width - r.height) * devicePixelRatio <= 1;
    const dabs = app.dabs;
    let id = 50;
    const ev = (type, x, y) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: id, pointerType: 'pen', isPrimary: true, clientX: r.left + x, clientY: r.top + y, pressure: 0.5, buttons: type === 'pointerup' ? 0 : 1 }));
    const tap = (x, y) => { id++; ev('pointerdown', x, y); ev('pointerup', x, y); return { ...p.hsv }; };
    const ringAt = deg => { const a = deg * Math.PI / 180, m = (g.outer + g.inner) / 2; return [g.c + m * Math.cos(a), g.c + m * Math.sin(a)]; };
    p.setHsv({ h: 200, s: 0.5, v: 0.5 });
    const red = tap(...ringAt(-150)).h, yellow = tap(...ringAt(-90)).h, blue = tap(...ringAt(90)).h;
    const keptSV = Math.abs(p.hsv.s - 0.5) < 1e-9 && Math.abs(p.hsv.v - 0.5) < 1e-9;
    const near = (a, b) => Math.abs(a - b) < 0.02;
    const w = tap(g.W.x + 1, g.W.y + 1.7), c = tap(g.C.x - 2, g.C.y), k = tap(g.K.x + 1, g.K.y - 1.7);
    const mid = triPoint(g, 0.5, 0.5), m = tap(mid.x, mid.y);
    // Land in the triangle, then drag far to the right and up, out of the wheel: s and v
    // follow, clamped to the triangle (the top edge, from white to the pure hue); the hue
    // does not move.
    const hueBefore = p.hsv.h; id++;
    ev('pointerdown', mid.x, mid.y); ev('pointermove', r.width * 2, -r.height); const out = { ...p.hsv }; ev('pointerup', r.width * 2, -r.height);
    // Land on the ring at red, drag through the triangle to 6 o'clock: only the hue changes.
    const svBefore = { s: p.hsv.s, v: p.hsv.v }; id++;
    ev('pointerdown', ...ringAt(-150)); ev('pointermove', g.c, g.c + 5); ev('pointermove', ...ringAt(90)); const ring = { ...p.hsv }; ev('pointerup', ...ringAt(90));
    check('K4', 'the wheel: on the ring, hue only (red at 10 o\'clock, yellow at 12, blue at 6); in the triangle, white, the pure hue and black at its corners, s and v clamped to its edge when dragged far outside; the zone where the pen lands holds for the whole drag; nothing painted',
      round && (red < 0.5 || red > 359.5) && Math.abs(yellow - 60) < 0.5 && Math.abs(blue - 240) < 0.5 && keptSV
      && w.v > 0.97 && w.s < 0.03 && c.v > 0.97 && c.s > 0.97 && k.v < 0.03 && near(m.s, 0.5) && near(m.v, 0.5)
      && out.h === hueBefore && out.v > 0.97 && Math.abs(ring.h - 240) < 0.5 && ring.s === svBefore.s && ring.v === svBefore.v && app.dabs === dabs,
      `round ${round}; ring: red ${red.toFixed(1)}°, yellow ${yellow.toFixed(1)}°, blue ${blue.toFixed(1)}°; corners: white s ${w.s.toFixed(2)} v ${w.v.toFixed(2)}, hue s ${c.s.toFixed(2)} v ${c.v.toFixed(2)}, black v ${k.v.toFixed(2)}; dragged out of the triangle: v ${out.v.toFixed(2)}, hue unchanged ${out.h === hueBefore}; ring drag through the triangle: hue ${ring.h.toFixed(1)}°, s and v unchanged ${ring.s === svBefore.s && ring.v === svBefore.v}`);
  }
  {
    // Favorites: tapping an empty slot saves the current color there; tapping a filled one
    // picks it; the menu replaces or clears; dragging one slot onto another swaps them; they
    // are kept between sessions, and a damaged record gives empty slots, not an error.
    app.setFavorites(emptyFavorites());
    const favs = document.getElementById('favorites');
    const slot = i => favs.children[i].getBoundingClientRect();
    let pid = 70;
    const pen = (type, i, dx = 0, dy = 0, buttons = 1) => { const b = slot(i); favs.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: pid, pointerType: 'pen', isPrimary: true, clientX: b.left + b.width / 2 + dx, clientY: b.top + b.height / 2 + dy, pressure: 0.5, buttons, button: 0 })); };
    const tapSlot = i => { pid++; pen('pointerdown', i); pen('pointerup', i, 0, 0, 0); };
    p.setRgb({ r: 200, g: 40, b: 40 }); tapSlot(0);
    p.setRgb({ r: 40, g: 40, b: 200 }); tapSlot(3);
    const saved = app.favorites[0] === '#c82828' && app.favorites[3] === '#2828c8';
    p.setRgb({ r: 0, g: 0, b: 0 }); tapSlot(0);
    const picked = same(app.fg, { r: 200, g: 40, b: 40 });
    // Drag slot 0 onto slot 5: they swap.
    pid++; pen('pointerdown', 0); const b5 = slot(5), b0 = slot(0);
    pen('pointermove', 0, b5.left - b0.left, 0); pen('pointerup', 0, b5.left - b0.left, 0, 0);
    const swapped = app.favorites[0] === null && app.favorites[5] === '#c82828';
    // The menu: clear slot 3.
    app.openSlotMenu(3, 10, 10);
    const clearBtn = [...document.getElementById('favMenu').children].find(b => b.textContent === 'Clear slot'); clearBtn?.click();
    const cleared = app.favorites[3] === null;
    // Kept between sessions; a damaged record gives empty slots.
    const store = new Map(); store.getItem = k => store.get(k) ?? null; store.setItem = (k, v) => store.set(k, v);
    saveFavorites(store, app.favorites); const back = loadFavorites(store);
    store.set('favorites', '{not json'); const damaged = loadFavorites(store);
    check('K5', 'favorites: a tap on an empty slot saves the current color, on a filled one picks it; dragging a slot onto another swaps them; the menu clears a slot; they are kept between sessions, and a damaged record gives 8 empty slots',
      saved && picked && swapped && cleared && back.join() === app.favorites.join() && damaged.length === 8 && damaged.every(v => v === null),
      `saved ${saved}, picked ${picked}, swapped ${swapped}, cleared ${cleared}; kept: ${back.join() === app.favorites.join()}; damaged record: ${damaged.filter(v => v === null).length} empty slots`);
  }
  {
    // Painting never changes the favorites (they are the artist's, not a history), and what
    // is painted is exactly the color shown.
    const before = app.favorites.join();
    p.setHsv({ h: 120, s: 1, v: 0.5 }); p.setHsv({ h: 130, s: 1, v: 0.5 }); p.setHsv({ h: 140, s: 1, v: 0.5 });
    const cv = document.getElementById('canvas'), r = cv.getBoundingClientRect();
    const ev = (type, fx, fy, buttons = 1, pressure = 0.6) => cv.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 42, pointerType: 'pen', isPrimary: true, clientX: r.left + fx * r.width, clientY: r.top + fy * r.height, pressure, buttons }));
    // One tap: a single dab. Its centre is fully covered, so it must be exactly the color.
    // (Where many anti-aliased canvas circles overlap, the color can drift by 1/255 from
    // rounding as each is blended over the last; see the page.)
    ev('pointerdown', 0.4, 0.6, 1, 1); ev('pointerup', 0.4, 0.6, 0, 0);
    const painted = app.colorAt(0.4 * r.width * devicePixelRatio, 0.6 * r.height * devicePixelRatio);
    check('K6', 'painting and moving the picker never change the favorites, and what is painted is exactly the color shown',
      app.favorites.join() === before && same(painted, app.fg),
      `favorites unchanged: ${app.favorites.join() === before}; painted ${rgbToHex(painted)}, shown ${rgbToHex(app.fg)}`);
  }
  {
    const fg = { ...app.fg }, bg = { ...app.bg };
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'x' }));
    const swapped = same(app.fg, bg) && same(app.bg, fg);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'x' }));
    check('K7', 'X swaps foreground and background exactly, and back', swapped && same(app.fg, fg) && same(app.bg, bg), `${rgbToHex(fg)} ⇄ ${rgbToHex(bg)}`);
  }
  {
    // Alt + pen contact on the yellow bar picks exactly yellow and paints nothing.
    const cv = document.getElementById('canvas'), r = cv.getBoundingClientRect(), dabs = app.dabs;
    const x = r.left + r.width * (1.5 / 8), y = r.top + r.height * 0.1;
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Alt' }));
    cv.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 43, pointerType: 'pen', isPrimary: true, clientX: x, clientY: y, pressure: 0.5, buttons: 1 }));
    cv.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 43, pointerType: 'pen', isPrimary: true, clientX: x, clientY: y, pressure: 0, buttons: 0 }));
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Alt' }));
    check('K8', 'Alt + pen contact picks the exact color under the pen and paints nothing', same(app.fg, { r: 255, g: 255, b: 0 }) && app.dabs === dabs, `picked ${rgbToHex(app.fg)}`);
  }
  {
    // Why "value" is not brightness: pure yellow and pure blue both have HSV value 100%,
    // but the eye sees yellow as far lighter. OKLCH lightness says so.
    const y = rgbToOklch({ r: 255, g: 255, b: 0 }).l, b = rgbToOklch({ r: 0, g: 0, b: 255 }).l, w = rgbToOklch({ r: 255, g: 255, b: 255 }).l;
    check('K9', 'equal HSV value is not equal lightness: yellow is far lighter than blue (OKLCH)', y > 0.95 && b < 0.5 && Math.abs(w - 1) < 1e-3, `OKLCH lightness: yellow ${(y * 100).toFixed(1)}%, blue ${(b * 100).toFixed(1)}%, white ${(w * 100).toFixed(1)}%`);
  }
  return results;
}
