// Cluster evaluation (src/lib/fx.js applyFx, paw-1292.4): modifiers evaluated by clusters on padded slices and spliced once;
// a drag re-evaluates only its own cluster. Cost at 100k points, printed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyFx, fxClusters, FX_PAD } from '../src/lib/fx.js';
import { isValid } from '../src/lib/core/script.js';

function strokes(n) {
  const s = [];
  for (let k = 0, t = 0; k < n; k++) { s.push({ at: t, pos: k % 2 ? 80 - (k % 7) : 15 + (k % 5) }); t += 180 + ((k * 37) % 90); }
  return s;
}
const KINDS = [['shape', { dwellTop: 0.3 }], ['amplitude', { factor: 0.6 }], ['smooth', {}], ['offset', { amount: -8 }], ['tremolo', {}], ['spurt', null], ['knotting', { mode: 'single' }], ['humanize', { amount: 2 }]];
const mods = (dur, count) => Array.from({ length: count }, (_, i) => {
  const [kind, params] = KINDS[i % KINDS.length], t0 = Math.round((dur * (i + 0.5)) / count), pt = kind === 'spurt';
  return { id: `m${i}`, kind, t0, t1: pt ? t0 : t0 + 4000, ...(params ? { params } : {}) };
});

test('clusters: overlapping reach groups, stack order kept inside, apart ones separate', () => {
  const L = [{ id: 'a', t0: 0, t1: 1000 }, { id: 'j', t0: 500, t1: 900, virtual: true }, { id: 'b', t0: 1000 + 2 * FX_PAD + 1, t1: 40000 }];
  assert.deepEqual(fxClusters(L).map((c) => c.list.map((e) => e.id)), [['a', 'j'], ['b']]);
  assert.deepEqual(fxClusters([L[1], L[0]]).map((c) => c.list.map((e) => e.id)), [['j', 'a']], 'the stack order, not the time order');
});

test('far-apart modifiers: the same as one after the other; outside every cluster the very same point objects', () => {
  const base = strokes(2000), A = { id: 'A', kind: 'amplitude', t0: 20000, t1: 30000, params: { factor: 0.5 } }, B = { id: 'B', kind: 'offset', t0: 200000, t1: 210000, params: { amount: -10 } };
  const both = applyFx(base, [A, B]);
  assert.deepEqual(both, applyFx(applyFx(base, [A]), [B]));
  assert.ok(isValid(both));
  for (const p of both) if ((p.at < 20000 - FX_PAD || p.at > 30000 + FX_PAD) && (p.at < 200000 - FX_PAD || p.at > 210000 + FX_PAD)) assert.ok(base.includes(p));
});

test('100k points, 400 modifiers: full evaluation, then a drag on one re-evaluates only its cluster, same result as fresh', () => {
  const base = strokes(100000), dur = base[base.length - 1].at, fx = mods(dur, 400);
  let t = performance.now();
  const full = applyFx(base, fx);
  const tFull = performance.now() - t;
  const dragged = fx.map((e) => (e.id === 'm201' ? { ...e, params: { ...e.params, factor: 0.9 } } : e));
  t = performance.now();
  const again = applyFx(base, dragged);
  const tDrag = performance.now() - t;
  t = performance.now();
  const noop = applyFx(base, fx);
  const tSame = performance.now() - t;
  console.log(`# 100k points (${(dur / 3600000).toFixed(1)} h), 400 modifiers: full ${tFull.toFixed(0)} ms, a drag ${tDrag.toFixed(0)} ms, unchanged ${tSame.toFixed(0)} ms`);
  assert.ok(isValid(full) && isValid(again));
  assert.deepEqual(again, applyFx(base.slice(), dragged), 'the memo gives what a fresh evaluation gives');
  assert.deepEqual(noop, full);
  assert.ok(tDrag < Math.max(250, tFull / 4), `a drag ${tDrag.toFixed(0)} ms vs full ${tFull.toFixed(0)} ms`);
  assert.ok(tFull < 8000, `full ${tFull.toFixed(0)} ms`);
});

test('sparse points: clusters whose slices touch are evaluated as one (a spurt far from a throb on a two-point script)', () => {
  const base = [{ at: 0, pos: 50 }, { at: 40000, pos: 50 }];
  const S = { id: 's', kind: 'spurt', t0: 25000, t1: 25000, params: { amount: 40 } }, T = { id: 't', kind: 'throbbing', t0: 5000, t1: 9000, params: { amount: 30 } };
  assert.equal(fxClusters([T, S]).length, 2);
  assert.deepEqual(applyFx(base, [S, T]), applyFx(applyFx(base, [S]), [T]));
  assert.ok(applyFx(base, [S, T]).some((q) => q.at === 25060 && q.pos > 50), 'the spurt is there (paw-nhxuq: a kick out of the flat trace, its local bottom; the default cap holds its size)');
});
