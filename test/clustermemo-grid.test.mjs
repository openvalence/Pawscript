// paw-7p1h: applyFx's cluster memo ignores ctx.grid.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyFx } from '../src/lib/fx.js';
import { finalScript } from '../src/lib/finish.js';

const strokes = (t0, t1, half = 400, lo = 20, hi = 80) => { const s = []; let k = 0; for (let t = t0; t < t1; t += half) s.push({ at: t, pos: k++ % 2 ? hi : lo }); return s; };
const throb = { id: 'th', kind: 'throbbing', t0: 5003, t1: 9000, params: { period: 667 } };
const dips = (s) => s.filter((p) => p.at >= 5000 && p.at < 6500).map((p) => `${p.at}:${p.pos}`).join(' ');

test('applyFx: same base, grid arrives later -> the dips land on frames as on a fresh base', () => {
  const base = strokes(0, 15000), fresh = strokes(0, 15000), grid = 1000 / 24;
  const noGrid = applyFx(base, [throb], {});
  const withGrid = applyFx(base, [throb], { grid });
  const freshGrid = applyFx(fresh, [throb], { grid });
  console.log('no grid      :', dips(noGrid));
  console.log('grid, memo   :', dips(withGrid));
  console.log('grid, fresh  :', dips(freshGrid));
  assert.equal(dips(withGrid), dips(freshGrid), 'stale: the grid-less result came back from the memo');
});

test('finalScript: clock loads after the first evaluation', () => {
  const base = strokes(0, 15000), fresh = strokes(0, 15000);
  const doc = (b) => ({ axes: { stroke: b }, timeline: { shots: [], marks: [], dur: 15000 }, fx: [throb], finish: { autorange: false } });
  finalScript(doc(base), 'stroke', {});
  const later = finalScript(doc(base), 'stroke', { grid: 1000 / 24 });
  const ref = finalScript(doc(fresh), 'stroke', { grid: 1000 / 24 });
  console.log('final later :', dips(later));
  console.log('final fresh :', dips(ref));
  assert.equal(dips(later), dips(ref));
});
