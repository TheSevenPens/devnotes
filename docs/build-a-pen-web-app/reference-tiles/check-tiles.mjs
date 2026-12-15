// Checks the counting in src/tiles.js on cases worked out by hand.
//   node check-tiles.mjs
import { analyse, dabsOf, drawsPerFrame } from './src/tiles.js';
let failed = 0;
const ok = (cond, what) => { console.log(`${cond ? 'pass' : 'FAIL'}  ${what}`); if (!cond) failed++; };

// One dab of 20 px, centred on the corner where four 64 px tiles meet: it touches all four,
// and the pixels it changes are close to the disc's area, pi x 10 x 10 = 314.
const one = analyse([{ x: 128, y: 128, t: 0 }], 20, [64, 256]);
ok(one.bySize[64].tilesMean === 4, `a dab on a corner of 64 px tiles touches 4 (got ${one.bySize[64].tilesMean})`);
ok(one.bySize[256].tilesMean === 1, `the same dab inside one 256 px tile touches 1 (got ${one.bySize[256].tilesMean})`);
ok(Math.abs(one.changedTotal - 314) < 12, `it changes about 314 pixels (got ${one.changedTotal})`);
ok(Math.abs(one.bySize[64].waste - 4 * 64 * 64 / one.changedTotal) < 1e-9, 'waste is the tiles\' pixels over the changed pixels');
ok(one.bySize[64].undoMB === 4 * 64 * 64 * 4 / 1048576, 'undo keeps the four tiles, 4 bytes a pixel');

// Spacing: a 100 px line with a 10 px brush gets a dab every 1 px, 101 in all.
const line = dabsOf([{ x: 0, y: 0, t: 0 }, { x: 100, y: 0, t: 10 }], 10);
ok(line.length === 101, `a 100 px line with a 10 px brush has 101 dabs (got ${line.length})`);

// Frames: dabs a frame apart count as two frames.
const two = analyse([{ x: 500, y: 500, t: 0 }, { x: 501, y: 500, t: 20 }], 10, [64]);
ok(two.frames === 2, `two samples 20 ms apart are two frames (got ${two.frames})`);

// Draws per frame: a 2000 x 1400 view of 256 px tiles shows 9 x 7.
ok(drawsPerFrame(256) === 63, `2000 x 1400 at 256 px draws 63 tiles (got ${drawsPerFrame(256)})`);

process.exit(failed ? 1 : 0);
