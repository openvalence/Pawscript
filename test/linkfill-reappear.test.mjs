// paw-7p1h: link-fill skips the first frame of every re-appearance of the loop footage.
import assert from 'node:assert/strict';
import test from 'node:test';
import { indexRepeats } from '../src/features/timeline/repeats.js';
import { autoLoops } from '../src/features/timeline/repeat-scenes.js';
import { fillTargets, deriveFill } from '../src/lib/link-fill.js';
import { frameTime } from '../src/lib/lane.js';

const FM = 1000 / 30, F = 20;
const truth = (p) => 50 + 40 * Math.sin((2 * Math.PI * p) / F);
const noise = (f) => Math.sin(f * 12.9898) * 2;
// copied from test/link-fill.test.mjs
function video(pic, grid = FM) {
  const n = Math.max(...pic) + 1, occ = Array.from({ length: n }, () => []);
  for (let f = 0; f < pic.length; f++) {
    const p = pic[f];
    if (p < 0) continue;
    const L = occ[p].at(-1);
    if (L && L.f1 === f - 1 && pic[f - 1] === p) L.f1 = f; else occ[p].push({ f0: f, f1: f, t_ms: frameTime(f, grid) });
  }
  for (let p = 0; p < n; p++) if (!occ[p].length) occ[p].push({ f0: 5000 + p, f1: 5000 + p, t_ms: frameTime(5000 + p, grid) });
  return indexRepeats({ frames: pic.length, buckets: occ }, grid);
}
const loopsOf = (ix, grid = FM) => autoLoops(ix, FM, grid).map((c, k) => ({ id: 'lp' + k, t0: c.t0, t1: c.t1, auto: { key: c.key, t0: c.t0, t1: c.t1, end: c.end, n: c.n } }));
function runOver(pic, a, b, grid = FM) {
  const t = [], v = [], hx = [], px = [];
  for (let f = a; f < b; f++) { t.push(frameTime(f, grid)); const y = pic[f] >= 0 ? truth(pic[f]) + noise(f) : 20; v.push(y); hx.push(y / 100); px.push(0.5); }
  const ch = (vals) => { const vv = Float32Array.from(vals); let lo = Infinity, hi = -Infinity; for (const y of vv) { lo = Math.min(lo, y); hi = Math.max(hi, y); } return { t: Float64Array.from(t), v: vv, min: lo, max: hi, scaled: Float32Array.from(vv, (y) => (y - lo) / (hi - lo || 1)) }; };
  const turns = { at: [], pos: [] };
  for (let f = a + 1; f < b - 1; f++) { const p = pic[f]; if (p === 5 || p === 15) { turns.at.push(frameTime(f, grid)); turns.pos.push(p === 5 ? 90 : 10); } }
  const pts = { at: Float64Array.from(turns.at), pos: Float64Array.from(turns.pos) };
  return { id: 'run1', n: 1, range: { start: frameTime(a, grid), end: frameTime(b, grid) }, scenes: [{ start_ms: frameTime(a, grid), end_ms: frameTime(b, grid), sign: 1 }], flips: [], channel: 'proj',
    channels: { proj: ch(v), sem_hips_x: ch(hx), sem_hips_y: ch(px) }, samples: { t: Float64Array.from(t), v: Float32Array.from(v) }, points0Primary: pts, points0: pts, points: pts, notes: [] };
}
const shotsOf = (cuts, grid = FM) => cuts.slice(0, -1).map((f, k) => ({ start_ms: frameTime(f, grid), end_ms: frameTime(cuts[k + 1], grid) }));

test('target shot: loop, 40 frames of other footage, loop again -> every loop frame gets a phase', () => {
  const pic = new Array(480).fill(-1);
  for (let f = 30; f < 130; f++) pic[f] = (f - 30) % F;          // shot 0: the source loop, 5 passes
  for (let f = 300; f < 340; f++) pic[f] = (f - 300) % F;        // shot 2: the loop, 2 passes
  for (let f = 380; f < 440; f++) pic[f] = (f - 380 + 3) % F;    // other footage 340-380 (2 cycles), then the loop again
  const ix = video(pic), loops = loopsOf(ix), shots = shotsOf([0, 150, 300, 480]), S = runOver(pic, 0, 150);
  const want = fillTargets({ shots, ix, loops, runs: [S] });
  assert.equal(want.length, 1, 'precondition: shot 2 is a fill target');
  const d = deriveFill(S, want[0], { shots, ix, loops });
  const missing = [];
  d.ts.forEach((t, x) => { const f = Math.round(t / FM); if (pic[f] >= 0 && !d.ys[x]) missing.push(f); });
  console.log('loop frames without a phase:', missing);
  assert.deepEqual(missing, [], `loop frames with no phase: ${missing}`);
});
