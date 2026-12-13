// Colour maths for a picker. Colours are sRGB, as the browser's canvas uses.
//
//   rgb   { r, g, b }   each 0..255, whole numbers: what is painted and stored
//   hsv   { h, s, v }   h 0..360 degrees, s and v 0..1: what the picker shows
//   oklch { l, c, h }   perceptual lightness 0..1, chroma, hue degrees: for explaining
//                       why equal HSV "value" is not equal brightness to the eye
//
// The picker keeps its own HSV, not only the RGB. Converting RGB back to HSV loses the
// hue when saturation or value is 0 (grey has no hue), so a picker that re-derives HSV
// from RGB forgets the hue the artist chose as soon as they drag to grey.

export function hsvToRgb({ h, s, v }) {
  h = ((h % 360) + 360) % 360;
  const c = v * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - c;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return { r: Math.round((r + m) * 255), g: Math.round((g + m) * 255), b: Math.round((b + m) * 255) };
}

// hue is undefined for greys; `keepHue` is what to report then.
export function rgbToHsv({ r, g, b }, keepHue = 0) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = keepHue;
  if (d > 0) {
    if (max === r) h = 60 * (((g - b) / d) % 6);
    else if (max === g) h = 60 * ((b - r) / d + 2);
    else h = 60 * ((r - g) / d + 4);
    h = (h + 360) % 360;
  }
  return { h, s: max === 0 ? 0 : d / max, v: max };
}

export function rgbToHex({ r, g, b }) {
  return '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('');
}

// Accepts #rgb or #rrggbb, with or without '#'. Returns null for anything else, so a
// half-typed value never changes the colour.
export function hexToRgb(text) {
  const t = String(text).trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(t)) return { r: parseInt(t[0] + t[0], 16), g: parseInt(t[1] + t[1], 16), b: parseInt(t[2] + t[2], 16) };
  if (/^[0-9a-f]{6}$/i.test(t)) return { r: parseInt(t.slice(0, 2), 16), g: parseInt(t.slice(2, 4), 16), b: parseInt(t.slice(4, 6), 16) };
  return null;
}

// sRGB to OKLCH (Björn Ottosson's Oklab, 2020), for perceptual lightness.
export function rgbToOklch({ r, g, b }) {
  const lin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const R = lin(r), G = lin(g), B = lin(b);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  const L = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s;
  const a = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;
  return { l: L, c: Math.hypot(a, bb), h: (Math.atan2(bb, a) * 180 / Math.PI + 360) % 360 };
}

// Recent colours: the newest first, no duplicates, at most `limit`.
export function pushRecent(list, rgb, limit = 8) {
  const hex = rgbToHex(rgb);
  return [hex, ...list.filter(h => h !== hex)].slice(0, limit);
}
