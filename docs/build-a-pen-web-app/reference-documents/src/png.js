// PNG for layer data: 8-bit RGBA, straight (not premultiplied) alpha, as PNG requires.
//
// Why encode PNG ourselves instead of with canvas.toBlob(): a 2D canvas keeps its pixels
// premultiplied inside the browser, so putting straight pixels in and reading a PNG out
// rounds every partly transparent colour on the way, and the round trip is not exact.
// The encoder is short: rows with a filter byte, compressed with deflate, in chunks.
// In a browser, CompressionStream('deflate') and DecompressionStream('deflate') replace
// zlib here (PNG uses the zlib wrapper, not raw deflate).
import { deflateSync, inflateSync } from 'zlib';
import { crc32 } from './zip.js';

const SIG = [137, 80, 78, 71, 13, 10, 26, 10];

function chunk(type, data) {
  const out = new Uint8Array(12 + data.length), dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

// data: 8-bit samples, w × h, with 4 channels (straight RGBA) or 1 (grey, for masks).
// Filter "Sub" on every row: simple, and much smaller than no filter for painted images.
export function encodePng(data, w, h, channels = 4) {
  const stride = w * channels, raw = new Uint8Array((stride + 1) * h);
  for (let y = 0; y < h; y++) {
    const o = y * (stride + 1), r = y * stride;
    raw[o] = 1;
    for (let i = 0; i < stride; i++) raw[o + 1 + i] = (data[r + i] - (i >= channels ? data[r + i - channels] : 0)) & 255;
  }
  const ihdr = new Uint8Array(13), dv = new DataView(ihdr.buffer);
  dv.setUint32(0, w); dv.setUint32(4, h); ihdr.set([8, channels === 4 ? 6 : 0, 0, 0, 0], 8);   // 8 bits, RGBA or grey
  const parts = [new Uint8Array(SIG), chunk('IHDR', ihdr), chunk('IDAT', new Uint8Array(deflateSync(raw, { level: 6 }))), chunk('IEND', new Uint8Array(0))];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

// Decodes 8-bit PNGs that are grey, grey + alpha, RGB or RGBA, with all five filters, to
// straight RGBA (grey: { grey } as well, for masks). Palette, 16-bit and interlaced PNGs
// are refused with a message; another app's ORA could hold them, and in a browser
// createImageBitmap() can decode them (with the premultiplication caveat above).
const CHANNELS = { 0: 1, 2: 3, 4: 2, 6: 4 };
export function decodePng(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let i = 0; i < 8; i++) if (bytes[i] !== SIG[i]) throw new Error('not a PNG');
  let p = 8, w = 0, h = 0, ct = 6; const idat = [];
  while (p < bytes.length) {
    const len = dv.getUint32(p), type = String.fromCharCode(...bytes.subarray(p + 4, p + 8)), data = bytes.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') {
      w = dv.getUint32(p + 8); h = dv.getUint32(p + 12); ct = data[9];
      if (data[8] !== 8 || !(ct in CHANNELS) || data[12] !== 0) throw new Error(`unsupported PNG (bit depth ${data[8]}, colour type ${data[9]}, interlace ${data[12]})`);
    }
    if (type === 'IDAT') idat.push(data);
    p += 12 + len;
  }
  const z = new Uint8Array(idat.reduce((n, d) => n + d.length, 0)); let o = 0; for (const d of idat) { z.set(d, o); o += d.length; }
  const n = CHANNELS[ct], stride = w * n;
  const raw = new Uint8Array(inflateSync(z)), out = new Uint8Array(w * h * n);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], src = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)), row = y * stride;
    for (let i = 0; i < stride; i++) {
      const a = i >= n ? out[row + i - n] : 0, b = y ? out[row - stride + i] : 0, c = i >= n && y ? out[row - stride + i - n] : 0;
      let v = src[i];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      out[row + i] = v & 255;
    }
  }
  if (n === 4) return { w, h, rgba: out };
  const rgba = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const s = out.subarray(i * n, i * n + n);
    rgba[i * 4] = s[0]; rgba[i * 4 + 1] = n === 3 ? s[1] : s[0]; rgba[i * 4 + 2] = n === 3 ? s[2] : s[0];
    rgba[i * 4 + 3] = n === 2 ? s[1] : 255;
  }
  return { w, h, rgba, grey: n === 1 ? out : null };
}

// Premultiplied 8-bit (how layers are kept) to straight 8-bit (how PNG stores them), and
// back. The round trip is exact for every pair of values: the straight value is rounded
// by at most half a step, and multiplying back by alpha / 255 shrinks that error below
// half a step again, so rounding returns the original.
export function toStraight(pm) {
  const out = new Uint8Array(pm.length);
  for (let i = 0; i < pm.length; i += 4) {
    const a = pm[i + 3]; out[i + 3] = a;
    if (a) for (let c = 0; c < 3; c++) out[i + c] = Math.min(255, Math.round((pm[i + c] * 255) / a));
  }
  return out;
}
export function toPremultiplied(st) {
  const out = new Uint8ClampedArray(st.length);
  for (let i = 0; i < st.length; i += 4) {
    const a = st[i + 3]; out[i + 3] = a;
    for (let c = 0; c < 3; c++) out[i + c] = Math.round((st[i + c] * a) / 255);
  }
  return out;
}
