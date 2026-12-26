// The action blocks' fill (src/features/timeline/motion.js, paw-v4rdo): how much the script moves at a time.
import test from 'node:test';
import assert from 'node:assert/strict';
import { motionAt, motionColumns, MOTION } from '../src/features/timeline/motion.js';

const saw = (t0, t1, step, lo, hi) => Array.from({ length: Math.floor((t1 - t0) / step) + 1 }, (_, i) => ({ at: t0 + i * step, pos: i % 2 ? hi : lo }));
// 0..20 s: 100 pos/s; 20..40 s: nothing (no point); 40..60 s: 400 pos/s
const s = [...saw(0, 20000, 500, 50, 100), ...saw(40000, 60000, 200, 10, 90)].map((p) => (p.at === 40000 ? { ...p, pos: 50 } : p));

test('motionAt: the mean speed around a time as a share of FULL, still between, full at most', () => {
  assert.ok(Math.abs(motionAt(s, 10000, 10, 0, 60000) - 100 / MOTION.FULL) < 0.01);
  assert.equal(motionAt(s, 30000, 10, 0, 60000), 0);
  assert.ok(Math.abs(motionAt(s, 50000, 10, 0, 60000) - 400 / MOTION.FULL) < 0.02);
  assert.equal(motionAt(saw(0, 10000, 50, 0, 100), 5000, 10, 0, 10000), 1);
  assert.equal(motionAt([], 5, 10, 0, 100), 0);
});
test('motionAt: a stroke\'s turns do not show when zoomed in, and a block never shows its neighbor\'s motion', () => {
  const v = Array.from({ length: 50 }, (_, i) => motionAt(s, 50000 + i * 10, 10, 40000, 60000));
  assert.ok(Math.max(...v) - Math.min(...v) < 0.05, 'steady over one stroke');
  assert.equal(motionAt(s, 39990, 10, 25000, 40000), 0);   // the busy stretch starts at 40 s
});
test('motionColumns: a column holds the same time while the block pans; worked out once, again after an edit or a zoom', () => {
  const at = motionColumns();
  let reads = 0;
  const spy = new Proxy(s, { get: (o, k) => { reads++; return Reflect.get(o, k); } });
  const a = at('m1', spy, 0, 60000, 100)(120);
  assert.ok(Math.abs(a - motionAt(s, 12050, 100, 0, 60000)) < 1e-6);
  const n = reads;
  assert.equal(at('m1', spy, 0, 60000, 100)(120), a);
  assert.equal(reads, n, 'no second look at the script');
  assert.equal(at('m1', saw(0, 60000, 100, 0, 60), 0, 60000, 100)(120), 1);
  assert.ok(at('m1', s, 0, 60000, 200)(60) > 0);
});
