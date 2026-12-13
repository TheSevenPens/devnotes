// Adjustment layers: a change applied to the picture below, with no pixels of their own.
//
//   { kind: 'invert' }
//   { kind: 'hsl', hue, saturation, lightness }     hue in degrees; the others -1..1
//   { kind: 'levels', inBlack, inWhite, gamma, outBlack, outWhite }   0..1, gamma > 0
//
// Each works on the colour as it looks (not premultiplied), keeps alpha, and is mixed
// with the unchanged colour by its strength (opacity times mask): strength 0 changes
// nothing, which is why hiding an adjustment gives back exactly the picture below.

export function adjustColor(adj, [r, g, b]) {
  if (adj.kind === 'invert') return [1 - r, 1 - g, 1 - b];
  if (adj.kind === 'levels') {
    const f = v => {
      const t = Math.min(1, Math.max(0, (v - adj.inBlack) / (adj.inWhite - adj.inBlack)));
      return adj.outBlack + t ** (1 / adj.gamma) * (adj.outWhite - adj.outBlack);
    };
    return [f(r), f(g), f(b)];
  }
  if (adj.kind === 'hsl') {
    let [h, s, l] = rgbToHsl(r, g, b);
    h = (((h + (adj.hue ?? 0)) % 360) + 360) % 360;
    s = Math.min(1, Math.max(0, s * (1 + (adj.saturation ?? 0))));
    const L = adj.lightness ?? 0;
    l = L >= 0 ? l + (1 - l) * L : l * (1 + L);
    return hslToRgb(h, s, l);
  }
  throw new Error(`unknown adjustment ${adj.kind}`);
}

// Change the premultiplied pixel at pic[q..q+3] in place, with strength k (0..1).
export function applyAdjustment(adj, pic, q, k) {
  const a = pic[q + 3];
  if (!(a > 0)) return;
  const c = [pic[q] / a, pic[q + 1] / a, pic[q + 2] / a];
  const d = adjustColor(adj, c);
  for (let ch = 0; ch < 3; ch++) pic[q + ch] = (c[ch] + (d[ch] - c[ch]) * k) * a;
}

export function rgbToHsl(r, g, b) {
  const x = Math.max(r, g, b), n = Math.min(r, g, b), l = (x + n) / 2, d = x - n;
  if (d === 0) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  let h = x === r ? ((g - b) / d) % 6 : x === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, s, l];
}

export function hslToRgb(h, s, l) {
  const c = (1 - Math.abs(2 * l - 1)) * s, hp = h / 60, x = c * (1 - Math.abs((hp % 2) - 1)), m = l - c / 2;
  const [r, g, b] = hp < 1 ? [c, x, 0] : hp < 2 ? [x, c, 0] : hp < 3 ? [0, c, x] : hp < 4 ? [0, x, c] : hp < 5 ? [x, 0, c] : [c, 0, x];
  return [r + m, g + m, b + m];
}
