// The benchmark's part inside the page: plays one workload of benchmark.json through the
// canvas host and records what happened, raw. bench.mjs (Node) loads this, asks for each
// workload, and works out the numbers. Nothing here judges: it only records.
//
// What it records: the time of every frame (requestAnimationFrame), the app's own work per
// frame (shell.frameWork, if the app reports it), the snapshot's revision around each stroke,
// focus and visibility changes, pointercancel, and the JS heap where the browser shows it.
import { loadRecording, strokesOf, placeIn, Replay } from './replay.js';

const nextFrame = () => new Promise(r => requestAnimationFrame(r));
const wait = ms => new Promise(r => setTimeout(r, ms));

export function createBench({ shell, app, spec, strokesBase }) {
  const frames = [], events = [], replay = new Replay({ pointerId: spec.replay.pointerId });
  let running = false;
  const loop = t => { if (!running) return; frames.push(t); requestAnimationFrame(loop); };
  for (const t of ['blur', 'focus']) addEventListener(t, () => events.push([performance.now(), t]), true);
  document.addEventListener('visibilitychange', () => events.push([performance.now(), 'visibility:' + document.visibilityState]));
  addEventListener('pointercancel', e => { if (e.pointerId === spec.replay.pointerId) events.push([performance.now(), 'pointercancel']); }, true);
  const revision = () => app.snapshot().revision;   // undefined when the app does not report it
  const heap = () => performance.memory?.usedJSHeapSize ?? null;

  async function frames_(n) { for (let i = 0; i < n; i++) await nextFrame(); }
  // After the lift: wait for the revision to move, then a little more, to catch a second step.
  async function committed(before) {
    const t0 = performance.now();
    while (performance.now() - t0 < spec.limits.commitWaitMs && revision() === before) await nextFrame();
    await frames_(6);
    return revision();
  }
  function rect() { return shell.host.getBoundingClientRect(); }
  function sizeMax() { const s = app.snapshot().settings?.find(d => d.path === 'brush.size'); return s?.max ?? null; }

  async function setView(zoom) {
    if (zoom === 'fit') shell.run('view.fit'); else app.setValue('view.zoom', zoom, 'end');
    await frames_(3);
  }
  async function setBrush(id, size) {
    if (id) app.setValue('brush.current', id, 'end');
    if (size === 'max') { const m = sizeMax(); if (m != null) app.setValue('brush.size', m, 'end'); }
    await frames_(2);
  }

  // One stroke, with its proof: the revision before, at the lift, and after.
  async function stroke(samples, place, opts = {}) {
    await replay.hover(samples[0], place, spec.replay.hoverBeforeMs);
    let atUp; const before = revision(), r = await replay.stroke(samples, place, { ...opts, beforeUp: () => { atUp = revision(); } });
    if (r.cancelled) atUp = revision();
    const after = r.cancelled ? (await frames_(6), revision()) : await committed(before);
    await wait(spec.replay.gapMs);
    return { downAt: r.downAt, upAt: r.upAt, sent: r.sent, cancelled: r.cancelled, revBefore: before, revAtUp: atUp, revAfter: after };
  }
  async function hoverPath(samples, place, ms) {
    const before = revision(), t0 = performance.now();
    while (performance.now() - t0 < ms) await replay.stroke(samples, place, { contact: false, stopAfterMs: ms - (performance.now() - t0) });
    return { start: t0, end: performance.now(), revBefore: before, revAfter: revision() };
  }

  /**
   * Run one workload. Returns raw segments: each with its time window, its strokes (with their
   * proof) and hovers; plus every frame time, the app's work entries, the focus events, the heap.
   * `fault`: 'focusLoss' loses focus half-way through the first timed stroke.
   */
  async function run(id, { fault = null } = {}) {
    const w = spec.workloads.find(x => x.id === id);
    if (!w) throw new Error('no workload ' + id);
    const recFile = spec.recordings[w.recording].file, rec = await loadRecording(strokesBase + recFile);
    const strokes = strokesOf(rec, w.strokes), fastRec = await loadRecording(strokesBase + spec.recordings.fast.file), fast = strokesOf(fastRec, [0]);
    frames.length = 0; events.length = 0; running = true; requestAnimationFrame(loop);
    const t0 = performance.now(), heapBefore = heap(), segments = [];
    let faultLeft = fault;
    const opts = () => { const o = faultLeft === 'focusLoss' ? { cancelAt: 0.5 } : {}; faultLeft = null; return o; };
    try {
      await setView(w.zoom); await setBrush(null, w.size);
      // One untimed stroke first: memory touched for the first time is slow once (Performance, PF2).
      { const s0 = performance.now(), st = await stroke(fast[0], placeIn(rect(), fast)); segments.push({ label: 'warm-up', warmUp: true, t0: s0, t1: performance.now(), strokes: [st], hovers: [] }); }
      const brushes = app.snapshot().brushes ?? [];
      if (w.brush === 'each') {
        for (const b of brushes) {
          await setBrush(b.id, w.size);
          const s0 = performance.now(), place = placeIn(rect(), strokes), sts = [];
          for (let k = 0; k < (w.repeat ?? 1); k++) for (const s of strokes) sts.push(await stroke(s, place, opts()));
          segments.push({ label: `${b.name} ${w.size === 'max' ? 'at its largest' : ''}`.trim(), brush: b.id, size: app.snapshot().settings?.find(d => d.path === 'brush.size')?.value ?? null, t0: s0, t1: performance.now(), strokes: sts, hovers: [] });
        }
      } else if (w.brush === 'switch') {
        // With one brush only, the switch is to the same brush: the app still handles it.
        const cur = app.snapshot().currentBrushId, other = brushes.find(b => b.id !== cur && !b.erases) ?? brushes.find(b => b.id !== cur) ?? brushes.find(b => b.id === cur) ?? { id: cur, name: String(cur) };
        const place = placeIn(rect(), strokes);
        app.setValue('brush.current', other.id, 'end');   // the switch: no frames waited on purpose
        const s0 = performance.now(), st = await stroke(strokes[0], place, opts());
        segments.push({ label: `first stroke after switching to ${other.name}`, brush: other.id, firstIntervals: w.firstIntervals, t0: s0, t1: performance.now(), strokes: [st], hovers: [] });
        app.setValue('brush.current', cur, 'end');
        const s1 = performance.now(), st2 = await stroke(strokes[0], place, opts());
        segments.push({ label: 'and after switching back', brush: cur, firstIntervals: w.firstIntervals, t0: s1, t1: performance.now(), strokes: [st2], hovers: [] });
      } else if (w.sustained) {
        const { drawSeconds, hoverSeconds, cycles } = w.sustained, place = placeIn(rect(), strokes), s0 = performance.now(), sts = [], hovers = [];
        for (let c = 0; c < cycles; c++) {
          const d0 = performance.now();
          while (performance.now() - d0 < drawSeconds * 1000 - 200) sts.push(await stroke(strokes[0], place, { ...opts(), stopAfterMs: drawSeconds * 1000 - (performance.now() - d0) }));
          hovers.push(await hoverPath(strokes[0], place, hoverSeconds * 1000));
        }
        segments.push({ label: `${cycles} × (${drawSeconds} s drawing, ${hoverSeconds} s hovering)`, t0: s0, t1: performance.now(), strokes: sts, hovers });
      } else {
        const place = placeIn(rect(), strokes), s0 = performance.now(), sts = [];
        for (let k = 0; k < (w.repeat ?? 1); k++) for (const s of strokes) sts.push(await stroke(s, place, opts()));
        segments.push({ label: w.label, t0: s0, t1: performance.now(), strokes: sts, hovers: [] });
      }
    } finally { running = false; }
    const work = shell.workSince?.(t0) ?? null;
    return { id, frames: [...frames], work, events: [...events], segments, heapBefore, heapAfter: heap(), revisionReported: revision() !== undefined };
  }

  /** The display's frame period, read from idle frames (median), not assumed. */
  async function refresh(n = 90) {
    const t = []; for (let i = 0; i < n; i++) t.push(await nextFrame());
    const d = t.slice(1).map((v, i) => v - t[i]).sort((a, b) => a - b);
    return d[Math.floor(d.length / 2)];
  }
  return { run, refresh };
}
