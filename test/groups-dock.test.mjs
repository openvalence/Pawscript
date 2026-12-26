// paw-ls54: the Groups dock's pure parts: which part chips a group gets, and the unassigned groups folded into one line.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dockRows } from '../src/features/tracking/groups.js';

test('dockRows: assigned groups as rows, the unassigned ones one fold line, their rows only when open', () => {
  const list = [{ name: 'c1_penis' }, { name: 'unassigned_1' }, { name: 'c2_hips' }, { name: 'unassigned_2' }];
  assert.deepEqual(dockRows(list), [{ k: 0 }, { k: 2 }, { fold: 2 }], 'closed: one line for 2');
  assert.deepEqual(dockRows(list, true), [{ k: 0 }, { k: 2 }, { fold: 2 }, { k: 1 }, { k: 3 }], 'open: the line, then their rows');
  assert.deepEqual(dockRows([{ name: 'c1_penis' }], true), [{ k: 0 }], 'none unassigned: no line');
  assert.deepEqual(dockRows([]), []);
});
