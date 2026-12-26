// paw-s9kq: the low-confidence hatches (timeline/low-confidence.js) and where a Flow pass takes the range (tracking/flow-pass.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { CONF_LOW, CONF_DOUBT, levelOf, lowStretches, hatchesOf, hatchAt, nextHatch, hatchTip } from '../src/features/timeline/low-confidence.js';
import { subtract, flowTakes } from '../src/features/tracking/flow-pass.js';

const ser = (pairs) => ({ t: Float64Array.from(pairs, (p) => p[0]), v: Float32Array.from(pairs, (p) => p[1]) });

test('the two cuts: red under CONF_LOW, orange under CONF_DOUBT, nothing at or above it or without a value', () => {
  assert.ok(CONF_LOW < CONF_DOUBT);
  assert.equal(levelOf(0.05), 'low');
  assert.equal(levelOf(CONF_LOW), 'doubt');
  assert.equal(levelOf(0.2), 'doubt');
  assert.equal(levelOf(CONF_DOUBT), '');
  assert.equal(levelOf(0.9), '');
  assert.equal(levelOf(NaN), '');
  assert.equal(levelOf(undefined), '');
});

test('lowStretches: sections inside a span, merged per level, clipped to the span, each sample held until the next', () => {
  // a scene at 0.05 (0-400), one at 0.2 (400-800), one at 0.9 (800-1200), back to 0.05 (1200-...)
  const s = ser([[0, 0.05], [200, 0.05], [400, 0.2], [600, 0.2], [800, 0.9], [1000, 0.9], [1200, 0.05], [1400, 0.05]]);
  assert.deepEqual(lowStretches(s, 0, 1600).map((h) => [h.t0, h.t1, h.level]), [[0, 400, 'low'], [400, 800, 'doubt'], [1200, 1600, 'low']]);
  // clipped: a span from 300 to 1300
  assert.deepEqual(lowStretches(s, 300, 1300).map((h) => [h.t0, h.t1, h.level]), [[300, 400, 'low'], [400, 800, 'doubt'], [1200, 1300, 'low']]);
  // the lowest value is the one reported
  const m = lowStretches(ser([[0, 0.25], [100, 0.12], [200, 0.5]]), 0, 300);
  assert.deepEqual(m.map((h) => [h.t0, h.t1, h.level, +h.conf.toFixed(2)]), [[0, 200, 'doubt', 0.12]]);
});

test('lowStretches: a gap in the series holds at most a second', () => {
  const s = ser([[0, 0.05], [5000, 0.05]]);
  assert.deepEqual(lowStretches(s, 0, 6000).map((h) => [h.t0, h.t1]), [[0, 1000], [5000, 6000]]);
  assert.deepEqual(lowStretches(s, 2000, 4000), []);
});

test('hatchesOf: only live run spans whose run gives a series (a Flow field run), never a fill or another run', () => {
  const flow = ser([[0, 0.05], [1000, 0.05], [2000, 0.05], [3000, 0.05]]);
  const confOf = (id) => (id === 'flow' ? flow : null);
  const spans = [{ t0: 0, t1: 1000, kind: 'run', id: 'flow' }, { t0: 1000, t1: 2000, kind: 'run', id: 'grid' }, { t0: 2000, t1: 2500, kind: 'fill' }, { t0: 2500, t1: 3000, kind: 'run', id: 'flow' }];
  const hs = hatchesOf(spans, confOf);
  assert.deepEqual(hs.map((h) => [h.t0, h.t1]), [[0, 1000], [2500, 3000]]);
  assert.equal(hatchAt(hs, 500).t0, 0);
  assert.equal(hatchAt(hs, 1500), null);
  assert.equal(nextHatch(hs, 0).t0, 2500);
  assert.equal(nextHatch(hs, 2600).t0, 0, 'past the last: the first again');
  assert.equal(nextHatch([], 0), null);
  assert.deepEqual(hatchesOf(null, confOf), []);
});

test('the hatch tooltip says how sure, in plain words', () => {
  assert.equal(hatchTip({ level: 'low', conf: 0.064 }), 'Unsure (6 %): the flow pass may be wrong here; check it');
  assert.ok(hatchTip({ level: 'doubt', conf: 0.24 }).length <= 60, 'a tooltip: 60 characters at most (paw-hrsk)');
});

test('subtract: the free pieces of a span around holes, in any order and overlapping', () => {
  assert.deepEqual(subtract(0, 100, []), [[0, 100]]);
  assert.deepEqual(subtract(0, 100, [[60, 80], [10, 20], [15, 30]]), [[0, 10], [30, 60], [80, 100]]);
  assert.deepEqual(subtract(0, 100, [[-10, 50], [90, 200]]), [[50, 90]]);
  assert.deepEqual(subtract(0, 100, [[0, 100]]), []);
});

test('flowTakes: another run keeps its range, an earlier flow pass is replaced, baked points keep their stretch', () => {
  const shots = [{ start_ms: 0, end_ms: 4000 }, { start_ms: 4000, end_ms: 8000 }, { start_ms: 8000, end_ms: 10000 }];
  const ranges = [{ run: 'grid', t0: 0, t1: 4000, layer: 0 }, { run: 'oldflow', t0: 4000, t1: 10000, layer: 0 }, { run: 'mod', t0: 0, t1: 10000, layer: 1 }];
  const isFlow = (id) => id === 'oldflow';
  // nothing baked: everything but the grid run's shot
  assert.deepEqual(flowTakes(10000, { ranges, isFlow, shots }), [[4000, 10000]]);
  // shot 2 has hand-edited (baked) points from 5 s to 6 s: the whole shot stays as it is (no stray flow strokes at its ends)
  assert.deepEqual(flowTakes(10000, { ranges, isFlow, shots, base: [{ at: 5000, pos: 0 }, { at: 6000, pos: 100 }] }), [[8000, 10000]]);
  // a baked-empty span stays empty
  assert.deepEqual(flowTakes(10000, { ranges, isFlow, shots, empty: [{ t0: 8000, t1: 10000 }] }), [[4000, 8000]]);
  // no shots, no runs: the whole video, minus the points' extent
  assert.deepEqual(flowTakes(10000, {}), [[0, 10000]]);
  assert.deepEqual(flowTakes(10000, { base: [{ at: 2000 }, { at: 3000 }] }), [[0, 2000], [3001, 10000]]);
});
