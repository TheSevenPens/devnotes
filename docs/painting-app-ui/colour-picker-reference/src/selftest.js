// Checks for the colour picker reference. index.html?selftest, or run-selftest.mjs.
import { hsvToRgb, rgbToHsv, rgbToHex, hexToRgb, rgbToOklch, pushRecent } from './colour.js';

export async function runSelfTest(app) {
  const results = [];
  const check = (id, name, pass, detail = '') => results.push({ id, name, pass: !!pass, detail: String(detail) });
  const same = (a, b) => a.r === b.r && a.g === b.g && a.b === b.b;
  const p = app.picker;

  {
    // Every 8-bit colour on a coarse grid survives RGB -> HSV -> RGB exactly.
    let bad = 0, n = 0;
    for (let r = 0; r <= 255; r += 15) for (let g = 0; g <= 255; g += 15) for (let b = 0; b <= 255; b += 15) {
      n++; if (!same(hsvToRgb(rgbToHsv({ r, g, b })), { r, g, b })) bad++;
    }
    check('K1', 'RGB to HSV and back gives the same 8-bit colour', bad === 0, `${n - bad} of ${n} exact`);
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
    check('K3', 'hex: #rgb and #rrggbb accepted; anything else rejected without changing the colour',
      same(ok[0], { r: 26, g: 43, b: 60 }) && same(ok[2], { r: 170, g: 187, b: 204 }) && bad.every(v => v === null) && unchanged && same(app.fg, { r: 255, g: 128, b: 0 }),
      `'#abc' → ${JSON.stringify(ok[2])}; a half-typed '#12' left the colour at ${rgbToHex(before)}: ${unchanged}`);
  }
  {
    // Dragging in the square with a pen: values follow, clamp at the edges, release
    // outside is fine, and nothing is painted.
    const sq = document.getElementById('sv'), r = sq.getBoundingClientRect();
    const square = Math.abs(r.width - r.height) * devicePixelRatio <= 1;
    const dabs = app.dabs;
    const ev = (type, fx, fy) => sq.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 41, pointerType: 'pen', isPrimary: true, clientX: r.left + fx * r.width, clientY: r.top + fy * r.height, pressure: 0.5, buttons: type === 'pointerup' ? 0 : 1 }));
    ev('pointerdown', 0.25, 0.25);
    const mid = { ...p.hsv };
    ev('pointermove', 1.5, -0.5);                     // far outside, up and to the right
    const edge = { ...p.hsv };
    ev('pointerup', 1.5, -0.5);
    check('K4', 'dragging in the square: saturation across, value up, clamped at the edges, nothing painted',
      square && Math.abs(mid.s - 0.25) < 0.01 && Math.abs(mid.v - 0.75) < 0.01 && edge.s === 1 && edge.v === 1 && app.dabs === dabs,
      `square ${r.width.toFixed(1)} x ${r.height.toFixed(1)}; at (25%, 25%) s ${mid.s.toFixed(2)} v ${mid.v.toFixed(2)}; dragged out: s ${edge.s} v ${edge.v}`);
  }
  {
    let list = [];
    const cols = ['#ff0000', '#00ff00', '#0000ff', '#ff0000', '#111111', '#222222', '#333333', '#444444', '#555555', '#666666'].map(hexToRgb);
    for (const c of cols) list = pushRecent(list, c);
    let short = [];
    for (const c of ['#ff0000', '#00ff00', '#0000ff', '#ff0000'].map(hexToRgb)) short = pushRecent(short, c);
    check('K5', 'recent colours: newest first, no duplicates, at most 8', list.length === 8 && list[0] === '#666666' && new Set(list).size === 8 && list.indexOf('#ff0000') === 6 && short.join() === '#ff0000,#0000ff,#00ff00',
      `${list.join(' ')}; red, green, blue, red again gives ${short.join(' ')}`);
  }
  {
    // A colour joins "recent" when a stroke is made with it, not while the picker is dragged.
    app.recent = [];
    p.setHsv({ h: 120, s: 1, v: 0.5 }); p.setHsv({ h: 130, s: 1, v: 0.5 }); p.setHsv({ h: 140, s: 1, v: 0.5 });
    const afterPicking = app.recent.length;
    const cv = document.getElementById('canvas'), r = cv.getBoundingClientRect();
    const ev = (type, fx, fy, buttons = 1, pressure = 0.6) => cv.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 42, pointerType: 'pen', isPrimary: true, clientX: r.left + fx * r.width, clientY: r.top + fy * r.height, pressure, buttons }));
    // One tap: a single dab. Its centre is fully covered, so it must be exactly the colour.
    // (Where many anti-aliased canvas circles overlap, the colour can drift by 1/255 from
    // rounding as each is blended over the last; see the page.)
    ev('pointerdown', 0.4, 0.6, 1, 1); ev('pointerup', 0.4, 0.6, 0, 0);
    const painted = app.colourAt(0.4 * r.width * devicePixelRatio, 0.6 * r.height * devicePixelRatio);
    check('K6', 'a colour joins Recent when a stroke uses it, and what is painted is exactly the colour shown',
      afterPicking === 0 && app.recent.length === 1 && app.recent[0] === rgbToHex(app.fg) && same(painted, app.fg),
      `recent after dragging the picker ${afterPicking}, after a stroke ${app.recent.length}; painted ${rgbToHex(painted)}, shown ${rgbToHex(app.fg)}`);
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
    check('K8', 'Alt + pen contact picks the exact colour under the pen and paints nothing', same(app.fg, { r: 255, g: 255, b: 0 }) && app.dabs === dabs, `picked ${rgbToHex(app.fg)}`);
  }
  {
    // Why "value" is not brightness: pure yellow and pure blue both have HSV value 100%,
    // but the eye sees yellow as far lighter. OKLCH lightness says so.
    const y = rgbToOklch({ r: 255, g: 255, b: 0 }).l, b = rgbToOklch({ r: 0, g: 0, b: 255 }).l, w = rgbToOklch({ r: 255, g: 255, b: 255 }).l;
    check('K9', 'equal HSV value is not equal lightness: yellow is far lighter than blue (OKLCH)', y > 0.95 && b < 0.5 && Math.abs(w - 1) < 1e-3, `OKLCH lightness: yellow ${(y * 100).toFixed(1)}%, blue ${(b * 100).toFixed(1)}%, white ${(w * 100).toFixed(1)}%`);
  }
  return results;
}
