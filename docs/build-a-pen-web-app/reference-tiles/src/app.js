// The tile-size page: the counts (the same on every machine), then this machine's timings,
// then what a frame of copies would cost at each size. Copy the Markdown to devnotes #117.
import { analyse, strokeOf, STROKES, BRUSHES, SIZES, frameCost, drawsPerFrame } from './tiles.js';
import { measure } from './timing.js';

const $ = id => document.getElementById(id);
const q = new URLSearchParams(location.search);
const log = t => { $('log').textContent += t + '\n'; console.log(t); };
const f1 = v => v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2);

export async function run() {
  const csv = await (await fetch('../reference/strokes/wmpointer-hardware-stroke.csv')).text();
  const md = [];
  md.push(`## Tile sizes on ${navigator.userAgent.match(/(Chrome|Firefox|Safari)\/[\d.]+/)?.[0] ?? 'this browser'}, ${new Date().toISOString().slice(0, 10)}`, '');
  md.push(`Display scale ${devicePixelRatio}. Sizes ${SIZES.join(', ')}. Brushes ${BRUSHES.join(', ')} px.`, '');

  // 1. The counts.
  const results = {};
  md.push('### What each size touches (the same on every machine)', '', '| Stroke | Brush | ' + SIZES.map(T => `${T}: tiles/frame · copied÷changed · undo MB`).join(' | ') + ' |', '|' + ' --- |'.repeat(SIZES.length + 2));
  for (const s of Object.keys(STROKES)) for (const b of BRUSHES) {
    const a = analyse(strokeOf(s, csv), b); results[`${s}/${b}`] = a;
    md.push(`| ${STROKES[s]} | ${b} | ` + SIZES.map(T => { const r = a.bySize[T]; return `${f1(r.tilesMean)} · ${f1(r.waste)}× · ${f1(r.undoMB)}`; }).join(' | ') + ' |');
  }
  log('counted');

  // 2. This machine.
  const m = await measure({ quick: q.has('quick'), power: q.get('power'), log });
  md.push('', '### What one tile costs here (ms)', '', '| Way | ' + SIZES.join(' | ') + ' | per call | per million pixels |', '|' + ' --- |'.repeat(SIZES.length + 3));
  for (const way of ['cpu', 'canvas', 'webgpu', 'draw']) {
    if (!Object.keys(m.raw[way]).length) { md.push(`| ${way} | ` + SIZES.map(() => '–').join(' | ') + ' | not available | |'); continue; }
    md.push(`| ${way} | ` + SIZES.map(T => m.raw[way][T].toFixed(4)).join(' | ') + ` | ${m.models[way].fit.perCall.toFixed(4)} | ${m.models[way].fit.perMpx.toFixed(3)} |`);
  }
  if (m.raw.adapter) md.push('', `WebGPU adapter: ${m.raw.adapter}.`);

  // 3. A frame's copies, priced.
  md.push('', '### A frame of copies at each size (ms), and the cheapest', '');
  const best = {};
  for (const way of ['cpu', 'canvas', 'webgpu']) {
    if (!Object.keys(m.raw[way]).length) continue;
    md.push(`**${way}**`, '', '| Stroke | Brush | ' + SIZES.join(' | ') + ' | cheapest |', '|' + ' --- |'.repeat(SIZES.length + 3));
    for (const [k, a] of Object.entries(results)) {
      const c = frameCost(a, m.raw[way]), cheapest = +Object.entries(c).sort((x, y) => x[1] - y[1])[0][0];
      (best[way] ??= []).push(cheapest);
      const [s, b] = k.split('/');
      md.push(`| ${STROKES[s]} | ${b} | ` + SIZES.map(T => (T === cheapest ? '**' : '') + c[T].toFixed(3) + (T === cheapest ? '**' : '')).join(' | ') + ` | ${cheapest} |`);
    }
    md.push('');
  }
  // 4. A whole frame on a tiled display at 100%: draw every visible tile, upload the changed ones.
  if (Object.keys(m.raw.draw).length && Object.keys(m.raw.canvas).length) {
    md.push('### A whole frame of a tiled display at 100% (ms): every visible tile drawn, the changed ones uploaded', '',
      `Draws per frame for a 2000 × 1400 device-pixel view: ${SIZES.map(T => `${T}: ${drawsPerFrame(T)}`).join(', ')}.`, '',
      '| Stroke | Brush | ' + SIZES.join(' | ') + ' | cheapest |', '|' + ' --- |'.repeat(SIZES.length + 3));
    for (const [k, a] of Object.entries(results)) {
      const up = frameCost(a, m.raw.canvas), c = Object.fromEntries(SIZES.map(T => [T, up[T] + drawsPerFrame(T) * m.raw.draw[T]]));
      const cheapest = +Object.entries(c).sort((x, y) => x[1] - y[1])[0][0];
      (best.display ??= []).push(cheapest);
      const [s, b] = k.split('/');
      md.push(`| ${STROKES[s]} | ${b} | ` + SIZES.map(T => (T === cheapest ? '**' : '') + c[T].toFixed(3) + (T === cheapest ? '**' : '')).join(' | ') + ` | ${cheapest} |`);
    }
    md.push('');
  }
  const text = md.join('\n');
  $('out').textContent = text;
  window.__report = { text, results, timing: m, best };
}
