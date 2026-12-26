// What an undo, a redo or a re-track changed (src/features/lanes/changed.js, paw-v4rdo): the stretches the stroke lane lights.
import test from 'node:test';
import assert from 'node:assert/strict';
import { changed } from '../src/features/lanes/changed.js';

const s = Array.from({ length: 100 }, (_, i) => ({ at: i * 200, pos: i % 2 ? 90 : 10 }));
const spans = (l) => l.map(({ t0, t1 }) => [t0, t1]);

test('one moved point: from the point before it to the one after, by how far it moved', () => {
  const b = s.map((p, i) => (i === 50 ? { at: p.at + 40, pos: 60 } : p)), [c, ...more] = changed(s, b);
  assert.deepEqual([c.t0, c.t1, more.length], [9800, 10200, 0]);
  assert.ok(c.by(10020) > 0.3 && c.by(9801) < 0.1);
});
test('points taken away or added at an end, two far edits apart, two near ones as one', () => {
  assert.deepEqual(spans(changed(s, s.slice(0, 90))), [[17800, 19800]]);
  assert.deepEqual(spans(changed([], s)), [[0, 19800]]);
  const at = (...ks) => s.map((p, i) => (ks.includes(i) ? { ...p, pos: 50 } : p));
  assert.deepEqual(spans(changed(s, at(10, 60))), [[1800, 2200], [11800, 12200]]);
  assert.deepEqual(spans(changed(s, at(10, 13))), [[1800, 2800]]);
});
test('the same script, by identity or by its points: nothing', () => {
  assert.deepEqual(changed(s, s), []);
  assert.deepEqual(changed(s, s.map((p) => ({ ...p }))), []);
});
