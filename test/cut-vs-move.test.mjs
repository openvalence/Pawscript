// paw-p2p0 drew camera moves apart from cuts; Task 6.3 deleted camera splits, so every boundary between shots is a cut.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boundaryTimes } from '../src/features/timeline/shots.js';

const S = (a, b, o = {}) => ({ start_ms: a, end_ms: b, ...o });

test('boundaryTimes: every shot start after the first is a cut; an old split is ignored', () => {
  assert.deepEqual(boundaryTimes([S(0, 10), S(10, 20), S(20, 30, { split: 'camera' })]), { cuts: [10, 20] });
  assert.deepEqual(boundaryTimes([]), { cuts: [] });
  assert.deepEqual(boundaryTimes([S(0, 5)]), { cuts: [] }, 'shot 0 has no boundary');
});
