// The app's file format: OpenRaster, with the app's own extensions.
//
// A file this writes is a valid OpenRaster file: Krita, MyPaint, GIMP and others open it
// and see the layers as near to how this app shows them as OpenRaster can express. Every
// feature OpenRaster has no word for is written twice:
//   * in OpenRaster's own terms, as well as it can be ("the fallback"), so another app
//     shows something sensible; and
//   * in attributes and files of the app's own namespace, which another app ignores and
//     this app reads, so nothing is lost when this app opens the file again.
//
//   feature                 fallback (what other apps see)          own data
//   ----------------------  --------------------------------------  -------------------------------
//   layer, group, name,     the same                                -
//   opacity, visibility,
//   pass-through group      isolation="auto"                        -
//   most blend modes        composite-op="svg:multiply" and so on   -
//   Add, Exclusion          svg:plus, svg:difference (closest)      pw:blend
//   layer mask              src = layer × mask                      pw:pixels (the layer), pw:mask
//   clipped layer           src = layer × base's coverage;          pw:pixels, pw:clip
//                           hidden if its base is hidden            pw:visible
//   group mask, clipped     none: shown unmasked, unclipped         pw:mask, pw:clip
//   group
//   adjustment layer        an empty layer of the same name         pw:type="adjustment", pw:adjust
//   paper colour            a layer called Paper, at the bottom     pw:type="paper", pw:color
//   locks                   none                                    pw:locked, pw:alpha-lock
//   a later layer type      its picture, as a normal layer          pw:type, pw:src-crc and its own
//   (vector, text)                                                  files, kept byte for byte if unknown
//   disabled mask           not applied to the fallback             pw:mask-enabled="false"
//
// mergedimage.png is always exactly what this app shows, so any viewer shows the right
// picture even where the layers cannot.

import { readZip, writeZip, crc32 } from './zip.js';
import { encodePng, decodePng, toStraight, toPremultiplied } from './png.js';
import { parseXml, element } from './xml.js';
import { Doc, layer, group, adjustment } from '../../reference-compositing/src/composite.js';

export const PW = 'https://docs.sevenpens.com/ns/pen-web-app/1';
export const FORMAT_VERSION = 1;
export const MAX_SIDE = 16384;

const TO_ORA = { normal: 'svg:src-over', add: 'svg:plus', exclusion: 'svg:difference' };
const FROM_ORA = { 'svg:src-over': 'normal', 'svg:plus': 'add' };
for (const m of ['multiply', 'screen', 'overlay', 'darken', 'lighten', 'color-dodge', 'color-burn', 'hard-light',
  'soft-light', 'difference', 'color', 'luminosity', 'hue', 'saturation']) { TO_ORA[m] = `svg:${m}`; FROM_ORA[`svg:${m}`] = m; }
// Our names for which OpenRaster's is only the closest: written to pw:blend as well.
const INEXACT = new Set(['add', 'exclusion']);
const KNOWN_PW = new Set(['version', 'type', 'blend', 'pixels', 'mask', 'mask-enabled', 'clip', 'visible', 'locked', 'alpha-lock',
  'src-crc', 'adjust', 'color']);

const hex = c => '#' + c.map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
const unhex = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16) / 255);
const num = v => String(Math.round(v * 10000) / 10000);

