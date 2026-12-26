// paw-a1vb (bug hunt #113): a whole-shot tease accepted on one shot teases that shot, not every shot under its action.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rangePlan, gapRows } from '../src/lib/autorange.js';
import { setBand } from '../src/features/timeline/marks.js';
import { shotBase } from '../src/features/timeline/read.js';
import { autoMark } from '../src/features/timeline/auto-acts.js';
import { T as mkT, shots } from './timeline-fixtures.mjs';

const strokes = (t0, t1, half = 400) => { const s = []; let k = 0; for (let t = t0; t < t1; t += half) s.push({ at: t, pos: k++ % 2 ? 100 : 0 }); return s; };

test('shot 1 teased whole (its span on the action): shots 2 and 3 under the same action keep their plan', () => {
  const { auto: _, ...m } = autoMark({ t0: 0, t1: 60000, tags: ['anal', 'penetration'] });   // eslint-disable-line no-unused-vars
  const T = mkT({ shots: shots([20000, 20000, 20000]), marks: [m] });
  const script = strokes(0, 60000), opts = { lowMotion: (i) => i === 0, linked: () => true };
  const before = rangePlan(T, script, opts);
  assert.deepEqual(gapRows(before).map((r) => [r.i, r.kind, r.whole]), [[0, 'tease', true]]);
  const marks = setBand(T.marks, shotBase(T, 0).id, { tease: [{ t0: 0, t1: 20000 }] });   // commands-range.js acceptGaps
  const after = rangePlan({ ...T, marks }, script, opts);
  assert.equal(after[0].rule, null, 'shot 1 teased: no act, no reshape');
  assert.deepEqual(gapRows(after), [], 'not offered again');
  assert.deepEqual(after.slice(1).map((r) => [r.rule, r.source]), before.slice(1).map((r) => [r.rule, r.source]), 'shots 2 and 3 as they were');
  const all = rangePlan({ ...T, marks: setBand(T.marks, shotBase(T, 0).id, { tease: true }) }, script, opts);
  assert.deepEqual(all.map((r) => r.rule), [null, null, null], 'an old whole-action tease still teases every shot');
});
