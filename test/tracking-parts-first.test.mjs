// How the box points are shared between painted groups (parts-first.js groupShare).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupShare } from '../src/features/tracking/parts-first.js';

test('group_points 0 (paw-9qim, sidecar v4.46 group_counts): at least 16 a group, 10 % of n each, at most 3/4 of n', () => {
  assert.deepEqual(groupShare(512, 17), { base: 16, avg: 23, total: 384 });   // the owner's 17 parts in 512 points: was 15 each
  assert.deepEqual(groupShare(1024, 3), { base: 16, avg: 102, total: 306 });  // few groups: the old 10 % each on average
  assert.deepEqual(groupShare(64, 5), { base: 9, avg: 10, total: 48 });       // too small a box for 16 each: an even share of 3/4
  assert.equal(groupShare(512, 0), null);
});
