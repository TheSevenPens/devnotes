// A stand-in for the shell's side of the contract, for a page that has no shell yet (stage 0
// and stage 1), so the same benchmark runs on it. It gives the benchmark the three things it
// needs from a shell: the element pen events go to, a way to run a command, and somewhere to
// report the app's work per frame.
//
//   import { createBenchHost } from '<shell>/src/bench-host.js';
//   window.app = myBench;                                  // snapshot, setValue, run: see benchmark.md
//   window.shell = createBenchHost({ el: canvas, app: myBench });
//   myBench.attach(window.shell);                          // then call shell.frameWork(ms) each frame
//   document.documentElement.dataset.ready = '1';
export function createBenchHost({ el, app }) {
  const workLog = [];
  return {
    host: el,
    run: (id, args) => app.run(id, args),
    frameWork: ms => { workLog.push([performance.now(), ms]); if (workLog.length > 40000) workLog.splice(0, 20000); },
    workSince: t => workLog.filter(w => w[0] >= t),
  };
}
