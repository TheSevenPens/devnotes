// Symmetry: every dab is repeated, mirrored across a line or turned around a centre.
// Each copy is a transformed dab, so tilt direction and twist are transformed too: a
// mirrored pencil leans the mirrored way. A mirrored copy is also *flipped*: a tip that
// is not symmetric (heavier on one side) must be drawn mirrored, which no rotation does. Symmetry lives in the document: the axes are
// document positions, and they turn and flip with the view like everything else.
//
// A dab: { x, y, azimuth (radians, in the document), twist (degrees), ...anything else }.

// mode: 'none', 'vertical' (mirror left-right across x = cx), 'horizontal' (top-bottom
// across y = cy), 'both', or 'radial' with `count` copies around (cx, cy).
export function copies(dab, { mode = 'none', cx = 0, cy = 0, count = 2 } = {}) {
  const out = [dab];
  const mirrorX = d => ({ ...d, x: 2 * cx - d.x, azimuth: Math.PI - d.azimuth, twist: (360 - (d.twist ?? 0)) % 360, flip: !d.flip });
  const mirrorY = d => ({ ...d, y: 2 * cy - d.y, azimuth: -d.azimuth, twist: (360 - (d.twist ?? 0)) % 360, flip: !d.flip });
  if (mode === 'vertical' || mode === 'both') out.push(mirrorX(dab));
  if (mode === 'horizontal' || mode === 'both') out.push(mirrorY(dab));
  if (mode === 'both') out.push(mirrorY(mirrorX(dab)));
  if (mode === 'radial') {
    for (let k = 1; k < count; k++) {
      const a = (2 * Math.PI * k) / count, c = Math.cos(a), s = Math.sin(a), dx = dab.x - cx, dy = dab.y - cy;
      out.push({ ...dab, x: cx + dx * c - dy * s, y: cy + dx * s + dy * c, azimuth: dab.azimuth + a, twist: ((dab.twist ?? 0) + (a * 180) / Math.PI) % 360 });
    }
  }
  return out;
}
