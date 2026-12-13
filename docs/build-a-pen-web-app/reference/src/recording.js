// Layer 4: recorded strokes.
//
// CSV, one row per sample, '#' lines are metadata and comments.
//   x,y,pressure,timeUs[,tiltX,tiltY,twist,buttons,phase,pointerType]
// x, y      document pixels, full precision, never rounded
// pressure  raw; divide by the MaxPressure metadata (default 1)
// timeUs    microseconds from the first sample, with any fraction kept
// phase     d = down, m = move, u = up, h = hover. Absent: first row down, last row up.
// pointerType  pen, mouse or touch (optional)
//
// WinPenKit's recordings (desktopX,desktopY,pressure,timeUs with a MaxPressure line)
// load as they are; their positions are moved so the stroke starts near the origin.

export function parseStrokeCsv(text, { fitTo = null, margin = 40 } = {}) {
  const meta = {};
  const rows = [];
  let header = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('#')) {
      const m = /^#\s*([A-Za-z]+):\s*(.*)$/.exec(line);
      if (m) meta[m[1]] = m[2];
      continue;
    }
    if (!header) { header = line.split(',').map(s => s.trim()); continue; }
    const cells = line.split(',');
    const row = {};
    header.forEach((h, i) => { row[h] = cells[i]; });
    rows.push(row);
  }
  if (!header) throw new Error('No header row');
  const xKey = header.includes('x') ? 'x' : 'desktopX';
  const yKey = header.includes('y') ? 'y' : 'desktopY';
  const maxP = Number(meta.MaxPressure ?? 1);
  let samples = rows.map((r, i) => ({
    x: Number(r[xKey]), y: Number(r[yKey]),
    pressure: Number(r.pressure) / maxP,
    t: Number(r.timeUs),
    tiltX: Number(r.tiltX ?? 0), tiltY: Number(r.tiltY ?? 0), twist: Number(r.twist ?? 0),
    buttons: Number(r.buttons ?? 1),
    phase: r.phase ?? (i === 0 ? 'd' : i === rows.length - 1 ? 'u' : 'm'),
    ...(r.pointerType ? { pointerType: r.pointerType } : {}),
  }));
  // Desktop-pixel recordings always move to the origin. Document-pixel recordings stay
  // where they were drawn unless they would fall outside fitTo.
  if (xKey === 'desktopX' || (fitTo && !inside(samples, fitTo))) samples = fit(samples, fitTo, margin);
  return { meta, samples };
}

function inside(samples, { width, height }) {
  return samples.every(s => s.x >= 0 && s.y >= 0 && s.x < width && s.y < height);
}

// Move (and, only if fitTo is given and the stroke is too big, scale) a stroke into view.
function fit(samples, fitTo, margin) {
  const xs = samples.map(s => s.x), ys = samples.map(s => s.y);
  const minX = Math.min(...xs), minY = Math.min(...ys);
  const w = Math.max(...xs) - minX, h = Math.max(...ys) - minY;
  let k = 1;
  if (fitTo) k = Math.min(1, (fitTo.width - 2 * margin) / w, (fitTo.height - 2 * margin) / h);
  return samples.map(s => ({ ...s, x: margin + (s.x - minX) * k, y: margin + (s.y - minY) * k }));
}

export function toStrokeCsv(samples, comments = []) {
  const lines = comments.map(c => `# ${c}`);
  lines.push('# MaxPressure: 1', 'x,y,pressure,timeUs,tiltX,tiltY,twist,buttons,phase,pointerType');
  // Every number is written with JavaScript's default conversion, which round-trips exactly.
  // timeUs keeps its fraction: event timestamps are fractional milliseconds.
  for (const s of samples)
    lines.push([s.x, s.y, s.pressure, s.t, s.tiltX ?? 0, s.tiltY ?? 0, s.twist ?? 0, s.buttons ?? 1, s.phase,
                s.pointerType ?? ''].join(','));
  return lines.join('\n') + '\n';
}

// Synthetic strokes for tests. Each one isolates one property.
export const synthetic = {
  // A straight line at a given angle, constant pressure, even spacing.
  line(x0, y0, angleDeg, length, { step = 1.5, pressure = 0.5, dtUs = 5000 } = {}) {
    const a = angleDeg * Math.PI / 180, n = Math.max(1, Math.round(length / step));
    return Array.from({ length: n + 1 }, (_, i) => ({
      x: x0 + Math.cos(a) * length * i / n, y: y0 + Math.sin(a) * length * i / n,
      pressure, t: i * dtUs, tiltX: 0, tiltY: 0, twist: 0, buttons: 1,
      phase: i === 0 ? 'd' : i === n ? 'u' : 'm',
    }));
  },
  // Pressure ramps 0 -> 1 -> 0 along a horizontal line.
  pressureRamp(x0, y0, length, { step = 1.5 } = {}) {
    return synthetic.line(x0, y0, 0, length, { step }).map((s, i, all) => ({
      ...s, pressure: 1 - Math.abs(2 * i / (all.length - 1) - 1),
    }));
  },
  // The second sample arrives late: a long gap after pen-down, then the normal rate.
  slowSecondPoint(x0, y0, { firstGapUs = 30000, dtUs = 5000, speedPxPerMs = 0.6 } = {}) {
    const out = [];
    let t = 0, x = x0;
    for (let i = 0; i < 120; i++) {
      out.push({ x, y: y0, pressure: Math.min(0.6, 0.1 + i * 0.02), t, tiltX: 0, tiltY: 0, twist: 0,
                 buttons: 1, phase: i === 0 ? 'd' : i === 119 ? 'u' : 'm' });
      const dt = i === 0 ? firstGapUs : dtUs;
      t += dt; x += speedPxPerMs * dt / 1000;
    }
    return out;
  },
  // Light pressure near the activation threshold, with jitter between samples.
  lowPressureNoise(x0, y0, { length = 300, mean = 0.03, jitter = 0.025, seed = 7 } = {}) {
    let r = seed;
    const rand = () => ((r = (r * 1103515245 + 12345) % 2147483648) / 2147483648);
    return synthetic.line(x0, y0, 0, length).map(s => ({
      ...s, pressure: Math.max(0, mean + (rand() * 2 - 1) * jitter),
    }));
  },
};
