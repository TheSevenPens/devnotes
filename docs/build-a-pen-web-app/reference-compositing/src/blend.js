// Blend modes: how a layer's colour combines with the colour below it.
//
// Every formula here is from the W3C "Compositing and Blending Level 1" specification,
// except Add, which it does not define (it is the "linear dodge" of painting apps).
// Colours are 0..1 and NOT premultiplied: a blend mode works on colours as they look,
// whatever their transparency. Transparency is handled afterwards (composite.js).
//
//   cb  the backdrop's colour (what is below)
//   cs  the source's colour (the layer being added)

// ---- separable modes: each channel on its own ---------------------------------------------
const multiply = (cb, cs) => cb * cs;
const screen = (cb, cs) => cb + cs - cb * cs;
const hardLight = (cb, cs) => cs <= 0.5 ? multiply(cb, 2 * cs) : screen(cb, 2 * cs - 1);
const softD = cb => cb <= 0.25 ? ((16 * cb - 12) * cb + 4) * cb : Math.sqrt(cb);

export const SEPARABLE = {
  normal: (cb, cs) => cs,
  multiply,
  darken: (cb, cs) => Math.min(cb, cs),
  'color-burn': (cb, cs) => cb >= 1 ? 1 : cs <= 0 ? 0 : 1 - Math.min(1, (1 - cb) / cs),
  screen,
  lighten: (cb, cs) => Math.max(cb, cs),
  'color-dodge': (cb, cs) => cb <= 0 ? 0 : cs >= 1 ? 1 : Math.min(1, cb / (1 - cs)),
  add: (cb, cs) => Math.min(1, cb + cs),
  overlay: (cb, cs) => hardLight(cs, cb),          // hard light with the two swapped
  'soft-light': (cb, cs) => cs <= 0.5 ? cb - (1 - 2 * cs) * cb * (1 - cb) : cb + (2 * cs - 1) * (softD(cb) - cb),
  'hard-light': hardLight,
  difference: (cb, cs) => Math.abs(cb - cs),
  exclusion: (cb, cs) => cb + cs - 2 * cb * cs,
};

// ---- non-separable modes: the three channels together -------------------------------------
// "Luminosity" here is the W3C's simple weighted sum, not a perceptual measure.
export const lum = ([r, g, b]) => 0.3 * r + 0.59 * g + 0.11 * b;
function clipColor(c) {
  const l = lum(c), n = Math.min(...c), x = Math.max(...c);
  let out = c;
  if (n < 0) out = out.map(v => l + ((v - l) * l) / (l - n));
  if (x > 1) out = out.map(v => l + ((v - l) * (1 - l)) / (x - l));
  return out;
}
export function setLum(c, l) { const d = l - lum(c); return clipColor(c.map(v => v + d)); }
export const sat = c => Math.max(...c) - Math.min(...c);
// Give colour c the saturation s, keeping its hue: the largest channel becomes s, the
// smallest 0, the middle one in proportion.
export function setSat(c, s) {
  const idx = [0, 1, 2].sort((a, b) => c[a] - c[b]);
  const [lo, mid, hi] = idx, out = [0, 0, 0];
  if (c[hi] > c[lo]) { out[mid] = ((c[mid] - c[lo]) * s) / (c[hi] - c[lo]); out[hi] = s; }
  out[lo] = 0;
  return out;
}

export const NON_SEPARABLE = {
  hue: (cb, cs) => setLum(setSat(cs, sat(cb)), lum(cb)),
  saturation: (cb, cs) => setLum(setSat(cb, sat(cs)), lum(cb)),
  color: (cb, cs) => setLum(cs, lum(cb)),
  luminosity: (cb, cs) => setLum(cb, lum(cs)),
};

// The order a blend menu shows them in, grouped by what artists use them for.
export const MODE_GROUPS = [
  ['normal'],
  ['multiply', 'darken', 'color-burn'],
  ['screen', 'lighten', 'color-dodge', 'add'],
  ['overlay', 'soft-light', 'hard-light'],
  ['difference', 'exclusion'],
  ['hue', 'saturation', 'color', 'luminosity'],
];
export const MODES = MODE_GROUPS.flat();

// B(cb, cs) for three channels. Returns a new [r, g, b].
export function blendColor(mode, cb, cs) {
  const f = SEPARABLE[mode];
  if (f) return [f(cb[0], cs[0]), f(cb[1], cs[1]), f(cb[2], cs[2])];
  const g = NON_SEPARABLE[mode];
  if (g) return g(cb, cs);
  throw new Error(`unknown blend mode ${mode}`);
}

// ---- sRGB and linear light ------------------------------------------------------------------
// Stored colour values are sRGB: gamma-encoded, so equal steps look roughly equal to the
// eye. Light adds up in linear values. These convert one channel, 0..1.
export const toLinear = v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
export const toSrgb = v => v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;
