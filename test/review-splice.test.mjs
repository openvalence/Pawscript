// review/logic/splice.js: the splice (seams, min gap, outside untouched, empty / 1-point spans).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spliceRange } from '../src/features/review/logic/splice.js';
import { isValid, slice } from '../src/lib/core/script.js';

const A = (...p) => p.map(([at, pos]) => ({ at, pos }));
const strokes = (t0, t1, step = 250) => { const s = []; for (let t = t0, k = 0; t <= t1; t += step, k++) s.push({ at: t, pos: k % 2 ? 10 : 90 }); return s; };
const outside = (s, t0, t1) => s.filter((a) => a.at < t0 || a.at > t1);

test('splice: inside replaced, outside points untouched, seams at least minGapMs and under the cap', () => {
  const base = strokes(0, 10000), t0 = 3001, t1 = 5999;   // base points at 3000 and 6000 sit right outside: the seams must trim
  const fresh = A([2990, 50], [3010, 0], [3500, 100], [4000, 0], [5000, 100], [5995, 0], [6005, 100]);
  const out = spliceRange(base, t0, t1, fresh, { maxSpeed: 400, minGapMs: 60 });
  assert.ok(isValid(out));
  assert.deepEqual(outside(out, t0, t1), outside(base, t0, t1));         // never moved, never removed
  const inside = slice(out, t0, t1);
  assert.ok(inside.every((a) => fresh.some((f) => f.at === a.at && f.pos === a.pos)));   // only the new points inside
  assert.ok(!inside.some((a) => a.at === 2990 || a.at === 6005));       // the piece is clipped to the span
  const i = out.findIndex((a) => a.at === inside[0].at), j = out.findIndex((a) => a.at === inside[inside.length - 1].at);
  for (const [p, q] of [[out[i - 1], out[i]], [out[j], out[j + 1]]]) {
    assert.ok(q.at - p.at >= 60, `seam gap ${q.at - p.at}`);
    assert.ok(Math.abs(q.pos - p.pos) * 1000 / (q.at - p.at) <= 400 + 1e-9, 'seam speed');
  }
});

test('splice: empty and 1-point spans, empty pieces', () => {
  const base = strokes(0, 2000);
  // no base points inside (between two points): the piece lands, outside untouched
  const a = spliceRange(base, 1010, 1240, A([1100, 50]), { minGapMs: 20 });
  assert.deepEqual(outside(a, 1010, 1240), base);
  assert.deepEqual(slice(a, 1010, 1240), A([1100, 50]));
  // one base point inside
  const b = spliceRange(base, 990, 1010, A([1000, 40]), { minGapMs: 1 });
  assert.equal(b.find((x) => x.at === 1000).pos, 40);
  assert.equal(b.length, base.length);
  // empty base
  assert.deepEqual(spliceRange([], 0, 1000, A([0, 10], [500, 90])), A([0, 10], [500, 90]));
  // an empty piece clears the span (callers refuse that before splicing)
  assert.deepEqual(spliceRange(base, 900, 1100, []), outside(base, 900, 1100));
});
