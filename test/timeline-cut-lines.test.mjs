// paw-168y.3: the full-height cut lines' layout (src/features/timeline/cut-lines.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { cutLines } from '../src/features/timeline/cut-lines.js';

const view = { start: 0, span: 1000 };
test('one line per cut in view, sorted by x (Task 6.3: no camera moves)', () => {
  const l = cutLines({ cuts: [500, 100, 300] }, view, 1000);
  assert.deepEqual(l.map((x) => x.x), [100, 300, 500]);
});
test('out of view: no line', () => {
  assert.equal(cutLines({ cuts: [-50, 1200] }, view, 1000).length, 0);
});
test('touching lines: one shows, the selected cut always', () => {
  const l = cutLines({ cuts: [100, 101.5] }, view, 1000, 101.5);
  assert.equal(l.length, 1); assert.equal(l[0].sel, true);
});