// The bounding box of the pixels with any alpha, so a small sketch in a big document is
// stored small. Empty layers are stored as one transparent pixel.
function bounds(px, w, h) {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (px[(y * w + x) * 4 + 3]) {
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return x1 < 0 ? { x: 0, y: 0, w: 1, h: 1 } : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}
function crop(px, W, b) {
  const out = new Uint8ClampedArray(b.w * b.h * 4);
  for (let y = 0; y < b.h; y++) {
    const s = ((b.y + y) * W + b.x) * 4;
    out.set(px.subarray(s, s + b.w * 4), y * b.w * 4);
  }
  return out;
}

// How much of each pixel a node covers, 0..1: what a layer clipped to it may show through.
// The same as the engine's: a layer's own alpha times its mask (not its opacity); an
// isolated group's picture's alpha times its mask.
function coverage(doc, node) {
  const n = doc.width * doc.height, cov = new Float32Array(n);
  let alpha;
  if (node.kind === 'layer') alpha = i => node.px[i * 4 + 3] / 255;
  else {
    const solo = new Doc(doc.width, doc.height);
    solo.root.children = [{ ...node, visible: true, opacity: 1, mask: null, clip: false }];
    const pic = solo.render(solo.full(), { paper: false });
    alpha = i => pic[i * 4 + 3];
  }
  const m = node.mask && node.maskEnabled !== false ? node.mask : null;
  for (let i = 0; i < n; i++) cov[i] = alpha(i) * (m ? m[i] / 255 : 1);
  return cov;
}

// The engine's rule for which node a clipped one clips to (see the compositing reference).
function baseOf(kids, i) {
  for (let j = i - 1; j >= 0; j--) {
    const k = kids[j];
    if (k.clip) continue;
    const can = k.kind === 'layer' || (k.kind === 'group' && k.isolated);
    return k.visible && can ? k : null;
  }
  return null;
}

// A signature that changes whenever anything a node's stored files depend on changes. The
// app bumps node.rev whenever it changes a node's pixels or mask (every stroke, fill,
// transform, undo and redo does).
const sig = n => n.kind === 'group' ? `${n.id}.${n.rev ?? 0}(${n.children.map(sig).join(',')})` : `${n.id}.${n.rev ?? 0}`;

function downscale(rgba, w, h, max) {
  const s = Math.min(1, max / Math.max(w, h)), tw = Math.max(1, Math.round(w * s)), th = Math.max(1, Math.round(h * s));
  const out = new Uint8Array(tw * th * 4);
  for (let ty = 0; ty < th; ty++) for (let tx = 0; tx < tw; tx++) {
    const xa = Math.floor(tx * w / tw), xb = Math.max(xa + 1, Math.floor((tx + 1) * w / tw));
    const ya = Math.floor(ty * h / th), yb = Math.max(ya + 1, Math.floor((ty + 1) * h / th));
    const acc = [0, 0, 0, 0]; let k = 0;
    // Average premultiplied, so transparent pixels' colours do not leak in.
    for (let y = ya; y < yb; y++) for (let x = xa; x < xb; x++) {
      const i = (y * w + x) * 4, a = rgba[i + 3] / 255;
      acc[0] += rgba[i] * a; acc[1] += rgba[i + 1] * a; acc[2] += rgba[i + 2] * a; acc[3] += rgba[i + 3]; k++;
    }
    const o = (ty * tw + tx) * 4, a = acc[3] / k;
    out[o + 3] = Math.round(a);
    if (a) for (let c = 0; c < 3; c++) out[o + c] = Math.min(255, Math.round(acc[c] / k / (a / 255)));
  }
  return { rgba: out, w: tw, h: th };
}

// ---- writing --------------------------------------------------------------------------------
// cache: a Map kept between saves of the same document (in the app, one per open document),
// so only nodes that changed are encoded again. stats.encoded counts layer and mask
// encodes, so a check can see that.
export function writeOra(doc, { cache = new Map(), stats = { encoded: 0 } } = {}) {
  const W = doc.width, H = doc.height, files = [], taken = new Set();
  for (const n of doc.walk()) if (n.foreign) for (const name of n.foreign.files.keys()) taken.add(name);
  let counter = 0;
  const fresh = stem => { let name; do name = `data/${stem}-${++counter}.png`; while (taken.has(name)); taken.add(name); return name; };
  const add = (name, data) => files.push({ name, data });

  // Encode through the cache. key names the node and the file's role; s is the signature.
  const encoded = (key, s, make) => {
    const hit = cache.get(key);
    if (hit && hit.s === s) return hit;
    const v = make(); stats.encoded++;
    cache.set(key, { s, ...v });
    return cache.get(key);
  };
  let empty = null;
  const emptyPng = () => empty ??= (add(fresh('empty'), encodePng(new Uint8Array(4), 1, 1)), files.at(-1).name);

  const pwAttrs = n => (n.extra ?? []).map(([k, v]) => [`pw:${k}`, v]);
  const common = (n, visible) => [['name', n.name], ['visibility', visible ? 'visible' : 'hidden'], ['opacity', num(n.opacity)]];

  const writeNode = (n, kids, i, ind) => {
    if (n.kind === 'group') {
      const body = [];
      for (let j = n.children.length - 1; j >= 0; j--) body.push(writeNode(n.children[j], n.children, j, ind + '  '));
      const attrs = [...common(n, n.visible), ['composite-op', TO_ORA[n.blend] ?? 'svg:src-over'],
        ['isolation', n.isolated ? 'isolate' : 'auto']];
      if (INEXACT.has(n.blend)) attrs.push(['pw:blend', n.blend]);
      if (n.mask) {
        const m = encoded(`${n.id}/mask`, `${n.id}.${n.rev ?? 0}`, () => ({ bytes: encodePng(n.mask, W, H, 1) }));
        const name = fresh('mask'); add(name, m.bytes); attrs.push(['pw:mask', name]);
        if (n.maskEnabled === false) attrs.push(['pw:mask-enabled', 'false']);
      }
      if (n.clip) attrs.push(['pw:clip', 'true']);
      if (n.locked) attrs.push(['pw:locked', 'true']);
      return element('stack', [...attrs, ...pwAttrs(n)], body.length ? body : null, ind);
    }

    if (n.kind === 'adjustment') {
      const attrs = [...common(n, n.visible), ['src', emptyPng()], ['pw:type', 'adjustment'], ['pw:adjust', JSON.stringify(n.adjust)]];
      if (n.mask) {
        const m = encoded(`${n.id}/mask`, `${n.id}.${n.rev ?? 0}`, () => ({ bytes: encodePng(n.mask, W, H, 1) }));
        const name = fresh('mask'); add(name, m.bytes); attrs.push(['pw:mask', name]);
        if (n.maskEnabled === false) attrs.push(['pw:mask-enabled', 'false']);
      }
      return element('layer', [...attrs, ...pwAttrs(n)], null, ind);
    }

    if (n.foreign) {
      // A layer type this version does not know: written back exactly as it was read, with
      // only the settings this app lets you change (name, visibility, opacity) updated.
      for (const [name, data] of n.foreign.files) add(name, data);
      // pw:src-crc is brought up to date with the picture being written, so a picture edited
      // elsewhere (now kept as its own layer) is not reported again at every opening.
      const srcName = n.foreign.attrs.find(a => a[0] === 'src')?.[1];
      const attrs = n.foreign.attrs.map(([k, v]) => k === 'name' ? [k, n.name] : k === 'visibility' ? [k, n.visible ? 'visible' : 'hidden'] : k === 'opacity' ? [k, num(n.opacity)]
        : k === 'pw:src-crc' && n.foreign.files.has(srcName) ? [k, crc32(n.foreign.files.get(srcName)).toString(16)] : [k, v]);
      for (const k of ['name', 'visibility', 'opacity']) if (!attrs.some(a => a[0] === k)) attrs.push(common(n, n.visible).find(a => a[0] === k));
      return element('layer', attrs, null, ind);
    }

    // A raster layer.
    const base = n.clip ? baseOf(kids, i) : null;
    const shown = n.visible && (!n.clip || !!base);
    const maskOn = n.mask && n.maskEnabled !== false;
    const baked = !!(maskOn || n.clip);
    const own = encoded(`${n.id}/pixels`, `${n.id}.${n.rev ?? 0}`, () => {
      const b = bounds(n.px, W, H);
      return { b, bytes: encodePng(toStraight(crop(n.px, W, b)), b.w, b.h) };
    });
    const attrs = [...common(n, shown), ['composite-op', TO_ORA[n.blend] ?? 'svg:src-over'], ['x', own.b.x], ['y', own.b.y]];
    if (!baked) {
      const name = fresh('layer'); add(name, own.bytes); attrs.push(['src', name]);
    } else {
      // The fallback: what the layer looks like after its mask and clipping, as pixels.
      const fb = encoded(`${n.id}/fallback`, `${sig(n)}|${maskOn ? 'm' : '-'}|${base ? sig(base) : '-'}`, () => {
        const cov = base ? coverage(doc, base) : null, px = new Uint8ClampedArray(n.px.length);
        for (let p = 0; p < W * H; p++) {
          const k = (maskOn ? n.mask[p] / 255 : 1) * (cov ? cov[p] : 1);
          for (let c = 0; c < 4; c++) px[p * 4 + c] = Math.round(n.px[p * 4 + c] * k);
        }
        return { bytes: encodePng(toStraight(crop(px, W, own.b)), own.b.w, own.b.h) };
      });
      const src = fresh('layer'), pix = fresh('pixels');
      add(src, fb.bytes); add(pix, own.bytes);
      attrs.push(['src', src], ['pw:pixels', pix], ['pw:src-crc', crc32(fb.bytes).toString(16)]);
    }
    if (INEXACT.has(n.blend)) attrs.push(['pw:blend', n.blend]);
    if (n.mask) {
      const m = encoded(`${n.id}/mask`, `${n.id}.${n.rev ?? 0}`, () => ({ bytes: encodePng(n.mask, W, H, 1) }));
      const name = fresh('mask'); add(name, m.bytes); attrs.push(['pw:mask', name]);
        if (n.maskEnabled === false) attrs.push(['pw:mask-enabled', 'false']);
    }
    if (n.clip) attrs.push(['pw:clip', 'true']);
    if (shown !== n.visible) attrs.push(['pw:visible', String(n.visible)]);
    if (n.locked) attrs.push(['pw:locked', 'true']);
    if (n.alphaLock) attrs.push(['pw:alpha-lock', 'true']);
    return element('layer', [...attrs, ...pwAttrs(n)], null, ind);
  };

  const kids = doc.root.children, body = [];
  for (let j = kids.length - 1; j >= 0; j--) body.push(writeNode(kids[j], kids, j, '    '));
  if (doc.paper) {
    const p = encoded('paper', hex(doc.paper) + W + 'x' + H, () => {
      const px = new Uint8Array(W * H * 4), c = doc.paper.map(v => Math.round(v * 255));
      for (let i = 0; i < W * H; i++) px.set([c[0], c[1], c[2], 255], i * 4);
      return { bytes: encodePng(px, W, H) };
    });
    const name = fresh('paper'); add(name, p.bytes);
    body.push(element('layer', [['name', 'Paper'], ['visibility', 'visible'], ['opacity', '1'], ['src', name],
      ['pw:type', 'paper'], ['pw:color', hex(doc.paper)]], null, '    '));
  }
  const xml = '<?xml version="1.0" encoding="UTF-8"?>\n' + element('image',
    [['version', '0.0.6'], ['w', W], ['h', H], ['xmlns:pw', PW], ['pw:version', FORMAT_VERSION]],
    [element('stack', [], body, '  ')]);

  // The picture as this app shows it, and a thumbnail of it at most 256 pixels.
  const pic = Doc.toBytes(doc.render(doc.full(), { paper: !!doc.paper }));
  const merged = toStraight(pic), thumb = downscale(merged, W, H, 256);

  return writeZip([
    { name: 'mimetype', data: new TextEncoder().encode('image/openraster'), store: true },
    { name: 'stack.xml', data: new TextEncoder().encode(xml) },
    ...files,
    { name: 'mergedimage.png', data: encodePng(merged, W, H) },
    { name: 'Thumbnails/thumbnail.png', data: encodePng(thumb.rgba, thumb.w, thumb.h) },
  ]);
}

// ---- reading --------------------------------------------------------------------------------
// extensions: false reads the file as any other OpenRaster app would (ignoring ours): the
// checks use it to see what other apps get.
// Returns { doc, warnings }. Throws, with a message for the person, on anything that
// makes the file unreadable; never returns half a document.
export function readOra(bytes, { extensions = true } = {}) {
  let entries;
  try { entries = readZip(bytes); } catch (e) { throw new Error(`This file is damaged or not an OpenRaster file (${e.message}).`); }
  const byName = new Map(entries.map(e => [e.name, e.data]));
  const text = d => new TextDecoder().decode(d);
  if (entries[0]?.name !== 'mimetype' || text(entries[0].data) !== 'image/openraster') {
    if (!byName.has('stack.xml')) throw new Error('This is not an OpenRaster file.');
  }
  if (!byName.has('stack.xml')) throw new Error('This file has no stack.xml.');
  let root;
  try { root = parseXml(text(byName.get('stack.xml'))); } catch (e) { throw new Error(`stack.xml is damaged (${e.message}).`); }
  if (root.name !== 'image') throw new Error('stack.xml has no <image>.');
  const W = +root.attrs.w, H = +root.attrs.h;
  if (!(Number.isInteger(W) && Number.isInteger(H) && W > 0 && H > 0)) throw new Error('The picture size in stack.xml is not valid.');
  if (W > MAX_SIDE || H > MAX_SIDE) throw new Error(`The picture is ${W} × ${H} pixels; this app opens up to ${MAX_SIDE} on each side.`);

  const warnings = [];
  const ver = extensions ? root.ns(PW, 'version') : undefined;
  const ours = ver !== undefined;
  if (ours && +ver > FORMAT_VERSION) warnings.push(`This file was saved by a newer version of the app (format ${ver}). Parts this version does not know are kept as they are.`);
  const own = (el, k) => ours ? el.ns(PW, k) : undefined;

  const file = name => {
    if (!byName.has(name)) throw new Error(`This file is missing ${name}.`);
    return byName.get(name);
  };
  const pngAt = name => { const b = file(name); try { return decodePng(b); } catch (e) { throw new Error(`${name} is damaged (${e.message}).`); } };
  const maskOf = el => {
    const name = own(el, 'mask');
    if (!name) return null;
    const d = pngAt(name);
    if (d.w !== W || d.h !== H || !d.grey) throw new Error(`${name} is not a ${W} × ${H} grey mask.`);
    return new Uint8Array(d.grey);
  };
  const blendOf = el => {
    const b = own(el, 'blend');
    if (b) return b;
    const op = el.attrs['composite-op'] ?? 'svg:src-over';
    if (op in FROM_ORA) return FROM_ORA[op];
    warnings.push(`"${el.attrs.name ?? ''}" uses ${op}, which this app does not have; it is shown as Normal.`);
    return 'normal';
  };
  const extra = el => {
    const out = [];
    if (!ours) return out;
    for (const [p, u] of Object.entries(el.scope)) if (u === PW)
      for (const [k, v] of Object.entries(el.attrs)) if (k.startsWith(p + ':') && !KNOWN_PW.has(k.slice(p.length + 1))) out.push([k.slice(p.length + 1), v]);
    return out;
  };
  const settings = el => {
    const vis = own(el, 'visible');
    const maskOff = own(el, 'mask-enabled') === 'false';
    const op = parseFloat(el.attrs.opacity ?? '1');
    return {
      visible: vis !== undefined ? vis === 'true' : el.attrs.visibility !== 'hidden',
      opacity: Number.isFinite(op) ? Math.min(1, Math.max(0, op)) : 1,
      locked: own(el, 'locked') === 'true', extra: extra(el), rev: 0, ...(maskOff ? { maskEnabled: false } : {}),
    };
  };
  // A PNG placed at x, y into a document-sized, premultiplied layer. Layers have fixed
  // edges (a known limitation), so anything outside is cut off, with a warning.
  const place = (name, el) => {
    const d = pngAt(name), x = parseInt(el.attrs.x ?? '0', 10) || 0, y = parseInt(el.attrs.y ?? '0', 10) || 0;
    const pm = toPremultiplied(d.rgba), px = new Uint8ClampedArray(W * H * 4);
    let lost = 0;
    for (let j = 0; j < d.h; j++) for (let i = 0; i < d.w; i++) {
      const s = (j * d.w + i) * 4, X = x + i, Y = y + j;
      if (X < 0 || Y < 0 || X >= W || Y >= H) { if (pm[s + 3]) lost++; continue; }
      px.set(pm.subarray(s, s + 4), (Y * W + X) * 4);
    }
    if (lost) warnings.push(`"${el.attrs.name ?? ''}" has ${lost} pixels outside the canvas; they were cut off.`);
    return px;
  };

  let paper = null;
  const readStack = el => {
    const out = [];
    for (const c of el.children) {
      const name = c.attrs.name ?? '';
      if (c.name === 'stack') {
        const g = group(name, readStack(c), { ...settings(c), blend: blendOf(c), isolated: c.attrs.isolation !== 'auto',
          mask: maskOf(c), clip: own(c, 'clip') === 'true' });
        out.push(g);
      } else if (c.name === 'layer') {
        if (!c.attrs.src) throw new Error(`Layer "${name}" has no src.`);
        const type = own(c, 'type');
        if (type === 'paper') { paper = unhex(own(c, 'color')); continue; }
        if (type === 'adjustment') {
          out.push(adjustment(name, JSON.parse(own(c, 'adjust')), { ...settings(c), mask: maskOf(c) }));
          continue;
        }
        if (type !== undefined) {
          // A type from a later version: show its picture, keep everything, change nothing.
          const files = new Map();
          for (const v of Object.values(c.attrs)) if (byName.has(v) && v !== 'stack.xml') files.set(v, byName.get(v));
          // Its attributes, in their order: OpenRaster's, and ours under our usual prefix.
          // Other namespaces' attributes are dropped (their declarations are not kept).
          const attrs = [];
          for (const [k, v] of Object.entries(c.attrs)) {
            const [p, local] = k.includes(':') ? k.split(':') : [null, k];
            if (p === null) attrs.push([k, v]);
            else if (p !== 'xmlns' && c.scope[p] === PW) attrs.push([`pw:${local}`, v]);
          }
          warnings.push(`"${name}" is a ${type} layer, which this version cannot edit. It is shown, locked, and saved back unchanged.`);
          // Another app painted on its picture and kept our attributes: the picture no longer
          // shows the layer's own data. Keep both: the layer as it was, and, above it, hidden,
          // the other app's picture as a pixel layer, so neither the data nor the edit is lost.
          const crc = own(c, 'src-crc');
          if (crc !== undefined && crc32(file(c.attrs.src)).toString(16) !== crc) {
            warnings.push(`"${name}" was painted on in another app. Its ${type} data is kept unchanged; the other app's picture is in the hidden layer "${name} (edited elsewhere)" above it.`);
            out.push(layer(`${name} (edited elsewhere)`, W, H, { ...settings(c), visible: false, locked: false, extra: [], px: place(c.attrs.src, c), blend: blendOf(c) }));
          }
          out.push(layer(name, W, H, { ...settings(c), px: place(c.attrs.src, c), blend: blendOf(c), locked: true, foreign: { type, attrs, files } }));
          continue;
        }
        let pixels = own(c, 'pixels') ?? c.attrs.src, mask = maskOf(c), clip = own(c, 'clip') === 'true';
        const s = settings(c);
        const crc = own(c, 'src-crc');
        if (crc !== undefined && crc32(file(c.attrs.src)).toString(16) !== crc) {
          // Another app changed the picture but kept our attributes: our own copy of the
          // pixels is out of date. What the other app saved wins, as a plain layer.
          warnings.push(`"${name}" was changed in another app; its mask and clipping were applied to it there and are no longer separate.`);
          pixels = c.attrs.src; mask = null; clip = false; s.visible = c.attrs.visibility !== 'hidden';
        }
        out.push(layer(name, W, H, { ...s, px: place(pixels, c), blend: blendOf(c), mask, clip, alphaLock: own(c, 'alpha-lock') === 'true' }));
      }
      // Other elements (OpenRaster's <text>, other apps' own) are skipped.
    }
    return out.reverse();       // OpenRaster lists the top first; the engine, the bottom first.
  };
  const top = root.children.find(c => c.name === 'stack');
  if (!top) throw new Error('stack.xml has no layers.');
  const children = readStack(top);
  const doc = new Doc(W, H);
  doc.paper = paper;
  doc.root.children = children;
  return { doc, warnings };
}
